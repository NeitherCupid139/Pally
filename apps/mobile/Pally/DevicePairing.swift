import CryptoKit
import Foundation
import Security

struct DeviceCredentials: Codable {
    let deviceID: String
    let deviceSecret: String
    let deviceName: String?
    let e2eRoot: String?
}

enum DeviceCredentialStore {
    private static let service = "dev.pally.device-credentials"
    /// 单一条目保存全部设备凭据（配对信息 + relay token），避免多条目多次触发系统钥匙串授权。
    private static let vaultAccount = "vault"

    private struct VaultPayload: Codable {
        var device: DeviceCredentials?
        var relayToken: String?
    }

    static func loadDevice() throws -> DeviceCredentials? {
        try loadVault()?.device
    }

    static func saveDevice(_ credentials: DeviceCredentials) throws {
        var vault = try loadVault() ?? VaultPayload()
        vault.device = credentials
        try saveVault(vault)
    }

    static func deleteDevice() throws {
        guard var vault = try loadVault() else { return }
        vault.device = nil
        if vault.relayToken == nil {
            try delete(account: vaultAccount)
        } else {
            try saveVault(vault)
        }
    }

    static func loadRelayToken() throws -> String? {
        try loadVault()?.relayToken
    }

    static func saveRelayToken(_ token: String?) throws {
        var vault = try loadVault() ?? VaultPayload()
        if let token, !token.isEmpty {
            vault.relayToken = token
            try saveVault(vault)
        } else {
            vault.relayToken = nil
            if vault.device == nil {
                try delete(account: vaultAccount)
            } else {
                try saveVault(vault)
            }
        }
    }

    private static func loadVault() throws -> VaultPayload? {
        guard let data = try read(account: vaultAccount) else { return nil }
        return try JSONDecoder().decode(VaultPayload.self, from: data)
    }

    private static func saveVault(_ vault: VaultPayload) throws {
        let data = try JSONEncoder().encode(vault)
        try write(data, account: vaultAccount)
    }

    private static func query(account: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
    }

    private static func read(account: String) throws -> Data? {
        var item = query(account: account)
        item[kSecReturnData as String] = true
        item[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(item as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data else {
            throw keychainError(status)
        }
        return data
    }

    private static func write(_ data: Data, account: String) throws {
        let key = query(account: account)
        let values: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
        ]
        var status = SecItemUpdate(key as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound {
            var item = key
            values.forEach { item[$0.key] = $0.value }
            status = SecItemAdd(item as CFDictionary, nil)
            if status == errSecDuplicateItem {
                status = SecItemUpdate(key as CFDictionary, values as CFDictionary)
            }
        }
        guard status == errSecSuccess else { throw keychainError(status) }
    }

    private static func delete(account: String) throws {
        let status = SecItemDelete(query(account: account) as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            throw keychainError(status)
        }
    }

    private static func keychainError(_ status: OSStatus) -> NSError {
        NSError(
            domain: NSOSStatusErrorDomain,
            code: Int(status),
            userInfo: [NSLocalizedDescriptionKey: "Keychain 操作失败（\(status)）"]
        )
    }
}

struct ImportedDevicePairing {
    let credentials: DeviceCredentials
    let relayBase: String
    let relayAgentID: String
}

enum DevicePairingImporter {
    private struct PairingPayload: Decodable {
        let version: Int
        let deviceID: String
        let deviceSecret: String
        let deviceName: String
        let e2eRoot: String
        let relayBase: String
        let relayAgentID: String

        enum CodingKeys: String, CodingKey {
            case version
            case deviceID = "device_id"
            case deviceSecret = "device_secret"
            case deviceName = "device_name"
            case e2eRoot = "e2e_root"
            case relayBase = "relay_base"
            case relayAgentID = "relay_agent_id"
        }
    }

    static func importInvite(_ rawLink: String) async throws -> ImportedDevicePairing {
        guard let components = URLComponents(string: rawLink.trimmingCharacters(in: .whitespacesAndNewlines)),
              components.scheme == "pally",
              components.host == "pair",
              components.query == nil,
              let fragment = components.fragment,
              let keyData = decodeBase64URL(fragment),
              keyData.count == 32 else {
            throw pairingError("配对链接格式不正确或缺少加密密钥")
        }
        let path = components.path.split(separator: "/").map(String.init)
        guard path.count == 2,
              let serverData = decodeBase64URL(path[0]),
              let serverBase = String(data: serverData, encoding: .utf8),
              let inviteID = path.last,
              inviteID.range(of: "^[0-9a-f]{32}$", options: .regularExpression) != nil,
              let serverURL = URL(string: serverBase),
              isSecureBase(serverURL) else {
            throw pairingError("配对服务地址或邀请编号无效；请重新从 Mac 创建邀请")
        }

        var requestURL = URLComponents(url: serverURL, resolvingAgainstBaseURL: false)!
        let basePath = serverURL.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        requestURL.path = (basePath.isEmpty ? "" : "/\(basePath)") + "/v1/device/pairing/claim"
        requestURL.query = nil
        requestURL.fragment = nil
        guard let claimURL = requestURL.url else {
            throw pairingError("配对服务地址无效")
        }
        var request = URLRequest(url: claimURL)
        request.httpMethod = "POST"
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["id": inviteID])

        let (responseData, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            throw pairingError("配对服务没有返回有效响应")
        }
        guard (200..<300).contains(http.statusCode) else {
            let message = ((try? JSONSerialization.jsonObject(with: responseData)) as? [String: Any])
                .flatMap { ($0["error"] as? [String: Any])?["message"] as? String }
            throw pairingError(message ?? "邀请无效、已领取或已过期；请在 Mac 重新创建")
        }
        guard let envelope = try? JSONSerialization.jsonObject(with: responseData) as? [String: Any],
              envelope["status"] as? String == "ok",
              let data = envelope["data"] as? [String: Any],
              let cipherText = data["ciphertext"] as? String,
              let sealed = decodeBase64URL(cipherText) else {
            throw pairingError("配对服务返回了不完整的邀请")
        }

        let key = SymmetricKey(data: keyData)
        let box = try AES.GCM.SealedBox(combined: sealed)
        let plaintext = try AES.GCM.open(box, using: key, authenticating: Data(inviteID.utf8))
        let payload = try JSONDecoder().decode(PairingPayload.self, from: plaintext)
        guard payload.version == 1,
              payload.deviceID.range(of: "^dev_[0-9a-f]{32}$", options: .regularExpression) != nil,
              payload.deviceSecret.range(of: "^[0-9a-f]{64}$", options: .regularExpression) != nil,
              payload.e2eRoot.range(of: "^[0-9a-f]{64}$", options: .regularExpression) != nil,
              payload.relayAgentID.range(of: "^dev_[0-9a-f]{32}$", options: .regularExpression) != nil,
              !payload.deviceName.isEmpty,
              let relayURL = URL(string: payload.relayBase),
              relayURL.scheme == "https",
              relayURL.host != nil,
              relayURL.user == nil,
              relayURL.password == nil,
              relayURL.path == "/",
              relayURL.query == nil,
              relayURL.fragment == nil else {
            throw pairingError("邀请内容校验失败；请在 Mac 重新创建")
        }
        return ImportedDevicePairing(
            credentials: DeviceCredentials(
                deviceID: payload.deviceID,
                deviceSecret: payload.deviceSecret,
                deviceName: payload.deviceName,
                e2eRoot: payload.e2eRoot
            ),
            relayBase: payload.relayBase,
            relayAgentID: payload.relayAgentID
        )
    }

    private static func decodeBase64URL(_ value: String) -> Data? {
        var base64 = value.replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")
        let remainder = base64.count % 4
        if remainder != 0 { base64 += String(repeating: "=", count: 4 - remainder) }
        return Data(base64Encoded: base64)
    }

    private static func isSecureBase(_ url: URL) -> Bool {
        guard url.scheme == "https", url.host != nil,
              url.user == nil, url.password == nil,
              url.query == nil, url.fragment == nil else { return false }
        return true
    }

    private static func pairingError(_ message: String) -> NSError {
        NSError(domain: "Pally.Pairing", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
    }
}
