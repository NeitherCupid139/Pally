import LocalAuthentication
import UIKit

/// 原生审批界面（P0.11）—— 高风险界面不经 TSX 沙箱（ARCHITECTURE.md §2.6）。
///
/// 列出待审批，逐条强确认；R3 的二次认证用设备原生认证
/// （Face ID / Touch ID / 密码，LocalAuthentication）。壳只展示 CLI 给出的
/// 事实、收集用户的决定；风险等级与哈希校验都在 `pally` CLI。
final class ApprovalsViewController: UITableViewController {
    private var items: [IPCClient.Approval] = []
    private var statusLine = "加载中…"

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "审批"
        navigationItem.rightBarButtonItem = UIBarButtonItem(
            barButtonSystemItem: .refresh, target: self, action: #selector(refresh)
        )
        tableView.rowHeight = UITableView.automaticDimension
        tableView.estimatedRowHeight = 72
        refresh()
    }

    @objc private func refresh() {
        statusLine = "加载中…"
        items = []
        tableView.reloadData()
        IPCClient.shared.listApprovals { [weak self] result in
            DispatchQueue.main.async {
                guard let self else { return }
                switch result {
                case .failure(let e):
                    self.statusLine = e.message
                case .success(let list):
                    self.statusLine = list.isEmpty
                        ? "没有待审批。"
                        : "\(list.count) 条待审批（过期条目会被 CLI 拒绝）"
                    self.items = list
                }
                self.tableView.reloadData()
            }
        }
    }

    // MARK: - Table

    override func numberOfSections(in tableView: UITableView) -> Int { 1 }

    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        items.isEmpty ? 1 : items.count
    }

    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(withIdentifier: "cell")
            ?? UITableViewCell(style: .subtitle, reuseIdentifier: "cell")
        guard !items.isEmpty else {
            cell.textLabel?.text = statusLine
            cell.detailTextLabel?.text = nil
            return cell
        }
        let a = items[indexPath.row]
        cell.textLabel?.text = "[\(a.risk)] \(a.action)"
        cell.textLabel?.font = .preferredFont(forTextStyle: .headline)
        // 哈希是 CLI 算好给的事实，壳只展示，不改写。
        cell.detailTextLabel?.text = "\(a.resource)\n哈希 \(String(a.hash.prefix(16)))… · 剩余 \(remaining(a.expiresAt))"
        cell.detailTextLabel?.numberOfLines = 0
        cell.accessoryType = .disclosureIndicator
        return cell
    }

    override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        guard !items.isEmpty else { return }
        confirm(items[indexPath.row])
    }

    // MARK: - 决定

    private func confirm(_ a: IPCClient.Approval) {
        let alert = UIAlertController(
            title: a.requiresSecondFactor
                ? "批准 [\(a.risk)] \(a.action)？（需二次认证）"
                : "批准 [\(a.risk)] \(a.action)？",
            message: "\(a.resource)\n哈希 \(a.hash.prefix(16))…",
            preferredStyle: .alert
        )
        alert.addAction(UIAlertAction(title: "批准", style: .default) { [weak self] _ in
            self?.approve(a)
        })
        alert.addAction(UIAlertAction(title: "拒绝", style: .destructive) { [weak self] _ in
            IPCClient.shared.decide(approvalId: a.id, approved: false, secondFactor: nil) { _ in
                DispatchQueue.main.async { self?.refresh() }
            }
        })
        alert.addAction(UIAlertAction(title: "取消", style: .cancel))
        present(alert, animated: true)
    }

    private func approve(_ a: IPCClient.Approval) {
        // R3 二次认证：设备原生认证（生物识别或密码），不经任何网页/模块。
        // CLI 只检查它存在；真正的本机验证由 iOS 完成。
        if a.requiresSecondFactor {
            let ctx = LAContext()
            var err: NSError?
            if ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: &err) {
                ctx.evaluatePolicy(
                    .deviceOwnerAuthentication,
                    localizedReason: "确认高风险动作：\(a.action)"
                ) { [weak self] ok, _ in
                    DispatchQueue.main.async {
                        self?.send(a, approved: ok, secondFactor: ok ? "device-owner-auth" : nil)
                    }
                }
                return
            }
            // 设备没有设置锁屏密码：退回安全输入框，并如实说明。
            promptSecondFactor(a)
            return
        }
        send(a, approved: true, secondFactor: nil)
    }

    private func promptSecondFactor(_ a: IPCClient.Approval) {
        let alert = UIAlertController(
            title: "二次认证",
            message: "设备未启用锁屏密码，无法做本机认证；CLI 将拒绝缺少二次认证的 R3 批准。",
            preferredStyle: .alert
        )
        alert.addTextField { $0.isSecureTextEntry = true; $0.placeholder = "二次认证凭据" }
        alert.addAction(UIAlertAction(title: "提交", style: .default) { [weak self] _ in
            let v = alert.textFields?.first?.text
            self?.send(a, approved: true, secondFactor: (v?.isEmpty == false) ? v : nil)
        })
        alert.addAction(UIAlertAction(title: "取消", style: .cancel))
        present(alert, animated: true)
    }

    private func send(_ a: IPCClient.Approval, approved: Bool, secondFactor: String?) {
        IPCClient.shared.decide(approvalId: a.id, approved: approved, secondFactor: secondFactor) {
            [weak self] result in
            DispatchQueue.main.async {
                if case .failure(let e) = result {
                    let alert = UIAlertController(title: "失败", message: e.message, preferredStyle: .alert)
                    alert.addAction(UIAlertAction(title: "好", style: .default))
                    self?.present(alert, animated: true)
                }
                self?.refresh()
            }
        }
    }

    private func remaining(_ expiresAt: Double) -> String {
        let secs = Int(expiresAt - Date().timeIntervalSince1970 * 1000) / 1000
        guard secs > 0 else { return "已过期" }
        return secs < 3600 ? "\(secs / 60 + 1) 分钟" : "\(secs / 3600 + 1) 小时"
    }
}
