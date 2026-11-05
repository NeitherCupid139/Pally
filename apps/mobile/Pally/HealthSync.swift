import Foundation
import HealthKit

/// P1.12「心情 ← HRV」：HealthKit 只在 iOS 存在（macOS 无此框架），所以由
/// iOS 壳读近 30 天 HRV（SDNN）样本、经原生专用端点推给 CLI 入库。
/// 授权语义：只有用户在设置里打开「Apple 健康」才请求授权（consent-first）；
/// 拒绝就不再弹；启用后每次快照轮询钩子节流为约每小时同步一次。
final class HealthSync {
    static let shared = HealthSync()

    private let store = HKHealthStore()
    private let flagKey = "health.sync.enabled"
    private let lastSyncKey = "health.sync.last"
    /// 授权只在本会话记一次；requestAuthorization 对已授权请求直接返回、不再弹窗。
    private var authorized = false
    /// 节流：两次同步最小间隔（秒）。
    private let interval: TimeInterval = 3600

    private var enabled: Bool { UserDefaults.standard.bool(forKey: flagKey) }

    private init() {}

    /// 设置里打开「Apple 健康」连接：请求授权 → 置启用标记 → 立即同步一次。
    func enable() {
        guard HKHealthStore.isHealthDataAvailable() else {
            NSLog("pally: 此设备没有 HealthKit，无法连接健康")
            return
        }
        ensureAuthorized { [weak self] ok in
            guard let self, ok else { return }
            UserDefaults.standard.set(true, forKey: self.flagKey)
            self.pushRecent()
        }
    }

    func disable() {
        UserDefaults.standard.set(false, forKey: flagKey)
    }

    /// 快照轮询钩子：启用状态下按节流间隔同步。
    func syncIfNeeded() {
        guard enabled else { return }
        let last = UserDefaults.standard.double(forKey: lastSyncKey)
        guard Date().timeIntervalSince1970 - last > interval else { return }
        pushRecent()
    }

    // MARK: - internals

    private func ensureAuthorized(_ done: @escaping (Bool) -> Void) {
        guard HKHealthStore.isHealthDataAvailable() else {
            done(false)
            return
        }
        let types = Set([HKQuantityType(.heartRateVariabilitySDNN)])
        store.requestAuthorization(toShare: nil, read: types) { ok, error in
            if let error {
                NSLog("pally: 健康授权失败：\(error.localizedDescription)")
            } else if !ok {
                NSLog("pally: 健康授权被拒绝")
            }
            done(ok && error == nil)
        }
    }

    /// 查近 30 天 SDNN 样本并推送；HealthKit 的 SDNN 单位是秒，转毫秒后上行。
    private func pushRecent() {
        let from = Date().addingTimeInterval(-30 * 86400)
        let type = HKQuantityType(.heartRateVariabilitySDNN)
        let predicate = HKQuery.predicateForSamples(withStart: from, end: nil)
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)
        let query = HKSampleQuery(
            sampleType: type,
            predicate: predicate,
            limit: 400,
            sortDescriptors: [sort]
        ) { [weak self] _, samples, error in
            guard let self, error == nil, let hs = samples as? [HKQuantitySample], !hs.isEmpty else {
                if let error { NSLog("pally: 读取 HRV 失败：\(error.localizedDescription)") }
                return
            }
            // [[样本结束时间毫秒, SDNN 毫秒]]——CLI 只收数字对，越界会拒收。
            let pairs: [[Double]] = hs.map { sample in
                [
                    sample.endDate.timeIntervalSince1970 * 1000,
                    sample.quantity.doubleValue(for: HKUnit.second()) * 1000,
                ]
            }
            UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: self.lastSyncKey)
            IPCClient.shared.healthSync(samples: pairs) { result in
                if case .failure(let e) = result {
                    NSLog("pally: HRV 推送失败：\(e.message)")
                }
            }
        }
        store.execute(query)
    }
}
