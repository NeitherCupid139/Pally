//! 插件 API（ADR-0014）：开源核心与闭源扩展之间**唯一**的接缝。
//!
//! 边界放在 Rust crate 层、编译期静态链接：
//! - 开源仓库 = `pally` 库 + 零收费代码的默认二进制（`main.rs` 传空插件表）；
//! - 私有仓库 = 若干插件 crate（计费 / 配额 / Managed …）+ 一个薄 `main.rs`
//!   （`pally::cli::main(vec![Box::new(Billing), …])`）编出商业发行版。
//!
//! 两边各自演进，只靠本模块的 [`API_VERSION`] 对齐——不兼容才升。
//!
//! 组件模型借用 arXiv 2608.25512（Cordis）的口径：一个插件 = **声明**（要什么
//! [`Requirement`]、提供什么 [`Manifest::provides`]）+ **挂点登记**。声明在装载时
//! 就能审阅（`pally plugins`），挂点回调只拿到声明过的能力（[`PluginCtx`]）；
//! 同一个 provides key 只许一个插件提供（单一来源）。编译进同一二进制的插件与核心
//! 同信任域，所以这套声明是**纪律与可审阅性**，不是沙箱——真要跑不可信代码得有
//! 进程 / 运行时边界（该 paper §6.3），那是另一份 ADR 的事。
//!
//! **安全不变量**（`PERMISSIONS.md` §插件）：接缝只开「确定性、可审计、只能收紧」的挂点：
//! - [`Admission`] 只能**拒**（配额 / 订阅档位 / FUP），不能放行任何被策略或审批
//!   挡住的东西——风险等级与审批仍由核心独断（铁律 4）；每次拒绝落审计事件。
//! - [`ToolProvider`] 注册的工具与内建 / MCP 工具同路：进 `Registry` → 经
//!   `Executor` 的策略前置 / 幂等 / 审计；声明的风险只能**抬高**下限，不能压低。
//! - 没有任何挂点能授予能力（grant）、批准审批、改写策略、读密钥明文。
//!
//! 注册是**显式**的：进程启动时 [`install`] 一次，不做链接期自动收集、不做热插拔；
//! `[plugins] disabled` 能在不重编的情况下关掉某个插件。

use std::sync::{Arc, OnceLock};

use async_trait::async_trait;

use crate::error::{Error, Result};

pub use crate::config::Config;
pub use crate::engine::{ToolOutcome, ToolRunner};
pub use crate::policy::Risk;
pub use crate::proactive::{NormalizedEvent, Source};
pub use crate::runtime::task::Task;
pub use crate::runtime::Runtime;
pub use crate::store::UsageSummary;

/// 插件写 IPC 端点时用的类型：与核心端点**同一套**状态、鉴权提取器与响应包裹。
pub mod api {
    pub use crate::api::server::{
        api_ok, err_json, ApiErr, ApiResult, ApiState, Authed, NativeOnly, Synced,
    };
}

/// 插件 API 版本。插件的 [`Plugin::api_version`] 必须与之相等，否则拒绝启动——
/// 宁可启动失败，也不要让旧插件在新核心上静默跑偏。
pub const API_VERSION: u32 = 1;

// ---------------------------------------------------------------------------
// 声明
// ---------------------------------------------------------------------------

/// 插件向核心**要**的东西（coeffect）。装载时审阅；回调里只拿得到声明过的。
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Requirement {
    /// 只读访问本地存储（任务计数 / 用量汇总 / 单任务查询）。给的是 [`StoreReader`]，
    /// 不是 `Store`——插件不写库。
    StoreRead,
    /// 拿到 `Arc<Runtime>`（IPC 端点与生命周期挂点需要）。这是最大的一份授权，
    /// 声明了就等于告诉审阅者「这个插件能做核心能做的大部分事」。
    Runtime,
}

/// 插件的声明：要什么、提供什么。
#[derive(Debug, Clone, Default, serde::Serialize)]
pub struct Manifest {
    pub requires: Vec<Requirement>,
    /// 提供的能力 key（如 `billing` / `quota`）。**单一来源**：两个插件提供同一个
    /// key，`install` 直接失败，不做静默择一。
    pub provides: Vec<String>,
}

/// 一个插件：自报身份与声明，再把自己的挂点登记进 [`Hooks`]。
pub trait Plugin: Send + Sync + 'static {
    /// 唯一标识：`[a-z0-9_-]+`，也是 `pally x <id>` 与 `/v1/x/<id>/…` 的命名空间。
    fn id(&self) -> &str;
    /// 插件自己的版本（展示用，不参与兼容判定）。
    fn version(&self) -> &str;
    /// 插件编译时对应的核心插件 API 版本。
    fn api_version(&self) -> u32 {
        API_VERSION
    }
    /// 声明。缺省什么都不要、什么都不提供。
    fn manifest(&self) -> Manifest {
        Manifest::default()
    }
    /// 登记挂点。只在 [`install`] 时调用一次。
    fn register(&self, hooks: &mut Hooks);
}

// ---------------------------------------------------------------------------
// 能力：回调里能拿到的东西
// ---------------------------------------------------------------------------

/// 存储的只读视图：挑出来的几个查询，没有写方法。
#[derive(Clone)]
pub struct StoreReader {
    store: crate::store::Store,
}

impl StoreReader {
    /// `since_ms` 之后创建的任务数（配额按窗口计数用）。
    pub fn count_tasks_since(&self, since_ms: i64) -> Result<u64> {
        self.store.count_tasks_since(since_ms)
    }
    /// `since_ms` 之后的用量汇总（按 provider/model 分组）。
    pub fn usage_summary(&self, since_ms: i64) -> Result<Vec<UsageSummary>> {
        self.store.usage_summary(since_ms)
    }
    pub fn get_task(&self, id: &str) -> Result<Option<Task>> {
        self.store.get_task(id)
    }
}

/// 一个插件在回调里的上下文：按它的声明装好能力，没声明的拿不到。
pub struct PluginCtx {
    id: String,
    data_dir: std::path::PathBuf,
    store: Option<StoreReader>,
}

impl PluginCtx {
    pub fn plugin_id(&self) -> &str {
        &self.id
    }
    /// 数据目录（`~/.pally`）。插件自己的状态放 `data_dir/plugins/<id>/`——
    /// 不与核心表混用，`pally port export` 也不会带走它。
    pub fn data_dir(&self) -> &std::path::Path {
        &self.data_dir
    }
    /// 本插件的私有目录（不自动创建）。
    pub fn plugin_dir(&self) -> std::path::PathBuf {
        self.data_dir.join("plugins").join(&self.id)
    }
    /// 需要声明 [`Requirement::StoreRead`]；否则报错而不是静默给空。
    pub fn store(&self) -> Result<&StoreReader> {
        self.store.as_ref().ok_or_else(|| {
            Error::config(format!(
                "插件 {} 未声明 requires StoreRead，不能读存储",
                self.id
            ))
        })
    }
}

// ---------------------------------------------------------------------------
// 挂点
// ---------------------------------------------------------------------------

/// 一次模型调用的用量（`usage_records` 已落库之后再喂给插件；只有数字，没有正文）。
#[derive(Debug, Clone, serde::Serialize)]
pub struct UsageEvent {
    pub task_id: String,
    pub provider: String,
    pub model: String,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub cache_read_tokens: i64,
    pub cache_write_tokens: i64,
    pub total_tokens: i64,
    /// 核心按用户配置单价估算的费用；未配置单价时为 0。
    pub cost_usd: f64,
}

/// 用量接收器：计费 / 配额统计的原料。**不得阻塞**——同步回调，在观测器线程里跑。
///
/// 系统边界提醒（paper §6.1）：向云端上报属于「对外发射」，不在可逆范围内——
/// 插件自己要做持久化（`ctx.plugin_dir()`）+ 游标 + 幂等，别在这个回调里直接发网络请求。
pub trait UsageSink: Send + Sync {
    fn on_usage(&self, ev: &UsageEvent, ctx: &PluginCtx);
}

/// 准入检查发生的时点。
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum AdmissionKind {
    /// 任务创建前（还没有 task 行）。
    TaskCreate,
    /// 任务进入 Agent Loop 前（已有 task 行，拒绝即转 `failed`）。
    TaskRun,
}

/// 准入请求：只给判定需要的最少信息，不给 prompt 正文。
#[derive(Debug, Clone)]
pub struct AdmissionRequest {
    pub kind: AdmissionKind,
    /// `TaskRun` 时有值。
    pub task_id: Option<String>,
    /// prompt 字符数（配额统计时用）。
    pub prompt_chars: usize,
}

/// 准入结论。只有两种：放行（什么都不改）或拒绝（带机器码 + 人话）。
#[derive(Debug, Clone)]
pub enum AdmissionDecision {
    Admit,
    Deny {
        /// 稳定的机器码，如 `quota_exceeded` / `subscription_required`。
        code: String,
        /// 给用户看的原因（终端与壳原样展示）。
        reason: String,
    },
}

/// 准入检查：配额、订阅档位、公平使用。要读存储先声明 `StoreRead`。
///
/// 核心是 broker：多个插件的检查依次跑，先拒者胜，全部放行才放行。
pub trait Admission: Send + Sync {
    fn check(&self, req: &AdmissionRequest, ctx: &PluginCtx) -> AdmissionDecision;
}

/// 被某插件拒绝（给调用方与审计的事实记录）。
#[derive(Debug, Clone, serde::Serialize)]
pub struct Denial {
    pub plugin: String,
    pub code: String,
    pub reason: String,
}

/// 插件提供的工具。走 `Registry` 与内建工具同路（策略 / 幂等 / 审计一个不少）。
pub struct PluginTool {
    pub runner: Arc<dyn ToolRunner>,
    /// 结果未知后能否自动重放（G-3）；拿不准写 `false`。
    pub retryable: bool,
    /// 声明的风险下限：只能抬高（与按工具名推导的下限取 `max`），不能压低。
    pub risk_floor: Risk,
}

pub trait ToolProvider: Send + Sync {
    fn tools(&self) -> Vec<PluginTool>;
}

/// 主动服务的事件来源（与内建 Reminders / Calendar / Mail 同一条流水线：
/// 去重 → 策略分级 → 只产出建议不执行）。
pub trait SourceProvider: Send + Sync {
    fn sources(&self) -> Vec<Box<dyn Source>>;
}

/// IPC 端点扩展：挂在 `/v1/x/<plugin_id>/…`，与核心端点共用状态与鉴权。
/// 需要声明 [`Requirement::Runtime`]（handler 经 `ApiState` 拿得到运行时）。
///
/// 返回的 `Router` **不要** `with_state`——核心统一注入。handler 里用
/// [`api::Authed`] / [`api::NativeOnly`] 做鉴权、[`api::api_ok`] 包响应。
/// 契约 v1 不动：插件端点不进 `pally contract` 骨架，由插件自带契约。
pub trait ApiExtension: Send + Sync {
    fn routes(&self) -> axum::Router<Arc<api::ApiState>>;
}

/// 子命令扩展：`pally x <plugin_id> <args…>`。拿到的是 `Config`；要开运行时自理。
#[async_trait]
pub trait CliExtension: Send + Sync {
    /// 插件自己的 clap 命令树（名字会被核心覆盖为插件 id）。
    fn command(&self) -> clap::Command;
    async fn run(&self, cfg: Config, matches: clap::ArgMatches) -> Result<()>;
}

/// 生命周期：`pally serve` 起好运行时之后、开始监听之前调用。
/// 需要声明 [`Requirement::Runtime`]。
#[async_trait]
pub trait Lifecycle: Send + Sync {
    async fn on_serve_start(&self, rt: Arc<Runtime>) -> Result<()>;
}

/// 功能开关：告诉壳 / UI「哪些入口该显示」。**只影响展示**，不参与任何判定。
#[derive(Debug, Clone, serde::Serialize)]
pub struct Feature {
    pub id: String,
    pub label: String,
    pub enabled: bool,
}

// ---------------------------------------------------------------------------
// 登记表
// ---------------------------------------------------------------------------

/// 一个插件登记挂点的入口。每个挂点都记着 owner，审计与 `pally plugins` 用。
#[derive(Default)]
pub struct Hooks {
    owner: String,
    usage_sinks: Vec<(String, Arc<dyn UsageSink>)>,
    admissions: Vec<(String, Arc<dyn Admission>)>,
    tool_providers: Vec<(String, Arc<dyn ToolProvider>)>,
    source_providers: Vec<(String, Arc<dyn SourceProvider>)>,
    api_extensions: Vec<(String, Arc<dyn ApiExtension>)>,
    cli_extensions: Vec<(String, Arc<dyn CliExtension>)>,
    lifecycles: Vec<(String, Arc<dyn Lifecycle>)>,
    features: Vec<(String, Feature)>,
}

impl Hooks {
    pub fn usage_sink(&mut self, s: Arc<dyn UsageSink>) {
        self.usage_sinks.push((self.owner.clone(), s));
    }
    pub fn admission(&mut self, a: Arc<dyn Admission>) {
        self.admissions.push((self.owner.clone(), a));
    }
    pub fn tool_provider(&mut self, p: Arc<dyn ToolProvider>) {
        self.tool_providers.push((self.owner.clone(), p));
    }
    pub fn source_provider(&mut self, p: Arc<dyn SourceProvider>) {
        self.source_providers.push((self.owner.clone(), p));
    }
    pub fn api_extension(&mut self, e: Arc<dyn ApiExtension>) {
        self.api_extensions.push((self.owner.clone(), e));
    }
    /// 每个插件最多一个子命令树（命名空间就是插件 id）。
    pub fn cli_extension(&mut self, c: Arc<dyn CliExtension>) {
        self.cli_extensions.push((self.owner.clone(), c));
    }
    pub fn lifecycle(&mut self, l: Arc<dyn Lifecycle>) {
        self.lifecycles.push((self.owner.clone(), l));
    }
    pub fn feature(&mut self, f: Feature) {
        self.features.push((self.owner.clone(), f));
    }

    fn kinds(&self) -> Vec<&'static str> {
        let mut k = Vec::new();
        if !self.usage_sinks.is_empty() {
            k.push("usage");
        }
        if !self.admissions.is_empty() {
            k.push("admission");
        }
        if !self.tool_providers.is_empty() {
            k.push("tools");
        }
        if !self.source_providers.is_empty() {
            k.push("sources");
        }
        if !self.api_extensions.is_empty() {
            k.push("api");
        }
        if !self.cli_extensions.is_empty() {
            k.push("cli");
        }
        if !self.lifecycles.is_empty() {
            k.push("lifecycle");
        }
        if !self.features.is_empty() {
            k.push("features");
        }
        k
    }

    fn absorb(&mut self, mut other: Hooks) {
        self.usage_sinks.append(&mut other.usage_sinks);
        self.admissions.append(&mut other.admissions);
        self.tool_providers.append(&mut other.tool_providers);
        self.source_providers.append(&mut other.source_providers);
        self.api_extensions.append(&mut other.api_extensions);
        self.cli_extensions.append(&mut other.cli_extensions);
        self.lifecycles.append(&mut other.lifecycles);
        self.features.append(&mut other.features);
    }
}

/// 已装插件的描述（`pally plugins` 展示）。
#[derive(Debug, Clone, serde::Serialize)]
pub struct PluginInfo {
    pub id: String,
    pub version: String,
    pub requires: Vec<Requirement>,
    pub provides: Vec<String>,
    pub hooks: Vec<&'static str>,
    pub disabled: bool,
}

/// 进程内全部插件的挂点集合。核心各处只认它，不认单个插件。
/// 整体可丢弃：核心不留任何插件写入的全局状态，以后要做运行时装卸只需换掉它。
#[derive(Default)]
pub struct PluginSet {
    infos: Vec<PluginInfo>,
    hooks: Hooks,
    /// 每个插件的能力配方（按声明记下要不要 Store 等）。
    ctxs: Vec<(String, PluginCtxSpec)>,
}

/// 能力上下文的「配方」：真正的 [`PluginCtx`] 在有 `Store` 的调用点现做
/// （`Store` 在 `Runtime::open` 之后才有）。
#[derive(Clone, Copy)]
struct PluginCtxSpec {
    store_read: bool,
}

impl PluginSet {
    /// 校验并登记：API 版本必须相等、id 合法且唯一、provides 单一来源、
    /// api / lifecycle 挂点必须声明 `Runtime`。任一不满足即整体失败。
    /// `disabled` 里的插件只记档不登记挂点。
    pub fn build(plugins: Vec<Box<dyn Plugin>>, disabled: &[String]) -> Result<Self> {
        let mut set = PluginSet::default();
        let mut provided: Vec<(String, String)> = Vec::new(); // (key, plugin)
        for p in plugins {
            let id = p.id().to_string();
            if id.is_empty()
                || !id
                    .chars()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_' || c == '-')
            {
                return Err(Error::config(format!(
                    "插件 id 不合法：{id:?}（只允许 a-z 0-9 _ -）"
                )));
            }
            if set.infos.iter().any(|i| i.id == id) {
                return Err(Error::config(format!("插件 id 重复：{id}")));
            }
            if p.api_version() != API_VERSION {
                return Err(Error::config(format!(
                    "插件 {id} 的 API 版本 {} 与核心 {API_VERSION} 不一致：请用匹配的 pally 版本重新编译",
                    p.api_version()
                )));
            }
            let manifest = p.manifest();
            if disabled.iter().any(|d| d == &id) {
                set.infos.push(PluginInfo {
                    id,
                    version: p.version().to_string(),
                    requires: manifest.requires,
                    provides: manifest.provides,
                    hooks: Vec::new(),
                    disabled: true,
                });
                continue;
            }
            for key in &manifest.provides {
                if let Some((_, other)) = provided.iter().find(|(k, _)| k == key) {
                    return Err(Error::config(format!(
                        "插件 {id} 与 {other} 都声明提供「{key}」：一个能力只许一个来源（ADR-0014）"
                    )));
                }
                provided.push((key.clone(), id.clone()));
            }
            let mut hooks = Hooks {
                owner: id.clone(),
                ..Hooks::default()
            };
            p.register(&mut hooks);
            let needs_runtime = !hooks.api_extensions.is_empty() || !hooks.lifecycles.is_empty();
            if needs_runtime && !manifest.requires.contains(&Requirement::Runtime) {
                return Err(Error::config(format!(
                    "插件 {id} 登记了 api / lifecycle 挂点但未声明 requires Runtime"
                )));
            }
            set.ctxs.push((
                id.clone(),
                PluginCtxSpec {
                    store_read: manifest.requires.contains(&Requirement::StoreRead),
                },
            ));
            set.infos.push(PluginInfo {
                id,
                version: p.version().to_string(),
                requires: manifest.requires,
                provides: manifest.provides,
                hooks: hooks.kinds(),
                disabled: false,
            });
            set.hooks.absorb(hooks);
        }
        Ok(set)
    }

    pub fn is_empty(&self) -> bool {
        self.infos.is_empty()
    }

    pub fn infos(&self) -> &[PluginInfo] {
        &self.infos
    }

    fn ctx_for(
        &self,
        id: &str,
        store: &crate::store::Store,
        data_dir: &std::path::Path,
    ) -> PluginCtx {
        let spec = self
            .ctxs
            .iter()
            .find(|(o, _)| o == id)
            .map(|(_, s)| *s)
            .unwrap_or(PluginCtxSpec { store_read: false });
        PluginCtx {
            id: id.to_string(),
            data_dir: data_dir.to_path_buf(),
            store: spec.store_read.then(|| StoreReader {
                store: store.clone(),
            }),
        }
    }

    /// 用量事件广播。插件 panic 不得拖垮运行时——逐个 `catch_unwind`。
    pub fn on_usage(
        &self,
        ev: &UsageEvent,
        store: &crate::store::Store,
        data_dir: &std::path::Path,
    ) {
        for (owner, sink) in &self.hooks.usage_sinks {
            let ctx = self.ctx_for(owner, store, data_dir);
            let r =
                std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| sink.on_usage(ev, &ctx)));
            if r.is_err() {
                tracing::error!(target: "pally::plugin", plugin = %owner, "UsageSink panic，已忽略");
            }
        }
    }

    /// 准入 broker：先拒者胜。插件 panic 按「放行 + 告警」处理——插件坏了不能把
    /// 用户锁在门外；但 panic 只在没有任何插件拒绝时才等价于放行。
    pub fn admit(
        &self,
        req: &AdmissionRequest,
        store: &crate::store::Store,
        data_dir: &std::path::Path,
    ) -> Option<Denial> {
        for (owner, a) in &self.hooks.admissions {
            let ctx = self.ctx_for(owner, store, data_dir);
            let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| a.check(req, &ctx)));
            match r {
                Ok(AdmissionDecision::Admit) => {}
                Ok(AdmissionDecision::Deny { code, reason }) => {
                    return Some(Denial {
                        plugin: owner.clone(),
                        code,
                        reason,
                    });
                }
                Err(_) => {
                    tracing::error!(target: "pally::plugin", plugin = %owner, "Admission panic，按放行处理");
                }
            }
        }
        None
    }

    pub fn tools(&self) -> Vec<(String, PluginTool)> {
        self.hooks
            .tool_providers
            .iter()
            .flat_map(|(owner, p)| p.tools().into_iter().map(move |t| (owner.clone(), t)))
            .collect()
    }

    pub fn sources(&self) -> Vec<Box<dyn Source>> {
        self.hooks
            .source_providers
            .iter()
            .flat_map(|(_, p)| p.sources())
            .collect()
    }

    /// `(插件 id, 未注入状态的 Router)`，核心挂到 `/v1/x/<id>`。
    pub fn routers(&self) -> Vec<(String, axum::Router<Arc<api::ApiState>>)> {
        self.hooks
            .api_extensions
            .iter()
            .map(|(owner, e)| (owner.clone(), e.routes()))
            .collect()
    }

    pub fn cli(&self, id: &str) -> Option<Arc<dyn CliExtension>> {
        self.hooks
            .cli_extensions
            .iter()
            .find(|(owner, _)| owner == id)
            .map(|(_, c)| Arc::clone(c))
    }

    pub fn cli_ids(&self) -> Vec<String> {
        self.hooks
            .cli_extensions
            .iter()
            .map(|(owner, _)| owner.clone())
            .collect()
    }

    pub async fn on_serve_start(&self, rt: Arc<Runtime>) -> Result<()> {
        for (owner, l) in &self.hooks.lifecycles {
            l.on_serve_start(Arc::clone(&rt))
                .await
                .map_err(|e| Error::config(format!("插件 {owner} 启动失败：{e}")))?;
        }
        Ok(())
    }

    pub fn features(&self) -> Vec<(String, Feature)> {
        self.hooks.features.clone()
    }
}

// ---------------------------------------------------------------------------
// 进程级安装
// ---------------------------------------------------------------------------

static INSTALLED: OnceLock<Arc<PluginSet>> = OnceLock::new();

/// 装插件：进程启动时调用一次（`cli::main` 负责）。重复安装报错。
/// `disabled` 来自 `config.toml` 的 `[plugins] disabled`。
pub fn install(plugins: Vec<Box<dyn Plugin>>, disabled: &[String]) -> Result<Arc<PluginSet>> {
    let set = Arc::new(PluginSet::build(plugins, disabled)?);
    INSTALLED
        .set(Arc::clone(&set))
        .map_err(|_| Error::config("插件已安装过，不能重复安装"))?;
    Ok(set)
}

/// 当前进程的插件集。没装过（库被别的程序直接使用、或测试）就是空集。
pub fn installed() -> Arc<PluginSet> {
    INSTALLED
        .get_or_init(|| Arc::new(PluginSet::default()))
        .clone()
}

/// 订阅权益（ADR-0016）：CLI 只消费权益做配额判定，不调用任何动钱端点。
/// 判定确定性、可审计、只能收紧：无会话不设限，有会话但查不到权益按 Free 收紧。
pub mod entitlement {
    use std::sync::{Mutex, OnceLock};
    use std::time::{Duration, Instant};

    use super::{AdmissionKind, AdmissionRequest, Denial};
    use crate::account::AccountSession;
    use crate::config::Config;
    use crate::error::{Error, Result};
    use crate::store::Store;

    /// 隐藏周 token pool：各档位容量仅在 CLI 内部用于计算周剩余百分比与准入判定，
    /// 永不通过 API 或 UI 向用户暴露池大小与原始耗量（Free 1x / Plus 5x / Pro 20x / Ultra 50x）。
    const FREE_WEEKLY_TOKEN_POOL: u64 = 250_000;
    const PLUS_WEEKLY_TOKEN_POOL: u64 = FREE_WEEKLY_TOKEN_POOL * 5;
    const PRO_WEEKLY_TOKEN_POOL: u64 = FREE_WEEKLY_TOKEN_POOL * 20;
    const ULTRA_WEEKLY_TOKEN_POOL: u64 = FREE_WEEKLY_TOKEN_POOL * 50;
    const WEEK_MS: i64 = 7 * 24 * 60 * 60 * 1000;
    /// Unix epoch（1970-01-01 00:00 UTC，周四）到首个周一（1970-01-05 00:00 UTC）的偏移。
    const EPOCH_TO_MONDAY_MS: i64 = 4 * 24 * 60 * 60 * 1000;
    const CACHE_TTL: Duration = Duration::from_secs(300);
    const HTTP_TIMEOUT: Duration = Duration::from_secs(8);

    #[derive(Debug, Clone, Copy, PartialEq, Eq)]
    pub enum Tier {
        Free,
        Paid,
    }

    /// 账户当前订阅权益与周额度剩余状态（`GET /v1/billing/status`）。
    ///
    /// 隐藏 token pool 的总容量与消耗量不出现在此结构中；调用方只能拿到周额度剩余百分比与重置时间。
    #[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
    pub struct BillingStatus {
        pub authenticated: bool,
        pub plan: String,
        pub status: String,
        /// 本周剩余额度百分比（0–100）；未登录本地离线模式无上限（`None`）。
        pub weekly_remaining_percent: Option<u8>,
        /// 下一次周额度重置时刻（UTC 周一 00:00，epoch ms）。
        pub weekly_resets_at: Option<i64>,
        /// 兼容 v4 契约保留字段（不再作为配额口径）。
        pub daily_tasks_used: u64,
        pub daily_tasks_limit: Option<u64>,
    }

    #[derive(Clone)]
    struct EntitlementSnapshot {
        tier: Tier,
        plan: String,
        status: String,
    }

    fn current_week_bounds(now_ms: i64) -> (i64, i64) {
        let elapsed = (now_ms - EPOCH_TO_MONDAY_MS).rem_euclid(WEEK_MS);
        let start = now_ms - elapsed;
        (start, start + WEEK_MS)
    }

    fn weekly_pool_for(snap: &EntitlementSnapshot) -> u64 {
        if snap.tier == Tier::Free {
            return FREE_WEEKLY_TOKEN_POOL;
        }
        match snap.plan.as_str() {
            "plus" => PLUS_WEEKLY_TOKEN_POOL,
            "pro" => PRO_WEEKLY_TOKEN_POOL,
            "ultra" => ULTRA_WEEKLY_TOKEN_POOL,
            _ => PRO_WEEKLY_TOKEN_POOL,
        }
    }

    fn remaining_percent(used: u64, pool: u64) -> u8 {
        if pool == 0 || used >= pool {
            return 0;
        }
        let remaining = pool - used;
        let pct = ((remaining as f64 / pool as f64) * 100.0).round() as u8;
        pct.clamp(1, 100)
    }

    struct Cached {
        key: String,
        snapshot: EntitlementSnapshot,
        at: Instant,
    }

    static CACHE: OnceLock<Mutex<Option<Cached>>> = OnceLock::new();

    fn cache() -> &'static Mutex<Option<Cached>> {
        CACHE.get_or_init(|| Mutex::new(None))
    }

    fn resolve(session: &AccountSession) -> EntitlementSnapshot {
        let key = format!("{}|{}", session.base, session.email);
        if let Ok(slot) = cache().lock() {
            if let Some(c) = slot.as_ref() {
                if c.key == key && c.at.elapsed() < CACHE_TTL {
                    return c.snapshot.clone();
                }
            }
        }
        let snapshot = fetch(session);
        if let Ok(mut slot) = cache().lock() {
            *slot = Some(Cached {
                key,
                snapshot: snapshot.clone(),
                at: Instant::now(),
            });
        }
        snapshot
    }

    /// 当前会话的档位。`None` = 没有登录会话，权益体系不适用（本地离线路径不设限）。
    pub fn tier() -> Option<Tier> {
        let session = crate::account::stored().ok().flatten()?;
        if session.token.is_empty() || session.base.is_empty() {
            return None;
        }
        Some(resolve(&session).tier)
    }

    /// 查询当前订阅档位、状态与周额度剩余百分比（底层按隐藏 token pool 计算，不返回池容量）。
    pub fn status(store: &Store, refresh: bool) -> BillingStatus {
        let now_ms = crate::util::now_ms();
        let since_day = now_ms - 24 * 60 * 60 * 1000;
        let daily_tasks_used = store.count_tasks_since(since_day).unwrap_or(0);
        let session = crate::account::stored().ok().flatten();
        let Some(session) = session.filter(|s| !s.token.is_empty() && !s.base.is_empty()) else {
            return BillingStatus {
                authenticated: false,
                plan: "free".into(),
                status: "none".into(),
                weekly_remaining_percent: None,
                weekly_resets_at: None,
                daily_tasks_used,
                daily_tasks_limit: None,
            };
        };
        if refresh {
            invalidate_cache();
        }
        let snap = resolve(&session);
        let (week_start, week_reset) = current_week_bounds(now_ms);
        let pool = weekly_pool_for(&snap);
        let used_tokens = store.sum_usage_tokens_since(week_start).unwrap_or(0);
        BillingStatus {
            authenticated: true,
            plan: snap.plan,
            status: snap.status,
            weekly_remaining_percent: Some(remaining_percent(used_tokens, pool)),
            weekly_resets_at: Some(week_reset),
            daily_tasks_used,
            daily_tasks_limit: None,
        }
    }

    /// 打开收银台时清掉缓存：付款完成后下一次任务创建会重新读权益。
    pub fn invalidate_cache() {
        if let Ok(mut slot) = cache().lock() {
            *slot = None;
        }
    }

    fn parse_entitlement_body(body: &serde_json::Value) -> EntitlementSnapshot {
        let status = body["data"]["status"]
            .as_str()
            .filter(|s| !s.is_empty())
            .unwrap_or("none")
            .to_string();
        let plan = body["data"]["plan"]
            .as_str()
            .filter(|s| !s.is_empty())
            .unwrap_or("free")
            .to_ascii_lowercase();
        let active = status == "active";
        let tier = if active && plan != "free" {
            Tier::Paid
        } else {
            Tier::Free
        };
        EntitlementSnapshot { tier, plan, status }
    }

    fn fetch(session: &AccountSession) -> EntitlementSnapshot {
        let offline = || EntitlementSnapshot {
            tier: Tier::Free,
            plan: "free".into(),
            status: "offline".into(),
        };
        // `reqwest::blocking` 不能建在 async 上下文里（会 panic）：整段放普通线程。
        let base = session.base.clone();
        let token = session.token.clone();
        crate::util::off_runtime(move || {
            let client = match reqwest::blocking::Client::builder()
                .timeout(HTTP_TIMEOUT)
                .build()
            {
                Ok(c) => c,
                Err(_) => return offline(),
            };
            let url = format!("{}/api/billing/entitlements", base.trim_end_matches('/'));
            let resp = match client
                .get(&url)
                .header("Authorization", format!("Bearer {token}"))
                .send()
            {
                Ok(r) if r.status().is_success() => r,
                _ => return offline(),
            };
            let body: serde_json::Value = match resp.json() {
                Ok(v) => v,
                Err(_) => return offline(),
            };
            parse_entitlement_body(&body)
        })
    }

    /// 核心内置准入闸门：只拒不放。限额按本地 store 的本周累计 token 对照隐藏 token pool 判定，
    /// 与插件准入同走 `Denial` 审计口径（风险等级与审批不受影响），拒绝文案不暴露池容量。
    pub fn admit(req: &AdmissionRequest, store: &Store) -> Option<Denial> {
        if req.kind != AdmissionKind::TaskCreate {
            return None;
        }
        let session = crate::account::stored().ok().flatten()?;
        if session.token.is_empty() || session.base.is_empty() {
            return None;
        }
        let snap = resolve(&session);
        let (week_start, _) = current_week_bounds(crate::util::now_ms());
        let pool = weekly_pool_for(&snap);
        let used = store.sum_usage_tokens_since(week_start).unwrap_or(u64::MAX);
        if used < pool {
            return None;
        }
        Some(Denial {
            plugin: "entitlement".into(),
            code: "weekly_quota_exceeded".into(),
            reason: "本周额度已用完，等待下周重置或升级套餐后继续".into(),
        })
    }

    /// 取 Dodo 托管收银台的跳转地址：只读 302 Location，不跟随、不代收、不落正文。
    /// `plan` 为 plus / pro / ultra 时由 Worker 选对应收款链接并写入用户身份 metadata。
    pub fn checkout_url(cfg: &Config, plan: &str) -> Result<String> {
        let session =
            crate::account::stored()?.ok_or_else(|| Error::config("请先登录账户后再订阅"))?;
        // 显式配置（dev / prod 路由器注入的 PALLY_ACCOUNT_URL）优先于旧会话里缓存的
        // base：否则从本地开发切回线上后，结账请求仍会打到 localhost。
        let base = cfg
            .account_base()
            .unwrap_or_else(|| session.base.trim_end_matches('/').to_string());
        let mut endpoint = reqwest::Url::parse(&format!(
            "{}/api/billing/checkout",
            base.trim_end_matches('/')
        ))
        .map_err(|e| Error::config(format!("账户服务地址非法：{e}")))?;
        if !plan.is_empty() {
            endpoint.query_pairs_mut().append_pair("plan", plan);
        }
        let token = session.token.clone();
        // `reqwest::blocking` 不能建在 async 上下文里（会 panic）：整段放普通线程。
        crate::util::off_runtime(move || {
            let client = reqwest::blocking::Client::builder()
                .timeout(HTTP_TIMEOUT)
                .redirect(reqwest::redirect::Policy::none())
                .build()
                .map_err(|e| Error::config(format!("HTTP 客户端初始化失败：{e}")))?;
            let resp = client
                .get(endpoint)
                .bearer_auth(&token)
                .send()
                .map_err(|e| Error::config(format!("订阅通道不可达：{e}")))?;
            if resp.status().as_u16() == 401 {
                return Err(Error::config("登录会话已失效，请重新登录"));
            }
            if !matches!(resp.status().as_u16(), 302 | 303) {
                return Err(Error::config("订阅通道未配置或已关闭"));
            }
            let loc = resp
                .headers()
                .get(reqwest::header::LOCATION)
                .and_then(|v| v.to_str().ok())
                .unwrap_or("")
                .to_string();
            let parsed = reqwest::Url::parse(&loc)
                .map_err(|_| Error::config("订阅通道返回了非法跳转地址"))?;
            if parsed.scheme() != "https" {
                return Err(Error::config("订阅地址必须使用 https"));
            }
            Ok(loc)
        })
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn parse_entitlement_response_covers_paid_canceled_and_default() {
            let active_pro = parse_entitlement_body(&serde_json::json!({
                "status": "ok",
                "data": { "plan": "PRO", "status": "active" }
            }));
            assert_eq!(active_pro.tier, Tier::Paid);
            assert_eq!(active_pro.plan, "pro");
            assert_eq!(active_pro.status, "active");

            let canceled = parse_entitlement_body(&serde_json::json!({
                "status": "ok",
                "data": { "plan": "pro", "status": "canceled" }
            }));
            assert_eq!(canceled.tier, Tier::Free);
            assert_eq!(canceled.plan, "pro");
            assert_eq!(canceled.status, "canceled");

            let empty = parse_entitlement_body(&serde_json::json!({ "status": "ok", "data": {} }));
            assert_eq!(empty.tier, Tier::Free);
            assert_eq!(empty.plan, "free");
            assert_eq!(empty.status, "none");
        }

        #[test]
        fn weekly_token_pool_and_remaining_percent_scale_by_plan() {
            let free = EntitlementSnapshot {
                tier: Tier::Free,
                plan: "free".into(),
                status: "none".into(),
            };
            let plus = EntitlementSnapshot {
                tier: Tier::Paid,
                plan: "plus".into(),
                status: "active".into(),
            };
            let pro = EntitlementSnapshot {
                tier: Tier::Paid,
                plan: "pro".into(),
                status: "active".into(),
            };
            assert_eq!(weekly_pool_for(&plus), weekly_pool_for(&free) * 5);
            assert_eq!(weekly_pool_for(&pro), weekly_pool_for(&free) * 20);

            assert_eq!(remaining_percent(0, FREE_WEEKLY_TOKEN_POOL), 100);
            assert_eq!(
                remaining_percent(FREE_WEEKLY_TOKEN_POOL / 4, FREE_WEEKLY_TOKEN_POOL),
                75
            );
            assert_eq!(
                remaining_percent(FREE_WEEKLY_TOKEN_POOL - 1, FREE_WEEKLY_TOKEN_POOL),
                1
            );
            assert_eq!(
                remaining_percent(FREE_WEEKLY_TOKEN_POOL, FREE_WEEKLY_TOKEN_POOL),
                0
            );
            assert_eq!(
                remaining_percent(FREE_WEEKLY_TOKEN_POOL + 999, FREE_WEEKLY_TOKEN_POOL),
                0
            );

            let (start, reset) = current_week_bounds(1_764_200_000_000);
            assert_eq!(reset - start, WEEK_MS);
            assert_eq!((start - EPOCH_TO_MONDAY_MS).rem_euclid(WEEK_MS), 0);
        }
    }
}
