//! 前台 Chat Agent（双 Agent 主 Bot，ADR-0033，经 ADR-0045 恢复生效）。
//!
//! 用户看到的主 Bot 由两个 Agent 组成：
//! - **前台 Chat Agent**（本模块）：事件驱动的短回合。用户消息、后台汇报、
//!   进度检查任一到达就跑一轮（`engine::run_continue`），回复写 `chat_messages`。
//!   对它永远 Steering：新的用户消息取消在途回合，带全量历史重跑。
//! - **后台 Agentic Agent**（`run_task` / `continue_task`，原管线原样复用）：
//!   永远不能直接回复用户；每轮产出经 [`ChatNotice::Round`] 发到这里，
//!   落一条 `event` 行再触发一个汇报回合，由前台决定转达方式
//!   （`{{report}}` 原文展开 / 自己的话转述 / 静默）。
//!
//! 铁律 4 不变：风险与状态判定都在 CLI 侧（任务级控制工具照走准入钩子 + 记账（ADR-0047）
//! 全管线）。

use std::collections::HashMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;

use tokio_util::sync::CancellationToken;

use crate::engine::{ContinueConfig, LoopEvent};
use crate::error::{Error, Result};
use crate::model::{self, ModelSpec};
use crate::runtime::task::{Task, TaskState};
use crate::session::Sessions;
use crate::store::{ChatMessage, Store};
use crate::util::now_ms;

use super::Runtime;

#[path = "../a2ui/mod.rs"]
pub mod a2ui;

/// 回复里的占位符：运行时展开为最新一条未转达的后台汇报原文（卡片围栏不经
/// 模型重写）。展开目标由 [`Store::chat_event_undelivered`] 确定。
pub const REPORT_MARK: &str = "{{report}}";

/// Chat Agent 的静默哨兵：回复为它（或空）不落库、不打扰用户。
pub const SILENT: &str = "[静默]";

/// 后台 Agent 的「无可交付」哨兵：Round 通知带它就不触发汇报回合。
pub const NO_REPORT: &str = "[无需汇报]";

/// 前台回合失败（取消除外）落对话 feed 的固定结果行。沿用 `[后台…]` 的
/// 方括号头口径，只说结果：不带正文、密钥、工具原始错误或 provider 细节。
const TURN_FAILURE_FEED: &str = "[回复失败] 本轮回复没能完成，请稍后再试。";

/// dual 任务的系统提示词追加段（`run_task` / `continue_task` 挂）。
pub const REPORT_ADDENDUM: &str = "\n\n## 双 Agent 模式（后台执行）\n\n\
你在这条任务里是**后台执行 Agent**：前台对话助理会直接回复用户的日常对话与普通问答，你的回复不会直接给用户，\
而是作为「汇报」交给前台转达。汇报只写实质结论、工具结果、卡片围栏或交付物；寒暄、确认收到与过程流水不要写。\
若用户只是打招呼、闲聊、普通问答/解释/翻译等无需动用工具、连接器、卡片或长耗时处理的请求，\
且你本轮未调用工具也没有新增卡片或交付物，不要重复作答，只回复：[无需汇报]\n\
若这一轮没有任何需要转达给用户的新内容，也只回复：[无需汇报]";

/// 用户回合等待首条回复的上限（秒）。超过就先返回，回复稍后经 feed 到达。
/// 桌面壳 IPC 读超时 10s（`desktop/src/ipc.rs`），这里必须留出余量。
const REPLY_WAIT_SECS: u64 = 8;

/// Chat Agent 回合的上下文窗口：最近多少条对话行。
const CHAT_HISTORY_ROWS: usize = 40;

/// 进度检查的次数上限（间隔指数退避 ×2：30s → 60s → 120s → 240s）。
const TICK_MAX: usize = 4;

/// 进度检查代数的全局计数器：**全局单调递增、永不重置**。
/// 表项清理后若从 0 重新计数，旧 watcher 可能看到与自已相等的代数（ABA），
/// 把自已当成最新一代继续跑。
static NEXT_TICK_GENERATION: AtomicUsize = AtomicUsize::new(0);

/// Chat Agent 的系统提示词（前台规则）。Soul 与后台状态摘要由运行时另拼。
const CHAT_RULES: &str = "## 你的职责（双 Agent 模式）\n\n\
直接和用户对话的只有你。另有一个后台执行 Agent 负责需要调工具、读写文件、联网查询或长耗时执行的任务；\
它的产出只会作为「汇报」发给你，由你转达。它永远不能直接回复用户。\n\n\
你的回合都很短，按触发类型行事：\n\n\
1. 用户消息到达：先判断是否需要后台工具、本地文件、联网/连接器查询、代码执行或卡片产出：\n\
   - 若无需工具即可直接回答（打招呼、闲聊、知识问答、概念解释、翻译、润色、头脑风暴、简单计算等）：\
直接自然回答用户的问题，绝不要说「后台我先盯着」「我先看看进展」「有动静马上同步」这类套话，\
也绝不要把用户刚发的话复述一遍当回复。\n\
   - 若确实需要后台调工具/查资料/改文件/执行长任务：简短自然地回应接下来要做的事，不要每次重复同一句套话，\
也不要替后台编造还没查到的结果。\n\
2. 后台汇报到达：先对照你上一条已经发给用户的回复——若你刚刚已经把问题回答清楚，\
且这份汇报只是换个说法重复相同意思、没有新增工具结果 / 卡片围栏 / 关键数据，\
必须只回复：[静默]，绝不要重复回复第二次。\
若汇报带来了新的工具结果、卡片围栏或最终结论，在你的回复里写 {{report}}\
（运行时会原样展开为汇报全文，包括卡片围栏），可以在前面加一句你自己的话；\
若只是中间进展，用你自己的话一两句转述。没有值得转达的新内容，只回复：[静默]\n\
3. 进度检查触发：只有在「后台状态」里看到具体的新工具进展、阶段结果或阻塞时才简短同步一句；\
若只是排队中、刚启动或没有任何实质新进展，必须只回复：[静默]，绝不要发「还在盯着 / 有动静马上同步」等空转安抚。\n\n\
工具（先回复用户，再动工具）：\n\
- agent_steer：把用户排队中的消息立刻注入后台当前执行。用户改主意 / 纠错 / \
催进度而后台还在按旧指令跑时用。\n\
- agent_cancel：取消后台任务并关闭其挂起的审批卡片。当用户明确说「停 / 不用了 / 算了」，\
或「后台状态」里有 waiting_approval 待确认任务而用户指出刚才方向错了 / 拒绝执行 / 要求换方法时使用，\
传入对应任务的 task_id 取消它（绝不要替用户批准）。\n\n\
说话方式：口语、短句、像同一个真人（与 Soul 一致）。句句有回响：\
用户的每条消息都要有回应，但回应要自然直接、不要模板化复读。\
系统提示末尾带「相关网络梗」段时，按里面的「接法」自然接住，别解释梗、别反问。\n\n\
贴纸（可选，点缀）：想对用户这句话表个态时，在回复末尾另起一段贴一张模切表情贴纸——\
它会被贴到用户那条消息的右下角。格式是单独一个围栏：\n\
```sticker\n{\"e\":\"👍\"}\n```\n\
只在情绪合适时偶尔贴（赞同 👍、开心 🎉、完成 ✅、思考 🤔、亮点 ✨ 之类），\
一次一颗，不要每条都贴，也不要拿它代替正经回复。";

const A2UI_STREAM_RULES: &str = concat!(
    "\n\n## A2UI v1.0 renderer stream\n\n",
    "本轮输出 UI 时，只能用独立的 ```a2ui 围栏发送官方 A2UI v1.0 JSON agent-to-renderer envelope，",
    "每个 envelope 顶层只有一个官方消息，必须先 createSurface，再按 surface 状态更新或 deleteSurface。",
    "组件与函数只能来自已配置的官方 Basic Catalog；不要输出 HTML、JavaScript、任意可执行代码或伪造 renderer event。",
    "renderer 的 action/function 事件是用户输入，不是外部操作批准；任何外部副作用仍必须经现有 CLI 工具策略与 approval。",
    "没有合法 A2UI 状态变更时，正常用简短文字回复。"
);

/// 后台 → 前台的通知（`run_task` / `continue_task` 的 set_result 挂点与
/// `dispatch_chat` 的终态包装发出；`chat_send` 的泵消费）。
#[derive(Debug, Clone)]
pub enum ChatNotice {
    /// 某轮产出（含本轮回复全文，卡片已补全）。`[无需汇报]` 的轮次会被丢弃。
    Round { task_id: String, body: String },
    /// 非成功终态（failed / timed_out / cancelled / rejected）。
    Terminal {
        task_id: String,
        state: String,
        error: Option<String>,
    },
}

/// 一条前台回合触发。
#[derive(Debug, Clone)]
pub enum ChatTrigger {
    /// 用户消息（焦点任务 = 本条消息派发到的后台任务；`seq` 用于把该行从
    /// 历史里排除——它作为本轮 `message` 单独喂）。
    User {
        task_id: Option<String>,
        text: String,
        seq: i64,
        a2ui_stream: Option<a2ui::ChatStreamContext>,
    },
    /// 后台汇报 / 终态（event 行已落库；`event_seq` 用于把该行从历史里排除）。
    Report {
        task_id: String,
        body: String,
        event_seq: i64,
    },
    /// 进度检查（不落 event 行）。
    Tick { task_id: String },
}

pub type ChatTx = tokio::sync::mpsc::UnboundedSender<ChatNotice>;

/// 为某 bot 开一条后台通知通道，并把 `Round` / `Terminal` 落到对话 feed。
///
/// `chat_send` 的通道随那次请求的生命周期关闭；审批通过后的续跑发生在另一次
/// IPC 调用里，必须复用同一条投递路径，结果才不会只进任务表、不回报前台。
pub fn notice_channel(rt: &Arc<Runtime>, bot: &str) -> Arc<ChatTx> {
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<ChatNotice>();
    let rt2 = Arc::clone(rt);
    let bot2 = bot.to_string();
    tokio::spawn(async move {
        while let Some(notice) = rx.recv().await {
            if let Err(e) = handle_notice(&rt2, &bot2, notice).await {
                tracing::warn!(target: "pally::runtime", bot = %bot2, "后台通知处理失败：{e}");
            }
        }
    });
    Arc::new(tx)
}

// ---------------------------------------------------------------------------
// ChatHub：前台回合与控制工具共用的状态（队列 / steering 通道 / 回合串行化）
// ---------------------------------------------------------------------------

/// 双 Agent 的共享枢纽。`Runtime` 持有一份（`Runtime::chat`），
/// `agent_steer` / `agent_cancel` 工具也直接持有（同 `soul_note` 的任务级注册）。
pub struct ChatHub {
    pub store: Store,
    pub sessions: Sessions,
    /// 运行中任务的取消令牌表（与 `Runtime::signals` 同一份 Arc）。
    pub signals: Arc<super::SignalMap>,
    /// 审批服务句柄（取消待审批任务时同步拒绝并关闭其未决审批）。
    pub approvals: crate::approval::Service,
    /// 运行中任务收到的后续消息（Queue 模式的队列本体）。
    pending_messages: std::sync::Mutex<HashMap<String, Vec<String>>>,
    /// 运行中任务的 steering 注入通道发送端（与信号同生命周期）。
    steer_senders: std::sync::Mutex<HashMap<String, tokio::sync::mpsc::UnboundedSender<String>>>,
    /// 每 bot 一把回合串行锁（tokio Mutex，跨 await 持有）。
    turn_locks: std::sync::Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
    /// 每 bot 在途回合的取消令牌（新 User 触发取消旧回合 = 前台 Steering）。
    turn_tokens: std::sync::Mutex<HashMap<String, CancellationToken>>,
    /// 每 bot 的 Chat 模型 profile（`chat_send` 请求带来的助理钉扎 profile；
    /// None = 跟随 `[chat].model_profile`，再无则全局默认）。
    chat_profiles: std::sync::Mutex<HashMap<String, String>>,
    /// 每 bot 的离线标记（serve 以 `--offline` 起时为真）。
    chat_offline: std::sync::Mutex<HashMap<String, bool>>,
    /// 每任务的进度检查代数（`spawn_tick_watcher` 每次登记新一代，旧 watcher
    /// 醒来发现代数不符即退出——同一条消息流只会保留最新一个 watcher）。
    tick_generations: std::sync::Mutex<HashMap<String, usize>>,
    /// 每 bot 最近一次手动压缩记录：用于在新一次模型调用落库前，让灵动岛即时反映压缩后的占用。
    last_compacted: std::sync::Mutex<HashMap<String, CompactState>>,
}

/// 最近一次手动上下文压缩的记录。
#[derive(Debug, Clone, Copy)]
pub struct CompactState {
    pub at_ms: i64,
    pub saved_tokens: i64,
    pub after_tokens: i64,
}

impl ChatHub {
    pub fn new(
        store: &Store,
        sessions: &Sessions,
        signals: &Arc<super::SignalMap>,
        approvals: &crate::approval::Service,
    ) -> Self {
        Self {
            store: store.clone(),
            sessions: sessions.clone(),
            signals: Arc::clone(signals),
            approvals: approvals.clone(),
            pending_messages: std::sync::Mutex::new(HashMap::new()),
            steer_senders: std::sync::Mutex::new(HashMap::new()),
            turn_locks: std::sync::Mutex::new(HashMap::new()),
            turn_tokens: std::sync::Mutex::new(HashMap::new()),
            chat_profiles: std::sync::Mutex::new(HashMap::new()),
            chat_offline: std::sync::Mutex::new(HashMap::new()),
            tick_generations: std::sync::Mutex::new(HashMap::new()),
            last_compacted: std::sync::Mutex::new(HashMap::new()),
        }
    }

    pub fn record_compaction(&self, bot_id: &str, state: CompactState) {
        if let Ok(mut m) = self.last_compacted.lock() {
            m.insert(bot_id.to_string(), state);
        }
    }

    pub fn last_compacted(&self, bot_id: &str) -> Option<CompactState> {
        self.last_compacted
            .lock()
            .ok()
            .and_then(|m| m.get(bot_id).copied())
    }

    // ---- Queue（排队）----

    /// 把后续消息排进运行中任务的队列（由当前轮次结束后消费）。
    pub fn queue_message(&self, task_id: &str, message: &str) {
        if let Ok(mut m) = self.pending_messages.lock() {
            m.entry(task_id.to_string())
                .or_default()
                .push(message.to_string());
        }
    }

    /// 取出并清空某任务的排队消息（按到达顺序）。
    pub fn take_queued_messages(&self, task_id: &str) -> Vec<String> {
        self.pending_messages
            .lock()
            .ok()
            .and_then(|mut m| m.remove(task_id))
            .unwrap_or_default()
    }

    /// 某 task 当前排队条数（前台摘要用）。
    pub fn queued_len(&self, task_id: &str) -> usize {
        self.pending_messages
            .lock()
            .ok()
            .and_then(|m| m.get(task_id).map(|v| v.len()))
            .unwrap_or(0)
    }

    /// 放回队首（steering 晋升失败的消息原样保留在 Queue 路径）。
    fn requeue_messages(&self, task_id: &str, msgs: Vec<String>) {
        if msgs.is_empty() {
            return;
        }
        if let Ok(mut m) = self.pending_messages.lock() {
            m.entry(task_id.to_string()).or_default().splice(0..0, msgs);
        }
    }

    // ---- Steering（注入）----

    /// 给运行中任务开一条 steering 通道（`run_task` / `continue_task` 注册信号时调用）。
    pub fn register_steer(&self, task_id: &str) -> Option<crate::engine::SteerRx> {
        let (tx, rx) = tokio::sync::mpsc::unbounded_channel();
        if let Ok(mut m) = self.steer_senders.lock() {
            m.insert(task_id.to_string(), tx);
        }
        Some(rx)
    }

    /// 移除 steering 通道（与 `Runtime::remove_signal` 同点调用，保证配对）。
    pub fn remove_steer(&self, task_id: &str) {
        if let Ok(mut m) = self.steer_senders.lock() {
            m.remove(task_id);
        }
    }

    /// 把某任务排队中的消息捞成 steering 注入（`agent_steer` 的动作）。
    ///
    /// 通道不存在 / 已关（任务没在跑，或撞上收尾）的消息**原样放回队列**，
    /// 走原 Queue 路径——晋升只改时机，绝不丢消息。成功注入的补写 session
    /// transcript（steered 的 user 消息也是历史的一部分）。返回晋升条数。
    pub async fn promote_queued(&self, task_id: &str) -> Result<usize> {
        let msgs = self.take_queued_messages(task_id);
        if msgs.is_empty() {
            return Ok(0);
        }
        let sender = self
            .steer_senders
            .lock()
            .ok()
            .and_then(|m| m.get(task_id).cloned());
        let mut kept = Vec::new();
        let mut promoted = Vec::new();
        match sender {
            Some(tx) => {
                for m in msgs {
                    if tx.send(m.clone()).is_ok() {
                        promoted.push(m);
                    } else {
                        kept.push(m);
                    }
                }
            }
            None => kept = msgs,
        }
        self.requeue_messages(task_id, kept);
        if promoted.is_empty() {
            return Ok(0);
        }
        if let Ok(session) = self.sessions.open_or_create(task_id).await {
            for m in &promoted {
                let _ = crate::session::append_transcript(&session, "user", m).await;
            }
        }
        Ok(promoted.len())
    }

    // ---- 回合串行化（前台 Steering）----

    /// 每 bot 的回合锁：同一 bot 的回合严格串行。锁本体进 map（首用即建），
    /// 永远返回 map 里那把——调用方各自临时建锁会造成并发回合互斥失效。
    pub fn turn_lock(&self, bot_id: &str) -> Arc<tokio::sync::Mutex<()>> {
        match self.turn_locks.lock() {
            Ok(mut m) => Arc::clone(m.entry(bot_id.to_string()).or_default()),
            Err(_) => Arc::new(tokio::sync::Mutex::new(())),
        }
    }

    /// 新的 User 回合：取消该 bot 在途回合（最新意图优先），返回本回合的令牌。
    pub fn replace_turn_token(&self, bot_id: &str) -> CancellationToken {
        let token = CancellationToken::new();
        if let Ok(mut m) = self.turn_tokens.lock() {
            if let Some(old) = m.insert(bot_id.to_string(), token.clone()) {
                old.cancel();
            }
        }
        token
    }

    /// 非 User 回合：不取消任何人，只取当前令牌（被新用户消息取消时自行退出）。
    pub fn current_turn_token(&self, bot_id: &str) -> CancellationToken {
        self.turn_tokens
            .lock()
            .ok()
            .and_then(|m| m.get(bot_id).cloned())
            .unwrap_or_default()
    }

    // ---- 进度检查去重 ----

    /// 登记新一代进度检查并返回该代数：同一条消息流反复派发会反复
    /// spawn watcher，旧 watcher 按代数退出，每任务至多一个活跃 watcher。
    pub fn bump_tick_generation(&self, task_id: &str) -> usize {
        // 代数**全局单调递增、不复用**：表项被清理后重新计数会让旧 watcher
        // 把「恰好相等的另一个代数」误认成自己仍是最新（ABA），于是一条消息
        // 流上会并存两个 watcher。
        let generation = NEXT_TICK_GENERATION.fetch_add(1, Ordering::Relaxed) + 1;
        if let Ok(mut m) = self.tick_generations.lock() {
            m.insert(task_id.to_string(), generation);
        }
        generation
    }

    /// watcher 收摊时清掉自己的表项；代数已被接班者改写就不动（删了会把
    /// 接班者的活口掐掉）。不清理的话每个跑过的任务都会在表里留一条，
    /// 进程活得越久占得越多。
    pub fn clear_tick_generation(&self, task_id: &str, generation: usize) {
        if let Ok(mut m) = self.tick_generations.lock() {
            if m.get(task_id) == Some(&generation) {
                m.remove(task_id);
            }
        }
    }

    /// 当前的进度检查代数（watcher 每次醒来核对，不符即收摊）。
    pub fn tick_generation(&self, task_id: &str) -> usize {
        self.tick_generations
            .lock()
            .ok()
            .and_then(|m| m.get(task_id).copied())
            .unwrap_or(0)
    }

    // ---- Chat 模型档 ----

    /// 记下本 bot 的助理钉扎 profile 与离线标记（`chat_send` 请求时）。
    pub fn set_chat_model(&self, bot_id: &str, profile: Option<&str>, offline: bool) {
        if let Ok(mut m) = self.chat_profiles.lock() {
            match profile {
                Some(p) if !p.trim().is_empty() => {
                    m.insert(bot_id.to_string(), p.trim().to_string());
                }
                _ => {
                    m.remove(bot_id);
                }
            }
        }
        if let Ok(mut m) = self.chat_offline.lock() {
            m.insert(bot_id.to_string(), offline);
        }
    }

    /// Chat 模型的 profile 解析顺序：`[chat].model_profile` → 助理钉扎 → None（全局默认）。
    pub fn chat_model_profile(&self, config_profile: &str, bot_id: &str) -> Option<String> {
        if !config_profile.trim().is_empty() {
            return Some(config_profile.trim().to_string());
        }
        self.chat_profiles
            .lock()
            .ok()
            .and_then(|m| m.get(bot_id).cloned())
    }

    pub fn chat_offline(&self, bot_id: &str) -> bool {
        self.chat_offline
            .lock()
            .ok()
            .and_then(|m| m.get(bot_id).copied())
            .unwrap_or(false)
    }

    // ---- 后台控制（工具的动作）----

    /// 取消后台任务：先转 `cancelled`，再发信号中止运行中的 loop，并把名下仍为
    /// `pending` 的审批同步拒绝（使对话里的审批卡立刻关闭为「已取消」）。
    pub fn cancel_task_now(&self, task_id: &str) -> Result<Task> {
        self.cancel_task_now_with_reason(task_id, None)
    }

    pub fn cancel_task_now_with_reason(&self, task_id: &str, reason: Option<&str>) -> Result<Task> {
        let task = self.store.transition(task_id, TaskState::Cancelled)?;
        if let Some(sig) = self
            .signals
            .lock()
            .ok()
            .and_then(|m| m.get(task_id).cloned())
        {
            sig.cancel();
        }
        let deny_reason = reason
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("任务已取消");
        if let Ok(pending) = self.approvals.pending(task_id) {
            let now = now_ms();
            for ap in pending {
                let _ = self.approvals.deny(&ap.id, Some(deny_reason), now);
            }
        }
        // 任务已经不会跑了：排队消息、steering 通道、进度检查代数都失去意义。
        self.forget_task(task_id);
        Ok(task)
    }

    /// 丢掉只属于某个任务的内存状态（任务结束后调用）。
    ///
    /// `pending_messages` / `steer_senders` / `tick_generations` 都是按 task_id
    /// 记的；任务不会复活，不清理的话每跑过一个任务就多留几条，`pally serve`
    /// 活多久就涨多久。回合锁与 chat 模型档是按 bot 的（数量跟助理数走），
    /// 不在这里清。
    pub fn forget_task(&self, task_id: &str) {
        if let Ok(mut m) = self.pending_messages.lock() {
            m.remove(task_id);
        }
        if let Ok(mut m) = self.steer_senders.lock() {
            m.remove(task_id);
        }
        if let Ok(mut m) = self.tick_generations.lock() {
            m.remove(task_id);
        }
    }
}

// ---------------------------------------------------------------------------
// 入口：chat_send（POST /v1/chat/send）
// ---------------------------------------------------------------------------

/// 一次 `chat/send` 的结果：即时回复行 + 后台任务。
pub struct ChatSendOutcome {
    pub reply: Vec<ChatMessage>,
    /// 本条消息派发到的后台任务（双写：每次发送都派发）。
    pub task: Task,
    pub continued: bool,
    pub stream_receipt: Option<a2ui::ChatStreamStartReceipt>,
    /// 本轮 user 行在对话 feed 里的 seq（内部字段，不进 API 视图）：IM 自动
    /// 回复与编辑重发锚点等后台调用方据此增量读 assistant 行。
    pub user_seq: i64,
}

/// 一条聊天意图的参数（`task.chat` / `chat.send` 共用）：标题、模型档案与项目
/// 都只在**新建任务**时生效；并入已有任务时沿用该任务创建时的选择。
/// `edit_seq` 非空 = 编辑重发：不插新 user 行，原地更新该行正文并以它为锚
/// 重跑回合（壳据此把旧气泡换成新正文）；缺省 = 新发一条。
#[derive(Debug, Clone, Copy, Default)]
pub struct ChatIntent<'a> {
    pub title: Option<&'a str>,
    pub model_profile: Option<&'a str>,
    /// 归属项目（id / 名字）；None = 按工作目录归属（ADR-0034）。
    pub project: Option<&'a str>,
    pub edit_seq: Option<i64>,
}

/// 双 Agent 聊天入口：① 用户消息双写；② 后台派发（Queue 模式）；
/// ③ 前台先回复（Steering）。②③并发推进，③ 至多等 [`REPLY_WAIT_SECS`]。
pub async fn chat_send(
    rt: &Arc<Runtime>,
    bot_id: Option<&str>,
    prompt: &str,
    intent: ChatIntent<'_>,
    offline: bool,
) -> Result<ChatSendOutcome> {
    chat_send_inner(rt, bot_id, prompt, intent, offline, None, true).await
}

/// A2UI stream variant: returns its persisted receipt immediately; clients read
/// actual LoopEvent::Delta frames from the resumable stream endpoint. The HTTP
/// handler sends the receipt to the host; the NSH command itself returns void and
/// the host reports chat.stream.started / chat.stream.start_failed events.
pub async fn chat_send_stream(
    rt: &Arc<Runtime>,
    bot_id: Option<&str>,
    prompt: &str,
    intent: ChatIntent<'_>,
    offline: bool,
    request_id: &str,
    stream_id: &str,
) -> Result<a2ui::ChatStreamStartReceipt> {
    chat_send_inner(
        rt,
        bot_id,
        prompt,
        intent,
        offline,
        Some((request_id, stream_id)),
        false,
    )
    .await?
    .stream_receipt
    .ok_or_else(|| Error::store("A2UI stream start did not create a receipt"))
}

async fn chat_send_inner(
    rt: &Arc<Runtime>,
    bot_id: Option<&str>,
    prompt: &str,
    intent: ChatIntent<'_>,
    offline: bool,
    stream_ids: Option<(&str, &str)>,
    wait_for_reply: bool,
) -> Result<ChatSendOutcome> {
    if prompt.trim().is_empty() {
        return Err(Error::store("prompt 不能为空"));
    }
    let bot = bot_id.unwrap_or("default").to_string();
    rt.chat.set_chat_model(&bot, intent.model_profile, offline);

    // ① 用户消息双写（Chat Agent 的上下文；壳按 seq 增量拉 assistant 行）。
    //    编辑重发 = 原地更新既有 user 行，取消该助理仍在跑的旧后台任务并
    //    清理该 seq 之后的旧回复/事件行，防止旧回复回流、重启复活或与新回合竞态。
    let user_seq = match intent.edit_seq {
        Some(seq) => {
            let hit = rt.store.update_chat_message_text(&bot, seq, prompt)?;
            if !hit {
                return Err(Error::store("要编辑的消息不存在或不属于该助理"));
            }
            if let Ok(tasks) = rt.store.list_tasks(Some(20)) {
                for t in tasks {
                    if matches!(
                        t.state,
                        TaskState::Queued | TaskState::Running | TaskState::WaitingApproval
                    ) && same_bot(&t.title, &bot)
                    {
                        let _ = rt.cancel_task(&t.id);
                    }
                }
            }
            rt.store.delete_chat_messages_after(&bot, seq)?;
            seq
        }
        None => rt
            .store
            .insert_chat_message(&bot, "user", prompt, None, now_ms())?,
    };

    // ② 双写后台：归类 → 续跑（忙则排队）/ 新建并开跑。通知泵接住每轮汇报。
    //    对话派发的任务必须带 `bot:` 标题前缀（终态产出回 feed 的持久绑定）；
    //    壳会带，这里给直调方兜底。
    let derived_title;
    let intent = match intent.title {
        Some(_) => intent,
        None => {
            derived_title = format!("bot:{}:{}", bot, prompt);
            ChatIntent {
                title: Some(&derived_title),
                ..intent
            }
        }
    };
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<ChatNotice>();
    let tx = Arc::new(tx);
    let (task, continued) =
        dispatch_chat(rt, prompt, bot_id, intent, offline, Some(Arc::clone(&tx))).await?;
    spawn_tick_watcher(rt, &bot, &task);

    // A2UI 流：帧由前台回合写（`chat_turn` 的处理器）；owner 绑派发到的真任务。
    let stream = if let Some((request_id, stream_id)) = stream_ids {
        let record = rt
            .store
            .a2ui_start_stream(user_seq, &task.id, stream_id, now_ms())?;
        let source_message_id = record.source_message_id();
        let receipt = a2ui::ChatStreamStartReceipt {
            request_id: request_id.to_string(),
            task_id: record.task_id,
            bot_id: record.bot_id,
            session_id: record.session_id,
            source_message_id,
            stream_id: record.stream_id,
            after_seq: 0,
            user_message_seq: Some(user_seq),
        };
        let context = stream_context_checked(&rt.store, &receipt)?;
        Some((receipt, context))
    } else {
        None
    };

    // 通知泵：后台每轮产出 / 终态 → event 行 + 汇报回合。chat_send 返回后继续活。
    let rt2 = Arc::clone(rt);
    let bot2 = bot.clone();
    tokio::spawn(async move {
        while let Some(notice) = rx.recv().await {
            if let Err(e) = handle_notice(&rt2, &bot2, notice).await {
                tracing::warn!(target: "pally::runtime", bot = %bot2, "后台通知处理失败：{e}");
            }
        }
    });

    // ③ 立刻先回复：Chat 回合（对前台永远 Steering：期间再来的用户消息会
    //    取消本回合重跑）。至多等 REPLY_WAIT_SECS，超时回复走 feed。
    let reply_after_seq = rt.store.latest_chat_seq().unwrap_or(user_seq);
    let trigger = ChatTrigger::User {
        task_id: Some(task.id.clone()),
        text: prompt.to_string(),
        seq: user_seq,
        a2ui_stream: stream.as_ref().map(|(_, context)| context.clone()),
    };
    let rt3 = Arc::clone(rt);
    let bot3 = bot.clone();
    let turn = tokio::spawn(async move {
        let _ = chat_turn(&rt3, &bot3, trigger).await;
    });
    if wait_for_reply {
        let _ = tokio::time::timeout(Duration::from_secs(REPLY_WAIT_SECS), turn).await;
    }

    let reply = if wait_for_reply {
        rt.store
            .chat_assistant_since(Some(&bot), reply_after_seq, 10)
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    Ok(ChatSendOutcome {
        reply,
        task,
        continued,
        stream_receipt: stream.map(|(receipt, _)| receipt),
        // 本轮 user 行 seq（内部用：IM 自动回复据此增量等 assistant 行）。
        user_seq,
    })
}

/// Start a follow-up Chat Agent turn directly on the already validated task.
/// Renderer input is user content only; any external operation still goes through
/// the existing task tools, policy checks, and approval path.
pub async fn a2ui_followup_stream(
    rt: &Arc<Runtime>,
    owner: &crate::store::a2ui::A2uiStreamRecord,
    prompt: &str,
    request_id: &str,
    stream_id: &str,
) -> Result<a2ui::ChatStreamStartReceipt> {
    if owner.task_id.is_empty()
        || owner.session_id != owner.task_id
        || owner.bot_id.is_empty()
        || prompt.trim().is_empty()
        || request_id.trim().is_empty()
        || stream_id.trim().is_empty()
    {
        return Err(Error::store("A2UI follow-up stream owner/input 无效"));
    }
    let user_seq = rt.store.insert_chat_message(
        &owner.bot_id,
        "user",
        prompt,
        Some(&owner.task_id),
        now_ms(),
    )?;
    let record = rt
        .store
        .a2ui_start_stream(user_seq, &owner.task_id, stream_id, now_ms())?;
    let source_message_id = record.source_message_id();
    let receipt = a2ui::ChatStreamStartReceipt {
        request_id: request_id.to_string(),
        task_id: record.task_id,
        bot_id: record.bot_id,
        session_id: record.session_id,
        source_message_id,
        stream_id: record.stream_id,
        after_seq: 0,
        user_message_seq: Some(user_seq),
    };
    let context = stream_context_checked(&rt.store, &receipt)?;
    let request = ChatTrigger::User {
        task_id: Some(owner.task_id.clone()),
        text: prompt.to_string(),
        seq: user_seq,
        a2ui_stream: Some(context),
    };
    let rt2 = Arc::clone(rt);
    let bot = owner.bot_id.clone();
    tokio::spawn(async move {
        let _ = chat_turn(&rt2, &bot, request).await;
    });
    Ok(receipt)
}

/// 聊天派发（`task.chat` 与 `chat.send` 共用）：归类 → 续跑 / 新建并开跑。
/// `notices`：双 Agent 模式的通知通道（None = 旧路径，行为与 `/v1/task/chat`
/// 原样一致）。壳不做业务判定（铁律 1），判定在这里。
pub async fn dispatch_chat(
    rt: &Arc<Runtime>,
    prompt: &str,
    bot_id: Option<&str>,
    intent: ChatIntent<'_>,
    offline: bool,
    notices: Option<Arc<ChatTx>>,
) -> Result<(Task, bool)> {
    let classified = rt.classify_message(bot_id, prompt).await?;
    let dual = notices.is_some();
    if let Some(task_id) = classified {
        if dual {
            rt.mark_dual(&task_id);
        }
        let message = prompt.to_string();
        let tid = task_id.clone();
        let rt2 = Arc::clone(rt);
        tokio::spawn(async move {
            let res = rt2
                .continue_task(&tid, &message, offline, notices.clone())
                .await;
            if let Err(e) = &res {
                tracing::warn!(target: "pally::runtime", task = %tid, "任务续跑失败：{e}");
            }
            if let Some(tx) = notices {
                report_terminal(&rt2, &tid, res.as_ref().ok(), &tx).await;
            }
            // 仅当任务无活跃轮次且已到终态时清理内存状态（排队返回时仍在跑，不可误清）。
            if !rt2.has_active_run(&tid)
                && rt2
                    .store
                    .get_task(&tid)
                    .ok()
                    .flatten()
                    .map_or(true, |t| t.state.is_terminal())
            {
                rt2.chat.forget_task(&tid);
                rt2.unmark_dual(&tid);
            }
        });
        let task = rt
            .store
            .get_task(&task_id)?
            .ok_or_else(|| Error::store("任务不存在"))?;
        return Ok((task, true));
    }
    let task = rt.create_task_in(prompt, intent.title, intent.model_profile, intent.project)?;
    let tid = task.id.clone();
    if dual {
        rt.mark_dual(&tid);
    }
    let observer = rt.loop_observer(&tid);
    let rt2 = Arc::clone(rt);
    tokio::spawn(async move {
        let res = rt2.run_task(&tid, offline, observer, notices.clone()).await;
        if let Err(e) = &res {
            tracing::warn!(target: "pally::runtime", task = %tid, "后台任务失败：{e}");
        }
        if let Some(tx) = notices {
            report_terminal(&rt2, &tid, res.as_ref().ok(), &tx).await;
        }
        // 终态后清理任务级内存状态（停在 WaitingApproval 时保留 dual 标记供审批后续跑）。
        if rt2
            .store
            .get_task(&tid)
            .ok()
            .flatten()
            .map_or(true, |t| t.state.is_terminal())
        {
            rt2.chat.forget_task(&tid);
            rt2.unmark_dual(&tid);
        }
    });
    Ok((task, false))
}

/// 终态汇报：只报「非成功终态」。成功轮次已由 set_result 挂点按轮回报过；
/// 停在审批闸门 / 仍在排队 / 被中断的不动（审批卡与人工恢复走既有通道）。
async fn report_terminal(rt: &Arc<Runtime>, task_id: &str, final_task: Option<&Task>, tx: &ChatTx) {
    let state = final_task
        .map(|t| t.state)
        .or_else(|| rt.store.get_task(task_id).ok().flatten().map(|t| t.state));
    let Some(state) = state else {
        return;
    };
    if matches!(
        state,
        TaskState::Succeeded
            | TaskState::WaitingApproval
            | TaskState::Queued
            | TaskState::Running
            | TaskState::Interrupted
    ) {
        return;
    }
    let error = rt
        .store
        .get_task(task_id)
        .ok()
        .flatten()
        .and_then(|t| t.last_error);
    let _ = tx.send(ChatNotice::Terminal {
        task_id: task_id.to_string(),
        state: state.as_str().to_string(),
        error,
    });
}

/// 后台通知 → event 行 + 汇报回合。
async fn handle_notice(rt: &Arc<Runtime>, bot: &str, notice: ChatNotice) -> Result<()> {
    match notice {
        ChatNotice::Round { task_id, body } => {
            let body = crate::engine::strip_thinking(&body);
            if body.is_empty() || body == NO_REPORT {
                return Ok(());
            }
            let text = format!("[后台汇报 task={task_id}]\n{body}");
            let seq =
                rt.store
                    .insert_chat_message(bot, "event", &text, Some(&task_id), now_ms())?;
            report_with_fallback(
                rt,
                bot,
                ChatTrigger::Report {
                    task_id,
                    body,
                    event_seq: seq,
                },
            )
            .await
        }
        ChatNotice::Terminal {
            task_id,
            state,
            error,
        } => {
            // Terminal detail 落对话 feed 沿用原「后台失败」行口径：截断 200
            // （last_error 可能带 provider 细节，细节只进脱敏日志）。
            let detail = error.unwrap_or_else(|| format!("任务以 {state} 结束"));
            let detail = crate::util::truncate(&detail, 200);
            let text = format!("[后台结束 task={task_id} state={state}]\n{detail}");
            let seq =
                rt.store
                    .insert_chat_message(bot, "event", &text, Some(&task_id), now_ms())?;
            // 主动取消（停止按钮 / 编辑重发 / agent_cancel）只记 event 上下文，
            // 不再触发冗余的汇报回合，避免用户刚停止又弹一条「已取消」气泡。
            if state == "cancelled" {
                return Ok(());
            }
            report_with_fallback(
                rt,
                bot,
                ChatTrigger::Report {
                    task_id,
                    body: detail,
                    event_seq: seq,
                },
            )
            .await
        }
    }
}

/// 进度跟进：任务仍在跑且事件有新增才触发 Chat 回合；间隔 ×2 退避，最多
/// [`TICK_MAX`] 次。`[chat].tick_secs = 0` 关闭。
fn spawn_tick_watcher(rt: &Arc<Runtime>, bot: &str, task: &Task) {
    let base = rt.config.chat.tick_secs;
    if base == 0 {
        return;
    }
    if !matches!(task.state, TaskState::Queued | TaskState::Running) {
        return;
    }
    let rt2 = Arc::clone(rt);
    let bot2 = bot.to_string();
    let tid = task.id.clone();
    let gen = rt.chat.bump_tick_generation(&tid);
    tokio::spawn(async move {
        tick_loop(&rt2, &bot2, &tid, gen, base).await;
        // 无论哪条路径收摊都要清表项（接班者已改写代数时不动）。
        rt2.chat.clear_tick_generation(&tid, gen);
    });
}

/// 进度跟进循环本体。
///
/// 任务不在跑（或已被人工处理）就收摊；有更新的 watcher 接班也收摊。
async fn tick_loop(rt: &Arc<Runtime>, bot: &str, tid: &str, gen: usize, base: u64) {
    let mut seen = rt.store.event_count(tid).unwrap_or(0);
    let mut wait = base;
    for _ in 0..TICK_MAX {
        tokio::time::sleep(Duration::from_secs(wait)).await;
        if rt.chat.tick_generation(tid) != gen {
            return;
        }
        match rt.store.get_task(tid) {
            Ok(Some(t)) if matches!(t.state, TaskState::Queued | TaskState::Running) => {}
            _ => return,
        }
        let now_count = rt.store.event_count(tid).unwrap_or(0);
        if now_count > seen {
            seen = now_count;
            let _ = chat_turn(
                rt,
                bot,
                ChatTrigger::Tick {
                    task_id: tid.to_string(),
                },
            )
            .await;
        }
        wait = (wait * 2).min(600);
    }
}

// ---------------------------------------------------------------------------
// 前台回合：chat_turn
// ---------------------------------------------------------------------------

/// 跑一轮前台 Chat Agent：串行锁 + 上下文（历史 + 后台状态摘要）+ 短回合。
/// assistant 消息**落定即写** `chat_messages`（运行的 TurnFinished 先于工具执行，
/// 「先回复用户，再动工具」由此成立）。User 回合失败（取消除外）落一条固定
/// 文案的 feed 结果行；Report 回合失败由 `report_with_fallback` 原文直达。
async fn chat_turn(rt: &Arc<Runtime>, bot: &str, trigger: ChatTrigger) -> Result<()> {
    let user_turn = matches!(trigger, ChatTrigger::User { .. });
    let signal = match &trigger {
        ChatTrigger::User { .. } => rt.chat.replace_turn_token(bot),
        _ => rt.chat.current_turn_token(bot),
    };
    let emitted_assistant = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let out = chat_turn_inner(
        rt,
        bot,
        trigger,
        signal.clone(),
        Arc::clone(&emitted_assistant),
    )
    .await;
    if let Err(error) = &out {
        // 取消（更新的用户消息接管）或本轮已正常落过 assistant 回复时，不再补错误行。
        if user_turn
            && !signal.is_cancelled()
            && !emitted_assistant.load(std::sync::atomic::Ordering::Relaxed)
        {
            // 固定文案直接落 assistant 行：`chat.send` 的 8s 等待窗与
            // `chat.messages` 增量拉取走同一条路径，失败当场可见。细节只进
            // 脱敏日志，不把正文 / 密钥 / 工具原始错误写进对话。
            tracing::warn!(target: "pally::runtime", bot, "Chat 回合失败：{error}");
            let _ =
                rt.store
                    .insert_chat_message(bot, "assistant", TURN_FAILURE_FEED, None, now_ms());
        }
    }
    out
}

/// 流式记录必须写终态：记录已建、处理器还没收尾时的任何早退（被更新的用户
/// 消息取消、上下文校验失败、回合并行 panic）都要补一帧 `error`。否则消费端
/// （SSE unfold 只认记录 `status != 'open'`）会一直每 250ms 查库，永不结束。
struct A2uiStreamGuard {
    store: Store,
    context: a2ui::ChatStreamContext,
    armed: bool,
}

impl A2uiStreamGuard {
    fn new(store: Store, context: a2ui::ChatStreamContext) -> Self {
        Self {
            store,
            context,
            armed: true,
        }
    }

    /// 处理器已经写好终态帧，无需兜底。
    fn disarm(&mut self) {
        self.armed = false;
    }
}

impl Drop for A2uiStreamGuard {
    fn drop(&mut self) {
        if !self.armed {
            return;
        }
        let error = a2ui::A2uiProtocolError::retryable(
            "CHAT_TURN_CANCELLED",
            "A2UI Chat Agent turn ended before the stream completed",
        );
        match a2ui::stream::A2uiStreamWriter::new(self.store.clone(), self.context.clone()) {
            Ok(writer) => {
                let _ = writer.error(error);
            }
            // 连 owner 校验都过不了：至少把记录置终态，别让消费端无限轮询。
            Err(_) => {
                let _ = self
                    .store
                    .a2ui_abort_stream(&self.context.stream_id, now_ms());
            }
        }
    }
}

/// 建流上下文并校验；失败时把刚建的流标成终态——回执还没交给客户端，
/// 不会有人替它收尾。
fn stream_context_checked(
    store: &Store,
    receipt: &a2ui::ChatStreamStartReceipt,
) -> Result<a2ui::ChatStreamContext> {
    let checked: Result<a2ui::ChatStreamContext> = (|| {
        receipt
            .validate_identity()
            .map_err(|error| Error::store(error.message))?;
        let context = a2ui::ChatStreamContext::from(receipt);
        context
            .validate_identity()
            .map_err(|error| Error::store(error.message))?;
        Ok(context)
    })();
    if checked.is_err() {
        let _ = store.a2ui_abort_stream(&receipt.stream_id, now_ms());
    }
    checked
}

async fn chat_turn_inner(
    rt: &Arc<Runtime>,
    bot: &str,
    trigger: ChatTrigger,
    signal: CancellationToken,
    emitted_assistant: Arc<std::sync::atomic::AtomicBool>,
) -> Result<()> {
    let lock = rt.chat.turn_lock(bot);
    let _guard = lock.lock().await;
    // 流式上下文要先取：紧接着的「已被更新的用户消息取消」也是这条流的终态
    // 来源之一，不能等取消判断之后才拿（那样记录会永远停在 open）。
    let stream_context = match &trigger {
        ChatTrigger::User { a2ui_stream, .. } => a2ui_stream.clone(),
        _ => None,
    };
    let mut stream_guard = stream_context
        .as_ref()
        .map(|context| A2uiStreamGuard::new(rt.store.clone(), context.clone()));
    if signal.is_cancelled() {
        return Ok(());
    }

    // 汇报回合的确定性去重：若后台回报正文与本轮前台刚发给用户的回复完全一致
    // （如简单短答或离线模式），直接跳过，避免重复回复两次。
    if let ChatTrigger::Report { body, .. } = &trigger {
        if is_duplicate_recent_assistant(&rt.store, bot, body) {
            return Ok(());
        }
    }

    let (focus_task, history_filter) = match &trigger {
        ChatTrigger::User { task_id, seq, .. } => (task_id.clone(), HistoryFilter::UpTo(*seq)),
        ChatTrigger::Report {
            task_id, event_seq, ..
        } => (Some(task_id.clone()), HistoryFilter::ExcludeSeq(*event_seq)),
        ChatTrigger::Tick { task_id } => (Some(task_id.clone()), HistoryFilter::All),
    };
    if let Some(context) = stream_context.as_ref() {
        context
            .validate_identity()
            .map_err(|error| Error::store(error.message))?;
    }

    // 焦点任务活着才给 steer；存在任一进行中或待审批任务时都挂 agent_cancel，
    // 方便用户在审批卡弹出后直接纠偏并让前台关闭旧审批卡换方向。
    let focus_alive = match &focus_task {
        Some(tid) => matches!(
            rt.store.get_task(tid).ok().flatten().map(|t| t.state),
            Some(TaskState::Queued) | Some(TaskState::Running)
        ),
        None => false,
    };
    let waiting_tasks: Vec<Task> = rt
        .store
        .list_tasks(Some(20))
        .unwrap_or_default()
        .into_iter()
        .filter(|t| t.state == TaskState::WaitingApproval && same_bot(&t.title, bot))
        .collect();
    let default_cancel_task = if !focus_alive {
        waiting_tasks
            .first()
            .map(|t| t.id.clone())
            .or_else(|| focus_task.clone())
    } else {
        focus_task
            .clone()
            .or_else(|| waiting_tasks.first().map(|t| t.id.clone()))
    };
    let admission_task = focus_task
        .clone()
        .or_else(|| waiting_tasks.first().map(|t| t.id.clone()));

    let message = match &trigger {
        ChatTrigger::User { text, .. } => text.clone(),
        ChatTrigger::Report { task_id, body, .. } => {
            format!("[后台汇报 task={task_id}]\n{body}")
        }
        ChatTrigger::Tick { task_id } => format!(
            "[进度检查 task={task_id}] 仅在「后台状态」出现具体的新工具产出、关键阶段变化或阻塞时才简短同步一句；\
             若无实质新进展，必须只回复：{SILENT}（不要发送「还在盯着 / 有动静同步」等安抚套话）"
        ),
    };

    let current_user_task = match &trigger {
        ChatTrigger::User { task_id, .. } => task_id.as_deref(),
        _ => None,
    };
    let history = build_history(rt, bot, history_filter)?;
    let mut system = build_system(
        rt,
        bot,
        &focus_task,
        current_user_task,
        &waiting_tasks,
        &message,
    );
    if stream_context.is_some() {
        system.push_str(A2UI_STREAM_RULES);
    }

    // 模型：[chat].model_profile → 助理钉扎 profile → 全局默认；离线走 faux。
    // 显式 profile 解析失败（档案被删 / Key 缺失）回落全局默认——前台对话
    // 尽量不因档位问题哑火；真没 Key 才让回合失败（Report 有原文直达兜底）。
    let offline = rt.chat.chat_offline(bot);
    let profile = rt
        .chat
        .chat_model_profile(&rt.config.chat.model_profile, bot);
    let mut spec = ModelSpec::new(&message);
    let resolved = {
        let source = match rt.model_source_for(profile.as_deref()) {
            Ok(s) => s,
            Err(e) if profile.is_some() => {
                tracing::warn!(target: "pally::runtime", bot, "Chat 模型 profile 解析失败，回落全局默认：{e}");
                rt.model_source_for(None).map_err(|_| e)?
            }
            Err(e) => return Err(e),
        };
        let (sel, key_store) = source;
        spec.provider = sel.provider;
        spec.id = sel.id;
        spec.base_url = sel.base_url;
        spec.context_window = sel.context_window;
        if offline {
            spec.provider = "faux".into();
            spec.id = "faux".into();
            model::resolve(&spec, &rt.secrets)?
        } else {
            model::resolve(&spec, &key_store)?
        }
    };

    // 该次回合所用模型的真实上下文窗口：用量记账与点阵口径都按它算。
    let usage_window = crate::engine::context_window_of(&resolved.model);

    // 焦点任务活着才挂 agent_steer；存在活着或待审批任务时挂 agent_cancel
    // （任务级注册，同 soul_note）：经 hook 准入 + bridge 记账（ADR-0047）。
    let mut tools: Vec<Arc<dyn crate::engine::ToolRunner>> = Vec::new();
    if focus_alive {
        if let Some(tid) = &focus_task {
            tools.push(Arc::new(crate::tools::chat_control::AgentSteerTool::new(
                &rt.chat, tid,
            )));
        }
    }
    if focus_alive || !waiting_tasks.is_empty() {
        if let Some(tid) = &default_cancel_task {
            tools.push(Arc::new(crate::tools::chat_control::AgentCancelTool::new(
                &rt.chat, bot, tid,
            )));
        }
    }

    // observer：assistant 落定即写对话 feed（静默 / 取消不写）；用量照常落库
    // （焦点任务的用量记在任务上，无焦点任务的记在 `chat:<bot>` 伪 id 下）。
    let store = rt.store.clone();
    let bot2 = bot.to_string();
    let usage_task = focus_task.clone().unwrap_or_else(|| format!("chat:{bot}"));
    let cancel_flag = signal.clone();
    // Report 回合携带的汇报原文：observer 与 final 块展开 {{report}} 时优先用它。
    let report_body = match &trigger {
        ChatTrigger::Report { body, .. } => Some(body.clone()),
        _ => None,
    };
    let a2ui_processor = if let Some(context) = stream_context.as_ref() {
        match a2ui::stream::A2uiStreamProcessor::new(rt.store.clone(), context.clone()) {
            Ok(processor) => Some(Arc::new(std::sync::Mutex::new(processor))),
            Err(error) => {
                if let Ok(writer) =
                    a2ui::stream::A2uiStreamWriter::new(rt.store.clone(), context.clone())
                {
                    let _ = writer.error(error.clone());
                }
                return Err(Error::agent(error.message));
            }
        }
    } else {
        None
    };
    let final_messages = Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
    let processor_observer = a2ui_processor.clone();
    let messages_observer = Arc::clone(&final_messages);
    let tool_started = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let tool_started_observer = Arc::clone(&tool_started);
    let emitted_observer = Arc::clone(&emitted_assistant);
    let report_body_observer = report_body.clone();
    let observer: Arc<dyn Fn(LoopEvent) + Send + Sync> = Arc::new(move |ev: LoopEvent| match ev {
        LoopEvent::Delta { text } => {
            if let Some(processor) = processor_observer.as_ref() {
                if let Ok(mut processor) = processor.lock() {
                    if let Err(error) = processor.feed_delta(&text) {
                        let _ = processor.fail(error);
                    }
                }
            }
        }
        LoopEvent::ToolStarted { .. } => {
            tool_started_observer.store(true, std::sync::atomic::Ordering::Relaxed);
        }
        LoopEvent::Message { role, text } if role == "assistant" => {
            if cancel_flag.is_cancelled() {
                return;
            }
            let cleaned = crate::engine::strip_thinking(&text);
            if is_silent_reply(&cleaned) {
                return;
            }
            if processor_observer.is_some() {
                if let Ok(mut messages) = messages_observer.lock() {
                    messages.push(cleaned);
                }
                return;
            }
            // 「先回复用户，再动工具」：非流式回合若已发过回复又调用了控制工具，
            // 工具结束后模型产生的收尾复述不再重复落第二条气泡。
            if emitted_observer.load(std::sync::atomic::Ordering::Relaxed)
                && tool_started_observer.load(std::sync::atomic::Ordering::Relaxed)
            {
                return;
            }
            let text = expand_report(&store, &bot2, &cleaned, report_body_observer.as_deref());
            if report_body_observer.is_some() && is_duplicate_recent_assistant(&store, &bot2, &text)
            {
                return;
            }
            if store
                .insert_chat_message(&bot2, "assistant", &text, None, now_ms())
                .is_ok()
            {
                emitted_observer.store(true, std::sync::atomic::Ordering::Relaxed);
            }
        }
        LoopEvent::Usage {
            provider,
            model,
            input,
            output,
            cache_read,
            cache_write,
            total,
            cost_usd,
        } => {
            let _ = store.record_usage(
                &usage_task,
                &provider,
                &model,
                input,
                output,
                cache_read,
                cache_write,
                total,
                cost_usd,
                usage_window,
                now_ms(),
            );
        }
        _ => {}
    });

    let signal_check = signal.clone();
    let config = ContinueConfig {
        model: spec,
        model_id: resolved.model,
        provider: resolved.provider,
        system_prompt: system,
        tools: tools.clone(),
        history,
        message,
        observer,
        signal,
        steer: None,
        // 前台回合的控制工具（agent_steer / agent_cancel）审计落在目标任务上
        // （ADR-0047：判定在 octet 准入钩子，记账经同一 Executor）。
        // 前台短回合绝不挂 delegation / ask_hub / kit 重工具，防止持 turn_lock 阻塞卡死。
        admission: admission_task
            .as_ref()
            .map(|tid| crate::engine::RunAdmission {
                task_id: tid.clone(),
                executor: Arc::clone(&rt.executor),
            }),
        delegation_dir: None,
        ask_hub: None,
        include_kit: false,
        work_dir: focus_task
            .as_deref()
            .and_then(|tid| rt.store.get_task(tid).ok().flatten())
            .map(|t| rt.effective_work_dir(&t))
            .unwrap_or_else(|| rt.effective_work_dir_for_bot(bot)),
        session_path: None,
    };
    let out = crate::engine::run_continue(config).await;
    if let Some(processor) = a2ui_processor.as_ref() {
        if let Ok(mut processor) = processor.lock() {
            if out.is_ok() {
                let final_message = final_messages
                    .lock()
                    .map(|messages| messages.join("\n"))
                    .unwrap_or_default();
                let cleaned = crate::engine::strip_thinking(&final_message);
                let final_message = if is_silent_reply(&cleaned) {
                    String::new()
                } else {
                    cleaned
                };
                // {{report}} 展开要在 relay 判定**之前**：汇报原文里的卡片围栏
                // 算「已有围栏」，否则纯转述回合会补出重复卡片。
                let final_message = expand_report(
                    &rt.store.clone(),
                    bot,
                    &final_message,
                    report_body.as_deref(),
                );
                // 纯转述回合（本轮没调工具）里，模型改写丢掉了后台产出的卡片围栏：
                // 确定性补回，保证对话里也能看到与任务详情一致的卡片。
                let relay = if !tool_started.load(std::sync::atomic::Ordering::Relaxed)
                    && !has_card_fence(&final_message)
                {
                    match &trigger {
                        ChatTrigger::User { seq, .. } => relay_card_fences(rt, bot, *seq),
                        _ => Vec::new(),
                    }
                } else {
                    Vec::new()
                };
                let mut complete_text = final_message.clone();
                if !relay.is_empty() {
                    let tail = format!("\n\n{}", relay.join("\n\n"));
                    if let Err(error) = processor.inject_relay_text(&tail) {
                        let _ = processor.fail(error);
                        return Ok(());
                    }
                    complete_text.push_str(&tail);
                }
                if let Err(error) = processor.complete_with(&complete_text, |text| text.to_string())
                {
                    let _ = processor.fail(error);
                }
            } else {
                let _ = processor.fail(a2ui::A2uiProtocolError::retryable(
                    "CHAT_TURN_FAILED",
                    "A2UI Chat Agent turn failed before the stream completed",
                ));
            }
        }
    }
    // 处理器已经把终态帧写进去才解除兜底；写失败（或锁中毒）时留给 guard 补。
    if let Some(guard) = stream_guard.as_mut() {
        let terminal = rt
            .store
            .a2ui_stream_record(&guard.context.stream_id)
            .map(|record| record.terminal())
            .unwrap_or(false);
        if terminal {
            guard.disarm();
        }
    }
    // 被新用户消息主动取消时视为静默退出（Ok），避免 Report 回合误触发
    // `fallback_report` 把原始后台输出直接灌进对话。
    if out.is_err() && signal_check.is_cancelled() {
        return Ok(());
    }
    // 回合失败不打断主流程：User 回合失败已落固定文案 feed 行（取消除外）；
    // Report 回合失败由 `report_with_fallback` 原文直达兜底。
    out.map(|_| ())
}

/// Chat 回合失败的确定性回落：把汇报原文直接写给用户（不经模型）。
/// 只在 Report 回合失败时调用——前台对话失败不产生替身文本。
/// 判定前台回复是否为静默哨兵（空串或 `[静默]`，剥离思考标签后再判）。
fn is_silent_reply(text: &str) -> bool {
    let t = text.trim();
    t.is_empty() || t == SILENT
}

fn fallback_report(rt: &Arc<Runtime>, bot: &str, body: &str, task_id: &str) {
    let body = crate::engine::strip_thinking(body);
    if body.is_empty() || body == NO_REPORT {
        return;
    }
    if is_duplicate_recent_assistant(&rt.store, bot, &body) {
        return;
    }
    let _ = rt
        .store
        .insert_chat_message(bot, "assistant", &body, Some(task_id), now_ms());
}

/// 检查待落库的回复是否与本轮用户消息之后已发出的某条 assistant 回复完全一致，
/// 防止双 Agent 汇报回合或回落路径对同一轮输出重复回复。
fn is_duplicate_recent_assistant(store: &Store, bot: &str, candidate: &str) -> bool {
    let trimmed = candidate.trim();
    if trimmed.is_empty() {
        return false;
    }
    let Ok(rows) = store.recent_chat_messages(bot, 10) else {
        return false;
    };
    for row in rows.into_iter().rev() {
        if row.role == "user" {
            break;
        }
        if row.role == "assistant" && row.text.trim() == trimmed {
            return true;
        }
    }
    false
}

/// `{{report}}` 展开：Report 回合优先用**触发本回合的那条汇报原文**
/// （`preferred`）——查库口径（其后无 assistant 行才算未转达）会被无关的
/// 用户回合回复污染：用户消息插进 Report 回合的排队窗口时，汇报会被误判
/// 已转达、展开成占位文案。User / Tick 回合没有触发汇报，回查最新一条
/// 未转达的 event 行；找不到就替换成一句说明——绝不把占位符漏给用户。
fn expand_report(store: &Store, bot: &str, text: &str, preferred: Option<&str>) -> String {
    if !text.contains(REPORT_MARK) {
        return text.to_string();
    }
    let body = preferred
        .map(str::trim)
        .filter(|b| !b.is_empty() && *b != NO_REPORT)
        .map(str::to_string)
        .or_else(|| {
            store
                .chat_event_undelivered(bot)
                .ok()
                .flatten()
                .and_then(|m| event_body(&m.text))
        });
    match body {
        Some(b) => text.replace(REPORT_MARK, &b),
        None => text.replace(REPORT_MARK, "（后台汇报内容缺失，请看任务详情）"),
    }
}

/// event 行文本的正文部分（首行是 `[后台… task=…]` 头）。
fn event_body(text: &str) -> Option<String> {
    text.split_once('\n').map(|(_, b)| b.trim().to_string())
}

// 供 handle_notice 的回落路径使用（Report 回合失败 → 原文直达）。
async fn report_with_fallback(rt: &Arc<Runtime>, bot: &str, trigger: ChatTrigger) -> Result<()> {
    let (task_id, body) = match &trigger {
        ChatTrigger::Report { task_id, body, .. } => (task_id.clone(), body.clone()),
        _ => return chat_turn(rt, bot, trigger).await,
    };
    if chat_turn(rt, bot, trigger).await.is_err() {
        fallback_report(rt, bot, &body, &task_id);
    }
    Ok(())
}

/// 卡片围栏的语言标记（与 `shared/ui/src/card-directive.ts` 的 LANGS 同口径）。
const CARD_FENCE_LANGS: &[&str] = &[
    "weather",
    "map",
    "stock",
    "event",
    "calendar",
    "boarding",
    "receipt",
    "mail",
    "heart",
    "focus",
    "parcel",
    "cart",
    "todo",
    "countdown",
    "translate",
    "recipe",
    "music",
    "fx",
    "word",
    "compare",
    "trip",
    "palette",
    "timeline",
    "habit",
    "snippet",
    "meeting",
    "split",
    "chart",
    "expense",
    "goal",
    "convert",
    "links",
    "loan",
    "bmi",
    "shortcut",
    "gitdiff",
    "decision",
    "worldclock",
    "password",
    "cron",
    "quote",
    "month",
    "budget",
    "pick",
    "quiz",
    "workout",
    "scorecard",
    "qrcode",
    "savings",
    "regex",
    "textstats",
    "sleep",
    "sun",
    "tdee",
    "element",
    "epoch",
    "aqi",
    "base64",
    "unitprice",
    "burn",
    "pace",
    "datediff",
    "fuel",
    "percent",
    "radix",
    "caffeine",
    "age",
    "salary",
    "water",
    "download",
    "grade",
    "ratio",
    "calc",
    "discount",
    "playback",
    "eta",
    "distance",
    "numcn",
    "installment",
    "pregnancy",
    "idcard",
    "weeknum",
    "tip",
    "vat",
    "target",
    "steps",
    "inflate",
    "hourly",
    "overtime",
    "paint",
    "deficit",
    "power",
    "parking",
    "tile",
    "bodyfat",
    "subscription",
    "contrast",
    "onerepmax",
    "macros",
    "subnet",
    "roi",
    "doc",
    "notion",
    "mermaid",
];

/// 从一段文本里抽出所有卡片围栏（含 ```lang … ``` 整块）。只认上面的白名单，
/// ` ```a2ui ` 等不在此列——避免把协议围栏当交付卡片补进对话。
fn extract_card_fences(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = text;
    while let Some(rel) = rest.find("```") {
        let block = &rest[rel..];
        let after = &block[3..];
        let after = after.trim_start_matches([' ', '\t']);
        let Some(lang_end) = after.find(['\n', '\r']) else {
            break;
        };
        let lang = &after[..lang_end];
        if !CARD_FENCE_LANGS.contains(&lang) {
            rest = &block[3..];
            continue;
        }
        let Some(nl) = after.find('\n') else { break };
        let body_start = nl + 1;
        let Some(close_rel) = after[body_start..].find("```") else {
            break;
        };
        let close_at = body_start + close_rel;
        let fence = format!("```{lang}\n{}```", &after[body_start..close_at]);
        out.push(fence);
        rest = &after[close_at + 3..];
    }
    out
}

/// 文本里是否已有任意卡片围栏（避免重复补卡）。
fn has_card_fence(text: &str) -> bool {
    CARD_FENCE_LANGS
        .iter()
        .any(|lang| text.contains(&format!("```{lang}")))
}

/// 找到触发本轮之前、紧邻本轮的后台产出（`role='event'`）里的卡片围栏。
///
/// 只在「event 是本轮之前的最后一条消息」时补——即后台刚产出、用户紧接着追问，
/// 中间没有别的 assistant/user 回合。这样「追问刚完成的产出」命中，而隔了几轮
/// 闲聊再补旧卡不会命中（误补会反复冒出上一张卡）。模型改写转述丢围栏时用它
/// 确定性补回。
fn relay_card_fences(rt: &Arc<Runtime>, bot: &str, before_seq: i64) -> Vec<String> {
    let rows = rt
        .store
        .recent_chat_messages(bot, CHAT_HISTORY_ROWS)
        .unwrap_or_default();
    // 取本轮之前最后一条消息；只有它正好是 event 才补。
    let last = rows.into_iter().rev().find(|m| m.seq < before_seq);
    match last {
        Some(m) if m.role == "event" => extract_card_fences(&m.text),
        _ => Vec::new(),
    }
}

#[derive(Debug, Clone, Copy)]
enum HistoryFilter {
    /// 排除 `seq >= u`（User 回合：编辑重发时排除其后旧回复，且本轮 user 行作为 `message` 单独喂）。
    UpTo(i64),
    /// 仅排除 `seq == target`（Report 回合：只排除触发本轮的 event 行本身，保留等锁期间前台刚落库的 assistant 回复）。
    ExcludeSeq(i64),
    /// 全部保留（Tick 回合）。
    All,
}

/// Chat Agent 的上下文历史：最近 [`CHAT_HISTORY_ROWS`] 行（升序）。
/// event 行以 user 形态回喂（带 `[后台…]` 头，模型能分清谁在说话）。
fn build_history(
    rt: &Arc<Runtime>,
    bot: &str,
    filter: HistoryFilter,
) -> Result<Vec<(String, String)>> {
    let rows = rt.store.recent_chat_messages(bot, CHAT_HISTORY_ROWS)?;
    Ok(build_history_from_rows(rows, filter))
}

fn build_history_from_rows(rows: Vec<ChatMessage>, filter: HistoryFilter) -> Vec<(String, String)> {
    let mut out = Vec::new();
    for m in rows {
        match filter {
            HistoryFilter::UpTo(u) if m.seq >= u => continue,
            HistoryFilter::ExcludeSeq(seq) if m.seq == seq => continue,
            _ => {}
        }
        let role = match m.role.as_str() {
            "assistant" => "assistant",
            "event" => "event",
            _ => "user",
        };
        out.push((role.to_string(), m.text));
    }
    out
}

/// 系统提示词：前台规则 + Soul（按 bot 归属，与后台任务同口径）+ 后台状态摘要 + 当前工作目录。
fn build_system(
    rt: &Arc<Runtime>,
    bot: &str,
    focus_task: &Option<String>,
    current_user_task: Option<&str>,
    waiting_tasks: &[Task],
    query: &str,
) -> String {
    let mut sp = String::from(CHAT_RULES);
    if let Ok(Some(soul)) = rt.store.soul_get(bot) {
        if !soul.trim().is_empty() {
            sp.push_str(&format!(
                "\n\n## 你的 Soul（人格底稿；与我对话时保持一致）\n\n{soul}"
            ));
        }
    }
    let work_dir = rt.effective_work_dir_for_bot(bot);
    sp.push_str(&format!(
        "\n\n## 当前工作目录\n\n{}\n（若用户要查看其它本机项目目录，可提醒对方点输入框左侧「+ → 选择项目文件夹」或顶栏灵动岛 / 设置 → 助理切换工作目录。）",
        work_dir.display()
    ));
    sp.push_str(&format!(
        "\n\n## 后台状态（实时摘要，供判断与转述）\n\n{}",
        background_digest(rt, bot, current_user_task)
    ));
    if let Some(tid) = focus_task {
        sp.push_str(&format!(
            "\n\n当前焦点后台任务：{tid}（agent_steer 作用于它；agent_cancel 缺省或指定 task_id 均可取消）"
        ));
    }
    if !waiting_tasks.is_empty() {
        let ids: Vec<&str> = waiting_tasks.iter().map(|t| t.id.as_str()).collect();
        sp.push_str(&format!(
            "\n\n当前有待确认（waiting_approval）的后台任务：{}\n\
             若用户指出刚才的做法不对、拒绝确认、要求停止或改用别的方案，先简短回应用户，再调用 \
             agent_cancel（传对应的 task_id）取消旧任务并关闭界面上的审批卡片（绝不要替用户批准）。",
            ids.join("、")
        ));
    }
    // 本机梗库按当前消息自动检索：前台直接接梗，不必等后台查词。
    sp.push_str(&crate::meme::inject_prompt(&rt.config.data_dir, query));
    sp
}

/// 后台状态摘要：该 bot 的活跃任务 + 最近事件（工具步骤 / 消息预览 =
/// 后台「思维链」的可读投影）+ 排队中的用户消息。没有活跃任务也要说明。
///
/// `current_user_task`：刚由本条用户消息新建/派发的任务；若它尚处于 `Queued` 且
/// 没有任何执行事件，说明它只是本轮消息的默认双写任务而非已在跑的重任务，
/// 不当作「后台进行中的任务」展示，避免前台每次都下意识回复「后台我先盯着」。
fn background_digest(rt: &Arc<Runtime>, bot: &str, current_user_task: Option<&str>) -> String {
    let active: Vec<Task> = rt
        .store
        .list_tasks(Some(20))
        .unwrap_or_default()
        .into_iter()
        .filter(|t| {
            matches!(
                t.state,
                TaskState::Queued | TaskState::Running | TaskState::WaitingApproval
            )
        })
        .filter(|t| same_bot(&t.title, bot))
        .filter(|t| {
            if current_user_task == Some(t.id.as_str()) && t.state == TaskState::Queued {
                rt.store.event_count(&t.id).unwrap_or(0) > 0
            } else {
                true
            }
        })
        .collect();
    if active.is_empty() {
        return "后台当前没有正在执行工具的任务。".to_string();
    }
    let mut s = String::from("后台进行中的任务：\n");
    for t in active {
        s.push_str(&format!(
            "- [{}] {}（状态 {}）\n",
            t.id,
            crate::util::truncate(&t.title, 60),
            t.state.as_str()
        ));
        if t.state == TaskState::WaitingApproval {
            if let Ok(pending) = rt.approvals.pending(&t.id) {
                for ap in pending {
                    s.push_str(&format!(
                        "    · 待用户确认：{} · {}（风险 {}）\n",
                        ap.action,
                        crate::util::truncate(&ap.resource, 100),
                        ap.risk.as_str()
                    ));
                }
            }
        }
        // 最近 6 条事件 = 后台在干什么的最小可读投影。
        if let Ok(evs) = rt.store.events(&t.id, None, Some(6)) {
            for e in evs {
                s.push_str(&format!(
                    "    · {}\n",
                    crate::util::truncate(&e.kind.to_string(), 120)
                ));
            }
        }
        let q = rt.chat.queued_len(&t.id);
        if q > 0 {
            s.push_str(&format!(
                "    另有 {q} 条用户消息在排队（agent_steer 可立刻注入）\n"
            ));
        }
    }
    s
}

/// 任务标题是否属于该 bot（`bot:<id>:` 前缀；bot=default 匹配无前缀任务）。
pub(crate) fn same_bot(title: &str, bot: &str) -> bool {
    match super::bot_id_from_title(title) {
        Some(id) => id == bot,
        None => bot == "default",
    }
}

// ---------------------------------------------------------------------------
// 上下文五分类估算与手动压缩（灵动岛 ContextMeter 真源）
// ---------------------------------------------------------------------------

/// 上下文五分类占用（单位：token）：
/// 系统（规则+技能+工作区）/ 工具（内建+MCP schema）/ 文件（项目共享文档+后台汇报）/ 对话 / 记忆（Soul+长期记忆）。
#[derive(Debug, Clone, Copy, Default, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
pub struct ContextBreakdown {
    pub sys: i64,
    pub tools: i64,
    pub files: i64,
    pub chat: i64,
    pub mem: i64,
}

impl ContextBreakdown {
    pub fn total(&self) -> i64 {
        self.sys + self.tools + self.files + self.chat + self.mem
    }

    /// 按真实 prompt token 总量等比归一化，保证五项非负且总和严格等于 `target_total`。
    pub fn normalized_to(self, target_total: i64) -> Self {
        if target_total <= 0 {
            return Self::default();
        }
        let raw = self.total();
        if raw <= 0 {
            return Self {
                chat: target_total,
                ..Self::default()
            };
        }
        let scale = target_total as f64 / raw as f64;
        let mut sys = (self.sys as f64 * scale).round() as i64;
        let mut tools = (self.tools as f64 * scale).round() as i64;
        let mut files = (self.files as f64 * scale).round() as i64;
        let mut chat = (self.chat as f64 * scale).round() as i64;
        let mut mem = (self.mem as f64 * scale).round() as i64;
        let diff = target_total - (sys + tools + files + chat + mem);
        if diff != 0 {
            let max_val = sys.max(tools).max(files).max(chat).max(mem);
            if chat == max_val {
                chat = (chat + diff).max(0);
            } else if sys == max_val {
                sys = (sys + diff).max(0);
            } else if tools == max_val {
                tools = (tools + diff).max(0);
            } else if files == max_val {
                files = (files + diff).max(0);
            } else {
                mem = (mem + diff).max(0);
            }
        }
        Self {
            sys,
            tools,
            files,
            chat,
            mem,
        }
    }
}

/// 中英混排文本的保守 token 估算（ASCII 约 4 字/token，非 ASCII 约 1.5 字/token）。
fn estimate_text_tokens(text: &str) -> i64 {
    if text.is_empty() {
        return 0;
    }
    let mut ascii = 0i64;
    let mut non_ascii = 0i64;
    for ch in text.chars() {
        if ch.is_ascii() {
            ascii += 1;
        } else {
            non_ascii += 1;
        }
    }
    ((ascii + 3) / 4) + ((non_ascii * 2 + 2) / 3)
}

/// 统计指定助理当前真实上下文的五分类原始估算 token。
pub fn estimate_context_breakdown(rt: &Runtime, bot_id: &str) -> ContextBreakdown {
    // 1. 系统：前台规则 + 已启用技能提示 + 工作目录段
    let mut sys = estimate_text_tokens(CHAT_RULES) + 60;
    let skills_prompt = crate::skills::enabled_prompt(&rt.config.data_dir);
    sys += estimate_text_tokens(&skills_prompt);

    // 2. 工具：已注册的内建 + MCP 工具定义与 schema
    let mut tools = 0i64;
    for runner in rt.registry.all() {
        tools += 12
            + estimate_text_tokens(runner.name())
            + estimate_text_tokens(runner.description())
            + estimate_text_tokens(&runner.schema().to_string());
    }

    // 3. 文件：工作区所属项目的共享文档 + 对话中注入的后台文件/工具汇报（event 行）
    let mut files = 0i64;
    let work_dir = rt.effective_work_dir_for_bot(bot_id);
    if let Ok(Some(project)) = rt.store.project_by_dir(&work_dir) {
        if let Ok(docs) = rt.store.project_doc_list(&project.id) {
            for doc in docs {
                files += 8 + estimate_text_tokens(&doc.title) + estimate_text_tokens(&doc.body);
            }
        }
    }

    // 4. 对话：近期 user / assistant 消息（event 归入文件/后台结果）
    let mut chat = 0i64;
    if let Ok(rows) = rt.store.recent_chat_messages(bot_id, CHAT_HISTORY_ROWS) {
        for m in rows {
            let t = 4 + estimate_text_tokens(&m.text);
            if m.role == "event" {
                files += t;
            } else {
                chat += t;
            }
        }
    }

    // 5. 记忆：助理 Soul 人格底稿 + 当前助理生效中的长期记忆
    let mut mem = 0i64;
    if let Ok(Some(soul)) = rt.store.soul_get(bot_id) {
        if !soul.trim().is_empty() {
            mem += 12 + estimate_text_tokens(&soul);
        }
    }
    let now = now_ms();
    if rt.store.agent_is_registered(bot_id).unwrap_or(false) {
        if let Ok(memories) = rt.store.memory_manager_list(bot_id, 100) {
            for row in memories {
                if row.expires_at.map_or(true, |exp| exp > now) {
                    mem += 6 + estimate_text_tokens(&row.content);
                }
            }
        }
    }

    ContextBreakdown {
        sys,
        tools,
        files,
        chat,
        mem,
    }
}

/// 结合最近一次真实模型用量记录与实时五分类估算，生成 `usage/daily` 的 `context` 对象。
pub fn build_context_snapshot(
    rt: &Runtime,
    bot_id: Option<&str>,
    ctx_rows: &[crate::store::UsageContextRow],
) -> Option<serde_json::Value> {
    let latest = ctx_rows.first()?;
    let bot = bot_id.unwrap_or("default");
    let raw = estimate_context_breakdown(rt, bot);
    let compacted = rt
        .chat
        .last_compacted(bot)
        .filter(|st| st.at_ms >= latest.created_at);
    let effective_tokens = match compacted {
        Some(st) => st.after_tokens.min(latest.context_tokens).max(0),
        None => latest.context_tokens,
    };
    let breakdown = raw.normalized_to(effective_tokens);
    let mut recent: Vec<i64> = ctx_rows.iter().rev().map(|r| r.context_tokens).collect();
    if let Some(st) = compacted {
        recent.push(st.after_tokens);
        if recent.len() > 12 {
            recent.remove(0);
        }
    }
    Some(serde_json::json!({
        "tokens": effective_tokens,
        "model": latest.model,
        "window": latest.context_window,
        "updated_at": compacted.map_or(latest.created_at, |st| st.at_ms),
        "recent": recent,
        "breakdown": breakdown,
    }))
}

/// 手动上下文压缩的结果。
#[derive(Debug, Clone, serde::Serialize)]
pub struct CompactContextOutcome {
    pub bot_id: String,
    pub compacted: bool,
    pub message: String,
    pub compacted_messages: usize,
    pub kept_messages: usize,
    pub before_tokens: i64,
    pub after_tokens: i64,
    pub saved_tokens: i64,
    pub context: Option<serde_json::Value>,
}

/// 手动压缩指定助理的对话上下文：将较早消息归纳为摘要并保留最近几条原文，
/// 返回压缩前后的真实 token 对比与刷新后的 `context` 快照。
pub async fn compact_bot_context(
    rt: &Arc<Runtime>,
    bot_id: &str,
    offline: bool,
) -> Result<CompactContextOutcome> {
    let bot = bot_id.trim();
    let bot = if bot.is_empty() { "default" } else { bot };
    let lock = rt.chat.turn_lock(bot);
    let _guard = lock.lock().await;

    let prefix = format!("bot:{bot}:");
    let chat_task = format!("chat:{bot}");
    let ctx_rows = rt
        .store
        .usage_context_recent(12, Some(&prefix), Some(&chat_task))?;
    let before_raw = estimate_context_breakdown(rt, bot);
    let before_tokens = match ctx_rows.first() {
        Some(latest) => match rt
            .chat
            .last_compacted(bot)
            .filter(|st| st.at_ms >= latest.created_at)
        {
            Some(st) => st.after_tokens.min(latest.context_tokens).max(0),
            None => latest.context_tokens,
        },
        None => before_raw.total(),
    };

    let rows = rt.store.recent_chat_messages(bot, 200)?;
    let keep = if rows.len() > 6 {
        6
    } else if rows.len() >= 3 && (before_raw.chat + before_raw.files) >= 1_200 {
        2
    } else {
        let context = build_context_snapshot(rt, Some(bot), &ctx_rows);
        return Ok(CompactContextOutcome {
            bot_id: bot.to_string(),
            compacted: false,
            message: "当前对话较短，无需压缩".to_string(),
            compacted_messages: 0,
            kept_messages: rows.len(),
            before_tokens,
            after_tokens: before_tokens,
            saved_tokens: 0,
            context,
        });
    };

    let cut = rows.len().saturating_sub(keep).max(1);
    let to_compact = &rows[..cut];
    let transcript = to_compact
        .iter()
        .map(|m| format!("{}: {}", m.role, crate::util::truncate(&m.text, 2000)))
        .collect::<Vec<_>>()
        .join("\n\n");

    let summary = if offline || rt.chat.chat_offline(bot) {
        let preview = crate::util::truncate(&transcript, 400);
        format!("已压缩早先 {cut} 条对话要点：{preview}")
    } else {
        let profile = rt
            .chat
            .chat_model_profile(&rt.config.chat.model_profile, bot);
        let mut spec = ModelSpec::new("compact");
        let source = match rt.model_source_for(profile.as_deref()) {
            Ok(s) => s,
            Err(e) if profile.is_some() => rt.model_source_for(None).map_err(|_| e)?,
            Err(e) => return Err(e),
        };
        let (sel, key_store) = source;
        spec.provider = sel.provider;
        spec.id = sel.id;
        spec.base_url = sel.base_url;
        spec.context_window = sel.context_window;
        let resolved = model::resolve(&spec, &key_store)?;
        if resolved.offline {
            let preview = crate::util::truncate(&transcript, 400);
            format!("已压缩早先 {cut} 条对话要点：{preview}")
        } else {
            let prompt = format!(
                "把下面这段与用户的对话历史压缩成要点摘要，供后续对话作为上下文。必须保留：\
任务目标与背景、用户表达的偏好与决定、已完成与未完成的事项、关键参数（路径 / id / 数字）。\
不要寒暄评论，直接输出摘要正文（500 字内）。\n\n{transcript}"
            );
            crate::engine::complete_once(&resolved.provider, &resolved.model, "", &prompt).await?
        }
    };

    let summary_row = format!("（此前对话的压缩摘要）\n{}", summary.trim());
    let seqs: Vec<i64> = to_compact.iter().map(|r| r.seq).collect();
    let now = now_ms();
    let deleted = rt
        .store
        .compact_chat_messages_into_summary(bot, &seqs, &summary_row, now)?;

    let after_raw = estimate_context_breakdown(rt, bot);
    let raw_saved = ((before_raw.chat + before_raw.files) - (after_raw.chat + after_raw.files)).max(0);
    let after_tokens = if before_raw.total() > 0 && before_tokens > 0 {
        let ratio = (after_raw.total() as f64 / before_raw.total() as f64).clamp(0.05, 1.0);
        ((before_tokens as f64 * ratio).round() as i64)
            .min(before_tokens.saturating_sub(raw_saved.min(before_tokens / 2)))
            .max(after_raw.total().min(before_tokens))
    } else {
        after_raw.total()
    };
    let saved_tokens = (before_tokens - after_tokens).max(0);

    rt.chat.record_compaction(
        bot,
        CompactState {
            at_ms: now,
            saved_tokens,
            after_tokens,
        },
    );
    let _ = rt.store.append_system_note(&format!(
        "上下文已压缩（bot={bot}，压缩 {deleted} 条，保留 {keep} 条，约节省 {saved_tokens} tokens）"
    ));

    let context = build_context_snapshot(rt, Some(bot), &ctx_rows).or_else(|| {
        let window = rt
            .model_selection()
            .context_window
            .map(|w| w as i64)
            .unwrap_or(crate::engine::DEFAULT_CONTEXT_WINDOW_TOKENS);
        Some(serde_json::json!({
            "tokens": after_tokens,
            "model": rt.model_selection().id,
            "window": window,
            "updated_at": now,
            "recent": [before_tokens, after_tokens],
            "breakdown": after_raw.normalized_to(after_tokens),
        }))
    });

    Ok(CompactContextOutcome {
        bot_id: bot.to_string(),
        compacted: true,
        message: format!("已压缩 {deleted} 条早期对话"),
        compacted_messages: deleted,
        kept_messages: keep,
        before_tokens,
        after_tokens,
        saved_tokens,
        context,
    })
}

/// 卡片围栏白名单与 `shared/ui/src/card-directive.ts` 的 LANGS 是同一个契约，
/// 两份手写清单靠下面的测试钉住：一边加卡忘了另一边，`cargo test` 直接红。
#[cfg(test)]
mod fence_lang_tests {
    use super::*;

    /// 从 TS 源里抠出 `const LANGS = [ ... ] as const` 的元素，与 Rust 白名单比对。
    /// 源文件不在（crate 单独打包发布）时跳过——测试只服务仓库内开发。
    #[test]
    fn card_fence_langs_match_ts_langs() {
        let path = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../shared/ui/src/card-directive.ts"
        );
        let Ok(source) = std::fs::read_to_string(path) else {
            return;
        };
        let start = source
            .find("const LANGS = [")
            .expect("card-directive.ts 里找不到 LANGS 数组");
        let end = source[start..]
            .find("] as const")
            .expect("LANGS 数组没有收尾");
        let body = &source[start + "const LANGS = [".len()..start + end];
        let ts_langs: Vec<&str> = body
            .split(',')
            .map(|item| item.trim().trim_matches('"'))
            .filter(|item| !item.is_empty())
            .collect();
        assert!(
            !ts_langs.is_empty(),
            "LANGS 解析出空清单，可能 TS 源格式变了"
        );
        let rust_langs: Vec<&str> = CARD_FENCE_LANGS.to_vec();
        assert_eq!(
            rust_langs, ts_langs,
            "chat.rs 的 CARD_FENCE_LANGS 与 card-directive.ts 的 LANGS 不同步：加新卡要两边一起加"
        );
    }
}

#[cfg(test)]
mod stream_guard_tests {
    use super::*;

    fn store() -> Store {
        std::env::set_var("PALLY_SECRET_BACKEND", "memory");
        let dir = std::env::temp_dir().join(format!(
            "pally-chat-guard-{}",
            uuid::Uuid::now_v7().simple()
        ));
        Store::open(dir.join("pally.db")).expect("store")
    }

    fn receipt_for(store: &Store, user_seq: i64) -> a2ui::ChatStreamStartReceipt {
        let record = store
            .a2ui_start_stream(user_seq, "chat:default", "stream-guard-1", now_ms())
            .expect("stream record");
        a2ui::ChatStreamStartReceipt {
            request_id: "req-guard".into(),
            task_id: record.task_id.clone(),
            bot_id: record.bot_id.clone(),
            session_id: record.session_id.clone(),
            source_message_id: record.source_message_id(),
            stream_id: record.stream_id.clone(),
            after_seq: 0,
            user_message_seq: Some(user_seq),
        }
    }

    /// 回合被更新的用户消息取消（或校验失败早退）时，流必须落终态——
    /// 否则 SSE 消费端每 250ms 查库永不结束。
    #[test]
    fn guard_terminates_stream_on_early_return() {
        let store = store();
        let user_seq = store
            .insert_chat_message("default", "user", "hi", None, now_ms())
            .expect("user row");
        let receipt = receipt_for(&store, user_seq);
        let context = stream_context_checked(&store, &receipt).expect("context");
        assert!(!store
            .a2ui_stream_record("stream-guard-1")
            .unwrap()
            .terminal());
        drop(A2uiStreamGuard::new(store.clone(), context));
        assert!(store
            .a2ui_stream_record("stream-guard-1")
            .unwrap()
            .terminal());
        let batch = store
            .a2ui_stream_after("stream-guard-1", 0, 10)
            .expect("frames");
        assert_eq!(batch.frames.len(), 1, "应有一帧 error 收尾");
        assert!(batch.frames[0].frame_json.contains("CHAT_TURN_CANCELLED"));
    }

    /// 上下文校验失败时，刚建的流也要被置终态（回执还没交给客户端）。
    #[test]
    fn validation_failure_terminates_stream() {
        let store = store();
        let user_seq = store
            .insert_chat_message("default", "user", "hi", None, now_ms())
            .expect("user row");
        let mut receipt = receipt_for(&store, user_seq);
        receipt.session_id = "not-the-task".into();
        assert!(stream_context_checked(&store, &receipt).is_err());
        assert!(store
            .a2ui_stream_record("stream-guard-1")
            .unwrap()
            .terminal());
    }
}

#[cfg(test)]
mod tick_generation_tests {
    use super::*;
    use std::sync::Mutex;

    fn hub() -> ChatHub {
        std::env::set_var("PALLY_SECRET_BACKEND", "memory");
        let dir =
            std::env::temp_dir().join(format!("pally-chat-tick-{}", uuid::Uuid::now_v7().simple()));
        let store = Store::open(dir.join("pally.db")).expect("store");
        let sessions = Sessions::new(dir.join("sessions")).expect("sessions");
        let signals: Arc<super::super::SignalMap> = Arc::new(Mutex::new(HashMap::new()));
        let approvals = crate::approval::Service::new(store.clone());
        ChatHub::new(&store, &sessions, &signals, &approvals)
    }

    /// 收摊要清表项（否则每个跑过的任务留一条，进程活得越久占得越多）；
    /// 旧 watcher 不能删掉接班者的活口；清理后代数不得从 0 重新计数（ABA）。
    #[test]
    fn generation_is_cleared_and_never_reused() {
        let hub = hub();
        let g1 = hub.bump_tick_generation("t1");
        let g2 = hub.bump_tick_generation("t1");
        assert!(g2 > g1);
        // 旧 watcher 收摊：代数已被改写，不动。
        hub.clear_tick_generation("t1", g1);
        assert_eq!(hub.tick_generation("t1"), g2);
        // 最新 watcher 收摊：清掉。
        hub.clear_tick_generation("t1", g2);
        assert_eq!(hub.tick_generation("t1"), 0);
        // 重新登记必须比历史值大：否则旧 watcher 醒来看到相等的代数会继续跑。
        let g3 = hub.bump_tick_generation("t1");
        assert!(g3 > g2, "清理后不能重新从 0 计数：{g3} vs {g2}");
    }

    /// 任务结束就丢掉它的任务级内存状态（排队消息 / steering / 进度代数），
    /// 否则每个跑过的任务都在表里留一条。
    #[test]
    fn forget_task_drops_per_task_state() {
        let hub = hub();
        hub.queue_message("t1", "hi");
        hub.queue_message("t1", "again");
        let _rx = hub.register_steer("t1");
        hub.bump_tick_generation("t1");
        assert_eq!(hub.queued_len("t1"), 2);
        hub.forget_task("t1");
        assert_eq!(hub.queued_len("t1"), 0);
        assert_eq!(hub.tick_generation("t1"), 0);
        // steering 通道确实没了：promote 只能把消息放回队列（不会丢）。
        hub.queue_message("t1", "kept");
        assert_eq!(hub.take_queued_messages("t1"), vec!["kept".to_string()]);
    }
}

#[cfg(test)]
mod report_tests {
    use super::*;

    fn store() -> Store {
        std::env::set_var("PALLY_SECRET_BACKEND", "memory");
        let dir =
            std::env::temp_dir().join(format!("pally-chat-{}", uuid::Uuid::now_v7().simple()));
        Store::open(dir.join("pally.db")).expect("store")
    }

    /// event 行正文提取：首行 `[后台…]` 头之后的部分。
    #[test]
    fn event_body_strips_head() {
        assert_eq!(
            event_body("[后台汇报 task=t1]\n北京 5.8℃"),
            Some("北京 5.8℃".to_string())
        );
        assert_eq!(event_body("没有头的行"), None);
    }

    /// `{{report}}` 展开为最新一条未转达的 event 行正文；转达后（assistant
    /// 行已落库）再展开就找不到目标，回落为说明文案。
    #[test]
    fn expand_report_uses_undelivered_event() {
        let store = store();
        store
            .insert_chat_message("b1", "user", "q", None, now_ms())
            .unwrap();
        store
            .insert_chat_message(
                "b1",
                "event",
                "[后台汇报 task=t1]\n结论 A",
                Some("t1"),
                now_ms(),
            )
            .unwrap();
        assert_eq!(
            expand_report(&store, "b1", "查到了：{{report}}", None),
            "查到了：结论 A"
        );
        // 汇报转达（assistant 行在其后落库）→ 旧汇报不再展开。
        store
            .insert_chat_message("b1", "assistant", "结论 A", None, now_ms())
            .unwrap();
        assert_eq!(
            expand_report(&store, "b1", "{{report}}", None),
            "（后台汇报内容缺失，请看任务详情）"
        );
        // 不含占位符的文本原样返回，不查库。
        assert_eq!(expand_report(&store, "b1", "普通回复", None), "普通回复");
    }

    /// Report 回合优先用触发本回合的汇报原文：即使无关的 assistant 行
    /// （用户插话的回复）已把 event 行判成「已转达」，占位符照样展开为
    /// 本回合的汇报原文，不落占位文案。
    #[test]
    fn expand_report_prefers_trigger_body_over_query() {
        let store = store();
        store
            .insert_chat_message(
                "b1",
                "event",
                "[后台汇报 task=t1]\n结论 B",
                Some("t1"),
                now_ms(),
            )
            .unwrap();
        // 无关用户回合的回复插在汇报之后 → 查库口径误判「已转达」。
        store
            .insert_chat_message("b1", "assistant", "好的，记下了", None, now_ms())
            .unwrap();
        assert_eq!(
            expand_report(&store, "b1", "查到了：{{report}}", Some("结论 B")),
            "查到了：结论 B"
        );
    }

    /// 未转达判定按 bot 隔离，别人的 event 行不串台。
    #[test]
    fn undelivered_event_is_bot_scoped() {
        let store = store();
        store
            .insert_chat_message(
                "b1",
                "event",
                "[后台汇报 task=t1]\nb1 的汇报",
                Some("t1"),
                now_ms(),
            )
            .unwrap();
        store
            .insert_chat_message(
                "b2",
                "event",
                "[后台汇报 task=t2]\nb2 的汇报",
                Some("t2"),
                now_ms(),
            )
            .unwrap();
        assert_eq!(expand_report(&store, "b2", "{{report}}", None), "b2 的汇报");
    }

    /// 汇报回合等待 turn_lock 期间，前台 User 回合可能已落库一条 seq > event_seq
    /// 的 assistant 回复；`HistoryFilter::ExcludeSeq(event_seq)` 只排除触发本轮的
    /// event 行本身，必须保留该条前台回复，避免汇报回合误以为尚未回复而再答一次。
    #[test]
    fn report_history_keeps_concurrent_foreground_reply() {
        let store = store();
        let _u = store
            .insert_chat_message("b1", "user", "你好", None, now_ms())
            .unwrap();
        let ev_seq = store
            .insert_chat_message(
                "b1",
                "event",
                "[后台汇报 task=t1]\n你好呀",
                Some("t1"),
                now_ms(),
            )
            .unwrap();
        let _fg = store
            .insert_chat_message(
                "b1",
                "assistant",
                "你好！有什么我可以帮你的？",
                None,
                now_ms(),
            )
            .unwrap();

        let rows = store.recent_chat_messages("b1", 20).unwrap();
        let history = build_history_from_rows(rows, HistoryFilter::ExcludeSeq(ev_seq));
        assert_eq!(
            history,
            vec![
                ("user".to_string(), "你好".to_string()),
                (
                    "assistant".to_string(),
                    "你好！有什么我可以帮你的？".to_string()
                ),
            ]
        );
    }

    /// 后台汇报事件行在上下文历史里保留 `event` 角色（不伪装成 `user`），
    /// 防止模型把后台事件与用户发言混为一谈。
    #[test]
    fn build_history_preserves_event_role() {
        let store = store();
        let _u = store
            .insert_chat_message("b1", "user", "查一下进度", None, now_ms())
            .unwrap();
        let _ev = store
            .insert_chat_message(
                "b1",
                "event",
                "[后台汇报 task=t1]\n已完成 50%",
                Some("t1"),
                now_ms(),
            )
            .unwrap();
        let _a = store
            .insert_chat_message("b1", "assistant", "目前已完成一半。", None, now_ms())
            .unwrap();
        let rows = store.recent_chat_messages("b1", 20).unwrap();
        let history = build_history_from_rows(rows, HistoryFilter::All);
        assert_eq!(
            history,
            vec![
                ("user".to_string(), "查一下进度".to_string()),
                (
                    "event".to_string(),
                    "[后台汇报 task=t1]\n已完成 50%".to_string()
                ),
                ("assistant".to_string(), "目前已完成一半。".to_string()),
            ]
        );
    }

    /// 同一轮用户消息后已落库相同正文的 assistant 回复时，去重守卫应命中；
    /// 新一轮用户消息到达后重新计数。
    #[test]
    fn duplicate_recent_assistant_suppresses_same_turn_repeat() {
        let store = store();
        store
            .insert_chat_message("b1", "user", "1+1", None, now_ms())
            .unwrap();
        store
            .insert_chat_message("b1", "assistant", "2", None, now_ms())
            .unwrap();
        assert!(is_duplicate_recent_assistant(&store, "b1", " 2 "));
        assert!(!is_duplicate_recent_assistant(&store, "b1", "结果是 2"));

        store
            .insert_chat_message("b1", "user", "再说一次", None, now_ms())
            .unwrap();
        assert!(!is_duplicate_recent_assistant(&store, "b1", "2"));
    }

    #[tokio::test]
    async fn agent_cancel_closes_waiting_approval_task_and_denies_pending_approvals() {
        use crate::approval::ApprovalStatus;
        use crate::engine::ToolRunner;
        use crate::policy::{Action, Risk};

        std::env::set_var("PALLY_SECRET_BACKEND", "memory");
        let dir =
            std::env::temp_dir().join(format!("pally-cancel-ap-{}", uuid::Uuid::now_v7().simple()));
        let store = Store::open(dir.join("pally.db")).expect("store");
        let sessions = Sessions::new(dir.join("sessions")).expect("sessions");
        let signals: Arc<super::super::SignalMap> = Arc::new(std::sync::Mutex::new(HashMap::new()));
        let approvals = crate::approval::Service::new(store.clone());
        let hub = Arc::new(ChatHub::new(&store, &sessions, &signals, &approvals));

        let t1 = Task::new("bot:b1:查本地项目", "查本地项目");
        store.insert_task(&t1).expect("insert t1");
        store.transition(&t1.id, TaskState::Running).expect("run");
        store
            .transition(&t1.id, TaskState::WaitingApproval)
            .expect("wait");
        let ap = approvals
            .request(
                &t1.id,
                &Action::new(
                    "shell.exec",
                    "ego-browser skill",
                    serde_json::json!({ "command": "ego-browser skill" }),
                ),
                Risk::R2,
                now_ms(),
            )
            .expect("approval");
        let sig = CancellationToken::new();
        signals.lock().unwrap().insert(t1.id.clone(), sig.clone());

        let t2 = Task::new("bot:b2:别的助理任务", "别的助理任务");
        store.insert_task(&t2).expect("insert t2");
        store
            .transition(&t2.id, TaskState::Running)
            .expect("run t2");
        store
            .transition(&t2.id, TaskState::WaitingApproval)
            .expect("wait t2");

        let tool = crate::tools::chat_control::AgentCancelTool::new(&hub, "b1", &t1.id);
        let noop_update: Arc<dyn Fn(String) + Send + Sync> = Arc::new(|_| {});

        // 跨助理任务不得越权取消
        let cross = tool
            .run(
                "c0",
                serde_json::json!({ "task_id": t2.id }),
                CancellationToken::new(),
                Arc::clone(&noop_update),
            )
            .await
            .expect("cross");
        assert_eq!(cross.details["cancelled"], serde_json::json!(false));
        assert_eq!(
            store.get_task(&t2.id).unwrap().unwrap().state,
            TaskState::WaitingApproval
        );

        // 取消自己的待审批任务：状态转 Cancelled，信号触发，pending 审批同步置 Denied
        let res = tool
            .run(
                "c1",
                serde_json::json!({ "task_id": t1.id, "reason": "用户已换方向" }),
                CancellationToken::new(),
                noop_update,
            )
            .await
            .expect("cancel");
        assert!(!res.is_error);
        assert_eq!(res.details["cancelled"], serde_json::json!(true));
        assert_eq!(res.details["was_waiting_approval"], serde_json::json!(true));
        assert!(sig.is_cancelled());
        assert_eq!(
            store.get_task(&t1.id).unwrap().unwrap().state,
            TaskState::Cancelled
        );
        assert!(approvals.pending(&t1.id).unwrap().is_empty());
        let decided = approvals.get(&ap.id).unwrap().unwrap();
        assert_eq!(decided.status, ApprovalStatus::Denied);
        assert_eq!(decided.reason.as_deref(), Some("用户已换方向"));

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn background_digest_includes_pending_approval_details() {
        use crate::config::Config;
        use crate::policy::{Action, Risk};

        std::env::set_var("PALLY_SECRET_BACKEND", "memory");
        let dir =
            std::env::temp_dir().join(format!("pally-digest-ap-{}", uuid::Uuid::now_v7().simple()));
        let mut cfg = Config::load(Some(dir.clone())).expect("cfg");
        cfg.model_provider = "faux".into();
        cfg.model_id = "faux".into();
        let rt = Arc::new(Runtime::open(cfg).expect("rt"));

        let task = rt
            .create_task("查项目", Some("bot:b1:查项目"))
            .expect("task");
        rt.store
            .transition(&task.id, TaskState::Running)
            .expect("run");
        rt.store
            .transition(&task.id, TaskState::WaitingApproval)
            .expect("wait");
        rt.approvals
            .request(
                &task.id,
                &Action::new(
                    "shell.exec",
                    "ego-browser skill",
                    serde_json::json!({ "command": "ego-browser skill" }),
                ),
                Risk::R2,
                now_ms(),
            )
            .expect("approval");

        let digest = background_digest(&rt, "b1", None);
        assert!(digest.contains(&task.id));
        assert!(digest.contains("waiting_approval"));
        assert!(digest.contains("待用户确认"));
        assert!(digest.contains("shell.exec"));
        assert!(digest.contains("ego-browser skill"));
        assert!(digest.contains("R2"));

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn context_breakdown_normalizes_conservatively() {
        let raw = ContextBreakdown {
            sys: 100,
            tools: 200,
            files: 300,
            chat: 400,
            mem: 0,
        };
        let norm = raw.normalized_to(10_000);
        assert_eq!(norm.total(), 10_000);
        assert_eq!(norm.sys, 1_000);
        assert_eq!(norm.tools, 2_000);
        assert_eq!(norm.files, 3_000);
        assert_eq!(norm.chat, 4_000);
        assert_eq!(norm.mem, 0);

        let odd = ContextBreakdown {
            sys: 1,
            tools: 1,
            files: 1,
            chat: 1,
            mem: 1,
        }
        .normalized_to(103);
        assert_eq!(odd.total(), 103);
    }

    #[tokio::test]
    async fn compact_bot_context_reduces_history_and_updates_snapshot() {
        use crate::config::Config;

        std::env::set_var("PALLY_SECRET_BACKEND", "memory");
        let dir = std::env::temp_dir().join(format!(
            "pally-compact-{}",
            uuid::Uuid::now_v7().simple()
        ));
        let mut cfg = Config::load(Some(dir.clone())).expect("cfg");
        cfg.model_provider = "faux".into();
        cfg.model_id = "faux".into();
        let rt = Arc::new(Runtime::open(cfg).expect("rt"));
        rt.store.agent_register("b1", "测试助理").unwrap();
        rt.store.soul_set("b1", "你是一个简洁直率的助理。").unwrap();
        rt.store
            .memory_create_for_agent("b1", "用户偏好 Rust 与 NSH", None)
            .unwrap();

        for i in 0..10 {
            let role = if i % 2 == 0 { "user" } else { "assistant" };
            let body = format!("第 {i} 轮讨论：{}", "上下文内容填充。".repeat(30));
            rt.store
                .insert_chat_message("b1", role, &body, None, 1_700_000_000_000 + i as i64 * 1000)
                .unwrap();
        }
        rt.store
            .record_usage(
                "chat:b1",
                "faux",
                "faux",
                20_000,
                200,
                0,
                0,
                20_200,
                0.0,
                128_000,
                1_700_000_020_000,
            )
            .unwrap();

        let before = estimate_context_breakdown(&rt, "b1");
        assert!(before.sys > 0);
        assert!(before.tools > 0);
        assert!(before.chat > 0);
        assert!(before.mem > 0);

        let outcome = compact_bot_context(&rt, "b1", true)
            .await
            .expect("compact");
        assert!(outcome.compacted);
        assert_eq!(outcome.compacted_messages, 4);
        assert_eq!(outcome.kept_messages, 6);
        assert!(outcome.after_tokens < outcome.before_tokens);
        assert!(outcome.saved_tokens > 0);

        let rows_after = rt.store.recent_chat_messages("b1", 50).unwrap();
        assert_eq!(rows_after.len(), 7);
        assert_eq!(rows_after[0].role, "event");
        assert!(rows_after[0].text.contains("此前对话的压缩摘要"));

        let ctx = outcome.context.expect("context");
        assert_eq!(ctx["tokens"].as_i64(), Some(outcome.after_tokens));
        let bd = &ctx["breakdown"];
        let sum = bd["sys"].as_i64().unwrap()
            + bd["tools"].as_i64().unwrap()
            + bd["files"].as_i64().unwrap()
            + bd["chat"].as_i64().unwrap()
            + bd["mem"].as_i64().unwrap();
        assert_eq!(sum, outcome.after_tokens);

        let _ = std::fs::remove_dir_all(dir);
    }
}
