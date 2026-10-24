import NativeShell
import SwiftUI
import UIKit

// MARK: - Layer 3 原生组件（SwiftUI）
//
// 这些组件与 `shared/components/src/native.tsx` 的绑定一一对应：
//   PallyButton / PallySwitch / PallyTextField / PallySegmentedControl
//   PallyComponentsCapability（能力探针）
//
// 分工（与 TSX 侧一致）：
// - 宿主只负责「画」与把交互转成 emit 事件；
// - 值的所有权在模块：`setProp` 写入，用户操作 `emit` 回去，等模块把新值写回；
// - 颜色/圆角/字号照 `shared/components/src/tokens.ts`，保证两条路是同一套皮肤。

// MARK: 工具

private func pallyBool(_ value: Any?) -> Bool? {
    if let b = value as? Bool { return b }
    if let n = value as? NSNumber { return n.boolValue }
    return nil
}

private func pallyInt(_ value: Any?) -> Int? {
    if let i = value as? Int { return i }
    if let n = value as? NSNumber { return n.intValue }
    return nil
}

private func pallyString(_ value: Any?) -> String? {
    value as? String
}

// MARK: - 能力探针

/// 注册即告诉模块：这些原生组件都可用。
final class PallyComponentsCapabilityComponent: NSObject, NshComponent {
    private let ctx: NshComponentContext
    private let container = UIView(frame: .zero)

    var view: UIView { container }

    init(ctx: NshComponentContext) {
        self.ctx = ctx
        super.init()
        container.isUserInteractionEnabled = false
        container.backgroundColor = .clear
        // 组件挂载后再发，确保模块已经订阅。
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.ctx.emit("ready", ["names": PallyComponents.nativeNames])
        }
    }

    func setProp(_ name: String, _ value: Any?) {}
    func command(_ name: String, _ args: Any?) {}
}

// MARK: - Button

final class PallyButtonModel: ObservableObject {
    @Published var title = ""
    @Published var variant = "primary"
    @Published var disabled = false
    @Published var block = false
}

private struct PallyButtonView: View {
    @ObservedObject var model: PallyButtonModel
    let onPress: () -> Void

    var body: some View {
        Group {
            switch model.variant {
            case "secondary":
                button.buttonStyle(.bordered)
            case "ghost":
                button.buttonStyle(.borderless)
            case "destructive":
                button.buttonStyle(.borderedProminent).tint(Color(red: 1.0, green: 0.23, blue: 0.19))
            default:
                button.buttonStyle(.borderedProminent)
            }
        }
        .controlSize(.large)
        .disabled(model.disabled)
        .frame(maxWidth: model.block ? .infinity : nil)
    }

    private var button: some View {
        Button(action: onPress) {
            Text(model.title).font(.system(size: 15, weight: .semibold))
        }
    }
}

final class PallyButtonComponent: NSObject, NshComponent {
    private let ctx: NshComponentContext
    private let model = PallyButtonModel()
    private let host: UIHostingController<PallyButtonView>

    var view: UIView { host.view }

    init(ctx: NshComponentContext) {
        self.ctx = ctx
        self.host = UIHostingController(
            rootView: PallyButtonView(model: model, onPress: { ctx.emit("press") })
        )
        super.init()
        host.view.backgroundColor = .clear
    }

    func setProp(_ name: String, _ value: Any?) {
        switch name {
        case "title": model.title = pallyString(value) ?? ""
        case "variant": model.variant = pallyString(value) ?? "primary"
        case "disabled": model.disabled = pallyBool(value) ?? false
        case "block": model.block = pallyBool(value) ?? false
        default: break
        }
    }

    func command(_ name: String, _ args: Any?) {}
}

// MARK: - Switch

final class PallySwitchModel: ObservableObject {
    @Published var on = false
    @Published var label = ""
}

private struct PallySwitchView: View {
    @ObservedObject var model: PallySwitchModel
    let onChange: (Bool) -> Void

    var body: some View {
        Toggle(
            isOn: Binding(
                get: { model.on },
                set: { onChange($0) }
            )
        ) {
            EmptyView()
        }
        .labelsHidden()
        .accessibilityLabel(model.label)
    }
}

final class PallySwitchComponent: NSObject, NshComponent {
    private let ctx: NshComponentContext
    private let model = PallySwitchModel()
    private let host: UIHostingController<PallySwitchView>

    var view: UIView { host.view }

    init(ctx: NshComponentContext) {
        self.ctx = ctx
        self.host = UIHostingController(
            rootView: PallySwitchView(model: model, onChange: { ctx.emit("change", $0) })
        )
        super.init()
        host.view.backgroundColor = .clear
    }

    func setProp(_ name: String, _ value: Any?) {
        switch name {
        case "on": model.on = pallyBool(value) ?? false
        case "label": model.label = pallyString(value) ?? ""
        default: break
        }
    }

    func command(_ name: String, _ args: Any?) {}
}

// MARK: - TextField

final class PallyTextFieldModel: ObservableObject {
    @Published var value = ""
    @Published var placeholder = ""
    @Published var label = ""
    @Published var secure = false
}

private struct PallyTextFieldView: View {
    @ObservedObject var model: PallyTextFieldModel
    let onChange: (String) -> Void
    let onSubmit: () -> Void

    var body: some View {
        Group {
            if model.secure {
                SecureField(model.placeholder, text: binding)
            } else {
                TextField(model.placeholder, text: binding)
            }
        }
        .textFieldStyle(.roundedBorder)
        .onSubmit(onSubmit)
        .accessibilityLabel(model.label)
    }

    private var binding: Binding<String> {
        Binding(
            get: { model.value },
            set: { onChange($0) }
        )
    }
}

final class PallyTextFieldComponent: NSObject, NshComponent {
    private let ctx: NshComponentContext
    private let model = PallyTextFieldModel()
    private let host: UIHostingController<PallyTextFieldView>

    var view: UIView { host.view }

    init(ctx: NshComponentContext) {
        self.ctx = ctx
        self.host = UIHostingController(
            rootView: PallyTextFieldView(
                model: model,
                onChange: { ctx.emit("change", $0) },
                onSubmit: { ctx.emit("submit") }
            )
        )
        super.init()
        host.view.backgroundColor = .clear
    }

    func setProp(_ name: String, _ value: Any?) {
        switch name {
        case "value": model.value = pallyString(value) ?? ""
        case "placeholder": model.placeholder = pallyString(value) ?? ""
        case "label": model.label = pallyString(value) ?? ""
        case "secure": model.secure = pallyBool(value) ?? false
        default: break
        }
    }

    func command(_ name: String, _ args: Any?) {}
}

// MARK: - SegmentedControl

final class PallySegmentedModel: ObservableObject {
    @Published var labels: [String] = []
    @Published var selected = 0
    @Published var label = ""
}

private struct PallySegmentedView: View {
    @ObservedObject var model: PallySegmentedModel
    let onChange: (Int) -> Void

    var body: some View {
        Picker(
            model.label,
            selection: Binding(
                get: { model.selected },
                set: { onChange($0) }
            )
        ) {
            ForEach(Array(model.labels.enumerated()), id: \.offset) { index, text in
                Text(text).tag(index)
            }
        }
        .pickerStyle(.segmented)
        .labelsHidden()
    }
}

final class PallySegmentedControlComponent: NSObject, NshComponent {
    private let ctx: NshComponentContext
    private let model = PallySegmentedModel()
    private let host: UIHostingController<PallySegmentedView>

    var view: UIView { host.view }

    init(ctx: NshComponentContext) {
        self.ctx = ctx
        self.host = UIHostingController(
            rootView: PallySegmentedView(model: model, onChange: { ctx.emit("change", $0) })
        )
        super.init()
        host.view.backgroundColor = .clear
    }

    func setProp(_ name: String, _ value: Any?) {
        switch name {
        case "labels":
            if let list = value as? [String] {
                model.labels = list
            } else if let list = value as? [Any] {
                model.labels = list.map { String(describing: $0) }
            }
        case "selected": model.selected = pallyInt(value) ?? 0
        case "label": model.label = pallyString(value) ?? ""
        default: break
        }
    }

    func command(_ name: String, _ args: Any?) {}
}

// MARK: - 注册

/// 宿主注册表：主窗口与组件画廊共用同一套原生组件。
enum PallyComponents {
    /// 与 `shared/components/src/native.tsx` 的组件名一致。
    static let nativeNames = [
        "PallyButton",
        "PallySwitch",
        "PallyTextField",
        "PallySegmentedControl",
        "PallyComponentsCapability",
    ]

    /// 必须在 `loadBundle` 之前调用（只对之后创建的元素生效）。
    @MainActor
    static func register(_ app: NshAppView) {
        app.register(component: "PallyComponentsCapability") { ctx in
            PallyComponentsCapabilityComponent(ctx: ctx)
        }
        app.register(component: "PallyButton") { ctx in
            PallyButtonComponent(ctx: ctx)
        }
        app.register(component: "PallySwitch") { ctx in
            PallySwitchComponent(ctx: ctx)
        }
        app.register(component: "PallyTextField") { ctx in
            PallyTextFieldComponent(ctx: ctx)
        }
        app.register(component: "PallySegmentedControl") { ctx in
            PallySegmentedControlComponent(ctx: ctx)
        }
    }
}
