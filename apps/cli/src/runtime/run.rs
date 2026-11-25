//! Durable run and step state for resumable, side-effect-safe execution.

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RunState {
    Queued,
    Running,
    WaitingUser,
    Failed,
    Completed,
    Cancelled,
}

impl RunState {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Queued => "queued",
            Self::Running => "running",
            Self::WaitingUser => "waiting_user",
            Self::Failed => "failed",
            Self::Completed => "completed",
            Self::Cancelled => "cancelled",
        }
    }

    pub fn parse(value: &str) -> Result<Self> {
        match value {
            "queued" => Ok(Self::Queued),
            "running" => Ok(Self::Running),
            "waiting_user" => Ok(Self::WaitingUser),
            "failed" => Ok(Self::Failed),
            "completed" => Ok(Self::Completed),
            "cancelled" => Ok(Self::Cancelled),
            other => Err(Error::store(format!("未知 Run 状态：{other}"))),
        }
    }

    pub fn can_transition_to(self, next: Self) -> bool {
        use RunState::*;
        matches!(
            (self, next),
            (Queued, Running | Failed | Cancelled)
                | (Running, WaitingUser | Failed | Completed | Cancelled)
                | (WaitingUser, Running | Failed | Cancelled)
                | (Failed, Running | Cancelled)
        )
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StepState {
    Prepared,
    Dispatched,
    Uncertain,
    Failed,
    Completed,
}

impl StepState {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Prepared => "prepared",
            Self::Dispatched => "dispatched",
            Self::Uncertain => "uncertain",
            Self::Failed => "failed",
            Self::Completed => "completed",
        }
    }

    pub fn parse(value: &str) -> Result<Self> {
        match value {
            "prepared" => Ok(Self::Prepared),
            "dispatched" => Ok(Self::Dispatched),
            "uncertain" => Ok(Self::Uncertain),
            "failed" => Ok(Self::Failed),
            "completed" => Ok(Self::Completed),
            other => Err(Error::store(format!("未知 Step 状态：{other}"))),
        }
    }
}

/// Retry classes are conservative: only reads and explicitly idempotent writes may replay.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ActionType {
    ReadOnly,
    IdempotentWrite,
    ReversibleWrite,
    ExternalWrite,
    Irreversible,
}

impl ActionType {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::ReadOnly => "read_only",
            Self::IdempotentWrite => "idempotent_write",
            Self::ReversibleWrite => "reversible_write",
            Self::ExternalWrite => "external_write",
            Self::Irreversible => "irreversible",
        }
    }

    pub fn parse(value: &str) -> Result<Self> {
        match value {
            "read_only" => Ok(Self::ReadOnly),
            "idempotent_write" => Ok(Self::IdempotentWrite),
            "reversible_write" => Ok(Self::ReversibleWrite),
            "external_write" => Ok(Self::ExternalWrite),
            "irreversible" => Ok(Self::Irreversible),
            other => Err(Error::store(format!("未知 Step 动作类型：{other}"))),
        }
    }

    pub fn may_auto_retry(self) -> bool {
        matches!(self, Self::ReadOnly | Self::IdempotentWrite)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Run {
    pub id: String,
    pub task_id: String,
    pub state: RunState,
    pub current_step_id: Option<String>,
    pub checkpoint_step_id: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RunStep {
    pub id: String,
    pub run_id: String,
    pub action: String,
    pub action_type: ActionType,
    pub state: StepState,
    pub attempts: u32,
    pub idempotency_key: String,
    pub params_hash: String,
    pub undo_available: bool,
    pub undo_expires_at: Option<i64>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RunInboxRecord {
    pub run_id: String,
    pub task_id: String,
    pub step_id: Option<String>,
    pub title: String,
    pub status: String,
    pub can_resume: bool,
    pub required_action: String,
    pub resolution_options: Vec<String>,
}

/// 审批通过后的待执行请求及其 durable 步骤状态。
///
/// `step_state` 是崩溃分界的唯一依据：没有步骤 = 副作用尚未派发；
/// `dispatched` / `uncertain` = 结果未知，绝不重放；`completed` / `failed`
/// = 结果已知，待执行行只做幂等清理。
#[derive(Debug, Clone)]
pub struct PendingExec {
    pub task_id: String,
    pub tool: String,
    pub resource: String,
    pub params: serde_json::Value,
    pub step_state: Option<StepState>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UncertainResolution {
    ConfirmedApplied,
    ConfirmedNotApplied,
}

/// Run-scoped idempotency identity. Attempt counters deliberately never enter the key.
pub fn idempotency_key(run_id: &str, logical_step_id: &str) -> String {
    use sha2::{Digest, Sha256};
    let logical = hex::encode(Sha256::digest(logical_step_id.as_bytes()));
    format!("run:{run_id}:step:{logical}")
}

/// User-facing labels are chosen from a fixed allowlist; never echo task titles,
/// recipients, parameters, model output, or plugin-provided names into the inbox.
pub fn safe_action_title(action: &str) -> &'static str {
    match action {
        "mail_send" => "邮件发送结果待核对",
        "calendar_add" => "日程操作结果待核对",
        "reminder_add" => "提醒操作结果待核对",
        "memory_save" => "记忆保存结果待核对",
        "write" | "edit" => "文件修改结果待核对",
        "bash" => "命令执行结果待核对",
        "connector.write" => "连接器操作结果待核对",
        _ => "操作结果待核对",
    }
}

pub fn short_id(id: &str) -> String {
    if id.starts_with("run:") {
        use sha2::{Digest, Sha256};
        let digest = hex::encode(Sha256::digest(id.as_bytes()));
        return format!("s-{}", &digest[..10]);
    }
    id.chars().take(8).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn retry_attempt_does_not_change_the_key() {
        assert_eq!(
            idempotency_key("run-1", "provider-call-9"),
            idempotency_key("run-1", "provider-call-9")
        );
        assert_ne!(
            idempotency_key("run-1", "provider-call-9"),
            idempotency_key("run-1", "provider-call-10")
        );
        assert_ne!(
            idempotency_key("run-1", "provider-call-9"),
            idempotency_key("run-2", "provider-call-9")
        );
    }

    #[test]
    fn run_terminal_states_do_not_reopen_without_explicit_resume() {
        assert!(!RunState::Completed.can_transition_to(RunState::Running));
        assert!(!RunState::Cancelled.can_transition_to(RunState::Running));
        assert!(RunState::Failed.can_transition_to(RunState::Running));
        assert!(RunState::WaitingUser.can_transition_to(RunState::Running));
    }

    #[test]
    fn inbox_titles_never_echo_unknown_action_names() {
        assert_eq!(safe_action_title("mail_send"), "邮件发送结果待核对");
        assert_eq!(
            safe_action_title("secret-recipient@example.com"),
            "操作结果待核对"
        );
        assert_eq!(short_id("12345678-90ab"), "12345678");
    }
}
