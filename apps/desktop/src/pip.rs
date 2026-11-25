//! pip.rs —— 浏览器画中画浮窗（macOS NSWindow + NSImageView）。
//!
//! ADR-0027：铁律 7 的宿主原生例外之一。窗内**不是 webview**，是 NSImageView
//! 直接显示 CLI 观察面（`apps/cli/src/browser.rs`）落盘的帧文件——每帧一个
//! 新文件名（`<session>-<seq>.jpg`），宿主按序号换图。窗上没有任何输入通道
//! （不能点进浏览器）、没有 JS、没有模块参与：模块只发
//! `browserPip {sessions:[{name,label}]}` 意图（此刻想要哪几个），宿主 diff
//! 现开窗口逐个建/关；会话从 CLI `/v1/browser/sessions` 消失（浏览器关了）
//! → 窗自动关；用户点关闭钮 → emit `browserPipClosed {name}`，模块记
//! 「手动关」不再自动弹。
//!
//! 线程纪律：窗与 NSImageView 只在主线程建/改（桥命令在主线程到达，与
//! `preview.rs` 同款；`PIPS` 是主线程 thread_local，后台线程一律不得触碰）；
//! 每窗一个后台轮询线程做文件读取与 IPC 查询（1s 一拍，序号没变不重读），
//! 结果只把**字节** dispatch 回主线程，换图在主线程完成。

use std::cell::RefCell;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::runtime::ProtocolObject;
use nsh_platform_macos::objc2::{
    define_class, msg_send, AnyThread, DefinedClass, MainThreadMarker, MainThreadOnly,
};
use nsh_platform_macos::objc2_app_kit::{
    NSBackingStoreType, NSFloatingWindowLevel, NSImage, NSImageScaling, NSImageView, NSWindow,
    NSWindowDelegate, NSWindowStyleMask,
};
use nsh_platform_macos::objc2_foundation::{
    NSData, NSNotification, NSObject, NSObjectProtocol, NSPoint, NSRect, NSSize, NSString,
};
use nsh_platform_macos::ComponentContext;

use crate::ipc;

/// 浮窗尺寸（内容区）。画面等比缩到贴合（只缩不放）。
const PIP_SIZE: NSSize = NSSize::new(320.0, 200.0);
/// 每窗的轮询节奏。
const POLL: Duration = Duration::from_secs(1);

thread_local! {
    /// 现开的画中画窗（**主线程 only**；持有 Retained 免得提前释放）。
    static PIPS: RefCell<Vec<PipWindow>> = const { RefCell::new(Vec::new()) };
}

struct PipWindow {
    name: String,
    _window: Retained<NSWindow>,
    _image_view: Retained<NSImageView>,
    _delegate: Retained<PipCloseDelegate>,
    /// 后台轮询线程的停车牌（窗口被关时置位）。
    stop: Arc<AtomicBool>,
}

define_class!(
    /// 关闭（用户点 X 或宿主程序化 close）统一从这里出：置停车牌、
    /// 从 `PIPS` 摘除、给模块发 `browserPipClosed`。
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "PallyPipWindowDelegate"]
    #[ivars = PipCloseDelegateIvars]
    struct PipCloseDelegate;

    unsafe impl NSObjectProtocol for PipCloseDelegate {}

    unsafe impl NSWindowDelegate for PipCloseDelegate {
        #[unsafe(method(windowWillClose:))]
        fn window_will_close(&self, _notification: Option<&NSNotification>) {
            let (name, stop, ctx) = {
                let ivars = self.ivars();
                (ivars.name.clone(), ivars.stop.clone(), ivars.ctx.clone())
            };
            stop.store(true, Ordering::Relaxed);
            PIPS.with_borrow_mut(|slots| slots.retain(|p| p.name != name));
            if let Some(ctx) = ctx {
                ctx.emit(
                    "browserPipClosed",
                    serde_json::Value::String(serde_json::json!({ "name": name }).to_string()),
                );
            }
        }
    }
);

struct PipCloseDelegateIvars {
    name: String,
    stop: Arc<AtomicBool>,
    ctx: Option<ComponentContext>,
}

/// 主线程：按模块意图对齐现开窗口（多了关、缺了开、都在就不动）。
/// 由 `bridge.rs` 的 `browserPip` 命令在主线程调用。
pub fn sync(want: Vec<(String, String)>, ctx: ComponentContext) {
    let Some(mtm) = MainThreadMarker::new() else {
        return;
    };
    let wanted: Vec<(String, String)> = want
        .into_iter()
        .filter(|(name, _)| !name.is_empty())
        .collect();
    // 关掉不再想要的（close() 会触发 windowWillClose：清引用 + emit）。
    let keep: Vec<String> = wanted.iter().map(|(n, _)| n.clone()).collect();
    let mut stale: Vec<Retained<NSWindow>> = Vec::new();
    PIPS.with_borrow_mut(|slots| {
        slots.retain(|p| {
            if keep.contains(&p.name) {
                true
            } else {
                p.stop.store(true, Ordering::Relaxed);
                // 窗口本体暂存到这里，栈帧结束才释放（close 之后 delegate
                // 已经把 PIPS 里的条目摘掉了）。
                stale.push(p._window.clone());
                false
            }
        });
    });
    for w in stale {
        w.close();
    }
    // 开新窗（已开的跳过）。
    let have: Vec<String> =
        PIPS.with_borrow(|slots| slots.iter().map(|p| p.name.clone()).collect());
    let mut offset: usize = 0;
    for (name, label) in wanted {
        if have.contains(&name) {
            continue;
        }
        if open_one(mtm, &name, &label, &ctx, offset) {
            offset += 1;
        }
    }
}

/// 主线程：为单个会话开窗 + 起帧轮询线程。
fn open_one(
    mtm: MainThreadMarker,
    name: &str,
    label: &str,
    ctx: &ComponentContext,
    offset: usize,
) -> bool {
    let title = if label.is_empty() {
        format!("浏览器 · {name}")
    } else {
        format!("{label} · {name}")
    };
    let frame = NSRect::new(NSPoint::new(0.0, 0.0), PIP_SIZE);
    let style = NSWindowStyleMask::Titled | NSWindowStyleMask::Closable;
    // SAFETY: NSWindow 的指定初始化器（与 main.rs 主窗口同一姿势）。
    let window = unsafe {
        NSWindow::initWithContentRect_styleMask_backing_defer(
            NSWindow::alloc(mtm),
            frame,
            style,
            NSBackingStoreType::Buffered,
            false,
        )
    };
    // SAFETY: `releasedWhenClosed` 对非 panel 窗口总是安全；引用由 PIPS 持有。
    unsafe { window.setReleasedWhenClosed(false) };
    window.setTitle(&NSString::from_str(&title));
    // 浮在内容之上（画中画的全部意义）；orderFrontRegardless 不抢主窗焦点。
    window.setLevel(NSFloatingWindowLevel);

    let view = NSImageView::initWithFrame(NSImageView::alloc(mtm), frame);
    view.setImageScaling(NSImageScaling::ScaleProportionallyDown);
    window.setContentView(Some(&view));

    let stop = Arc::new(AtomicBool::new(false));
    let this = PipCloseDelegate::alloc(mtm).set_ivars(PipCloseDelegateIvars {
        name: name.to_string(),
        stop: Arc::clone(&stop),
        ctx: Some(ctx.clone()),
    });
    // SAFETY: 主线程 + ivars 已初始化；`init` 是 NSObject 的指定初始化器。
    let delegate: Retained<PipCloseDelegate> = unsafe { msg_send![super(this), init] };
    window.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));

    // 右上角落排开：先居中，再按开窗顺序往右上错开（不精确，够用即可）。
    window.center();
    let mut origin = window.frame().origin;
    origin.x += 140.0 + (offset as f64) * 24.0;
    origin.y -= (offset as f64) * 24.0;
    window.setFrameOrigin(origin);
    window.orderFrontRegardless();

    // 帧轮询线程：文件读取与 IPC 都不占主线程。
    let poll_name = name.to_string();
    let poll_stop = Arc::clone(&stop);
    std::thread::spawn(move || poll_frames(poll_name, poll_stop));

    PIPS.with_borrow_mut(|slots| {
        slots.push(PipWindow {
            name: name.to_string(),
            _window: window,
            _image_view: view,
            _delegate: delegate,
            stop,
        })
    });
    true
}

/// 后台：1s 一拍查 `/v1/browser/sessions`；会话没了 → 主线程关窗（emit 由
/// delegate 出）；序号变了 → 读帧文件 → 只把字节 dispatch 回主线程换图。
fn poll_frames(name: String, stop: Arc<AtomicBool>) {
    let mut ep: Option<ipc::Endpoint> = None;
    let mut last_rev: u64 = 0;
    loop {
        if stop.load(Ordering::Relaxed) {
            return;
        }
        if ep.is_none() {
            ep = ipc::Endpoint::discover().ok();
            if ep.is_none() {
                std::thread::sleep(POLL);
                continue;
            }
        }
        let endpoint = ep.as_ref().expect("ep");
        let Ok(mut resp) = ipc::request(endpoint, "GET", "/v1/browser/sessions", None, false)
        else {
            // CLI 暂时不可达：换个新发现文件再试（serve 可能换了端口）。
            ep = None;
            std::thread::sleep(POLL);
            continue;
        };
        let sessions = resp["data"]["sessions"].take();
        let row = sessions
            .as_array()
            .and_then(|rows| {
                rows.iter()
                    .find(|r| r["name"].as_str() == Some(name.as_str()))
            })
            .cloned();
        let Some(row) = row else {
            // 会话消失（浏览器关了 / 空闲过期）：主线程关窗，delegate 出 emit。
            dispatch2::DispatchQueue::main().exec_async(move || close_by_name(&name));
            return;
        };
        let rev = row["frame_rev"].as_u64().unwrap_or(0);
        let path = PathBuf::from(row["frame_path"].as_str().unwrap_or(""));
        if rev == last_rev || path.as_os_str().is_empty() {
            std::thread::sleep(POLL);
            continue;
        }
        // 读失败（帧正被裁旧换新）：下拍重试，不报错。
        if let Ok(bytes) = std::fs::read(&path) {
            if !bytes.is_empty() {
                last_rev = rev;
                let name_for_main = name.clone();
                dispatch2::DispatchQueue::main().exec_async(move || {
                    let Some(view) = image_view_for(&name_for_main) else {
                        return; // 窗已被关：这帧直接丢
                    };
                    // SAFETY: 主线程；字节来自 CLI 落盘的本机帧文件。
                    let data = NSData::with_bytes(&bytes);
                    if let Some(img) = NSImage::initWithData(NSImage::alloc(), &data) {
                        view.setImage(Some(&img));
                    }
                });
            }
        }
        std::thread::sleep(POLL);
    }
}

/// 主线程：按会话名关窗（找不到就什么都不做）。清理与 emit 走 windowWillClose。
fn close_by_name(name: &str) {
    let Some(window) = PIPS.with_borrow_mut(|slots| {
        let mut hit: Option<Retained<NSWindow>> = None;
        slots.retain(|p| {
            if p.name == name {
                p.stop.store(true, Ordering::Relaxed);
                hit = Some(p._window.clone());
                false
            } else {
                true
            }
        });
        hit
    }) else {
        return;
    };
    window.close();
}

/// 主线程内取某个画中画的 imageView（Retained clone）。
fn image_view_for(name: &str) -> Option<Retained<NSImageView>> {
    PIPS.with_borrow(|slots| {
        slots
            .iter()
            .find(|p| p.name == name)
            .map(|p| p._image_view.clone())
    })
}
