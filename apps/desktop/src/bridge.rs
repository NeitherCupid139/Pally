//! 宿主桥组件（P0.9 联调）—— TSX 模块与 `pally` CLI 之间唯一的通道。
//!
//! - **宿主 → 模块**：后台线程每 2s 轮询 IPC（`task.list` + `approval.list`），
//!   快照变化时 `emit("snapshot", JSON 字符串)`，模块的 `onSnapshot` 收到。
//! - **模块 → 宿主**：`ref.command(...)`（主线程到达）：
//!   - `createTask {prompt}` → 后台 `POST /v1/task/run`；
//!   - `decideApproval {id}` → 后台取该审批详情，回主线程弹**原生**确认
//!     （P0.11：审批决定不经模块，见 `panels.rs`）。
//!
//! 桥只转发数据与意图；风险判定、参数哈希、状态转移都在 CLI。
//! CLI 未运行时轮询静默失败，模块保持 mock 演示。

use std::rc::Rc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::{MainThreadMarker, MainThreadOnly};
use nsh_platform_macos::objc2_app_kit::NSView;
use nsh_platform_macos::objc2_foundation::{NSPoint, NSRect, NSSize};
use nsh_platform_macos::{ComponentContext, NativeComponent};
use serde_json::json;

use crate::{ipc, panels};

const COMPONENT_NAME: &str = "PallyBridge";

/// 把桥组件注册进组件集（必须在 `load` 之前：只对之后创建的元素生效）。
pub fn register(components: &nsh_platform_macos::Components) {
    components.register(
        COMPONENT_NAME,
        Rc::new(move |ctx: ComponentContext| {
            // 组件挂载在主线程执行（nsh 把 mount 批次派发到 main queue）。
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            let view = NSView::initWithFrame(
                NSView::alloc(mtm),
                NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(0.0, 0.0)),
            );
            let stop = Arc::new(AtomicBool::new(false));
            spawn_poll(ctx.clone(), Arc::clone(&stop));
            Box::new(PallyBridge { ctx, view, stop })
        }),
    );
}

pub struct PallyBridge {
    ctx: ComponentContext,
    view: Retained<NSView>,
    /// 组件卸载（Drop）时让轮询线程退出。
    stop: Arc<AtomicBool>,
}

impl Drop for PallyBridge {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}

impl NativeComponent for PallyBridge {
    fn view(&self) -> Retained<NSView> {
        self.view.clone()
    }

    fn set_prop(&mut self, _name: &str, _value: Option<&serde_json::Value>) {
        // 模块不往桥发 props（数据走 emit 快照、意图走 command）。
    }

    fn command(&mut self, name: &str, args: &serde_json::Value) {
        match name {
            "createTask" => {
                let Some(prompt) = args["prompt"].as_str().map(str::to_string) else {
                    return;
                };
                if prompt.trim().is_empty() {
                    return;
                }
                let bot_id = args["botId"].as_str().map(str::to_string);
                let mode = args["mode"].as_str().unwrap_or("queue").to_string();
                // 阻塞 IPC 不进主线程。
                std::thread::spawn(move || {
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        eprintln!("pally: CLI 未运行（先 `pally serve`），任务未创建");
                        return;
                    };
                    let title = match &bot_id {
                        Some(bid) => {
                            if mode == "steer" {
                                format!("bot:{}:[steer]:{}", bid, prompt)
                            } else {
                                format!("bot:{}:{}", bid, prompt)
                            }
                        }
                        None => prompt.clone(),
                    };
                    let body = json!({
                        "schema_version": 1,
                        "idempotency_key": format!("bridge-create-{}", now_ms()),
                        "client": "desktop-bridge",
                        "prompt": prompt,
                        "title": title,
                        "mode": mode,
                    });
                    if let Err(e) = ipc::request(&ep, "POST", "/v1/task/run", Some(&body), false) {
                        eprintln!("pally: 建任务失败：{e}");
                    }
                });
            }
            "modelImportScan" => {
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        eprintln!("pally: CLI 未运行，无法扫描模型导入");
                        return;
                    };
                    match ipc::request(&ep, "GET", "/v1/model/import/scan", None, true) {
                        Ok(resp) => {
                            let items = resp["data"].clone();
                            ctx.emit("modelImports", serde_json::Value::String(items.to_string()));
                        }
                        Err(e) => eprintln!("pally: 扫描模型导入失败：{e}"),
                    }
                });
            }
            "modelImportApply" => {
                let Some(id) = args["id"].as_str().map(str::to_string) else {
                    return;
                };
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let done = |ok: bool, error: Option<String>| {
                        let payload = json!({ "ok": ok, "id": id, "error": error });
                        ctx.emit(
                            "modelImportDone",
                            serde_json::Value::String(payload.to_string()),
                        );
                    };
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        done(false, Some("pally CLI 未运行".into()));
                        return;
                    };
                    let body = json!({
                        "schema_version": 1,
                        "idempotency_key": format!("model-import-{id}-{}", now_ms()),
                        "client": "desktop-bridge",
                        "id": id,
                    });
                    match ipc::request(&ep, "POST", "/v1/model/import/apply", Some(&body), true) {
                        Ok(_) => done(true, None),
                        Err(e) => done(false, Some(e)),
                    }
                });
            }
            "decideApproval" => {
                let Some(id) = args["id"].as_str().map(str::to_string) else {
                    return;
                };
                std::thread::spawn(move || match fetch_approval(&id) {
                    Some(item) => {
                        // NSAlert 必须在主线程；取详情已在后台完成。
                        dispatch2::DispatchQueue::main().exec_async(move || {
                            if let Some(mtm) = MainThreadMarker::new() {
                                panels::decide_item(mtm, &item);
                            }
                        });
                    }
                    None => eprintln!("pally: 找不到待审批 {id}（可能已过期或已决定）"),
                });
            }
            "cancelTask" => {
                let Some(task_id) = args["taskId"].as_str().map(str::to_string) else {
                    return;
                };
                std::thread::spawn(move || {
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        return;
                    };
                    let body = json!({
                        "schema_version": 1,
                        "task_id": task_id,
                    });
                    if let Err(e) = ipc::request(&ep, "POST", "/v1/task/cancel", Some(&body), false)
                    {
                        eprintln!("pally: 取消任务失败：{e}");
                    }
                });
            }
            "taskDetail" => {
                let Some(task_id) = args["taskId"].as_str().map(str::to_string) else {
                    return;
                };
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let done = |ok: bool, detail: serde_json::Value, error: Option<String>| {
                        let payload = json!({ "ok": ok, "detail": detail, "error": error });
                        ctx.emit("taskDetail", serde_json::Value::String(payload.to_string()));
                    };
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        done(
                            false,
                            serde_json::Value::Null,
                            Some("pally CLI 未运行".into()),
                        );
                        return;
                    };
                    // 全量任务视图 + 审计事件（两者都按 task id 过滤）。
                    let detail = match (
                        ipc::request(
                            &ep,
                            "GET",
                            &format!("/v1/task/show?id={task_id}"),
                            None,
                            false,
                        ),
                        ipc::request(
                            &ep,
                            "GET",
                            &format!("/v1/audit/list?id={task_id}"),
                            None,
                            false,
                        ),
                    ) {
                        (Ok(mut t), Ok(mut e)) => {
                            json!({ "task": t["data"].take(), "events": e["data"].take() })
                        }
                        (Err(e), _) | (_, Err(e)) => {
                            done(false, serde_json::Value::Null, Some(e));
                            return;
                        }
                    };
                    done(true, detail, None);
                });
            }
            "steerTask" => {
                let Some(task_id) = args["taskId"].as_str().map(str::to_string) else {
                    return;
                };
                std::thread::spawn(move || {
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        return;
                    };
                    let body = json!({
                        "schema_version": 1,
                        "task_id": task_id,
                    });
                    if let Err(e) = ipc::request(&ep, "POST", "/v1/task/steer", Some(&body), false)
                    {
                        eprintln!("pally: 引导任务失败：{e}");
                    }
                });
            }
            // 建议决定（P1.4）：accept → CLI 建任务；dismiss → 忽略。
            // native_only 接口（与 approval/secret 同纪律），壳是原生界面。
            "suggestDecide" => {
                let Some(id) = args["id"].as_str().map(str::to_string) else {
                    return;
                };
                let decision = args["decision"].as_str().unwrap_or("dismiss").to_string();
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let done = |ok: bool, error: Option<String>| {
                        let payload = json!({ "ok": ok, "id": id, "error": error });
                        ctx.emit(
                            "suggestDecided",
                            serde_json::Value::String(payload.to_string()),
                        );
                    };
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        done(false, Some("pally CLI 未运行".into()));
                        return;
                    };
                    let body = json!({
                        "schema_version": 1,
                        "idempotency_key": format!("suggest-{id}-{}", now_ms()),
                        "client": "desktop-bridge",
                        "id": id,
                        "decision": decision,
                    });
                    match ipc::request(&ep, "POST", "/v1/suggest/decide", Some(&body), true) {
                        Ok(_) => done(true, None),
                        Err(e) => done(false, Some(e)),
                    }
                });
            }
            // 联邦信封处置（P2.4）：接受（回执已自动生成，这里只标记已读/
            // 归档）或忽略。收件箱条目本身是只读快照——处置动作只影响
            // UI 展示（存 store 不删数据，与「撤回即删除不存在」口径一致）。
            "fedMarkRead" => {
                let Some(id) = args["id"].as_str().map(str::to_string) else {
                    return;
                };
                std::thread::spawn(move || {
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        return;
                    };
                    let body = json!({
                        "schema_version": 1,
                        "idempotency_key": format!("fed-mark-{id}-{}", now_ms()),
                        "client": "desktop-bridge",
                        "message_id": id,
                    });
                    if let Err(e) = ipc::request(
                        &ep,
                        "POST",
                        "/v1/federation/mark-read",
                        Some(&body),
                        true,
                    ) {
                        eprintln!("pally: 标记联邦信封已读失败：{e}");
                    }
                });
            }
            // 联邦批量共享（P2.4/P3.1）：多接收方，逐接收方逐字段授权判定。
            // 壳只转发意图——授权判定全在 CLI（铁律 1）。
            "fedShare" => {
                let peers: Vec<String> = args["peers"]
                    .as_array()
                    .map(|a| {
                        a.iter()
                            .filter_map(|v| v.as_str().map(str::to_string))
                            .collect()
                    })
                    .unwrap_or_default();
                let fields = args["fields"].as_object().cloned().unwrap_or_default();
                if peers.is_empty() || fields.is_empty() {
                    return;
                }
                std::thread::spawn(move || {
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        return;
                    };
                    let body = json!({
                        "schema_version": 1,
                        "idempotency_key": format!("fed-share-{}", now_ms()),
                        "client": "desktop-bridge",
                        "peers": peers,
                        "fields": fields,
                        "ttl": 600,
                    });
                    if let Err(e) = ipc::request(&ep, "POST", "/v1/federation/share", Some(&body), true)
                    {
                        eprintln!("pally: 联邦共享失败：{e}");
                    }
                });
            }
            _ => {}
        }
    }
}

// ---------- 轮询 ----------

/// CLI 轮询的节奏：有数据 2s；CLI 不在时指数退避到 10s 封顶
/// （`pally serve` 没跑的机器上，轮询从常态开销降为每 10s 一次文件
/// 读取 + 一次失败的 connect）。
const POLL_INTERVAL: std::time::Duration = std::time::Duration::from_secs(2);
const POLL_BACKOFF_MAX: std::time::Duration = std::time::Duration::from_secs(10);

fn spawn_poll(ctx: ComponentContext, stop: Arc<AtomicBool>) {
    std::thread::spawn(move || {
        // 快照与事件探测都是**本线程局内状态**（轮询只有一个线程）：
        // 上次快照字符串 + 探测到的最新 event_id。
        let mut last = String::new();
        let mut last_event_id: Option<String> = None;
        // Endpoint 的发现文件只在 `pally serve` 启停时变化：按 mtime 缓存，
        // 没变就不重读、不解析（省掉每次轮询的 open + JSON parse）。
        let mut ep_cache: Option<(std::time::SystemTime, ipc::Endpoint)> = None;
        let mut backoff: u32 = 0;
        loop {
            if stop.load(Ordering::Relaxed) {
                break;
            }
            match poll_once(&mut ep_cache, &mut last_event_id, &last) {
                PollOutcome::Updated(snap) => {
                    backoff = 0;
                    last = snap.clone();
                    ctx.emit("snapshot", serde_json::Value::String(snap));
                }
                PollOutcome::Unchanged => backoff = 0,
                PollOutcome::Failed => {
                    // CLI 不在：连着失败就退避（2s → 10s），一旦恢复立即回 2s。
                    if backoff == 0 {
                        backoff = 1;
                    }
                }
            }

            // 失败或成功都按当前节奏睡；退避只作用于 CLI 缺席的空转。
            let interval = if backoff == 0 {
                POLL_INTERVAL
            } else {
                POLL_BACKOFF_MAX
            };
            std::thread::sleep(interval);
        }
    });
}

/// 一次轮询的结果：新快照 / 无变化 / CLI 不可达。
enum PollOutcome {
    Updated(String),
    Unchanged,
    Failed,
}

/// 拉一次快照（任务 + 待审批 + 连接器列表）。
///
/// P1.3 连接恢复：先发一个轻量 sync 探测（`sync/events?limit=1`，只取最新
/// 一条的 `event_id`）——没有新事件就 [`PollOutcome::Unchanged`]，四份列表
/// （task/approval/mail/reminders/calendar）不重拉、不重序列化。
/// 静止时每轮的网络开销从 5 个全量请求降到 1 个单行请求。
///
/// `ep_cache`：发现文件（`~/.pally/ipc.json`）按 mtime 缓存——文件没变
/// 就不重读；CLI 重启会写新文件（新 mtime、可能新端口/token），自动失效。
/// `last_event_id`：探测游标（本线程局内；None = 首轮，必拉全量）。
fn poll_once(
    ep_cache: &mut Option<(std::time::SystemTime, ipc::Endpoint)>,
    last_event_id: &mut Option<String>,
    last_snapshot: &str,
) -> PollOutcome {
    let ep = match ep_cache {
        Some((mtime, ep)) if mtime_of_ipc_json() == Some(*mtime) => ep.clone(),
        _ => match ipc::Endpoint::discover() {
            Ok(ep) => {
                if let Some(m) = mtime_of_ipc_json() {
                    *ep_cache = Some((m, ep.clone()));
                }
                ep
            }
            Err(_) => return PollOutcome::Failed,
        },
    };
    let probe = match ipc::request(&ep, "GET", "/v1/sync/events?limit=1", None, false) {
        Ok(v) => v,
        Err(_) => return PollOutcome::Failed,
    };
    let newest = probe["data"]["events"]
        .as_array()
        .and_then(|a| a.last())
        .and_then(|e| e["event_id"].as_str())
        .map(str::to_string);
    if newest.is_some() && newest == *last_event_id {
        return PollOutcome::Unchanged;
    }
    match build_snapshot(&ep) {
        Ok(snap) if snap != last_snapshot => {
            *last_event_id = newest;
            PollOutcome::Updated(snap)
        }
        // 事件变了但列表内容恰好相同（幂等事件）；游标仍要推进。
        Ok(_) => {
            *last_event_id = newest;
            PollOutcome::Unchanged
        }
        Err(_) => PollOutcome::Failed,
    }
}

/// 探测到新事件后重拉全部列表并序列化成快照。
fn build_snapshot(ep: &ipc::Endpoint) -> Result<String, String> {
    // `brief=1`：轮询只要状态与标题，`result` 截为预览（详情走 task.show，
    // 不为每 2s 一次的全量快照拖整段回复文本）。
    let mut tasks = ipc::request(ep, "GET", "/v1/task/list?brief=1", None, false)?;
    let mut approvals = ipc::request(ep, "GET", "/v1/approval/list?id=%25", None, false)?;
    // API 契约：GET /v1/task/list 响应 data = { "tasks": [TaskView...] }。
    // 使用 take() 避免每次轮询都对数组做冗余深拷贝。
    let tasks_data = match tasks["data"]["tasks"].take() {
        serde_json::Value::Array(arr) => serde_json::Value::Array(arr),
        _ => match tasks["data"].take() {
            serde_json::Value::Array(arr) => serde_json::Value::Array(arr),
            _ => serde_json::Value::Array(Vec::new()),
        },
    };
    let approvals_data = match approvals["data"].take() {
        serde_json::Value::Array(arr) => serde_json::Value::Array(arr),
        _ => serde_json::Value::Array(Vec::new()),
    };
    let mail_data = match ipc::request(
        ep,
        "GET",
        "/v1/connector/mail/list?limit=5&unread_only=true",
        None,
        false,
    ) {
        Ok(mut res) => res["data"].take(),
        Err(_) => serde_json::Value::Null,
    };
    let reminders_data = match ipc::request(
        ep,
        "GET",
        "/v1/connector/reminders/list?limit=10",
        None,
        false,
    ) {
        Ok(mut res) => res["data"].take(),
        Err(_) => serde_json::Value::Null,
    };
    let calendar_data = match ipc::request(
        ep,
        "GET",
        "/v1/connector/calendar/list?limit=10",
        None,
        false,
    ) {
        Ok(mut res) => res["data"].take(),
        Err(_) => serde_json::Value::Null,
    };
    let suggestions_data = match ipc::request(ep, "GET", "/v1/suggest/list?limit=20", None, false)
    {
        Ok(mut res) => res["data"].take(),
        Err(_) => serde_json::Value::Null,
    };
    // P2.4：联邦收件箱（跨 Bot 共享的信封，含加密解密后的字段）。
    let fed_inbox_data = match ipc::request(ep, "GET", "/v1/federation/inbox?limit=20", None, false)
    {
        Ok(mut res) => res["data"].take(),
        Err(_) => serde_json::Value::Null,
    };
    // P2.1/P2.5：已登记对端与持续规则（联邦面板用）。
    let fed_peers_data = match ipc::request(ep, "GET", "/v1/federation/peers", None, false) {
        Ok(mut res) => res["data"].take(),
        Err(_) => serde_json::Value::Null,
    };
    Ok(json!({
        "tasks": tasks_data,
        "approvals": approvals_data,
        "suggestions": suggestions_data,
        "federation_inbox": fed_inbox_data,
        "federation_peers": fed_peers_data,
        "mail": mail_data,
        "reminders": reminders_data,
        "calendar": calendar_data,
    })
    .to_string())
}

fn mtime_of_ipc_json() -> Option<std::time::SystemTime> {
    let home = std::env::var_os("HOME")?;
    let path = std::path::PathBuf::from(home)
        .join(".pally")
        .join("ipc.json");
    std::fs::metadata(&path).and_then(|m| m.modified()).ok()
}

fn fetch_approval(id: &str) -> Option<serde_json::Value> {
    let ep = ipc::Endpoint::discover().ok()?;
    let resp = ipc::request(&ep, "GET", "/v1/approval/list?id=%25", None, false).ok()?;
    resp["data"]
        .as_array()?
        .iter()
        .find(|a| a["id"].as_str() == Some(id))
        .cloned()
}

fn now_ms() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}
