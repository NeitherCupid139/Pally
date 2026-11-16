import CoreLocation
import Foundation

/// 位置（ADR-0043）：CLI 侧的 `location_current` 工具落一条待满足的请求，
/// 本壳在快照轮询（2s 一拍）里看到就取一次位，经**原生专用**端点
/// `/v1/connector/location/fix` 回传。
///
/// 契约（ADR-0043 + ADR-0044）：
/// - **按需取位，不跟踪**：只有 CLI 明确在等的时候才 `requestLocation()` 一次；
///   没有请求时什么都不做，本壳不落库存位置历史、不做后台定位。
/// - **按需弹系统授权框**：CLI 有请求而系统尚未授权（`notDetermined`）时直接
///   `requestWhenInUseAuthorization()`，答复回来后接着取位（ADR-0044 取代
///   ADR-0043 的 consent-first）。被拒就不再弹。
/// - **总开关默认开**：设置里的「位置」开关只作显式关闭用（关掉就完全不取位、
///   不弹框）；从没碰过 = 开启。
/// - **拿不到就如实回失败码**（`not_enabled` / `denied` / `unavailable`）。
final class LocationSync: NSObject, CLLocationManagerDelegate {
    static let shared = LocationSync()

    private let manager = CLLocationManager()
    /// 显式关闭标记（默认不存在 = 开启）。
    private let flagKey = "location.optout"
    /// 正在等回话的 CLI 请求 id：同一条不重复请求定位；回话或超时才放开。
    private var awaitingRequestId: String?
    private var awaitingSince: TimeInterval = 0
    /// 打开开关时等系统授权答复的回调。
    private var enableCallback: ((Bool) -> Void)?

    /// 超过这个时间没等到 CoreLocation 的回调就放手，让下一次轮询重试
    /// （CLI 侧请求 TTL 60s，工具最多等 15s）。
    private let awaitingTimeout: TimeInterval = 12

    /// 当前总开关态（快照 connectors 段注入用；没显式关过 = 开）。
    var isEnabled: Bool { !UserDefaults.standard.bool(forKey: flagKey) }

    private override init() {
        super.init()
        manager.delegate = self
        // 百来米足够回答「你在哪」；更精细的定位不值得多耗电。
        manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
    }

    // MARK: - 开关（设置 → 连接器 → 位置）

    /// 打开：顺手把系统授权跑一遍；授权通过才清 optout，拒绝则保持关闭。
    func enable(_ done: ((Bool) -> Void)? = nil) {
        switch manager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways:
            UserDefaults.standard.set(false, forKey: flagKey)
            done?(true)
        case .notDetermined:
            // 系统弹窗的答复经 `locationManagerDidChangeAuthorization` 回来。
            enableCallback = done
            manager.requestWhenInUseAuthorization()
        default:
            // 已拒 / 受限（系统定位总开关关掉时也落这里）：不重复弹，如实回。
            UserDefaults.standard.set(true, forKey: flagKey)
            done?(false)
        }
    }

    func disable(_ done: ((Bool) -> Void)? = nil) {
        UserDefaults.standard.set(true, forKey: flagKey)
        enableCallback = nil
        awaitingRequestId = nil
        done?(true)
    }

    // MARK: - 轮询钩子

    /// 快照轮询的一拍：CLI 有请求就取一次位回传。
    func pollIfNeeded() {
        if awaitingRequestId != nil {
            // 上一条还没回话：超时才放手（CLI 的请求可能还在等），否则不重复取位。
            if Date().timeIntervalSince1970 - awaitingSince < awaitingTimeout { return }
            awaitingRequestId = nil
        }
        IPCClient.shared.locationPending { [weak self] result in
            guard let self,
                  case .success(let data) = result,
                  let request = data["request"] as? [String: Any],
                  let id = request["id"] as? String,
                  !id.isEmpty
            else { return }
            self.awaitingRequestId = id
            self.awaitingSince = Date().timeIntervalSince1970
            guard self.isEnabled else {
                self.reply(requestId: id, error: "not_enabled")
                return
            }
            switch self.manager.authorizationStatus {
            case .authorizedWhenInUse, .authorizedAlways:
                self.manager.requestLocation()
            case .notDetermined:
                // 系统还没授权：弹原生框，等 didChangeAuthorization 答复后接着取位（ADR-0044）。
                self.manager.requestWhenInUseAuthorization()
            default:
                self.reply(requestId: id, error: "denied")
            }
        }
    }

    // MARK: - 回传

    private func reply(requestId: String, location: CLLocation) {
        awaitingRequestId = nil
        IPCClient.shared.locationFix(
            requestId: requestId,
            lat: location.coordinate.latitude,
            lon: location.coordinate.longitude,
            accuracy: location.horizontalAccuracy,
            at: Int(Date().timeIntervalSince1970 * 1000),
            error: nil
        ) { _ in }
    }

    private func reply(requestId: String, error: String) {
        awaitingRequestId = nil
        IPCClient.shared.locationFix(
            requestId: requestId,
            lat: nil, lon: nil, accuracy: nil,
            at: Int(Date().timeIntervalSince1970 * 1000),
            error: error
        ) { _ in }
    }

    // MARK: - CLLocationManagerDelegate

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        if let done = enableCallback {
            switch status {
            case .authorizedWhenInUse, .authorizedAlways:
                enableCallback = nil
                UserDefaults.standard.set(false, forKey: flagKey)
                done(true)
            case .denied, .restricted:
                enableCallback = nil
                UserDefaults.standard.set(true, forKey: flagKey)
                done(false)
            default:
                break // notDetermined：等用户答复
            }
        }
        // 工具请求触发的弹框答复：同意就接着取位，拒绝就如实回（ADR-0044）。
        guard let id = awaitingRequestId else { return }
        switch status {
        case .authorizedWhenInUse, .authorizedAlways:
            manager.requestLocation()
        case .denied, .restricted:
            reply(requestId: id, error: "denied")
        default:
            break
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let id = awaitingRequestId else { return }
        guard let last = locations.last, last.horizontalAccuracy >= 0 else {
            reply(requestId: id, error: "unavailable")
            return
        }
        reply(requestId: id, location: last)
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        guard let id = awaitingRequestId else { return }
        let code = (error as? CLError)?.code == .denied ? "denied" : "unavailable"
        reply(requestId: id, error: code)
    }
}
