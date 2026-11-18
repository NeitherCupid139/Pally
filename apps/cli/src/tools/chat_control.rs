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
use crate::runtime::SignalMap;
use crate::store::Store;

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
            terminate: false,
        })
    }
}

/// `agent_cancel`：取消后台任务（真正中止运行中的 agent loop）。
pub struct AgentCancelTool {
    signals: Arc<SignalMap>,
    store: Store,
    task_id: String,
}

impl AgentCancelTool {
    pub fn new(signals: &Arc<SignalMap>, store: &Store, task_id: &str) -> Self {
        Self {
            signals: Arc::clone(signals),
            store: store.clone(),
            task_id: task_id.to_string(),
        }
    }
}

#[async_trait]
impl ToolRunner for AgentCancelTool {
    fn name(&self) -> &str {
        "agent_cancel"
    }

    fn description(&self) -> &str {
        "取消后台任务。只在用户明确说「停 / 不用了 / 算了」时用。\
         先回复用户，再调用本工具。"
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
        let state = self
            .store
            .get_task(&self.task_id)?
            .map(|t| t.state)
            .unwrap_or(TaskState::Cancelled);
        if state.is_terminal() || matches!(state, TaskState::WaitingApproval) {
            // 已终态 / 停在审批闸门的任务不归这里管（审批要走原生审批面板）。
            return Ok(ToolOutcome {
                text: "后台任务不在执行中，无需取消".to_string(),
                details: json!({ "task": self.task_id, "state": state.as_str() }),
                is_error: false,
                terminate: false,
            });
        }
        // 与 `Runtime::cancel_task` 同口径：信号唤醒 engine 的取消分支，再转 cancelled。
        // 终态 event 行与汇报回合由 report_terminal 的 Terminal 通知统一落。
        if let Some(sig) = self
            .signals
            .lock()
            .ok()
            .and_then(|m| m.get(&self.task_id).cloned())
        {
            sig.cancel();
        }
        let task = self.store.transition(&self.task_id, TaskState::Cancelled)?;
        Ok(ToolOutcome {
            text: format!("后台任务已取消（{}）", task.state.as_str()),
            details: json!({ "task": self.task_id, "cancelled": true }),
            is_error: false,
            terminate: false,
        })
    }
}
