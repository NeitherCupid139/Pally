//! 宿主桥组件（P0.9 联调）—— TSX 模块与 `pally` CLI 之间唯一的通道。
//!
//! - **宿主 → 模块**：后台线程每 2s 轮询 IPC（`task.list` + `approval.list`），
//!   首帧 `emit("snapshot", JSON 字符串)` 全量下发；之后只把变化的段经
//!   `emit("snapshotDelta", …)` 增量下发，无变化但探测成功时发 `emit("heartbeat", …)`。
//! - **模块 → 宿主**：`ref.command(...)`（主线程到达）：
//!   - `chatSend {prompt, botId}` → 后台 `POST /v1/chat/send/stream`，真实 SSE
//!     帧经 `emit("chat.stream.frame", …)` 回模块；A2UI renderer event 只转发到 CLI。
//!   - `createTask {prompt, botId, mode}` → 后台 `POST /v1/task/chat`；
//!   - `decideApproval {id, approved, secondFactor?}` → 后台 `POST /v1/approval/decide`
//!     （2026-11-11：确认由应用内 Kit 审批弹窗采集，宿主只转发意图；
//!     结果经 `emit("approvalDecision", …)` 回模块）。
//!
//! 桥只转发数据与意图；风险判定、参数哈希、状态转移都在 CLI。
//! CLI 未运行时轮询静默失败，模块保持 mock 演示。

use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;

use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::{MainThreadMarker, MainThreadOnly};
use nsh_platform_macos::objc2_app_kit::{NSModalResponseOK, NSOpenPanel, NSSavePanel, NSView};
use nsh_platform_macos::objc2_foundation::{NSPoint, NSRect, NSSize, NSString, NSURL};
use nsh_platform_macos::{ComponentContext, NativeComponent};
use serde_json::json;

use crate::{ipc, preview};

const COMPONENT_NAME: &str = "PallyBridge";

/// 把桥组件注册进组件集（必须在 `load` 之前：只对之后创建的元素生效）。
///
/// 桥是数据通道、不是可画组件：**不经** `registry.rs`（名字不进能力探针名单，
/// 模块不按名字分流到它）。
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
            // Craft（ADR-0037 D4）：craft 应用期间**不建桥**——不轮询、不投递任何
            // CLI 快照、不接受任何命令。craft 应用只有受限桥 `PallyCraft`
            // （`craft.rs`：开外链 / 预览产物 / 退回主界面）。
            if crate::craft::is_open() {
                return Box::new(InertBridge { view, _ctx: ctx });
            }
            let stop = Arc::new(AtomicBool::new(false));
            let login_gen = Arc::new(AtomicU64::new(0));
            let login_url = Arc::new(std::sync::Mutex::new(None::<String>));
            spawn_poll(ctx.clone(), Arc::clone(&stop));
            spawn_terminal_push(ctx.clone(), Arc::clone(&stop));
            spawn_collaboration_poll(ctx.clone(), Arc::clone(&stop));
            spawn_browser_poll(ctx.clone(), Arc::clone(&stop));
            spawn_location_poll(Arc::clone(&stop));
            Box::new(PallyBridge {
                ctx,
                view,
                stop,
                login_gen,
                login_url,
            })
        }),
    );
}

/// craft 应用里挂 `PallyBridge` 时拿到的空组件：有视图、什么都不做。
///
/// 为什么不是「少投递一些」：只要桥在，craft 应用就能读到 CLI 的任务 / 审批 /
/// 邮件 / 健康快照——那不是一个模型现写的界面该看到的东西。数据默认不给，
/// 要给就得先在 ADR 里定下一条受限读端点。
struct InertBridge {
    view: Retained<NSView>,
    _ctx: ComponentContext,
}

impl NativeComponent for InertBridge {
    fn view(&self) -> Retained<NSView> {
        self.view.clone()
    }

    fn set_prop(&mut self, _name: &str, _value: Option<&serde_json::Value>) {}

    fn command(&mut self, name: &str, _args: &serde_json::Value) {
        eprintln!("[bridge] craft 应用期间的命令被忽略：{name}（用 `PallyCraft` 的受限命令）");
    }
}

pub struct PallyBridge {
    ctx: ComponentContext,
    view: Retained<NSView>,
    /// 组件卸载（Drop）时让轮询线程退出。
    stop: Arc<AtomicBool>,
    /// 登录轮次：`accountLogin` 每次 +1，旧的在途线程看到代数不一致就退出。
    login_gen: Arc<AtomicU64>,
    /// 本次登录的验证地址（页面被关掉后「重新打开浏览器」用）。
    login_url: Arc<std::sync::Mutex<Option<String>>>,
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
            "collaboration.groups.list"
            | "collaboration.groups.create"
            | "collaboration.groups.get"
            | "collaboration.groups.messages.list"
            | "collaboration.groups.messages.send"
            | "collaboration.assignments.list"
            | "collaboration.assignments.create"
            | "collaboration.assignments.accept"
            | "collaboration.assignments.decline"
            | "collaboration.assignments.cancel"
            | "collaboration.assignments.delegate"
            | "collaboration.context.preview"
            | "collaboration.events.list" => {
                let method = name.to_string();
                let args = args.clone();
                let ctx = self.ctx.clone();
                std::thread::spawn(move || collaboration_request(ctx, &method, &args));
            }
            "connectorConnect" | "connectorDisconnect" => {
                let path = if name == "connectorConnect" {
                    "/v1/connector/connect"
                } else {
                    "/v1/connector/disconnect"
                };
                let action = if name == "connectorConnect" {
                    "connect"
                } else {
                    "disconnect"
                };
                let Some(id) = args["id"].as_str().map(str::to_string) else {
                    return;
                };
                if id == "health" {
                    // HealthKit 仅 iOS（macOS 无此框架）：这里没有数据源，不做也不报错。
                    return;
                }
                if id == "location" {
                    // 位置（ADR-0043）：开关由本壳持有（系统授权在壳里过），CLI
                    // 不知道；开关态随快照 connectors 段回给模块（`inject_connector`）。
                    let connect = name == "connectorConnect";
                    let ctx = self.ctx.clone();
                    std::thread::spawn(move || {
                        // 打开时要等系统授权答复（最多 30s），所以不占主线程。
                        let granted = if connect {
                            crate::location::set_enabled(true)
                        } else {
                            crate::location::set_enabled(false)
                        };
                        let mut payload = json!({
                            "ok": granted,
                            "id": "location",
                            "action": if connect { "connect" } else { "disconnect" },
                            "data": { "connected": granted && connect },
                        });
                        if !granted {
                            payload["error"] =
                                json!("定位授权未通过（系统里拒绝了，或这台机器关掉了定位服务）");
                        }
                        ctx.emit(
                            "connectorResult",
                            serde_json::Value::String(payload.to_string()),
                        );
                    });
                    return;
                }
                let body = args.clone();
                let auth = args["auth"].as_str().unwrap_or("").to_string();
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let mut payload = json!({
                        "ok": false,
                        "id": id,
                        "action": action,
                        "error": null,
                    });
                    let ep = match ipc::Endpoint::discover() {
                        Ok(ep) => ep,
                        Err(e) => {
                            payload["error"] = json!(e);
                            ctx.emit(
                                "connectorResult",
                                serde_json::Value::String(payload.to_string()),
                            );
                            return;
                        }
                    };
                    if auth != "oauth-browser" {
                        match ipc::request(&ep, "POST", path, Some(&body), false) {
                            Ok(v) => {
                                payload["ok"] = json!(true);
                                payload["data"] = v["data"].clone();
                            }
                            Err(e) => payload["error"] = json!(e),
                        }
                        ctx.emit(
                            "connectorResult",
                            serde_json::Value::String(payload.to_string()),
                        );
                        return;
                    }
                    // 浏览器授权：CLI 立刻返回地址并自己打开浏览器，宿主只轮询
                    // 连接器状态等回调落地（用户可能要在页面上停留很久，不能用
                    // 一次 IPC 请求把它等住——IPC 读超时只有 10s）。
                    let started = ipc::request(&ep, "POST", path, Some(&body), false);
                    match started {
                        Ok(v) => {
                            payload["ok"] = json!(true);
                            payload["data"] = v["data"].clone();
                        }
                        Err(e) => {
                            payload["error"] = json!(e);
                            ctx.emit(
                                "connectorResult",
                                serde_json::Value::String(payload.to_string()),
                            );
                            return;
                        }
                    }
                    ctx.emit(
                        "connectorResult",
                        serde_json::Value::String(payload.to_string()),
                    );
                    // 等回调（CLI 侧上限 300s）：每 2s 查一次连接器状态。
                    for _ in 0..150 {
                        std::thread::sleep(std::time::Duration::from_secs(2));
                        let Ok(list) = ipc::request(&ep, "GET", "/v1/connectors", None, false)
                        else {
                            continue;
                        };
                        let connected = list["data"]["connectors"]
                            .as_array()
                            .and_then(|arr| {
                                arr.iter()
                                    .find(|c| c["id"].as_str() == Some(id.as_str()))
                                    .and_then(|c| c["connected"].as_bool())
                            })
                            .unwrap_or(false);
                        if connected {
                            payload["ok"] = json!(true);
                            payload["data"] = json!({ "pending": false, "connected": true });
                            ctx.emit(
                                "connectorResult",
                                serde_json::Value::String(payload.to_string()),
                            );
                            return;
                        }
                    }
                    payload["error"] = json!("授权超时（未在浏览器里完成授权）");
                    ctx.emit(
                        "connectorResult",
                        serde_json::Value::String(payload.to_string()),
                    );
                });
            }
            "createTask" => {
                let Some(chat_args) = ChatSendArgs::parse(args) else {
                    return;
                };
                let mode = args["mode"].as_str().unwrap_or("queue").to_string();
                let idempotency_key = chat_args.idempotency_key(&mode);
                // 无 bot 时 task.chat 的摘要名落 prompt 原文（与 chat.send 的
                // 「交 CLI 起名」语义不同）。
                let title = Some(match &chat_args.bot_id {
                    Some(bid) if mode == "steer" => {
                        format!("bot:{bid}:[steer]:{}", chat_args.prompt)
                    }
                    Some(bid) => format!("bot:{bid}:{}", chat_args.prompt),
                    None => chat_args.prompt.clone(),
                });
                // 阻塞 IPC 不进主线程。
                std::thread::spawn(move || {
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        eprintln!("pally: CLI 未运行（先 `pally serve`），消息未发送");
                        return;
                    };
                    // `task.chat`：CLI 自己判定并入当前任务还是开新任务，
                    // 并给新任务起摘要名。壳不做业务判定（铁律 1）。
                    let mut body = chat_args.chat_body(title.as_ref(), &idempotency_key);
                    body["mode"] = json!(mode);
                    if let Err(e) = ipc::request(&ep, "POST", "/v1/task/chat", Some(&body), false) {
                        eprintln!("pally: 发消息失败：{e}");
                    }
                });
            }
            "chatSend" => {
                let Some(chat_args) = ChatSendArgs::parse(args) else {
                    return;
                };
                let idempotency_key = chat_args.idempotency_key("");
                let bot_id = chat_args
                    .bot_id
                    .clone()
                    .unwrap_or_else(|| "default".to_string());
                let prompt_for_err = chat_args.prompt.clone();
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let ep = match ipc::Endpoint::discover() {
                        Ok(ep) => ep,
                        Err(e) => {
                            eprintln!("pally: CLI 未运行（先 `pally serve`），消息未发送：{e}");
                            ctx.emit(
                                "chatSendError",
                                serde_json::Value::String(
                                    json!({
                                        "botId": bot_id,
                                        "prompt": prompt_for_err,
                                        "error": format!("CLI 未运行：{e}"),
                                    })
                                    .to_string(),
                                ),
                            );
                            return;
                        }
                    };
                    let body = chat_args.chat_body(chat_args.title().as_ref(), &idempotency_key);
                    match ipc::request_with_timeout(
                        &ep,
                        "POST",
                        "/v1/chat/send",
                        Some(&body),
                        false,
                        std::time::Duration::from_secs(20),
                    ) {
                        Ok(resp) => {
                            let messages = resp["data"]["reply"].clone();
                            // user_seq（v4 加法）随事件回模块：壳据此回填刚发出的
                            // 用户消息的 feedSeq（编辑重发的 CLI 锚点）；附带 botId 确保
                            // 超时返回空 reply 时前端仍能准确回填锚点。
                            let user_seq = resp["data"]["user_seq"].clone();
                            ctx.emit(
                                "chatMessages",
                                serde_json::Value::String(
                                    json!({
                                        "botId": bot_id,
                                        "messages": messages,
                                        "userSeq": user_seq,
                                    })
                                    .to_string(),
                                ),
                            );
                        }
                        Err(e) => {
                            eprintln!("pally: 发消息失败：{e}");
                            ctx.emit(
                                "chatSendError",
                                serde_json::Value::String(
                                    json!({
                                        "botId": bot_id,
                                        "prompt": prompt_for_err,
                                        "error": e,
                                    })
                                    .to_string(),
                                ),
                            );
                        }
                    }
                });
            }
            "a2ui.renderer.event" => {
                let (path, body) = match ipc::build_a2ui_renderer_event(args) {
                    Ok(request) => request,
                    Err(error) => {
                        eprintln!("pally: 忽略无效 A2UI renderer event：{error}");
                        return;
                    }
                };
                let ctx = self.ctx.clone();
                let stop = Arc::clone(&self.stop);
                std::thread::spawn(move || {
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        eprintln!("pally: CLI 未运行，A2UI renderer event 未转发");
                        return;
                    };
                    match ipc::request_with_timeout(
                        &ep,
                        "POST",
                        &path,
                        Some(&body),
                        false,
                        std::time::Duration::from_secs(20),
                    ) {
                        Ok(response) => {
                            let stream = response["data"]["stream"].clone();
                            if stream.is_null() {
                                return;
                            }
                            let receipt = match ipc::ChatStreamStartReceipt::parse(&stream) {
                                Ok(receipt) => receipt,
                                Err(error) => {
                                    eprintln!("pally: CLI 返回无效 A2UI stream receipt：{error}");
                                    return;
                                }
                            };
                            if receipt.task_id != body["taskId"].as_str().unwrap_or("") {
                                eprintln!("pally: 忽略不匹配 A2UI stream receipt");
                                return;
                            }
                            emit_chat_stream_started(&ctx, &stream);
                            if let Err(error) = read_chat_stream(&ctx, &stop, &ep, &receipt) {
                                eprintln!("pally: A2UI stream 消费失败：{error}");
                            }
                        }
                        Err(error) => eprintln!("pally: A2UI renderer event 转发失败：{error}"),
                    }
                });
            }
            "clearSession" => {
                let Some(task_id) = args["taskId"].as_str().map(str::to_string) else {
                    return;
                };
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let mut payload = json!({ "ok": false, "id": task_id, "error": null });
                    match ipc::Endpoint::discover() {
                        Ok(ep) => {
                            let body = json!({ "schema_version": 2, "task_id": task_id });
                            match ipc::request(
                                &ep,
                                "POST",
                                "/v1/task/session/clear",
                                Some(&body),
                                false,
                            ) {
                                Ok(v) => {
                                    payload["ok"] = json!(true);
                                    payload["cleared"] = v["data"]["cleared"].clone();
                                }
                                Err(e) => payload["error"] = json!(e),
                            }
                        }
                        Err(e) => payload["error"] = json!(e),
                    }
                    ctx.emit(
                        "sessionCleared",
                        serde_json::Value::String(payload.to_string()),
                    );
                });
            }
            "resumeTask" => {
                let Some(task_id) = args["taskId"].as_str().map(str::to_string) else {
                    return;
                };
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let mut payload = json!({ "ok": false, "id": task_id, "error": null });
                    match ipc::Endpoint::discover() {
                        Ok(ep) => {
                            let body = json!({ "schema_version": 2, "task_id": task_id });
                            match ipc::request(&ep, "POST", "/v1/task/resume", Some(&body), false) {
                                Ok(_) => payload["ok"] = json!(true),
                                Err(e) => payload["error"] = json!(e),
                            }
                        }
                        Err(e) => payload["error"] = json!(e),
                    }
                    ctx.emit(
                        "taskResumeResult",
                        serde_json::Value::String(payload.to_string()),
                    );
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
            "modelProfiles" => {
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        eprintln!("pally: CLI 未运行，无法读取模型列表");
                        return;
                    };
                    match ipc::request(&ep, "GET", "/v1/model/profiles", None, true) {
                        Ok(resp) => {
                            let items = resp["data"].clone();
                            ctx.emit(
                                "modelProfiles",
                                serde_json::Value::String(items.to_string()),
                            );
                        }
                        Err(e) => eprintln!("pally: 读取模型列表失败：{e}"),
                    }
                });
            }
            // 按天用量（灵动岛热力图）：模块按需拉取（不进 2s 快照），回带
            // botId 供模块核对归属（切助理不串台）。query 值只可能是 uid 与数字。
            "usageDaily" => {
                let bot_id = args["botId"].as_str().unwrap_or("").to_string();
                let days = args["days"].as_u64().unwrap_or(105).clamp(1, 3650);
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let done =
                        |ok: bool, bot_id: &str, data: serde_json::Value, error: Option<String>| {
                            let payload =
                                json!({ "ok": ok, "botId": bot_id, "data": data, "error": error });
                            ctx.emit("usageDaily", serde_json::Value::String(payload.to_string()));
                        };
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        done(
                            false,
                            &bot_id,
                            serde_json::Value::Null,
                            Some("pally CLI 未运行".into()),
                        );
                        return;
                    };
                    let mut path = format!("/v1/usage/daily?days={days}");
                    if !bot_id.is_empty() {
                        path.push_str(&format!(
                            "&bot={}",
                            bot_id
                                .bytes()
                                .map(|b| {
                                    if b.is_ascii_alphanumeric()
                                        || b == b'-'
                                        || b == b'_'
                                        || b == b'.'
                                    {
                                        char::from(b).to_string()
                                    } else {
                                        format!("%{b:02X}")
                                    }
                                })
                                .collect::<String>()
                        ));
                    }
                    match ipc::request(&ep, "GET", &path, None, false) {
                        Ok(resp) => done(true, &bot_id, resp["data"].clone(), None),
                        Err(e) => done(false, &bot_id, serde_json::Value::Null, Some(e)),
                    }
                });
            }
            // 助理 Soul（P1.26）：读（GET /v1/soul）与写（POST /v1/soul/set）。
            // 编辑器先 get 拿最新全文（模型的 soul_note 追加只落在 CLI 侧），
            // 保存走 set；结果统一 emit `soulResult`（带 botId 供模块核对归属）。
            "soulGet" | "soulSet" => {
                let is_set = name == "soulSet";
                let bot_id = args["botId"].as_str().unwrap_or("").to_string();
                let content = args["content"].as_str().unwrap_or("").to_string();
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let done = |ok: bool,
                                bot_id: &str,
                                content: serde_json::Value,
                                error: Option<String>| {
                        let payload = json!({
                            "ok": ok, "botId": bot_id, "content": content, "error": error
                        });
                        ctx.emit("soulResult", serde_json::Value::String(payload.to_string()));
                    };
                    if bot_id.is_empty() {
                        done(
                            false,
                            &bot_id,
                            serde_json::Value::Null,
                            Some("缺少 botId".into()),
                        );
                        return;
                    }
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        done(
                            false,
                            &bot_id,
                            serde_json::Value::Null,
                            Some("pally CLI 未运行".into()),
                        );
                        return;
                    };
                    let encoded = percent_encode(&bot_id);
                    if is_set {
                        let body = json!({ "bot": bot_id, "content": content });
                        match ipc::request(&ep, "POST", "/v1/soul/set", Some(&body), false) {
                            Ok(_) => done(true, &bot_id, serde_json::Value::Null, None),
                            Err(e) => done(false, &bot_id, serde_json::Value::Null, Some(e)),
                        }
                    } else {
                        match ipc::request(
                            &ep,
                            "GET",
                            &format!("/v1/soul?bot={encoded}"),
                            None,
                            false,
                        ) {
                            Ok(resp) => done(true, &bot_id, resp["data"]["content"].clone(), None),
                            Err(e) => done(false, &bot_id, serde_json::Value::Null, Some(e)),
                        }
                    }
                });
            }
            // 浏览器画中画（ADR-0027）：模块发「此刻想要哪几个会话」的全量意图
            // （面板开着且停在本机页 = 空 = 全收起），宿主 diff 现开浮窗逐个建/关。
            // 命令在主线程到达：pip::sync 直接在主线程建窗（AppKit 纪律）。
            "browserPip" => {
                let mut want: Vec<(String, String)> = Vec::new();
                if let Some(rows) = args["sessions"].as_array() {
                    for row in rows {
                        let Some(name) = row["name"].as_str().map(str::to_string) else {
                            continue;
                        };
                        let label = row["label"].as_str().unwrap_or("").to_string();
                        want.push((name, label));
                    }
                }
                crate::pip::sync(want, self.ctx.clone());
            }
            "modelImportApply" => {
                let Some(id) = args["id"].as_str().map(str::to_string) else {
                    return;
                };
                // 缺省 true（切全局默认，引导流程原行为）；助理卡片传 false 只建档。
                let set_default = args["setDefault"].as_bool().unwrap_or(true);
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
                        "schema_version": 2,
                        "idempotency_key": format!("model-import-{id}-{set_default}-{}", now_ms()),
                        "client": "desktop-bridge",
                        "id": id,
                        "set_default": set_default,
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
                let approved = args["approved"].as_bool().unwrap_or(false);
                let second_factor = args["secondFactor"]
                    .as_str()
                    .map(str::to_string)
                    .filter(|v| !v.is_empty());
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let done = |ok: bool, error: Option<String>| {
                        let payload = json!({
                            "ok": ok,
                            "id": id,
                            "approved": approved,
                            "error": error,
                        });
                        ctx.emit(
                            "approvalDecision",
                            serde_json::Value::String(payload.to_string()),
                        );
                    };
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        done(false, Some("pally CLI 未运行".into()));
                        return;
                    };
                    let mut body = json!({
                        "schema_version": 2,
                        "idempotency_key": format!(
                            "decide-{id}-{}",
                            if approved { "approve" } else { "deny" }
                        ),
                        "client": "desktop-module",
                        "approval_id": id,
                        "approved": approved,
                    });
                    if approved {
                        if let Some(sf) = second_factor {
                            body["second_factor"] = json!(sf);
                        }
                    } else {
                        body["reason"] = json!("用户在应用内审批弹窗拒绝");
                    }
                    match ipc::request(&ep, "POST", "/v1/approval/decide", Some(&body), true) {
                        Ok(_) => done(true, None),
                        Err(e) => done(false, Some(e)),
                    }
                });
            }
            "askAnswer" => {
                // ask_user 的应答回流（Pally Kit，ADR-0047）：selector 带
                // values，input 带 text；问题已消失时端点回 answered:false。
                let Some(request_id) = args["requestId"].as_str().map(str::to_string) else {
                    return;
                };
                let values = args["values"].as_array().map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_str().map(str::to_string))
                        .collect::<Vec<_>>()
                });
                let text = args["text"]
                    .as_str()
                    .map(str::to_string)
                    .filter(|v| !v.is_empty());
                std::thread::spawn(move || {
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        return;
                    };
                    let mut body = json!({ "request_id": request_id });
                    if let Some(values) = values {
                        body["values"] = json!(values);
                    }
                    if let Some(text) = text {
                        body["text"] = json!(text);
                    }
                    if let Err(e) = ipc::request(&ep, "POST", "/v1/ask/answer", Some(&body), true) {
                        eprintln!("pally: ask_user 应答失败：{e}");
                    }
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
                        "schema_version": 2,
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
                        "schema_version": 2,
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
                        "schema_version": 2,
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
                        "schema_version": 2,
                        "idempotency_key": format!("fed-mark-{id}-{}", now_ms()),
                        "client": "desktop-bridge",
                        "message_id": id,
                    });
                    if let Err(e) =
                        ipc::request(&ep, "POST", "/v1/federation/mark-read", Some(&body), true)
                    {
                        eprintln!("pally: 标记联邦信封已读失败：{e}");
                    }
                });
            }
            // 联邦批量共享（P2.4/P3.1）：多接收方，逐接收方逐字段授权判定。
            // 壳只转发意图——授权判定全在 CLI（铁律 1）。结果（含被跳过的
            // 字段）emit 回模块，预览卡如实展示「实际发出了什么」。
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
                let ttl = args["ttl"].as_i64().unwrap_or(600);
                if peers.is_empty() || fields.is_empty() {
                    return;
                }
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let done = |ok: bool, data: serde_json::Value, error: Option<String>| {
                        let payload = json!({ "ok": ok, "error": error, "results": data["results"], "delivered": data["delivered"] });
                        ctx.emit(
                            "fedShareResult",
                            serde_json::Value::String(payload.to_string()),
                        );
                    };
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        done(
                            false,
                            serde_json::Value::Null,
                            Some("pally CLI 未运行".into()),
                        );
                        return;
                    };
                    let body = json!({
                        "schema_version": 2,
                        "idempotency_key": format!("fed-share-{}", now_ms()),
                        "client": "desktop-bridge",
                        "peers": peers,
                        "fields": fields,
                        "ttl": ttl,
                    });
                    match ipc::request(&ep, "POST", "/v1/federation/share", Some(&body), true) {
                        Ok(mut resp) => done(true, resp["data"].take(), None),
                        Err(e) => done(false, serde_json::Value::Null, Some(e)),
                    }
                });
            }
            // 账户登录：CLI 建本机回环监听并返回 provider 授权页地址；宿主打开
            // 浏览器、等回调（模块不接触 token，也不具备 openUrl 能力）。
            "accountLogin" => {
                let provider = args["provider"].as_str().unwrap_or("github").to_string();
                let ctx = self.ctx.clone();
                let gen = self.login_gen.fetch_add(1, Ordering::Relaxed) + 1;
                let login_gen = Arc::clone(&self.login_gen);
                let login_url = Arc::clone(&self.login_url);
                std::thread::spawn(move || {
                    // Ok(true) = 已登录；Ok(false) = 被取消（静默退出）；Err = 失败。
                    let result = (|| -> Result<bool, String> {
                        let ep = ipc::Endpoint::discover()?;
                        let body = json!({ "provider": provider });
                        let resp = ipc::request(
                            &ep,
                            "POST",
                            "/v1/account/login/start",
                            Some(&body),
                            true,
                        )?;
                        let url = resp["data"]["url"]
                            .as_str()
                            .ok_or("登录响应缺少授权地址")?
                            .to_string();
                        let expires = 300;
                        if let Ok(mut slot) = login_url.lock() {
                            *slot = Some(url.clone());
                        }
                        let opened = std::process::Command::new("open")
                            .arg(&url)
                            .status()
                            .map(|s| s.success())
                            .unwrap_or(false);
                        ctx.emit(
                            "accountResult",
                            serde_json::Value::String(
                                json!({
                                    "ok": true,
                                    "pending": true,
                                    "verification_uri": url,
                                    "expires_in": expires,
                                    "browser_opened": opened,
                                    "error": null,
                                })
                                .to_string(),
                            ),
                        );
                        for _ in 0..expires / 2 {
                            std::thread::sleep(std::time::Duration::from_secs(2));
                            if login_gen.load(Ordering::Relaxed) != gen {
                                return Ok(false);
                            }
                            let s = ipc::request(&ep, "GET", "/v1/account/session", None, false)?;
                            if s["data"]["authenticated"].as_bool() == Some(true) {
                                return Ok(true);
                            }
                        }
                        Err("登录超时（未完成授权，请重试）".to_string())
                    })();
                    let payload = match result {
                        Ok(true) => json!({ "ok": true, "pending": false, "error": null }),
                        Ok(false) => return, // 取消由 `accountLoginCancel` 上报
                        Err(e) => json!({ "ok": false, "pending": false, "error": e }),
                    };
                    ctx.emit(
                        "accountResult",
                        serde_json::Value::String(payload.to_string()),
                    );
                    if let Ok(ep) = ipc::Endpoint::discover() {
                        if let Ok(snap) = build_snapshot(&ep) {
                            ctx.emit("snapshot", serde_json::Value::String(snap));
                        }
                    }
                });
            }
            // 重新打开登录页：浏览器被关掉 / 没弹出来时，用同一地址再开一次。
            "accountReopenLogin" => {
                let Some(url) = self.login_url.lock().ok().and_then(|g| g.clone()) else {
                    return;
                };
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let ok = std::process::Command::new("open")
                        .arg(&url)
                        .status()
                        .map(|s| s.success())
                        .unwrap_or(false);
                    if !ok {
                        let payload = json!({
                            "ok": false,
                            "pending": true,
                            "error": format!("无法打开浏览器，请手动访问 {url}"),
                        });
                        ctx.emit(
                            "accountResult",
                            serde_json::Value::String(payload.to_string()),
                        );
                    }
                });
            }
            // 取消在途登录：让轮询线程退出，并让 CLI 关掉本机回环监听。
            // （浏览器里没完成的授权会自然过期。）
            "accountLoginCancel" => {
                self.login_gen.fetch_add(1, Ordering::Relaxed);
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let result = ipc::Endpoint::discover().and_then(|ep| {
                        ipc::request(&ep, "POST", "/v1/account/login/cancel", None, true)
                            .map(|_| ())
                    });
                    let payload = match result {
                        Ok(()) => {
                            json!({ "ok": true, "pending": false, "cancelled": true, "error": null })
                        }
                        Err(e) => json!({ "ok": false, "pending": false, "error": e }),
                    };
                    ctx.emit(
                        "accountResult",
                        serde_json::Value::String(payload.to_string()),
                    );
                });
            }
            "accountLogout" => {
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let result = match ipc::Endpoint::discover() {
                        Ok(ep) => {
                            ipc::request(&ep, "POST", "/v1/account/logout", None, true).map(|_| ())
                        }
                        Err(e) => Err(e),
                    };
                    let payload = match result {
                        Ok(()) => json!({ "ok": true, "error": null }),
                        Err(e) => json!({ "ok": false, "error": e }),
                    };
                    ctx.emit(
                        "accountResult",
                        serde_json::Value::String(payload.to_string()),
                    );
                    if let Ok(ep) = ipc::Endpoint::discover() {
                        if let Ok(snap) = build_snapshot(&ep) {
                            ctx.emit("snapshot", serde_json::Value::String(snap));
                        }
                    }
                });
            }
            // 任务产物预览：模块只表达「请宿主预览这个文件 / 这个本机 dev
            // server」，判定与开窗都在宿主（`preview.rs`：文件四道闸；URL 只
            // 放行回环 http + 同 origin 导航）。失败**只记日志**：模块既拿不到
            // webview 能力，也不需要一条错误气泡（它本来就只发了一次意图）。
            "previewArtifact" => {
                // `path` 与 `url` 二选一：两个都给（谁优先说不清）或都不给，
                // 都算坏意图，直接丢弃。
                match (args["path"].as_str(), args["url"].as_str()) {
                    (Some(path), None) => {
                        let path = path.to_string();
                        // 校验要读 CLI（work_dir）与文件系统，不能在主线程跑；
                        // 窗口创建由 `preview::open` 自己派发回主线程。
                        std::thread::spawn(move || {
                            if let Err(e) = preview::open(&path) {
                                eprintln!("[preview] 拒绝预览 {path}：{e}");
                            }
                        });
                    }
                    (None, Some(url)) => {
                        let url = url.to_string();
                        // 校验是纯函数，但开窗仍是主线程动作；保持与文件模式
                        // 同一姿势（后台线程进、主线程开窗）。
                        std::thread::spawn(move || {
                            if let Err(e) = preview::open_url(&url) {
                                eprintln!("[preview] 拒绝预览 {url}：{e}");
                            }
                        });
                    }
                    _ => eprintln!("[preview] previewArtifact 必须且只能给出 path 或 url"),
                }
            }
            // 外链：模块只发意图，scheme 白名单与打开动作都在宿主（`external.rs`）。
            // 模块没有 `openUrl` 能力，也不接触 `NSWorkspace`。
            "openExternal" => {
                let Some(url) = args["url"].as_str().map(str::to_string) else {
                    return;
                };
                std::thread::spawn(move || {
                    if let Err(e) = crate::external::open(&url) {
                        eprintln!("[openExternal] 拒绝打开 {url}：{e}");
                    }
                });
            }
            "openDevicePairing" => {
                if let Some(mtm) = MainThreadMarker::new() {
                    crate::panels::run_device_pair_flow(mtm);
                }
            }
            // 设置页 MCP / 技能配置：把 op 映射到 v1 端点，结果经 settingsResult 回模块。
            // 与 modelProfiles 同纪律：命令在主线程到达，IPC 在后台线程做，回主线程 emit。
            "settingsApi" => {
                let Some(request_id) = args["requestId"].as_str().map(str::to_string) else {
                    return;
                };
                let Some(op) = args["op"].as_str().map(str::to_string) else {
                    return;
                };
                let body = args.get("body").cloned().unwrap_or(serde_json::Value::Null);
                let ctx = self.ctx.clone();
                if op == "agent.workspace.pick" {
                    let bot = body["bot"]
                        .as_str()
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .unwrap_or("default")
                        .to_string();
                    let current_dir = body["current_dir"]
                        .as_str()
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .map(str::to_string);
                    dispatch2::DispatchQueue::main().exec_async(move || {
                        let picked = MainThreadMarker::new().and_then(|mtm| {
                            pick_workspace_folder(mtm, current_dir.as_deref())
                        });
                        let Some(path) = picked else {
                            let payload = json!({
                                "ok": true,
                                "requestId": request_id,
                                "data": { "cancelled": true },
                            });
                            ctx.emit(
                                "settingsResult",
                                serde_json::Value::String(payload.to_string()),
                            );
                            return;
                        };
                        std::thread::spawn(move || {
                            let payload = match ipc::Endpoint::discover() {
                                Ok(ep) => {
                                    let req_body = json!({ "bot": bot, "work_dir": path });
                                    match ipc::request(
                                        &ep,
                                        "POST",
                                        "/v1/agent/workspace",
                                        Some(&req_body),
                                        true,
                                    ) {
                                        Ok(resp) => {
                                            json!({ "ok": true, "requestId": request_id, "data": resp["data"].clone() })
                                        }
                                        Err(e) => {
                                            json!({ "ok": false, "requestId": request_id, "error": e })
                                        }
                                    }
                                }
                                Err(e) => {
                                    json!({ "ok": false, "requestId": request_id, "error": e })
                                }
                            };
                            dispatch2::DispatchQueue::main().exec_async(move || {
                                ctx.emit(
                                    "settingsResult",
                                    serde_json::Value::String(payload.to_string()),
                                );
                            });
                        });
                    });
                    return;
                }
                let (method, path): (&str, String) = match op.as_str() {
                    // 审批模式（灵动岛「操作确认」）：CLI 校验 + 落 config.toml；
                    // 真正放行仍由 Policy Engine 按风险判定。
                    "policy.status" => ("GET", "/v1/policy/mode".into()),
                    "policy.mode" => ("POST", "/v1/policy/mode".into()),
                    "billing.status" => ("GET", "/v1/billing/status".into()),
                    "billing.status.refresh" => ("GET", "/v1/billing/status?refresh=true".into()),
                    "usage.summary" => ("GET", "/v1/usage?days=30".into()),
                    // 设置页「通知」分节：真实值在 CLI 的 `[proactive]`，改成后免重启生效。
                    "notifications.settings" => ("GET", "/v1/notifications/settings".into()),
                    "notifications.settings.save" => ("POST", "/v1/notifications/settings".into()),
                    "schedules.list" => ("GET", "/v1/schedules".into()),
                    "schedules.save" => ("POST", "/v1/schedules/save".into()),
                    "schedules.delete" => ("POST", "/v1/schedules/delete".into()),
                    "schedules.toggle" => ("POST", "/v1/schedules/toggle".into()),
                    "mcp.list" => ("GET", "/v1/mcp/servers".into()),
                    "mcp.save" => ("POST", "/v1/mcp/server/save".into()),
                    "mcp.remove" => ("POST", "/v1/mcp/server/remove".into()),
                    "mcp.test" => ("POST", "/v1/mcp/test".into()),
                    // 浏览器（agent-browser）启用块：装没装 + 版本。
                    "browser.status" => ("GET", "/v1/browser/status".into()),
                    // 桌面（agent-desktop）启用块：装没装 + 版本 + 两个 macOS 权限。
                    "desktop.status" => ("GET", "/v1/desktop/status".into()),
                    "skills.list" => ("GET", "/v1/skills".into()),
                    "skills.save" => ("POST", "/v1/skills/save".into()),
                    "skills.remove" => ("POST", "/v1/skills/remove".into()),
                    "skills.toggle" => ("POST", "/v1/skills/toggle".into()),
                    "agent.register" => ("POST", "/v1/agents/register".into()),
                    "agent.workspace.get" => {
                        let bot = body["bot"]
                            .as_str()
                            .map(str::trim)
                            .filter(|s| !s.is_empty())
                            .unwrap_or("default");
                        (
                            "GET",
                            format!("/v1/agent/workspace?bot={}", percent_encode(bot)),
                        )
                    }
                    "agent.workspace.set" => ("POST", "/v1/agent/workspace".into()),
                    "agent.workspace.files" => {
                        let bot = body["bot"]
                            .as_str()
                            .map(str::trim)
                            .filter(|s| !s.is_empty())
                            .unwrap_or("default");
                        let q = body["q"].as_str().unwrap_or("");
                        let limit = body["limit"].as_u64().unwrap_or(50).clamp(1, 100);
                        (
                            "GET",
                            format!(
                                "/v1/agent/workspace/files?bot={}&q={}&limit={}",
                                percent_encode(bot),
                                percent_encode(q),
                                limit
                            ),
                        )
                    }
                    "memory.list" => ("GET", "/v1/memory/list".into()),
                    "memory.create" => ("POST", "/v1/memory/create".into()),
                    "memory.update" => ("POST", "/v1/memory/update".into()),
                    "memory.delete" => ("POST", "/v1/memory/delete".into()),
                    "memory.migrate" => ("POST", "/v1/memory/migrate".into()),
                    "chat.messages.delete" => ("POST", "/v1/chat/messages/delete".into()),
                    "chat.context.compact" => ("POST", "/v1/chat/compact".into()),
                    "permissions.devices" => ("GET", "/v1/device/list".into()),
                    "permissions.device.revoke" => ("POST", "/v1/device/revoke".into()),
                    // 配对弹窗：模块只发意图，IPC 与 `x-pally-native` 头仍由壳发起；
                    // 一次性链接回传仅用于本地 Canvas 画二维码，不落日志 / 存储。
                    "device.pair.start" => ("POST", "/v1/device/pair/start".into()),
                    "permissions.rules" => ("GET", "/v1/federation/rules".into()),
                    "permissions.rule.revoke" => ("POST", "/v1/federation/rule/revoke".into()),
                    "diagnostics.run" => ("GET", "/v1/diagnostics".into()),
                    // 通讯（飞书 / Lark）：凭据只进 CLI 的 Keychain，壳不落明文。
                    "im.status" => ("GET", "/v1/im/status".into()),
                    "im.connect" => ("POST", "/v1/im/connect".into()),
                    "im.disconnect" => ("POST", "/v1/im/disconnect".into()),
                    "im.chats" => ("POST", "/v1/im/chats".into()),
                    "im.messages" => ("POST", "/v1/im/messages".into()),
                    "im.send" => ("POST", "/v1/im/send".into()),
                    "im.bind" => ("POST", "/v1/im/bind".into()),
                    // 扫码一键创建：注册轮询在 CLI 后台任务里，壳只转发。
                    "im.scan.start" => ("POST", "/v1/im/scan/start".into()),
                    "im.scan.poll" => ("POST", "/v1/im/scan/poll".into()),
                    "im.scan.verify" => ("POST", "/v1/im/scan/verify".into()),
                    "im.scan.cancel" => ("POST", "/v1/im/scan/cancel".into()),
                    _ => {
                        let payload = json!({
                            "ok": false,
                            "requestId": request_id,
                            "error": format!("未知的设置操作：{op}"),
                        });
                        ctx.emit(
                            "settingsResult",
                            serde_json::Value::String(payload.to_string()),
                        );
                        return;
                    }
                };
                std::thread::spawn(move || {
                    let payload = match ipc::Endpoint::discover() {
                        Ok(ep) => {
                            let body_opt = if method == "POST" { Some(&body) } else { None };
                            let res = if op == "chat.context.compact" {
                                ipc::request_with_timeout(
                                    &ep,
                                    method,
                                    &path,
                                    body_opt,
                                    true,
                                    std::time::Duration::from_secs(45),
                                )
                            } else {
                                ipc::request(&ep, method, &path, body_opt, true)
                            };
                            match res {
                                Ok(resp) => {
                                    json!({ "ok": true, "requestId": request_id, "data": resp["data"].clone() })
                                }
                                Err(e) => {
                                    json!({ "ok": false, "requestId": request_id, "error": e })
                                }
                            }
                        }
                        Err(e) => json!({ "ok": false, "requestId": request_id, "error": e }),
                    };
                    dispatch2::DispatchQueue::main().exec_async(move || {
                        ctx.emit(
                            "settingsResult",
                            serde_json::Value::String(payload.to_string()),
                        );
                    });
                });
            }
            // 订阅收银台（ADR-0016）：CLI 只回 https 跳转地址，打开外链走宿主白名单。
            "billingCheckout" => {
                let ctx = self.ctx.clone();
                let plan = args["plan"]
                    .as_str()
                    .filter(|p| matches!(*p, "plus" | "pro" | "ultra"))
                    .map(str::to_string);
                std::thread::spawn(move || {
                    let (ok, error) = match (|| -> Result<String, String> {
                        let ep = ipc::Endpoint::discover().map_err(|e| e.to_string())?;
                        let path = match &plan {
                            Some(p) => format!("/v1/billing/checkout?plan={p}"),
                            None => "/v1/billing/checkout".to_string(),
                        };
                        let resp = ipc::request(&ep, "GET", &path, None, true)
                            .map_err(|e| e.to_string())?;
                        resp["data"]["url"]
                            .as_str()
                            .map(str::to_string)
                            .ok_or_else(|| "CLI 未返回收银台地址".to_string())
                    })() {
                        Ok(url) => match crate::external::open(&url) {
                            Ok(()) => (true, None),
                            Err(e) => (false, Some(e.to_string())),
                        },
                        Err(e) => (false, Some(e)),
                    };
                    let payload = json!({ "ok": ok, "error": error });
                    dispatch2::DispatchQueue::main().exec_async(move || {
                        ctx.emit(
                            "billingResult",
                            serde_json::Value::String(payload.to_string()),
                        );
                    });
                });
            }
            // 演示录制（ADR-0029）：模块只发开始/停止意图，工具调用序列由 CLI 归纳。
            "teachStart" | "teachStop" => {
                let path = if name == "teachStart" {
                    "/v1/teach/start"
                } else {
                    "/v1/teach/stop"
                };
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let payload = match (|| -> Result<serde_json::Value, String> {
                        let ep = ipc::Endpoint::discover().map_err(|e| e.to_string())?;
                        ipc::request(&ep, "POST", path, None, true).map_err(|e| e.to_string())
                    })() {
                        Ok(resp) => json!({
                            "ok": true,
                            "draft": resp["data"]["draft"],
                            "steps": resp["data"]["steps"],
                        }),
                        Err(e) => json!({ "ok": false, "error": e }),
                    };
                    dispatch2::DispatchQueue::main().exec_async(move || {
                        ctx.emit(
                            "teachResult",
                            serde_json::Value::String(payload.to_string()),
                        );
                    });
                });
            }
            _ => {}
        }
    }
}

// ---------- Collaboration typed host bridge ----------

fn safe_collaboration_id(args: &serde_json::Value, key: &str) -> Option<String> {
    let value = args.get(key)?.as_str()?;
    (!value.is_empty()
        && value.len() <= 128
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'))
    .then(|| value.to_string())
}

fn percent_encode(s: &str) -> String {
    s.bytes()
        .map(|b| {
            if b.is_ascii_alphanumeric() || b == b'-' || b == b'_' || b == b'.' {
                char::from(b).to_string()
            } else {
                format!("%{b:02X}")
            }
        })
        .collect()
}

fn pick_workspace_folder(mtm: MainThreadMarker, current_dir: Option<&str>) -> Option<String> {
    let panel = NSOpenPanel::openPanel(mtm);
    panel.setCanChooseFiles(false);
    panel.setCanChooseDirectories(true);
    panel.setAllowsMultipleSelection(false);
    panel.setCanCreateDirectories(true);
    NSSavePanel::setTitle(&panel, Some(&NSString::from_str("选择项目文件夹")));
    panel.setPrompt(Some(&NSString::from_str("选择")));
    if let Some(dir) = current_dir {
        let p = std::path::Path::new(dir);
        if p.is_dir() {
            let url = NSURL::fileURLWithPath_isDirectory(&NSString::from_str(dir), true);
            panel.setDirectoryURL(Some(&url));
        }
    }
    if panel.runModal() != NSModalResponseOK {
        return None;
    }
    panel
        .URL()
        .and_then(|u| u.path())
        .map(|p| p.to_string())
        .filter(|s| !s.is_empty())
}

fn copy_collaboration_fields(args: &serde_json::Value, keys: &[&str]) -> serde_json::Value {
    let mut body = json!({"schema_version":3});
    for key in keys {
        if let Some(value) = args.get(*key) {
            body[*key] = value.clone();
        }
    }
    body
}

fn collaboration_route(
    method: &str,
    args: &serde_json::Value,
) -> Option<(&'static str, String, Option<serde_json::Value>)> {
    let group = safe_collaboration_id(args, "groupId");
    let assignment = safe_collaboration_id(args, "assignmentId");
    match method {
        "collaboration.groups.list" => Some(("GET", "/v1/collaboration/groups".into(), None)),
        "collaboration.groups.create" => Some((
            "POST",
            "/v1/collaboration/groups".into(),
            Some(copy_collaboration_fields(
                args,
                &["title", "memberIds", "idempotencyKey"],
            )),
        )),
        "collaboration.groups.get" => {
            Some(("GET", format!("/v1/collaboration/groups/{}", group?), None))
        }
        "collaboration.groups.messages.list" => Some((
            "GET",
            format!("/v1/collaboration/groups/{}/messages", group?),
            None,
        )),
        "collaboration.groups.messages.send" => Some((
            "POST",
            format!("/v1/collaboration/groups/{}/messages", group?),
            Some(copy_collaboration_fields(
                args,
                &["body", "attachmentIds", "idempotencyKey"],
            )),
        )),
        "collaboration.assignments.list" => Some((
            "GET",
            format!("/v1/collaboration/groups/{}/tasks", group?),
            None,
        )),
        "collaboration.assignments.create" => Some((
            "POST",
            "/v1/collaboration/assignments".into(),
            Some(copy_collaboration_fields(
                args,
                &[
                    "groupId",
                    "title",
                    "recipientAgentId",
                    "previewId",
                    "idempotencyKey",
                ],
            )),
        )),
        "collaboration.assignments.accept" | "collaboration.assignments.decline" => {
            let suffix = if method.ends_with("accept") {
                "accept"
            } else {
                "decline"
            };
            Some((
                "POST",
                format!("/v1/collaboration/assignments/{}/{suffix}", assignment?),
                Some(copy_collaboration_fields(args, &["idempotencyKey"])),
            ))
        }
        "collaboration.assignments.delegate" => Some((
            "POST",
            format!("/v1/collaboration/assignments/{}/delegate", assignment?),
            Some(copy_collaboration_fields(
                args,
                &[
                    "groupId",
                    "title",
                    "recipientAgentId",
                    "previewId",
                    "idempotencyKey",
                ],
            )),
        )),
        "collaboration.assignments.cancel" => Some((
            "POST",
            format!("/v1/collaboration/assignments/{}/cancel", assignment?),
            Some(copy_collaboration_fields(
                args,
                &["groupId", "idempotencyKey"],
            )),
        )),
        "collaboration.context.preview" => Some((
            "POST",
            "/v1/collaboration/context/preview".into(),
            Some(copy_collaboration_fields(
                args,
                &[
                    "groupId",
                    "recipientAgentId",
                    "messageIds",
                    "attachmentIds",
                    "requestedActions",
                ],
            )),
        )),
        "collaboration.events.list" => {
            let after = args
                .get("after")
                .and_then(serde_json::Value::as_i64)
                .unwrap_or(0)
                .max(0);
            let limit = args
                .get("limit")
                .and_then(serde_json::Value::as_i64)
                .unwrap_or(100)
                .clamp(1, 200);
            let mut path = format!("/v1/collaboration/events?after={after}&limit={limit}");
            if let Some(id) = group {
                path.push_str("&group_id=");
                path.push_str(&id);
            }
            Some(("GET", path, None))
        }
        _ => None,
    }
}

fn collaboration_error_fields(error: &str) -> (String, bool, String) {
    if let Some(raw) = error.strip_prefix("PALLY_COLLAB_API_ERROR:") {
        let api_error: serde_json::Value =
            serde_json::from_str(raw).unwrap_or(serde_json::Value::Null);
        return (
            api_error["code"].as_str().unwrap_or("internal").to_string(),
            api_error["retryable"].as_bool().unwrap_or(false),
            api_error["message"]
                .as_str()
                .unwrap_or("协作请求被拒绝")
                .to_string(),
        );
    }
    ("network_failure".into(), true, error.to_string())
}

fn collaboration_request(ctx: ComponentContext, method: &str, args: &serde_json::Value) {
    let request_id = args
        .get("requestId")
        .and_then(serde_json::Value::as_str)
        .unwrap_or("")
        .to_string();
    let Some((verb, path, body)) = collaboration_route(method, args) else {
        let payload = json!({"requestId":request_id,"method":method,"ok":false,"code":"invalid_method","retryable":false,"error":"invalid collaboration method or ID"});
        ctx.emit(
            "collaborationResult",
            serde_json::Value::String(payload.to_string()),
        );
        return;
    };
    let response: Result<serde_json::Value, String> = (|| {
        let ep = ipc::Endpoint::discover().map_err(|e| e.to_string())?;
        let result = ipc::request(&ep, verb, &path, body.as_ref(), true)?;
        Ok(result
            .get("data")
            .cloned()
            .unwrap_or(serde_json::Value::Null))
    })();
    let payload = match response {
        Ok(data) => json!({"requestId":request_id,"method":method,"ok":true,"data":data}),
        Err(error) => {
            let (code, retryable, message) = collaboration_error_fields(&error);
            json!({"requestId":request_id,"method":method,"ok":false,"code":code,"retryable":retryable,"error":message})
        }
    };
    ctx.emit(
        "collaborationResult",
        serde_json::Value::String(payload.to_string()),
    );
}

#[cfg(test)]
mod collaboration_error_tests {
    use super::collaboration_error_fields;

    #[test]
    fn only_transport_failure_is_retryable() {
        let stale=collaboration_error_fields("PALLY_COLLAB_API_ERROR:{\"code\":\"preview_stale\",\"message\":\"重新预览\",\"retryable\":false}");
        assert_eq!(stale, ("preview_stale".into(), false, "重新预览".into()));
        let network = collaboration_error_fields("响应读取超时");
        assert_eq!(
            network,
            ("network_failure".into(), true, "响应读取超时".into())
        );
    }
}

fn spawn_collaboration_poll(ctx: ComponentContext, stop: Arc<AtomicBool>) {
    std::thread::spawn(move || {
        let mut cursor = 0i64;
        let mut ep_cache: Option<(std::time::SystemTime, ipc::Endpoint)> = None;
        while !stop.load(Ordering::Relaxed) {
            let mtime = mtime_of_ipc_json();
            let cached = ep_cache.take();
            let ep = match (cached, mtime) {
                (Some((t, ep)), Some(now)) if t == now => Some(ep),
                _ => ipc::Endpoint::discover().ok(),
            };
            if let Some(ep) = ep {
                if let Some(t) = mtime {
                    ep_cache = Some((t, ep.clone()));
                }
                let path = format!("/v1/collaboration/events?after={cursor}&limit=100");
                if let Ok(resp) = ipc::request(&ep, "GET", &path, None, true) {
                    if let Some(events) = resp["data"].as_array() {
                        for event in events {
                            let sequence = event["sequence"].as_i64().unwrap_or(cursor);
                            if sequence <= cursor {
                                continue;
                            }
                            ctx.emit(
                                "collaborationEvent",
                                serde_json::Value::String(event.to_string()),
                            );
                            cursor = sequence;
                        }
                    }
                }
            }
            std::thread::sleep(std::time::Duration::from_secs(2));
        }
    });
}

// ---------- 轮询 ----------

/// CLI 轮询的节奏：常态 1s（桌面端跟 CLI 的状态 / 操作保持跟手，别慢半拍）；
/// CLI 不在时退避到 10s 封顶，但**发现 ipc.json 变化（CLI 重启 / 恢复）立即探**——
/// 不等这一次退避睡满，恢复后界面不滞后的那几秒。
const POLL_INTERVAL: std::time::Duration = std::time::Duration::from_secs(1);
const POLL_BACKOFF_MAX: std::time::Duration = std::time::Duration::from_secs(10);
/// 退避期间检查发现文件是否变化的间隔（CLI 重写 ipc.json 后最多这么久就重探）。
const RECOVER_PROBE: std::time::Duration = std::time::Duration::from_millis(250);

fn spawn_poll(ctx: ComponentContext, stop: Arc<AtomicBool>) {
    std::thread::spawn(move || {
        // 快照与事件探测都是**本线程局内状态**（轮询只有一个线程）：
        // 各段上次的哈希 + 探测到的最新 event_id。
        let mut last_event_id: Option<Option<String>> = None;
        let mut segment_hashes: HashMap<String, u64> = HashMap::new();
        let mut full_sent = false;
        // Endpoint 的发现文件只在 `pally serve` 启停时变化：按 mtime 缓存，
        // 没变就不重读、不解析（省掉每次轮询的 open + JSON parse）。
        let mut ep_cache: Option<(std::time::SystemTime, ipc::Endpoint)> = None;
        let mut backoff: u32 = 0;
        loop {
            if stop.load(Ordering::Relaxed) {
                break;
            }
            match poll_once(
                &mut ep_cache,
                &mut last_event_id,
                &mut segment_hashes,
                full_sent,
            ) {
                PollOutcome::Updated {
                    payload,
                    full,
                    snapshot,
                } => {
                    backoff = 0;
                    crate::notify::observe(&snapshot);
                    if full {
                        ctx.emit("snapshot", serde_json::Value::String(payload));
                        full_sent = true;
                    } else {
                        ctx.emit("snapshotDelta", serde_json::Value::String(payload));
                    }
                }
                PollOutcome::Unchanged => {
                    backoff = 0;
                    // 静止时没有新快照，但探测成功了：发心跳让模块知道 CLI 还活着。
                    // 否则 UI 的 8s 无快照/心跳判定会把空闲误报成「未连接」。
                    ctx.emit("heartbeat", serde_json::Value::String(now_ms().to_string()));
                }
                PollOutcome::Failed => {
                    // CLI 不在：连着失败就退避（2s → 10s），一旦恢复立即回 2s。
                    if backoff == 0 {
                        backoff = 1;
                    }
                }
            }

            // 常态按 1s 睡；退避期间按 250ms 分段睡，发现 ipc.json 的 mtime
            // 变了（CLI 刚重启 / 恢复，写了新发现文件）立刻跳出去重探。
            if backoff == 0 {
                std::thread::sleep(POLL_INTERVAL);
                continue;
            }
            let seen = mtime_of_ipc_json();
            let mut slept = std::time::Duration::ZERO;
            while slept < POLL_BACKOFF_MAX {
                if stop.load(Ordering::Relaxed) {
                    break;
                }
                if mtime_of_ipc_json() != seen {
                    break; // CLI 回来了：不等退避睡满，马上重探。
                }
                std::thread::sleep(RECOVER_PROBE);
                slept += RECOVER_PROBE;
            }
        }
    });
}

// ---------- 任务终态推送 ----------

/// 任务终态推送：CLI 在 `state_changed` 落库的同一点经 SSE 发 `task.terminal`，
/// 桥直接转给模块，不排队等快照轮询——会话尾部的「处理中」气泡即时收掉。
const TERMINAL_RECONNECT: std::time::Duration = std::time::Duration::from_millis(500);

fn spawn_terminal_push(ctx: ComponentContext, stop: Arc<AtomicBool>) {
    std::thread::spawn(move || {
        let mut backoff = TERMINAL_RECONNECT;
        while !stop.load(Ordering::Relaxed) {
            let ep = match ipc::Endpoint::discover() {
                Ok(ep) => ep,
                Err(_) => {
                    std::thread::sleep(backoff);
                    backoff = (backoff * 2).min(std::time::Duration::from_secs(5));
                    continue;
                }
            };
            let emit_ctx = ctx.clone();
            let emit_stop = Arc::clone(&stop);
            let result = ipc::stream_sse(&ep, "/v1/sync/terminal/stream", false, |message| {
                if emit_stop.load(Ordering::Relaxed) {
                    return false;
                }
                match message.event.as_deref() {
                    Some("task.terminal") | Some("task.terminal.resync") => {
                        let name = message.event.as_deref().unwrap_or("task.terminal");
                        emit_ctx.emit(name, serde_json::Value::String(message.data.clone()));
                    }
                    _ => {}
                }
                true
            });
            backoff = if result.is_ok() {
                TERMINAL_RECONNECT
            } else {
                (backoff * 2).min(std::time::Duration::from_secs(5))
            };
            std::thread::sleep(backoff);
        }
    });
}

// ---------- 浏览器观察面（ADR-0027）----------

/// 浏览器会话的轮询节奏：有会话 1s（面板画面 / 画中画的换图依据），
/// 空转（未装 agent-browser / 没开会话）降到 3s。快照线程的节奏
/// 不动——这条是独立的轻线程，只拉一个小 JSON。
const BROWSER_POLL: std::time::Duration = std::time::Duration::from_secs(1);
const BROWSER_POLL_IDLE: std::time::Duration = std::time::Duration::from_secs(3);

/// 独立轮询 CLI 的 `/v1/browser/sessions` + `/v1/desktop/sessions`（ADR-0029 /
/// ADR-0030 双观察面，合并成一个列表），变化才 emit `browserSessions`
/// （载荷是「路径 + 序号」的小 JSON，**帧字节不过桥**——面板屏幕卡与画中画
/// 都按 `frame_path` 直接读 CLI 落盘的文件）。
fn spawn_browser_poll(ctx: ComponentContext, stop: Arc<AtomicBool>) {
    std::thread::spawn(move || {
        let mut last = String::new();
        let mut ep_cache: Option<(std::time::SystemTime, ipc::Endpoint)> = None;
        loop {
            if stop.load(Ordering::Relaxed) {
                break;
            }
            // 发现文件只在 serve 启停时变化：按 mtime 缓存（快照线程同款）。
            let mtime = mtime_of_ipc_json();
            let cached = ep_cache.take();
            let mut ep = match (cached, mtime) {
                (Some((t, ep)), Some(now)) if t == now => Some(ep),
                _ => None,
            };
            if ep.is_none() {
                ep = ipc::Endpoint::discover().ok();
            }
            if let Some(ep) = ep {
                if let Some(t) = mtime {
                    ep_cache = Some((t, ep.clone()));
                }
                let browser = ipc::request(&ep, "GET", "/v1/browser/sessions", None, false);
                match browser {
                    Ok(resp) => {
                        let mut rows: Vec<serde_json::Value> = resp["data"]["sessions"]
                            .as_array()
                            .cloned()
                            .unwrap_or_default();
                        // 桌面源拉不到就空数组，不拖垮浏览器源。
                        if let Ok(d) = ipc::request(&ep, "GET", "/v1/desktop/sessions", None, false)
                        {
                            if let Some(arr) = d["data"]["sessions"].as_array().cloned() {
                                rows.extend(arr);
                            }
                        }
                        rows.sort_by_key(|r| {
                            std::cmp::Reverse(r["updated_at"].as_i64().unwrap_or(0))
                        });
                        let payload = serde_json::json!({ "sessions": rows }).to_string();
                        let idle = rows.is_empty();
                        if payload != last {
                            ctx.emit(
                                "browserSessions",
                                serde_json::Value::String(payload.clone()),
                            );
                            last = payload;
                        }
                        std::thread::sleep(if idle {
                            BROWSER_POLL_IDLE
                        } else {
                            BROWSER_POLL
                        });
                        continue;
                    }
                    Err(_) => {
                        ep_cache = None; // serve 可能换了端口，下轮重发现
                    }
                }
            }
            std::thread::sleep(BROWSER_POLL_IDLE);
        }
    });
}

/// 位置取用的轮询节奏（ADR-0043）：工具最多等 15s，2s 一拍够快。
const LOCATION_POLL: std::time::Duration = std::time::Duration::from_secs(2);

/// 每隔 2s 问 CLI「有人等着要定位吗」。有请求就取一次位回传（`location.rs`），
/// 没有就什么都不做——壳不做自主跟踪，也不维护位置历史。
fn spawn_location_poll(stop: Arc<AtomicBool>) {
    std::thread::spawn(move || {
        let mut ep_cache: Option<(std::time::SystemTime, ipc::Endpoint)> = None;
        loop {
            if stop.load(Ordering::Relaxed) {
                break;
            }
            // 发现文件只在 serve 启停时变化：按 mtime 缓存（快照线程同款）。
            let mtime = mtime_of_ipc_json();
            let cached = ep_cache.take();
            let mut ep = match (cached, mtime) {
                (Some((t, ep)), Some(now)) if t == now => Some(ep),
                _ => None,
            };
            if ep.is_none() {
                ep = ipc::Endpoint::discover().ok();
            }
            match ep {
                Some(ep) => {
                    if let Some(t) = mtime {
                        ep_cache = Some((t, ep.clone()));
                    }
                    crate::location::poll(&ep);
                }
                None => ep_cache = None,
            }
            std::thread::sleep(LOCATION_POLL);
        }
    });
}

/// 一次轮询的结果：新快照 / 无变化 / CLI 不可达。
enum PollOutcome {
    /// `full = true`：首帧整包（发 `snapshot`）；否则是只含变化段的增量包
    /// （发 `snapshotDelta`）。随带的快照结构体给通知差分读，不再把载荷解析回去。
    Updated {
        payload: String,
        full: bool,
        snapshot: serde_json::Value,
    },
    Unchanged,
    Failed,
}

/// 快照里的一段：键、序列化好的 JSON、它的哈希。
struct Segment {
    key: String,
    json: String,
    hash: u64,
}

/// 把快照对象按段各序列化**一次**，顺带算出每段哈希。
///
/// 此前一趟要序列化近三遍：整包 `to_string()` 一遍、逐段再 `to_string()` 才能
/// 算哈希一遍、变化的段克隆进 `Map` 后拼增量包又一遍，末了还把整包串克隆一份
/// 留作比对——任务在跑时每秒一趟、每趟几百 KB。这里每段只落一次字节：用来算
/// 哈希，也直接拼进要发的那一包。
fn serialize_segments(snapshot: &serde_json::Value) -> Vec<Segment> {
    snapshot
        .as_object()
        .into_iter()
        .flatten()
        .map(|(key, value)| {
            let json = value.to_string();
            let mut hasher = std::collections::hash_map::DefaultHasher::new();
            json.hash(&mut hasher);
            Segment {
                key: key.clone(),
                json,
                hash: hasher.finish(),
            }
        })
        .collect()
}

/// 把若干段拼成一个 JSON 对象（与 `serde_json::Value::to_string` 同一紧凑格式）。
fn join_segments<'a>(segments: impl IntoIterator<Item = &'a Segment>) -> String {
    let mut out = String::new();
    out.push('{');
    for (i, seg) in segments.into_iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        // 键都是固定段名；`to_string` 对 `&str` 不会失败。
        out.push_str(&serde_json::to_string(&seg.key).unwrap_or_else(|_| "\"\"".into()));
        out.push(':');
        out.push_str(&seg.json);
    }
    out.push('}');
    out
}

/// 拉一次快照（任务 + 待审批 + 连接器列表）。
///
/// 探测游标的判定：**要不要重拉列表**。
///
/// `prev`：上一轮看到的最新 `event_id`；`None` = 还没成功跑过一轮。
/// `newest`：本轮探测到的最新 `event_id`；`None` = 事件表为空（全新安装）。
///
/// 为什么要单独成函数：旧逻辑写成 `newest.is_some() && newest == prev`，
/// 在**事件表为空**（新装、还没跑过任务）时 `newest` 恒为 `None`，条件永不成立 →
/// 每 2s 都全量拉十段，探测优化形同失效（观察脚本在全新数据目录上抓到过）。
fn should_refetch(prev: &Option<Option<String>>, newest: &Option<String>) -> bool {
    match prev {
        // 首轮：必须拉一次全量，才能把界面填起来。
        None => true,
        Some(seen) => seen != newest,
    }
}

/// 组合 `/v1/sync/latest` 探测游标：即使 `event_id` 为 `null`（事件表为空或已被清理），
/// 只要 `chat_seq > 0` 仍保留复合游标，避免对话 feed 更新被漏判。
fn probe_cursor(probe: &serde_json::Value) -> Option<String> {
    let event_id = probe["data"]["event_id"].as_str();
    let chat_seq = probe["data"]["chat_seq"].as_i64().unwrap_or(0);
    match event_id {
        Some(e) => Some(format!("{e}|{chat_seq}")),
        None if chat_seq > 0 => Some(format!("|{chat_seq}")),
        None => None,
    }
}

/// P1.3 连接恢复：先发一个轻量 sync 探测（`sync/events?limit=1`，只取最新
/// 一条的 `event_id`）——没有新事件就 [`PollOutcome::Unchanged`]，四份列表
/// （task/approval/mail/reminders/calendar）不重拉、不重序列化。
/// 静止时每轮的网络开销从 5 个全量请求降到 1 个单行请求。
///
/// `ep_cache`：发现文件（`~/.pally/ipc.json`）按 mtime 缓存——文件没变
/// 就不重读；CLI 重启会写新文件（新 mtime、可能新端口/token），自动失效。
/// `last_event_id`：探测游标（本线程局内；None = 首轮，必拉全量）。
/// `segment_hashes`：各段上一次下发的哈希（本线程局内）。没变就不下发，避免
/// 整包 JSON 垃圾。
fn poll_once(
    ep_cache: &mut Option<(std::time::SystemTime, ipc::Endpoint)>,
    last_event_id: &mut Option<Option<String>>,
    segment_hashes: &mut HashMap<String, u64>,
    full_sent: bool,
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
    // `sync/latest`：全局流里**最新**一条的 id。用 `events?limit=1` 会拿到
    // 最旧一条（升序偏移分页），游标永不前进 → 首次快照后界面冻结。
    // 复合游标：对话 feed（ADR-0033）不写 task_events，最新 chat seq 与
    // 事件流是两个独立的量——拼在一起比对，任一变化都触发重拉。
    let probe = match ipc::request(&ep, "GET", "/v1/sync/latest", None, false) {
        Ok(v) => v,
        Err(_) => return PollOutcome::Failed,
    };
    let newest = probe_cursor(&probe);
    if !should_refetch(last_event_id, &newest) {
        return PollOutcome::Unchanged;
    }
    match build_snapshot_value(&ep) {
        Ok(snap) => {
            let segments = serialize_segments(&snap);
            let mut changed = Vec::new();
            for seg in &segments {
                if segment_hashes.get(&seg.key).copied() != Some(seg.hash) {
                    segment_hashes.insert(seg.key.clone(), seg.hash);
                    changed.push(seg);
                }
            }
            *last_event_id = Some(newest);
            // 首帧之前 `segment_hashes` 是空的，每一段都算「变过」，
            // 所以首帧必然走到下面的全量分支。
            if changed.is_empty() {
                return PollOutcome::Unchanged;
            }
            let full = !full_sent;
            PollOutcome::Updated {
                payload: if full {
                    join_segments(&segments)
                } else {
                    join_segments(changed.iter().copied())
                },
                full,
                snapshot: snap,
            }
        }
        Err(_) => PollOutcome::Failed,
    }
}

/// 探测到新事件后并发重拉全部列表并序列化成快照。
fn build_snapshot(ep: &ipc::Endpoint) -> Result<String, String> {
    build_snapshot_value(ep).map(|v| v.to_string())
}

/// 与 `build_snapshot` 同口径，但保留 JSON 结构供按段 diff。
fn build_snapshot_value(ep: &ipc::Endpoint) -> Result<serde_json::Value, String> {
    // 先并发拉取两个必需核心端点（CLI 不可达时立刻失败，不发其余 14 个请求）。
    let (tasks_res, approvals_res) = std::thread::scope(|s| {
        let t = s.spawn(|| ipc::request(ep, "GET", "/v1/task/list?brief=1", None, false));
        let a = s.spawn(|| ipc::request(ep, "GET", "/v1/approval/list?id=%25", None, false));
        (
            t.join()
                .unwrap_or_else(|_| Err("task/list 线程异常".into())),
            a.join()
                .unwrap_or_else(|_| Err("approval/list 线程异常".into())),
        )
    });
    let mut tasks = tasks_res?;
    let mut approvals = approvals_res?;

    // 其余 14 个可降级端点按相关性分组并发拉取，避免串行等待累加延迟。
    let (
        (asks_data, task_inbox_data, suggestions_data),
        (mail_data, reminders_data, calendar_data),
        (fed_inbox_data, fed_peers_data, resources_data, deliverables_data),
        (account_data, mut connectors_data, notifications_data, notification_prefs_data, chat_data),
    ) = std::thread::scope(|s| {
        let g1 = s.spawn(|| {
            let asks = match ipc::request(ep, "GET", "/v1/ask/pending", None, false) {
                Ok(mut res) => res["data"].take(),
                Err(_) => serde_json::Value::Array(Vec::new()),
            };
            let inbox = match ipc::request(ep, "GET", "/v1/task/inbox", None, false) {
                Ok(mut res) => res["data"].take(),
                Err(_) => serde_json::Value::Null,
            };
            let suggestions =
                match ipc::request(ep, "GET", "/v1/suggest/list?limit=20", None, false) {
                    Ok(mut res) => res["data"].take(),
                    Err(_) => serde_json::Value::Null,
                };
            (asks, inbox, suggestions)
        });
        let g2 = s.spawn(|| {
            let mail = match ipc::request(
                ep,
                "GET",
                "/v1/connector/mail/list?limit=5&unread_only=true",
                None,
                false,
            ) {
                Ok(mut res) => res["data"].take(),
                Err(_) => serde_json::Value::Null,
            };
            let reminders = match ipc::request(
                ep,
                "GET",
                "/v1/connector/reminders/list?limit=10",
                None,
                false,
            ) {
                Ok(mut res) => res["data"].take(),
                Err(_) => serde_json::Value::Null,
            };
            let calendar = match ipc::request(
                ep,
                "GET",
                "/v1/connector/calendar/list?limit=10",
                None,
                false,
            ) {
                Ok(mut res) => res["data"].take(),
                Err(_) => serde_json::Value::Null,
            };
            (mail, reminders, calendar)
        });
        let g3 = s.spawn(|| {
            let fed_inbox =
                match ipc::request(ep, "GET", "/v1/federation/inbox?limit=20", None, false) {
                    Ok(mut res) => res["data"].take(),
                    Err(_) => serde_json::Value::Null,
                };
            let fed_peers = match ipc::request(ep, "GET", "/v1/federation/peers", None, false) {
                Ok(mut res) => res["data"].take(),
                Err(_) => serde_json::Value::Null,
            };
            let resources = match ipc::request(ep, "GET", "/v1/resources", None, false) {
                Ok(mut res) => res["data"].take(),
                Err(_) => serde_json::Value::Null,
            };
            let deliverables =
                match ipc::request(ep, "GET", "/v1/deliverables?limit=20", None, false) {
                    Ok(mut res) => res["data"].take(),
                    Err(_) => serde_json::Value::Null,
                };
            (fed_inbox, fed_peers, resources, deliverables)
        });
        let g4 = s.spawn(|| {
            let account = match ipc::request(ep, "GET", "/v1/account/session", None, false) {
                Ok(mut res) => res["data"].take(),
                Err(_) => serde_json::Value::Null,
            };
            let connectors = match ipc::request(ep, "GET", "/v1/connectors", None, false) {
                Ok(mut res) => res["data"].take(),
                Err(_) => serde_json::Value::Null,
            };
            // 通知 feed 与宿主弹窗的两个开关同一轮取得：pending 的 `prefs`
            // 决定审批 / 任务通知弹不弹（判定在 CLI，宿主只执行）。
            let (notifications, notification_prefs) =
                match ipc::request(ep, "GET", "/v1/notifications/pending?limit=20", None, true) {
                    Ok(mut res) => {
                        let prefs = res["data"]["prefs"].take();
                        let list = match res["data"]["notifications"].take() {
                            serde_json::Value::Array(arr) => serde_json::Value::Array(arr),
                            _ => serde_json::Value::Array(Vec::new()),
                        };
                        (list, prefs)
                    }
                    Err(_) => (serde_json::Value::Null, serde_json::Value::Null),
                };
            let chat = match ipc::request(ep, "GET", "/v1/chat/messages?limit=50", None, false) {
                Ok(mut res) => match res["data"]["messages"].take() {
                    serde_json::Value::Array(arr) => serde_json::Value::Array(arr),
                    _ => serde_json::Value::Array(Vec::new()),
                },
                Err(_) => serde_json::Value::Null,
            };
            (account, connectors, notifications, notification_prefs, chat)
        });
        (
            g1.join().unwrap_or((
                serde_json::Value::Array(Vec::new()),
                serde_json::Value::Null,
                serde_json::Value::Null,
            )),
            g2.join().unwrap_or((
                serde_json::Value::Null,
                serde_json::Value::Null,
                serde_json::Value::Null,
            )),
            g3.join().unwrap_or((
                serde_json::Value::Null,
                serde_json::Value::Null,
                serde_json::Value::Null,
                serde_json::Value::Null,
            )),
            g4.join().unwrap_or((
                serde_json::Value::Null,
                serde_json::Value::Null,
                serde_json::Value::Null,
                serde_json::Value::Null,
                serde_json::Value::Null,
            )),
        )
    });

    // API 契约：GET /v1/task/list 响应 data = { "tasks": [TaskView...] }。
    // 使用 take() 避免每次轮询都对数组做冗余深拷贝。
    let tasks_data = match tasks["data"]["tasks"].take() {
        serde_json::Value::Array(arr) => serde_json::Value::Array(arr),
        _ => match tasks["data"].take() {
            serde_json::Value::Array(arr) => serde_json::Value::Array(arr),
            _ => serde_json::Value::Array(Vec::new()),
        },
    };
    let notification_prefs_data = match notification_prefs_data {
        serde_json::Value::Null => serde_json::Value::Null,
        v => v,
    };
    let approvals_data = match approvals["data"].take() {
        serde_json::Value::Array(arr) => serde_json::Value::Array(arr),
        _ => serde_json::Value::Array(Vec::new()),
    };
    // 位置开关（ADR-0043）是本壳的事实（系统授权在壳里过，CLI 不知道）：
    // 注进 connectors 段，模块与其它连接器一样看「已连接 / 可用」。
    crate::location::inject_connector(&mut connectors_data);
    Ok(json!({
        "tasks": tasks_data,
        "task_inbox": task_inbox_data,
        "approvals": approvals_data,
        "asks": asks_data,
        "suggestions": suggestions_data,
        "federation_inbox": fed_inbox_data,
        "federation_peers": fed_peers_data,
        "mail": mail_data,
        "reminders": reminders_data,
        "calendar": calendar_data,
        "resources": resources_data,
        "account": account_data,
        "connectors": connectors_data,
        "deliverables": deliverables_data,
        "notifications": notifications_data,
        "notification_prefs": notification_prefs_data,
        "chat": chat_data,
    }))
}

fn emit_chat_stream_started(ctx: &ComponentContext, receipt: &serde_json::Value) {
    let Some(payload) = chat_stream_started_payload(receipt) else {
        return;
    };
    ctx.emit(
        "chat.stream.started",
        serde_json::Value::String(payload.to_string()),
    );
}

fn chat_stream_started_payload(receipt: &serde_json::Value) -> Option<serde_json::Value> {
    let request_id = receipt["requestId"].as_str()?;
    Some(json!({ "requestId": request_id, "receipt": receipt }))
}

/// createTask / chatSend / chatSendStream 三个命令共用的聊天入参：字段提取
/// 与请求体口径只在这一处维护。两种契约形状由 `chat_body`（扁平，`/v1/task/chat`
/// 与 `/v1/chat/send`）与 `stream_body`（信封，`/v1/chat/send/stream` 的
/// ChatSendStreamRequest 带 deny_unknown_fields）分开表达。
struct ChatSendArgs {
    prompt: String,
    bot_id: Option<String>,
    model_profile: Option<String>,
    /// 编辑重发：非空 = 原地更新该 feed 行并以它为锚重跑回合（`edit_seq`）。
    edit_seq: Option<i64>,
    /// 每次发送的唯一请求标识：重试同一消息时复用同一幂等键，连续发相同文案时互不冲突。
    request_id: Option<String>,
}

impl ChatSendArgs {
    /// prompt 必填且非空；其余字段缺省。返回 None 时调用方按各自路径回错。
    fn parse(args: &serde_json::Value) -> Option<Self> {
        let prompt = args["prompt"].as_str().map(str::to_string)?;
        if prompt.trim().is_empty() {
            return None;
        }
        let request_id = args["requestId"]
            .as_str()
            .or_else(|| args["idempotencyKey"].as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        Some(Self {
            prompt,
            bot_id: args["botId"].as_str().map(str::to_string),
            model_profile: args["modelProfile"].as_str().map(str::to_string),
            edit_seq: args["editSeq"].as_i64(),
            request_id,
        })
    }

    /// 任务摘要名（`bot:` 前缀归属）。无 bot 时由调用方按各端点语义兜底：
    /// task.chat 落 prompt 原文、chat.send 交 CLI 起名。
    fn title(&self) -> Option<String> {
        self.bot_id
            .as_ref()
            .map(|bid| format!("bot:{bid}:{}", self.prompt))
    }

    /// 幂等键：携带 `requestId` 时直接复用（同一次发送重试幂等）；缺省时附带毫秒时间戳，
    /// 避免连续发送相同短语（「好的」「继续」）被误判为重复请求。
    fn idempotency_key(&self, mode: &str) -> String {
        if let Some(req_id) = &self.request_id {
            return format!("bridge-chat:{req_id}");
        }
        format!(
            "bridge-chat:{:x}:{}",
            stable_hash(&format!(
                "{}:{}:{}",
                self.bot_id.as_deref().unwrap_or(""),
                self.prompt,
                mode
            )),
            now_ms()
        )
    }

    /// 扁平契约体（两端口径一致；task.chat 的 mode 由调用方补一行）。
    fn chat_body(&self, title: Option<&String>, idempotency_key: &str) -> serde_json::Value {
        let mut body = json!({
            "schema_version": 2,
            "idempotency_key": idempotency_key,
            "client": "desktop-bridge",
            "prompt": self.prompt,
            "bot_id": self.bot_id,
            "title": title,
            "model_profile": self.model_profile,
        });
        if let Some(edit_seq) = self.edit_seq {
            body["edit_seq"] = json!(edit_seq);
        }
        body
    }
}

fn read_chat_stream(
    ctx: &ComponentContext,
    stop: &AtomicBool,
    ep: &ipc::Endpoint,
    receipt: &ipc::ChatStreamStartReceipt,
) -> Result<(), String> {
    let mut after_seq = receipt.after_seq;
    let mut backoff = std::time::Duration::from_millis(250);

    while !stop.load(Ordering::Relaxed) {
        let path = format!(
            "/v1/chat/streams/{}?after_seq={after_seq}",
            receipt.stream_id
        );
        let mut gap = false;
        let mut terminal = false;
        let mut protocol_error = None;
        let result = ipc::stream_sse(ep, &path, false, |message| {
            if message.event.as_deref() != Some("chat.stream.frame") {
                protocol_error = Some("SSE event 名与冻结契约不符".to_string());
                return false;
            }
            let frame = match ipc::ChatStreamFrame::parse(&message.data) {
                Ok(frame) => frame,
                Err(error) => {
                    protocol_error = Some(error);
                    return false;
                }
            };
            let expected_id = format!("{}:{}", frame.stream_id, frame.seq);
            if message.id.as_deref() != Some(expected_id.as_str())
                || frame.task_id != receipt.task_id
                || frame.bot_id != receipt.bot_id
                || frame.session_id != receipt.session_id
                || frame.source_message_id != receipt.source_message_id
                || frame.stream_id != receipt.stream_id
            {
                protocol_error = Some("SSE id/frame context 与 start receipt 不一致".into());
                return false;
            }
            if frame.seq <= after_seq {
                return true;
            }
            if after_seq.checked_add(1) != Some(frame.seq) {
                gap = true;
                return false;
            }
            after_seq = frame.seq;
            terminal = frame.kind == "complete" || frame.kind == "error";
            // 透传服务器帧，不生成/改写 message id 或 A2UI envelope。
            ctx.emit("chat.stream.frame", serde_json::Value::String(message.data));
            !terminal
        });

        if let Some(error) = protocol_error {
            return Err(error);
        }
        if terminal || stop.load(Ordering::Relaxed) {
            return Ok(());
        }
        if gap {
            backoff = std::time::Duration::from_millis(250);
            continue;
        }
        if let Err(error) = result {
            eprintln!("pally: chat stream 断开，按 seq={after_seq} 补拉：{error}");
        }
        std::thread::sleep(backoff);
        backoff = (backoff * 2).min(std::time::Duration::from_secs(5));
    }
    Ok(())
}

fn mtime_of_ipc_json() -> Option<std::time::SystemTime> {
    let home = std::env::var_os("HOME")?;
    let path = std::path::PathBuf::from(home)
        .join(".pally")
        .join("ipc.json");
    std::fs::metadata(&path).and_then(|m| m.modified()).ok()
}

/// 稳定字符串哈希（DefaultHasher 算法在同一 Rust 版本内确定）。
/// 只用于**幂等键**命名，不用作安全凭证。
fn stable_hash(s: &str) -> u64 {
    use std::collections::hash_map::DefaultHasher;
    use std::hash::{Hash, Hasher};
    let mut h = DefaultHasher::new();
    s.hash(&mut h);
    h.finish()
}

fn now_ms() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

#[cfg(test)]
mod bridge_tests {
    //! 桥的快照映射（**不依赖窗口/显示器**）：用本地假 HTTP 服务模拟 CLI 的
    //! 十二个端点，断言 `build_snapshot` 产出的键与值。
    //!
    //! 这层此前完全没有测试——壳是否真的把 CLI 数据正确映射成界面快照，
    //! 只能靠肉眼。假服务让映射契约可以被钉住。

    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;

    #[test]
    fn stream_start_events_keep_request_id_and_receipt() {
        let receipt = serde_json::json!({
            "requestId": "req-1",
            "taskId": "task-1",
            "sessionId": "task-1",
        });
        assert_eq!(
            super::chat_stream_started_payload(&receipt),
            Some(serde_json::json!({
                "requestId": "req-1",
                "receipt": receipt.clone(),
            }))
        );
        assert!(super::chat_stream_started_payload(&serde_json::json!({
            "taskId": "task-1",
        }))
        .is_none());
    }

    /// 起一个一次性 HTTP 服务：**每个连接上连续应答多个请求**（ureq 会复用
    /// keep-alive 连接），按路径返回 canned 响应。返回地址与收到的路径列表。
    fn serve_canned(requests: usize) -> (String, std::thread::JoinHandle<Vec<String>>) {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::sync::{Arc, Mutex};

        let listener = TcpListener::bind("127.0.0.1:0").expect("bind");
        listener.set_nonblocking(true).expect("nonblocking");
        let addr = listener.local_addr().expect("addr").to_string();
        let seen = Arc::new(Mutex::new(Vec::<String>::new()));
        let count = Arc::new(AtomicUsize::new(0));
        let seen2 = Arc::clone(&seen);
        let count2 = Arc::clone(&count);

        let handle = std::thread::spawn(move || {
            let mut workers = Vec::new();
            while count2.load(Ordering::SeqCst) < requests {
                let mut stream = match listener.accept() {
                    Ok((s, _)) => s,
                    Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                        std::thread::sleep(std::time::Duration::from_millis(10));
                        continue;
                    }
                    Err(_) => break,
                };
                let seen = Arc::clone(&seen2);
                let count = Arc::clone(&count2);
                workers.push(std::thread::spawn(move || {
                    let mut reader = BufReader::new(stream.try_clone().expect("clone"));
                    loop {
                        if count.load(Ordering::SeqCst) >= requests {
                            break;
                        }
                        let mut line = String::new();
                        match reader.read_line(&mut line) {
                            Ok(0) | Err(_) => break,
                            Ok(_) => {}
                        }
                        let path = line.split_whitespace().nth(1).unwrap_or("/").to_string();
                        seen.lock().expect("seen").push(path.clone());
                        let mut h = String::new();
                        // 读掉请求头：空行即结束（`\r\n` 两字节）。
                        while reader.read_line(&mut h).is_ok_and(|n| n > 2) {}

                        let body = canned(&path);
                        let resp = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
                            body.len(),
                            body
                        );
                        if stream.write_all(resp.as_bytes()).is_err() {
                            break;
                        }
                        let _ = stream.flush();
                        count.fetch_add(1, Ordering::SeqCst);
                    }
                }));
            }
            for w in workers {
                let _ = w.join();
            }
            let out = seen2.lock().expect("seen").clone();
            out
        });
        (addr, handle)
    }

    /// 各端点的最小契约形状（与 `API_SPEC.md` 一致）。
    fn canned(path: &str) -> String {
        let p = path.split('?').next().unwrap_or("");
        let data = match p {
            "/v1/task/list" => {
                json!({ "tasks": [{ "id": "t1", "state": "queued", "title": "示例" }] })
            }
            "/v1/task/inbox" => json!({ "items": [{
                "run_id": "run-12345678", "task_id": "task-12345678",
                "title": "邮件发送结果待核对", "status": "waiting_user", "can_resume": true
            }] }),
            "/v1/approval/list" => json!([{ "id": "a1", "risk": "R2", "action": "shell.exec" }]),
            "/v1/connector/mail/list" => json!({ "messages": [{ "subject": "m1" }] }),
            "/v1/connector/reminders/list" => json!({ "reminders": [{ "title": "r1" }] }),
            "/v1/connector/calendar/list" => json!({ "events": [{ "title": "c1" }] }),
            "/v1/account/session" => json!({ "authenticated": false }),
            "/v1/connectors" => json!({
                "connectors": [
                    { "id": "mail", "connected": true },
                    { "id": "calendar", "connected": false },
                    { "id": "reminders", "connected": false },
                ]
            }),
            "/v1/suggest/list" => json!({ "suggestions": [{ "id": "s1" }], "merge_digest": false }),
            "/v1/federation/inbox" => json!({ "messages": [{ "message_id": "f1" }] }),
            "/v1/federation/peers" => json!({ "peers": [{ "device_id": "dev_bob" }], "rules": [] }),
            "/v1/resources" => json!({
                "model": { "provider": "faux", "model": "faux", "base_url": null, "offline": true },
                "plugins": [],
                "tools": [{ "name": "read", "declared_risk": "R0", "retryable": true }],
                "storage": { "data_dir": "/tmp/x", "db_bytes": 1, "retention_days": 30 },
                "relay": null,
            }),
            // 交付段是 `{ files, dev_servers }` 整包透传（CLI 负责判定口径）。
            "/v1/deliverables" => json!({
                "files": [{ "name": "report.pdf", "bytes": 3 }],
                "dev_servers": [{
                    "url": "http://127.0.0.1:5173/",
                    "task_id": "t1",
                    "task_title": "示例",
                    "created_at": 1761000000000_i64,
                }],
            }),
            "/v1/notifications/pending" => json!({
                "notifications": [{ "id": "n1", "kind": "suggestion", "title": "新建议", "body": "来自 mail" }]
            }),
            _ => json!({ "unexpected": p }),
        };
        json!({ "status": "ok", "data": data, "schema_version": 2 }).to_string()
    }

    #[test]
    fn should_refetch_handles_empty_store_and_first_round() {
        use super::should_refetch;
        // 首轮（还没跑过）：必须拉全量。
        assert!(should_refetch(&None, &None));
        assert!(should_refetch(&None, &Some("e1".into())));
        // 事件表为空且上一轮也是空：**不再**每 2s 全量拉（旧逻辑的 bug）。
        assert!(!should_refetch(&Some(None), &None));
        // 有新事件才拉。
        assert!(should_refetch(&Some(None), &Some("e1".into())));
        assert!(should_refetch(&Some(Some("e1".into())), &Some("e2".into())));
        // 同一事件不拉。
        assert!(!should_refetch(
            &Some(Some("e1".into())),
            &Some("e1".into())
        ));
        // 事件被清理（从有到无）视为变化。
        assert!(should_refetch(&Some(Some("e1".into())), &None));
    }

    #[test]
    fn probe_cursor_tracks_chat_seq_when_event_id_is_null() {
        let c0 = super::probe_cursor(&json!({ "data": { "event_id": null, "chat_seq": 0 } }));
        let c1 = super::probe_cursor(&json!({ "data": { "event_id": null, "chat_seq": 1 } }));
        let c2 = super::probe_cursor(&json!({ "data": { "event_id": null, "chat_seq": 2 } }));
        assert_eq!(c0, None);
        assert_eq!(c1, Some("|1".into()));
        assert_eq!(c2, Some("|2".into()));
        assert!(super::should_refetch(&Some(c0), &c1));
        assert!(super::should_refetch(&Some(c1.clone()), &c2));
        assert!(!super::should_refetch(&Some(c2.clone()), &c2));
    }

    #[test]
    fn snapshot_maps_every_endpoint_into_the_ui_contract() {
        let (addr, handle) = serve_canned(16);
        let ep = ipc::Endpoint {
            addr,
            token: "test-token".into(),
            relay: None,
        };

        let raw = build_snapshot(&ep).expect("snapshot");
        let snap: serde_json::Value = serde_json::from_str(&raw).expect("json");

        // 十四段的键必须都在（少一个 = 界面某段永远空着）。
        for key in [
            "tasks",
            "task_inbox",
            "approvals",
            "asks",
            "suggestions",
            "federation_inbox",
            "federation_peers",
            "mail",
            "reminders",
            "calendar",
            "resources",
            "deliverables",
            "connectors",
            "account",
            "notifications",
        ] {
            assert!(snap.get(key).is_some(), "快照缺段 {key}: {snap}");
        }

        // 值来自对应端点，且 `task/list` 的 `data.tasks` 被展开（不是整包）。
        assert_eq!(snap["tasks"][0]["id"], "t1");
        assert_eq!(
            snap["task_inbox"]["items"][0]["title"],
            "邮件发送结果待核对"
        );
        assert_eq!(snap["task_inbox"]["items"][0]["can_resume"], true);
        assert_eq!(snap["approvals"][0]["id"], "a1");
        assert_eq!(snap["suggestions"]["suggestions"][0]["id"], "s1");
        assert_eq!(snap["federation_peers"]["peers"][0]["device_id"], "dev_bob");
        assert_eq!(snap["mail"]["messages"][0]["subject"], "m1");
        assert_eq!(snap["resources"]["tools"][0]["name"], "read");
        assert_eq!(snap["connectors"]["connectors"][0]["id"], "mail", "{snap}");

        assert_eq!(snap["deliverables"]["files"][0]["name"], "report.pdf");
        // `dev_servers` 与 `files` 同段透传：宿主不重判 URL（CLI 已按回环闸门
        // 过滤），界面点开时再经 `previewArtifact { url }` 过宿主闸门。
        assert_eq!(
            snap["deliverables"]["dev_servers"][0]["url"],
            "http://127.0.0.1:5173/"
        );
        assert_eq!(snap["deliverables"]["dev_servers"][0]["task_id"], "t1");
        let seen = handle.join().expect("server thread");
        assert_eq!(seen.len(), 16, "应请求十六个端点：{seen:?}");
        assert!(
            seen.iter().any(|p| p.starts_with("/v1/task/list?brief=1")),
            "任务列表必须用 brief=1（轮询不为快照拖整段正文）：{seen:?}"
        );
    }

    #[test]
    fn missing_connector_data_degrades_to_null_not_error() {
        // 连接器端点失败时该段应为 null（界面显示空），整份快照仍要能产出。
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind");
        let addr = listener.local_addr().expect("addr").to_string();
        let handle = std::thread::spawn(move || {
            for _ in 0..8 {
                let Ok((mut stream, _)) = listener.accept() else {
                    break;
                };
                let mut reader = BufReader::new(stream.try_clone().expect("clone"));
                let mut line = String::new();
                let _ = reader.read_line(&mut line);
                let path = line.split_whitespace().nth(1).unwrap_or("/").to_string();
                let mut h = String::new();
                while reader.read_line(&mut h).is_ok_and(|n| n > 2) {}

                // 任务/审批成功；连接器与建议、联邦端点返回 500。
                let ok = path.starts_with("/v1/task/list") || path.starts_with("/v1/approval/list");
                let (status, body) = if ok {
                    ("200 OK", canned(&path))
                } else {
                    (
                        "500 Internal Server Error",
                        json!({
                            "status": "err",
                            "error": { "code": "internal", "message": "x", "retryable": false },
                            "schema_version": 2
                        })
                        .to_string(),
                    )
                };
                let resp = format!(
                    "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = stream.write_all(resp.as_bytes());
                let _ = stream.flush();
            }
        });

        let ep = ipc::Endpoint {
            addr,
            token: "t".into(),
            relay: None,
        };
        let snap: serde_json::Value =
            serde_json::from_str(&build_snapshot(&ep).expect("snapshot")).expect("json");
        assert_eq!(snap["tasks"][0]["id"], "t1", "成功段保留");
        assert!(snap["mail"].is_null(), "失败的连接器段应退化为 null");
        handle.join().ok();
    }
}
