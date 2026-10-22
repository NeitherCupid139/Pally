//! Runtime 编排：把 store / policy / approval / tools / model / session 串成一条业务流水。
//!
//! 这里是 `apps/cli` 的**主干**：`pally run`、`pally serve`、TUI 全部调用同一组函数，
//! 不得各自复制逻辑（`SPEC-TECH-STACK.md` §1.5）。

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
}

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
            config,
            store,
            sessions,
            approvals,
            executor,
            secrets: SecretStore::open(SecretKind::ModelApiKey)?,
            registry,
        })
    }

    /// 注册内建工具集（read/write/edit/bash/grep/find/ls）——经 `loop/` 适配。
    fn build_registry(config: &Config) -> Registry {
        let mut reg = Registry::new();
        for runner in crate::engine::builtin_toolset(&config.work_dir) {
            reg.register(runner, true);
        }
        reg.register(Arc::new(EchoTool), true);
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
        spec.provider = if offline {
            "faux".into()
        } else {
            self.config.model_provider.clone()
        };
        spec.id = if offline {
            "faux".into()
        } else {
            self.config.model_id.clone()
        };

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
                for (role, text) in transcript {
                    let _ = crate::session::append_transcript(&session, &role, &text).await;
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
