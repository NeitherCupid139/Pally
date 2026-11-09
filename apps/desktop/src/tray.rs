//! 菜单栏托盘：关窗后 App 仍驻留，审批 / 通知 / 退出都有入口。
//!
//! 状态项标题只显示 `P`（有需要人工处理的事时 `P n`）；业务计数来自
//! `notify.rs` 的快照事实（待审批 + interrupted），壳不自行推断。

use std::cell::RefCell;

use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::runtime::Sel;
use nsh_platform_macos::objc2::{sel, MainThreadMarker, MainThreadOnly};
use nsh_platform_macos::objc2_app_kit::{
    NSMenu, NSMenuItem, NSStatusBar, NSStatusItem, NSVariableStatusItemLength,
};
use nsh_platform_macos::objc2_foundation::NSString;

use crate::HostDelegate;

thread_local! {
    static STATUS_ITEM: RefCell<Option<Retained<NSStatusItem>>> = const { RefCell::new(None) };
}

pub fn install(mtm: MainThreadMarker, delegate: &HostDelegate) {
    let bar = NSStatusBar::systemStatusBar();
    let item = bar.statusItemWithLength(NSVariableStatusItemLength);
    if let Some(button) = item.button(mtm) {
        button.setTitle(&NSString::from_str("P"));
    }

    let menu = NSMenu::new(mtm);
    add_item(&menu, mtm, "显示主窗口", sel!(showMainWindow:), delegate);
    add_item(&menu, mtm, "审批…", sel!(openApprovals:), delegate);
    add_item(&menu, mtm, "密钥设置…", sel!(openSecrets:), delegate);
    menu.addItem(&NSMenuItem::separatorItem(mtm));
    add_item(&menu, mtm, "退出 Pally", sel!(terminate:), delegate);
    item.setMenu(Some(&menu));

    STATUS_ITEM.with(|slot| *slot.borrow_mut() = Some(item));
}

pub fn set_count(count: usize) {
    let title = if count == 0 {
        "P".to_string()
    } else {
        format!("P {count}")
    };
    dispatch2::DispatchQueue::main().exec_async(move || {
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        STATUS_ITEM.with(|slot| {
            if let Some(item) = slot.borrow().as_ref() {
                if let Some(button) = item.button(mtm) {
                    button.setTitle(&NSString::from_str(&title));
                }
            }
        });
    });
}

fn add_item(
    menu: &NSMenu,
    mtm: MainThreadMarker,
    title: &str,
    action: Sel,
    delegate: &HostDelegate,
) {
    // SAFETY: initWithTitle:action:keyEquivalent: 是指定初始化器。
    let item = unsafe {
        NSMenuItem::initWithTitle_action_keyEquivalent(
            NSMenuItem::alloc(mtm),
            &NSString::from_str(title),
            Some(action),
            &NSString::from_str(""),
        )
    };
    // SAFETY: target 只指向本壳的 HostDelegate（app.run 期间存活）。
    unsafe { item.setTarget(Some(delegate)) };
    menu.addItem(&item);
}
