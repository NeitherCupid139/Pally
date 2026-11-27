//! Pally 桌面宿主壳（macOS / AppKit）—— ROADMAP P0.10 + P0.11。
//!
//! 只做这几件事，零业务逻辑（`ARCHITECTURE.md` §2）：
//! 启动窗口 → 嵌入 `AppView` → 授予最小能力集 → 加载随包内置的首方模块；
//! 另以**宿主原生界面**提供高风险与设备管理入口（P0.11）：审批、密钥设置、手机配对
//! 都走 `panels.rs`，不经 TSX 沙箱。
//!
//! **宿主原生组件已全部撤销**（2026-10-27 人工指示）：`PallyBridge`（CLI 数据桥）、
//! 玻璃 / 外壳控件（`PallyGlass*` / `PallyNativeSwitch` / `PallySearchField` …）、
//! SF Symbol（`PallySFSymbol`）都不再注册——界面 100% 是 TSX + 画廊 Kit。
//! 任务状态机、策略、审批判定仍在 `apps/cli`（`pally`）。

mod bridge;
mod craft;
mod diagramview;
mod external;
mod gallery;
mod instance;
mod ipc;
mod limits;
mod location;
mod mapview;
mod notify;
mod packages;
mod panels;
mod pip;
mod probe;
mod registry;
// 云端回退的帧加密（与 CLI `e2e.rs` 同口径）：Relay 只见密文。
mod relay_e2e;
mod tray;
// 宿主 glue 两件底：panic 兜底（`crash.rs`）与不中毒的锁（`sync.rs`）。
mod crash;
mod sync;
// 宿主侧 HTML 预览（原生 WKWebView）：模块只有「请宿主预览这个文件」的意图
// （`bridge.rs` 的 `previewArtifact`），不授予 `webview` 能力。
mod preview;
mod updater;

use nsh_engine::{parse_capabilities, App, Bundle, Policy};
use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::runtime::ProtocolObject;
use nsh_platform_macos::objc2::{define_class, msg_send, sel, MainThreadMarker, MainThreadOnly};
use nsh_platform_macos::objc2_app_kit::{
    NSApplication, NSApplicationActivationPolicy, NSApplicationDelegate, NSBackingStoreType,
    NSEventModifierFlags, NSMenu, NSMenuDelegate, NSMenuItem, NSTitlebarSeparatorStyle, NSWindow,
    NSWindowStyleMask, NSWindowTitleVisibility,
};
use nsh_platform_macos::objc2_foundation::{
    NSObject, NSObjectProtocol, NSPoint, NSRect, NSSize, NSString,
};
#[cfg(feature = "dev-ui")]
use nsh_platform_macos::{run_app, AppSource};
use nsh_platform_macos::{set_ui_sets, AppOptions, AppView, AssetBase, Components};
use std::cell::RefCell;

/// 首方模块：构建期由 `build.rs` 从 `shared/ui` 编译并嵌入本二进制。
/// 直接嵌入 QuickJS 预编译字节码（bundle.nshc），跳过启动时繁重的 JS 源码解析。
const BUNDLE_NSHC: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/nsh/bundle.nshc"));

/// 宿主授予的**最小能力集**（ADR-0003 安全约束 3：默认最小集，按需放开）。
///
/// `shared/ui` 只加载 `images.unsplash.com` 的远程图片与 `tile.openstreetmap.org`
/// 的地图底图（ADR-0022），另用 `clipboard` 做消息「复制」（纯本机写入、用户主动触发）
/// 与 `speech` 做语音输入（系统语音识别，首次使用时由系统弹窗授权）；
/// webview / statusBar 不授。
/// **特别注意**：绝不授予 loopback 网络——否则 TSX 模块就有机会摸到本地 IPC（P0.11 的边界）。
/// 授予内容单一真源是 `shared/host-capabilities.json`（iOS 侧由 sync.sh 拷贝到
/// Pally 资源里同读一份）；这里是 `include_str!`，改 JSON 即两端同步。
const GRANTED: &str = include_str!("../../../shared/host-capabilities.json");

/// 开发模式的默认热更新地址（`--features dev-ui` 才有）：
///`nsh dev --server-only` 在 `shared/ui` 起的服务。
///
/// `PALLY_DEV_UI=1` 用这个默认值，`PALLY_DEV_UI=ws://host:port/ws` 指定别的
/// 服务。开发模式只用于迭代界面：窗口与菜单由 `nsh-platform-macos` 的
/// `run_app` 给（默认那套，没有本壳的「高风险」/「开发」菜单），包体与能力
/// 集也由 nsh 的开发宿主决定，不用于生产。
#[cfg(feature = "dev-ui")]
const DEFAULT_DEV_URL: &str = "ws://127.0.0.1:8790/ws";

define_class!(
    /// 宿主委托：接管应用生命周期与原生审批、密钥、设备配对入口（P0.11）。
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "PallyHostDelegate"]
    struct HostDelegate;

    unsafe impl NSObjectProtocol for HostDelegate {}

    unsafe impl NSApplicationDelegate for HostDelegate {
        #[unsafe(method(applicationShouldTerminateAfterLastWindowClosed:))]
        fn should_terminate_after_last_window_closed(&self, _app: &NSApplication) -> bool {
            // 关窗驻留：窗口关掉后 App 仍在菜单栏跑通知 / 审批。
            false
        }

        #[unsafe(method(applicationShouldHandleReopen:hasVisibleWindows:))]
        fn reopen(&self, _app: &NSApplication, _has_visible: bool) -> bool {
            if let Some(mtm) = MainThreadMarker::new() {
                show_main_window(mtm);
            }
            true
        }
    }

    // Craft 子菜单在打开时重建（列 CLI 里的应用 + 「退回主界面」）。
    unsafe impl NSMenuDelegate for HostDelegate {
        #[unsafe(method(menuWillOpen:))]
        fn menu_will_open(&self, menu: &NSMenu) {
            if let Some(mtm) = MainThreadMarker::new() {
                craft::fill_menu(mtm, menu, self);
            }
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

        #[unsafe(method(openDevicePairing:))]
        fn open_device_pairing(&self, _sender: Option<&NSObject>) {
            if let Some(mtm) = MainThreadMarker::new() {
                panels::run_device_pair_flow(mtm);
            }
        }

        #[unsafe(method(showMainWindow:))]
        fn show_main_window(&self, _sender: Option<&NSObject>) {
            if let Some(mtm) = MainThreadMarker::new() {
                show_main_window(mtm);
            }
        }

        #[unsafe(method(checkForUpdates:))]
        fn check_for_updates(&self, _sender: Option<&NSObject>) {
            updater::check_for_updates();
        }

        // Layer 3：组件画廊（开发用，独立窗口）。
        #[unsafe(method(openGallery:))]
        fn open_gallery(&self, _sender: Option<&NSObject>) {
            if let Some(mtm) = MainThreadMarker::new() {
                gallery::open(mtm);
            }
        }

        // Craft：在同一个 view 里原地加载选中的应用（ADR-0037）。取产物在后台线程，
        // 失败只记日志，界面停在原处——与产物预览同处置（宿主行为，不弹错、不动状态）。
        #[unsafe(method(openCraft:))]
        fn open_craft(&self, sender: Option<&NSMenuItem>) {
            let tag = sender.map(|item| item.tag()).unwrap_or(-1);
            craft::open_by_tag(tag);
        }

        // Craft：退回随包内置模块 / 验签下载包。
        #[unsafe(method(closeCraft:))]
        fn close_craft(&self, _sender: Option<&NSObject>) {
            craft::restore();
        }
    }
);

thread_local! {
    static MAIN_WINDOW: RefCell<Option<Retained<NSWindow>>> = const { RefCell::new(None) };
}

/// 把主窗口带到前台（托盘 / Dock 点击 / 通知点击共用）。
pub(crate) fn show_main_window(mtm: MainThreadMarker) {
    MAIN_WINDOW.with(|slot| {
        if let Some(window) = slot.borrow().as_ref() {
            window.makeKeyAndOrderFront(None);
        }
    });
    #[allow(deprecated)]
    NSApplication::sharedApplication(mtm).activateIgnoringOtherApps(true);
}

fn main() -> std::process::ExitCode {
    // 先装 panic 兜底：宿主 glue 的 panic 会 abort，早装早留日志（含下方各步）。
    crash::install_hook();
    // 引擎的 `log::error!` / `log::warn!` 没有 logger 时静默丢弃。nsh 只在它自己
    // 的 runner 里装 logger，本壳是嵌入式宿主，得自己装：否则模块加载失败、字体
    // 加载失败这类错误只在终端留一行都没有，看上去像「什么都没发生」。
    install_logging();
    // 单实例：第二个 Pally.app 只激活已有实例，不再起第二份桥/轮询/通知。
    let _instance = match instance::acquire() {
        Ok(Some(lock)) => lock,
        Ok(None) => {
            instance::activate_existing();
            return std::process::ExitCode::SUCCESS;
        }
        Err(e) => {
            eprintln!("pally-desktop: 单实例锁失败：{e}");
            return std::process::ExitCode::FAILURE;
        }
    };
    let Some(mtm) = MainThreadMarker::new() else {
        eprintln!("pally-desktop 必须在主线程运行");
        return std::process::ExitCode::FAILURE;
    };
    let _context_menu_guard = install_text_context_menu_guard(mtm);

    // 开发模式（`--features dev-ui` + `PALLY_DEV_UI`）：把界面交给 nsh 的开发
    // 宿主热更新，TSX 改完即推送，不再 `cargo build` 重编；原生组件仍由本壳注册。
    #[cfg(feature = "dev-ui")]
    if let Some(url) = dev_url() {
        eprintln!(
            "PALLY_DEV_UI：从 {url} 收热更新（另一终端跑 `cd shared/ui && nsh dev --server-only`）"
        );
        // 开发宿主同样跑 JS 模块，要整份 `nsh/base`（见下方非开发路径的说明）。
        set_ui_sets(vec![nsh_base::registry(), nsh_extra::registry()]);
        let options = AppOptions {
            title: "Pally（dev）".to_owned(),
            size: (1200, 800),
            components: native_components(),
            ..AppOptions::default()
        };
        return run_app(AppSource::DevServer(url), options);
    }

    let app = NSApplication::sharedApplication(mtm);
    app.setActivationPolicy(NSApplicationActivationPolicy::Regular);
    let delegate: Retained<HostDelegate> = unsafe { msg_send![HostDelegate::alloc(mtm), init] };
    app.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
    app.setMainMenu(Some(&build_menu(mtm, &delegate)));
    notify::install(mtm);
    tray::install(mtm, &delegate);
    updater::install(mtm);

    let window = build_main_window(mtm);
    // 界面是 TSX 模块：nsh 0.6.0 起 `nsh-platform-macos` 的默认 UI 集只剩
    // `nsh/base` 的 core 部分（那是给纯 Rust app 的瘦身默认值，宿主自己按类型
    // 造组件）。跑 JS 的宿主必须显式交出整份 `nsh/base`——否则 `View` / `Text` /
    // `Canvas` / `TextView` 这些模块从 `nsh/base` 导出的组件在引擎里没有登记，
    // 模块整片渲染成空视图，窗口在、画面空。
    set_ui_sets(vec![nsh_base::registry(), nsh_extra::registry()]);
    let (view, main) = load_module(mtm);
    // Craft（ADR-0037）：记下 view 与主产物，供「原地换应用 / 退回主界面」用。
    craft::install(view.clone(), main);
    window.setContentView(Some(&view.view()));
    // NSH 0.7.0（window model v2）：桌面端 `mount` 会为根组件打开隐式 `"main"` 窗口，
    // 宿主创建的 `window` 仅作为不可见容器持有 `AppView`（与 `nsh-platform-macos::run_app` 一致），
    // 不调用 `makeKeyAndOrderFront`，避免后台多出一个空白窗口。
    #[allow(deprecated)]
    app.activateIgnoringOtherApps(true);
    app.run();
    drop(_context_menu_guard);
    drop(view);
    drop(window);
    drop(delegate);
    std::process::ExitCode::SUCCESS
}

/// 屏蔽 `NshView` 上的右键 / Ctrl+左键系统文本菜单（复制 / 全选 / 查询 / 服务等），
/// 同时保留原生输入框（`NSTextView` / `NSTextField`）与 `WKWebView` 的右键菜单，
/// 以及左键划词选中与 `Cmd+C` 复制。
fn install_text_context_menu_guard(
    mtm: MainThreadMarker,
) -> Option<Retained<objc2::runtime::AnyObject>> {
    use block2::RcBlock;
    use core::ptr::NonNull;
    use objc2_app_kit::{NSEvent, NSEventMask, NSEventType};

    let block = RcBlock::new(move |event_ptr: NonNull<NSEvent>| -> *mut NSEvent {
        // SAFETY: AppKit 在主线程把有效 NSEvent 传给本地事件监听器。
        let event = unsafe { event_ptr.as_ref() };
        let ty = event.r#type();
        let is_secondary = ty == NSEventType::RightMouseDown
            || (ty == NSEventType::LeftMouseDown
                && event
                    .modifierFlags()
                    .contains(NSEventModifierFlags::Control));
        if is_secondary {
            if let Some(window) = event.window(mtm) {
                if let Some(content) = window.contentView() {
                    let loc = event.locationInWindow();
                    if let Some(hit) = content.hitTest(loc) {
                        if hit.class().name().to_str() == Ok("NshView") {
                            return std::ptr::null_mut();
                        }
                    }
                }
            }
        }
        event_ptr.as_ptr()
    });
    // SAFETY: block 返回有效 NSEvent 指针或 null；返回的 monitor 对象由调用方持有直到退出。
    unsafe {
        NSEvent::addLocalMonitorForEventsMatchingMask_handler(
            NSEventMask::RightMouseDown | NSEventMask::LeftMouseDown,
            &block,
        )
    }
}

/// 装引擎的 logger（`nsh_engine::logging`）。
///
/// 它做两件事，都是本壳自己必须做的：把 `log::*` 落到终端，以及写一份滚动文件
/// `~/Library/Application Support/<app id>/logs/app.log`（app id 由 `build.rs`
/// 从 `shared/ui/nsh.json` 带进来）——从 Finder 双击 `Pally.app` 启动时没有终端，
/// 那份文件是唯一的现场。过滤规则与 nsh 的 runner 一致：`RUST_LOG` 优先，否则
/// 警告与错误，开发构建额外放开 info。
fn install_logging() {
    // `LogOptions` 是 `#[non_exhaustive]`：不能写结构体字面量，先取默认值再改字段。
    let mut options = nsh_engine::logging::LogOptions::default();
    options.development = cfg!(debug_assertions);
    options.directory = nsh_engine::logging::log_dir(env!("PALLY_APP_ID"));
    options.output = Some(Box::new(|record| {
        eprintln!(
            "{:>5} {} {}",
            record.level(),
            record.target(),
            record.args()
        );
    }));
    nsh_engine::logging::install(options);
}

/// 主窗口默认与最小尺寸（pt）：高于 768 桌面断点，兼顾 220+ 侧栏与主内容区。
const MAIN_WINDOW_DEFAULT_WIDTH: f64 = 1200.0;
const MAIN_WINDOW_DEFAULT_HEIGHT: f64 = 800.0;
const MAIN_WINDOW_MIN_WIDTH: f64 = 900.0;
const MAIN_WINDOW_MIN_HEIGHT: f64 = 640.0;

/// 主窗口：NSH 模块的展示面（会话 / 任务 / 设置等低风险界面全在这里）。
fn build_main_window(mtm: MainThreadMarker) -> Retained<NSWindow> {
    let frame = NSRect::new(
        NSPoint::new(0.0, 0.0),
        NSSize::new(MAIN_WINDOW_DEFAULT_WIDTH, MAIN_WINDOW_DEFAULT_HEIGHT),
    );
    // `FullSizeContentView`：内容铺到窗口顶边，不显示顶部 header / 工具栏，
    // 原生红绿灯直接浮在内容区左上角。
    let style = NSWindowStyleMask::Titled
        | NSWindowStyleMask::Closable
        | NSWindowStyleMask::Miniaturizable
        | NSWindowStyleMask::Resizable
        | NSWindowStyleMask::FullSizeContentView;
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
    // 窗口标题只给 Dock / 窗口切换器 / 辅助技术用：标题栏本身不显示文字。
    window.setTitle(&NSString::from_str("Pally"));
    // 窗口装饰归宿主（COMPAT C-23）：隐藏系统标题栏与分割线，不挂 NSToolbar，
    // 让内容区通顶无原生 header。
    window.setTitlebarAppearsTransparent(true);
    window.setTitleVisibility(NSWindowTitleVisibility::Hidden);
    window.setTitlebarSeparatorStyle(NSTitlebarSeparatorStyle::None);

    // 限制最小宽高，避免窗口缩得过窄触发桌面双栏/弹窗挤压。
    let min_size = NSSize::new(MAIN_WINDOW_MIN_WIDTH, MAIN_WINDOW_MIN_HEIGHT);
    window.setMinSize(min_size);
    window.setContentMinSize(min_size);

    // 窗口位置/尺寸跨启动记忆：有保存值就恢复（若历史保存值小于最小尺寸则兜底夹紧），没有才居中。
    let autosave = NSString::from_str("PallyMainWindow");
    if window.setFrameUsingName(&autosave) {
        let mut restored = window.frame();
        if restored.size.width < MAIN_WINDOW_MIN_WIDTH
            || restored.size.height < MAIN_WINDOW_MIN_HEIGHT
        {
            restored.size.width = restored.size.width.max(MAIN_WINDOW_MIN_WIDTH);
            restored.size.height = restored.size.height.max(MAIN_WINDOW_MIN_HEIGHT);
            window.setFrame_display(restored, false);
        }
    } else {
        window.center();
    }
    window.setFrameAutosaveName(&autosave);
    window
}

/// 宿主组件集：只保留**数据桥**（`PallyBridge`，隐形视图）。
///
/// 2026-10-27 撤销的是「宿主原生控件」（玻璃按钮 / 开关 / 搜索框 / SF Symbol）；
/// 数据桥不是控件（0×0 隐形视图，只转发 CLI 快照与意图），当时随批一起删掉
/// 导致模块与 `pally` CLI 的通道整个断开（任务页「本机任务」、模型导入、
/// 会话发送全部空转）。2026-10-28 恢复这一个，其余原生控件仍不注册。
/// 2026-11-08 加 `PallyMap`（ADR-0026，宿主 WebView 地图，模块经探针分流）。
/// 2026-11-13 加 `PallyDiagram`（ADR-0035，宿主 WebView 图表，Mermaid → SVG）。
fn native_components() -> Components {
    let components = Components::default();
    bridge::register(&components);
    // Craft（ADR-0037）：模型现写的 NSH 小应用用的**受限**数据桥（无快照、无轮询，
    // 只有开外链 / 预览产物 / 退回主界面）。与 `PallyBridge` 一样不进探针名单。
    craft::register(&components);
    mapview::register(&components);
    diagramview::register(&components);
    probe::register(&components);
    // 这份名单是模块「走原生还是回落 TSX」的唯一依据（探针据此 emit）：打一行出来，
    // 启动日志里能直接看到宿主到底注册了什么，不必等界面表现。
    let names = registry::registered();
    eprintln!("pally: 可画组件 {} 个：{}", names.len(), names.join(", "));
    components
}

/// 加载随包内置的首方模块（授予最小能力集）。
///
/// 2026-10-27（人工指示）：宿主原生组件（`PallyBridge`、玻璃 / 外壳注册、
/// SF Symbol）整批撤销——壳只做「开窗 + 嵌 AppView + 授权 + 高风险原生面板」。
/// `shared/ui` 里未注册的原生元素是空视图，`hasNative(...)` 探测一律为 false，
/// 于是图标退回 `<Canvas>` 画 lucide、玻璃退回 TSX 自绘，不再有原生分流。
/// `asset:/…` 的根目录：`build.rs` 把 `nsh build` 的 `assets/` 复制到
/// `apps/desktop/assets`。查找顺序：`PALLY_ASSETS_DIR` → 可执行文件旁的
/// `assets/`（打包产物）→ 源码树（`cargo run`）。
pub(crate) fn asset_dir() -> std::path::PathBuf {
    if let Some(dir) = std::env::var_os("PALLY_ASSETS_DIR") {
        let path = std::path::PathBuf::from(dir);
        if path.is_dir() {
            return path;
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            let path = parent.join("assets");
            if path.is_dir() {
                return path;
            }
        }
    }
    std::path::PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/assets"))
}

/// 随包内置的首方模块 + 宿主能力授予（Craft 退回主界面时也用它）。
fn main_bundle() -> Bundle {
    let granted = parse_capabilities(GRANTED).expect("宿主能力授予 JSON 必须合法");
    // SAFETY: BUNDLE_NSHC 来自本包构建期同一个 nsh 锁版本编译的受信首方产物。
    unsafe { Bundle::bytecode(BUNDLE_NSHC.to_vec()) }
        // app id 决定数据目录（`nsh/storage` 落 `~/Library/Application Support/<id>/`）。
        // 不设就落到 `default/`，与 `nsh run` 跑同一份界面共用一份存储，两边
        // 互相覆盖（实测：开发宿主的 bot 列表把壳里的空态盖掉）。与日志目录
        // 同源（`build.rs` 从 `shared/ui/nsh.json` 读）。
        .with_app_id(Some(env!("PALLY_APP_ID")))
        .with_policy(Policy {
            granted: Some(granted),
            ..Policy::default()
        })
}

/// 建好主 view 并加载它要跑的产物，返回 **view 与那份产物**。
///
/// 返回产物是 Craft 的需要（ADR-0037）：craft 应用与主界面在同一个 view 里
/// 原地互换，退回时要把这份重新 load 回去（随包内置模块，或验签下载包）。
fn load_module(mtm: MainThreadMarker) -> (std::rc::Rc<AppView>, Bundle) {
    let view = AppView::new(
        mtm,
        AppOptions {
            title: "Pally".to_owned(),
            size: (1200, 800),
            asset_base: Some(AssetBase::Directory(asset_dir())),
            components: native_components(),
            // P1.10：主 app 档（768 MB / 400k 节点），见 limits.rs。
            limits: limits::main_app(),
            ..AppOptions::default()
        },
    );
    // P1.9 设备端：信任目录里有验签通过的下载包时优先运行它；
    // 否则（无包/验签失败/无信任根）回退随包内置的首方模块——签名是增强项，
    // 不是启动前提。
    if let Ok(mut trust) = packages::PackageTrust::open(&packages::trust_dir()) {
        if let Ok(pkg) = trust.load_downloaded() {
            eprintln!(
                "pally: 已验签下载包 {}{}",
                pkg.sha,
                if pkg.trial {
                    "（10 秒健康期）"
                } else {
                    ""
                }
            );
            let trial = pkg.trial;
            let bundle = pkg.bundle.clone();
            view.load(App::Js(pkg.bundle));
            // NSH 0.5 语义：trial 包跑满 `TRIAL_PERIOD` 无致命错误才接受并转为 current；
            // 进程在健康期内退出，下次启动丢弃 trying 回退旧包／内置模块。
            std::thread::spawn(move || {
                std::thread::sleep(nsh_engine::TRIAL_PERIOD);
                if let Err(e) = trust.accept_latest() {
                    eprintln!("pally: 接受签名包 build 失败：{e}");
                } else if trial {
                    eprintln!("pally: 签名包通过健康期，已转为 current");
                }
            });
            return (view, bundle);
        }
    }
    // 设置 / 新建 bot 弹窗自 2026-10-27 起是主模块内的画廊 Modal（P0.15 的
    // 原生窗口路径已撤）；壳里只剩高风险原生面板（panels.rs）。
    let bundle = main_bundle();
    view.load(App::Js(bundle.clone()));
    (view, bundle)
}

/// `PALLY_DEV_UI` 的热更新地址：`1` / 空 = 默认；其他值当成 ws URL。
#[cfg(feature = "dev-ui")]
fn dev_url() -> Option<String> {
    let raw = std::env::var("PALLY_DEV_UI").ok()?;
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed == "1" {
        return Some(DEFAULT_DEV_URL.to_owned());
    }
    Some(trimmed.to_owned())
}

/// 菜单栏：应用菜单（About / Quit）+ **高风险**（审批 / 密钥设置 / iPhone 配对，原生入口）
/// + Edit（原生 accessory 输入框的剪贴板动作走响应链）+ Window。
fn build_menu(mtm: MainThreadMarker, delegate: &HostDelegate) -> Retained<NSMenu> {
    let bar = NSMenu::new(mtm);
    let title = "Pally";

    let app_menu = submenu(&bar, mtm, title);
    unsafe_item(
        &app_menu,
        mtm,
        &format!("关于 {title}"),
        Some(sel!(orderFrontStandardAboutPanel:)),
        "",
        None,
    );
    let update = unsafe_item(
        &app_menu,
        mtm,
        "检查更新…",
        Some(sel!(checkForUpdates:)),
        "",
        None,
    );
    // SAFETY: target 只指向本壳的 HostDelegate（app.run 期间存活）。
    unsafe { update.setTarget(Some(delegate)) };
    app_menu.addItem(&NSMenuItem::separatorItem(mtm));
    unsafe_item(
        &app_menu,
        mtm,
        &format!("退出 {title}"),
        Some(sel!(terminate:)),
        "q",
        None,
    );

    // P0.11：原生高风险界面入口。`approval.*` / `secret.*` / `device.pair.*` 只由这里发起，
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
    let pair = unsafe_item(
        &high_risk,
        mtm,
        "配对 iPhone…",
        Some(sel!(openDevicePairing:)),
        "P",
        Some(NSEventModifierFlags::Command | NSEventModifierFlags::Shift),
    );
    unsafe { pair.setTarget(Some(delegate)) };
    let note = unsafe_item(
        &high_risk,
        mtm,
        "（原生界面，不经 TSX 沙箱）",
        None,
        "",
        None,
    );
    note.setEnabled(false);

    // Craft（ADR-0037）：模型现写的 NSH 小应用。子菜单在**打开时**重建——
    // 清单是 CLI 侧的事实（`GET /v1/craft`），不在启动时缓存。
    let craft_menu = submenu(&bar, mtm, "Craft");
    // SAFETY: 委托只指向本壳的 HostDelegate（app.run 期间存活）。
    craft_menu.setDelegate(Some(ProtocolObject::from_ref(delegate)));

    // Layer 3：玻璃外壳的组件画廊（开发用）。
    let dev = submenu(&bar, mtm, "开发");
    let gallery = unsafe_item(
        &dev,
        mtm,
        "组件画廊…",
        Some(sel!(openGallery:)),
        "g",
        Some(NSEventModifierFlags::Command | NSEventModifierFlags::Option),
    );
    // SAFETY: target 只指向本壳的 HostDelegate（app.run 期间存活）。
    unsafe { gallery.setTarget(Some(delegate)) };

    let edit = submenu(&bar, mtm, "编辑");
    for (name, action, key) in [
        ("撤销", sel!(undo:), "z"),
        ("重做", sel!(redo:), "Z"),
        ("剪切", sel!(cut:), "x"),
        ("拷贝", sel!(copy:), "c"),
        ("粘贴", sel!(paste:), "v"),
        ("全选", sel!(selectAll:), "a"),
    ] {
        unsafe_item(&edit, mtm, name, Some(action), key, None);
    }

    let window_menu = submenu(&bar, mtm, "窗口");
    unsafe_item(
        &window_menu,
        mtm,
        "最小化",
        Some(sel!(miniaturize:)),
        "m",
        None,
    );
    unsafe_item(&window_menu, mtm, "缩放", Some(sel!(zoom:)), "", None);
    unsafe_item(
        &window_menu,
        mtm,
        "关闭",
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

#[cfg(test)]
mod grant_tests {
    // NA-2（P0.11 退出标准）：首方模块的 grant 不得含 loopback 网络、
    // 不得授权 webview / statusBar 等高危能力。（grant 文件与 iOS 壳共用同一份。）
    const GRANTED_JSON: &str = include_str!("../../../shared/host-capabilities.json");

    #[test]
    fn module_grant_has_no_loopback_or_high_risk_capabilities() {
        let v: serde_json::Value = serde_json::from_str(GRANTED_JSON).expect("grant 是合法 JSON");
        // 1) 网络白名单只允许显式列出的主机，且不得含本机地址。
        if let Some(hosts) = v["network"]["hosts"].as_array() {
            for h in hosts {
                let host = h.as_str().unwrap_or_default();
                assert!(
                    !host.contains("127.0.0.1")
                        && !host.contains("localhost")
                        && !host.contains("::1"),
                    "模块网络白名单不得含 loopback：{host}"
                );
            }
        }
        // 2) 高危能力必须缺席（缺省即拒绝）。
        for cap in [
            "webview",
            "statusBar",
            "openUrl",
            "keychain",
            "fs",
            "process",
        ] {
            assert!(
                v.get(cap).is_none(),
                "模块 grant 不应包含 {cap}（模块不可发起/访问）"
            );
        }
    }

    #[test]
    fn main_window_min_size_bounds_are_valid() {
        assert_eq!(super::MAIN_WINDOW_MIN_WIDTH, 900.0);
        assert_eq!(super::MAIN_WINDOW_MIN_HEIGHT, 640.0);
        assert!(super::MAIN_WINDOW_MIN_WIDTH >= 768.0);
        assert!(super::MAIN_WINDOW_MIN_WIDTH <= super::MAIN_WINDOW_DEFAULT_WIDTH);
        assert!(super::MAIN_WINDOW_MIN_HEIGHT <= super::MAIN_WINDOW_DEFAULT_HEIGHT);
    }
}
