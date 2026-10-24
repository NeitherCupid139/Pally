import NativeShell
import UIKit

// MARK: - Layer 3 原生组件（UIKit · 液态玻璃外壳）
//
// 与 `shared/components/src/native.tsx` 的绑定一一对应：
//   PallyGlassSurface / PallyGlassButton / PallyGlassSegmented / PallySearchField
//   PallyComponentsCapability（能力探针）
//
// 宿主只负责「画」与把交互转成 emit；值的所有权在模块。
// 真玻璃：iOS 26+ 的 prominent 玻璃按钮用 `UIButton.Configuration.prominentGlass()`
// （与 P0.16 同一条路线）；其余材质用系统的 `UIVisualEffectView` 毛玻璃，
// 外观/降透明度行为都跟随系统。

// MARK: 工具

private func pallyDouble(_ value: Any?) -> Double? {
    if let d = value as? Double { return d }
    if let n = value as? NSNumber { return n.doubleValue }
    return nil
}

private func pallyBool(_ value: Any?) -> Bool? {
    if let b = value as? Bool { return b }
    if let n = value as? NSNumber { return n.boolValue }
    return nil
}

private func pallyString(_ value: Any?) -> String? {
    value as? String
}

// MARK: - 能力探针

final class PallyComponentsCapabilityComponent: NSObject, NshComponent {
    private let ctx: NshComponentContext
    private let container = UIView(frame: .zero)

    var view: UIView { container }

    init(ctx: NshComponentContext) {
        self.ctx = ctx
        super.init()
        container.isUserInteractionEnabled = false
        container.backgroundColor = .clear
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.ctx.emit("ready", ["names": PallyComponents.nativeNames])
        }
    }

    func setProp(_ name: String, _ value: Any?) {}
    func command(_ name: String, _ args: Any?) {}
}

// MARK: - GlassSurface

final class PallyGlassSurfaceComponent: NSObject, NshComponent {
    private let ctx: NshComponentContext
    private let effect = UIVisualEffectView(effect: nil)
    private var radius: CGFloat = 14
    private var variant = "regular"

    var view: UIView { effect }

    init(ctx: NshComponentContext) {
        self.ctx = ctx
        super.init()
        effect.isUserInteractionEnabled = false
        effect.clipsToBounds = true
        applyMaterial()
    }

    func setProp(_ name: String, _ value: Any?) {
        switch name {
        case "radius":
            radius = CGFloat(pallyDouble(value) ?? 14)
            effect.layer.cornerRadius = radius
            effect.layer.cornerCurve = .continuous
        case "variant":
            variant = pallyString(value) ?? "regular"
            applyMaterial()
        default: break
        }
    }

    func command(_ name: String, _ args: Any?) {}

    private func applyMaterial() {
        let style: UIBlurEffect.Style
        switch variant {
        case "clear": style = .systemUltraThinMaterial
        case "dark": style = .systemThinMaterialDark
        default: style = .systemThinMaterial
        }
        effect.effect = UIBlurEffect(style: style)
        effect.layer.cornerRadius = radius
        effect.layer.cornerCurve = .continuous
    }
}

// MARK: - GlassButton

final class PallyGlassButtonComponent: NSObject, NshComponent {
    private let ctx: NshComponentContext
    private let button = UIButton(type: .system)
    private var symbol = ""
    private var text = ""
    private var variant = "regular"
    private var disabled = false

    var view: UIView { button }

    init(ctx: NshComponentContext) {
        self.ctx = ctx
        super.init()
        button.addTarget(self, action: #selector(pressed), for: .touchUpInside)
        rebuild()
    }

    @objc private func pressed() {
        ctx.emit("press")
    }

    func setProp(_ name: String, _ value: Any?) {
        switch name {
        case "symbol": symbol = pallyString(value) ?? ""
        case "text": text = pallyString(value) ?? ""
        case "label": button.accessibilityLabel = pallyString(value) ?? ""
        case "variant": variant = pallyString(value) ?? "regular"
        case "disabled": disabled = pallyBool(value) ?? false
        default: return
        }
        rebuild()
    }

    func command(_ name: String, _ args: Any?) {}

    private func rebuild() {
        var config: UIButton.Configuration
        if #available(iOS 26.0, *), variant == "prominent" {
            config = .prominentGlass()
        } else if variant == "prominent" {
            config = .filled()
        } else if variant == "clear" {
            config = .bordered()
        } else {
            config = .bordered()
        }

        config.title = text.isEmpty ? nil : text
        config.image = symbol.isEmpty
            ? nil
            : UIImage(systemName: symbol)?.applyingSymbolConfiguration(
                UIImage.SymbolConfiguration(pointSize: 15, weight: .semibold)
            )
        config.imagePadding = text.isEmpty ? 0 : 6
        config.cornerStyle = .capsule
        button.configuration = config
        button.isEnabled = !disabled
    }
}

// MARK: - GlassSegmented

final class PallyGlassSegmentedComponent: NSObject, NshComponent {
    private let ctx: NshComponentContext
    private let control = UISegmentedControl()
    private var labels: [String] = []

    var view: UIView { control }

    init(ctx: NshComponentContext) {
        self.ctx = ctx
        super.init()
        control.addTarget(self, action: #selector(changed), for: .valueChanged)
    }

    @objc private func changed() {
        ctx.emit("change", control.selectedSegmentIndex)
    }

    func setProp(_ name: String, _ value: Any?) {
        switch name {
        case "labels":
            if let list = value as? [String] {
                labels = list
            } else if let list = value as? [Any] {
                labels = list.map { String(describing: $0) }
            }
            control.removeAllSegments()
            for (index, title) in labels.enumerated() {
                control.insertSegment(withTitle: title, at: index, animated: false)
            }
        case "selected":
            let index = (value as? NSNumber)?.intValue ?? 0
            if index >= 0, index < control.numberOfSegments {
                control.selectedSegmentIndex = index
            }
        case "label":
            control.accessibilityLabel = pallyString(value) ?? ""
        default: break
        }
    }

    func command(_ name: String, _ args: Any?) {}
}

// MARK: - SearchField

final class PallySearchFieldComponent: NSObject, NshComponent, UITextFieldDelegate {
    private let ctx: NshComponentContext
    private let field = UISearchTextField()

    var view: UIView { field }

    init(ctx: NshComponentContext) {
        self.ctx = ctx
        super.init()
        field.delegate = self
        field.addTarget(self, action: #selector(changed), for: .editingChanged)
        field.returnKeyType = .search
    }

    @objc private func changed() {
        ctx.emit("change", field.text ?? "")
    }

    func textFieldShouldReturn(_ textField: UITextField) -> Bool {
        ctx.emit("submit")
        textField.resignFirstResponder()
        return true
    }

    func setProp(_ name: String, _ value: Any?) {
        switch name {
        case "value":
            let text = pallyString(value) ?? ""
            if field.text != text { field.text = text }
        case "placeholder": field.placeholder = pallyString(value) ?? "搜索"
        case "label": field.accessibilityLabel = pallyString(value) ?? "搜索"
        default: break
        }
    }

    func command(_ name: String, _ args: Any?) {}
}

// MARK: - 注册

enum PallyComponents {
    /// 与 `shared/components/src/native.tsx` 的组件名一致。
    /// iOS 没有侧栏材质，`PallySidebar` 不注册，`GlassSidebar` 自动走 TSX 兜底。
    static let nativeNames = [
        "PallyGlassSurface",
        "PallyGlassButton",
        "PallyGlassSegmented",
        "PallySearchField",
        "PallyComponentsCapability",
    ]

    @MainActor
    static func register(_ app: NshAppView) {
        app.register(component: "PallyComponentsCapability") { ctx in
            PallyComponentsCapabilityComponent(ctx: ctx)
        }
        app.register(component: "PallyGlassSurface") { ctx in
            PallyGlassSurfaceComponent(ctx: ctx)
        }
        app.register(component: "PallyGlassButton") { ctx in
            PallyGlassButtonComponent(ctx: ctx)
        }
        app.register(component: "PallyGlassSegmented") { ctx in
            PallyGlassSegmentedComponent(ctx: ctx)
        }
        app.register(component: "PallySearchField") { ctx in
            PallySearchFieldComponent(ctx: ctx)
        }
    }
}
