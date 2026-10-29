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

    /// 端点与设备凭据来自原生连接设置（UserDefaults，见 ConnectionViewController）。
    /// P0 阶段：模拟器里连本机跑的 `pally serve`；真机跨设备要走 P1.2 的 Relay。
    init() {
        let d = UserDefaults.standard
        let raw = d.string(forKey: "pally.ipc.baseURL") ?? "http://127.0.0.1:8787"
        base = URL(string: raw) ?? URL(string: "http://127.0.0.1:8787")!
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
        var req = URLRequest(url: base.appendingPathComponent("v1/auth/ticket"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(
            withJSONObject: ["device_id": deviceId, "device_secret": secret]
        )
        URLSession.shared.dataTask(with: req) { data, _, error in
            if let error {
                onFailure(IPCError(message: "换票失败：\(error.localizedDescription)"))
                return
            }
            guard
                let data,
                let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                (obj["status"] as? String) == "ok",
                let ticket = (obj["data"] as? [String: Any])?["ticket"] as? String,
                let exp = (obj["data"] as? [String: Any])?["expires_at"] as? Double
            else {
                onFailure(IPCError(message: "换票失败：设备凭据无效或已撤销"))
                return
            }
            d.set(ticket, forKey: "pally.device.ticket")
            d.set(exp / 1000.0, forKey: "pally.device.ticketExp")
            onToken(ticket)
        }
        .resume()
    }

    private func request(
        _ method: String,
        _ path: String,
        body: [String: Any]? = nil,
        nativeOnly: Bool,
        completion: @escaping (Result<[String: Any], IPCError>) -> Void
    ) {
        withToken(
            { [weak self] token in self?.fire(method, path, body: body, nativeOnly: nativeOnly, token: token, completion: completion) },
            onFailure: { completion(.failure($0)) }
        )
    }

    private func fire(
        _ method: String,
        _ path: String,
        body: [String: Any]?,
        nativeOnly: Bool,
        token: String,
        completion: @escaping (Result<[String: Any], IPCError>) -> Void
    ) {
        var req = URLRequest(url: base.appendingPathComponent(path))
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(token, forHTTPHeaderField: "x-pally-token")
        if nativeOnly {
            // 纵深防御：TSX 模块没有 loopback 网络，也不得携带这个头。
            req.setValue("1", forHTTPHeaderField: "x-pally-native")
        }
        if let body {
            req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        }
        URLSession.shared.dataTask(with: req) { data, _, error in
            if let error {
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
            "schema_version": 1,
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
            "schema_version": 1,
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
            "schema_version": 1,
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
            "schema_version": 1,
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

    /// 建任务并后台执行（`task.run`）。状态由轮询 `taskList` 呈现；
    /// 停在审批闸门时由原生审批界面决定（P0.11 边界）。
    func createTask(prompt: String, completion: @escaping (Result<Void, IPCError>) -> Void) {
        let body: [String: Any] = [
            "schema_version": 1,
            "idempotency_key": "bridge-create-\(Int(Date().timeIntervalSince1970 * 1000))",
            "client": "ios-bridge",
            "prompt": prompt,
        ]
        request("POST", "v1/task/run", body: body, nativeOnly: false) { result in
            switch result {
            case .failure(let e): completion(.failure(e))
            case .success: completion(.success(()))
            }
        }
    }

    /// 快照（任务 + 待审批）的 JSON 字符串——宿主桥 `emit("snapshot", …)` 的载荷。
    /// 任一请求失败都返回失败；CLI 未运行时轮询方静默跳过。
    func snapshot(completion: @escaping (Result<String, IPCError>) -> Void) {
        let group = DispatchGroup()
        let lock = NSLock()
        var tasks: [[String: Any]] = []
        var approvals: [[String: Any]] = []
        var failure: IPCError?

        group.enter()
        taskList { result in
            lock.lock()
            if case .success(let list) = result { tasks = list }
            if case .failure(let e) = result { failure = failure ?? e }
            lock.unlock()
            group.leave()
        }
        group.enter()
        approvalListRaw { result in
            lock.lock()
            if case .success(let list) = result { approvals = list }
            if case .failure(let e) = result { failure = failure ?? e }
            lock.unlock()
            group.leave()
        }
        group.notify(queue: .main) {
            lock.lock()
            let f = failure
            lock.unlock()
            if let f {
                completion(.failure(f))
                return
            }
            let obj: [String: Any] = ["tasks": tasks, "approvals": approvals]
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
