//! `loop/` —— 运行时隔离层（ADR-0046：`octet` 接管 Agent Loop）。
//!
//! 铁律（`docs/ARCHITECTURE.md` §1.1）：运行时 API 只允许出现在本模块，
//! 其他模块不得直接 `use octet_*`。本层暴露的抽象：
//!
//! - [`run`] / [`run_continue`]：驱动一次任务（prompt → 模型 → 工具 → 结果）。
//! - [`ToolRunner`]：我方工具契约；经 [`build_tool`] 包成 octet 的 `Tool`。
//! - [`ModelProvider`]：provider 句柄（octet `AiClient` + 已解析模型）。
//! - [`LoopEvent`]：把 octet 事件翻译成 UI / 审计认得的口径。
//! - [`offline_provider`]：octet `FauxProvider` 之上的确定性离线 provider。
//!
//! 策略权威仍由 `apps/cli` 的 `ToolExecutor` 持有：工具在到达 octet 之前
//! 已被 `GuardedRunner` 包过，风险分级 / 审批 / 幂等 / 审计都在那一层完成。
//! octet 的 effect 策略因此配成 `UnsafeHost`（按名判定 effect，不额外加闸），
//! 不构成第二套放行权威。

use std::path::PathBuf;
use std::sync::Arc;

use async_trait::async_trait;
use octet_agent::{
    Agent, AgentConfig, AgentEvent, EffectBroker, EffectPolicy, ExtensionHost, FinishReason,
    OutputChannel, SandboxConfig, Session, Tool, ToolContext, ToolEffect, ToolError, ToolOutput,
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
    /// 是否要求 Agent Loop 提前终止当前批次（用于停在审批闸门）。
    pub terminate: bool,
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
struct ToolBridge {
    inner: Arc<dyn ToolRunner>,
    definition: ToolDef,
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
        // 工具名 + 参数摘要；同一调用重放得到同一标识（审批绑定口径）。
        let digest = {
            use sha2::{Digest, Sha256};
            let mut h = Sha256::new();
            h.update(self.inner.name().as_bytes());
            h.update(args.to_string().as_bytes());
            hex::encode(h.finalize())[..16].to_string()
        };
        let call_id = format!("{}-{digest}", self.inner.name());
        let signal = CancellationToken::new();
        let sink = ctx.progress.clone();
        let progress: Arc<dyn Fn(String) + Send + Sync> = Arc::new(move |line: String| {
            sink.output(octet_agent::OutputStream::Stdout, line);
        });
        let mut fut = Box::pin(self.inner.run(&call_id, args, signal.clone(), progress));
        let outcome = tokio::select! {
            out = &mut fut => out,
            _ = ctx.cancellation.cancelled() => {
                signal.cancel();
                Err(Error::agent("已取消"))
            }
        }
        .map_err(|e| ToolError::new(e.to_string()))?;
        let mut output = ToolOutput::new(outcome.text).with_is_error(outcome.is_error);
        if outcome.terminate {
            output = output.requesting_termination();
        }
        Ok(output)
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
    /// 插件宿主的 execution context（保留字段；插件下线时一并删除）。
    pub exec_context: Option<Value>,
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
    pub exec_context: Option<Value>,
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
fn new_agent(
    provider: &ModelProvider,
    model_id: &ModelDescriptor,
    system_prompt: &str,
    tools: &[Arc<dyn ToolRunner>],
    session: Session,
    work_dir: &std::path::Path,
) -> Result<Agent> {
    let mut extensions = ExtensionHost::new();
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
        });
    }
    Agent::new(AgentConfig {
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
    .map_err(|e| Error::agent(format!("初始化 agent 失败：{e}")))
}

/// 把历史 transcript 压成一段提示词前缀（仅在会话文件还是空的时候使用）。
fn history_preamble(history: &[(String, String)]) -> String {
    if history.is_empty() {
        return String::new();
    }
    let body = history
        .iter()
        .map(|(role, text)| {
            let role = match role.as_str() {
                "assistant" => "assistant",
                "toolCall" => "tool-call",
                "toolResult" => "tool-result",
                _ => "user",
            };
            format!("{role}: {text}")
        })
        .collect::<Vec<_>>()
        .join("\n");
    format!("（此前对话，供上下文）\n{body}\n\n（本轮）\n")
}

fn text_of(message: &octet_ai::AssistantMessage) -> String {
    message
        .content
        .iter()
        .filter_map(|part| match part {
            octet_ai::AssistantPart::Text(text) => Some(text.as_str()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("")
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
}

impl EventPump {
    fn new(observer: Arc<dyn Fn(LoopEvent) + Send + Sync>) -> Self {
        Self {
            observer,
            transcript: Vec::new(),
            turns: 0,
            failure: None,
            tool_names: std::collections::HashMap::new(),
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
        format!(
            "{}{}",
            history_preamble(&config.history),
            config.model.prompt
        )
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
        config.exec_context,
    )
    .await
}

/// 续跑一次任务：会话已有历史时直接追加，新会话则把历史压成前缀。
pub async fn run_continue(config: ContinueConfig) -> Result<Vec<(String, String)>> {
    let session = open_session(config.session_path.as_ref())?;
    let fresh = session.entries().is_empty();
    let prompt = if fresh {
        format!("{}{}", history_preamble(&config.history), config.message)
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
        config.exec_context,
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
    exec_context: Option<Value>,
) -> Result<Vec<(String, String)>> {
    let _ = exec_context;
    let mut agent = new_agent(
        &provider,
        &model_id,
        &system_prompt,
        &tools,
        session,
        &work_dir,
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
    loop {
        tokio::select! {
            _ = signal.cancelled() => {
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
    )?;
    let out = agent
        .complete(user)
        .await
        .map_err(|e| Error::agent(format!("补全失败：{e}")));
    let _ = std::fs::remove_file(&path);
    let text = out?.text;
    if text.trim().is_empty() {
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
            exec_context: None,
            work_dir: std::path::PathBuf::from("."),
            session_path: None,
        })
        .await
        .expect("run with history");
        assert!(transcript
            .iter()
            .any(|(role, text)| role == "assistant" && text.contains("已收到上下文")));
    }
}
