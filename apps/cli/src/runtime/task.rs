//! 任务状态机（自研，**不交给运行时**）。
//!
//! 对应 `docs/ARCHITECTURE.md` §3.3 的 Mermaid 状态图：
//!
//! ```text
//! queued → running → waiting_approval → running → succeeded
//!               ↘ rejected / cancelled / timed_out / failed / interrupted
//! ```
//!
//! 硬约束（NFR-REL-2）：
//! - `waiting_approval` 不可被跳过、不可超时自动通过。
//! - 非法转移一律拒绝，由调用方记审计。
//! - `interrupted` 不是终态，重启后不自动重放副作用。

use serde::{Deserialize, Serialize};
use std::fmt;

use crate::error::{Error, Result};

/// 任务状态。序列化值即数据库落库值（snake_case）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TaskState {
    Queued,
    Running,
    WaitingApproval,
    Succeeded,
    Failed,
    Cancelled,
    TimedOut,
    Rejected,
    Interrupted,
}

impl TaskState {
    pub fn as_str(&self) -> &'static str {
        match self {
            TaskState::Queued => "queued",
            TaskState::Running => "running",
            TaskState::WaitingApproval => "waiting_approval",
            TaskState::Succeeded => "succeeded",
            TaskState::Failed => "failed",
            TaskState::Cancelled => "cancelled",
            TaskState::TimedOut => "timed_out",
            TaskState::Rejected => "rejected",
            TaskState::Interrupted => "interrupted",
        }
    }

    pub fn parse(s: &str) -> Result<Self> {
        Ok(match s {
            "queued" => TaskState::Queued,
            "running" => TaskState::Running,
            "waiting_approval" => TaskState::WaitingApproval,
            "succeeded" => TaskState::Succeeded,
            "failed" => TaskState::Failed,
            "cancelled" => TaskState::Cancelled,
            "timed_out" => TaskState::TimedOut,
            "rejected" => TaskState::Rejected,
            "interrupted" => TaskState::Interrupted,
            other => return Err(Error::store(format!("未知任务状态：{other}"))),
        })
    }

    /// 终态：不再发生转移。
    pub fn is_terminal(&self) -> bool {
        matches!(
            self,
            TaskState::Succeeded
                | TaskState::Failed
                | TaskState::Cancelled
                | TaskState::TimedOut
                | TaskState::Rejected
        )
    }

    /// 是否在等人工（UI 上属于「需要你」）。
    pub fn needs_human(&self) -> bool {
        matches!(self, TaskState::WaitingApproval | TaskState::Interrupted)
    }

    /// 合法转移表。唯一真源，禁止在别处再写一份 if-else。
    pub fn can_transition_to(&self, next: TaskState) -> bool {
        use TaskState::*;
        let cur = *self;
        match (cur, next) {
            (a, b) if a == b => false,
            (Queued, Running) => true,
            (Queued, TimedOut) => true, // 排队超时
            (Queued, Cancelled) => true,
            // 依赖传播（P3.2 / ADR-0009）：上游失败导致本任务无法开始。
            // 确定性规则，事件流可回溯；本任务从未运行，故不涉及审批闸门。
            (Queued, Failed) => true,

            (Running, WaitingApproval) => true,
            (Running, Succeeded) => true,
            (Running, Failed) => true,
            (Running, Cancelled) => true,
            (Running, TimedOut) => true, // 墙钟上限（task_timeout_secs）
            (Running, Interrupted) => true, // 崩溃 / 断电

            (WaitingApproval, Running) => true, // 批准
            (WaitingApproval, Rejected) => true,
            (WaitingApproval, Cancelled) => true,
            (WaitingApproval, Interrupted) => true,

            // 恢复态：需人工或策略决定
            (Interrupted, Running) => true,
            (Interrupted, Cancelled) => true,
            (Interrupted, Failed) => true,

            _ => false,
        }
    }

    /// 执行一次转移，非法即报错（调用方负责记审计）。
    pub fn transition(&self, next: TaskState, task_id: &str) -> Result<TaskState> {
        if self.can_transition_to(next) {
            Ok(next)
        } else {
            Err(Error::IllegalTransition {
                task: task_id.to_string(),
                from: self.as_str().to_string(),
                to: next.as_str().to_string(),
            })
        }
    }
}

impl fmt::Display for TaskState {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// 一个任务。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Task {
    pub id: String,
    pub title: String,
    pub prompt: String,
    pub state: TaskState,
    /// 事件序号（单调递增，续传与幂等依据）。
    pub seq: u64,
    pub created_at: i64,
    pub updated_at: i64,
    /// 绑定的 session id（octet 会话）。
    pub session_id: Option<String>,
    /// 最近一次错误摘要（不含正文）。
    pub last_error: Option<String>,
    /// 步骤计数（幂等键的第二个组成）。
    pub step_seq: u64,
    /// 任务执行产出（助手回复或工具执行输出）。
    pub result: Option<String>,
    /// 创建时钉扎的模型 Profile id（`model_profiles.id`；None = 全局默认）。
    /// 续跑 / 排队消息沿用同一 profile——改助理的模型只影响之后的对话。
    #[serde(default)]
    pub model_profile: Option<String>,
    /// 归属项目（`projects.id`；None = 不属于任何项目）。
    /// 创建时按 `--project` → 工作目录所属项目解析并钉扎在任务行；
    /// 项目共享上下文按它注入提示词（ADR-0034）。
    #[serde(default)]
    pub project_id: Option<String>,
    /// 创建时钉扎的工作目录（绝对路径；None = 沿用全局 `config.work_dir`）。
    /// 优先级：项目 `root_dir` > 助理绑定工作区 `agents.work_dir` > 全局默认。
    /// 切换助理工作区只影响之后新建的任务，不改变已在运行或历史任务的边界。
    #[serde(default)]
    pub work_dir: Option<String>,
}

impl Task {
    pub fn new(title: impl Into<String>, prompt: impl Into<String>) -> Self {
        let now = chrono::Utc::now().timestamp_millis();
        Self {
            id: uuid::Uuid::now_v7().to_string(),
            title: title.into(),
            prompt: prompt.into(),
            state: TaskState::Queued,
            seq: 0,
            created_at: now,
            updated_at: now,
            session_id: None,
            last_error: None,
            step_seq: 0,
            result: None,
            model_profile: None,
            project_id: None,
            work_dir: None,
        }
    }

    /// 幂等键：`task_id` + `step_seq`（见 ARCHITECTURE §3.4）。
    pub fn idempotency_key(&self) -> String {
        format!("{}:{}", self.id, self.step_seq)
    }
}

/// 事件类型（写入 `task_events`，支撑 `pally audit` 回溯）。
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum EventKind {
    TaskCreated,
    StateChanged {
        from: TaskState,
        to: TaskState,
    },
    /// 策略判定结果。
    PolicyEvaluated {
        risk: String,
        allowed: bool,
        reason: String,
        /// 策略版本（`Engine::policy_version`）。旧事件没有该字段，反序列化按 0 处理。
        #[serde(default)]
        policy_version: u32,
        /// 命中的授权标识（`Grant::id()`）；无授权 / 旧事件为 `None`。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        grant_id: Option<String>,
    },
    /// 审批请求已创建 / 已决定。
    ApprovalRequested {
        approval_id: String,
    },
    ApprovalDecided {
        approval_id: String,
        approved: bool,
        reason: Option<String>,
    },
    /// Safe inbox projection; IDs are short and title is selected from a fixed allowlist.
    RunNeedsUser {
        run_id: String,
        task_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        step_id: Option<String>,
        title: String,
        status: String,
        can_resume: bool,
        #[serde(default)]
        required_action: String,
        #[serde(default)]
        resolution_options: Vec<String>,
    },
    RunStepResolved {
        run_id: String,
        task_id: String,
        step_id: String,
        resolution: String,
    },
    RunStepCompensated {
        run_id: String,
        task_id: String,
        step_id: String,
        action: String,
    },
    /// 工具调用（参数哈希，不含明文参数）。
    ToolStarted {
        tool: String,
        idempotency_key: String,
        params_hash: String,
    },
    ToolFinished {
        tool: String,
        ok: bool,
        idempotency_key: String,
    },
    AgentMessage {
        role: String,
        preview: String,
    },
    Note {
        text: String,
    },
    /// DAG 依赖传播（上游终态导致本任务被终结，P3.2 / ADR-0009）。
    DependencyPropagated {
        reason: String,
    },
    /// 插件准入拒绝（ADR-0014）：配额 / 订阅层面不让做，与策略拒绝分开记。
    PluginDenied {
        plugin: String,
        code: String,
        reason: String,
    },
}

impl EventKind {
    /// 事件的稳定名称（入库 `kind` 列与 `audit.list` 契约共用；**只增不改**）。
    pub fn kind_name(&self) -> &'static str {
        match self {
            EventKind::TaskCreated => "task_created",
            EventKind::StateChanged { .. } => "state_changed",
            EventKind::PolicyEvaluated { .. } => "policy_evaluated",
            EventKind::ApprovalRequested { .. } => "approval_requested",
            EventKind::ApprovalDecided { .. } => "approval_decided",
            EventKind::RunNeedsUser { .. } => "run_needs_user",
            EventKind::RunStepResolved { .. } => "run_step_resolved",
            EventKind::RunStepCompensated { .. } => "run_step_compensated",
            EventKind::ToolStarted { .. } => "tool_started",
            EventKind::ToolFinished { .. } => "tool_finished",
            EventKind::DependencyPropagated { .. } => "dependency_propagated",
            EventKind::PluginDenied { .. } => "plugin_denied",
            EventKind::AgentMessage { .. } => "agent_message",
            EventKind::Note { .. } => "note",
        }
    }
}

impl std::fmt::Display for EventKind {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            EventKind::TaskCreated => write!(f, "task_created"),
            EventKind::StateChanged { from, to } => write!(f, "{} -> {}", from, to),
            EventKind::PolicyEvaluated {
                risk,
                allowed,
                reason,
                ..
            } => write!(
                f,
                "policy {} {} · {}",
                risk,
                if *allowed { "allow" } else { "hold" },
                reason
            ),
            EventKind::ApprovalRequested { approval_id } => {
                write!(f, "approval_requested {}", crate::util::short(approval_id))
            }
            EventKind::ApprovalDecided {
                approved, reason, ..
            } => write!(
                f,
                "approval {} {}",
                if *approved { "approved" } else { "denied" },
                reason.clone().unwrap_or_default()
            ),
            EventKind::RunNeedsUser { title, status, .. } => {
                write!(f, "run_needs_user {status} · {title}")
            }
            EventKind::RunStepResolved { resolution, .. } => {
                write!(f, "run_step_resolved {resolution}")
            }
            EventKind::RunStepCompensated { action, .. } => {
                write!(f, "run_step_compensated {action}")
            }
            EventKind::ToolStarted { tool, .. } => write!(f, "tool_started {tool}"),
            EventKind::ToolFinished { tool, ok, .. } => {
                write!(
                    f,
                    "tool_finished {tool} {}",
                    if *ok { "ok" } else { "error" }
                )
            }
            EventKind::AgentMessage { role, preview } => write!(f, "msg {role}: {preview}"),
            EventKind::Note { text } => write!(f, "note {text}"),
            EventKind::DependencyPropagated { reason } => {
                write!(f, "dependency_propagated {reason}")
            }
            EventKind::PluginDenied {
                plugin,
                code,
                reason,
            } => write!(f, "plugin_denied {plugin} {code}: {reason}"),
        }
    }
}

/// 一条事件记录。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskEvent {
    pub event_id: String,
    pub task_id: String,
    pub seq: u64,
    pub created_at: i64,
    pub schema_version: u32,
    pub kind: EventKind,
}

impl TaskEvent {
    pub const SCHEMA_VERSION: u32 = 1;

    pub fn new(task_id: impl Into<String>, seq: u64, kind: EventKind) -> Self {
        Self {
            event_id: uuid::Uuid::now_v7().to_string(),
            task_id: task_id.into(),
            seq,
            created_at: chrono::Utc::now().timestamp_millis(),
            schema_version: Self::SCHEMA_VERSION,
            kind,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn policy_event_deserializes_without_version_for_old_rows() {
        // 旧事件没有 `policy_version`：必须按 0 读回，而不是让整条事件解析失败。
        let raw = r#"{"type":"policy_evaluated","risk":"R1","allowed":true,"reason":"x"}"#;
        let ev: EventKind = serde_json::from_str(raw).expect("旧事件应可读");
        match ev {
            EventKind::PolicyEvaluated {
                risk,
                allowed,
                policy_version,
                ..
            } => {
                assert_eq!(risk, "R1");
                assert!(allowed);
                assert_eq!(policy_version, 0);
            }
            other => panic!("类型不符：{other:?}"),
        }
    }

    // 专项用例：NFR-REL-2（任务一致性）——状态机不可跳过审批态、终态不复活。

    #[test]
    fn waiting_approval_cannot_be_skipped() {
        // 唯一能进 Rejected 的是 WaitingApproval；运行中不能直接拒绝/成功冒充。
        assert!(!TaskState::Running.can_transition_to(TaskState::Rejected));
        assert!(TaskState::WaitingApproval.can_transition_to(TaskState::Rejected));
        // 审批通过只能回到 Running（由 Executor 继续），不能直接宣告成功。
        assert!(TaskState::WaitingApproval.can_transition_to(TaskState::Running));
        assert!(!TaskState::WaitingApproval.can_transition_to(TaskState::Succeeded));
    }

    #[test]
    fn queued_cannot_jump_to_outcomes() {
        assert!(!TaskState::Queued.can_transition_to(TaskState::Succeeded));
        assert!(!TaskState::Queued.can_transition_to(TaskState::WaitingApproval));
        assert!(TaskState::Queued.can_transition_to(TaskState::Running));
        assert!(
            TaskState::Queued.can_transition_to(TaskState::TimedOut),
            "排队超时"
        );
    }

    #[test]
    fn terminal_states_never_move() {
        for t in [
            TaskState::Succeeded,
            TaskState::Failed,
            TaskState::Cancelled,
            TaskState::TimedOut,
            TaskState::Rejected,
        ] {
            for next in [
                TaskState::Queued,
                TaskState::Running,
                TaskState::WaitingApproval,
                TaskState::Succeeded,
                TaskState::Interrupted,
            ] {
                assert!(!t.can_transition_to(next), "终态 {t:?} 不得转移到 {next:?}");
            }
        }
    }

    #[test]
    fn interrupted_requires_explicit_resolution() {
        // 崩溃恢复态不能自行「成功」——必须人工/策略显式决定。
        assert!(!TaskState::Interrupted.can_transition_to(TaskState::Succeeded));
        assert!(TaskState::Interrupted.can_transition_to(TaskState::Running));
        assert!(TaskState::Interrupted.can_transition_to(TaskState::Cancelled));
        assert!(TaskState::Interrupted.can_transition_to(TaskState::Failed));
    }

    #[test]
    fn illegal_transition_reports_from_and_to() {
        let err = TaskState::Succeeded
            .transition(TaskState::Running, "task_x")
            .expect_err("非法转移必须报错");
        let msg = err.to_string();
        assert!(msg.contains("task_x") && msg.contains("succeeded"), "{msg}");
    }

    #[test]
    fn needs_human_covers_gates_only() {
        assert!(TaskState::WaitingApproval.needs_human());
        assert!(TaskState::Interrupted.needs_human());
        assert!(!TaskState::Running.needs_human());
        assert!(!TaskState::Succeeded.needs_human());
    }
}
