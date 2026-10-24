//! 宿主原生顶栏按钮（macOS 26+ 的液态玻璃）—— P0.14。
//!
//! 顶栏按钮是**平台控件**。Apple《Adopting Liquid Glass》给按钮的官方路线
//! 就是系统按钮样式（AppKit 对应 `NSButton` + `NSBezelStyle::Glass`）：
//! 折射、高光、按压反馈都由系统材质给，不自己拼玻璃。
//!
//! 曾按 2026-10-22 的人工指示用 `NSGlassEffectView` + 不透明白 tint 自拼
//! 「白色玻璃」：tint 把材质盖死，渲染出来只剩一块白塑料圆片，没有玻璃感
//! （2026-10-23 人工反馈「丑」），改回系统玻璃。系统玻璃在深色外观下是
//! 黑玻璃的问题用**锁浅色外观**解决（顶栏只有浅色一套）。
//!
//! 形状交给系统：玻璃 bezel 的圆角几何由 AppKit 按内容尺寸画（icon-only
//! 接近正圆、带文字是胶囊），不再手动算 cornerRadius；可切换按钮（顶栏
//! 「当前页」）的选中填充也由系统 bezel 表达。
//!
//! 边界不变：本组件只负责**画按钮 + 上报按下**，不带任何业务判定
//! （`ARCHITECTURE.md` §2）；按钮做什么仍由模块的 `onClick` 决定。
//!
//! 版本门槛：`NSBezelStyleGlass` 是 macOS 26 才有的 bezel 样式。低于 26 时
//! **玻璃按钮与探针都不注册**，模块里的探针收不到 `ready`，继续用 TSX 的
//! `GlassButton`——老系统上不会出现错误样式的按钮。

use std::rc::Rc;

use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::{
    define_class, msg_send, sel, DefinedClass, MainThreadMarker, MainThreadOnly,
};
use nsh_platform_macos::objc2_app_kit::{
    NSAccessibility, NSAppearance, NSAppearanceCustomization, NSAppearanceName,
    NSAppearanceNameAqua, NSAutoresizingMaskOptions, NSBezelStyle, NSButton, NSButtonType,
    NSCellImagePosition, NSColor, NSControl, NSControlStateValueOff, NSControlStateValueOn, NSFont,
    NSFontWeightMedium, NSFontWeightSemibold, NSGlassEffectView, NSGlassEffectViewStyle, NSImage,
    NSImageScaling, NSImageSymbolConfiguration, NSResponder, NSSwitch, NSView,
};
use nsh_platform_macos::objc2_foundation::{
    NSObject, NSObjectProtocol, NSOperatingSystemVersion, NSProcessInfo, NSRect, NSString,
};
use nsh_platform_macos::{ComponentContext, NativeComponent};
use objc2_core_foundation::CGFloat;

/// 按钮组件名：与 `shared/ui/src/nativeui.tsx` 的 `nativeComponent(...)` 一致。
const BUTTON: &str = "PallyGlassButton";
/// prominent 玻璃按钮（强调色 tint，composer 的发送键）组件名。
const PROMINENT: &str = "PallyProminentGlassButton";
/// 原生开关组件名。
const SWITCH: &str = "PallyNativeSwitch";
/// 能力探针组件名：注册了它，模块才知道宿主真能画玻璃按钮。
const PROBE: &str = "PallyGlassCapability";

define_class!(
    /// 按钮的 target：把点击转成组件的 `press` 事件。
    ///
    /// AppKit 的控件**不持有** target，所以实例由 `GlassButton` 自己持有。
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[ivars = ComponentContext]
    #[name = "PallyGlassButtonTarget"]
    struct GlassTarget;

    unsafe impl NSObjectProtocol for GlassTarget {}

    impl GlassTarget {
        #[unsafe(method(pressed:))]
        fn pressed(&self, _sender: Option<&NSObject>) {
            self.ivars().emit("press", serde_json::Value::Null);
        }
    }
);

define_class!(
    /// 玻璃按钮的 AppKit 类：`NSButton` + 一条「圆角跟 frame 走」的规则。
    ///
    /// 为什么要派生而不是直接用 `NSButton`：`NSBezelStyleGlass` 的圆角是
    /// 系统按内容测量的**固定几何**，40×40 这种显式 frame 会画成圆角方
    /// 块，而 icon-only 的期望形状是正圆（`COMPAT.md` C-29）。`NSButton` 没
    /// 有公开的 cornerRadius，只能压它自己的 layer。
    ///
    /// 时机：nsh 的 `place_natives` 通过 `setFrame:` 设最终 frame，`resize()`
    /// 在布局批里跑、拿不到它——所以规则挂在 `setFrame:` 上，frame 一变就
    /// 重算（模块侧 `style` 改了尺寸也走这条路）。
    #[unsafe(super(NSButton, NSControl, NSView, NSResponder, NSObject))]
    #[thread_kind = MainThreadOnly]
    #[ivars = ()]
    #[name = "PallyGlassButtonView"]
    struct GlassButtonView;

    unsafe impl NSObjectProtocol for GlassButtonView {}

    impl GlassButtonView {
        #[unsafe(method(setFrame:))]
        fn set_frame(&self, frame: NSRect) {
            // SAFETY: NSView 自己的 frame setter。
            unsafe { msg_send![super(self), setFrame: frame] }
            // 半高圆角：icon-only 是正圆、带文字是胶囊，同一个公式都成立。
            let height = frame.size.height;
            if height >= 2.0 {
                self.setWantsLayer(true);
                if let Some(layer) = self.layer() {
                    layer.setCornerRadius((height / 2.0) as CGFloat);
                    layer.setMasksToBounds(true);
                }
            }
        }
    }
);

define_class!(
    /// 开关的 target：把状态切换转成组件的 `change` 事件（带新状态）。
    ///
    /// AppKit 的控件**不持有** target，所以实例由 `NativeSwitch` 自己持有。
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[ivars = ComponentContext]
    #[name = "PallyNativeSwitchTarget"]
    struct SwitchTarget;

    unsafe impl NSObjectProtocol for SwitchTarget {}

    impl SwitchTarget {
        #[unsafe(method(toggled:))]
        fn toggled(&self, sender: Option<&NSObject>) {
            // NSSwitch 的 state：0 = off，1 = on。
            let on = sender
                .and_then(|s| s.downcast_ref::<NSSwitch>())
                .map(|s| s.state() == NSControlStateValueOn)
                .unwrap_or(false);
            self.ivars().emit("change", serde_json::Value::Bool(on));
        }
    }
);

/// 把组件注册到 AppView（必须在 `load` 之前：只对之后创建的元素生效）。
///
/// - `PallyNativeSwitch`：macOS 10.15+（NSSwitch 随处可用），总是注册；
/// - `PallyGlassButton` / `PallyGlassCapability`：macOS 26+ 才注册，
///   模块据此留在 TSX 的 `GlassButton`。
pub fn register(app_view: &nsh_platform_macos::AppView) {
    app_view.register_component(
        SWITCH,
        Rc::new(move |ctx: ComponentContext| {
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            Box::new(NativeSwitch::new(ctx, mtm))
        }),
    );
    if !liquid_glass_available() {
        return;
    }
    app_view.register_component(
        BUTTON,
        Rc::new(move |ctx: ComponentContext| {
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            Box::new(GlassButton::new(ctx, mtm))
        }),
    );
    app_view.register_component(
        PROMINENT,
        Rc::new(move |ctx: ComponentContext| {
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            Box::new(ProminentGlassButton::new(ctx, mtm))
        }),
    );
    app_view.register_component(
        PROBE,
        Rc::new(move |ctx: ComponentContext| {
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            // 组件被创建 = 宿主已注册 = 能画玻璃按钮。只报这一件事。
            //
            // 推迟到主队列的下一轮：工厂在**挂载批次**里执行，`emit` 走的是
            // 引擎消息队列，同一批次内发出去的事件会排在这批挂载指令之后，
            // 但模块侧此时还在建视图。等这一轮主队列跑完再发，模块的
            // `onReady` 与所有 `If` 都已经就位。
            let ready = ctx.clone();
            dispatch2::DispatchQueue::main().exec_async(move || {
                ready.emit("ready", serde_json::Value::Null);
            });
            Box::new(Probe::new(mtm))
        }),
    );
}

/// 液态玻璃按钮是否可用（macOS 26+）。
fn liquid_glass_available() -> bool {
    NSProcessInfo::processInfo().isOperatingSystemAtLeastVersion(NSOperatingSystemVersion {
        majorVersion: 26,
        minorVersion: 0,
        patchVersion: 0,
    })
}

/// 探针的视图：零尺寸，只用来让模块知道宿主能力。
struct Probe(Retained<NSView>);

impl Probe {
    fn new(mtm: MainThreadMarker) -> Self {
        Probe(NSView::initWithFrame(
            NSView::alloc(mtm),
            nsh_platform_macos::objc2_foundation::NSRect::ZERO,
        ))
    }
}

impl NativeComponent for Probe {
    fn view(&self) -> Retained<NSView> {
        self.0.clone()
    }

    fn set_prop(&mut self, _name: &str, _value: Option<&serde_json::Value>) {}
}

pub struct GlassButton {
    ctx: ComponentContext,
    /// 玻璃 bezel 按钮：材质、圆角、按压反馈全是系统画的。
    button: Retained<GlassButtonView>,
    /// AppKit 不持有 target；没有这一份，点击会发给已释放的对象。
    _target: Retained<GlassTarget>,
}

impl GlassButton {
    fn new(ctx: ComponentContext, mtm: MainThreadMarker) -> Self {
        // 用派生类而不是 `NSButton`：圆角规则挂在它的 `setFrame:` 上
        // （见 `GlassButtonView`）。标题为空，target 稍后设置。
        // SAFETY: NSView 的指定初始化器；零 frame，nsh 布局后由
        // `place_natives` 的 `setFrame:` 给真实尺寸。
        let button: Retained<GlassButtonView> =
            unsafe { msg_send![GlassButtonView::alloc(mtm), initWithFrame: NSRect::ZERO] };
        button.setBordered(true);
        // 液态玻璃 bezel：macOS 26 的系统按钮样式（官方推荐路线，见模块
        // 注释）。不设 tint——材质的着色跟强调色走是系统行为，顶栏图标
        // 靠 imageScaling 与内容 tint 表达。
        button.setBezelStyle(NSBezelStyle::Glass);
        button.setImagePosition(NSCellImagePosition::ImageOnly);
        button.setImageScaling(NSImageScaling::ScaleProportionallyDown);
        button.setImageHugsTitle(true);
        button.setButtonType(NSButtonType::MomentaryPushIn);
        button.setRefusesFirstResponder(true);
        // 玻璃按浅色外观渲染：深色系统下系统玻璃是黑玻璃，顶栏只有
        // 浅色一套，这里锁外观而不是吃系统配色。
        // SAFETY: `NSAppearanceNameAqua` 是 AppKit 导出的常量 extern static。
        let aqua_name: &NSAppearanceName = unsafe { NSAppearanceNameAqua };
        if let Some(aqua) = NSAppearance::appearanceNamed(aqua_name) {
            button.setAppearance(Some(&aqua));
        }
        // SAFETY: `NSFontWeightSemibold` 是 AppKit 导出的常量 extern static。
        let font = unsafe { NSFont::systemFontOfSize_weight(14.0, NSFontWeightSemibold) };
        button.setFont(Some(&font));

        // SAFETY: `set_ivars` 之后立刻 `init`；target 由本结构体持有。
        let target: Retained<GlassTarget> =
            unsafe { msg_send![super(GlassTarget::alloc(mtm).set_ivars(ctx.clone())), init] };
        // SAFETY: target 是上面刚建好、由 `_target` 持有到组件卸载的对象。
        unsafe {
            button.setTarget(Some(&target));
            button.setAction(Some(sel!(pressed:)));
        }

        let this = Self {
            ctx,
            button,
            _target: target,
        };
        this.resize();
        this
    }

    /// 把按钮的固有尺寸报给布局，**只作模块没给 style 尺寸时的兜底**：
    /// nsh 的测量是 `known.unwrap_or(own)`——模块用 `style` 显式给了宽高
    /// （`BarButton` 给的是它的 `size`）就完全采用它；没给时才用
    /// AppKit 的度量。玻璃 bezel 的圆角由系统按 frame 画，**但 40pt 这类
    /// 显式方形 frame 会被画成圆角方块**，所以 `GlassButtonView` 的
    /// `setFrame:` 里额外把 layer 圆角压到半高（应用后即是正圆）。
    fn resize(&self) {
        let fit = self.button.fittingSize();
        self.ctx.set_size(fit.width as f32, fit.height as f32);
    }

    fn set_symbol(&self, symbol: Option<&str>) {
        let image = symbol.filter(|s| !s.is_empty()).and_then(|name| {
            let base = NSImage::imageWithSystemSymbolName_accessibilityDescription(
                &NSString::from_str(name),
                None,
            )?;
            // 图标尺寸跟 `Icon` 组件的 18–19pt 对齐：symbol 配置显式定，
            // 不吃 controlSize 的隐式度量。
            // SAFETY: `NSFontWeightMedium` 是 AppKit 导出的常量 extern static。
            let config = unsafe {
                NSImageSymbolConfiguration::configurationWithPointSize_weight(
                    18.0,
                    NSFontWeightMedium,
                )
            };
            base.imageWithSymbolConfiguration(&config)
        });
        self.button.setImage(image.as_deref());
    }
}

impl NativeComponent for GlassButton {
    fn view(&self) -> Retained<NSView> {
        // GlassButtonView → NSButton → NSControl → NSView：三层 into_super 到位。
        Retained::into_super(Retained::into_super(Retained::into_super(
            self.button.clone(),
        )))
    }

    fn set_prop(&mut self, name: &str, value: Option<&serde_json::Value>) {
        match name {
            "symbol" => self.set_symbol(value.and_then(|v| v.as_str())),
            "text" => {
                let text = value.and_then(|v| v.as_str()).unwrap_or("");
                self.button.setTitle(&NSString::from_str(text));
                self.button.setImagePosition(if text.is_empty() {
                    NSCellImagePosition::ImageOnly
                } else {
                    NSCellImagePosition::ImageLeading
                });
            }
            "label" => {
                let label = value.and_then(|v| v.as_str()).unwrap_or("");
                self.button
                    .setAccessibilityLabel(Some(&NSString::from_str(label)));
                self.button.setToolTip(Some(&NSString::from_str(label)));
            }
            // `on` 有值 = 可切换按钮（顶栏的「当前页」），选中态的填充由
            // 系统 bezel 表达；`null` = 瞬时按钮。
            "on" => match value.and_then(|v| v.as_bool()) {
                Some(on) => {
                    self.button.setButtonType(NSButtonType::Toggle);
                    self.button.setState(if on {
                        NSControlStateValueOn
                    } else {
                        NSControlStateValueOff
                    });
                }
                None => self.button.setButtonType(NSButtonType::MomentaryPushIn),
            },
            // Layer 3 的 `GlassButton`：禁用与变体。AppKit 没有 prominent 档，
            // 用系统强调色 tint 表达（`prominent`），其余保持系统玻璃材质。
            "disabled" => {
                let disabled = value.and_then(|v| v.as_bool()).unwrap_or(false);
                self.button.setEnabled(!disabled);
            }
            "variant" => {
                let variant = value.and_then(|v| v.as_str()).unwrap_or("regular");
                let tint = if variant == "prominent" {
                    Some(NSColor::controlAccentColor())
                } else {
                    None
                };
                self.button.setContentTintColor(tint.as_deref());
            }
            _ => return,
        }
        self.resize();
    }
}

/// **Prominent 玻璃按钮**（composer 的发送键）—— 强调色 tint 的液态玻璃。
///
/// AppKit 没有 SwiftUI `ToolbarItem.style = .prominent` 的对应物
/// （`NSGlassEffectViewStyle` 只有 Regular/Clear，`NSBezelStyleGlass` 只
/// 有一档），所以走《Adopting Liquid Glass》的「自定义视图 + 玻璃」官方
/// 路线：`NSGlassEffectView`（`tintColor` = 系统强调色）+ 内嵌无边框
/// `NSButton` 承接点击。这与 iOS 侧 `UIButton.Configuration.prominentGlass`
/// 语义一致（强调色 prominent 玻璃），两平台共用模块侧的同一个组件名。
///
/// 不锁浅色外观：强调色 tint 在深浅两种外观下都是系统配好的可读色。
pub struct ProminentGlassButton {
    ctx: ComponentContext,
    /// 根：液态玻璃（强调色 tint）；组件根由 nsh 布局。
    glass: Retained<NSGlassEffectView>,
    /// 玻璃 `contentView` 里的无边框按钮（玻璃只保证 contentView 在效果内）。
    button: Retained<NSButton>,
    /// AppKit 不持有 target；没有这一份，点击会发给已释放的对象。
    _target: Retained<GlassTarget>,
}

impl ProminentGlassButton {
    fn new(ctx: ComponentContext, mtm: MainThreadMarker) -> Self {
        let glass = NSGlassEffectView::initWithFrame(NSGlassEffectView::alloc(mtm), NSRect::ZERO);
        // Regular：实心小面的标准玻璃（Clear 太透，tint 会被底色吃掉）。
        glass.setStyle(NSGlassEffectViewStyle::Regular);
        // 强调色 tint（「prominent」的 AppKit 表达）：玻璃的背景与效果都
        // 向它靠拢，跟随用户在系统设置里选的强调色。
        glass.setTintColor(Some(&NSColor::controlAccentColor()));
        // 玻璃是交互控件的背景：圆角取半高（正圆 / 胶囊），resize() 刷新。
        glass.setCornerRadius(20.0);

        // SAFETY: 标题为空、target 稍后设置；AppKit 的便捷构造器。
        let button = unsafe {
            NSButton::buttonWithTitle_target_action(&NSString::from_str(""), None, None, mtm)
        };
        button.setBordered(false);
        button.setImagePosition(NSCellImagePosition::ImageOnly);
        button.setImageScaling(NSImageScaling::ScaleProportionallyDown);
        button.setImageHugsTitle(true);
        button.setButtonType(NSButtonType::MomentaryPushIn);
        button.setRefusesFirstResponder(true);
        // 内容白色：强调色底上白图标对比由系统强调色保证（与 iOS 的
        // prominentGlass 白色前景一致）。
        button.setContentTintColor(Some(&NSColor::whiteColor()));
        // SAFETY: `NSFontWeightSemibold` 是 AppKit 导出的常量 extern static。
        let font = unsafe { NSFont::systemFontOfSize_weight(14.0, NSFontWeightSemibold) };
        button.setFont(Some(&font));
        // 铺满玻璃：nsh 只改根的 frame，contentView 与按钮靠自动缩放跟随。
        button.setAutoresizingMask(
            NSAutoresizingMaskOptions::ViewWidthSizable
                | NSAutoresizingMaskOptions::ViewHeightSizable,
        );

        // SAFETY: `set_ivars` 之后立刻 `init`；target 由本结构体持有。
        let target: Retained<GlassTarget> =
            unsafe { msg_send![super(GlassTarget::alloc(mtm).set_ivars(ctx.clone())), init] };
        // SAFETY: target 是上面刚建好、由 `_target` 持有到组件卸载的对象。
        unsafe {
            button.setTarget(Some(&target));
            button.setAction(Some(sel!(pressed:)));
        }
        glass.setContentView(Some(&button));

        let this = Self {
            ctx,
            glass,
            button,
            _target: target,
        };
        this.resize();
        this
    }

    /// 圆角 = 实际显示高度的一半（icon-only 正圆、带文字胶囊同一公式）；
    /// 固有尺寸只作模块没给 style 尺寸时的兜底（nsh 测量是
    /// `known.unwrap_or(own)`）。
    fn resize(&self) {
        let fit = self.button.fittingSize();
        let shown = self.glass.frame().size;
        let height = if shown.height >= 8.0 {
            shown.height
        } else {
            fit.height
        };
        self.glass.setCornerRadius(height.max(1.0) / 2.0);
        self.ctx.set_size(fit.width as f32, fit.height as f32);
    }

    fn set_symbol(&self, symbol: Option<&str>) {
        let image = symbol.filter(|s| !s.is_empty()).and_then(|name| {
            let base = NSImage::imageWithSystemSymbolName_accessibilityDescription(
                &NSString::from_str(name),
                None,
            )?;
            // SAFETY: `NSFontWeightSemibold` 是 AppKit 导出的常量 extern static。
            let config = unsafe {
                NSImageSymbolConfiguration::configurationWithPointSize_weight(
                    18.0,
                    NSFontWeightSemibold,
                )
            };
            base.imageWithSymbolConfiguration(&config)
        });
        self.button.setImage(image.as_deref());
    }
}

impl NativeComponent for ProminentGlassButton {
    fn view(&self) -> Retained<NSView> {
        Retained::into_super(self.glass.clone())
    }

    fn set_prop(&mut self, name: &str, value: Option<&serde_json::Value>) {
        match name {
            "symbol" => self.set_symbol(value.and_then(|v| v.as_str())),
            "label" => {
                let label = value.and_then(|v| v.as_str()).unwrap_or("");
                self.button
                    .setAccessibilityLabel(Some(&NSString::from_str(label)));
                self.button.setToolTip(Some(&NSString::from_str(label)));
            }
            // 禁用（composer 无内容且未录音）：压暗内容并吃掉点击。
            "disabled" => {
                let disabled = value.and_then(|v| v.as_bool()).unwrap_or(false);
                self.button.setEnabled(!disabled);
                self.button
                    .setContentTintColor(Some(&NSColor::whiteColor()));
            }
            _ => return,
        }
        self.resize();
    }
}

/// 原生开关（`NSSwitch`）—— 设置页的开关在 macOS 上是系统控件
/// （浅绿填充、惯性动画、VoiceOver 的 AXSwitch 语义都是系统的）。
///
/// 只上报状态与转发变化；开什么、默认值是多少由模块的 props 决定
/// （壳里零业务判定，`ARCHITECTURE.md` §2）。
pub struct NativeSwitch {
    switch: Retained<NSSwitch>,
    /// AppKit 不持有 target；没有这一份，切换会发给已释放的对象。
    _target: Retained<SwitchTarget>,
}

impl NativeSwitch {
    fn new(ctx: ComponentContext, mtm: MainThreadMarker) -> Self {
        // NSSwitch 的指定初始化器；零尺寸，nsh 布局后再设。
        let switch = NSSwitch::initWithFrame(NSSwitch::alloc(mtm), Default::default());
        // SAFETY: `set_ivars` 之后立刻 `init`；target 由本结构体持有。
        let target: Retained<SwitchTarget> =
            unsafe { msg_send![super(SwitchTarget::alloc(mtm).set_ivars(ctx)), init] };
        // SAFETY: target 是上面刚建好、由 `_target` 持有到组件卸载的对象。
        unsafe {
            switch.setTarget(Some(&target));
            switch.setAction(Some(sel!(toggled:)));
        }
        Self {
            switch,
            _target: target,
        }
    }
}

impl NativeComponent for NativeSwitch {
    fn view(&self) -> Retained<NSView> {
        Retained::into_super(Retained::into_super(self.switch.clone()))
    }

    fn set_prop(&mut self, name: &str, value: Option<&serde_json::Value>) {
        match name {
            "on" => {
                let on = value.and_then(|v| v.as_bool()).unwrap_or(false);
                // 只在与当前状态不同才 set：外部设状态不该打断用户正在拖的开关。
                let current = self.switch.state() == NSControlStateValueOn;
                if on != current {
                    self.switch.setState(if on {
                        NSControlStateValueOn
                    } else {
                        NSControlStateValueOff
                    });
                }
            }
            "label" => {
                let label = value.and_then(|v| v.as_str()).unwrap_or("");
                self.switch
                    .setAccessibilityLabel(Some(&NSString::from_str(label)));
            }
            _ => {}
        }
    }
}
