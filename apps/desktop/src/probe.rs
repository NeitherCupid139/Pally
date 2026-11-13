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
use nsh_platform_macos::objc2::{MainThreadMarker, MainThreadOnly};
use nsh_platform_macos::objc2_app_kit::NSView;
use nsh_platform_macos::objc2_foundation::{NSPoint, NSRect, NSSize};
use nsh_platform_macos::{ComponentContext, Components, NativeComponent};
use serde_json::json;

pub const PROBE_NAME: &str = "PallyComponentsCapability";

/// 已注册的宿主组件名（地图 ADR-0026、图表 ADR-0035）——从两个视图模块各自的
/// `COMPONENT_NAME` 取，此处不再手抄一份名单：抄漏一处就会「宿主明明能画、
/// 模块却以为不能」，直接反悔成 TSX 兜底。
fn host_component_names() -> Vec<&'static str> {
    vec![
        crate::mapview::COMPONENT_NAME,
        crate::diagramview::COMPONENT_NAME,
    ]
}

/// 组件句柄（`NativeComponent` 的实现方）：探针只报名单，视图 0×0 隐形。
/// `view()` 必须返回真 `NSView`——nsh 会把它挂进视图层级，之后还会沿
/// `superview` 走访问树；自造的 NSObject 类冒充 NSView 会在那里直接 panic。
pub struct PallyProbe {
    view: Retained<NSView>,
}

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
            let names: Vec<&str> = host_component_names();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(120));
                delayed.emit(
                    "ready",
                    serde_json::Value::String(json!({ "names": names }).to_string()),
                );
            });
            // 0×0 隐形视图：探针只报名单，不占地方。
            let view = NSView::initWithFrame(
                NSView::alloc(mtm),
                NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(0.0, 0.0)),
            );
            Box::new(PallyProbe { view })
        }),
    );
}
