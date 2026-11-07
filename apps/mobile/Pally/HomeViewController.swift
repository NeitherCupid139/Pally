import UIKit
import NativeShell

/// NSH 宿主壳（iOS）—— ROADMAP P0.10 + P0.11。
/// 只做这四件事，零业务逻辑：嵌入 `NshAppView` → 授予最小能力集 → 加载随包内置的首方模块
/// → 提供原生高风险界面入口（P0.11，见 Approvals/SecretsViewController）。
/// 任务状态机、策略、审批都在 `apps/cli`（`pally`），壳里没有任何一处业务判定。
final class HomeViewController: UIViewController {
    private let app = NshAppView()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground

        // P0.11/P0.12：原生高风险与连接设置入口（均为本壳原生 UIViewController，
        // 不经 TSX 沙箱；`approval.*` / `grant.*` / `device.*` 永不授予 TSX 模块）。
        navigationItem.rightBarButtonItems = [
            UIBarButtonItem(
                title: "组件", style: .plain, target: self,
                action: #selector(openGallery)
            ),
            UIBarButtonItem(
                title: "连接", style: .plain, target: self,
                action: #selector(openConnection)
            ),
            UIBarButtonItem(
                title: "密钥", style: .plain, target: self,
                action: #selector(openSecrets)
            ),
            UIBarButtonItem(
                title: "审批", style: .plain, target: self,
                action: #selector(openApprovals)
            ),
        ]

        app.translatesAutoresizingMaskIntoConstraints = false
        app.onError = { message in
            NSLog("pally: nsh error: \(message)")
        }
        view.addSubview(app)
        // 贴**安全区**而不是 `view` 边缘：导航栏是浮动玻璃样式（iOS 26+），
        // 内容若从 `view.topAnchor` 起画会钻到栏下——实测首页标题被
        // 「审批/密钥/连接/组件」四个胶囊压住。底部同理避开 home indicator。
        NSLayoutConstraint.activate([
            app.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            app.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            app.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            app.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
        ])

        // 宿主授予的**最小能力集**（ADR-0003 安全约束 3：默认最小集，按需放开）。
        // `shared/ui` 只加载 images.unsplash.com 的远程图片与 tile.openstreetmap.org
        // 的地图底图（ADR-0022），另用 `clipboard` 做消息「复制」（纯本机写入、用户主动触发）；
        // webview / statusBar 仍不授。
        // **绝不授予 loopback 网络**——否则 TSX 模块就有机会摸到本地 IPC（P0.11 的边界）。
        // 内容单一真源是 `shared/host-capabilities.json`；scripts/sync.sh 把它拷进
        // Pally 资源，这里读那份文件（与 apps/desktop 的 include_str! 同源同步）。
        do {
            guard let capURL = Bundle.main.url(
                forResource: "host-capabilities",
                withExtension: "json"
            ), let caps = try? String(contentsOf: capURL, encoding: .utf8) else {
                NSLog("pally: host-capabilities.json 不在应用资源里 —— 先跑 scripts/sync.sh")
                return
            }
            try app.grantCapabilities(caps)
            // scripts/sync.sh 已把 shared/ui 的构建产物放进 Resources 的 nsh/ 目录
            //（随包内置，不走签名下载）。加载 bundle.js（JS 源码）：
            // bundle.nshc 字节码只认构建它的那个运行时版本，等两端版本锁同一发行包后再切。
            guard let url = Bundle.main.url(
                forResource: "bundle",
                withExtension: "js",
                subdirectory: "nsh"
            ) else {
                NSLog("pally: bundle.js 不在应用资源里 —— 先跑 scripts/sync.sh")
                return
            }
            // P0.9 联调：先注册宿主桥（只对之后创建的元素生效），再加载模块。
            app.register(component: "PallyBridge") { [weak self] ctx in
                PallyBridgeComponent(ctx: ctx, presenter: self)
            }
            // P0.16：发送键的 prominent 玻璃（iOS 26+；老系统上组件注册了
            // 但返回空配置——模块按探针分流）。
            app.register(component: "PallyProminentGlassButton") { ctx in
                ProminentGlassButtonComponent(ctx: ctx)
            }
            // Layer 3 原生组件（SwiftUI）：与 shared/components 的
            // PallyButton / PallySwitch / PallyTextField / PallySegmentedControl 对应。
            PallyComponents.register(app)
            // P1.10：沙箱限额分级——主 app 档（384 MB / 400k 节点）。
            app.limits = NshLimits(memoryMB: 384, maxNodes: 400_000)
            // P1.9：信任目录里有验签通过的下载包时优先运行；否则回退内置模块
            //（签名是增强项，不是启动前提）。异步验签，成功后替换当前运行包。
            Task { @MainActor [weak app] in
                if let app, let pkg = await TrustedPackages.openDownloaded() {
                    NSLog("pally: 运行已验签下载包 \(pkg.info.id) \(pkg.info.version)")
                    app.run(pkg)
                } else if let app {
                    do {
                        try app.loadBundle(at: url)
                    } catch {
                        NSLog("pally: 无法加载模块: \(error)")
                    }
                }
            }
        } catch {
            NSLog("pally: 无法加载模块: \(error)")
        }
    }

    // P0.11：原生高风险界面（模态弹出，均为本壳原生组件）。
    @objc private func openApprovals() {
        present(UINavigationController(rootViewController: ApprovalsViewController()), animated: true)
    }

    @objc private func openSecrets() {
        present(UINavigationController(rootViewController: SecretsViewController()), animated: true)
    }

    // P0.12：设备凭据 / 连接设置（票据由 IPCClient 自动换取）。
    @objc private func openConnection() {
        present(UINavigationController(rootViewController: ConnectionViewController()), animated: true)
    }

    // Layer 3 组件画廊（apps/gallery）：与主窗口同一套原生组件。
    @objc private func openGallery() {
        present(UINavigationController(rootViewController: GalleryViewController()), animated: true)
    }

    // 模块用 StatusBar 设置状态栏时透传（NSH 文档要求宿主转发）。
    override var preferredStatusBarStyle: UIStatusBarStyle { NshAppView.preferredStatusBarStyle }
    override var prefersStatusBarHidden: Bool { NshAppView.prefersStatusBarHidden }
    override var preferredStatusBarUpdateAnimation: UIStatusBarAnimation {
        NshAppView.preferredStatusBarUpdateAnimation
    }
}
