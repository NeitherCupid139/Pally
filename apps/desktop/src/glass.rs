//! 宿主原生顶栏按钮（macOS 26+ 的 Liquid Glass）—— P0.14。
//!
//! 顶栏按钮是**平台控件**：Apple 在 macOS 26 用 `NSGlassEffectView`
//! （液态玻璃）画玻璃面板，iOS 26 用 `UIGlassEffect` /
//! `glassButtonConfiguration`。TSX 的 `GlassButton` 是设计稿的 CSS 复刻
//! （半透明渐变 + 内阴影），在 macOS 上永远只是「像」玻璃，不会跟着
//! 系统外观、强调色、降低透明度设置走。所以顶栏这一类交给宿主用原生控件画。
//!
//! **材质是设计稿的白色玻璃**：`NSGlassEffectView.tintColor`（液态玻璃的
//! 染色字段，Apple 文档：玻璃的背景与效果都向该颜色靠拢）设为不透明白。
//! 不用 `NSButton` + `NSBezelStyleGlass`：那个材质由系统按外观与强调色
//! 决定（深色外观下是黑玻璃），没有白色口子。点击由内嵌的**无边框**
//! `NSButton` 承担（玻璃只保证 `contentView` 在效果内，所以按钮与图标
//! 一律放进 `contentView`，层级才对）；玻璃视图是组件根，nsh 布局只动
//! 根的 frame，内容在根里居中。
//!
//! 边界不变：本组件只负责**画按钮 + 上报按下**，不带任何业务判定
//! （`ARCHITECTURE.md` §2）；按钮做什么仍由模块的 `onClick` 决定。
//!
//! 版本门槛：`NSGlassEffectView` 是 macOS 26 才有的类。低于 26 时
//! **两个组件都不注册**，模块里的探针收不到 `ready`，继续用 TSX 的
//! `GlassButton`——老系统上不会出现空白按钮。

use std::rc::Rc;

use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::{
    define_class, msg_send, sel, DefinedClass, MainThreadMarker, MainThreadOnly,
};
use nsh_platform_macos::objc2_app_kit::{
    NSAccessibility, NSAutoresizingMaskOptions, NSAppearance, NSAppearanceCustomization,
    NSAppearanceName, NSAppearanceNameAqua, NSButton, NSButtonType, NSCellImagePosition, NSColor,
    NSControlStateValueOff, NSControlStateValueOn, NSFont, NSFontWeightMedium,
    NSFontWeightSemibold, NSGlassEffectView, NSGlassEffectViewStyle, NSImage, NSImageScaling,
    NSImageSymbolConfiguration, NSSwitch, NSView,
};
use nsh_platform_macos::objc2_foundation::{
    NSOperatingSystemVersion, NSObject, NSObjectProtocol, NSProcessInfo, NSRect, NSString,
};
use nsh_platform_macos::{ComponentContext, NativeComponent};

/// 按钮组件名：与 `shared/ui/src/nativeui.tsx` 的 `nativeComponent(...)` 一致。
const BUTTON: &str = "PallyGlassButton";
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
    /// 组件根：液态玻璃，白色 tint（见模块注释）。
    glass: Retained<NSGlassEffectView>,
    /// 玻璃 `contentView` 里的无边框按钮：铺满玻璃、只画内容不画 bezel，
    /// 点击与按下反馈都由它给。
    button: Retained<NSButton>,
    /// AppKit 不持有 target；没有这一份，点击会发给已释放的对象。
    _target: Retained<GlassTarget>,
}

impl GlassButton {
    fn new(ctx: ComponentContext, mtm: MainThreadMarker) -> Self {
        // 根是液态玻璃。`Regular` 是标准玻璃（`Clear` 更透，适合叠在
        // 已有材质上；按钮是实心小面，用 Regular）。
        let glass = NSGlassEffectView::initWithFrame(NSGlassEffectView::alloc(mtm), NSRect::ZERO);
        glass.setStyle(NSGlassEffectViewStyle::Regular);
        // 白色 tint，**不是半透明白**：设计稿的顶栏是白色玻璃；alpha < 1
        // 会让底下的画布色透上来（深色外观下就发黑），与「不要透明」相反。
        glass.setTintColor(Some(&NSColor::whiteColor()));
        // 玻璃按浅色外观渲染：深色系统下 `Regular` 会把材质压暗，白 tint
        // 也救不回纯白。顶栏在设计稿里只有浅色一套，这里锁外观而不是
        // 期待 tint 覆盖系统配色。
        // SAFETY: `NSAppearanceNameAqua` 是 AppKit 导出的常量 extern static。
        let aqua_name: &NSAppearanceName = unsafe { NSAppearanceNameAqua };
        if let Some(aqua) = NSAppearance::appearanceNamed(aqua_name) {
            glass.setAppearance(Some(&aqua));
        }
        // 圆角：设计稿 icon-only 是正圆 → 半径取半边长；胶囊取半高。
        // 具体值在 set_prop（`text` 决定形状）与 resize（拿到边长）里刷新，
        // 这里先给 40pt 正圆的默认值（与 BarButton 的默认 size 一致）。
        glass.setCornerRadius(20.0);

        // contentView 里放按钮：玻璃只保证 contentView 被放进效果内部，
        // 自由子视图的层级不保证，所以按钮必须挂在 contentView 上。
        // 按钮无边框、只画图标 / 文字；按下反馈走 AppKit 的 highlight。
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
        button.setContentTintColor(Some(&NSColor::blackColor()));
        // SAFETY: `NSFontWeightSemibold` 是 AppKit 导出的常量 extern static。
        let font = unsafe {
            NSFont::systemFontOfSize_weight(14.0, NSFontWeightSemibold)
        };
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

    /// 把按钮的固有尺寸报给布局，**只作模块没给 style 尺寸时的兜底**：
    /// nsh 的测量是 `known.unwrap_or(own)`——模块用 `style` 显式给了宽高
    /// （`BarButton` 给的是设计稿的 `size`）就完全采用它；没给时才用
    /// AppKit 的度量（胶囊宽度、文字按钮的宽高都是 AppKit 的规矩，
    /// 不自己发明）。
    ///
    /// 圆角取**实际显示高度**（frame 在则用 frame，否则用 fitting）的一
    /// 半：icon-only 是正圆、带文字是胶囊，同一个公式都成立。模块侧
    /// style 尺寸先于这里到达不了——几何在 nsh 布局批次应用，所以真正
    /// 的精调由 frame 变化后的下一轮 `set_prop` / 这里的 fitting 决定，
    /// 设计稿两档尺寸（36 / 40）都落在半高圆角上，偏差为零。
    fn resize(&self) {
        let fit = self.button.fittingSize();
        let shown = self.glass.frame().size;
        let height = if shown.height >= 8.0 { shown.height } else { fit.height };
        let radius = height.max(1.0) / 2.0;
        self.glass.setCornerRadius(radius);
        self.ctx.set_size(fit.width as f32, fit.height as f32);
    }

    fn set_symbol(&self, symbol: Option<&str>) {
        let image = symbol.filter(|s| !s.is_empty()).and_then(|name| {
            let base = NSImage::imageWithSystemSymbolName_accessibilityDescription(
                &NSString::from_str(name),
                None,
            )?;
            // 图标尺寸跟设计稿的 Icon（18–19pt）：symbol 配置显式定，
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
        // NSGlassEffectView 直接继承 NSView：一层 into_super 到位。
        Retained::into_super(self.glass.clone())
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
            // `on` 有值 = 可切换按钮（顶栏的「当前页」）；`null` = 瞬时按钮。
            // 无边框按钮不画「on」的填充；当前页由模块侧样式（Icon 描边
            // 粗细等）表达，这里只保持状态语义。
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
