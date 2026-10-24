//! 原生窗口承载的弹窗（P0.15）—— 设置与新建 bot 走平台窗口。
//!
//! 弹窗是**平台窗口**：`NSWindow` + 独立的 `AppView`（nsh 一窗一引擎），
//! 内容仍是 `shared/ui` 的 TSX 组件。弹窗种类落在**编译期入口**上
//! （引擎环境没有自定义参数口子）：设置窗口加载 `DialogsSettings.tsx`
//! 的 bundle、新建 bot 窗口加载 `DialogsNewBot.tsx` 的（`build.rs` 编
//! 三份 bundle）。由此弹窗拿到平台该有的东西——系统标题栏、原生关闭
//! 按钮、Escape 关闭、窗口层级与焦点管理——而界面仍是 `shared/ui` 的
//! `SettingsDialog` / `NewBotDialog` 组件。
//!
//! 两个窗口是**两个引擎实例**，TSX 侧没有共享内存；bot / 偏好 / 连接的
//! 真源在主窗模块的 signal 里。数据流向（宿主只当信使，零业务判定，
//! `ARCHITECTURE.md` §2）：
//!
//! - 主窗模块把状态快照（prefs / connections / bots）写进
//!   `PallyDialogHost` 组件的 `state` prop，dialog 窗开着时宿主转发；
//! - dialog 窗的 `PallyDialog` 组件收到宿主 `emit("state", …)` 推送；
//! - dialog 模块的改动经 `command("apply" | "close")` 到宿主，`apply`
//!   原样转成主窗 `PallyDialogHost` 的 `apply` 事件，由主窗模块决定
//!   怎么合并进自己的 signal。
//!
//! 窗口策略：一个 dialog 一个窗口，按需创建；关闭（红绿灯或 `close`
//! 命令）即清引用，下次打开重建。样式是带标题栏的普通窗口（非
//! sheet）：设置是常驻面板、新建 bot 是独立小窗，都可拖动可切换。

use std::cell::RefCell;
use std::rc::Rc;

use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::runtime::ProtocolObject;
use nsh_platform_macos::objc2::{define_class, msg_send, MainThreadMarker, MainThreadOnly};
use nsh_platform_macos::objc2_app_kit::{
    NSBackingStoreType, NSView, NSWindow, NSWindowDelegate, NSWindowStyleMask,
};
use nsh_platform_macos::objc2_foundation::{
    NSNotification, NSObject, NSObjectProtocol, NSPoint, NSRect, NSSize, NSString,
};
use nsh_platform_macos::{AppOptions, AppView, Bundle, ComponentContext, NativeComponent};

/// dialog 包：`shared/ui` 的两个弹窗入口的编译产物（`build.rs` 编三份
/// bundle：主包 + 每个弹窗入口一份）。
const SETTINGS_BUNDLE_JS: &str =
    include_str!(concat!(env!("OUT_DIR"), "/nsh-dialog-settings/bundle.js"));
const NEW_BOT_BUNDLE_JS: &str =
    include_str!(concat!(env!("OUT_DIR"), "/nsh-dialog-new-bot/bundle.js"));

/// dialog 窗口的种类。
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Kind {
    Settings,
    NewBot,
}

impl Kind {
    fn title(self) -> &'static str {
        match self {
            Kind::Settings => "设置",
            Kind::NewBot => "新建 bot",
        }
    }

    fn bundle(self) -> &'static str {
        match self {
            Kind::Settings => SETTINGS_BUNDLE_JS,
            Kind::NewBot => NEW_BOT_BUNDLE_JS,
        }
    }

    /// 弹窗卡片的尺寸（`SettingsDialog` 880×660 上限、`NewBotDialog`
    /// 480 宽）就是窗口 contentRect。
    fn size(self) -> (f64, f64) {
        match self {
            Kind::Settings => (880.0, 660.0),
            Kind::NewBot => (520.0, 560.0),
        }
    }
}

thread_local! {
    /// 主窗模块的信箱：`PallyDialogHost` 组件创建时登记自己的
    /// ComponentContext，dialog 窗的请求都往这里投递。
    static HOST: RefCell<Option<ComponentContext>> = const { RefCell::new(None) };
    /// 当前打开的 dialog 窗口。
    static OPEN: RefCell<Option<OpenDialog>> = const { RefCell::new(None) };
    /// NSWindow 对 delegate 只弱引用；delegate 必须活到窗口关闭。
    static DELEGATES: RefCell<Vec<Retained<DialogWindowDelegate>>> = const { RefCell::new(Vec::new()) };
}

/// 把主窗 `PallyDialogHost` 产生的事件投给主窗模块。
fn to_host(event: &str, payload: serde_json::Value) {
    HOST.with_borrow(|host| {
        if let Some(ctx) = host {
            ctx.emit(event, payload);
        }
    });
}

struct OpenDialog {
    window: Retained<NSWindow>,
    /// 引擎必须活着，窗口才有内容；窗口关闭时一起丢弃。
    _view: Rc<AppView>,
}

/// 关闭当前 dialog 窗口（没开就 no-op）。
pub fn close() {
    OPEN.with_borrow_mut(|slot| {
        if let Some(dialog) = slot.take() {
            dialog.window.close();
        }
    });
}

/// 打开（或聚焦已打开的）一个 dialog 窗口。
pub fn open(mtm: MainThreadMarker, kind: Kind) {
    // 已开着同种窗口就只带前台；否则关掉旧的再开（一个 dialog 一个窗口）。
    if OPEN.with_borrow(|d| d.is_some()) {
        let focused = OPEN.with_borrow(|d| {
            // 种类记在窗口标题上：同一份 bundle 就是同一种弹窗。
            d.as_ref().map(|o| o.window.title().to_string())
        });
        if focused.as_deref() == Some(kind.title()) {
            if let Some(window) = OPEN.with_borrow(|d| d.as_ref().map(|o| o.window.clone())) {
                window.makeKeyAndOrderFront(None);
                return;
            }
        }
    }
    close();

    let (w, h) = kind.size();
    let style = NSWindowStyleMask::Titled | NSWindowStyleMask::Closable;
    // SAFETY: NSWindow 的指定初始化器。
    let window = unsafe {
        NSWindow::initWithContentRect_styleMask_backing_defer(
            NSWindow::alloc(mtm),
            NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(w, h)),
            style,
            NSBackingStoreType::Buffered,
            false,
        )
    };
    // SAFETY: releasedWhenClosed 对非 panel 窗口总是安全；窗口由 OPEN 持有
    // 至关闭，关闭回调里清引用。
    unsafe { window.setReleasedWhenClosed(false) };
    window.setTitle(&NSString::from_str(kind.title()));
    window.center();

    let view = AppView::new(
        mtm,
        AppOptions {
            title: kind.title().to_owned(),
            size: (w as i32, h as i32),
            ..AppOptions::default()
        },
    );
    register_dialog_view(&view);
    view.load(nsh_platform_macos::App::Js(Bundle::source(
        kind.bundle().to_owned(),
    )));

    window.setContentView(Some(&view.view()));
    // 窗口关闭（红绿灯或 close 命令）时清 OPEN：下次打开重建。
    // SAFETY: `msg_send` 的 alloc+init 惯例（无指定初始化器）。
    let delegate: Retained<DialogWindowDelegate> =
        unsafe { msg_send![DialogWindowDelegate::alloc(mtm), init] };
    // SAFETY: delegate 是刚建好的对象；NSWindow 对 delegate 只弱引用，
    // DELEGATES 让它活到窗口关闭（windowWillClose 里清空）。
    // setDelegate 本身无 unsafe（objc2 生成的安全封装）。
    window.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
    OPEN.with_borrow_mut(|slot| {
        *slot = Some(OpenDialog {
            window: window.clone(),
            _view: view,
        });
    });
    DELEGATES.with_borrow_mut(|d| d.push(delegate));

    window.makeKeyAndOrderFront(None);
}

define_class!(
    /// 窗口委托：窗口关闭时清掉宿主的引用，下次打开重建。
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "PallyDialogWindowDelegate"]
    struct DialogWindowDelegate;

    unsafe impl NSObjectProtocol for DialogWindowDelegate {}

    unsafe impl NSWindowDelegate for DialogWindowDelegate {
        #[unsafe(method(windowWillClose:))]
        fn window_will_close(&self, _notification: Option<&NSNotification>) {
            OPEN.with_borrow_mut(|slot| {
                *slot = None;
            });
            // 已关窗口的 delegate 出队（留着的都是死引用）。
            DELEGATES.with_borrow_mut(|d| d.clear());
        }
    }
);

// ---------- 组件注册 ----------

/// 把 dialog 窗侧组件注册到 dialog 的 AppView（必须在 `load` 之前）。
fn register_dialog_view(app_view: &AppView) {
    app_view.register_component(
        "PallyDialog",
        Rc::new(|ctx: ComponentContext| {
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            let view = NSView::initWithFrame(NSView::alloc(mtm), Default::default());
            Box::new(DialogComponent { ctx, view })
        }),
    );
}

struct DialogComponent {
    /// `emit("state", …)` 用的上下文（组件存在期有效）。
    #[allow(dead_code)]
    ctx: ComponentContext,
    view: Retained<NSView>,
}

impl NativeComponent for DialogComponent {
    fn view(&self) -> Retained<NSView> {
        self.view.clone()
    }

    fn set_prop(&mut self, _name: &str, _value: Option<&serde_json::Value>) {
        // 模块不往本组件发 props（状态快照走宿主 emit、改动走 command）。
    }

    fn command(&mut self, name: &str, args: &serde_json::Value) {
        match name {
            "apply" => {
                // 补丁原样转给主窗模块（字符串载荷，与 snapshot 同约定）。
                to_host(
                    "apply",
                    serde_json::Value::String(args["patch"].to_string()),
                );
            }
            "close" => close(),
            _ => {}
        }
    }
}

// ---------- 主窗侧组件：PallyDialogHost ----------

/// 把主窗侧组件注册到主窗 AppView（必须在主窗 `load` 之前）。
pub fn register_host_view(app_view: &AppView) {
    app_view.register_component(
        "PallyDialogHost",
        Rc::new(|ctx: ComponentContext| {
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            let view = NSView::initWithFrame(NSView::alloc(mtm), Default::default());
            // 登记主窗模块的信箱：dialog 窗的 apply 事件都投给它。
            HOST.with_borrow_mut(|h| *h = Some(ctx.clone()));
            Box::new(DialogHostComponent { view })
        }),
    );
}

struct DialogHostComponent {
    view: Retained<NSView>,
}

impl NativeComponent for DialogHostComponent {
    fn view(&self) -> Retained<NSView> {
        self.view.clone()
    }

    fn set_prop(&mut self, name: &str, value: Option<&serde_json::Value>) {
        // 主窗模块把状态快照写进 `state` prop：dialog 窗开着就转发。
        if name == "state" {
            let Some(payload) = value else { return };
            let open = OPEN.with_borrow(|d| d.is_some());
            if open {
                to_host("state", serde_json::Value::String(payload.to_string()));
            }
        }
    }

    fn command(&mut self, name: &str, args: &serde_json::Value) {
        // 主窗模块主动要求开窗（Sidebar 的齿轮、Home/Sidebar 的 +）。
        if name == "open" {
            let Some(kind) = args["kind"].as_str() else {
                return;
            };
            let mtm = MainThreadMarker::new().expect("command 在主线程");
            match kind {
                "settings" => open(mtm, Kind::Settings),
                "new-bot" => open(mtm, Kind::NewBot),
                _ => {}
            }
        }
    }
}
