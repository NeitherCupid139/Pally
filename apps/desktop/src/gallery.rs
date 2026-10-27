//! 组件画廊窗口（Layer 3）—— 宿主原生入口。
//!
//! 加载 `apps/components` 的 bundle（`build.rs` 编进二进制），
//! 注册与主窗同一套玻璃外壳组件，所以画廊里能直接看到原生材质。
//!
//! 与 `dialogs.rs` 同一套窗口策略：一个窗口，关闭即清引用，下次重建。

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
use nsh_platform_macos::{AppOptions, AppView, Bundle};

/// 画廊包：`build.rs` 从 `apps/components` 编译。
const GALLERY_JS: &str = include_str!(concat!(env!("OUT_DIR"), "/nsh-gallery/bundle.js"));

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

    // 与主窗同一套原生外壳组件：走 `AppOptions.components`（注册要在 `load` 之前）。
    let components = nsh_platform_macos::Components::default();
    crate::chrome::register(&components);
    crate::glass::register(&components);
    let view = AppView::new(
        mtm,
        AppOptions {
            title: "组件".to_owned(),
            size: (width as i32, height as i32),
            components,
            ..AppOptions::default()
        },
    );
    view.load(nsh_platform_macos::App::Js(Bundle::source(
        GALLERY_JS.to_owned(),
    )));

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
