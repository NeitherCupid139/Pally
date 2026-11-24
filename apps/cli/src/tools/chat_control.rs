//! Chat Agent 的后台控制工具（双 Agent 主 Bot，ADR-0033，经 ADR-0045 恢复）：
//! `agent_steer` 把排队消息捞成 steering 注入，`agent_cancel` 取消后台任务。
//!
//! 与 `soul_note` 同款**任务级注册**：构造时钉住焦点任务（本条用户消息派发到
//! 的后台任务），实例包 `GuardedRunner` 过策略 / 幂等 / 审批 / 审计管线。
//! 审计落在目标任务上（GuardedRunner 的 task_id 即焦点任务），可回溯。

use async_trait::async_trait;
use serde_json::{json, Value};
use std::sync::Arc;
use tokio_util::sync::CancellationToken;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::Result;
use crate::runtime::chat::ChatHub;
use crate::runtime::task::TaskState;

/// `agent_steer`：把该任务排队中的用户消息立刻注入后台当前执行。
pub struct AgentSteerTool {
    hub: Arc<ChatHub>,
    task_id: String,
}

impl AgentSteerTool {
    pub fn new(hub: &Arc<ChatHub>, task_id: &str) -> Self {
        Self {
            hub: Arc::clone(hub),
            task_id: task_id.to_string(),
        }
    }
}

#[async_trait]
impl ToolRunner for AgentSteerTool {
    fn name(&self) -> &str {
        "agent_steer"
    }

    fn description(&self) -> &str {
        "把用户排队中的消息立刻注入后台任务的当前执行（steering）。\
         用户改主意、纠错、催进度，而后台还在按旧指令跑时用。\
         没有排队消息时调用无效果。先回复用户，再调用本工具。"
    }

    fn schema(&self) -> Value {
        json!({ "type": "object", "properties": {} })
    }

    async fn run(
        &self,
        _call_id: &str,
        _params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let n = self.hub.promote_queued(&self.task_id).await?;
        let text = if n > 0 {
            format!("已把 {n} 条排队消息注入后台当前执行")
        } else {
            "后台当前没有排队消息，无需注入".to_string()
        };
        Ok(ToolOutcome {
            text,
            details: json!({ "task": self.task_id, "promoted": n }),
            is_error: false,
        })
    }
}

/// `agent_cancel`：取消后台任务（真正中止运行中的 agent loop，或关闭正在等待确认的任务及其审批卡片）。
pub struct AgentCancelTool {
    hub: Arc<ChatHub>,
    bot: String,
    default_task_id: String,
}

impl AgentCancelTool {
    pub fn new(hub: &Arc<ChatHub>, bot: &str, default_task_id: &str) -> Self {
        Self {
            hub: Arc::clone(hub),
            bot: bot.to_string(),
            default_task_id: default_task_id.to_string(),
        }
    }
}

#[async_trait]
impl ToolRunner for AgentCancelTool {
    fn name(&self) -> &str {
        "agent_cancel"
    }

    fn description(&self) -> &str {
        "取消当前助理的后台任务并关闭它挂起的审批卡片。当用户说「停 / 不用了 / 算了」，\
         或指出刚才的命令/方向不对、要取消旧操作改走新方向时使用。\
         先回复用户，再调用本工具；可用 task_id 指定要取消的任务（缺省取消当前焦点/待审批任务）。"
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "task_id": {
                    "type": "string",
                    "description": "要取消的任务 id；缺省使用当前焦点或待审批任务"
                },
                "reason": {
                    "type": "string",
                    "description": "取消原因（可选）"
                }
            }
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let tid = params
            .get("task_id")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(self.default_task_id.as_str())
            .to_string();
        let reason = params
            .get("reason")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty());

        let Some(task) = self.hub.store.get_task(&tid)? else {
            return Ok(ToolOutcome {
                text: format!("找不到任务 {tid}，无需取消"),
                details: json!({ "task": tid, "cancelled": false }),
                is_error: false,
            });
        };
        if !crate::runtime::chat::same_bot(&task.title, &self.bot) {
            return Ok(ToolOutcome {
                text: format!("任务 {tid} 不属于当前助理，已拒绝取消"),
                details: json!({ "task": tid, "cancelled": false }),
                is_error: false,
            });
        }
        if task.state.is_terminal() {
            return Ok(ToolOutcome {
                text: format!("后台任务已结束（{}），无需取消", task.state.as_str()),
                details: json!({ "task": tid, "state": task.state.as_str(), "cancelled": false }),
                is_error: false,
            });
        }
        if !matches!(
            task.state,
            TaskState::Queued | TaskState::Running | TaskState::WaitingApproval
        ) {
            return Ok(ToolOutcome {
                text: format!("后台任务处于 {}，当前不可直接取消", task.state.as_str()),
                details: json!({ "task": tid, "state": task.state.as_str(), "cancelled": false }),
                is_error: false,
            });
        }

        let was_waiting = task.state == TaskState::WaitingApproval;
        let cancelled = self.hub.cancel_task_now_with_reason(&tid, reason)?;
        let text = if was_waiting {
            format!(
                "已取消待审批任务并关闭审批卡片（{}）",
                cancelled.state.as_str()
            )
        } else {
            format!("后台任务已取消（{}）", cancelled.state.as_str())
        };
        Ok(ToolOutcome {
            text,
            details: json!({ "task": tid, "cancelled": true, "was_waiting_approval": was_waiting }),
            is_error: false,
        })
    }
}
