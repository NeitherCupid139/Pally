//! Chat Agent 的后台任务工具（单前台 Agent，ADR-0040）：
//! `task_send` 把指令派给后台任务（新建 / steering 注入 / 排队），
//! `agent_cancel` 取消后台任务。
//!
//! 两者都是 **chat 级工具**：不钉真实任务行，实例包 [`ChatToolRunner`]
//! 过策略 / 幂等 / 审计管线，审计落在 `chat:<bot>` 伪 id 下可回溯。
//! 动作本体（建任务 / 续跑 / 注入 / 取消）复用 Runtime 与 ChatHub 的既有路径；
//! 审批闸门、状态机、审计都在后台任务侧照常生效（铁律 1 / 4）。

use async_trait::async_trait;
use serde_json::{json, Value};
use std::sync::Arc;
use tokio_util::sync::CancellationToken;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::Result;
use crate::runtime::chat::record_bot_event;
use crate::runtime::task::TaskState;
use crate::runtime::{Runtime, SignalMap};
use crate::store::Store;

/// `task_send`：把一条指令交给后台任务执行（单前台 Agent 的唯一派发口）。
pub struct TaskSendTool {
    rt: Arc<Runtime>,
    bot: String,
}

impl TaskSendTool {
    pub fn new(rt: &Arc<Runtime>, bot: &str) -> Self {
        Self {
            rt: Arc::clone(rt),
            bot: bot.to_string(),
        }
    }
}

#[async_trait]
impl ToolRunner for TaskSendTool {
    fn name(&self) -> &str {
        "task_send"
    }

    fn description(&self) -> &str {
        "把一条指令交给后台任务执行（规划、调工具、多步操作都在后台做）。\
         不带 task_id = 新建后台任务并立刻开跑；带 task_id = 把这条消息注入/并入该任务\
         （用户改主意、纠错、补充信息时用，后台正在跑时立刻生效 steering）。\
         先回复用户，再调用本工具。"
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "message": { "type": "string", "description": "交给后台的完整指令" },
                "task_id": { "type": "string", "description": "已有后台任务 id（后台状态摘要里有）；缺省 = 新建任务" }
            },
            "required": ["message"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let message = params
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        if message.is_empty() {
            return Ok(ToolOutcome {
                text: "message 不能为空".to_string(),
                details: Value::Null,
                is_error: true,
                terminate: false,
            });
        }
        let task_id = params
            .get("task_id")
            .and_then(Value::as_str)
            .map(str::to_string);
        let offline = self.rt.chat.chat_offline(&self.bot);
        match task_id {
            None => {
                // 新建：`bot:` 标题前缀是对话↔任务的持久绑定（终态产出据此回 feed，
                // 审批续跑据此补通道），与 chat_send 离线直派同构。
                let title = format!("bot:{}:{}", self.bot, message);
                let profile = self
                    .rt
                    .chat
                    .chat_model_profile(&self.rt.config.chat.model_profile, &self.bot);
                let task =
                    self.rt
                        .create_task_in(&message, Some(&title), profile.as_deref(), None)?;
                let observer = self.rt.loop_observer(&task.id);
                let rt2 = Arc::clone(&self.rt);
                let tid = task.id.clone();
                tokio::spawn(async move {
                    if let Err(e) = rt2.run_task(&tid, offline, observer).await {
                        tracing::warn!(target: "pally::runtime", task = %tid, "后台任务失败：{e}");
                    }
                });
                Ok(ToolOutcome {
                    text: format!(
                        "已新建后台任务 {} 并开跑。完成后产出会进入对话上下文，用户下次问起时再转达。",
                        task.id
                    ),
                    details: json!({ "task": task.id, "dispatched": "new" }),
                    is_error: false,
                    terminate: false,
                })
            }
            Some(tid) => {
                let Some(task) = self.rt.store.get_task(&tid)? else {
                    return Ok(ToolOutcome {
                        text: format!("任务不存在：{tid}"),
                        details: Value::Null,
                        is_error: true,
                        terminate: false,
                    });
                };
                if task.state.is_terminal() {
                    return Ok(ToolOutcome {
                        text: format!(
                            "任务 {tid} 已终态（{}），不能并入；要继续就新建任务（不带 task_id 再调一次）",
                            task.state.as_str()
                        ),
                        details: json!({ "task": tid, "state": task.state.as_str() }),
                        is_error: true,
                        terminate: false,
                    });
                }
                if matches!(
                    task.state,
                    TaskState::WaitingApproval | TaskState::Interrupted
                ) {
                    return Ok(ToolOutcome {
                        text: format!(
                            "任务 {tid} 停在 {}，需要用户先处理（审批 / 人工恢复），不能注入",
                            task.state.as_str()
                        ),
                        details: json!({ "task": tid, "state": task.state.as_str() }),
                        is_error: true,
                        terminate: false,
                    });
                }
                // queued / running：先试 steering 注入；通道不在（回合收尾中）
                // 回落排队 / 续跑——晋升只改时机，绝不丢消息。
                if self.rt.chat.steer_send(&tid, &message).await {
                    return Ok(ToolOutcome {
                        text: "已把这条消息注入后台当前执行（steering）。".to_string(),
                        details: json!({ "task": tid, "dispatched": "steer" }),
                        is_error: false,
                        terminate: false,
                    });
                }
                let busy = task.state == TaskState::Queued || self.rt.has_active_run(&tid);
                self.rt.continue_task(&tid, &message, offline).await?;
                let text = if busy {
                    "任务正在跑，消息已排入队列，当前轮结束后继续。".to_string()
                } else {
                    "已并入该任务续跑。".to_string()
                };
                Ok(ToolOutcome {
                    text,
                    details: json!({ "task": tid, "dispatched": "queued" }),
                    is_error: false,
                    terminate: false,
                })
            }
        }
    }
}

/// `agent_cancel`：取消后台任务（真正中止运行中的 agent loop）。
pub struct AgentCancelTool {
    signals: Arc<SignalMap>,
    store: Store,
}

impl AgentCancelTool {
    pub fn new(signals: &Arc<SignalMap>, store: &Store) -> Self {
        Self {
            signals: Arc::clone(signals),
            store: store.clone(),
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
        json!({
            "type": "object",
            "properties": {
                "task_id": { "type": "string", "description": "要取消的后台任务 id（后台状态摘要里有）" }
            },
            "required": ["task_id"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let Some(task_id) = params.get("task_id").and_then(Value::as_str) else {
            return Ok(ToolOutcome {
                text: "task_id 不能为空".to_string(),
                details: Value::Null,
                is_error: true,
                terminate: false,
            });
        };
        let state = self
            .store
            .get_task(task_id)?
            .map(|t| t.state)
            .unwrap_or(TaskState::Cancelled);
        if state.is_terminal() || matches!(state, TaskState::WaitingApproval) {
            // 已终态 / 停在审批闸门的任务不归这里管（审批要走原生审批面板）。
            return Ok(ToolOutcome {
                text: "后台任务不在执行中，无需取消".to_string(),
                details: json!({ "task": task_id, "state": state.as_str() }),
                is_error: false,
                terminate: false,
            });
        }
        // 与 `Runtime::cancel_task` 同口径：信号唤醒 engine 的取消分支，再转 cancelled。
        if let Some(sig) = self
            .signals
            .lock()
            .ok()
            .and_then(|m| m.get(task_id).cloned())
        {
            sig.cancel();
        }
        let task = self.store.transition(task_id, TaskState::Cancelled)?;
        record_bot_event(
            &self.store,
            task_id,
            "后台取消",
            "用户在前台对话中取消了任务",
        );
        Ok(ToolOutcome {
            text: format!("后台任务已取消（{}）", task.state.as_str()),
            details: json!({ "task": task_id, "cancelled": true }),
            is_error: false,
            terminate: false,
        })
    }
}
