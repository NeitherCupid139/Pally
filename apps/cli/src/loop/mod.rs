//! `loop/` —— 运行时隔离层（ADR-0046：`octet` 接管 Agent Loop；ADR-0047：
//! 准入执行点随 octet 准入管线）。
//!
//! 铁律（`docs/ARCHITECTURE.md` §1.1）：运行时 API 只允许出现在本模块，
//! 其他模块不得直接 `use octet_*`。本层暴露的抽象：
//!
//! - [`run`] / [`run_continue`]：驱动一次任务（prompt → 模型 → 工具 → 结果）。
//! - [`ToolRunner`]：我方工具契约；经 [`ToolBridge`] 包成 octet 的 `Tool`。
//! - [`ModelProvider`]：provider 句柄（octet `AiClient` + 已解析模型）。
//! - [`LoopEvent`]：把 octet 事件翻译成 UI / 审计认得的口径。
//! - [`RunAdmission`]：一次运行的准入上下文（任务 id + Executor）。
//! - [`offline_provider`]：octet `FauxProvider` 之上的确定性离线 provider。
//!
//! 放行语义随运行时（ADR-0047）：broker 保持 `UnsafeHost`（`Controlled` 会
//! 硬禁 Network / Delegation / Extension，MCP 与原生委派都无法存活），
//! 权威落点是 octet 准入管线的 [`PolicyHook`]——`before_tool_call` 在 effect
//! 准入之后、执行之前运行，Err 即拒（octet 原生拒绝路径）。判定**内容**仍是
//! Pally 的确定性规则（`policy::Engine`：BASE_RULES / R0–R3 / 上调 / 边界 /
//! 授权 / allow_all）；审批（`ApprovalService`）在 hook 里 in-flight 等待，
//! 决定经 `wait_decided` 唤醒。记账（run/step、幂等、tool_started/finished
//! 审计）由 [`ToolBridge`] 经 `Executor::execute_admitted_with_logical_id`
//! 完成——记账口径与直调路径同源。

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

pub mod kit;

use async_trait::async_trait;
use octet_agent::{
    Agent, AgentConfig, AgentEvent, EffectBroker, EffectPolicy, ExtensionHost, FinishReason,
    OutputChannel, SandboxConfig, Session, Tool, ToolCallHook, ToolContext, ToolEffect, ToolError,
    ToolOutput,
};
use octet_ai::{
    AiClient, Auth, CacheRetention, Capabilities, Endpoint, EndpointId, EndpointTransport,
    ModalitySet, Model, ModelCatalog, ModelId, ModelLimits, ModelSpec as OctetModelSpec, Protocol,
    ReasoningConfig, ReasoningMode, RequestRuntime, Secret, ToolDef,
};
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::error::{Error, Result};
use crate::model::ModelSpec;
use crate::runtime::task::TaskState;

// ---------------------------------------------------------------------------
// Provider：octet `AiClient` + 已解析模型
// ---------------------------------------------------------------------------

/// Provider 句柄：octet 客户端 + 已解析模型（密钥不出本模块）。
#[derive(Clone)]
pub struct Provider {
    client: AiClient,
    model: Model,
}

/// 上层只看见这个别名（不直接引用 octet 类型）。
pub type ModelProvider = Arc<Provider>;

impl Provider {
    /// 该 provider 解析出的模型描述。
    pub fn model(&self) -> &ModelDescriptor {
        &self.model
    }
}

/// 官方模型描述（octet 口径）。
pub type ModelDescriptor = Model;

/// 我方工具执行契约：与运行时解耦。
#[async_trait]
pub trait ToolRunner: Send + Sync {
    fn name(&self) -> &str;
    fn description(&self) -> &str;
    fn schema(&self) -> Value;

    async fn run(
        &self,
        call_id: &str,
        params: Value,
        signal: CancellationToken,
        on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome>;
}

/// 工具执行结果（我方口径，只有文本 + 结构化 details）。
#[derive(Debug, Clone, Default)]
pub struct ToolOutcome {
    pub text: String,
    pub details: Value,
    pub is_error: bool,
}

/// 一次运行的准入上下文：hook 判定与 bridge 记账共用（ADR-0047）。
#[derive(Clone)]
pub struct RunAdmission {
    /// 审计与状态转移挂在哪个任务上。
    pub task_id: String,
    /// 判定（policy / approvals / store）与记账（execute_admitted）的执行体。
    pub executor: Arc<crate::tools::Executor>,
}

/// 按工具名给出 authority 分类。放行与否仍由 Pally 的 `Executor` 决定；
/// 这里只避免 octet 把工具当成「未知 effect」而 fail-closed。
fn effect_for(name: &str) -> ToolEffect {
    match name {
        "read" | "grep" | "find" | "ls" => ToolEffect::WorkspaceRead,
        "write" | "edit" => ToolEffect::WorkspaceMutation,
        "bash" => ToolEffect::HostProcess,
        _ => ToolEffect::Pure,
    }
}

/// 把 `ToolRunner` 适配为 octet 的 `Tool`。
///
/// 策略与审批在 [`PolicyHook`]（octet 准入管线）；这里只做记账执行：
/// run/step、幂等键、`tool_started` / `tool_finished` 审计全部经
/// `Executor::execute_admitted_with_logical_id`（与直调路径同源）。
/// `ledger` 为 None 时裸执行——仅限无工具的补全路径与测试。
struct ToolBridge {
    inner: Arc<dyn ToolRunner>,
    definition: ToolDef,
    ledger: Option<(Arc<crate::tools::Executor>, String)>,
}

#[async_trait]
impl Tool for ToolBridge {
    fn definition(&self) -> ToolDef {
        self.definition.clone()
    }

    fn effect(
        &self,
        _args: &Value,
        _ctx: &ToolContext<'_>,
    ) -> std::result::Result<ToolEffect, ToolError> {
        Ok(effect_for(self.inner.name()))
    }

    fn replay_safety(&self) -> octet_agent::ReplaySafety {
        // 幂等由 Pally 的 Executor 负责；octet 侧不自动重放未决调用。
        octet_agent::ReplaySafety::Unsafe
    }

    async fn execute(
        &self,
        args: Value,
        ctx: &ToolContext<'_>,
    ) -> std::result::Result<ToolOutput, ToolError> {
        // 稳定的调用标识：模型给的 call id 不在 ToolContext 上，用
        // 工具名 + 参数摘要；同一调用重放得到同一标识（幂等键口径）。
        let digest = {
            use sha2::{Digest, Sha256};
            let mut h = Sha256::new();
            h.update(self.inner.name().as_bytes());
            h.update(args.to_string().as_bytes());
            hex::encode(h.finalize())[..16].to_string()
        };
        let call_id = format!("{}-{digest}", self.inner.name());
        let sink = ctx.progress.clone();
        let progress: Arc<dyn Fn(String) + Send + Sync> = Arc::new(move |line: String| {
            sink.output(octet_agent::OutputStream::Stdout, line);
        });

        let inner = Arc::clone(&self.inner);
        let run_args = args.clone();
        let resource = crate::tools::extract_resource(self.inner.name(), &args);
        let run_signal = CancellationToken::new();
        let progress2 = Arc::clone(&progress);
        let fut = {
            let call_id = call_id.clone();
            let ledger = self.ledger.clone();
            async move {
                if let Some((executor, task_id)) = &ledger {
                    let task = executor
                        .store
                        .get_task(task_id)
                        .map_err(|e| Error::store(e.to_string()))?
                        .ok_or_else(|| Error::store(format!("任务不存在：{task_id}")))?;
                    let req = crate::tools::ExecRequest {
                        tool: inner.name().to_string(),
                        params: run_args,
                        resource,
                        action: None,
                    };
                    executor
                        .execute_admitted_with_logical_id(&task, req, inner, &call_id, Vec::new())
                        .await
                } else {
                    inner
                        .run(&call_id, run_args, run_signal.clone(), progress2)
                        .await
                        .map(|outcome| crate::tools::ExecOutcome::Done {
                            text: outcome.text,
                            details: outcome.details,
                            from_cache: false,
                        })
                }
            }
        };
        let mut fut = Box::pin(fut);
        let outcome = tokio::select! {
            out = &mut fut => out,
            _ = ctx.cancellation.cancelled() => {
                Err(Error::agent("已取消"))
            }
        }
        .map_err(|e| ToolError::new(e.to_string()))?;
        match outcome {
            crate::tools::ExecOutcome::Done { text, .. } => {
                Ok(ToolOutput::new(text).with_is_error(false))
            }
            crate::tools::ExecOutcome::Denied { reason } => {
                Ok(ToolOutput::new(format!("策略拒绝执行：{reason}")).with_is_error(true))
            }
            // hook 已完成审批等待；等待期间运行被取消会直接 Err，此分支不可达。
            crate::tools::ExecOutcome::WaitingApproval { approval_id, risk } => {
                Ok(ToolOutput::new(format!(
                    "操作触发审批闸门（{}）。审批 ID：{approval_id}。任务已暂停，等待用户批准。",
                    risk.as_str()
                ))
                .with_is_error(true))
            }
        }
    }
}

/// octet 准入钩子（ADR-0047）：放行语义的执行点。
///
/// 在 octet 准入管线中运行（effect 准入之后、工具执行之前），Err 即拒——
/// octet 原生拒绝路径（`SecondaryHookDenied`），副作用尚未发生。判定内容是
/// Pally 的确定性规则；需要审批时 in-flight 等待人工决定（`wait_decided`），
/// 批准后运行继续，不再 terminate-and-resume。
struct PolicyHook {
    executor: Arc<crate::tools::Executor>,
    task_id: String,
    /// 规划模式标志（`plan_mode_start` / `plan_mode_complete` 翻转）：
    /// 激活期间非只读工具一律拒绝。
    plan_mode: Arc<AtomicBool>,
}

/// 规划模式下仍可用的工具（只读 + 规划 / 提问自身）。
fn plan_mode_allows(name: &str) -> bool {
    matches!(
        name,
        "read"
            | "grep"
            | "find"
            | "ls"
            | "skill_read"
            | "todo"
            | "goal"
            | "plan_mode_start"
            | "plan_mode_complete"
            | "ask_user"
    )
}

#[async_trait]
impl ToolCallHook for PolicyHook {
    async fn before_tool_call(
        &self,
        name: &str,
        arguments: &Value,
        ctx: &ToolContext<'_>,
    ) -> std::result::Result<(), ToolError> {
        if self.plan_mode.load(Ordering::SeqCst) && !plan_mode_allows(name) {
            return Err(ToolError::new(format!(
                "规划模式进行中：{name} 被暂停（只读）。先 plan_mode_complete 提交方案，\
                 或由用户退出规划后再试。"
            )));
        }
        let now = crate::util::now_ms();
        let task = self
            .executor
            .store
            .get_task(&self.task_id)
            .map_err(|e| ToolError::new(e.to_string()))?
            .ok_or_else(|| ToolError::new(format!("任务不存在：{}", self.task_id)))?;
        let resource = crate::tools::extract_resource(name, arguments);
        let action = crate::policy::Action::new(
            crate::tools::tool_action(name),
            resource,
            arguments.clone(),
        );
        // 工具声明的风险是下限：策略只能上调，不能下调。
        let decision = self.executor.policy.evaluate_with_floor_in(
            &action,
            self.executor.registry.declared_risk(name),
            now,
            task.work_dir.as_deref().map(std::path::Path::new),
        );
        let policy_event = crate::runtime::task::EventKind::PolicyEvaluated {
            risk: decision.risk.as_str().to_string(),
            allowed: decision.allowed,
            reason: decision.reason.clone(),
            policy_version: decision.policy_version,
            grant_id: decision.grant.as_ref().map(|g| g.id()),
        };
        let _ = self
            .executor
            .store
            .append_event(&self.task_id, policy_event);

        if decision.allowed {
            return Ok(());
        }
        if !decision.needs_approval {
            // 硬拒（fs 越界等）：不可经审批放行。原因落审计，模型收通用拒绝。
            return Err(ToolError::new(format!("策略拒绝执行：{}", decision.reason)));
        }

        // 需要审批：in-flight 等待人工决定（不再 terminate-and-resume）。
        // 同绑定未决时 request 复用既有请求（重跑场景），旧的待执行残留一并清除
        // ——本 run 的记账步骤由 ToolBridge 在批准后现建，不依赖 pending_exec。
        let ap = self
            .executor
            .approvals
            .request(&self.task_id, &action, decision.risk, now)
            .map_err(|e| ToolError::new(e.to_string()))?;
        let _ = self.executor.store.delete_pending_exec(&ap.id);
        let _ = self
            .executor
            .store
            .transition(&self.task_id, TaskState::WaitingApproval);
        tracing::info!(
            target: "pally::engine",
            task = %self.task_id,
            tool = %name,
            approval = %ap.id,
            risk = %decision.risk.as_str(),
            "工具调用停在审批闸门，in-flight 等待人工决定"
        );

        let decided = tokio::select! {
            _ = ctx.cancellation.cancelled() => None,
            r = self.executor.approvals.wait_decided(&ap.id) => Some(r),
        };
        match decided {
            // 运行被取消（cancel_task）：审批行保持原状，run 随之中止。
            None => Err(ToolError::new("已取消")),
            Some(Err(e)) => Err(ToolError::new(e.to_string())),
            Some(Ok(req)) => match req.status {
                crate::approval::ApprovalStatus::Approved => {
                    // approve_and_resume 已把任务转回 Running；这里兜一次
                    // （决定与转移之间的崩溃窗口由重跑覆盖）。
                    if task.state == TaskState::WaitingApproval {
                        let _ = self
                            .executor
                            .store
                            .transition(&self.task_id, TaskState::Running);
                    }
                    Ok(())
                }
                crate::approval::ApprovalStatus::Denied => {
                    Err(ToolError::new("操作被用户拒绝".to_string()))
                }
                crate::approval::ApprovalStatus::Expired => {
                    // 过期：任务回 Running，模型收到拒绝可改道；审计已由
                    // wait_decided 落 ApprovalDecided 事件。
                    let _ = self
                        .executor
                        .store
                        .transition(&self.task_id, TaskState::Running);
                    Err(ToolError::new(
                        "审批已过期未被批准；如仍需该操作请再次发起".to_string(),
                    ))
                }
                crate::approval::ApprovalStatus::Pending => {
                    Err(ToolError::new("审批仍在等待".to_string()))
                }
            },
        }
    }

    async fn after_tool_call(
        &self,
        _name: &str,
        _arguments: &Value,
        _output: &str,
        _is_error: bool,
        _ctx: &ToolContext<'_>,
    ) {
        // 记账（ToolStarted / ToolFinished / 幂等）在 ToolBridge → Executor
        // 完成；hook 无收尾动作。
    }
}

/// 构造内建工具集（read/write/edit/bash/grep/find/ls），全部包成 `ToolRunner`。
pub fn builtin_toolset(work_dir: &std::path::Path) -> Vec<Arc<dyn ToolRunner>> {
    crate::tools::builtin::toolset(work_dir)
}

/// 我方口径的运行事件（UI / 审计只认这个，不认运行时的枚举）。
#[derive(Debug, Clone)]
pub enum LoopEvent {
    Started,
    /// assistant 流式增量（纯文本）。
    Delta {
        text: String,
    },
    /// 一条完整消息落定。
    Message {
        role: String,
        text: String,
    },
    ToolStarted {
        call_id: String,
        tool: String,
        args: Value,
    },
    ToolFinished {
        call_id: String,
        tool: String,
        ok: bool,
        preview: String,
    },
    Finished {
        turns: usize,
    },
    Failed {
        error: String,
    },
    /// 运行过程中的可观察警告（不中断任务，不携带正文）。
    Note {
        text: String,
    },
    /// 一次模型调用的用量（PRD §7.1 `UsageRecord`，P1.7 成本基线原料）。
    Usage {
        provider: String,
        model: String,
        input: i64,
        output: i64,
        cache_read: i64,
        cache_write: i64,
        total: i64,
        cost_usd: f64,
    },
}

/// steering 注入通道的接收端。
pub type SteerRx = tokio::sync::mpsc::UnboundedReceiver<String>;

/// 一次运行的配置。
pub struct RunConfig {
    pub model: ModelSpec,
    pub model_id: ModelDescriptor,
    pub provider: ModelProvider,
    pub system_prompt: String,
    pub tools: Vec<Arc<dyn ToolRunner>>,
    /// 可选前置对话历史（(role, text)，按时间升序）。
    pub history: Vec<(String, String)>,
    pub observer: Arc<dyn Fn(LoopEvent) + Send + Sync>,
    pub signal: CancellationToken,
    /// steering 注入通道（None = 不支持打断式注入）。
    pub steer: Option<SteerRx>,
    /// 准入上下文（ADR-0047）：Some = 注册 [`PolicyHook`] 且工具经 Executor
    /// 记账；None = 无准入（无工具的补全路径与测试）。
    pub admission: Option<RunAdmission>,
    /// octet 原生委派目录（ADR-0047）：Some = 启用协作工具；None = 不启用。
    pub delegation_dir: Option<PathBuf>,
    /// ask_user 的问答枢纽（Pally Kit）：Some = 注册 `ask_user` 工具。
    pub ask_hub: Option<Arc<crate::runtime::ask::AskHub>>,
    /// 工作区根（工具沙箱与相对路径基准）。
    pub work_dir: PathBuf,
    /// octet 会话文件；None = 一次性临时会话。
    pub session_path: Option<PathBuf>,
}

/// 续跑上下文：历史 transcript + 新消息。
pub struct ContinueConfig {
    pub model: ModelSpec,
    pub model_id: ModelDescriptor,
    pub provider: ModelProvider,
    pub system_prompt: String,
    pub tools: Vec<Arc<dyn ToolRunner>>,
    pub history: Vec<(String, String)>,
    pub message: String,
    pub observer: Arc<dyn Fn(LoopEvent) + Send + Sync>,
    pub signal: CancellationToken,
    pub steer: Option<SteerRx>,
    pub admission: Option<RunAdmission>,
    pub delegation_dir: Option<PathBuf>,
    pub ask_hub: Option<Arc<crate::runtime::ask::AskHub>>,
    pub include_kit: bool,
    pub work_dir: PathBuf,
    pub session_path: Option<PathBuf>,
}

/// octet 沙箱：路径只限工作区，shell / 写入按 Pally 既有能力打开；
/// 真正的准入仍由 `Executor` 的 Policy Engine 判定。
fn sandbox_for(work_dir: &std::path::Path) -> SandboxConfig {
    let mut sandbox = SandboxConfig::new(work_dir.to_path_buf());
    sandbox.allow_edit = true;
    sandbox.allow_write = true;
    sandbox.allow_process = true;
    sandbox.allow_shell = true;
    sandbox
}

/// 委派模型解析器（ADR-0047）：子代理一律继承父任务的模型与推理配置
/// ——Pally 的任务级模型钉扎天然覆盖子代理，不另设目录。
struct ParentModelResolver;

impl octet_agent::delegation::AgentModelResolver for ParentModelResolver {
    fn resolve(
        &self,
        _selection: &octet_agent::delegation::AgentModelSelection,
        parent_model: &Model,
        parent_reasoning: &ReasoningConfig,
    ) -> std::result::Result<octet_agent::delegation::ResolvedAgentModel, String> {
        Ok(octet_agent::delegation::ResolvedAgentModel {
            model: parent_model.clone(),
            reasoning: parent_reasoning.clone(),
            metadata: octet_agent::delegation::AgentModelSelection::default(),
        })
    }

    fn models(
        &self,
        _query: Option<&str>,
        _limit: usize,
    ) -> std::result::Result<Vec<octet_agent::delegation::AgentModelDescriptor>, String> {
        Ok(Vec::new())
    }
}

/// 在 agent 上启用 octet 原生委派（ADR-0047）：六个协作工具
/// （spawn_agent / wait_agent / list_agents / interrupt_agent / followup_task /
/// send_message）。委派目录在数据目录下（每 run 一个私有 team 目录）。
fn enable_delegation(agent: &mut Agent, delegation_dir: &std::path::Path) -> Result<()> {
    agent.set_delegation_model_resolver(Arc::new(ParentModelResolver));
    agent
        .enable_v2_delegation(octet_agent::DelegationConfig::new(delegation_dir))
        .map_err(|e| Error::agent(format!("启用委派运行时失败：{e}")))?;
    Ok(())
}

fn open_session(path: Option<&PathBuf>) -> Result<Session> {
    match path {
        Some(p) => {
            if p.exists() {
                Session::open(p).map_err(|e| Error::store(format!("加载 session 失败：{e}")))
            } else {
                Session::create(p).map_err(|e| Error::store(format!("创建 session 失败：{e}")))
            }
        }
        None => {
            let p = std::env::temp_dir()
                .join(format!("pally-ephemeral-{}.jsonl", uuid::Uuid::now_v7()));
            Session::create(p).map_err(|e| Error::store(format!("创建 session 失败：{e}")))
        }
    }
}

/// 新建一个 agent。`session` 由调用方给定（任务级会话或临时会话）。
///
/// `admission` 为 Some 时注册 [`PolicyHook`]（octet 准入管线的放行权威），
/// 工具包 [`ToolBridge`] 走 Executor 记账；None 时工具裸注册（仅测试）。
#[allow(clippy::too_many_arguments)]
fn new_agent(
    provider: &ModelProvider,
    model_id: &ModelDescriptor,
    system_prompt: &str,
    tools: &[Arc<dyn ToolRunner>],
    session: Session,
    work_dir: &std::path::Path,
    admission: Option<&RunAdmission>,
    delegation_dir: Option<&PathBuf>,
    plan_mode: Arc<AtomicBool>,
) -> Result<Agent> {
    let mut extensions = ExtensionHost::new();
    if let Some(adm) = admission {
        extensions.tool_call_hook(PolicyHook {
            executor: Arc::clone(&adm.executor),
            task_id: adm.task_id.clone(),
            plan_mode,
        });
    }
    for tool in tools {
        extensions.tool(ToolBridge {
            definition: ToolDef {
                async_execution: false,
                name: tool.name().to_string(),
                description: tool.description().to_string(),
                parameters: tool.schema(),
                constrained_sampling: None,
            },
            inner: Arc::clone(tool),
            ledger: admission.map(|a| (Arc::clone(&a.executor), a.task_id.clone())),
        });
    }
    let mut agent = Agent::new(AgentConfig {
        client: provider.client.clone(),
        model: model_id.clone(),
        session,
        system: system_prompt.to_string(),
        sandbox: sandbox_for(work_dir),
        effect_broker: EffectBroker::new(EffectPolicy::UnsafeHost),
        extensions,
        max_turns: None,
        reasoning: ReasoningConfig::Off,
        reasoning_mode: ReasoningMode::Standard,
        cache_retention: CacheRetention::Short,
        session_id: None,
    })
    .map_err(|e| Error::agent(format!("初始化 agent 失败：{e}")))?;
    if let Some(dir) = delegation_dir {
        enable_delegation(&mut agent, dir)?;
    }
    Ok(agent)
}

/// 把历史 transcript 与本轮输入拼成带显式边界的结构化提示词（仅在会话文件为空时使用）。
/// 用 XML 块明确区分角色与轮次，避免模型把纯文本 `user: / assistant:` 拼接误当成
/// 对话续写，从而复述用户刚发的消息或混淆后台事件与用户发言。
fn build_prompt_with_history(history: &[(String, String)], current: &str) -> String {
    if history.is_empty() {
        return current.to_string();
    }
    let body = history
        .iter()
        .map(|(role, text)| {
            let tag = match role.as_str() {
                "assistant" => "assistant",
                "event" => "background_event",
                "toolCall" => "tool_call",
                "toolResult" => "tool_result",
                _ => "user",
            };
            format!("<turn role=\"{tag}\">\n{text}\n</turn>")
        })
        .collect::<Vec<_>>()
        .join("\n");
    format!(
        "<conversation_history>\n{body}\n</conversation_history>\n\n\
         <current_turn>\n{current}\n</current_turn>\n\
         请仅作为 assistant 直接回应 <current_turn>，不要复述用户输入，也不要输出角色标签。"
    )
}

/// 剥离模型混进正文通道的思考标签（`<think>…</think>`、`<think:id>…</think:id>`、
/// `<thinking>…</thinking>`、`<thought>…</thought>`，以及网关截断开头后残留的
/// 孤立闭合标签 `…</think:id>` 或未闭合的 `<think…`），防止推理正文与 `[静默]`
/// 哨兵一起漏给用户。
pub fn strip_thinking(text: &str) -> String {
    fn parse_think_tag(s: &str) -> Option<(bool, &'static str, usize)> {
        let bytes = s.as_bytes();
        if *bytes.first()? != b'<' {
            return None;
        }
        let (closing, rest_start) = if bytes.get(1) == Some(&b'/') {
            (true, 2)
        } else {
            (false, 1)
        };
        let rest = &s[rest_start..];
        let tag_name = ["thinking", "thought", "think"].into_iter().find(|name| {
            rest.len() >= name.len()
                && rest.is_char_boundary(name.len())
                && rest[..name.len()].eq_ignore_ascii_case(name)
        })?;
        let after_name = &rest[tag_name.len()..];
        let next = *after_name.as_bytes().first()?;
        if next != b'>' && next != b':' && !next.is_ascii_whitespace() {
            return None;
        }
        let close_rel = after_name.find('>')?;
        let total_len = rest_start + tag_name.len() + close_rel + 1;
        Some((closing, tag_name, total_len))
    }

    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    let mut open_tag: Option<&'static str> = None;
    while i < text.len() {
        if let Some(rel) = text[i..].find('<') {
            if open_tag.is_none() {
                out.push_str(&text[i..i + rel]);
            }
            let pos = i + rel;
            if let Some((closing, name, len)) = parse_think_tag(&text[pos..]) {
                if closing {
                    if open_tag.is_none() {
                        // 孤立闭合标签（如 `推理内容</think:6124c78e>[静默]`）：
                        // 前面累积的全是泄漏的思考内容，整段丢弃。
                        out.clear();
                    } else if open_tag == Some(name) {
                        open_tag = None;
                    }
                } else if open_tag.is_none() {
                    open_tag = Some(name);
                }
                i = pos + len;
            } else {
                if open_tag.is_none() {
                    out.push('<');
                }
                i = pos + 1;
            }
        } else {
            if open_tag.is_none() {
                out.push_str(&text[i..]);
            }
            break;
        }
    }
    out.trim().to_string()
}

fn text_of(message: &octet_ai::AssistantMessage) -> String {
    let raw = message
        .content
        .iter()
        .filter_map(|part| match part {
            octet_ai::AssistantPart::Text(text) => Some(text.as_str()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("");
    strip_thinking(&raw)
}

fn preview_of(output: &ToolOutput) -> String {
    crate::util::truncate(&output.text, 200)
}

/// 事件泵的共享骨架（run / run_continue 复用）。
struct EventPump {
    observer: Arc<dyn Fn(LoopEvent) + Send + Sync>,
    transcript: Vec<(String, String)>,
    turns: usize,
    failure: Option<String>,
    tool_names: std::collections::HashMap<String, String>,
    /// 委派遥测去重（coalescing 快照 revision）。
    last_delegation_revision: u64,
}

impl EventPump {
    fn new(observer: Arc<dyn Fn(LoopEvent) + Send + Sync>) -> Self {
        Self {
            observer,
            transcript: Vec::new(),
            turns: 0,
            failure: None,
            tool_names: std::collections::HashMap::new(),
            last_delegation_revision: 0,
        }
    }

    fn handle(&mut self, event: AgentEvent) {
        match event {
            AgentEvent::OutputDelta { channel, text } => {
                if channel == OutputChannel::Text {
                    (self.observer)(LoopEvent::Delta { text });
                }
            }
            AgentEvent::TurnFinished {
                message,
                turn_usage,
                turn_cost,
                ..
            } => {
                let text = text_of(&message);
                if turn_usage.total_tokens > 0 || !text.is_empty() {
                    (self.observer)(LoopEvent::Usage {
                        provider: message.protocol_string(),
                        model: message.model.0.clone(),
                        input: turn_usage.input_tokens as i64,
                        output: turn_usage.output_tokens as i64,
                        cache_read: turn_usage.cache_read_tokens as i64,
                        cache_write: turn_usage.cache_write_tokens as i64,
                        total: turn_usage.total_tokens as i64,
                        cost_usd: turn_cost
                            .map(|c| c.total as f64 / 1_000_000.0)
                            .unwrap_or(0.0),
                    });
                }
                if !text.trim().is_empty() {
                    self.transcript.push(("assistant".into(), text.clone()));
                    self.turns += 1;
                    (self.observer)(LoopEvent::Message {
                        role: "assistant".into(),
                        text,
                    });
                }
            }
            AgentEvent::ToolStarted { id, name, args } => {
                self.tool_names.insert(id.0.to_string(), name.clone());
                let params = crate::util::truncate(&args.to_string(), 300);
                self.transcript
                    .push(("toolCall".into(), format!("{name} {params}")));
                (self.observer)(LoopEvent::ToolStarted {
                    call_id: id.0.to_string(),
                    tool: name,
                    args,
                });
            }
            AgentEvent::ToolFinished { id, result, .. } => {
                let name = self
                    .tool_names
                    .get(&id.0.to_string())
                    .cloned()
                    .unwrap_or_default();
                let (ok, preview) = match &result {
                    Ok(output) => {
                        let preview = preview_of(output);
                        (!output.is_error(), preview)
                    }
                    Err(err) => (false, err.to_string()),
                };
                self.transcript
                    .push(("toolResult".into(), format!("{name}: {preview}")));
                (self.observer)(LoopEvent::ToolFinished {
                    call_id: id.0.to_string(),
                    tool: name,
                    ok,
                    preview,
                });
            }
            AgentEvent::RunFinished { reason, .. } => match reason {
                FinishReason::Completed => {}
                FinishReason::Aborted => self.failure = Some("已取消".to_string()),
                FinishReason::MaxTurns => self.failure = Some("达到轮次上限".to_string()),
                FinishReason::Failed(err) => self.failure = Some(err.to_string()),
            },
            AgentEvent::ProviderRetry { error, .. } => (self.observer)(LoopEvent::Note {
                text: format!("模型请求重试：{error}"),
            }),
            AgentEvent::CompactionStarted { .. } => (self.observer)(LoopEvent::Note {
                text: "上下文压缩开始".to_string(),
            }),
            AgentEvent::DelegationUpdated { snapshot }
                if snapshot.revision != self.last_delegation_revision =>
            {
                // coalescing 快照（每 worker ~30Hz）：只在 revision 前进时落一条
                // 摘要（无正文，task_events 不膨胀）。
                self.last_delegation_revision = snapshot.revision;
                let kids = snapshot
                    .children
                    .iter()
                    .map(|c| {
                        format!(
                            "{}:{}",
                            c.task_name,
                            if c.current_tool.is_some() {
                                c.phase.as_str()
                            } else {
                                c.state.as_str()
                            }
                        )
                    })
                    .collect::<Vec<_>>()
                    .join("、");
                let text = if kids.is_empty() {
                    "子代理团队已清空".to_string()
                } else {
                    format!("子代理 ×{}：{}", snapshot.children.len(), kids)
                };
                (self.observer)(LoopEvent::Note { text });
            }
            _ => {}
        }
    }
}

/// assistant 消息的协议标签（用量口径里的 provider 列）。
trait ProtocolLabel {
    fn protocol_string(&self) -> String;
}

impl ProtocolLabel for octet_ai::AssistantMessage {
    fn protocol_string(&self) -> String {
        match self.protocol {
            Protocol::AnthropicMessages => "anthropic",
            Protocol::OpenAiChat | Protocol::OpenAiResponses => "openai",
            _ => "custom",
        }
        .to_string()
    }
}

/// 驱动一次完整任务。返回本次运行产生的 transcript（供 session 落盘）。
pub async fn run(config: RunConfig) -> Result<Vec<(String, String)>> {
    let session = open_session(config.session_path.as_ref())?;
    let fresh = session.entries().is_empty();
    let prompt = if fresh && !config.history.is_empty() {
        build_prompt_with_history(&config.history, &config.model.prompt)
    } else {
        config.model.prompt.clone()
    };
    drive(
        config.provider,
        config.model_id,
        config.system_prompt,
        config.tools,
        session,
        prompt,
        config.observer,
        config.signal,
        config.steer,
        config.work_dir,
        config.admission,
        config.delegation_dir,
        config.ask_hub,
        true,
    )
    .await
}

/// 续跑一次任务：会话已有历史时直接追加，新会话则把历史压成结构化上下文块。
pub async fn run_continue(config: ContinueConfig) -> Result<Vec<(String, String)>> {
    let session = open_session(config.session_path.as_ref())?;
    let fresh = session.entries().is_empty();
    let prompt = if fresh {
        build_prompt_with_history(&config.history, &config.message)
    } else {
        config.message.clone()
    };
    drive(
        config.provider,
        config.model_id,
        config.system_prompt,
        config.tools,
        session,
        prompt,
        config.observer,
        config.signal,
        config.steer,
        config.work_dir,
        config.admission,
        config.delegation_dir,
        config.ask_hub,
        config.include_kit,
    )
    .await
}

#[allow(clippy::too_many_arguments)]
async fn drive(
    provider: ModelProvider,
    model_id: ModelDescriptor,
    system_prompt: String,
    tools: Vec<Arc<dyn ToolRunner>>,
    session: Session,
    prompt: String,
    observer: Arc<dyn Fn(LoopEvent) + Send + Sync>,
    signal: CancellationToken,
    steer: Option<SteerRx>,
    work_dir: PathBuf,
    admission: Option<RunAdmission>,
    delegation_dir: Option<PathBuf>,
    ask_hub: Option<Arc<crate::runtime::ask::AskHub>>,
    include_kit: bool,
) -> Result<Vec<(String, String)>> {
    // Pally Kit（ADR-0047）：todo / goal / plan_mode / ask_user 经同一
    // ToolBridge 管线注册（准入钩子判定 + Executor 记账）。规划模式标志
    // 与准入钩子共享：kit 的 plan_mode_* 翻转，钩子据此拦截非只读工具。
    // 前台 Chat 短回合不挂这套重工具（include_kit = false），避免持锁等待 ask_user 等阻塞。
    let plan_mode = Arc::new(AtomicBool::new(false));
    let mut run_tools = tools;
    if include_kit {
        if let Some(adm) = &admission {
            run_tools.push(
                Arc::new(kit::TodoTool::new(&adm.executor.store, &adm.task_id))
                    as Arc<dyn ToolRunner>,
            );
            run_tools.push(
                Arc::new(kit::GoalTool::new(&adm.executor.store, &adm.task_id))
                    as Arc<dyn ToolRunner>,
            );
            run_tools.push(
                Arc::new(kit::PlanModeStartTool::new(Arc::clone(&plan_mode)))
                    as Arc<dyn ToolRunner>,
            );
            run_tools.push(
                Arc::new(kit::PlanModeCompleteTool::new(Arc::clone(&plan_mode)))
                    as Arc<dyn ToolRunner>,
            );
            if let Some(hub) = &ask_hub {
                run_tools.push(
                    Arc::new(kit::AskUserTool::new(Arc::clone(hub), &adm.task_id))
                        as Arc<dyn ToolRunner>,
                );
            }
        }
    }
    let mut agent = new_agent(
        &provider,
        &model_id,
        &system_prompt,
        &run_tools,
        session,
        &work_dir,
        admission.as_ref(),
        delegation_dir.as_ref(),
        plan_mode,
    )?;
    (observer)(LoopEvent::Started);
    let mut run = agent
        .prompt(prompt)
        .await
        .map_err(|e| Error::agent(format!("启动运行失败：{e}")))?;
    let control = run.control();

    let steer_handle = steer.map(|mut rx| {
        let control = control.clone();
        tokio::spawn(async move {
            while let Some(text) = rx.recv().await {
                let _ = control.steer(text).await;
            }
        })
    });

    let mut pump = EventPump::new(Arc::clone(&observer));
    let mut aborted = false;
    loop {
        tokio::select! {
            _ = signal.cancelled(), if !aborted => {
                aborted = true;
                control.abort();
            }
            event = run.next() => match event {
                Some(event) => pump.handle(event),
                None => break,
            },
        }
    }
    if let Some(handle) = steer_handle {
        handle.abort();
    }
    drop(run);
    drop(agent);

    match pump.failure.take() {
        Some(error) => {
            (observer)(LoopEvent::Failed {
                error: error.clone(),
            });
            Err(Error::agent(error))
        }
        None => {
            if pump.transcript.is_empty() {
                let error = "模型未返回任何响应".to_string();
                (observer)(LoopEvent::Failed {
                    error: error.clone(),
                });
                return Err(Error::agent(error));
            }
            (observer)(LoopEvent::Finished { turns: pump.turns });
            Ok(pump.transcript)
        }
    }
}

/// 单轮补全：一次「无工具、单消息」的模型调用，返回 assistant 文本。
pub async fn complete_once(
    provider: &ModelProvider,
    model: &ModelDescriptor,
    system: &str,
    user: &str,
) -> Result<String> {
    let path = std::env::temp_dir().join(format!("pally-complete-{}.jsonl", uuid::Uuid::now_v7()));
    let session =
        Session::create(&path).map_err(|e| Error::store(format!("创建补全会话失败：{e}")))?;
    let mut agent = new_agent(
        provider,
        model,
        system,
        &[],
        session,
        std::path::Path::new("."),
        None,
        None,
        Arc::new(AtomicBool::new(false)),
    )?;
    let out = agent
        .complete(user)
        .await
        .map_err(|e| Error::agent(format!("补全失败：{e}")));
    let _ = std::fs::remove_file(&path);
    let text = strip_thinking(&out?.text);
    if text.is_empty() {
        return Err(Error::agent("模型未返回任何文本"));
    }
    Ok(text)
}

/// 估算历史 transcript 的上下文 token（与运行时无关的保守估算）。
pub fn estimate_history_tokens(history: &[(String, String)]) -> i64 {
    history
        .iter()
        .map(|(_, text)| 4 + text.chars().count() as i64 / 4)
        .sum()
}

/// 上下文窗口缺省口径：模型窗口缺失 / 为 0 时按主流模型下限取 128k。
pub const DEFAULT_CONTEXT_WINDOW_TOKENS: i64 = 128_000;

/// 模型的真实上下文窗口。
pub fn context_window_of(model: &ModelDescriptor) -> i64 {
    let window = model.spec.limits.context_window as i64;
    if window > 0 {
        window
    } else {
        DEFAULT_CONTEXT_WINDOW_TOKENS
    }
}

/// 续跑前的历史压缩：超过窗口 80% 时把较早部分摘要成一段，最近 12 条留原文。
pub async fn compact_history_if_needed(
    history: Vec<(String, String)>,
    provider: &ModelProvider,
    model: &ModelDescriptor,
    context_window: i64,
) -> Vec<(String, String)> {
    if history.len() < 20 {
        return history;
    }
    let tokens = estimate_history_tokens(&history);
    if context_window > 0 && tokens as f64 <= context_window as f64 * 0.8 {
        return history;
    }
    let cut = history.len().saturating_sub(12).max(1);
    let transcript = history[..cut]
        .iter()
        .map(|(r, t)| format!("{r}: {}", crate::util::truncate(t, 2000)))
        .collect::<Vec<_>>()
        .join("\n\n");
    let prompt = format!(
        "把下面这段与用户的对话历史压缩成要点摘要，供后续对话作为上下文。必须保留：\
任务目标与背景、用户表达的偏好与决定、已完成与未完成的事项、关键参数（路径 / id / 数字）。\
不要寒暄评论，直接输出摘要正文（500 字内）。\n\n{transcript}"
    );
    match complete_once(provider, model, "", &prompt).await {
        Ok(summary) if !summary.trim().is_empty() => {
            let mut out = vec![(
                "user".to_string(),
                format!(
                    "（此前对话的压缩摘要，原文已归档在 session）\n{}",
                    summary.trim()
                ),
            )];
            out.extend_from_slice(&history[cut..]);
            tracing::info!(
                target: "pally::runtime",
                before = tokens,
                after = estimate_history_tokens(&out),
                "续跑历史已压缩"
            );
            out
        }
        _ => history,
    }
}

/// 按 provider 名构造真实 provider（需要 API Key）。
pub fn provider_from_spec(
    provider_name: &str,
    model_id: &str,
    api_key: String,
    spec: &ModelSpec,
) -> Result<ModelProvider> {
    let (protocol, default_base) = match provider_name {
        "anthropic" => (Protocol::AnthropicMessages, "https://api.anthropic.com"),
        "openai" | "openai-compatible" => (Protocol::OpenAiChat, "https://api.openai.com/v1"),
        other => {
            return Err(Error::config(format!(
                "未知 provider：{other}（支持 anthropic / openai-compatible / faux）"
            )))
        }
    };
    let base = spec
        .base_url
        .clone()
        .unwrap_or_else(|| default_base.to_string());
    let base = format!("{}/", base.trim_end_matches('/'));
    let base_url = url::Url::parse(&base)
        .map_err(|e| Error::config(format!("非法的 provider base_url：{e}")))?;
    let endpoint_id = EndpointId(provider_name.to_string());
    let mut catalog = ModelCatalog::default();
    catalog
        .register_endpoint(Endpoint {
            id: endpoint_id.clone(),
            base_url,
            auth: Auth::bearer(Secret::from(api_key)),
            default_headers: http::HeaderMap::new(),
            transport: EndpointTransport::Http,
            runtime: RequestRuntime::default(),
            timeout: std::time::Duration::from_secs(600),
        })
        .map_err(|e| Error::config(format!("注册 provider 端点失败：{e}")))?;
    let context_window = spec
        .context_window
        .unwrap_or(DEFAULT_CONTEXT_WINDOW_TOKENS as u64);
    catalog
        .register_model(OctetModelSpec {
            id: ModelId(model_id.to_string()),
            endpoint: endpoint_id,
            api_name: model_id.to_string(),
            display_name: None,
            protocol,
            capabilities: Capabilities {
                responses_features: Default::default(),
                input_modalities: ModalitySet::none(),
                output_modalities: ModalitySet::none(),
                tools: true,
                parallel_tool_calls: false,
                reasoning: None,
                responses_lite: false,
                agent_delegation: None,
                structured_output: false,
                deferred_tool_loading: false,
            },
            limits: ModelLimits {
                context_window,
                max_output_tokens: spec.max_tokens.unwrap_or(8_192),
            },
            pricing: None,
            cache: Default::default(),
            preset: Default::default(),
        })
        .map_err(|e| Error::config(format!("注册模型失败：{e}")))?;
    let model = catalog
        .resolve(&ModelId(model_id.to_string()))
        .map_err(|e| Error::config(format!("解析模型失败：{e}")))?;
    Ok(Arc::new(Provider {
        client: AiClient::new(),
        model,
    }))
}

/// 离线 provider（octet `FauxProvider`）：无需 Key，用于 `pally run --offline`。
pub fn offline_provider(replies: Vec<String>) -> (ModelProvider, ModelDescriptor) {
    use octet_ai::{FauxMessage, FauxOptions, FauxProvider, FauxResponse, FauxToolCall};

    let text = std::env::var("PALLY_FAUX_TEXT")
        .ok()
        .filter(|t| !t.trim().is_empty())
        .unwrap_or_else(|| {
            replies
                .into_iter()
                .next()
                .unwrap_or_else(|| "（离线模式：未配置模型）".to_string())
        });
    let faux = FauxProvider::new(FauxOptions::default());
    if let Ok(name) = std::env::var("PALLY_FAUX_TOOL") {
        if !name.trim().is_empty() {
            let args: Value = std::env::var("PALLY_FAUX_TOOL_ARGS")
                .ok()
                .and_then(|raw| serde_json::from_str(&raw).ok())
                .unwrap_or_else(|| serde_json::json!({}));
            let repeats: usize = std::env::var("PALLY_FAUX_STEPS")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(1)
                .clamp(1, 100);
            let mut responses = Vec::new();
            for _ in 0..repeats {
                responses.push(FauxResponse::Message(FauxMessage::new("").with_tool_call(
                    FauxToolCall::new(name.trim().to_string(), args.clone()),
                )));
            }
            responses.push(FauxResponse::Message(FauxMessage::new(text)));
            faux.set_responses(responses);
        } else {
            faux.set_responses(vec![FauxResponse::Message(FauxMessage::new(text))]);
        }
    } else {
        faux.set_responses(vec![FauxResponse::Message(FauxMessage::new(text))]);
    }
    let client = AiClient::new();
    faux.register(&client);
    let model = faux.model().clone();
    (
        Arc::new(Provider {
            client,
            model: model.clone(),
        }),
        model,
    )
}

#[cfg(test)]
mod compaction_tests {
    use super::*;

    fn filler(n: usize) -> Vec<(String, String)> {
        (0..n)
            .map(|i| {
                if i % 2 == 0 {
                    (
                        "user".into(),
                        format!("第 {i} 轮：请帮我整理这个目录里的文件并写一份摘要报告"),
                    )
                } else {
                    (
                        "assistant".into(),
                        format!("第 {i} 轮完成：已整理 {i} 个文件，摘要要点如下（长文本填充）……"),
                    )
                }
            })
            .collect()
    }

    #[test]
    fn estimate_grows_with_history_and_counts_both_roles() {
        let h = filler(10);
        let small = estimate_history_tokens(&h);
        let big = estimate_history_tokens(&filler(40));
        assert!(small > 0);
        assert!(big > small * 2);
    }

    #[test]
    fn provider_keeps_imported_context_window() {
        let spec = ModelSpec {
            provider: "openai-compatible".into(),
            id: "big-model".into(),
            base_url: Some("https://gw.example/v1".into()),
            prompt: String::new(),
            max_tokens: None,
            temperature: None,
            context_window: Some(1_000_000),
        };
        let provider = provider_from_spec("openai-compatible", "big-model", "k".into(), &spec)
            .expect("provider");
        assert_eq!(context_window_of(&provider.model), 1_000_000);
    }

    #[tokio::test]
    async fn short_or_small_history_is_returned_untouched() {
        let (provider, model) = offline_provider(vec!["ok".into()]);
        let h = filler(10);
        let out = compact_history_if_needed(h.clone(), &provider, &model, 128_000).await;
        assert_eq!(out.len(), h.len());
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn run_supports_initial_history() {
        let (provider, model_id) = offline_provider(vec!["已收到上下文".to_string()]);
        let transcript = run(RunConfig {
            model: ModelSpec::new("走势"),
            model_id,
            provider,
            system_prompt: "你是助手".to_string(),
            tools: Vec::new(),
            history: vec![
                ("user".to_string(), "美元兑人民币汇率".to_string()),
                ("assistant".to_string(), "1 USD = 7.23 CNY".to_string()),
            ],
            observer: Arc::new(|_| {}),
            signal: CancellationToken::new(),
            steer: None,
            admission: None,
            delegation_dir: None,
            ask_hub: None,
            work_dir: std::path::PathBuf::from("."),
            session_path: None,
        })
        .await
        .expect("run with history");
        assert!(transcript
            .iter()
            .any(|(role, text)| role == "assistant" && text.contains("已收到上下文")));
    }

    #[test]
    fn strip_thinking_handles_paired_unclosed_and_orphan_closing_tags() {
        // 孤立带 id 闭合标签（网关截断开头）：整段推理丢弃，只留后面的 `[静默]`
        let leaked = "这个后台没有新汇报。按规则只回复：[静默]</think:6124c78e>[静默]";
        assert_eq!(strip_thinking(leaked), "[静默]");
        // 成对标签（含 id）
        assert_eq!(
            strip_thinking("<think:6124c78e>想一下</think:6124c78e>好的，这就办"),
            "好的，这就办"
        );
        assert_eq!(
            strip_thinking("<think>内部推理</think>\n正式回答"),
            "正式回答"
        );
        // 未闭合标签
        assert_eq!(strip_thinking("前面<thinking>未闭合的推理"), "前面");
        // 普通尖括号不受影响
        assert_eq!(strip_thinking("1 < 2 && 3 > 2"), "1 < 2 && 3 > 2");
    }

    #[test]
    fn build_prompt_with_history_separates_roles_and_events() {
        assert_eq!(build_prompt_with_history(&[], "你好"), "你好");
        let prompt = build_prompt_with_history(
            &[
                ("user".into(), "查一下天气".into()),
                ("event".into(), "[后台汇报 task=t1]\n晴 22℃".into()),
                ("assistant".into(), "今天晴，22℃".into()),
            ],
            "明天呢",
        );
        assert!(prompt.contains("<turn role=\"user\">\n查一下天气\n</turn>"));
        assert!(prompt
            .contains("<turn role=\"background_event\">\n[后台汇报 task=t1]\n晴 22℃\n</turn>"));
        assert!(prompt.contains("<turn role=\"assistant\">\n今天晴，22℃\n</turn>"));
        assert!(prompt.contains("<current_turn>\n明天呢\n</current_turn>"));
    }
}
