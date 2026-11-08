//! 宿主地图组件（`PallyMap`，ADR-0026）—— TSX 模块里的地图卡走真 WKWebView。
//!
//! 模块不授予 `webview` 能力（铁律 7）；但瓦片地图的平移 / 缩放 / 惯性是
//! 浏览器合成器的强项，TSX 里手搓 PanResponder 拖拽效果不佳（2026-11-08
//! 首轮被人工否掉）。宿主因此注册原生组件：页面 = 壳内 vendored 静态资源
//! （`assets/map/`，Leaflet + 胶水，构建期内联），只拉公共瓦片
//! `tile.openstreetmap.org`，不访问 loopback / 密钥。
//!
//! 数据面：
//! - 模块 → 页面：单一 prop `state`（JSON：`markers` / `center` / `zoom` /
//!   `route` / `activeId`），页面就绪前暂存，就绪后每次变化
//!   `evaluateJavaScript` 推给 `window.pallyRender`；
//! - 页面 → 模块：script message（`ready` / `select`），`select` 以
//!   `ctx.emit("select", …)` 回给模块的 `onSelect`。
//!
//! 画廊与主 app 都注册本组件；模块侧靠 `PallyComponentsCapability` 探针
//! （`shared/components/src/native.tsx`）判定，宿主没注册时模块走 TSX 兜底。

use std::rc::Rc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use nsh_platform_macos::objc2::rc::{Retained, Weak};
use nsh_platform_macos::objc2::runtime::ProtocolObject;
use nsh_platform_macos::objc2::{
    define_class, msg_send, DefinedClass, MainThreadMarker, MainThreadOnly,
};
use nsh_platform_macos::objc2_app_kit::NSView;
use nsh_platform_macos::objc2_foundation::{
    NSObject, NSObjectProtocol, NSPoint, NSRect, NSSize, NSString,
};
// objc2-web-kit 是本 crate 的直依（nsh-platform-macos 不转发它）。
use nsh_platform_macos::{ComponentContext, Components, NativeComponent};
use objc2_web_kit::{
    WKScriptMessage, WKScriptMessageHandler, WKUserContentController, WKWebView,
    WKWebViewConfiguration,
};
use serde_json::json;

const COMPONENT_NAME: &str = "PallyMap";
const PROBE_NAME: &str = "PallyComponentsCapability";
const MESSAGE_HANDLER: &str = "pally";

// 页面资源放 src/map_page/：apps/desktop/assets/ 是 build.rs 的生成目录
// （重跑即整目录清空重建，.gitignore 也不收），vendor 文件放那里必被清。
const PAGE_TEMPLATE: &str = include_str!("map_page/map.html");
const LEAFLET_CSS: &str = include_str!("map_page/leaflet.css");
const LEAFLET_JS: &str = include_str!("map_page/leaflet.js");

/// 内联 Leaflet 后的整页（进程内只拼一次）。
fn page_html() -> &'static str {
    static PAGE: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    PAGE.get_or_init(|| {
        PAGE_TEMPLATE
            .replace("/*__LEAFLET_CSS__*/", LEAFLET_CSS)
            .replace("__LEAFLET_JS__", LEAFLET_JS)
    })
}

/// 组件与 script message handler 共享的状态（两边都在主线程，Mutex 只防先后手）。
struct MapShared {
    ctx: ComponentContext,
    /// 最新待推送状态（模块 prop `state`）。
    state: Mutex<serde_json::Value>,
    /// 页面已跑起来、可以接收 `pallyRender`。
    ready: AtomicBool,
    /// 页面所属 webview。Weak 防环：webview → config → handler → shared
    /// 若再强持有 webview，卸载时整团互撑不释放。webview 在 handler 之后
    /// 才建得出来，所以套 Option。
    webview: Mutex<Option<Weak<WKWebView>>>,
}

/// 把最新状态推给页面；webview 还没建好或已卸载时静默跳过。
fn push_state(shared: &MapShared) {
    let webview = {
        let Ok(slot) = shared.webview.lock() else {
            return;
        };
        slot.as_ref().and_then(Weak::load)
    };
    let Some(webview) = webview else { return };
    let payload = match shared.state.lock() {
        Ok(guard) => guard.clone(),
        Err(_) => return,
    };
    let js = NSString::from_str(&format!("pallyRender({payload})"));
    // SAFETY: 主线程（组件 set_prop 与 script message 都在主队列）。
    unsafe { webview.evaluateJavaScript_completionHandler(&js, None) };
}

struct MapHandlerIvars {
    shared: Rc<MapShared>,
}

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "PallyMapMessageHandler"]
    #[ivars = MapHandlerIvars]
    struct MapHandler;

    unsafe impl NSObjectProtocol for MapHandler {}

    unsafe impl WKScriptMessageHandler for MapHandler {
        #[unsafe(method(userContentController:didReceiveScriptMessage:))]
        fn did_receive(&self, _ucc: &WKUserContentController, message: &WKScriptMessage) {
            // 页面约定 postMessage 一律发 JSON 字符串（好下cast、好校验）。
            // SAFETY: body 是页面 postMessage 的对象，只读。
            let body = unsafe { message.body() };
            let Ok(s) = body.downcast::<NSString>() else {
                return;
            };
            let Ok(v) = serde_json::from_str::<serde_json::Value>(&s.to_string()) else {
                return;
            };
            let shared = &self.ivars().shared;
            match v.get("type").and_then(serde_json::Value::as_str) {
                Some("ready") => {
                    shared.ready.store(true, Ordering::Relaxed);
                    push_state(shared);
                }
                Some("select") => {
                    if let Some(marker) = v.get("marker") {
                        shared
                            .ctx
                            .emit("select", serde_json::Value::String(marker.to_string()));
                    }
                }
                _ => {}
            }
        }
    }
);

struct MapContainerIvars {
    webview: Retained<WKWebView>,
}

define_class!(
    #[unsafe(super(NSView))]
    #[thread_kind = MainThreadOnly]
    #[name = "PallyMapContainer"]
    #[ivars = MapContainerIvars]
    struct MapContainer;

    unsafe impl NSObjectProtocol for MapContainer {}

    impl MapContainer {
        /// nsh 只改容器 frame；webview 是本组件的私有子视图，随尺寸铺满。
        #[unsafe(method(setFrameSize:))]
        fn set_frame_size(&self, size: NSSize) {
            // SAFETY: super 调用沿用系统布局；frame 写入在主线程布局路径。
            unsafe {
                let _: () = msg_send![super(self), setFrameSize: size];
                self.ivars()
                    .webview
                    .setFrame(NSRect::new(NSPoint::new(0.0, 0.0), size));
            }
        }
    }
);

pub struct PallyMap {
    shared: Rc<MapShared>,
    view: Retained<NSView>,
}

impl NativeComponent for PallyMap {
    fn view(&self) -> Retained<NSView> {
        self.view.clone()
    }

    fn set_prop(&mut self, name: &str, value: Option<&serde_json::Value>) {
        if name != "state" {
            return;
        }
        let v = value.cloned().unwrap_or(serde_json::Value::Null);
        if let Ok(mut slot) = self.shared.state.lock() {
            *slot = v;
        }
        if self.shared.ready.load(Ordering::Relaxed) {
            push_state(&self.shared);
        }
    }
}

struct ProbeComponent {
    view: Retained<NSView>,
}

impl NativeComponent for ProbeComponent {
    fn view(&self) -> Retained<NSView> {
        self.view.clone()
    }

    fn set_prop(&mut self, _name: &str, _value: Option<&serde_json::Value>) {}
}

fn empty_view(mtm: MainThreadMarker) -> Retained<NSView> {
    NSView::initWithFrame(
        NSView::alloc(mtm),
        NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(0.0, 0.0)),
    )
}

/// 注册 `PallyMap` 与能力探针（必须在 `load` 之前：只对之后创建的元素生效）。
pub fn register(components: &Components) {
    components.register(
        COMPONENT_NAME,
        Rc::new(|ctx: ComponentContext| {
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            let shared = Rc::new(MapShared {
                ctx,
                state: Mutex::new(serde_json::Value::Null),
                ready: AtomicBool::new(false),
                webview: Mutex::new(None),
            });

            // script message handler：由 userContentController 强持有。
            let handler = MapHandler::alloc(mtm).set_ivars(MapHandlerIvars {
                shared: Rc::clone(&shared),
            });
            // SAFETY: 主线程 + ivars 已填；`init` 只是 NSObject 的指定初始化器。
            let handler: Retained<MapHandler> = unsafe { msg_send![super(handler), init] };

            // SAFETY: 主线程 + 指定初始化器（默认配置，无外部输入解析）。
            let config =
                unsafe { WKWebViewConfiguration::init(WKWebViewConfiguration::alloc(mtm)) };
            let ucc = unsafe { config.userContentController() };
            // SAFETY: handler 由 ucc 强持有，生命周期随 webview。
            unsafe {
                ucc.addScriptMessageHandler_name(
                    ProtocolObject::from_ref(&*handler),
                    &NSString::from_str(MESSAGE_HANDLER),
                )
            };

            let frame = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(0.0, 0.0));
            // SAFETY: 主线程 + 指定初始化器。
            let webview = unsafe {
                WKWebView::initWithFrame_configuration(WKWebView::alloc(mtm), frame, &config)
            };
            if let Ok(mut slot) = shared.webview.lock() {
                *slot = Some(Weak::from_retained(&webview));
            }

            let container = MapContainer::alloc(mtm).set_ivars(MapContainerIvars {
                webview: webview.clone(),
            });
            // SAFETY: 主线程 + ivars 已填；NSView 的指定初始化器。
            let container: Retained<MapContainer> =
                unsafe { msg_send![super(container), initWithFrame: frame] };
            // subview 归容器管。
            container.addSubview(&webview);
            // SAFETY: 页面是构建期内联的壳内资源，无文件系统访问。
            unsafe { webview.loadHTMLString_baseURL(&NSString::from_str(page_html()), None) };

            Box::new(PallyMap {
                shared,
                view: container.into_super(),
            })
        }),
    );

    // 能力探针（native.tsx 约定）：emit `ready`，负载是已注册组件名。
    // factory 里同步 emit 可能早于模块挂 onReady，挪到线程上稍后发。
    components.register(
        PROBE_NAME,
        Rc::new(|ctx: ComponentContext| {
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            let delayed = ctx.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(120));
                delayed.emit(
                    "ready",
                    serde_json::Value::String(json!({ "names": [COMPONENT_NAME] }).to_string()),
                );
            });
            Box::new(ProbeComponent {
                view: empty_view(mtm),
            })
        }),
    );
}
