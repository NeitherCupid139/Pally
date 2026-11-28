//! 组件画廊窗口（Layer 3）—— 宿主原生入口。
//!
//! 加载 `apps/gallery` 的 bundle（`build.rs` 编进二进制）。
//!
//! 2026-10-27 起宿主原生组件整批撤销（见 `main.rs` 的说明），廊里不再注册
//! 玻璃外壳 / SF Symbol，全部由模块自己画——画廊看到的就是 TSX 的真样子。
//! 2026-11-08 唯一例外：`PallyMap`（ADR-0026，宿主 WebView 地图；模块靠
//! 能力探针分流，宿主没注册的 dev host 里照旧走 TSX 兜底）。
//!
//! 窗口策略：一个窗口，关闭即清引用，下次重建。

use std::cell::RefCell;
use std::rc::Rc;

use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::runtime::ProtocolObject;
use nsh_platform_macos::objc2::{define_class, msg_send, MainThreadMarker, MainThreadOnly};
use nsh_platform_macos::objc2_app_kit::{
    NSBackingStoreType, NSWindow, NSWindowDelegate, NSWindowStyleMask,
};
use nsh_platform_macos::objc2_foundation::{
    NSNotification, NSObject, NSObjectProtocol, NSPoint, NSRect, NSSize, NSString,
};
use nsh_platform_macos::{AppOptions, AppView, AssetBase, Bundle, Components};

/// 画廊包：`build.rs` 从 `apps/gallery` 编译，嵌入预编译 QuickJS 字节码。
const GALLERY_NSHC: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/nsh-gallery/bundle.nshc"));

thread_local! {
    static OPEN: RefCell<Option<OpenGallery>> = const { RefCell::new(None) };
    static DELEGATES: RefCell<Vec<Retained<GalleryWindowDelegate>>> = const { RefCell::new(Vec::new()) };
}

struct OpenGallery {
    window: Retained<NSWindow>,
    /// 引擎必须活着，窗口才有内容；窗口关闭时一起丢弃。
    _view: Rc<AppView>,
}

pub fn open(mtm: MainThreadMarker) {
    if let Some(window) = OPEN.with_borrow(|slot| slot.as_ref().map(|o| o.window.clone())) {
        window.makeKeyAndOrderFront(None);
        return;
    }

    let (width, height) = (960.0, 720.0);
    let style = NSWindowStyleMask::Titled
        | NSWindowStyleMask::Closable
        | NSWindowStyleMask::Miniaturizable
        | NSWindowStyleMask::Resizable;
    // SAFETY: NSWindow 的指定初始化器。
    let window = unsafe {
        NSWindow::initWithContentRect_styleMask_backing_defer(
            NSWindow::alloc(mtm),
            NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(width, height)),
            style,
            NSBackingStoreType::Buffered,
            false,
        )
    };
    // SAFETY: releasedWhenClosed 对非 panel 窗口总是安全；窗口由 OPEN 持有至关闭。
    unsafe { window.setReleasedWhenClosed(false) };
    window.setTitle(&NSString::from_str("组件"));
    window.center();

    let components = Components::default();
    // ADR-0026 / ADR-0035：画廊里注册 WebView 地图与图表（组件 + 共享能力探针），
    // 其余仍纯 TSX。
    crate::mapview::register(&components);
    crate::diagramview::register(&components);
    crate::probe::register(&components);
    let view = AppView::new(
        mtm,
        AppOptions {
            title: "组件".to_owned(),
            size: (width as i32, height as i32),
            // 画廊底图（`asset:/src/assets/portraits/…`）与主包共用同一资源根。
            asset_base: Some(AssetBase::Directory(crate::asset_dir())),
            // P1.10：画廊档（512 MB / 600k 节点 / 3s 调用预算）。
            limits: crate::limits::gallery(),
            components,
            ..AppOptions::default()
        },
    );
    // SAFETY: GALLERY_NSHC 来自本包构建期同一个 nsh 锁版本编译的受信画廊产物。
    view.load(nsh_platform_macos::App::Js(
        unsafe { Bundle::bytecode(GALLERY_NSHC.to_vec()) }
            // 与 apps/gallery/nsh.json 的 id 一致，让画廊的 Storage 独立落盘、
            // 关闭重开后恢复上次浏览位置且不与主应用或未命名 dev 宿主冲突。
            .with_app_id(Some("dev.pally.gallery")),
    ));

    window.setContentView(Some(&view.view()));

    // SAFETY: `msg_send` 的 alloc+init 惯例（无指定初始化器）。
    let delegate: Retained<GalleryWindowDelegate> =
        unsafe { msg_send![GalleryWindowDelegate::alloc(mtm), init] };
    window.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));

    OPEN.with_borrow_mut(|slot| {
        *slot = Some(OpenGallery {
            window: window.clone(),
            _view: view,
        });
    });
    DELEGATES.with_borrow_mut(|d| d.push(delegate));

    window.makeKeyAndOrderFront(None);
}

define_class!(
    /// 窗口关闭时清掉引用，下次打开重建。
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "PallyGalleryWindowDelegate"]
    struct GalleryWindowDelegate;

    unsafe impl NSObjectProtocol for GalleryWindowDelegate {}

    unsafe impl NSWindowDelegate for GalleryWindowDelegate {
        #[unsafe(method(windowWillClose:))]
        fn window_will_close(&self, _notification: Option<&NSNotification>) {
            OPEN.with_borrow_mut(|slot| {
                *slot = None;
            });
            DELEGATES.with_borrow_mut(|d| d.clear());
        }
    }
);
