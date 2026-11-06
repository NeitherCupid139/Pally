//! Runtime 编排：把 store / policy / approval / tools / model / session 串成一条业务流水。
//!
//! 这里是 `apps/cli` 的**主干**：`pally run`、`pally serve` 与各子命令全部调用同一组函数，
//! 不得各自复制逻辑（`TECH_STACK.md` §1.5）。

use std::collections::HashMap;
use std::sync::Arc;

use tokio_util::sync::CancellationToken;

use crate::approval::Service as ApprovalService;
use crate::config::Config;
use crate::engine::{LoopEvent, RunConfig};
use crate::error::{Error, Result};
use crate::model::{self, ModelSpec};
use crate::policy::{Decision, Engine};
use crate::runtime::task::{EventKind, Task, TaskState};
use crate::secret::{SecretKind, Store as SecretStore};
use crate::session::Sessions;
use crate::store::Store;
use crate::tools::{EchoTool, ExecOutcome, ExecRequest, Executor, Registry};
use crate::util::now_ms;

pub mod scheduler;
pub mod task;

/// 运行中任务的取消令牌表（task_id → signal）。
///
/// `run_task` 注册、结束后移除；`cancel_task` 据此真正中止运行中的 agent。
/// `tools::Executor` 也读它，把取消信号传给正在执行的工具。
pub type SignalMap = std::sync::Mutex<HashMap<String, CancellationToken>>;

/// 运行时句柄。构造一次，全局共享。
pub struct Runtime {
    pub config: Config,
    pub store: Store,
    pub sessions: Sessions,
    pub approvals: ApprovalService,
    pub executor: Arc<Executor>,
    pub secrets: SecretStore,
    pub registry: Arc<Registry>,
    /// 本机连接器授权（Apple Mail / Calendar / Reminders）。
    pub connectors: Arc<crate::connectors::Connectors>,
    /// 运行中任务的取消令牌表。
    pub signals: Arc<SignalMap>,
    /// 实例密钥：签发/校验连接票据（P0.12）。与 ipc.token 互相独立。
    instance_key: Vec<u8>,
    /// 本次运行时的主 token（owner / 本机路径）。`serve` 把它写进 ipc.json。
    pub instance_token: String,
    /// 模型配置导入 / `pally model use` 的免重启覆盖（None = 用 config.toml）。
    pub model_override: std::sync::Mutex<Option<crate::model::ModelSelection>>,
    /// 运行中任务收到的后续消息（`task.chat` 在任务忙时排队，不另起并发轮次）。
    pending_messages: std::sync::Mutex<HashMap<String, Vec<String>>>,
}

/// 连接票据有效期。短期：泄露窗口以分钟计，撤销靠 `device revoke`。
pub const TICKET_TTL_SECS: i64 = 900;

impl Runtime {
    /// 打开运行时；启动时做一次恢复扫描（不自动重放副作用）。
    pub fn open(config: Config) -> Result<Self> {
        let store = Store::open(config.db_path())?;
        let sessions = Sessions::new(config.sessions_dir())?;
        let approvals = ApprovalService::new(store.clone());

        // 启动清理：过期审批一律标记（不允许「挂着永远有效」）。
        let swept = approvals.sweep_expired(crate::util::now_ms())?;
        if swept > 0 {
            tracing::info!(target: "pally::runtime", count = swept, "启动时清理过期审批");
        }

        // 恢复扫描：**只有 `running`** 才算上一进程的崩溃残留，转 `interrupted`。
        //
        // `waiting_approval` 是合法的跨进程持久状态（等人审批），必须原样保留；
        // 把它当崩溃处理会导致「重启即丢审批」（违反 NFR-REL-2）。
        let mut interrupted = 0usize;
        for task in store.list_tasks(None)? {
            if task.state == TaskState::Running
                && store.transition(&task.id, TaskState::Interrupted).is_ok()
            {
                interrupted += 1;
            }
        }
        if interrupted > 0 {
            tracing::warn!(
                target: "pally::runtime",
                count = interrupted,
                "有任务在上次运行中被中断；不会自动重放，需人工 `pally task resume|abandon`"
            );
        }

        // 取消令牌表：run_task 注册、cancel_task 唤醒；Executor 借用同一份。
        let signals: Arc<SignalMap> = Arc::new(std::sync::Mutex::new(HashMap::new()));
        let connectors = Arc::new(crate::connectors::Connectors::load(&config.data_dir)?);
        let registry = Arc::new(Self::build_registry(&config, &connectors, &store));
        let policy = Engine::permissive_local().with_work_dir(&config.work_dir);
        let executor = Arc::new(Executor::new(
            Arc::clone(&registry),
            policy,
            approval_handle(&approvals),
            store.clone(),
            Arc::clone(&signals),
            config.log_body,
        ));

        Ok(Self {
            // 先取 data_dir 再移动 config（字段求值按书写顺序）。
            instance_key: crate::device::load_or_create_instance_key(&config.data_dir)?,
            config,
            store,
            sessions,
            approvals,
            executor,
            secrets: SecretStore::open(SecretKind::ModelApiKey)?,
            registry,
            connectors,
            signals,
            instance_token: uuid::Uuid::now_v7().to_string(),
            model_override: std::sync::Mutex::new(None),
            pending_messages: std::sync::Mutex::new(HashMap::new()),
        })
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
        }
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
            None => Ok((
                self.model_selection(),
                SecretStore::open(SecretKind::ModelApiKey)?,
            )),
            Some(id) => {
                let p = self
                    .store
                    .get_model_profile(id)?
                    .ok_or_else(|| Error::config(format!("模型 Profile「{id}」不存在")))?;
                let slot = SecretStore::open_named(&format!("model-api-key:{id}"))?;
                Ok((
                    crate::model::ModelSelection {
                        provider: p.provider,
                        id: p.model,
                        base_url: p.base_url,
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
        };
        self.store
            .upsert_model_profile(&crate::model::ModelProfile {
                id: cand.id.clone(),
                provider: sel.provider.clone(),
                model: cand.model.clone(),
                base_url: Some(cand.base_url.clone()),
                label: cand.model_label.clone(),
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
    /// 注册内建工具集（read/write/edit/bash/grep/find/ls）——经 `loop/` 适配。
    fn build_registry(
        config: &Config,
        connectors: &Arc<crate::connectors::Connectors>,
        store: &crate::store::Store,
    ) -> Registry {
        let mut reg = Registry::new();
        for runner in crate::engine::builtin_toolset(&config.work_dir) {
            reg.register(runner, true);
        }
        reg.register(Arc::new(EchoTool), true);
        // 天气按需查询（P1.12 首片）：只读 GET、免 Key，R1 自动放行留审计。
        reg.register(Arc::new(crate::tools::weather::WeatherTool), true);
        // Apple 本机连接器按需读（P1.12）：照片 / 音乐 / 备忘录元数据，R1。
        reg.register(Arc::new(crate::tools::photos::PhotosRecentTool), true);
        reg.register(Arc::new(crate::tools::music::MusicNowPlayingTool), true);
        reg.register(Arc::new(crate::tools::notes::NotesListTool), true);
        // 心情参考（P1.12）：读 health_samples 对照个人基线；数据由 iOS 壳推。R1。
        reg.register(Arc::new(crate::tools::health::MoodTool::new(store)), true);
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
        // 生态扩展插件（复用优先）：从 <data_dir>/plugins 加载现成插件
        let plugins_dir = config.data_dir.join("plugins");
        for runner in crate::engine::load_extension_tools(&plugins_dir) {
            reg.register(runner, true);
        }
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

    /// 为指定任务构建受控工具集：所有工具均被 `GuardedRunner` 包装，
    /// 强制穿透 `Executor`（策略前置、审批闸门、幂等查重、审计）。
    pub fn guarded_toolset(&self, task_id: &str) -> Vec<Arc<dyn crate::engine::ToolRunner>> {
        self.registry
            .all()
            .into_iter()
            .map(|inner| {
                Arc::new(crate::tools::GuardedRunner {
                    inner,
                    executor: Arc::clone(&self.executor),
                    task_id: task_id.to_string(),
                }) as Arc<dyn crate::engine::ToolRunner>
            })
            .collect()
    }

    /// 创建任务并入队。
    pub fn create_task(&self, prompt: &str, title: Option<&str>) -> Result<Task> {
        self.create_task_model(prompt, title, None)
    }

    /// 创建任务并入队（完整版）：`model_profile` 创建时钉扎到任务行，
    /// 续跑 / 排队消息沿用——改助理的模型只影响之后的对话。
    pub fn create_task_model(
        &self,
        prompt: &str,
        title: Option<&str>,
        model_profile: Option<&str>,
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
        task.model_profile = model_profile.map(str::to_string);
        self.store.insert_task(&task)?;
        Ok(task)
    }

    /// 跑一个任务到终态（或停在审批闸门）。
    ///
    /// `offline = true` 时使用 faux provider（无需 Key）。
    pub async fn run_task(
        &self,
        task_id: &str,
        offline: bool,
        observer: Arc<dyn Fn(LoopEvent) + Send + Sync>,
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
        let before_loop_fail = |rt: &Runtime, task_id: &str, e: crate::error::Error| {
            let msg = e.to_string();
            let _ = rt.store.set_error(task_id, Some(&msg));
            let _ = rt.store.transition(task_id, TaskState::Failed);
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
            match model::resolve(&spec, &store) {
                Ok(r) => r,
                Err(e) => return Err(before_loop_fail(self, task_id, e)),
            }
        };

        let tools = self.guarded_toolset(task_id);

        // 取消令牌：注册进运行表，`cancel_task` 据此真正中止运行中的 agent
        //（过去只改 DB 状态，信号从未接线，任务停不下来）。
        let signal = CancellationToken::new();
        self.register_signal(task_id, signal.clone());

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
            inner(ev);
        });

        // 墙钟上限：到时丢弃 run future（连带中止 agent 与在跑的工具），
        // 任务转 `timed_out`。配置为 0 = 不限时。
        let run = crate::engine::run(RunConfig {
            model: spec,
            model_id: resolved.model.clone(),
            provider: resolved.provider.clone(),
            system_prompt: system_prompt(),
            tools,
            observer: counting,
            signal: signal.clone(),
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
                    let _ = self.store.append_event(
                        task_id,
                        EventKind::Note {
                            text: format!(
                                "任务超过墙钟上限（{}s），已中止",
                                self.config.task_timeout_secs
                            ),
                        },
                    );
                    let task = self.store.transition(task_id, TaskState::TimedOut)?;
                    return Ok(task);
                }
            }
        } else {
            run.await
        };
        self.remove_signal(task_id);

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
                if !assistant_reply.is_empty() {
                    let _ = self.store.set_result(task_id, Some(&assistant_reply));
                    // 正文默认不进日志；`log_body` 显式开启才落 debug（NFR-PRIV-1）。
                    if self.config.log_body {
                        tracing::debug!(target: "pally::runtime", task_id, "assistant 回复：{assistant_reply}");
                    }
                }
                // 首轮成功后给任务起一个「任务名」：模型总结一次，落审计 note；
                // 失败 / 离线回落 prompt 前 40 字（create_task 的缺省已是它）。
                self.summarize_title(task_id, &task.title, &assistant_reply)
                    .await;
                // 运行期间收到的后续消息（task.chat 排队）在这里串行续跑，
                // 仍是同一任务 / 同一 session，不并发两个 agent 轮次。
                let queued = self.take_queued_messages(task_id);
                if !queued.is_empty() {
                    let message = queued.join("\n\n");
                    return self.continue_task(task_id, &message, offline).await;
                }
                let task = self.store.transition(task_id, TaskState::Succeeded)?;
                Ok(task)
            }
            Err(e) => {
                if step_limit_hit.load(std::sync::atomic::Ordering::SeqCst) {
                    let _ = self.store.append_event(
                        task_id,
                        EventKind::Note {
                            text: format!("达到步数上限（{max_steps} 次工具调用），已中止"),
                        },
                    );
                    let task = self.store.transition(task_id, TaskState::Failed)?;
                    Ok(task)
                } else if signal.is_cancelled() {
                    // 用户取消：cancel_task 已把任务转 cancelled，这里确认终态。
                    match self.store.get_task(task_id)? {
                        Some(t) => Ok(t),
                        None => Err(Error::store(format!("任务不存在：{task_id}"))),
                    }
                } else {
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
                        .append_event(task_id, EventKind::Note { text: note });
                    let task = self.store.transition(task_id, TaskState::Failed)?;
                    Ok(task)
                }
            }
        }
    }

    /// 判定一个动作用户会看到什么（UI 预览用，不执行）。
    pub fn evaluate(&self, req: &ExecRequest) -> Decision {
        self.executor.evaluate(req)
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
        let out = self.executor.execute(&task, req).await?;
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
            if matches!(
                task.state,
                TaskState::WaitingApproval | TaskState::Interrupted
            ) {
                let _ = self.store.transition(&decided.task_id, TaskState::Running);
            }
        }
        Ok(decided)
    }

    /// 审批授予·执行段：取出待执行请求并真正执行（跨进程也能执行），
    /// 产物落 `result`，成功转 `succeeded`；失败落 `last_error` 并转 `failed`。
    /// 返回 `(工具名, 执行产物)`；没有待执行请求时为 `None`。
    pub async fn execute_pending_approval(
        &self,
        approval_id: &str,
    ) -> Result<Option<(String, ExecOutcome)>> {
        let ap = self
            .approvals
            .get(approval_id)?
            .ok_or_else(|| Error::approval("审批请求不存在"))?;
        let Some((task_id, tool, resource, params)) = self.store.take_pending_exec(&ap.id)? else {
            return Ok(None);
        };
        // 先摘除再执行：至多一次（崩溃不重放未知副作用，与 NFR-REL-2 同纪律）。
        self.store.delete_pending_exec(&ap.id)?;
        let task = self
            .store
            .get_task(&task_id)?
            .ok_or_else(|| Error::store("任务不存在"))?;
        let outcome = self
            .executor
            .execute_approved(
                &task,
                ExecRequest {
                    tool: tool.clone(),
                    params,
                    resource,
                    action: None,
                },
                &ap.id,
            )
            .await;
        match outcome {
            Ok(outcome) => {
                if let ExecOutcome::Done { text, .. } = &outcome {
                    let _ = self.store.append_event(
                        &task_id,
                        crate::runtime::task::EventKind::Note {
                            text: format!("执行完成：{tool}"),
                        },
                    );
                    let _ = self.store.set_result(&task_id, Some(text));
                }
                let _ = self.store.transition(&task_id, TaskState::Succeeded);
                Ok(Some((tool, outcome)))
            }
            Err(e) => {
                let msg = e.to_string();
                let _ = self.store.set_error(&task_id, Some(&msg));
                let _ = self.store.transition(&task_id, TaskState::Failed);
                Err(e)
            }
        }
    }

    /// 审批授予一条龙（终端用）：同步授权 + 恢复任务，再执行待决请求。
    pub async fn grant_approval(&self, approval_id: &str) -> Result<Option<(String, ExecOutcome)>> {
        let decided = self.approve_and_resume(approval_id)?;
        if decided.status != crate::approval::ApprovalStatus::Approved {
            return Ok(None);
        }
        self.execute_pending_approval(approval_id).await
    }

    /// 拒绝审批的统一流程（终端与 IPC 共用）：审批置 `denied`，
    /// 任务在 `waiting_approval` 时转 `rejected`。返回已决定的审批记录。
    pub fn reject_approval(
        &self,
        approval_id: &str,
        reason: Option<&str>,
    ) -> Result<crate::approval::ApprovalRequest> {
        let ap = self.approvals.deny(approval_id, reason, now_ms())?;
        if let Ok(Some(task)) = self.store.get_task(&ap.task_id) {
            if task.state == TaskState::WaitingApproval {
                let _ = self.store.transition(&ap.task_id, TaskState::Rejected);
            }
        }
        Ok(ap)
    }

    /// 人工恢复一个 `interrupted` 任务（显式动作，不自动）。
    pub fn resume(&self, task_id: &str) -> Result<Task> {
        self.store.transition(task_id, TaskState::Running)
    }

    /// 放弃一个 `interrupted` 任务。
    pub fn abandon(&self, task_id: &str) -> Result<Task> {
        self.store.transition(task_id, TaskState::Cancelled)
    }

    /// 取消一个进行中或排队中的任务：状态转 `cancelled`，并**真正中止**
    /// 正在运行的 agent loop（信号唤醒 `engine::run` 的 select 分支）。
    pub fn cancel_task(&self, task_id: &str) -> Result<Task> {
        if let Some(sig) = self
            .signals
            .lock()
            .ok()
            .and_then(|m| m.get(task_id).cloned())
        {
            sig.cancel();
        }
        self.store.transition(task_id, TaskState::Cancelled)
    }

    fn register_signal(&self, task_id: &str, sig: CancellationToken) {
        if let Ok(mut m) = self.signals.lock() {
            m.insert(task_id.to_string(), sig);
        }
    }

    fn remove_signal(&self, task_id: &str) {
        if let Ok(mut m) = self.signals.lock() {
            m.remove(task_id);
        }
    }

    /// 任务是否有正在执行的 agent 轮次（`run_task` / `continue_task` 注册过信号）。
    fn has_active_run(&self, task_id: &str) -> bool {
        self.signals
            .lock()
            .map(|m| m.contains_key(task_id))
            .unwrap_or(false)
    }

    /// 把后续消息排进运行中任务的队列（由当前轮次结束后消费）。
    fn queue_message(&self, task_id: &str, message: &str) {
        if let Ok(mut m) = self.pending_messages.lock() {
            m.entry(task_id.to_string())
                .or_default()
                .push(message.to_string());
        }
    }

    /// 取出并清空某任务的排队消息（按到达顺序）。
    fn take_queued_messages(&self, task_id: &str) -> Vec<String> {
        self.pending_messages
            .lock()
            .ok()
            .and_then(|mut m| m.remove(task_id))
            .unwrap_or_default()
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
    async fn summarize_title(&self, task_id: &str, current_title: &str, reply: &str) {
        // 只给聊天建的单（`bot:<id>:`）自动命名；终端显式标题不覆盖。
        if !current_title.starts_with("bot:") || reply.trim().is_empty() {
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

    /// 把一条新消息并入已有任务续跑（`task.continue`）。
    ///
    /// 状态约束：只有 `queued / running` 可续；`waiting_approval` 必须先审批、
    /// `interrupted` 需人工处理，终态 / 不存在一律拒绝。同一 session 续写，
    /// transcript（历史 + 新消息）作为初始对话喂给 agent。
    pub async fn continue_task(&self, task_id: &str, message: &str, offline: bool) -> Result<Task> {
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

        // session 历史先读出来（续跑要把历史喂回模型）。
        let session = self.sessions.open_or_create(&task.id).await?;
        let history = self.sessions.read_transcript(&session).await?;
        crate::session::append_transcript(&session, "user", message).await?;

        // 取消令牌与步数计数：口径与 run_task 一致。
        let signal = CancellationToken::new();
        self.register_signal(task_id, signal.clone());
        let max_steps = self.config.max_steps as usize;
        let steps = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let step_limit_hit = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let usage_store = self.store.clone();
        let usage_task = task_id.to_string();
        let steps2 = Arc::clone(&steps);
        let step_signal = signal.clone();
        let limit_flag = Arc::clone(&step_limit_hit);
        let counting: Arc<dyn Fn(LoopEvent) + Send + Sync> = Arc::new(move |ev: LoopEvent| {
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
        let before_loop_fail = |rt: &Runtime, task_id: &str, e: crate::error::Error| {
            let msg = e.to_string();
            let _ = rt.store.set_error(task_id, Some(&msg));
            let _ = rt.store.transition(task_id, TaskState::Failed);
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
            match model::resolve(&spec, &store) {
                Ok(r) => r,
                Err(e) => return Err(before_loop_fail(self, task_id, e)),
            }
        };

        let run = crate::engine::run_continue(crate::engine::ContinueConfig {
            model: spec,
            model_id: resolved.model.clone(),
            provider: resolved.provider.clone(),
            system_prompt: system_prompt(),
            tools: self.guarded_toolset(task_id),
            history,
            message: message.to_string(),
            observer: counting,
            signal: signal.clone(),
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
                    let _ = self.store.append_event(
                        task_id,
                        EventKind::Note {
                            text: "续跑超过墙钟上限，已中止".into(),
                        },
                    );
                    self.remove_signal(task_id);
                    return self.store.transition(task_id, TaskState::TimedOut);
                }
            }
        } else {
            run.await
        };
        self.remove_signal(task_id);
        if step_limit_hit.load(std::sync::atomic::Ordering::SeqCst) {
            let _ = self.store.append_event(
                task_id,
                EventKind::Note {
                    text: format!("达到步数上限（{max_steps} 次工具调用），已中止"),
                },
            );
            return self.store.transition(task_id, TaskState::Failed);
        }
        match result {
            Ok(transcript) => {
                for (role, text) in &transcript {
                    if !text.trim().is_empty() {
                        let _ = crate::session::append_transcript(&session, role, text).await;
                    }
                }
                let reply = transcript
                    .iter()
                    .filter(|(r, _)| r == "assistant")
                    .map(|(_, t)| t.as_str())
                    .collect::<Vec<_>>()
                    .join("\n\n");
                if !reply.is_empty() {
                    // 续跑结果**追加**进 result（保留首轮回复）。
                    let merged = match self.store.get_task(task_id)?.and_then(|t| t.result) {
                        Some(prev) => format!("{prev}\n\n{reply}"),
                        None => reply,
                    };
                    let _ = self.store.set_result(task_id, Some(&merged));
                }
                // 本轮运行期间又有消息排队 → 串行续跑同一任务，完成后再终结。
                let queued = self.take_queued_messages(task_id);
                if !queued.is_empty() {
                    return Box::pin(self.continue_task(task_id, &queued.join("\n\n"), offline))
                        .await;
                }
                self.store.transition(task_id, TaskState::Succeeded)
            }
            Err(e) => {
                let msg = e.to_string();
                let _ = self.store.set_error(task_id, Some(&msg));
                let _ = self.store.transition(task_id, TaskState::Failed);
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

/// 系统提示词的「行事规矩」部分（不含策略判定——策略由代码决定，不由模型）。
const AGENT_RULES: &str = r#"你是 pally —— 一个跑在用户自己机器上的个人 Agent。

硬性规则：
1. 你只产出「意图 + 参数」，不决定风险等级；风险等级由本地 Policy Engine 判定。
2. 任何 R2/R3 动作都会停在审批闸门，用户批准后才执行；不要假装已经执行。
3. 有副作用的工具调用带幂等键；同一动作不要重复发起。
4. 不编造工具结果。拿不到就说拿不到。
5. 用户的数据默认不出本机。"#;

/// 系统提示词的「回答呈现」部分：结构化结果要出 OpenUI 程序（渲染层在
/// `apps/gallery/src/intelligent-ui.tsx`，语言在 `intelligent-ui-lang.ts`）。
/// 两边是同一门语言的语法与本提示词的契约：改组件或改语法必须同步改这里。
const UI_PROGRAM: &str = r#"# 回答的呈现（OpenUI Lang）

当答案本身是「结构化、可浏览的数据」（邮件 / 收件箱、日程、待办、账单流水、对比表、时间线、体检指标……），**不要只写一段话**：先用一两句话给结论，再在末尾附一段以 ```ui 开头的代码块，界面会把它渲染成可交互卡片。纯叙述、解释、代码类的回答不要出程序块。

程序块里的每个数字、每个标题都必须来自你真实读到的数据（工具结果或用户原话）。拿不到就少写一行，**不要编**。

## 语法

- 每条语句一行：`名字 = 表达式`。`root = ...` 是入口，必须有。
- `$名字 = 初值` 声明可写变量（滑块 / 勾选框 / 输入框绑它，改了界面自动重算）；`名字 = ...` 是只读语句，可被别处引用。
- 表达式：`"文本"`、数字、`true` / `false` / `null`、`[a, b]`、`{key: value}`、组件调用 `Name(参数...)`、内置函数 `@Name(参数...)`、`a + b`、`a == b`、`a > b`、`a && b`、三元 `条件 ? 甲 : 乙`、成员访问 `rec.field`。
- 列表展开：`@Each(数组, "x", 表达式)`，体内可用 `x`（当前元素）与 `i`（下标）。
- 组件参数是**位置参数**，跳过的可选参数写 `null`。
- 没有 if 语句：条件写成三元表达式。

## 组件

布局
- `Col([子...], gap?, align?)` 纵向，gap 单位 4pt（默认 3）
- `Row([子...], gap?, align?, justify?, wrap?)` justify: `start` / `center` / `end` / `between`
- `Box([子...], direction?, gap?, padding?, background?, radius?, border?, width?, height?, flex?, align?, justify?, wrap?)`
- `Card([子...], variant?, padding?, gap?)` variant: `solid` / `soft`
- `Divider()`、`Spacer()`、`Form([子...])`

文本
- `Title(文本, size?, color?)` size: `sm` `md` `lg` `xl` `2xl` `3xl`
- `Text(文本, size?, color?, weight?, italic?, strike?)` size: `xs` `sm` `md` `lg`；weight: `normal` `medium` `semibold`；文本里的 `**粗体**`、`` `代码` ``、`[链接](url)` 按 markdown 渲染
- `Caption(文本)`、`Label(文本)`、`Quote(文本)`、`Markdown(markdown)`
- `Code(源码, 语言?)`、`Link(文案, url)`
- `Badge(文案, color?, icon?)` color: `neutral` `info` `success` `warning` `danger` `purple` `pink`
- `List([...], marker?)` marker: `bullet` / `number` / `none`
- `ListItem(标题, 描述, 前缀?)`

交互
- `Button(文案, 动作, variant?, color?, size?, icon?, disabled?, block?)` variant: `solid` / `outline` / `soft` / `ghost`；color: `primary` / `success` / `danger`
- `IconButton(图标, 动作, 文案?, variant?)`
- `Pressable([子...], 动作, selected?, padding?, background?, radius?)`
- `Input($变量, 标签?, 类型?, 占位?)` 类型: `text` / `number`
- `TextArea($变量, 标签?, 占位?)`
- `Select($变量, 选项数组, 标签?, 占位?)`
- `SegmentedControl($变量, 选项数组)`
- `Slider($变量, 最小, 最大, 步长, 标签, 单位)`
- `Checkbox($变量, 文案, 勾选后划掉?)`、`RadioGroup($变量, 选项数组, 标签?)`、`DatePicker($变量, 标签?)`
- 选项数组写 `["甲", "乙"]`，或 `[{value: "a", label: "甲"}, ...]`

数据
- `Table(表头数组, 行数组)`：行是二维数组，单元格可以是组件
- `Chart(类型, 行数组, x 字段, 系列数组, 格式?, 币种?, 堆叠?)` 类型: `bar` `line` `area` `donut` `pie`；格式: `number` `percent` `currency` `compact`；行形如 `{label: "一月", value: 12}`
- `Map([MapMarker(标题, 纬度, 经度, 分类), ...], 连线?)`
- `Image(url, 圆角?)`、`Icon(图标名, size?, color?)` size: `sm` `md` `lg` `xl`
- `Flashcard(正面, 背面, 标签?, 提示?, 计数?)`
- `WeatherCard(城市, 预报数组)`：天气专用卡片，一次调用就带天空、图标、温度与逐日切换。数组每项形如 `{day: "星期一", tab: "周一", icon: "sun", sky: "clear", cond: "晴", t: 24, hi: 26, lo: 17}`；`icon` 取 `sun` / `cloud` / `rain` / `bolt`，`sky` 取 `clear` / `cloudy` / `rain` / `storm`（按 WMO 代码归类：无降水→sun/cloud，有降水→rain，雷暴→bolt/storm）。**`t` / `hi` / `lo` 必须是 `weather_fetch` 给的真实数字**：当天用实况温度，未来几天只有最高/最低温时 `t` 用当天最高温；拿不到就少写一天，不要编。查天气的回答只用这一个组件，不要自己用 `Card` / `Text` / `Table` 拼天气卡。

颜色：`ink` `muted` `faint` `surface` `info` `success` `warning` `danger` `purple` `pink` `chart1`…`chart6`，也可直接写 `#RRGGBB`。圆角：`sm` `md` `lg` `xl` `full`。

## 内置函数

`@Sum(list)`、`@Average(list)`、`@Count(list)`、`@Round(x, 小数位)`、`@Min`、`@Max`、`@Clamp(x, 小, 大)`、`@Percent(a, b)`
`@Format(x, "currency"|"percent"|"compact"|"number", 小数位?)`、`@Join(list, 分隔符)`、`@Truncate(文本, 长度)`、`@Upper`、`@Lower`、`@Capitalize`
`@Filter(list, 字段, 条件, 值)`（条件：`==` `!=` `>` `<` `>=` `<=` `includes`）、`@Sort(list, 字段)`、`@Map(list, 字段)`、`@First(list)`、`@Last(list)`、`@At(list, 序号)`、`@Range(起, 止)`
`@Today()`、`@FormatDate(日期, "short"|"medium"|"long")`、`@AddDays(日期, n)`

## 动作（按钮 / 可点区域用）

`@ToAssistant("要发给助理的话")` 把意图作为新指令发回来；`@Set($变量, 值)` / `@Reset($变量)` 改本地状态；`@OpenUrl("https://…")`；`@CopyToClipboard("文本")`。

## 例子（读收件箱）

```ui
root = Col([head, filters, list, foot], 4)

head = Col([Title("收件箱 · " + @Count(rows) + " 封未读", "lg"), Caption("按时间从新到旧")], 1)

$filter = "全部"
filters = SegmentedControl($filter, [{value: "全部", label: "全部"}, {value: "未读", label: "只看未读"}])

list = Card([@Each(rows, "r", Row([
  Col([Text(r.subject, "sm", "ink", "semibold"), Text(r.sender + " · " + r.time, "xs", "muted")], 1),
  Badge(r.tag, "info")
], 2, "start", "between", false))], "solid", 3)

rows = [
  {subject: "Release v0.3.0", sender: "GitHub", time: "08:30", tag: "发布"},
  {subject: "协议更新提醒", sender: "Apple", time: "07:15", tag: "通知"}
]

foot = Row([Button("把这两封标为已读", @ToAssistant("把这两封邮件标为已读"), "outline", null, "sm", "check"), Spacer(), Button("回复第一封", @ToAssistant("回复第一封邮件"), "solid", null, "sm", "send")], 2, null, null, true)
```

## 例子（查天气）

```ui
root = WeatherCard("上海", [
  {day: "11 月 6 日", tab: "今天", icon: "sun", sky: "clear", cond: "晴", t: 24, hi: 26, lo: 17},
  {day: "11 月 7 日", tab: "周五", icon: "rain", sky: "rain", cond: "小雨", t: 18, hi: 18, lo: 12}
])
```

注意：`rows` 里放**真实邮件**的标题 / 发件人 / 时间，天气卡里放**真实预报**；真实数据只有 2 封 / 2 天就只写 2 条。数据不齐或写不出程序时，直接给普通文字回答，不要硬凑程序块。"#;

fn system_prompt() -> String {
    format!("{}\n\n{}", AGENT_RULES, UI_PROGRAM)
}

/// 从已有审批服务拿到一个新的同 store 句柄。
fn approval_handle(svc: &ApprovalService) -> ApprovalService {
    ApprovalService::new(svc.handle())
}

#[cfg(test)]
mod approval_resume_tests {
    use super::*;
    use crate::config::Config;
    use crate::policy::{Action, Risk};

    // 回归（G-13）：过期审批不得把任务转回 running，也不得执行待决请求。

    fn runtime() -> Arc<Runtime> {
        let cfg = Config {
            data_dir: std::env::temp_dir()
                .join(format!("pally-g13-{}", uuid::Uuid::now_v7().simple())),
            model_provider: "faux".into(),
            ..Config::default()
        };
        Arc::new(Runtime::open(cfg).expect("runtime"))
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
            .continue_task(&task.id, "第二问", true)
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
        let done = rt.run_task(&task.id, true, observer).await.expect("run");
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
}
