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

        status.numberOfLines = 0
        status.font = .preferredFont(forTextStyle: .footnote)
        status.textColor = .tertiaryLabel
        status.text = """
        电脑上：pally device register "<设备名>" → 把输出的 id/secret 填进来。
        壳用凭据自动换短期票据（约 15 分钟）连接 CLI；撤销走 pally device revoke。
        P0 仅 loopback：真机跨网连接受限，跨设备中继是 P1.2 的 Relay。
        """

        let save = UIButton(type: .system)
        save.setTitle("保存", for: .normal)
        save.addTarget(self, action: #selector(saveTap), for: .touchUpInside)

        let stack = UIStackView(arrangedSubviews: [
            baseURL, deviceId, deviceSecret, save, status,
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
        let d = UserDefaults.standard
        d.set(baseURL.text?.trimmingCharacters(in: .whitespaces), forKey: "pally.ipc.baseURL")
        d.set(deviceId.text?.trimmingCharacters(in: .whitespaces), forKey: "pally.device.id")
        d.set(deviceSecret.text?.trimmingCharacters(in: .whitespaces), forKey: "pally.device.secret")
        // 凭据变了，旧票据立即作废。
        d.removeObject(forKey: "pally.device.ticket")
        d.removeObject(forKey: "pally.device.ticketExp")
        status.text = "已保存。票据会在下次请求时自动换取。"
    }
}
