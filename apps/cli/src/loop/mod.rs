//! `loop/` —— `rpi-*` 的**唯一**隔离层。
//!
//! 铁律（`docs/ARCHITECTURE.md` §1.1 / ADR-0006 判定标准 1）：
//! **`rpi_*` 的 API 只允许在本模块出现**，其他模块不得直接 `use rpi_*`。
//! 这样把九 crate 全部从依赖树移除时，只需要重写本文件，Agent Loop 与
//! Policy Engine 无需改动。
//!
//! 本层暴露的抽象：
//! - [`AgentLoop`]：驱动一次任务（prompt → 模型 → 工具 → 结果）。
//! - [`ModelProvider`]：provider 句柄（`rpi-ai` 的 `Provider` 对象）。
//! - [`AgentObserver`]：把 rpi 事件翻译成我们自己的 [`LoopEvent`]。
//! - [`build_tool`]：把 §`tools::ToolSpec` 包成 `rpi_agent::AgentTool`。

use std::sync::Arc;

use crate::tools::host_actions::ActionSink;
use async_trait::async_trait;
use rpi_agent::{
    AgentBuilder, AgentEvent, AgentTool, AgentToolResult, StreamFn, TextContentOrImage,
    ToolResultPartial,
};
use rpi_ai::providers::faux::{FauxProvider, FauxScript};
use rpi_ai::types::Tool;
use rpi_ai::Provider;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

/// 供上层 / MCP 接入使用的 rpi-mcp-adapter 重新导出。
pub mod mcp_adapter {
    pub use rpi_mcp_adapter::*;
}

/// 上层可见的插件宿主类型别名：`rpi_extensions` 的名字不出本模块（铁律 2）。
pub type PluginBridge = rpi_extensions::ActionBridge;
pub type AskMailbox = rpi_extensions::UiDialogMailbox;

// ---------------------------------------------------------------------------
// ActionBridge：rpi 插件的宿主动作面（ask_user / delegate_task，ADR-0032）
// ---------------------------------------------------------------------------

/// 插件工具定义快照：per-task 重建适配器所需的全部素材（句柄与 keepalive
/// 都来自同一次加载会话，必须一起活着——见 `load_extension_session`）。
#[derive(Clone)]
pub struct PluginToolDef {
    pub tool: rpi_ai::types::Tool,
    pub handle: rpi_extensions::PluginToolHandle,
}

/// 已加载插件宿主：`ask_user` 的邮箱 + 插件工具定义 + keepalive。
/// 持有它 = 持有全部 cdylib 句柄（复制自 `load_extension_session` 的注释：
/// keepalive 一丢，函数指针悬空）。本结构由 Runtime 持有；per-task 适配器
/// 经 [`plugin_runners_for`] 重建，全局注册表不再注册插件工具（避免与
/// per-task 同名重复）。
pub struct PluginHostHandle {
    pub mailbox: rpi_extensions::UiDialogMailbox,
    pub tools: Vec<PluginToolDef>,
    keepalive: Arc<rpi_extensions::PluginKeepalive>,
}

impl PluginHostHandle {
    /// 按名字取一个 per-task 适配器（审批续跑 / `pally tool` 用）。
    pub fn runner_for(
        &self,
        name: &str,
        cwd: &str,
        session_id: &str,
    ) -> Option<Arc<dyn ToolRunner>> {
        let def = self.tools.iter().find(|d| d.tool.name == name)?;
        Some(plugin_adapter_for(def, cwd, session_id, &self.keepalive))
    }
}

/// per-task 插件适配器：`ToolCallContext` 注入 cwd/sessionId——delegate_task
/// 的 `validate_context` 按这两个字段 fail-closed 比对 execution context。
fn plugin_adapter_for(
    def: &PluginToolDef,
    cwd: &str,
    session_id: &str,
    keepalive: &Arc<rpi_extensions::PluginKeepalive>,
) -> Arc<dyn ToolRunner> {
    use rpi_extensions::{PluginToolAdapter, ToolCallContext};
    let context = ToolCallContext::new(cwd);
    context.set_session_id(session_id);
    let adapter = PluginToolAdapter::new(def.tool.clone(), def.handle, Arc::clone(keepalive))
        .with_context(context);
    wrap_builtin(Arc::new(adapter))
}

/// per-task 插件工具集（发给模型 + `runner_for` 解析用；无插件 = 空表）。
pub fn plugin_runners_for(
    handle: &PluginHostHandle,
    cwd: &str,
    session_id: &str,
) -> Vec<Arc<dyn ToolRunner>> {
    handle
        .tools
        .iter()
        .map(|def| plugin_adapter_for(def, cwd, session_id, &handle.keepalive))
        .collect()
}

/// rpi 插件 ↔ Pally 的宿主动作实现：必需的 16 个会话管理 action 一律不支持
/// （Pally 没有上游那套会话树 / 模型热切），只落 `child_agent`（delegate_task）
/// 与 `get_execution_context`（cwd/sessionId 由 `ToolExecutionScope` 的
/// execution context 合并补齐，这里给空底）。`ask_user` 不经本 trait——
/// UiDialog 由 bridge 自带邮箱承接。
struct PallyActionHost {
    sink: Arc<dyn ActionSink>,
}

impl PallyActionHost {
    fn new(sink: Arc<dyn ActionSink>) -> Self {
        Self { sink }
    }

    fn unsupported() -> std::result::Result<Value, String> {
        Err("pally 不支持该 runtime action".to_string())
    }
}

#[async_trait]
impl rpi_extensions::RuntimeActionHost for PallyActionHost {
    async fn send_message(&self, _args: Value) -> std::result::Result<Value, String> {
        Self::unsupported()
    }
    async fn send_user_message(&self, _args: Value) -> std::result::Result<Value, String> {
        Self::unsupported()
    }
    async fn append_entry(&self, _args: Value) -> std::result::Result<Value, String> {
        Self::unsupported()
    }
    async fn set_session_name(&self, _args: Value) -> std::result::Result<Value, String> {
        Self::unsupported()
    }
    async fn get_active_tools(&self, _args: Value) -> std::result::Result<Value, String> {
        Self::unsupported()
    }
    async fn set_active_tools(&self, _args: Value) -> std::result::Result<Value, String> {
        Self::unsupported()
    }
    async fn set_model(&self, _args: Value) -> std::result::Result<Value, String> {
        Self::unsupported()
    }
    async fn get_thinking_level(&self, _args: Value) -> std::result::Result<Value, String> {
        Self::unsupported()
    }
    async fn set_thinking_level(&self, _args: Value) -> std::result::Result<Value, String> {
        Self::unsupported()
    }
    async fn compact(&self, _args: Value) -> std::result::Result<Value, String> {
        Self::unsupported()
    }
    async fn get_system_prompt(&self, _args: Value) -> std::result::Result<Value, String> {
        Self::unsupported()
    }
    async fn new_session(&self, _args: Value) -> std::result::Result<Value, String> {
        Self::unsupported()
    }
    async fn fork(&self, _args: Value) -> std::result::Result<Value, String> {
        Self::unsupported()
    }
    async fn navigate_tree(&self, _args: Value) -> std::result::Result<Value, String> {
        Self::unsupported()
    }
    async fn switch_session(&self, _args: Value) -> std::result::Result<Value, String> {
        Self::unsupported()
    }
    async fn reload(&self, _args: Value) -> std::result::Result<Value, String> {
        Self::unsupported()
    }

    async fn get_execution_context(&self, _args: Value) -> std::result::Result<Value, String> {
        // 空底即可：bridge 会把 `ToolExecutionScope::with_context` 的
        // execution context（taskId/sessionId/cwd）合并进来，delegate_task
        // 的 fail-closed 校验比对的就是合并后的值。
        Ok(serde_json::json!({}))
    }

    /// delegate_task 的四个 op（协议逐字对齐 rpi-subagents 0.1.11）：
    /// - start  `{op,task,role,maxTurns,timeoutSeconds,toolCallId}` ⇒ `{childId,sessionId}`
    /// - poll   `{op,childId}` ⇒ `{status:"running"|"done"|"failed",deltas?,result?,error?}`
    /// - cancel / dispose `{op,childId}` ⇒ 任意对象
    async fn child_agent(&self, _owner: u64, args: Value) -> std::result::Result<Value, String> {
        let op = args.get("op").and_then(Value::as_str).unwrap_or("");
        match op {
            "start" => {
                let task = args.get("task").and_then(Value::as_str).unwrap_or("");
                if task.is_empty() {
                    return Err("child start 缺少 task 文本".to_string());
                }
                let role = args
                    .get("role")
                    .and_then(Value::as_str)
                    .unwrap_or("worker")
                    .to_string();
                let max_turns = args.get("maxTurns").and_then(Value::as_u64).unwrap_or(8) as u32;
                let timeout = args
                    .get("timeoutSeconds")
                    .and_then(Value::as_u64)
                    .unwrap_or(300);
                let call = args
                    .get("toolCallId")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                let (child_id, session_id) = self
                    .sink
                    .child_start(&call, task, &role, max_turns, timeout)
                    .await?;
                Ok(serde_json::json!({ "childId": child_id, "sessionId": session_id }))
            }
            "poll" => {
                let child_id = args
                    .get("childId")
                    .and_then(Value::as_str)
                    .ok_or_else(|| "child poll 缺少 childId".to_string())?;
                self.sink.child_poll(child_id).await
            }
            "cancel" => {
                let child_id = args
                    .get("childId")
                    .and_then(Value::as_str)
                    .ok_or_else(|| "child cancel 缺少 childId".to_string())?;
                self.sink.child_cancel(child_id).await?;
                Ok(serde_json::json!({}))
            }
            "dispose" => {
                let child_id = args.get("childId").and_then(Value::as_str).unwrap_or("");
                self.sink.child_dispose(child_id).await;
                Ok(serde_json::json!({}))
            }
            other => Err(format!("未知 child op：{other}")),
        }
    }

    fn cancel_child_agents(&self, _owner: u64) {
        self.sink.cancel_children();
    }
}

/// 构造会话级 `ActionBridge` + `UiDialogMailbox`（ask_user 的承接邮箱）。
/// 不在 tokio 运行时内（headless CLI 子命令）→ 返回 `None`，插件工具保持
/// 现状（ask_user / delegate_task 如实报「需要宿主」）。
pub fn build_action_bridge(
    sink: Arc<dyn ActionSink>,
) -> (
    Option<Arc<rpi_extensions::ActionBridge>>,
    rpi_extensions::UiDialogMailbox,
) {
    use rpi_extensions::UiDialogMailbox;
    match tokio::runtime::Handle::try_current() {
        Ok(handle) => {
            let mailbox = UiDialogMailbox::new();
            let host = Arc::new(PallyActionHost::new(sink));
            let bridge =
                rpi_extensions::ActionBridge::with_ui_dialog(handle, host, mailbox.clone());
            (Some(bridge), mailbox)
        }
        Err(_) => (None, UiDialogMailbox::new()),
    }
}

/// 扫描并加载插件（cdylib），把生态插件工具转换为我方的 [`ToolRunner`]。
///
/// `dirs` 是官方插件目录（按优先级；构建期由 `build.rs` 产出到可执行文件旁），
/// `user_dir` 是用户自装目录（`<data_dir>/plugins`，可不存在），排在官方目录之后。
/// 与官方**同名**的用户库会被忽略：同一个插件不能注册两次。
///
/// 生命周期关键：适配器必须持有**本次加载会话**的 `PluginKeepalive`（它拥有
/// 全部 `libloading::Library` 句柄）。用 `PluginKeepalive::empty()` 或直接借
/// `load_dir` 返回的 `LoadedPlugin` 都会在本函数返回后卸载 cdylib——工具的
/// 函数指针从此悬空，调用即 use-after-free。`load_session_mixed` 把 keepalive 与
/// 快照一起交出来，正好是上游为这个用途设计的接口。
/// 把加载器的告警接到 tracing：ABI 不匹配、坏插件、未接的注册槽位不再静默。
struct TracingDiagnostics;

impl rpi_extensions::PluginDiagnostics for TracingDiagnostics {
    fn warn(&self, message: &str) {
        tracing::warn!(target: "pally::extension", "{message}");
    }

    fn unsupported(&self, message: &str) {
        tracing::info!(target: "pally::extension", "{message}");
    }
}

/// 目录里的 cdylib 文件名（不带路径），用于跨目录去重。
fn plugin_files(dir: &std::path::Path) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter(|e| e.path().is_file())
        .filter_map(|e| {
            let path = e.path();
            let ext = path.extension().and_then(|x| x.to_str())?;
            matches!(ext, "dylib" | "so" | "dll")
                .then(|| e.file_name().to_string_lossy().into_owned())
        })
        .collect()
}

/// 扫描并加载插件（cdylib），返回（全局 runner 列表, 插件宿主句柄）。
///
/// `bridge` 非 `None` 时（serve 主路径），loader 会把 bridge 按插件作用域
/// 分发进各插件的 vtable——`PluginToolHandle.runtime_handle` 由此被赋值，
/// delegate_task 的 `__rpi.runtimeHandle` 注入与 ask_user 的邮箱承接才生效；
/// 此时全局 runner **不再对外注册**（调用方改用 [`plugin_runners_for`] 按
/// 任务重建，见 `PluginHostHandle` 注释），返回的第一个元素为空。
/// `bridge` 为 `None` 时（headless 列表 / 未在 tokio 内），行为与旧版一致：
/// 全局 runner 可用，但交互面如实报「需要宿主」。
/// headless 兼容封装：无 bridge 加载，只取全局 runner（`pally plugins` 列表用）。
pub fn load_extension_tools(
    dirs: &[std::path::PathBuf],
    user_dir: Option<&std::path::Path>,
) -> Vec<Arc<dyn ToolRunner>> {
    load_extension_session(dirs, user_dir, None, rpi_extensions::UiDialogMailbox::new()).0
}

pub fn load_extension_session(
    dirs: &[std::path::PathBuf],
    user_dir: Option<&std::path::Path>,
    bridge: Option<Arc<rpi_extensions::ActionBridge>>,
    mailbox: rpi_extensions::UiDialogMailbox,
) -> (Vec<Arc<dyn ToolRunner>>, Option<PluginHostHandle>) {
    use rpi_extensions::{load_session_mixed, PluginToolAdapter};
    use std::collections::HashSet;

    let official: Vec<std::path::PathBuf> = dirs.iter().filter(|d| d.is_dir()).cloned().collect();
    let mut taken: HashSet<String> = HashSet::new();
    for dir in &official {
        for name in plugin_files(dir) {
            taken.insert(name);
        }
    }
    let user_files: Vec<std::path::PathBuf> = user_dir
        .filter(|d| d.is_dir())
        .map(|d| {
            plugin_files(d)
                .into_iter()
                .filter(|n| !taken.contains(n))
                .map(|n| d.join(n))
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    if official.is_empty() && user_files.is_empty() {
        tracing::debug!(
            target: "pally::extension",
            dirs = ?dirs,
            "没有可用的插件目录，跳过扩展加载"
        );
        return (Vec::new(), None);
    }

    let has_bridge = bridge.is_some();
    let diag: Arc<dyn rpi_extensions::PluginDiagnostics> = Arc::new(TracingDiagnostics);
    let session = load_session_mixed(&official, &user_files, diag, bridge);
    let keepalive = session.keepalive();
    let Some(snapshot) = session.snapshot() else {
        return (Vec::new(), None);
    };
    let mut host = PluginHostHandle {
        mailbox,
        tools: Vec::new(),
        keepalive: Arc::clone(&keepalive),
    };
    // 带 bridge 加载时工具句柄已含 runtime_handle（loader 注入），per-task
    // 重建适配器即可保持注入；无 bridge 时句柄为空，行为退化为旧版。
    let mut runners = Vec::new();
    for tool in snapshot.tools().to_vec() {
        let handle = tool.handle();
        host.tools.push(PluginToolDef {
            tool: tool.tool.clone(),
            handle,
        });
        if !has_bridge {
            let adapter = Arc::new(PluginToolAdapter::new(
                tool.tool,
                handle,
                Arc::clone(&keepalive),
            ));
            runners.push(wrap_builtin(adapter));
        }
    }
    let count = if has_bridge {
        host.tools.len()
    } else {
        runners.len()
    };
    if count > 0 {
        let names = if has_bridge {
            host.tools
                .iter()
                .map(|d| d.tool.name.clone())
                .collect::<Vec<_>>()
        } else {
            runners
                .iter()
                .map(|r| r.name().to_string())
                .collect::<Vec<_>>()
        };
        tracing::info!(target: "pally::plugin", count, tools = %names.join(","), "已从插件目录加载扩展工具");
    }
    let handle = has_bridge.then_some(host);
    (runners, handle)
}

use crate::error::{Error, Result};
use crate::model::ModelSpec;

/// Provider 句柄（对 `rpi_ai::Provider` 的擦除封装）。
pub type ModelProvider = Arc<dyn Provider>;

/// 官方模型描述（rpi-ai 口径）。上层模块只允许通过这个别名引用，
/// `rpi_ai` 的名字不出本模块（ADR-0006）。
pub type ModelDescriptor = rpi_ai::Model;

/// 构造一条用户文本消息（供 `session/` 的 transcript 落盘使用）。
pub fn user_text_message(text: &str, timestamp_ms: i64) -> rpi_agent::AgentMessage {
    use rpi_ai::types::{UserContent, UserMessage, UserRole};
    rpi_agent::AgentMessage::User(UserMessage {
        role: UserRole,
        content: UserContent::Text(text.to_string()),
        timestamp: timestamp_ms,
    })
}

/// 我们的工具执行契约：与 rpi 的 `AgentTool` 解耦。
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

/// 把 `ToolRunner` 适配为 `rpi_agent::AgentTool`。
struct ToolBridge {
    inner: Arc<dyn ToolRunner>,
    schema: Tool,
}

#[async_trait]
impl AgentTool for ToolBridge {
    fn schema(&self) -> &Tool {
        &self.schema
    }

    fn label(&self) -> &str {
        self.inner.name()
    }

    async fn execute(
        &self,
        tool_call_id: &str,
        params: Value,
        signal: CancellationToken,
        on_update: Arc<dyn Fn(ToolResultPartial) + Send + Sync>,
    ) -> std::result::Result<AgentToolResult, rpi_agent::AgentError> {
        let cb = Arc::clone(&on_update);
        let progress: Arc<dyn Fn(String) + Send + Sync> = Arc::new(move |line: String| {
            cb(ToolResultPartial {
                content: vec![TextContentOrImage::text(line)],
                ..Default::default()
            });
        });
        match self.inner.run(tool_call_id, params, signal, progress).await {
            Ok(out) => Ok(AgentToolResult {
                content: vec![TextContentOrImage::text(out.text)],
                details: out.details,
                usage: None,
                added_tool_names: Vec::new(),
                terminate: out.terminate,
            }),
            Err(e) => Err(rpi_agent::AgentError::Tool(e.to_string())),
        }
    }
}

/// 把一个工具说明 + runner 包成 rpi 工具。
pub fn build_tool(runner: Arc<dyn ToolRunner>) -> Arc<dyn AgentTool> {
    let schema = Tool {
        name: runner.name().to_string(),
        description: runner.description().to_string(),
        parameters: rpi_ai::Schema::new(runner.schema()),
        constrained_sampling: None,
    };
    Arc::new(ToolBridge {
        inner: runner,
        schema,
    })
}

/// 反向适配：把 `rpi-tools` 的内建工具（已经是 `AgentTool`）包成我方的
/// `ToolRunner`，这样它们也要经过 Policy / 幂等管线（ADR-0006：允许被
/// `rpi` 实现，但 `ToolExecutor` 必须自研）。
pub fn wrap_builtin(inner: Arc<dyn AgentTool>) -> Arc<dyn ToolRunner> {
    Arc::new(BuiltinRunner { inner })
}

struct BuiltinRunner {
    inner: Arc<dyn AgentTool>,
}

#[async_trait]
impl ToolRunner for BuiltinRunner {
    fn name(&self) -> &str {
        &self.inner.schema().name
    }

    fn description(&self) -> &str {
        &self.inner.schema().description
    }

    fn schema(&self) -> Value {
        self.inner.schema().parameters.0.clone()
    }

    async fn run(
        &self,
        call_id: &str,
        params: Value,
        signal: CancellationToken,
        on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let cb = Arc::clone(&on_update);
        let bridge: Arc<dyn Fn(ToolResultPartial) + Send + Sync> =
            Arc::new(move |p: ToolResultPartial| {
                let text = p
                    .content
                    .iter()
                    .filter_map(|c| match c {
                        TextContentOrImage::Text(t) => Some(t.text.clone()),
                        _ => None,
                    })
                    .collect::<Vec<_>>()
                    .join("\n");
                cb(text);
            });
        match self.inner.execute(call_id, params, signal, bridge).await {
            Ok(r) => {
                let text = r
                    .content
                    .iter()
                    .filter_map(|c| match c {
                        TextContentOrImage::Text(t) => Some(t.text.clone()),
                        _ => None,
                    })
                    .collect::<Vec<_>>()
                    .join("\n");
                Ok(ToolOutcome {
                    details: r.details,
                    text,
                    is_error: false,
                    terminate: false,
                })
            }
            Err(e) => Ok(ToolOutcome {
                text: e.to_string(),
                details: Value::Null,
                is_error: true,
                terminate: false,
            }),
        }
    }
}

/// 构造 `rpi-tools` 的内建工具集（read/write/edit/bash/grep/find/ls），
/// 全部包成我方的 `ToolRunner`。
pub fn builtin_toolset(work_dir: &std::path::Path) -> Vec<Arc<dyn ToolRunner>> {
    use rpi_tools::{
        create_bash_tool, create_edit_tool, create_find_tool, create_grep_tool, create_ls_tool,
        create_read_tool, create_write_tool, ExecutionToolContext, OsExecutionEnv,
    };

    let env = Arc::new(OsExecutionEnv::with_cwd(work_dir.to_path_buf()));
    let ctx = ExecutionToolContext::new(
        Arc::clone(&env) as Arc<dyn rpi_tools::ExecutionEnv>,
        Some(Arc::clone(&env) as Arc<dyn rpi_tools::MutatingEnv>),
    );

    vec![
        wrap_builtin(create_read_tool(&ctx, None)),
        wrap_builtin(create_write_tool(&ctx)),
        wrap_builtin(create_edit_tool(&ctx)),
        wrap_builtin(create_bash_tool(&ctx, None)),
        wrap_builtin(create_grep_tool(&ctx, None)),
        wrap_builtin(create_find_tool(&ctx, None)),
        wrap_builtin(create_ls_tool(&ctx, None)),
    ]
}

/// 我方口径的运行事件（UI / 审计只认这个，不认 rpi 的枚举）。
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
    /// 只记数字与模型标识，不落任何提示词/回复正文（NFR-PRIV-1）。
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

/// steering 注入通道的接收端：运行期间来一条文本就喂给 agent
///（在**下一个工具批次结束后**作为 user 消息注入，rpi `Agent::steer` 的语义）。
/// 与排队（Queue）互补：Queue 是本轮结束后串行续跑，Steering 是打断式修正。
pub type SteerRx = tokio::sync::mpsc::UnboundedReceiver<String>;

/// 一次运行的配置。
pub struct RunConfig {
    pub model: ModelSpec,
    pub model_id: rpi_ai::Model,
    pub provider: ModelProvider,
    pub system_prompt: String,
    pub tools: Vec<Arc<dyn ToolRunner>>,
    /// 可选前置对话历史（(role, text)，按时间升序）；非空时作为初始上下文注入。
    pub history: Vec<(String, String)>,
    pub observer: Arc<dyn Fn(LoopEvent) + Send + Sync>,
    pub signal: CancellationToken,
    /// steering 注入通道（None = 不支持打断式注入）。
    pub steer: Option<SteerRx>,
    /// 插件宿主的 execution context（`{"taskId","sessionId","cwd"}`）：包进
    /// `ToolExecutionScope`，delegate_task 的 fail-closed 校验比对它
    /// （与 per-task 适配器注入的 `__rpi.cwd/sessionId` 必须一致）。None = 不包。
    pub exec_context: Option<Value>,
}

/// 把一段文本包成注入用的 user 消息（steering 注入与续跑历史共用）。
pub fn user_message(text: &str) -> rpi_agent::AgentMessage {
    rpi_agent::AgentMessage::User(rpi_ai::types::UserMessage::new(
        text.to_string(),
        chrono::Utc::now().timestamp_millis(),
    ))
}

/// 构造 `StreamFn`：把 provider 的异步流桥接成 rpi 要求的同步返回。
///
/// 注意：这里用 `block_in_place` + 当前 runtime handle，和 rpi 官方
/// `examples/minimal` 的写法一致（`rpi-agent` 的 StreamFn 契约即同步返回）。
pub fn stream_fn_for(provider: ModelProvider) -> StreamFn {
    rpi_agent::stream_fn(move |model, ctx, opts| {
        let p = Arc::clone(&provider);
        let (model, ctx, opts) = (model.clone(), ctx.clone(), opts.clone());
        tokio::task::block_in_place(|| {
            tokio::runtime::Handle::current()
                .block_on(async move { p.stream_simple(&model, &ctx, &opts).await })
        })
    })
}

/// 离线 provider（`faux`）：无需 Key，用于 `pally run --offline` 与本地端到端用例。
pub fn offline_provider(replies: Vec<String>) -> (ModelProvider, rpi_ai::Model) {
    // 注意：`with_text` 是**追加**到同一条回复，不是排入多条回复；
    // 多段文本会被拼在一起，所以这里只取一条。
    // `PALLY_FAUX_TEXT`：脚本化离线回复文本（验证「长回答回填」「```ui 程序块」
    // 这类需要特定长度的场景；与 `PALLY_FAUX_TOOL` 同类，仅测试用）。
    let text = std::env::var("PALLY_FAUX_TEXT")
        .ok()
        .filter(|t| !t.trim().is_empty())
        .unwrap_or_else(|| {
            replies
                .into_iter()
                .next()
                .unwrap_or_else(|| "（离线模式：未配置模型）".to_string())
        });
    let mut script = FauxScript::new();
    // 离线脚本工具调用（终端闭环验证用）：`PALLY_FAUX_TOOL=<工具名>` +
    // 可选 `PALLY_FAUX_TOOL_ARGS=<JSON>`。先发工具调用再给文本——
    // 用于「无网络、纯终端」跑通一次带审批的任务（P0 退出标准第 1 项）。
    // `PALLY_FAUX_STEPS=<N>`：重复 N 次工具调用（压测步数上限 max_steps）。
    if let Ok(name) = std::env::var("PALLY_FAUX_TOOL") {
        if !name.trim().is_empty() {
            let args: serde_json::Value = std::env::var("PALLY_FAUX_TOOL_ARGS")
                .ok()
                .and_then(|raw| serde_json::from_str(&raw).ok())
                .unwrap_or_else(|| serde_json::json!({}));
            let repeats: usize = std::env::var("PALLY_FAUX_STEPS")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(1)
                .clamp(1, 100);
            for _ in 0..repeats {
                script = script.with_tool_call(name.trim().to_string(), args.clone());
            }
        }
    }
    let script = script.with_text(text);
    let provider = FauxProvider::new(script);
    let model = provider.default_model().clone();
    (provider as ModelProvider, model)
}

/// 单轮补全：一次「无工具、单消息」的模型调用，返回 assistant 文本。
///
/// 供任务命名 / 消息分类等**轻量判定**复用——它们只需要一次问答，
/// 不需要完整的 Agent Loop（工具、审批、事件泵）。`rpi_ai` 类型仍只在本模块
/// 出现（ADR-0006）：上层只看见 [`ModelProvider`] / [`ModelDescriptor`]。
pub async fn complete_once(
    provider: &ModelProvider,
    model: &ModelDescriptor,
    system: &str,
    user: &str,
) -> Result<String> {
    let user_msg =
        rpi_ai::types::UserMessage::new(user.to_string(), chrono::Utc::now().timestamp_millis());
    let ctx = rpi_ai::types::Context {
        system_prompt: Some(system.to_string()),
        messages: vec![rpi_ai::types::Message::User(user_msg)],
        tools: Vec::new(),
    };
    let opts = rpi_ai::SimpleStreamOptions::default();
    let stream = provider.stream_simple(model, &ctx, &opts).await;
    // `result()` 丢弃中间事件，直接等终局消息（Done / Error）。
    let msg = stream
        .result()
        .await
        .map_err(|e| Error::agent(format!("补全流读取失败：{e}")))?;
    if let Some(err) = &msg.error_message {
        return Err(Error::agent(format!("补全失败：{err}")));
    }
    let text = rpi_ai::types::Content::text_only(&msg.content, "\n");
    if text.trim().is_empty() {
        return Err(Error::agent("模型未返回任何文本"));
    }
    Ok(text)
}

/// 估算历史 transcript 的上下文 token（rpi-harness compaction 的估算原语：
/// 优先用最后一条带 usage 的 assistant 消息，否则逐条文本估算）。
pub fn estimate_history_tokens(history: &[(String, String)]) -> i64 {
    let now = chrono::Utc::now().timestamp_millis();
    let msgs: Vec<rpi_agent::message::AgentMessage> = history
        .iter()
        .map(|(role, text)| match role.as_str() {
            "assistant" => {
                // 估算占位（api/provider/model 不参与估算，只撑结构）。
                let mut a = rpi_ai::types::AssistantMessage::empty(
                    rpi_ai::types::Api::AnthropicMessages,
                    "pally",
                    "estimate",
                    now,
                );
                a.content.push(rpi_ai::types::Content::text(text));
                rpi_agent::message::AgentMessage::Assistant(Box::new(a))
            }
            _ => rpi_agent::message::AgentMessage::User(rpi_ai::types::UserMessage::new(
                text.clone(),
                now,
            )),
        })
        .collect();
    rpi_harness::compaction::estimate_context_tokens(&msgs).tokens
}

/// 上下文窗口缺省口径：模型的 `context_window` 缺失 / 为 0 时按主流模型下限
/// 取 128k（压缩与上下文点阵都从 [`context_window_of`] 取窗口，不再写死）。
pub const DEFAULT_CONTEXT_WINDOW_TOKENS: i64 = 128_000;

/// 模型的真实上下文窗口（rpi-ai `Model::context_window`）；未知 / 0 时回落
/// [`DEFAULT_CONTEXT_WINDOW_TOKENS`]。
pub fn context_window_of(model: &ModelDescriptor) -> i64 {
    if model.context_window > 0 {
        model.context_window as i64
    } else {
        DEFAULT_CONTEXT_WINDOW_TOKENS
    }
}

/// 续跑前的历史压缩：超过压缩阈值时把较早部分摘要成一段，最近 12 条保留原文。
/// 判定与 token 估算用 rpi-harness compaction 原语；摘要走 [`complete_once`]。
/// 摘要失败 / faux 离线由调用方跳过——**宁可膨胀，不可丢上下文**。
/// shortcut: 只做「首段摘要 + 尾段原文」单级压缩；harness 的 Entry 级
/// Compaction 树（虚拟 retained tail、多次滚动压缩）需要迁移 session 格式，
/// 会话树重构时再上。
pub async fn compact_history_if_needed(
    history: Vec<(String, String)>,
    provider: &ModelProvider,
    model: &ModelDescriptor,
    context_window: i64,
) -> Vec<(String, String)> {
    use rpi_harness::compaction::{should_compact, DEFAULT_COMPACTION_SETTINGS};
    // 太短不值得一次模型调用；assistant 空会话也没意义。
    if history.len() < 20 {
        return history;
    }
    let tokens = estimate_history_tokens(&history);
    if !should_compact(tokens, context_window, &DEFAULT_COMPACTION_SETTINGS) {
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

/// 续跑上下文：把**历史 transcript + 新消息**作为初始对话喂给 agent，
/// 实现同一任务内的多轮（`task.continue`）。历史由调用方从 session JSONL 读出。
pub struct ContinueConfig {
    pub model: ModelSpec,
    pub model_id: ModelDescriptor,
    pub provider: ModelProvider,
    pub system_prompt: String,
    pub tools: Vec<Arc<dyn ToolRunner>>,
    /// 历史对话（(role, text)，按时间升序）。
    pub history: Vec<(String, String)>,
    /// 本轮追加的用户消息。
    pub message: String,
    pub observer: Arc<dyn Fn(LoopEvent) + Send + Sync>,
    pub signal: CancellationToken,
    /// steering 注入通道（None = 不支持打断式注入）。
    pub steer: Option<SteerRx>,
    /// 同 [`RunConfig::exec_context`]（审批续跑路径同样要接插件宿主）。
    pub exec_context: Option<Value>,
}
/// 续跑一次任务：历史 + 新消息一次性入 transcript，复用 [`run`] 的循环骨架
/// （工具经 `build_tool` → 调用方 `Executor`，事件泵 / 取消 / 用量口径一致）。
/// 将 `(role, text)` 历史记录转换为 rpi `AgentMessage` 序列（供 `run` 与 `run_continue` 共用）。
fn history_to_messages(history: &[(String, String)], now: i64) -> Vec<rpi_agent::AgentMessage> {
    // base 角色（user / assistant 文本）之外，工具调用与结果的镜像条目也以
    // 带标签的 user 消息回喂：跨审批边界续跑时，模型的原生 tool_use / tool_result
    // 结构不可复用（transcript 是纯文本镜像），但「调过什么、结果是什么」必须可见，
    // 否则弱模型会原参数重发同一调用。
    let mut messages = Vec::with_capacity(history.len() + 1);
    for (role, text) in history {
        match role.as_str() {
            "user" => messages.push(rpi_agent::AgentMessage::User(
                rpi_ai::types::UserMessage::new(text.clone(), now),
            )),
            "assistant" => messages.push(rpi_agent::AgentMessage::Assistant(std::boxed::Box::new(
                assistant_text_message(text, now),
            ))),
            "toolCall" => messages.push(rpi_agent::AgentMessage::User(
                rpi_ai::types::UserMessage::new(format!("（已调用工具：{text}）"), now),
            )),
            "toolResult" => messages.push(rpi_agent::AgentMessage::User(
                rpi_ai::types::UserMessage::new(format!("（工具执行结果：{text}）"), now),
            )),
            _ => {}
        }
    }
    messages
}

pub async fn run_continue(config: ContinueConfig) -> Result<Vec<(String, String)>> {
    let tools: Vec<Arc<dyn AgentTool>> =
        config.tools.iter().map(|t| build_tool(t.clone())).collect();
    let stream = stream_fn_for(Arc::clone(&config.provider));

    let now = chrono::Utc::now().timestamp_millis();
    let mut initial = history_to_messages(&config.history, now);
    initial.push(rpi_agent::AgentMessage::User(
        rpi_ai::types::UserMessage::new(config.message.clone(), now),
    ));

    let agent = rpi_agent::AgentBuilder::new()
        .model(config.model_id.clone())
        .system_prompt(config.system_prompt.clone())
        .tools(tools)
        .stream_fn(stream)
        .messages(initial)
        .session_id(format!("pally-{}", uuid::Uuid::now_v7()))
        .build()
        .map_err(|e| Error::agent(e.to_string()))?;

    let fut = run_agent(agent, None, config.observer, config.signal, config.steer);
    in_execution_scope(config.exec_context, fut).await
}

/// 用文本构造一条 assistant 历史消息（`run` / `run_continue` 注入历史用）。
fn assistant_text_message(text: &str, timestamp_ms: i64) -> rpi_ai::types::AssistantMessage {
    let mut m = rpi_ai::types::AssistantMessage::empty(
        rpi_ai::types::Api::Other("pally-history".into()),
        "pally",
        "history",
        timestamp_ms,
    );
    m.stop_reason = rpi_ai::types::StopReason::Stop;
    m.content = vec![rpi_ai::types::Content::text(text)];
    m
}

/// 驱动一次完整任务。返回本次运行产生的 transcript（供 session 落盘）。
pub async fn run(config: RunConfig) -> Result<Vec<(String, String)>> {
    let tools: Vec<Arc<dyn AgentTool>> =
        config.tools.iter().map(|t| build_tool(t.clone())).collect();
    let stream = stream_fn_for(Arc::clone(&config.provider));
    let mut builder = AgentBuilder::new()
        .model(config.model_id.clone())
        .system_prompt(config.system_prompt.clone())
        .tools(tools)
        .stream_fn(stream)
        .session_id(format!("pally-{}", uuid::Uuid::now_v7()));
    let prompt_arg = if config.history.is_empty() {
        Some(config.model.prompt)
    } else {
        let now = chrono::Utc::now().timestamp_millis();
        let mut initial = history_to_messages(&config.history, now);
        initial.push(rpi_agent::AgentMessage::User(
            rpi_ai::types::UserMessage::new(config.model.prompt, now),
        ));
        builder = builder.messages(initial);
        None
    };
    let agent = builder.build().map_err(|e| Error::agent(e.to_string()))?;
    let fut = run_agent(
        agent,
        prompt_arg,
        config.observer,
        config.signal,
        config.steer,
    );
    in_execution_scope(config.exec_context, fut).await
}

/// 把 run 未来体包进 `ToolExecutionScope`（插件宿主的 execution context 挂点）。
/// 无 context（headless / 旧路径）时直接透传。
async fn in_execution_scope(
    context: Option<Value>,
    fut: impl std::future::Future<Output = Result<Vec<(String, String)>>>,
) -> Result<Vec<(String, String)>> {
    match context {
        Some(ctx) => {
            let scope =
                Arc::new(rpi_agent::tool_execution_scope::ToolExecutionScope::with_context(ctx));
            scope.run(fut).await
        }
        None => fut.await,
    }
}

/// 共享的循环骨架：事件泵 + transcript 收集 + 取消 + 终局判定。
/// [`run`] 与 [`run_continue`] 都从这里走（口径一致，不留两份）。
async fn run_agent(
    agent: rpi_agent::Agent,
    prompt: Option<String>,
    observer: Arc<dyn Fn(LoopEvent) + Send + Sync>,
    signal: CancellationToken,
    steer: Option<SteerRx>,
) -> Result<Vec<(String, String)>> {
    let mut rx = agent.subscribe();
    // steering 泵：通道来一条就注入 agent（下一轮工具批次后生效）。
    // 收到停止信号后**关通道再排空残留**——关闭之后发送方 send 必失败，
    // 上层据此把消息留在排队队列走 Queue 路径，不会出现「发成功却没人收」。
    // 泵持有 Agent 克隆，必须等它退出才能 drop agent（否则事件通道不关闭）。
    let steer_stop = CancellationToken::new();
    let steer_handle = steer.map(|mut srx| {
        let pump_agent = agent.clone();
        let stop = steer_stop.clone();
        tokio::spawn(async move {
            loop {
                tokio::select! {
                    _ = stop.cancelled() => break,
                    m = srx.recv() => match m {
                        Some(text) => pump_agent.steer(user_message(&text)),
                        None => break,
                    },
                }
            }
            srx.close();
            while let Ok(text) = srx.try_recv() {
                pump_agent.steer(user_message(&text));
            }
        })
    });
    // transcript：本次运行产出的 (role, text)，由调用方写进 session JSONL。
    let transcript: Arc<std::sync::Mutex<Vec<(String, String)>>> =
        Arc::new(std::sync::Mutex::new(Vec::new()));
    let last_error: Arc<std::sync::Mutex<Option<String>>> = Arc::new(std::sync::Mutex::new(None));
    let sink = Arc::clone(&transcript);
    let err_sink = Arc::clone(&last_error);
    let down = Arc::clone(&observer);
    // 送到调用方的观察者：先顺便记一份 transcript。
    let wrapped: Arc<dyn Fn(LoopEvent) + Send + Sync> = Arc::new(move |ev: LoopEvent| {
        match &ev {
            LoopEvent::Message { role, text } => {
                if let Ok(mut t) = sink.lock() {
                    t.push((role.clone(), text.clone()));
                }
            }
            // 工具调用镜像：跨审批边界的续跑会重建历史，若不落盘，模型看
            // 不到自己调用过什么（只余几条「审批已通过」叙事），弱模型会
            // 原参数重发同一调用 → 再次撞闸门 → 批准风暴（2026-11-12 实证）。
            // 结果本就随 toolResult 消息 / 审批回灌落盘，这里只记调用本身。
            LoopEvent::ToolStarted { tool, args, .. } => {
                if let Ok(mut t) = sink.lock() {
                    let params = crate::util::truncate(&args.to_string(), 300);
                    t.push(("toolCall".into(), format!("{tool} {params}")));
                }
            }
            LoopEvent::Failed { error } => {
                if let Ok(mut e) = err_sink.lock() {
                    *e = Some(error.clone());
                }
            }
            _ => {}
        }
        down(ev)
    });
    // 事件泵：把 rpi 事件翻译成 LoopEvent。
    let pump = {
        let observer = Arc::clone(&wrapped);
        tokio::spawn(async move {
            let f = Forwarder::new();
            loop {
                match rx.recv().await {
                    Ok(ev) => forward(ev, &observer, &f),
                    Err(tokio::sync::broadcast::error::RecvError::Lagged(n)) => {
                        observer(LoopEvent::Note {
                            text: format!("事件泵积压 {n} 条，本次 transcript 可能不完整"),
                        });
                    }
                    Err(_) => break,
                }
            }
        })
    };
    let mut abort = tokio::select! {
        out = async {
            match prompt {
                Some(text) => agent.prompt(text).await,
                // 续跑：历史 + 新消息已作为初始 transcript 注入，
                // 从最后一条 user 消息继续（不能再 prompt 一遍，否则重复）。
                None => agent.continue_run().await,
            }
        } => {
            match out {
                Ok(()) => None,
                Err(e) => Some(format!("{e}")),
            }
        }
        _ = signal.cancelled() => {
            agent.abort();
            Some("已取消".to_string())
        }
    };
    // 收尾（steering 防丢）：停泵并等它排空残留；正常结束（非取消）时，
    // agent 里还有没消费的 steering 就续跑消化完——避免晋升成功却撞上收尾、
    // 消息被吞。
    steer_stop.cancel();
    if let Some(handle) = steer_handle {
        let _ = handle.await;
    }
    if abort.is_none() {
        while agent.has_queued_messages() {
            tokio::select! {
                biased;
                _ = signal.cancelled() => {
                    agent.abort();
                    abort = Some("已取消".to_string());
                    break;
                }
                out = agent.continue_run() => {
                    if out.is_err() {
                        break;
                    }
                }
            }
        }
    }
    // 冲刷尾部事件：channel 在 agent drop 后关闭，pump 收完存量即退出
    // （确定性，不靠固定超时截断 transcript）。
    drop(agent);
    let _ = pump.await;
    let transcript_out = transcript.lock().map(|t| t.clone()).unwrap_or_default();
    let err = abort.or_else(|| last_error.lock().ok().and_then(|e| e.clone()));
    match err {
        Some(e) => {
            (wrapped)(LoopEvent::Failed { error: e.clone() });
            Err(Error::agent(e))
        }
        None => {
            if transcript_out.is_empty() {
                let err_msg = "模型未返回任何响应".to_string();
                (wrapped)(LoopEvent::Failed {
                    error: err_msg.clone(),
                });
                Err(Error::agent(err_msg))
            } else {
                (wrapped)(LoopEvent::Finished {
                    turns: transcript_out.len(),
                });
                Ok(transcript_out)
            }
        }
    }
}

/// 把 rpi 的事件翻译成 `LoopEvent`。
///
/// 关键点：`MessageUpdate` 携带的是**完整 partial 快照**（不是增量），
/// 所以这里按 Text 块维护「已发出多少」，只把后缀作为 `Delta` 发出去，
/// 否则上层会把整段话重复打印 N 次。
///
/// 性能：按块比较，每次更新只碰**最后一块**（流式只往尾部追加），
/// 不再把整条消息重新 join 成大字符串——长回复下的成本从
/// O(总长)/chunk 降到 O(当前块长)/chunk。
struct Forwarder {
    /// 与消息 content 的 Text 块一一对应的已发射基线。
    emitted: std::sync::Mutex<Vec<String>>,
}

impl Forwarder {
    fn new() -> Self {
        Self {
            emitted: std::sync::Mutex::new(Vec::new()),
        }
    }
}

fn forward(ev: AgentEvent, observer: &Arc<dyn Fn(LoopEvent) + Send + Sync>, f: &Forwarder) {
    match ev {
        AgentEvent::MessageUpdate { message, .. } => {
            let blocks: Vec<&str> = message
                .content
                .iter()
                .filter_map(|c| match c {
                    rpi_ai::types::Content::Text(t) => Some(t.text.as_str()),
                    _ => None,
                })
                .collect();
            let mut prev = match f.emitted.lock() {
                Ok(g) => g,
                Err(_) => return,
            };
            // 快照被重写（重试/截断/块数减少）：重置基线，整段重发。
            if blocks.len() < prev.len() {
                *prev = blocks.iter().map(|s| s.to_string()).collect();
                let full = blocks.concat();
                if !full.is_empty() {
                    drop(prev);
                    observer(LoopEvent::Delta { text: full });
                }
                return;
            }
            let mut full_resend = false;
            let mut deltas: Vec<String> = Vec::new();
            for (i, block) in blocks.iter().enumerate() {
                let baseline = prev.get_mut(i);
                match baseline {
                    // 新出现的块：整块发出。
                    None => {
                        deltas.push((*block).to_string());
                        if i == prev.len() {
                            prev.push((*block).to_string());
                        } else {
                            // 块序错乱（前块缺失）：退回整段重发路径。
                            full_resend = true;
                            break;
                        }
                    }
                    Some(base) => {
                        if block.len() >= base.len() && block.starts_with(base.as_str()) {
                            let delta = &block[base.len()..];
                            if !delta.is_empty() {
                                deltas.push(delta.to_string());
                                *base = (*block).to_string();
                            }
                        } else {
                            // 已发射块被改写：退回整段重发路径。
                            full_resend = true;
                            break;
                        }
                    }
                }
            }
            if full_resend {
                *prev = blocks.iter().map(|s| s.to_string()).collect();
                let full = blocks.concat();
                drop(prev);
                if !full.is_empty() {
                    observer(LoopEvent::Delta { text: full });
                }
                return;
            }
            drop(prev);
            for delta in deltas {
                observer(LoopEvent::Delta { text: delta });
            }
        }
        AgentEvent::MessageEnd { message } => {
            if let Ok(mut prev) = f.emitted.lock() {
                prev.clear();
            }
            if let Some(am) = message.as_assistant() {
                if let Some(err) = &am.error_message {
                    if !err.is_empty() {
                        observer(LoopEvent::Failed { error: err.clone() });
                        return;
                    }
                }
            }
            if let Some(am) = message.as_assistant() {
                let u = &am.usage;
                if u.total_tokens > 0 {
                    observer(LoopEvent::Usage {
                        provider: am.provider.to_string(),
                        model: am.model.clone(),
                        input: u.input,
                        output: u.output,
                        cache_read: u.cache_read,
                        cache_write: u.cache_write,
                        total: u.total_tokens,
                        cost_usd: u.cost.total,
                    });
                }
            }
            let (role, text) = flatten_message(&message);
            observer(LoopEvent::Message { role, text });
        }
        AgentEvent::ToolExecutionStart {
            tool_call_id,
            tool_name,
            args,
        } => observer(LoopEvent::ToolStarted {
            call_id: tool_call_id,
            tool: tool_name,
            args,
        }),
        AgentEvent::ToolExecutionEnd {
            tool_call_id,
            tool_name,
            result,
            is_error,
        } => {
            // 策略拒绝（`details.denied`）不是「执行失败」而是「未执行」：
            // 统一标记 ok=false 并把原因带进 preview，终端打印可分辨。
            let denied = result
                .details
                .get("denied")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let preview = if denied {
                result
                    .details
                    .get("reason")
                    .and_then(|v| v.as_str())
                    .unwrap_or("策略拒绝")
                    .to_string()
            } else {
                result
                    .details
                    .get("preview")
                    .and_then(|v| v.as_str())
                    .unwrap_or_default()
                    .to_string()
            };
            observer(LoopEvent::ToolFinished {
                call_id: tool_call_id,
                tool: tool_name,
                ok: !is_error && !denied,
                preview,
            })
        }
        _ => {}
    }
}

fn flatten_message(m: &rpi_agent::AgentMessage) -> (String, String) {
    // AgentMessage 是开放枚举：只关心能投影成文本的形态。
    let json = match m.as_assistant() {
        Some(am) => rpi_agent::message::assistant_json(am),
        None => serde_json::to_value(m).unwrap_or(Value::Null),
    };
    let text = json
        .get("content")
        .and_then(|c| c.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|c| c.get("text").and_then(|t| t.as_str()))
                .collect::<Vec<_>>()
                .join("")
        })
        .unwrap_or_default();
    let role = json
        .get("role")
        .and_then(|r| r.as_str())
        .unwrap_or("assistant")
        .to_string();
    (role, text)
}

/// 供 `session/` 使用的 harness 桥（仅暴露所需类型，防止 rpi 泄漏到上层）。
pub mod harness {
    pub use rpi_harness::session::jsonl::storage::JsonlSessionStorage;
    pub use rpi_harness::session::jsonl::types::{HeaderKind, JsonlV4Header};
    pub use rpi_harness::session::memory::{Clock, SystemClock};
    pub use rpi_harness::session::session::{DefaultIdGenerator, Session};
    pub use rpi_harness::session::sqlite::SqliteSessionRepo;
    pub use rpi_harness::session::types::{
        EntryOrder, EntryQuery, IdGenerator, SessionCreateOptions, SessionRepo, SessionStorage,
    };
}

/// 供 `session/` 使用的执行环境桥（harness 的 JSONL 后端需要 FileSystem 抽象）。
pub mod env {
    pub use rpi_tools::env::{FileContent, FileSystem};
    pub use rpi_tools::os_env::OsExecutionEnv;
}

/// 进程级共享 HTTP 客户端（连接池复用）。
///
/// 过去 `provider_from_spec` 每次调用新建 `reqwest::Client`，连接池与
/// keep-alive 全部作废；provider 解析发生在每个任务开始，这里共享一份。
fn shared_http() -> &'static reqwest::Client {
    static CLIENT: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(600))
            .build()
            .unwrap_or_default()
    })
}

/// 官方 provider 目录里的窗口（目前只有 Anthropic 内置目录；查不到不猜）。
fn catalog_context_window(provider_name: &str, model_id: &str) -> Option<u64> {
    match provider_name {
        "anthropic" => rpi_ai::providers::anthropic::models::get_model(model_id)
            .map(|m| m.context_window)
            .filter(|w| *w > 0),
        _ => None,
    }
}

/// 按 provider 名构造真实 provider（需要 API Key）。
///
/// **只允许本模块**接触 `rpi_ai::providers::*` 的具体实现（ADR-0006 隔离要求）。
pub fn provider_from_spec(
    provider_name: &str,
    model_id: &str,
    api_key: String,
    spec: &crate::model::ModelSpec,
) -> Result<ModelProvider> {
    let http = shared_http().clone();

    // wire 协议 + 端点：模型配置导入可带自定义 base_url（P0.13）；缺省用官方端点。
    let (api, default_base) = match provider_name {
        "anthropic" => (rpi_ai::Api::AnthropicMessages, "https://api.anthropic.com"),
        "openai" | "openai-compatible" => {
            (rpi_ai::Api::OpenaiCompletions, "https://api.openai.com/v1")
        }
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
    let mut model = spec.apply(rpi_ai::Model::new(
        model_id.to_string(),
        model_id.to_string(),
        api,
        provider_name.to_string(),
        base,
    ));
    // 导入来源没带窗口时，官方目录里能查到的模型仍用真实窗口（不写死 128K）。
    if spec.context_window.is_none() {
        if let Some(w) = catalog_context_window(provider_name, model_id) {
            model.context_window = w;
        }
    }

    let provider: ModelProvider = match provider_name {
        "anthropic" => Arc::new(
            rpi_ai::providers::anthropic::AnthropicProvider::with_models(
                Some(api_key),
                http,
                vec![model],
            ),
        ),
        // 官方 openai 档允许从环境补 Key；自定义端点（BYOK 口径）显式不继承
        // OPENAI_API_KEY，避免本机环境变量悄悄顶掉导入的密钥。
        "openai" if spec.base_url.is_none() => Arc::new(
            rpi_ai::providers::openai_completions::OpenAiCompletionsProvider::with_models(
                "openai",
                Some(api_key),
                http,
                vec![model],
            ),
        ),
        _ => Arc::new(
            rpi_ai::providers::openai_completions::OpenAiCompletionsProvider::with_models_without_env_api_key(
                provider_name,
                Some(api_key),
                http,
                vec![model],
            ),
        ),
    };
    Ok(provider)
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
        let model = provider
            .models()
            .iter()
            .find(|m| m.id == "big-model")
            .expect("model");
        assert_eq!(model.context_window, 1_000_000);
    }

    #[tokio::test]
    async fn short_or_small_history_is_returned_untouched() {
        let faux = FauxProvider::new(FauxScript::new());
        let model = faux.default_model().clone();
        let provider: ModelProvider = faux;
        // <20 条直接原样返回（不调模型）。
        let h = filler(10);
        let out = compact_history_if_needed(h.clone(), &provider, &model, 128_000).await;
        assert_eq!(out.len(), h.len());
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn run_supports_initial_history_via_continue_run() {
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
        })
        .await
        .expect("run with history");
        assert!(transcript
            .iter()
            .any(|(role, text)| role == "assistant" && text.contains("已收到上下文")));
    }
}
