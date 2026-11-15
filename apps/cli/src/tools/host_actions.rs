//! 宿主动作面：rpi 生态插件 ↔ Pally 的桥接契约（ADR-0032 扩展宿主的
//! `ActionBridge` 接线）。
//!
//! 本模块定义**无 rpi 类型**的纯 JSON 契约，由 `loop/`（唯一合法的 `rpi_*`
//! 落点）适配到 `RuntimeActionHost`，由 [`Runtime`](crate::runtime::Runtime)
//! 实现 [`ActionSink`] 提供动作本体：
//!
//! - `ask_user`（UiDialog）：插件经 bridge 自带的 `UiDialogMailbox` 走
//!   open/poll，宿主只负责「取走待答问题、把用户回答写回邮箱」——见
//!   [`PendingAsk`] 与 Runtime 的 `drain_asks` / `answer_ask`。
//! - `delegate_task`（ChildAgent）：插件经 start/poll/cancel/dispose 四个
//!   op 委派子任务；子任务是**真实任务行**（可见、可审计、可取消），本体
//!   复用 `task_send` 的派发路径（`create_task_in` + `run_task`）。

use async_trait::async_trait;
use serde_json::Value;

/// 插件侧 ask_user 的一条待回答问题（`UiDialogRequest` 的我方镜像）。
#[derive(Debug, Clone, serde::Serialize)]
pub struct PendingAsk {
    pub request_id: String,
    /// 产生本次提问的工具调用（可与任务活跃表对上归属）。
    pub tool_call_id: Option<String>,
    /// 反查到的归属任务；`None` = 调用已结束或查不到（仍可作答）。
    pub task_id: Option<String>,
    /// 插件规范化后的 UI 载荷：
    /// `{kind: "selector"|"input", id, question, options, allowMultiple,
    ///   allowFreeform, displayMode, timeout, …}`（`type=confirm` 已被插件
    ///   归一成 Yes/No 选择题）。
    pub ui: Value,
}

/// 委派子任务的宿主动作（JSON in / JSON out，与插件协议逐字对齐）。
#[async_trait]
pub trait ActionSink: Send + Sync {
    /// 委派子任务：新建真实任务行并开跑。
    /// `tool_call_id` 用于反查父任务（bot 归属 / 模型档 / 离线标记）。
    /// 返回 `(child_id, session_id)`，即 `{"childId","sessionId"}`。
    async fn child_start(
        &self,
        tool_call_id: &str,
        task_text: &str,
        role: &str,
        max_turns: u32,
        timeout_secs: u64,
    ) -> Result<(String, String), String>;

    /// 轮询子任务，返回体直接回给插件：
    /// `{"status":"running","deltas":[…]}` / `{"status":"done","result":{…}}` /
    /// `{"status":"failed","error":"…"}`。
    async fn child_poll(&self, child_id: &str) -> Result<Value, String>;

    /// 取消子任务（用户取消 / 插件超时兜底）。
    async fn child_cancel(&self, child_id: &str) -> Result<(), String>;

    /// 释放子任务的宿主侧记录（插件保证在 Child drop 时调用）。
    async fn child_dispose(&self, child_id: &str);

    /// 取消本宿主全部活跃子任务（插件工具被取消 / 卸载时调用）。
    fn cancel_children(&self);
}
