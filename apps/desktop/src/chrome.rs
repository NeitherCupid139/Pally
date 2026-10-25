//! Layer 3 的原生外壳（macOS / AppKit）。
//!
//! 与 `shared/components/src/native.tsx` 的绑定一一对应：
//!   PallyGlassSurface / PallyGlassSegmented / PallySearchField / PallySidebar
//!   PallyComponentsCapability（能力探针）
//!
//! 玻璃按钮 `PallyGlassButton` 由 `glass.rs` 提供（macOS 26+ 系统玻璃 bezel），
//! 这里不重复注册。
//!
//! 边界不变：宿主只负责「画」与把交互转成 emit；值的所有权在模块。

use std::rc::Rc;

use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::{
    define_class, msg_send, sel, DefinedClass, MainThreadMarker, MainThreadOnly,
};
use nsh_platform_macos::objc2_app_kit::{
    NSAccessibility, NSColor, NSFontWeightBold, NSFontWeightMedium, NSFontWeightRegular,
    NSFontWeightSemibold, NSGlassEffectView, NSGlassEffectViewStyle, NSImage, NSImageScaling,
    NSImageSymbolConfiguration, NSImageView, NSSearchField, NSSegmentStyle, NSSegmentedControl,
    NSView, NSVisualEffectBlendingMode, NSVisualEffectMaterial, NSVisualEffectState,
    NSVisualEffectView,
};
use nsh_platform_macos::objc2_foundation::{
    NSObject, NSObjectProtocol, NSOperatingSystemVersion, NSProcessInfo, NSRect, NSString,
};
use nsh_platform_macos::{ComponentContext, NativeComponent};
use serde_json::json;

const SURFACE: &str = "PallyGlassSurface";
const SEGMENTED: &str = "PallyGlassSegmented";
const SEARCH: &str = "PallySearchField";
const SIDEBAR: &str = "PallySidebar";
const PROBE: &str = "PallyComponentsCapability";

pub fn register(app_view: &nsh_platform_macos::AppView) {
    app_view.register_component(
        SURFACE,
        Rc::new(move |ctx: ComponentContext| {
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            Box::new(GlassSurface::new(ctx, mtm))
        }),
    );
    app_view.register_component(
        SEGMENTED,
        Rc::new(move |ctx: ComponentContext| {
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            Box::new(Segmented::new(ctx, mtm))
        }),
    );
    app_view.register_component(
        SEARCH,
        Rc::new(move |ctx: ComponentContext| {
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            Box::new(SearchField::new(ctx, mtm))
        }),
    );
    app_view.register_component(
        SIDEBAR,
        Rc::new(move |ctx: ComponentContext| {
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            Box::new(Sidebar::new(ctx, mtm))
        }),
    );
    app_view.register_component(
        SFSYMBOL,
        Rc::new(move |ctx: ComponentContext| {
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            Box::new(SFSymbol::new(ctx, mtm))
        }),
    );
    app_view.register_component(
        PROBE,
        Rc::new(move |ctx: ComponentContext| {
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            let ready = ctx.clone();
            dispatch2::DispatchQueue::main().exec_async(move || {
                ready.emit("ready", json!({ "names": native_names() }));
            });
            Box::new(Probe::new(mtm))
        }),
    );
}

/// 当前实际注册的原生组件名（玻璃按钮只在 macOS 26+ 才有）。
fn native_names() -> Vec<&'static str> {
    let mut names = vec![SURFACE, SEGMENTED, SEARCH, SIDEBAR, SFSYMBOL, PROBE];
    if liquid_glass_available() {
        names.push("PallyGlassButton");
    }
    names
}

fn liquid_glass_available() -> bool {
    NSProcessInfo::processInfo().isOperatingSystemAtLeastVersion(NSOperatingSystemVersion {
        majorVersion: 26,
        minorVersion: 0,
        patchVersion: 0,
    })
}

// MARK: - 能力探针

struct Probe(Retained<NSView>);

impl Probe {
    fn new(mtm: MainThreadMarker) -> Self {
        Probe(NSView::initWithFrame(NSView::alloc(mtm), NSRect::ZERO))
    }
}

impl NativeComponent for Probe {
    fn view(&self) -> Retained<NSView> {
        self.0.clone()
    }

    fn set_prop(&mut self, _name: &str, _value: Option<&serde_json::Value>) {}
}

// MARK: - GlassSurface

enum SurfaceImpl {
    Glass(Retained<NSGlassEffectView>),
    Vibrancy(Retained<NSVisualEffectView>),
}

struct GlassSurface {
    imp: SurfaceImpl,
}

impl GlassSurface {
    fn new(_ctx: ComponentContext, mtm: MainThreadMarker) -> Self {
        if liquid_glass_available() {
            let glass =
                NSGlassEffectView::initWithFrame(NSGlassEffectView::alloc(mtm), NSRect::ZERO);
            glass.setStyle(NSGlassEffectViewStyle::Regular);
            glass.setCornerRadius(14.0);
            Self {
                imp: SurfaceImpl::Glass(glass),
            }
        } else {
            let vibrancy =
                NSVisualEffectView::initWithFrame(NSVisualEffectView::alloc(mtm), NSRect::ZERO);
            vibrancy.setMaterial(NSVisualEffectMaterial::HUDWindow);
            vibrancy.setBlendingMode(NSVisualEffectBlendingMode::BehindWindow);
            vibrancy.setState(NSVisualEffectState::Active);
            Self {
                imp: SurfaceImpl::Vibrancy(vibrancy),
            }
        }
    }
}

impl NativeComponent for GlassSurface {
    fn view(&self) -> Retained<NSView> {
        match &self.imp {
            SurfaceImpl::Glass(view) => Retained::into_super(view.clone()),
            SurfaceImpl::Vibrancy(view) => Retained::into_super(view.clone()),
        }
    }

    fn set_prop(&mut self, name: &str, value: Option<&serde_json::Value>) {
        match (name, &self.imp) {
            ("radius", SurfaceImpl::Glass(view)) => {
                view.setCornerRadius(value.and_then(|v| v.as_f64()).unwrap_or(14.0));
            }
            ("variant", SurfaceImpl::Glass(view)) => {
                let variant = value.and_then(|v| v.as_str()).unwrap_or("regular");
                view.setStyle(if variant == "clear" {
                    NSGlassEffectViewStyle::Clear
                } else {
                    NSGlassEffectViewStyle::Regular
                });
            }
            ("variant", SurfaceImpl::Vibrancy(view)) => {
                let variant = value.and_then(|v| v.as_str()).unwrap_or("regular");
                let material = if variant == "clear" {
                    NSVisualEffectMaterial::Popover
                } else {
                    NSVisualEffectMaterial::HUDWindow
                };
                view.setMaterial(material);
            }
            _ => {}
        }
    }
}

// MARK: - 事件 target

define_class!(
    /// 分段控件与搜索框共用的 target。
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[ivars = ComponentContext]
    #[name = "PallyChromeTarget"]
    struct ChromeTarget;

    unsafe impl NSObjectProtocol for ChromeTarget {}

    impl ChromeTarget {
        #[unsafe(method(segmentChanged:))]
        fn segment_changed(&self, sender: Option<&NSObject>) {
            let index = sender
                .and_then(|s| s.downcast_ref::<NSSegmentedControl>())
                .map(|c| c.selectedSegment())
                .unwrap_or(-1);
            self.ivars().emit("change", json!(index));
        }

        #[unsafe(method(searchChanged:))]
        fn search_changed(&self, sender: Option<&NSObject>) {
            let text = sender
                .and_then(|s| s.downcast_ref::<NSSearchField>())
                .map(|f| f.stringValue().to_string())
                .unwrap_or_default();
            self.ivars().emit("change", json!(text));
        }
    }
);

// MARK: - Segmented

struct Segmented {
    ctx: ComponentContext,
    control: Retained<NSSegmentedControl>,
    _target: Retained<ChromeTarget>,
}

impl Segmented {
    fn new(ctx: ComponentContext, mtm: MainThreadMarker) -> Self {
        let control =
            NSSegmentedControl::initWithFrame(NSSegmentedControl::alloc(mtm), NSRect::ZERO);
        control.setSegmentStyle(NSSegmentStyle::Automatic);

        let target: Retained<ChromeTarget> =
            unsafe { msg_send![super(ChromeTarget::alloc(mtm).set_ivars(ctx.clone())), init] };
        unsafe {
            control.setTarget(Some(&target));
            control.setAction(Some(sel!(segmentChanged:)));
        }

        Self {
            ctx,
            control,
            _target: target,
        }
    }

    fn rebuild(&self, labels: &[String], selected: isize) {
        self.control.setSegmentCount(labels.len() as isize);
        for (index, label) in labels.iter().enumerate() {
            self.control
                .setLabel_forSegment(&NSString::from_str(label), index as isize);
        }
        if selected >= 0 && selected < labels.len() as isize {
            self.control.setSelectedSegment(selected);
        }
        let fit = self.control.fittingSize();
        self.ctx.set_size(fit.width as f32, fit.height as f32);
    }
}

impl NativeComponent for Segmented {
    fn view(&self) -> Retained<NSView> {
        // NSSegmentedControl → NSControl → NSView
        Retained::into_super(Retained::into_super(self.control.clone()))
    }

    fn set_prop(&mut self, name: &str, value: Option<&serde_json::Value>) {
        match name {
            "labels" => {
                let labels: Vec<String> = value
                    .and_then(|v| v.as_array())
                    .map(|items| {
                        items
                            .iter()
                            .filter_map(|item| item.as_str().map(str::to_string))
                            .collect()
                    })
                    .unwrap_or_default();
                let selected = self.control.selectedSegment();
                self.rebuild(&labels, selected);
            }
            "selected" => {
                let selected = value.and_then(|v| v.as_i64()).unwrap_or(0) as isize;
                self.control.setSelectedSegment(selected);
            }
            "label" => {
                let label = value.and_then(|v| v.as_str()).unwrap_or("");
                self.control
                    .setAccessibilityLabel(Some(&NSString::from_str(label)));
            }
            _ => {}
        }
    }
}

// MARK: - SearchField

struct SearchField {
    ctx: ComponentContext,
    field: Retained<NSSearchField>,
    _target: Retained<ChromeTarget>,
}

impl SearchField {
    fn new(ctx: ComponentContext, mtm: MainThreadMarker) -> Self {
        let field = NSSearchField::initWithFrame(NSSearchField::alloc(mtm), NSRect::ZERO);
        field.setPlaceholderString(Some(&NSString::from_str("搜索")));

        let target: Retained<ChromeTarget> =
            unsafe { msg_send![super(ChromeTarget::alloc(mtm).set_ivars(ctx.clone())), init] };
        unsafe {
            field.setTarget(Some(&target));
            field.setAction(Some(sel!(searchChanged:)));
        }

        let this = Self {
            ctx,
            field,
            _target: target,
        };
        let fit = this.field.fittingSize();
        this.ctx.set_size(fit.width as f32, 33.0);
        this
    }
}

impl NativeComponent for SearchField {
    fn view(&self) -> Retained<NSView> {
        // NSSearchField → NSTextField → NSControl → NSView
        Retained::into_super(Retained::into_super(Retained::into_super(
            self.field.clone(),
        )))
    }

    fn set_prop(&mut self, name: &str, value: Option<&serde_json::Value>) {
        match name {
            "value" => {
                let text = value.and_then(|v| v.as_str()).unwrap_or("");
                if self.field.stringValue().to_string() != text {
                    self.field.setStringValue(&NSString::from_str(text));
                }
            }
            "placeholder" => {
                let text = value.and_then(|v| v.as_str()).unwrap_or("搜索");
                self.field
                    .setPlaceholderString(Some(&NSString::from_str(text)));
            }
            "label" => {
                let label = value.and_then(|v| v.as_str()).unwrap_or("搜索");
                self.field
                    .setAccessibilityLabel(Some(&NSString::from_str(label)));
            }
            _ => {}
        }
    }
}

// MARK: - Sidebar

struct Sidebar {
    view: Retained<NSVisualEffectView>,
}

impl Sidebar {
    fn new(_ctx: ComponentContext, mtm: MainThreadMarker) -> Self {
        let view = NSVisualEffectView::initWithFrame(NSVisualEffectView::alloc(mtm), NSRect::ZERO);
        view.setMaterial(NSVisualEffectMaterial::Sidebar);
        view.setBlendingMode(NSVisualEffectBlendingMode::BehindWindow);
        view.setState(NSVisualEffectState::Active);
        Self { view }
    }
}

impl NativeComponent for Sidebar {
    fn view(&self) -> Retained<NSView> {
        Retained::into_super(self.view.clone())
    }

    fn set_prop(&mut self, _name: &str, _value: Option<&serde_json::Value>) {}
}

// MARK: - SF Symbol（图标）

/// SF Symbol 组件名：与 `apps/components/src/Icon.tsx` 的绑定一致。
///
/// 苹果平台的图标走系统符号（字形、光学尺寸、粗细都是系统的）；其它平台由
/// 模块用 `<Canvas>` 画 lucide 路径，不经过这里。颜色用 `contentTintColor`
/// （模板渲染），所以同一份符号能跟着主题色走。
const SFSYMBOL: &str = "PallySFSymbol";

/// 一个 SF Symbol：只画一个符号，尺寸由模块的 layout 决定。
struct SFSymbol {
    view: Retained<NSImageView>,
    name: String,
    point_size: f64,
    weight: String,
    color: Option<Retained<NSColor>>,
}

impl SFSymbol {
    fn new(_ctx: ComponentContext, mtm: MainThreadMarker) -> Self {
        let view = NSImageView::initWithFrame(NSImageView::alloc(mtm), NSRect::ZERO);
        view.setImageScaling(NSImageScaling::ScaleProportionallyUpOrDown);
        Self {
            view,
            name: String::new(),
            point_size: 16.0,
            weight: "regular".to_owned(),
            color: None,
        }
    }

    /// 三个属性（名字 / 字号 / 粗细）共同决定图形，任一变化都重建一次。
    fn rebuild(&mut self) {
        let weight = match self.weight.as_str() {
            "medium" => unsafe { NSFontWeightMedium },
            "semibold" => unsafe { NSFontWeightSemibold },
            "bold" => unsafe { NSFontWeightBold },
            _ => unsafe { NSFontWeightRegular },
        };
        let image = if self.name.is_empty() {
            None
        } else {
            NSImage::imageWithSystemSymbolName_accessibilityDescription(
                &NSString::from_str(&self.name),
                None,
            )
            .map(|base| {
                // 显式定字号与粗细：不吃 controlSize 的隐式度量（与 `glass.rs` 同一做法）。
                let config = NSImageSymbolConfiguration::configurationWithPointSize_weight(
                    self.point_size,
                    weight,
                );
                base.imageWithSymbolConfiguration(&config).unwrap_or(base)
            })
        };
        if let Some(image) = &image {
            image.setTemplate(true);
        }
        self.view.setImage(image.as_deref());
        self.view.setContentTintColor(self.color.as_deref());
    }
}

impl NativeComponent for SFSymbol {
    fn view(&self) -> Retained<NSView> {
        // NSImageView → NSControl → NSView
        Retained::into_super(Retained::into_super(self.view.clone()))
    }

    fn set_prop(&mut self, name: &str, value: Option<&serde_json::Value>) {
        match name {
            "name" => {
                self.name = value.and_then(|v| v.as_str()).unwrap_or("").to_owned();
            }
            "pointSize" => {
                self.point_size = value.and_then(|v| v.as_f64()).unwrap_or(16.0);
            }
            "weight" => {
                self.weight = value
                    .and_then(|v| v.as_str())
                    .unwrap_or("regular")
                    .to_owned();
            }
            "color" => {
                self.color = value
                    .and_then(|v| v.as_str())
                    .and_then(parse_color)
                    .map(|(r, g, b, a)| NSColor::colorWithSRGBRed_green_blue_alpha(r, g, b, a));
            }
            _ => return,
        }
        self.rebuild();
    }
}

/// 模块传的是 CSS 颜色：只认 `#rrggbb` / `#rrggbbaa`。
/// `currentColor` 之类的语义色交给调用方换成具体值（模块里都是具体值）。
fn parse_color(text: &str) -> Option<(f64, f64, f64, f64)> {
    let hex = text.strip_prefix('#')?;
    let byte = |index: usize| u8::from_str_radix(hex.get(index..index + 2)?, 16).ok();
    let (r, g, b) = (byte(0)?, byte(2)?, byte(4)?);
    let a = if hex.len() >= 8 { byte(6)? } else { 255 };
    Some((
        f64::from(r) / 255.0,
        f64::from(g) / 255.0,
        f64::from(b) / 255.0,
        f64::from(a) / 255.0,
    ))
}
