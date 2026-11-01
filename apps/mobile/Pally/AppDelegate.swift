import UIKit

/// 进程级回调。iOS 26/27 起**窗口生命周期由 `SceneDelegate` 承担**
/// （`UIApplicationSceneManifest` 已声明）；这里不再建窗口——
/// 在 `didFinishLaunching` 里建 window 会与场景生命周期冲突，
/// 并在 iOS 26+/27 触发 runtime issue（SIGTRAP，实测复现）。
@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        true
    }

    /// 场景配置：默认配置交给 `SceneDelegate`。
    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        UISceneConfiguration(name: "Default", sessionRole: connectingSceneSession.role)
    }
}