//! [`ActionSink`] 的 Runtime 实现：rpi 插件宿主（ask_user / delegate_task）
//! 的动作本体（ADR-0032）。
//!
//! 构造先于 [`Runtime`](super::Runtime)（`build_registry` 需要 sink 才能建
//! `ActionBridge`），所以持 `Weak<Runtime>`，由 `Runtime::open` 末尾
//! [`PluginActionSink::bind`] 回填。子任务表（childId → 任务游标）在本结构里，
//! 是进程内状态：delegate_task 的插件侧自带超时兜底，重启丢失的轮询以
//! `failed` 收场，不持久化。

use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock, Weak};

use async_trait::async_trait;
use serde_json::{json, Value};

use crate::runtime::task::TaskState;
use crate::runtime::Runtime;
use crate::tools::host_actions::ActionSink;

/// 活跃子任务：委派产生的真实任务行 + 已上报的 transcript 游标。
struct ChildEntry {
    task_id: String,
    /// 已作为 deltas 上报的 transcript 条数（增量口径）。
    cursor: usize,
}

pub struct PluginActionSink {
    rt: OnceLock<Weak<Runtime>>,
    children: Mutex<HashMap<String, ChildEntry>>,
}

impl PluginActionSink {
    pub fn new() -> Self {
        Self {
            rt: OnceLock::new(),
            children: Mutex::new(HashMap::new()),
        }
    }

    /// Runtime 构造完成后回填句柄（弱引用，避免 Runtime → registry → sink 环）。
    pub fn bind(&self, rt: Weak<Runtime>) {
        let _ = self.rt.set(rt);
    }

    fn runtime(&self) -> Result<Arc<Runtime>, String> {
        self.rt
            .get()
            .and_then(|w| w.upgrade())
            .ok_or_else(|| "运行时已关闭，插件宿主动作不可用".to_string())
    }

    fn child_task_id(&self, child_id: &str) -> Option<String> {
        self.children
            .lock()
            .ok()?
            .get(child_id)
            .map(|e| e.task_id.clone())
    }
}

impl Default for PluginActionSink {
    fn default() -> Self {
        Self::new()
    }
}

#[async_trait]
impl ActionSink for PluginActionSink {
    async fn child_start(
        &self,
        tool_call_id: &str,
        task_text: &str,
        role: &str,
        _max_turns: u32,
        _timeout_secs: u64,
    ) -> Result<(String, String), String> {
        let rt = self.runtime()?;
        // 归属：发起委派的工具调用反查任务行；查不到（headless / 调用已收尾）
        // 就挂到默认助理下，任务行仍然可见可审计。
        let parent = rt
            .executor
            .active_call_task(tool_call_id)
            .and_then(|tid| rt.store.get_task(&tid).ok().flatten());
        let bot = parent
            .as_ref()
            .and_then(|t| super::bot_id_from_title(&t.title))
            .unwrap_or_else(|| "pally".to_string());
        let model_profile = parent.as_ref().and_then(|t| t.model_profile.clone());
        let offline = rt.offline.load(std::sync::atomic::Ordering::Relaxed);

        let head: String = task_text.chars().take(40).collect();
        let title = format!("bot:{bot}:[委派·{role}] {head}");
        let task = rt
            .create_task_in(task_text, Some(&title), model_profile.as_deref(), None)
            .map_err(|e| format!("子任务创建失败：{e}"))?;

        let observer = rt.loop_observer(&task.id);
        let rt2 = Arc::clone(&rt);
        let tid = task.id.clone();
        tokio::spawn(async move {
            if let Err(e) = rt2.run_task(&tid, offline, observer, None).await {
                tracing::warn!(target: "pally::plugin", task = %tid, "委派子任务执行失败：{e}");
            }
        });

        if let Ok(mut map) = self.children.lock() {
            map.insert(
                task.id.clone(),
                ChildEntry {
                    task_id: task.id.clone(),
                    cursor: 0,
                },
            );
        }
        tracing::info!(
            target: "pally::plugin",
            child = %task.id,
            parent = parent.as_ref().map(|t| t.id.as_str()).unwrap_or("-"),
            role = %role,
            "已委派子任务"
        );
        // 子任务的 session 身份就是任务 id（per-task ToolCallContext 同口径）。
        Ok((task.id.clone(), task.id))
    }

    async fn child_poll(&self, child_id: &str) -> Result<Value, String> {
        let rt = self.runtime()?;
        let task_id = self
            .child_task_id(child_id)
            .ok_or_else(|| format!("子任务不存在或已释放：{child_id}"))?;
        let task = rt
            .store
            .get_task(&task_id)
            .map_err(|e| e.to_string())?
            .ok_or_else(|| format!("子任务行不存在：{task_id}"))?;

        // 增量 deltas：读子任务 transcript，新 assistant 条目整条上报
        // （插件转发为 partial tool result；最终 report 不依赖 deltas）。
        let session = rt
            .sessions
            .open_or_create(&task_id)
            .await
            .map_err(|e| e.to_string())?;
        let transcript = rt
            .sessions
            .read_transcript(&session)
            .await
            .map_err(|e| e.to_string())?;
        let assistant_total = transcript
            .iter()
            .filter(|(role, _)| role == "assistant")
            .count();
        let last_assistant = transcript
            .iter()
            .rev()
            .find(|(role, _)| role == "assistant")
            .map(|(_, text)| text.clone());
        let deltas = {
            let mut map = self.children.lock().map_err(|_| "子任务表锁损坏")?;
            let entry = map
                .get_mut(child_id)
                .ok_or_else(|| format!("子任务不存在或已释放：{child_id}"))?;
            let deltas: Vec<String> = transcript
                .iter()
                .skip(entry.cursor)
                .filter(|(role, _)| role == "assistant")
                .map(|(_, text)| text.clone())
                .collect();
            entry.cursor = transcript.len();
            deltas
        };

        let running = !task.state.is_terminal()
            || matches!(
                task.state,
                TaskState::WaitingApproval | TaskState::Interrupted
            );
        if running {
            return Ok(json!({ "status": "running", "deltas": deltas }));
        }
        match task.state {
            TaskState::Succeeded => Ok(json!({
                "status": "done",
                "result": {
                    "status": "completed",
                    "text": last_assistant.unwrap_or_else(|| "（子任务无文本产出）".to_string()),
                    "turns": assistant_total,
                    "turnLimited": false,
                }
            })),
            state => Ok(json!({
                "status": "failed",
                "error": task
                    .last_error
                    .unwrap_or_else(|| format!("子任务以 {} 结束", state.as_str())),
            })),
        }
    }

    async fn child_cancel(&self, child_id: &str) -> Result<(), String> {
        let rt = self.runtime()?;
        let Some(task_id) = self.child_task_id(child_id) else {
            return Ok(());
        };
        if let Some(sig) = rt
            .signals
            .lock()
            .ok()
            .and_then(|m| m.get(&task_id).cloned())
        {
            sig.cancel();
        }
        if let Ok(Some(task)) = rt.store.get_task(&task_id) {
            if !task.state.is_terminal() {
                let _ = rt.store.transition(&task_id, TaskState::Cancelled);
            }
        }
        Ok(())
    }

    async fn child_dispose(&self, child_id: &str) {
        if let Ok(mut map) = self.children.lock() {
            map.remove(child_id);
        }
    }

    fn cancel_children(&self) {
        // 插件工具被取消 / 卸载：中止全部活跃子任务（状态转移交给 run_task
        // 的取消分支，这里只发信号）。
        let task_ids: Vec<String> = match self.children.lock() {
            Ok(map) => map.values().map(|e| e.task_id.clone()).collect(),
            Err(_) => return,
        };
        let Ok(rt) = self.runtime() else {
            return;
        };
        for task_id in task_ids {
            if let Some(sig) = rt
                .signals
                .lock()
                .ok()
                .and_then(|m| m.get(&task_id).cloned())
            {
                sig.cancel();
            }
        }
    }
}
