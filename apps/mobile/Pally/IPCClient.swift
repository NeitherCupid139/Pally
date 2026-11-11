import Foundation

/// 本地 IPC 客户端（iOS 壳侧）—— 只连 `pally serve`。
///
/// 壳里零业务逻辑：风险判定、参数哈希、状态转移全在 `pally` CLI；
/// 这里只负责把请求发过去、把结果交回界面。
///
/// 原生专用接口（`approval.*` / `secret.set` / `secret.clear`）必须带
/// `x-pally-native: 1`（P0.11：不对 TSX 模块开放）。
struct IPCError: Error { let message: String }

final class IPCClient {
    static let shared = IPCClient()

    private let base: URL

    /// 换票单飞：首轮快照会并发发 8 个请求，若缓存票据为空，**每个**都会去
    /// `POST /v1/auth/ticket`（实测一次 8 个相同请求）。这里把并发请求合并成
    /// 一次换票，其余等待同一个结果。
    private let ticketLock = NSLock()
    private var ticketInFlight = false
    private var ticketWaiters: [(Result<String, IPCError>) -> Void] = []

    /// 云端 Relay 回退（P1.1/P1.2，与 macOS 壳同语义）：本机不可达时经
    /// `{base}/c/{agent}{path}` 访问远端 agent。配置在原生「连接」页（UserDefaults）。
    private struct Relay {
        let base: URL
        let agent: String
        let token: String
    }

    /// 端点与设备凭据来自原生连接设置（UserDefaults，见 ConnectionViewController）。
    init() {
        let d = UserDefaults.standard
        let raw = d.string(forKey: "pally.ipc.baseURL") ?? "http://127.0.0.1:8787"
        base = URL(string: raw) ?? URL(string: "http://127.0.0.1:8787")!
    }

    /// 读 Relay 配置；三项齐备才算配置完成。
    private var relay: Relay? {
        let d = UserDefaults.standard
        guard
            let raw = d.string(forKey: "pally.relay.base"),
            let url = URL(string: raw),
            let agent = d.string(forKey: "pally.relay.agent"), !agent.isEmpty,
            let token = d.string(forKey: "pally.relay.token"), !token.isEmpty
        else { return nil }
        return Relay(base: url, agent: agent, token: token)
    }

    /// 拼 URL。`path` 可能**带查询串**（如 `v1/approval/list?id=%25`）——
    /// 不能用 `appendingPathComponent`（它会把 `?` 编码成 `%3F`，实测请求落到
    /// 404，审批列表永远空）。
    private func url(_ base: URL, _ path: String) -> URL {
        URL(string: path, relativeTo: base) ?? base.appendingPathComponent(path)
    }

    /// 先解析出可用凭据（缓存的短期票据，或凭 device 凭据换一张新的），
    /// 再发真正的请求。票据只在内存/UserDefaults 里短存，凭据错误立即上抛。
    private func withToken(
        _ onToken: @escaping (String) -> Void,
        onFailure: @escaping (IPCError) -> Void
    ) {
        let d = UserDefaults.standard
        if let cached = d.string(forKey: "pally.device.ticket"),
           let exp = d.object(forKey: "pally.device.ticketExp") as? Double,
           exp > Date().timeIntervalSince1970 + 60 {
            onToken(cached)
            return
        }
        guard
            let deviceId = d.string(forKey: "pally.device.id"), !deviceId.isEmpty,
            let secret = d.string(forKey: "pally.device.secret"), !secret.isEmpty
        else {
            onFailure(IPCError(
                message: "未配置设备凭据 —— 先在电脑上 `pally device register \"<设备名>\"`，再到「连接」里填写"
            ))
            return
        }

        // 已有在途换票 → 挂到等待队列，避免并发重复换票。
        ticketLock.lock()
        if ticketInFlight {
            ticketWaiters.append { r in
                switch r {
                case .success(let t): onToken(t)
                case .failure(let e): onFailure(e)
                }
            }
            ticketLock.unlock()
            return
        }
        ticketInFlight = true
        ticketLock.unlock()

        func finish(_ result: Result<String, IPCError>) {
            ticketLock.lock()
            let waiters = ticketWaiters
            ticketWaiters.removeAll()
            ticketInFlight = false
            ticketLock.unlock()
            switch result {
            case .success(let t): onToken(t)
            case .failure(let e): onFailure(e)
            }
            waiters.forEach { $0(result) }
        }
        var req = URLRequest(url: base.appendingPathComponent("v1/auth/ticket"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(
            withJSONObject: ["device_id": deviceId, "device_secret": secret]
        )
        URLSession.shared.dataTask(with: req) { data, _, error in
            if let error {
                finish(.failure(IPCError(message: "换票失败：\(error.localizedDescription)")))
                return
            }
            guard
                let data,
                let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                (obj["status"] as? String) == "ok",
                let ticket = (obj["data"] as? [String: Any])?["ticket"] as? String,
                let exp = (obj["data"] as? [String: Any])?["expires_at"] as? Double
            else {
                finish(.failure(IPCError(message: "换票失败：设备凭据无效或已撤销")))
                return
            }
            d.set(ticket, forKey: "pally.device.ticket")
            d.set(exp / 1000.0, forKey: "pally.device.ticketExp")
            finish(.success(ticket))
        }
        .resume()
    }

    private func request(
        _ method: String,
        _ path: String,
        body: [String: Any]? = nil,
        nativeOnly: Bool,
        timeout: TimeInterval? = nil,
        completion: @escaping (Result<[String: Any], IPCError>) -> Void
    ) {
        withToken(
            { [weak self] token in
                self?.fire(method, path, body: body, nativeOnly: nativeOnly, token: token,
                           timeout: timeout, completion: completion)
            },
            onFailure: { [weak self] failure in
                // 没配设备凭据但有 Relay：直接走云端（Relay 凭据足够）。
                if let self, let relay = self.relay {
                    self.fireRelay(
                        relay, method, path, body: body, nativeOnly: nativeOnly,
                        timeout: timeout, completion: completion
                    )
                    return
                }
                completion(.failure(failure))
            }
        )
    }

    private func fire(
        _ method: String,
        _ path: String,
        body: [String: Any]?,
        nativeOnly: Bool,
        token: String,
        timeout: TimeInterval?,
        completion: @escaping (Result<[String: Any], IPCError>) -> Void
    ) {
        var req = URLRequest(url: url(base, path))
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(token, forHTTPHeaderField: "x-pally-token")
        if let timeout { req.timeoutInterval = timeout }
        if nativeOnly {
            // 纵深防御：TSX 模块没有 loopback 网络，也不得携带这个头。
            req.setValue("1", forHTTPHeaderField: "x-pally-native")
        }
        if let body {
            req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        }
        URLSession.shared.dataTask(with: req) { data, _, error in
            if let error {
                // 本机不可达且有 Relay 配置 → 回退云端（与 macOS `ipc.rs` 同语义）。
                if let relay = self.relay {
                    self.fireRelay(
                        relay, method, path, body: body, nativeOnly: nativeOnly,
                        timeout: timeout, completion: completion
                    )
                    return
                }
                completion(.failure(IPCError(
                    message: "连不上 pally（先在电脑上 `pally serve`）：\(error.localizedDescription)"
                )))
                return
            }
            guard
                let data,
                let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
            else {
                completion(.failure(IPCError(message: "响应不是 JSON")))
                return
            }
            if (obj["status"] as? String) == "err" {
                let msg = ((obj["error"] as? [String: Any])?["message"] as? String) ?? "未知错误"
                completion(.failure(IPCError(message: msg)))
                return
            }
            completion(.success(obj))
        }
        .resume()
    }

    /// 云端回退：HTTPS 经 Relay 的 `/c/<agent><path>`（TunnelDO 透传同一契约）。
    /// 鉴权用 Relay 凭据（`x-pally-token` = relay token、`x-pally-device` = agent），
    /// 不再走设备换票。
    private func fireRelay(
        _ relay: Relay,
        _ method: String,
        _ path: String,
        body: [String: Any]?,
        nativeOnly: Bool,
        timeout: TimeInterval?,
        completion: @escaping (Result<[String: Any], IPCError>) -> Void
    ) {
        let suffix = path.hasPrefix("/") ? path : "/" + path
        guard let target = URL(string: "/c/\(relay.agent)\(suffix)", relativeTo: relay.base) else {
            completion(.failure(IPCError(message: "Relay 地址不合法")))
            return
        }
        var req = URLRequest(url: target)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(relay.token, forHTTPHeaderField: "x-pally-token")
        req.setValue(relay.agent, forHTTPHeaderField: "x-pally-device")
        if let timeout { req.timeoutInterval = timeout }
        if nativeOnly {
            req.setValue("1", forHTTPHeaderField: "x-pally-native")
        }
        if let body {
            req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        }
        URLSession.shared.dataTask(with: req) { data, _, error in
            if let error {
                completion(.failure(IPCError(message: "Relay 请求失败：\(error.localizedDescription)")))
                return
            }
            guard
                let data,
                let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
            else {
                completion(.failure(IPCError(message: "Relay 响应不是 JSON")))
                return
            }
            if (obj["status"] as? String) == "err" {
                let msg = ((obj["error"] as? [String: Any])?["message"] as? String) ?? "未知错误"
                completion(.failure(IPCError(message: msg)))
                return
            }
            completion(.success(obj))
        }
        .resume()
    }

    struct Approval {
        let id: String
        let action: String
        let resource: String
        let risk: String
        let hash: String
        let requiresSecondFactor: Bool
        let expiresAt: Double
    }

    func listApprovals(completion: @escaping (Result<[Approval], IPCError>) -> Void) {
        // `id=%25` 即 `id=%`：待审批清单取全部任务（通配）。
        request("GET", "v1/approval/list?id=%25", nativeOnly: false) { result in
            switch result {
            case .failure(let e):
                completion(.failure(e))
            case .success(let obj):
                let items = (obj["data"] as? [[String: Any]]) ?? []
                let list = items.map {
                    Approval(
                        id: $0["id"] as? String ?? "",
                        action: $0["action"] as? String ?? "?",
                        resource: $0["resource"] as? String ?? "(无资源)",
                        risk: $0["risk"] as? String ?? "?",
                        hash: $0["normalized_parameters_hash"] as? String ?? "?",
                        requiresSecondFactor: $0["requires_second_factor"] as? Bool ?? false,
                        expiresAt: $0["expires_at"] as? Double ?? 0
                    )
                }
                completion(.success(list))
            }
        }
    }

    /// 审批决定。`secondFactor` 由原生采集（Face ID / 密码 / 安全输入），
    /// CLI 只在 R3 时要求它存在。
    func decide(
        approvalId: String,
        approved: Bool,
        secondFactor: String?,
        completion: @escaping (Result<Void, IPCError>) -> Void
    ) {
        var body: [String: Any] = [
            "schema_version": 2,
            "idempotency_key": "decide-\(approvalId)-\(approved ? "approve" : "deny")",
            "client": "ios-native",
            "approval_id": approvalId,
            "approved": approved,
        ]
        if approved, let secondFactor {
            body["second_factor"] = secondFactor
        } else if !approved {
            body["reason"] = "用户在原生审批界面拒绝"
        }
        request("POST", "v1/approval/decide", body: body, nativeOnly: true) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success: completion(.success(()))
            }
        }
    }

    struct SecretStatus {
        let configured: Bool
        let length: Int?
        let backend: String
    }

    func secretStatus(completion: @escaping (Result<SecretStatus, IPCError>) -> Void) {
        request("GET", "v1/secret/status", nativeOnly: false) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj):
                let d = (obj["data"] as? [String: Any]) ?? [:]
                completion(.success(SecretStatus(
                    configured: d["configured"] as? Bool ?? false,
                    length: d["length"] as? Int,
                    backend: d["backend"] as? String ?? "?"
                )))
            }
        }
    }

    func setSecret(_ value: String, completion: @escaping (Result<Void, IPCError>) -> Void) {
        let body: [String: Any] = [
            "schema_version": 2,
            "idempotency_key": "secret-set-\(Int(Date().timeIntervalSince1970 * 1000))",
            "client": "ios-native",
            "value": value,
        ]
        request("POST", "v1/secret/set", body: body, nativeOnly: true) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success: completion(.success(()))
            }
        }
    }

    func clearSecret(completion: @escaping (Result<Void, IPCError>) -> Void) {
        let body: [String: Any] = [
            "schema_version": 2,
            "idempotency_key": "secret-clear-\(Int(Date().timeIntervalSince1970 * 1000))",
            "client": "ios-native",
        ]
        request("POST", "v1/secret/clear", body: body, nativeOnly: true) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success: completion(.success(()))
            }
        }
    }

    // ---------- P0.13 模型配置一键导入 ----------

    /// 扫描本机其他工具（pi / OpenCode / Codex）的模型配置。结果不含密钥。
    /// 返回原始 data（数组），序列化后经桥 emit 给模块。
    func modelImportScan(completion: @escaping (Result<[[String: Any]], IPCError>) -> Void) {
        request("GET", "v1/model/import/scan", nativeOnly: true) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj): completion(.success((obj["data"] as? [[String: Any]]) ?? []))
            }
        }
    }

    /// 应用一条导入（密钥直写 Keychain，不经界面）。
    func modelImportApply(
        id: String, completion: @escaping (Result<[String: Any], IPCError>) -> Void
    ) {
        let body: [String: Any] = [
            "schema_version": 2,
            "idempotency_key": "model-import-\(id)-\(Int(Date().timeIntervalSince1970 * 1000))",
            "client": "ios-bridge",
            "id": id,
        ]
        request("POST", "v1/model/import/apply", body: body, nativeOnly: true) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj):
                completion(.success((obj["data"] as? [String: Any]) ?? [:]))
            }
        }
    }

    // ---------- 账户（Better Auth，直连 OAuth）----------

    /// 发起登录：CLI 建本机回环监听并返回 provider 授权页地址。
    func accountLoginStart(
        provider: String,
        completion: @escaping (Result<[String: Any], IPCError>) -> Void
    ) {
        request("POST", "v1/account/login/start", body: ["provider": provider], nativeOnly: true) {
            result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj):
                completion(.success((obj["data"] as? [String: Any]) ?? [:]))
            }
        }
    }

    /// 取消在途登录：关掉 CLI 的回环监听（已写入的会话不动）。
    func accountLoginCancel(completion: @escaping (Result<Void, IPCError>) -> Void) {
        request("POST", "v1/account/login/cancel", body: [:], nativeOnly: true) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success: completion(.success(()))
            }
        }
    }

    func accountLogout(completion: @escaping (Result<Void, IPCError>) -> Void) {
        request("POST", "v1/account/logout", body: [:], nativeOnly: true) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success: completion(.success(()))
            }
        }
    }

    // ---------- P0.9 联调：宿主桥的数据面 ----------

    func taskList(completion: @escaping (Result<[[String: Any]], IPCError>) -> Void) {
        request("GET", "v1/task/list", nativeOnly: false) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj):
                if let dict = obj["data"] as? [String: Any], let list = dict["tasks"] as? [[String: Any]] {
                    completion(.success(list))
                } else if let list = obj["data"] as? [[String: Any]] {
                    completion(.success(list))
                } else {
                    completion(.success([]))
                }
            }
        }
    }

    func approvalListRaw(completion: @escaping (Result<[[String: Any]], IPCError>) -> Void) {
        request("GET", "v1/approval/list?id=%25", nativeOnly: false) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj): completion(.success((obj["data"] as? [[String: Any]]) ?? []))
            }
        }
    }

    /// 发一条聊天消息（`task.chat`）：CLI 自己判定并入当前任务还是新建任务。
    ///
    /// `title` 带 `bot:<id>:<prompt>` 前缀（与桌面桥同形）：UI 靠它把任务与
    /// 会话绑定——回填助手回复、清除排队项、引导/取消都依赖这个标记。
    func createTask(
        prompt: String,
        botId: String?,
        mode: String = "queue",
        completion: @escaping (Result<Void, IPCError>) -> Void
    ) {
        let title: String
        if let botId, !botId.isEmpty {
            title = mode == "steer" ? "bot:\(botId):[steer]:\(prompt)" : "bot:\(botId):\(prompt)"
        } else {
            title = prompt
        }
        let body: [String: Any] = [
            "schema_version": 2,
            // 稳定幂等键：同一（bot, prompt, mode）重试复用，避免重复建任务。
            "idempotency_key": "bridge-chat-\(Int(Date().timeIntervalSince1970 / 60))-\(stableHash("\(botId ?? ""):\(prompt):\(mode)"))",
            "client": "ios-bridge",
            "prompt": prompt,
            "bot_id": botId ?? NSNull(),
            "title": title,
            "mode": mode,
        ]
        request("POST", "v1/task/chat", body: body, nativeOnly: false) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success: completion(.success(()))
            }
        }
    }

    /// 稳定字符串哈希（FNV-1a 64，只用于幂等键命名，不作安全凭证）。
    private func stableHash(_ s: String) -> String {
        var h: UInt64 = 0xcbf29ce484222325
        for b in s.utf8 {
            h ^= UInt64(b)
            h = h &* 0x100000001b3
        }
        return String(h, radix: 16)
    }

    /// 清除某任务的对话 session（UI `clearSession`）。
    func clearSession(_ taskId: String, completion: @escaping (Result<Void, IPCError>) -> Void) {
        let body: [String: Any] = [
            "schema_version": 2,
            "idempotency_key": "clear-session-\(taskId)",
            "client": "ios-bridge",
            "task_id": taskId,
        ]
        request("POST", "v1/task/session/clear", body: body, nativeOnly: false) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success: completion(.success(()))
            }
        }
    }

    /// 轻量同步探测：全局流里**最新**一条事件的 `event_id`（P1.3，与桌面桥同形）。
    ///
    /// 用 `sync/latest` 而不是 `sync/events?limit=1`：后者是升序偏移分页，
    /// `limit=1` 返回**最旧**一条，游标永远不前进（实测会导致界面冻结）。
    ///
    /// 返回值：`.success(nil)` = 事件表为空（全新安装，仍只拉一次全量）；
    /// `.failure` = CLI 不可达。
    func syncProbe(completion: @escaping (Result<String?, IPCError>) -> Void) {
        request("GET", "v1/sync/latest", nativeOnly: false) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj):
                completion(.success((obj["data"] as? [String: Any])?["event_id"] as? String))
            }
        }
    }

    // ---------- 与 shared/ui 的 `bridgeCommand` 对齐（缺一个＝该动作在 iOS 上静默失效） ----------

    private func nowMs() -> Int { Int(Date().timeIntervalSince1970 * 1000) }

    /// 取消任务（UI `cancelTask`）。
    func cancelTask(_ taskId: String, completion: @escaping (Result<Void, IPCError>) -> Void) {
        let body: [String: Any] = [
            "schema_version": 2,
            "idempotency_key": "cancel-\(taskId)-\(nowMs())",
            "client": "ios-bridge",
            "task_id": taskId,
        ]
        request("POST", "v1/task/cancel", body: body, nativeOnly: false) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success: completion(.success(()))
            }
        }
    }

    /// 引导运行中的任务（UI `steerTask`）。
    func steerTask(_ taskId: String, completion: @escaping (Result<Void, IPCError>) -> Void) {
        let body: [String: Any] = [
            "schema_version": 2,
            "idempotency_key": "steer-\(taskId)-\(nowMs())",
            "client": "ios-bridge",
            "task_id": taskId,
        ]
        request("POST", "v1/task/steer", body: body, nativeOnly: false) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success: completion(.success(()))
            }
        }
    }

    /// 连接器授权（UI `connectorConnect`）：参数原样转发给 CLI。
    func connectorConnect(
        _ args: [String: Any], completion: @escaping (Result<[String: Any], IPCError>) -> Void
    ) {
        request("POST", "v1/connector/connect", body: args, nativeOnly: false) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj):
                completion(.success((obj["data"] as? [String: Any]) ?? [:]))
            }
        }
    }

    /// 某个连接器是否已连接（浏览器授权流程的轮询用）。
    ///
    /// CLI 那边是「先返回授权页地址、后台等回环回调」：宿主只能反复查
    /// `GET /v1/connectors` 来判断回调是否落地，不能把一次请求挂 300s。
    func connectorConnected(
        id: String, completion: @escaping (Result<Bool, IPCError>) -> Void
    ) {
        request("GET", "v1/connectors", nativeOnly: false) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let data):
                let list = (data["connectors"] as? [[String: Any]]) ?? []
                let row = list.first { ($0["id"] as? String) == id }
                completion(.success((row?["connected"] as? Bool) ?? false))
            }
        }
    }

    /// 断开连接器授权（UI `connectorDisconnect`）。
    func connectorDisconnect(
        _ args: [String: Any], completion: @escaping (Result<[String: Any], IPCError>) -> Void
    ) {
        request("POST", "v1/connector/disconnect", body: args, nativeOnly: false) {
            result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj):
                completion(.success((obj["data"] as? [String: Any]) ?? [:]))
            }
        }
    }

    /// 任务详情（UI `taskDetail`）：`{task, events}`——与桌面桥同形。
    ///
    /// `TaskDetailPage` 同时读任务视图与审计事件；只回 `task` 会让「审计记录」
    /// 永远显示「暂无审计事件。」（实测）。
    func taskDetail(
        _ taskId: String, completion: @escaping (Result<[String: Any], IPCError>) -> Void
    ) {
        let encoded = taskId.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? taskId
        let group = DispatchGroup()
        let lock = NSLock()
        var task: [String: Any]?
        var events: Any = NSNull()
        var failure: IPCError?

        group.enter()
        request("GET", "v1/task/show?id=\(encoded)", nativeOnly: false) { result in
            lock.lock()
            switch result {
            case .success(let obj): task = obj["data"] as? [String: Any]
            case .failure(let e): failure = failure ?? e
            }
            lock.unlock(); group.leave()
        }
        group.enter()
        request("GET", "v1/audit/list?id=\(encoded)", nativeOnly: false) { result in
            lock.lock()
            switch result {
            case .success(let obj): events = obj["data"] ?? NSNull()
            case .failure(let e): failure = failure ?? e
            }
            lock.unlock(); group.leave()
        }
        group.notify(queue: .main) {
            lock.lock()
            let t = task, ev = events, f = failure
            lock.unlock()
            if let f { completion(.failure(f)); return }
            completion(.success(["task": t ?? [:], "events": ev]))
        }
    }

    /// 建议决定（UI `suggestDecide`；原生专用接口）。
    func suggestDecide(
        id: String, decision: String, completion: @escaping (Result<Void, IPCError>) -> Void
    ) {
        let body: [String: Any] = [
            "schema_version": 2,
            "idempotency_key": "suggest-\(id)-\(nowMs())",
            "client": "ios-native",
            "id": id,
            "decision": decision,
        ]
        request("POST", "v1/suggest/decide", body: body, nativeOnly: true) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success: completion(.success(()))
            }
        }
    }

    /// 联邦收件箱条目标记已读（UI `fedMarkRead`；不删除数据）。
    func fedMarkRead(_ messageId: String, completion: @escaping (Result<Void, IPCError>) -> Void) {
        let body: [String: Any] = [
            "schema_version": 2,
            "idempotency_key": "fed-mark-\(messageId)-\(nowMs())",
            "client": "ios-bridge",
            "message_id": messageId,
        ]
        request("POST", "v1/federation/mark-read", body: body, nativeOnly: true) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success: completion(.success(()))
            }
        }
    }

    /// 该对端的有效规则（联邦面板用；`federation/peers` 的 data）。
    func federationPeers(completion: @escaping (Result<[String: Any], IPCError>) -> Void) {
        request("GET", "v1/federation/peers", nativeOnly: false) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj):
                completion(.success((obj["data"] as? [String: Any]) ?? [:]))
            }
        }
    }

    /// 多接收方共享（UI `fedShare`）：壳只转发意图，授权判定全在 CLI。
    func fedShare(
        peers: [String],
        fields: [String: Any],
        ttl: Int = 600,
        completion: @escaping (Result<[String: Any], IPCError>) -> Void
    ) {
        let body: [String: Any] = [
            "schema_version": 2,
            "idempotency_key": "fed-share-\(nowMs())",
            "client": "ios-bridge",
            "peers": peers,
            "fields": fields,
            "ttl": ttl,
        ]
        request("POST", "v1/federation/share", body: body, nativeOnly: true) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj):
                completion(.success((obj["data"] as? [String: Any]) ?? [:]))
            }
        }
    }

    /// 健康样本推送（P1.12 心情 ← HRV + 心率 / 睡眠同一管线；端点原生专用）：
    /// metric 指明指标（hrv_sdnn / resting_hr / sleep_minutes），
    /// samples = [[样本结束时间毫秒, 数值], ...]。
    func healthSync(
        metric: String,
        samples: [[Double]],
        completion: @escaping (Result<[String: Any], IPCError>) -> Void
    ) {
        let body: [String: Any] = [
            "schema_version": 2,
            "idempotency_key": "health-sync-\(nowMs())",
            "client": "ios-bridge",
            "metric": metric,
            "samples": samples,
        ]
        request("POST", "v1/connector/health/sync", body: body, nativeOnly: true) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj): completion(.success((obj["data"] as? [String: Any]) ?? [:]))
            }
        }
    }

    /// `GET /v1/resources` —— 这台机器上的资源事实（只读）。
    /// `storage.work_dir` 是宿主预览产物时的工作区边界（CLI 侧新增字段）。
    func resources(completion: @escaping (Result<[String: Any], IPCError>) -> Void) {
        request("GET", "v1/resources", nativeOnly: false) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj): completion(.success((obj["data"] as? [String: Any]) ?? [:]))
            }
        }
    }

    /// 设置页 MCP / 技能配置的通用通道：宿主把 op 映射成 v1 端点与 body，
    /// 原样取回 `data`（数组 / 对象皆可），失败如实带回 message。
    /// 与桌面桥同纪律：nativeOnly = true（模块本身没有 loopback 能力）。
    func settingsRequest(
        method: String,
        path: String,
        body: [String: Any]?,
        completion: @escaping (Result<Any, IPCError>) -> Void
    ) {
        request(method, path, body: body, nativeOnly: true) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj): completion(.success(obj["data"] ?? NSNull()))
            }
        }
    }

    /// bot 查询串按 UTF-8 字节百分号编码（与桌面桥同口径）。
    static func percentEncodedBot(_ raw: String) -> String {
        let allowed = CharacterSet(charactersIn:
            "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.")
        return raw.addingPercentEncoding(withAllowedCharacters: allowed) ?? ""
    }

    func modelProfiles(completion: @escaping (Result<Any, IPCError>) -> Void) {
        request("GET", "v1/model/profiles", nativeOnly: true) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj): completion(.success(obj["data"] ?? NSNull()))
            }
        }
    }

    func usageDaily(
        botId: String, days: Int, completion: @escaping (Result<Any, IPCError>) -> Void
    ) {
        let clamped = min(max(days, 1), 3650)
        var path = "v1/usage/daily?days=\(clamped)"
        if !botId.isEmpty {
            path += "&bot=\(Self.percentEncodedBot(botId))"
        }
        request("GET", path, nativeOnly: false) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj): completion(.success(obj["data"] ?? NSNull()))
            }
        }
    }

    func soulGet(botId: String, completion: @escaping (Result<Any, IPCError>) -> Void) {
        request("GET", "v1/soul?bot=\(Self.percentEncodedBot(botId))", nativeOnly: false) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj):
                completion(.success((obj["data"] as? [String: Any])?["content"] ?? NSNull()))
            }
        }
    }

    func soulSet(
        botId: String, content: String, completion: @escaping (Result<Void, IPCError>) -> Void
    ) {
        request("POST", "v1/soul/set", body: ["bot": botId, "content": content], nativeOnly: false) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success: completion(.success(()))
            }
        }
    }

    /// 浏览器 + 桌面两个观察面合并成一个列表（与桌面桥 `spawn_browser_poll` 同形）。
    func browserSessionRows(completion: @escaping (Result<[[String: Any]], IPCError>) -> Void) {
        let group = DispatchGroup()
        let lock = NSLock()
        var rows: [[String: Any]] = []
        var failure: IPCError?
        for path in ["v1/browser/sessions", "v1/desktop/sessions"] {
            group.enter()
            request("GET", path, nativeOnly: false) { result in
                lock.lock()
                switch result {
                case .success(let obj):
                    if let list = (obj["data"] as? [String: Any])?["sessions"] as? [[String: Any]] {
                        rows.append(contentsOf: list)
                    }
                case .failure(let e):
                    if path == "v1/browser/sessions" { failure = failure ?? e }
                }
                lock.unlock()
                group.leave()
            }
        }
        group.notify(queue: .main) {
            lock.lock()
            let f = failure
            let r = rows
            lock.unlock()
            if let f {
                completion(.failure(f))
                return
            }
            completion(.success(r.sorted {
                (($0["updated_at"] as? NSNumber)?.doubleValue ?? 0)
                    > (($1["updated_at"] as? NSNumber)?.doubleValue ?? 0)
            }))
        }
    }

    /// 通知 feed（原生专用）：只取未投递行。
    func pendingNotifications(completion: @escaping (Result<[[String: Any]], IPCError>) -> Void) {
        request("GET", "v1/notifications/pending?limit=20", nativeOnly: true) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj):
                let list = (obj["data"] as? [String: Any])?["notifications"] as? [[String: Any]]
                completion(.success(list ?? []))
            }
        }
    }

    func ackNotifications(ids: [String], completion: @escaping (Result<Void, IPCError>) -> Void) {
        request("POST", "v1/notifications/ack", body: ["ids": ids], nativeOnly: true) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success: completion(.success(()))
            }
        }
    }

    /// ASR 端点统一带原生专用头；`data` 对象原样交回调用方。
    func asrRequest(
        _ method: String,
        _ path: String,
        body: [String: Any]? = nil,
        timeout: TimeInterval? = nil,
        completion: @escaping (Result<[String: Any], IPCError>) -> Void
    ) {
        request(method, path, body: body, nativeOnly: true, timeout: timeout) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj): completion(.success((obj["data"] as? [String: Any]) ?? [:]))
            }
        }
    }

    /// 快照（任务 + 待审批）的 JSON 字符串——宿主桥 `emit("snapshot", …)` 的载荷。
    /// 任一请求失败都返回失败；CLI 未运行时轮询方静默跳过。
    func snapshot(completion: @escaping (Result<String, IPCError>) -> Void) {
        // 与桌面桥**同形**：十三段（tasks / approvals / suggestions /
        // federation_inbox / federation_peers / mail / reminders / calendar / resources /
        // deliverables / account / connectors / notifications）。
        // 前两段失败即整份失败（界面数据源坏了要报）；其余为可选增强，
        // 失败退化为 null（与 `apps/desktop/src/bridge.rs::build_snapshot` 一致）。
        let group = DispatchGroup()
        let lock = NSLock()
        var tasks: Any = NSNull()
        var approvals: Any = NSNull()
        var requiredFailure: IPCError?
        var optional: [String: Any] = [:]
        let optionalPaths: [(String, String)] = [
            ("suggestions", "v1/suggest/list?limit=20"),
            ("federation_inbox", "v1/federation/inbox?limit=20"),
            ("federation_peers", "v1/federation/peers"),
            ("mail", "v1/connector/mail/list?limit=5&unread_only=true"),
            ("reminders", "v1/connector/reminders/list?limit=10"),
            ("calendar", "v1/connector/calendar/list?limit=10"),
            ("resources", "v1/resources"),
            ("account", "v1/account/session"),
            ("connectors", "v1/connectors"),
            ("deliverables", "v1/deliverables"),
        ]

        group.enter()
        taskList { result in
            lock.lock()
            switch result {
            case .success(let list): tasks = list
            case .failure(let e): requiredFailure = requiredFailure ?? e
            }
            lock.unlock()
            group.leave()
        }
        group.enter()
        approvalListRaw { result in
            lock.lock()
            switch result {
            case .success(let list): approvals = list
            case .failure(let e): requiredFailure = requiredFailure ?? e
            }
            lock.unlock()
            group.leave()
        }
        for (key, path) in optionalPaths {
            group.enter()
            request("GET", path, nativeOnly: false) { result in
                lock.lock()
                if case .success(let obj) = result {
                    optional[key] = obj["data"] ?? NSNull()
                } else {
                    optional[key] = NSNull()
                }
                lock.unlock()
                group.leave()
            }
        }
        // 通知 feed 是原生专用端点（缺 x-pally-native 会被 CLI 403），单独发。
        // 快照里只放数组本体，与桌面桥的 `notifications` 段同形。
        group.enter()
        request("GET", "v1/notifications/pending?limit=20", nativeOnly: true) { result in
            lock.lock()
            switch result {
            case .success(let obj):
                let list = (obj["data"] as? [String: Any])?["notifications"] as? [Any]
                optional["notifications"] = list ?? []
            case .failure:
                optional["notifications"] = NSNull()
            }
            lock.unlock()
            group.leave()
        }

        group.notify(queue: .main) {
            lock.lock()
            let failure = requiredFailure
            let t = tasks
            let a = approvals
            let opt = optional
            lock.unlock()
            if let failure {
                completion(.failure(failure))
                return
            }
            var obj: [String: Any] = ["tasks": t, "approvals": a]
            for (key, value) in opt {
                obj[key] = value
            }
            guard
                let data = try? JSONSerialization.data(withJSONObject: obj),
                let json = String(data: data, encoding: .utf8)
            else {
                completion(.failure(IPCError(message: "快照序列化失败")))
                return
            }
            completion(.success(json))
        }
    }

}
