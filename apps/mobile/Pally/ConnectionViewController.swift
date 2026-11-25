import UIKit

/// 原生连接设置：配对链接只在本壳处理，不进入 TSX 沙箱。
final class ConnectionViewController: UIViewController {
    private let pairingInvite = UITextField()
    private let pairingButton = UIButton(type: .system)
    private let baseURL = UITextField()
    private let deviceId = UITextField()
    private let deviceSecret = UITextField()
    private let relayBase = UITextField()
    private let relayAgent = UITextField()
    private let relayToken = UITextField()
    private let status = UILabel()

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "连接"
        view.backgroundColor = .systemBackground
        migrateLegacyCredentials()

        let defaults = UserDefaults.standard
        pairingInvite.placeholder = "粘贴 Mac 上复制的 pally://pair/… 邀请"
        pairingInvite.borderStyle = .roundedRect
        pairingInvite.autocorrectionType = .no
        pairingInvite.autocapitalizationType = .none
        pairingInvite.keyboardType = .URL
        pairingInvite.clearButtonMode = .whileEditing
        pairingButton.setTitle("粘贴并配对", for: .normal)
        pairingButton.addTarget(self, action: #selector(pairTap), for: .touchUpInside)

        baseURL.placeholder = "http://127.0.0.1:8787"
        baseURL.text = defaults.string(forKey: "pally.ipc.baseURL")
        baseURL.borderStyle = .roundedRect
        baseURL.autocorrectionType = .no
        baseURL.autocapitalizationType = .none
        baseURL.keyboardType = .URL

        let credentials = try? DeviceCredentialStore.loadDevice()
        deviceId.placeholder = "device_id（设备标识）"
        deviceId.text = credentials?.deviceID ?? defaults.string(forKey: "pally.device.id")
        deviceId.borderStyle = .roundedRect
        deviceId.autocorrectionType = .no
        deviceId.autocapitalizationType = .none

        deviceSecret.placeholder = "device_secret（Keychain 中保存）"
        deviceSecret.text = credentials?.deviceSecret
        deviceSecret.borderStyle = .roundedRect
        deviceSecret.isSecureTextEntry = true
        deviceSecret.autocorrectionType = .no
        deviceSecret.autocapitalizationType = .none

        relayBase.placeholder = "Relay 基址（如 https://pally.example.workers.dev）"
        relayBase.text = defaults.string(forKey: "pally.relay.base")
        relayBase.borderStyle = .roundedRect
        relayBase.autocorrectionType = .no
        relayBase.autocapitalizationType = .none
        relayBase.keyboardType = .URL

        relayAgent.placeholder = "Relay agent 设备 id"
        relayAgent.text = defaults.string(forKey: "pally.relay.agent")
        relayAgent.borderStyle = .roundedRect
        relayAgent.autocorrectionType = .no
        relayAgent.autocapitalizationType = .none

        relayToken.placeholder = "旧版 Relay 访问凭据（可空）"
        relayToken.text = try? DeviceCredentialStore.loadRelayToken()
        relayToken.borderStyle = .roundedRect
        relayToken.isSecureTextEntry = true
        relayToken.autocorrectionType = .no
        relayToken.autocapitalizationType = .none

        status.numberOfLines = 0
        status.font = .preferredFont(forTextStyle: .footnote)
        status.textColor = .tertiaryLabel
        status.text = "在 Mac 的 Pally 菜单选择“配对 iPhone”，再粘贴一次性链接。设备密钥与 Relay 凭据存入 Keychain；连接票据只保存在内存中。仍可手动填写本机或旧版 Relay 配置。"

        let save = UIButton(type: .system)
        save.setTitle("保存连接设置", for: .normal)
        save.addTarget(self, action: #selector(saveTap), for: .touchUpInside)

        let stack = UIStackView(arrangedSubviews: [
            pairingInvite, pairingButton,
            baseURL, deviceId, deviceSecret,
            relayBase, relayAgent, relayToken,
            save, status,
        ])
        stack.axis = .vertical
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 24),
            stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -24),
        ])
    }

    @objc private func saveTap() {
        let defaults = UserDefaults.standard
        let id = deviceId.text?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let secret = deviceSecret.text?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        do {
            let old = try DeviceCredentialStore.loadDevice()
            if id.isEmpty || secret.isEmpty {
                try DeviceCredentialStore.deleteDevice()
                defaults.removeObject(forKey: "pally.device.id")
            } else {
                let e2eRoot = old?.deviceID == id && old?.deviceSecret == secret
                    ? old?.e2eRoot
                    : nil
                try DeviceCredentialStore.saveDevice(DeviceCredentials(
                    deviceID: id,
                    deviceSecret: secret,
                    deviceName: old?.deviceName,
                    e2eRoot: e2eRoot
                ))
                defaults.set(id, forKey: "pally.device.id")
            }
        } catch {
            status.text = "设备凭据无法安全保存：\(error.localizedDescription)"
            return
        }

        defaults.set(baseURL.text?.trimmingCharacters(in: .whitespaces), forKey: "pally.ipc.baseURL")
        for (key, field) in [
            ("pally.relay.base", relayBase.text),
            ("pally.relay.agent", relayAgent.text),
        ] {
            let value = field?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            if value.isEmpty {
                defaults.removeObject(forKey: key)
            } else {
                defaults.set(value, forKey: key)
            }
        }
        do {
            let token = relayToken.text?.trimmingCharacters(in: .whitespacesAndNewlines)
            try DeviceCredentialStore.saveRelayToken(token)
            defaults.removeObject(forKey: "pally.relay.token")
        } catch {
            status.text = "Relay 凭据无法安全保存：\(error.localizedDescription)"
            return
        }
        defaults.removeObject(forKey: "pally.device.secret")
        defaults.removeObject(forKey: "pally.device.ticket")
        defaults.removeObject(forKey: "pally.device.ticketExp")
        IPCClient.shared.resetConnectionCredentials()
        status.text = "已保存。设备密钥和 Relay 凭据在 Keychain；票据只驻留内存。"
    }

    @objc private func pairTap() {
        let fieldValue = pairingInvite.text?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let invite = fieldValue.isEmpty
            ? (UIPasteboard.general.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            : fieldValue
        guard !invite.isEmpty else {
            status.text = "先复制 Mac 上的邀请链接，再点“粘贴并配对”。"
            return
        }
        pairingButton.isEnabled = false
        status.text = "正在验证并领取一次性邀请……"
        Task { @MainActor [weak self] in
            guard let self else { return }
            do {
                let imported = try await DevicePairingImporter.importInvite(invite)
                try DeviceCredentialStore.saveDevice(imported.credentials)
                try DeviceCredentialStore.saveRelayToken(nil)
                let defaults = UserDefaults.standard
                defaults.set(imported.credentials.deviceID, forKey: "pally.device.id")
                defaults.set(imported.relayBase, forKey: "pally.relay.base")
                defaults.set(imported.relayAgentID, forKey: "pally.relay.agent")
                defaults.removeObject(forKey: "pally.relay.token")
                defaults.removeObject(forKey: "pally.device.secret")
                defaults.removeObject(forKey: "pally.device.ticket")
                defaults.removeObject(forKey: "pally.device.ticketExp")
                self.deviceId.text = imported.credentials.deviceID
                self.deviceSecret.text = imported.credentials.deviceSecret
                self.relayBase.text = imported.relayBase
                self.relayAgent.text = imported.relayAgentID
                self.relayToken.text = nil
                self.pairingInvite.text = nil
                IPCClient.shared.resetConnectionCredentials()
                let name = imported.credentials.deviceName ?? "iPhone"
                self.status.text = "已配对「\(name)」。设备密钥已存入 Keychain；后续 Relay 流量端到端加密。"
            } catch {
                self.status.text = "配对失败：\(error.localizedDescription)"
            }
            self.pairingButton.isEnabled = true
        }
    }

    private func migrateLegacyCredentials() {
        let defaults = UserDefaults.standard
        if (try? DeviceCredentialStore.loadDevice()) == nil,
           let id = defaults.string(forKey: "pally.device.id"),
           let secret = defaults.string(forKey: "pally.device.secret"),
           !id.isEmpty, !secret.isEmpty {
            try? DeviceCredentialStore.saveDevice(DeviceCredentials(
                deviceID: id, deviceSecret: secret, deviceName: nil, e2eRoot: nil
            ))
        }
        if let token = defaults.string(forKey: "pally.relay.token"), !token.isEmpty {
            do {
                try DeviceCredentialStore.saveRelayToken(token)
                defaults.removeObject(forKey: "pally.relay.token")
            } catch {
                status.text = "旧版 Relay 凭据无法迁入 Keychain：\(error.localizedDescription)"
            }
        }
        if (try? DeviceCredentialStore.loadDevice()) != nil {
            defaults.removeObject(forKey: "pally.device.secret")
        }
    }
}
