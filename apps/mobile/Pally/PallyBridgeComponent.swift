import NativeShell
import UIKit
import UserNotifications

/// 宿主桥组件（P0.9 联调）—— TSX 模块与 `pally` CLI 之间唯一的通道。
///
/// - **宿主 → 模块**：每 2s 轮询 IPC（任务 + 待审批），快照变化时
///   `emit("snapshot", JSON 字符串)`；无变化但探测成功时发 `emit("heartbeat", …)`，
///   模块的 `onSnapshot` / `onHeartbeat` 收到。
/// - **模块 → 宿主**：`command(...)`：
///   - `createTask {prompt}` → `POST /v1/task/run`；
///   - `decideApproval {id, approved, secondFactor}` → 转发 `POST /v1/approval/decide`
///     （2026-11-11：确认由应用内 Kit 弹窗采集，宿主只转发意图；结果回 `approvalDecision`）。
///
/// 桥只转发数据与意图；风险判定、状态转移都在 `pally` CLI。
/// CLI 未运行时轮询静默失败，模块保持 mock 演示。
final class PallyBridgeComponent: NSObject, NshComponent {
    private let ctx: NshComponentContext
    private weak var presenter: UIViewController?
    private let container = UIView(frame: .zero)
    private var timer: Timer?
    private var lastSegmentBytes: [String: Data] = [:]
    private var snapshotPrimed = false
    private var polling = false
    /// 本次登录的验证地址（浏览器关掉后「重新打开」用）。
    private var loginURL: URL?
    /// 应用内画中画浮层（按需创建；内部自带 1s 帧轮询）。
    private var browserPip: BrowserPipController?
    private var deliveredNotifications = Set<String>()
    private var deliveringNotifications = false
    private var notificationPrimed = false
    private var collaborationSequence: Int64 = 0

    var view: UIView { container }

    init(ctx: NshComponentContext, presenter: UIViewController?) {
        self.ctx = ctx
        self.presenter = presenter
        super.init()
        // 轮询在主线程调度，请求本身是异步的，不阻塞 UI。
        timer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in
            self?.poll()
        }
        // 观察面独立于面板开关先跑：模块要先收到 browserSessions 才知道有哪些
        // 会话可以画中画，否则永远等不到 browserPip 意图。
        browserPip = BrowserPipController(ctx: ctx, host: { [weak self] in self?.container })
        browserPip?.sync(want: [])
    }

    func setProp(_ name: String, _ value: Any?) {
        // 模块不往桥发 props（数据走 emit 快照、意图走 command）。
    }

    func command(_ name: String, _ args: Any?) {
        let args = args as? [String: Any]
        switch name {
        case "collaboration.groups.list", "collaboration.groups.create", "collaboration.groups.get",
             "collaboration.groups.messages.list", "collaboration.groups.messages.send",
             "collaboration.assignments.list", "collaboration.assignments.create",
             "collaboration.assignments.accept", "collaboration.assignments.decline",
             "collaboration.assignments.delegate", "collaboration.assignments.cancel",
             "collaboration.context.preview", "collaboration.events.list":
            guard let args else { return }
            collaborationRequest(name, args: args)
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
        case "chatSend":
            // 对话回合（ADR-0033）：与桌面桥 `chatSend` 同体、同端点，桥只转发。
            // 此前 iOS 没有这个 case，消息落入 default 只 NSLog——气泡照常上屏、
            // 挂「正在回复」，CLI 永远收不到请求，对话主功能整体失效。
            guard let prompt = args?["prompt"] as? String,
                  !prompt.trimmingCharacters(in: .whitespaces).isEmpty
            else { return }
            let botId = args?["botId"] as? String
            let profile = args?["modelProfile"] as? String
            let requestId = args?["requestId"] as? String
            var body: [String: Any] = [
                "schema_version": 2,
                "idempotency_key": Self.chatIdempotencyKey(botId: botId, prompt: prompt, requestId: requestId),
                "client": "ios-bridge",
                "prompt": prompt,
                "bot_id": botId.map { $0 as Any } ?? NSNull(),
                "title": botId.map { "bot:\($0):\(prompt)" as Any } ?? NSNull(),
                "model_profile": profile.map { $0 as Any } ?? NSNull(),
            ]
            if let editSeq = (args?["editSeq"] as? NSNumber)?.int64Value {
                body["edit_seq"] = editSeq
            }
            IPCClient.shared.chatSend(body) { [weak self] result in
                guard let self else { return }
                switch result {
                case .failure(let e):
                    NSLog("pally: 发消息失败：\(e.message)")
                    // 与桌面桥同形（bridge.rs chatSendError）：模块据此收起
                    // 「正在回复」并亮可重试的错误条——否则 iOS 离线 / CLI
                    // 报错时三点动画干等看门狗 15s，失败原因一个字都看不到。
                    self.emitJSON("chatSendError", [
                        "botId": botId ?? "default",
                        "prompt": prompt,
                        "error": e.message,
                    ])
                case .success(let data):
                    // 与桌面桥同形：`{messages, userSeq}`——模块据此回填 feed 与
                    // 刚发出那条用户消息的 feedSeq。
                    self.emitJSON("chatMessages", [
                        "messages": data["reply"] ?? NSNull(),
                        "userSeq": data["user_seq"] ?? NSNull(),
                    ])
                }
            }
        case "connectorConnect", "connectorDisconnect":
            guard let args else { return }
            // location：定位在本壳读（ADR-0043），不经 CLI 的连接器。
            // 结果帧按系统授权真实结果回（未通过时带 error，模块会亮错误条）。
            if (args["id"] as? String) == "location" {
                let connect = name == "connectorConnect"
                let emit: (Bool) -> Void = { ok in
                    var payload: [String: Any] = [
                        "ok": ok,
                        "id": "location",
                        "action": connect ? "connect" : "disconnect",
                        "data": ["connected": ok && connect],
                    ]
                    if !ok {
                        payload["error"] = "定位授权未通过（系统里拒绝了，或这台设备关掉了定位服务）"
                    }
                    if let d = try? JSONSerialization.data(withJSONObject: payload),
                       let json = String(data: d, encoding: .utf8) {
                        self.ctx.emit("connectorResult", json)
                    }
                }
                if connect {
                    LocationSync.shared.enable(emit)
                } else {
                    LocationSync.shared.disable(emit)
                }
                return
            }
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
            // 确认已由应用内 Kit 弹窗采集（2026-11-11）；这里只转发给 CLI。
            guard let approvalId = args?["id"] as? String else { return }
            let approved = args?["approved"] as? Bool ?? false
            let secondFactor = args?["secondFactor"] as? String
            IPCClient.shared.decide(
                approvalId: approvalId,
                approved: approved,
                secondFactor: secondFactor
            ) { [weak self] result in
                guard let self else { return }
                var payload: [String: Any] = [
                    "ok": false,
                    "id": approvalId,
                    "approved": approved,
                ]
                switch result {
                case .failure(let e): payload["error"] = e.message
                case .success: payload["ok"] = true
                }
                if let data = try? JSONSerialization.data(withJSONObject: payload),
                   let json = String(data: data, encoding: .utf8) {
                    self.ctx.emit("approvalDecision", json)
                }
            }
        case "askAnswer":
            // ask_user 的应答回流（与桌面 askAnswer 命令同型：只做转发，ADR-0047）。
            guard let requestId = args?["requestId"] as? String else { return }
            let values = args?["values"] as? [String]
            let text = args?["text"] as? String
            IPCClient.shared.answerAsk(requestId: requestId, values: values, text: text) { result in
                if case .failure(let e) = result { NSLog("pally: ask_user 应答失败：\(e.message)") }
            }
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
        case "resumeTask":
            guard let taskId = args?["taskId"] as? String else { return }
            IPCClient.shared.resumeTask(taskId) { [weak self] result in
                guard let self else { return }
                var payload: [String: Any] = ["ok": false, "id": taskId]
                switch result {
                case .failure(let e): payload["error"] = e.message
                case .success: payload["ok"] = true
                }
                if let data = try? JSONSerialization.data(withJSONObject: payload),
                   let json = String(data: data, encoding: .utf8) {
                    self.ctx.emit("taskResumeResult", json)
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
        case "previewArtifact":
            // 宿主原生预览（模块拿不到 `webview` 能力，只能请宿主打开）：
            // `{ path }` = 工作区里的 HTML 产物；`{ url }` = agent 本地 dev server
            // （loopback http）。两者只能给一个；校验全在宿主侧做，失败只记日志不崩。
            let rawURL = args?["url"] as? String
            let rawPath = args?["path"] as? String
            if rawURL != nil, rawPath != nil {
                NSLog("pally: previewArtifact 只能二选一（path / url）")
                return
            }
            if let rawURL {
                do {
                    let url = try Self.validatedPreviewOrigin(rawURL)
                    DispatchQueue.main.async {
                        self.presenter?.present(
                            PreviewViewController(url: url), animated: true
                        )
                    }
                } catch {
                    NSLog("pally: previewArtifact 失败：\(error.localizedDescription)")
                }
                return
            }
            guard let raw = rawPath, !raw.isEmpty else {
                NSLog("pally: previewArtifact 缺少 path")
                return
            }
            IPCClient.shared.resources { [weak self] result in
                guard let self else { return }
                switch result {
                case .failure(let e):
                    NSLog("pally: previewArtifact 取 work_dir 失败：\(e.message)")
                case .success(let data):
                    let storage = (data["storage"] as? [String: Any]) ?? [:]
                    guard let workDir = storage["work_dir"] as? String, !workDir.isEmpty else {
                        NSLog("pally: previewArtifact 失败：CLI 未提供 storage.work_dir")
                        return
                    }
                    do {
                        let url = try Self.validatedPreviewURL(path: raw, workDir: workDir)
                        DispatchQueue.main.async {
                            self.presenter?.present(
                                PreviewViewController(fileURL: url), animated: true
                            )
                        }
                    } catch {
                        NSLog("pally: previewArtifact 失败：\(error.localizedDescription)")
                    }
                }
            }
        case "settingsApi":
            // 设置页 MCP / 技能配置：op → v1 端点，结果经 settingsResult 回模块。
            // 与桌面桥同样的 op 表；未知 op 当场回错，不让模块等超时。
            let requestId = (args?["requestId"] as? String) ?? ""
            let op = (args?["op"] as? String) ?? ""
            let body = args?["body"] as? [String: Any]
            let mapping: [String: (String, String)] = [
                "policy.status": ("GET", "v1/policy/mode"),
                "policy.mode": ("POST", "v1/policy/mode"),
                "mcp.list": ("GET", "v1/mcp/servers"),
                "mcp.save": ("POST", "v1/mcp/server/save"),
                "mcp.remove": ("POST", "v1/mcp/server/remove"),
                "mcp.test": ("POST", "v1/mcp/test"),
                "skills.list": ("GET", "v1/skills"),
                "skills.save": ("POST", "v1/skills/save"),
                "skills.remove": ("POST", "v1/skills/remove"),
                "skills.toggle": ("POST", "v1/skills/toggle"),
                "agent.register": ("POST", "v1/agents/register"),
                "memory.list": ("GET", "v1/memory/list"),
                "memory.create": ("POST", "v1/memory/create"),
                "memory.update": ("POST", "v1/memory/update"),
                "memory.delete": ("POST", "v1/memory/delete"),
                "memory.migrate": ("POST", "v1/memory/migrate"),
                "chat.messages.delete": ("POST", "v1/chat/messages/delete"),
                "permissions.devices": ("GET", "v1/device/list"),
                "permissions.device.revoke": ("POST", "v1/device/revoke"),
                "permissions.rules": ("GET", "v1/federation/rules"),
                "permissions.rule.revoke": ("POST", "v1/federation/rule/revoke"),
                "diagnostics.run": ("GET", "v1/diagnostics"),
                "im.status": ("GET", "v1/im/status"),
                "im.connect": ("POST", "v1/im/connect"),
                "im.disconnect": ("POST", "v1/im/disconnect"),
                "im.chats": ("POST", "v1/im/chats"),
                "im.messages": ("POST", "v1/im/messages"),
                "im.send": ("POST", "v1/im/send"),
                "im.bind": ("POST", "v1/im/bind"),
                "im.scan.start": ("POST", "v1/im/scan/start"),
                "im.scan.poll": ("POST", "v1/im/scan/poll"),
                "im.scan.verify": ("POST", "v1/im/scan/verify"),
                "im.scan.cancel": ("POST", "v1/im/scan/cancel"),
                "browser.status": ("GET", "v1/browser/status"),
                "desktop.status": ("GET", "v1/desktop/status"),
                "notifications.settings": ("GET", "v1/notifications/settings"),
                "notifications.settings.save": ("POST", "v1/notifications/settings"),
            ]
            var route = mapping[op]
            guard let (method, path) = route else {
                emitSettings(["ok": false, "requestId": requestId, "error": "未知的设置操作：\(op)"])
                return
            }
            IPCClient.shared.settingsRequest(method: method, path: path, body: body) { [weak self] result in
                guard let self else { return }
                switch result {
                case .failure(let e):
                    self.emitSettings(["ok": false, "requestId": requestId, "error": e.message])
                case .success(let data):
                    self.emitSettings(["ok": true, "requestId": requestId, "data": data])
                }
            }
        case "modelProfiles":
            IPCClient.shared.modelProfiles { [weak self] result in
                guard let self else { return }
                switch result {
                case .failure:
                    DispatchQueue.main.async { [weak self] in
                        self?.ctx.emit("modelProfiles", "null")
                    }
                case .success(let data):
                    self.emitJSON("modelProfiles", data)
                }
            }
        case "usageDaily":
            let botId = args?["botId"] as? String ?? ""
            let days = (args?["days"] as? NSNumber)?.intValue ?? 105
            IPCClient.shared.usageDaily(botId: botId, days: days) { [weak self] result in
                guard let self else { return }
                var payload: [String: Any] = ["ok": false, "botId": botId]
                switch result {
                case .failure(let e):
                    payload["error"] = e.message
                case .success(let data):
                    payload["ok"] = true
                    payload["data"] = data
                }
                self.emitJSON("usageDaily", payload)
            }
        case "soulGet", "soulSet":
            let botId = args?["botId"] as? String ?? ""
            guard !botId.isEmpty else {
                emitJSON("soulResult", ["ok": false, "botId": botId, "error": "缺少 botId"])
                return
            }
            let done: (Bool, Any, String?) -> Void = { [weak self] ok, content, error in
                var payload: [String: Any] = ["ok": ok, "botId": botId, "content": content]
                if let error { payload["error"] = error }
                self?.emitJSON("soulResult", payload)
            }
            if name == "soulSet" {
                let content = args?["content"] as? String ?? ""
                IPCClient.shared.soulSet(botId: botId, content: content) { result in
                    switch result {
                    case .success: done(true, NSNull(), nil)
                    case .failure(let e): done(false, NSNull(), e.message)
                    }
                }
            } else {
                IPCClient.shared.soulGet(botId: botId) { result in
                    switch result {
                    case .success(let content): done(true, content, nil)
                    case .failure(let e): done(false, NSNull(), e.message)
                    }
                }
            }
        case "openExternal":
            let allowed: Set<String> = [
                "https", "message", "music", "ical", "x-apple-reminderkit", "notes",
                "photos-redirect",
            ]
            guard let raw = args?["url"] as? String,
                  let comps = URLComponents(string: raw),
                  let scheme = comps.scheme?.lowercased(),
                  allowed.contains(scheme),
                  comps.user == nil,
                  comps.password == nil,
                  let url = comps.url
            else {
                NSLog("pally: openExternal 拒绝不合规外链")
                return
            }
            DispatchQueue.main.async {
                UIApplication.shared.open(url, options: [:], completionHandler: nil)
            }
        case "browserPip":
            var want: [(String, String)] = []
            for row in (args?["sessions"] as? [[String: Any]] ?? []) {
                guard let session = row["name"] as? String else { continue }
                want.append((session, row["label"] as? String ?? ""))
            }
            if browserPip == nil {
                browserPip = BrowserPipController(ctx: ctx, host: { [weak self] in self?.container })
            }
            browserPip?.sync(want: want)
        case "billingCheckout", "teachStart", "teachStop":
            PallyBridgeBillingTeach.handle(name, ctx: ctx, args: args as? [String: Any])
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

    /// 聊天幂等键（AGENTS.md §3）：与桌面桥 `ChatSendArgs::idempotency_key`
    /// 同口径——携带 `requestId` 直接复用（同一次发送重试幂等）；缺省时在
    /// FNV-1a 64 哈希后附毫秒时间戳，连续发送相同短语（「好的」「继续」）
    /// 不至于撞键被 CLI 当重复请求吞掉（此前只有哈希，撞键已实际发生）。
    private static func chatIdempotencyKey(botId: String?, prompt: String, requestId: String?) -> String {
        if let requestId, !requestId.isEmpty {
            return "ios-chat:" + requestId
        }
        var hash: UInt64 = 0xcbf2_9ce4_8422_2325
        for byte in "\(botId ?? ""):\(prompt):".utf8 {
            hash ^= UInt64(byte)
            hash = hash &* 0x0000_0100_0000_01b3
        }
        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
        return "ios-chat:" + String(hash, radix: 16) + ":" + String(nowMs)
    }

    /// 发一帧连接器结果给模块（与 `connectorResult` 同形）。
    private func emitConnector(_ payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        ctx.emit("connectorResult", json)
    }

    /// 回一帧设置配置结果（`settingsResult` 事件，JSON 字符串）。
    private func emitSettings(_ payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        ctx.emit("settingsResult", json)
    }

    /// 任意 JSON 值发一帧（主线程 emit）。
    private func emitJSON(_ event: String, _ value: Any) {
        guard let data = try? JSONSerialization.data(withJSONObject: value),
              let json = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async { [weak self] in self?.ctx.emit(event, json) }
    }

    /// 通知 feed：待投递行 → 本地通知 → ack。首轮不补发历史（与桌面桥同口径）。
    private func deliverNotifications() {
        guard notificationPrimed else {
            notificationPrimed = true
            return
        }
        guard !deliveringNotifications else { return }
        deliveringNotifications = true
        IPCClient.shared.pendingNotifications { [weak self] result in
            guard let self else { return }
            self.deliveringNotifications = false
            guard case .success(let rows) = result else { return }
            let fresh = rows.filter { row in
                guard let id = row["id"] as? String else { return false }
                return !self.deliveredNotifications.contains(id)
            }
            guard !fresh.isEmpty else { return }
            let ids = fresh.compactMap { $0["id"] as? String }
            self.deliveredNotifications.formUnion(ids)
            let center = UNUserNotificationCenter.current()
            center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                guard granted else { return }
                for row in fresh {
                    let content = UNMutableNotificationContent()
                    content.title = row["title"] as? String ?? "Pally"
                    content.body = row["body"] as? String ?? ""
                    center.add(UNNotificationRequest(
                        identifier: row["id"] as? String ?? UUID().uuidString,
                        content: content,
                        trigger: nil
                    ))
                }
                IPCClient.shared.ackNotifications(ids: ids) { _ in }
            }
        }
    }

    /// 预览文件的四道校验：绝对路径 → canonicalize 后落在 `work_dir` 内 →
    /// 普通文件 → `.html`/`.htm` → ≤20 MiB。任何一条不满足就抛错，
    /// 调用方只记日志（不崩、不给模块反馈）。
    private static func validatedPreviewURL(path: String, workDir: String) throws -> URL {
        let fail: (String) -> NSError = { NSError(
            domain: "dev.pally.preview",
            code: 1,
            userInfo: [NSLocalizedDescriptionKey: $0]
        ) }
        guard path.hasPrefix("/") else {
            throw fail("路径必须是绝对路径：\(path)")
        }
        let url = URL(fileURLWithPath: path).standardizedFileURL.resolvingSymlinksInPath()
        let base = URL(fileURLWithPath: workDir).standardizedFileURL.resolvingSymlinksInPath()
        guard isInside(url, of: base) else {
            throw fail("路径不在工作区（\(base.path)）内：\(path)")
        }
        var isDir: ObjCBool = false
        guard FileManager.default.fileExists(atPath: url.path, isDirectory: &isDir),
              !isDir.boolValue
        else {
            throw fail("不是普通文件：\(path)")
        }
        let ext = url.pathExtension.lowercased()
        guard ext == "html" || ext == "htm" else {
            throw fail("只支持 .html/.htm（收到 .\(ext)）：\(path)")
        }
        let attrs = try FileManager.default.attributesOfItem(atPath: url.path)
        let size = (attrs[.size] as? NSNumber)?.intValue ?? 0
        let limit = 20 * 1024 * 1024
        guard size <= limit else {
            throw fail("文件超过 20 MiB（\(size) 字节）：\(path)")
        }
        return url
    }

    /// URL 模式的校验：`http`（不是 https）→ host 必须是 loopback **字面量**
    /// （`127.0.0.1` / `::1`；拒绝 `localhost`、`0.0.0.0`、局域网 IP、DNS 名）
    /// → 端口显式且 1...65535 → 不允许 user/password。任何一条不满足就抛错，
    /// 调用方只记日志（不崩、不给模块反馈）。
    private static func validatedPreviewOrigin(_ raw: String) throws -> URL {
        let fail: (String) -> NSError = { NSError(
            domain: "dev.pally.preview",
            code: 2,
            userInfo: [NSLocalizedDescriptionKey: $0]
        ) }
        guard let comps = URLComponents(string: raw) else {
            throw fail("不是合法的 URL：\(raw)")
        }
        guard comps.scheme?.lowercased() == "http" else {
            throw fail("只支持 http loopback（收到 \(comps.scheme ?? "无 scheme")）：\(raw)")
        }
        guard comps.user == nil, comps.password == nil else {
            throw fail("URL 不允许带 user/password：\(raw)")
        }
        // URLComponents 的 IPv6 host 带方括号（`[::1]`），去掉再比字面量。
        var host = (comps.host ?? "").lowercased()
        if host.hasPrefix("["), host.hasSuffix("]") {
            host = String(host.dropFirst().dropLast())
        }
        guard host == "127.0.0.1" || host == "::1" else {
            throw fail("只允许 loopback 地址（127.0.0.1 / ::1）：\(raw)")
        }
        guard let port = comps.port, (1...65535).contains(port) else {
            throw fail("端口必须显式给出（1...65535）：\(raw)")
        }
        var canonical = comps
        canonical.scheme = "http"
        canonical.port = port
        guard let url = canonical.url else {
            throw fail("URL 无法规范化：\(raw)")
        }
        return url
    }

    /// `url` 是否落在目录 `dir` 内（不含 dir 本身）。
    private static func isInside(_ url: URL, of dir: URL) -> Bool {
        let file = url.standardizedFileURL.resolvingSymlinksInPath().pathComponents
        let base = dir.standardizedFileURL.resolvingSymlinksInPath().pathComponents
        guard file.count > base.count else { return false }
        return Array(file.prefix(base.count)) == base
    }

    private func pollCollaborationEvents() {
        let path = "v1/collaboration/events?after=\(collaborationSequence)&limit=100"
        IPCClient.shared.collaborationRequest(method: "GET", path: path, body: nil) { [weak self] result in
            guard let self, case .success(let raw) = result, let events = raw as? [[String: Any]] else { return }
            for event in events {
                guard let sequence = (event["sequence"] as? NSNumber)?.int64Value,
                      sequence > self.collaborationSequence else { continue }
                self.emitJSON("collaborationEvent", event)
                self.collaborationSequence = sequence
            }
        }
    }

    private func collaborationRequest(_ method: String, args: [String: Any]) {
        let requestId = args["requestId"] as? String ?? ""
        func segment(_ key: String) -> String? {
            guard let value = args[key] as? String, !value.isEmpty, value.count <= 128,
                  value.unicodeScalars.allSatisfy({ CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-_" )).contains($0) })
            else { return nil }
            return value
        }
        let group = segment("groupId")
        let assignment = segment("assignmentId")
        let route: (String, String, [String: Any]?)?
        func body(_ keys: [String]) -> [String: Any] {
            var value: [String: Any] = ["schema_version": 3]
            for key in keys { if let item = args[key] { value[key] = item } }
            return value
        }
        switch method {
        case "collaboration.groups.list": route = ("GET", "v1/collaboration/groups", nil)
        case "collaboration.groups.create": route = ("POST", "v1/collaboration/groups", body(["title", "memberIds", "idempotencyKey"]))
        case "collaboration.groups.get": route = group.map { ("GET", "v1/collaboration/groups/\($0)", nil) }
        case "collaboration.groups.messages.list": route = group.map { ("GET", "v1/collaboration/groups/\($0)/messages", nil) }
        case "collaboration.groups.messages.send": route = group.map { ("POST", "v1/collaboration/groups/\($0)/messages", body(["body", "attachmentIds", "idempotencyKey"])) }
        case "collaboration.assignments.list": route = group.map { ("GET", "v1/collaboration/groups/\($0)/tasks", nil) }
        case "collaboration.assignments.create": route = ("POST", "v1/collaboration/assignments", body(["groupId", "title", "recipientAgentId", "previewId", "idempotencyKey"]))
        case "collaboration.assignments.accept", "collaboration.assignments.decline":
            let suffix = method.hasSuffix("accept") ? "accept" : "decline"
            route = assignment.map { ("POST", "v1/collaboration/assignments/\($0)/\(suffix)", body(["idempotencyKey"])) }
        case "collaboration.assignments.delegate": route = assignment.map { ("POST", "v1/collaboration/assignments/\($0)/delegate", body(["groupId", "title", "recipientAgentId", "previewId", "idempotencyKey"])) }
        case "collaboration.assignments.cancel": route = assignment.map { ("POST", "v1/collaboration/assignments/\($0)/cancel", body(["groupId", "idempotencyKey"])) }
        case "collaboration.context.preview": route = group.map { _ in ("POST", "v1/collaboration/context/preview", body(["groupId", "recipientAgentId", "messageIds", "attachmentIds", "requestedActions"])) }
        case "collaboration.events.list":
            let after = max(0, (args["after"] as? NSNumber)?.int64Value ?? 0)
            let limit = min(200, max(1, (args["limit"] as? NSNumber)?.intValue ?? 100))
            var path = "v1/collaboration/events?after=\(after)&limit=\(limit)"
            if let group { path += "&group_id=\(group)" }
            route = ("GET", path, nil)
        default: route = nil
        }
        guard let route else {
            emitJSON("collaborationResult", ["requestId": requestId, "method": method, "ok": false, "code": "invalid_method", "retryable": false, "error": "invalid collaboration method or ID"])
            return
        }
        IPCClient.shared.collaborationRequest(method: route.0, path: route.1, body: route.2) { [weak self] result in
            guard let self else { return }
            switch result {
            case .success(let data): self.emitJSON("collaborationResult", ["requestId": requestId, "method": method, "ok": true, "data": data])
            case .failure(let error): self.emitJSON("collaborationResult", ["requestId": requestId, "method": method, "ok": false, "code": error.code ?? "network_failure", "retryable": error.retryable ?? true, "error": error.message])
            }
        }
    }

    private func poll() {
        pollCollaborationEvents()
        guard !polling else { return }
        polling = true
        // P1.12：启用健康连接时按节流间隔把 HRV 推给 CLI（内部自带节流）。
        HealthSync.shared.syncIfNeeded()
        // ADR-0043：CLI 在等定位就取一次位回传（内部自带去重与超时）。
        LocationSync.shared.pollIfNeeded()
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
        IPCClient.shared.snapshotDict { [weak self] result in
            guard let self else { return }
            self.polling = false
            if case .success(var obj) = result {
                self.deliverNotifications()
                // health / location 不是 CLI 的数据源（HealthKit 与 CoreLocation
                // 都在本壳），直接注入字典的 connectors 段，零额外 JSON 反序列化。
                Self.injectHostConnectors(&obj)
                var changed: [String: Any] = [:]
                for (key, value) in obj {
                    let segData = (try? JSONSerialization.data(
                        withJSONObject: [key: value], options: [.sortedKeys]
                    )) ?? Data()
                    if self.lastSegmentBytes[key] != segData {
                        self.lastSegmentBytes[key] = segData
                        changed[key] = value
                    }
                }
                if !self.snapshotPrimed {
                    self.snapshotPrimed = true
                    if let data = try? JSONSerialization.data(withJSONObject: obj),
                       let json = String(data: data, encoding: .utf8) {
                        self.ctx.emit("snapshot", json)
                    }
                } else if !changed.isEmpty {
                    if let data = try? JSONSerialization.data(withJSONObject: changed),
                       let json = String(data: data, encoding: .utf8) {
                        self.ctx.emit("snapshotDelta", json)
                    }
                } else {
                    self.ctx.emit(
                        "heartbeat",
                        String(Int(Date().timeIntervalSince1970 * 1000))
                    )
                }
            }
        }
    }

    /// 快照 connectors 段原地注入/覆盖本壳持有的两项（连接态以本壳的标记为准）：
    /// `health`（P1.12）与 `location`（ADR-0043）。
    private static func injectHostConnectors(_ obj: inout [String: Any]) {
        var connectors = (obj["connectors"] as? [String: Any]) ?? [:]
        var list = (connectors["connectors"] as? [[String: Any]]) ?? []
        let entries: [[String: Any]] = [
            ["id": "health", "connected": HealthSync.shared.isEnabled],
            ["id": "location", "connected": LocationSync.shared.isEnabled],
        ]
        for entry in entries {
            let id = entry["id"] as? String
            if let idx = list.firstIndex(where: { ($0["id"] as? String) == id }) {
                list[idx] = entry
            } else {
                list.append(entry)
            }
        }
        connectors["connectors"] = list
        obj["connectors"] = connectors
    }
}
