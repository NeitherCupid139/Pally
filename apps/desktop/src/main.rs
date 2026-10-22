//! Pally 桌面宿主壳（macOS / AppKit）—— ROADMAP P0.10 + P0.11。
//!
//! 只做这几件事，零业务逻辑（`ARCHITECTURE.md` §2）：
//! 启动窗口 → 嵌入 `AppView` → 授予最小能力集 → 加载随包内置的首方模块；
//! 另以**宿主原生组件**提供高风险界面入口（P0.11）：
//! 菜单「审批…」与「密钥设置…」走 `panels.rs`（原生 NSAlert + 安全输入），
//! 不经 TSX 沙箱。任务状态机、策略、审批判定都在 `apps/cli`（`pally`）。

mod bridge;
mod ipc;
mod panels;

use nsh_engine::{parse_capabilities, App, Bundle, Policy};
use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::runtime::ProtocolObject;
use nsh_platform_macos::objc2::{define_class, msg_send, sel, MainThreadMarker, MainThreadOnly};
use nsh_platform_macos::objc2_app_kit::{
    NSApplication, NSApplicationActivationPolicy, NSApplicationDelegate, NSBackingStoreType,
    NSMenu, NSMenuItem, NSEventModifierFlags, NSWindow, NSWindowStyleMask,
};
use nsh_platform_macos::objc2_foundation::{NSObject, NSObjectProtocol, NSPoint, NSRect, NSSize, NSString};
use nsh_platform_macos::{AppOptions, AppView};

/// 首方模块：构建期由 `build.rs` 从 `shared/ui` 编译并嵌入本二进制。
/// 不走签名下载（P0 只跑首方随包模块，ROADMAP §1.3）。
const BUNDLE_JS: &str = include_str!(concat!(env!("OUT_DIR"), "/nsh/bundle.js"));

/// 宿主授予的**最小能力集**（ADR-0003 安全约束 3：默认最小集，按需放开）。
///
/// `shared/ui` 目前只加载 `images.unsplash.com` 的远程图片；
/// clipboard / webview / statusBar 一律不授。**特别注意**：绝不授予
/// loopback 网络——否则 TSX 模块就有机会摸到本地 IPC（P0.11 的边界）。
/// 改这里必须同时改 `apps/mobile/Pally/HomeViewController.swift`（两份 grant 保持一致）。
const GRANTED: &str = r#"{ "network": { "hosts": ["images.unsplash.com"] } }"#;

define_class!(
    /// 宿主委托：接管应用生命周期 + 两个原生高风险界面入口（P0.11）。
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "PallyHostDelegate"]
    struct HostDelegate;

    unsafe impl NSObjectProtocol for HostDelegate {}

    unsafe impl NSApplicationDelegate for HostDelegate {
        #[unsafe(method(applicationShouldTerminateAfterLastWindowClosed:))]
        fn should_terminate_after_last_window_closed(&self, _app: &NSApplication) -> bool {
            true
        }
    }

    impl HostDelegate {
        // 菜单动作只做「打开原生界面」这一件事；业务在 CLI，界面在 panels.rs。
        #[unsafe(method(openApprovals:))]
        fn open_approvals(&self, _sender: Option<&NSObject>) {
            if let Some(mtm) = MainThreadMarker::new() {
                panels::run_approval_flow(mtm);
            }
        }

        #[unsafe(method(openSecrets:))]
        fn open_secrets(&self, _sender: Option<&NSObject>) {
            if let Some(mtm) = MainThreadMarker::new() {
                panels::run_secret_flow(mtm);
            }
        }
    }
);

fn main() -> std::process::ExitCode {
    let Some(mtm) = MainThreadMarker::new() else {
        eprintln!("pally-desktop 必须在主线程运行");
        return std::process::ExitCode::FAILURE;
    };

    let app = NSApplication::sharedApplication(mtm);
    app.setActivationPolicy(NSApplicationActivationPolicy::Regular);
    let delegate: Retained<HostDelegate> = unsafe { msg_send![HostDelegate::alloc(mtm), init] };
    app.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
    app.setMainMenu(Some(&build_menu(mtm, &delegate)));

    let window = build_main_window(mtm);
    let view = load_module(mtm);
    window.setContentView(Some(&view.view()));
    window.center();
    window.makeKeyAndOrderFront(None);
    #[allow(deprecated)]
    app.activateIgnoringOtherApps(true);
    app.run();
    drop(view);
    drop(delegate);
    std::process::ExitCode::SUCCESS
}

/// 主窗口：NSH 模块的展示面（会话 / 任务 / 设置等低风险界面全在这里）。
fn build_main_window(mtm: MainThreadMarker) -> Retained<NSWindow> {
    let frame = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(1200.0, 800.0));
    let style = NSWindowStyleMask::Titled
        | NSWindowStyleMask::Closable
        | NSWindowStyleMask::Miniaturizable
        | NSWindowStyleMask::Resizable;
    // SAFETY: NSWindow 的指定初始化器。
    let window = unsafe {
        NSWindow::initWithContentRect_styleMask_backing_defer(
            NSWindow::alloc(mtm),
            frame,
            style,
            NSBackingStoreType::Buffered,
            false,
        )
    };
    // SAFETY: releasedWhenClosed 对非 panel 窗口总是安全；窗口由本函数返回值持有。
    unsafe { window.setReleasedWhenClosed(false) };
    window.setTitle(&NSString::from_str("Pally"));
    window
}

/// 加载随包内置的首方模块（授予最小能力集）。
fn load_module(mtm: MainThreadMarker) -> std::rc::Rc<AppView> {
    let granted = parse_capabilities(GRANTED).expect("宿主能力授予 JSON 必须合法");
    let bundle =
        Bundle::source(BUNDLE_JS.to_owned()).with_policy(Policy {
            granted: Some(granted),
            ..Policy::default()
        });
    let view = AppView::new(
        mtm,
        AppOptions {
            title: "Pally".to_owned(),
            size: (1200, 800),
            ..AppOptions::default()
        },
    );
    // P0.9 联调：先注册宿主桥（只对之后创建的元素生效），再加载模块。
    bridge::register(&view);
    view.load(App::Js(bundle));
    view
}

/// 菜单栏：应用菜单（About / Quit）+ **高风险**（审批 / 密钥设置，原生入口）
/// + Edit（原生 accessory 输入框的剪贴板动作走响应链）+ Window。
fn build_menu(mtm: MainThreadMarker, delegate: &HostDelegate) -> Retained<NSMenu> {
    let bar = NSMenu::new(mtm);
    let title = "Pally";

    let app_menu = submenu(&bar, mtm, title);
    unsafe_item(
        &app_menu,
        mtm,
        &format!("About {title}"),
        Some(sel!(orderFrontStandardAboutPanel:)),
        "",
        None,
    );
    app_menu.addItem(&NSMenuItem::separatorItem(mtm));
    unsafe_item(
        &app_menu,
        mtm,
        &format!("Quit {title}"),
        Some(sel!(terminate:)),
        "q",
        None,
    );

    // P0.11：原生高风险界面入口。`approval.*` / `secret.*` 只由这里发起，
    // 永不经 TSX 沙箱；模块侧既无 loopback 网络，也不得携带 x-pally-native。
    let high_risk = submenu(&bar, mtm, "高风险");
    let approvals = unsafe_item(
        &high_risk,
        mtm,
        "审批…",
        Some(sel!(openApprovals:)),
        "A",
        Some(NSEventModifierFlags::Command | NSEventModifierFlags::Shift),
    );
    // SAFETY: target 只指向本壳的 HostDelegate（app.run 期间存活）。
    unsafe { approvals.setTarget(Some(delegate)) };
    let secrets = unsafe_item(
        &high_risk,
        mtm,
        "密钥设置…",
        Some(sel!(openSecrets:)),
        ",",
        Some(NSEventModifierFlags::Command),
    );
    unsafe { secrets.setTarget(Some(delegate)) };
    let note = unsafe_item(&high_risk, mtm, "（原生界面，不经 TSX 沙箱）", None, "", None);
    note.setEnabled(false);

    let edit = submenu(&bar, mtm, "Edit");
    for (name, action, key) in [
        ("Undo", sel!(undo:), "z"),
        ("Redo", sel!(redo:), "Z"),
        ("Cut", sel!(cut:), "x"),
        ("Copy", sel!(copy:), "c"),
        ("Paste", sel!(paste:), "v"),
        ("Select All", sel!(selectAll:), "a"),
    ] {
        unsafe_item(&edit, mtm, name, Some(action), key, None);
    }

    let window_menu = submenu(&bar, mtm, "Window");
    unsafe_item(
        &window_menu,
        mtm,
        "Minimize",
        Some(sel!(miniaturize:)),
        "m",
        None,
    );
    unsafe_item(&window_menu, mtm, "Zoom", Some(sel!(zoom:)), "", None);
    unsafe_item(
        &window_menu,
        mtm,
        "Close",
        Some(sel!(performClose:)),
        "w",
        None,
    );

    bar
}

fn submenu(bar: &NSMenu, mtm: MainThreadMarker, name: &str) -> Retained<NSMenu> {
    let menu = NSMenu::initWithTitle(NSMenu::alloc(mtm), &NSString::from_str(name));
    let holder = unsafe_item(bar, mtm, name, None, "", None);
    holder.setSubmenu(Some(&menu));
    menu
}

/// SAFETY: AppKit 标准动作走响应链；自定义动作必须由调用方 setTarget。
fn unsafe_item(
    menu: &NSMenu,
    mtm: MainThreadMarker,
    title: &str,
    action: Option<nsh_platform_macos::objc2::runtime::Sel>,
    key: &str,
    modifiers: Option<NSEventModifierFlags>,
) -> Retained<NSMenuItem> {
    // SAFETY: initWithTitle:action:keyEquivalent: 是指定初始化器。
    let item = unsafe {
        NSMenuItem::initWithTitle_action_keyEquivalent(
            NSMenuItem::alloc(mtm),
            &NSString::from_str(title),
            action,
            &NSString::from_str(key),
        )
    };
    if let Some(m) = modifiers {
        item.setKeyEquivalentModifierMask(m);
    }
    menu.addItem(&item);
    item
}
