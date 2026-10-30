//! 本地 IPC —— 只监听 loopback，用最薄的 HTTP/JSON 承载 `api/` 契约。
//!
//! 硬约束（`PRD §6.3`）：
//! - 默认只监听 loopback（`127.0.0.1`）或 UDS；由 `config.validate()` 强制。
//! - 每个请求都要会话鉴权（一次性 token，写在 data_dir 里，权限 0600）。
//! - 这里**不做业务决策**：只做鉴权、限流、把请求交给 `runtime::*`。

use std::net::SocketAddr;
use std::sync::Arc;

use axum::extract::{Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::IntoResponse;
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::Deserialize;

use crate::api::{
    ApiResponse, ApprovalDecide, ApprovalView, DeviceRegister, DeviceRegistered, DeviceRevoke,
    DeviceTicketRequest, DeviceView, EventView, ModelImportApply, ModelImported, PolicyProbe,
    PolicyResult, SecretSet, TaskCreate, TaskCreated, TaskList, TaskRun, TaskView, TicketIssued,
    CONTRACT_VERSION,
};
use crate::error::Result;
use crate::runtime::Runtime;

/// 服务句柄。
pub struct Server {
    pub runtime: Arc<Runtime>,
    /// 本地会话 token（每次 `serve` 启动重新生成）。
    pub token: String,
}

impl Server {
    pub fn new(runtime: Arc<Runtime>) -> Self {
        // 主 token 归 Runtime 所有（票据与主 token 的判定统一在 authenticate）。
        let token = runtime.instance_token.clone();
        Self { runtime, token }
    }

    /// 启动监听。返回实际地址（端口可能由内核分配）。
    pub async fn serve(self, bind: &str) -> Result<SocketAddr> {
        let token = self.token.clone();
        let data_dir = self.runtime.config.data_dir.clone();
        let app = self.router();
        let listener = tokio::net::TcpListener::bind(bind).await?;
        let addr = listener.local_addr()?;

        // 发现文件：data_dir/ipc.json（0600）。宿主壳靠它找到地址与 token；
        // 权限 0600 = 只有本用户可读（TSX 模块在 QuickJS 沙箱里，没有文件系统能力）。
        let discovery = serde_json::json!({
            "addr": addr.to_string(),
            "token": token,
            "contract_version": CONTRACT_VERSION,
        });
        let discovery_path = data_dir.join("ipc.json");
        std::fs::write(&discovery_path, serde_json::to_vec(&discovery)?)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ =
                std::fs::set_permissions(&discovery_path, std::fs::Permissions::from_mode(0o600));
        }

        tracing::info!(target: "pally::api", %addr, "本地 IPC 已启动（仅 loopback）");
        axum::serve(listener, app)
            .await
            .map_err(|e| crate::error::Error::config(format!("IPC 服务失败：{e}")))?;
        Ok(addr)
    }

    pub fn router(self) -> Router {
        let state = Arc::new(Inner {
            runtime: self.runtime,
        });
        Router::new()
            .route("/v1/health", get(health))
            .route("/v1/task/create", post(task_create))
            .route("/v1/task/run", post(task_run))
            .route("/v1/task/list", get(task_list))
            .route("/v1/task/show", get(task_show))
            .route("/v1/task/cancel", post(task_cancel))
            .route("/v1/task/steer", post(task_steer))
            .route("/v1/audit/list", get(audit_list))
            .route("/v1/approval/list", get(approval_list))
            .route("/v1/approval/decide", post(approval_decide))
            .route("/v1/secret/status", get(secret_status))
            .route("/v1/secret/set", post(secret_set))
            .route("/v1/secret/clear", post(secret_clear))
            .route("/v1/device/register", post(device_register))
            .route("/v1/device/list", get(device_list))
            .route("/v1/device/revoke", post(device_revoke))
            .route("/v1/auth/ticket", post(auth_ticket))
            .route("/v1/model/import/scan", get(model_import_scan))
            .route("/v1/model/import/apply", post(model_import_apply))
            .route("/v1/policy/evaluate", post(policy_evaluate))
            .route("/v1/connector/mail/list", get(connector_mail_list))
            .with_state(state)
    }
}

struct Inner {
    runtime: Arc<Runtime>,
}

fn check(
    headers: &HeaderMap,
    st: &Inner,
) -> std::result::Result<(), (StatusCode, Json<serde_json::Value>)> {
    // P0.12：接受两种凭据——主 token（owner / 本机路径）或有效且未撤销的
    // 设备票据（壳接回路径）。判定在 Runtime.authenticate，这里不做决策。
    let presented = headers
        .get("x-pally-token")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    match st.runtime.authenticate(presented) {
        crate::runtime::AuthOutcome::Owner | crate::runtime::AuthOutcome::Device(_) => Ok(()),
        crate::runtime::AuthOutcome::Invalid => Err((
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({
                "status": "err",
                "error": { "code": "unauthorized", "message": "缺少或错误的 x-pally-token", "retryable": false },
                "schema_version": CONTRACT_VERSION,
            })),
        )),
    }
}

/// 原生专用防护（P0.11）。
///
/// `approval.*` / `secret.set` / `secret.clear` 只允许**宿主原生界面**发起
/// （`ARCHITECTURE.md` §2.6 / PRD §3.4），TSX 模块不可达。
///
/// 真正的边界是宿主能力授予：`grantCapabilities` 不含 loopback 网络，
/// 模块根本连不到本端口。这一道 `x-pally-native` 头是**纵深防御**：
/// 万一将来误放开网络能力，缺头的请求仍会被拒。
fn require_native(
    headers: &HeaderMap,
) -> std::result::Result<(), (StatusCode, Json<serde_json::Value>)> {
    let native = headers
        .get("x-pally-native")
        .and_then(|v| v.to_str().ok())
        .map(|v| v == "1")
        .unwrap_or(false);
    if native {
        Ok(())
    } else {
        Err((
            StatusCode::FORBIDDEN,
            Json(serde_json::json!({
                "status": "err",
                "error": { "code": "native_only",
                           "message": "此接口只允许宿主原生界面调用（approval.*/secret.* 不对模块开放）",
                           "retryable": false },
                "schema_version": CONTRACT_VERSION,
            })),
        ))
    }
}

async fn health(State(st): State<Arc<Inner>>, headers: HeaderMap) -> impl IntoResponse {
    check(&headers, &st)?;
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(serde_json::json!({
        "status": "ok",
        "data": { "contract_version": CONTRACT_VERSION, "tasks": st.runtime.store.list_tasks().map(|v| v.len()).unwrap_or(0) },
        "schema_version": CONTRACT_VERSION,
    })))
}

async fn task_create(
    State(st): State<Arc<Inner>>,
    headers: HeaderMap,
    Json(req): Json<TaskCreate>,
) -> impl IntoResponse {
    check(&headers, &st)?;
    let task = st
        .runtime
        .create_task(&req.prompt, req.title.as_deref())
        .map_err(internal)?;
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
        serde_json::to_value(ApiResponse::ok(TaskCreated {
            task: TaskView::from(&task),
        }))
        .unwrap_or_default(),
    ))
}

/// `task.run`：创建 + 后台执行。循环事件不推给壳（壳轮询 task.list），
/// 停在审批闸门时由壳发起原生审批（P0.11 边界：`approval.decide`）。
async fn task_run(
    State(st): State<Arc<Inner>>,
    headers: HeaderMap,
    Json(req): Json<TaskRun>,
) -> impl IntoResponse {
    check(&headers, &st)?;
    let rt = Arc::clone(&st.runtime);
    let task = rt
        .create_task(&req.prompt, req.title.as_deref())
        .map_err(internal)?;
    let task_id = task.id.clone();
    let rt_clone = Arc::clone(&rt);
    let task_id_clone = task_id.clone();
    let observer: std::sync::Arc<dyn Fn(crate::engine::LoopEvent) + Send + Sync> =
        std::sync::Arc::new(move |ev| match ev {
            crate::engine::LoopEvent::ToolStarted { tool, .. } => {
                let _ = rt_clone.store.append_event(
                    &task_id_clone,
                    crate::runtime::task::EventKind::ToolStarted {
                        tool: tool.clone(),
                        idempotency_key: format!("{}:tool", task_id_clone),
                        params_hash: String::new(),
                    },
                );
            }
            crate::engine::LoopEvent::ToolFinished { tool, ok, .. } => {
                let _ = rt_clone.store.append_event(
                    &task_id_clone,
                    crate::runtime::task::EventKind::ToolFinished {
                        tool: tool.clone(),
                        ok,
                        idempotency_key: format!("{}:tool", task_id_clone),
                    },
                );
            }
            crate::engine::LoopEvent::Message { role, text } => {
                let _ = rt_clone.store.append_event(
                    &task_id_clone,
                    crate::runtime::task::EventKind::AgentMessage {
                        role: role.clone(),
                        preview: text.chars().take(200).collect(),
                    },
                );
            }
            _ => {}
        });
    let offline = false; // 模型走 BYOK / 配置的 provider；离线是终端全局参数
    tokio::spawn(async move {
        if let Err(e) = rt.run_task(&task_id, offline, observer).await {
            tracing::warn!(target: "pally::api", task = %task_id, "后台任务失败：{e}");
        }
    });
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
        serde_json::to_value(ApiResponse::ok(TaskCreated {
            task: TaskView::from(&task),
        }))
        .unwrap_or_default(),
    ))
}

async fn task_list(State(st): State<Arc<Inner>>, headers: HeaderMap) -> impl IntoResponse {
    check(&headers, &st)?;
    let tasks = st
        .runtime
        .store
        .list_tasks()
        .map_err(internal)?
        .iter()
        .map(TaskView::from)
        .collect();
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
        serde_json::to_value(ApiResponse::ok(TaskList { tasks })).unwrap_or_default(),
    ))
}

#[derive(Deserialize)]
struct IdQuery {
    id: String,
}

async fn task_show(
    State(st): State<Arc<Inner>>,
    headers: HeaderMap,
    Query(q): Query<IdQuery>,
) -> impl IntoResponse {
    check(&headers, &st)?;
    let task = st.runtime.store.get_task(&q.id).map_err(internal)?;
    match task {
        Some(t) => Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
            serde_json::to_value(ApiResponse::ok(TaskView::from(&t))).unwrap_or_default(),
        )),
        None => Err(not_found("任务不存在")),
    }
}

#[derive(Deserialize)]
struct TaskActionReq {
    pub task_id: String,
}

async fn task_cancel(
    State(st): State<Arc<Inner>>,
    headers: HeaderMap,
    Json(req): Json<TaskActionReq>,
) -> impl IntoResponse {
    check(&headers, &st)?;
    let task = st.runtime.cancel_task(&req.task_id).map_err(internal)?;
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
        serde_json::to_value(ApiResponse::ok(TaskView::from(&task))).unwrap_or_default(),
    ))
}

async fn task_steer(
    State(st): State<Arc<Inner>>,
    headers: HeaderMap,
    Json(req): Json<TaskActionReq>,
) -> impl IntoResponse {
    check(&headers, &st)?;
    let task = st.runtime.steer_task(&req.task_id).map_err(internal)?;
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
        serde_json::to_value(ApiResponse::ok(TaskView::from(&task))).unwrap_or_default(),
    ))
}

async fn audit_list(
    State(st): State<Arc<Inner>>,
    headers: HeaderMap,
    Query(q): Query<IdQuery>,
) -> impl IntoResponse {
    check(&headers, &st)?;
    let events = st
        .runtime
        .store
        .events(&q.id, None)
        .map_err(internal)?
        .iter()
        .map(EventView::from)
        .collect::<Vec<_>>();
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
        serde_json::to_value(ApiResponse::ok(events)).unwrap_or_default(),
    ))
}

async fn approval_list(
    State(st): State<Arc<Inner>>,
    headers: HeaderMap,
    Query(q): Query<IdQuery>,
) -> impl IntoResponse {
    check(&headers, &st)?;
    let list = st
        .runtime
        .approvals
        .pending(&q.id)
        .map_err(internal)?
        .iter()
        .map(ApprovalView::from)
        .collect::<Vec<_>>();
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
        serde_json::to_value(ApiResponse::ok(list)).unwrap_or_default(),
    ))
}

async fn approval_decide(
    State(st): State<Arc<Inner>>,
    headers: HeaderMap,
    Json(req): Json<ApprovalDecide>,
) -> impl IntoResponse {
    check(&headers, &st)?;
    require_native(&headers)?;

    let Some(ap) = st
        .runtime
        .approvals
        .get(&req.approval_id)
        .map_err(internal)?
    else {
        return Err(not_found("审批请求不存在"));
    };

    if !req.approved {
        st.runtime
            .approvals
            .deny(&ap.id, req.reason.as_deref(), now_ms())
            .map_err(internal)?;
        // 拒绝：审批置 denied，任务转 rejected。
        let _ = st
            .runtime
            .reject(&ap.task_id, &ap.id, req.reason.as_deref());
        return Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(serde_json::json!({
            "status": "ok",
            "data": ApprovalView::from(&ap),
            "schema_version": CONTRACT_VERSION,
        })));
    }

    // R3 必须带二次认证（由宿主原生界面采集，不经 TSX 沙箱）。
    if ap.risk.requires_second_factor() && req.second_factor.is_none() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({
                "status": "err",
                "error": { "code": "second_factor_required",
                           "message": "R3 动作需要二次认证", "retryable": false },
                "schema_version": CONTRACT_VERSION,
            })),
        ));
    }

    // 参数哈希必须与请求时一致（NFR-SEC-2）：直接拿存库的哈希做复核，
    // 客户端不能改写 normalized_parameters_hash。
    let decided = st
        .runtime
        .approvals
        .approve_with_hash(&ap.id, &ap.params_hash, now_ms())
        .map_err(internal)?;

    // 任务从 waiting_approval 回到 running。
    if let Ok(Some(task)) = st.runtime.store.get_task(&ap.task_id) {
        if task.state == crate::runtime::task::TaskState::WaitingApproval {
            let _ = st
                .runtime
                .store
                .transition(&ap.task_id, crate::runtime::task::TaskState::Running);
        }
    }

    // 真正执行那次被挡住的调用
    let rt = Arc::clone(&st.runtime);
    let ap_id = ap.id.clone();
    tokio::spawn(async move {
        if let Ok(Some((task_id, tool, resource, params))) = rt.store.take_pending_exec(&ap_id) {
            if let Ok(Some(task)) = rt.store.get_task(&task_id) {
                match rt
                    .executor
                    .execute_approved(
                        &task,
                        crate::tools::ExecRequest {
                            tool: tool.clone(),
                            params,
                            resource,
                            action: None,
                        },
                        &ap_id,
                    )
                    .await
                {
                    Ok(crate::tools::ExecOutcome::Done { text, .. }) => {
                        let _ = rt.store.append_event(
                            &task_id,
                            crate::runtime::task::EventKind::Note {
                                text: format!("执行完成：{}", tool),
                            },
                        );
                        let _ = rt.store.set_result(&task_id, Some(&text));
                        let _ = rt
                            .store
                            .transition(&task_id, crate::runtime::task::TaskState::Succeeded);
                    }
                    Ok(other) => {
                        tracing::info!(target: "pally::api", "执行结果：{other:?}");
                    }
                    Err(e) => {
                        let msg = e.to_string();
                        let _ = rt.store.set_error(&task_id, Some(&msg));
                        let _ = rt
                            .store
                            .transition(&task_id, crate::runtime::task::TaskState::Failed);
                    }
                }
            }
        }
    });

    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(serde_json::json!({
        "status": "ok",
        "data": ApprovalView::from(&decided),
        "schema_version": CONTRACT_VERSION,
    })))
}

async fn secret_status(State(st): State<Arc<Inner>>, headers: HeaderMap) -> impl IntoResponse {
    check(&headers, &st)?;
    let status = st.runtime.secret_status().map_err(internal)?;
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
        serde_json::to_value(ApiResponse::ok(status)).unwrap_or_default(),
    ))
}

async fn secret_set(
    State(st): State<Arc<Inner>>,
    headers: HeaderMap,
    Json(req): Json<SecretSet>,
) -> impl IntoResponse {
    check(&headers, &st)?;
    require_native(&headers)?;
    let status = st
        .runtime
        .set_model_key(&req.value)
        .map_err(internal)
        .and_then(|()| st.runtime.secret_status().map_err(internal))?;
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
        serde_json::to_value(ApiResponse::ok(status)).unwrap_or_default(),
    ))
}

async fn secret_clear(State(st): State<Arc<Inner>>, headers: HeaderMap) -> impl IntoResponse {
    check(&headers, &st)?;
    require_native(&headers)?;
    st.runtime.clear_model_key().map_err(internal)?;
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(serde_json::json!({
        "status": "ok",
        "data": { "cleared": true },
        "schema_version": CONTRACT_VERSION,
    })))
}

// ---------- 设备与连接票据（P0.12 最小控制面）----------

async fn device_register(
    State(st): State<Arc<Inner>>,
    headers: HeaderMap,
    Json(req): Json<DeviceRegister>,
) -> impl IntoResponse {
    check(&headers, &st)?;
    require_native(&headers)?; // device.* 高危：只由宿主原生界面 / 终端发起
    let (record, secret) = st
        .runtime
        .register_device(req.name.trim())
        .map_err(internal)?;
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
        serde_json::to_value(ApiResponse::ok(DeviceRegistered {
            device_id: record.id,
            device_secret: secret,
            name: record.name,
            created_at: record.created_at,
        }))
        .unwrap_or_default(),
    ))
}

async fn device_list(State(st): State<Arc<Inner>>, headers: HeaderMap) -> impl IntoResponse {
    check(&headers, &st)?;
    require_native(&headers)?;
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
        })
        .collect::<Vec<_>>();
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
        serde_json::to_value(ApiResponse::ok(list)).unwrap_or_default(),
    ))
}

async fn device_revoke(
    State(st): State<Arc<Inner>>,
    headers: HeaderMap,
    Json(req): Json<DeviceRevoke>,
) -> impl IntoResponse {
    check(&headers, &st)?;
    require_native(&headers)?;
    st.runtime.revoke_device(&req.device_id).map_err(internal)?;
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(serde_json::json!({
        "status": "ok",
        "data": { "revoked": req.device_id },
        "schema_version": CONTRACT_VERSION,
    })))
}

// ---------- 模型配置一键导入（P0.13）----------

/// 扫描本机其他工具（pi / OpenCode / Codex）的模型配置。结果不含密钥。
/// 读别人的配置属敏感读：与 approval/secret 同纪律，原生专用。
async fn model_import_scan(State(st): State<Arc<Inner>>, headers: HeaderMap) -> impl IntoResponse {
    check(&headers, &st)?;
    require_native(&headers)?;
    let items = st.runtime.scan_model_imports().map_err(internal)?;
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
        serde_json::to_value(ApiResponse::ok(items)).unwrap_or_default(),
    ))
}

/// 应用一条导入：密钥入 Keychain、写 config.toml、设置运行时覆盖（免重启）。
async fn model_import_apply(
    State(st): State<Arc<Inner>>,
    headers: HeaderMap,
    Json(req): Json<ModelImportApply>,
) -> impl IntoResponse {
    check(&headers, &st)?;
    require_native(&headers)?;
    let sel = st.runtime.apply_model_import(&req.id).map_err(internal)?;
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
        serde_json::to_value(ApiResponse::ok(ModelImported {
            provider: sel.provider,
            id: sel.id,
            base_url: sel.base_url,
        }))
        .unwrap_or_default(),
    ))
}

/// 唯一**无鉴权**端点：设备凭据换短期票据。凭据本身就是鉴权；
/// 失败不区分「不存在 / 凭据错 / 已撤销」，避免给探测者喂信息。
async fn auth_ticket(
    State(st): State<Arc<Inner>>,
    Json(req): Json<DeviceTicketRequest>,
) -> impl IntoResponse {
    let issued = st
        .runtime
        .ticket_for_device(&req.device_id, &req.device_secret)
        .map_err(|_| {
            (
                StatusCode::UNAUTHORIZED,
                Json(serde_json::json!({
                    "status": "err",
                    "error": { "code": "invalid_device_credentials",
                               "message": "设备凭据无效", "retryable": false },
                    "schema_version": CONTRACT_VERSION,
                })),
            )
        })
        .map(|(ticket, expires_at)| TicketIssued { ticket, expires_at })?;
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
        serde_json::to_value(ApiResponse::ok(issued)).unwrap_or_default(),
    ))
}

async fn policy_evaluate(
    State(st): State<Arc<Inner>>,
    headers: HeaderMap,
    Json(req): Json<PolicyProbe>,
) -> impl IntoResponse {
    check(&headers, &st)?;
    let action = crate::policy::Action::new(req.action, req.resource, req.parameters);
    let hash = action.parameters_hash();
    let d = st.runtime.evaluate(&crate::tools::ExecRequest {
        tool: "probe".into(),
        params: serde_json::Value::Null,
        resource: action.resource.clone(),
        action: Some(action.action.clone()),
    });
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
        serde_json::to_value(ApiResponse::ok(PolicyResult::from_decision(&d, hash)))
            .unwrap_or_default(),
    ))
}

#[derive(Deserialize)]
struct MailListQuery {
    limit: Option<usize>,
    unread_only: Option<bool>,
}

async fn connector_mail_list(
    State(st): State<Arc<Inner>>,
    headers: HeaderMap,
    Query(q): Query<MailListQuery>,
) -> impl IntoResponse {
    check(&headers, &st)?;
    let limit = q.limit.unwrap_or(5);
    let unread_only = q.unread_only.unwrap_or(true);
    let list = crate::tools::mail::fetch_apple_mail_list(limit, unread_only).map_err(internal)?;
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(
        serde_json::to_value(ApiResponse::ok(list)).unwrap_or_default(),
    ))
}

fn internal(e: crate::error::Error) -> (StatusCode, Json<serde_json::Value>) {
    (
        StatusCode::INTERNAL_SERVER_ERROR,
        Json(serde_json::json!({
            "status": "err",
            "error": { "code": "internal", "message": e.to_string(), "retryable": false },
            "schema_version": CONTRACT_VERSION,
        })),
    )
}

fn not_found(msg: &str) -> (StatusCode, Json<serde_json::Value>) {
    (
        StatusCode::NOT_FOUND,
        Json(serde_json::json!({
            "status": "err",
            "error": { "code": "not_found", "message": msg, "retryable": false },
            "schema_version": CONTRACT_VERSION,
        })),
    )
}

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// 客户端骨架：Node / TSX 侧照这个写（类型从 `api/` 生成）。
pub fn contract_skeleton() -> &'static str {
    r#"// 契约 v1 —— 由 apps/cli/src/api/ 生成，手写无效
export type Risk = "R0" | "R1" | "R2" | "R3"
export type TaskState =
  | "queued" | "running" | "waiting_approval"
  | "succeeded" | "failed" | "cancelled" | "timed_out"
  | "rejected" | "interrupted"

export interface RequestMeta {
  schema_version: 1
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

export type ApiResponse<T> =
  | { status: "ok"; data: T; schema_version: number }
  | { status: "err"; error: { code: string; message: string; retryable: boolean }; schema_version: number }

/** device.* —— P0.12 最小控制面：register/list/revoke 为原生专用 */
export interface DeviceView {
  id: string
  name: string
  created_at: number
  revoked_at?: number | null
}

/** auth.ticket —— 唯一无鉴权端点：设备凭据换短期票据（约 15 分钟） */
export interface TicketIssued {
  ticket: string
  expires_at: number
}

/**
 * 原生专用接口（宿主壳请求时带 `x-pally-native: 1`）：
 *   POST /v1/approval/decide   ApprovalDecide  -> ApprovalView
 *   GET  /v1/secret/status                     -> SecretStatus
 *   POST /v1/secret/set       { value }        -> SecretStatus
 *   POST /v1/secret/clear                      -> { cleared: true }
 *   POST /v1/device/register  { name }         -> { device_id, device_secret }
 *   GET  /v1/device/list                       -> DeviceView[]
 *   POST /v1/device/revoke    { device_id }    -> { revoked }
 * TSX 模块不授予 loopback 网络，也不得携带该头；缺头请求返回 native_only。
 *
 * 无鉴权端点（凭据即鉴权）：
 *   POST /v1/auth/ticket      { device_id, device_secret } -> TicketIssued
 *
 * 模型配置一键导入（原生专用）：
 *   GET  /v1/model/import/scan                 -> ModelImportCandidate[]
 *   POST /v1/model/import/apply { id }         -> { provider, id, base_url }
 * scan 结果不含密钥（只有 has_key）；apply 时密钥直写 Keychain。
 */
"#
}
