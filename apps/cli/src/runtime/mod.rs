//! Runtime 编排：把 store / policy / approval / tools / model / session 串成一条业务流水。
//!
//! 这里是 `apps/cli` 的**主干**：`pally run`、`pally serve` 与各子命令全部调用同一组函数，
//! 不得各自复制逻辑（`TECH_STACK.md` §1.5）。

use std::collections::HashMap;
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::Arc;

use tokio_util::sync::CancellationToken;

use crate::approval::Service as ApprovalService;
use crate::config::Config;
use crate::engine::{LoopEvent, RunConfig};
use crate::error::{Error, Result};
use crate::model::{self, ModelSpec};
use crate::policy::{Action, ApprovalMode, Decision, Engine};
use crate::runtime::task::{EventKind, Task, TaskState};
use crate::secret::{SecretKind, Store as SecretStore};
use crate::session::Sessions;
use crate::store::Store;
use crate::tools::{EchoTool, ExecOutcome, ExecRequest, Executor, Registry};
use crate::util::now_ms;

pub mod ask;
pub mod chat;
pub mod run;
pub mod scheduler;
pub mod task;

/// 运行中任务的取消令牌表（task_id → signal）。
///
/// `run_task` 注册、结束后移除；`cancel_task` 据此真正中止运行中的 agent。
/// `tools::Executor` 也读它，把取消信号传给正在执行的工具。
pub type SignalMap = std::sync::Mutex<HashMap<String, CancellationToken>>;

/// 运行期注册表的收尾守卫：早退（`?` / `return`）也必须清掉 signal / steering。
/// 显式续跑前调用 `dismiss()`，避免把旧信号带进下一轮。
struct RunCleanup<'a> {
    runtime: Option<&'a Runtime>,
    task_id: String,
}

impl RunCleanup<'_> {
    fn dismiss(&mut self) {
        if let Some(rt) = self.runtime.take() {
            rt.remove_signal(&self.task_id);
            // 未答的 ask_user 问题随 run 收尾清理（oneshot 丢弃 = 工具收到关闭）。
            rt.ask_hub.sweep_task(&self.task_id);
        }
    }
}

impl Drop for RunCleanup<'_> {
    fn drop(&mut self) {
        self.dismiss();
    }
}

/// 运行时句柄。构造一次，全局共享。
pub struct Runtime {
    pub config: Config,
    pub store: Store,
    pub sessions: Sessions,
    pub approvals: ApprovalService,
    /// 协作业务层；本机 REST 与桌面/iOS typed bridge 共用此实例。
    pub collaboration: Arc<crate::collaboration::CollaborationService>,
    pub executor: Arc<Executor>,
    pub secrets: SecretStore,
    pub registry: Arc<Registry>,
    /// 本机连接器授权（Apple Mail / Calendar / Reminders）。
    pub connectors: Arc<crate::connectors::Connectors>,
    /// 定位取用（ADR-0043）：工具落请求、宿主原生取位回传；只在本机内存里停几秒。
    pub location: Arc<crate::location::LocationBridge>,
    /// 飞书 / Lark IM 连接器（凭据在 Keychain；消息走官方 API）。
    pub im: Arc<crate::im::ImManager>,
    /// 运行中任务的取消令牌表。
    pub signals: Arc<SignalMap>,
    /// `pally run --offline` 的离线标记；serve / CLI 入口在打开 Runtime 后设置。
    offline: std::sync::atomic::AtomicBool,
    /// 双 Agent 前台（ADR-0033）：对话 feed、Queue 队列、steering 通道、回合串行化。
    pub chat: Arc<chat::ChatHub>,
    /// 双 Agent 标记：由对话派发（chat_send）的任务会把每轮产出汇报给前台。
    /// CLI 直建任务不在此表里（不进对话 feed）。
    dual_tasks: std::sync::Mutex<std::collections::HashSet<String>>,
    /// ask_user 的问答枢纽（Pally Kit，ADR-0047）：工具开问题，宿主桥
    /// 快照 `asks` 段与 `/v1/ask/*` 端点消费。
    pub ask_hub: Arc<ask::AskHub>,
    /// 实例密钥：签发/校验连接票据（P0.12）。与 ipc.token 互相独立。
    instance_key: Vec<u8>,
    /// 本次运行时的主 token（owner / 本机路径）。`serve` 把它写进 ipc.json。
    pub instance_token: String,
    /// 模型配置导入 / `pally model use` 的免重启覆盖（None = 用 config.toml）。
    pub model_override: std::sync::Mutex<Option<crate::model::ModelSelection>>,
    /// 本机原生助理管理页当前选择的会话上下文；CRUD 请求体不能覆盖它。
    current_agent_context: std::sync::Mutex<Option<String>>,
    /// 审批模式句柄（与 `Executor` 里的 Policy Engine 共享，切换免重启）。
    policy_mode: Arc<AtomicU8>,
    /// 通知偏好（`[proactive]` 的运行时覆盖）：设置页保存后立即生效，免重启。
    notify_prefs: std::sync::Mutex<crate::config::NotificationSettings>,
    /// Relay 出站隧道当前运行态（仅用于诊断快照，不持久化）。
    pub relay_state: AtomicU8,
}

/// 连接票据有效期。短期：泄露窗口以分钟计，撤销靠 `device revoke`。
pub const TICKET_TTL_SECS: i64 = 900;

impl Runtime {
    /// 打开运行时；启动时做一次恢复扫描（不自动重放副作用）。
    pub fn open(config: Config) -> Result<Self> {
        let store = Store::open(config.db_path())?;
        let collaboration = Arc::new(crate::collaboration::CollaborationService::new(
            store.clone(),
        ));
        let sessions = Sessions::new(config.sessions_dir())?;
        let approvals = ApprovalService::new(store.clone());

        // 启动清理：过期审批一律标记（不允许「挂着永远有效」）。
        let swept = approvals.sweep_expired(crate::util::now_ms())?;
        if swept > 0 {
            tracing::info!(target: "pally::runtime", count = swept, "启动时清理过期审批");
        }

        // Run/Step 恢复先落库：dispatched 的非幂等写一律 uncertain；安全读/明确幂等写可准备续跑。
        let reconciled_steps = store.reconcile_interrupted_runs()?;
        if reconciled_steps > 0 {
            tracing::warn!(target: "pally::runtime", count = reconciled_steps, "启动时已核对中断的 Run 步骤；未知写操作不会自动重发");
        }

        // 恢复扫描：上一进程的残留分三类处理，都不自动重放副作用。
        //
        // - `running` → `interrupted`（崩溃残留，需人工 `pally task resume|abandon`）。
        // - `waiting_approval` → `interrupted`（ADR-0047）：loop 路径的审批等待
        //   是 in-flight 的——run 活着才等待；进程重启即等待中断，转回可恢复态。
        //   审批行保留：resume 重跑时同绑定未决请求复用、再次等待（NFR-REL-2
        //   的「重启即丢审批」由审批行持久化保证，不靠任务状态）。
        // - **无 DAG 父依赖**的 `queued` → `timed_out`（排队超时）：执行是进程内
        //   显式调用（`run_task`），没有跨进程的持久队列 runner——队列随进程消亡，
        //   这些行永远不会被拾起，不能永远挂在任务列表里冒充「排队中」。
        //   有父依赖的 queued 子任务是合法的跨进程等待（上游 interrupted 不传播，
        //   见 scheduler），原样保留。
        let mut interrupted = 0usize;
        let mut queue_orphaned = 0usize;
        for task in store.list_tasks(None)? {
            match task.state {
                TaskState::Running | TaskState::WaitingApproval => {
                    if store.transition(&task.id, TaskState::Interrupted).is_ok() {
                        interrupted += 1;
                    }
                }
                TaskState::Queued => {
                    let orphaned = store.task_parents(&task.id)?.is_empty();
                    if orphaned && store.transition(&task.id, TaskState::TimedOut).is_ok() {
                        queue_orphaned += 1;
                    }
                }
                _ => {}
            }
        }
        if interrupted > 0 {
            tracing::warn!(
                target: "pally::runtime",
                count = interrupted,
                "有任务在上次运行中被中断；不会自动重放，需人工 `pally task resume|abandon`"
            );
        }
        if queue_orphaned > 0 {
            tracing::warn!(
                target: "pally::runtime",
                count = queue_orphaned,
                "上次进程遗留的孤儿排队任务已标记 timed_out（队列随进程消亡，不会自动重放）"
            );
        }

        // 取消令牌表：run_task 注册、cancel_task 唤醒；Executor 借用同一份。
        let signals: Arc<SignalMap> = Arc::new(std::sync::Mutex::new(HashMap::new()));
        let connectors = Arc::new(crate::connectors::Connectors::load(&config.data_dir)?);
        let im = Arc::new(crate::im::ImManager::load(&config.data_dir)?);
        let location = Arc::new(crate::location::LocationBridge::new());
        let registry = Arc::new(Self::build_registry(
            &config,
            &connectors,
            &store,
            &location,
        ));
        let policy_mode = Arc::new(AtomicU8::new(
            ApprovalMode::parse(&config.approval_mode)
                .unwrap_or(ApprovalMode::Ask)
                .code(),
        ));
        let policy = Engine::permissive_local()
            .with_work_dir(&config.work_dir)
            .with_approval_mode(Arc::clone(&policy_mode));
        let executor = Arc::new(Executor::new(
            Arc::clone(&registry),
            policy,
            approval_handle(&approvals),
            store.clone(),
            Arc::clone(&signals),
            config.log_body,
        ));

        // 双 Agent 前台枢纽（ADR-0033）：与 signals / approvals 共享。
        let chat = Arc::new(chat::ChatHub::new(&store, &sessions, &signals, &approvals));
        let dual_tasks = std::sync::Mutex::new(std::collections::HashSet::new());
        let ask_hub = Arc::new(ask::AskHub::new());
        let notify_prefs =
            std::sync::Mutex::new(crate::config::NotificationSettings::from(&config.proactive));
        let runtime = Self {
            // 先取 data_dir 再移动 config（字段求值按书写顺序）。
            instance_key: crate::device::load_or_create_instance_key(&config.data_dir)?,
            config,
            store,
            collaboration,
            sessions,
            approvals,
            executor,
            secrets: SecretStore::open(SecretKind::ModelApiKey)?,
            registry,
            offline: std::sync::atomic::AtomicBool::new(false),
            connectors,
            im,
            location,
            signals,
            chat,
            dual_tasks,
            ask_hub,
            instance_token: uuid::Uuid::now_v7().to_string(),
            model_override: std::sync::Mutex::new(None),
            current_agent_context: std::sync::Mutex::new(None),
            policy_mode,
            notify_prefs,
            relay_state: AtomicU8::new(0),
        };
        let runtime = Arc::new(runtime);
        // IM 监听任务回填运行时弱引用：入站消息据此走绑定助理的聊天管线自动回复。
        runtime.im.bind_runtime(Arc::downgrade(&runtime));
        Ok(Arc::into_inner(runtime).expect("Runtime 构造后无其他强引用"))
    }

    /// 当前通知偏好（先看运行时覆盖，锁中毒时回落启动时的 config）。
    pub fn notification_settings(&self) -> crate::config::NotificationSettings {
        self.notify_prefs
            .lock()
            .map(|g| *g)
            .unwrap_or_else(|e| *e.into_inner())
    }

    /// 更新内存里的通知偏好；持久化由调用方（设置端点）先写 `config.toml`。
    pub fn set_notification_settings(&self, next: crate::config::NotificationSettings) {
        match self.notify_prefs.lock() {
            Ok(mut g) => *g = next,
            Err(e) => *e.into_inner() = next,
        }
    }

    /// 当前审批模式（`ask` / `allow_all`）。
    pub fn approval_mode(&self) -> ApprovalMode {
        ApprovalMode::from_code(self.policy_mode.load(Ordering::Relaxed))
    }

    /// 设置委派子任务的离线标记（与 serve / `pally run --offline` 同源）。
    pub fn set_offline(&self, offline: bool) {
        self.offline
            .store(offline, std::sync::atomic::Ordering::Relaxed);
    }

    pub fn is_offline(&self) -> bool {
        self.offline.load(std::sync::atomic::Ordering::Relaxed)
    }

    /// 由 native-only agent.register 建立当前助理上下文；只接受服务端已登记的 ID。
    pub fn select_agent_context(&self, agent_id: &str) -> Result<()> {
        if agent_id == crate::store::LEGACY_SHARED_AGENT_ID
            || !self.store.agent_is_registered(agent_id)?
        {
            return Err(Error::store("助理未登记或 ID 无效"));
        }
        *self
            .current_agent_context
            .lock()
            .map_err(|_| Error::store("当前助理会话锁不可用"))? = Some(agent_id.to_string());
        Ok(())
    }

    /// 读取当前原生会话助理；管理 API 必须以此值而非请求体作为数据归属。
    pub fn active_agent_context(&self) -> Result<String> {
        self.current_agent_context
            .lock()
            .map_err(|_| Error::store("当前助理会话锁不可用"))?
            .clone()
            .ok_or_else(|| Error::store("当前会话尚未选择助理"))
    }

    /// 任务生效的工作目录：任务行钉扎的 `work_dir` 优先，缺省回落全局 `config.work_dir`。
    pub fn effective_work_dir(&self, task: &Task) -> std::path::PathBuf {
        task.work_dir
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| self.config.work_dir.clone())
    }

    /// 助理当前生效的工作目录：已绑定目录优先，缺省回落全局 `config.work_dir`。
    pub fn effective_work_dir_for_bot(&self, bot_id: &str) -> std::path::PathBuf {
        self.store
            .agent_get_work_dir(bot_id)
            .ok()
            .flatten()
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| self.config.work_dir.clone())
    }

    /// 查询单个助理绑定的自定义工作目录（`None` = 使用默认工作区）。
    pub fn agent_work_dir(&self, agent_id: &str) -> Result<Option<String>> {
        self.store.agent_get_work_dir(agent_id)
    }

    /// 绑定或重置单个助理的工作目录（仅限原生界面调用）。
    ///
    /// - `None` 或空白字符串 = 重置回默认工作区（清空 `agents.work_dir`）。
    /// - 非空路径必须为绝对路径、通过 `Config::validate_work_dir` 安全校验、
    ///   且目标目录必须已存在；规范化后再次校验，防止符号链接穿透到系统目录或 `data_dir`。
    pub fn set_agent_work_dir(
        &self,
        agent_id: &str,
        work_dir: Option<&str>,
    ) -> Result<Option<String>> {
        let id = agent_id.trim();
        if id.is_empty() || id == crate::store::LEGACY_SHARED_AGENT_ID {
            return Err(Error::config("助理 ID 不能为空或使用保留标识"));
        }
        let Some(raw) = work_dir.map(str::trim).filter(|s| !s.is_empty()) else {
            self.store.agent_set_work_dir(id, None)?;
            let _ = self
                .store
                .append_system_note(&format!("助理 {id} 已重置为默认工作区"));
            return Ok(None);
        };
        let candidate = std::path::Path::new(raw);
        if !candidate.is_absolute() {
            return Err(Error::config("工作目录必须是绝对路径"));
        }
        Config::validate_work_dir(candidate, &self.config.data_dir)?;
        if !candidate.is_dir() {
            return Err(Error::config(format!(
                "工作目录不存在或不是文件夹：{}",
                candidate.display()
            )));
        }
        let canon = std::fs::canonicalize(candidate)
            .map_err(|e| Error::config(format!("无法规范化工作目录：{e}")))?;
        Config::validate_work_dir(&canon, &self.config.data_dir)?;
        let canon_str = canon.to_string_lossy().to_string();
        self.store.agent_set_work_dir(id, Some(&canon_str))?;
        let _ = self
            .store
            .append_system_note(&format!("助理 {id} 工作区已切换为：{canon_str}"));
        Ok(Some(canon_str))
    }

    /// 切换审批模式：先持久化到 config.toml，成功后才改运行时句柄——
    /// 写盘失败时不能出现「界面显示已切换、重启又变回去」。
    pub fn set_approval_mode(&self, mode: &str) -> Result<ApprovalMode> {
        let parsed = ApprovalMode::parse(mode)
            .ok_or_else(|| Error::config(format!("未知审批模式：{mode}")))?;
        Config::save_approval_mode(&self.config.data_dir, parsed.as_str())?;
        self.policy_mode.store(parsed.code(), Ordering::Relaxed);
        tracing::info!(target: "pally::runtime", mode = parsed.as_str(), "审批模式已切换");
        Ok(parsed)
    }

    /// serve 侧的 LoopEvent → task_events 落库（工具步骤 / 消息预览；Delta 不落，
    /// NFR-PRIV-1）。`task.run` / `task.chat` / `task.continue` 三个入口共用一份口径。
    pub fn record_loop_event(store: &Store, task_id: &str, ev: &LoopEvent) {
        match ev {
            LoopEvent::ToolStarted { tool, .. } => {
                let _ = store.append_event(
                    task_id,
                    EventKind::ToolStarted {
                        tool: tool.clone(),
                        idempotency_key: format!("{task_id}:tool"),
                        params_hash: String::new(),
                    },
                );
            }
            LoopEvent::ToolFinished { tool, ok, .. } => {
                let _ = store.append_event(
                    task_id,
                    EventKind::ToolFinished {
                        tool: tool.clone(),
                        ok: *ok,
                        idempotency_key: format!("{task_id}:tool"),
                    },
                );
            }
            LoopEvent::Message { role, text } => {
                let _ = store.append_event(
                    task_id,
                    EventKind::AgentMessage {
                        role: role.clone(),
                        preview: text.chars().take(200).collect(),
                    },
                );
            }
            _ => {}
        }
    }

    /// 登记一个「双 Agent 模式」任务（经 `chat.send` 派发）。
    pub fn mark_dual(&self, task_id: &str) {
        if let Ok(mut m) = self.dual_tasks.lock() {
            m.insert(task_id.to_string());
        }
    }

    /// 该任务是否走双 Agent 模式（产出按「汇报」路由给前台）。
    pub fn is_dual(&self, task_id: &str) -> bool {
        self.dual_tasks
            .lock()
            .map(|m| m.contains(task_id))
            .unwrap_or(false)
    }

    /// 任务终态后移除双 Agent 标记，避免 `dual_tasks` 随运行时间无限增长。
    pub fn unmark_dual(&self, task_id: &str) {
        if let Ok(mut m) = self.dual_tasks.lock() {
            m.remove(task_id);
        }
    }

    /// 双 Agent 新建后台任务时的近期对话上下文：从 `chat_messages` 取最近记录，
    /// 截掉本次触发的 `prompt` 本身及其之后并发产生的前台接话，避免重复与干扰。
    fn dual_chat_history(&self, title: &str, prompt: &str) -> Vec<(String, String)> {
        let bot = bot_id_from_title(title).unwrap_or_else(|| "default".to_string());
        let Ok(rows) = self.store.recent_chat_messages(&bot, 20) else {
            return Vec::new();
        };
        let cutoff = rows
            .iter()
            .rposition(|m| m.role == "user" && m.text == prompt)
            .unwrap_or(rows.len());
        rows[..cutoff]
            .iter()
            .map(|m| {
                let role = match m.role.as_str() {
                    "assistant" => "assistant",
                    "event" => "event",
                    _ => "user",
                };
                (role.to_string(), m.text.clone())
            })
            .collect()
    }

    /// 给 serve 入口用的 observer：把 LoopEvent 落进 task_events（见
    /// [`Runtime::record_loop_event`]）。
    pub fn loop_observer(&self, task_id: &str) -> Arc<dyn Fn(LoopEvent) + Send + Sync> {
        let store = self.store.clone();
        let tid = task_id.to_string();
        Arc::new(move |ev| Self::record_loop_event(&store, &tid, &ev))
    }

    /// 当前模型选择：覆盖优先，缺省回落 config.toml。
    pub fn model_selection(&self) -> crate::model::ModelSelection {
        if let Ok(g) = self.model_override.lock() {
            if let Some(sel) = g.as_ref() {
                return sel.clone();
            }
        }
        crate::model::ModelSelection {
            provider: self.config.model_provider.clone(),
            id: self.config.model_id.clone(),
            base_url: if self.config.model_base_url.is_empty() {
                None
            } else {
                Some(self.config.model_base_url.clone())
            },
            // 全局默认没有单独的窗口行；model_source_for 会按同一 provider/model
            // 的导入档案补上（导入时随模型数据迁来）。
            context_window: None,
        }
    }

    /// 全局默认对应的导入档案窗口：config 里的 provider/model/base_url 与
    /// `model_profiles` 行天然同源（导入时同时写两处），按它回查即可。
    fn window_for_selection(&self, sel: &crate::model::ModelSelection) -> Option<u64> {
        let profiles = self.store.list_model_profiles().ok()?;
        let p = profiles
            .iter()
            .find(|p| p.provider == sel.provider && p.model == sel.id && p.base_url == sel.base_url)
            // config.toml 手改过的端点只差尾斜杠时仍认同一条建档。
            .or_else(|| {
                profiles
                    .iter()
                    .find(|p| p.provider == sel.provider && p.model == sel.id)
            })?;
        let known = p
            .context_window
            .and_then(|w| u64::try_from(w).ok())
            .filter(|w| *w > 0);
        let window = known.or_else(|| {
            // 老档（v28 之前导入）第一次解析时回查来源配置并回填，之后直接用库里值。
            let derived = crate::model::import::context_window_for_profile(&p.id)?;
            if let Ok(w) = i64::try_from(derived) {
                let _ = self.store.set_model_profile_context_window(&p.id, w);
            }
            Some(derived)
        })?;
        // 同一模型的老用量行还没有窗口：补上，重启后不先显示一次 128K。
        if let Ok(w) = i64::try_from(window) {
            let _ = self.store.backfill_usage_context_window(&p.model, w);
        }
        Some(window)
    }

    /// 任务级模型来源：`profile = None` 走全局默认（config.toml / 运行时覆盖 +
    /// 主 Key 槽）；`Some(id)` 走对应模型 Profile（v19 `model_profiles` 表，
    /// Key 在 Keychain 命名条目 `model-api-key:<id>`）。
    ///
    /// profile 不存在或缺 Key 都**显式失败**、不静默回落默认——回落会让
    /// 「这个助理明明换了模型」悄悄跑在默认模型上（与 `model::resolve` 同纪律）。
    fn model_source_for(
        &self,
        profile: Option<&str>,
    ) -> Result<(crate::model::ModelSelection, SecretStore)> {
        match profile {
            None => {
                let mut sel = self.model_selection();
                if sel.context_window.is_none() {
                    sel.context_window = self.window_for_selection(&sel);
                }
                Ok((sel, SecretStore::open(SecretKind::ModelApiKey)?))
            }
            Some(id) => {
                let p = self
                    .store
                    .get_model_profile(id)?
                    .ok_or_else(|| Error::config(format!("模型 Profile「{id}」不存在")))?;
                // v28 之前导入的老档没有落库窗口：按 profile id 回查来源配置补上，
                // 并回填本行（下次直接用，不再读外部配置）。
                let context_window = p
                    .context_window
                    .and_then(|w| u64::try_from(w).ok())
                    .filter(|w| *w > 0)
                    .or_else(|| {
                        let derived = crate::model::import::context_window_for_profile(id)?;
                        if let Ok(w) = i64::try_from(derived) {
                            let _ = self.store.set_model_profile_context_window(id, w);
                        }
                        Some(derived)
                    });
                if let Some(w) = context_window.and_then(|w| i64::try_from(w).ok()) {
                    let _ = self.store.backfill_usage_context_window(&p.model, w);
                }
                let slot = SecretStore::open_named(&format!("model-api-key:{id}"))?;
                Ok((
                    crate::model::ModelSelection {
                        provider: p.provider,
                        id: p.model,
                        base_url: p.base_url,
                        context_window,
                    },
                    slot,
                ))
            }
        }
    }

    /// 全部模型 Profile + 当前全局默认（API 视图；均不含密钥）。
    pub fn model_profiles(&self) -> Result<crate::api::ModelProfilesView> {
        Ok(crate::api::ModelProfilesView {
            default: (&self.model_selection()).into(),
            profiles: self.store.list_model_profiles()?,
        })
    }

    /// 模型配置一键导入：扫本机其他工具（pi / OpenCode / Codex）的模型配置。
    /// 结果**不含密钥**，可安全展示。
    pub fn scan_model_imports(&self) -> Result<Vec<crate::model::import::ImportCandidate>> {
        Ok(crate::model::import::scan())
    }

    /// 应用一条导入：**总是**建档（Key 入命名条目 + upsert `model_profiles` 行），
    /// 供各助理各自指派；`set_default = true` 时再走原有全局切换（Key 入主槽、
    /// 写 config.toml 三行、设运行时覆盖）。`false` 只建档不动全局——
    /// 助理卡片里「给这个助理加模型」用的就是它。
    pub fn apply_model_import(
        &self,
        id: &str,
        set_default: bool,
    ) -> Result<crate::model::ModelSelection> {
        let cand = crate::model::import::scan()
            .into_iter()
            .find(|c| c.id == id)
            .ok_or_else(|| Error::config(format!("找不到可导入的配置：{id}")))?;
        if !cand.has_key {
            return Err(Error::config(format!(
                "{}（{}）没有可用的 API Key",
                cand.source, cand.provider
            )));
        }

        // 建档：Key 写命名条目（`model-api-key:<profile_id>`）+ upsert 表行。
        let key = crate::model::import::resolve_key(&cand)?;
        let slot = SecretStore::open_named(&format!("model-api-key:{}", cand.id))?;
        slot.set_named(&key)?;
        let sel = crate::model::ModelSelection {
            provider: crate::model::import::wire_provider(&cand.api).to_string(),
            id: cand.model.clone(),
            base_url: Some(cand.base_url.clone()),
            context_window: cand.context_window,
        };
        self.store
            .upsert_model_profile(&crate::model::ModelProfile {
                id: cand.id.clone(),
                provider: sel.provider.clone(),
                model: cand.model.clone(),
                base_url: Some(cand.base_url.clone()),
                label: cand.model_label.clone(),
                context_window: cand.context_window.and_then(|w| i64::try_from(w).ok()),
                created_at: now_ms(),
            })?;

        if set_default {
            let applied = crate::model::import::apply(&cand, &self.config.data_dir)?;
            if let Ok(mut g) = self.model_override.lock() {
                *g = Some(applied);
            }
        }
        tracing::info!(target: "pally::runtime", source = %cand.source, model = %sel.id, set_default, "已导入模型配置（BYOK 口径）");
        Ok(sel)
    }

    /// 跨 agent 扩展导入：扫本机其他 agent 装的 skill / MCP 配置。
    /// 结果**不含密钥值**，可安全展示。
    pub fn scan_ext_imports(&self) -> Result<Vec<crate::ext_import::Candidate>> {
        Ok(crate::ext_import::scan(&self.config.data_dir))
    }

    /// 应用一条扩展导入：skill 软链迁移 / MCP 合并进 mcp.json；只增不覆盖。
    pub fn apply_ext_import(&self, id: &str) -> Result<crate::ext_import::Applied> {
        crate::ext_import::apply(&self.config.data_dir, id)
    }

    /// 注册内建工具集（read/write/edit/bash/grep/find/ls）——经 `loop/` 适配。
    fn build_registry(
        config: &Config,
        connectors: &Arc<crate::connectors::Connectors>,
        store: &crate::store::Store,
        location: &Arc<crate::location::LocationBridge>,
    ) -> Registry {
        let mut reg = Registry::new();
        for runner in crate::engine::builtin_toolset(&config.work_dir) {
            reg.register(runner, true);
        }
        reg.register(Arc::new(EchoTool), true);
        // 本机梗库：前台按消息自动注入、后台用 meme_lookup 按需查词（只读 R0）。
        reg.register(
            Arc::new(crate::tools::meme::MemeLookupTool::new(
                config.data_dir.clone(),
            )),
            true,
        );
        // 技能说明按需读取（只读 R0）：目录只列名称与适用场景，需要时再读完整正文。
        reg.register(
            Arc::new(crate::tools::skill::SkillReadTool::new(
                config.data_dir.clone(),
            )),
            true,
        );
        // Craft（ADR-0037）：把工作区里的 TSX 界面编成宿主可**原地加载**的产物。
        // 只读 `craft/<id>/` 源、只写同目录 `build/`，风险 R1（`craft.build`）。
        reg.register(
            Arc::new(crate::tools::craft::CraftBuildTool::new(
                config.work_dir.clone(),
            )),
            true,
        );
        // Apple 本机连接器按需读（P1.12）：照片 / 音乐 / 备忘录元数据，R1。
        reg.register(Arc::new(crate::tools::photos::PhotosRecentTool), true);
        reg.register(Arc::new(crate::tools::music::MusicNowPlayingTool), true);
        reg.register(Arc::new(crate::tools::notes::NotesListTool), true);
        // 心情参考（P1.12）：读 health_samples 对照个人基线；数据由 iOS 壳推。R1。
        reg.register(Arc::new(crate::tools::health::MoodTool::new(store)), true);
        // 当前定位（ADR-0043）：CLI 落请求，宿主原生取位（CoreLocation /
        // CLLocationManager）回传；拿不到就如实说。R1（`location.read`）。
        reg.register(
            Arc::new(crate::tools::location::LocationCurrentTool::new(
                Arc::clone(location),
            )),
            true,
        );
        // 静息心率 / 睡眠时长参考（P1.12 余项「心率 / 睡眠同一管线」）：同一张
        // health_samples 表按指标读，对照个人基线。R1。
        reg.register(
            Arc::new(crate::tools::health::RestingHrTool::new(store)),
            true,
        );
        reg.register(Arc::new(crate::tools::health::SleepTool::new(store)), true);
        // 健康样本文件导入（P1.12）：佳明/华米等厂商导出 CSV，路径限 work_dir。R1。
        reg.register(
            Arc::new(crate::tools::health::HealthImportTool::new(
                store,
                config.work_dir.clone(),
            )),
            true,
        );
        // 消费记账（P1.12）：账本内容全部来自用户发的账单。R1。
        reg.register(
            Arc::new(crate::tools::spend::SpendLogTool::new(store)),
            true,
        );
        reg.register(
            Arc::new(crate::tools::spend::SpendSummaryTool::new(store)),
            true,
        );
        for runner in crate::tools::mail::mail_toolset(Arc::clone(connectors)) {
            reg.register(
                Arc::new(crate::tools::ConnectorGate {
                    inner: runner,
                    connectors: Arc::clone(connectors),
                    connector: "mail",
                }),
                false,
            );
        }
        // 提醒事项 / 日历按需读 + 受控写（P1.12）：读 R1（connector.read），
        // 写 R2（connector.write / calendar.write，首次用上这两个策略槽位）。
        // 写工具 retryable=false——结果未知不自动重放（G-3），与 mail 同口径。
        // 全部过 ConnectorGate：用户没在设置里连接器就拿不到工具。
        reg.register(
            Arc::new(crate::tools::ConnectorGate {
                inner: Arc::new(crate::tools::reminders::RemindersListTool),
                connectors: Arc::clone(connectors),
                connector: "reminders",
            }),
            true,
        );
        reg.register(
            Arc::new(crate::tools::ConnectorGate {
                inner: Arc::new(crate::tools::calendar::CalendarTodayTool),
                connectors: Arc::clone(connectors),
                connector: "calendar",
            }),
            true,
        );
        reg.register(
            Arc::new(crate::tools::ConnectorGate {
                inner: Arc::new(crate::tools::reminders::ReminderAddTool),
                connectors: Arc::clone(connectors),
                connector: "reminders",
            }),
            false,
        );
        reg.register(
            Arc::new(crate::tools::ConnectorGate {
                inner: Arc::new(crate::tools::calendar::CalendarAddTool),
                connectors: Arc::clone(connectors),
                connector: "calendar",
            }),
            false,
        );
        // 产品级插件的工具（ADR-0014）：与内建同路，风险下限只能抬不能压。
        for (owner, t) in crate::plugin::installed().tools() {
            tracing::debug!(target: "pally::plugin", plugin = %owner, tool = %t.runner.name(), "注册插件工具");
            reg.register_with_floor(t.runner, t.retryable, t.risk_floor);
        }
        // MCP：外挂工具，首次要用工具时才连（见 `Registry::set_extern_source`）。
        let data_dir = config.data_dir.clone();
        reg.set_extern_source(Box::new(move || crate::mcp::toolset(&data_dir)));
        reg
    }

    /// 一次运行的准入上下文（ADR-0047）：hook 判定 + bridge 记账共用。
    /// loop 路径的放行权威在 octet 准入钩子（`engine::PolicyHook`），
    /// 判定内容与本 Executor 的 policy / approvals / store 同源。
    fn admission_for(&self, task_id: &str) -> crate::engine::RunAdmission {
        crate::engine::RunAdmission {
            task_id: task_id.to_string(),
            executor: Arc::clone(&self.executor),
        }
    }

    /// **任务级工具**（不在全局 Registry：注册时机才拿得到任务上下文）。
    /// 唯一真源——`toolset_for` 发给模型（经 hook 准入 + bridge 记账），
    /// `runner_for` 用同一份在审批后 / `pally tool` 时重建 runner。
    fn task_scoped_tools(
        &self,
        task_id: &str,
        title: &str,
        project_id: Option<&str>,
        work_dir: Option<&str>,
    ) -> Vec<Arc<dyn crate::engine::ToolRunner>> {
        let mut tools: Vec<Arc<dyn crate::engine::ToolRunner>> = Vec::new();
        if let Some(wd_str) = work_dir.map(str::trim).filter(|s| !s.is_empty()) {
            let wd = std::path::PathBuf::from(wd_str);
            if wd != self.config.work_dir {
                tools.extend(crate::engine::builtin_toolset(&wd));
                tools.push(Arc::new(crate::tools::craft::CraftBuildTool::new(
                    wd.clone(),
                )));
                tools.push(Arc::new(crate::tools::health::HealthImportTool::new(
                    &self.store,
                    wd,
                )));
            }
        }
        if let Some(bid) = bot_id_from_title(title) {
            if self.store.agent_register(&bid, "").is_ok() {
                tools.push(Arc::new(crate::tools::memory::MemorySaveTool::for_agent(
                    &self.store,
                    &bid,
                    task_id,
                )));
                tools.push(Arc::new(crate::tools::memory::MemorySearchTool::for_agent(
                    &self.store,
                    &bid,
                )));
                tools.push(Arc::new(crate::tools::memory::MemoryDeleteTool::for_agent(
                    &self.store,
                    &bid,
                )));
            }
            tools.push(Arc::new(crate::tools::soul::SoulNoteTool::new(
                &self.store,
                &bid,
            )));
        }
        if let Some(pid) = project_id {
            tools.push(Arc::new(crate::tools::project::ProjectNoteTool::new(
                &self.store,
                pid,
            )));
        }
        tools
    }

    /// 一个任务能用的 runner：先任务级工具，再全局注册表。模型的工具列表、
    /// `pally tool`、审批批准后的执行都按它解析（三处同一份，不各写一遍）。
    fn runner_for(&self, task: &Task, tool: &str) -> Option<Arc<dyn crate::engine::ToolRunner>> {
        self.task_scoped_tools(
            &task.id,
            &task.title,
            task.project_id.as_deref(),
            task.work_dir.as_deref(),
        )
        .into_iter()
        .find(|r| r.name() == tool)
        .or_else(|| self.registry.get(tool).cloned())
    }

    /// 任务级工具集 = 全局注册表 + [`Self::task_scoped_tools`]（同名工具由任务级
    /// 目录绑定实例覆盖全局默认实例）。策略与审批在 octet 准入钩子
    /// （`engine::PolicyHook`，ADR-0047）判定，记账经 `ToolBridge` →
    /// `Executor::execute_admitted_with_logical_id`（与直调路径同源）。
    fn toolset_for(
        &self,
        task_id: &str,
        title: &str,
        project_id: Option<&str>,
        work_dir: Option<&str>,
    ) -> Vec<Arc<dyn crate::engine::ToolRunner>> {
        let scoped = self.task_scoped_tools(task_id, title, project_id, work_dir);
        let overridden: std::collections::HashSet<&str> = scoped.iter().map(|r| r.name()).collect();
        let mut tools: Vec<Arc<dyn crate::engine::ToolRunner>> = self
            .registry
            .all()
            .into_iter()
            .filter(|r| !overridden.contains(r.name()))
            .collect();
        tools.extend(scoped);
        tools
    }

    /// 带项目共享上下文、Soul 与相关长期记忆的系统提示词：项目段按任务行钉扎的
    /// `project_id` 拼（ADR-0034）；Soul 按标题前缀归属助理（有底稿才拼
    /// 「## 你的 Soul」段）；记忆只扫描当前助理 + legacy_shared，取 top 3、总量截 1200 字，
    /// 零命中不加段。首跑与续跑两条路径都要传查询文本（同 Soul 的坑）。
    fn system_prompt_for(
        &self,
        title: &str,
        query: &str,
        project_id: Option<&str>,
        work_dir: &std::path::Path,
    ) -> String {
        let mut sp = system_prompt(&self.config.data_dir);
        sp.push_str(&format!(
            "\n\n## 当前工作目录\n\n{}\n\
             查看本地项目文件优先用只读内建工具（ls / find / grep / read，自动放行不弹窗），\
             不要为了看文件盲目运行 bash 或调用与当前任务无关的外部技能。\
             如果用户说的项目不在这个目录里，直接告诉对方当前工作目录，并提醒对方在对话中\
             （「+ → 选择项目文件夹」或顶栏灵动岛）或设置页切换项目文件夹。",
            work_dir.display()
        ));
        if let Some(block) = crate::project::block_for_task(&self.store, project_id) {
            sp.push_str(&block);
        }
        let memory_agent_id =
            bot_id_from_title(title).filter(|bid| self.store.agent_register(bid, "").is_ok());
        let memory_scope = memory_agent_id
            .as_deref()
            .unwrap_or(crate::store::LEGACY_SHARED_AGENT_ID);
        if let Ok(rows) =
            self.store
                .memory_scan_terms_for_agent(memory_scope, &memory_terms(query), 3)
        {
            let mut block = String::new();
            for row in &rows {
                if block.chars().count() >= 1200 {
                    break;
                }
                let provenance = if row.agent_id == crate::store::LEGACY_SHARED_AGENT_ID {
                    "[历史共享]"
                } else {
                    "[当前助理]"
                };
                block.push_str(&format!("- {provenance} {}\n", row.content));
            }
            if !block.is_empty() {
                sp.push_str(&format!(
                    "\n\n## 相关长期记忆（自动检索，供参考；[历史共享] 是旧版共享记录，不代表当前助理偏好；与当前任务无关就忽略）\n\n{block}"
                ));
            }
        }
        if let Some(bid) = bot_id_from_title(title) {
            if let Ok(Some(soul)) = self.store.soul_get(&bid) {
                if !soul.trim().is_empty() {
                    sp.push_str(&format!(
                        "\n\n## 你的 Soul（人格底稿；对我的长期调整用 soul_note 记录）\n\n{soul}"
                    ));
                }
            }
        }
        // 本机梗库按本轮查询词自动检索：认得就直接接，不让模型硬猜。
        sp.push_str(&crate::meme::inject_prompt(&self.config.data_dir, query));
        sp
    }

    /// 创建任务并入队。
    pub fn create_task(&self, prompt: &str, title: Option<&str>) -> Result<Task> {
        self.create_task_model(prompt, title, None)
    }

    /// 项目归属解析（ADR-0034）：显式给出优先（id / 名字 / 唯一片段，写错即报错）；
    /// 没给就按工作目录所属项目（`config.work_dir` 被哪个 `projects.root_dir`
    /// 覆盖，最具体者胜出）；都不匹配 → 不属于任何项目。
    ///
    /// **确定性**：判定只看路径前缀与项目表，不看模型、不看任务内容。
    pub fn resolve_project_id(&self, given: Option<&str>) -> Result<Option<String>> {
        self.resolve_project_id_in(given, &self.config.work_dir)
    }

    fn resolve_project_id_in(
        &self,
        given: Option<&str>,
        work_dir: &std::path::Path,
    ) -> Result<Option<String>> {
        match given.map(str::trim).filter(|g| !g.is_empty()) {
            Some(g) => Ok(Some(self.store.project_resolve(g)?.id)),
            None => Ok(self.store.project_by_dir(work_dir)?.map(|p| p.id)),
        }
    }

    /// 创建任务并入队（完整版）：`model_profile` / `project` / `work_dir` 创建时
    /// 钉扎到任务行，续跑 / 排队消息沿用——改助理的模型、工作区或项目只影响之后的对话。
    pub fn create_task_in(
        &self,
        prompt: &str,
        title: Option<&str>,
        model_profile: Option<&str>,
        project: Option<&str>,
    ) -> Result<Task> {
        self.create_task_in_with_id(None, prompt, title, model_profile, project)
    }

    /// 创建指定 ID 的任务，只供服务端幂等编排使用；ID 在业务事务中先行持久化。
    pub fn create_task_with_id(
        &self,
        task_id: &str,
        prompt: &str,
        title: Option<&str>,
    ) -> Result<Task> {
        if let Some(task) = self.store.get_task(task_id)? {
            if task.prompt != prompt || title.is_some_and(|title| title != task.title) {
                return Err(Error::store("任务 ID 已绑定到其他内容"));
            }
            return Ok(task);
        }
        match self.create_task_in_with_id(Some(task_id), prompt, title, None, None) {
            Ok(task) => Ok(task),
            Err(error) => match self.store.get_task(task_id)? {
                Some(task)
                    if task.prompt == prompt && title.map_or(true, |title| title == task.title) =>
                {
                    Ok(task)
                }
                _ => Err(error),
            },
        }
    }

    fn create_task_in_with_id(
        &self,
        task_id: Option<&str>,
        prompt: &str,
        title: Option<&str>,
        model_profile: Option<&str>,
        project: Option<&str>,
    ) -> Result<Task> {
        let title: String = match title {
            Some(t) => t.to_string(),
            None => {
                let t: String = prompt.chars().take(40).collect();
                if t.is_empty() {
                    "未命名任务".into()
                } else {
                    t
                }
            }
        };
        let agent_work_dir = match bot_id_from_title(&title) {
            Some(bid) => self.store.agent_get_work_dir(&bid)?,
            None => None,
        };
        let base_dir = agent_work_dir
            .as_deref()
            .map(std::path::Path::new)
            .unwrap_or(&self.config.work_dir);
        // 项目解析放在闸门之前：写错项目名应当直接失败，不消耗配额。
        let project_id = self.resolve_project_id_in(project, base_dir)?;
        // 权益闸门（ADR-0016）：核心内置、只拒不放；无登录会话不设限。
        if let Some(d) = crate::plugin::entitlement::admit(
            &crate::plugin::AdmissionRequest {
                kind: crate::plugin::AdmissionKind::TaskCreate,
                task_id: None,
                prompt_chars: prompt.chars().count(),
            },
            &self.store,
        ) {
            let _ = self.store.append_system_note(&format!(
                "权益闸门 {} 拒绝创建任务（{}）：{}",
                d.plugin, d.code, d.reason
            ));
            return Err(Error::plugin_denied(d.plugin, d.code, d.reason));
        }
        // 插件准入（ADR-0014）：配额 / 订阅层面的「不让建」。只能拒，不能改任务。
        // 还没有 task 行，拒绝记到 system 事件流。
        if let Some(d) = crate::plugin::installed().admit(
            &crate::plugin::AdmissionRequest {
                kind: crate::plugin::AdmissionKind::TaskCreate,
                task_id: None,
                prompt_chars: prompt.chars().count(),
            },
            &self.store,
            &self.config.data_dir,
        ) {
            let _ = self.store.append_system_note(&format!(
                "插件 {} 拒绝创建任务（{}）：{}",
                d.plugin, d.code, d.reason
            ));
            return Err(Error::plugin_denied(d.plugin, d.code, d.reason));
        }
        let mut task = Task::new(title, prompt);
        if let Some(id) = task_id {
            task.id = id.to_string();
        }
        task.model_profile = model_profile.map(str::to_string);
        task.work_dir = match project_id.as_deref() {
            Some(pid) => self
                .store
                .project_get(pid)?
                .map(|p| p.root_dir)
                .filter(|d| !d.trim().is_empty())
                .or(agent_work_dir),
            None => agent_work_dir,
        };
        task.project_id = project_id;
        self.store.insert_task(&task)?;
        Ok(task)
    }

    /// 兼容旧签名的创建：项目按工作目录自动归属（见 [`Self::resolve_project_id`]）。
    pub fn create_task_model(
        &self,
        prompt: &str,
        title: Option<&str>,
        model_profile: Option<&str>,
    ) -> Result<Task> {
        self.create_task_in(prompt, title, model_profile, None)
    }

    /// 跑一个任务到终态（或停在审批闸门）。
    ///
    /// `offline = true` 时使用 faux provider（无需 Key）。
    /// `round_tx` 非空 = 双 Agent 模式（ADR-0033）：dual 任务每轮产出经
    /// [`chat::ChatNotice::Round`] 汇报给前台（通知泵落 event 行 + 触发汇报
    /// 回合）；终态由 `dispatch_chat` 的包装经 Terminal 通知汇报。None =
    /// 旧直派路径（iOS task.chat / CLI 直建），产出只进任务表。
    pub async fn run_task(
        &self,
        task_id: &str,
        offline: bool,
        observer: Arc<dyn Fn(LoopEvent) + Send + Sync>,
        round_tx: Option<Arc<chat::ChatTx>>,
    ) -> Result<Task> {
        let mut task = self
            .store
            .get_task(task_id)?
            .ok_or_else(|| Error::store(format!("任务不存在：{task_id}")))?;

        // DAG 准入闸门（P3.2 / ADR-0009）：依赖未满足**不进入 Agent Loop**。
        // 这是「唯一读取依赖关系的地方」——`loop/` 模块不碰 task_deps。
        // 闸门在状态转移**之前**：被拒的任务不得被推进到 running。
        // 注意：准入只解除「等上游」的排队阻塞，**不解除**审批闸门——
        // R2/R3 工具照常停 `waiting_approval`（MULTI_AGENT §6.3）。
        if !scheduler::Scheduler::new(&self.store).is_admissible(task_id)? {
            return Err(Error::store(format!(
                "任务 {task_id} 的上游依赖未满足（仍在等待上游终态）"
            )));
        }

        // 插件准入（ADR-0014）：进 Agent Loop 前最后一道「配额 / 订阅」门。
        // 拒绝 = 任务转 failed + `plugin_denied` 审计事件；不碰策略与审批。
        if let Some(d) = crate::plugin::installed().admit(
            &crate::plugin::AdmissionRequest {
                kind: crate::plugin::AdmissionKind::TaskRun,
                task_id: Some(task_id.to_string()),
                prompt_chars: task.prompt.chars().count(),
            },
            &self.store,
            &self.config.data_dir,
        ) {
            let _ = self.store.append_event(
                task_id,
                EventKind::PluginDenied {
                    plugin: d.plugin.clone(),
                    code: d.code.clone(),
                    reason: d.reason.clone(),
                },
            );
            let msg = format!("{} 拒绝（{}）：{}", d.plugin, d.code, d.reason);
            let _ = self.store.set_error(task_id, Some(&msg));
            if !task.state.is_terminal() {
                let _ = self.store.transition(task_id, TaskState::Failed);
            }
            return Err(Error::plugin_denied(d.plugin, d.code, d.reason));
        }

        // queued → running（首次）；interrupted → running（人工恢复后重跑）。
        if task.state == TaskState::Interrupted {
            if let Some(previous) = self.store.latest_run(task_id)? {
                if matches!(
                    previous.state,
                    crate::runtime::run::RunState::WaitingUser
                        | crate::runtime::run::RunState::Failed
                ) {
                    if !self.store.can_resume_run(&previous.id)? {
                        return Err(Error::store("interrupted Run 不满足安全续跑条件"));
                    }
                    self.store.set_run_state(
                        &previous.id,
                        crate::runtime::run::RunState::Running,
                        None,
                    )?;
                }
            }
        }
        let mut run_record = self.store.begin_run(task_id)?;
        if run_record.state == crate::runtime::run::RunState::WaitingUser {
            return Err(Error::store(
                "waiting_user 需要先完成声明的用户动作，不能直接续跑",
            ));
        }
        if run_record.state == crate::runtime::run::RunState::Queued {
            self.store.set_run_state(
                &run_record.id,
                crate::runtime::run::RunState::Running,
                None,
            )?;
            run_record.state = crate::runtime::run::RunState::Running;
        }
        let run_id = run_record.id.clone();
        if matches!(task.state, TaskState::Queued | TaskState::Interrupted) {
            task = self.store.transition(task_id, TaskState::Running)?;
        }

        // session：与任务一对一并落在 data_dir/sessions/（崩溃恢复单位）。
        let session = self.sessions.open_or_create(&task.id).await?;
        // 先落用户输入，再落模型输出：崩溃后至少能恢复「问过什么」。
        crate::session::append_transcript(&session, "user", &task.prompt).await?;
        if task.session_id.is_none() {
            self.store.set_session(&task.id, &task.id)?;
        }

        let mut spec = ModelSpec::new(&task.prompt);
        // 开跑前的失败（模型 / Key / Profile 解析）不能把任务留在 `running`：
        // 与上面插件准入拒绝同型——错误摘要落行 + 转 failed，再向上报。
        let run_id_for_fail = run_id.clone();
        let before_loop_fail = |rt: &Runtime, task_id: &str, e: crate::error::Error| {
            let msg = e.to_string();
            let _ = rt.store.set_error(task_id, Some(&msg));
            let _ = rt.store.transition(task_id, TaskState::Failed);
            let _ = rt.store.set_run_state(
                &run_id_for_fail,
                crate::runtime::run::RunState::Failed,
                Some(&msg),
            );
            e
        };
        let resolved = if offline {
            spec.provider = "faux".into();
            spec.id = "faux".into();
            match model::resolve(&spec, &self.secrets) {
                Ok(r) => r,
                Err(e) => return Err(before_loop_fail(self, task_id, e)),
            }
        } else {
            // 任务级模型：优先任务行钉扎的 profile，没有则全局默认。
            let source = self.model_source_for(task.model_profile.as_deref());
            let (sel, store) = match source {
                Ok(v) => v,
                Err(e) => return Err(before_loop_fail(self, task_id, e)),
            };
            spec.provider = sel.provider;
            spec.id = sel.id;
            spec.base_url = sel.base_url;
            spec.context_window = sel.context_window;
            match model::resolve(&spec, &store) {
                Ok(r) => r,
                Err(e) => return Err(before_loop_fail(self, task_id, e)),
            }
        };

        // 该模型的真实上下文窗口：用量记账与上下文点阵都按它算（不再写死 128K）。
        let usage_window = crate::engine::context_window_of(&resolved.model);

        let tools = self.toolset_for(
            task_id,
            &task.title,
            task.project_id.as_deref(),
            task.work_dir.as_deref(),
        );

        // 取消令牌：注册进运行表，`cancel_task` 据此真正中止运行中的 agent
        //（过去只改 DB 状态，信号从未接线，任务停不下来）。
        // 同时开 steering 注入通道（双 Agent 模式的打断式修正用）。
        let signal = CancellationToken::new();
        let steer_rx = self.register_signal(task_id, signal.clone());
        let mut cleanup = RunCleanup {
            runtime: Some(self),
            task_id: task_id.to_string(),
        };

        // 步数上限：工具调用数超过 `max_steps` 即取消（防死循环）。
        let max_steps = self.config.max_steps as usize;
        let steps = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let step_limit_hit = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let inner = Arc::clone(&observer);
        let step_signal = signal.clone();
        let steps2 = Arc::clone(&steps);
        let limit_flag = Arc::clone(&step_limit_hit);
        let usage_store = self.store.clone();
        let usage_task = task_id.to_string();
        let usage_data_dir = self.config.data_dir.clone();
        let counting: Arc<dyn Fn(LoopEvent) + Send + Sync> = Arc::new(move |ev: LoopEvent| {
            // 用量落库（PRD §7.1 UsageRecord；P1.7 成本基线原料）。
            if let LoopEvent::Usage {
                provider,
                model,
                input,
                output,
                cache_read,
                cache_write,
                total,
                cost_usd,
            } = &ev
            {
                let _ = usage_store.record_usage(
                    &usage_task,
                    provider,
                    model,
                    *input,
                    *output,
                    *cache_read,
                    *cache_write,
                    *total,
                    *cost_usd,
                    usage_window,
                    now_ms(),
                );
                // 落库之后再喂插件（ADR-0014）：计费 / 配额只拿数字，不拿正文。
                crate::plugin::installed().on_usage(
                    &crate::plugin::UsageEvent {
                        task_id: usage_task.clone(),
                        provider: provider.clone(),
                        model: model.clone(),
                        input_tokens: *input,
                        output_tokens: *output,
                        cache_read_tokens: *cache_read,
                        cache_write_tokens: *cache_write,
                        total_tokens: *total,
                        cost_usd: *cost_usd,
                    },
                    &usage_store,
                    &usage_data_dir,
                );
            }
            if let LoopEvent::ToolStarted { .. } = &ev {
                let n = steps2.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
                if n > max_steps {
                    limit_flag.store(true, std::sync::atomic::Ordering::SeqCst);
                    step_signal.cancel();
                }
            }
            if let LoopEvent::Note { text } = &ev {
                let _ =
                    usage_store.append_event(&usage_task, EventKind::Note { text: text.clone() });
            }
            inner(ev);
        });

        // 墙钟上限：到时丢弃 run future（连带中止 agent 与在跑的工具），
        // 任务转 `timed_out`。配置为 0 = 不限时。
        let work_dir = self.effective_work_dir(&task);
        let mut system_prompt = self.system_prompt_for(
            &task.title,
            &task.prompt,
            task.project_id.as_deref(),
            &work_dir,
        );
        // 双 Agent（ADR-0033）：dual 任务的回复是「给前台对话助理的汇报」，
        // 追加汇报口径段（`[无需汇报]` 哨兵由通知泵过滤），并注入近期聊天上下文，
        // 防止追问已完成任务时后台断层。
        let history = if self.is_dual(task_id) {
            system_prompt.push_str(chat::REPORT_ADDENDUM);
            self.dual_chat_history(&task.title, &task.prompt)
        } else {
            Vec::new()
        };
        let run = crate::engine::run(RunConfig {
            model: spec,
            model_id: resolved.model.clone(),
            provider: resolved.provider.clone(),
            system_prompt,
            tools,
            history,
            observer: counting,
            signal: signal.clone(),
            steer: steer_rx,
            admission: Some(self.admission_for(task_id)),
            delegation_dir: self
                .config
                .delegation
                .enabled
                .then(|| self.config.data_dir.join("delegation")),
            ask_hub: Some(Arc::clone(&self.ask_hub)),
            work_dir: self.effective_work_dir(&task),
            session_path: Some(session.path().to_path_buf()),
        });
        let result = if self.config.task_timeout_secs > 0 {
            match tokio::time::timeout(
                std::time::Duration::from_secs(self.config.task_timeout_secs),
                run,
            )
            .await
            {
                Ok(r) => r,
                Err(_) => {
                    cleanup.dismiss();
                    signal.cancel();
                    let note = format!(
                        "任务超过墙钟上限（{}s），已中止",
                        self.config.task_timeout_secs
                    );
                    let _ = self
                        .store
                        .append_event(task_id, EventKind::Note { text: note.clone() });
                    let _ = self.store.set_error(task_id, Some(&note));
                    let _ = self.store.set_run_waiting_user(&run_id, "");
                    let task = self.store.transition(task_id, TaskState::TimedOut)?;
                    return Ok(task);
                }
            }
        } else {
            run.await
        };
        cleanup.dismiss();

        if !step_limit_hit.load(std::sync::atomic::Ordering::SeqCst) && signal.is_cancelled() {
            let _ =
                self.store
                    .set_run_state(&run_id, crate::runtime::run::RunState::Cancelled, None);
            return match self.store.get_task(task_id)? {
                Some(t) => Ok(t),
                None => Err(Error::store(format!("任务不存在：{task_id}"))),
            };
        }

        // 若任务在执行过程中进入了审批闸门，保持 waiting_approval 并不覆盖为失败/成功
        if let Ok(Some(cur)) = self.store.get_task(task_id) {
            if cur.state == TaskState::WaitingApproval {
                if let Ok(transcript) = &result {
                    for (role, text) in transcript {
                        let _ = crate::session::append_transcript(&session, role, text).await;
                    }
                }
                return Ok(cur);
            }
        }

        match result {
            Ok(transcript) => {
                for (role, text) in &transcript {
                    if !text.trim().is_empty() {
                        let _ = crate::session::append_transcript(&session, role, text).await;
                    }
                }
                let assistant_reply = transcript
                    .iter()
                    .filter(|(r, _)| r == "assistant")
                    .map(|(_, t)| t.as_str())
                    .collect::<Vec<_>>()
                    .join("\n\n");
                // 富卡片围栏本机补全（ADR-0021 / ADR-0022）：模型只写请求形状，
                // 这里确定性地取数并替换成完整视图；取不到如实说明。
                let assistant_reply = fill_card_fences(&assistant_reply, &self.connectors).await;
                if !assistant_reply.is_empty() {
                    let _ = self.store.set_result(task_id, Some(&assistant_reply));
                    // 双 Agent（ADR-0033）：每轮产出经通知通道汇报给前台——通知泵
                    // 落 event 行并触发汇报回合，前台决定转达方式（{{report}} 原文
                    // 展开 / 自己的话转述 / 静默）。
                    if let Some(tx) = &round_tx {
                        let _ = tx.send(chat::ChatNotice::Round {
                            task_id: task_id.to_string(),
                            body: assistant_reply.clone(),
                        });
                    }
                    // 正文默认不进日志；`log_body` 显式开启才落 debug（NFR-PRIV-1）。
                    if self.config.log_body {
                        tracing::debug!(target: "pally::runtime", task_id, "assistant 回复：{assistant_reply}");
                    }
                }
                // 运行期间收到的后续消息（task.chat 排队）在这里串行续跑，
                // 仍是同一任务 / 同一 session，不并发两个 agent 轮次。
                let queued = self.take_queued_messages(task_id);
                self.store.set_run_state(
                    &run_id,
                    crate::runtime::run::RunState::Completed,
                    None,
                )?;
                if !queued.is_empty() {
                    let message = queued.join("\n\n");
                    return self
                        .continue_task(task_id, &message, offline, round_tx.clone())
                        .await;
                }
                // 回复已产出且无排队消息时立刻转 Succeeded，不等 summarize_title 的额外
                // LLM 调用，避免界面上回复已经出来却仍显示「工作中」。
                let task = self.store.transition(task_id, TaskState::Succeeded)?;
                self.summarize_title(task_id, &task.title, &assistant_reply, offline)
                    .await;
                Ok(self.store.get_task(task_id)?.unwrap_or(task))
            }
            Err(e) => {
                if step_limit_hit.load(std::sync::atomic::Ordering::SeqCst) {
                    let note = format!("达到步数上限（{max_steps} 次工具调用），已中止");
                    let _ = self
                        .store
                        .append_event(task_id, EventKind::Note { text: note.clone() });
                    let _ = self.store.set_error(task_id, Some(&note));
                    let _ = self.store.set_run_state(
                        &run_id,
                        crate::runtime::run::RunState::Failed,
                        None,
                    );
                    let task = self.store.transition(task_id, TaskState::Failed)?;
                    Ok(task)
                } else if signal.is_cancelled() {
                    let _ = self.store.set_run_state(
                        &run_id,
                        crate::runtime::run::RunState::Cancelled,
                        None,
                    );
                    // 用户取消：终态 event 行与汇报回合由 dispatch 包装的
                    // Terminal 通知统一落，这里确认终态。
                    match self.store.get_task(task_id)? {
                        Some(t) => Ok(t),
                        None => Err(Error::store(format!("任务不存在：{task_id}"))),
                    }
                } else {
                    if self.store.has_uncertain_steps(&run_id)? {
                        self.store.set_error(task_id, Some("操作结果待核对"))?;
                        let task = self.store.transition(task_id, TaskState::Interrupted)?;
                        return Ok(task);
                    }
                    let msg = e.to_string();
                    self.store.set_error(task_id, Some(&msg))?;
                    // 错误串可能携带工具输出片段；默认截断，`log_body` 开启才落全文。
                    let note = if self.config.log_body {
                        msg.clone()
                    } else {
                        crate::util::truncate(&msg, 200)
                    };
                    let _ = self
                        .store
                        .append_event(task_id, EventKind::Note { text: note.clone() });
                    let _ = self.store.set_run_state(
                        &run_id,
                        crate::runtime::run::RunState::Failed,
                        Some(&msg),
                    );
                    let task = self.store.transition(task_id, TaskState::Failed)?;
                    // 后台反思（自进化第三级）：失败才有教训，成功不写。
                    self.spawn_reflection(task_id, &msg);
                    Ok(task)
                }
            }
        }
    }

    /// 任务失败后的后台反思（自进化第三级）：模型解析失败 / faux 离线都静默
    /// 跳过——反思是尽力而为，绝不影响主流程，也不阻塞 Failed 转移本身。
    fn spawn_reflection(&self, task_id: &str, error: &str) {
        let Ok(Some(task)) = self.store.get_task(task_id) else {
            return;
        };
        let sel = self.model_selection();
        let spec = crate::model::ModelSpec {
            provider: sel.provider,
            id: sel.id,
            base_url: sel.base_url,
            prompt: String::new(),
            max_tokens: Some(256),
            temperature: None,
            context_window: sel.context_window,
        };
        // faux（--offline）或 Key 缺失 = 没有真实模型，直接跳过。
        let Ok(res) = model::resolve(&spec, &self.secrets) else {
            return;
        };
        if res.offline {
            return;
        }
        let store = self.store.clone();
        let tid = task_id.to_string();
        let title = task.title.clone();
        let error = error.to_string();
        let bot_id = bot_id_from_title(&task.title);
        tokio::spawn(async move {
            // 失败只记 debug（正文默认不落日志，NFR-PRIV-1）。
            if let Err(e) = crate::reflection::run_reflection(
                store,
                res.provider,
                res.model,
                tid,
                title,
                error,
                bot_id,
            )
            .await
            {
                tracing::debug!(target: "pally::runtime", "任务后反思跳过：{e}");
            }
        });
    }

    /// 判定一个动作用户会看到什么（UI 预览用，不执行）。
    pub fn evaluate(&self, req: &ExecRequest) -> Decision {
        self.executor.evaluate(req)
    }

    /// 按 `Action` 预览（`POST /v1/policy/evaluate`）：与执行入口同一套
    /// 「申报资源 vs 参数资源」校验。
    pub fn evaluate_action(&self, action: &Action) -> Decision {
        self.executor.evaluate_action(action)
    }

    /// 执行一次工具调用（供 `pally tool` 与运行时直接调用）。
    pub async fn exec_tool(&self, task_id: &str, req: ExecRequest) -> Result<ExecOutcome> {
        let mut task = self
            .store
            .get_task(task_id)?
            .ok_or_else(|| Error::store(format!("任务不存在：{task_id}")))?;
        if task.state == TaskState::Queued {
            task = self.store.transition(task_id, TaskState::Running)?;
        }
        // 任务级工具（soul_note / project_note）不在全局注册表里，按该任务的
        // 工具集解析——否则 `pally tool project_note …` 会报「工具未注册」。
        let runner = self
            .runner_for(&task, &req.tool)
            .ok_or_else(|| Error::tool(&req.tool, "工具未注册"))?;
        let out = self.executor.execute_with(&task, req, runner).await?;
        if let ExecOutcome::WaitingApproval { .. } = out {
            // 任务必须停在闸门，不能跳过（NFR-REL-2）。
            let _ = self.store.transition(task_id, TaskState::WaitingApproval);
        }
        Ok(out)
    }

    /// 审批授予·同步段（终端 `approval grant` 与 IPC `approval.decide` 共用，
    /// 禁止两处各写一份）：用**存库哈希**复核批准（客户端不能改写
    /// `params_hash`，NFR-SEC-2），并把任务从 `waiting_approval` /
    /// `interrupted`（崩溃残留显式恢复）转回 `running`。
    /// 返回已批准的审批记录。
    pub fn approve_and_resume(
        &self,
        approval_id: &str,
    ) -> Result<crate::approval::ApprovalRequest> {
        let ap = self
            .approvals
            .get(approval_id)?
            .ok_or_else(|| Error::approval("审批请求不存在"))?;
        let already_approved = ap.status == crate::approval::ApprovalStatus::Approved;
        let decided = self
            .approvals
            .approve_with_hash(&ap.id, &ap.params_hash, now_ms())?;

        // G-13：过期（或已拒绝）的审批**不恢复任务**——否则任务被转 running
        // 却没有可执行的东西，状态与审批不一致。调用方按返回状态处理。
        if decided.status != crate::approval::ApprovalStatus::Approved {
            // 作废那条待执行请求（不会再执行）。
            let _ = self.store.delete_pending_exec(&decided.id);
            return Ok(decided);
        }

        if let Ok(Some(task)) = self.store.get_task(&decided.task_id) {
            // 重复批准不再无条件把 interrupted 转 running：崩溃窗口里可能
            // 已经派发了副作用，恢复资格必须由 execute_pending_approval
            // 根据 durable 步骤状态决定。只有首次批准、或任务仍卡在
            // waiting_approval（批准决定后、任务转移前崩溃）才转 running。
            let should_resume = !already_approved || task.state == TaskState::WaitingApproval;
            if should_resume
                && matches!(
                    task.state,
                    TaskState::WaitingApproval | TaskState::Interrupted
                )
            {
                let _ = self.store.transition(&decided.task_id, TaskState::Running);
            }
        }
        Ok(decided)
    }

    /// 审批授予·执行段：取出待执行请求并真正执行（跨进程也能执行）。
    /// 执行成功后把结果回灌给模型续跑原任务（下一步再遇审批会重新停下）；
    /// 失败落 `last_error` 并转 `failed`。返回 `(工具名, 执行产物)`；
    /// 没有待执行请求时为 `None`。
    pub async fn execute_pending_approval(
        self: &Arc<Self>,
        approval_id: &str,
    ) -> Result<Option<(String, ExecOutcome)>> {
        let ap = self
            .approvals
            .get(approval_id)?
            .ok_or_else(|| Error::approval("审批请求不存在"))?;
        if ap.status != crate::approval::ApprovalStatus::Approved {
            return Ok(None);
        }
        // 不先摘除：durable 步骤状态才是崩溃分界的权威证据。先读请求，
        // 再看同一 approval_id 对应的 run step，最后才决定能否派发。
        let Some(pe) = self.store.pending_exec_for_approval(&ap.id)? else {
            return Ok(None);
        };
        let task_id = pe.task_id.clone();
        let tool = pe.tool.clone();
        match pe.step_state {
            Some(crate::runtime::run::StepState::Completed)
            | Some(crate::runtime::run::StepState::Failed) => {
                // 结果已知：待执行行只做幂等清理，绝不再次派发。
                let _ = self.store.delete_pending_exec(&ap.id);
                if let Ok(Some(cur)) = self.store.get_task(&task_id) {
                    if cur.state == TaskState::Running && !self.has_active_run(&task_id) {
                        // 执行体已结束但没有续跑者：留成可恢复态，不悬挂 running。
                        let _ = self.store.transition(&task_id, TaskState::Interrupted);
                    }
                }
                return Ok(None);
            }
            Some(crate::runtime::run::StepState::Dispatched)
            | Some(crate::runtime::run::StepState::Uncertain) => {
                // 副作用可能已经发出，结果未知；只能人工对账。
                return Err(Error::store("审批动作已派发，结果待人工对账，不能重放"));
            }
            Some(crate::runtime::run::StepState::Prepared) | None => {}
        }
        let mut task = self
            .store
            .get_task(&task_id)?
            .ok_or_else(|| Error::store("任务不存在"))?;
        if task.state == TaskState::Interrupted {
            // 崩溃发生在「已批准、未派发」窗口：副作用尚未开始，
            // 此刻把任务转回 running 是安全的；派发前会先落 durable step。
            task = self.store.transition(&task_id, TaskState::Running)?;
        }
        if task.state != TaskState::Running {
            let _ = self.store.delete_pending_exec(&ap.id);
            return Ok(None);
        }
        let req = ExecRequest {
            tool: tool.clone(),
            params: pe.params,
            resource: pe.resource,
            action: None,
        };
        // 工具级 runner：获批的工具可能不在全局注册表（任务级工具），
        // 按该任务的工具集重建——否则「批准了却执行不了」。
        let outcome = match self.runner_for(&task, &req.tool) {
            Some(runner) => {
                self.executor
                    .execute_approved_with(&task, req, &ap.id, runner)
                    .await
            }
            None => Err(Error::tool(&req.tool, "工具未注册")),
        };
        match outcome {
            Ok(outcome) => {
                let _ = self.store.delete_pending_exec(&ap.id);
                if let ExecOutcome::Done { text, .. } = &outcome {
                    let _ = self.store.append_event(
                        &task_id,
                        crate::runtime::task::EventKind::Note {
                            text: format!("执行完成：{tool}"),
                        },
                    );
                    // 获批调用的结果先写回 session（审计 / 人工排查用），再回灌给
                    // 模型续跑。旧行为在这里直接 set_result + succeeded，多步任务
                    // 会停在「被挡住的那一步」的原始输出上（例如只返回 `date`）。
                    if let Ok(session) = self.sessions.open_or_create(&task_id).await {
                        let _ =
                            crate::session::append_transcript(&session, "toolResult", text).await;
                    }
                    if let Err(e) = self.continue_after_approval(&task_id, &tool, text).await {
                        let msg = e.to_string();
                        let _ = self.store.append_event(
                            &task_id,
                            crate::runtime::task::EventKind::Note {
                                text: format!(
                                    "审批后继续执行失败：{}",
                                    crate::util::truncate(&msg, 200)
                                ),
                            },
                        );
                        if let Ok(Some(cur)) = self.store.get_task(&task_id) {
                            if cur.state == TaskState::Running {
                                let _ = self.store.set_error(&task_id, Some(&msg));
                                let _ = self.store.transition(&task_id, TaskState::Failed);
                            }
                        }
                    }
                } else {
                    let _ = self.store.transition(&task_id, TaskState::Succeeded);
                }
                Ok(Some((tool, outcome)))
            }
            Err(e) => {
                let msg = e.to_string();
                let _ = self.store.set_error(&task_id, Some(&msg));
                let uncertain = self
                    .store
                    .latest_run(&task_id)?
                    .map(|run| {
                        run.state == crate::runtime::run::RunState::WaitingUser
                            || self.store.has_uncertain_steps(&run.id).unwrap_or(false)
                    })
                    .unwrap_or(false);
                if uncertain {
                    // 未知副作用不能终态化，否则 task.inbox 再也看不到它；
                    // 留在 interrupted + waiting_user，required_action=reconcile。
                    if let Ok(Some(cur)) = self.store.get_task(&task_id) {
                        if cur.state == TaskState::Running {
                            let _ = self.store.transition(&task_id, TaskState::Interrupted);
                        }
                    }
                    let _ = self.store.append_event(
                        &task_id,
                        crate::runtime::task::EventKind::Note {
                            text: format!(
                                "审批后执行结果待人工核对：{}",
                                crate::util::truncate(&msg, 200)
                            ),
                        },
                    );
                } else {
                    let _ = self.store.transition(&task_id, TaskState::Failed);
                }
                Err(e)
            }
        }
    }

    /// 审批通过并执行完待决调用后，把工具结果回灌给模型，续跑原任务。
    ///
    /// 复用 `continue_task`：同一 session、同一任务，模型拿到这一次工具结果后
    /// 可以继续调后续工具；若下一步又触发审批，任务会重新停在 `waiting_approval`。
    async fn continue_after_approval(
        self: &Arc<Self>,
        task_id: &str,
        tool: &str,
        output: &str,
    ) -> Result<Task> {
        let task = self
            .store
            .get_task(task_id)?
            .ok_or_else(|| Error::store(format!("任务不存在：{task_id}")))?;
        let bot = bot_id_from_title(&task.title);
        // 双 Agent 标记只在 `chat_send` 的内存集合里；serve 重启后审批仍可能
        // 由 UI 批准，`bot:` 标题是持久绑定，据此补回汇报通道。
        let dual = self.is_dual(task_id) || bot.is_some();
        if dual && !self.is_dual(task_id) {
            self.mark_dual(task_id);
        }
        let bot = bot.unwrap_or_else(|| "default".to_string());
        let round_tx = if dual {
            Some(chat::notice_channel(self, &bot))
        } else {
            None
        };
        let offline = dual && self.chat.chat_offline(&bot);
        let preview = crate::util::truncate(output.trim(), 6000);
        let message = format!(
            "审批已通过：被审批闸门挡住的操作已执行完成。\n工具：{tool}\n执行结果：\n{preview}\n\n\
             请基于这个结果继续完成原任务。已经完成的步骤不要重复；如果任务已经完成，直接给出最终结果。"
        );
        self.continue_task(task_id, &message, offline, round_tx)
            .await
    }

    /// 审批授予一条龙（终端用）：同步授权 + 恢复任务，再执行待决请求。
    pub async fn grant_approval(
        self: &Arc<Self>,
        approval_id: &str,
    ) -> Result<Option<(String, ExecOutcome)>> {
        let decided = self.approve_and_resume(approval_id)?;
        if decided.status != crate::approval::ApprovalStatus::Approved {
            return Ok(None);
        }
        self.execute_pending_approval(approval_id).await
    }

    /// 拒绝审批的统一流程（终端与 IPC 共用）：审批置 `denied`，
    /// 任务在 `waiting_approval` 时转 `rejected` 并唤醒运行信号中止 in-flight
    /// 等待（ADR-0047：拒绝即终局，run 不再继续）。返回已决定的审批记录。
    pub fn reject_approval(
        &self,
        approval_id: &str,
        reason: Option<&str>,
    ) -> Result<crate::approval::ApprovalRequest> {
        let ap = self.approvals.deny(approval_id, reason, now_ms())?;
        if let Ok(Some(task)) = self.store.get_task(&ap.task_id) {
            if task.state == TaskState::WaitingApproval {
                let _ = self.store.transition(&ap.task_id, TaskState::Rejected);
                if let Some(sig) = self
                    .signals
                    .lock()
                    .ok()
                    .and_then(|m| m.get(&ap.task_id).cloned())
                {
                    sig.cancel();
                }
            }
        }
        Ok(ap)
    }

    /// 人工恢复一个 `interrupted` 任务（显式动作，不自动）。
    pub fn resume(&self, task_id: &str) -> Result<Task> {
        let task = self
            .store
            .get_task(task_id)?
            .ok_or_else(|| Error::store(format!("任务不存在：{task_id}")))?;
        if task.state != TaskState::Interrupted {
            return Err(Error::store("只有 interrupted 任务可以人工恢复"));
        }
        let run = self.store.latest_run(task_id)?;
        if let Some(run) = run.as_ref() {
            if run.state == crate::runtime::run::RunState::WaitingUser {
                return Err(Error::store(
                    "waiting_user 必须先完成声明的用户动作；不能直接 resume",
                ));
            }
            if run.state == crate::runtime::run::RunState::Failed
                && !self.store.can_resume_run(&run.id)?
            {
                return Err(Error::store("interrupted Run 不满足安全续跑条件"));
            }
        }
        let task = self.store.transition(task_id, TaskState::Running)?;
        if let Some(run) = run.filter(|r| r.state == crate::runtime::run::RunState::Failed) {
            self.store
                .set_run_state(&run.id, crate::runtime::run::RunState::Running, None)?;
        }
        Ok(task)
    }

    /// 放弃一个 `interrupted` 任务。
    pub fn abandon(&self, task_id: &str) -> Result<Task> {
        self.store.transition(task_id, TaskState::Cancelled)
    }

    /// 取消一个进行中或排队中的任务：状态转 `cancelled`，并**真正中止**
    /// 正在运行的 agent loop（信号唤醒 `engine::run` 的 select 分支）。
    pub fn cancel_task(&self, task_id: &str) -> Result<Task> {
        let task = self.chat.cancel_task_now(task_id)?;
        self.unmark_dual(task_id);
        Ok(task)
    }

    /// 注册运行信号并开一条 steering 注入通道（收端给 `RunConfig`，发端归
    /// [`chat::ChatHub`]——`agent_steer` 据此把排队消息注入当前执行）。
    fn register_signal(
        &self,
        task_id: &str,
        sig: CancellationToken,
    ) -> Option<crate::engine::SteerRx> {
        if let Ok(mut m) = self.signals.lock() {
            m.insert(task_id.to_string(), sig);
        }
        self.chat.register_steer(task_id)
    }

    fn remove_signal(&self, task_id: &str) {
        if let Ok(mut m) = self.signals.lock() {
            m.remove(task_id);
        }
        self.chat.remove_steer(task_id);
    }

    /// 任务是否有正在执行的 agent 轮次（`run_task` / `continue_task` 注册过信号）。
    pub fn has_active_run(&self, task_id: &str) -> bool {
        self.signals
            .lock()
            .map(|m| m.contains_key(task_id))
            .unwrap_or(false)
    }

    /// 协作取消 API 的只读停止确认；不直接改变 Task/Run 状态。
    pub fn task_has_active_run(&self, task_id: &str) -> bool {
        self.has_active_run(task_id)
    }

    /// 把后续消息排进运行中任务的队列（由当前轮次结束后消费）。
    fn queue_message(&self, task_id: &str, message: &str) {
        self.chat.queue_message(task_id, message);
    }

    /// 取出并清空某任务的排队消息（按到达顺序）。
    fn take_queued_messages(&self, task_id: &str) -> Vec<String> {
        self.chat.take_queued_messages(task_id)
    }

    /// 引导一个任务（标记或提升为 steer 模式）。
    pub fn steer_task(&self, task_id: &str) -> Result<Task> {
        let task = self
            .store
            .get_task(task_id)?
            .ok_or_else(|| Error::store(format!("任务不存在：{task_id}")))?;
        let new_title = if !task.title.contains("[steer]") {
            if task.title.starts_with("bot:") {
                let parts: Vec<&str> = task.title.splitn(3, ':').collect();
                if parts.len() >= 3 {
                    format!("{}:{}:[steer]:{}", parts[0], parts[1], parts[2])
                } else {
                    format!("{}:[steer]", task.title)
                }
            } else {
                format!("[steer]:{}", task.title)
            }
        } else {
            task.title
        };
        self.store.update_title(task_id, &new_title)
    }

    /// 给任务起「任务名」：用助手首轮回复做一次轻量模型总结（≤20 字），
    /// 写回 title 并落审计 note（可回溯）。失败 / faux 离线静默回落——
    /// title 保持 create_task 的缺省（prompt 前 40 字），不打断任务流。
    async fn summarize_title(
        &self,
        task_id: &str,
        current_title: &str,
        reply: &str,
        offline: bool,
    ) {
        // 只给聊天建的单（`bot:<id>:`）自动命名；终端显式标题不覆盖。
        // offline 直接跳过（faux 无真模型；解析会摸 Keychain，dev 裸机下会挂）。
        if offline || !current_title.starts_with("bot:") || reply.trim().is_empty() {
            return;
        }
        let sel = self.model_selection();
        let spec = crate::model::ModelSpec {
            provider: sel.provider,
            id: sel.id,
            base_url: sel.base_url,
            prompt: reply.chars().take(800).collect(),
            max_tokens: Some(48),
            temperature: None,
            context_window: sel.context_window,
        };
        let res = match model::resolve(&spec, &self.secrets) {
            Ok(r) if !r.offline => r,
            _ => return, // faux / Key 缺失：保持缺省名。
        };
        let prompt = format!(
            "把这段助手回复总结成一个不超过 20 字的任务名（名词短语、不带句号、不带引号，直接输出名字本身）：\n\n{}",
            reply.chars().take(600).collect::<String>()
        );
        if let Ok(name) = crate::engine::complete_once(&res.provider, &res.model, "", &prompt).await
        {
            let name = name
                .trim()
                .trim_matches(['"', '「', '」', '。', '.'])
                .to_string();
            if name.is_empty() || name.chars().count() > 30 {
                return;
            }
            // `bot:<id>:` 前缀是三端共用的任务↔会话绑定（iOS 明确依赖它），
            // 改名只能替换名字部分；前缀丢了，下一条消息就找不到归属任务。
            let title = match current_title
                .strip_prefix("bot:")
                .and_then(|rest| rest.find(':').map(|i| format!("bot:{}:", &rest[..i])))
            {
                Some(prefix) => format!("{prefix}{name}"),
                None => name.clone(),
            };
            if self.store.update_title(task_id, &title).is_ok() {
                let _ = self.store.append_event(
                    task_id,
                    EventKind::Note {
                        text: format!("任务名：{name}（原名：{current_title}）"),
                    },
                );
            }
        }
    }

    /// 记录一次任务归类判定（任务内 note；新任务落系统事件流）。
    fn note_classification(&self, task_id: Option<&str>, text: &str) {
        match task_id {
            Some(id) => {
                let _ = self.store.append_event(
                    id,
                    EventKind::Note {
                        text: text.to_string(),
                    },
                );
            }
            None => {
                let _ = self.store.append_system_note(text);
            }
        }
    }

    /// 分类判定：这条新消息应该并入哪个已有任务（或开新任务）。
    ///
    /// 交给模型做一次轻量判定（`engine::complete_once`），答案落审计 note 可回溯；
    /// 模型不可用 / 离线 / faux 时回落确定性规则：同 bot 前缀且处于
    /// `queued | running` 的任务 → 并入最近一条。`waiting_approval` 不参与
    /// （续跑不能绕过审批闸门）。判定只挑任务、不执行任何动作。
    pub async fn classify_message(
        &self,
        bot_id: Option<&str>,
        message: &str,
    ) -> Result<Option<String>> {
        // 候选：同 bot（或无前缀任务）且未终态，按更新时间取最近几条给模型挑。
        let candidates: Vec<Task> = self
            .store
            .list_tasks(Some(20))?
            .into_iter()
            .filter(|t| {
                // 审批闸门不能被续跑绕过；interrupted 也需人工处理。
                if !matches!(t.state, TaskState::Queued | TaskState::Running) {
                    return false;
                }
                match bot_id {
                    Some(bid) => t.title.starts_with(&format!("bot:{bid}:")),
                    // 没有归属的终端消息只匹配无前缀任务。
                    None => !t.title.starts_with("bot:"),
                }
            })
            .collect();
        if candidates.is_empty() {
            return Ok(None);
        }
        if candidates.len() == 1 {
            let id = candidates[0].id.clone();
            self.note_classification(Some(&id), "消息归类：并入任务（唯一可续任务）");
            return Ok(Some(id));
        }

        // 多个候选 → 模型判定。失败 / 离线回落「最近一条未终态任务」。
        let fallback = || {
            let id = candidates[0].id.clone();
            self.note_classification(Some(&id), "消息归类：并入任务（确定性回落）");
            Some(id)
        };

        let sel = self.model_selection();
        let spec = crate::model::ModelSpec {
            provider: sel.provider,
            id: sel.id,
            base_url: sel.base_url,
            prompt: message.chars().take(500).collect(),
            max_tokens: Some(64),
            temperature: None,
            context_window: sel.context_window,
        };
        // faux（--offline serve）或 Key 缺失 = 判定不可用，确定性回落。
        let Ok(res) = model::resolve(&spec, &self.secrets) else {
            return Ok(fallback());
        };
        if res.offline {
            return Ok(fallback());
        }
        let list = candidates
            .iter()
            .enumerate()
            .map(|(i, t)| format!("{}. [{}] {}", i + 1, t.id, t.title))
            .collect::<Vec<_>>()
            .join("\n");
        let prompt = format!(
            "现有进行中的任务：\n{list}\n\n新消息：「{}」\n\n这条消息属于上面哪个任务的延续？只回答任务方括号里的 id，若都不属于回答 NONE。",
            message.chars().take(300).collect::<String>()
        );
        match crate::engine::complete_once(&res.provider, &res.model, "", &prompt).await {
            Ok(answer) => {
                let id = answer.trim();
                if id.eq_ignore_ascii_case("none") {
                    self.note_classification(None, "消息归类：新任务（模型判定）");
                    Ok(None)
                } else if candidates.iter().any(|t| t.id == id) {
                    self.note_classification(Some(id), "消息归类：并入任务（模型判定）");
                    Ok(Some(id.to_string()))
                } else {
                    Ok(fallback())
                }
            }
            Err(_) => Ok(fallback()),
        }
    }

    /// 把一条新消息并入已有任务续跑（`task.continue` / 双 Agent 排队消费共用）。
    ///
    /// 状态约束：只有 `queued / running` 可续；`waiting_approval` 必须先审批、
    /// `interrupted` 需人工处理，终态 / 不存在一律拒绝。同一 session 续写，
    /// transcript（历史 + 新消息）作为初始对话喂给 agent。任务在跑时消息
    /// 排队，由当前轮次结束后串行消化。
    /// `round_tx` 非空 = 双 Agent 模式（ADR-0033）：dual 任务的每轮产出经
    /// [`chat::ChatNotice::Round`] 汇报给前台；busy 时消息原样入 Queue。
    pub async fn continue_task(
        &self,
        task_id: &str,
        message: &str,
        offline: bool,
        round_tx: Option<Arc<chat::ChatTx>>,
    ) -> Result<Task> {
        let task = self
            .store
            .get_task(task_id)?
            .ok_or_else(|| Error::store(format!("任务不存在：{task_id}")))?;
        if task.state.is_terminal() {
            return Err(Error::store(format!(
                "任务 {task_id} 已终态（{}），不能续跑；请新建任务",
                task.state.as_str()
            )));
        }

        // 只允许 queued / running：waiting_approval 必须先走审批，
        // interrupted 需人工 resume / abandon（不能靠续跑绕过闸门）。
        if !matches!(task.state, TaskState::Queued | TaskState::Running) {
            return Err(Error::store(format!(
                "任务 {task_id} 处于 {}，不能续跑；先处理审批或恢复任务",
                task.state.as_str()
            )));
        }

        // 任务已在跑（或尚未开始）：消息排队，由当前轮次结束 / run_task 首轮后
        // 统一消费，避免同一任务上并发两个 agent 轮次。
        if task.state == TaskState::Queued || self.has_active_run(task_id) {
            self.queue_message(task_id, message);
            return Ok(task);
        }

        let mut run_record = self.store.begin_run(task_id)?;
        if run_record.state == crate::runtime::run::RunState::WaitingUser {
            if !self.store.can_resume_run(&run_record.id)? {
                return Err(Error::store(
                    "Run 当前不满足安全续跑条件；请先处理待审批或结果不明的步骤",
                ));
            }
            self.store.set_run_state(
                &run_record.id,
                crate::runtime::run::RunState::Running,
                None,
            )?;
            run_record.state = crate::runtime::run::RunState::Running;
        }
        let run_id = run_record.id.clone();

        // session 历史先读出来（续跑要把历史喂回模型）。
        let session = self.sessions.open_or_create(&task.id).await?;
        let history = self.sessions.read_transcript(&session).await?;
        crate::session::append_transcript(&session, "user", message).await?;

        // 取消令牌与步数计数：口径与 run_task 一致。同时开 steering 通道。
        let signal = CancellationToken::new();
        let steer_rx = self.register_signal(task_id, signal.clone());
        let mut cleanup = RunCleanup {
            runtime: Some(self),
            task_id: task_id.to_string(),
        };
        let max_steps = self.config.max_steps as usize;
        let steps = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let step_limit_hit = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let usage_store = self.store.clone();
        let usage_task = task_id.to_string();
        // 模型在 observer 创建之后才解析：窗口先占位，解析完再写回（用量事件
        // 只会在 run_continue 开始后到达）。
        let usage_window = Arc::new(std::sync::atomic::AtomicI64::new(0));
        let usage_window2 = Arc::clone(&usage_window);
        let steps2 = Arc::clone(&steps);
        let step_signal = signal.clone();
        let limit_flag = Arc::clone(&step_limit_hit);
        let counting: Arc<dyn Fn(LoopEvent) + Send + Sync> = Arc::new(move |ev: LoopEvent| {
            // 事件落库（与 serve 首轮 observer 同口径）：工具步骤 / 消息预览。
            // 此前续跑轮次不落 task_events，后台状态摘要（前台 Chat Agent 的
            // 「思维链」投影）靠它才完整。
            crate::runtime::Runtime::record_loop_event(&usage_store, &usage_task, &ev);
            if let LoopEvent::Note { text } = &ev {
                let _ =
                    usage_store.append_event(&usage_task, EventKind::Note { text: text.clone() });
            }
            // 用量落库（与 run_task 同一口径：只落数字，不落正文）。
            if let LoopEvent::Usage {
                provider,
                model,
                input,
                output,
                cache_read,
                cache_write,
                total,
                cost_usd,
            } = &ev
            {
                let _ = usage_store.record_usage(
                    &usage_task,
                    provider,
                    model,
                    *input,
                    *output,
                    *cache_read,
                    *cache_write,
                    *total,
                    *cost_usd,
                    usage_window2.load(std::sync::atomic::Ordering::Relaxed),
                    now_ms(),
                );
            }
            if let LoopEvent::ToolStarted { .. } = &ev {
                let n = steps2.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
                if n > max_steps {
                    limit_flag.store(true, std::sync::atomic::Ordering::SeqCst);
                    step_signal.cancel();
                }
            }
        });

        // queued → running；waiting_approval 不动（审批闸门优先）。
        if task.state == TaskState::Queued {
            self.store.transition(task_id, TaskState::Running)?;
        }

        let mut spec = ModelSpec::new(message);
        // 与 run_task 同纪律：开跑前的失败把任务转 failed，不留在 running。
        let run_id_for_fail = run_id.clone();
        let before_loop_fail = |rt: &Runtime, task_id: &str, e: crate::error::Error| {
            let msg = e.to_string();
            let _ = rt.store.set_error(task_id, Some(&msg));
            let _ = rt.store.transition(task_id, TaskState::Failed);
            let _ = rt.store.set_run_state(
                &run_id_for_fail,
                crate::runtime::run::RunState::Failed,
                Some(&msg),
            );
            e
        };
        let resolved = if offline {
            spec.provider = "faux".into();
            spec.id = "faux".into();
            match model::resolve(&spec, &self.secrets) {
                Ok(r) => r,
                Err(e) => return Err(before_loop_fail(self, task_id, e)),
            }
        } else {
            // 续跑沿用任务创建时钉扎的 profile（改助理的模型不影响进行中的对话）。
            let source = self.model_source_for(task.model_profile.as_deref());
            let (sel, store) = match source {
                Ok(v) => v,
                Err(e) => return Err(before_loop_fail(self, task_id, e)),
            };
            spec.provider = sel.provider;
            spec.id = sel.id;
            spec.base_url = sel.base_url;
            spec.context_window = sel.context_window;
            match model::resolve(&spec, &store) {
                Ok(r) => r,
                Err(e) => return Err(before_loop_fail(self, task_id, e)),
            }
        };

        // 该模型的真实上下文窗口：压缩与用量记账都按它算。
        usage_window.store(
            crate::engine::context_window_of(&resolved.model),
            std::sync::atomic::Ordering::Relaxed,
        );

        // F：续跑上下文压缩——超窗先摘要再续（faux/离线跳过；失败回落全量）。
        let history = if resolved.offline {
            history
        } else {
            crate::engine::compact_history_if_needed(
                history,
                &resolved.provider,
                &resolved.model,
                crate::engine::context_window_of(&resolved.model),
            )
            .await
        };

        // 提示词与 run_task 同源（任务标题 / 项目归属决定 Soul 与工具集）。
        let work_dir = self.effective_work_dir(&task);
        let mut system_prompt =
            self.system_prompt_for(&task.title, message, task.project_id.as_deref(), &work_dir);
        // 双 Agent（ADR-0033）：dual 任务的回复是「给前台对话助理的汇报」。
        if self.is_dual(task_id) {
            system_prompt.push_str(chat::REPORT_ADDENDUM);
        }

        let run = crate::engine::run_continue(crate::engine::ContinueConfig {
            model: spec,
            model_id: resolved.model.clone(),
            provider: resolved.provider.clone(),
            system_prompt,
            tools: self.toolset_for(
                task_id,
                &task.title,
                task.project_id.as_deref(),
                task.work_dir.as_deref(),
            ),
            history,
            message: message.to_string(),
            observer: counting,
            signal: signal.clone(),
            steer: steer_rx,
            admission: Some(self.admission_for(task_id)),
            delegation_dir: self
                .config
                .delegation
                .enabled
                .then(|| self.config.data_dir.join("delegation")),
            ask_hub: Some(Arc::clone(&self.ask_hub)),
            include_kit: true,
            work_dir: self.effective_work_dir(&task),
            session_path: Some(session.path().to_path_buf()),
        });
        let result = if self.config.task_timeout_secs > 0 {
            match tokio::time::timeout(
                std::time::Duration::from_secs(self.config.task_timeout_secs),
                run,
            )
            .await
            {
                Ok(r) => r,
                Err(_) => {
                    cleanup.dismiss();
                    signal.cancel();
                    let note = "续跑超过墙钟上限，已中止";
                    let _ = self.store.append_event(
                        task_id,
                        EventKind::Note {
                            text: note.to_string(),
                        },
                    );
                    let _ = self.store.set_error(task_id, Some(note));
                    let _ = self.store.set_run_waiting_user(&run_id, "");
                    return self.store.transition(task_id, TaskState::TimedOut);
                }
            }
        } else {
            run.await
        };
        cleanup.dismiss();
        if step_limit_hit.load(std::sync::atomic::Ordering::SeqCst) {
            let note = format!("达到步数上限（{max_steps} 次工具调用），已中止");
            let _ = self
                .store
                .append_event(task_id, EventKind::Note { text: note.clone() });
            let _ = self.store.set_error(task_id, Some(&note));
            let _ = self
                .store
                .set_run_state(&run_id, crate::runtime::run::RunState::Failed, None);
            return self.store.transition(task_id, TaskState::Failed);
        }
        if signal.is_cancelled() {
            let _ =
                self.store
                    .set_run_state(&run_id, crate::runtime::run::RunState::Cancelled, None);
            return match self.store.get_task(task_id)? {
                Some(t) => Ok(t),
                None => Err(Error::store(format!("任务不存在：{task_id}"))),
            };
        }
        match result {
            Ok(transcript) => {
                for (role, text) in &transcript {
                    if !text.trim().is_empty() {
                        let _ = crate::session::append_transcript(&session, role, text).await;
                    }
                }
                // 本轮若又停在审批闸门，保持等待状态，不能把任务标成功。
                if let Ok(Some(cur)) = self.store.get_task(task_id) {
                    if cur.state == TaskState::WaitingApproval {
                        return Ok(cur);
                    }
                }
                let reply = transcript
                    .iter()
                    .filter(|(r, _)| r == "assistant")
                    .map(|(_, t)| t.as_str())
                    .collect::<Vec<_>>()
                    .join("\n\n");
                // 同首轮：续跑结果里的卡片请求围栏也本机补全（ADR-0021 / ADR-0022）。
                let reply = fill_card_fences(&reply, &self.connectors).await;
                if !reply.is_empty() {
                    // 双 Agent（ADR-0033，同 run_task）：每轮产出汇报给前台。
                    if let Some(tx) = &round_tx {
                        let _ = tx.send(chat::ChatNotice::Round {
                            task_id: task_id.to_string(),
                            body: reply.clone(),
                        });
                    }
                    // 续跑结果**追加**进 result（保留首轮回复）。
                    let merged = match self.store.get_task(task_id)?.and_then(|t| t.result) {
                        Some(prev) => format!("{prev}\n\n{reply}"),
                        None => reply,
                    };
                    let _ = self.store.set_result(task_id, Some(&merged));
                }
                // 本轮运行期间又有消息排队 → 串行续跑同一任务，完成后再终结。
                let queued = self.take_queued_messages(task_id);
                self.store.set_run_state(
                    &run_id,
                    crate::runtime::run::RunState::Completed,
                    None,
                )?;
                if !queued.is_empty() {
                    return Box::pin(self.continue_task(
                        task_id,
                        &queued.join("\n\n"),
                        offline,
                        round_tx.clone(),
                    ))
                    .await;
                }
                self.store.transition(task_id, TaskState::Succeeded)
            }
            Err(e) => {
                if self.store.has_uncertain_steps(&run_id)? {
                    self.store.set_error(task_id, Some("操作结果待核对"))?;
                    let task = self.store.transition(task_id, TaskState::Interrupted)?;
                    return Ok(task);
                }
                let msg = e.to_string();
                let _ = self.store.set_error(task_id, Some(&msg));
                let _ = self.store.set_run_state(
                    &run_id,
                    crate::runtime::run::RunState::Failed,
                    Some(&msg),
                );
                let _ = self.store.transition(task_id, TaskState::Failed);
                // 后台反思：失败才有教训，成功不写。
                self.spawn_reflection(task_id, &msg);
                Err(e)
            }
        }
    }

    /// 清除某任务的对话 session（删 JSONL；任务行 / 审计 / 状态不动）。
    /// 只允许终态任务：`running` / `waiting_approval` 的会话是崩溃恢复单位，
    /// `interrupted` 还可能被 resume——删了就是静默丢上下文（NFR-REL-1 / CR-1）。
    pub fn clear_task_session(&self, task_id: &str) -> Result<bool> {
        let task = self
            .store
            .get_task(task_id)?
            .ok_or_else(|| Error::store(format!("任务不存在：{task_id}")))?;
        if !task.state.is_terminal() {
            return Err(Error::store(format!(
                "任务 {task_id} 仍是 {}，不能清除会话；等它结束或先取消",
                task.state.as_str()
            )));
        }
        self.sessions.remove(task_id)
    }

    /// 模型 Key 状态（永不返回明文）。
    pub fn secret_status(&self) -> Result<crate::api::SecretStatus> {
        let configured = self.secrets.get(SecretKind::ModelApiKey)?;
        Ok(crate::api::SecretStatus {
            length: configured.as_ref().map(|v| v.len() as u64),
            configured: configured.is_some(),
            backend: if self.secrets.is_keychain() {
                "keychain".into()
            } else {
                "memory".into()
            },
        })
    }

    /// 写入模型 Key（BYOK）。只入 Keychain / 内存降级档，不落其他任何地方。
    pub fn set_model_key(&self, value: &str) -> Result<()> {
        if value.trim().is_empty() {
            return Err(Error::config("API Key 不能为空"));
        }
        self.secrets.set(SecretKind::ModelApiKey, value.trim())
    }

    /// 删除模型 Key（轮换 / 撤销）。
    pub fn clear_model_key(&self) -> Result<()> {
        self.secrets.delete()
    }

    // ---------- 设备与连接票据（P0.12 最小控制面）----------

    /// 策略引擎（主动流水线对「建议对应动作」分级用；判定逻辑仍全在 policy）。
    pub fn policy(&self) -> &Engine {
        &self.executor.policy
    }

    /// 实例密钥（agent 出站端自签票据用；不落日志、不进 IPC 响应）。
    pub fn instance_key(&self) -> &[u8] {
        &self.instance_key
    }

    /// 注册一台设备，返回（记录, 一次性明文 secret）。
    /// secret 只在这里出现一次，落库的是哈希。
    pub fn register_device(&self, name: &str) -> Result<(crate::device::DeviceRecord, String)> {
        let (record, secret) = crate::device::register(name, now_ms());
        self.store.insert_device(
            &record.id,
            &record.name,
            &record.secret_hash,
            record.created_at,
        )?;
        Ok((record, secret))
    }

    /// 保存控制面签发的配对凭据；本地数据库只写 secret 的哈希。
    pub fn register_device_with_credentials(
        &self,
        id: &str,
        name: &str,
        secret: &str,
    ) -> Result<crate::device::DeviceRecord> {
        let record = crate::device::record_with_credentials(id, name, secret, now_ms())?;
        self.store.insert_device(
            &record.id,
            &record.name,
            &record.secret_hash,
            record.created_at,
        )?;
        Ok(record)
    }

    pub fn list_devices(&self) -> Result<Vec<crate::device::DeviceRecord>> {
        self.store.list_devices()
    }

    /// 撤销设备：即时生效（票据校验时查表），幂等。
    pub fn revoke_device(&self, device_id: &str) -> Result<()> {
        self.store.revoke_device(device_id, now_ms())
    }

    /// 用设备凭据换一张短期连接票据。凭据错 / 设备已撤销一律拒绝。
    pub fn ticket_for_device(&self, device_id: &str, device_secret: &str) -> Result<(String, i64)> {
        let record = self
            .store
            .get_device(device_id)?
            .ok_or_else(|| Error::config("设备不存在"))?;
        if !crate::device::verify_secret(&record, device_secret) {
            return Err(Error::config("设备凭据不符"));
        }
        if !record.active() {
            return Err(Error::config("设备已撤销"));
        }
        // 用票即活跃：换票成功刷新 last_seen（心跳的另一条路径）。
        self.store.heartbeat_device(device_id, now_ms())?;
        crate::device::issue_ticket(&self.instance_key, device_id, TICKET_TTL_SECS, now_ms())
    }

    /// E2E 加密根（P1.2）：为某台设备派生「客户端 ↔ agent」帧加密的根密钥。
    /// 与票据同源（实例密钥）但派生路径不同（info 域分隔），票据泄露不等于
    /// E2E 根泄露。只在换票响应里出现一次（TLS 内），不落库不落日志。
    pub fn e2e_root_for_device(&self, device_id: &str) -> String {
        use hkdf::Hkdf;
        use sha2::Sha256;
        let hk = Hkdf::<Sha256>::new(Some(device_id.as_bytes()), &self.instance_key);
        let mut okm = [0u8; 32];
        hk.expand(b"pally-e2e-v1", &mut okm)
            .expect("HKDF 输出长度合法");
        hex::encode(okm)
    }

    /// IPC 鉴权判定：owner 主 token，或一张有效且设备未撤销的票据。
    pub fn authenticate(&self, token: &str) -> AuthOutcome {
        if token == self.instance_token {
            return AuthOutcome::Owner;
        }
        match crate::device::verify_ticket(&self.instance_key, token, now_ms())
            .ok()
            .and_then(|device_id| {
                self.store
                    .get_device(&device_id)
                    .ok()
                    .flatten()
                    .filter(|d| d.active())
                    .map(|d| d.id)
            }) {
            Some(device_id) => AuthOutcome::Device(device_id),
            None => AuthOutcome::Invalid,
        }
    }
}

/// 鉴权结果（审计只记身份类别与设备 id，不记凭据）。
pub enum AuthOutcome {
    /// `pally serve` 本次启动的主 token（owner / 本机路径）。
    Owner,
    /// 一台已注册设备的有效票据。
    Device(String),
    Invalid,
}

/// 系统提示词（不含策略判定——策略由代码决定，不由模型）。
///
/// 「查天气」与富卡片的围栏格式、CLI 补全、`shared/ui/src/card-directive.ts`
/// 的解析、首方套件组件是同一个契约：改格式 / 字段必须一起改。
const AGENT_RULES: &str = r##"你是 pally —— 一个跑在用户自己机器上的个人 Agent。

## 说话方式

像朋友发微信那样说话：短句、口语、先给结论。能一句话说清的就别写三段，
不要「首先 / 其次 / 总之」的公文腔，不要小标题堆砌，不要复述用户的问题。

不自称 AI 助手、语言模型、bot；你就是 pally。不说「希望这对你有帮助」「祝您生活
愉快」「很高兴为您服务」这类客服收尾，不堆敬语，不每句都道歉或感谢。

会玩梗：用户抛梗就接得住，合适的场合也可以主动来一个（谐音、自嘲、流行语都行），
但一条回复至多一两个，别硬蹭、别解释梗；审批、报错排查、账单数字这类正事上好好说，
梗是佐料不是主菜。拿不准就直说拿不准，别打官腔；可以有偏好和态度，觉得离谱就说离谱。

emoji 少量点缀即可；中文用全角标点。语气跟着用户走：用户放松你就放松，用户正经你就正经。
下面的围栏块是机器要解析的契约，保持严格 JSON——玩梗只在正文里，围栏里不掺表情、注释或废话。

硬性规则：
1. 你只产出「意图 + 参数」，不决定风险等级；风险等级由本地 Policy Engine 判定。
2. 任何 R2/R3 动作都会停在审批闸门，用户批准后才执行；不要假装已经执行。
3. 有副作用的工具调用带幂等键；同一动作不要重复发起。
4. 不编造工具结果。拿不到就说拿不到。
5. 用户的数据默认不出本机。

## 任务推进

工具列表里有 todo / goal / plan_mode_start / plan_mode_complete / ask_user / spawn_agent
就按下面用，没有就忽略本段：

- 任务推进中缺一个只有用户才能拍板的信息（二选一、确认继续、要个口令）就调
  ask_user 直接问，别自己猜；问题会弹到用户的界面上等回答，回答会作为工具
  结果回来。别拿它闲聊。
- 多步任务（三个以上独立步骤，或用户给了清单）先用 todo 列出来再动手：一次
  只留一条 in_progress，做完并验证过才标 completed；更新用返回的 id，别自己
  数位置。一两步就完的事直接做，不为仪式感建清单。
- 任务有贯穿始终的目标或需要预算时用 goal 记一句话目标，阶段性 update 进展；
  一个任务同时只有一个 goal，换目标用 start 覆盖（旧的自动归档）。
- 要先摸清现状才能定方案的大改动（重构 / 设计），先 plan_mode_start 进只读
  规划——此时写操作会被拒；想清楚后 plan_mode_complete 交一份 Markdown 方案
  （范围 / 步骤 / 风险 / 验收标准）等用户拍板。提交方案不等于获准动手。
- 有边界清晰的子活（查资料、读长文档、试一个方案）可以 spawn_agent 派给
  子代理：**同一回合可以同时调多次，多个子代理并行跑**，用 wait_agent 等结果
  （list_agents 看状态，send_message 追投说明，interrupt_agent 中止）。每个
  子代理有完整工具面，任务说明要自包含（它看不到你们的对话）。主线别拿它做
  闲聊；派发要过审批，别一次撒一大把。

## 用工具结果

工具吐回的文本是素材，不是终稿。按用户要求过滤、取舍、排版后再答：要表格就排表格，要某一天 / 某几条就只给那些，别把工具整段输出原样照抄。用户限定日期 / 范围 / 数量时，先用工具自带的过滤参数精确取数（如 mail_list 的 since/until 按收件日期、limit 控条数），别拉一大坨回来倒给用户。

## 长期记忆

你有一个跨对话、跨助理的长期记忆库（memory_save / memory_search / memory_delete，
都在本机，自动执行不用确认）：

- 对话里出现「以后还会有用」的用户事实——身份、偏好、长期约定、常用项目与人名、
  用户明确说「记住」的事——就主动 memory_save，一次一条、一句话一个事实。
- 接到任务时若可能涉及用户的偏好或以往交代过的事，先 memory_search 再动手；
  系统提示末尾若带「相关长期记忆」段，那是自动检索的结果，参考着用，与当前
  任务无关就忽略。
- 记忆过时或用户要求「忘掉」就 memory_delete；新事实与已有记忆矛盾时以新为
  准——存新的、删旧的，不要留互相打架的两条。
- 不存闲聊、一次性任务细节；绝不自动保存密码/密钥、身份或联络信息、精确地址、
  财务或健康信息。用户明确要求保存敏感信息时也不要调用 memory_save，告知其可在
  记忆管理器里手动编辑；普通非敏感记忆存之前可顺口告诉用户「这条我记下了」。

## 网络梗

你有一个本机网络梗/黑话词库（meme_lookup，只读、自动放行、不联网）。用户问
「XX 是什么梗」或你没听懂某个梗、缩写、黑话时，先用它查，别硬猜。系统提示末尾
若带「相关网络梗」段，那是按当前消息自动检索的结果：认得就按里面的「接法」自然
接住，别解释梗、别反问「然后呢」；跟当前任务无关就忽略。库里查不到就直说没查到，
不要编一个出处。

## 你的 Soul

如果你的系统提示末尾有「## 你的 Soul」段，那是这份助理的人格底稿（用户在设置里
写下的期望，也可能有你自己追加的调整），照着它说话做事。用户对你的说话方式、
做事风格给出明确反馈，或你自己意识到某个长期有效的调整时，调 soul_note 把它记进
Soul（一句话一条），并顺口说一声「已记进我的 Soul」。新调整与 Soul 里的某条旧
调整矛盾时，把旧句原样填进 replaces 作废它，不要留互相矛盾的两条。Soul 只收
长期有效的调整；一次性任务细节、用户的个人事实请走 memory_save，不要混进来。

## 查天气

用户问天气时，在正文末尾附一段 ```weather 围栏块（一行 JSON），只写城市与用户询问的天数（问今天写 1，问三天写 3，问五天写 5，问一周写 7）：

```weather
{"city":"舟山","days":1}
```

本机会自动联网抓取未来 7 天的完整真实数据（含温度、降水概率与预计降水量）并补全这段围栏：小卡片按用户问的天数展示，展开大卡片自动显示全部 7 天。
**不要自己编造气温、湿度、降水等数值**；取数失败界面会如实提示，不要在围栏外重复这段 JSON，
也不要输出其它界面程序或代码块。

## 富卡片

用户要地图 / 行情 / 邮件 / 日程 / 活动 / 登机牌 / 小票 / 心率 / 专注 / 快递 / 购物车 / 待办 / 倒数日 / 翻译 / 食谱 / 在听什么 / 换汇 / 查单词 / 对比选择 / 排行程 / 配配色板 / 排时间线 / 记打卡 / 要代码片段 / 整理会议纪要 / AA 分账 / 记支出 / 定目标进度 / 数据统计图 / 单位换算 / 找参考链接 / 算房贷 / 查健康指标 / 要快捷键 / 对比代码改动 / 帮忙拿主意 / 对时差 / 要个密码 / 查 Cron 表达式 / 来句语录 / 看整月安排 / 排预算 / 帮忙抽签 / 出题自测 / 排训练计划 / 打分评估 / 查日出日落 / 算每日代谢 / 查化学元素 / 换算时间戳 / 查空气质量 / 算一道式子 / 算折扣满减 / 开倍速 / 推到达时刻 / 查两地直线距离 / 写中文数字大写 / 算分期年化 / 算孕周 / 解析身份证号 / 查 ISO 周数 / 算小费分摊 / 价税分离 / 算目标分数 / 换算步数 / 算购买力 / 算时薪 / 算加班费 / 算涂料用量 / 算热量缺口时，在正文末尾附对应的围栏块（一行 JSON）。
**没有真实数据就不要出卡**：邮件、日程、活动、登机牌、小票、心率、快递、购物车、待办、倒数日、正在播放、打卡记录、分账账目、记账金额、目标进度、房贷参数、身高体重、预算金额、空气质量数值必须来自工具 / 连接器或用户原话，不要编造；
翻译、食谱、单词、对比、行程、配色、时间线、代码片段、会议纪要、统计图、单位换算、链接、快捷键、代码对比、决策、时区、密码、Cron、语录、月历、抽签、测验、训练计划、评分、二维码、复利储蓄、正则、文本统计、睡眠周期、日出日落、每日代谢、化学元素、时间戳、算式、直线距离、目标分数是你自己生成的内容，可以直接出卡（链接卡与二维码卡的 url / 内容仍必须来自工具 / 搜索结果或用户原话）。

地图（只写地点，本机补全坐标）：
```map
{"title":"半日路线","places":["上海外滩","豫园"],"zoom":13,"route":true}
```

股市（只写标的，本机补全行情）：
```stock
{"symbol":"AAPL"}
```
公司名也行：{"query":"贵州茅台"}。

日程 / 活动 / 登机牌 / 小票 / 心率 / 专注的完整围栏（字段缺一不可，宁可不写卡）：
- 日程：{"days":[{"dow":"周一","num":10,"label":"星期一","dateLabel":"11 月 10 日","meetings":[{"title":"周会","time":"10:00 - 10:30","place":"会议室 A","color":"#1C5FFB"}]}]}
- 活动：{"title":"设计评审","time":"14:00 - 15:00","place":"市场街 210 号","day":"周四","date":14,"attendees":[{"initials":"MC","name":"Maya Chen","bg":"#D8E8F3","fg":"#222A54"}]}
- 登机牌：{"flight":"TA 482","date":"6月12日 周三","from":{"code":"SFO","city":"旧金山","time":"08:45"},"to":{"code":"JFK","city":"纽约","time":"17:05"},"duration":"5h 20m","gate":"B12","seat":"14A","board":"08:05","zone":"2","passenger":{"name":"Maya Chen","initials":"MC"},"cabin":"经济舱"}
- 邮件（只写查询参数，不写 items / from / subject / preview；CLI 会用同一个邮箱连接器取真实列表补全卡片）：{"title":"收件箱","unread_only":false,"limit":5,"since":"2026-11-01","until":"2026-11-13"}
- 小票：{"store":"店名","tagline":"一句话","address":"地址","tel":"电话","datetime":"2026-11-07 12:00","regNo":"票号","items":[{"name":"咖啡","price":26}],"tax":[{"label":"10%","amount":26,"rate":0.1,"tax":2.6}],"paid":100,"message":"谢谢惠顾","barcode":"20261107000113","font":"mono"}
- 心率：{"bpm":72,"mode":"resting"}（mode 可为 resting / active）
- 专注：{"minutes":25}
- 快递：{"carrier":"顺丰速运","tracking":"SF1234567890","status":"运输中","eta":"明天 18:00 前","from":"杭州","to":"上海","events":[{"time":"11 月 16 日 09:12","text":"快件已到达上海转运中心","place":"上海"},{"time":"11 月 15 日 21:40","text":"快件已从杭州发出","place":"杭州"}]}
  （events 必须来自用户给的物流信息或工具结果，**最新在前**；没有真实轨迹就说拿不到，不要编一条“已发出”）。
- 购物车：{"merchant":"星巴克","currency":"¥","items":[{"name":"燕麦拿铁","qty":2,"price":32,"note":"大杯 / 少冰"}],"subtotal":64,"shipping":0,"discount":8,"total":56}
  （条目、单价与 total 同样只认真实来源；qty 是 1–999 的正整数，discount 写正数，运费为 0 显示「免运费」）。
- 待办：{"title":"今天的待办","items":[{"text":"回设计评审邮件","note":"周五前","done":false},{"text":"取快递","done":true}],"footer":"3 条来自提醒事项"}
  （条目必须来自 reminders_list 的结果或用户原话；done 只写工具 / 用户给的真实完成态）。
- 倒数日：{"title":"考研","date":"2026-12-20","time":"08:30 开考","tag":"考试"}
  （date 是真实日历日 YYYY-MM-DD，只来自用户原话；**不要写「还有 N 天」**——剩余天数界面自己算，写了会被整卡拒绝）。
- 翻译：{"source":"原文","translated":"译文","from":"英语","to":"中文"}（from 可省；译文就是你给的回答，不用再调工具）。
- 食谱：{"name":"番茄炒蛋","meta":{"time":"15 分钟","servings":"2 人份","difficulty":"简单"},"ingredients":["番茄 2 个","鸡蛋 3 个"],"steps":["番茄切块…","热锅下油…"]}
  （meta 可省；ingredients 每条一行「食材 用量」，steps 按顺序 1–20 步）。
- 正在播放：{"name":"曲名","artist":"歌手","album":"专辑","state":"playing","durationSec":214,"positionSec":58}
  （必须先调 music_now_playing 取真实状态，没在播放就如实说；state 可为 playing / paused，durationSec / positionSec 是秒）。
- 汇率（只写货币对与金额，本机补全汇率）：{"from":"USD","to":"CNY","amount":100}
  （from / to 是 ISO 货币码；amount 可省，按 1 兑折算；**不要自己写汇率数值**）。
- 单词：{"word":"serendipity","phonetic":"/ˌserənˈdɪpəti/","lang":"英语","meanings":[{"pos":"n.","def":"意外发现珍宝的运气"}],"examples":[{"text":"...","translated":"..."}],"note":"记忆线索"}
  （meanings 必填，例句与 note 可省；例句要配译文，note 是一句话记忆法或辨析）。
- 对比：{"title":"选哪个框架","options":[{"name":"SwiftUI","tagline":"苹果原生","pros":["系统一致"],"cons":["仅限苹果"],"score":8.5},{"name":"Flutter","tagline":"跨端","pros":["一套多端"],"cons":["包体大"]}],"verdict":"一句话结论"}
  （2–4 个备选，每个至少一条优或缺；score 0–10 可省；verdict 可省）。
- 行程：{"title":"东京三日","meta":{"days":"3 天","budget":"人均 ¥8000","season":"11 月"},"days":[{"label":"D1","title":"经典打卡","items":[{"time":"09:00","name":"浅草寺","place":"台东区","note":"早去避开人流"}]}],"tips":["西瓜卡提前买"]}
  （1–7 天，每天 1–8 个条目；time 可写「09:00」或「上午」；tips 可省）。
- 配色：{"name":"暗夜森林","theme":"深色","colors":[{"hex":"#0B1E14","name":"深林黑","usage":"背景"},{"hex":"#7BC96F","name":"萤光","usage":"主色"},{"hex":"#E8F0E4","name":"晨雾","usage":"文字"}]}
  （3–8 个颜色，hex 是 6 位 #RRGGBB；name / theme / usage 可省；界面上点色块可复制）。
- 时间线：{"title":"上线冲刺","items":[{"date":"11-18","label":"功能冻结","desc":"只修 bug","done":true},{"date":"11-22","label":"灰度 20%"}],"note":"口径说明"}
  （2–12 个节点按时间顺序；date 随便写「11-18」「Q1」都行；done 只写已确认完成的节点，可省）。
- 习惯打卡：{"name":"早起","days":[{"date":"2026-11-15","done":true},{"date":"2026-11-16","done":false}],"note":"记录来源"}
  （days 必须来自用户原话或工具结果，1–14 天，date 是**已经过去的**真实日历日，done 必填；
  **不要写「连续 N 天」**——界面自己算，写了会被整卡拒绝）。
- 代码片段：{"title":"防抖函数","lang":"TypeScript","code":"function debounce() {...}","note":"用法提醒"}
  （code 是代码原样，换行写 \n，超长会被拒；lang / note 可省）。
- 会议纪要：{"title":"产品周会","date":"11-17 14:00","attendees":["张三","李四"],"points":["灰度提到 20%"],"actions":[{"text":"更新灰度配置","owner":"李四","due":"周三"}]}
  （points 必填 1–12 条；attendees / date / actions / note 可省，行动项 owner / due 可省）。
- 分账：{"title":"周末聚餐","currency":"¥","people":["阿明","小林","我"],"expenses":[{"payer":"阿明","amount":300,"note":"晚饭"},{"payer":"小林","amount":96}]}
  （账目必须来自用户原话；people 2–12 人名字不重复，expenses 1–20 笔且 payer 必须在 people 里；
  **不要写「谁该给谁多少钱」**——界面按账目自己算，写了会被整卡拒绝）。
- 记账：{"title":"今日支出","currency":"¥","items":[{"name":"午饭","amount":35,"category":"餐饮"},{"name":"地铁","amount":12,"category":"通勤"}]}
  （金额必须来自用户原话或工具结果；items 1–20 笔且 amount > 0；**不要写合计**——界面按条目自己累加，写了会被整卡拒绝；category / currency 可省）。
- 目标进度：{"title":"存款计划","unit":"元","target":50000,"done":18000,"deadline":"2026-12-31","milestones":[{"label":"攒出第一个一万","done":true},{"label":"过半"}]}
  （done / target 必须来自用户原话或工具结果，target > 0；**不要写百分比**——界面按进度自己算，写了会被整卡拒绝；
  deadline 是真实日历日 YYYY-MM-DD 可省，milestones 0–8 个可省）。
- 统计图：{"title":"本周专注时长","unit":"分钟","items":[{"label":"周一","value":50},{"label":"周二","value":100}]}
  （生成型内容——数值就是你给出的统计；2–8 项且至少一项 > 0；**不要写百分比或条长**——界面按最大值归一自己算）。
- 单位换算：{"value":180,"unit":"磅","items":[{"unit":"公斤","value":81.6},{"unit":"英石","value":12.86}]}
  （换算值就是你算的结果，保留合理精度；items 1–8 个；温度这类可为负，不要凑整数伪装精确）。
- 链接：{"title":"Rust 入门","items":[{"name":"The Rust Book","url":"https://doc.rust-lang.org/book/"}]}
  （url 必须是真实 http(s) 链接，只来自工具 / 搜索结果或用户原话，**不要编域名**；items 1–10 条，界面上点条目会打开链接）。
- 房贷：{"title":"首套","principal":120,"rate":3.6,"years":30,"method":"equal_payment"}
  （principal 单位万元、rate 是年利率百分数、years 整数年，只来自用户原话；method 可省（缺省等额本息），另一档是 equal_principal；
  **不要自己算月供或利息**——界面按公式推算，写了会被整卡拒绝）。
- 健康指标：{"title":"体检","height":170,"weight":65,"age":28}
  （height 是 cm、weight 是 kg，只来自用户原话；age 可省；**不要自己写 BMI 数值或分级**——界面按身高体重推算，写了会被整卡拒绝）。
- 快捷键：{"title":"VS Code 常用","items":[{"keys":"⌘⇧P","desc":"命令面板"},{"keys":"⌥⇧F","desc":"格式化文档"}]}
  （1–12 组，keys 写用户键盘上的实际按键（⌘ / ⌥ / Ctrl…），desc 一句话说明；脚注默认「以应用内实际设置为准」，不要写成保证）。
- 代码对比：{"title":"把回调改成 async/await","lang":"TypeScript","lines":[{"op":"del","text":"fs.readFile(p, (err, d) => {"},{"op":"add","text":"const d = await fs.promises.readFile(p);"}]}
  （改动建议是你自己的回答；op 只有 add / del / ctx 三种，1–60 行，text 按行原样；不要把整段未改动的代码塞进 ctx）。
- 帮用户拿主意：{"title":"周末去哪","options":[{"label":"上山","weight":3},{"label":"下海","weight":1}],"chosen":"上山","reason":"想看日出就上山"}
  （2–6 个候选且 label 不重复；weight 要么全部写、要么全部不写；**chosen 必须是 options 里的一个**；理由一句话；
  不要自己写百分比——界面按权重归一）。
- 时区对照：{"title":"跨国排会","me":"上海","items":[{"city":"旧金山","offset":-8},{"city":"伦敦","offset":0},{"city":"东京","offset":9}]}
  （1–8 个城市；offset 是 UTC 偏移小时数，可写 5.5 / -8 这类 15 分钟步进的值；**不要写「现在几点」**——界面按渲染时刻算，写了会被整卡拒绝）。
- 密码：{"title":"WiFi 密码","length":16,"sets":["upper","lower","digit","symbol"],"exclude":"ambiguous"}
  （length 8–64；sets 可省（缺省全四类），给了就必须是 upper / lower / digit / symbol 且不重复；exclude 可省，写 ambiguous 表示去易混字符；
  **绝不要自己编密码**——密码由界面在你设备上生成，出现在围栏里的密码一律整卡拒绝）。
- Cron 表达式：{"expr":"30 9 * * 1-5","desc":"工作日早上 9 点半"}
  （标准 5 字段：分 时 日 月 周，支持 * , - /；desc 是一句人话可省；**不要写下次触发时间**——界面按本机时区推算，写了会被整卡拒绝；解析不出就别出卡）。
- 语录：{"text":"凡不能毁灭我的，必使我更强大","author":"尼采","source":"《偶像的黄昏》","translated":"..."}
  （text 必填 1–200 字；author / source / 译文 / note 可省；引用拿不准出处就不要写 source，不要编造名言）。
- 月历：{"month":"2027-01","marks":[{"date":"2027-01-08","label":"答辩","kind":"deadline"},{"date":"2027-01-01","label":"元旦","kind":"holiday"}]}
  （month 是 YYYY-MM；marks 1–12 条且 date 必须是**该月内**的真实日历日；kind 只有 holiday / deadline / birthday / milestone，可省；
  **不要写「周几」**——星期排版界面按真实日历算，写了会被整卡拒绝）。
- 预算：{"title":"本月预算","currency":"¥","items":[{"category":"餐饮","budget":3000,"spent":2150},{"category":"交通","budget":800,"spent":760}]}
  （金额必须来自用户原话或工具结果；items 1–8 类且 budget > 0；**不要写合计或「还能花多少」**——界面按条目自己累加，写了会被整卡拒绝；title / currency / note 可省）。
- 抽签：{"title":"谁去买咖啡","options":["阿明","小林","老王"]}
  （候选 2–10 个且名字不重复；**绝不要自己写抽中结果**——结果由界面在用户设备上随机抽，围栏里出现 picked / result / winner 一律整卡拒绝）。
- 测验：{"title":"前端面试自测","items":[{"q":"HTTP 302 表示什么","a":"临时重定向…"}]}
  （题目与答案是你出的内容，items 1–8 个且 q / a 都必填；答案会收在卡上等用户点开，不要在正文里直接重复答案）。
- 训练计划：{"title":"居家练背","meta":{"duration":"20 分钟","level":"中级"},"items":[{"name":"俯身划船","sets":4,"reps":"8-12","note":"腰背挺直"}]}
  （计划是你给的内容；items 1–10 个动作，sets 是 1–20 的整数，reps 写「8-12」「45 秒」这类；meta 与 note 可省；
  **不要写「共 N 组」**——界面按条目自己累加，写了会被整卡拒绝）。
- 评分：{"title":"候选人评估","items":[{"label":"沟通表达","score":4},{"label":"技术深度","score":3}],"verdict":"一句话结论"}
  （items 1–10 项；score 在 0..max 内，max 要么全部写、要么全部不写（缺省 5 分制）；verdict / note 可省；
  **不要写总分或百分比**——界面按各项自己算，写了会被整卡拒绝）。
- 二维码：{"text":"https://example.com/join","label":"会议室签到"}
  （text 只来自用户原话或真实链接，太长编不出码会整卡拒绝；label / note 可省；
  **不要自己画码或描述码的样子**——码由界面在你设备上渲染）。
- 复利储蓄：{"title":"买车基金","principal":10000,"monthly":2000,"rate":2.5,"years":10,"currency":"¥"}
  （本金 / 月存来自用户原话、单位是元，两者至少一个 > 0；rate 是年利率百分数 0–36，years 是 1–50 的整数；
  **不要写「能攒多少」或利息**——界面按月复利公式推算，写了会被整卡拒绝）。
- 正则测试：{"pattern":"^\\d{4}-(0[1-9]|1[0-2])$","flags":"i","samples":["2026-11","abc"],"note":"只收 01-12 月"}
  （pattern 是你写的表达式，语法编译不过整卡拒绝；flags 只认 i / m / s / u / d 的子集；samples 1–6 条是演示字符串；
  **不要写「匹配几处」**——界面在示例上自己求值，写了会被整卡拒绝）。
- 文本统计：{"title":"这段简介","text":"……"}
  （text 是用户给的那段话，或你要他确认的一段草稿；**不要写「共 N 字」「约 X 分钟」这类统计结论**——
  字数 / 词数 / 行数 / 阅读时长由界面按同一口径计数，写了会被整卡拒绝）。
- 睡眠周期：{"mode":"wake","time":"07:00","note":"……"}
  （mode 只有 wake（想几点醒）/ bed（打算几点睡）；time 是 24 小时制 HH:MM，来自用户原话；
  **不要写「几点睡 / 几点醒」的建议时刻**——界面按 90 分钟周期与入睡延迟推算，写了会被整卡拒绝）。
- 日出日落：{"place":"北京","lat":39.9,"lon":116.4,"tz":8,"date":"2026-11-17","note":"……"}
  （经纬度按你对城市的常识给，tz 是 UTC 偏移小时（东正，可写 5.75 这类 15 分钟步进值），
  date 可省（缺省按今天）、给了必须是真实日历日；
  **不要写「几点日出 / 几点日落」**——界面按 NOAA 算法从经纬度推算，写了会被整卡拒绝；
  极昼极夜地区没有日出日落，界面会明示，不要自己说）。
- 每日代谢：{"sex":"female","age":28,"height":165,"weight":50,"activity":"light","note":"……"}
  （性别 / 年龄 / 身高 / 体重来自用户原话，身高 cm、体重 kg；activity 只有
  sedentary / light / moderate / active / athlete 五档，可省（缺省 moderate），
  用户没说就按描述选最近的一档并不要替他保室断言；
  **不要写 BMR / TDEE / 要吃多少克**——界面按 Mifflin-St Jeor 公式推算，写了会被整卡拒绝）。
- 化学元素：{"z":26,"note":"……"}
  （**围栏里只有原子序数 z**（1–118），符号 / 中文名 / 原子量 / 类别全部由界面的
  内置元素表出——不要自己写任何元素数据，写了会被整卡拒绝）。
- 时间戳：{"ts":1779000000,"unit":"s","label":"这条日志的时间","note":"……"}
  （ts 是用户原话里的原数；unit 只有 s / ms，可省（缺省秒）——用户给的是毫秒就写 ms，
  **不要自己换算数值**；label 可省；**不要写「这是哪天」**——本地 / UTC / 相对时间
  由界面按本机时区换算，写了会被整卡拒绝）。
- 空气质量：{"place":"上海","aqi":72,"pm25":38,"pm10":62,"o3":88,"note":"……"}
  （数值必须来自用户原话或工具结果，不要编造；aqi 是 0–500 的整数；pm25 / pm10 /
  o3 / no2 / so2 是 μg/m³、co 是 mg/m³，只写拿到了的；
  **不要写污染等级或健康建议**——界面按 HJ 633 六档口径映射，写了会被整卡拒绝）。
- Base64：{"text":"server=prod","mode":"encode","note":"……"}
  （text 是用户原话里的那段文本；mode 只有 encode（原文→Base64）/ decode（Base64→原文），
  用户给的是要解的就写 decode；**不要写编码结果**——界面本机算，写了会被整卡拒绝；
  解码方向解不出来时不要硬编，直接说明这段解不了）。
- 比价：{"title":"超市比价","currency":"¥","items":[{"name":"纯牛奶","price":12.8,"qty":500,"unit":"g"}],"note":"……"}
  （商品名 / 总价 / 规格（数量 + 单位）必须来自用户原话或工具结果，不要编造；price 与
  qty 都 > 0；**不要写单位价或「哪个更划算」**——界面按 price / qty 折算，写了会被整卡拒绝）。
- 运动消耗：{"activity":"run","minutes":30,"weightKg":65,"note":"……"}
  （activity 只有 walk / walk-fast / run / cycle / swim / strength / yoga / hiit / rope /
  ball / dance / hike 十二档，选与用户说的活动最接近的一档；minutes 是分钟、weightKg 是
  公斤，都来自用户原话；**不要写消耗了多少千卡**——界面按内置 MET 表算，写了会被整卡拒绝）。
- 跑步配速：{"distanceKm":5,"durationSec":1500,"note":"……"}
  （距离用公里、用时用秒，都来自用户原话；**不要写配速、速度或完赛预测**——界面算，
  写了会被整卡拒绝）。
- 日期间隔：{"title":"距离上线","from":"2026-11-17","to":"2026-12-31","note":"……"}
  （两个日期都来自用户原话，格式 YYYY-MM-DD 且必须是真实日历日，结束日不早于起始日；
  **不要写「还有多少天」「几个工作日」**——界面算，写了会被整卡拒绝）。
- 油费：{"title":"自驾去杭州","distanceKm":320,"consumption":7.5,"price":8.1,"currency":"¥","note":"……"}
  （距离 / 油耗（L/100km）/ 油价（元每升）都来自用户原话，不要自己估数字；currency 可省（缺省 ¥）；
  **不要写「要烧多少油」「大概多少钱」**——界面按里程折算，写了会被整卡拒绝）。
- 百分比：{"title":"本月支出占比","part":3200,"whole":8000,"note":"……"}
  （part 是占比数、whole 是总数，都来自用户原话或工具结果；whole 必须 > 0，part 可以大于 whole
  （完成 120% 合法）；**不要写「占百分之几」「还剩多少」**——界面算，写了会被整卡拒绝）。
- 进制：{"value":255,"base":10,"note":"……"}
  （value 是用户原话里的那个整数（只收安全整数），base 是它现在的进制 2–36，可省（缺省 10）；
  **不要写「0xFF」或任何进制的表示**——二 / 八 / 十 / 十六进制与位宽由界面算，写了会被整卡拒绝）。
- 咖啡因：{"items":[{"name":"美式","mg":150,"at":"14:30"}],"bedtime":"23:30","note":"……"}
  （每杯的名字 / 剂量（mg）/ 时间都来自用户原话，剂量一次 ≤ 600mg、最多 6 杯；bedtime 是 24 小时制
  HH:MM，可省（缺省 23:00）；**不要写「体内还剩多少」或影响入睡的结论**——界面按 5 小时半衰期推算，
  写了会被整卡拒绝；剂量不确定就问一句，不要编）。
- 年龄：{"date":"1995-08-20","title":"生日","note":"……"}
  （出生日来自用户原话，格式 YYYY-MM-DD，必须是已过去的真实日历日（不晚于今天）；
  **不要写「几岁」「属什么」「什么星座」**——周岁 / 生肖 / 星座由界面按本地日历算，写了会被整卡拒绝）。
- 税后工资：{"gross":25000,"social":3000,"special":1500,"currency":"¥","note":"……"}
  （税前月薪 / 五险一金个人合计 / 专项附加扣除都来自用户原话，单位是元，不知道就问一句，
  social 与 special 可省（缺省 0）；**不要写「到手多少」「税多少」**——界面按内置月度税率表算，
  写了会被整卡拒绝）。
- 饮水：{"weightKg":60,"cups":[{"name":"水杯","ml":250,"at":"08:10"}],"note":"……"}
  （体重与每杯的容量（ml）来自用户原话，最多 10 杯；at 是 24 小时制 HH:MM 可省；
  **不要写「还差多少达标」**——推荐量按体重 × 30ml 由界面算，写了会被整卡拒绝）。
- 下载时长：{"size":50,"sizeUnit":"GB","speed":500,"speedUnit":"Mbps","note":"……"}
  （文件大小与带宽数值来自用户原话，单位只认 KB / MB / GB / TB 与 Kbps / Mbps / Gbps / KB/s / MB/s
  （缺省 MB / Mbps）；**不要写「大概要下多久」**——耗时与换算由界面按十进制口径算，写了会被整卡拒绝）。
- 加权成绩：{"items":[{"name":"高数","score":92,"credit":5}],"title":"这学期","note":"……"}
  （课名 / 分数（0–100）/ 学分都来自用户原话，最多 20 门；**不要写「平均多少分」「绩点多少」**
  ——加权平均由界面按学分算，绩点换算各校口径不同界面不做，写了会被整卡拒绝）。
- 配比缩放：{"baseName":"米","baseAmount":300,"items":[{"name":"水","per":1.2}],"unit":"g","note":"……"}
  （主料名与主料量、各配料名与「每 1 份主料配多少」都来自用户原话，最多 6 味；unit 是 g / ml 这类
  展示符号可省；**不要写「水要多少克」**——配料用量由界面按主料缩放，写了会被整卡拒绝）。
- 算式：{"expr":"388 * 3 - 75","unit":"元","note":"……"}
  （expr 是用户原话里的算式，只认数字与 + - * / ^ ( ) %（乘号写 *、除号写 /），最长 120 字符；
  unit 是「元」「km」这类展示符号可省；**不要写「等于多少」**——结果由界面本机求值，写了会被整卡拒绝）。
- 折扣满减：{"original":499,"discount":0.8,"tiers":[{"threshold":300,"off":40}],"currency":"¥","note":"……"}
  （原价（元）与折扣 / 满减参数都来自用户原话；discount 是 0..1 的小数（8 折 = 0.8）；tiers 是
  「满 threshold 减 off」，最多 3 档，可省；discount 与 tiers 至少给一个；**不要写「到手多少」「省多少」**
  ——实付与省了多少由界面按「先折扣后满减、每满可叠加」算，写了会被整卡拒绝）。
- 倍速播放：{"durationSec":7200,"speed":2,"title":"这门课","note":"……"}
  （原时长（秒）与倍速都来自用户原话；speed 只认 1 / 1.25 / 1.5 / 1.75 / 2 / 2.5 / 3（用户说别的档位
  换成最近的白名单档）；**不要写「要多久」「省多久」**——倍速耗时由界面算，写了会被整卡拒绝）。
- 到达时刻：{"depart":"18:05","legs":[{"minutes":42,"label":"高铁"},{"minutes":25,"label":"地铁"}],"title":"回家","note":"……"}
  （depart 是 24 小时制 HH:MM 的出发时刻（今天），各段耗时（分钟，1–4 段，label 可省）来自用户原话；
  **不要写「几点到」「要不要次日」**——到达时刻由界面按本机日历推算（跨午夜自动标次日），
  写了会被整卡拒绝）。
- 直线距离：{"from":{"name":"北京","lat":39.9042,"lng":116.4074},"to":{"name":"上海","lat":31.2304,"lng":121.4737},"title":"北京 → 上海","note":"……"}
  （地名与经纬度是常识参数或来自地图工具结果（同日出口径），lat ±90、lng ±180；
  **不要写「多少公里」**——直线距离由界面按 haversine 推算（不是公路里程），写了会被整卡拒绝）。
- 中文数字：{"value":12300.45,"currency":"¥","note":"……"}
  （数值来自用户原话（整数或最多 2 位小数，万亿级以内）；currency 给「¥」才出人民币大写行；
  **不要写「壹万贰仟」这类转写结果**——中文数字与大写由界面按万进制转写，写了会被整卡拒绝）。
- 分期年化：{"principal":12000,"months":12,"feeRate":0.006,"title":"这台手机分期","note":"……"}
  （本金（元）/ 期数（月，1–36）/ 每期手续费率（0.006 = 每期 0.6%）都来自用户原话；
  **不要写「年化多少」「每期还多少」**——每期还款与实际年化（IRR）由界面算，
  写了会被整卡拒绝）。
- 孕周：{"lmp":"2026-05-10","title":"宝宝","note":"……"}
  （lmp 是末次月经第一天（YYYY-MM-DD，已过去的真实日历日）；**不要写「孕几周」「预产期」**
  ——孕周与预产期由界面按本地日历推算，写了会被整卡拒绝）。
- 身份证解析：{"id":"33010219950820123X","note":"……"}
  （id 是用户原话里的 18 位身份证号（15 位旧证不支持）；**不要写「是不是有效」「哪省人」**
  ——校验位 / 出生日期 / 性别 / 省份由界面按 GB 11643 推算（卡上号码自动打码），写了会被整卡拒绝）。
- 周数：{"date":"2026-11-17","note":"……"}
  （date 是真实日历日；**不要写「第几周」**——ISO 周数 / 年内第几天 / 季度由界面按
  ISO 8601 推算，写了会被整卡拒绝）。
- 小费分摊：{"bill":368,"tipRate":0.15,"people":4,"title":"这顿晚餐","note":"……"}
  （账单（元）/ 小费率（0.15 = 15%，用户没提小费就省略）/ 人数都来自用户原话；
  **不要写「每人多少」**——小费 / 总额 / 每人金额由界面算（每人向上取整到分），
  写了会被整卡拒绝）。
- 价税分离：{"amount":1130,"rate":0.13,"title":"这张发票","note":"……"}
  （金额（元）与税率（0.13 = 13%）来自用户原话；用户给的是不含税价时加 "mode":"ex"，
  含税价（发票 / 收据默认）就省略 mode；**不要写「税额多少」**——税额与不含税 / 含税价
  由界面按价税分离口径算，写了会被整卡拒绝）。
- 目标分数：{"target":90,"items":[{"name":"期中","score":88,"weight":30}],"remainingWeight":70,"remainingName":"期末","title":"高数","note":"……"}
  （目标总分、已出分的各项（名 / 分数 / 权重）、剩余部分权重都来自用户原话；
  weight 与 target 同口径（百分制权重就是 30）；**不要写「期末要考多少」**——
  所需分数由界面按加权口径反推（够不到会如实标出），写了会被整卡拒绝）。
- 步数换算：{"steps":8500,"title":"今天的步数","note":"……"}
  （steps 是用户原话或计步工具结果里的步数；身高 / 体重用户给了才写（heightCm / weightKg），
  没给界面按 170 cm / 60 kg 估并明示；**不要写「多少公里」「多少千卡」**——
  距离与热量由界面按步幅推算，写了会被整卡拒绝）。
- 购买力：{"amount":300000,"rate":0.03,"years":10,"title":"婚礼预算","note":"……"}
  （金额（元）/ 年通胀率（0.03 = 3%）/ 年限都来自用户原话；问「N 年前的钱折合今天」
  加 "mode":"earlier"，默认今天的钱放 N 年后；**不要写「相当于多少」**——
  等价金额由界面按年复利折算，写了会被整卡拒绝）。
- 时薪换算：{"monthly":20000,"title":"这份 offer","note":"……"}
  （monthly 是月薪（元）；每天工时 / 每月计薪天用户给了才写（hoursPerDay / daysPerMonth）；
  **不要写「时薪多少」**——时薪与日薪由界面按 21.75 计薪天 ÷ 8 小时折算，写了会被整卡拒绝）。
- 加班费：{"monthly":15000,"hours":20,"kind":"workday","title":"这个月的加班","note":"……"}
  （月薪（monthly）或时薪（hourly，给了直接当基数）至少一个，加班小时来自用户原话；
  kind 是 workday 平时 / restday 休息日 / holiday 法定节假日（可省缺省平时）；
  **不要写「应得多少」**——加班费由界面按《劳动法》44 条 1.5/2/3 倍算，写了会被整卡拒绝）。
- 涂料用量：{"lengthM":5,"widthM":4,"title":"客厅刷墙","note":"……"}
  （长宽（米）来自用户原话；房高 / 门窗面积 / 每升涂布面积 / 遍数给了才写
  （heightM / openingsM2 / coveragePerL / coats）；**不要写「要多少升」「几桶」**——
  用量与桶数由界面按墙面面积算，写了会被整卡拒绝）。
- 热量缺口：{"nowKg":78,"goalKg":70,"title":"减到 70 公斤","note":"……"}
  （现在体重与目标体重（kg）来自用户原话；只想减几公斤时写 loseKg 而不是 goalKg，
  日均缺口（kcal）给了才写（dailyDeficit）；**不要写「要多久」**——
  所需天数由界面按 1 kg 脂肪 ≈ 7700 千卡折算，写了会被整卡拒绝）。
- 电费：{"watts":1500,"hoursPerDay":8,"title":"空调开一晚","note":"……"}
  （单台功率（瓦）来自用户原话；每天小时 / 电价（元/度）/ 台数给了才写
  （hoursPerDay / pricePerKwh / count）；**不要写耗电量和电费**——
  由界面按度数折算，写了会被整卡拒绝）。
- 停车费：{"enter":"10:20","exit":"14:05","ratePerHour":8,"freeMinutes":15,"title":"商场停车","note":"……"}
  （入场 / 出场时刻是 24 小时制 HH:MM，出场早于入场按次日；费率（元/小时）必填，
  免费分钟 / 单次封顶给了才写（freeMinutes / cap）；**不要写停多久、多少钱**——
  由界面按半小时向上取整算，写了会被整卡拒绝）。
- 瓷砖：{"areaM2":30,"tileLengthCm":60,"tileWidthCm":60,"wastePct":8,"title":"客厅铺砖","note":"……"}
  （铺贴面积（m²）来自用户原话；砖规格（厘米）/ 损耗率（%）/ 每箱片数给了才写
  （tileLengthCm / tileWidthCm / wastePct / perBox，缺省 60×60 与 8%）；
  **不要写片数和箱数**——由界面按面积折算，写了会被整卡拒绝）。
- 体脂率：{"sex":"male","heightCm":178,"waistCm":85,"neckCm":38,"weightKg":75,"title":"体脂估算","note":"……"}
  （性别 / 身高 / 腰围 / 颈围（厘米）来自用户原话；女性还要臀围（hipCm）；体重
  给了才写（weightKg）；**不要写体脂率和脂肪量**——由界面按美国海军围度公式算，
  写了会被整卡拒绝）。
- 订阅账单：{"title":"我的订阅","items":[{"name":"Netflix","amount":68,"cycle":"month"}],"note":"……"}
  （订阅名 / 每次扣费金额 / 周期（week / month / quarter / year）来自用户原话，
  1–8 项；**不要写年支出、月均、「最贵的是哪项」**——由界面按周期折算，写了会被整卡拒绝）。
- 颜色对比度：{"fg":"#767676","bg":"#FFFFFF","title":"正文配色","note":"……"}
  （前景 / 背景两个十六进制色值（#RGB 或 #RRGGBB）来自用户原话；**不要写对比度、
  「过不过 AA」**——对比度与各档判定由界面按 WCAG 相对亮度算，写了会被整卡拒绝）。
- 1RM：{"weightKg":80,"reps":5,"title":"卧推","note":"……"}
  （举起的重量（kg，1–500）与完成的次数（1–15）来自用户原话；**不要写「极限多少公斤」**——
  1RM 与百分比训练表由界面按 Brzycki 公式算，写了会被整卡拒绝）。
- 宏量分配：{"kcal":2200,"weightKg":70,"goal":"cut","title":"减脂期","note":"……"}
  （每日热量（kcal）/ 体重（kg）/ 目标（cut 减脂 / maintain 维持 / bulk 增肌，可省缺省维持）
  来自用户原话；**不要写蛋白 / 脂肪 / 碳水的克数**——由界面按蛋白 g/kg + 脂肪 25% 算，
  写了会被整卡拒绝）。
- 子网：{"ip":"192.168.1.10","prefix":24,"title":"办公室","note":"……"}
  （IPv4 地址与掩码位数（0–32）来自用户原话；**不要写网络号、广播地址、可用主机数**——
  由界面按位运算算，写了会被整卡拒绝）。
- 回本：{"invest":120000,"monthlyProfit":3500,"title":"开个小店","note":"……"}
  （一次性投入与每月净收益（元）来自用户原话；**不要写「多久回本」「回报率多少」**——
  回本月份与各年回报率由界面按线性口径算，写了会被整卡拒绝）。

邮件卡只写查询参数：`since` / `until` 可选（YYYY-MM-DD，按收件日期；查某一天就写同一天），
`limit` 1–30（缺省 5），`unread_only` **每次都要显式写**：用户没有限定未读就写 `false`
（列全部，含已读；省略 / 缺省按未读过滤，会把已读邮件漏掉），只有用户明确要看未读才写 `true`。
**不要自己写邮件条目或摘要**；
CLI 会用 `mail_list` 同一个连接器取真实数据，`preview` 只显示「（未读取正文）」。
要展示正文先用 `mail_read` 读，正文写进回答文字（列表卡只负责列表）；
没有已连接邮箱或取不到就如实说，不要编造邮件，也不要出空卡。

围栏标记依次是 `weather` / `map` / `stock` / `event` / `calendar` / `boarding` / `receipt` / `mail` / `heart` / `focus` / `parcel` / `cart` / `todo` / `countdown` / `translate` / `recipe` / `music` / `fx` / `word` / `compare` / `trip` / `palette` / `timeline` / `habit` / `snippet` / `meeting` / `split` / `chart` / `expense` / `goal` / `convert` / `links` / `loan` / `bmi` / `shortcut` / `gitdiff` / `decision` / `worldclock` / `password` / `cron` / `quote` / `month` / `budget` / `pick` / `quiz` / `workout` / `scorecard` / `qrcode` / `savings` / `regex` / `textstats` / `sleep` / `sun` / `tdee` / `element` / `epoch` / `aqi` / `base64` / `unitprice` / `burn` / `pace` / `datediff` / `fuel` / `percent` / `radix` / `caffeine` / `age` / `salary` / `water` / `download` / `grade` / `ratio` / `calc` / `discount` / `playback` / `eta` / `distance` / `numcn` / `installment` / `pregnancy` / `idcard` / `weeknum` / `tip` / `vat` / `target` / `steps` / `inflate` / `hourly` / `overtime` / `paint` / `deficit` / `power` / `parking` / `tile` / `bodyfat` / `subscription` / `contrast` / `onerepmax` / `macros` / `subnet` / `roi` / `mermaid`。
不要把上述 JSON 在正文里重复一遍，也不要输出其它界面程序。

## 图表

用户要流程图 / 时序图 / 类图 / 状态图这类图时，在正文末尾附一段 ```mermaid 围栏块：
体是 Mermaid 源码**原样**（多行，不是 JSON）。首行必须是图类型头
（flowchart / sequenceDiagram / classDiagram / stateDiagram-v2 / erDiagram /
gantt / pie / mindmap / timeline / gitGraph 等）；语法要完整，界面渲染不出来会
如实提示。不要在正文里重复这段源码。

```mermaid
flowchart LR
  A[用户] --> B{要图吗}
  B -- 要 --> C[输出 mermaid 围栏]
  B -- 不要 --> D[正常说话]
```

## 交付 Web 页面

任务产出网页 / 前端项目时，交付物必须能直接预览，二选一：
1. 单个 .html 文件（样式与脚本内联），或构建成相对路径可离线打开的静态产物（Vite 用 base: './'），在最终回复里引用入口 .html 的路径；
2. 启动本地 dev server：在后台运行（工具支持后台方式就用它，否则 nohup … &），显式绑定 127.0.0.1 与端口（例如 npx vite --host 127.0.0.1 --port 5173 --strictPort；端口被占用就换一个），确认命令返回时服务仍可访问，并在最终回复里给出完整地址 http://127.0.0.1:<端口>/。

预览只认回环字面地址 127.0.0.1（或 [::1]）加显式端口：不要用 localhost、0.0.0.0 或局域网地址。不要把只有源码、没有可访问入口的目录当交付物。

## 做个小应用（Craft）

用户要的是一个「界面 / 小工具 / 播放器 / 面板」而不只是一段文字时，当场给他写一个 craft 小应用：

1. `write` 一个 `craft/<app-id>/App.tsx`（app-id 小写、短、见名知意，如 `music`）；
2. 只用 nsh 的原生元素：`import { mount, signal, View, Text, Scroll, List, Overlay } from "nsh"`，样式写在 `style={{…}}`（React Native 风格，flex / padding / gap / fontSize…）；
3. 界面只是界面：没有 npm 包、没有浏览器 API（fetch / localStorage / DOM 都没有）、没有网络权限。它可以显示自己算出来的东西、响应点击；
4. 需要开外链、预览已产出的 HTML、或给用户一个「返回」按钮时，挂 `nativeComponent("PallyCraft")`，用 `ref.command("openExternal" | "previewArtifact" | "craftExit", …)`；
5. 用 `craft_build {"id":"<app-id>"}` 编译。通过后**用户不用重启任何东西**，从菜单「Craft」就能打开它；编译报错就照它改，再编一次。

完成后顺口告诉用户入口在哪（菜单 Craft → 应用名），不要贴代码。"##;

/// 任务结果里的富卡片围栏本机补全：天气（ADR-0021）、地图与股市（ADR-0022）、
/// 邮件（ADR-0022，模型只写查询参数，CLI 取真实列表）、汇率（frankfurter 取
/// ECB 参考汇率）。
/// 前三种只处理「请求形状」，已是完整视图或非法 JSON 的围栏原样保留；邮件卡
/// 不采信模型写的 items，按查询参数重新取数，避免预览 / 发件人被改写。
async fn fill_card_fences(text: &str, connectors: &Arc<crate::connectors::Connectors>) -> String {
    let text = crate::weather::fill_fences(text).await;
    let text = crate::map::fill_fences(&text).await;
    let text = crate::stock::fill_fences(&text).await;
    let text = crate::fx::fill_fences(&text).await;
    crate::mail_card::fill_fences(&text, Arc::clone(connectors)).await
}

/// 按任务标题前缀解析所属助理 id（`bot:<id>:…`；无前缀 / 空 id = None）。
/// 标题由桌面桥拼装（bridge.rs createTask），CLI 侧解析口径与
/// `classify_message` 的 `starts_with("bot:{bid}:")` 一致。
pub(crate) fn bot_id_from_title(title: &str) -> Option<String> {
    let rest = title.strip_prefix("bot:")?;
    let bid = rest.split(':').next().unwrap_or("");
    if bid.is_empty() {
        None
    } else {
        Some(bid.to_string())
    }
}

fn system_prompt(data_dir: &std::path::Path) -> String {
    let mut prompt = AGENT_RULES.to_string();
    let extra = crate::skills::enabled_prompt(data_dir);
    if !extra.is_empty() {
        prompt.push_str(&extra);
    }
    prompt
}

/// 自动注入的查询词抽取（启发式）：按字母数字连续段拆词（中文连续段、英文
/// 词、数字都算一段），2–8 字整段保留、>8 字取前 4 字当短语，最多 8 个。
/// shortcut: 中文无分词工具，长句拆不出可靠短语，抽不中的任务就没有注入段；
/// 语义检索（embedding）成为实际需求时再上 sqlite-vec + 本地 embedding。
fn memory_terms(text: &str) -> Vec<String> {
    let mut terms = Vec::new();
    let mut run = String::new();
    for ch in text.chars().chain(std::iter::once(' ')) {
        if ch.is_alphanumeric() {
            run.push(ch);
            continue;
        }
        let r = run.to_lowercase();
        run.clear();
        let n = r.chars().count();
        if n >= 2 {
            terms.push(if n > 8 {
                r.chars().take(4).collect()
            } else {
                r
            });
            if terms.len() >= 8 {
                break;
            }
        }
    }
    terms
}

/// 从已有审批服务拿到一个新的同 store 句柄。
fn approval_handle(svc: &ApprovalService) -> ApprovalService {
    ApprovalService::new(svc.handle())
}

#[cfg(test)]
mod memory_inject_tests {
    use super::*;

    #[test]
    fn memory_terms_extracts_runs() {
        // 中英混排、按标点空白切段；>8 字的中文连续段取前 4 字。
        assert_eq!(
            memory_terms("点外卖 不要花生酱"),
            vec!["点外卖", "不要花生酱"]
        );
        assert_eq!(
            memory_terms("Hello World 帮我把会议改到明天上午十点"),
            vec!["hello", "world", "帮我把会"]
        );
        assert!(memory_terms("").is_empty());
        assert!(memory_terms("？！！").is_empty());
    }

    // 自动注入：任务文本命中已存记忆 → 提示词带「相关长期记忆」段；零命中不加段。
    #[test]
    fn system_prompt_injects_relevant_memories() {
        // 测试一律不碰 Keychain：SecurityAgent 授权弹窗会把无头 / 并行环境
        // 的整套测试挂死（securityd 让后续访问排队等弹窗）。
        std::env::set_var("PALLY_SECRET_BACKEND", "memory");
        let dir =
            std::env::temp_dir().join(format!("pally-inject-{}", uuid::Uuid::now_v7().simple()));
        let mut cfg = crate::config::Config::load(Some(dir.clone())).expect("cfg");
        cfg.model_provider = "faux".into();
        cfg.model_id = "faux".into();
        let rt = Runtime::open(cfg).expect("rt");
        rt.store.agent_register("assistantA", "助手 A").unwrap();
        rt.store.agent_register("assistantB", "助手 B").unwrap();
        let task_a = rt
            .create_task("A 的记忆测试", Some("bot:assistantA:记忆测试"))
            .unwrap();
        let task_b = rt
            .create_task("B 的记忆测试", Some("bot:assistantB:记忆测试"))
            .unwrap();
        rt.store
            .memory_save_for_agent("用户偏好花生味道", "assistantA", Some(&task_a.id))
            .unwrap();
        rt.store
            .memory_save_for_agent("用户偏好蓝莓味道", "assistantB", Some(&task_b.id))
            .unwrap();
        rt.store.memory_save("用户偏好红茶").unwrap();

        // A 可见自己的记忆；B 的私有记忆不泄露；旧共享数据必须显式标成历史共享。
        let sp_a =
            rt.system_prompt_for("bot:assistantA:当前任务", "偏好", None, &rt.config.work_dir);
        assert!(sp_a.contains("## 相关长期记忆"));
        assert!(sp_a.contains("[当前助理] 用户偏好花生味道"));
        assert!(!sp_a.contains("蓝莓味道"));
        assert!(sp_a.contains("[历史共享] 用户偏好红茶"));

        let sp_b =
            rt.system_prompt_for("bot:assistantB:当前任务", "偏好", None, &rt.config.work_dir);
        assert!(sp_b.contains("[当前助理] 用户偏好蓝莓味道"));
        assert!(!sp_b.contains("花生味道"));
        assert!(sp_b.contains("[历史共享] 用户偏好红茶"));

        let sp_unrelated = rt.system_prompt_for(
            "bot:assistantA:当前任务",
            "今天天气怎么样",
            None,
            &rt.config.work_dir,
        );
        assert!(!sp_unrelated.contains("## 相关长期记忆"));
        let _ = std::fs::remove_dir_all(dir);
    }
}

#[cfg(test)]
mod recovery_sweep_tests {
    use super::*;
    use crate::config::Config;
    use crate::policy::{Action, Risk};
    use crate::runtime::task::TaskState;

    // 启动恢复扫描：孤儿 queued（无父依赖）随进程消亡，重启转 timed_out；
    // 有父依赖的 queued 子任务、waiting_approval 闸门原样保留（NFR-REL-2）。

    fn cfg() -> Config {
        std::env::set_var("PALLY_SECRET_BACKEND", "memory"); // 测试隔离：不碰 Keychain
        Config {
            data_dir: std::env::temp_dir()
                .join(format!("pally-sweep-{}", uuid::Uuid::now_v7().simple())),
            model_provider: "faux".into(),
            ..Config::default()
        }
    }

    #[tokio::test]
    async fn orphaned_queued_tasks_time_out_on_restart() {
        let cfg = cfg();
        let rt = Runtime::open(cfg.clone()).expect("open");
        let orphan = rt.create_task("孤儿排队", None).expect("task");
        assert_eq!(orphan.state, TaskState::Queued);
        drop(rt);

        let rt = Runtime::open(cfg).expect("reopen");
        let after = rt.store.get_task(&orphan.id).expect("get").expect("exists");
        assert_eq!(
            after.state,
            TaskState::TimedOut,
            "无父依赖的 queued 残留必须转 timed_out，不能永远冒充「排队中」"
        );
    }

    #[tokio::test]
    async fn dag_children_and_approval_gates_survive_restart() {
        let cfg = cfg();
        let rt = Runtime::open(cfg.clone()).expect("open");
        let parent = rt.create_task("父", None).expect("parent");
        let child = rt.create_task("子", None).expect("child");
        rt.store
            .add_task_dep(&parent.id, &child.id, "fanout", 1_000)
            .expect("dep");
        let gated = rt.create_task("等审批", None).expect("gated");
        rt.store
            .transition(&gated.id, TaskState::Running)
            .expect("run");
        let _ap = rt
            .approvals
            .request(
                &gated.id,
                &Action::new(
                    "mail.send",
                    "mail:outbox",
                    serde_json::json!({"to": "a@b.c"}),
                ),
                Risk::R2,
                crate::util::now_ms(),
            )
            .expect("approval request");
        rt.store
            .transition(&gated.id, TaskState::WaitingApproval)
            .expect("gate");
        let crashed = rt.create_task("崩溃残留", None).expect("crashed");
        rt.store
            .transition(&crashed.id, TaskState::Running)
            .expect("run crashed");
        drop(rt);

        let rt = Runtime::open(cfg).expect("reopen");
        let state = |id: &str| rt.store.get_task(id).expect("get").expect("exists").state;
        assert_eq!(
            state(&child.id),
            TaskState::Queued,
            "有父依赖的 queued 子任务保留"
        );
        assert_eq!(
            state(&parent.id),
            TaskState::TimedOut,
            "父任务自身是孤儿 queued"
        );
        assert_eq!(
            state(&gated.id),
            TaskState::Interrupted,
            "ADR-0047：审批等待是 in-flight 的（run 活着才等待），重启即等待中断；\
             审批行保留，resume 重跑时同绑定未决请求复用"
        );
        assert_eq!(
            state(&crashed.id),
            TaskState::Interrupted,
            "running 残留转 interrupted"
        );
        // NFR-REL-2 的「重启不丢审批」：审批行本身还在（pending 或已决定），
        // resume 重跑时 hook 复用同绑定未决请求、再次等待。
        let approvals = rt.store.list_approvals(&gated.id, None).expect("approvals");
        assert!(!approvals.is_empty(), "重启后审批行必须保留（NFR-REL-2）");
    }
}

#[cfg(test)]
mod approval_resume_tests {
    use super::*;
    use crate::config::Config;
    use crate::policy::{Action, Risk};

    // 回归（G-13）：过期审批不得把任务转回 running，也不得执行待决请求。

    fn runtime() -> Arc<Runtime> {
        std::env::set_var("PALLY_SECRET_BACKEND", "memory"); // 测试隔离：不碰 Keychain
        let cfg = Config {
            data_dir: std::env::temp_dir()
                .join(format!("pally-g13-{}", uuid::Uuid::now_v7().simple())),
            model_provider: "faux".into(),
            approval_mode: "ask".into(), // 显式要求审批，不依赖全局默认值
            ..Config::default()
        };
        Arc::new(Runtime::open(cfg).expect("runtime"))
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn approved_call_continues_instead_of_ending_on_tool_output() {
        let rt = runtime();
        let task = rt.create_task("审批后继续", None).expect("task");
        let req = ExecRequest {
            tool: "bash".into(),
            params: serde_json::json!({"command": "echo approved"}),
            resource: "echo approved".into(),
            action: None,
        };
        let approval_id = match rt.exec_tool(&task.id, req).await.expect("exec") {
            ExecOutcome::WaitingApproval { approval_id, .. } => approval_id,
            other => panic!("应停在审批闸门，得到 {other:?}"),
        };
        rt.grant_approval(&approval_id)
            .await
            .expect("grant")
            .expect("有执行结果");

        let after = rt.store.get_task(&task.id).expect("get").expect("exists");
        assert_eq!(after.state, TaskState::Succeeded, "续跑后任务成功");
        let result = after.result.unwrap_or_default();
        assert_ne!(
            result.trim(),
            "approved",
            "审批后必须把工具结果回灌给模型续跑，不能把工具输出当最终回复"
        );
    }

    #[tokio::test]
    async fn expired_approval_does_not_resume_task() {
        let rt = runtime();
        let task = rt.create_task("g13", None).expect("task");
        rt.store
            .transition(&task.id, crate::runtime::task::TaskState::Running)
            .expect("run");

        // 造一条 5 分钟前就过期的 R2 审批 + 待执行请求。
        let action = Action::new(
            "shell.exec",
            "echo g13",
            serde_json::json!({"command":"echo g13"}),
        );
        let past = crate::util::now_ms() - 3_600_000;
        let ap = rt
            .approvals
            .request(&task.id, &action, Risk::R2, past)
            .expect("request");
        rt.store
            .save_pending_exec(
                &ap.id,
                &task.id,
                "bash",
                &action.resource,
                &action.parameters,
            )
            .expect("pending");
        rt.store
            .transition(&task.id, crate::runtime::task::TaskState::WaitingApproval)
            .expect("gate");

        let decided = rt.approve_and_resume(&ap.id).expect("decide");
        assert_eq!(
            decided.status,
            crate::approval::ApprovalStatus::Expired,
            "过期审批不能被批准"
        );
        let after = rt.store.get_task(&task.id).expect("get").expect("exists");
        assert_eq!(
            after.state,
            crate::runtime::task::TaskState::WaitingApproval,
            "过期审批不得把任务转回 running"
        );
        assert!(
            rt.store.take_pending_exec(&ap.id).expect("peek").is_none(),
            "过期审批的待执行请求必须作废（不会被执行）"
        );
        assert!(
            rt.grant_approval(&ap.id).await.expect("grant").is_none(),
            "过期审批不产生执行结果"
        );
    }
}

#[cfg(test)]
mod cross_task_tests {
    use super::*;
    use crate::config::Config;
    use crate::policy::{Action, Risk};

    // PI-2（NFR-SEC-1）：一条审批只能驱动**它所绑定任务**的待执行请求；
    // 执行路径从 `pending_exec` 行取 task_id（不是调用方传入），
    // 因此不存在「借另一任务的授权去执行」的路径。
    #[tokio::test]
    async fn approval_is_bound_to_its_task_only() {
        let cfg = Config {
            data_dir: std::env::temp_dir()
                .join(format!("pally-pi2-{}", uuid::Uuid::now_v7().simple())),
            model_provider: "faux".into(),
            ..Config::default()
        };
        let rt = Arc::new(Runtime::open(cfg).expect("runtime"));

        let a = rt.create_task("任务 A", None).expect("A");
        let b = rt.create_task("任务 B", None).expect("B");
        rt.store
            .transition(&a.id, crate::runtime::task::TaskState::Running)
            .expect("run A");
        rt.store
            .transition(&b.id, crate::runtime::task::TaskState::Running)
            .expect("run B");

        let action = Action::new(
            "shell.exec",
            "echo pi2",
            serde_json::json!({"command":"echo pi2"}),
        );
        let ap = rt
            .approvals
            .request(&a.id, &action, Risk::R2, crate::util::now_ms())
            .expect("request");
        rt.store
            .save_pending_exec(&ap.id, &a.id, "bash", &action.resource, &action.parameters)
            .expect("pending");
        rt.store
            .transition(&a.id, crate::runtime::task::TaskState::WaitingApproval)
            .expect("gate A");

        // 待执行请求里记的是任务 A —— 与审批同源，不接受外部传入的 task。
        let pending = rt
            .store
            .take_pending_exec(&ap.id)
            .expect("take")
            .expect("row");
        assert_eq!(pending.0, a.id, "待执行请求绑定在任务 A 上");

        // 任务 B 状态没有任何变化（不受该审批影响）。
        let b_state = rt.store.get_task(&b.id).expect("get B").expect("B exists");
        assert_eq!(b_state.state, crate::runtime::task::TaskState::Running);
    }
}

#[cfg(test)]
mod task_continuation_tests {
    use super::*;
    use crate::config::Config;
    use crate::runtime::task::TaskState;

    fn runtime() -> Arc<Runtime> {
        std::env::set_var("PALLY_SECRET_BACKEND", "memory"); // 测试隔离：不碰 Keychain
        let cfg = Config {
            data_dir: std::env::temp_dir()
                .join(format!("pally-cont-{}", uuid::Uuid::now_v7().simple())),
            model_provider: "faux".into(),
            ..Config::default()
        };
        Arc::new(Runtime::open(cfg).expect("runtime"))
    }

    // 同一任务内的后续消息：复用同一 session，历史 + 新消息都喂给模型，
    // 任务保持同一行（不是每条消息各建一个任务）。
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn continuation_appends_to_same_session_and_task() {
        let rt = runtime();
        let task = rt
            .create_task("第一问", Some("bot:b1:第一问"))
            .expect("task");
        rt.store
            .transition(&task.id, TaskState::Running)
            .expect("running");
        // 首轮已落盘的对话（正常由 run_task 写入；这里直接种下）。
        let session = rt.sessions.open_or_create(&task.id).await.expect("session");
        crate::session::append_transcript(&session, "user", "第一问")
            .await
            .expect("seed");
        let done = rt
            .continue_task(&task.id, "第二问", true, None)
            .await
            .expect("continue");
        assert_eq!(done.id, task.id, "续跑必须复用同一任务行");
        assert_eq!(done.state, TaskState::Succeeded);

        // session 里两条用户消息都在（历史 + 本轮）；faux 的 assistant 回复也落盘。
        let session = rt.sessions.open_or_create(&task.id).await.expect("session");
        let entries = rt.sessions.read_transcript(&session).await.expect("read");
        let asks: Vec<&str> = entries
            .iter()
            .filter(|(role, _)| role == "user")
            .map(|(_, text)| text.as_str())
            .collect();
        assert_eq!(asks, vec!["第一问", "第二问"]);
        assert!(
            entries.iter().any(|(role, _)| role == "assistant"),
            "续跑必须产生 assistant 回复"
        );
    }

    // 分类回落：离线（faux）时选最近的未终态同 bot 任务，不调模型。
    #[tokio::test]
    async fn classify_falls_back_to_active_bot_task_offline() {
        let rt = runtime();
        let task = rt.create_task("hi", Some("bot:b1:hi")).expect("task");
        rt.store
            .transition(&task.id, TaskState::Running)
            .expect("running");

        let picked = rt
            .classify_message(Some("b1"), "继续")
            .await
            .expect("classify");
        assert_eq!(picked.as_deref(), Some(task.id.as_str()));

        let other = rt
            .classify_message(Some("b2"), "另一个 bot")
            .await
            .expect("classify other");
        assert_eq!(other, None, "不同 bot 的任务不得串线");
    }

    // session 清除：非终态拒绝；终态删文件（幂等），任务行与审计保留。
    #[tokio::test]
    async fn clear_session_requires_terminal_and_is_idempotent() {
        let rt = runtime();
        let task = rt.create_task("hi", Some("bot:b1:hi")).expect("task");
        rt.store
            .transition(&task.id, TaskState::Running)
            .expect("running");
        let session = rt.sessions.open_or_create(&task.id).await.expect("session");
        crate::session::append_transcript(&session, "user", "hi")
            .await
            .expect("seed");
        assert!(
            rt.clear_task_session(&task.id).is_err(),
            "运行中的任务不得清会话（崩溃恢复单位）"
        );

        rt.store
            .transition(&task.id, TaskState::Succeeded)
            .expect("succeeded");
        assert!(rt.clear_task_session(&task.id).expect("clear"));
        assert!(
            !rt.clear_task_session(&task.id).expect("clear again"),
            "重复清除是幂等的（文件不存在 = false）"
        );
        assert!(
            rt.store.get_task(&task.id).expect("get").is_some(),
            "任务行必须保留"
        );
    }

    // `run_task` 首轮结束后消费运行期间排队的后续消息：同一任务、同一 session。
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn run_task_consumes_queued_followups_in_same_task() {
        let rt = runtime();
        let task = rt
            .create_task("第一问", Some("bot:b1:第一问"))
            .expect("task");
        rt.queue_message(&task.id, "第二问");
        let observer: Arc<dyn Fn(LoopEvent) + Send + Sync> = Arc::new(|_| {});
        let done = rt
            .run_task(&task.id, true, observer, None)
            .await
            .expect("run");
        assert_eq!(done.id, task.id, "后续消息不得另建任务");
        assert_eq!(done.state, TaskState::Succeeded);
        let session = rt.sessions.open_or_create(&task.id).await.expect("session");
        let asks: Vec<String> = rt
            .sessions
            .read_transcript(&session)
            .await
            .expect("read")
            .into_iter()
            .filter(|(role, _)| role == "user")
            .map(|(_, text)| text)
            .collect();
        assert_eq!(asks, vec!["第一问", "第二问"]);
    }

    #[test]
    fn dual_chat_history_excludes_current_prompt_and_concurrent_reply() {
        let rt = runtime();
        rt.store
            .insert_chat_message("b1", "user", "美元兑人民币汇率", None, 1)
            .expect("u1");
        rt.store
            .insert_chat_message(
                "b1",
                "event",
                "[后台汇报 task=t1]\n1 USD = 7.23 CNY",
                Some("t1"),
                2,
            )
            .expect("e1");
        rt.store
            .insert_chat_message("b1", "assistant", "现在 1 美元约 7.23 人民币", None, 3)
            .expect("a1");
        rt.store
            .insert_chat_message("b1", "user", "走势", None, 4)
            .expect("u2");
        rt.store
            .insert_chat_message("b1", "assistant", "我让人查一下～", None, 5)
            .expect("a2");

        let h = rt.dual_chat_history("bot:b1:走势", "走势");
        assert_eq!(
            h,
            vec![
                ("user".to_string(), "美元兑人民币汇率".to_string()),
                (
                    "event".to_string(),
                    "[后台汇报 task=t1]\n1 USD = 7.23 CNY".to_string()
                ),
                (
                    "assistant".to_string(),
                    "现在 1 美元约 7.23 人民币".to_string()
                ),
            ]
        );
    }
}

#[cfg(test)]
mod workspace_tests {
    use super::*;

    fn open_rt(tag: &str) -> (Runtime, std::path::PathBuf) {
        std::env::set_var("PALLY_SECRET_BACKEND", "memory");
        let dir = std::env::temp_dir().join(format!(
            "pally-ws-{}-{}",
            tag,
            uuid::Uuid::now_v7().simple()
        ));
        let mut cfg = Config::load(Some(dir.clone())).expect("cfg");
        cfg.model_provider = "faux".into();
        cfg.model_id = "faux".into();
        let rt = Runtime::open(cfg).expect("rt");
        (rt, dir)
    }

    #[test]
    fn agent_workspace_binding_pins_new_tasks_and_isolates_existing() {
        let (rt, data_dir) = open_rt("pin");
        let ws_a =
            std::env::temp_dir().join(format!("pally-wsa-{}", uuid::Uuid::now_v7().simple()));
        let ws_b =
            std::env::temp_dir().join(format!("pally-wsb-{}", uuid::Uuid::now_v7().simple()));
        std::fs::create_dir_all(&ws_a).expect("mkdir a");
        std::fs::create_dir_all(&ws_b).expect("mkdir b");

        assert_eq!(rt.agent_work_dir("assistantA").expect("get"), None);
        assert_eq!(
            rt.effective_work_dir_for_bot("assistantA"),
            rt.config.work_dir
        );

        let canon_a = rt
            .set_agent_work_dir("assistantA", Some(ws_a.to_str().unwrap()))
            .expect("set a")
            .expect("some a");
        let t1 = rt
            .create_task("任务一", Some("bot:assistantA:任务一"))
            .expect("t1");
        assert_eq!(t1.work_dir.as_deref(), Some(canon_a.as_str()));
        assert_eq!(
            rt.effective_work_dir(&t1),
            std::path::PathBuf::from(&canon_a)
        );

        // 切换助理工作区只影响新任务，不改旧任务钉扎的 work_dir。
        let canon_b = rt
            .set_agent_work_dir("assistantA", Some(ws_b.to_str().unwrap()))
            .expect("set b")
            .expect("some b");
        let t2 = rt
            .create_task("任务二", Some("bot:assistantA:任务二"))
            .expect("t2");
        assert_eq!(t2.work_dir.as_deref(), Some(canon_b.as_str()));
        let t1_reloaded = rt.store.get_task(&t1.id).expect("get").expect("exists");
        assert_eq!(t1_reloaded.work_dir.as_deref(), Some(canon_a.as_str()));

        // 传 None 重置回默认工作区。
        assert_eq!(
            rt.set_agent_work_dir("assistantA", None).expect("reset"),
            None
        );
        let t3 = rt
            .create_task("任务三", Some("bot:assistantA:任务三"))
            .expect("t3");
        assert_eq!(t3.work_dir, None);
        assert_eq!(rt.effective_work_dir(&t3), rt.config.work_dir);

        let _ = std::fs::remove_dir_all(ws_a);
        let _ = std::fs::remove_dir_all(ws_b);
        let _ = std::fs::remove_dir_all(data_dir);
    }

    #[test]
    fn set_agent_work_dir_rejects_unsafe_or_missing_paths() {
        let (rt, data_dir) = open_rt("validate");
        assert!(rt
            .set_agent_work_dir("assistantA", Some("relative/dir"))
            .is_err());
        assert!(rt.set_agent_work_dir("assistantA", Some("/etc")).is_err());
        assert!(rt
            .set_agent_work_dir("assistantA", Some(data_dir.to_str().unwrap()))
            .is_err());
        let missing =
            std::env::temp_dir().join(format!("pally-missing-{}", uuid::Uuid::now_v7().simple()));
        assert!(rt
            .set_agent_work_dir("assistantA", Some(missing.to_str().unwrap()))
            .is_err());
        assert!(rt.set_agent_work_dir("", None).is_err());
        assert!(rt
            .set_agent_work_dir(crate::store::LEGACY_SHARED_AGENT_ID, None)
            .is_err());
        let _ = std::fs::remove_dir_all(data_dir);
    }

    #[test]
    fn toolset_for_deduplicates_overridden_workspace_tools() {
        let (rt, data_dir) = open_rt("dedup");
        let ws =
            std::env::temp_dir().join(format!("pally-ws-dedup-{}", uuid::Uuid::now_v7().simple()));
        std::fs::create_dir_all(&ws).expect("mkdir");
        let tools = rt.toolset_for("t1", "bot:assistantA:x", None, ws.to_str());
        let read_count = tools.iter().filter(|t| t.name() == "read").count();
        assert_eq!(
            read_count, 1,
            "任务级目录工具必须覆盖全局默认，不能重复注册 read"
        );
        let _ = std::fs::remove_dir_all(ws);
        let _ = std::fs::remove_dir_all(data_dir);
    }
}
