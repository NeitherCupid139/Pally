//! Typed Client API —— `pally` CLI 与展示层的**唯一契约**。
//!
//! 铁律（`ARCHITECTURE.md` §1.1 / §4）：
//! - 契约的**唯一真源在 `src/api/`**；`shared/ui` 的类型由这里导出，不得手写。
//! - 所有写操作带 `schema_version` 与幂等键。
//! - 审批类接口返回的内容必须包含 `normalized_parameters_hash`，
//!   客户端**不得**自行计算或改写。
//! - 任何契约变更：升版本 → 同步两端类型 → 更新契约快照（`tests/contract_snapshot.rs`）。

use serde::{Deserialize, Serialize};
use serde_json::Value;

pub mod server;

use crate::approval::ApprovalRequest;
use crate::error::Result;
use crate::policy::{Decision, Risk};
use crate::runtime::task::{EventKind, Task, TaskEvent, TaskState};
use crate::store::{Project, ProjectDoc};

/// 契约版本。**只增不改**；不兼容变更必须升主版本。
///
/// `v4`：删除语音识别一族端点——语音改由平台原生能力承担（ADR-0024），
/// 上传音频到第三方识别服务的通道随之移除。删端点属不兼容变更，故升主版本。
pub const CONTRACT_VERSION: u32 = 4;

/// 所有请求的公共头。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RequestMeta {
    pub schema_version: u32,
    /// 幂等键：同一次用户意图的重试必须复用。
    pub idempotency_key: Option<String>,
    /// 调用方标识（`cli` / `desktop` / `ios` …），仅用于审计。
    pub client: Option<String>,
}

impl Default for RequestMeta {
    fn default() -> Self {
        Self {
            schema_version: CONTRACT_VERSION,
            idempotency_key: None,
            client: Some("cli".into()),
        }
    }
}

// ---------------------------------------------------------------------------
// 请求 / 响应
// ---------------------------------------------------------------------------

/// `task.create`
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskCreate {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub prompt: String,
    pub title: Option<String>,
    /// 创建时钉扎的模型 Profile id（`model_profiles.id`；缺省/None = 全局默认）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model_profile: Option<String>,
    /// 归属项目（`projects.id` / 名字 / 唯一片段；缺省 = 按工作目录归属，ADR-0034）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskCreated {
    pub task: TaskView,
}

/// `task.run` —— 创建并立即在后台跑（壳的闭环入口，P0.9 联调）。
/// 状态经 `task.list` / `task.show` 轮询；停在 `waiting_approval` 时
/// 决定必须走原生界面（`approval.decide`，`x-pally-native`）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskRun {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub prompt: String,
    pub title: Option<String>,
    /// 创建时钉扎的模型 Profile id（缺省 = 全局默认）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model_profile: Option<String>,
    /// 归属项目（`projects.id` / 名字；缺省 = 按工作目录归属，ADR-0034）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
}

/// `task.continue` —— 把一条新消息并入**已有任务**续跑（同一 session）。
/// 任务归属 / 摘要命名 / 分类判定都在 CLI 侧；壳只转发意图。
/// 不存在的任务返回 `404 not_found`；非法状态转移返回 `500 internal`。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskContinue {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub task_id: String,
    /// 追加进该任务对话的用户消息。
    pub message: String,
}

/// `task.session.clear` —— 删除某任务的对话 session JSONL（崩溃恢复记录）。
/// 任务行 / 审计 / 状态不动；`running` 任务拒绝（会话是它的恢复单位）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskSessionClear {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub task_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskSessionCleared {
    pub task_id: String,
    pub cleared: bool,
}

/// `task.chat` —— 聊天闭环入口：CLI 决定并入已有任务还是新建任务。
/// `bot_id` 由壳按会话归属传入；`title` 只在新建时作为可选初始名；
/// `model_profile` 只在新建时钉扎（并入已有任务沿用该任务创建时的选择）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskChat {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub prompt: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bot_id: Option<String>,
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model_profile: Option<String>,
    /// 归属项目（新建任务时钉扎；缺省 = 按工作目录归属，ADR-0034）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
}

/// `task.chat` 的响应：`continued` 表示这条消息被并入已有任务。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskChatResult {
    pub continued: bool,
    pub task: TaskView,
}

/// `chat.send` —— 聊天入口（双 Agent，ADR-0033）：前台 Chat Agent 当场先回，
/// 每条消息双写派发后台任务（classify → 续跑 / 新建，忙则排队）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatSend {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub prompt: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bot_id: Option<String>,
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model_profile: Option<String>,
    /// 归属项目（新建任务时钉扎；缺省 = 按工作目录归属，ADR-0034）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
    /// 编辑重发：非空 = 原地更新该 user 行（feed seq）正文并以它为锚重跑
    /// 回合，不新增消息行；缺省 = 新发一条。行不存在 / 不属于该助理时报错。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edit_seq: Option<i64>,
}

/// `chat.send` 的响应。`reply` 是前台**当场**给出的回复行（可能为空——回合
/// 超时或被更新的用户消息取代，稍后经 `chat.messages` 到达）；`task` 是本条
/// 消息双写派发到的后台任务（v4 加法回填：此前仅确定性直派时非空）。
/// `user_seq`（v4 加法）= 本轮 user 行的 feed seq，壳用它把本地用户消息与
/// feed 行对齐（编辑重发的锚点）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatSendResult {
    pub reply: Vec<ChatMessageView>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub task: Option<TaskView>,
    pub continued: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub user_seq: Option<i64>,
}

/// 对话 feed 的一行（assistant 角色；`seq` 单调递增，壳按游标增量拉取）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessageView {
    pub seq: i64,
    /// 与稳定持久 row 主键 `seq` 同值的字符串别名；供 stream.sourceMessageId 关联。
    #[serde(default)]
    pub source_message_id: String,
    pub bot_id: String,
    pub text: String,
    pub task_id: Option<String>,
    pub created_at: i64,
}

impl From<&crate::store::ChatMessage> for ChatMessageView {
    fn from(m: &crate::store::ChatMessage) -> Self {
        Self {
            seq: m.seq,
            source_message_id: m.seq.to_string(),
            bot_id: m.bot_id.clone(),
            text: m.text.clone(),
            task_id: m.task_id.clone(),
            created_at: m.created_at,
        }
    }
}

/// `chat.messages` 的响应。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessagesResult {
    pub messages: Vec<ChatMessageView>,
}

/// `chat.messages.delete` —— 删除指定助理的一条或多条对话消息（按 feed seq）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessagesDelete {
    #[serde(flatten, default)]
    pub meta: RequestMeta,
    pub bot_id: String,
    pub seqs: Vec<i64>,
}

/// `chat.messages.delete` 的响应。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessagesDeleted {
    pub bot_id: String,
    pub deleted: usize,
}

/// `task.list` / `task.show`
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskList {
    pub tasks: Vec<TaskView>,
}

/// `task.inbox` — privacy-minimized actionable run summary; never includes request,
/// error text, parameters, or full result content.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskInbox {
    pub items: Vec<TaskInboxItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskInboxItem {
    pub run_id: String,
    pub task_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub step_id: Option<String>,
    pub title: String,
    pub status: String,
    pub can_resume: bool,
    pub required_action: String,
    pub resolution_options: Vec<String>,
}

impl From<&crate::runtime::run::RunInboxRecord> for TaskInboxItem {
    fn from(item: &crate::runtime::run::RunInboxRecord) -> Self {
        Self {
            run_id: item.run_id.clone(),
            task_id: item.task_id.clone(),
            step_id: item.step_id.clone(),
            title: item.title.clone(),
            status: item.status.clone(),
            can_resume: item.can_resume,
            required_action: item.required_action.clone(),
            resolution_options: item.resolution_options.clone(),
        }
    }
}

/// 任务的对外视图（不含正文以外的敏感信息）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskView {
    pub id: String,
    pub title: String,
    pub state: String,
    pub needs_human: bool,
    pub seq: u64,
    pub created_at: i64,
    pub updated_at: i64,
    pub last_error: Option<String>,
    pub result: Option<String>,
    /// 归属项目（`projects.id`；None = 不属于任何项目）。项目看板按它分组。
    pub project: Option<String>,
    /// 最近一步活动（工具调用 / 审批闸门）：只在 `task/list` 对**活动态**任务
    /// （排队 / 运行 / 等确认）回填；终态任务为空（执行记录走 `audit.list`）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub activity: Option<TaskActivityView>,
}

/// 任务最近一步活动（会话页灵动岛的活动行）。
///
/// 只放**结构化事实**（事件类型 / 工具名 / 成败），文案（「运行命令」等）
/// 由展示层映射；载荷里没有工具参数与结果正文（NFR-PRIV-1）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskActivityView {
    /// 事件类型：`tool_started` / `tool_finished` / `approval_requested`。
    pub kind: String,
    /// 工具名（`tool_*` 事件；审批请求没有）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool: Option<String>,
    /// `tool_finished` 是否成功；其余事件没有。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ok: Option<bool>,
    /// 事件在任务内的序号。
    pub seq: u64,
    /// 事件时间（epoch 毫秒）。
    pub at: i64,
}

impl TaskActivityView {
    /// 从审计事件取活动行视图；不相关的事件（状态流转 / 策略判定等）返回 None。
    pub fn from_event(e: &TaskEvent) -> Option<Self> {
        match &e.kind {
            EventKind::ToolStarted { tool, .. } => Some(Self {
                kind: "tool_started".into(),
                tool: Some(tool.clone()),
                ok: None,
                seq: e.seq,
                at: e.created_at,
            }),
            EventKind::ToolFinished { tool, ok, .. } => Some(Self {
                kind: "tool_finished".into(),
                tool: Some(tool.clone()),
                ok: Some(*ok),
                seq: e.seq,
                at: e.created_at,
            }),
            EventKind::ApprovalRequested { .. } => Some(Self {
                kind: "approval_requested".into(),
                tool: None,
                ok: None,
                seq: e.seq,
                at: e.created_at,
            }),
            _ => None,
        }
    }
}

impl From<&Task> for TaskView {
    fn from(t: &Task) -> Self {
        Self {
            id: t.id.clone(),
            title: t.title.clone(),
            state: t.state.as_str().to_string(),
            needs_human: t.state.needs_human(),
            seq: t.seq,
            created_at: t.created_at,
            updated_at: t.updated_at,
            last_error: t.last_error.clone(),
            result: t.result.clone(),
            project: t.project_id.clone(),
            activity: None,
        }
    }
}

impl TaskView {
    /// 轮询用精简视图（`GET /v1/task/list?brief=1`）：`result` 截为预览。
    /// 详情走 `task.show`（全量）。响应结构不变，只是内容按请求裁剪。
    pub fn brief_from(t: &Task) -> Self {
        let mut v = Self::from(t);
        if let Some(r) = &v.result {
            v.result = Some(crate::util::truncate(r, 160));
        }
        v
    }
}

/// `audit.list` —— 审计事件视图。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EventView {
    pub event_id: String,
    /// **任务内**序号（同一任务的事件流）。
    pub seq: u64,
    /// **全局**位置（跨任务事件流里从 1 开始的偏移；仅 `sync/events` 返回）。
    /// 续传游标必须用它——`seq` 是任务内的，拿它当全局游标会跳事件。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub position: Option<u64>,
    pub created_at: i64,
    pub schema_version: u32,
    /// 事件类型（`kind` 列的字符串形式）。
    pub kind: String,
    /// 结构化载荷（**不含密钥与正文**）。
    pub payload: Value,
}

impl From<&TaskEvent> for EventView {
    fn from(e: &TaskEvent) -> Self {
        Self {
            event_id: e.event_id.clone(),
            seq: e.seq,
            position: None,
            created_at: e.created_at,
            schema_version: e.schema_version,
            kind: e.kind.kind_name().to_string(),
            payload: serde_json::to_value(&e.kind).unwrap_or(Value::Null),
        }
    }
}

/// `approval.*` —— 高风险接口。
///
/// **硬约束**：这三个接口（`approval.*` / `grant.*` / `device.*`）
/// 不可授予任何可下发模块；只能由宿主原生界面发起（PRD §3.4）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalView {
    pub id: String,
    pub task_id: String,
    pub action: String,
    pub resource: String,
    /// 客户端**不得**自行计算或改写这个值。
    pub normalized_parameters_hash: String,
    pub risk: String,
    pub requires_second_factor: bool,
    pub status: String,
    pub expires_at: i64,
    pub created_at: i64,
}

impl From<&ApprovalRequest> for ApprovalView {
    fn from(a: &ApprovalRequest) -> Self {
        Self {
            id: a.id.clone(),
            task_id: a.task_id.clone(),
            action: a.action.clone(),
            resource: a.resource.clone(),
            normalized_parameters_hash: a.params_hash.clone(),
            risk: a.risk.as_str().to_string(),
            requires_second_factor: a.risk.requires_second_factor(),
            status: a.status.as_str().to_string(),
            expires_at: a.expires_at,
            created_at: a.created_at,
        }
    }
}

/// `approval.decide`
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalDecide {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub approval_id: String,
    pub approved: bool,
    pub reason: Option<String>,
    /// 二次认证凭据（R3 才要求；由宿主原生界面采集）。
    pub second_factor: Option<String>,
}

/// `ask.answer` —— ask_user 的应答（Pally Kit，ADR-0047，`POST /v1/ask/answer`）。
/// selector / confirm 走 `values`，input 走 `text`；问题不存在时端点回
/// `answered: false`，不报错（重启后问题不落盘）。
#[derive(Debug, Deserialize)]
pub struct AskAnswerReq {
    pub request_id: String,
    pub values: Option<Vec<String>>,
    pub text: Option<String>,
}

/// `secret.*` —— 高风险接口（`key.*` 属 R3）。
///
/// **硬约束**：只能由宿主原生界面发起（同 `approval.*`，PRD §3.4）。
/// 状态接口**永不返回明文**：只回「是否已配置 + 长度 + 存储后端」（NFR-PRIV-1）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SecretStatus {
    pub configured: bool,
    /// 明文长度（已配置时才有），供界面显示「已配置（48 字符）」。
    pub length: Option<u64>,
    /// `keychain` = OS Keychain；`memory` = 无 Keychain 时的进程内降级。
    pub backend: String,
}

/// `secret.set`
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SecretSet {
    #[serde(flatten)]
    pub meta: RequestMeta,
    /// 明文只经 loopback + 会话 token 传到这里，立即入 Keychain；
    /// 不入库、不落盘、不进日志。
    pub value: String,
}

/// `device.*` —— 高风险接口（P0.12 最小控制面）。
///
/// **硬约束**：`register` / `list` / `revoke` 只能由宿主原生界面或终端发起
/// （同 `approval.*`，原生专用头）；`auth.ticket` 是唯一无鉴权端点——
/// 它收的是**设备凭据**（换短期票据），泄露面以 15 分钟为界，可撤销。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceRegister {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub name: String,
}

/// `device.pair.start` —— 由原生宿主发起完整账户/Relay 配对。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DevicePairStart {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DevicePairStarted {
    /// 仅本机原生界面可读的一次性链接；密钥只在 URI fragment 中。
    pub pairing_url: String,
    pub expires_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceRegistered {
    pub device_id: String,
    /// 只在注册响应里出现这一次；服务端只存哈希。
    pub device_secret: String,
    pub name: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceView {
    pub id: String,
    pub name: String,
    pub created_at: i64,
    pub revoked_at: Option<i64>,
    /// 最近活跃（ms）——设备在线判定依据（P1.1 心跳）。
    pub last_seen: Option<i64>,
    /// 设备 Ed25519 公钥（hex；P2.1 验签地基）。
    pub device_pubkey: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceRevoke {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub device_id: String,
}

/// 一项只读诊断检查；summary/recovery 由 CLI 使用固定文案生成，不含原始错误或数据正文。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiagnosticCheckView {
    pub id: String,
    pub label: String,
    pub status: DiagnosticStatus,
    pub summary: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recovery: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub action: Option<DiagnosticAction>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resource_id: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DiagnosticStatus {
    Ok,
    Warning,
    NotConfigured,
    Unknown,
    NotApplicable,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DiagnosticAction {
    ConnectConnector,
    PairDevice,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiagnosticsView {
    pub generated_at: i64,
    pub checks: Vec<DiagnosticCheckView>,
}

/// `auth.ticket` —— 设备凭据换短期连接票据（默认 15 分钟）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceTicketRequest {
    pub device_id: String,
    pub device_secret: String,
}

/// `device.heartbeat`（P1.1）—— 设备活跃上报。票据持有者打自己的心跳；
/// owner 可打任意设备（原生专用接口一并管理）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceHeartbeat {
    #[serde(flatten)]
    pub meta: RequestMeta,
    /// 省略 = 打自己的（设备票据持有者）；owner 指定设备 id。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub device_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceHeartbeatAck {
    pub device_id: String,
    pub last_seen: i64,
}

/// `device.setPubkey`（P1.1/P2.1）—— 设置/轮换设备 Ed25519 公钥（hex）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceSetPubkey {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub device_id: String,
    /// 64 hex = 32 字节 Ed25519 公钥。
    pub pubkey: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TicketIssued {
    pub ticket: String,
    /// 毫秒时间戳；过期后须重新换取。
    pub expires_at: i64,
    /// E2E 加密根（P1.2）：`HKDF-SHA256(ikm = instance_key, salt = device_id,
    /// info = "pally-e2e-v1")` 的 32 字节输出，hex。只在换票响应（TLS 内）
    /// 出现一次；不落库、不落日志。客户端与 agent 用它派生帧加密密钥——
    /// Relay 只见密文（PRD §6.2）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub e2e_root: Option<String>,
}

/// `sync.*`（P1.3 连接恢复）—— 断线续传的游标与事件流。
///
/// 语义：客户端拉 `sync/events`（按 `event_id` 去重），消费完后 `sync/ack`
/// 确认到哪个 seq；断线重连后 `after` 缺省即从服务端游标续传。
/// 游标按客户端隔离（owner 主机各一份、每台设备各一份），**只前进**：
/// 回退 ack 返回 `cursor_regressed`，调用方应视为实现 bug（NFR-REL-1）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncAck {
    #[serde(flatten)]
    pub meta: RequestMeta,
    /// 确认消费到的**全局位置**（`sync/events` 里每条事件的 `position`）。
    /// 兼容旧字段名 `seq`（早期实现误把它理解成任务内 seq）。
    #[serde(alias = "seq")]
    pub position: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncAcked {
    pub client_id: String,
    /// 当前游标（全局位置）。
    pub position: u64,
}

/// `suggest.*`（P1.4/P1.5）—— 主动服务建议。外部事件只产出建议，
/// 用户 accept 后才建任务（R2+ 照常停审批闸门，PRD §7.2）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SuggestionView {
    pub id: String,
    pub source: String,
    pub ext_id: String,
    pub title: String,
    pub detail: String,
    pub risk: String,
    pub reason: String,
    pub status: String,
    pub created_at: i64,
}

impl From<&crate::proactive::Suggestion> for SuggestionView {
    fn from(s: &crate::proactive::Suggestion) -> Self {
        Self {
            id: s.id.clone(),
            source: s.source.clone(),
            ext_id: s.ext_id.clone(),
            title: s.title.clone(),
            detail: s.detail.clone(),
            risk: s.risk.clone(),
            reason: s.reason.clone(),
            status: s.status.clone(),
            created_at: s.created_at,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SuggestDecide {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub id: String,
    /// `accept`（建任务）或 `dismiss`。
    pub decision: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SuggestDecided {
    pub id: String,
    pub status: String,
    /// accept 时创建的任务（供客户端跳转）。
    pub task: Option<TaskView>,
}

/// `federation.*`（P2.2/P2.4）—— 跨 Bot 共享的传输层。
///
/// 走既有 Relay 隧道（`/c/<device_id>/…` 同一契约）：`send` 把**已加密**的
/// 信封投给对端 agent 的隧道；`inbox` 列出本机收到的信封。
/// 加密与授权在 `federation` 模块（业务判定全在 CLI，壳只转发）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FederationSend {
    #[serde(flatten)]
    pub meta: RequestMeta,
    /// 收件方 device_id（必须是已登记的对端）。
    pub peer: String,
    /// 待发信封（JSON 字符串；必须是签好名的完整信封）。
    pub envelope: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FederationDeliver {
    #[serde(flatten)]
    pub meta: RequestMeta,
    /// 送达的信封（JSON 字符串）。
    pub envelope: String,
    /// 投递证明（发送方签名）——传输层鉴权：接收方用已登记的发送方公钥验证。
    pub attestation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FederationQueued {
    pub message_id: String,
    pub peer: String,
    /// 是否已送达（false = 仍在待发队列）。
    pub delivered: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FederationRuleView {
    pub id: String,
    pub peer: String,
    pub fields: Vec<String>,
    pub mode: String,
    pub expires_at: i64,
    pub revoked_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FederationRulesView {
    pub rules: Vec<FederationRuleView>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FederationRuleRevoke {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub id: String,
}

/// `model.import.*` —— 模型配置一键导入（P0.13）。
///
/// 扫描结果**不含密钥**（只有 `has_key`），可安全展示；apply 才会从来源
/// 重读密钥直写 Keychain。与审批/密钥同纪律：只由宿主原生界面或终端发起。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelImportCandidateView {
    pub id: String,
    /// `pi` / `opencode` / `codex`。
    pub source: String,
    pub provider: String,
    /// `anthropic` / `openai-compatible`。
    pub api: String,
    pub base_url: String,
    pub model: String,
    pub model_label: Option<String>,
    pub has_key: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelImportApply {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub id: String,
    /// 是否同时切换全局默认模型（缺省 true = 原行为，引导流程无感）；
    /// `false` 只建档不动全局——单个助理在卡片里导入自己的模型用。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub set_default: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelImported {
    pub provider: String,
    pub id: String,
    pub base_url: Option<String>,
}

/// 跨 agent 扩展导入（skill / MCP）候选。scan 结果**不含密钥值**（MCP 只有
/// `has_secret`），可安全展示；apply 才从来源重读：skill 软链迁移到
/// `<data_dir>/skills/`，MCP 合并进 `mcp.json`，都只增不覆盖。
/// 与模型导入同纪律：只由宿主原生界面或终端发起。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtImportCandidateView {
    /// `"skill:<name>"` / `"mcp:<name>"`。
    pub id: String,
    /// `skill` / `mcp`。
    pub kind: String,
    pub name: String,
    /// 来源 agent（claude / codex / gemini / opencode / cursor / agents）。
    pub sources: Vec<String>,
    /// skill：SKILL.md 描述；MCP：`stdio` / `http`。
    pub description: String,
    /// Pally 是否已生效（已识别 / 已配置）。
    pub installed: bool,
    /// 仅 MCP：env / header 是否带值。
    pub has_secret: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtImportApply {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtImported {
    pub id: String,
    pub kind: String,
    pub name: String,
    /// `linked`（软链已建）/ `merged`（已写 mcp.json）/ `exists`（同名已在，跳过）。
    pub action: String,
}

/// `model.profiles` —— 全局默认 + 可指派给各助理的模型 Profile 清单。
/// **不含任何密钥**（Key 在 Keychain，永不进 API 响应）。
#[derive(Debug, Clone, Serialize)]
pub struct ModelSelectionView {
    pub provider: String,
    pub id: String,
    pub base_url: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ModelProfilesView {
    pub default: ModelSelectionView,
    pub profiles: Vec<crate::model::ModelProfile>,
}

impl From<&crate::model::ModelSelection> for ModelSelectionView {
    fn from(s: &crate::model::ModelSelection) -> Self {
        Self {
            provider: s.provider.clone(),
            id: s.id.clone(),
            base_url: s.base_url.clone(),
        }
    }
}

/// `policy.evaluate` —— 只判定不执行，供 UI 预览。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PolicyProbe {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub action: String,
    pub resource: String,
    pub parameters: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PolicyResult {
    pub risk: String,
    pub allowed: bool,
    pub needs_approval: bool,
    pub requires_second_factor: bool,
    pub reason: String,
    pub normalized_parameters_hash: String,
}

impl PolicyResult {
    pub fn from_decision(d: &Decision, hash: String) -> Self {
        Self {
            risk: d.risk.as_str().to_string(),
            allowed: d.allowed,
            needs_approval: d.needs_approval,
            requires_second_factor: d.requires_second_factor,
            reason: d.reason.clone(),
            normalized_parameters_hash: hash,
        }
    }
}

// ---------------------------------------------------------------------------
// project.* —— 项目（个人工作区，ADR-0034）
//
// 项目是**任务的作用域**，不是第二个任务系统：它不改状态机、不改策略，只决定
// 「哪些任务共享同一份上下文」与「看板看哪些任务」。除 `create` / `assign` 外
// 都不带 `meta.idempotency_key` 之外的副作用；文档写入同标题即覆盖（幂等）。
// ---------------------------------------------------------------------------

/// 一个项目（`projects` 行的视图 + 两个计数，省掉列表页的二次请求）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectView {
    pub id: String,
    pub name: String,
    /// 项目工作目录（任务按它归属）。
    pub root_dir: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub archived: bool,
    pub task_count: u64,
    pub doc_count: u64,
}

impl ProjectView {
    pub fn build(p: &Project, task_count: u64, doc_count: u64) -> Self {
        Self {
            id: p.id.clone(),
            name: p.name.clone(),
            root_dir: p.root_dir.clone(),
            created_at: p.created_at,
            updated_at: p.updated_at,
            archived: p.archived_at.is_some(),
            task_count,
            doc_count,
        }
    }
}

/// 一条共享上下文文档。列表不带正文（只给字数）；详情带（`body`）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectDocView {
    pub title: String,
    pub chars: u64,
    pub updated_at: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub body: Option<String>,
}

impl ProjectDocView {
    pub fn from_doc(d: &ProjectDoc, with_body: bool) -> Self {
        Self {
            title: d.title.clone(),
            chars: d.body.chars().count() as u64,
            updated_at: d.updated_at,
            body: with_body.then(|| d.body.clone()),
        }
    }
}

/// `project.list` —— 项目一览。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectListResult {
    pub projects: Vec<ProjectView>,
}

/// `project.show` —— 项目详情（正文全量，供 UI 编辑共享上下文）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectShowResult {
    pub project: ProjectView,
    pub docs: Vec<ProjectDocView>,
}

/// `project.board` —— 看板：该项目的任务（状态 / 是否需要人 / 产出）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectBoardResult {
    pub project: ProjectView,
    pub tasks: Vec<TaskView>,
}

/// `project.create`
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectCreate {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub name: String,
    /// 工作目录；缺省 = 服务进程的工作目录。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub root_dir: Option<String>,
}

/// `project.doc.save` —— 写一条共享上下文文档（同标题覆盖）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectDocSave {
    #[serde(flatten)]
    pub meta: RequestMeta,
    /// 目标项目（id / 名字）；缺省 = 按工作目录归属。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
    pub title: String,
    pub body: String,
}

/// `project.doc.remove`
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectDocRemove {
    #[serde(flatten)]
    pub meta: RequestMeta,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectDocRemoved {
    pub removed: bool,
    pub title: String,
}

/// `project.archive` —— 软删（任务与文档保留）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectArchive {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub project: String,
}

/// `project.assign` —— 把已有任务挂到项目（`project` 缺省 = 按工作目录归属，
/// 传空串 = 移出项目）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectAssign {
    #[serde(flatten)]
    pub meta: RequestMeta,
    pub task_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
}

/// `memory.create` —— 用户在记忆页亲手写一条（归属服务端当前会话的助理）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemoryCreate {
    #[serde(flatten, default)]
    pub meta: RequestMeta,
    pub agent_id: String,
    pub content: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expires_at: Option<i64>,
}

/// `memory.update` —— 用户编辑一条长期记忆，并设置可选到期时间。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemoryUpdate {
    #[serde(flatten, default)]
    pub meta: RequestMeta,
    pub agent_id: String,
    pub id: String,
    pub content: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expires_at: Option<i64>,
}

/// `memory.delete` —— 用户删除一条长期记忆。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemoryDelete {
    #[serde(flatten, default)]
    pub meta: RequestMeta,
    pub agent_id: String,
    pub id: String,
}

/// `agent.register` —— 由本机宿主登记助理 ID；模型和远端页面无权登记。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentRegister {
    #[serde(flatten, default)]
    pub meta: RequestMeta,
    pub agent_id: String,
    #[serde(default)]
    pub name: String,
}

/// `memory.migrate` —— 用户明确选择后，把单条旧共享记忆迁移到一个助理。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemoryMigrate {
    #[serde(flatten, default)]
    pub meta: RequestMeta,
    pub agent_id: String,
    pub id: String,
}

// ---------------------------------------------------------------------------
// 统一错误响应。
// ---------------------------------------------------------------------------
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApiError {
    pub code: String,
    pub message: String,
    /// 是否可重试（幂等键相同才允许）。
    pub retryable: bool,
}

/// 所有接口的统一包装（成功/失败二选一）。
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum ApiResponse<T> {
    Ok {
        data: T,
        schema_version: u32,
    },
    Err {
        error: ApiError,
        schema_version: u32,
    },
}

impl<T: Serialize> ApiResponse<T> {
    pub fn ok(data: T) -> Self {
        ApiResponse::Ok {
            data,
            schema_version: CONTRACT_VERSION,
        }
    }
}

impl ApiResponse<()> {
    pub fn err(code: &str, message: impl Into<String>, retryable: bool) -> Self {
        ApiResponse::Err {
            error: ApiError {
                code: code.to_string(),
                message: message.into(),
                retryable,
            },
            schema_version: CONTRACT_VERSION,
        }
    }
}

/// 契约自检：版本必须被两端认同。
pub fn assert_compatible(peer: u32) -> Result<()> {
    if peer != CONTRACT_VERSION {
        return Err(crate::error::Error::config(format!(
            "契约版本不匹配：客户端 {peer}，运行时 {CONTRACT_VERSION}"
        )));
    }
    Ok(())
}

/// 状态字符串 → 枚举（供 UI 侧使用，避免漏分支）。
pub fn parse_state(s: &str) -> TaskState {
    TaskState::parse(s).unwrap_or(TaskState::Failed)
}

/// 风险字符串 → 枚举。
pub fn parse_risk(s: &str) -> Risk {
    Risk::parse(s)
}
