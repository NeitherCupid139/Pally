//! 本地 IPC —— 只监听 loopback，用最薄的 HTTP/JSON 承载 `api/` 契约。
//!
//! 硬约束（`RPD §6.3`）：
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
    ApiResponse, ApprovalDecide, ApprovalView, EventView, PolicyProbe, PolicyResult, SecretSet,
    TaskCreate, TaskCreated, TaskList, TaskView, CONTRACT_VERSION,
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
        Self {
            runtime,
            token: uuid::Uuid::now_v7().to_string(),
        }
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
            let _ = std::fs::set_permissions(
                &discovery_path,
                std::fs::Permissions::from_mode(0o600),
            );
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
            token: self.token,
        });
        Router::new()
            .route("/v1/health", get(health))
            .route("/v1/task/create", post(task_create))
            .route("/v1/task/list", get(task_list))
            .route("/v1/task/show", get(task_show))
            .route("/v1/audit/list", get(audit_list))
            .route("/v1/approval/list", get(approval_list))
            .route("/v1/approval/decide", post(approval_decide))
            .route("/v1/secret/status", get(secret_status))
            .route("/v1/secret/set", post(secret_set))
            .route("/v1/secret/clear", post(secret_clear))
            .route("/v1/policy/evaluate", post(policy_evaluate))
            .with_state(state)
    }
}

struct Inner {
    runtime: Arc<Runtime>,
    token: String,
}

fn check(
    headers: &HeaderMap,
    st: &Inner,
) -> std::result::Result<(), (StatusCode, Json<serde_json::Value>)> {
    let ok = headers
        .get("x-pally-token")
        .and_then(|v| v.to_str().ok())
        .map(|v| v == st.token)
        .unwrap_or(false);
    if ok {
        Ok(())
    } else {
        Err((
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({
                "status": "err",
                "error": { "code": "unauthorized", "message": "缺少或错误的 x-pally-token", "retryable": false },
                "schema_version": CONTRACT_VERSION,
            })),
        ))
    }
}

/// 原生专用防护（P0.11）。
///
/// `approval.*` / `secret.set` / `secret.clear` 只允许**宿主原生界面**发起
/// （`ARCHITECTURE.md` §2.6 / RPD §3.4），TSX 模块不可达。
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

    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(serde_json::json!({
        "status": "ok",
        "data": ApprovalView::from(&decided),
        "schema_version": CONTRACT_VERSION,
    })))
}

async fn secret_status(
    State(st): State<Arc<Inner>>,
    headers: HeaderMap,
) -> impl IntoResponse {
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

async fn secret_clear(
    State(st): State<Arc<Inner>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    check(&headers, &st)?;
    require_native(&headers)?;
    st.runtime.clear_model_key().map_err(internal)?;
    Ok::<_, (StatusCode, Json<serde_json::Value>)>(Json(serde_json::json!({
        "status": "ok",
        "data": { "cleared": true },
        "schema_version": CONTRACT_VERSION,
    })))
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

/**
 * 原生专用接口（宿主壳请求时带 `x-pally-native: 1`）：
 *   POST /v1/approval/decide   ApprovalDecide  -> ApprovalView
 *   GET  /v1/secret/status                     -> SecretStatus
 *   POST /v1/secret/set       { value }        -> SecretStatus
 *   POST /v1/secret/clear                      -> { cleared: true }
 * TSX 模块不授予 loopback 网络，也不得携带该头；缺头请求返回 native_only。
 */
"#
}
