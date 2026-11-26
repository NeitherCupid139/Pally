//! 桌面原生通知与 Dock 徽标。
//!
//! 只展示 CLI 已经判定的事实：待审批、任务中断 / 终态、CLI 通知 feed。
//! **免打扰 / 频率 / 建议投递策略全部在 `apps/cli`**；壳不做业务判断。
//!
//! 线程纪律：`observe` 由桥的轮询线程调用；通知中心本身线程安全，点击回调
//! 与 AppKit 动作派发回主线程。通知 delegate 必须被强引用（API 是弱引用）。

use std::cell::RefCell;
use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Mutex, OnceLock};

use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::runtime::{Bool, ProtocolObject};
use nsh_platform_macos::objc2::{define_class, msg_send, ClassType, MainThreadMarker};
use nsh_platform_macos::objc2_app_kit::NSApplication;
use nsh_platform_macos::objc2_foundation::{NSBundle, NSObject, NSObjectProtocol, NSString};
use objc2_user_notifications::{
    UNAuthorizationOptions, UNMutableNotificationContent, UNNotification,
    UNNotificationPresentationOptions, UNNotificationRequest, UNNotificationResponse,
    UNNotificationSound, UNUserNotificationCenter, UNUserNotificationCenterDelegate,
};
use serde_json::Value;

use crate::ipc;

thread_local! {
    static DELEGATE: RefCell<Option<Retained<NotifyDelegate>>> = const { RefCell::new(None) };
}

/// 通知中心只有在 `.app` 里可用：无 bundle id 的裸二进制调用
/// `currentNotificationCenter` 会抛 NSInternalInconsistencyException。
static AVAILABLE: AtomicBool = AtomicBool::new(false);

#[derive(Default)]
struct NotifyState {
    primed: bool,
    approvals: HashSet<String>,
    tasks: HashMap<String, String>,
    feed_seen: HashSet<String>,
}

fn state() -> &'static Mutex<NotifyState> {
    static STATE: OnceLock<Mutex<NotifyState>> = OnceLock::new();
    STATE.get_or_init(|| Mutex::new(NotifyState::default()))
}

define_class!(
    #[unsafe(super(NSObject))]
    #[name = "PallyNotifyDelegate"]
    struct NotifyDelegate;

    unsafe impl NSObjectProtocol for NotifyDelegate {}

    unsafe impl UNUserNotificationCenterDelegate for NotifyDelegate {
        #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
        fn will_present(
            &self,
            _center: &UNUserNotificationCenter,
            _notification: &UNNotification,
            completion_handler: &block2::DynBlock<dyn Fn(UNNotificationPresentationOptions)>,
        ) {
            completion_handler.call((UNNotificationPresentationOptions::Banner
                | UNNotificationPresentationOptions::Sound,));
        }

        #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
        fn did_receive(
            &self,
            _center: &UNUserNotificationCenter,
            response: &UNNotificationResponse,
            completion_handler: &block2::DynBlock<dyn Fn()>,
        ) {
            let id = response.notification().request().identifier().to_string();
            dispatch2::DispatchQueue::main().exec_async(move || {
                let Some(mtm) = MainThreadMarker::new() else {
                    return;
                };
                if id.starts_with("approval:") {
                    crate::panels::run_approval_flow(mtm);
                } else {
                    crate::show_main_window(mtm);
                }
            });
            completion_handler.call(());
        }
    }
);

/// 安装通知 delegate 并请求授权。没有 bundle id（`cargo run` 裸二进制）时
/// 通知不可用，只记日志——`.app` 才是受支持的运行形态。
pub fn install(_mtm: MainThreadMarker) {
    let bundle = NSBundle::mainBundle();
    if bundle.bundleIdentifier().is_none() {
        eprintln!("pally: 无 bundle id，原生通知未启用（请从 Pally.app 运行）");
        return;
    }
    AVAILABLE.store(true, Ordering::Release);

    let center = UNUserNotificationCenter::currentNotificationCenter();
    let delegate: Retained<NotifyDelegate> = unsafe { msg_send![NotifyDelegate::class(), new] };
    center.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
    DELEGATE.with(|slot| *slot.borrow_mut() = Some(delegate));

    let block = block2::RcBlock::new(
        |granted: Bool, _err: *mut nsh_platform_macos::objc2_foundation::NSError| {
            if !granted.as_bool() {
                eprintln!("pally: 用户未授权通知；Dock 徽标仍可用");
            }
        },
    );
    center.requestAuthorizationWithOptions_completionHandler(
        UNAuthorizationOptions::Alert
            | UNAuthorizationOptions::Sound
            | UNAuthorizationOptions::Badge,
        &block,
    );
}

/// 上一次写出去的徽标数（`usize::MAX` = 还没写过，首次必刷）。
static BADGE_SHOWN: AtomicUsize = AtomicUsize::new(usize::MAX);

/// 从桥快照更新通知与徽标。首轮只建立基线（不补发历史审批/任务），
/// 但 CLI 通知 feed 是「待投递」语义，首轮也要投递。
///
/// 收的是快照**结构体**（桥按段 diff 时手里本来就有），不是序列化后的串——
/// 此前每次快照更新都把整包（含几十条对话正文）重新解析一遍，只为读
/// `approvals` / `tasks` / `notifications` 三段。
pub fn observe(snapshot: &Value) {
    let (posts, badge, ack) = {
        let mut st = crate::sync::lock(state());
        diff(&mut st, snapshot)
    };

    if AVAILABLE.load(Ordering::Acquire) {
        for (kind, id, title, body) in posts {
            post(&kind, &id, &title, &body);
        }
        if !ack.is_empty() {
            ack_feed(&ack);
        }
    }
    // 快照每轮更新都会走到这里，待办数却几乎从不变：没变就不往主线程派发、
    // 不碰 Dock 与托盘。
    if BADGE_SHOWN.swap(badge, Ordering::AcqRel) != badge {
        update_badge(badge);
        crate::tray::set_count(badge);
    }
}

/// 一条待弹的通知：`(kind, id, title, body)`。
type NotificationPost = (String, String, String, String);

/// 快照差分的纯逻辑（可单测，不碰 AppKit）。
///
/// 返回：待弹的通知、徽标数、待 ack 的 feed id。
fn diff(st: &mut NotifyState, v: &Value) -> (Vec<NotificationPost>, usize, Vec<String>) {
    let mut posts: Vec<NotificationPost> = Vec::new();
    let mut ack: Vec<String> = Vec::new();

    let approvals: Vec<(String, String, String)> = v["approvals"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|x| {
                    Some((
                        x["id"].as_str()?.to_string(),
                        x["action"].as_str().unwrap_or("?").to_string(),
                        x["risk"].as_str().unwrap_or("?").to_string(),
                    ))
                })
                .collect()
        })
        .unwrap_or_default();
    let current_approvals: HashSet<String> =
        approvals.iter().map(|(id, _, _)| id.clone()).collect();

    let tasks: Vec<(String, String, String)> = v["tasks"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|x| {
                    Some((
                        x["id"].as_str()?.to_string(),
                        x["state"].as_str()?.to_string(),
                        x["title"].as_str().unwrap_or("任务").to_string(),
                    ))
                })
                .collect()
        })
        .unwrap_or_default();

    let current_tasks: HashMap<String, String> = tasks
        .iter()
        .map(|(id, state, _)| (id.clone(), state.clone()))
        .collect();

    // 设置页「通知」开关：CLI 随 pending 下发；缺省（老服务 / 测试快照）= 弹。
    let notify_approvals = v["notification_prefs"]["notify_approvals"]
        .as_bool()
        .unwrap_or(true);
    let notify_tasks = v["notification_prefs"]["notify_tasks"]
        .as_bool()
        .unwrap_or(true);

    if st.primed {
        for (id, action, risk) in &approvals {
            if notify_approvals && !st.approvals.contains(id) {
                posts.push((
                    "approval".into(),
                    id.clone(),
                    format!("待审批：{action}"),
                    format!("{risk} 动作，点击处理"),
                ));
            }
        }
        for (id, state, title) in &tasks {
            // 状态变化才通知；同一状态不重复弹。首次见到该任务（列表上限导致
            // 之前没出现过）也算变化。关掉任务通知时仍要更新内部状态，
            // 否则再次打开会把早已结束的任务重新弹一遍。
            let changed = st.tasks.get(id).map(|prev| prev != state).unwrap_or(true);
            if changed && notify_tasks {
                let (headline, body) = match state.as_str() {
                    "interrupted" => ("任务中断", "需要恢复或放弃"),
                    "succeeded" => ("任务完成", "点击查看结果"),
                    "failed" | "timed_out" => ("任务失败", "点击查看原因"),
                    _ => continue,
                };
                posts.push((
                    "task".into(),
                    id.clone(),
                    format!("{headline}：{title}"),
                    body.into(),
                ));
            }
        }
    }

    // CLI 通知 feed：待投递语义，首轮也投递。
    if let Some(items) = v["notifications"].as_array() {
        for item in items {
            let Some(id) = item["id"].as_str() else {
                continue;
            };
            if !st.feed_seen.insert(id.to_string()) {
                continue;
            }
            let title = item["title"].as_str().unwrap_or("新建议");
            let body = item["body"].as_str().unwrap_or("");
            posts.push((
                "notif".into(),
                id.to_string(),
                title.to_string(),
                body.to_string(),
            ));
            ack.push(id.to_string());
        }
    }

    st.primed = true;
    st.approvals = current_approvals;
    // 保留未见过的历史状态：任务可能因列表上限短暂消失，再出现时不应重复通知。
    for (id, state) in &current_tasks {
        st.tasks.insert(id.clone(), state.clone());
    }
    // 徽标只算**当前列表里**的待审批与 interrupted 任务，避免历史残留虚高。
    let badge = st.approvals.len()
        + current_tasks
            .values()
            .filter(|s| s.as_str() == "interrupted")
            .count();
    (posts, badge, ack)
}

fn post(kind: &str, id: &str, title: &str, body: &str) {
    let content = UNMutableNotificationContent::new();
    content.setTitle(&NSString::from_str(title));
    content.setBody(&NSString::from_str(body));
    content.setSound(Some(&UNNotificationSound::defaultSound()));

    let identifier = NSString::from_str(&format!("{kind}:{id}"));
    let content_ref: &objc2_user_notifications::UNNotificationContent = content.as_ref();
    let request = UNNotificationRequest::requestWithIdentifier_content_trigger(
        &identifier,
        content_ref,
        None,
    );
    UNUserNotificationCenter::currentNotificationCenter()
        .addNotificationRequest_withCompletionHandler(&request, None);
}

fn ack_feed(ids: &[String]) {
    let Ok(ep) = ipc::Endpoint::discover() else {
        return;
    };
    let body = serde_json::json!({ "ids": ids });
    if let Err(e) = ipc::request(&ep, "POST", "/v1/notifications/ack", Some(&body), true) {
        eprintln!("pally: 通知 ack 失败：{e}");
    }
}

fn update_badge(count: usize) {
    dispatch2::DispatchQueue::main().exec_async(move || {
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        let app = NSApplication::sharedApplication(mtm);
        let tile = app.dockTile();
        if count == 0 {
            tile.setBadgeLabel(None);
        } else {
            tile.setBadgeLabel(Some(&NSString::from_str(&count.to_string())));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn snap(approvals: Value, tasks: Value, notifications: Value) -> Value {
        json!({ "approvals": approvals, "tasks": tasks, "notifications": notifications })
    }

    fn snap_with_prefs(needs: bool, done: bool) -> Value {
        json!({
            "approvals": [{ "id": "a1", "action": "shell.exec", "risk": "R2" }],
            "tasks": [{ "id": "t1", "state": "succeeded", "title": "整理日程" }],
            "notifications": [],
            "notification_prefs": { "notify_approvals": needs, "notify_tasks": done },
        })
    }

    #[test]
    fn first_round_establishes_baseline_without_notifying_history() {
        let mut st = NotifyState::default();
        let (posts, badge, ack) = diff(
            &mut st,
            &snap(
                json!([{ "id": "a1", "action": "shell.exec", "risk": "R2" }]),
                json!([{ "id": "t1", "state": "interrupted", "title": "旧任务" }]),
                json!([]),
            ),
        );
        assert!(posts.is_empty(), "首轮不补发历史：{posts:?}");
        assert_eq!(badge, 2, "徽标 = 待审批 1 + interrupted 1");
        assert!(ack.is_empty());
    }

    #[test]
    fn new_approval_and_task_transitions_notify_once() {
        let mut st = NotifyState::default();
        diff(&mut st, &snap(json!([]), json!([]), json!([])));
        let (posts, badge, _) = diff(
            &mut st,
            &snap(
                json!([{ "id": "a1", "action": "shell.exec", "risk": "R2" }]),
                json!([{ "id": "t1", "state": "succeeded", "title": "整理日程" }]),
                json!([]),
            ),
        );
        assert_eq!(posts.len(), 2, "{posts:?}");
        assert!(posts.iter().any(|p| p.2.contains("待审批")));
        assert!(posts.iter().any(|p| p.2.contains("任务完成：整理日程")));
        assert_eq!(badge, 1, "审批完成前徽标为 1");

        // 同样的快照再来一次：不重复弹。
        let (posts, _, _) = diff(
            &mut st,
            &snap(
                json!([{ "id": "a1", "action": "shell.exec", "risk": "R2" }]),
                json!([{ "id": "t1", "state": "succeeded", "title": "整理日程" }]),
                json!([]),
            ),
        );
        assert!(posts.is_empty(), "同一状态不重复通知：{posts:?}");
    }

    #[test]
    fn notification_feed_is_posted_and_acked_once() {
        let mut st = NotifyState::default();
        diff(&mut st, &snap(json!([]), json!([]), json!([])));
        let (posts, _, ack) = diff(
            &mut st,
            &snap(
                json!([]),
                json!([]),
                json!([{ "id": "n1", "title": "新建议", "body": "来自 mail" }]),
            ),
        );
        assert_eq!(posts.len(), 1, "{posts:?}");
        assert_eq!(posts[0].0, "notif");
        assert_eq!(posts[0].2, "新建议");
        assert_eq!(ack, vec!["n1".to_string()]);

        // 再来一次不重复弹。
        let (posts, _, ack) = diff(
            &mut st,
            &snap(
                json!([]),
                json!([]),
                json!([{ "id": "n1", "title": "新建议", "body": "来自 mail" }]),
            ),
        );
        assert!(posts.is_empty());
        assert!(ack.is_empty());
    }

    // 设置页关掉的两个开关必须真的拦住弹窗，且状态仍推进：再打开时
    // 不会把关着期间已经结束的任务重新弹一遍。
    #[test]
    fn notification_prefs_gate_posts_without_losing_state() {
        let mut st = NotifyState::default();
        diff(&mut st, &snap(json!([]), json!([]), json!([])));
        let (posts, badge, _) = diff(&mut st, &snap_with_prefs(false, false));
        assert!(posts.is_empty(), "两项都关着不应弹：{posts:?}");
        assert_eq!(badge, 1, "徽标只算待审批，不受通知开关影响");

        // 打开通知：同一快照不补发（状态已在关闭期间记住）。
        let (posts, _, _) = diff(&mut st, &snap_with_prefs(true, true));
        assert!(posts.is_empty(), "不补发关闭期间的历史：{posts:?}");

        // 新任务状态变化则正常弹。
        let next = json!({
            "approvals": [],
            "tasks": [{ "id": "t1", "state": "failed", "title": "整理日程" }],
            "notifications": [],
            "notification_prefs": { "notify_approvals": true, "notify_tasks": true },
        });
        let (posts, _, _) = diff(&mut st, &next);
        assert_eq!(posts.len(), 1, "{posts:?}");
        assert!(posts[0].2.contains("任务失败"));
    }
}
