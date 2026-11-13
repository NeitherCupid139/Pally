//! 宿主图表组件（`PallyDiagram`，ADR-0035）—— TSX 模块里的 Mermaid 图走真 WKWebView。
//!
//! 模块不授予 `webview` 能力（铁律 7）；但 Mermaid 的完整语法（流程图 / 时序图 /
//! 类图 / 状态图 / 甘特…）由 Pele 渲染成 SVG，NSH 侧没有 SVG 渲染能力
//! （只有 Canvas / Path2D），手搓不现实。宿主因此注册原生组件：页面 = 壳内
//! vendored 静态资源（`mermaid_page/`，Pele + 胶水，构建期内联），不访问网络、
//! 不访问 loopback / 密钥。
//!
//! 数据面（与 `PallyMap` 同构）：
//! - 模块 → 页面：单一 prop `state`（JSON：`code` / `dark` / `idPrefix`），页面就绪前
//!   暂存，就绪后每次变化 `evaluateJavaScript` 推给 `window.pallyRender`；
//! - 页面 → 模块：script message（`ready` / `rendered` / `error`），`error` 把
//!   Pele 的报错文案回给模块，模块据此显示「图画不出来」而不是空白。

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

const COMPONENT_NAME: &str = "PallyDiagram";
const MESSAGE_HANDLER: &str = "pally";

/// 页面资源放 src/mermaid_page/：apps/desktop/assets/ 是 build.rs 的生成目录
/// （重跑即整目录清空重建，.gitignore 也不收），vendor 文件放那里必被清。
const PAGE_TEMPLATE: &str = include_str!("mermaid_page/mermaid.html");
const PELE_JS: &str = include_str!("mermaid_page/pele.global.js");

/// 内联 Pele 后的整页（进程内只拼一次）。
static PAGE_HTML: std::sync::LazyLock<String> =
    std::sync::LazyLock::new(|| PAGE_TEMPLATE.replace("/*__PELE_JS__*/", PELE_JS));

fn page_html() -> &'static str {
    &PAGE_HTML
}

/// 组件与 script message handler 共享的状态（两边都在主线程，Mutex 只防先后手）。
struct DiagramShared {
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
fn push_state(shared: &DiagramShared) {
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

struct DiagramHandlerIvars {
    shared: Rc<DiagramShared>,
}

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "PallyDiagramMessageHandler"]
    #[ivars = DiagramHandlerIvars]
    struct DiagramHandler;

    unsafe impl NSObjectProtocol for DiagramHandler {}

    unsafe impl WKScriptMessageHandler for DiagramHandler {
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
                Some("error") => {
                    // Pele 语法报错：把文案回给模块，模块据此显示说明而不是空白。
                    if let Some(message) = v.get("message").and_then(serde_json::Value::as_str) {
                        shared.ctx.emit("error", json!({ "message": message }));
                    }
                }
                _ => {}
            }
        }
    }
);

struct DiagramContainerIvars {
    webview: Retained<WKWebView>,
}

define_class!(
    #[unsafe(super(NSView))]
    #[thread_kind = MainThreadOnly]
    #[name = "PallyDiagramContainer"]
    #[ivars = DiagramContainerIvars]
    struct DiagramContainer;

    unsafe impl NSObjectProtocol for DiagramContainer {}

    impl DiagramContainer {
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

pub struct PallyDiagram {
    shared: Rc<DiagramShared>,
    view: Retained<NSView>,
}

impl NativeComponent for PallyDiagram {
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

/// 注册 `PallyDiagram`（能力探针由 `mapview.rs` 一并注册——同名探针
/// `PallyComponentsCapability` 报的是全部已注册组件名，模块侧一次拿全）。
pub fn register(components: &Components) {
    // 经登记表注册：探针据此报「宿主能画哪些组件」，手写清单抄漏即静默回落 TSX。
    crate::registry::register(
        components,
        COMPONENT_NAME,
        Rc::new(|ctx: ComponentContext| {
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            let shared = Rc::new(DiagramShared {
                ctx,
                state: Mutex::new(serde_json::Value::Null),
                ready: AtomicBool::new(false),
                webview: Mutex::new(None),
            });

            // script message handler：由 userContentController 强持有。
            let handler = DiagramHandler::alloc(mtm).set_ivars(DiagramHandlerIvars {
                shared: Rc::clone(&shared),
            });
            // SAFETY: 主线程 + ivars 已填；`init` 只是 NSObject 的指定初始化器。
            let handler: Retained<DiagramHandler> = unsafe { msg_send![super(handler), init] };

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

            let container = DiagramContainer::alloc(mtm).set_ivars(DiagramContainerIvars {
                webview: webview.clone(),
            });
            // SAFETY: 主线程 + ivars 已填；NSView 的指定初始化器。
            let container: Retained<DiagramContainer> =
                unsafe { msg_send![super(container), initWithFrame: frame] };
            // subview 归容器管。
            container.addSubview(&webview);
            // SAFETY: 页面是构建期内联的壳内资源，无文件系统访问。
            unsafe { webview.loadHTMLString_baseURL(&NSString::from_str(page_html()), None) };

            Box::new(PallyDiagram {
                shared,
                view: container.into_super(),
            })
        }),
    );
}
