import CryptoKit
import Foundation

/// 本地 IPC 客户端（iOS 壳侧）—— 只连 `pally serve`。
///
/// 壳里零业务逻辑：风险判定、参数哈希、状态转移全在 `pally` CLI；
/// 这里只负责把请求发过去、把结果交回界面。
///
/// 原生专用接口（`approval.*` / `secret.set` / `secret.clear`）必须带
/// `x-pally-native: 1`（P0.11：不对 TSX 模块开放）。
struct IPCError: Error {
    let message: String
    let code: String?
    let retryable: Bool?
    init(message: String, code: String? = nil, retryable: Bool? = nil) {
        self.message = message
        self.code = code
        self.retryable = retryable
    }
}

final class IPCClient {
    static let shared = IPCClient()

    private var base: URL {
        let raw = UserDefaults.standard.string(forKey: "pally.ipc.baseURL") ?? "http://127.0.0.1:8787"
        return URL(string: raw) ?? URL(string: "http://127.0.0.1:8787")!
    }

    /// 换票单飞：首轮快照会并发发 8 个请求，若缓存票据为空，**每个**都会去
    /// `POST /v1/auth/ticket`（实测一次 8 个相同请求）。这里把并发请求合并成
    /// 一次换票，其余等待同一个结果。
    private let ticketLock = NSLock()
    private let credentialLock = NSLock()
    private var ticketInFlight = false
    private var ticketWaiters: [(Result<String, IPCError>) -> Void] = []
    private var cachedTicket: String?
    private var ticketExpiresAt: TimeInterval = 0

    /// 云端 Relay 回退（P1.1/P1.2，与 macOS 壳同语义）：本机不可达时经
    /// `{base}/c/{agent}{path}` 访问远端 agent。配置在原生「连接」页（UserDefaults）。
    private struct Relay {
        let base: URL
        let agent: String
        let token: String?
    }

    private var deviceCredentials: DeviceCredentials? {
        credentialLock.lock()
        defer { credentialLock.unlock() }
        let defaults = UserDefaults.standard
        if let stored = try? DeviceCredentialStore.loadDevice() {
            defaults.removeObject(forKey: "pally.device.secret")
            defaults.removeObject(forKey: "pally.device.ticket")
            defaults.removeObject(forKey: "pally.device.ticketExp")
            return stored
        }
        guard let id = defaults.string(forKey: "pally.device.id"),
              let secret = defaults.string(forKey: "pally.device.secret"),
              !id.isEmpty, !secret.isEmpty else { return nil }
        let legacy = DeviceCredentials(
            deviceID: id, deviceSecret: secret, deviceName: nil, e2eRoot: nil
        )
        do {
            try DeviceCredentialStore.saveDevice(legacy)
            defaults.removeObject(forKey: "pally.device.secret")
            defaults.removeObject(forKey: "pally.device.ticket")
            defaults.removeObject(forKey: "pally.device.ticketExp")
            return legacy
        } catch {
            return nil
        }
    }

    /// 读 Relay 配置；三项齐备才算配置完成。
    private var relay: Relay? {
        let d = UserDefaults.standard
        guard
            let raw = d.string(forKey: "pally.relay.base"),
            let url = URL(string: raw),
            let agent = d.string(forKey: "pally.relay.agent"), !agent.isEmpty
        else { return nil }
        let token = (try? DeviceCredentialStore.loadRelayToken()) ?? d.string(forKey: "pally.relay.token")
        if let token, d.string(forKey: "pally.relay.token") != nil {
            try? DeviceCredentialStore.saveRelayToken(token)
            if (try? DeviceCredentialStore.loadRelayToken()) != nil {
                d.removeObject(forKey: "pally.relay.token")
            }
        }
        return Relay(base: url, agent: agent, token: token)
    }

    func resetConnectionCredentials() {
        ticketLock.lock()
        cachedTicket = nil
        ticketExpiresAt = 0
        ticketLock.unlock()
    }

    /// 拼 URL。`path` 可能**带查询串**（如 `v1/approval/list?id=%25`）——
    /// 不能用 `appendingPathComponent`（它会把 `?` 编码成 `%3F`，实测请求落到
    /// 404，审批列表永远空）。
    private func url(_ base: URL, _ path: String) -> URL {
        URL(string: path, relativeTo: base) ?? base.appendingPathComponent(path)
    }

    /// 先解析出可用凭据（内存中的短期票据，或凭 device 凭据换一张新的），
    /// 再发真正的请求。设备密钥在 Keychain，连接票据只驻留内存。
    private func withToken(
        _ onToken: @escaping (String) -> Void,
        onFailure: @escaping (IPCError) -> Void
    ) {
        ticketLock.lock()
        let cached = cachedTicket
        let expiry = ticketExpiresAt
        ticketLock.unlock()
        if let cached, expiry > Date().timeIntervalSince1970 + 60 {
            onToken(cached)
            return
        }
        let credentials = deviceCredentials
        guard
            let deviceId = credentials?.deviceID, !deviceId.isEmpty,
            let secret = credentials?.deviceSecret, !secret.isEmpty
        else {
            onFailure(IPCError(
                message: "未配置设备凭据 —— 在 Mac 的 Pally 菜单选择“配对 iPhone”，或在「连接」里手动填写"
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
        let body: [String: Any] = ["device_id": deviceId, "device_secret": secret]
        func acceptTicket(_ result: Result<[String: Any], IPCError>) {
            switch result {
            case .failure(let error):
                finish(.failure(error))
            case .success(let obj):
                guard
                    (obj["status"] as? String) == "ok",
                    let data = obj["data"] as? [String: Any],
                    let ticket = data["ticket"] as? String,
                    let exp = data["expires_at"] as? Double
                else {
                    finish(.failure(IPCError(message: "换票失败：设备凭据无效或已撤销")))
                    return
                }
                if let expectedRoot = credentials?.e2eRoot {
                    guard let returnedRoot = data["e2e_root"] as? String,
                          expectedRoot.caseInsensitiveCompare(returnedRoot) == .orderedSame else {
                        finish(.failure(IPCError(message: "设备配对密钥不匹配；请更新 Mac 端后重新配对")))
                        return
                    }
                }
                ticketLock.lock()
                cachedTicket = ticket
                ticketExpiresAt = exp / 1000.0
                ticketLock.unlock()
                finish(.success(ticket))
            }
        }
        var req = URLRequest(url: base.appendingPathComponent("v1/auth/ticket"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        URLSession.shared.dataTask(with: req) { data, _, error in
            if let error {
                acceptTicket(.failure(IPCError(message: "换票失败：\(error.localizedDescription)")))
                return
            }
            guard let data,
                  let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
                acceptTicket(.failure(IPCError(message: "换票失败：响应不是 JSON")))
                return
            }
            acceptTicket(.success(obj))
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
                guard let self else { return }
                self.fire(method, path, body: body, nativeOnly: nativeOnly, token: token,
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
                        timeout: timeout, deviceTicket: token, completion: completion
                    )
                    return
                }
                completion(.failure(IPCError(
                    message: "连不上 pally（先在电脑上 `pally serve`）：\(error.localizedDescription)",
                    code: path.contains("v1/collaboration/") ? "network_failure" : nil,
                    retryable: path.contains("v1/collaboration/") ? true : nil
                )))
                return
            }
            guard
                let data,
                let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
            else {
                completion(.failure(IPCError(
                    message: "响应不是 JSON",
                    code: path.contains("v1/collaboration/") ? "network_failure" : nil,
                    retryable: path.contains("v1/collaboration/") ? true : nil
                )))
                return
            }
            if (obj["status"] as? String) == "err" {
                let apiError = (obj["error"] as? [String: Any]) ?? [:]
                let msg = (apiError["message"] as? String) ?? "未知错误"
                let collaboration = path.contains("v1/collaboration/")
                completion(.failure(IPCError(
                    message: msg,
                    code: collaboration ? apiError["code"] as? String : nil,
                    retryable: collaboration ? apiError["retryable"] as? Bool : nil
                )))
                return
            }
            completion(.success(obj))
        }
        .resume()
    }

    /// 配对设备用 AES-GCM 加密请求体与短期票据；旧配置仍支持 Relay token。
    private func fireRelay(
        _ relay: Relay,
        _ method: String,
        _ path: String,
        body: [String: Any]?,
        nativeOnly: Bool,
        timeout: TimeInterval?,
        deviceTicket: String? = nil,
        completion: @escaping (Result<[String: Any], IPCError>) -> Void
    ) {
        let suffix = path.hasPrefix("/") ? path : "/" + path
        guard let target = URL(string: "/c/\(relay.agent)\(suffix)", relativeTo: relay.base) else {
            completion(.failure(IPCError(message: "Relay 地址不合法")))
            return
        }
        var req = URLRequest(url: target)
        req.httpMethod = method
        let credentials = deviceCredentials
        let e2eKey = credentials?.e2eRoot.flatMap { symmetricKey(fromHex: $0) }
        let useE2E = e2eKey != nil
        if useE2E {
            req.setValue("a256gcm", forHTTPHeaderField: "x-pally-enc")
            req.setValue(credentials?.deviceID, forHTTPHeaderField: "x-pally-device")
            if let deviceTicket, let e2eKey {
                do {
                    let aad = Data("pally-auth-v1:\(suffix)".utf8)
                    let box = try AES.GCM.seal(Data(deviceTicket.utf8), using: e2eKey, authenticating: aad)
                    guard let combined = box.combined else {
                        completion(.failure(IPCError(message: "Relay 票据加密失败")))
                        return
                    }
                    req.setValue(combined.base64EncodedString(), forHTTPHeaderField: "x-pally-token-enc")
                } catch {
                    completion(.failure(IPCError(message: "Relay 票据加密失败")))
                    return
                }
            }
            req.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
        } else {
            guard let relayToken = relay.token, !relayToken.isEmpty else {
                completion(.failure(IPCError(message: "Relay 凭据缺失；请重新配对或填写旧版 Relay 凭据")))
                return
            }
            req.setValue(relayToken, forHTTPHeaderField: "x-pally-token")
            req.setValue(relay.agent, forHTTPHeaderField: "x-pally-device")
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        if let timeout { req.timeoutInterval = timeout }
        if nativeOnly {
            req.setValue("1", forHTTPHeaderField: "x-pally-native")
        }
        if let body {
            if useE2E, let e2eKey {
                do {
                    let plain = try JSONSerialization.data(withJSONObject: body)
                    let box = try AES.GCM.seal(plain, using: e2eKey, authenticating: Data(suffix.utf8))
                    req.httpBody = box.combined
                } catch {
                    completion(.failure(IPCError(message: "Relay 请求加密失败")))
                    return
                }
            } else {
                req.httpBody = try? JSONSerialization.data(withJSONObject: body)
            }
        } else if useE2E, let e2eKey {
            // Agent 对所有 E2E 请求都会解封；GET 也发送加密的空 body。
            do {
                let box = try AES.GCM.seal(Data(), using: e2eKey, authenticating: Data(suffix.utf8))
                req.httpBody = box.combined
            } catch {
                completion(.failure(IPCError(message: "Relay 请求加密失败")))
                return
            }
        }
        URLSession.shared.dataTask(with: req) { data, response, error in
            if let error {
                completion(.failure(IPCError(
                    message: "Relay 请求失败：\(error.localizedDescription)",
                    code: path.contains("v1/collaboration/") ? "network_failure" : nil,
                    retryable: path.contains("v1/collaboration/") ? true : nil
                )))
                return
            }
            guard let data else {
                completion(.failure(IPCError(
                    message: "Relay 响应为空",
                    code: path.contains("v1/collaboration/") ? "network_failure" : nil,
                    retryable: path.contains("v1/collaboration/") ? true : nil
                )))
                return
            }
            var responseBody = data
            if useE2E {
                guard let http = response as? HTTPURLResponse,
                      http.value(forHTTPHeaderField: "x-pally-enc") == "a256gcm",
                      let e2eKey,
                      let box = try? AES.GCM.SealedBox(combined: data),
                      let plaintext = try? AES.GCM.open(
                        box, using: e2eKey, authenticating: Data(suffix.utf8)
                      ) else {
                completion(.failure(IPCError(
                    message: "Relay 响应无法验证或解密",
                    code: path.contains("v1/collaboration/") ? "network_failure" : nil,
                    retryable: path.contains("v1/collaboration/") ? true : nil
                )))
                    return
                }
                responseBody = plaintext
            }
            guard let obj = (try? JSONSerialization.jsonObject(with: responseBody)) as? [String: Any] else {
                completion(.failure(IPCError(
                    message: "Relay 响应不是 JSON",
                    code: path.contains("v1/collaboration/") ? "network_failure" : nil,
                    retryable: path.contains("v1/collaboration/") ? true : nil
                )))
                return
            }
            if (obj["status"] as? String) == "err" {
                let apiError = (obj["error"] as? [String: Any]) ?? [:]
                let msg = (apiError["message"] as? String) ?? "未知错误"
                let collaboration = path.contains("v1/collaboration/")
                completion(.failure(IPCError(
                    message: msg,
                    code: collaboration ? apiError["code"] as? String : nil,
                    retryable: collaboration ? apiError["retryable"] as? Bool : nil
                )))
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

    /// ask_user 的应答（Pally Kit，ADR-0047）：selector 带 values，input 带 text。
    func answerAsk(
        requestId: String,
        values: [String]?,
        text: String?,
        completion: @escaping (Result<Void, IPCError>) -> Void
    ) {
        var body: [String: Any] = ["request_id": requestId]
        if let values { body["values"] = values }
        if let text, !text.isEmpty { body["text"] = text }
        request("POST", "v1/ask/answer", body: body, nativeOnly: true) { result in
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

    /// 仅供 PallyBridgeComponent 的显式 method whitelist 使用；不向 TSX 暴露任意 URL。
    func collaborationRequest(
        method: String,
        path: String,
        body: [String: Any]?,
        completion: @escaping (Result<Any, IPCError>) -> Void
    ) {
        request(method, path, body: body, nativeOnly: true) { result in
            switch result {
            case .failure(let error):
                if error.code == nil {
                    completion(.failure(IPCError(message: error.message, code: "network_failure", retryable: true)))
                } else {
                    completion(.failure(error))
                }
            case .success(let object): completion(.success(object["data"] ?? NSNull()))
            }
        }
    }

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

    /// 显式恢复被中断或由 CLI 标记为可安全续跑的任务。资格由 CLI 校验。
    func resumeTask(_ taskId: String, completion: @escaping (Result<Void, IPCError>) -> Void) {
        let body: [String: Any] = [
            "schema_version": 2,
            "idempotency_key": "resume-task-\(taskId)-\(nowMs())",
            "client": "ios-bridge",
            "task_id": taskId,
        ]
        request("POST", "v1/task/resume", body: body, nativeOnly: false) { result in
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

    /// 定位请求轮询（ADR-0043，原生专用）：CLI 有没有人在等着要定位。
    /// 响应 `data = { request: { id, created_at } | null }`。
    func locationPending(completion: @escaping (Result<[String: Any], IPCError>) -> Void) {
        request("GET", "v1/connector/location/pending", nativeOnly: true) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success(let obj): completion(.success((obj["data"] as? [String: Any]) ?? [:]))
            }
        }
    }

    /// 取位回传（ADR-0043，原生专用）：坐标或失败码二选一
    ///（`not_enabled` / `denied` / `unavailable`）——不编坐标。
    func locationFix(
        requestId: String,
        lat: Double?,
        lon: Double?,
        accuracy: Double?,
        at: Int,
        error: String?,
        completion: @escaping (Result<[String: Any], IPCError>) -> Void
    ) {
        var body: [String: Any] = [
            "schema_version": 2,
            "client": "ios-bridge",
            "request_id": requestId,
            "at": at,
        ]
        if let error {
            body["error"] = error
        } else {
            body["lat"] = lat
            body["lon"] = lon
            if let accuracy { body["accuracy_m"] = accuracy }
        }
        request("POST", "v1/connector/location/fix", body: body, nativeOnly: true) { result in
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

    /// `POST /v1/chat/send`：对话回合（与桌面桥 `chatSend` 同体）。回合判定、
    /// 落库与回复生成全在 CLI；这里只转发并交回 `data`（含 `reply` / `user_seq`）。
    func chatSend(
        _ body: [String: Any],
        completion: @escaping (Result<[String: Any], IPCError>) -> Void
    ) {
        request("POST", "v1/chat/send", body: body, nativeOnly: false, timeout: 20) { result in
            switch result {
            case .failure(let e):
                completion(.failure(e))
            case .success(let obj):
                completion(.success((obj["data"] as? [String: Any]) ?? [:]))
            }
        }
    }

    /// 快照（任务 + 待审批等十四段）的字典对象——供宿主桥直接注入本壳状态并按段 diff，
    /// 避免整包序列化后再反序列化再序列化的双倍开销。
    func snapshotDict(completion: @escaping (Result<[String: Any], IPCError>) -> Void) {
        // 与桌面桥**同形**：十四段（tasks / task_inbox / approvals / asks / suggestions /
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
            ("task_inbox", "v1/task/inbox"),
            ("asks", "v1/ask/pending"),
            ("suggestions", "v1/suggest/list?limit=20"),
            ("federation_inbox", "v1/federation/inbox?limit=20"),
            ("federation_peers", "v1/federation/peers"),
            ("mail", "v1/connector/mail/list?limit=5&unread_only=true"),
            ("reminders", "v1/connector/reminders/list?limit=10"),
            ("calendar", "v1/connector/calendar/list?limit=10"),
            // 对话 feed（ADR-0033）：与桌面桥快照同名同路径，模块的 `chatFeed`
            // 才能收到历史行；缺了它只靠 `chatMessages` 事件，重启后就空了。
            ("chat", "v1/chat/messages?limit=50"),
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
            completion(.success(obj))
        }
    }

    /// 快照（任务 + 待审批）的 JSON 字符串——兼容需要整包字符串的调用方。
    func snapshot(completion: @escaping (Result<String, IPCError>) -> Void) {
        snapshotDict { result in
            switch result {
            case .failure(let e):
                completion(.failure(e))
            case .success(let obj):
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

}

private func symmetricKey(fromHex value: String) -> SymmetricKey? {
    guard value.count == 64 else { return nil }
    var data = Data(capacity: 32)
    var index = value.startIndex
    for _ in 0..<32 {
        let next = value.index(index, offsetBy: 2)
        guard let byte = UInt8(value[index..<next], radix: 16) else { return nil }
        data.append(byte)
        index = next
    }
    return SymmetricKey(data: data)
}
