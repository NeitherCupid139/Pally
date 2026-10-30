//! Runtime 编排：把 store / policy / approval / tools / model / session 串成一条业务流水。
//!
//! 这里是 `apps/cli` 的**主干**：`pally run`、`pally serve` 与各子命令全部调用同一组函数，
//! 不得各自复制逻辑（`TECH_STACK.md` §1.5）。

use std::sync::Arc;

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

pub mod task;

/// 运行时句柄。构造一次，全局共享。
pub struct Runtime {
    pub config: Config,
    pub store: Store,
    pub sessions: Sessions,
    pub approvals: ApprovalService,
    pub executor: Executor,
    pub secrets: SecretStore,
    pub registry: Arc<Registry>,
    /// 实例密钥：签发/校验连接票据（P0.12）。与 ipc.token 互相独立。
    instance_key: Vec<u8>,
    /// 本次运行时的主 token（owner / 本机路径）。`serve` 把它写进 ipc.json。
    pub instance_token: String,
    /// 模型配置导入 / `pally model use` 的免重启覆盖（None = 用 config.toml）。
    pub model_override: std::sync::Mutex<Option<crate::model::ModelSelection>>,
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
        let swept = approvals.sweep_expired(now_ms())?;
        if swept > 0 {
            tracing::info!(target: "pally::runtime", count = swept, "启动时清理过期审批");
        }

        // 恢复扫描：**只有 `running`** 才算上一进程的崩溃残留，转 `interrupted`。
        //
        // `waiting_approval` 是合法的跨进程持久状态（等人审批），必须原样保留；
        // 把它当崩溃处理会导致「重启即丢审批」（违反 NFR-REL-2）。
        let mut interrupted = 0usize;
        for task in store.list_tasks()? {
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

        let registry = Arc::new(Self::build_registry(&config));
        let policy = Engine::permissive_local();
        let executor = Executor::new(
            Arc::clone(&registry),
            policy,
            approval_handle(&approvals),
            store.clone(),
        );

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
            instance_token: uuid::Uuid::now_v7().to_string(),
            model_override: std::sync::Mutex::new(None),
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

    /// 模型配置一键导入：扫本机其他工具（pi / OpenCode / Codex）的模型配置。
    /// 结果**不含密钥**，可安全展示。
    pub fn scan_model_imports(&self) -> Result<Vec<crate::model::import::ImportCandidate>> {
        Ok(crate::model::import::scan())
    }

    /// 应用一条导入：密钥入 Keychain、选择写 config.toml 并设置运行时覆盖。
    pub fn apply_model_import(&self, id: &str) -> Result<crate::model::ModelSelection> {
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
        let sel = crate::model::import::apply(&cand, &self.config.data_dir)?;
        if let Ok(mut g) = self.model_override.lock() {
            *g = Some(sel.clone());
        }
        tracing::info!(target: "pally::runtime", source = %cand.source, model = %sel.id, "已导入模型配置（BYOK 口径）");
        Ok(sel)
    }
    /// 注册内建工具集（read/write/edit/bash/grep/find/ls）——经 `loop/` 适配。
    fn build_registry(config: &Config) -> Registry {
        let mut reg = Registry::new();
        for runner in crate::engine::builtin_toolset(&config.work_dir) {
            reg.register(runner, true);
        }
        reg.register(Arc::new(EchoTool), true);
        for runner in crate::tools::mail::mail_toolset() {
            reg.register(runner, false);
        }
        reg
    }

    /// 创建任务并入队。
    pub fn create_task(&self, prompt: &str, title: Option<&str>) -> Result<Task> {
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
        let task = Task::new(title, prompt);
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
        if offline {
            spec.provider = "faux".into();
            spec.id = "faux".into();
        } else {
            let sel = self.model_selection();
            spec.provider = sel.provider;
            spec.id = sel.id;
            spec.base_url = sel.base_url;
        }

        let resolved = model::resolve(&spec, &self.secrets)?;

        let result = crate::engine::run(RunConfig {
            model: spec,
            model_id: resolved.model.clone(),
            provider: resolved.provider.clone(),
            system_prompt: system_prompt(),
            tools: self.registry.all(),
            observer: Arc::clone(&observer),
            signal: tokio_util::sync::CancellationToken::new(),
        })
        .await;

        match result {
            Ok(transcript) => {
                for (role, text) in &transcript {
                    let _ = crate::session::append_transcript(&session, role, text).await;
                }
                let assistant_reply = transcript
                    .iter()
                    .filter(|(r, _)| r == "assistant")
                    .map(|(_, t)| t.as_str())
                    .collect::<Vec<_>>()
                    .join("\n\n");
                if !assistant_reply.is_empty() {
                    let _ = self.store.set_result(task_id, Some(&assistant_reply));
                }
                let task = self.store.transition(task_id, TaskState::Succeeded)?;
                Ok(task)
            }
            Err(e) => {
                let msg = e.to_string();
                self.store.set_error(task_id, Some(&msg))?;
                let _ = self
                    .store
                    .append_event(task_id, EventKind::Note { text: msg.clone() });
                let task = self.store.transition(task_id, TaskState::Failed)?;
                Ok(task)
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

    /// 批准并继续执行。
    pub async fn approve(
        &self,
        task_id: &str,
        approval_id: &str,
        req: ExecRequest,
    ) -> Result<ExecOutcome> {
        let action = crate::policy::Action::new(
            req.action
                .clone()
                .unwrap_or_else(|| crate::tools::tool_action(&req.tool)),
            req.resource.clone(),
            req.params.clone(),
        );
        let ap = self.approvals.approve(approval_id, &action, now_ms())?;
        let task = self
            .store
            .get_task(task_id)?
            .ok_or_else(|| Error::store("任务不存在"))?;
        // 从 waiting_approval 回到 running。
        if task.state == TaskState::WaitingApproval {
            let _ = self.store.transition(task_id, TaskState::Running)?;
        }
        let task = self
            .store
            .get_task(task_id)?
            .ok_or_else(|| Error::store("任务不存在"))?;
        let _ = ap;
        self.executor
            .execute_approved(&task, req, approval_id)
            .await
    }

    /// 拒绝：任务转 `rejected`。
    pub fn reject(&self, task_id: &str, approval_id: &str, reason: Option<&str>) -> Result<()> {
        self.approvals.deny(approval_id, reason, now_ms())?;
        let task = self
            .store
            .get_task(task_id)?
            .ok_or_else(|| Error::store("任务不存在"))?;
        if task.state == TaskState::WaitingApproval {
            let _ = self.store.transition(task_id, TaskState::Rejected)?;
        }
        Ok(())
    }

    /// 人工恢复一个 `interrupted` 任务（显式动作，不自动）。
    pub fn resume(&self, task_id: &str) -> Result<Task> {
        self.store.transition(task_id, TaskState::Running)
    }

    /// 放弃一个 `interrupted` 任务。
    pub fn abandon(&self, task_id: &str) -> Result<Task> {
        self.store.transition(task_id, TaskState::Cancelled)
    }

    /// 取消一个进行中或排队中的任务。
    pub fn cancel_task(&self, task_id: &str) -> Result<Task> {
        self.store.transition(task_id, TaskState::Cancelled)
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
        crate::device::issue_ticket(&self.instance_key, device_id, TICKET_TTL_SECS, now_ms())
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

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// 系统提示词（极简，不含策略判定——策略由代码决定，不由模型）。
fn system_prompt() -> String {
    r#"你是 pally —— 一个跑在用户自己机器上的个人 Agent。

硬性规则：
1. 你只产出「意图 + 参数」，不决定风险等级；风险等级由本地 Policy Engine 判定。
2. 任何 R2/R3 动作都会停在审批闸门，用户批准后才执行；不要假装已经执行。
3. 有副作用的工具调用带幂等键；同一动作不要重复发起。
4. 不编造工具结果。拿不到就说拿不到。
5. 用户的数据默认不出本机。"#
        .to_string()
}

/// 从已有审批服务拿到一个新的同 store 句柄。
fn approval_handle(svc: &ApprovalService) -> ApprovalService {
    ApprovalService::new(svc.handle())
}
