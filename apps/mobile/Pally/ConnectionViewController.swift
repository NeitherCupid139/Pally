import UIKit

/// 原生连接设置（P0.12 最小控制面的壳侧）。
///
/// 设备在电脑上注册（`pally device register "iPhone"`），把 device_id /
/// device_secret 填进这里；`IPCClient` 拿凭据自动换**短期连接票据**（约
/// 15 分钟）连 CLI。泄露面以票据有效期为界，撤销走 `pally device revoke`。
final class ConnectionViewController: UIViewController {
    private let baseURL = UITextField()
    private let deviceId = UITextField()
    private let deviceSecret = UITextField()
    /// 云端 Relay 回退（P1.1/P1.2）：三项齐备才算配置完成；本机不可达时使用。
    private let relayBase = UITextField()
    private let relayAgent = UITextField()
    private let relayToken = UITextField()
    private let status = UILabel()

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "连接"
        view.backgroundColor = .systemBackground

        let d = UserDefaults.standard
        baseURL.placeholder = "http://127.0.0.1:8787"
        baseURL.text = d.string(forKey: "pally.ipc.baseURL")
        baseURL.borderStyle = .roundedRect
        baseURL.autocorrectionType = .no
        baseURL.autocapitalizationType = .none
        baseURL.keyboardType = .URL

        deviceId.placeholder = "device_id（pally device register 的输出）"
        deviceId.text = d.string(forKey: "pally.device.id")
        deviceId.borderStyle = .roundedRect
        deviceId.autocorrectionType = .no
        deviceId.autocapitalizationType = .none

        deviceSecret.placeholder = "device_secret（只显示一次的那个）"
        deviceSecret.text = d.string(forKey: "pally.device.secret")
        deviceSecret.borderStyle = .roundedRect
        deviceSecret.isSecureTextEntry = true
        deviceSecret.autocorrectionType = .no
        deviceSecret.autocapitalizationType = .none

        relayBase.placeholder = "Relay 基址（可空，如 https://pally.example.workers.dev）"
        relayBase.text = d.string(forKey: "pally.relay.base")
        relayBase.borderStyle = .roundedRect
        relayBase.autocorrectionType = .no
        relayBase.autocapitalizationType = .none
        relayBase.keyboardType = .URL

        relayAgent.placeholder = "Relay agent 设备 id（可空）"
        relayAgent.text = d.string(forKey: "pally.relay.agent")
        relayAgent.borderStyle = .roundedRect
        relayAgent.autocorrectionType = .no
        relayAgent.autocapitalizationType = .none

        relayToken.placeholder = "Relay 访问凭据（可空）"
        relayToken.text = d.string(forKey: "pally.relay.token")
        relayToken.borderStyle = .roundedRect
        relayToken.isSecureTextEntry = true
        relayToken.autocorrectionType = .no
        relayToken.autocapitalizationType = .none

        status.numberOfLines = 0
        status.font = .preferredFont(forTextStyle: .footnote)
        status.textColor = .tertiaryLabel
        status.text = """
        电脑上：pally device register "<设备名>" → 把输出的 id/secret 填进来。
        壳用凭据自动换短期票据（约 15 分钟）连接 CLI；撤销走 pally device revoke。
        跨网访问：填下面三项 Relay（本机不可达时自动回退云端，语义同 macOS 壳）。
        """

        let save = UIButton(type: .system)
        save.setTitle("保存", for: .normal)
        save.addTarget(self, action: #selector(saveTap), for: .touchUpInside)

        let stack = UIStackView(arrangedSubviews: [
            baseURL, deviceId, deviceSecret,
            relayBase, relayAgent, relayToken,
            save, status,
        ])
        stack.arrangedSubviews.forEach { $0.isHidden = false }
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
        let d = UserDefaults.standard
        d.set(baseURL.text?.trimmingCharacters(in: .whitespaces), forKey: "pally.ipc.baseURL")
        d.set(deviceId.text?.trimmingCharacters(in: .whitespaces), forKey: "pally.device.id")
        d.set(deviceSecret.text?.trimmingCharacters(in: .whitespaces), forKey: "pally.device.secret")
        // Relay 三项：空则清除（避免留半截配置）。
        let relay = [
            ("pally.relay.base", relayBase.text),
            ("pally.relay.agent", relayAgent.text),
            ("pally.relay.token", relayToken.text),
        ]
        for (key, field) in relay {
            let v = field?.trimmingCharacters(in: .whitespaces) ?? ""
            if v.isEmpty {
                d.removeObject(forKey: key)
            } else {
                d.set(v, forKey: key)
            }
        }
        // 凭据变了，旧票据立即作废。
        d.removeObject(forKey: "pally.device.ticket")
        d.removeObject(forKey: "pally.device.ticketExp")
        status.text = "已保存。票据会在下次请求时自动换取。"
    }
}
