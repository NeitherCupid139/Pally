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
    private let token: String

    /// 端点来自宿主设置（UserDefaults）。P0 阶段：模拟器里连本机跑的
    /// `pally serve`；真机跨设备要走 P1 的 Relay，不在本交付范围。
    init() {
        let d = UserDefaults.standard
        let raw = d.string(forKey: "pally.ipc.baseURL") ?? "http://127.0.0.1:8787"
        base = URL(string: raw) ?? URL(string: "http://127.0.0.1:8787")!
        token = d.string(forKey: "pally.ipc.token") ?? ""
    }

    private func request(
        _ method: String,
        _ path: String,
        body: [String: Any]? = nil,
        nativeOnly: Bool,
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
}
