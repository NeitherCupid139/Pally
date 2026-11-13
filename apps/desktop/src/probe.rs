//! 能力探针（`native.tsx` 约定）—— 报宿主已注册的组件名。
//!
//! 约定：宿主注册原生组件时一并注册探针 `PallyComponentsCapability`，它 emit
//! `ready`，负载是已注册组件名（对象或 JSON 字符串）。模块侧 `hasNative(name)`
//! 逐个问，只有宿主真能画时才分流到原生；否则走 TSX 兜底（dev host / 老系统 /
//! iOS —— iOS 壳不注册这些组件，模块一律兜底）。
//!
//! 探针报的是**全部**已注册组件名（一个探针服务所有组件）：模块挂一次 onReady
//! 就拿到整张名单，不必为每个组件各注册一个同名探针。

use std::rc::Rc;

use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::{
    define_class, msg_send, MainThreadMarker, MainThreadOnly,
};
use nsh_platform_macos::objc2_app_kit::NSView;
use nsh_platform_macos::objc2_foundation::{
    NSObject, NSObjectProtocol, NSPoint, NSRect, NSSize,
};
use nsh_platform_macos::{ComponentContext, Components, NativeComponent};
use serde_json::json;

pub const PROBE_NAME: &str = "PallyComponentsCapability";

/// 已注册的宿主组件名。地图（ADR-0026）与图表（ADR-0035）都在内。
pub const HOST_COMPONENTS: &[&str] = &["PallyMap", "PallyDiagram"];

/// 组件句柄（`NativeComponent` 的实现方）：探针只报名单，视图 0×0 隐形
/// （宿主框架要求每个组件都持有可返回的 view；它不被读，但必须活着——
/// 视图若释放，探针元素就没了）。
pub struct PallyProbe {
    #[allow(dead_code)]
    view: Retained<NSView>,
}

struct ProbeIvars {
    /// 只被 `view()` 转发一次（探针的视图从不参与布局）；保留是为了
    /// `define_class!` 的 ivars 约定——没有它，NSObject 无从持有视图。
    #[allow(dead_code)]
    view: Retained<NSView>,
}

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "PallyProbeComponent"]
    #[ivars = ProbeIvars]
    struct ProbeComponent;

    unsafe impl NSObjectProtocol for ProbeComponent {}
);


impl NativeComponent for PallyProbe {
    fn view(&self) -> Retained<NSView> {
        self.view.clone()
    }

    fn set_prop(&mut self, _name: &str, _value: Option<&serde_json::Value>) {}
}

/// 注册探针（工厂里同步 emit 可能早于模块挂 onReady，挪到线程上稍后发）。
pub fn register(components: &Components) {
    components.register(
        PROBE_NAME,
        Rc::new(|ctx: ComponentContext| {
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            let delayed = ctx.clone();
            let names: Vec<&str> = HOST_COMPONENTS.to_vec();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(120));
                delayed.emit(
                    "ready",
                    serde_json::Value::String(json!({ "names": names }).to_string()),
                );
            });
            // 0×0 隐形视图：探针只报名单，不占地方。
            let frame = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(0.0, 0.0));
            // SAFETY: 主线程 + 指定初始化器（无外部输入解析）。
            let view: Retained<NSView> =
                unsafe { msg_send![NSView::alloc(mtm), initWithFrame: frame] };
            let probe = ProbeComponent::alloc(mtm).set_ivars(ProbeIvars { view });
            // SAFETY: 主线程 + ivars 已填；`init` 只是 NSObject 的指定初始化器。
            let probe: Retained<ProbeComponent> = unsafe { msg_send![super(probe), init] };
            Box::new(PallyProbe {
                view: unsafe { Retained::cast_unchecked::<NSView>(probe) },
            })
        }),
    );
}
