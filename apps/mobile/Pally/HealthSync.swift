import Foundation
import HealthKit

/// P1.12「心情 ← HRV」+ 余项「心率 / 睡眠同一管线」：HealthKit 只在 iOS 存在
///（macOS 无此框架），所以由 iOS 壳读近 30 天样本、经原生专用端点推给 CLI 入库
///（每类指标一次推送：hrv_sdnn / resting_hr / sleep_minutes）。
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

    /// 当前连接态（快照注入 connector 段用）。
    var isEnabled: Bool { enabled }

    private init() {}

    /// 设置里打开「Apple 健康」连接：请求授权 → 置启用标记 → 立即同步一次。
    /// `done` 带授权结果（false = 没有 HealthKit 或授权被拒），宿主按它回诚实的结果帧。
    func enable(_ done: ((Bool) -> Void)? = nil) {
        guard HKHealthStore.isHealthDataAvailable() else {
            NSLog("pally: 此设备没有 HealthKit，无法连接健康")
            done?(false)
            return
        }
        ensureAuthorized { [weak self] ok in
            guard let self else { done?(false); return }
            if ok {
                UserDefaults.standard.set(true, forKey: self.flagKey)
                self.pushRecent()
            }
            done?(ok)
        }
    }

    func disable(_ done: ((Bool) -> Void)? = nil) {
        UserDefaults.standard.set(false, forKey: flagKey)
        done?(true)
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
        let types = Set<HKObjectType>([
            HKQuantityType(.heartRateVariabilitySDNN),
            HKQuantityType(.restingHeartRate),
            HKCategoryType(.sleepAnalysis),
        ])
        store.requestAuthorization(toShare: nil, read: types) { ok, error in
            if let error {
                NSLog("pally: 健康授权失败：\(error.localizedDescription)")
            } else if !ok {
                NSLog("pally: 健康授权被拒绝")
            }
            done(ok && error == nil)
        }
    }

    /// 近 30 天三类指标各推一次（空指标跳过）。SDNN 的 HealthKit 单位是秒，
    /// 转毫秒后上行；静息心率是 count/min，取 bpm；睡眠按会话归并成分钟。
    private func pushRecent() {
        let from = Date().addingTimeInterval(-30 * 86400)
        UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: lastSyncKey)
        pushHRV(from: from)
        pushRestingHR(from: from)
        pushSleep(from: from)
    }

    private func quantityPairs(
        type: HKQuantityType,
        unit: HKUnit,
        from: Date,
        convert: @escaping (Double) -> Double,
        metric: String,
        done: @escaping ([[Double]]) -> Void
    ) {
        let predicate = HKQuery.predicateForSamples(withStart: from, end: nil)
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)
        let query = HKSampleQuery(
            sampleType: type,
            predicate: predicate,
            limit: 400,
            sortDescriptors: [sort]
        ) { _, samples, error in
            guard let hs = samples as? [HKQuantitySample], !hs.isEmpty, error == nil else {
                if let error { NSLog("pally: 读取 \(metric) 失败：\(error.localizedDescription)") }
                done([])
                return
            }
            // [[样本结束时间毫秒, 数值]]——CLI 只收数字对，越界会拒收。
            done(hs.map { sample in
                [
                    sample.endDate.timeIntervalSince1970 * 1000,
                    convert(sample.quantity.doubleValue(for: unit)),
                ]
            })
        }
        store.execute(query)
    }

    /// HRV（SDNN）：秒 → 毫秒。
    private func pushHRV(from: Date) {
        quantityPairs(
            type: HKQuantityType(.heartRateVariabilitySDNN),
            unit: HKUnit.second(),
            from: from,
            convert: { $0 * 1000 },
            metric: "hrv_sdnn"
        ) { pairs in
            guard !pairs.isEmpty else { return }
            IPCClient.shared.healthSync(metric: "hrv_sdnn", samples: pairs) { result in
                if case .failure(let e) = result {
                    NSLog("pally: HRV 推送失败：\(e.message)")
                }
            }
        }
    }

    /// 静息心率：count/min → bpm。
    private func pushRestingHR(from: Date) {
        quantityPairs(
            type: HKQuantityType(.restingHeartRate),
            unit: HKUnit.count().unitDivided(by: .minute()),
            from: from,
            convert: { $0 },
            metric: "resting_hr"
        ) { pairs in
            guard !pairs.isEmpty else { return }
            IPCClient.shared.healthSync(metric: "resting_hr", samples: pairs) { result in
                if case .failure(let e) = result {
                    NSLog("pally: 静息心率推送失败：\(e.message)")
                }
            }
        }
    }

    /// 睡眠：把睡眠分期样本归并成「会话」。相邻睡着段间隔 ≤ 2 小时视为同一次
    /// 睡眠（短暂夜醒不断开）；时长只数睡着段（awake / inBed 不计入），
    /// 时间戳取会话结束时刻。上限 1440 分钟的会话视为异常数据丢弃。
    private func pushSleep(from: Date) {
        let type = HKCategoryType(.sleepAnalysis)
        let predicate = HKQuery.predicateForSamples(withStart: from, end: nil)
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: true)
        let query = HKSampleQuery(
            sampleType: type,
            predicate: predicate,
            limit: 800,
            sortDescriptors: [sort]
        ) { _, samples, error in
            guard let cs = samples as? [HKCategorySample], !cs.isEmpty, error == nil else {
                if let error { NSLog("pally: 读取睡眠失败：\(error.localizedDescription)") }
                return
            }
            var sessions: [[Double]] = []
            var end: Date? = nil
            var minutes: Double = 0
            // 睡着段原始值（0=inBed、2=awake 不计入时长）：1=未细分睡着、
            // 3=核心睡眠、4=深睡、5=REM——常量跨系统版本稳定，不踩 iOS 16 门。
            let flush = {
                if let prevEnd = end, minutes >= 1, minutes <= 1440 {
                    sessions.append([prevEnd.timeIntervalSince1970 * 1000, minutes])
                }
            }
            for s in cs where [1, 3, 4, 5].contains(s.value) {
                if let prevEnd = end, s.startDate.timeIntervalSince(prevEnd) <= 2 * 3600 {
                    minutes += s.endDate.timeIntervalSince(s.startDate) / 60
                    end = max(prevEnd, s.endDate)
                } else {
                    flush()
                    minutes = s.endDate.timeIntervalSince(s.startDate) / 60
                    end = s.endDate
                }
            }
            flush()
            guard !sessions.isEmpty else { return }
            IPCClient.shared.healthSync(metric: "sleep_minutes", samples: sessions) { result in
                if case .failure(let e) = result {
                    NSLog("pally: 睡眠推送失败：\(e.message)")
                }
            }
        }
        store.execute(query)
    }
}
