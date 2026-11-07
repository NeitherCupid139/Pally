import UIKit
import WebKit

/// 宿主原生的产物预览，有两种来源：
///
/// - **文件模式** `previewArtifact { path }`：工作区里任务产出的 HTML。
///   文件先在宿主侧校验过（落在 CLI 的 `work_dir` 内、普通文件、
///   `.html`/`.htm`、≤20 MiB），这里只负责把它显示出来。
/// - **URL 模式** `previewArtifact { url }`：agent 的本地 dev server
///   （只能是 loopback 的 `http://127.0.0.1` / `http://[::1]`，端口显式）。
///   宿主的 ATS 用 `NSAllowsLocalNetworking` 放行这类本地明文请求。
///
/// **边界**：这个 WebView 只属于**宿主**，TSX 模块拿不到 `webview` 能力。
///
/// **读权限**（文件模式）：`loadFileURL(_:allowingReadAccessTo:)` 只给文件的
/// **父目录**，页面因此能引用同目录的 CSS/图片，但读不到工作区外的文件。
///
/// **导航**：`WKNavigationDelegate` 文件模式只放行父目录内的 `file:`，
/// URL 模式只放行与目标同源（scheme + host + port）的导航；其余一律取消——
/// 预览页不是浏览器，不出界。
///
/// 预览页的 JS 与 CLI / NSH 沙箱完全隔离：它拿不到 `x-pally-token`，
/// 也读不到 CLI 的 IPC 配置文件。
final class PreviewViewController: UIViewController, WKNavigationDelegate {
    /// 预览来源：工作区产物（文件模式）或 loopback dev server（URL 模式）。
    private enum Source {
        case file(URL)
        case url(URL)
    }

    private let source: Source
    private let webView: WKWebView
    private let titleLabel = UILabel()
    private let closeButton = UIButton(type: .system)

    /// 工作区里的产物 HTML（父目录内的静态资源可读）。
    convenience init(fileURL: URL) {
        self.init(source: .file(fileURL))
    }

    /// agent 本地 dev server，形如 `http://127.0.0.1:3000`。
    /// scheme/host/port 的校验已在桥层完成，这里只负责显示与同源导航。
    convenience init(url: URL) {
        self.init(source: .url(url))
    }

    private init(source: Source) {
        self.source = source
        let config = WKWebViewConfiguration()
        // 预览的是本地文件 / 本地 dev server，没有远程内容需要隔离；
        // 保持同进程默认设置。
        webView = WKWebView(frame: .zero, configuration: config)
        super.init(nibName: nil, bundle: nil)

        // 全屏模态：预览是「看一个文件」，半屏 sheet 会把页面压得很小。
        // 必须在 present 之前设好（viewDidLoad 里设已经太晚）。
        modalPresentationStyle = .fullScreen
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        title = displayTitle

        webView.navigationDelegate = self
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)

        // 顶部条：标题（文件名 / host:port）+ 关闭按钮。预览可能由模块在任意时刻唤起，
        // 用户必须随时能出来。
        titleLabel.text = displayTitle
        titleLabel.font = .preferredFont(forTextStyle: .headline)
        titleLabel.adjustsFontSizeToFitWidth = true
        titleLabel.lineBreakMode = .byTruncatingMiddle
        titleLabel.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(titleLabel)

        closeButton.setImage(UIImage(systemName: "xmark.circle.fill"), for: .normal)
        closeButton.accessibilityLabel = "关闭预览"
        closeButton.addTarget(self, action: #selector(close), for: .touchUpInside)
        closeButton.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(closeButton)

        NSLayoutConstraint.activate([
            titleLabel.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 8),
            titleLabel.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 16),
            titleLabel.trailingAnchor.constraint(equalTo: closeButton.leadingAnchor, constant: -8),
            titleLabel.centerYAnchor.constraint(equalTo: closeButton.centerYAnchor),
            closeButton.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 8),
            closeButton.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -12),
            closeButton.widthAnchor.constraint(equalToConstant: 32),
            closeButton.heightAnchor.constraint(equalToConstant: 32),
            webView.topAnchor.constraint(equalTo: titleLabel.bottomAnchor, constant: 8),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])

        switch source {
        case .file(let fileURL):
            // 只读访问文件的父目录：同目录的静态资源能引，别的读不到。
            webView.loadFileURL(fileURL, allowingReadAccessTo: fileURL.deletingLastPathComponent())
        case .url(let url):
            // loopback dev server：直接按 URL 加载，导航被同源策略锁住。
            webView.load(URLRequest(url: url))
        }
    }

    @objc private func close() {
        dismiss(animated: true)
    }

    // MARK: - WKNavigationDelegate

    /// 文件模式只放行父目录内的 `file:`；URL 模式只放行与目标同源的导航。
    /// 其余一律取消——预览页不是浏览器。
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }
        let allowed: Bool
        switch source {
        case .file(let fileURL):
            allowed = url.isFileURL && Self.isInside(url, of: fileURL.deletingLastPathComponent())
        case .url(let origin):
            allowed = Self.isSameOrigin(url, as: origin)
        }
        decisionHandler(allowed ? .allow : .cancel)
    }

    /// `target="_blank"` 之类的新窗口请求：预览里没有新窗口，直接取消。
    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        nil
    }

    /// 顶部条标题：文件模式显示文件名，URL 模式显示 `host:port`。
    private var displayTitle: String {
        switch source {
        case .file(let url):
            return url.lastPathComponent
        case .url(let url):
            guard let host = url.host, let port = url.port else {
                return url.absoluteString
            }
            // IPv6 字面量要加方括号才是合法的 host:port 写法。
            return host.contains(":") ? "[\(host)]:\(port)" : "\(host):\(port)"
        }
    }

    /// `url` 与 `origin` 是否同源：scheme 固定 `http`，host（忽略大小写）
    /// 与端口必须全等——预览页只在目标 dev server 里活动。
    private static func isSameOrigin(_ url: URL, as origin: URL) -> Bool {
        guard url.scheme?.lowercased() == "http",
              let host = url.host?.lowercased(),
              let originHost = origin.host?.lowercased(),
              host == originHost
        else { return false }
        return url.port == origin.port
    }

    /// 路径是否落在目录 `dir` 内（含 dir 本身）。
    private static func isInside(_ url: URL, of dir: URL) -> Bool {
        let file = url.standardizedFileURL.resolvingSymlinksInPath().pathComponents
        let base = dir.standardizedFileURL.resolvingSymlinksInPath().pathComponents
        guard file.count >= base.count else { return false }
        return Array(file.prefix(base.count)) == base
    }
}
