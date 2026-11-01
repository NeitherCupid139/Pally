import NativeShell
import UIKit

/// 组件画廊（Layer 3）—— 宿主原生入口。
///
/// 加载 `apps/gallery` 的 bundle（`scripts/sync.sh` 放进 `nsh-gallery/`），
/// 注册与主窗口同一套 SwiftUI 组件，所以画廊里能直接看到「原生」路径。
final class GalleryViewController: UIViewController {
    private let app = NshAppView()

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "组件"
        view.backgroundColor = .systemBackground
        navigationItem.leftBarButtonItem = UIBarButtonItem(
            title: "关闭", style: .plain, target: self, action: #selector(close)
        )

        app.translatesAutoresizingMaskIntoConstraints = false
        app.onError = { message in
            NSLog("pally: gallery nsh error: \(message)")
        }
        view.addSubview(app)
        NSLayoutConstraint.activate([
            app.topAnchor.constraint(equalTo: view.topAnchor),
            app.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            app.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            app.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])

        do {
            // 画廊只用本地组件，不发网络请求。
            try app.grantCapabilities(#"{ "network": { "hosts": [] } }"#)
            PallyComponents.register(app)
            guard let url = Bundle.main.url(
                forResource: "bundle",
                withExtension: "js",
                subdirectory: "nsh-gallery"
            ) else {
                NSLog("pally: nsh-gallery/bundle.js 不在应用资源里 —— 先跑 scripts/sync.sh")
                return
            }
            // P1.10：画廊档——一屏铺大量示例，节点上限抬高（600k）。
            app.limits = NshLimits(memoryMB: 256, callBudget: 3, maxNodes: 600_000)
            try app.loadBundle(at: url)
        } catch {
            NSLog("pally: 无法加载组件画廊: \(error)")
        }
    }

    @objc private func close() {
        dismiss(animated: true)
    }
}
