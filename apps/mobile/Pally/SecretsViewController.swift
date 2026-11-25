import UIKit

/// 原生密钥设置界面（P0.11）—— 密钥输入不经 TSX 沙箱（ARCHITECTURE.md §2.6）。
///
/// 只显示「是否已配置 + 长度 + 后端」，永不显示明文（NFR-PRIV-1）；
/// 输入走原生安全输入，写入由 CLI 落 OS Keychain。
final class SecretsViewController: UIViewController {
    private let statusLabel = UILabel()
    private let field = UITextField()
    private let saveButton = UIButton(type: .system)
    private let clearButton = UIButton(type: .system)
    private var configured = false

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "密钥设置"
        view.backgroundColor = .systemBackground

        statusLabel.numberOfLines = 0
        statusLabel.font = .preferredFont(forTextStyle: .subheadline)
        statusLabel.textColor = .secondaryLabel

        field.isSecureTextEntry = true
        field.placeholder = "sk-…"
        field.borderStyle = .roundedRect
        field.autocorrectionType = .no
        field.autocapitalizationType = .none

        saveButton.setTitle("保存", for: .normal)
        saveButton.addTarget(self, action: #selector(save), for: .touchUpInside)
        clearButton.setTitle("清除…", for: .normal)
        clearButton.setTitleColor(.systemRed, for: .normal)
        clearButton.addTarget(self, action: #selector(clear), for: .touchUpInside)

        let note = UILabel()
        note.numberOfLines = 0
        note.font = .preferredFont(forTextStyle: .footnote)
        note.textColor = .tertiaryLabel
        note.text = "Key 只进 OS Keychain，不入库、不落盘、不进日志。此界面为宿主原生组件，不经 TSX 沙箱。"

        let stack = UIStackView(arrangedSubviews: [
            statusLabel, field, saveButton, clearButton, note,
        ])
        stack.axis = .vertical
        stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 24),
            stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -24),
        ])

        refresh()
    }

    private func refresh() {
        IPCClient.shared.secretStatus { [weak self] result in
            DispatchQueue.main.async {
                guard let self else { return }
                switch result {
                case .failure(let e):
                    self.statusLabel.text = e.message
                case .success(let s):
                    self.configured = s.configured
                    self.statusLabel.text = s.configured
                        ? "已配置（\(s.length.map(String.init) ?? "?") 字符，\(s.backend == "keychain" ? "OS Keychain" : "进程内存")）"
                        : "未配置"
                }
            }
        }
    }

    @objc private func save() {
        guard let value = field.text, !value.trimmingCharacters(in: .whitespaces).isEmpty else {
            flash("Key 为空。")
            return
        }
        IPCClient.shared.setSecret(value) { [weak self] result in
            DispatchQueue.main.async {
                self?.field.text = nil
                switch result {
                case .failure(let e): self?.flash(e.message)
                case .success: self?.flash("已保存。")
                }
                self?.refresh()
            }
        }
    }

    @objc private func clear() {
        let alert = UIAlertController(
            title: "删除已保存的 API Key？",
            message: configured ? "删除后需要模型 API 的任务会停在「未配置密钥」。" : "本来就没有配置。",
            preferredStyle: .alert
        )
        if configured {
            alert.addAction(UIAlertAction(title: "删除", style: .destructive) { [weak self] _ in
                IPCClient.shared.clearSecret { result in
                    DispatchQueue.main.async {
                        if case .failure(let e) = result { self?.flash(e.message) }
                        self?.refresh()
                    }
                }
            })
        }
        alert.addAction(UIAlertAction(title: "取消", style: .cancel))
        present(alert, animated: true)
    }

    private func flash(_ text: String) {
        statusLabel.text = text
    }
}
