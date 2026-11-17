//! 前台 Chat Agent（单前台 Agent + 后台任务工具，ADR-0040）。
//!
//! 用户看到的主 Bot 就是**一个 Agent**（本模块）：事件驱动的短回合。用户消息
//! 到达就跑一轮（`engine::run_continue`），回复写 `chat_messages`。对它永远
//! Steering：新的用户消息取消在途回合，带全量历史重跑。
//!
//! 需要真正执行时，前台模型调 [`crate::tools::chat_control::TaskSendTool`]
//! 把指令派给后台任务（`run_task` / `continue_task` 原管线原样复用：审批、
//! 幂等、DAG、状态机都不变）。后台任务的**终态产出**经 [`record_bot_event`]
//! 落一条 `event` 行（懒投递），用户下次开口时经 `build_history` 自然带上——
//! 不为汇报单开模型回合。
//!
//! 铁律 4 不变：风险与状态判定都在 CLI 侧（chat 级工具照走策略 + 幂等 + 审计，
//! 后台工具照走 GuardedRunner 全管线）。

use std::collections::HashMap;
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

/// Chat Agent 的静默哨兵：回复为它（或空）不落库、不打扰用户。
pub const SILENT: &str = "[静默]";

/// 前台回合失败（取消除外）落对话 feed 的固定结果行。沿用 `[后台…]` 的
/// 方括号头口径，只说结果：不带正文、密钥、工具原始错误或 provider 细节。
const TURN_FAILURE_FEED: &str = "[回复失败] 本轮回复没能完成，请稍后再试。";

/// 用户回合等待首条回复的上限（秒）。超过就先返回，回复稍后经 feed 到达。
/// 桌面壳 IPC 读超时 10s（`desktop/src/ipc.rs`），这里必须留出余量。
const REPLY_WAIT_SECS: u64 = 8;

/// Chat Agent 回合的上下文窗口：最近多少条对话行。
const CHAT_HISTORY_ROWS: usize = 40;

/// Chat Agent 的系统提示词（前台规则）。Soul 与后台状态摘要由运行时另拼。
const CHAT_RULES: &str = "## 你的职责（单 Agent + 后台任务）\n\n\
和用户对话的就是你。需要真正执行（多步操作、调工具、耗时任务）时，交给后台任务：\
任务在后台跑，不阻塞你回话；完成后它的产出会自动进入你的对话上下文，\
用户下次提起或需要时你再转达。\n\n\
你的回合都很短：\n\n\
1. 用户消息到达：像真人接话，先回应。纯问答 / 闲聊 / 查状态直接答；\
用户要你「做事」（查天气 / 查邮件 / 定位 / 跑命令 / 写文件等）时，\
简短说一句你打算怎么办，**并在同一回合真的调用 task_send**。\
只说「我让人去查」而不调工具等于什么都没做，用户会一直等不到结果。\
缺城市 / 缺时间这类信息也不许停在前台反问：把「先自动定位或用默认值试，\
拿不到再用 ask_user 追问」整条指令交给 task_send，后台会自己处理。\
不要在前台自己跑长任务，也不要替后台编造结果；后台还没产出就说「我在办了」。\n\
2. 后台产出会以 [后台… task=…] 开头出现在对话历史里。用户问起进展 / 结果时，\
把相关产出转给用户——交付物原文（含卡片围栏）原样转发，不要改写；\
中间进展用你自己的话一两句转述。没人问就不主动提。\n\n\
工具（先回复用户，再动工具）：\n\
- task_send：把一条指令交给后台任务执行。不带 task_id = 新建任务开跑；\
带 task_id = 把这条消息注入 / 并入该任务（用户改主意、纠错、补充信息时用，\
后台正在跑时立刻生效）。后台状态摘要里有每个活跃任务的 id。\
任何承诺「去查 / 去办」的回复都必须带一次 task_send 调用，不能只回文字。\n\
- agent_cancel：取消后台任务（带 task_id）。只在用户明确说「停 / 不用了 / 算了」时用。\n\n\
说话方式：口语、短句、像同一个真人（与 Soul 一致）。句句有回响：\
用户的每条消息都要有回应，但回应要短。\n\n\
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

/// 一条前台回合的请求（ADR-0040：只剩用户消息一种触发——后台产出走
/// [`record_bot_event`] 懒投递，不再触发回合）。
#[derive(Debug, Clone)]
pub struct ChatTurnRequest {
    /// 焦点任务（任务页续聊 = 该任务；普通对话 = None）。仅供摘要与用量归属。
    pub task_id: Option<String>,
    /// 本轮用户消息（`seq` 用于把该行从历史里排除——它作为 `message` 单独喂）。
    pub text: String,
    pub seq: i64,
    pub a2ui_stream: Option<a2ui::ChatStreamContext>,
}

/// 后台任务终态产出落对话 feed（`event` 行，ADR-0040 懒投递）：不触发前台
/// 回合，用户下次开口时经 `build_history` 自然带上。只服务 `bot:` 前缀的
/// 任务（对话派发的任务）；CLI 直建任务不进对话 feed。
pub fn record_bot_event(store: &Store, task_id: &str, head: &str, body: &str) {
    let Ok(Some(task)) = store.get_task(task_id) else {
        return;
    };
    let Some(bot) = super::bot_id_from_title(&task.title) else {
        return;
    };
    let body = body.trim();
    let body = if body.is_empty() {
        "（无文本产出）"
    } else {
        body
    };
    let text = format!("[{head} task={task_id}]\n{body}");
    let _ = store.insert_chat_message(&bot, "event", &text, Some(task_id), now_ms());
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
}

impl ChatHub {
    pub fn new(store: &Store, sessions: &Sessions, signals: &Arc<super::SignalMap>) -> Self {
        Self {
            store: store.clone(),
            sessions: sessions.clone(),
            signals: Arc::clone(signals),
            pending_messages: std::sync::Mutex::new(HashMap::new()),
            steer_senders: std::sync::Mutex::new(HashMap::new()),
            turn_locks: std::sync::Mutex::new(HashMap::new()),
            turn_tokens: std::sync::Mutex::new(HashMap::new()),
            chat_profiles: std::sync::Mutex::new(HashMap::new()),
            chat_offline: std::sync::Mutex::new(HashMap::new()),
        }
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

    /// 把一条消息直接注入运行中任务的 steering 通道（`task_send` 的动作）。
    ///
    /// 通道不存在 / 已关（任务没在跑，或撞上收尾——关闭后 send 必失败，
    /// 见 `loop::run_agent` 的泵注释）返回 `false`，调用方回落排队 / 续跑，
    /// 绝不丢消息。成功注入的补写 session transcript（steered 的 user 消息
    /// 也是历史的一部分）。
    pub async fn steer_send(&self, task_id: &str, message: &str) -> bool {
        let sender = self
            .steer_senders
            .lock()
            .ok()
            .and_then(|m| m.get(task_id).cloned());
        let Some(tx) = sender else {
            return false;
        };
        if tx.send(message.to_string()).is_err() {
            return false;
        }
        if let Ok(session) = self.sessions.open_or_create(task_id).await {
            let _ = crate::session::append_transcript(&session, "user", message).await;
        }
        true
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

    /// 新的回合：取消该 bot 在途回合（最新意图优先），返回本回合的令牌。
    pub fn replace_turn_token(&self, bot_id: &str) -> CancellationToken {
        let token = CancellationToken::new();
        if let Ok(mut m) = self.turn_tokens.lock() {
            if let Some(old) = m.insert(bot_id.to_string(), token.clone()) {
                old.cancel();
            }
        }
        token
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

    /// 取消后台任务：信号唤醒 engine 的取消分支，再转 cancelled（与
    /// `Runtime::cancel_task` 同口径）。
    pub fn cancel_task_now(&self, task_id: &str) -> Result<Task> {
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
            "任务已被取消（用户或系统操作）",
        );
        Ok(task)
    }
}

// ---------------------------------------------------------------------------
// 入口：chat_send（POST /v1/chat/send）
// ---------------------------------------------------------------------------

/// 一次 `chat/send` 的结果：即时回复行 + 派发信息（仅确定性直派时非空）。
pub struct ChatSendOutcome {
    pub reply: Vec<ChatMessage>,
    /// 后台任务：仅离线 faux 直派路径有值（生产路径派发由前台模型调
    /// `task_send` 异步决定，出现与否请查任务列表）。
    pub task: Option<Task>,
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

/// 聊天入口（ADR-0040）：① 用户消息写对话 feed；② 前台回合直接回答
/// （Steering：期间再来的用户消息取消在途回合重跑），至多等 [`REPLY_WAIT_SECS`]。
/// 生产路径**不再自动派发**后台任务——派发由前台模型调 `task_send` 决定；
/// 离线 faux 保留确定性直派（faux 不调工具，离线冒烟要能跑任务）。
pub async fn chat_send(
    rt: &Arc<Runtime>,
    bot_id: Option<&str>,
    prompt: &str,
    intent: ChatIntent<'_>,
    offline: bool,
) -> Result<ChatSendOutcome> {
    chat_send_inner(rt, bot_id, prompt, intent, offline, None).await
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
) -> Result<ChatSendOutcome> {
    // 非空 stream_ids = 流式变体（即时回执、不等待回复落地）；None = 等待当场回复。
    let (request_id, stream_id, wait_for_reply) = match stream_ids {
        Some((req, sid)) => (Some(req), Some(sid), false),
        None => (None, None, true),
    };
    if prompt.trim().is_empty() {
        return Err(Error::store("prompt 不能为空"));
    }
    let bot = bot_id.unwrap_or("default").to_string();
    rt.chat.set_chat_model(&bot, intent.model_profile, offline);

    // ① 用户消息写对话 feed（前台 Agent 的上下文；壳按 seq 增量拉 assistant 行）。
    //    编辑重发 = 原地更新既有 user 行（不新增行）：turn 以该 seq 为锚
    //    （`context_upto` 语义天然排除其后旧回复），实现「从这里重来」。
    let user_seq = match intent.edit_seq {
        Some(seq) => {
            let hit = rt.store.update_chat_message_text(&bot, seq, prompt)?;
            if !hit {
                return Err(Error::store("要编辑的消息不存在或不属于该助理"));
            }
            seq
        }
        None => rt
            .store
            .insert_chat_message(&bot, "user", prompt, None, now_ms())?,
    };

    // ② 后台派发：仅离线 faux 直派（确定性冒烟路径）。生产只跑前台。
    //    对话派发的任务必须带 `bot:` 标题前缀（终态产出回 feed 的持久绑定）；
    //    壳与 task_send 都会带，这里给直调方兜底。
    let dispatched = if offline {
        let derived_title = format!("bot:{}:{}", bot, prompt);
        let intent = ChatIntent {
            title: Some(intent.title.unwrap_or(&derived_title)),
            ..intent
        };
        Some(dispatch_chat(rt, prompt, bot_id, intent, true).await?)
    } else {
        None
    };

    // A2UI 流：帧由前台回合写（`chat_turn` 的处理器）；owner 在离线直派时绑
    // 真任务，生产绑 `chat:<bot>` 伪任务（唯一且持久的 bot 级 owner）。
    let stream = if let Some(stream_id) = stream_id {
        let owner_task = dispatched
            .as_ref()
            .map(|(task, _)| task.id.clone())
            .unwrap_or_else(|| format!("chat:{bot}"));
        let record = rt
            .store
            .a2ui_start_stream(user_seq, &owner_task, stream_id, now_ms())?;
        let source_message_id = record.source_message_id();
        let receipt = a2ui::ChatStreamStartReceipt {
            request_id: request_id
                .ok_or_else(|| Error::store("A2UI requestId 缺失"))?
                .to_string(),
            task_id: record.task_id,
            bot_id: record.bot_id,
            session_id: record.session_id,
            source_message_id,
            stream_id: record.stream_id,
            after_seq: 0,
            user_message_seq: Some(user_seq),
        };
        receipt
            .validate_identity()
            .map_err(|error| Error::store(error.message))?;
        let context = a2ui::ChatStreamContext::from(&receipt);
        context
            .validate_identity()
            .map_err(|error| Error::store(error.message))?;
        Some((receipt, context))
    } else {
        None
    };

    // ③ 前台回合直接回答（对前台永远 Steering）。至多等 REPLY_WAIT_SECS，
    //    超时回复经 feed 到达。
    let request = ChatTurnRequest {
        task_id: dispatched.as_ref().map(|(task, _)| task.id.clone()),
        text: prompt.to_string(),
        seq: user_seq,
        a2ui_stream: stream.as_ref().map(|(_, context)| context.clone()),
    };
    let rt3 = Arc::clone(rt);
    let bot3 = bot.clone();
    let turn = tokio::spawn(async move {
        let _ = chat_turn(&rt3, &bot3, request).await;
    });
    if wait_for_reply {
        let _ = tokio::time::timeout(Duration::from_secs(REPLY_WAIT_SECS), turn).await;
    }

    let reply = if wait_for_reply {
        rt.store
            .chat_assistant_since(Some(&bot), user_seq, 10)
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    Ok(ChatSendOutcome {
        reply,
        task: dispatched.as_ref().map(|(task, _)| task.clone()),
        continued: dispatched.as_ref().map(|(_, c)| *c).unwrap_or(false),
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
    receipt
        .validate_identity()
        .map_err(|error| Error::store(error.message))?;
    let context = a2ui::ChatStreamContext::from(&receipt);
    context
        .validate_identity()
        .map_err(|error| Error::store(error.message))?;
    let request = ChatTurnRequest {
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

/// 确定性直派（`/v1/task/chat` 旧端点与 `--offline` faux 冒烟共用）：
/// 归类 → 续跑（忙则排队）/ 新建并开跑。生产聊天路径不走这里——派发由
/// 前台模型调 `task_send` 决定（ADR-0040）。壳不做业务判定（铁律 1），
/// 判定在这里。
pub async fn dispatch_chat(
    rt: &Arc<Runtime>,
    prompt: &str,
    bot_id: Option<&str>,
    intent: ChatIntent<'_>,
    offline: bool,
) -> Result<(Task, bool)> {
    let classified = rt.classify_message(bot_id, prompt).await?;
    if let Some(task_id) = classified {
        let message = prompt.to_string();
        let tid = task_id.clone();
        let rt2 = Arc::clone(rt);
        tokio::spawn(async move {
            if let Err(e) = rt2.continue_task(&tid, &message, offline).await {
                tracing::warn!(target: "pally::runtime", task = %tid, "任务续跑失败：{e}");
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
    let observer = rt.loop_observer(&tid);
    let rt2 = Arc::clone(rt);
    tokio::spawn(async move {
        if let Err(e) = rt2.run_task(&tid, offline, observer).await {
            tracing::warn!(target: "pally::runtime", task = %tid, "后台任务失败：{e}");
        }
    });
    Ok((task, false))
}

// ---------------------------------------------------------------------------
// 前台回合：chat_turn
// ---------------------------------------------------------------------------

/// 跑一轮前台 Chat Agent：串行锁 + 上下文（历史 + 后台状态摘要）+ 短回合。
/// assistant 消息**落定即写** `chat_messages`（rpi 的 MessageEnd 先于工具执行，
/// 「先回复用户，再动工具」由此成立）。失败（取消除外）由本层落一条固定文案
/// 的 feed 结果行：否则用户看到的就是「发了消息没回复」。
async fn chat_turn(rt: &Arc<Runtime>, bot: &str, trigger: ChatTurnRequest) -> Result<()> {
    let signal = rt.chat.replace_turn_token(bot);
    let out = chat_turn_inner(rt, bot, trigger, signal.clone()).await;
    if let Err(error) = &out {
        // 取消（更新的用户消息接管）不是失败：不写错误行，保持原有静默行为。
        if !signal.is_cancelled() {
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

async fn chat_turn_inner(
    rt: &Arc<Runtime>,
    bot: &str,
    trigger: ChatTurnRequest,
    signal: CancellationToken,
) -> Result<()> {
    let lock = rt.chat.turn_lock(bot);
    let _guard = lock.lock().await;
    if signal.is_cancelled() {
        return Ok(());
    }

    let focus_task = trigger.task_id.clone();
    let context_upto = Some(trigger.seq);
    let stream_context = trigger.a2ui_stream.clone();
    if let Some(context) = stream_context.as_ref() {
        context
            .validate_identity()
            .map_err(|error| Error::store(error.message))?;
    }

    let history = build_history(rt, bot, context_upto)?;
    let mut system = build_system(rt, bot, &focus_task);
    if stream_context.is_some() {
        system.push_str(A2UI_STREAM_RULES);
    }
    let message = trigger.text;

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

    // chat 级工具无条件挂载（ADR-0040）：派发 / 注入 / 取消都是参数化动作，
    // 不再钉焦点任务；策略 + 幂等 + 审计走 ChatToolRunner（审计落 `chat:<bot>`）。
    let chat_tools: Vec<crate::tools::ChatToolRunner> = vec![
        crate::tools::ChatToolRunner {
            inner: Arc::new(crate::tools::chat_control::TaskSendTool::new(rt, bot)),
            executor: Arc::clone(&rt.executor),
            audit_task_id: format!("chat:{bot}"),
        },
        crate::tools::ChatToolRunner {
            inner: Arc::new(crate::tools::chat_control::AgentCancelTool::new(
                &rt.chat.signals,
                &rt.store,
            )),
            executor: Arc::clone(&rt.executor),
            audit_task_id: format!("chat:{bot}"),
        },
    ];
    let tools: Vec<Arc<dyn crate::engine::ToolRunner>> = chat_tools
        .into_iter()
        .map(|guarded| Arc::new(guarded) as _)
        .collect();

    // observer：assistant 落定即写对话 feed（静默 / 取消不写）；用量照常落库
    // （焦点任务的用量记在任务上，无焦点任务的记在 `chat:<bot>` 伪 id 下）。
    let store = rt.store.clone();
    let bot2 = bot.to_string();
    let usage_task = focus_task.clone().unwrap_or_else(|| format!("chat:{bot}"));
    let cancel_flag = signal.clone();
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
            if processor_observer.is_some() {
                if !text.trim().is_empty() && text.trim() != SILENT {
                    if let Ok(mut messages) = messages_observer.lock() {
                        messages.push(text);
                    }
                }
                return;
            }
            let text = text.trim();
            if text.is_empty() || text == SILENT {
                return;
            }
            let _ = store.insert_chat_message(&bot2, "assistant", text, None, now_ms());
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

    let config = ContinueConfig {
        model: spec,
        model_id: resolved.model,
        provider: resolved.provider,
        system_prompt: system,
        tools,
        history,
        message,
        observer,
        signal,
        steer: None,
        exec_context: focus_task
            .as_deref()
            .map(|tid| crate::runtime::plugin_exec_context(rt, tid)),
    };
    let out = crate::engine::run_continue(config).await;
    if let Some(processor) = a2ui_processor.as_ref() {
        if let Ok(mut processor) = processor.lock() {
            if out.is_ok() {
                let final_message = final_messages
                    .lock()
                    .map(|messages| messages.join("\n"))
                    .unwrap_or_default();
                let final_message = if final_message.trim() == SILENT {
                    String::new()
                } else {
                    final_message
                };
                // 纯转述回合（本轮没调工具）里，模型改写丢掉了后台产出的卡片围栏：
                // 确定性补回，保证对话里也能看到与任务详情一致的卡片。
                let relay = if !tool_started.load(std::sync::atomic::Ordering::Relaxed)
                    && !has_card_fence(&final_message)
                {
                    relay_card_fences(rt, bot, trigger.seq)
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
    // 回合失败不打断主流程：外层 `chat_turn` 已落下一条 feed 错误行（取消除外），
    // 这里只把结果透回去，调用方照常忽略。
    out.map(|_| ())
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

/// Chat Agent 的上下文历史：最近 [`CHAT_HISTORY_ROWS`] 行（升序）。
/// event 行以 user 形态回喂（带 `[后台…]` 头，模型能分清谁在说话）；
/// `upto` 之后的行排除（本回合触发内容作为 `message` 单独喂，不重复）。
fn build_history(rt: &Arc<Runtime>, bot: &str, upto: Option<i64>) -> Result<Vec<(String, String)>> {
    let rows = rt.store.recent_chat_messages(bot, CHAT_HISTORY_ROWS)?;
    let mut out = Vec::new();
    for m in rows {
        if let Some(u) = upto {
            if m.seq >= u {
                continue;
            }
        }
        let role = if m.role == "assistant" {
            "assistant"
        } else {
            "user"
        };
        out.push((role.to_string(), m.text));
    }
    Ok(out)
}

/// 系统提示词：前台规则 + Soul（按 bot 归属，与后台任务同口径）+ 后台状态摘要。
fn build_system(rt: &Arc<Runtime>, bot: &str, focus_task: &Option<String>) -> String {
    let mut sp = String::from(CHAT_RULES);
    if let Ok(Some(soul)) = rt.store.soul_get(bot) {
        if !soul.trim().is_empty() {
            sp.push_str(&format!(
                "\n\n## 你的 Soul（人格底稿；与我对话时保持一致）\n\n{soul}"
            ));
        }
    }
    sp.push_str(&format!(
        "\n\n## 后台状态（实时摘要，供判断与转述）\n\n{}",
        background_digest(rt, bot)
    ));
    if let Some(tid) = focus_task {
        sp.push_str(&format!(
            "\n\n当前焦点后台任务：{tid}（本回合由任务页发起）"
        ));
    }
    sp
}

/// 后台状态摘要：该 bot 的活跃任务 + 最近事件（工具步骤 / 消息预览 =
/// 后台「思维链」的可读投影）+ 排队中的用户消息。没有活跃任务也要说明。
fn background_digest(rt: &Arc<Runtime>, bot: &str) -> String {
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
        .collect();
    if active.is_empty() {
        return "后台当前没有进行中的任务。".to_string();
    }
    let mut s = String::from("后台进行中的任务：\n");
    for t in active {
        s.push_str(&format!(
            "- [{}] {}（状态 {}）\n",
            t.id,
            crate::util::truncate(&t.title, 60),
            t.state.as_str()
        ));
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
                "    另有 {q} 条用户消息在排队（当前轮结束后自动继续）\n"
            ));
        }
    }
    s
}

/// 任务标题是否属于该 bot（`bot:<id>:` 前缀；bot=default 匹配无前缀任务）。
fn same_bot(title: &str, bot: &str) -> bool {
    match super::bot_id_from_title(title) {
        Some(id) => id == bot,
        None => bot == "default",
    }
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
