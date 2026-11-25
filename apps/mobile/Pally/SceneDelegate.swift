import UIKit

/// UIScene 生命周期（iOS 13+；iOS 26/27 起**必须**采用，否则 UIKit 在
/// 首次建场景时以 runtime issue 直接 SIGTRAP——真机/模拟器实测复现）。
///
/// 分工：`AppDelegate` 保留（系统仍要它做进程级回调），窗口创建搬到场景代理；
/// 这样多窗口/外接屏无需改业务代码。
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(
        _ scene: UIScene,
        willConnectTo session: UISceneSession,
        options connectionOptions: UIScene.ConnectionOptions
    ) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: windowScene)
        // P0.11：导航栏承载「审批 / 密钥」两个原生高风险界面入口。
        window.rootViewController = UINavigationController(
            rootViewController: HomeViewController()
        )
        window.makeKeyAndVisible()
        self.window = window
    }
}