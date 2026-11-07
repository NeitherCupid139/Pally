import NativeShell
import UIKit

/// 宿主桥组件（P0.9 联调）—— TSX 模块与 `pally` CLI 之间唯一的通道。
///
/// - **宿主 → 模块**：每 2s 轮询 IPC（任务 + 待审批），快照变化时
///   `emit("snapshot", JSON 字符串)`；无变化但探测成功时发 `emit("heartbeat", …)`，
///   模块的 `onSnapshot` / `onHeartbeat` 收到。
/// - **模块 → 宿主**：`command(...)`：
///   - `createTask {prompt}` → `POST /v1/task/run`；
///   - `decideApproval {id}` → 弹**原生**审批界面（P0.11：决定不经模块）。
///
/// 桥只转发数据与意图；风险判定、状态转移都在 `pally` CLI。
/// CLI 未运行时轮询静默失败，模块保持 mock 演示。
final class PallyBridgeComponent: NSObject, NshComponent {
    private let ctx: NshComponentContext
    private weak var presenter: UIViewController?
    private let container = UIView(frame: .zero)
    private var timer: Timer?
    private var lastSnapshot = ""
    private var polling = false
    /// 本次登录的验证地址（浏览器关掉后「重新打开」用）。
    private var loginURL: URL?

    var view: UIView { container }

    init(ctx: NshComponentContext, presenter: UIViewController?) {
        self.ctx = ctx
        self.presenter = presenter
        super.init()
        // 轮询在主线程调度，请求本身是异步的，不阻塞 UI。
        timer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in
            self?.poll()
        }
    }

    func setProp(_ name: String, _ value: Any?) {
        // 模块不往桥发 props（数据走 emit 快照、意图走 command）。
    }

    func command(_ name: String, _ args: Any?) {
        let args = args as? [String: Any]
        switch name {
        case "createTask":
            guard let prompt = args?["prompt"] as? String,
                  !prompt.trimmingCharacters(in: .whitespaces).isEmpty
            else { return }
            let botId = args?["botId"] as? String
            let mode = (args?["mode"] as? String) ?? "queue"
            IPCClient.shared.createTask(prompt: prompt, botId: botId, mode: mode) { result in
                if case .failure(let e) = result {
                    NSLog("pally: 建任务失败：\(e.message)")
                }
            }
        case "connectorConnect", "connectorDisconnect":
            guard let args else { return }
            // health：HealthKit 在本壳读取并推送 CLI（P1.12），不经 CLI 的 Mac 连接器。
            // 结果帧按授权真实结果回（ok=false 时带 error，模块会亮错误条）。
            if (args["id"] as? String) == "health" {
                let connect = name == "connectorConnect"
                let emit: (Bool) -> Void = { ok in
                    var payload: [String: Any] = [
                        "ok": ok,
                        "id": "health",
                        "action": connect ? "connect" : "disconnect",
                        "data": ["connected": ok && connect],
                    ]
                    if !ok {
                        payload["error"] = "健康授权未通过（此设备没有 HealthKit 或授权被拒绝）"
                    }
                    if let d = try? JSONSerialization.data(withJSONObject: payload),
                       let json = String(data: d, encoding: .utf8) {
                        self.ctx.emit("connectorResult", json)
                    }
                }
                if connect {
                    HealthSync.shared.enable(emit)
                } else {
                    HealthSync.shared.disable(emit)
                }
                return
            }
            let connect = name == "connectorConnect"
            let done: (Result<[String: Any], IPCError>) -> Void = { [weak self] result in
                guard let self else { return }
                var payload: [String: Any] = [
                    "ok": false,
                    "id": args["id"] as? String ?? "",
                    "action": connect ? "connect" : "disconnect",
                ]
                switch result {
                case .failure(let e): payload["error"] = e.message
                case .success(let data):
                    payload["ok"] = true
                    payload["data"] = data
                }
                if let data = try? JSONSerialization.data(withJSONObject: payload),
                   let json = String(data: data, encoding: .utf8) {
                    self.ctx.emit("connectorResult", json)
                }
            }
            if connect && (args["auth"] as? String) == "oauth-browser" {
                // 浏览器授权：CLI 立刻返回地址并自己打开浏览器（回调监听在跑
                // `pally serve` 的那台机器上），这里只轮询连接器状态等回调落地。
                IPCClient.shared.connectorConnect(args) { [weak self] result in
                    guard let self else { return }
                    switch result {
                    case .failure(let e):
                        done(.failure(e))
                    case .success(let data):
                        done(.success(data))
                        if data["connected"] as? Bool == true { return }
                        self.pollConnectorConnected(id: args["id"] as? String ?? "", remaining: 150)
                    }
                }
            } else if connect {
                IPCClient.shared.connectorConnect(args, completion: done)
            } else {
                IPCClient.shared.connectorDisconnect(args, completion: done)
            }
        case "modelImportScan":
            IPCClient.shared.modelImportScan { [weak self] result in
                guard let self else { return }
                switch result {
                case .failure(let e):
                    NSLog("pally: 扫描模型导入失败：\(e.message)")
                case .success(let items):
                    if let data = try? JSONSerialization.data(withJSONObject: items),
                       let json = String(data: data, encoding: .utf8) {
                        self.ctx.emit("modelImports", json)
                    }
                }
            }
        case "modelImportApply":
            guard let id = args?["id"] as? String else { return }
            IPCClient.shared.modelImportApply(id: id) { [weak self] result in
                guard let self else { return }
                var payload: [String: Any] = ["ok": false, "id": id]
                switch result {
                case .failure(let e):
                    payload["error"] = e.message
                case .success(let data):
                    payload["ok"] = true
                    payload["provider"] = data["provider"]
                    payload["model"] = data["id"]
                    payload["base_url"] = data["base_url"]
                }
                if let j = try? JSONSerialization.data(withJSONObject: payload),
                   let json = String(data: j, encoding: .utf8) {
                    self.ctx.emit("modelImportDone", json)
                }
            }
        case "accountLogin":
            let provider = (args?["provider"] as? String) ?? "github"
            IPCClient.shared.accountLoginStart(provider: provider) { [weak self] result in
                guard let self else { return }
                func emit(_ payload: [String: Any]) {
                    if let json = try? JSONSerialization.data(withJSONObject: payload),
                       let text = String(data: json, encoding: .utf8) {
                        self.ctx.emit("accountResult", text)
                    }
                }
                switch result {
                case .failure(let e):
                    emit(["ok": false, "pending": false, "error": e.message])
                case .success(let data):
                    guard let raw = data["url"] as? String, let url = URL(string: raw) else {
                        emit(["ok": false, "pending": false, "error": "账户服务未返回登录地址"])
                        return
                    }
                    // 宿主负责打开浏览器（模块没有 openUrl 能力）。
                    self.loginURL = url
                    DispatchQueue.main.async {
                        UIApplication.shared.open(url, options: [:]) { opened in
                            emit([
                                "ok": true,
                                "pending": true,
                                "verification_uri": raw,
                                "expires_in": 300,
                                "browser_opened": opened,
                                "error": NSNull(),
                            ])
                        }
                    }
                }
            }
        case "accountReopenLogin":
            guard let url = loginURL else { return }
            DispatchQueue.main.async {
                UIApplication.shared.open(url, options: [:]) { _ in }
            }
        case "accountLoginCancel":
            IPCClient.shared.accountLoginCancel { [weak self] result in
                guard let self else { return }
                var payload: [String: Any] = ["ok": true, "pending": false, "cancelled": true]
                if case .failure(let e) = result {
                    payload["ok"] = false
                    payload["cancelled"] = false
                    payload["error"] = e.message
                }
                if let data = try? JSONSerialization.data(withJSONObject: payload),
                   let json = String(data: data, encoding: .utf8) {
                    self.ctx.emit("accountResult", json)
                }
            }
        case "accountLogout":
            IPCClient.shared.accountLogout { [weak self] result in
                guard let self else { return }
                let payload: [String: Any]
                switch result {
                case .success:
                    payload = ["ok": true, "error": NSNull()]
                case .failure(let e):
                    payload = ["ok": false, "error": e.message]
                }
                if let data = try? JSONSerialization.data(withJSONObject: payload),
                   let json = String(data: data, encoding: .utf8) {
                    self.ctx.emit("accountResult", json)
                }
            }
        case "decideApproval":
            // 审批决定走原生界面（P0.11 边界）；展示当前全部待审批。
            presenter?.present(
                UINavigationController(rootViewController: ApprovalsViewController()),
                animated: true
            )
        case "cancelTask":
            guard let taskId = args?["taskId"] as? String else { return }
            IPCClient.shared.cancelTask(taskId) { result in
                if case .failure(let e) = result { NSLog("pally: 取消任务失败：\(e.message)") }
            }
        case "clearSession":
            guard let taskId = args?["taskId"] as? String else { return }
            IPCClient.shared.clearSession(taskId) { [weak self] result in
                guard let self else { return }
                var payload: [String: Any] = ["ok": false, "id": taskId]
                switch result {
                case .failure(let e): payload["error"] = e.message
                case .success: payload["ok"] = true
                }
                if let j = try? JSONSerialization.data(withJSONObject: payload),
                   let json = String(data: j, encoding: .utf8) {
                    self.ctx.emit("sessionCleared", json)
                }
            }
        case "steerTask":
            guard let taskId = args?["taskId"] as? String else { return }
            IPCClient.shared.steerTask(taskId) { result in
                if case .failure(let e) = result { NSLog("pally: 引导任务失败：\(e.message)") }
            }
        case "taskDetail":
            guard let taskId = args?["taskId"] as? String else { return }
            IPCClient.shared.taskDetail(taskId) { [weak self] result in
                guard let self else { return }
                // 与桌面桥同形：`{ok, detail, error}` 的 JSON 字符串。
                var payload: [String: Any] = ["ok": false, "detail": NSNull(), "error": NSNull()]
                switch result {
                case .failure(let e):
                    payload["error"] = e.message
                case .success(let detail):
                    payload["ok"] = true
                    payload["detail"] = detail
                }
                if let data = try? JSONSerialization.data(withJSONObject: payload),
                   let json = String(data: data, encoding: .utf8) {
                    self.ctx.emit("taskDetail", json)
                }
            }
        case "suggestDecide":
            guard let id = args?["id"] as? String else { return }
            let decision = args?["decision"] as? String ?? "dismiss"
            IPCClient.shared.suggestDecide(id: id, decision: decision) { result in
                if case .failure(let e) = result { NSLog("pally: 建议决定失败：\(e.message)") }
            }
        case "fedMarkRead":
            guard let id = args?["id"] as? String else { return }
            IPCClient.shared.fedMarkRead(id) { result in
                if case .failure(let e) = result { NSLog("pally: 标记联邦已读失败：\(e.message)") }
            }
        case "fedShare":
            // 容错：桥把参数交过来时可能是 NSArray/NSDictionary——`as? [String]`
            // 在部分桥接路径上会失败并把动作变成静默 no-op（实测）。
            let peers = ((args?["peers"] as? [Any]) ?? []).compactMap { $0 as? String }
            let fields = (args?["fields"] as? [String: Any]) ?? [:]
            guard !peers.isEmpty, !fields.isEmpty else {
                NSLog("pally: fedShare 参数不完整（peers=\(peers.count) fields=\(fields.count)）")
                return
            }
            let ttl = (args?["ttl"] as? NSNumber)?.intValue ?? 600
            IPCClient.shared.fedShare(peers: peers, fields: fields, ttl: ttl) { [weak self] result in
                guard let self else { return }
                // 与桌面桥同形：`{ok, error, results, delivered}` 的 JSON 字符串——
                // 预览卡要如实展示「实际发出了什么 / 哪些被对端跳过」。
                var payload: [String: Any] = [
                    "ok": false,
                    "error": NSNull(),
                    "results": NSNull(),
                    "delivered": NSNull(),
                ]
                switch result {
                case .failure(let e):
                    payload["error"] = e.message
                case .success(let data):
                    payload["ok"] = true
                    payload["results"] = (data["results"] as? [Any]) ?? NSNull()
                    payload["delivered"] = (data["delivered"] as? [Any]) ?? NSNull()
                }
                if let j = try? JSONSerialization.data(withJSONObject: payload),
                   let json = String(data: j, encoding: .utf8) {
                    self.ctx.emit("fedShareResult", json)
                }
            }
        case "weather":
            // 天气是 CLI 侧的结构化事实（open-meteo）：模块发指令，宿主取数，
            // 结果按 `weatherResult` 事件回给模块。
            let requestId = (args?["requestId"] as? String) ?? ""
            guard let city = args?["city"] as? String, !city.isEmpty else {
                emitWeather(["ok": false, "requestId": requestId, "error": "缺少城市名"])
                return
            }
            let days = ((args?["days"] as? NSNumber)?.intValue).map { min(max($0, 1), 7) } ?? 1
            IPCClient.shared.weather(city: city, days: days) { [weak self] result in
                guard let self else { return }
                switch result {
                case .failure(let e):
                    self.emitWeather(["ok": false, "requestId": requestId, "error": e.message])
                case .success(let data):
                    self.emitWeather(["ok": true, "requestId": requestId, "data": data])
                }
            }
        default:
            NSLog("pally: 未知桥命令 \(name)（UI 与壳不一致）")
        }
    }

    /// 上一轮看到的 `event_id`：`nil` = 还没成功同步过（首轮必须拉全量）。
    private var lastEventId: String? = nil
    private var hasSynced = false

    /// P1.3：先发**轻量探测**，与桌面桥同语义——
    /// 没有新事件就不重拉十二段；事件表为空时也只拉一次（`nil == nil` 视为无变化）。
    /// 浏览器授权在途：每 2s 查一次连接器状态（CLI 侧等待上限 300s）。
    private func pollConnectorConnected(id: String, remaining: Int) {
        guard remaining > 0 else {
            emitConnector(["ok": false, "id": id, "action": "connect",
                           "error": "授权超时（未在浏览器里完成授权）"])
            return
        }
        DispatchQueue.global().asyncAfter(deadline: .now() + 2) { [weak self] in
            guard let self else { return }
            IPCClient.shared.connectorConnected(id: id) { result in
                switch result {
                case .success(true):
                    self.emitConnector(["ok": true, "id": id, "action": "connect",
                                        "data": ["pending": false, "connected": true]])
                case .success(false), .failure:
                    self.pollConnectorConnected(id: id, remaining: remaining - 1)
                }
            }
        }
    }

    /// 发一帧连接器结果给模块（与 `connectorResult` 同形）。
    private func emitConnector(_ payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        ctx.emit("connectorResult", json)
    }

    /// 回一帧天气结果给模块（`weatherResult` 事件，JSON 字符串）。
    private func emitWeather(_ payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        ctx.emit("weatherResult", json)
    }
    private func poll() {
        guard !polling else { return }
        polling = true
        // P1.12：启用健康连接时按节流间隔把 HRV 推给 CLI（内部自带节流）。
        HealthSync.shared.syncIfNeeded()
        IPCClient.shared.syncProbe { [weak self] probe in
            guard let self else { return }
            switch probe {
            case .failure:
                self.polling = false
                return
            case .success(let newest):
                if self.hasSynced, newest == self.lastEventId {
                    // 空闲也要报活，否则 UI 的 8s 无快照/心跳判定会误报「未连接」。
                    self.ctx.emit(
                        "heartbeat",
                        String(Int(Date().timeIntervalSince1970 * 1000))
                    )
                    self.polling = false
                    return
                }
                self.lastEventId = newest
                self.hasSynced = true
                self.fetchSnapshot()
            }
        }
    }

    private func fetchSnapshot() {
        IPCClient.shared.snapshot { [weak self] result in
            guard let self else { return }
            self.polling = false
            if case .success(let json) = result {
                // health 连接器不是 CLI 的数据源（HealthKit 在本壳），把它的真实
                // 连接态（HealthSync 标记）注进快照的 connectors 段，模块重启后
                // 也能看到正确状态。解析失败就原样透传。
                let json = Self.injectHealthConnector(json)
                if json != self.lastSnapshot {
                    self.lastSnapshot = json
                    self.ctx.emit("snapshot", json)
                } else {
                    self.ctx.emit(
                        "heartbeat",
                        String(Int(Date().timeIntervalSince1970 * 1000))
                    )
                }
            }
        }
    }

    /// 快照 connectors 段注入/覆盖 `health` 项（连接态以本壳的 HealthSync 标记为准）。
    private static func injectHealthConnector(_ json: String) -> String {
        guard
            var obj = (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String: Any]
        else { return json }
        var connectors = (obj["connectors"] as? [String: Any]) ?? [:]
        var list = (connectors["connectors"] as? [[String: Any]]) ?? []
        let entry: [String: Any] = [
            "id": "health",
            "connected": HealthSync.shared.isEnabled,
        ]
        if let idx = list.firstIndex(where: { ($0["id"] as? String) == "health" }) {
            list[idx] = entry
        } else {
            list.append(entry)
        }
        connectors["connectors"] = list
        obj["connectors"] = connectors
        guard let data = try? JSONSerialization.data(withJSONObject: obj) else { return json }
        return String(data: data, encoding: .utf8) ?? json
    }
}
