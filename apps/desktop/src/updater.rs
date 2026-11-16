//! 应用更新（Sparkle 2，ADR-0028）。
//!
//! `vendor/Sparkle.framework` 存在时由 `build.rs` 链接；发布包把 framework
//! 放进 `Contents/Frameworks`，Info.plist 配置 `SUFeedURL` / `SUPublicEDKey`。
//! 开发构建没有 vendor 时整个模块退化为 no-op，菜单仍可见但不冒充有更新源。

use std::cell::RefCell;

use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::runtime::AnyObject;
#[cfg(pally_sparkle)]
use nsh_platform_macos::objc2::runtime::{AnyClass, Bool};
use nsh_platform_macos::objc2::{msg_send, MainThreadMarker};

thread_local! {
    static CONTROLLER: RefCell<Option<Retained<AnyObject>>> = const { RefCell::new(None) };
}

#[cfg(pally_sparkle)]
pub fn install(_mtm: MainThreadMarker) {
    let Some(cls) = AnyClass::get(c"SPUStandardUpdaterController") else {
        eprintln!("pally: Sparkle 未链接（找不到 SPUStandardUpdaterController）");
        return;
    };
    // SAFETY: 标准 ObjC alloc/init；返回值 +1，交给 Retained 持有。
    let obj: *mut AnyObject = unsafe { msg_send![cls, alloc] };
    if obj.is_null() {
        eprintln!("pally: Sparkle controller alloc 失败");
        return;
    }
    let ctrl: *mut AnyObject = unsafe {
        msg_send![
            obj,
            initWithStartingUpdater: Bool::YES,
            updaterDelegate: std::ptr::null_mut::<AnyObject>(),
            userDriverDelegate: std::ptr::null_mut::<AnyObject>()
        ]
    };
    let Some(ctrl) = (unsafe { Retained::from_raw(ctrl) }) else {
        eprintln!("pally: Sparkle controller 初始化失败");
        return;
    };
    CONTROLLER.with(|slot| *slot.borrow_mut() = Some(ctrl));
}

#[cfg(not(pally_sparkle))]
pub fn install(_mtm: MainThreadMarker) {
    eprintln!("pally: 本构建未包含 Sparkle（先跑 scripts/fetch-sparkle.sh 再 cargo build）");
}

pub fn check_for_updates() {
    CONTROLLER.with(|slot| {
        let guard = slot.borrow();
        let Some(ctrl) = guard.as_ref() else {
            eprintln!("pally: 更新器未初始化（缺少 Sparkle.framework）");
            return;
        };
        // SAFETY: Sparkle 的 checkForUpdates: 接受可空 sender。
        let _: () =
            unsafe { msg_send![&**ctrl, checkForUpdates: std::ptr::null_mut::<AnyObject>()] };
    });
}
