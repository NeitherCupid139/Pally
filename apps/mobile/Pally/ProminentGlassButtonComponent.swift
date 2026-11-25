import NativeShell
import UIKit

/// **Prominent 玻璃按钮**（composer 的发送键）—— 强调色 tint 的液态玻璃
/// （P0.16）。iOS 26 的系统按钮样式：`UIButton.Configuration.prominentGlass`
/// （`UIButtonConfiguration.h`：`+prominentGlassButtonConfiguration`，
/// API_AVAILABLE(ios(26.0))），`tintColor` 跟随系统强调色即得「强调色
/// prominent 玻璃」——与桌面 `PallyProminentGlassButton`（AppKit 无
/// prominent 档，用 `NSGlassEffectView` + `controlAccentColor` tint 自组）
/// 语义一致，两平台共用模块侧的同一个组件名。
///
/// 与 `PallyBridgeComponent` 同一套 `NshComponent` 协议：`setProp` 收
/// `symbol`（SF Symbol 名）/ `label`（无障碍），`command` 只收 `press`
/// 之外的空闲；按下经 `emit("press")` 回模块。
///
/// iOS 26 以下（或 `prominentGlassButtonConfiguration` 不可用时）返回一个
/// 空视图：模块按探针（`PallyGlassCapability` 的 iOS 对应）决定是否分流。
final class ProminentGlassButtonComponent: NSObject, NshComponent {
    private let ctx: NshComponentContext
    private let button: UIButton

    var view: UIView { button }

    init(ctx: NshComponentContext) {
        self.ctx = ctx
        self.button = UIButton(type: .system)
        super.init()

        if #available(iOS 26.0, *) {
            var config = UIButton.Configuration.prominentGlass()
            // 强调色 tint：「prominent」的着色表达；前景由系统配白。
            config.image = nil
            config.buttonSize = .large
            button.configuration = config
        }
        button.addTarget(self, action: #selector(pressed), for: .touchUpInside)
    }

    @objc private func pressed() {
        ctx.emit("press")
    }

    func setProp(_ name: String, _ value: Any?) {
        switch name {
        case "symbol":
            guard let symbol = value as? String, !symbol.isEmpty else { return }
            let image = UIImage(systemName: symbol)?.applyingSymbolConfiguration(
                UIImage.SymbolConfiguration(pointSize: 18, weight: .semibold)
            )
            if #available(iOS 26.0, *) {
                button.configuration?.image = image
            } else {
                button.setImage(image, for: .normal)
            }
        case "label":
            let label = (value as? String) ?? ""
            button.accessibilityLabel = label
            if #available(iOS 26.0, *) {
                button.configuration?.title = nil
            }
        default:
            break
        }
    }

    func command(_ name: String, _ args: Any?) {
        // 无命令面：意图全部经 emit("press")。
    }
}
