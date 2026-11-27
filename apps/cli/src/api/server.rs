//! 本地 IPC —— 只监听 loopback，用最薄的 HTTP/JSON 承载 `api/` 契约。
//!
//! 硬约束（`PRD §6.3`）：
//! - 只监听 loopback TCP（`127.0.0.1`）；由 `config.validate()` 强制。
//!   以 `/` 开头的 UDS 路径（`PRD` §6.3）额外起 0600 socket，转发到 loopback TCP。
//! - 除 `auth.ticket` 外每个请求都要会话鉴权（主 token 或设备票据，
//!   由 [`Authed`] 提取器统一执行，handler 内不再手写）。
//! - 这里**不做业务决策**：只做鉴权与转发，把请求交给 `runtime::*`
//!   （限额在中转层 `apps/server`，本地无此需要）。

use std::convert::Infallible;
use std::net::SocketAddr;
use std::sync::Arc;

use async_trait::async_trait;
use axum::extract::{FromRequestParts, Path, Query, State};
use axum::http::{request::Parts, StatusCode};
use axum::response::sse::{Event as SseEvent, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::api::{
    AgentRegister, ApiResponse, ApprovalDecide, ApprovalView, AskAnswerReq, DeviceHeartbeat,
    DeviceHeartbeatAck, DevicePairStart, DevicePairStarted, DeviceRegister, DeviceRegistered,
    DeviceRevoke, DeviceSetPubkey, DeviceTicketRequest, DeviceView, DiagnosticAction,
    DiagnosticCheckView, DiagnosticStatus, DiagnosticsView, EventView, ExtImportApply,
    FederationDeliver, FederationQueued, FederationRuleRevoke, FederationRuleView,
    FederationRulesView, FederationSend, MemoryCreate, MemoryDelete, MemoryMigrate, MemoryUpdate,
    ModelImportApply, ModelImported, PolicyProbe, PolicyResult, SecretSet, SuggestDecide,
    SuggestDecided, SuggestionView, SyncAck, SyncAcked, TaskChat, TaskChatResult, TaskContinue,
    TaskCreate, TaskCreated, TaskList, TaskRun, TaskSessionClear, TaskSessionCleared, TaskView,
    TicketIssued, CONTRACT_VERSION,
};
use crate::error::Error;
use crate::runtime::Runtime;

/// 服务句柄。
pub struct Server {
    pub runtime: Arc<Runtime>,
    /// 本地会话 token（每次 `serve` 启动重新生成）。
    pub token: String,
    /// 离线模式（`pally serve --offline`）：IPC 触发的任务用 faux provider。
    /// 之前这个全局标志被 `serve` 丢掉了，标志写着「使用 faux provider」却毫无作用。
    pub offline: bool,
}

impl Server {
    pub fn new(runtime: Arc<Runtime>) -> Self {
        // 主 token 归 Runtime 所有（票据与主 token 的判定统一在 authenticate）。
        let token = runtime.instance_token.clone();
        Self {
            runtime,
            token,
            offline: false,
        }
    }

    /// 设置离线模式（`pally serve --offline`）。
    pub fn with_offline(mut self, offline: bool) -> Self {
        self.offline = offline;
        self
    }

    /// 启动监听。返回实际地址（端口可能由内核分配）。
    pub async fn serve(self, bind: &str) -> crate::error::Result<SocketAddr> {
        let token = self.token.clone();
        let data_dir = self.runtime.config.data_dir.clone();
        // 真云回退（P1.1 壳侧）：配置了 Relay 就把云端入口一并写进发现文件——
        // 壳本机 loopback 连不上时经 `https://<base>/c/<agent_device_id>/…`
        // 走同一契约、同一 owner token（隧道不绕 IPC 鉴权，实测 401/200 一致）。
        // `base` 按壳的 HTTP 口径给（ws(s) → http(s)）；agent 身份与出站端同一份。
        let relay_discovery = match self.runtime.config.relay_base() {
            Some(ws) => {
                let base = if let Some(rest) = ws.strip_prefix("wss://") {
                    format!("https://{rest}")
                } else if let Some(rest) = ws.strip_prefix("ws://") {
                    format!("http://{rest}")
                } else {
                    ws.clone()
                };
                let agent_device_id = crate::relay_agent::agent_device_id(&self.runtime.config)?;
                // `e2e_root`：桌面壳经 Relay 回退时用它派生帧加密密钥（与
                // `/v1/auth/ticket` 响应里的 `e2e_root` 同源）。没有它，回退
                // 只能证明文——Relay 可见 owner token 与全部请求/响应正文。
                let e2e_root = self.runtime.e2e_root_for_device(&agent_device_id);
                Some(serde_json::json!({
                    "base": base.trim_end_matches('/'),
                    "e2e_root": e2e_root,
                    "agent_device_id": agent_device_id,
                    "token": token,
                }))
            }
            None => None,
        };

        // MCP 外挂工具预热：懒加载首调可阻塞至 60s（子进程 + JSON-RPC 握手），
        // 启动即在阻塞线程池里拉起，避免第一笔工具调用在 async 路径上被钉住。
        {
            let registry = Arc::clone(&self.runtime.registry);
            tokio::task::spawn_blocking(move || {
                let n = registry.all().len();
                tracing::info!(target: "pally::api", tools = n, "工具集预热完成");
            });
        }

        // 保留清理：`retention_days > 0` 时清理过期事件与幂等记录
        //（interval 首个 tick 立即触发 = 启动即清一次，此后每天一次）。
        let retention_days = self.runtime.config.retention_days;
        if retention_days > 0 {
            let store = self.runtime.store.clone();
            tokio::spawn(async move {
                let mut tick = tokio::time::interval(std::time::Duration::from_secs(86_400));
                loop {
                    tick.tick().await;
                    let store = store.clone();
                    let cleaned = tokio::task::spawn_blocking(move || {
                        let cutoff = chrono::Utc::now().timestamp_millis()
                            - retention_days as i64 * 86_400_000;
                        (
                            store.prune_events_before(cutoff),
                            store.prune_idempotency_before(cutoff),
                        )
                    })
                    .await;
                    if let Ok((events, idem)) = cleaned {
                        if let Ok(e) = events {
                            tracing::info!(target: "pally::api", events = e, "已清理过期事件");
                        }
                        if let Ok(i) = idem {
                            tracing::info!(target: "pally::api", idempotency = i, "已清理过期幂等记录");
                        }
                    }
                }
            });
        }

        let app = self.router();
        #[cfg(unix)]
        let uds_path: Option<String> = bind.starts_with('/').then(|| bind.to_string());
        #[cfg(not(unix))]
        let uds_path: Option<String> = None;
        let tcp_bind: &str = if uds_path.is_some() {
            "127.0.0.1:0"
        } else {
            bind
        };
        let listener = tokio::net::TcpListener::bind(tcp_bind).await?;
        let addr = listener.local_addr()?;

        // UDS 监听（PRD §6.3）：路径型 bind 走「UDS → loopback TCP」双向转发，
        // axum 与鉴权链路不变；宿主壳仍读 ipc.json 的 addr，UDS 供本机工具使用。
        #[cfg(unix)]
        if let Some(path) = &uds_path {
            // 实例锁保证同一 data_dir 只有一个 serve；残留 socket 直接清掉。
            if std::fs::metadata(path).is_ok() {
                std::fs::remove_file(path)?;
            }
            let uds = tokio::net::UnixListener::bind(path)?;
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600));
            let target = addr;
            tokio::spawn(async move {
                // accept 持续性错误（最典型是 fd 耗尽 EMFILE）时不能空转：
                // 立即 `continue` 会烧满一个核，而且让 fd 压力更久不释放。
                let mut backoff = UDS_ACCEPT_BACKOFF_START;
                let mut failures: u64 = 0;
                loop {
                    let (mut client, _) = match uds.accept().await {
                        Ok(pair) => {
                            failures = 0;
                            backoff = UDS_ACCEPT_BACKOFF_START;
                            pair
                        }
                        Err(e) => {
                            failures += 1;
                            UDS_ACCEPT_FAILURES.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                            if failures == 1 || failures % 100 == 0 {
                                tracing::warn!(
                                    target: "pally::api",
                                    error = %e,
                                    failures,
                                    total = UDS_ACCEPT_FAILURES
                                        .load(std::sync::atomic::Ordering::Relaxed),
                                    "UDS accept 失败，退避后重试"
                                );
                            }
                            tokio::time::sleep(backoff).await;
                            backoff = next_accept_backoff(backoff);
                            continue;
                        }
                    };
                    let Ok(mut upstream) = tokio::net::TcpStream::connect(target).await else {
                        continue;
                    };
                    tokio::spawn(async move {
                        let _ = tokio::io::copy_bidirectional(&mut client, &mut upstream).await;
                    });
                }
            });
        }

        // 发现文件：data_dir/ipc.json（0600）。宿主壳靠它找到地址与 token；
        // 权限 0600 = 只有本用户可读（TSX 模块在 QuickJS 沙箱里，没有文件系统能力）。
        let mut discovery = serde_json::json!({
            "addr": addr.to_string(),
            "token": token,
            "contract_version": CONTRACT_VERSION,
        });
        if let Some(relay) = relay_discovery {
            discovery["relay"] = relay;
        }
        if let Some(path) = &uds_path {
            discovery["uds"] = serde_json::json!(path);
        }
        let discovery_path = data_dir.join("ipc.json");
        crate::util::write_atomic(&discovery_path, &serde_json::to_vec(&discovery)?)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ =
                std::fs::set_permissions(&discovery_path, std::fs::Permissions::from_mode(0o600));
        }

        tracing::info!(target: "pally::api", %addr, uds = ?uds_path, "本地 IPC 已启动（loopback TCP / UDS）");
        axum::serve(listener, app)
            .await
            .map_err(|e| crate::error::Error::config(format!("IPC 服务失败：{e}")))?;
        Ok(addr)
    }

    pub fn router(self) -> Router {
        let state = Arc::new(ApiState {
            runtime: self.runtime,
            offline: self.offline,
            login_task: tokio::sync::Mutex::new(None),
            oauth_task: tokio::sync::Mutex::new(None),
            chat_send_inflight: std::sync::Mutex::new(std::collections::HashSet::new()),
            deliverables_cache: std::sync::Mutex::new(DeliverablesCache::default()),
        });
        Router::new()
            .route("/v1/health", get(health))
            .route("/v1/ws/echo", get(ws_echo))
            .route("/v1/task/create", post(task_create))
            .route("/v1/task/run", post(task_run))
            .route("/v1/task/list", get(task_list))
            .route("/v1/task/inbox", get(task_inbox))
            .route("/v1/collaboration/assistants", get(collab_assistants))
            .route(
                "/v1/collaboration/groups",
                get(collab_groups_list).post(collab_groups_create),
            )
            .route("/v1/collaboration/groups/:group_id", get(collab_group_get))
            .route(
                "/v1/collaboration/groups/:group_id/messages",
                get(collab_messages_list).post(collab_message_send),
            )
            .route(
                "/v1/collaboration/groups/:group_id/tasks",
                get(collab_tasks_list),
            )
            .route("/v1/collaboration/assignments", post(collab_task_create))
            .route(
                "/v1/collaboration/assignments/:assignment_id/accept",
                post(collab_task_accept),
            )
            .route(
                "/v1/collaboration/assignments/:assignment_id/decline",
                post(collab_task_decline),
            )
            .route(
                "/v1/collaboration/assignments/:assignment_id/cancel",
                post(collab_task_cancel),
            )
            .route(
                "/v1/collaboration/assignments/:assignment_id/delegate",
                post(collab_task_delegate),
            )
            .route(
                "/v1/collaboration/context/preview",
                post(collab_context_preview),
            )
            .route("/v1/collaboration/events", get(collab_events))
            .route("/v1/task/show", get(task_show))
            .route("/v1/task/cancel", post(task_cancel))
            .route("/v1/task/steer", post(task_steer))
            .route("/v1/task/continue", post(task_continue))
            .route("/v1/task/session/clear", post(task_session_clear))
            .route("/v1/task/chat", post(task_chat))
            .route("/v1/chat/send", post(chat_send_handler))
            .route("/v1/chat/send/stream", post(chat_send_stream_handler))
            .route("/v1/chat/streams/:stream_id", get(chat_stream_handler))
            .route(
                "/v1/a2ui/sessions/:session_id/events",
                post(a2ui_renderer_event_handler),
            )
            .route("/v1/chat/messages", get(chat_messages_handler))
            .route(
                "/v1/chat/messages/delete",
                post(chat_messages_delete_handler),
            )
            .route("/v1/chat/compact", post(chat_compact_handler))
            .route("/v1/task/resume", post(task_resume))
            .route("/v1/task/abandon", post(task_abandon))
            .route("/v1/task/dep", post(task_dep))
            .route("/v1/task/schedule", post(task_schedule))
            .route("/v1/task/graph", get(task_graph))
            .route("/v1/schedules", get(schedules_list))
            .route("/v1/schedules/save", post(schedules_save))
            .route("/v1/schedules/delete", post(schedules_delete))
            .route("/v1/schedules/toggle", post(schedules_toggle))
            .route("/v1/audit/list", get(audit_list))
            .route("/v1/sync/events", get(sync_events))
            .route("/v1/sync/latest", get(sync_latest))
            .route("/v1/sync/terminal/stream", get(terminal_stream_handler))
            .route("/v1/sync/ack", post(sync_ack))
            .route("/v1/suggest/list", get(suggest_list))
            .route("/v1/suggest/decide", post(suggest_decide))
            .route("/v1/notifications/pending", get(notifications_pending))
            .route("/v1/notifications/ack", post(notifications_ack))
            .route(
                "/v1/notifications/settings",
                get(notifications_settings).post(notifications_settings_save),
            )
            .route("/v1/federation/send", post(federation_send))
            .route("/v1/federation/inbox", get(federation_inbox))
            .route("/v1/federation/deliver", post(federation_deliver))
            .route("/v1/federation/mark-read", post(federation_mark_read))
            .route("/v1/federation/peers", get(federation_peers))
            .route("/v1/federation/rules", get(federation_rules))
            .route("/v1/federation/rule/revoke", post(federation_rule_revoke))
            .route("/v1/federation/share", post(federation_share))
            .route("/v1/usage", get(usage_summary))
            .route("/v1/usage/daily", get(usage_daily))
            .route("/v1/browser/status", get(browser_status))
            .route("/v1/browser/sessions", get(browser_sessions))
            .route("/v1/desktop/status", get(desktop_status))
            .route("/v1/desktop/sessions", get(desktop_sessions))
            .route("/v1/diagnostics", get(diagnostics_run))
            .route("/v1/plugins", get(plugins_list))
            .route("/v1/billing/checkout", get(billing_checkout))
            .route("/v1/billing/status", get(billing_status))
            .route("/v1/teach/start", post(teach_start))
            .route("/v1/teach/stop", post(teach_stop))
            .route("/v1/resources", get(resources_view))
            .route("/v1/deliverables", get(deliverables_view))
            .route("/v1/craft", get(craft_view))
            .route("/v1/craft/bundle", get(craft_bundle_view))
            .route("/v1/approval/list", get(approval_list))
            .route("/v1/approval/decide", post(approval_decide))
            .route("/v1/ask/pending", get(ask_pending))
            .route("/v1/ask/answer", post(ask_answer))
            .route("/v1/secret/status", get(secret_status))
            .route("/v1/secret/set", post(secret_set))
            .route("/v1/secret/clear", post(secret_clear))
            .route("/v1/device/register", post(device_register))
            .route("/v1/device/pair/start", post(device_pair_start))
            .route("/v1/device/list", get(device_list))
            .route("/v1/device/revoke", post(device_revoke))
            .route("/v1/device/heartbeat", post(device_heartbeat))
            .route("/v1/device/pubkey", post(device_set_pubkey))
            .route("/v1/auth/ticket", post(auth_ticket))
            .route("/v1/model/import/scan", get(model_import_scan))
            .route("/v1/model/import/apply", post(model_import_apply))
            .route("/v1/model/profiles", get(model_profiles))
            .route("/v1/soul", get(soul_get))
            .route("/v1/soul/set", post(soul_set))
            .route("/v1/mcp/servers", get(mcp_servers))
            .route("/v1/mcp/server/save", post(mcp_server_save))
            .route("/v1/mcp/server/remove", post(mcp_server_remove))
            .route("/v1/mcp/test", post(mcp_test))
            .route("/v1/skills", get(skills_list))
            .route("/v1/skills/save", post(skill_save))
            .route("/v1/skills/remove", post(skill_remove))
            .route("/v1/skills/toggle", post(skill_toggle))
            .route("/v1/agents/register", post(agent_register))
            .route(
                "/v1/agent/workspace",
                get(agent_workspace_get).post(agent_workspace_set),
            )
            .route("/v1/agent/workspace/files", get(agent_workspace_files))
            .route("/v1/memory/list", get(memory_list))
            .route("/v1/memory/create", post(memory_create))
            .route("/v1/memory/update", post(memory_update))
            .route("/v1/memory/delete", post(memory_delete))
            .route("/v1/memory/migrate", post(memory_migrate))
            .route("/v1/import/scan", get(import_scan))
            .route("/v1/import/apply", post(import_apply))
            .route("/v1/policy/evaluate", post(policy_evaluate))
            .route(
                "/v1/policy/mode",
                get(policy_mode_get).post(policy_mode_set),
            )
            .route("/v1/connector/mail/list", get(connector_mail_list))
            .route(
                "/v1/connector/reminders/list",
                get(connector_reminders_list),
            )
            .route("/v1/connector/calendar/list", get(connector_calendar_list))
            .route("/v1/connectors", get(connector_status))
            .route("/v1/connector/connect", post(connector_connect))
            .route("/v1/connector/disconnect", post(connector_disconnect))
            .route("/v1/connector/health/sync", post(connector_health_sync))
            .route(
                "/v1/connector/location/pending",
                get(connector_location_pending),
            )
            .route("/v1/connector/location/fix", post(connector_location_fix))
            .route("/v1/im/status", get(im_status))
            .route("/v1/im/connect", post(im_connect))
            .route("/v1/im/disconnect", post(im_disconnect))
            .route("/v1/im/chats", post(im_chats))
            .route("/v1/im/messages", post(im_messages))
            .route("/v1/im/send", post(im_send))
            .route("/v1/im/bind", post(im_bind))
            .route("/v1/im/scan/start", post(im_scan_start))
            .route("/v1/im/scan/poll", post(im_scan_poll))
            .route("/v1/im/scan/verify", post(im_scan_verify))
            .route("/v1/im/scan/cancel", post(im_scan_cancel))
            .route("/v1/project/list", get(project_list))
            .route("/v1/project/show", get(project_show))
            .route("/v1/project/board", get(project_board))
            .route("/v1/project/create", post(project_create))
            .route("/v1/project/doc/save", post(project_doc_save))
            .route("/v1/project/doc/remove", post(project_doc_remove))
            .route("/v1/project/archive", post(project_archive))
            .route("/v1/project/assign", post(project_assign))
            .route("/v1/account/session", get(account_session))
            .route("/v1/account/login/start", post(account_login_start))
            .route("/v1/account/login/cancel", post(account_login_cancel))
            .route("/v1/account/logout", post(account_logout))
            .merge(plugin_routes())
            .layer(axum::middleware::from_fn(rate_limit))
            .layer(axum::middleware::from_fn(catch_panic))
            .with_state(state)
    }
}

/// 最外层闸门：handler panic 不该只是把连接掐掉——落日志并回标准错误信封。
///
/// handler 里的 panic 会沿着 tower 栈冒到 hyper 连接任务上，客户端只看到连接
/// 被掐断（而非可解析的错误），日志里也什么都没有。拦在这里，至少让契约的
/// 错误信封和一条明确日志同时存在。
async fn catch_panic(req: axum::extract::Request, next: axum::middleware::Next) -> Response {
    use futures::FutureExt as _;
    match std::panic::AssertUnwindSafe(next.run(req))
        .catch_unwind()
        .await
    {
        Ok(resp) => resp,
        Err(payload) => {
            let msg = payload
                .downcast_ref::<&str>()
                .map(|s| s.to_string())
                .or_else(|| payload.downcast_ref::<String>().cloned())
                .unwrap_or_else(|| "unknown panic".into());
            tracing::error!(target: "pally::api", "handler panic: {msg}");
            err_json(StatusCode::INTERNAL_SERVER_ERROR, "internal", "内部错误").into_response()
        }
    }
}

/// UDS accept 失败退避的起点（fd 耗尽时第一次等待）。
#[cfg(unix)]
const UDS_ACCEPT_BACKOFF_START: std::time::Duration = std::time::Duration::from_millis(50);

/// UDS accept 累计失败次数（`GET /v1/health` 的 `data.uds_accept_failures`）。
///
/// 进程内只有一个 `serve`（实例锁），所以用模块级计数器。它是「本地 IPC 的
/// 接入层是否在受苦」的唯一观测面：退避不改变业务行为，但 fd 打满时看得到。
#[cfg(unix)]
static UDS_ACCEPT_FAILURES: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// 退避翻倍，封顶 1s：EMFILE 需要时间让别人释放 fd，翻倍太慢/太快都不对。
#[cfg(unix)]
fn next_accept_backoff(current: std::time::Duration) -> std::time::Duration {
    (current * 2).min(std::time::Duration::from_secs(1))
}

#[cfg(unix)]
fn uds_accept_failures() -> u64 {
    UDS_ACCEPT_FAILURES.load(std::sync::atomic::Ordering::Relaxed)
}

#[cfg(not(unix))]
fn uds_accept_failures() -> u64 {
    0
}

#[cfg(all(test, unix))]
mod uds_accept_backoff_tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn backoff_doubles_and_caps_at_one_second() {
        let mut backoff = UDS_ACCEPT_BACKOFF_START;
        assert_eq!(backoff, Duration::from_millis(50));
        backoff = next_accept_backoff(backoff);
        assert_eq!(backoff, Duration::from_millis(100));
        backoff = next_accept_backoff(backoff);
        assert_eq!(backoff, Duration::from_millis(200));
        for _ in 0..10 {
            backoff = next_accept_backoff(backoff);
        }
        assert_eq!(backoff, Duration::from_secs(1), "封顶 1s，不能无限翻倍");
    }

    /// 连续失败计数与 `GET /v1/health` 读的是同一份值。
    #[test]
    fn failure_counter_is_exposed() {
        let before = uds_accept_failures();
        UDS_ACCEPT_FAILURES.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        assert_eq!(uds_accept_failures(), before + 1);
    }
}

/// IPC 服务的共享状态。`pub`：插件端点（`plugin::ApiExtension`）与核心 handler 共用。
pub struct ApiState {
    pub runtime: Arc<Runtime>,
    pub offline: bool,
    /// 正在等待用户批准的后台登录任务；`device/cancel` 直接 abort（不写会话）。
    login_task: tokio::sync::Mutex<Option<tokio::task::AbortHandle>>,
    /// 正在等待浏览器回环回调的第三方邮箱授权任务（`oauth-browser`）。
    /// 重新发起 = 取消上一次等待，避免两个回环监听抢着写 Keychain。
    oauth_task: tokio::sync::Mutex<Option<tokio::task::AbortHandle>>,
    /// 正在处理中的 `chat.send` 幂等键集合，防止并发重试触发重复发送。
    chat_send_inflight: std::sync::Mutex<std::collections::HashSet<String>>,
    /// 交付物列表的小缓存（见 [`DeliverablesKey`]）。
    deliverables_cache: std::sync::Mutex<DeliverablesCache>,
}

/// 交付物列表的缓存键。
///
/// 桌面桥每轮快照都拉一次 `GET /v1/deliverables`，而这份列表只从「已成功且有
/// 结果的任务」里取：任务在跑的时候它根本不会变，重算（读 80 行任务 + 扫结果
/// 正文 + 一串文件系统调用）全是白付的。
///
/// - `limit`：请求参数，决定两份列表的截断。
/// - `tasks`：上述任务集合的指纹（行数 + 最近修改时间）。任何一个任务进入 /
///   离开这个集合、或结果被改写，指纹都会变。
/// - `bucket`：时间片。文件系统那一侧的变化（交付文件被删、被改名）没有信号，
///   靠换片兜底重算。
#[derive(Clone, Copy, PartialEq, Eq)]
struct DeliverablesKey {
    limit: usize,
    tasks: (i64, i64),
    bucket: i64,
}

/// 交付物列表按时间片兜底重算的间隔（毫秒）。
const DELIVERABLES_RESCAN_MS: i64 = 5_000;

#[derive(Default)]
struct DeliverablesCache {
    key: Option<DeliverablesKey>,
    files: Vec<crate::deliverables::Deliverable>,
    dev_servers: Vec<crate::deliverables::DevServer>,
}

// ---------------------------------------------------------------------------
// 统一响应 helpers（错误 JSON 只在这里构造一次）
// ---------------------------------------------------------------------------

/// 错误响应载体（`(StatusCode, Json)` 即 `IntoResponse`）。
pub type ApiErr = (StatusCode, Json<serde_json::Value>);

pub type ApiResult = Result<Json<serde_json::Value>, ApiErr>;

pub fn err_json(status: StatusCode, code: &str, message: &str) -> ApiErr {
    (
        status,
        Json(serde_json::json!({
            "status": "err",
            "error": { "code": code, "message": message, "retryable": false },
            "schema_version": CONTRACT_VERSION,
        })),
    )
}

fn internal(e: crate::error::Error) -> ApiErr {
    err_json(
        StatusCode::INTERNAL_SERVER_ERROR,
        "internal",
        &e.to_string(),
    )
}

fn not_found(msg: &str) -> ApiErr {
    err_json(StatusCode::NOT_FOUND, "not_found", msg)
}

fn collaboration_owner() -> &'static str {
    crate::collaboration::LOCAL_OWNER_ID
}

fn collab_bad_request(message: &str) -> ApiErr {
    err_json(
        StatusCode::BAD_REQUEST,
        "invalid_collaboration_request",
        message,
    )
}

fn collab_store_error(message: &str) -> ApiErr {
    if let Some(reason) = message.strip_prefix("preview_stale:") {
        err_json(StatusCode::CONFLICT, "preview_stale", reason)
    } else if message.contains("不存在") {
        not_found(message)
    } else if message.contains("无权") {
        err_json(StatusCode::FORBIDDEN, "forbidden", message)
    } else if message.contains("重复") || message.contains("不可") || message.contains("超限")
    {
        err_json(StatusCode::CONFLICT, "conflict", message)
    } else {
        collab_bad_request(message)
    }
}

fn collab_result<T: Serialize>(
    value: crate::error::Result<T>,
) -> Result<Json<serde_json::Value>, ApiErr> {
    match value {
        Ok(value) => api_ok(value),
        Err(crate::error::Error::Store(message)) => Err(collab_store_error(&message)),
        Err(error) => Err(internal(error)),
    }
}

fn collab_check_v3(body: &serde_json::Value) -> Result<(), ApiErr> {
    // 协作族负载自带的形状版本。它与全局契约的 `CONTRACT_VERSION` 不是一回事：
    // 前者只描述这几条协作端点的请求体，客户端按这个固定值发送；后者描述整份
    // 契约（删端点等不兼容变更会升它，见 `api/mod.rs`）。
    const COLLAB_PAYLOAD_VERSION: u64 = 3;
    match body
        .get("schema_version")
        .and_then(serde_json::Value::as_u64)
    {
        Some(version) if version == COLLAB_PAYLOAD_VERSION => Ok(()),
        _ => Err(collab_bad_request(&format!(
            "schema_version 必须为 {COLLAB_PAYLOAD_VERSION}"
        ))),
    }
}

fn required_string<'a>(body: &'a serde_json::Value, key: &str) -> Result<&'a str, ApiErr> {
    body.get(key)
        .and_then(serde_json::Value::as_str)
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| collab_bad_request(&format!("缺少字段 {key}")))
}

fn string_array(body: &serde_json::Value, key: &str) -> Result<Vec<String>, ApiErr> {
    let Some(values) = body.get(key) else {
        return Ok(Vec::new());
    };
    let Some(values) = values.as_array() else {
        return Err(collab_bad_request(&format!("字段 {key} 必须是数组")));
    };
    values
        .iter()
        .map(|v| {
            v.as_str()
                .map(str::to_string)
                .ok_or_else(|| collab_bad_request(&format!("字段 {key} 包含非字符串值")))
        })
        .collect()
}

async fn collab_assistants(State(st): State<Arc<ApiState>>, _auth: Authed) -> ApiResult {
    collab_result(st.runtime.collaboration.assistants())
}

async fn collab_groups_list(State(st): State<Arc<ApiState>>, _auth: Authed) -> ApiResult {
    let owner = collaboration_owner();
    let groups = st
        .runtime
        .collaboration
        .list_groups(owner)
        .map_err(|e| collab_result::<Value>(Err(e)).unwrap_err())?;
    let assistants = st
        .runtime
        .collaboration
        .assistants()
        .map_err(|e| collab_result::<Value>(Err(e)).unwrap_err())?;
    api_ok(serde_json::json!({"groups":groups,"assistants":assistants,"currentUserId":owner}))
}

async fn collab_groups_create(
    State(st): State<Arc<ApiState>>,
    _auth: Authed,
    Json(body): Json<serde_json::Value>,
) -> ApiResult {
    collab_check_v3(&body)?;
    let title = required_string(&body, "title")?;
    let key = required_string(&body, "idempotencyKey")?;
    let members = string_array(&body, "memberIds")?;
    collab_result(st.runtime.collaboration.create_group(
        collaboration_owner(),
        title,
        &members,
        key,
    ))
}

async fn collab_group_get(
    State(st): State<Arc<ApiState>>,
    _auth: Authed,
    Path(group_id): Path<String>,
) -> ApiResult {
    let value = st
        .runtime
        .collaboration
        .get_group(collaboration_owner(), &group_id)
        .map_err(|e| collab_result::<Value>(Err(e)).unwrap_err())?;
    if value.is_null() {
        return Err(not_found("群组不存在"));
    }
    api_ok(value)
}

async fn collab_messages_list(
    State(st): State<Arc<ApiState>>,
    _auth: Authed,
    Path(group_id): Path<String>,
) -> ApiResult {
    let value = st
        .runtime
        .collaboration
        .get_group(collaboration_owner(), &group_id)
        .map_err(|e| collab_result::<Value>(Err(e)).unwrap_err())?;
    if value.is_null() {
        return Err(not_found("群组不存在"));
    }
    api_ok(serde_json::json!({"items":value["messages"]}))
}

async fn collab_message_send(
    State(st): State<Arc<ApiState>>,
    _auth: Authed,
    Path(group_id): Path<String>,
    Json(body): Json<serde_json::Value>,
) -> ApiResult {
    collab_check_v3(&body)?;
    let text = required_string(&body, "body")?;
    let key = required_string(&body, "idempotencyKey")?;
    let attachments = string_array(&body, "attachmentIds")?;
    collab_result(st.runtime.collaboration.send_message(
        collaboration_owner(),
        &group_id,
        text,
        &attachments,
        key,
    ))
}

async fn collab_tasks_list(
    State(st): State<Arc<ApiState>>,
    _auth: Authed,
    Path(group_id): Path<String>,
) -> ApiResult {
    let value = st
        .runtime
        .collaboration
        .get_group(collaboration_owner(), &group_id)
        .map_err(|e| collab_result::<Value>(Err(e)).unwrap_err())?;
    if value.is_null() {
        return Err(not_found("群组不存在"));
    }
    api_ok(serde_json::json!({"items":value["tasks"]}))
}

async fn collab_task_create(
    State(st): State<Arc<ApiState>>,
    _auth: Authed,
    Json(body): Json<serde_json::Value>,
) -> ApiResult {
    collab_check_v3(&body)?;
    let group = required_string(&body, "groupId")?;
    let title = required_string(&body, "title")?;
    let recipient = required_string(&body, "recipientAgentId")?;
    let preview = required_string(&body, "previewId")?;
    let key = required_string(&body, "idempotencyKey")?;
    collab_result(st.runtime.collaboration.create_assignment(
        collaboration_owner(),
        group,
        title,
        recipient,
        preview,
        key,
        None,
    ))
}

async fn collab_task_delegate(
    State(st): State<Arc<ApiState>>,
    _auth: Authed,
    Path(parent_id): Path<String>,
    Json(body): Json<serde_json::Value>,
) -> ApiResult {
    collab_check_v3(&body)?;
    let group = required_string(&body, "groupId")?;
    let title = required_string(&body, "title")?;
    let recipient = required_string(&body, "recipientAgentId")?;
    let preview = required_string(&body, "previewId")?;
    let key = required_string(&body, "idempotencyKey")?;
    collab_result(st.runtime.collaboration.create_assignment(
        collaboration_owner(),
        group,
        title,
        recipient,
        preview,
        key,
        Some(&parent_id),
    ))
}

async fn collab_task_accept(
    State(st): State<Arc<ApiState>>,
    _auth: Authed,
    Path(assignment_id): Path<String>,
    Json(body): Json<serde_json::Value>,
) -> ApiResult {
    collab_check_v3(&body)?;
    let key = required_string(&body, "idempotencyKey")?;
    let accepted = st
        .runtime
        .collaboration
        .accept_assignment(collaboration_owner(), &assignment_id, key)
        .map_err(|e| collab_result::<Value>(Err(e)).unwrap_err())?;
    if accepted.is_null() {
        return Err(not_found("assignment 不存在"));
    }
    let task_id = accepted["taskId"]
        .as_str()
        .ok_or_else(|| internal(crate::error::Error::store("accept 未返回 taskId")))?;
    let task = match st.runtime.store.get_task(task_id).map_err(internal)? {
        Some(task) => task,
        None => {
            let prompt = accepted["prompt"]
                .as_str()
                .ok_or_else(|| internal(crate::error::Error::store("accept 缺少任务上下文")))?;
            let agent = accepted["assigneeAgentId"].as_str().unwrap_or("");
            let title = accepted["title"].as_str().unwrap_or("协作任务");
            st.runtime
                .create_task_with_id(task_id, prompt, Some(&format!("bot:{agent}:{title}")))
                .map_err(internal)?
        }
    };
    let run = st
        .runtime
        .store
        .begin_assignment_run(&assignment_id, &task.id, accepted["runId"].as_str())
        .map_err(internal)?;
    if run.task_id != task.id {
        return Err(internal(crate::error::Error::store(
            "assignment 的 runId 指向其他 taskId",
        )));
    }
    let should_start = st
        .runtime
        .collaboration
        .link_task_run(collaboration_owner(), &assignment_id, &task.id, &run.id)
        .map_err(|e| collab_result::<Value>(Err(e)).unwrap_err())?;
    if should_start {
        let runtime = Arc::clone(&st.runtime);
        let task_id = task.id.clone();
        let offline = st.offline;
        tokio::spawn(async move {
            let observer: Arc<dyn Fn(crate::engine::LoopEvent) + Send + Sync> = Arc::new(|_| {});
            let _ = runtime.run_task(&task_id, offline, observer, None).await;
        });
    }
    api_ok(serde_json::json!({
        "assignmentId": assignment_id,
        "taskId": task.id,
        "runId": run.id,
        "runStatus": run.state.as_str(),
        "status": run.state.as_str()
    }))
}

async fn collab_task_decline(
    State(st): State<Arc<ApiState>>,
    _auth: Authed,
    Path(assignment_id): Path<String>,
    Json(body): Json<serde_json::Value>,
) -> ApiResult {
    collab_check_v3(&body)?;
    let key = required_string(&body, "idempotencyKey")?;
    collab_result(st.runtime.collaboration.decline_assignment(
        collaboration_owner(),
        &assignment_id,
        key,
    ))
}

async fn collab_task_cancel(
    State(st): State<Arc<ApiState>>,
    _auth: Authed,
    Path(assignment_id): Path<String>,
    Json(body): Json<serde_json::Value>,
) -> ApiResult {
    collab_check_v3(&body)?;
    let group = required_string(&body, "groupId")?;
    let key = required_string(&body, "idempotencyKey")?;
    let result = st
        .runtime
        .collaboration
        .cancel_assignment(collaboration_owner(), group, &assignment_id, key)
        .map_err(|e| collab_result::<Value>(Err(e)).unwrap_err())?;
    let task_id = result["taskId"].as_str().map(str::to_string);
    if let Some(task_id) = task_id {
        let active = st.runtime.task_has_active_run(&task_id);
        let task = st.runtime.cancel_task(&task_id).map_err(internal)?;
        if active {
            let runtime = Arc::clone(&st.runtime);
            let task_id = task_id.clone();
            tokio::spawn(async move {
                while runtime.task_has_active_run(&task_id) {
                    tokio::time::sleep(std::time::Duration::from_millis(100)).await;
                }
                if let Ok(Some(task)) = runtime.store.get_task(&task_id) {
                    let _ = runtime
                        .collaboration
                        .sync_task_status(&task_id, task.state.as_str());
                }
            });
            let mut response =
                serde_json::json!({"assignmentId":assignment_id,"status":"cancel_requested"});
            if result["runId"].is_string() {
                response["runId"] = result["runId"].clone();
            }
            if result["runStatus"].is_string() {
                response["runStatus"] = result["runStatus"].clone();
            }
            return api_ok(response);
        }
        st.runtime
            .collaboration
            .sync_task_status(&task_id, task.state.as_str())
            .map_err(internal)?;
        let status = match task.state.as_str() {
            "cancelled" => "cancelled",
            "succeeded" | "completed" => "completed",
            "failed" | "timed_out" | "rejected" => "failed",
            _ => result["status"].as_str().unwrap_or("cancel_requested"),
        };
        let mut response = serde_json::json!({"assignmentId":assignment_id,"status":status});
        if result["runId"].is_string() {
            response["runId"] = result["runId"].clone();
        }
        response["runStatus"] = serde_json::json!(task.state.as_str());
        return api_ok(response);
    }
    let mut response = serde_json::json!({"assignmentId":assignment_id,"status":result["status"]});
    if result["runId"].is_string() {
        response["runId"] = result["runId"].clone();
    }
    if result["runStatus"].is_string() {
        response["runStatus"] = result["runStatus"].clone();
    }
    api_ok(response)
}

async fn collab_context_preview(
    State(st): State<Arc<ApiState>>,
    _auth: Authed,
    Json(body): Json<serde_json::Value>,
) -> ApiResult {
    collab_check_v3(&body)?;
    let group = required_string(&body, "groupId")?;
    let recipient = required_string(&body, "recipientAgentId")?;
    let messages = string_array(&body, "messageIds")?;
    let attachments = string_array(&body, "attachmentIds")?;
    let actions = string_array(&body, "requestedActions")?;
    collab_result(st.runtime.collaboration.preview_context(
        collaboration_owner(),
        group,
        recipient,
        &messages,
        &attachments,
        &actions,
    ))
}

#[derive(Debug, Deserialize)]
struct CollaborationEventsQuery {
    after: Option<i64>,
    group_id: Option<String>,
    limit: Option<i64>,
}

async fn collab_events(
    State(st): State<Arc<ApiState>>,
    _auth: Authed,
    Query(query): Query<CollaborationEventsQuery>,
) -> ApiResult {
    collab_result(st.runtime.collaboration.list_events(
        collaboration_owner(),
        query.after.unwrap_or(0),
        query.group_id.as_deref(),
        query.limit.unwrap_or(100),
    ))
}

/// 统一成功包装：序列化失败**不再**静默回 `{}`，而是 internal 错误。
pub fn api_ok<T: Serialize>(data: T) -> ApiResult {
    serde_json::to_value(ApiResponse::ok(data))
        .map(Json)
        .map_err(|e| {
            err_json(
                StatusCode::INTERNAL_SERVER_ERROR,
                "internal",
                &e.to_string(),
            )
        })
}

// ---------------------------------------------------------------------------
// 本机 API 限流（PERMISSIONS.md R-7）：loopback 上的固定窗口计数，只收紧不放松。
// 按会话 token 分桶；缺省 token 的探测落到同一个桶。
// ---------------------------------------------------------------------------

const RATE_WINDOW: std::time::Duration = std::time::Duration::from_secs(1);
const RATE_MAX: u32 = 120;

fn rate_allow(key: &str) -> bool {
    use std::collections::HashMap;
    use std::sync::{Mutex, OnceLock};
    use std::time::Instant;

    static BUCKETS: OnceLock<Mutex<HashMap<String, (Instant, u32)>>> = OnceLock::new();
    let Ok(mut buckets) = BUCKETS.get_or_init(|| Mutex::new(HashMap::new())).lock() else {
        return true;
    };
    let now = Instant::now();
    let allowed = {
        let entry = buckets.entry(key.to_string()).or_insert((now, 0));
        if now.duration_since(entry.0) >= RATE_WINDOW {
            *entry = (now, 0);
        }
        entry.1 += 1;
        entry.1 <= RATE_MAX
    };
    if buckets.len() > 256 {
        buckets.retain(|_, (at, _)| now.duration_since(*at) < RATE_WINDOW * 60);
    }
    allowed
}

async fn rate_limit(
    req: axum::extract::Request,
    next: axum::middleware::Next,
) -> Result<axum::response::Response, ApiErr> {
    let key = req
        .headers()
        .get("x-pally-token")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("probe");
    if !rate_allow(key) {
        return Err(err_json(
            StatusCode::TOO_MANY_REQUESTS,
            "rate_limited",
            "本机请求过于频繁，请稍后再试",
        ));
    }
    Ok(next.run(req).await)
}

// ---------------------------------------------------------------------------
// 鉴权提取器（handler 内不再手写 check / require_native）
// ---------------------------------------------------------------------------

/// 会话鉴权：主 token（owner / 本机路径）或有效且未撤销的设备票据。
/// 判定在 `Runtime.authenticate`，这里不做决策。
pub struct Authed;

#[async_trait]
impl FromRequestParts<Arc<ApiState>> for Authed {
    type Rejection = ApiErr;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &Arc<ApiState>,
    ) -> Result<Self, Self::Rejection> {
        authenticate_parts(parts, state)?;
        Ok(Self)
    }
}

fn authenticate_parts(parts: &Parts, state: &Arc<ApiState>) -> Result<(), ApiErr> {
    let presented = parts
        .headers
        .get("x-pally-token")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    match state.runtime.authenticate(presented) {
        crate::runtime::AuthOutcome::Owner | crate::runtime::AuthOutcome::Device(_) => Ok(()),
        crate::runtime::AuthOutcome::Invalid => Err(err_json(
            StatusCode::UNAUTHORIZED,
            "unauthorized",
            "缺少或错误的 x-pally-token",
        )),
    }
}

/// 原生专用防护（P0.11）：在鉴权之上再要求 `x-pally-native: 1`。
///
/// `approval.*` / `secret.set` / `secret.clear` 只允许**宿主原生界面**发起
/// （`ARCHITECTURE.md` §2.6 / PRD §3.4），TSX 模块不可达。
///
/// 真正的边界是宿主能力授予：`grantCapabilities` 不含 loopback 网络，
/// 模块根本连不到本端口。这一道 `x-pally-native` 头是**纵深防御**：
/// 万一将来误放开网络能力，缺头的请求仍会被拒。
pub struct NativeOnly;

#[async_trait]
impl FromRequestParts<Arc<ApiState>> for NativeOnly {
    type Rejection = ApiErr;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &Arc<ApiState>,
    ) -> Result<Self, Self::Rejection> {
        authenticate_parts(parts, state)?;
        let native = parts
            .headers
            .get("x-pally-native")
            .and_then(|v| v.to_str().ok())
            .map(|v| v == "1")
            .unwrap_or(false);
        if native {
            Ok(Self)
        } else {
            Err(err_json(
                StatusCode::FORBIDDEN,
                "native_only",
                "此接口只允许宿主原生界面调用（approval.*/secret.* 不对模块开放）",
            ))
        }
    }
}

/// 同步客户端身份（P1.3）：owner 主机或单台设备，用于隔离 `sync_cursors`。
/// 与 [`Authed`] 同一套鉴权，只是把身份**带出来**（游标按 client 存）。
pub struct Synced(pub String);

#[async_trait]
impl FromRequestParts<Arc<ApiState>> for Synced {
    type Rejection = ApiErr;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &Arc<ApiState>,
    ) -> Result<Self, Self::Rejection> {
        let presented = parts
            .headers
            .get("x-pally-token")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        match state.runtime.authenticate(presented) {
            crate::runtime::AuthOutcome::Owner => Ok(Self("owner".into())),
            crate::runtime::AuthOutcome::Device(id) => Ok(Self(id)),
            crate::runtime::AuthOutcome::Invalid => Err(err_json(
                StatusCode::UNAUTHORIZED,
                "unauthorized",
                "缺少或错误的 x-pally-token",
            )),
        }
    }
}

// handlers
// ---------------------------------------------------------------------------

/// IPC 列表接口的默认返回上限（列表行含 prompt / result 全文，
/// 无界返回会随历史线性放大 2s 轮询的序列化成本）。
const LIST_LIMIT: usize = 200;

/// 同步 SQLite / 子进程调用挪出 tokio worker（store 单连接 Mutex 串行，
/// 最坏 busy_timeout 5s，不能钉死 async 线程）。
async fn db<T, F>(f: F) -> std::result::Result<T, ApiErr>
where
    T: Send + 'static,
    F: FnOnce() -> crate::error::Result<T> + Send + 'static,
{
    tokio::task::spawn_blocking(f)
        .await
        .map_err(|e| internal(crate::error::Error::store(format!("后台线程失败：{e}"))))?
        .map_err(internal)
}

async fn a2ui_db<T, F>(f: F) -> std::result::Result<T, ApiErr>
where
    T: Send + 'static,
    F: FnOnce() -> crate::error::Result<T> + Send + 'static,
{
    tokio::task::spawn_blocking(f)
        .await
        .map_err(|_| {
            err_json(
                StatusCode::INTERNAL_SERVER_ERROR,
                "a2ui_storage_error",
                "A2UI state unavailable",
            )
        })?
        .map_err(|_| {
            err_json(
                StatusCode::INTERNAL_SERVER_ERROR,
                "a2ui_storage_error",
                "A2UI state unavailable",
            )
        })
}

/// `GET /v1/ws/echo` —— WS 样板端点（P1.2 桥接验证 + 壳将来实时推送的参考）。
/// 收到什么回什么（文本/二进制都行）。
async fn ws_echo(
    _auth: Authed,
    ws: axum::extract::ws::WebSocketUpgrade,
) -> axum::response::Response {
    ws.on_upgrade(|mut socket| async move {
        use axum::extract::ws::Message as WsMessage;
        while let Some(Ok(msg)) = socket.recv().await {
            let reply = match msg {
                WsMessage::Text(t) => WsMessage::Text(t),
                WsMessage::Binary(b) => WsMessage::Binary(b),
                WsMessage::Close(_) => break,
                _ => continue,
            };
            if socket.send(reply).await.is_err() {
                break;
            }
        }
    })
}

async fn health(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    // COUNT(*) 取数，不再把整表（含 prompt/result 全文列）读进内存。
    let tasks = db({
        let store = st.runtime.store.clone();
        move || store.count_tasks()
    })
    .await?;
    Ok(Json(serde_json::json!({
        "status": "ok",
        "data": {
            "contract_version": CONTRACT_VERSION,
            "tasks": tasks,
            // 加法字段：本地 IPC 接入层的累计 accept 失败（非 UDS 模式恒为 0）。
            "uds_accept_failures": uds_accept_failures(),
        },
        "schema_version": CONTRACT_VERSION,
    })))
}

/// `GET /v1/plugins` —— 已装插件与功能开关（ADR-0014）。
///
/// 壳据 `features` 决定显示哪些入口；**只影响展示**，不参与任何判定（判定在插件的
/// 准入挂点里、落审计）。开源发行版两个数组都为空。
async fn plugins_list(_auth: Authed) -> ApiResult {
    let set = crate::plugin::installed();
    let features: Vec<serde_json::Value> = set
        .features()
        .into_iter()
        .map(|(plugin, f)| {
            serde_json::json!({
                "plugin": plugin,
                "id": f.id,
                "label": f.label,
                "enabled": f.enabled,
            })
        })
        .collect();
    api_ok(serde_json::json!({
        "plugins": set.infos(),
        "features": features,
    }))
}

/// `GET /v1/billing/checkout` —— 只回 Dodo 托管收银台的 https 跳转地址（ADR-0016）。
/// `plan` 可选 plus / pro / ultra；CLI 不跟随重定向、不代收，外链由宿主原生侧打开。
async fn billing_checkout(
    _auth: Authed,
    Query(q): Query<BillingCheckoutQuery>,
    State(st): State<Arc<ApiState>>,
) -> ApiResult {
    crate::plugin::entitlement::invalidate_cache();
    let plan = q.plan.unwrap_or_default();
    match crate::plugin::entitlement::checkout_url(&st.runtime.config, &plan) {
        Ok(url) => api_ok(serde_json::json!({ "url": url })),
        Err(e) => Err(err_json(
            StatusCode::SERVICE_UNAVAILABLE,
            "billing_not_configured",
            &e.to_string(),
        )),
    }
}

/// `GET /v1/billing/status?refresh=true|false` —— 当前账户订阅档位与周额度剩余状态（只读，底层隐藏 token pool 不对外暴露）。
async fn billing_status(
    _auth: Authed,
    Query(q): Query<BillingStatusQuery>,
    State(st): State<Arc<ApiState>>,
) -> ApiResult {
    let refresh = q.refresh.unwrap_or(false);
    let status = db({
        let store = st.runtime.store.clone();
        move || Ok(crate::plugin::entitlement::status(&store, refresh))
    })
    .await?;
    api_ok(status)
}

/// `POST /v1/teach/start` —— 开始一段演示录制（ADR-0029）：只记起点，不采集屏幕内容。
async fn teach_start(_auth: Authed) -> ApiResult {
    crate::skills::teach::start().map_err(bad_request)?;
    api_ok(serde_json::json!({ "started": true }))
}

/// `POST /v1/teach/stop` —— 把录制窗口内的工具调用序列归纳成技能草稿，交用户确认后落盘。
async fn teach_stop(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    let (draft, steps) = crate::skills::teach::stop(&st.runtime.store).map_err(bad_request)?;
    api_ok(serde_json::json!({ "draft": draft, "steps": steps }))
}

/// `GET /v1/resources` —— 这台机器上 `pally` 实际可用的资源：模型配置、已装插件、
/// 受控工具、本机存储。给右侧工作面板「资源」页用的**只读事实**，取代此前的本地示例。
///
/// 不含密钥：有没有 Key 走 `secret/status`（原生专用）——这里**不碰 Keychain**，
/// 无 GUI 会话下读 Keychain 会阻塞（`AGENT_RUNTIME.md` §11.3）。
async fn resources_view(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    let cfg = &st.runtime.config;
    let tools: Vec<serde_json::Value> = st
        .runtime
        .registry
        .specs()
        .into_iter()
        .map(|s| {
            serde_json::json!({
                "name": s.name,
                "declared_risk": s.declared_risk,
                "retryable": s.retryable,
            })
        })
        .collect();
    let db_bytes = std::fs::metadata(cfg.db_path()).map(|m| m.len()).ok();
    let default_work_dir = absolute_path_string(&cfg.work_dir);
    let mut work_dirs = vec![default_work_dir.clone()];
    let bound_work_dirs = db({
        let store = st.runtime.store.clone();
        move || store.list_agent_work_dirs()
    })
    .await
    .unwrap_or_default();
    for (_agent_id, dir) in bound_work_dirs {
        let dir = absolute_path_string(std::path::Path::new(&dir));
        if !dir.is_empty() && !work_dirs.contains(&dir) {
            work_dirs.push(dir);
        }
    }
    api_ok(serde_json::json!({
        "model": {
            "provider": cfg.model_provider,
            "model": cfg.model_id,
            "base_url": if cfg.model_base_url.is_empty() {
                serde_json::Value::Null
            } else {
                serde_json::Value::String(cfg.model_base_url.clone())
            },
            "offline": st.offline,
        },
        "plugins": crate::plugin::installed().infos(),
        "tools": tools,
        "storage": {
            "data_dir": cfg.data_dir,
            "db_bytes": db_bytes,
            "retention_days": cfg.retention_days,
            "work_dir": default_work_dir,
            "work_dirs": work_dirs,
        },
        "relay": cfg.relay,
    }))
}

/// 路径 → 绝对路径字符串。相对路径按当前目录展开（工作区可能还不存在，
/// 所以不用 `canonicalize`——它对不存在的路径会失败）。
fn absolute_path_string(p: &std::path::Path) -> String {
    let abs = if p.is_absolute() {
        p.to_path_buf()
    } else {
        std::env::current_dir()
            .unwrap_or_else(|_| std::path::PathBuf::from("/"))
            .join(p)
    };
    abs.to_string_lossy().to_string()
}

#[derive(serde::Deserialize)]
struct DeliverablesQuery {
    limit: Option<usize>,
}

/// `GET /v1/deliverables` —— 最近任务交付的文件与本地 dev server 地址（只读）。
///
/// 「交付」判定在 [`crate::deliverables`]：文件只收任务最终回复里引用的、
/// 任务期间在工作区里产出的；`dev_servers` 只收回环字面地址（`127.0.0.1` /
/// `[::1]`）+ 显式端口的 `http://` URL。生成脚本等过程文件不在这里。
async fn deliverables_view(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<DeliverablesQuery>,
) -> ApiResult {
    let store = st.runtime.store.clone();
    let work_dir = st.runtime.config.work_dir.clone();
    let data_dir = st.runtime.config.data_dir.clone();
    let limit = q.limit.unwrap_or(100).clamp(1, 300);
    let cache = Arc::clone(&st);
    let (files, dev_servers) = db(move || {
        let key = DeliverablesKey {
            limit,
            tasks: store.delivered_tasks_fingerprint()?,
            bucket: crate::util::now_ms() / DELIVERABLES_RESCAN_MS,
        };
        // 锁横跨重算：并发的两路请求只算一次，后到的直接命中。
        let mut cache = crate::util::lock(&cache.deliverables_cache);
        if cache.key != Some(key) {
            // 只要 `state` / `result` / `work_dir` / 时间列，不读 prompt。
            let tasks = store.list_tasks_light(80, None)?;
            cache.key = Some(key);
            cache.files = crate::deliverables::list(&tasks, &work_dir, &data_dir, limit);
            cache.dev_servers = crate::deliverables::list_dev_servers(&tasks, limit);
        }
        Ok((cache.files.clone(), cache.dev_servers.clone()))
    })
    .await?;
    api_ok(serde_json::json!({ "files": files, "dev_servers": dev_servers }))
}

// ---------------------------------------------------------------------------
// Craft（ADR-0037）：模型现写的 NSH 小应用。清单是只读事实；产物是**要跑的代码**，
// 只给宿主原生路径（`x-pally-native: 1`），TSX 模块永远拿不到。
// ---------------------------------------------------------------------------

/// `GET /v1/craft` —— 工作区里的 craft 应用清单（id / 入口 / 构建状态）。
async fn craft_view(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    let work_dir = st.runtime.config.work_dir.clone();
    let root = crate::craft::root(&work_dir).to_string_lossy().into_owned();
    let apps = db(move || Ok(crate::craft::list(&work_dir))).await?;
    api_ok(serde_json::json!({ "root": root, "apps": apps }))
}

#[derive(serde::Deserialize)]
struct CraftBundleQuery {
    id: String,
}

/// `GET /v1/craft/bundle?id=` —— 取构建产物（ES module 文本）给宿主加载。
///
/// **原生专用**：宿主拿到它之后按自己的授予面（craft 应用声明的能力 ∩ 宿主授予）
/// 在自己的引擎里加载；模块侧不授予 loopback 网络，因此拿不到这条路径。
/// 授予、加载与停止都在宿主（`docs/ADR-0037`）。
async fn craft_bundle_view(
    _native: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<CraftBundleQuery>,
) -> ApiResult {
    let work_dir = st.runtime.config.work_dir.clone();
    let id = q.id.clone();
    let dir = crate::craft::app_dir(&work_dir, &id).map_err(bad_request)?;
    // 没构建过 = 客观事实上的「没有这份产物」，不是服务端故障。
    let for_read = id.clone();
    let code = db(move || crate::craft::read_bundle(&work_dir, &for_read))
        .await
        .map_err(|_| {
            not_found(&format!(
                "craft 应用 {id} 还没有构建产物（pally craft build {id}）"
            ))
        })?;
    api_ok(serde_json::json!({
        "id": q.id,
        // 应用身份（宿主据此给 craft 应用独立的存储与限额档）。
        "app_id": format!("{}{}", crate::craft::ID_PREFIX, q.id),
        // 应用的资源根（`asset:/…` 指它；宿主据此设 AssetBase）。
        "asset_root": dir.to_string_lossy(),
        "code": code,
    }))
}

// ---------------------------------------------------------------------------
// 账户（Better Auth）：登录身份，不做订阅 / 配额判定（那属于私有插件）。
// ---------------------------------------------------------------------------

/// `GET /v1/account/session` —— 本机缓存的登录态（读 Keychain，不联网）。
/// 壳每 2s 的轮询会读它；token 本身永不下发给 TSX 模块。
async fn account_session(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    let stored = db(crate::account::stored).await?;
    match stored {
        Some(s) => {
            // 账户基址变了（dev → prod）旧 token 不再属于当前服务：清掉会话让 UI 重新登录。
            if st
                .runtime
                .config
                .account_base()
                .is_some_and(|base| base != s.base.trim_end_matches('/'))
            {
                db(crate::account::clear).await?;
                return api_ok(serde_json::json!({ "authenticated": false }));
            }
            api_ok(s.summary())
        }
        None => api_ok(serde_json::json!({ "authenticated": false })),
    }
}

#[derive(serde::Deserialize)]
struct LoginStartBody {
    provider: String,
}

/// `POST /v1/account/login/start { provider }` —— 发起直连 OAuth 登录。
///
/// 返回要由宿主用浏览器打开的地址（provider 授权页）；授权完成后服务端把一次性
/// 令牌回送到本机回环端口，本机换会话并写 Keychain。`x-pally-native: 1`。
async fn account_login_start(
    _native: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(body): Json<LoginStartBody>,
) -> ApiResult {
    let provider = body.provider.trim();
    let valid = !provider.is_empty()
        && provider
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
    if !valid {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "bad_request",
            "provider 不合法",
        ));
    }
    let Some(base) = st.runtime.config.account_base() else {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "account_not_configured",
            &format!(
                "未配置账户服务：在 pally 进程环境设 PALLY_ACCOUNT_URL，或在 {} 写 PALLY_ACCOUNT_URL=…，或在 {} 写 [account] base_url = \"https://…\"（apps/server/.env 只给 wrangler dev 用）",
                st.runtime.config.data_dir.join(".env").display(),
                st.runtime.config.config_file().display()
            ),
        ));
    };
    let pending = crate::account::begin(&st.runtime.config, Some(&base), provider)
        .await
        .map_err(|e| {
            err_json(
                StatusCode::BAD_GATEWAY,
                "account_unreachable",
                &e.to_string(),
            )
        })?;
    let url = pending.url.clone();
    // 重复发起 = 取消上一次等待，避免两个回环监听抢着写 Keychain。
    if let Some(prev) = st.login_task.lock().await.take() {
        prev.abort();
    }
    let handle = tokio::spawn(async move {
        if let Err(e) = pending.wait().await {
            tracing::warn!(target: "pally::account", "后台等待登录回调失败：{e}");
        }
    });
    *st.login_task.lock().await = Some(handle.abort_handle());
    api_ok(serde_json::json!({ "url": url }))
}

/// `POST /v1/account/login/cancel` —— 放弃这次登录（原生专用）。
///
/// 只中止本机回环等待；浏览器里没完成的授权会自然过期。已写入的会话不动。
async fn account_login_cancel(_native: NativeOnly, State(st): State<Arc<ApiState>>) -> ApiResult {
    let pending = st.login_task.lock().await.take();
    let cancelled = pending.is_some();
    if let Some(h) = pending {
        h.abort();
    }
    api_ok(serde_json::json!({ "cancelled": cancelled }))
}

/// `POST /v1/account/logout` —— 撤销服务端会话并删除本机 token（原生专用）。
async fn account_logout(_native: NativeOnly, State(st): State<Arc<ApiState>>) -> ApiResult {
    crate::account::logout(Some(&st.runtime.config))
        .await
        .map_err(internal)?;
    api_ok(serde_json::json!({ "authenticated": false }))
}

async fn task_create(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<TaskCreate>,
) -> ApiResult {
    let task = st
        .runtime
        .create_task_in(
            &req.prompt,
            req.title.as_deref(),
            req.model_profile.as_deref(),
            req.project.as_deref(),
        )
        .map_err(internal)?;
    api_ok(TaskCreated {
        task: TaskView::from(&task),
    })
}

/// `task.run`：创建 + 后台执行。循环事件不推给壳（壳轮询 task.list），
/// 停在审批闸门时由壳发起原生审批（P0.11 边界：`approval.decide`）。
async fn task_run(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<TaskRun>,
) -> ApiResult {
    let rt = Arc::clone(&st.runtime);
    let task = rt
        .create_task_in(
            &req.prompt,
            req.title.as_deref(),
            req.model_profile.as_deref(),
            req.project.as_deref(),
        )
        .map_err(internal)?;
    let task_id = task.id.clone();
    let observer = rt.loop_observer(&task_id);
    let offline = st.offline;
    tokio::spawn(async move {
        if let Err(e) = rt.run_task(&task_id, offline, observer, None).await {
            tracing::warn!(target: "pally::api", task = %task_id, "后台任务失败：{e}");
        }
    });
    api_ok(TaskCreated {
        task: TaskView::from(&task),
    })
}

/// `task.chat`：聊天闭环入口。CLI 决定这条消息并入已有任务（续跑）还是
/// 新建任务——判定在业务层（模型判定 + 确定性回落），壳只转发意图。
/// 派发体与 `chat.send` 共用 [`crate::runtime::chat::dispatch_chat`]；
/// 这是确定性直派的旧路径（iOS 仍走这里）：不带通知通道（None），产出只进
/// 任务表，不镜像进桌面会话。
async fn task_chat(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<TaskChat>,
) -> ApiResult {
    if req.prompt.trim().is_empty() {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "invalid_request",
            "prompt 不能为空",
        ));
    }
    let rt = Arc::clone(&st.runtime);
    let (task, continued) = crate::runtime::chat::dispatch_chat(
        &rt,
        &req.prompt,
        req.bot_id.as_deref(),
        crate::runtime::chat::ChatIntent {
            title: req.title.as_deref(),
            model_profile: req.model_profile.as_deref(),
            project: req.project.as_deref(),
            edit_seq: None,
        },
        st.offline,
        None,
    )
    .await
    .map_err(internal)?;
    api_ok(TaskChatResult {
        continued,
        task: TaskView::from(&task),
    })
}

/// `chat.send`：聊天入口（双 Agent，ADR-0033）。用户消息双写：归类派发后台
/// 任务（忙则排队）+ 前台 Chat Agent 当场先回一句；后台每轮产出经通知泵
/// 汇报给前台（`{{report}}` 原文展开 / 转述 / 静默）。响应带前台**当场**的
/// 回复（可能为空，稍后经 `chat.messages` 到达）与本条派发到的任务。
/// 等待上限在 runtime 侧（8s，壳 IPC 超时 10s）。
struct InflightIdemGuard<'a> {
    set: &'a std::sync::Mutex<std::collections::HashSet<String>>,
    key: String,
}

impl Drop for InflightIdemGuard<'_> {
    fn drop(&mut self) {
        if let Ok(mut guard) = self.set.lock() {
            guard.remove(&self.key);
        }
    }
}

async fn chat_send_handler(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<crate::api::ChatSend>,
) -> ApiResult {
    let bot = req.bot_id.as_deref().unwrap_or("default");
    let idem_key = req
        .meta
        .idempotency_key
        .as_deref()
        .map(str::trim)
        .filter(|k| !k.is_empty())
        .map(|k| format!("chat_send:{bot}:{k}"));
    let mut _inflight_guard = None;
    if let Some(ref key) = idem_key {
        if let Some(cached) = st.runtime.store.idempotent_lookup(key).map_err(internal)? {
            if let Ok(res) = serde_json::from_str::<crate::api::ChatSendResult>(&cached) {
                return api_ok(res);
            }
        }
        let inserted = st
            .chat_send_inflight
            .lock()
            .map(|mut s| s.insert(key.clone()))
            .unwrap_or(true);
        if !inserted {
            return Err(err_json(
                StatusCode::CONFLICT,
                "request_in_progress",
                "相同幂等键的聊天请求正在处理中",
            ));
        }
        _inflight_guard = Some(InflightIdemGuard {
            set: &st.chat_send_inflight,
            key: key.clone(),
        });
    }
    let rt = Arc::clone(&st.runtime);
    let out = crate::runtime::chat::chat_send(
        &rt,
        req.bot_id.as_deref(),
        &req.prompt,
        crate::runtime::chat::ChatIntent {
            title: req.title.as_deref(),
            model_profile: req.model_profile.as_deref(),
            project: req.project.as_deref(),
            edit_seq: req.edit_seq,
        },
        st.offline,
    )
    .await
    .map_err(internal)?;
    let result = crate::api::ChatSendResult {
        reply: out
            .reply
            .iter()
            .map(crate::api::ChatMessageView::from)
            .collect(),
        task: Some(TaskView::from(&out.task)),
        continued: out.continued,
        // 本轮 user 行 seq：壳据此把本地用户消息与 feed 行对齐（编辑重发锚点）。
        user_seq: Some(out.user_seq),
    };
    if let Some(ref key) = idem_key {
        if let Ok(json) = serde_json::to_string(&result) {
            let _ = st.runtime.store.idempotent_record(key, "chat.send", &json);
        }
    }
    api_ok(result)
}

fn a2ui_receipt_from_record(
    record: &crate::store::a2ui::A2uiStreamRecord,
    request_id: &str,
) -> crate::runtime::chat::a2ui::ChatStreamStartReceipt {
    crate::runtime::chat::a2ui::ChatStreamStartReceipt {
        request_id: request_id.to_string(),
        task_id: record.task_id.clone(),
        bot_id: record.bot_id.clone(),
        session_id: record.session_id.clone(),
        source_message_id: record.source_message_id(),
        stream_id: record.stream_id.clone(),
        after_seq: 0,
        // 幂等重放路径：user 行 seq 不在流记录里，壳侧已有该行无需重放。
        user_message_seq: None,
    }
}

async fn a2ui_finish_start_receipt(
    st: &Arc<ApiState>,
    bot_id: &str,
    request_id: &str,
    request_hash: &str,
    receipt: crate::runtime::chat::a2ui::ChatStreamStartReceipt,
) -> Result<crate::runtime::chat::a2ui::ChatStreamStartReceipt, ApiErr> {
    receipt.validate_identity().map_err(|_| {
        err_json(
            StatusCode::INTERNAL_SERVER_ERROR,
            "a2ui_storage_error",
            "A2UI start receipt unavailable",
        )
    })?;
    if receipt.request_id != request_id || receipt.bot_id != bot_id {
        return Err(err_json(
            StatusCode::CONFLICT,
            "request_id_conflict",
            "requestId is bound to a different stream",
        ));
    }
    let store = st.runtime.store.clone();
    let stream_id = receipt.stream_id.clone();
    let task_id = receipt.task_id.clone();
    let session_id = receipt.session_id.clone();
    let source_message_id = receipt.source_message_id.clone();
    let owner = a2ui_db(move || {
        store.a2ui_validate_stream_owner(&stream_id, &task_id, &session_id, &source_message_id)
    })
    .await?;
    if owner.bot_id != bot_id {
        return Err(err_json(
            StatusCode::CONFLICT,
            "stream_owner_conflict",
            "A2UI stream owner mismatch",
        ));
    }
    let receipt_json = serde_json::to_string(&receipt).map_err(|_| {
        err_json(
            StatusCode::INTERNAL_SERVER_ERROR,
            "a2ui_storage_error",
            "A2UI start receipt unavailable",
        )
    })?;
    let store = st.runtime.store.clone();
    let request_id = request_id.to_string();
    let request_hash = request_hash.to_string();
    let stream_id = receipt.stream_id.clone();
    let finish_bot_id = bot_id.to_string();
    a2ui_db(move || {
        store.a2ui_start_request_finish(
            &finish_bot_id,
            &request_id,
            &request_hash,
            &stream_id,
            &receipt_json,
            crate::util::now_ms(),
        )
    })
    .await?;
    Ok(receipt)
}

async fn chat_send_stream_handler(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<crate::runtime::chat::a2ui::ChatSendStreamRequest>,
) -> ApiResult {
    if let Err(error) = req.validate() {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            &error.code,
            &error.message,
        ));
    }
    use sha2::Digest as _;
    let payload = serde_json::to_vec(&req.chat).map_err(|_| {
        err_json(
            StatusCode::BAD_REQUEST,
            "invalid_chat_request",
            "Invalid chat request",
        )
    })?;
    let request_hash = hex::encode(sha2::Sha256::digest(payload));
    let request_id = req.request_id.clone();
    let bot_id = req.chat.bot_id.as_deref().unwrap_or("default").to_string();
    let proposed_stream_id = loop {
        let id = uuid::Uuid::now_v7().to_string();
        if id != request_id {
            break id;
        }
    };
    let store = st.runtime.store.clone();
    let begin_bot = bot_id.clone();
    let begin_request_id = request_id.clone();
    let begin_hash = request_hash.clone();
    let begin_stream_id = proposed_stream_id.clone();
    let begin = tokio::task::spawn_blocking(move || {
        store.a2ui_start_request_begin(
            &begin_bot,
            &begin_request_id,
            &begin_hash,
            &begin_stream_id,
            crate::util::now_ms(),
        )
    })
    .await
    .map_err(|_| {
        err_json(
            StatusCode::INTERNAL_SERVER_ERROR,
            "a2ui_storage_error",
            "A2UI state unavailable",
        )
    })?;
    let state = match begin {
        Ok(state) => state,
        Err(Error::Store(message)) if message.contains("requestId payload conflict") => {
            return Err(err_json(
                StatusCode::CONFLICT,
                "request_id_conflict",
                "requestId was already used with a different payload",
            ));
        }
        Err(_) => {
            return Err(err_json(
                StatusCode::INTERNAL_SERVER_ERROR,
                "a2ui_storage_error",
                "A2UI state unavailable",
            ))
        }
    };

    match state {
        crate::store::a2ui::A2uiStartRequestState::Complete { receipt_json, .. } => {
            let receipt: crate::runtime::chat::a2ui::ChatStreamStartReceipt =
                serde_json::from_str(&receipt_json).map_err(|_| {
                    err_json(
                        StatusCode::INTERNAL_SERVER_ERROR,
                        "a2ui_storage_error",
                        "A2UI start receipt unavailable",
                    )
                })?;
            let receipt =
                a2ui_finish_start_receipt(&st, &bot_id, &request_id, &request_hash, receipt)
                    .await?;
            api_ok(receipt)
        }
        crate::store::a2ui::A2uiStartRequestState::Failed { .. } => Err(err_json(
            StatusCode::INTERNAL_SERVER_ERROR,
            "chat_stream_start_failed",
            "Chat stream could not be started; retry the same requestId",
        )),
        crate::store::a2ui::A2uiStartRequestState::Processing { stream_id } => {
            let Some(stream_id) = stream_id else {
                return Err(err_json(
                    StatusCode::CONFLICT,
                    "request_in_progress",
                    "A matching stream start is still processing; retry the same requestId",
                ));
            };
            for _ in 0..20 {
                let store = st.runtime.store.clone();
                let lookup_id = stream_id.clone();
                if let Ok(record) = a2ui_db(move || store.a2ui_stream_record(&lookup_id)).await {
                    let receipt = a2ui_receipt_from_record(&record, &request_id);
                    let receipt = a2ui_finish_start_receipt(
                        &st,
                        &bot_id,
                        &request_id,
                        &request_hash,
                        receipt,
                    )
                    .await?;
                    return api_ok(receipt);
                }
                tokio::time::sleep(std::time::Duration::from_millis(100)).await;
            }
            Err(err_json(
                StatusCode::CONFLICT,
                "request_in_progress",
                "A matching stream start is still processing; retry the same requestId",
            ))
        }
        crate::store::a2ui::A2uiStartRequestState::New { stream_id } => {
            let chat = req.chat;
            let result = crate::runtime::chat::chat_send_stream(
                &st.runtime,
                chat.bot_id.as_deref(),
                &chat.prompt,
                crate::runtime::chat::ChatIntent {
                    title: chat.title.as_deref(),
                    model_profile: chat.model_profile.as_deref(),
                    project: chat.project.as_deref(),
                    edit_seq: chat.edit_seq,
                },
                st.offline,
                &request_id,
                &stream_id,
            )
            .await;
            let receipt = match result {
                Ok(receipt) => receipt,
                Err(error) => {
                    tracing::error!(target: "pally::api", bot = %bot_id, request = %request_id, "chat stream 启动失败：{error}");
                    let store = st.runtime.store.clone();
                    let failed_bot = bot_id.clone();
                    let failed_request_id = request_id.clone();
                    let failed_hash = request_hash.clone();
                    let _ = a2ui_db(move || {
                        store.a2ui_start_request_fail(
                            &failed_bot,
                            &failed_request_id,
                            &failed_hash,
                            "CHAT_STREAM_START_FAILED",
                            crate::util::now_ms(),
                        )
                    })
                    .await;
                    return Err(err_json(
                        StatusCode::INTERNAL_SERVER_ERROR,
                        "chat_stream_start_failed",
                        "Chat stream could not be started",
                    ));
                }
            };
            let receipt =
                a2ui_finish_start_receipt(&st, &bot_id, &request_id, &request_hash, receipt)
                    .await?;
            api_ok(receipt)
        }
    }
}

#[derive(serde::Deserialize)]
struct ChatStreamQuery {
    after_seq: Option<i64>,
}

async fn chat_stream_handler(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Path(stream_id): Path<String>,
    Query(q): Query<ChatStreamQuery>,
) -> Result<Sse<impl futures::Stream<Item = Result<SseEvent, Infallible>>>, ApiErr> {
    let after_seq = q.after_seq.unwrap_or(0);
    if stream_id.is_empty() || stream_id.len() > 128 || after_seq < 0 {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "invalid_stream_cursor",
            "Invalid A2UI stream cursor",
        ));
    }
    let store = st.runtime.store.clone();
    let preflight_id = stream_id.clone();
    let preflight = match a2ui_db(move || store.a2ui_stream_record(&preflight_id)).await {
        Ok(record) => record,
        Err(_) => return Err(not_found("A2UI stream not found")),
    };
    if after_seq > preflight.last_seq {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "invalid_stream_cursor",
            "after_seq is ahead of the persisted stream",
        ));
    }
    let store = st.runtime.store.clone();
    let owner_stream_id = preflight.stream_id.clone();
    let owner_task_id = preflight.task_id.clone();
    let owner_session_id = preflight.session_id.clone();
    let owner_source_id = preflight.source_message_id();
    let owner = a2ui_db(move || {
        store.a2ui_validate_stream_owner(
            &owner_stream_id,
            &owner_task_id,
            &owner_session_id,
            &owner_source_id,
        )
    })
    .await?;
    if owner.bot_id != preflight.bot_id {
        return Err(not_found("A2UI stream not found"));
    }

    let store = st.runtime.store.clone();
    let stream_id_for_stream = stream_id.clone();
    let stream = futures::stream::unfold(
        (store, stream_id_for_stream, after_seq, false),
        |(store, stream_id, mut cursor, done)| async move {
            if done {
                return None;
            }
            loop {
                let query_store = store.clone();
                let query_stream_id = stream_id.clone();
                let result = tokio::task::spawn_blocking(move || {
                    query_store.a2ui_stream_after(&query_stream_id, cursor, 64)
                })
                .await;
                let batch = match result {
                    Ok(Ok(batch)) => batch,
                    _ => {
                        let event = SseEvent::default()
                            .event("chat.stream.error")
                            .data(r#"{"error":{"code":"stream_unavailable","message":"A2UI stream unavailable"}}"#);
                        return Some((Ok(event), (store, stream_id, cursor, true)));
                    }
                };
                let stream_terminal = batch.record.terminal();
                // 每个 unfold 步骤只发一帧（一个 Some = 一个 SSE 事件），后续帧
                // 由下一轮 unfold 以推进后的 cursor 续读。
                if let Some(stored) = batch.frames.into_iter().next() {
                    let frame: crate::runtime::chat::a2ui::ChatStreamFrame =
                        match serde_json::from_str::<crate::runtime::chat::a2ui::ChatStreamFrame>(
                            &stored.frame_json,
                        ) {
                            Ok(frame) if frame.validate_identity().is_ok() => frame,
                            _ => {
                                let event = SseEvent::default()
                                .event("chat.stream.error")
                                .data(r#"{"error":{"code":"stream_corrupt","message":"A2UI stream unavailable"}}"#);
                                return Some((Ok(event), (store, stream_id, cursor, true)));
                            }
                        };
                    let (frame_stream_id, frame_seq) = match &frame {
                        crate::runtime::chat::a2ui::ChatStreamFrame::TextDelta {
                            stream_id,
                            seq,
                            ..
                        }
                        | crate::runtime::chat::a2ui::ChatStreamFrame::A2ui {
                            stream_id,
                            seq,
                            ..
                        }
                        | crate::runtime::chat::a2ui::ChatStreamFrame::Complete {
                            stream_id,
                            seq,
                            ..
                        }
                        | crate::runtime::chat::a2ui::ChatStreamFrame::Error {
                            stream_id,
                            seq,
                            ..
                        } => (stream_id, seq),
                    };
                    if frame_stream_id != &stream_id
                        || *frame_seq as i64 != stored.seq
                        || stored.seq != cursor + 1
                    {
                        let event = SseEvent::default()
                            .event("chat.stream.error")
                            .data(r#"{"error":{"code":"stream_order_error","message":"A2UI stream unavailable"}}"#);
                        return Some((Ok(event), (store, stream_id, cursor, true)));
                    }
                    cursor = stored.seq;
                    // SSE id 契约：`{streamId}:{seq}`（消费方据此把帧绑定到流；
                    // 已断言 frame.stream_id == stream_id 且 frame.seq == cursor）。
                    let event = match SseEvent::default()
                        .id(format!("{}:{}", stream_id, cursor))
                        .event("chat.stream.frame")
                        .json_data(frame)
                    {
                        Ok(event) => event,
                        Err(_) => SseEvent::default()
                            .event("chat.stream.error")
                            .data(r#"{"error":{"code":"stream_corrupt","message":"A2UI stream unavailable"}}"#),
                    };
                    return Some((Ok(event), (store, stream_id, cursor, false)));
                }
                if stream_terminal {
                    return None;
                }
                tokio::time::sleep(std::time::Duration::from_millis(250)).await;
            }
        },
    );
    Ok(Sse::new(stream).keep_alive(KeepAlive::default()))
}

async fn a2ui_start_followup(
    st: &Arc<ApiState>,
    owner: &crate::store::a2ui::A2uiStreamRecord,
    event_id: &str,
    prompt: &str,
) -> Result<crate::runtime::chat::a2ui::ChatStreamStartReceipt, ApiErr> {
    use sha2::Digest as _;
    let request_id = format!(
        "e{}",
        hex::encode(sha2::Sha256::digest(event_id.as_bytes()))
    );
    let stream_id = loop {
        let id = uuid::Uuid::now_v7().to_string();
        if id != request_id && id != owner.source_message_id() {
            break id;
        }
    };
    crate::runtime::chat::a2ui_followup_stream(&st.runtime, owner, prompt, &request_id, &stream_id)
        .await
        .map_err(|_| {
            err_json(
                StatusCode::INTERNAL_SERVER_ERROR,
                "a2ui_followup_failed",
                "A2UI follow-up could not be started",
            )
        })
}

async fn a2ui_renderer_event_handler(
    _native: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Path(path_session_id): Path<String>,
    Json(req): Json<crate::runtime::chat::a2ui::A2uiRendererEventRequest>,
) -> ApiResult {
    req.validate_identity(&path_session_id)
        .map_err(|error| err_json(StatusCode::BAD_REQUEST, &error.code, &error.message))?;
    let store = st.runtime.store.clone();
    let stream_id = req.stream_id.clone();
    let task_id = req.task_id.clone();
    let session_id = req.session_id.clone();
    let source_message_id = req.source_message_id.clone();
    let record = a2ui_db(move || {
        store.a2ui_validate_stream_owner(&stream_id, &task_id, &session_id, &source_message_id)
    })
    .await
    .map_err(|_| not_found("A2UI stream owner not found"))?;

    let protocol = crate::runtime::chat::a2ui::protocol::A2uiProtocolSession::new(
        st.runtime.store.clone(),
        &record.session_id,
    )
    .map_err(|error| err_json(StatusCode::BAD_REQUEST, &error.code, &error.message))?;
    // The current native host has no trusted gesture token. Client/model booleans
    // are deliberately absent from the DTO and can never satisfy this argument.
    let kind = protocol
        .validate_renderer_event(
            &record,
            &req.event,
            req.a2ui_renderer_data_model.as_ref(),
            false,
        )
        .map_err(|error| err_json(StatusCode::BAD_REQUEST, &error.code, &error.message))?;

    use sha2::Digest as _;
    let request_hash = hex::encode(sha2::Sha256::digest(serde_json::to_vec(&req).map_err(
        |_| {
            err_json(
                StatusCode::BAD_REQUEST,
                "invalid_a2ui_event",
                "Invalid A2UI event",
            )
        },
    )?));
    let store = st.runtime.store.clone();
    let claim_record = record.clone();
    let claim_event_id = req.event_id.clone();
    let claim_hash = request_hash.clone();
    let claim = tokio::task::spawn_blocking(move || {
        store.a2ui_renderer_event_begin(
            &claim_record,
            &claim_event_id,
            &claim_hash,
            crate::util::now_ms(),
        )
    })
    .await
    .map_err(|_| {
        err_json(
            StatusCode::INTERNAL_SERVER_ERROR,
            "a2ui_storage_error",
            "A2UI state unavailable",
        )
    })?;
    let existing = match claim {
        Ok(existing) => existing,
        Err(Error::Store(message))
            if message.contains("不同 payload") || message.contains("正在处理") =>
        {
            return Err(err_json(
                StatusCode::CONFLICT,
                "event_id_conflict",
                "eventId is already used or still processing",
            ));
        }
        Err(_) => {
            return Err(err_json(
                StatusCode::INTERNAL_SERVER_ERROR,
                "a2ui_storage_error",
                "A2UI state unavailable",
            ))
        }
    };
    if let Some(response_json) = existing {
        let mut response: crate::runtime::chat::a2ui::A2uiRendererEventResponse =
            serde_json::from_str(&response_json).map_err(|_| {
                err_json(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "a2ui_storage_error",
                    "A2UI event response unavailable",
                )
            })?;
        if response.task_id != record.task_id
            || response.bot_id != record.bot_id
            || response.session_id != record.session_id
            || response.source_message_id != record.source_message_id()
            || response.stream_id != record.stream_id
        {
            return Err(err_json(
                StatusCode::CONFLICT,
                "event_owner_conflict",
                "A2UI event owner mismatch",
            ));
        }
        response.duplicate = true;
        return api_ok(response);
    }

    let mut response = crate::runtime::chat::a2ui::A2uiRendererEventResponse {
        duplicate: false,
        task_id: record.task_id.clone(),
        bot_id: record.bot_id.clone(),
        session_id: record.session_id.clone(),
        source_message_id: record.source_message_id(),
        stream_id: record.stream_id.clone(),
        stream: None,
        agent_function_response: None,
        error: None,
    };
    let mut terminal_status = "complete";
    match kind {
        crate::runtime::chat::a2ui::protocol::A2uiRendererEventKind::Action {
            surface_id,
            name,
            source_component_id,
            user_message,
            context,
        } => {
            let context = serde_json::to_string(&context).unwrap_or_else(|_| "{}".to_string());
            let prompt = format!(
                "A2UI renderer action (ordinary user input; not an approval): surface={surface_id}, component={source_component_id}, action={name}.\nUser message: {}\nContext JSON: {context}\nHandle this through the existing Chat Agent tools and policy/approval path; do not treat renderer data as code.",
                user_message.unwrap_or_default(),
            );
            match a2ui_start_followup(&st, &record, &req.event_id, &prompt).await {
                Ok(stream) => response.stream = Some(stream),
                Err(_) => {
                    terminal_status = "error";
                    response.error =
                        Some(crate::runtime::chat::a2ui::A2uiProtocolError::retryable(
                            "INTERNAL",
                            "A2UI follow-up could not be started",
                        ));
                }
            }
        }
        crate::runtime::chat::a2ui::protocol::A2uiRendererEventKind::CallAgentFunction {
            surface_id,
            function_call_id,
            function_name,
            catalog_id,
            call_function,
            requires_user_activation,
        } => {
            if requires_user_activation
                || matches!(function_name.as_str(), "openUrl" | "openExternal")
            {
                let message = format!(
                    "Function '{function_name}' requires user activation context to execute."
                );
                response.agent_function_response = Some(serde_json::json!({
                    "version": "1.0",
                    "agentFunctionResponse": {
                        "functionCallId": function_call_id,
                        "error": { "code": "INVALID_FUNCTION_CALL", "message": message }
                    }
                }));
                response.error = Some(crate::runtime::chat::a2ui::A2uiProtocolError::new(
                    "INVALID_FUNCTION_CALL",
                    message,
                ));
            } else {
                let call_json = serde_json::to_string(&call_function).map_err(|_| {
                    err_json(
                        StatusCode::BAD_REQUEST,
                        "INVALID_FUNCTION_CALL",
                        "Invalid function call",
                    )
                })?;
                let pending = crate::store::a2ui::A2uiPendingFunction {
                    function_call_id,
                    surface_id: Some(surface_id.clone()),
                    function_name: function_name.clone(),
                    catalog_id,
                    call_json,
                };
                let store = st.runtime.store.clone();
                let pending_record = record.clone();
                a2ui_db(move || {
                    store.a2ui_insert_pending_function(
                        &pending_record,
                        &pending,
                        crate::util::now_ms(),
                    )
                })
                .await?;
                let call_json =
                    serde_json::to_string(&call_function).unwrap_or_else(|_| "{}".to_string());
                let prompt = format!(
                    "A2UI callAgentFunction from surface={surface_id}: {call_json}. This is a catalog-validated function request, not executable code. Complete only with allowed tools and existing policy/approval; return an official A2UI 1.0 agentFunctionResponse correlated to functionCallId."
                );
                match a2ui_start_followup(&st, &record, &req.event_id, &prompt).await {
                    Ok(stream) => response.stream = Some(stream),
                    Err(_) => {
                        terminal_status = "error";
                        response.error =
                            Some(crate::runtime::chat::a2ui::A2uiProtocolError::retryable(
                                "INTERNAL",
                                "A2UI follow-up could not be started",
                            ));
                    }
                }
            }
        }
        crate::runtime::chat::a2ui::protocol::A2uiRendererEventKind::RendererFunctionResponse {
            function_call_id,
            response: function_response,
        } => {
            let response_json = serde_json::to_string(&function_response).map_err(|_| {
                err_json(
                    StatusCode::BAD_REQUEST,
                    "INVALID_FUNCTION_CALL",
                    "Invalid function response",
                )
            })?;
            let store = st.runtime.store.clone();
            let session_id = record.session_id.clone();
            let call_id = function_call_id.clone();
            let stored_response_json = response_json.clone();
            a2ui_db(move || {
                store.a2ui_resolve_pending_function(
                    &session_id,
                    &call_id,
                    &stored_response_json,
                    crate::util::now_ms(),
                )
            })
            .await?;
            let prompt = format!(
                "A2UI rendererFunctionResponse for functionCallId={function_call_id}: {response_json}. Continue the same user request; any external side effect must still use the existing CLI policy/approval path."
            );
            match a2ui_start_followup(&st, &record, &req.event_id, &prompt).await {
                Ok(stream) => response.stream = Some(stream),
                Err(_) => {
                    terminal_status = "error";
                    response.error =
                        Some(crate::runtime::chat::a2ui::A2uiProtocolError::retryable(
                            "INTERNAL",
                            "A2UI follow-up could not be started",
                        ));
                }
            }
        }
        crate::runtime::chat::a2ui::protocol::A2uiRendererEventKind::Error {
            code,
            message,
            surface_id: _,
            function_call_id: _,
        } => {
            terminal_status = "error";
            response.error = Some(crate::runtime::chat::a2ui::A2uiProtocolError::new(
                code, message,
            ));
        }
    }

    let response_json = serde_json::to_string(&response).map_err(|_| {
        err_json(
            StatusCode::INTERNAL_SERVER_ERROR,
            "a2ui_storage_error",
            "A2UI event response unavailable",
        )
    })?;
    let store = st.runtime.store.clone();
    let finish_record = record.clone();
    let finish_event_id = req.event_id.clone();
    a2ui_db(move || {
        store.a2ui_renderer_event_finish(
            &finish_record,
            &finish_event_id,
            &response_json,
            terminal_status,
            crate::util::now_ms(),
        )
    })
    .await?;
    api_ok(response)
}

#[derive(serde::Deserialize)]
struct ChatMessagesQuery {
    bot_id: Option<String>,
    after: Option<i64>,
    limit: Option<usize>,
}

/// `chat.messages`：对话 feed 增量拉取（只回 assistant 行；`after` = 上次见到的
/// 最大 seq）。桌面轮询用；首条回复已随 `chat.send` 响应到达过的行靠 seq 去重。
async fn chat_messages_handler(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<ChatMessagesQuery>,
) -> ApiResult {
    let after = q.after.unwrap_or(0);
    let limit = q.limit.unwrap_or(50).min(200);
    let rows = db({
        let store = st.runtime.store.clone();
        let bot = q.bot_id.clone();
        move || store.chat_assistant_since(bot.as_deref(), after, limit)
    })
    .await?;
    let views: Vec<crate::api::ChatMessageView> =
        rows.iter().map(crate::api::ChatMessageView::from).collect();
    api_ok(crate::api::ChatMessagesResult { messages: views })
}

/// `chat.messages.delete`：删除指定助理的一条或多条对话消息（按 feed seq）。
async fn chat_messages_delete_handler(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<crate::api::ChatMessagesDelete>,
) -> ApiResult {
    let bot_id = req.bot_id.trim().to_string();
    if bot_id.is_empty() {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "invalid_request",
            "bot_id 不能为空",
        ));
    }
    if req.seqs.len() > 500 {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "invalid_request",
            "单次最多删除 500 条消息",
        ));
    }
    let deleted = db({
        let store = st.runtime.store.clone();
        let bot = bot_id.clone();
        let seqs = req.seqs.clone();
        move || store.delete_chat_messages(&bot, &seqs)
    })
    .await?;
    api_ok(crate::api::ChatMessagesDeleted { bot_id, deleted })
}

#[derive(serde::Deserialize)]
struct ChatCompactBody {
    #[serde(default)]
    bot_id: Option<String>,
}

/// `POST /v1/chat/compact`：手动压缩指定助理的对话上下文（把早期历史摘要后替换，保留近期原文）。
async fn chat_compact_handler(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<ChatCompactBody>,
) -> ApiResult {
    let bot_id = req
        .bot_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("default")
        .to_string();
    let outcome = crate::runtime::chat::compact_bot_context(&st.runtime, &bot_id, st.offline)
        .await
        .map_err(internal)?;
    api_ok(outcome)
}

async fn task_list(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<TaskListQuery>,
) -> ApiResult {
    let brief = q.brief.as_deref() == Some("1");
    let views = db({
        let store = st.runtime.store.clone();
        move || -> crate::error::Result<Vec<TaskView>> {
            let tasks = if brief {
                // 预览只留 160 字，全文（prompt 根本不进视图）读出来是白付的。
                store.list_tasks_light(LIST_LIMIT, Some(TASK_BRIEF_PREVIEW_CHARS))?
            } else {
                store.list_tasks(Some(LIST_LIMIT))?
            };
            Ok(task_views(&store, &tasks, brief))
        }
    })
    .await?;
    api_ok(TaskList { tasks: views })
}

/// `brief=1` 时从库里取出的 `result` 字符数：`TaskView::brief_from` 截到 160 字，
/// 多取一些是为了让「超出 160 字」的判断与读全文时一致。
const TASK_BRIEF_PREVIEW_CHARS: usize = 200;

/// `task.inbox`: privacy-minimized run items for the UI; no prompt, parameters, result, or error body.
async fn task_inbox(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    let records = db({
        let store = st.runtime.store.clone();
        move || store.run_inbox(100)
    })
    .await?;
    let items = records
        .iter()
        .map(crate::api::TaskInboxItem::from)
        .collect();
    api_ok(crate::api::TaskInbox { items })
}

/// 任务列表视图：活动态任务（排队 / 运行 / 等确认）附上最近一步活动事件。
///
/// 会话页灵动岛按它显示「正在运行命令 / 读取文件 / 联网搜索」，等确认时是
/// `approval_requested`；终态任务不查——它们不再「在执行」，执行记录走
/// `audit.list`。只对活动态任务查（通常 0–几个），不让 2s 轮询为整页任务
/// 各查一次。
fn task_views(
    store: &crate::store::Store,
    tasks: &[crate::runtime::task::Task],
    brief: bool,
) -> Vec<TaskView> {
    tasks
        .iter()
        .map(|t| {
            let mut view = if brief {
                TaskView::brief_from(t)
            } else {
                TaskView::from(t)
            };
            if matches!(
                t.state,
                crate::runtime::task::TaskState::Queued
                    | crate::runtime::task::TaskState::Running
                    | crate::runtime::task::TaskState::WaitingApproval
            ) {
                view.activity = store
                    .last_activity(&t.id)
                    .ok()
                    .flatten()
                    .and_then(|e| crate::api::TaskActivityView::from_event(&e));
            }
            view
        })
        .collect()
}

#[cfg(test)]
mod task_activity_tests {
    use super::*;
    use crate::runtime::task::{EventKind, Task, TaskState};

    #[test]
    fn activity_rides_on_active_tasks_only() {
        let store = crate::store::Store::in_memory().expect("memory store");
        let mut task = Task::new("bot:b1:整理报告", "整理报告");
        store.insert_task(&task).expect("insert");
        store
            .append_event(
                &task.id,
                EventKind::ToolStarted {
                    tool: "bash".into(),
                    idempotency_key: "k1".into(),
                    params_hash: "h1".into(),
                },
            )
            .expect("started");
        let views = task_views(&store, std::slice::from_ref(&task), true);
        let step = views[0].activity.as_ref().expect("活动态任务带最近一步");
        assert_eq!(step.kind, "tool_started");
        assert_eq!(step.tool.as_deref(), Some("bash"));
        assert!(step.ok.is_none());
        assert!(step.seq > 0, "活动行带事件序号");

        // 终态任务不再「在执行」：不带活动行（执行记录走 audit.list）。
        task.state = TaskState::Succeeded;
        let views = task_views(&store, std::slice::from_ref(&task), true);
        assert!(views[0].activity.is_none());
    }

    #[test]
    fn approval_request_is_an_activity_step() {
        let store = crate::store::Store::in_memory().expect("memory store");
        let task = Task::new("bot:b1:发邮件", "发邮件");
        store.insert_task(&task).expect("insert");
        store
            .append_event(
                &task.id,
                EventKind::ApprovalRequested {
                    approval_id: "a1".into(),
                },
            )
            .expect("approval");
        let views = task_views(&store, std::slice::from_ref(&task), false);
        let step = views[0].activity.as_ref().expect("approval activity");
        assert_eq!(step.kind, "approval_requested");
        assert!(step.tool.is_none());
        assert!(step.ok.is_none());
    }

    #[test]
    fn stale_preview_is_a_non_retryable_conflict_response() {
        let (status, Json(body)) = collab_store_error("preview_stale:预览已过期，请重新预览");
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(body["status"], "err");
        assert_eq!(body["error"]["code"], "preview_stale");
        assert_eq!(body["error"]["retryable"], false);
        assert_eq!(body["schema_version"], CONTRACT_VERSION);
    }
}

#[derive(serde::Deserialize)]
struct TaskListQuery {
    /// `brief=1`：`result` 截为预览（契约加法；详情走 `task.show`）。
    brief: Option<String>,
}

#[derive(serde::Deserialize)]
struct IdQuery {
    id: String,
}

#[derive(serde::Deserialize)]
struct BillingCheckoutQuery {
    /// plus / pro / ultra；空 = 走 Worker 的缺省收款链接。
    plan: Option<String>,
}

#[derive(serde::Deserialize)]
struct BillingStatusQuery {
    refresh: Option<bool>,
}

async fn task_show(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<IdQuery>,
) -> ApiResult {
    let task = st.runtime.store.get_task(&q.id).map_err(internal)?;
    match task {
        Some(t) => api_ok(TaskView::from(&t)),
        None => Err(not_found("任务不存在")),
    }
}

#[derive(serde::Deserialize)]
struct TaskDepReq {
    pub parent_id: String,
    pub child_id: String,
    #[serde(default = "default_dep_kind")]
    pub kind: String,
}

fn default_dep_kind() -> String {
    "fanout".into()
}

/// `task.dep`：建立 DAG 依赖边（父 → 子）。拒绝自依赖与环。
async fn task_dep(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<TaskDepReq>,
) -> ApiResult {
    if req.kind != "fanout" && req.kind != "join" {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "bad_request",
            "未知的依赖类型（可用：fanout / join）",
        ));
    }
    st.runtime
        .store
        .add_task_dep(
            &req.parent_id,
            &req.child_id,
            &req.kind,
            crate::util::now_ms(),
        )
        .map_err(|e| err_json(StatusCode::BAD_REQUEST, "bad_dep", &e.to_string()))?;
    api_ok(serde_json::json!({
        "parent_id": req.parent_id,
        "child_id": req.child_id,
        "kind": req.kind,
    }))
}

/// `task.schedule`：跑一轮 DAG 调度（准入判定 + 失败传播）。
///
/// 确定性规则，归属见 ADR-0009；只判定与传播，**不执行**任务。
async fn task_schedule(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    let outcome = crate::runtime::scheduler::Scheduler::new(&st.runtime.store)
        .tick()
        .map_err(internal)?;
    api_ok(serde_json::json!({
        "admitted": outcome.admitted,
        "propagated": outcome.propagated,
        "waiting": outcome.waiting,
        "settled": outcome.settled,
    }))
}

/// `task.graph`：某任务的 DAG 视图（父/子/是否可准入）。
async fn task_graph(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<IdQuery>,
) -> ApiResult {
    let store = &st.runtime.store;
    let parents = store.task_parents(&q.id).map_err(internal)?;
    let children = store.task_children(&q.id).map_err(internal)?;
    let admissible = crate::runtime::scheduler::Scheduler::new(store)
        .is_admissible(&q.id)
        .map_err(internal)?;
    api_ok(serde_json::json!({
        "task_id": q.id,
        "admissible": admissible,
        "parents": parents,
        "children": children,
    }))
}

#[derive(serde::Deserialize)]
struct ScheduleSaveReq {
    id: Option<String>,
    title: String,
    prompt: String,
    bot_id: Option<String>,
    cron_expr: String,
    enabled: Option<bool>,
}

#[derive(serde::Deserialize)]
struct ScheduleDeleteReq {
    id: String,
}

#[derive(serde::Deserialize)]
struct ScheduleToggleReq {
    id: String,
    enabled: bool,
}

/// `GET /v1/schedules` —— 列出全部持久化定时任务。
async fn schedules_list(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    let schedules = db({
        let store = st.runtime.store.clone();
        move || store.list_scheduled_tasks()
    })
    .await?;
    api_ok(serde_json::json!({ "schedules": schedules }))
}

/// `POST /v1/schedules/save` —— 新建或编辑定时任务，校验 Cron 并重算下次触发时间。
async fn schedules_save(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<ScheduleSaveReq>,
) -> ApiResult {
    let title = req.title.trim().to_string();
    let prompt = req.prompt.trim().to_string();
    let cron_expr = req.cron_expr.trim().to_string();
    if title.is_empty() || prompt.is_empty() {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "bad_request",
            "定时任务名称与执行内容不能为空",
        ));
    }
    crate::runtime::scheduler::validate_cron(&cron_expr).map_err(bad_request)?;
    let now_ms = crate::util::now_ms();
    let enabled = req.enabled.unwrap_or(true);
    let next_run_at = if enabled {
        Some(crate::runtime::scheduler::next_fire_ms(&cron_expr, now_ms).map_err(bad_request)?)
    } else {
        None
    };
    let req_id = req
        .id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let req_bot = req
        .bot_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let item = db({
        let store = st.runtime.store.clone();
        move || {
            let existing = match &req_id {
                Some(id) => store.get_scheduled_task(id)?,
                None => None,
            };
            let item = crate::store::ScheduledTask {
                id: req_id.unwrap_or_else(|| format!("sch_{}", uuid::Uuid::now_v7())),
                title,
                prompt,
                bot_id: req_bot.or_else(|| existing.as_ref().and_then(|e| e.bot_id.clone())),
                cron_expr,
                enabled,
                next_run_at,
                last_run_at: existing.as_ref().and_then(|e| e.last_run_at),
                last_task_id: existing.as_ref().and_then(|e| e.last_task_id.clone()),
                created_at: existing.as_ref().map_or(now_ms, |e| e.created_at),
                updated_at: now_ms,
            };
            store.upsert_scheduled_task(&item)?;
            Ok(item)
        }
    })
    .await?;
    api_ok(serde_json::json!({ "schedule": item }))
}

/// `POST /v1/schedules/delete` —— 删除定时任务。
async fn schedules_delete(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<ScheduleDeleteReq>,
) -> ApiResult {
    let id = req.id.trim().to_string();
    if id.is_empty() {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "bad_request",
            "缺少定时任务 id",
        ));
    }
    let deleted = db({
        let store = st.runtime.store.clone();
        move || store.delete_scheduled_task(&id)
    })
    .await?;
    api_ok(serde_json::json!({ "deleted": deleted }))
}

/// `POST /v1/schedules/toggle` —— 启停定时任务（启用时重算下次触发时间）。
async fn schedules_toggle(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<ScheduleToggleReq>,
) -> ApiResult {
    let id = req.id.trim().to_string();
    if id.is_empty() {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "bad_request",
            "缺少定时任务 id",
        ));
    }
    let enabled = req.enabled;
    let now_ms = crate::util::now_ms();
    let store = st.runtime.store.clone();
    let existing = db({
        let store = store.clone();
        let id = id.clone();
        move || store.get_scheduled_task(&id)
    })
    .await?;
    let Some(mut item) = existing else {
        return Err(not_found("定时任务不存在"));
    };
    item.enabled = enabled;
    item.updated_at = now_ms;
    item.next_run_at = if enabled {
        Some(
            crate::runtime::scheduler::next_fire_ms(&item.cron_expr, now_ms)
                .map_err(bad_request)?,
        )
    } else {
        None
    };
    let saved = db({
        let item_to_save = item.clone();
        move || {
            store.upsert_scheduled_task(&item_to_save)?;
            Ok(item_to_save)
        }
    })
    .await?;
    api_ok(serde_json::json!({ "schedule": saved }))
}

#[derive(serde::Deserialize)]
struct TaskActionReq {
    pub task_id: String,
}

async fn task_cancel(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<TaskActionReq>,
) -> ApiResult {
    let task = st.runtime.cancel_task(&req.task_id).map_err(internal)?;
    api_ok(TaskView::from(&task))
}

async fn task_steer(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<TaskActionReq>,
) -> ApiResult {
    let task = st.runtime.steer_task(&req.task_id).map_err(internal)?;
    api_ok(TaskView::from(&task))
}

/// `task.continue`：把一条新消息并入已有任务续跑（同一 session）。
/// 与 `task.run` 一样后台执行；轮询口径一致（`task.list` / `task.show`）。
async fn task_continue(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<TaskContinue>,
) -> ApiResult {
    if req.message.trim().is_empty() {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "invalid_request",
            "message 不能为空",
        ));
    }
    let rt = Arc::clone(&st.runtime);
    let rt_spawn = Arc::clone(&rt);
    let task_id = req.task_id.clone();
    let message = req.message.clone();
    let offline = st.offline;
    if rt.store.get_task(&task_id).map_err(internal)?.is_none() {
        return Err(err_json(StatusCode::NOT_FOUND, "not_found", "任务不存在"));
    }
    tokio::spawn(async move {
        if let Err(e) = rt_spawn
            .continue_task(&task_id, &message, offline, None)
            .await
        {
            tracing::warn!(target: "pally::api", task = %task_id, "任务续跑失败：{e}");
        }
    });
    let task = rt
        .store
        .get_task(&req.task_id)
        .map_err(internal)?
        .ok_or_else(|| internal(crate::error::Error::store("任务不存在")))?;
    api_ok(TaskCreated {
        task: TaskView::from(&task),
    })
}

/// `task.session.clear`：删除该任务的对话 session JSONL（running 拒绝）。
async fn task_session_clear(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<TaskSessionClear>,
) -> ApiResult {
    let cleared = st
        .runtime
        .clear_task_session(&req.task_id)
        .map_err(internal)?;
    api_ok(TaskSessionCleared {
        task_id: req.task_id,
        cleared,
    })
}

/// `task.resume`：人工恢复 `interrupted` 任务（显式动作，不自动重放）。
async fn task_resume(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<TaskActionReq>,
) -> ApiResult {
    let task_id = st
        .runtime
        .store
        .resolve_task_id(&req.task_id)
        .map_err(internal)?;
    let task = st.runtime.resume(&task_id).map_err(internal)?;
    api_ok(TaskView::from(&task))
}

/// `task.abandon`：放弃 `interrupted` 任务（终态 `cancelled`）。
async fn task_abandon(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<TaskActionReq>,
) -> ApiResult {
    let task = st.runtime.abandon(&req.task_id).map_err(internal)?;
    api_ok(TaskView::from(&task))
}

async fn audit_list(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<IdQuery>,
) -> ApiResult {
    let events = db({
        let store = st.runtime.store.clone();
        let id = q.id.clone();
        move || store.events(&id, None, Some(LIST_LIMIT))
    })
    .await?
    .iter()
    .map(EventView::from)
    .collect::<Vec<_>>();
    api_ok(events)
}

// ---------- 同步续传（P1.3）----------

#[derive(serde::Deserialize)]
struct SyncEventsQuery {
    /// 从这个**全局序号**之后取；缺省 = 服务器记录的该客户端游标。
    after: Option<u64>,
    limit: Option<usize>,
}

/// `sync.events`：跨任务全局事件流（按 created_at, task_id, seq 有序）。
///
/// 客户端按 `event_id` 去重（created_at 同毫秒排序不保证跨实现稳定），
/// 消费完 `POST /v1/sync/ack`。`after` 缺省从服务端游标续传——断线重连
/// 不需要客户端记任何东西（NFR-REL-1）。
/// `sync.latest`：全局事件流里最新一条的 `event_id`（无事件 → `null`）。
///
/// 客户端拿它做**轻量探测**：与上一轮相同就不重拉列表。用 `sync/events?limit=1`
/// 是不行的——那是升序偏移分页，`limit=1` 返回的是最旧一条。
async fn sync_latest(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    // 对话 feed 的最新 seq 与事件流是两个独立的量：壳的探测游标把两者拼在
    // 一起比对（ADR-0033——对话消息不写 task_events，避免审计流被聊天打满）。
    let (id, chat_seq) = db({
        let store = st.runtime.store.clone();
        move || store.sync_head()
    })
    .await?;
    api_ok(serde_json::json!({ "event_id": id, "chat_seq": chat_seq }))
}

/// `GET /v1/sync/terminal/stream` —— 任务终态的本地 SSE 推流。
///
/// 只推 `task.terminal`（task_id + state），不等快照轮询：宿主桥收到即可把
/// 会话尾部的「处理中」气泡收掉。事件本身已在 `task_events` 里，这里只是
/// 同一事务点的即时旁路，不重复落库、不带正文。
/// 广播队列落后时发 `task.terminal.resync`，桥据此重拉快照对齐。
async fn terminal_stream_handler(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
) -> Result<Sse<impl futures::Stream<Item = Result<SseEvent, Infallible>>>, ApiErr> {
    let rx = st.runtime.store.subscribe_terminal();
    let stream = futures::stream::unfold(rx, |mut rx| async move {
        match rx.recv().await {
            Ok(notice) => {
                let data = serde_json::json!({
                    "task_id": notice.task_id,
                    "state": notice.state,
                });
                let event = SseEvent::default()
                    .event("task.terminal")
                    .id(format!("{}:{}", notice.task_id, notice.state))
                    .data(data.to_string());
                Some((Ok(event), rx))
            }
            Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => {
                let event = SseEvent::default().event("task.terminal.resync").data("{}");
                Some((Ok(event), rx))
            }
            Err(tokio::sync::broadcast::error::RecvError::Closed) => None,
        }
    });
    Ok(Sse::new(stream).keep_alive(KeepAlive::default()))
}

async fn sync_events(
    Synced(client): Synced,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<SyncEventsQuery>,
) -> ApiResult {
    let after = match q.after {
        Some(a) => a,
        None => {
            db({
                let store = st.runtime.store.clone();
                let client = client.clone();
                move || store.sync_cursor(&client)
            })
            .await?
        }
    };
    let limit = q.limit.unwrap_or(LIST_LIMIT).min(LIST_LIMIT);
    let events = db({
        let store = st.runtime.store.clone();
        move || store.events_since(after, limit)
    })
    .await?;
    // 给每条事件附上**全局位置**（`after + i + 1`）：续传游标用它，
    // 而不是任务内 `seq`（两者在跨任务流里不是同一个量）。
    let views: Vec<EventView> = events
        .iter()
        .enumerate()
        .map(|(i, e)| {
            let mut v = EventView::from(e);
            v.position = Some(after + i as u64 + 1);
            v
        })
        .collect();
    api_ok(serde_json::json!({
        "after": after,
        "next_position": after + views.len() as u64,
        "events": views,
    }))
}

/// `sync.ack`：推进该客户端的续传游标。**只前进**：回退是旧连接的迟到
/// 重放或实现 bug，返回 409（NFR-REL-1 的服务端保障）。
async fn sync_ack(
    Synced(client): Synced,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<SyncAck>,
) -> ApiResult {
    // `db()` 把错误统一成 ApiErr（类型丢失），无法在 await 侧判别 409；
    // 闭包里把 ack 结果折叠成 Ok(accepted)，拒绝时带出当前游标（409 文案用）。
    let (accepted, cur, reason) = db({
        let store = st.runtime.store.clone();
        let client_id = client.clone();
        move || {
            let cur = store.sync_cursor(&client_id)?;
            match store.ack_sync(&client_id, req.position, crate::util::now_ms()) {
                Ok(()) => Ok((true, req.position, None)),
                Err(e) => Ok((false, cur, Some(e.to_string()))),
            }
        }
    })
    .await?;
    if accepted {
        api_ok(SyncAcked {
            client_id: client,
            position: cur,
        })
    } else {
        // 回退与越界是两种不同的错：回退=迟到重放，越界=实现 bug / 伪造。
        let reason = reason.unwrap_or_default();
        let code = if reason.contains("越界") {
            "cursor_ahead"
        } else {
            "cursor_regressed"
        };
        Err(err_json(StatusCode::CONFLICT, code, &reason))
    }
}

// ---------- 用量与成本（P1.7）----------

#[derive(serde::Deserialize)]
struct UsageQuery {
    /// 统计最近 N 天（默认 30）。
    days: Option<u32>,
}

/// `GET /v1/usage?days=N` —— 按 provider+model 聚合的用量与供应商自报成本。
/// 只含数字与模型标识（不含提示词/正文）。
async fn usage_summary(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<UsageQuery>,
) -> ApiResult {
    let days = q.days.unwrap_or(30).clamp(1, 3650);
    let since = crate::util::now_ms() - i64::from(days) * 86_400_000;
    let rows = db({
        let store = st.runtime.store.clone();
        move || store.usage_summary(since)
    })
    .await?;
    api_ok(serde_json::json!({ "days": days, "models": rows }))
}

#[derive(serde::Deserialize)]
struct UsageDailyQuery {
    /// 统计最近 N 个本地自然日，含今天（默认 105 = 15 周）。
    days: Option<u32>,
    /// 只算这个助理名下的任务（标题前缀 `bot:<id>:`）；缺省 = 全部任务。
    bot: Option<String>,
}

/// 本地「今天往前数 `days_back` 天」那一天 0 点的毫秒时间戳。按天聚合的窗口
/// 要落在自然日边界上，否则最早一天只算到半天。
fn local_day_start_ms(days_back: u32) -> i64 {
    use chrono::TimeZone;
    let today = chrono::Local::now().date_naive();
    let day = today
        .checked_sub_days(chrono::Days::new(u64::from(days_back)))
        .unwrap_or(today);
    chrono::Local
        .from_local_datetime(&day.and_time(chrono::NaiveTime::MIN))
        .earliest()
        .map(|dt| dt.timestamp_millis())
        // 本地 0 点不存在（夏令时跳变）时退回滚动窗口，多取不少取。
        .unwrap_or_else(|| crate::util::now_ms() - i64::from(days_back + 1) * 86_400_000)
}

/// `GET /v1/usage/daily?days=N&bot=<id>` —— 按本地自然日聚合的用量（调用数 /
/// tokens / 供应商自报成本），日期升序；没有调用的日子不出行。
/// 只含数字（不含提示词/正文、不含模型标识）。
///
/// 响应另带 `context`（v1 加法）：该助理最近一次调用的上下文占用与最近
/// 12 次走势（`input + cache_read + cache_write`）；没有调用记录 = null。
async fn usage_daily(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<UsageDailyQuery>,
) -> ApiResult {
    let days = q.days.unwrap_or(105).clamp(1, 3650);
    let since = local_day_start_ms(days - 1);
    let bot = q.bot.filter(|b| !b.is_empty());
    let prefix = bot.as_ref().map(|b| format!("bot:{b}:"));
    // 前台聊天回合的用量记在 `chat:<bot>`（没有焦点任务时）；只按任务标题前缀
    // 过滤会把正常对话排除，上下文只剩后台任务的模型与窗口。
    let chat_task = bot.as_ref().map(|b| format!("chat:{b}"));
    let rows = db({
        let store = st.runtime.store.clone();
        let prefix = prefix.clone();
        let chat_task = chat_task.clone();
        move || store.usage_daily(since, prefix.as_deref(), chat_task.as_deref())
    })
    .await?;
    let ctx_rows = db({
        let store = st.runtime.store.clone();
        let prefix = prefix.clone();
        let chat_task = chat_task.clone();
        move || store.usage_context_recent(12, prefix.as_deref(), chat_task.as_deref())
    })
    .await?;
    let context = db({
        let rt = Arc::clone(&st.runtime);
        let bot_for_ctx = bot.clone();
        move || {
            Ok(crate::runtime::chat::build_context_snapshot(
                &rt,
                bot_for_ctx.as_deref(),
                &ctx_rows,
            ))
        }
    })
    .await?;
    api_ok(serde_json::json!({ "days": days, "bot": bot, "daily": rows, "context": context }))
}

// ---------- agent-browser 观察面（ADR-0027）----------

/// `GET /v1/browser/status` —— 本机是否装了 agent-browser 及版本
/// （`--version` 探测，3s 超时）。设置页「浏览器」启用块吃这份。
async fn browser_status(_auth: Authed) -> ApiResult {
    let (installed, version) = crate::browser::installed_status().await;
    api_ok(serde_json::json!({ "installed": installed, "version": version }))
}

/// `GET /v1/browser/sessions` —— 活跃浏览器会话与最新帧（观察面注册表快照，
/// 最近活跃在前；未安装 = 空数组）。`frame_path` 是 CLI 落盘的绝对路径，
/// 消费方（面板屏幕卡 / 宿主画中画）换名即破缓存。只含路径与元数据，帧字节不过 API。
async fn browser_sessions(_auth: Authed) -> ApiResult {
    api_ok(serde_json::json!({ "sessions": crate::browser::snapshot() }))
}

// ---------- agent-desktop 观察面（ADR-0030）----------

/// `GET /v1/desktop/status`（需鉴权）——本机是否装了 agent-desktop、版本与两个
/// macOS 权限（辅助功能 / 屏幕录制；权限键解析不到 = null 未知，诚实呈现）。
/// 设置页「桌面」启用块吃这份。
async fn desktop_status(_auth: Authed) -> ApiResult {
    let (installed, version, accessibility, screen_recording) =
        crate::desktop::installed_status().await;
    api_ok(serde_json::json!({
        "installed": installed,
        "version": version,
        "permissions": { "accessibility": accessibility, "screen_recording": screen_recording },
    }))
}

/// 原生专用的一键诊断。只返回状态类别、计数与固定恢复建议；探测错误正文不出 API。
async fn diagnostics_run(_auth: NativeOnly, State(st): State<Arc<ApiState>>) -> ApiResult {
    let mut checks = vec![DiagnosticCheckView {
        id: "local_service".into(),
        label: "本机服务".into(),
        status: DiagnosticStatus::Ok,
        summary: "本机 Pally 服务可响应".into(),
        recovery: None,
        action: None,
        resource_id: None,
    }];

    let relay_configured = st.runtime.config.relay_base().is_some();
    if !relay_configured {
        checks.push(DiagnosticCheckView {
            id: "relay".into(),
            label: "Relay".into(),
            status: DiagnosticStatus::NotConfigured,
            summary: "未配置 Relay；本机服务仍可独立使用".into(),
            recovery: None,
            action: None,
            resource_id: None,
        });
    } else {
        let relay_state = st
            .runtime
            .relay_state
            .load(std::sync::atomic::Ordering::Relaxed);
        let connected = relay_state == crate::relay_agent::STATUS_CONNECTED;
        let summary = match relay_state {
            crate::relay_agent::STATUS_CONNECTED => "Relay 隧道已连接",
            crate::relay_agent::STATUS_RETRYING => "Relay 隧道断开，正在自动重试",
            crate::relay_agent::STATUS_FAILED => "Relay 出站端启动失败",
            _ => "Relay 正在连接",
        };
        checks.push(DiagnosticCheckView {
            id: "relay".into(),
            label: "Relay".into(),
            status: if connected {
                DiagnosticStatus::Ok
            } else {
                DiagnosticStatus::Warning
            },
            summary: summary.into(),
            recovery: (!connected).then(|| {
                "服务会自动退避重连；持续失败时检查网络与 Relay 配置，再重启本机服务。".into()
            }),
            action: None,
            resource_id: None,
        });
    }

    let paired = st.runtime.list_devices().map_err(internal)?;
    let paired_count = paired
        .iter()
        .filter(|device| device.revoked_at.is_none())
        .count();
    checks.push(DiagnosticCheckView {
        id: "device_pairing".into(),
        label: "设备配对".into(),
        status: if paired_count == 0 {
            DiagnosticStatus::NotConfigured
        } else {
            DiagnosticStatus::Ok
        },
        summary: if paired_count == 0 {
            "暂无已配对设备".into()
        } else {
            format!("{paired_count} 台设备已配对")
        },
        recovery: (paired_count == 0).then(|| "如需连接其他设备，可启动现有设备配对流程。".into()),
        action: (paired_count == 0).then_some(DiagnosticAction::PairDevice),
        resource_id: None,
    });

    let connectors = Arc::clone(&st.runtime.connectors);
    let connector_results =
        futures::future::join_all(crate::connectors::supported().into_iter().map(|id| {
            let connectors = Arc::clone(&connectors);
            async move {
                let connected = connectors.enabled_ids().contains(&id);
                let available = if connected {
                    matches!(
                        tokio::time::timeout(
                            std::time::Duration::from_secs(8),
                            crate::connectors::probe(id, &connectors),
                        )
                        .await,
                        Ok(Ok(()))
                    )
                } else {
                    false
                };
                (id, connected, available)
            }
        }))
        .await;
    for (id, connected, available) in connector_results {
        let (status, summary, recovery, action) = if !connected {
            (
                DiagnosticStatus::NotConfigured,
                format!("{} 未连接", crate::connectors::label(id)),
                Some("在连接器设置中完成授权。".into()),
                Some(DiagnosticAction::ConnectConnector),
            )
        } else if available {
            (
                DiagnosticStatus::Ok,
                format!("{} 已连接并通过读取检查", crate::connectors::label(id)),
                None,
                None,
            )
        } else if crate::connectors::is_apple(id) {
            (
                DiagnosticStatus::Warning,
                format!(
                    "{} 已连接，但系统数据源读取失败",
                    crate::connectors::label(id)
                ),
                Some(
                    "检查 macOS「系统设置 > 隐私与安全性 > 自动化」中的 Pally 授权，再重新连接。"
                        .into(),
                ),
                Some(DiagnosticAction::ConnectConnector),
            )
        } else {
            (
                DiagnosticStatus::Warning,
                format!(
                    "{} 已连接，但邮箱凭据无法读取或 IMAP 不可达",
                    crate::connectors::label(id)
                ),
                Some("检查账号授权、Keychain 凭据和网络后重新连接。".into()),
                Some(DiagnosticAction::ConnectConnector),
            )
        };
        checks.push(DiagnosticCheckView {
            id: format!("connector:{id}"),
            label: crate::connectors::label(id).into(),
            status,
            summary,
            recovery,
            action,
            resource_id: Some(id.into()),
        });
    }

    let (installed, _version, accessibility, screen_recording) =
        crate::desktop::installed_status().await;
    if !installed {
        checks.push(DiagnosticCheckView {
            id: "system_permissions".into(),
            label: "桌面系统权限".into(),
            status: DiagnosticStatus::NotApplicable,
            summary: "未安装 agent-desktop，这组权限检查不适用".into(),
            recovery: None,
            action: None,
            resource_id: None,
        });
    } else {
        for (id, label, value) in [
            ("system.accessibility", "辅助功能", accessibility),
            ("system.screen_recording", "屏幕录制", screen_recording),
        ] {
            let (status, summary, recovery) = match value {
                Some(true) => (DiagnosticStatus::Ok, format!("{label}已授权"), None),
                Some(false) => (
                    DiagnosticStatus::Warning,
                    format!("{label}未授权"),
                    Some("在系统设置 > 隐私与安全性中为 agent-desktop 授权，然后重新检查。".into()),
                ),
                None => (
                    DiagnosticStatus::Unknown,
                    format!("无法读取{label}状态"),
                    Some("确认 agent-desktop 已安装并运行，再重新检查。".into()),
                ),
            };
            checks.push(DiagnosticCheckView {
                id: id.into(),
                label: label.into(),
                status,
                summary,
                recovery,
                action: None,
                resource_id: None,
            });
        }
    }

    api_ok(DiagnosticsView {
        generated_at: crate::util::now_ms(),
        checks,
    })
}

/// `GET /v1/desktop/sessions`（需鉴权）——agent-desktop 观察面的活跃目标
/// （最近活跃在前；未装 / 最近没有桌面工具调用 = 空数组）。形状与
/// `/v1/browser/sessions` 一致，宿主把两个来源合并进同一个 `browserSessions` 事件。
async fn desktop_sessions(_auth: Authed) -> ApiResult {
    api_ok(serde_json::json!({ "sessions": crate::desktop::snapshot() }))
}

// ---------- 主动服务建议（P1.4/P1.5）----------

async fn suggest_list(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<LimitQuery>,
) -> ApiResult {
    let list = db({
        let store = st.runtime.store.clone();
        move || store.list_suggestions("pending", q.limit.unwrap_or(LIST_LIMIT).min(LIST_LIMIT))
    })
    .await?
    .iter()
    .map(SuggestionView::from)
    .collect::<Vec<_>>();
    // merge_digest 是展示策略（同 source 是否合并渲染）——CLI 只把开关
    // 交给 UI，UI 层按它渲染（铁律 1：UI 不判定，但渲染形态归 UI）。
    api_ok(serde_json::json!({
        "merge_digest": st.runtime.notification_settings().merge_digest,
        "suggestions": list,
    }))
}

/// `suggest.decide`：accept 建任务 / dismiss 忽略。
///
/// **外部事件不能直接触发 R2/R3 工具**（PRD §7.2）：accept 只创建任务
/// （queued），任务执行照常过策略引擎——R2+ 停在 `waiting_approval`。
/// `notifications.pending`：桌面待投递通知（原生专用；模块拿不到）。
///
/// 免打扰与频率上限已在 `proactive.rs` 落库时判定，这里只读。
async fn notifications_pending(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<LimitQuery>,
) -> ApiResult {
    let limit = q.limit.unwrap_or(20).clamp(1, 200);
    let list = db({
        let store = st.runtime.store.clone();
        move || store.pending_notifications(limit)
    })
    .await?;
    // 宿主做快照差分时用这两项决定弹不弹审批 / 任务通知（设置页可改，
    // 判定点仍由 CLI 下发，宿主不自己拍）。
    let prefs = st.runtime.notification_settings();
    api_ok(serde_json::json!({
        "notifications": list,
        "prefs": {
            "notify_approvals": prefs.notify_approvals,
            "notify_tasks": prefs.notify_tasks,
        },
    }))
}

/// `notifications.settings` 的响应形状（原生专用）。
fn notification_settings_view(s: &crate::config::NotificationSettings) -> serde_json::Value {
    serde_json::json!({
        "notify_approvals": s.notify_approvals,
        "notify_tasks": s.notify_tasks,
        "merge_digest": s.merge_digest,
        "quiet_hours": s
            .quiet_hours
            .map(|(start, end)| serde_json::json!({ "start": start, "end": end })),
    })
}

/// `GET /v1/notifications/settings`：设置页「通知」分节的真实值。
async fn notifications_settings(_auth: NativeOnly, State(st): State<Arc<ApiState>>) -> ApiResult {
    api_ok(notification_settings_view(
        &st.runtime.notification_settings(),
    ))
}

#[derive(serde::Deserialize)]
struct NotificationSettingsBody {
    notify_approvals: Option<bool>,
    notify_tasks: Option<bool>,
    merge_digest: Option<bool>,
    /// 缺省 = 不改；`null` = 关闭免打扰；`{ start, end }` = UTC 整点小时窗口。
    quiet_hours: Option<serde_json::Value>,
}

/// `POST /v1/notifications/settings`：写 `config.toml` 的 `[proactive]` 并
/// 即时生效（与 `policy.mode` 同纪律：先落盘成功，再换运行时句柄）。
async fn notifications_settings_save(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<NotificationSettingsBody>,
) -> ApiResult {
    let mut next = st.runtime.notification_settings();
    if let Some(v) = req.notify_approvals {
        next.notify_approvals = v;
    }
    if let Some(v) = req.notify_tasks {
        next.notify_tasks = v;
    }
    if let Some(v) = req.merge_digest {
        next.merge_digest = v;
    }
    match req.quiet_hours {
        None => {}
        Some(serde_json::Value::Null) => next.quiet_hours = None,
        Some(v) => match (v["start"].as_u64(), v["end"].as_u64()) {
            (Some(start), Some(end)) if start <= 23 && end <= 23 => {
                next.quiet_hours = Some((start as u8, end as u8));
            }
            _ => {
                return Err(err_json(
                    StatusCode::BAD_REQUEST,
                    "bad_quiet_hours",
                    "quiet_hours 需要 { start, end }，且是 0–23 的 UTC 整点小时",
                ));
            }
        },
    }
    crate::config::Config::save_notification_settings(&st.runtime.config.data_dir, &next)
        .map_err(bad_request)?;
    st.runtime.set_notification_settings(next);
    api_ok(notification_settings_view(&next))
}

#[derive(serde::Deserialize)]
struct AckNotifications {
    ids: Vec<String>,
}

/// `notifications.ack`：桌面弹完通知后确认投递；重复 ack 幂等。
async fn notifications_ack(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<AckNotifications>,
) -> ApiResult {
    let acked = db({
        let store = st.runtime.store.clone();
        let ids = req.ids.clone();
        move || store.ack_notifications(&ids, crate::util::now_ms())
    })
    .await?;
    api_ok(serde_json::json!({ "acked": acked }))
}

async fn suggest_decide(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<SuggestDecide>,
) -> ApiResult {
    if req.decision != "accept" && req.decision != "dismiss" {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "bad_decision",
            "decision 只接受 accept/dismiss",
        ));
    }
    let status = if req.decision == "accept" {
        "accepted"
    } else {
        "dismissed"
    };
    let decided = db({
        let store = st.runtime.store.clone();
        move || store.decide_suggestion(&req.id, status, crate::util::now_ms())
    })
    .await?;
    let Some(s) = decided else {
        return Err(not_found("建议不存在或已决定"));
    };
    let _ = st
        .runtime
        .store
        .append_system_note(&format!("proactive: 建议 {} 已 {}", s.id, status));

    // 反思提案（source=reflection:*，任务后自我复盘产出）：accept = 直接应用
    // ——soul 追加到提案挂的 bot、memory 落长期记忆库；不建任务。这类提案的
    // 「动作」本身就是 R1 级本地写，用户点 accept 即显式批准（人审门槛）。
    if req.decision == "accept" && s.source.starts_with("reflection:") {
        let applied = match s.source.as_str() {
            "reflection:soul" => st
                .runtime
                .store
                .soul_append(&s.ext_id, &s.detail)
                .map(|_| ()),
            "reflection:memory" => {
                let store = &st.runtime.store;
                match store.get_task(&s.ext_id) {
                    Ok(Some(task)) => {
                        if let Some(agent_id) = crate::runtime::bot_id_from_title(&task.title) {
                            store.agent_register(&agent_id, "").and_then(|_| {
                                store
                                    .memory_save_for_agent(&s.detail, &agent_id, Some(&task.id))
                                    .map(|_| ())
                            })
                        } else {
                            store.memory_save(&s.detail).map(|_| ())
                        }
                    }
                    Ok(None) => Err(crate::error::Error::store("反思提案关联任务不存在")),
                    Err(error) => Err(error),
                }
            }
            _ => Err(crate::error::Error::store("未知反思提案类型")),
        };
        return match applied {
            Ok(()) => {
                let _ = st.runtime.store.append_system_note(&format!(
                    "reflection: 提案 {} 已应用（{}）",
                    s.id, s.source
                ));
                api_ok(SuggestDecided {
                    id: s.id,
                    status: status.to_string(),
                    task: None,
                })
            }
            Err(e) => Err(err_json(
                StatusCode::INTERNAL_SERVER_ERROR,
                "reflection_apply",
                &e.to_string(),
            )),
        };
    }

    let task = if req.decision == "accept" {
        match st.runtime.create_task(
            &format!("{}（来自主动建议 {}）", s.detail, s.id),
            Some(&s.title),
        ) {
            Ok(t) => Some(TaskView::from(&t)),
            Err(e) => {
                return Err(err_json(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "task_create",
                    &e.to_string(),
                ))
            }
        }
    } else {
        None
    };
    api_ok(SuggestDecided {
        id: s.id,
        status: status.to_string(),
        task,
    })
}

async fn approval_list(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<IdQuery>,
) -> ApiResult {
    let list = st
        .runtime
        .approvals
        .pending(&q.id)
        .map_err(internal)?
        .iter()
        .map(ApprovalView::from)
        .collect::<Vec<_>>();
    api_ok(list)
}

/// `approval.decide`（P0.11：宿主原生界面发起）。
///
/// 授权复核 + 任务恢复走 `runtime::approve_and_resume`，待决请求的真正执行
/// 走 `runtime::execute_pending_approval`（后台）——与终端 `approval grant`
/// 共用同一份实现；本 handler 只保留 API 层的 R3 二次认证检查。
async fn approval_decide(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<ApprovalDecide>,
) -> ApiResult {
    let Some(ap) = st
        .runtime
        .approvals
        .get(&req.approval_id)
        .map_err(internal)?
    else {
        return Err(not_found("审批请求不存在"));
    };

    if !req.approved {
        // 拒绝：审批置 denied，任务转 rejected。
        let decided = st
            .runtime
            .reject_approval(&ap.id, req.reason.as_deref())
            .map_err(internal)?;
        return api_ok(decided);
    }

    // R3 必须带二次认证（由宿主原生界面采集，不经 TSX 沙箱）。
    if ap.risk.requires_second_factor() && req.second_factor.is_none() {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "second_factor_required",
            "R3 动作需要二次认证",
        ));
    }

    // 授权 + 恢复任务（同步），随后后台执行那次被挡住的调用。
    let decided = st.runtime.approve_and_resume(&ap.id).map_err(internal)?;
    // 过期审批不恢复、不执行（approve_and_resume 已保证）；只对真正批准的执行。
    if decided.status == crate::approval::ApprovalStatus::Approved {
        let rt = Arc::clone(&st.runtime);
        let ap_id = ap.id.clone();
        tokio::spawn(async move {
            match rt.execute_pending_approval(&ap_id).await {
                Ok(Some(_)) => {}
                Ok(None) => {
                    // 已确认完成 / 已批准但未派发：不制造无执行体的 running。
                    tracing::info!(target: "pally::api", approval = %ap_id, "审批无待执行体的副作用，任务保持人工恢复态");
                }
                Err(e) => {
                    tracing::warn!(target: "pally::api", approval = %ap_id, "审批后续执行失败：{e}");
                }
            }
        });
    }

    api_ok(decided)
}

/// `ask.pending`（Pally Kit，ADR-0047）：ask_user 的待答问题（宿主桥快照
/// 与设置页的问答卡同源）。问题不落盘：重启即消失。
async fn ask_pending(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    api_ok(st.runtime.ask_hub.pending())
}

/// `ask.answer`（Pally Kit，ADR-0047）：回答一条 ask_user 问题。
/// selector / confirm 带 values，input 带 text；问题不存在（已答 / 取消 /
/// 重启丢失）返回 `answered: false`，不报错。
async fn ask_answer(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<AskAnswerReq>,
) -> ApiResult {
    let answered = st
        .runtime
        .ask_hub
        .answer(&req.request_id, req.values, req.text);
    api_ok(serde_json::json!({ "answered": answered }))
}

async fn secret_status(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    let status = st.runtime.secret_status().map_err(internal)?;
    api_ok(status)
}

async fn secret_set(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<SecretSet>,
) -> ApiResult {
    let status = st
        .runtime
        .set_model_key(&req.value)
        .map_err(internal)
        .and_then(|()| st.runtime.secret_status().map_err(internal))?;
    api_ok(status)
}

async fn secret_clear(_auth: NativeOnly, State(st): State<Arc<ApiState>>) -> ApiResult {
    st.runtime.clear_model_key().map_err(internal)?;
    Ok(Json(serde_json::json!({
        "status": "ok",
        "data": { "cleared": true },
        "schema_version": CONTRACT_VERSION,
    })))
}

// ---------- 设备与连接票据（P0.12 最小控制面）----------

async fn device_register(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<DeviceRegister>,
) -> ApiResult {
    // device.* 高危：只由宿主原生界面 / 终端发起
    let (record, secret) = st
        .runtime
        .register_device(req.name.trim())
        .map_err(internal)?;
    api_ok(DeviceRegistered {
        device_id: record.id,
        device_secret: secret,
        name: record.name,
        created_at: record.created_at,
    })
}

async fn device_pair_start(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<DevicePairStart>,
) -> ApiResult {
    let invite = crate::device::pairing::create(&st.runtime, req.name.trim())
        .await
        .map_err(internal)?;
    api_ok(DevicePairStarted {
        pairing_url: invite.pairing_url,
        expires_at: invite.expires_at,
    })
}

async fn device_list(_auth: NativeOnly, State(st): State<Arc<ApiState>>) -> ApiResult {
    let list = st
        .runtime
        .list_devices()
        .map_err(internal)?
        .iter()
        .map(|d| DeviceView {
            id: d.id.clone(),
            name: d.name.clone(),
            created_at: d.created_at,
            revoked_at: d.revoked_at,
            last_seen: d.last_seen,
            device_pubkey: d.device_pubkey.clone(),
        })
        .collect::<Vec<_>>();
    api_ok(list)
}

async fn device_revoke(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<DeviceRevoke>,
) -> ApiResult {
    st.runtime.revoke_device(&req.device_id).map_err(internal)?;
    Ok(Json(serde_json::json!({
        "status": "ok",
        "data": { "revoked": req.device_id },
        "schema_version": CONTRACT_VERSION,
    })))
}

// ---------- 模型配置一键导入（P0.13）----------

/// 扫描本机其他工具（pi / OpenCode / Codex）的模型配置。结果不含密钥。
/// 读别人的配置属敏感读：与 approval/secret 同纪律，原生专用。
async fn model_import_scan(_auth: NativeOnly, State(st): State<Arc<ApiState>>) -> ApiResult {
    // 扫描要读本机多个工具的配置文件（fs 阻塞），挪出 async 线程。
    let items = db({
        let rt = Arc::clone(&st.runtime);
        move || rt.scan_model_imports()
    })
    .await?;
    api_ok(items)
}

/// 应用一条导入：**总是建档**（命名 Key 条目 + `model_profiles` 行，供各助理
/// 指派）；`set_default` 缺省 true 时再切全局默认（写 config.toml + 运行时覆盖，
/// 免重启生效）。响应的 `provider/id/base_url` 即导入后的模型选择。
async fn model_import_apply(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<ModelImportApply>,
) -> ApiResult {
    let sel = st
        .runtime
        .apply_model_import(&req.id, req.set_default.unwrap_or(true))
        .map_err(internal)?;
    api_ok(ModelImported {
        provider: sel.provider,
        id: sel.id,
        base_url: sel.base_url,
    })
}

/// `model.profiles`：全局默认 + 各助理可指派的模型 Profile 清单。
/// 均不含密钥；需鉴权（读自己实例的配置，不强制原生专用）。
async fn model_profiles(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    api_ok(st.runtime.model_profiles().map_err(internal)?)
}

#[derive(serde::Deserialize)]
struct SoulQuery {
    /// 助理 id（标题前缀 `bot:<id>:` 的归属口径）。
    bot: String,
}

/// `GET /v1/soul?bot=<id>` —— 读一个助理的 Soul 底稿；没有 = `content: null`。
async fn soul_get(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<SoulQuery>,
) -> ApiResult {
    let content = db({
        let store = st.runtime.store.clone();
        let bot = q.bot.clone();
        move || store.soul_get(&bot)
    })
    .await?;
    api_ok(serde_json::json!({ "bot": q.bot, "content": content }))
}

#[derive(serde::Deserialize)]
struct SoulSet {
    bot: String,
    /// 全文覆盖（UI 编辑器保存）；空串 = 清空（删行，回到无人格底稿）。
    content: String,
}

/// `POST /v1/soul/set { bot, content }` —— 写 / 覆盖 / 清空一个助理的 Soul。
/// 模型的自我追加走任务内的 `soul_note` 工具，不经本端点。
async fn soul_set(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<SoulSet>,
) -> ApiResult {
    let bot = req.bot.trim().to_string();
    if bot.is_empty() {
        return Err(err_json(StatusCode::BAD_REQUEST, "bad_request", "缺少 bot"));
    }
    db({
        let store = st.runtime.store.clone();
        let bot = bot.clone();
        move || store.soul_set(&bot, &req.content)
    })
    .await?;
    api_ok(serde_json::json!({ "ok": true, "bot": bot }))
}

/// 跨 agent 扩展导入扫描：读本机其他工具的 skill 目录与 MCP 配置（fs 阻塞），
/// 挪出 async 线程。结果不含密钥值，原生专用（同模型导入纪律）。
async fn import_scan(_auth: NativeOnly, State(st): State<Arc<ApiState>>) -> ApiResult {
    let items = db({
        let rt = Arc::clone(&st.runtime);
        move || rt.scan_ext_imports()
    })
    .await?;
    api_ok(items)
}

/// 应用一条扩展导入：skill 软链迁移 / MCP 合并进 mcp.json；只增不覆盖。
async fn import_apply(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<ExtImportApply>,
) -> ApiResult {
    let applied = db({
        let rt = Arc::clone(&st.runtime);
        let id = req.id.clone();
        move || rt.apply_ext_import(&id)
    })
    .await?;
    api_ok(applied)
}

// ---- MCP 配置 + 技能（设置页；契约 v1 加法）----

#[derive(serde::Deserialize)]
struct McpServerSaveBody {
    name: String,
    #[serde(default)]
    command: Option<String>,
    #[serde(default)]
    args: Vec<String>,
    #[serde(default)]
    env: std::collections::BTreeMap<String, String>,
    #[serde(default)]
    url: Option<String>,
    #[serde(default)]
    headers: std::collections::BTreeMap<String, String>,
}

#[derive(serde::Deserialize)]
struct McpNameBody {
    name: String,
}

fn bad_request(e: crate::error::Error) -> ApiErr {
    err_json(StatusCode::BAD_REQUEST, "bad_request", &e.to_string())
}

async fn mcp_servers(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    api_ok(crate::mcp::list_servers(&st.runtime.config.data_dir))
}

async fn mcp_server_save(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(b): Json<McpServerSaveBody>,
) -> ApiResult {
    let cfg = crate::mcp::ServerCfg {
        command: b.command,
        args: b.args,
        env: b.env,
        url: b.url,
        headers: b.headers,
    };
    crate::mcp::save_server(&st.runtime.config.data_dir, &b.name, cfg).map_err(bad_request)?;
    api_ok(serde_json::json!({ "ok": true }))
}

async fn mcp_server_remove(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(b): Json<McpNameBody>,
) -> ApiResult {
    let removed =
        crate::mcp::remove_server(&st.runtime.config.data_dir, &b.name).map_err(bad_request)?;
    api_ok(serde_json::json!({ "removed": removed }))
}

async fn mcp_test(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(b): Json<McpNameBody>,
) -> ApiResult {
    // `test_server` 全程同步（stdio 路径 `recv_timeout` 最长 60s、HTTP 路径走
    // `off_runtime` 阻塞线程）：放进 async handler 会钉住一个 tokio worker，
    // 对无响应 server 点几次「测试」即拖慢全部 IPC。与启动预热同口径走阻塞线程池。
    let data_dir = st.runtime.config.data_dir.clone();
    let name = b.name.clone();
    let tools = tokio::task::spawn_blocking(move || crate::mcp::test_server(&data_dir, &name))
        .await
        .map_err(|e| {
            internal(crate::error::Error::config(format!(
                "mcp 测试任务失败：{e}"
            )))
        })?
        .map_err(internal)?;
    api_ok(serde_json::json!({ "tools": tools }))
}

#[derive(serde::Deserialize)]
struct SkillSaveBody {
    #[serde(default)]
    id: Option<String>,
    name: String,
    #[serde(default)]
    instructions: String,
    #[serde(default)]
    enabled: bool,
}

#[derive(serde::Deserialize)]
struct SkillIdBody {
    id: String,
}

#[derive(serde::Deserialize)]
struct SkillToggleBody {
    id: String,
    enabled: bool,
}

async fn skills_list(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    api_ok(crate::skills::load_all(&st.runtime.config.data_dir))
}

#[derive(Deserialize)]
struct MemoryListQuery {
    limit: Option<usize>,
}

async fn agent_register(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<AgentRegister>,
) -> ApiResult {
    let store = st.runtime.store.clone();
    let agent_id = req.agent_id;
    let name = req.name;
    let response_id = agent_id.clone();
    tokio::task::spawn_blocking(move || store.agent_register(&agent_id, &name))
        .await
        .map_err(|e| internal(Error::store(format!("后台线程失败：{e}"))))?
        .map_err(bad_request)?;
    st.runtime
        .select_agent_context(&response_id)
        .map_err(bad_request)?;
    api_ok(serde_json::json!({ "registered": true, "agent_id": response_id }))
}

#[derive(Deserialize)]
struct AgentWorkspaceQuery {
    /// 助理 id（省略默认 `default`）。
    bot: Option<String>,
}

#[derive(Deserialize)]
struct AgentWorkspaceSet {
    bot: String,
    /// 目标工作目录绝对路径；`null` 或空串表示重置回默认工作区。
    #[serde(default)]
    work_dir: Option<String>,
}

/// `GET /v1/agent/workspace?bot=<id>` —— 查询指定助理当前生效的工作区。
async fn agent_workspace_get(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<AgentWorkspaceQuery>,
) -> ApiResult {
    let bot = q
        .bot
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("default")
        .to_string();
    let bound = db({
        let rt = Arc::clone(&st.runtime);
        let bot = bot.clone();
        move || rt.agent_work_dir(&bot)
    })
    .await?;
    let default_work_dir = absolute_path_string(&st.runtime.config.work_dir);
    let effective_work_dir = bound.clone().unwrap_or_else(|| default_work_dir.clone());
    api_ok(serde_json::json!({
        "bot": bot,
        "work_dir": bound,
        "effective_work_dir": effective_work_dir,
        "default_work_dir": default_work_dir,
        "is_custom": bound.is_some(),
    }))
}

#[derive(Deserialize)]
struct AgentWorkspaceFilesQuery {
    #[serde(default)]
    bot: Option<String>,
    #[serde(default)]
    q: Option<String>,
    #[serde(default)]
    limit: Option<usize>,
}

#[derive(Serialize)]
struct WorkspaceFileEntry {
    path: String,
    name: String,
    kind: &'static str,
}

fn should_skip_workspace_entry(name: &str) -> bool {
    matches!(
        name,
        ".git"
            | "node_modules"
            | "target"
            | "dist"
            | "build"
            | ".next"
            | ".nuxt"
            | ".venv"
            | "__pycache__"
            | ".idea"
            | ".vscode"
            | ".cache"
            | ".nsh"
            | ".DS_Store"
    )
}

fn collect_workspace_files(
    root: &std::path::Path,
    query: &str,
    limit: usize,
) -> Vec<WorkspaceFileEntry> {
    const MAX_DEPTH: usize = 4;
    const MAX_VISITED: usize = 1200;

    if !root.is_dir() || limit == 0 {
        return Vec::new();
    }

    let q_lower = query.trim().to_lowercase();
    let mut queue = std::collections::VecDeque::new();
    queue.push_back((root.to_path_buf(), String::new(), 0usize));

    let mut visited = 0usize;
    let mut scored: Vec<(u8, String, WorkspaceFileEntry)> = Vec::new();

    while let Some((dir, rel_prefix, depth)) = queue.pop_front() {
        if depth >= MAX_DEPTH || visited >= MAX_VISITED {
            break;
        }
        let Ok(read_dir) = std::fs::read_dir(&dir) else {
            continue;
        };
        let mut children: Vec<_> = read_dir.flatten().collect();
        children.sort_by_key(|e| e.file_name());

        for entry in children {
            if visited >= MAX_VISITED {
                break;
            }
            let Ok(ft) = entry.file_type() else {
                continue;
            };
            if ft.is_symlink() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if name.is_empty() || should_skip_workspace_entry(&name) {
                continue;
            }
            visited += 1;
            let is_dir = ft.is_dir();
            let is_file = ft.is_file();
            if !is_dir && !is_file {
                continue;
            }
            let rel_path = if rel_prefix.is_empty() {
                name.clone()
            } else {
                format!("{rel_prefix}/{name}")
            };

            if is_dir && depth + 1 < MAX_DEPTH {
                queue.push_back((entry.path(), rel_path.clone(), depth + 1));
            }

            let rank = if q_lower.is_empty() {
                if is_dir {
                    0
                } else {
                    1
                }
            } else {
                let name_lower = name.to_lowercase();
                let path_lower = rel_path.to_lowercase();
                if name_lower == q_lower {
                    0
                } else if name_lower.starts_with(&q_lower) {
                    1
                } else if name_lower.contains(&q_lower) {
                    2
                } else if path_lower.contains(&q_lower) {
                    3
                } else {
                    continue;
                }
            };

            scored.push((
                rank,
                rel_path.to_lowercase(),
                WorkspaceFileEntry {
                    path: rel_path,
                    name,
                    kind: if is_dir { "dir" } else { "file" },
                },
            ));
        }
    }

    scored.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
    scored
        .into_iter()
        .take(limit)
        .map(|(_, _, item)| item)
        .collect()
}

/// `GET /v1/agent/workspace/files?bot=<id>&q=<query>&limit=<n>` —— 列出助理当前工作区的目录与文件（供输入框 `@` 补全）。
async fn agent_workspace_files(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<AgentWorkspaceFilesQuery>,
) -> ApiResult {
    let bot = q
        .bot
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("default")
        .to_string();
    let query = q.q.unwrap_or_default();
    let limit = q.limit.unwrap_or(50).clamp(1, 100);
    let bound = db({
        let rt = Arc::clone(&st.runtime);
        let bot = bot.clone();
        move || rt.agent_work_dir(&bot)
    })
    .await?;
    let effective_work_dir =
        bound.unwrap_or_else(|| absolute_path_string(&st.runtime.config.work_dir));
    let root = std::path::PathBuf::from(&effective_work_dir);
    let entries =
        tokio::task::spawn_blocking(move || collect_workspace_files(&root, &query, limit))
            .await
            .map_err(|e| internal(Error::store(format!("后台线程失败：{e}"))))?;
    api_ok(serde_json::json!({
        "bot": bot,
        "work_dir": effective_work_dir,
        "entries": entries,
    }))
}

/// `POST /v1/agent/workspace { bot, work_dir }` —— 绑定或重置助理工作区（原生专用）。
async fn agent_workspace_set(
    _native: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<AgentWorkspaceSet>,
) -> ApiResult {
    let bot = req.bot.trim().to_string();
    if bot.is_empty() {
        return Err(err_json(StatusCode::BAD_REQUEST, "bad_request", "缺少 bot"));
    }
    let rt = Arc::clone(&st.runtime);
    let bot_for_set = bot.clone();
    let work_dir = req.work_dir;
    let bound = tokio::task::spawn_blocking(move || {
        rt.set_agent_work_dir(&bot_for_set, work_dir.as_deref())
    })
    .await
    .map_err(|e| internal(Error::store(format!("后台线程失败：{e}"))))?
    .map_err(bad_request)?;
    let default_work_dir = absolute_path_string(&st.runtime.config.work_dir);
    let effective_work_dir = bound.clone().unwrap_or_else(|| default_work_dir.clone());
    api_ok(serde_json::json!({
        "bot": bot,
        "work_dir": bound,
        "effective_work_dir": effective_work_dir,
        "default_work_dir": default_work_dir,
        "is_custom": bound.is_some(),
    }))
}

/// `GET /v1/memory/list` —— 当前助理 + legacy_shared 的记忆管家视图；过期行保留以供管理。
async fn memory_list(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<MemoryListQuery>,
) -> ApiResult {
    let agent_id = st.runtime.active_agent_context().map_err(bad_request)?;
    let response_agent_id = agent_id.clone();
    let limit = q.limit.unwrap_or(50).clamp(1, 100) as u32;
    let registered = db({
        let store = st.runtime.store.clone();
        let id = agent_id.clone();
        move || store.agent_is_registered(&id)
    })
    .await?;
    if !registered {
        return Err(bad_request(Error::store("未知或未登记的 agent_id")));
    }
    let rows = db({
        let store = st.runtime.store.clone();
        move || store.memory_manager_list(&agent_id, limit)
    })
    .await?;
    api_ok(serde_json::json!({ "agent_id": response_agent_id, "memories": rows }))
}

/// `POST /v1/memory/create` —— 用户在记忆页手写一条：归属当前会话登记的助理，
/// 来源 `user`，不绑定任务；疑似敏感内容由 store 拒绝（界面不持有隐私策略）。
async fn memory_create(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<MemoryCreate>,
) -> ApiResult {
    let store = st.runtime.store.clone();
    let agent_id = st.runtime.active_agent_context().map_err(bad_request)?;
    let response_agent_id = agent_id.clone();
    let content = req.content;
    let expires_at = req.expires_at;
    let (id, created) = tokio::task::spawn_blocking(move || {
        store.memory_create_for_agent(&agent_id, &content, expires_at)
    })
    .await
    .map_err(|e| internal(Error::store(format!("后台线程失败：{e}"))))?
    .map_err(bad_request)?;
    api_ok(serde_json::json!({
        "created": created,
        "id": id,
        "agent_id": response_agent_id,
    }))
}

async fn memory_update(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<MemoryUpdate>,
) -> ApiResult {
    // 用户主动编辑；store 层统一拦截疑似敏感内容，界面不持有任何隐私策略逻辑。
    let store = st.runtime.store.clone();
    let agent_id = st.runtime.active_agent_context().map_err(bad_request)?;
    let id = req.id.clone();
    let content = req.content;
    let expires_at = req.expires_at;
    let result = tokio::task::spawn_blocking(move || {
        store.memory_update_for_agent(&id, &agent_id, &content, expires_at)
    })
    .await
    .map_err(|e| internal(Error::store(format!("后台线程失败：{e}"))))?
    .map_err(bad_request)?;
    if !result {
        return Err(not_found("记忆不存在或不属于该助理"));
    }
    api_ok(serde_json::json!({ "updated": true, "id": req.id }))
}

async fn memory_delete(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<MemoryDelete>,
) -> ApiResult {
    let store = st.runtime.store.clone();
    let agent_id = st.runtime.active_agent_context().map_err(bad_request)?;
    let id = req.id.clone();
    let deleted =
        tokio::task::spawn_blocking(move || store.memory_delete_for_agent(&id, &agent_id))
            .await
            .map_err(|e| internal(Error::store(format!("后台线程失败：{e}"))))?
            .map_err(bad_request)?;
    api_ok(serde_json::json!({ "deleted": deleted, "id": req.id }))
}

async fn memory_migrate(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<MemoryMigrate>,
) -> ApiResult {
    let store = st.runtime.store.clone();
    let agent_id = st.runtime.active_agent_context().map_err(bad_request)?;
    let response_agent_id = agent_id.clone();
    let id = req.id.clone();
    let migrated = tokio::task::spawn_blocking(move || store.memory_migrate_legacy(&id, &agent_id))
        .await
        .map_err(|e| internal(Error::store(format!("后台线程失败：{e}"))))?
        .map_err(bad_request)?;
    if !migrated {
        return Err(not_found("共享记忆不存在或已迁移"));
    }
    api_ok(serde_json::json!({ "migrated": true, "id": req.id, "agent_id": response_agent_id }))
}

async fn skill_save(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(b): Json<SkillSaveBody>,
) -> ApiResult {
    if b.id.as_deref().is_some_and(|s| s.starts_with("dir:")) {
        return Err(bad_request(Error::config(
            "目录技能（dir:）由软链管理，不能存为指令包",
        )));
    }
    let dir = &st.runtime.config.data_dir;
    let id =
        b.id.filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let skill = crate::skills::Skill {
        id,
        name: b.name,
        instructions: b.instructions,
        enabled: b.enabled,
    };
    crate::skills::upsert(dir, skill).map_err(bad_request)?;
    api_ok(crate::skills::load_all(dir))
}

async fn skill_remove(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(b): Json<SkillIdBody>,
) -> ApiResult {
    let dir = &st.runtime.config.data_dir;
    // 目录技能：只解除 Pally 自有的迁移软链；共享目录与真实目录不归 Pally 管。
    if let Some(name) = b.id.strip_prefix("dir:") {
        let removed = crate::skills::unlink_dir_skill(dir, name).map_err(bad_request)?;
        if !removed {
            return Err(bad_request(Error::config(
                "只能移除软链迁移的技能；共享目录与真实目录请到文件系统管理",
            )));
        }
        return api_ok(crate::skills::load_all(dir));
    }
    crate::skills::remove(dir, &b.id).map_err(bad_request)?;
    api_ok(crate::skills::load_all(dir))
}

async fn skill_toggle(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(b): Json<SkillToggleBody>,
) -> ApiResult {
    if b.id.starts_with("dir:") {
        return Err(bad_request(Error::config(
            "目录技能（dir:）恒启用；不想要请移除软链",
        )));
    }
    let dir = &st.runtime.config.data_dir;
    crate::skills::set_enabled(dir, &b.id, b.enabled).map_err(bad_request)?;
    api_ok(crate::skills::load_all(dir))
}

// ---------- 跨 Bot 共享传输（P2.2 / P2.4）----------

/// `federation.send`：把已签名的信封投给对端 agent 的隧道。
///
/// 发送方与对端都在本机控制面登记过（`federation_peers`）才允许投递——
/// 未知对端无法寻址其隧道。
async fn federation_send(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<FederationSend>,
) -> ApiResult {
    // 投递不要求发送方登记对端（信封自带密文与签名，接收方验签）；
    // 但**授权**必须在发送方这边存在（一次性许可 / 持续规则）——否则等于
    // 绕过「默认不分享」。发送方无授权 → 拒。
    let env: crate::federation::Envelope = serde_json::from_str(&req.envelope)
        .map_err(|e| err_json(StatusCode::BAD_REQUEST, "bad_envelope", &e.to_string()))?;
    if env.recipient != req.peer {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "recipient_mismatch",
            "信封收件人与目标对端不一致",
        ));
    }
    let now = crate::util::now_ms();
    st.runtime
        .store
        .queue_federation_envelope(&env.message_id, &req.peer, &req.envelope, now)
        .map_err(internal)?;
    // 投递尝试：能连到对端隧道就立刻送（走 Relay 的 HTTP 隧道路径）。
    let delivered = deliver_to_peer(&st, &req.peer, &req.envelope, &env.message_id).await;
    if delivered {
        let _ = st.runtime.store.mark_federation_sent(&env.message_id, now);
    }
    api_ok(FederationQueued {
        message_id: env.message_id,
        peer: req.peer,
        delivered,
    })
}

/// `federation.inbox`：本机收到的信封列表（按接收时间倒序）。
async fn federation_inbox(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<LimitQuery>,
) -> ApiResult {
    let list = db({
        let store = st.runtime.store.clone();
        move || store.list_federation_inbox(q.limit.unwrap_or(LIST_LIMIT).min(LIST_LIMIT))
    })
    .await?;
    api_ok(list)
}

/// `federation.deliver`：对端 agent 通过隧道把信封投到本机（解密 + 校验 + 落箱）。
/// 传输层鉴权用 **attestation**（联邦公钥），不用 IPC token——
/// 对端不认发送方的 IPC token，且跨 Bot 本就不该共享同一台机器的凭据。
async fn federation_deliver(
    State(st): State<Arc<ApiState>>,
    Json(req): Json<FederationDeliver>,
) -> ApiResult {
    let env: crate::federation::Envelope = serde_json::from_str(&req.envelope)
        .map_err(|e| err_json(StatusCode::BAD_REQUEST, "bad_envelope", &e.to_string()))?;
    // 传输层鉴权：接收方用已登记的发送方公钥验证投递证明
    // （不依赖 IPC token——对端不认发送方的 token）。
    let attestation: crate::federation::Attestation = serde_json::from_str(&req.attestation)
        .map_err(|e| err_json(StatusCode::BAD_REQUEST, "bad_attestation", &e.to_string()))?;
    let sender_key = st
        .runtime
        .store
        .federation_peer_key(&env.sender)
        .map_err(internal)?
        .ok_or_else(|| not_found("发送方未登记或已撤销"))?;
    attestation
        .verify(&env.message_id, &env.recipient, &sender_key)
        .map_err(|e| err_json(StatusCode::UNAUTHORIZED, "attestation", &e.to_string()))?;
    let now = crate::util::now_ms();
    let mut identity = crate::federation::Identity::load_or_create(
        &st.runtime.config.data_dir,
        &st.runtime.config.local_device_id(),
        now,
    )
    .map_err(internal)?;
    let got = crate::federation::receive(&st.runtime.store, &mut identity, &env, now)
        .map_err(|e| err_json(StatusCode::BAD_REQUEST, "rejected", &e.to_string()))?;
    api_ok(serde_json::json!({ "message_id": got.message_id, "sender": got.sender }))
}

/// `federation.peers`：对端列表 + 有效规则（壳的联邦面板用）。
async fn federation_peers(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    let peers = db({
        let store = st.runtime.store.clone();
        move || store.list_federation_peers()
    })
    .await?;
    let rules = db({
        let store = st.runtime.store.clone();
        move || store.list_federation_rules()
    })
    .await?;
    api_ok(serde_json::json!({ "peers": peers, "rules": rules }))
}

/// `GET /v1/federation/rules`：只回权限中心需要的规则字段，不返回对端密钥材料。
async fn federation_rules(_auth: NativeOnly, State(st): State<Arc<ApiState>>) -> ApiResult {
    let rows = db({
        let store = st.runtime.store.clone();
        move || store.list_federation_rules()
    })
    .await?;
    let rules = rows
        .into_iter()
        .map(|row| FederationRuleView {
            id: row.id,
            peer: row.peer,
            fields: row.fields,
            mode: row.mode,
            expires_at: row.expires_at,
            revoked_at: row.revoked_at,
        })
        .collect();
    api_ok(FederationRulesView { rules })
}

/// `POST /v1/federation/rule/revoke`：原生专用；重复或过期规则不视为成功撤销。
async fn federation_rule_revoke(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<FederationRuleRevoke>,
) -> ApiResult {
    let store = st.runtime.store.clone();
    let id = req.id.clone();
    let revoked = db(move || store.revoke_federation_rule(&id, crate::util::now_ms())).await?;
    if !revoked {
        return Err(not_found("共享规则不存在或已撤销"));
    }
    api_ok(serde_json::json!({ "id": req.id, "revoked": true }))
}

/// `federation.share`：多接收方批量共享（逐接收方逐字段判定授权）。
async fn federation_share(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<serde_json::Value>,
) -> ApiResult {
    let peers: Vec<String> = req["peers"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default();
    let fields = req["fields"].as_object().cloned().unwrap_or_default();
    if peers.is_empty() || fields.is_empty() {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "bad_request",
            "需要 peers 与 fields",
        ));
    }
    crate::federation::validate_fields(&fields)
        .map_err(|e| err_json(StatusCode::BAD_REQUEST, "bad_fields", &e.to_string()))?;
    let now = crate::util::now_ms();
    let identity = crate::federation::Identity::load_or_create(
        &st.runtime.config.data_dir,
        &st.runtime.config.local_device_id(),
        now,
    )
    .map_err(internal)?;
    let results = crate::federation::share_to_many(
        &st.runtime.store,
        &identity,
        &peers,
        &fields,
        now,
        req["ttl"].as_i64().unwrap_or(600),
        req["permit"].as_str(),
    )
    .map_err(internal)?;
    // 逐接收方投递（能连到隧道就送）。
    let mut delivered = Vec::new();
    for r in &results {
        if let Some(env) = &r.envelope {
            let ok = deliver_to_peer(
                &st,
                &r.peer,
                &serde_json::to_string(env).unwrap_or_default(),
                &env.message_id,
            )
            .await;
            if ok {
                delivered.push(r.peer.clone());
                let _ = st.runtime.store.mark_federation_sent(&env.message_id, now);
            }
            let _ = st.runtime.store.queue_federation_envelope(
                &env.message_id,
                &r.peer,
                &serde_json::to_string(env).unwrap_or_default(),
                now,
            );
        }
    }
    api_ok(serde_json::json!({
        "results": results.iter().map(|r| serde_json::json!({
            "peer": r.peer,
            "sent_fields": r.sent_fields,
            "skipped_fields": r.skipped_fields.iter().map(|(f, w)| serde_json::json!({"field": f, "reason": w})).collect::<Vec<_>>(),
        })).collect::<Vec<_>>(),
        "delivered": delivered,
    }))
}

/// `federation.mark-read`：把收件箱条目标记为已处置（UI 归档）。
/// 只改展示状态，**不删除数据**——与「已接收数据无法保证远程删除」口径一致。
async fn federation_mark_read(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<serde_json::Value>,
) -> ApiResult {
    let Some(id) = req["message_id"].as_str().map(str::to_string) else {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "bad_request",
            "缺少 message_id",
        ));
    };
    let n = db({
        let store = st.runtime.store.clone();
        let id = id.to_string();
        move || store.mark_federation_read(&id)
    })
    .await?;
    if !n {
        return Err(not_found("收件箱条目不存在"));
    }
    api_ok(serde_json::json!({ "message_id": id, "read": true }))
}

/// 尝试经 Relay 隧道投递到对端 agent（对端隧道路径由其 device_id 决定）。
async fn deliver_to_peer(st: &Arc<ApiState>, peer: &str, envelope: &str, message_id: &str) -> bool {
    // 隧道入口：与 agent 出站同一 Relay（`--relay` 的基址），路径 `/c/<peer>/…`。
    let Some(base) = st.runtime.config.relay_base() else {
        return false;
    };
    // Relay 基址可能是 ws(s)://（agent 出站用的）；HTTP 隧道入口是同一主机
    // 的 http(s)://——按 scheme 推导。
    let http_base = if let Some(rest) = base.strip_prefix("wss://") {
        format!("https://{rest}")
    } else if let Some(rest) = base.strip_prefix("ws://") {
        format!("http://{rest}")
    } else {
        base.to_string()
    };
    let url = format!(
        "{}/c/{}/v1/federation/deliver",
        http_base.trim_end_matches('/'),
        peer
    );
    // 投递证明：发送方用本机联邦私钥签（接收方用已登记的发送方公钥验）。
    let identity = match crate::federation::Identity::load_or_create(
        &st.runtime.config.data_dir,
        &st.runtime.config.local_device_id(),
        crate::util::now_ms(),
    ) {
        Ok(i) => i,
        Err(_) => return false,
    };
    let attestation = match crate::federation::Attestation::sign(&identity, message_id, peer) {
        Ok(a) => a,
        Err(_) => return false,
    };
    let body = serde_json::json!({
        "schema_version": 2,
        "envelope": envelope,
        "attestation": serde_json::to_string(&attestation).unwrap_or_default(),
    });
    // 不带 `x-pally-token`：对端 `federation_deliver` 只验 attestation（其注释
    // 明说「对端不认发送方的 IPC token」）。带上本机 owner token 毫无用途，却会
    // 经 Relay 与对端进程白送凭据。
    match reqwest::Client::new()
        .post(&url)
        .json(&body)
        .timeout(std::time::Duration::from_secs(15))
        .send()
        .await
    {
        Ok(r) => {
            let code = r.status();
            if !code.is_success() {
                let detail = r.text().await.unwrap_or_default();
                tracing::warn!(
                    target: "pally::federation",
                    %code,
                    "联邦投递被拒：{}",
                    crate::util::truncate(&detail, 200)
                );
            }
            code.is_success()
        }
        Err(e) => {
            tracing::warn!(target: "pally::federation", "联邦投递请求失败：{e}");
            false
        }
    }
}

// ---------- 设备心跳与公钥（P1.1 控制面补全）----------

/// `device.heartbeat`：设备活跃上报。票据持有者（`Authed` 的 Device 分支）
/// 打自己的；owner 可指定任意设备。last_seen 是设备在线判定依据（PRD §6.1）。
async fn device_heartbeat(
    Synced(client): Synced,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<DeviceHeartbeat>,
) -> ApiResult {
    // 鉴权身份决定心跳归属：设备票据 → 自己；owner → 指定设备（无则无操作对象）。
    let device_id = match (client.as_str(), req.device_id) {
        ("owner", Some(id)) => id,
        ("owner", None) => {
            return Err(err_json(
                StatusCode::BAD_REQUEST,
                "missing_device_id",
                "owner 心跳需指定 device_id",
            ))
        }
        (device, _) => device.to_string(),
    };
    let now = crate::util::now_ms();
    let device_id_for_move = device_id.clone();
    let ok = db({
        let store = st.runtime.store.clone();
        move || store.heartbeat_device(&device_id_for_move, now)
    })
    .await?;
    if !ok {
        return Err(not_found("设备不存在或已撤销"));
    }
    api_ok(DeviceHeartbeatAck {
        device_id,
        last_seen: now,
    })
}

/// `device.setPubkey`：设置/轮换设备 Ed25519 公钥（原生专用——与
/// register/revoke 同纪律）。公钥是 P2.1 Federation 验签的信任锚。
async fn device_set_pubkey(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<DeviceSetPubkey>,
) -> ApiResult {
    // 64 hex = 32 字节 Ed25519 公钥：先验格式再落库。
    if req.pubkey.len() != 64
        || hex::decode(&req.pubkey)
            .map(|b| b.len() != 32)
            .unwrap_or(true)
    {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "bad_pubkey",
            "pubkey 必须是 64 hex（32 字节 Ed25519 公钥）",
        ));
    }
    let ok = db({
        let store = st.runtime.store.clone();
        let id = req.device_id.clone();
        let pk = req.pubkey.clone();
        move || store.set_device_pubkey(&id, &pk)
    })
    .await?;
    if !ok {
        return Err(not_found("设备不存在或已撤销"));
    }
    api_ok(serde_json::json!({ "device_id": req.device_id, "pubkey": req.pubkey }))
}

/// 唯一**无鉴权**端点：设备凭据换短期票据。凭据本身就是鉴权；
/// 失败不区分「不存在 / 凭据错 / 已撤销」，避免给探测者喂信息。
async fn auth_ticket(
    State(st): State<Arc<ApiState>>,
    Json(req): Json<DeviceTicketRequest>,
) -> ApiResult {
    let issued = st
        .runtime
        .ticket_for_device(&req.device_id, &req.device_secret)
        .map_err(|_| {
            err_json(
                StatusCode::UNAUTHORIZED,
                "invalid_device_credentials",
                "设备凭据无效",
            )
        })
        .map(|(ticket, expires_at)| TicketIssued {
            ticket,
            expires_at,
            // E2E 加密根只在此响应（TLS 内）出现；凭据校验已过（上方 401）。
            e2e_root: Some(st.runtime.e2e_root_for_device(&req.device_id)),
        })?;
    api_ok(issued)
}

/// `GET /v1/policy/mode` —— 当前审批模式（原生专用：改的是审批策略本身）。
async fn policy_mode_get(_native: NativeOnly, State(st): State<Arc<ApiState>>) -> ApiResult {
    api_ok(serde_json::json!({ "mode": st.runtime.approval_mode().as_str() }))
}

#[derive(serde::Deserialize)]
struct PolicyModeBody {
    mode: String,
}

/// `POST /v1/policy/mode { mode }` —— 切换审批模式（`ask` / `allow_all`）。
/// 只放宽 R2；R3 仍强制确认，越界路径仍直接拒绝。写 config.toml 后免重启生效。
async fn policy_mode_set(
    _native: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<PolicyModeBody>,
) -> ApiResult {
    let mode = st
        .runtime
        .set_approval_mode(&req.mode)
        .map_err(bad_request)?;
    api_ok(serde_json::json!({ "mode": mode.as_str() }))
}

async fn policy_evaluate(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<PolicyProbe>,
) -> ApiResult {
    let action = crate::policy::Action::new(req.action, req.resource, req.parameters);
    let hash = action.parameters_hash();
    // 与执行入口同一口径：申报的 resource 必须与工具参数里的资源一致，
    // 否则预览会说「可放行」，实际执行却被拒或打到别处。
    let d = st.runtime.evaluate_action(&action);
    api_ok(PolicyResult::from_decision(&d, hash))
}

#[derive(serde::Deserialize)]
struct MailListQuery {
    limit: Option<usize>,
    unread_only: Option<bool>,
}

#[derive(serde::Deserialize)]
struct ConnectorIdBody {
    id: String,
    /// `apple` / `oauth` / `password`（缺省：Apple 原生连接器走 `apple`）。
    #[serde(default)]
    auth: String,
    /// 登录名（邮箱地址）。
    #[serde(default)]
    email: String,
    /// `password` 方式的密码 / 应用专用密码。
    #[serde(default)]
    password: String,
    /// `password` 方式的 IMAP 主机（空 = provider 默认）。
    #[serde(default)]
    imap_host: String,
    /// `password` 方式的 IMAP 端口（0 = 993）。
    #[serde(default)]
    imap_port: u16,
    /// `oauth` 流程的设备码（第二步提交）。
    #[serde(default)]
    device_code: String,
}

#[derive(serde::Deserialize)]
struct ConnectorStatusQuery {
    /// `true` = 对已连接的连接器真跑一次读取（会触发系统权限/账户检查）。
    probe: Option<bool>,
}

fn connector_not_connected(id: &str) -> ApiErr {
    err_json(
        StatusCode::FORBIDDEN,
        "connector_not_connected",
        &format!(
            "{} 未连接：先在桌面「设置 → 连接器」完成真实授权",
            crate::connectors::label(id)
        ),
    )
}

async fn connector_status(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<ConnectorStatusQuery>,
) -> ApiResult {
    let probe = q.probe.unwrap_or(false);
    let mut out = Vec::new();
    for id in crate::connectors::supported() {
        let connected = if crate::connectors::is_apple(id) {
            st.runtime.connectors.enabled(id)
        } else {
            st.runtime.connectors.usable_remote_account(id).is_some()
        };
        let (available, error) = if probe && connected {
            match crate::connectors::probe(id, &st.runtime.connectors).await {
                Ok(()) => (Some(true), None),
                Err(e) => (Some(false), Some(e.to_string())),
            }
        } else {
            (None, None)
        };
        out.push(serde_json::json!({
            "id": id,
            "label": crate::connectors::label(id),
            "connected": connected,
            "available": available,
            "error": error,
        }));
    }
    api_ok(serde_json::json!({ "connectors": out }))
}

/// `connector.health.sync`：iOS 壳把 HealthKit 读到的健康样本推给 CLI 入库。
/// 原生专用（健康数据只能由宿主壳发起）；按指标推送（`metric`，缺省 HRV 兼容
/// 旧壳），只收数字对，越界/超量即拒——这里是信任边界，格式校验不能省。
/// 同指标同时间戳重复推送幂等覆盖。
async fn connector_health_sync(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<serde_json::Value>,
) -> ApiResult {
    use crate::tools::health::{metric_range, METRIC_HRV_SDNN};
    const MAX_SAMPLES: usize = 400;
    let now = crate::util::now_ms();
    let metric = req["metric"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(METRIC_HRV_SDNN)
        .to_owned();
    // 指标必须在册，数值范围按指标给（SDNN 毫秒 / 静息心率 bpm / 睡眠分钟）。
    let Some((value_min, value_max, unit)) = metric_range(&metric) else {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "bad_request",
            &format!("未知指标 {metric}，支持：hrv_sdnn / resting_hr / sleep_minutes"),
        ));
    };
    let Some(arr) = req["samples"].as_array() else {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "bad_request",
            "缺少 samples 数组",
        ));
    };
    if arr.len() > MAX_SAMPLES {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "too_many",
            &format!("一次最多 {MAX_SAMPLES} 条样本"),
        ));
    }
    let mut samples = Vec::with_capacity(arr.len());
    for s in arr {
        let (Some(ts), Some(v)) = (
            s.get(0).and_then(|x| x.as_i64()),
            s.get(1).and_then(|x| x.as_f64()),
        ) else {
            return Err(err_json(
                StatusCode::BAD_REQUEST,
                "bad_request",
                &format!("样本必须是 [时间戳毫秒, 数值] 的数字对（{metric}）"),
            ));
        };
        if ts > now + 86_400_000 || ts < now - 40 * 86_400_000 {
            return Err(err_json(
                StatusCode::BAD_REQUEST,
                "bad_timestamp",
                "样本时间戳超出 40 天回看窗口或来自未来",
            ));
        }
        if !(value_min..=value_max).contains(&v) {
            return Err(err_json(
                StatusCode::BAD_REQUEST,
                "bad_value",
                &format!("{metric} 值 {v} 超出生理合理范围（{value_min}–{value_max} {unit}）"),
            ));
        }
        samples.push((ts, v));
    }
    let received = samples.len();
    let inserted = db({
        let store = st.runtime.store.clone();
        move || store.upsert_health_samples(&metric, &samples, now)
    })
    .await?;
    api_ok(serde_json::json!({ "received": received, "stored": inserted }))
}

/// `connector.location.pending`：宿主轮询「有没有人等着要定位」（ADR-0043）。
/// 原生专用：定位只可能由宿主取（CLI 与 TSX 模块都拿不到系统定位）。
/// 返回 `{ request: { id, created_at } | null }`——有请求就取一次位回传，
/// 没有就什么也不做（宿主不必自作主张地持续取位）。
async fn connector_location_pending(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
) -> ApiResult {
    let request = st.runtime.location.pending(crate::util::now_ms());
    api_ok(serde_json::json!({ "request": request }))
}

/// `connector.location.fix`：宿主把取位结果回传给 CLI（ADR-0043）。
/// 要么是坐标（`lat` / `lon` / `accuracy_m` / `at`），要么是**如实**的失败码
/// （`not_enabled` / `denied` / `unavailable`）——两者都收，但格式过一次校验：
/// 这里是信任边界，值域 / 时间窗 / 码白名单都不省。先到先得：同一条请求的
/// 第二个回传（桌面壳与 iPhone 都接了同一个 CLI）只当重复。
async fn connector_location_fix(
    _auth: NativeOnly,
    State(st): State<Arc<ApiState>>,
    Json(body): Json<serde_json::Value>,
) -> ApiResult {
    let fix: crate::location::Fix = serde_json::from_value(body).map_err(|e| {
        err_json(
            StatusCode::BAD_REQUEST,
            "bad_request",
            &format!("定位回传格式不对：{e}"),
        )
    })?;
    match st.runtime.location.fulfill(fix) {
        Ok(accepted) => api_ok(serde_json::json!({ "accepted": accepted })),
        Err(reason) => Err(err_json(StatusCode::BAD_REQUEST, "bad_fix", &reason)),
    }
}

// ---------------------------------------------------------------------------
// IM（飞书 / 钉钉）：真实授权、会话与消息收发。请求体里的 `provider` 缺省
// feishu（旧客户端零改动）；未知 provider 一律 400 如实拒绝。
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize, Default)]
struct ImProviderBody {
    #[serde(default)]
    provider: Option<String>,
}

/// 扫码验证码回填（微信 need_verifycode 阶段）。
#[derive(Debug, Deserialize)]
struct ImScanVerifyBody {
    #[serde(default)]
    provider: Option<String>,
    #[serde(default)]
    code: Option<String>,
}

impl ImProviderBody {
    fn provider(&self) -> std::result::Result<crate::im::Provider, ApiErr> {
        im_provider(self.provider.as_deref())
    }
}

fn im_provider(raw: Option<&str>) -> std::result::Result<crate::im::Provider, ApiErr> {
    crate::im::Provider::parse(raw.unwrap_or("feishu")).ok_or_else(|| {
        err_json(
            StatusCode::BAD_REQUEST,
            "im_provider_invalid",
            "provider 只能是 feishu / lark / dingtalk / wechat / telegram / slack",
        )
    })
}

#[derive(Debug, Deserialize)]
struct ImConnectBody {
    #[serde(default)]
    provider: Option<String>,
    app_id: String,
    app_secret: String,
    /// 第二凭据：仅 Slack 用（Socket Mode 的 xapp- app-level token），加法可选。
    #[serde(default)]
    app_secret2: Option<String>,
    #[serde(default)]
    domain: Option<String>,
}

#[derive(Debug, Deserialize, Default)]
struct ImPageBody {
    #[serde(default)]
    provider: Option<String>,
    #[serde(default)]
    page_token: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ImMessagesBody {
    #[serde(default)]
    provider: Option<String>,
    chat_id: String,
    #[serde(default)]
    page_token: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ImSendBody {
    #[serde(default)]
    provider: Option<String>,
    chat_id: String,
    text: String,
}

/// 绑定 / 解绑助理（`bot_id` 缺省 = 解绑）：绑定后该通道的入站消息由绑定的
/// 助理自动回复（2026-11-15 人工指示），未绑定 = 面板手动模式。
#[derive(Debug, Deserialize, Default)]
struct ImBindBody {
    #[serde(default)]
    provider: Option<String>,
    #[serde(default)]
    bot_id: Option<String>,
}

fn im_not_connected(provider: crate::im::Provider) -> ApiErr {
    err_json(
        StatusCode::CONFLICT,
        "im_not_connected",
        &format!("{}未连接：先在通讯页完成扫码或填写凭据", provider.label()),
    )
}

fn im_call_error(e: Error) -> ApiErr {
    err_json(StatusCode::BAD_GATEWAY, "im_upstream", &e.to_string())
}

async fn im_status(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    api_ok(st.runtime.im.status())
}

async fn im_connect(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(body): Json<ImConnectBody>,
) -> ApiResult {
    let provider = im_provider(body.provider.as_deref())?;
    if st.runtime.im.account(provider).is_some() {
        return Err(err_json(
            StatusCode::CONFLICT,
            "im_already_connected",
            &format!("已经连接了一个{}应用；先断开再换", provider.label()),
        ));
    }
    // domain 仅飞书 / Lark 有义（feishu.cn 大陆 / larksuite 国际）；其余忽略。
    let domain = match provider {
        crate::im::Provider::Feishu => Some(crate::im::Domain::parse(
            body.domain.as_deref().unwrap_or("feishu"),
        )),
        crate::im::Provider::Lark => Some(crate::im::Domain::parse(
            body.domain.as_deref().unwrap_or("lark"),
        )),
        crate::im::Provider::DingTalk
        | crate::im::Provider::WeChat
        | crate::im::Provider::Telegram
        | crate::im::Provider::Slack => None,
    };
    let domain = match domain {
        Some(parsed) => parsed.ok_or_else(|| {
            err_json(
                StatusCode::BAD_REQUEST,
                "im_domain_invalid",
                "domain 只能是 feishu 或 lark",
            )
        })?,
        None => Default::default(),
    };
    let value = st
        .runtime
        .im
        .connect(
            provider,
            &body.app_id,
            &body.app_secret,
            body.app_secret2.as_deref(),
            match provider {
                crate::im::Provider::Feishu | crate::im::Provider::Lark => Some(domain),
                crate::im::Provider::DingTalk
                | crate::im::Provider::WeChat
                | crate::im::Provider::Telegram
                | crate::im::Provider::Slack => None,
            },
        )
        .await
        .map_err(|e| {
            let message = e.to_string();
            let status = if message.contains("请填写") {
                StatusCode::BAD_REQUEST
            } else {
                StatusCode::BAD_GATEWAY
            };
            err_json(status, "im_connect_failed", &message)
        })?;
    let app_id = value["account"]["app_id"].as_str().unwrap_or("");
    let _ = st
        .runtime
        .store
        .append_system_note(&format!("{} IM 已连接：{app_id}", provider.label()));
    api_ok(value)
}

/// 断开：旧客户端发 null 体（无 provider），宽容解析回落 feishu。
async fn im_disconnect(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    body: Result<Json<ImProviderBody>, axum::extract::rejection::JsonRejection>,
) -> ApiResult {
    let provider = body
        .ok()
        .and_then(|Json(b)| b.provider().ok())
        .unwrap_or(crate::im::Provider::Feishu);
    let value = st.runtime.im.disconnect(provider).map_err(|e| {
        err_json(
            StatusCode::INTERNAL_SERVER_ERROR,
            "im_disconnect_failed",
            &e.to_string(),
        )
    })?;
    let _ = st
        .runtime
        .store
        .append_system_note(&format!("{} IM 已断开", provider.label()));
    api_ok(value)
}

async fn im_chats(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(body): Json<ImPageBody>,
) -> ApiResult {
    let provider = im_provider(body.provider.as_deref())?;
    if st.runtime.im.account(provider).is_none() {
        return Err(im_not_connected(provider));
    }
    let value = st
        .runtime
        .im
        .chats(provider, body.page_token.as_deref())
        .await
        .map_err(im_call_error)?;
    api_ok(value)
}

async fn im_messages(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(body): Json<ImMessagesBody>,
) -> ApiResult {
    let provider = im_provider(body.provider.as_deref())?;
    if st.runtime.im.account(provider).is_none() {
        return Err(im_not_connected(provider));
    }
    let value = st
        .runtime
        .im
        .messages(provider, &body.chat_id, body.page_token.as_deref())
        .await
        .map_err(im_call_error)?;
    api_ok(value)
}

async fn im_send(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(body): Json<ImSendBody>,
) -> ApiResult {
    let provider = im_provider(body.provider.as_deref())?;
    if st.runtime.im.account(provider).is_none() {
        return Err(im_not_connected(provider));
    }
    let value = st
        .runtime
        .im
        .send(provider, &body.chat_id, &body.text)
        .await
        .map_err(im_call_error)?;
    api_ok(value)
}

async fn im_bind(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(body): Json<ImBindBody>,
) -> ApiResult {
    let provider = im_provider(body.provider.as_deref())?;
    let value = st
        .runtime
        .im
        .bind_bot(provider, body.bot_id.as_deref())
        .map_err(im_call_error)?;
    api_ok(value)
}

// ---------------------------------------------------------------------------
// 扫码一键创建（飞书 = RFC 8628 设备码注册，larksuite-oapi-sdk-rs；
// 钉钉 = app/registration device flow，ImManager 只管会话快照与凭据落库）
// ---------------------------------------------------------------------------

/// 把扫码会话快照转成响应 JSON（`phase` 是 UI 状态机的唯一依据）。
fn im_scan_value(phase: crate::im::ScanPhase) -> serde_json::Value {
    use crate::im::ScanPhase;
    match phase {
        ScanPhase::Starting => serde_json::json!({ "phase": "starting" }),
        ScanPhase::QrReady {
            qr_url,
            expire_in_secs,
        } => serde_json::json!({
            "phase": "qr_ready",
            "qr_url": qr_url,
            "expire_in_secs": expire_in_secs,
        }),
        ScanPhase::NeedVerifyCode { qr_url } => serde_json::json!({
            "phase": "need_verifycode",
            "qr_url": qr_url,
        }),
        ScanPhase::Connected => serde_json::json!({ "phase": "connected" }),
        ScanPhase::Failed { message } => {
            serde_json::json!({ "phase": "failed", "message": message })
        }
    }
}

/// 扫码端点宽容取 provider：旧客户端发 null 体 → feishu。
async fn im_scan_provider(
    body: Result<Json<ImProviderBody>, axum::extract::rejection::JsonRejection>,
) -> std::result::Result<crate::im::Provider, ApiErr> {
    match body {
        Ok(Json(b)) => b.provider(),
        Err(_) => Ok(crate::im::Provider::Feishu),
    }
}

async fn im_scan_start(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    body: Result<Json<ImProviderBody>, axum::extract::rejection::JsonRejection>,
) -> ApiResult {
    let provider = im_scan_provider(body).await?;
    if st.runtime.im.account(provider).is_some() {
        return Err(err_json(
            StatusCode::CONFLICT,
            "im_already_connected",
            &format!("已经连接了一个{}应用；先断开再换", provider.label()),
        ));
    }
    let manager = Arc::clone(&st.runtime.im);
    manager.scan_start(provider).map_err(|e| {
        err_json(
            StatusCode::INTERNAL_SERVER_ERROR,
            "im_scan_start_failed",
            &e.to_string(),
        )
    })?;
    api_ok(serde_json::json!({ "phase": "starting" }))
}

async fn im_scan_poll(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    body: Result<Json<ImProviderBody>, axum::extract::rejection::JsonRejection>,
) -> ApiResult {
    let provider = im_scan_provider(body).await?;
    let phase = st.runtime.im.scan_phase(provider).map_err(|e| {
        err_json(
            StatusCode::INTERNAL_SERVER_ERROR,
            "im_scan_poll_failed",
            &e.to_string(),
        )
    })?;
    api_ok(im_scan_value(phase))
}

async fn im_scan_cancel(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    body: Result<Json<ImProviderBody>, axum::extract::rejection::JsonRejection>,
) -> ApiResult {
    let provider = im_scan_provider(body).await?;
    st.runtime.im.scan_cancel(provider).map_err(|e| {
        err_json(
            StatusCode::INTERNAL_SERVER_ERROR,
            "im_scan_cancel_failed",
            &e.to_string(),
        )
    })?;
    api_ok(serde_json::json!({ "cancelled": true }))
}

/// 回填扫码验证码（微信 need_verifycode）：塞进扫码会话的回填槽，
/// 后台登录任务在下一次 get_qrcode_status 轮询时带上。
async fn im_scan_verify(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(body): Json<ImScanVerifyBody>,
) -> ApiResult {
    let provider = im_provider(body.provider.as_deref())?;
    let code = body.code.as_deref().unwrap_or("").trim().to_string();
    if code.is_empty() {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "im_scan_verify_empty",
            "验证码不能为空",
        ));
    }
    st.runtime.im.scan_verify(provider, &code).map_err(|e| {
        err_json(
            StatusCode::CONFLICT,
            "im_scan_verify_failed",
            &e.to_string(),
        )
    })?;
    api_ok(serde_json::json!({ "submitted": true }))
}

async fn connector_connect(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(body): Json<ConnectorIdBody>,
) -> ApiResult {
    if !crate::connectors::is_supported(&body.id) {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "unsupported_connector",
            &format!("不支持的连接器：{}", body.id),
        ));
    }
    if crate::connectors::is_apple(&body.id) {
        return connect_apple(&st, &body.id).await;
    }
    connect_remote(&st, &body).await
}

async fn connect_apple(st: &Arc<ApiState>, id: &str) -> ApiResult {
    crate::connectors::probe(id, &st.runtime.connectors)
        .await
        .map_err(|e| {
            err_json(
                StatusCode::BAD_REQUEST,
                "connector_unavailable",
                &e.to_string(),
            )
        })?;
    st.runtime
        .connectors
        .set_apple(id, true)
        .map_err(internal)?;
    let _ = st
        .runtime
        .store
        .append_system_note(&format!("连接器已连接：{}", crate::connectors::label(id)));
    api_ok(serde_json::json!({ "id": id, "connected": true, "pending": false }))
}

async fn connect_remote(st: &Arc<ApiState>, body: &ConnectorIdBody) -> ApiResult {
    let id = body.id.as_str();
    let email = body.email.trim();
    // 浏览器授权码流程（`auth: "oauth-browser"`）从 id_token 里取登录名，
    // 不要求预填邮箱；设备码与 IMAP 密码路径仍必须有邮箱。
    if body.auth != "oauth-browser" && email.is_empty() {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "connector_email_required",
            "请先填写邮箱地址",
        ));
    }
    match body.auth.as_str() {
        "password" => {
            if body.password.trim().is_empty() {
                return Err(err_json(
                    StatusCode::BAD_REQUEST,
                    "connector_password_required",
                    "请填写邮箱密码 / 应用专用密码",
                ));
            }
            let account = crate::connectors::oauth::RemoteAccount {
                id: id.to_string(),
                email: email.to_string(),
                auth: "password".into(),
                imap_host: body.imap_host.trim().to_string(),
                imap_port: body.imap_port,
            };
            let creds = crate::connectors::oauth::Credentials {
                email: email.to_string(),
                auth: "password".into(),
                access_token: None,
                refresh_token: None,
                password: Some(body.password.clone()),
            };
            let (host, port) = crate::connectors::oauth::imap_host_for(id, &account);
            let creds2 = creds.clone();
            let task = tokio::task::spawn_blocking(move || {
                crate::connectors::oauth::imap_probe(&creds2, &host, port)
            });
            match tokio::time::timeout(std::time::Duration::from_secs(20), task).await {
                Ok(Ok(Ok(()))) => {}
                Ok(Ok(Err(e))) => {
                    return Err(err_json(
                        StatusCode::BAD_REQUEST,
                        "connector_unavailable",
                        &e.to_string(),
                    ))
                }
                Ok(Err(e)) => return Err(internal(crate::error::Error::config(e.to_string()))),
                Err(_) => {
                    return Err(err_json(
                        StatusCode::BAD_REQUEST,
                        "connector_unavailable",
                        "连接邮箱超时（检查服务器地址与网络）",
                    ))
                }
            }
            crate::connectors::oauth::save_credentials(id, &creds).map_err(internal)?;
            st.runtime
                .connectors
                .set_remote(id, &account, true)
                .map_err(internal)?;
            let _ = st.runtime.store.append_system_note(&format!(
                "连接器已连接：{}（{email}）",
                crate::connectors::label(id)
            ));
            api_ok(serde_json::json!({
                "id": id,
                "connected": true,
                "pending": false,
                "email": email,
            }))
        }
        "oauth-browser" => oauth_browser_start(st, body).await,
        "oauth" => oauth_connect_step(st, body).await,
        _ => Err(err_json(
            StatusCode::BAD_REQUEST,
            "connector_auth_required",
            "请选择授权方式（oauth-browser / oauth / password）",
        )),
    }
}
/// 浏览器授权码流程：起回环监听、打开官方授权页，等回调、换令牌、真读一次 IMAP。
///
/// 体验是「点一下授权」：宿主（或终端）打开这个地址，用户在 provider 官方
/// 页面登录并点「允许」，浏览器被重定向到 `http://127.0.0.1:<port>/callback?…`，
/// CLI 换到令牌、真读一次 IMAP、写 Keychain。用户不用填邮箱，也不用抄码。
///
/// 为什么要「先返回地址、再后台等」：宿主 IPC 的读写超时是 10s，而用户在
/// provider 页面上的停留远不止 10s。授权页地址必须**立刻**返回给宿主去打开，
/// 回环等待放到后台任务里（同 `account/login/start` 的做法）。
async fn oauth_browser_start(st: &Arc<ApiState>, body: &ConnectorIdBody) -> ApiResult {
    let id = body.id.as_str();
    let Some(raw_client) = st.runtime.config.connectors.oauth.get(id) else {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "connector_oauth_not_configured",
            &format!(
                "{} 未配置 OAuth 客户端：在 config.toml 的 [connectors.oauth.{id}] 填 client_id",
                crate::connectors::label(id)
            ),
        ));
    };
    // 浏览器流程还需要 auth_url；只配了设备码端点的配置走不了这条路。
    let client = crate::connectors::oauth::with_presets(id, raw_client.clone());
    if !client.configured() || client.auth_url.trim().is_empty() {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "connector_oauth_not_configured",
            "OAuth 客户端缺 client_id（在 config.toml 的 [connectors.oauth.<provider>] 填）",
        ));
    }
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0))
        .await
        .map_err(|e| internal(crate::error::Error::config(format!("回调监听失败：{e}"))))?;
    let port = listener
        .local_addr()
        .map_err(|e| internal(crate::error::Error::config(e.to_string())))?
        .port();
    let redirect_uri = format!("http://127.0.0.1:{port}/callback");
    let state = uuid::Uuid::new_v4().simple().to_string();
    let (verifier, challenge) = crate::connectors::oauth::pkce_pair();
    let scope = crate::connectors::oauth::browser_scope(id);
    let url = crate::connectors::oauth::auth_code_url(
        &client,
        id,
        &redirect_uri,
        &challenge,
        &scope,
        &state,
    );

    // 浏览器由 CLI 自己打开：`pally serve` 永远跑在用户这台机器上，
    // 宿主壳（桌面 / iOS）可能连的是同一台 Mac，回调地址也在这台机器。
    // 打不开时不让宿主代劳，直接返回地址让用户手动点。
    let opened = crate::account::open_in_browser(&url).is_ok();
    if !opened {
        tracing::warn!(target: "pally::connector", %url, "无法自动打开浏览器，请手动访问授权地址");
    }

    // 重新发起 = 取消上一次等待，避免两个回环监听抢着写 Keychain。
    if let Some(prev) = st.oauth_task.lock().await.take() {
        prev.abort();
    }
    let st2 = Arc::clone(st);
    let id = id.to_string();
    let id_out = id.clone();
    let email_hint = body.email.trim().to_string();
    let imap_host = body.imap_host.trim().to_string();
    let imap_port = body.imap_port;
    let handle = tokio::spawn(async move {
        if let Err(e) = await_oauth_callback(
            st2,
            client,
            id,
            email_hint,
            imap_host,
            imap_port,
            listener,
            redirect_uri,
            state,
            verifier,
        )
        .await
        {
            tracing::warn!(target: "pally::connector", "浏览器授权未完成：{e}");
        }
    });
    *st.oauth_task.lock().await = Some(handle.abort_handle());
    api_ok(serde_json::json!({
        "id": id_out,
        "connected": false,
        "pending": true,
        "verification_uri": url,
    }))
}

/// 后台等浏览器回调 → 换令牌 → 真读一次 IMAP → 写 Keychain。
///
/// 返回 `Err(msg)` 是给人看的失败原因（记进日志）；成功即已落授权。
#[allow(clippy::too_many_arguments)]
async fn await_oauth_callback(
    st: Arc<ApiState>,
    client: crate::connectors::oauth::OAuthClient,
    id: String,
    email_hint: String,
    imap_host: String,
    imap_port: u16,
    listener: tokio::net::TcpListener,
    redirect_uri: String,
    state: String,
    verifier: String,
) -> crate::error::Result<()> {
    use tokio::io::AsyncReadExt as _;
    // 等回调（300s 上限，与账户登录一致）。每条连接读一次请求行：
    // 浏览器预取 / 图标请求也会连进来，只认 path 带 /callback 的那条。
    let deadline = tokio::time::Instant::now() + std::time::Duration::from_secs(300);
    let code = loop {
        let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
        if remaining.is_zero() {
            return Err(crate::error::Error::config("授权超时（浏览器未完成回调）"));
        }
        let (mut stream, _) = match tokio::time::timeout(remaining, listener.accept()).await {
            Ok(v) => v.map_err(|e| crate::error::Error::config(format!("回调连接失败：{e}")))?,
            Err(_) => return Err(crate::error::Error::config("授权超时（浏览器未完成回调）")),
        };
        let mut buf = vec![0u8; 8192];
        let Ok(Ok(n)) =
            tokio::time::timeout(std::time::Duration::from_secs(5), stream.read(&mut buf)).await
        else {
            continue;
        };
        let req = String::from_utf8_lossy(&buf[..n]).to_string();
        let Some(path) = req.lines().next().and_then(|l| l.split_whitespace().nth(1)) else {
            continue;
        };
        let Some((_, query)) = path.split_once("/callback?") else {
            crate::account::respond(&mut stream, 404, "无效的回调").await;
            continue;
        };
        match crate::connectors::oauth::parse_auth_callback(query) {
            Ok((code, got_state)) => {
                if got_state != state {
                    crate::account::respond(&mut stream, 400, "state 不匹配，已拒绝").await;
                    return Err(crate::error::Error::config(
                        "state 不匹配（可能跨站伪造），授权已拒绝",
                    ));
                }
                crate::account::respond(&mut stream, 200, "授权完成，可以关闭此页回到 Pally。")
                    .await;
                break code;
            }
            Err(msg) => {
                crate::account::respond(&mut stream, 400, "授权未完成，请回到 Pally 重试。").await;
                return Err(crate::error::Error::config(msg));
            }
        }
    };
    let tok =
        crate::connectors::oauth::auth_code_exchange(&client, &code, &verifier, &redirect_uri)
            .await?;
    // 登录名：id_token 里的邮箱优先（用户零输入）；带 email 的旧客户端仍被尊重。
    let email = tok
        .id_token
        .as_deref()
        .and_then(crate::connectors::oauth::email_from_id_token)
        .unwrap_or(email_hint);
    if email.is_empty() {
        return Err(crate::error::Error::config(
            "授权成功但令牌里没有邮箱（scope 需含 openid email）；请重试",
        ));
    }
    let account = crate::connectors::oauth::RemoteAccount {
        id: id.clone(),
        email: email.clone(),
        auth: "oauth".into(),
        imap_host,
        imap_port,
    };
    let creds = crate::connectors::oauth::Credentials {
        email: email.clone(),
        auth: "oauth".into(),
        access_token: Some(tok.access_token),
        refresh_token: tok.refresh_token,
        password: None,
    };
    let (host, port) = crate::connectors::oauth::imap_host_for(&id, &account);
    let creds2 = creds.clone();
    let task = tokio::task::spawn_blocking(move || {
        crate::connectors::oauth::imap_probe(&creds2, &host, port)
    });
    match tokio::time::timeout(std::time::Duration::from_secs(20), task).await {
        Ok(Ok(Ok(()))) => {}
        Ok(Ok(Err(e))) => return Err(e),
        Ok(Err(e)) => return Err(crate::error::Error::config(e.to_string())),
        Err(_) => return Err(crate::error::Error::config("IMAP 验证超时")),
    }
    crate::connectors::oauth::save_credentials(&id, &creds)?;
    st.runtime.connectors.set_remote(&id, &account, true)?;
    let _ = st.runtime.store.append_system_note(&format!(
        "连接器已连接：{}（{}）",
        crate::connectors::label(&id),
        account.email
    ));
    tracing::info!(target: "pally::connector", id = %id, "浏览器授权完成，连接器已连接");
    Ok(())
}

async fn oauth_connect_step(st: &Arc<ApiState>, body: &ConnectorIdBody) -> ApiResult {
    let id = body.id.as_str();
    let Some(raw_client) = st.runtime.config.connectors.oauth.get(id) else {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "connector_oauth_not_configured",
            &format!(
                "{} 未配置 OAuth 客户端：在 config.toml 的 [connectors.oauth.{id}] 填 client_id",
                crate::connectors::label(id)
            ),
        ));
    };
    let client = crate::connectors::oauth::with_presets(id, raw_client.clone());
    if !client.configured() {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "connector_oauth_not_configured",
            "OAuth 客户端缺 client_id（在 config.toml 的 [connectors.oauth.<provider>] 填）",
        ));
    }
    if body.device_code.trim().is_empty() {
        let scope = crate::connectors::oauth::scope_for(id);
        let start = crate::connectors::oauth::device_start(&client, scope)
            .await
            .map_err(|e| {
                err_json(
                    StatusCode::BAD_REQUEST,
                    "connector_oauth_failed",
                    &e.to_string(),
                )
            })?;
        return api_ok(serde_json::json!({
            "id": id,
            "connected": false,
            "pending": true,
            "user_code": start.user_code,
            "verification_uri": start.verification_uri,
            "verification_uri_complete": start.verification_uri_complete,
            "device_code": start.device_code,
            "interval": start.interval,
            "expires_in": start.expires_in,
        }));
    }
    let polled = crate::connectors::oauth::device_poll(&client, &body.device_code)
        .await
        .map_err(|e| {
            err_json(
                StatusCode::BAD_REQUEST,
                "connector_oauth_failed",
                &e.to_string(),
            )
        })?;
    match polled {
        crate::connectors::oauth::Poll::Pending => api_ok(serde_json::json!({
            "id": id,
            "connected": false,
            "pending": true,
        })),
        crate::connectors::oauth::Poll::Denied(msg) => Err(err_json(
            StatusCode::BAD_REQUEST,
            "connector_oauth_denied",
            &msg,
        )),
        crate::connectors::oauth::Poll::Granted { access_token } => {
            let account = crate::connectors::oauth::RemoteAccount {
                id: id.to_string(),
                email: body.email.trim().to_string(),
                auth: "oauth".into(),
                imap_host: body.imap_host.trim().to_string(),
                imap_port: body.imap_port,
            };
            let creds = crate::connectors::oauth::Credentials {
                email: account.email.clone(),
                auth: "oauth".into(),
                access_token: Some(access_token),
                refresh_token: None,
                password: None,
            };
            let (host, port) = crate::connectors::oauth::imap_host_for(id, &account);
            let creds2 = creds.clone();
            let task = tokio::task::spawn_blocking(move || {
                crate::connectors::oauth::imap_probe(&creds2, &host, port)
            });
            match tokio::time::timeout(std::time::Duration::from_secs(20), task).await {
                Ok(Ok(Ok(()))) => {}
                Ok(Ok(Err(e))) => {
                    return Err(err_json(
                        StatusCode::BAD_REQUEST,
                        "connector_unavailable",
                        &e.to_string(),
                    ))
                }
                Ok(Err(e)) => return Err(internal(crate::error::Error::config(e.to_string()))),
                Err(_) => {
                    return Err(err_json(
                        StatusCode::BAD_REQUEST,
                        "connector_unavailable",
                        "IMAP 验证超时",
                    ))
                }
            }
            crate::connectors::oauth::save_credentials(id, &creds).map_err(internal)?;
            st.runtime
                .connectors
                .set_remote(id, &account, true)
                .map_err(internal)?;
            let _ = st.runtime.store.append_system_note(&format!(
                "连接器已连接：{}（{}）",
                crate::connectors::label(id),
                account.email
            ));
            api_ok(serde_json::json!({
                "id": id,
                "connected": true,
                "pending": false,
                "email": account.email,
            }))
        }
    }
}

async fn connector_disconnect(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(body): Json<ConnectorIdBody>,
) -> ApiResult {
    if !crate::connectors::is_supported(&body.id) {
        return Err(err_json(
            StatusCode::BAD_REQUEST,
            "unsupported_connector",
            &format!("不支持的连接器：{}", body.id),
        ));
    }
    if crate::connectors::is_apple(&body.id) {
        st.runtime
            .connectors
            .set_apple(&body.id, false)
            .map_err(internal)?;
    } else {
        for account in st.runtime.connectors.remote_accounts(&body.id) {
            let _ = crate::connectors::oauth::delete_credentials(&body.id, &account.email);
        }
        st.runtime
            .connectors
            .clear_remote(&body.id)
            .map_err(internal)?;
    }
    let _ = st.runtime.store.append_system_note(&format!(
        "连接器已断开：{}",
        crate::connectors::label(&body.id)
    ));
    api_ok(serde_json::json!({ "id": body.id, "connected": false }))
}

async fn connector_mail_list(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<MailListQuery>,
) -> ApiResult {
    let limit = q.limit.unwrap_or(5);
    let unread_only = q.unread_only.unwrap_or(true);
    let Some(source) = st.runtime.connectors.mail_source() else {
        return Err(connector_not_connected("mail"));
    };
    if source == "mail" {
        // osascript 子进程（可达秒级）必须挪出 async 线程。
        let list = db(move || {
            crate::tools::mail::fetch_apple_mail_list(
                limit,
                unread_only,
                &crate::tools::mail::MailDateFilter::default(),
            )
        })
        .await?;
        return api_ok(list);
    }
    let account = st
        .runtime
        .connectors
        .usable_remote_account(source)
        .ok_or_else(|| connector_not_connected(source))?;
    let creds = crate::connectors::oauth::load_credentials(source, &account.email)
        .map_err(internal)?
        .ok_or_else(|| connector_not_connected(source))?;
    let (host, port) = crate::connectors::oauth::imap_host_for(source, &account);
    let task = tokio::task::spawn_blocking(move || {
        crate::connectors::oauth::imap_list(
            &creds,
            &host,
            port,
            limit,
            unread_only,
            &crate::tools::mail::MailDateFilter::default(),
        )
    });
    let list = tokio::time::timeout(std::time::Duration::from_secs(20), task)
        .await
        .map_err(|_| err_json(StatusCode::BAD_GATEWAY, "connector_timeout", "读取邮箱超时"))?
        .map_err(|e| internal(crate::error::Error::config(e.to_string())))?
        .map_err(|e| {
            err_json(
                StatusCode::BAD_GATEWAY,
                "connector_unavailable",
                &e.to_string(),
            )
        })?;
    api_ok(list)
}

#[derive(serde::Deserialize)]
struct LimitQuery {
    limit: Option<usize>,
}

async fn connector_reminders_list(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<LimitQuery>,
) -> ApiResult {
    if !st.runtime.connectors.enabled("reminders") {
        return Err(connector_not_connected("reminders"));
    }
    let limit = q.limit.unwrap_or(20);
    let list = crate::tools::reminders::fetch_apple_reminders(limit)
        .await
        .map_err(internal)?;
    api_ok(list)
}

async fn connector_calendar_list(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<LimitQuery>,
) -> ApiResult {
    if !st.runtime.connectors.enabled("calendar") {
        return Err(connector_not_connected("calendar"));
    }
    let limit = q.limit.unwrap_or(20);
    let list = crate::tools::calendar::fetch_today_calendar_events(limit)
        .await
        .map_err(internal)?;
    api_ok(list)
}

// ---------- 项目（P1.29，ADR-0034）----------

/// 项目解析：显式给出用 id / 名字（写错即 404）；缺省按服务进程的工作目录
/// 归属；空串 = 显式「不属于任何项目」。
fn pick_project(
    rt: &Runtime,
    given: Option<&str>,
) -> std::result::Result<Option<crate::store::Project>, ApiErr> {
    match given.map(str::trim) {
        Some("") => Ok(None),
        Some(g) => rt
            .store
            .project_resolve(g)
            .map(Some)
            .map_err(|e| not_found(&e.to_string())),
        None => rt
            .store
            .project_by_dir(&rt.config.work_dir)
            .map_err(internal),
    }
}

/// 必需项目（写/读单个项目时用）：解析不到即 404，而不是静默落到「无项目」。
fn require_project(
    rt: &Runtime,
    given: Option<&str>,
) -> std::result::Result<crate::store::Project, ApiErr> {
    pick_project(rt, given)?.ok_or_else(|| {
        not_found(&format!(
            "当前工作目录 {} 不属于任何项目：请在项目根目录启动，或显式传 project",
            rt.config.work_dir.display()
        ))
    })
}

fn project_view(
    rt: &Runtime,
    p: &crate::store::Project,
) -> std::result::Result<crate::api::ProjectView, ApiErr> {
    let tasks = rt.store.project_task_count(&p.id).map_err(internal)?;
    let docs = rt.store.project_doc_list(&p.id).map_err(internal)?.len() as u64;
    Ok(crate::api::ProjectView::build(p, tasks, docs))
}

#[derive(serde::Deserialize)]
struct ProjectListQuery {
    #[serde(default)]
    all: bool,
}

/// `project.list`：项目一览（默认不含已归档）。
async fn project_list(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<ProjectListQuery>,
) -> ApiResult {
    let rt = Arc::clone(&st.runtime);
    let all = q.all;
    let projects = tokio::task::spawn_blocking(move || {
        let rows = rt.store.project_list(all).map_err(internal)?;
        let mut out = Vec::with_capacity(rows.len());
        for p in &rows {
            out.push(project_view(&rt, p)?);
        }
        Ok::<_, ApiErr>(out)
    })
    .await
    .map_err(|e| internal(crate::error::Error::store(format!("后台线程失败：{e}"))))??;
    api_ok(crate::api::ProjectListResult { projects })
}

#[derive(serde::Deserialize)]
struct ProjectShowQuery {
    /// 项目 id / 名字；省略 = 按工作目录归属。
    id: Option<String>,
}

/// `project.show`：项目详情 + 共享上下文全文（UI 编辑用）。
async fn project_show(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<ProjectShowQuery>,
) -> ApiResult {
    let rt = Arc::clone(&st.runtime);
    let id = q.id;
    let result = tokio::task::spawn_blocking(move || {
        let p = require_project(&rt, id.as_deref())?;
        let docs = rt.store.project_doc_list(&p.id).map_err(internal)?;
        let project = project_view(&rt, &p)?;
        Ok::<_, ApiErr>(crate::api::ProjectShowResult {
            project,
            docs: docs
                .iter()
                .map(|d| crate::api::ProjectDocView::from_doc(d, true))
                .collect(),
        })
    })
    .await
    .map_err(|e| internal(crate::error::Error::store(format!("后台线程失败：{e}"))))??;
    api_ok(result)
}

#[derive(serde::Deserialize)]
struct ProjectBoardQuery {
    id: Option<String>,
    limit: Option<usize>,
}

/// `project.board`：看板——该项目的任务（状态 / 是否需要人 / 产出）。
async fn project_board(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Query(q): Query<ProjectBoardQuery>,
) -> ApiResult {
    let rt = Arc::clone(&st.runtime);
    let p = require_project(&rt, q.id.as_deref())?;
    let limit = q.limit.unwrap_or(50).min(200);
    let tasks = rt
        .store
        .project_tasks(&p.id, Some(limit))
        .map_err(internal)?;
    api_ok(crate::api::ProjectBoardResult {
        project: project_view(&rt, &p)?,
        tasks: tasks.iter().map(crate::api::TaskView::brief_from).collect(),
    })
}

/// `project.create`：新建项目（`root_dir` 缺省 = 服务进程的工作目录）。
async fn project_create(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<crate::api::ProjectCreate>,
) -> ApiResult {
    let rt = Arc::clone(&st.runtime);
    let root = req
        .root_dir
        .clone()
        .unwrap_or_else(|| rt.config.work_dir.to_string_lossy().to_string());
    let p = rt
        .store
        .project_create(&req.name, &root)
        .map_err(|e| err_json(StatusCode::BAD_REQUEST, "invalid_request", &e.to_string()))?;
    api_ok(project_view(&rt, &p)?)
}

/// `project.doc.save`：写一条共享上下文文档（同标题覆盖）。
async fn project_doc_save(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<crate::api::ProjectDocSave>,
) -> ApiResult {
    let rt = Arc::clone(&st.runtime);
    let p = require_project(&rt, req.project.as_deref())?;
    let d = rt
        .store
        .project_doc_set(&p.id, &req.title, &req.body)
        .map_err(|e| err_json(StatusCode::BAD_REQUEST, "invalid_request", &e.to_string()))?;
    api_ok(crate::api::ProjectDocView::from_doc(&d, false))
}

/// `project.doc.remove`
async fn project_doc_remove(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<crate::api::ProjectDocRemove>,
) -> ApiResult {
    let rt = Arc::clone(&st.runtime);
    let p = require_project(&rt, req.project.as_deref())?;
    let removed = rt
        .store
        .project_doc_remove(&p.id, &req.title)
        .map_err(internal)?;
    api_ok(crate::api::ProjectDocRemoved {
        removed,
        title: req.title,
    })
}

/// `project.archive`：软删（任务与文档保留）。
async fn project_archive(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<crate::api::ProjectArchive>,
) -> ApiResult {
    let rt = Arc::clone(&st.runtime);
    let p = rt
        .store
        .project_resolve(&req.project)
        .map_err(|e| not_found(&e.to_string()))?;
    let p = rt.store.project_archive(&p.id).map_err(internal)?;
    api_ok(project_view(&rt, &p)?)
}

/// `project.assign`：把已有任务挂到项目（`project` 空串 = 移出项目）。
async fn project_assign(
    _auth: Authed,
    State(st): State<Arc<ApiState>>,
    Json(req): Json<crate::api::ProjectAssign>,
) -> ApiResult {
    let rt = Arc::clone(&st.runtime);
    let target = pick_project(&rt, req.project.as_deref())?;
    rt.store
        .set_task_project(&req.task_id, target.as_ref().map(|p| p.id.as_str()))
        .map_err(|e| not_found(&e.to_string()))?;
    let task = rt
        .store
        .get_task(&req.task_id)
        .map_err(internal)?
        .ok_or_else(|| not_found("任务不存在"))?;
    api_ok(TaskView::from(&task))
}

/// 客户端骨架：Node / TSX 侧照这个写（类型从 `api/` 生成）。
pub fn contract_skeleton() -> String {
    r#"// 契约 v4 —— 由 apps/cli/src/api/ 生成，手写无效
//
// 端点清单（只增不改；不兼容变更升主版本——v4 删除了语音识别族）：
//   GET  /v1/health
//   POST /v1/task/create | /v1/task/run | /v1/task/cancel | /v1/task/steer
//   POST /v1/task/continue | /v1/task/session/clear
//   POST /v1/task/chat
//   POST /v1/chat/send | GET /v1/chat/messages | POST /v1/chat/messages/delete   （聊天入口，ADR-0040）
//   POST /v1/chat/compact   （手动压缩早期对话上下文；v4 内加法）
//   POST /v1/chat/send/stream | GET /v1/chat/streams/{stream_id}
//        （A2UI 流式聊天：start 回执 + 可续读增量帧）
//   POST /v1/a2ui/sessions/{session_id}/events   （renderer 事件回传，原生专用）
//   POST /v1/task/resume | /v1/task/abandon
//   POST /v1/task/dep | /v1/task/schedule
//   GET  /v1/task/list | /v1/task/show | /v1/task/graph | /v1/task/inbox
//   GET  /v1/schedules   POST /v1/schedules/save | /v1/schedules/delete | /v1/schedules/toggle   （Cron 定时任务）
//   GET  /v1/audit/list
//   GET  /v1/sync/events | /v1/sync/latest   POST /v1/sync/ack
//   GET  /v1/sync/terminal/stream   （任务终态 SSE 推流，桌面桥长连接）
//   GET  /v1/suggest/list    POST /v1/suggest/decide
//   GET  /v1/notifications/pending   POST /v1/notifications/ack   （原生专用；pending 附带宿主用的 prefs）
//   GET  /v1/notifications/settings   POST /v1/notifications/settings   （原生专用；写 config.toml [proactive]）
//   GET  /v1/usage
//   GET  /v1/usage/daily   （按本地自然日聚合；bot=<id> 过滤单个助理）
//   GET  /v1/browser/status | /v1/browser/sessions   （agent-browser 观察面，ADR-0027）
//   GET  /v1/desktop/status | /v1/desktop/sessions   （agent-desktop 观察面，ADR-0030）
//   GET  /v1/diagnostics   （原生专用；只返回脱敏状态与安全恢复提示）
//   GET  /v1/plugins
//   GET  /v1/billing/checkout?plan=plus|pro|ultra   （只回 Dodo 托管收银台的 https 跳转地址，不代收）
//   GET  /v1/billing/status?refresh=true|false      （当前订阅档位与周额度剩余状态，底层隐藏 token pool 不对外暴露，只读）
//   POST /v1/teach/start | /v1/teach/stop   （演示录制 → 技能草稿，ADR-0029）
//   GET  /v1/resources
//   GET  /v1/deliverables
//   GET  /v1/craft | /v1/craft/bundle
//   GET  /v1/approval/list   POST /v1/approval/decide
//   GET  /v1/ask/pending   POST /v1/ask/answer   （Pally Kit ask_user，ADR-0047）
//   GET  /v1/secret/status   POST /v1/secret/set | /v1/secret/clear
//   POST /v1/device/register | /v1/device/revoke | /v1/device/heartbeat | /v1/device/pubkey
//   POST /v1/device/pair/start
//   GET  /v1/device/list
//   POST /v1/auth/ticket
//   GET  /v1/account/session
//   POST /v1/account/login/start { provider } | /v1/account/login/cancel | /v1/account/logout   （原生专用）
//   GET  /v1/model/import/scan  POST /v1/model/import/apply
//   GET  /v1/model/profiles   （全局默认 + 各助理可指派的模型 Profile，不含密钥）
//   GET  /v1/soul?bot=<id>   POST /v1/soul/set { bot, content }   （助理 Soul 底稿）
//   GET  /v1/mcp/servers   POST /v1/mcp/server/save | /v1/mcp/server/remove | /v1/mcp/test
//   GET  /v1/skills   POST /v1/skills/save | /v1/skills/remove | /v1/skills/toggle
//   POST /v1/agents/register
//   GET  /v1/agent/workspace?bot=<id>   POST /v1/agent/workspace { bot, work_dir }   （助理工作区，POST 原生专用）
//   GET  /v1/agent/workspace/files?bot=<id>&q=<q>&limit=<n>   （工作区目录与文件检索，供输入框 @ 提及）
//   GET  /v1/memory/list | POST /v1/memory/migrate   （长期记忆视图与显式迁移，右侧面板「记忆」页）
//   POST /v1/memory/create | /v1/memory/update | /v1/memory/delete
//   GET  /v1/import/scan   POST /v1/import/apply   （原生专用；跨 agent skill / MCP 迁移）
//   POST /v1/policy/evaluate
//   GET  /v1/policy/mode   POST /v1/policy/mode { mode: "ask" | "allow_all" }   （原生专用）
//   GET  /v1/connectors   POST /v1/connector/connect | /v1/connector/disconnect
//   POST /v1/connector/health/sync
//   GET  /v1/connector/location/pending   POST /v1/connector/location/fix   （原生专用，按需取一次）
//        connect 请求体：{ id, auth?: "oauth-browser"|"oauth"|"password", email?,
//        password?, imap_host?, imap_port?, device_code? }；oauth 分两步（先拿
//        user_code / device_code，用户批准后带 device_code 再 POST 一次）。
//        oauth-browser 不需要 email：CLI 起 127.0.0.1 回环监听并打开系统浏览器，
//        用户在官方授权页点「允许」即完成，回调落地后连接器列表里就是 connected。
//   GET  /v1/im/status   POST /v1/im/connect | /v1/im/disconnect | /v1/im/bind | /v1/im/chats | /v1/im/messages | /v1/im/send
//   POST /v1/im/scan/start | /v1/im/scan/poll | /v1/im/scan/verify | /v1/im/scan/cancel
//        扫码一键创建（注册轮询在 ImManager 的后台任务里跑，poll 只读会话
//        快照，响应 phase ∈ starting|qr_ready|need_verifycode|connected|failed；
//        verify 把用户回填的数字验证码塞给后台任务，仅微信 need_verifycode
//        阶段用）。IM 已按 provider 泛化（加法）：请求体可选 `provider`
//        （缺省 feishu，钉钉 = dingtalk，微信 = wechat）；status 响应新增
//        `providers` 数组（legacy 飞书字段保留）。飞书 = RFC 8628 设备码注册；
//        钉钉 = oapi.dingtalk.com/app/registration device flow，收消息走
//        Stream Mode 长连接（会话/消息为进程内缓存，重启清空），发送走官方
//        OpenAPI；微信 = ClawBot 官方插件通道（iLink 协议）：扫码登录换
//        bot_token，getupdates 长轮询收、sendmessage 发（仅私信），need_verifycode
//        时回填手机上显示的数字继续；企微 / Slack 未接入。
//   GET  /v1/connector/mail/list | /v1/connector/reminders/list | /v1/connector/calendar/list
//   GET  /v1/federation/inbox | /v1/federation/peers
//   GET  /v1/federation/rules   POST /v1/federation/rule/revoke   （原生专用）
//   POST /v1/federation/send | /v1/federation/deliver | /v1/federation/share
//   POST /v1/federation/mark-read
//   GET  /v1/project/list | /v1/project/show | /v1/project/board   （项目，ADR-0034）
//   POST /v1/project/create | /v1/project/doc/save | /v1/project/doc/remove
//        | /v1/project/archive | /v1/project/assign
//        （task.create / task.run / task.chat / chat.send 均可带 project；
//         省略即按工作目录归属，空串 = 不属于任何项目）
//   GET  /v1/collaboration/assistants | /v1/collaboration/groups
//   POST /v1/collaboration/groups | /v1/collaboration/assignments
//   GET  /v1/collaboration/groups/{group_id}
//   GET  /v1/collaboration/groups/{group_id}/messages | /v1/collaboration/groups/{group_id}/tasks
//   POST /v1/collaboration/groups/{group_id}/messages
//   POST /v1/collaboration/assignments/{assignment_id}/accept | /v1/collaboration/assignments/{assignment_id}/decline
//   POST /v1/collaboration/assignments/{assignment_id}/cancel | /v1/collaboration/assignments/{assignment_id}/delegate
//   POST /v1/collaboration/context/preview   GET /v1/collaboration/events
//        （协作族请求体的 schema_version 固定为 3：那是协作负载版本，随该族
//          单独演进；与整份契约的版本号不是一回事）
//   GET  /v1/ws/echo
export type Risk = "R0" | "R1" | "R2" | "R3"
export type ApprovalMode = "ask" | "allow_all"
export type CollaborationErrorCode = "preview_stale" | "invalid_collaboration_request" | "forbidden" | "not_found" | "conflict" | "internal"
/** API error envelope. Only transport failures are retryable; preview_stale is always a 409 and retryable=false. */
export interface CollaborationApiError {
  status: "err"
  error: { code: CollaborationErrorCode; message: string; retryable: false }
  schema_version: 3
}
/** Host-only result metadata. network_failure means no authoritative API response arrived; retry a write only with its exact original idempotency key. */
export interface CollaborationTransportFailure {
  code: "network_failure"
  retryable: true
  error: string
}
export interface CollaborationAssistant { id: string; name: string }
export interface CollaborationMemberView {
  id: string
  actorType: "user" | "assistant"
  role: "owner" | "coordinator" | "member"
  status: "active"
  name: string
}
export interface CollaborationAttachmentView { id: string; name: string }
export interface CollaborationMessageView {
  id: string
  senderId: string
  senderType: "user" | "assistant"
  body: string
  createdAt: number
  senderName: string
  attachments: CollaborationAttachmentView[]
}
export interface CollaborationMessageSent { messageId: string; sequence: number }
export interface CollaborationAssignmentView {
  id: string
  runId: string
  title: string
  createdBy: string
  assignedTo: string
  assignedToId: string
  status: string
  canCancel: boolean
  canResume: boolean
  contextAccess: "revoked" | "limited"
  contextExpiresAt: number | null
  contextBundleId: string
  runStatus: string
  taskId: string | null
}
export interface CollaborationGroupView {
  id: string
  title: string
  ownerUserId: string
  revision: number
  members: CollaborationMemberView[]
  messages: CollaborationMessageView[]
  tasks: CollaborationAssignmentView[]
}
export interface CollaborationGroupsResult {
  groups: CollaborationGroupView[]
  assistants: CollaborationAssistant[]
  currentUserId: string
}
export interface CollaborationMessagesResult { items: CollaborationMessageView[] }
export interface CollaborationTasksResult { items: CollaborationAssignmentView[] }
export type CollaborationEventsResult = Array<{ sequence: number; group_id: string; type: string; payload: Record<string, unknown>; created_at: number }>
export interface CollaborationContextPreview {
  previewId: string
  recipientAgentId: string
  items: Array<{ kind: "message" | "attachment"; id: string; label: string; safeExcerpt?: string; mimeType?: string; access: "read_only" }>
  requestedActions: string[]
  effectiveActions: string[]
  deniedActions: string[]
  accessMode: "read_only" | "scoped"
  previewExpiresAt: number
  accessTtlMaxSeconds: number
  state: "preview_only"
}
export interface CollaborationAssignmentCreate {
  schema_version: 3
  groupId: string
  title: string
  recipientAgentId: string
  previewId: string
  idempotencyKey: string
}
export interface CollaborationAssignmentCreated {
  assignmentId: string
  contextBundleId: string
  status: "pending"
  bundleExpiresAt: number
  runId: string | null
}
export interface CollaborationGroupCreate {
  schema_version: 3
  title: string
  memberIds: string[]
  idempotencyKey: string
}
export interface CollaborationMessageSend {
  schema_version: 3
  body: string
  attachmentIds?: string[]
  idempotencyKey: string
}
export interface CollaborationContextPreviewRequest {
  schema_version: 3
  groupId: string
  recipientAgentId: string
  messageIds: string[]
  attachmentIds?: string[]
  requestedActions?: string[]
}
export interface CollaborationAssignmentAction {
  schema_version: 3
  idempotencyKey: string
}
export interface CollaborationAssignmentCancel extends CollaborationAssignmentAction { groupId: string }
export interface CollaborationAssignmentDelegate extends CollaborationAssignmentCreate { parentAssignmentId: string }
export interface CollaborationAssignmentMutationResult {
  assignmentId: string
  taskId?: string | null
  groupId?: string
  assigneeAgentId?: string
  title?: string
  status: string
  contextBundleId?: string
  runId?: string | null
  runStatus?: string | null
}
/** preview_stale requires a new context.preview and a new idempotency key; never resubmit the stale previewId. */
export interface CollaborationResultError {
  requestId: string
  method: string
  ok: false
  code: CollaborationErrorCode | "network_failure" | "invalid_method"
  retryable: boolean
  error: string
}
export type TaskState =
  | "queued" | "running" | "waiting_approval"
  | "succeeded" | "failed" | "cancelled" | "timed_out"
  | "rejected" | "interrupted"

/** Privacy-minimized Run summary; never includes prompt, parameters, error, or result.
 * `title` is a fixed allowlisted action label, never task title, prompt, recipient, parameters, model output, or plugin name.
 * can_resume is true only for a uniquely addressable, safe `interrupted` task.
 * `waiting_user` always requires the declared action first and is never directly resumable.
 */
export interface TaskInboxItem {
  run_id: string
  task_id: string
  step_id?: string
  title: string
  status: "interrupted" | "waiting_user"
  can_resume: boolean
  required_action: "resume" | "approval" | "reconcile" | "review"
  resolution_options: Array<"confirmed_applied" | "confirmed_not_applied">
}
export interface TaskInbox {
  items: TaskInboxItem[]
}

export interface RequestMeta {
  schema_version: 3
  idempotency_key?: string
  client?: string
}

export interface TaskView {
  id: string
  title: string
  state: TaskState
  needs_human: boolean
  seq: number
  created_at: number
  updated_at: number
  last_error?: string | null
  /** 归属项目（projects.id；null = 不属于任何项目，ADR-0034） */
  project?: string | null
  /** 最近一步活动（工具调用 / 审批闸门；只在 task/list 对活动态任务回填） */
  activity?: TaskActivityView | null
}
/** 任务最近一步活动：只放结构化事实，文案由展示层映射；不含工具参数与结果正文 */
export interface TaskActivityView {
  kind: string
  tool?: string
  ok?: boolean
  seq: number
  at: number
}
/** task.continue —— 并入已有任务续跑；task.session.clear —— 清除对话 session */
export interface TaskContinue {
  schema_version: 2
  idempotency_key?: string
  client?: string
  task_id: string
  message: string
}
export interface TaskSessionClear {
  schema_version: 2
  idempotency_key?: string
  client?: string
  task_id: string
}
export interface TaskSessionCleared {
  task_id: string
  cleared: boolean
}
export interface TaskChat {
  schema_version: 2
  idempotency_key?: string
  client?: string
  prompt: string
  bot_id?: string
  title?: string
  /** 新建时钉扎的模型 Profile id；并入已有任务时沿用该任务创建时的选择 */
  model_profile?: string
  /** 归属项目（id / 名字）；省略即按工作目录归属，ADR-0034 */
  project?: string
}
export interface TaskChatResult {
  continued: boolean
  task: TaskView
}
/** chat.send —— 双 Agent 聊天入口（ADR-0040）：前台 Chat Agent 直接回答 */
export interface ChatSend {
  schema_version: 2
  idempotency_key?: string
  client?: string
  prompt: string
  bot_id?: string
  title?: string
  /** 新建时钉扎的模型 Profile id；并入已有任务时沿用该任务创建时的选择 */
  model_profile?: string
  /** 归属项目（id / 名字）；省略即按工作目录归属，ADR-0034 */
  project?: string
  /** 编辑重发：非空 = 原地更新该 feed user 行（seq）正文并以它为锚重跑回合；省略 = 新发一条 */
  edit_seq?: number
}
/** 对话 feed 的一行（seq 单调递增，客户端按游标增量拉取并去重） */
export interface ChatMessageView {
  seq: number
  /** 与稳定持久 row 主键 `seq` 同值的字符串别名；供 stream.sourceMessageId 关联。 */
  source_message_id: string
  bot_id: string
  text: string
  task_id?: string | null
  created_at: number
}
export interface ChatSendResult {
  /** 前台当场的回复；可能为空——回合超时或被更新的消息取代，稍后经 chat.messages 到达 */
  reply: ChatMessageView[]
  task: TaskView
  continued: boolean
}
export interface ChatMessagesResult {
  messages: ChatMessageView[]
}
export interface ChatMessagesDelete {
  schema_version: 2
  idempotency_key?: string
  client?: string
  bot_id: string
  seqs: number[]
}
export interface ChatMessagesDeleted {
  bot_id: string
  deleted: number
}

/** project.* —— 项目（个人工作区，ADR-0034）：任务作用域 + 共享上下文 + 看板 */
export interface ProjectView {
  id: string
  name: string
  root_dir: string
  created_at: number
  updated_at: number
  archived: boolean
  task_count: number
  doc_count: number
}
export interface ProjectDocView {
  title: string
  chars: number
  updated_at: number
  /** 仅 project.show 带正文 */
  body?: string
}
export interface ProjectListResult {
  projects: ProjectView[]
}
export interface ProjectShowResult {
  project: ProjectView
  docs: ProjectDocView[]
}
export interface ProjectBoardResult {
  project: ProjectView
  tasks: TaskView[]
}
export interface ProjectCreate {
  schema_version: 2
  idempotency_key?: string
  client?: string
  name: string
  /** 工作目录；省略 = 服务进程的工作目录 */
  root_dir?: string
}
export interface ProjectDocSave {
  schema_version: 2
  idempotency_key?: string
  client?: string
  /** 目标项目（id / 名字）；省略 = 按工作目录归属 */
  project?: string
  title: string
  body: string
}
export interface ProjectDocRemove {
  schema_version: 2
  idempotency_key?: string
  client?: string
  project?: string
  title: string
}
export interface ProjectDocRemoved {
  removed: boolean
  title: string
}
export interface ProjectArchive {
  schema_version: 2
  idempotency_key?: string
  client?: string
  project: string
}
export interface ProjectAssign {
  schema_version: 2
  idempotency_key?: string
  client?: string
  task_id: string
  /** 缺省 = 按工作目录归属；空串 = 移出项目 */
  project?: string
}

export interface ApprovalView {
  id: string
  task_id: string
  action: string
  resource: string
  /** 客户端不得自行计算或改写 */
  normalized_parameters_hash: string
  risk: Risk
  requires_second_factor: boolean
  status: "pending" | "approved" | "denied" | "expired"
  expires_at: number
  created_at: number
}

/** secret.* —— 只能由宿主原生界面发起；永不返回明文 */
export interface SecretStatus {
  configured: boolean
  length?: number | null
  backend: "keychain" | "memory"
}

/** account.* —— 登录身份（Better Auth）。token 只在本机 Keychain，不下发模块。 */
export interface AccountSessionView {
  authenticated: boolean
  email?: string
  name?: string
  image?: string | null
  user_id?: string
  expires_at?: string
  base?: string
}

export interface AccountDeviceStartView {
  device_code: string
  user_code: string
  verification_uri: string
  verification_uri_complete?: string | null
  expires_in: number
  interval: number
}

export type ApiResponse<T> =
  | { status: "ok"; data: T; schema_version: number }
  | { status: "err"; error: { code: string; message: string; retryable: boolean }; schema_version: number }

/** device.* —— P0.12 最小控制面：register/list/revoke 为原生专用 */
export interface DeviceView {
  id: string
  name: string
  created_at: number
  revoked_at?: number | null
  last_seen?: number | null
  device_pubkey?: string | null
}

export type DiagnosticStatus = "ok" | "warning" | "not_configured" | "unknown" | "not_applicable"
export type DiagnosticAction = "connect_connector" | "pair_device"
export interface DiagnosticCheckView {
  id: string
  label: string
  status: DiagnosticStatus
  summary: string
  recovery?: string
  action?: DiagnosticAction
  resource_id?: string
}
export interface DiagnosticsView {
  generated_at: number
  checks: DiagnosticCheckView[]
}
export interface FederationRuleView {
  id: string
  peer: string
  fields: string[]
  mode: string
  expires_at: number
  revoked_at: number | null
}
export interface FederationRulesView { rules: FederationRuleView[] }
export interface FederationRuleRevoke extends RequestMeta { id: string }

/** auth.ticket —— 唯一无鉴权端点：设备凭据换短期票据（约 15 分钟） */
export interface TicketIssued {
  ticket: string
  expires_at: number
}

export interface Deliverable {
  path: string
  name: string
  dir: string
  bytes: number
  task_id: string
  task_title: string
  created_at: number
}

/** sync.* —— P1.3 连接恢复：断线续传游标
 *
 * 游标是**全局位置**（`sync/events` 里每条事件的 `position`，从 1 起），
 * 不是任务内 `seq`。`GET /sync/events` 另回 `after` / `next_position`。 */
export interface SyncAcked {
  client_id: string
  position: number
}

/**
 * 原生专用接口（宿主壳请求时带 `x-pally-native: 1`）：
 *   POST /v1/approval/decide   ApprovalDecide  -> ApprovalView
 *   GET  /v1/ask/pending                       -> AskRow[]   （Pally Kit，ADR-0047）
 *        AskRow = { request_id, task_id, created_at, ui: { kind, question, choices?, allow_multiple? } }
 *   POST /v1/ask/answer       AskAnswerReq     -> { answered: bool }
 *   GET  /v1/secret/status                     -> SecretStatus
 *   POST /v1/secret/set       { value }        -> SecretStatus
 *   POST /v1/secret/clear                      -> { cleared: true }
 *   POST /v1/device/register  { name }         -> { device_id, device_secret }
 *   GET  /v1/device/list                       -> DeviceView[]
 *   POST /v1/device/revoke    { device_id }    -> { revoked }
 *   POST /v1/device/heartbeat { device_id? }   -> { device_id, last_seen }
 *   POST /v1/device/pubkey    { device_id, pubkey } -> { device_id, pubkey }
 *   GET  /v1/federation/rules                  -> FederationRulesView
 *   POST /v1/federation/rule/revoke FederationRuleRevoke -> { id, revoked: true }
 *   GET  /v1/connector/location/pending        -> { request: LocationRequest | null }
 *   POST /v1/connector/location/fix LocationFix -> { accepted: bool }
 *        LocationFix = { request_id, lat?, lon?, accuracy_m?, at, error? }
 *   GET  /v1/diagnostics                       -> DiagnosticsView
 *        心跳：票据持有者省略 device_id 打自己的；公钥为 P2.1 验签地基
 * TSX 模块不授予 loopback 网络，也不得携带该头；缺头请求返回 native_only。
 *
 * 无鉴权端点（凭据即鉴权）：
 *   POST /v1/auth/ticket      { device_id, device_secret } -> TicketIssued
 *
 * 模型配置一键导入（原生专用）：
 *   GET  /v1/model/import/scan                 -> ModelImportCandidate[]
 *   POST /v1/model/import/apply { id, set_default? } -> { provider, id, base_url }
 *        ModelImportCandidate = { id, source, provider, api, base_url, model,
 *                                 model_label: string | null,
 *                                 context_window: number | null, has_key }
 * scan 结果不含密钥（只有 has_key）；apply 时密钥直写 Keychain，且总是建档
 * （model_profiles 行 + 命名 Key 条目）；set_default 缺省 true = 同时切全局默认，
 * false 只建档不动全局（单个助理在卡片里导入自己的模型）。
 * context_window 是来源配置里的真实窗口（pi contextWindow / OpenCode
 * limit.context / Codex model_context_window）；来源没给 = null，不猜。
 *
 * 跨 agent 扩展导入（原生专用；skill 软链迁移 / MCP 配置合并）：
 *   GET  /v1/import/scan                 -> ExtImportCandidate[]
 *        ExtImportCandidate = { id, kind: "skill"|"mcp", name, sources: string[],
 *                               description, installed, has_secret }
 *        id 形如 "skill:<name>" / "mcp:<name>"；sources 是来源 agent
 *        （claude / codex / gemini / opencode / cursor / agents）。
 *        scan 只读对方配置，结果不含密钥值（MCP 只有 has_secret）。
 *   POST /v1/import/apply { id }         -> { id, kind, name, action }
 *        action: "linked"（skill 软链进 <data_dir>/skills/）/ "merged"（MCP 并入
 *        mcp.json）/ "exists"（同名已在，跳过）。只增不覆盖；apply 才重读来源，
 *        MCP 的 env / header 值直写 mcp.json，不经过界面与日志。
 *        skills.list 同时回 skills.json 与 SKILL.md 目录技能（id 形如 "dir:<name>"，
 *        来自 <data_dir>/skills/ 与 ~/.agents/skills，恒启用）；目录技能不能
 *        save / toggle，skills.remove 对 dir: id 只解除 Pally 自有的迁移软链。
 *
 * 模型 Profile（需鉴权，不强制原生专用；均不含密钥）：
 *   GET  /v1/model/profiles                    -> { default: { provider, id, base_url },
 *                                                 profiles: ModelProfile[] }
 *        ModelProfile = { id, provider, model, base_url: string | null,
 *                         label: string | null, context_window: number | null,
 *                         created_at }
 *        task.create / task.run / task.chat 请求体带 model_profile?: string
 *        在任务创建时钉扎；续跑沿用，改助理的模型只影响之后的对话。
 *
 * 助理 Soul（P1.26，需鉴权；人格底稿，模型经任务内 soul_note 工具自我追加）：
 *   GET  /v1/soul?bot=<id>                     -> { bot, content: string | null }
 *   POST /v1/soul/set  { bot, content }        -> { ok, bot }
 *        content 全文覆盖；空串 = 清空（删行）。run 时按任务标题前缀归属注入
 *        提示词（「## 你的 Soul」段），没有底稿 = 与全局 AGENT_RULES 无差别。
 *
 * 同步续传（P1.3，鉴权同普通接口；游标按客户端隔离）：
 *   GET  /v1/sync/events?after=&limit=  -> { after, events: EventView[] }
 *        after 缺省 = 服务端该客户端游标；事件按 event_id 去重消费
 *   POST /v1/sync/ack   { seq }         -> SyncAcked
 *        游标只前进；回退返回 409 cursor_regressed
 *
 * 用量与成本（P1.7，只含数字与模型标识）：
 *   GET  /v1/usage?days=30                 -> { days, models: UsageSummary[] }
 *        UsageSummary = { provider, model, calls, input, output, cache_read,
 *                         cache_write, total, cost_usd }
 *   GET  /v1/billing/status?refresh=       -> { authenticated, plan, status, weekly_remaining_percent, weekly_resets_at, daily_tasks_used, daily_tasks_limit }
 *   GET  /v1/schedules                     -> { schedules: ScheduledTask[] }
 *   POST /v1/schedules/save { id?, title, prompt, bot_id?, cron_expr, enabled? } -> { schedule: ScheduledTask }
 *   POST /v1/schedules/delete { id }       -> { deleted: bool }
 *   POST /v1/schedules/toggle { id, enabled } -> { schedule: ScheduledTask }
 *   GET  /v1/usage/daily?days=105&bot=<id> -> { days, bot, daily: UsageDaily[], context }
 *        按本地自然日聚合（含今天；没有调用的日子不出行）；bot 缺省 = 全部任务，
 *        给定时含 bot:<id>: 任务与 chat:<id> 前台聊天回合
 *        UsageDaily   = { date, calls, tokens, cost_usd }
 *        context（v1 加法）= { tokens, model, window: number | null,
 *                              updated_at, recent: number[] } | null
 *        最近一次调用的上下文占用（input+cache_read+cache_write）与最近 12 次
 *        走势（旧 → 新，末位 = 当前值）；window 是该次模型的真实窗口（未知 = null）；
 *        没有调用记录 = null
 *        context.breakdown（v4 加法）= { sys, tools, files, chat, mem } | null
 *        五分类真实占用估算，五项之和 == context.tokens；老记录缺字段 = null
 *   POST /v1/chat/compact { bot_id? }  -> CompactContextOutcome（v4 内加法）
 *        CompactContextOutcome = { bot_id, compacted, message, compacted_messages,
 *                                   kept_messages, before_tokens, after_tokens,
 *                                   saved_tokens, context: UsageContextData | null }
 *        较早对话归纳为一条 event 摘要后按原 seq 落库；bot_id 缺省 = default
 *
 * 审批模式（原生专用；CLI 决定并落 config.toml，切换免重启）：
 *   GET  /v1/policy/mode                 -> { mode: ApprovalMode }
 *   POST /v1/policy/mode { mode }        -> { mode: ApprovalMode }
 *        ask       = R1 自动，R2/R3 逐次确认（默认）
 *        allow_all = R1/R2 自动，R3（密钥/设备/审批等）仍强制确认；越界路径仍拒绝
 *
 * 浏览器观察面（ADR-0027；agent-browser 未安装 = sessions 空数组）：
 *   GET  /v1/browser/status                -> { installed, version: string | null }
 *   GET  /v1/browser/sessions              -> { sessions: BrowserSession[] }
 *        BrowserSession = { name, url, frame_path, frame_rev, updated_at }
 *        frame_path 是 CLI 落盘的最新帧绝对路径（每帧新文件名，换名即破缓存）；
 *        帧字节不过 API。浏览器操作本身走 agent-browser 的 MCP server（R2 闸门）
 *
 * 桌面观察面（ADR-0030；agent-desktop 未装 / 最近无桌面工具调用 = 空数组）：
 *   GET  /v1/desktop/status                -> { installed, version, permissions }
 *        permissions = { accessibility: bool | null, screen_recording: bool | null }
 *   GET  /v1/desktop/sessions              -> { sessions: BrowserSession[] }（同形）
 *   GET  /v1/diagnostics                   -> DiagnosticsView
 *        checks 不含原始探测错误、密钥、账号详情或消息正文；action 仅指向既有原生入口
 *        目标（app / 窗口）来自 MCP 客户层瞬时通报；宿主把 browser+desktop 两个
 *        来源合并进同一个 browserSessions 事件，模块与画中画零改动
 *
 * 插件与功能开关（ADR-0014；开源发行版两个数组为空）：
 *   GET  /v1/plugins                       -> { plugins: PluginInfo[], features: FeatureFlag[] }
 *        PluginInfo  = { id, version, requires: string[], provides: string[], hooks: string[], disabled }
 *        FeatureFlag = { plugin, id, label, enabled }   // 只影响壳 / UI 展示，不参与判定
 *        插件自己的端点在 /v1/x/<plugin_id>/…，不在本骨架内
 *
 * 本机资源（右侧工作面板「资源」页的只读事实；不含密钥，不碰 Keychain）：
 *   GET  /v1/resources                     -> { model, plugins: PluginInfo[], tools: ToolInfo[], storage, relay }
 *        model    = { provider, model, base_url: string | null, offline }
 *        ToolInfo = { name, declared_risk: Risk, retryable }
 *        storage  = { data_dir, work_dir, db_bytes: number | null, retention_days }
 *                   work_dir 是绝对路径（宿主 previewArtifact 校验「预览文件必须
 *                   落在工作区内」就用它；模块侧不需要读）
 *        relay    = string | null                         // 出站 Relay 基址，无则 null
 *
 * 交付文件（最近任务最终回复里引用、且在工作区里产出的文件；生成脚本等过程文件不列）：
 *   GET  /v1/deliverables?limit=           -> { files: Deliverable[] }
 *        Deliverable = { path, name, dir, bytes, task_id, task_title, created_at }
 *        v1 加法：响应同时带 dev_servers，完整形状是
 *        { files: Deliverable[], dev_servers: DevServer[] }
 *        DevServer = { url, task_id, task_title, created_at }
 *        dev_servers 只收任务最终回复里的回环字面地址（http://127.0.0.1:<port>/ 或
 *        http://[::1]:<port>/，显式端口）；localhost / 0.0.0.0 / 局域网 / https 不列。
 *
 * Craft（模型现写的 NSH 小应用，ADR-0037；编译在 CLI，产物由宿主原地加载）：
 *   GET  /v1/craft                         -> { root, apps: CraftApp[] }
 *        CraftApp   = { id, dir, entry: string | null, built: CraftBuilt | null }
 *        CraftBuilt = { schema_version, id, title, entry, bundle, build, bytes,
 *                       built_at, natives: string[], url_schemes: string[],
 *                       assets: string[], capabilities: unknown }
 *        root = <work_dir>/craft；只读事实，不含正文与密钥。
 *   GET  /v1/craft/bundle?id=              -> { id, app_id, asset_root, code }
 *        原生专用：code 是要交给沙箱执行的 ES module 文本，模块侧永不取得；
 *        授予面与加载都在宿主（granted 为空集，app_id = dev.pally.craft.<id>）。
 *
 * 主动服务建议（P1.4/P1.5，仅 [proactive] enabled 时有内容）：
 *   GET  /v1/suggest/list?limit=             -> SuggestionView[]
 *   POST /v1/suggest/decide { id, decision } -> SuggestDecided
 *        accept 建任务（R2+ 照常停审批闸门）；dismiss 忽略。原生专用。
 *
 * 桌面通知 feed（P1.22；免打扰/频率由 CLI 判定，原生专用）：
 *   GET  /v1/notifications/pending?limit= -> { notifications: NotificationView[] }
 *   POST /v1/notifications/ack { ids }     -> { acked: number }
 *        NotificationView = { id, kind, ref_id, title, body, created_at }
 *        ack 表示宿主已弹通知；重复 ack 幂等。
 *
 * export interface SuggestionView {
 *   id: string; source: string; ext_id: string
 *   title: string; detail: string
 *   risk: "R0" | "R1" | "R2" | "R3"
 *   reason: string; status: string; created_at: number
 * }
 * export interface SuggestDecided {
 *   id: string; status: string; task?: TaskView | null
 * }
 */
"#
        .replace("schema_version: 2", &format!("schema_version: {CONTRACT_VERSION}"))
}

/// 插件端点（ADR-0014）：每个插件的 Router 挂到 `/v1/x/<id>`，状态与鉴权提取器
/// 与核心端点同一套（`plugin::api`）。契约 v1 骨架不含这些端点，由插件自带契约。
fn plugin_routes() -> Router<Arc<ApiState>> {
    let mut r = Router::new();
    for (id, routes) in crate::plugin::installed().routers() {
        r = r.nest(&format!("/v1/x/{id}"), routes);
    }
    r
}
