//! 运行时配置。
//!
//! 优先级：命令行参数 > 环境变量 > `~/.pally/config.toml` > 内置默认值。
//! 密钥**永远**不放这里，只走 `secret/`（OS Keychain）。

use std::net::IpAddr;
use std::path::{Path, PathBuf};

use crate::error::{Error, Result};

/// 一份完整的运行时配置。
#[derive(Debug, Clone)]
pub struct Config {
    /// 数据目录（SQLite、session JSONL、日志）。
    pub data_dir: PathBuf,
    /// 工作目录（工具执行根目录，越界即拒）。
    pub work_dir: PathBuf,
    /// 模型默认 provider id（如 `anthropic`、`openai`、`faux`）。
    pub model_provider: String,
    /// 模型 id。
    pub model_id: String,
    /// 自定义端点（模型配置导入写入；空 = provider 官方默认端点）。
    pub model_base_url: String,
    /// 单任务工具调用步数上限（防死循环）。
    pub max_steps: u32,
    /// 单任务墙钟上限（秒）。
    pub task_timeout_secs: u64,
    /// 审批模式（`ask` / `allow_all`；默认 `allow_all`，R3 仍强制确认）。
    /// 只影响 R2 是否逐次确认；R3 始终强确认，越界路径始终拒绝。
    pub approval_mode: String,
    /// 本地 IPC 监听地址；默认只监听 loopback。
    pub bind: String,
    /// 审计/日志是否落正文（默认 false，见 NFR-PRIV-1）。
    pub log_body: bool,
    /// 事件与幂等记录的保留天数（0 = 永久保留；默认 30）。
    pub retention_days: u32,
    /// 主动服务（P1.4/P1.5）配置。默认关——主动行为必须显式开启。
    pub proactive: ProactiveConfig,
    /// Relay 基址（ws(s)://…，P1.2 数据面）。空 = 不出站。
    /// 命令行 `--relay` 与环境变量 `PALLY_RELAY_URL` 优先于本项。
    pub relay: Option<String>,
    /// 账户服务基址（Better Auth，`https://…`）。空 = 未启用登录；
    /// 环境变量 `PALLY_ACCOUNT_URL` 与 `config.toml` 的 `[account] base_url` 都可设。
    pub account: AccountConfig,
    /// 第三方邮箱连接器的 OAuth 客户端配置（`[connectors.oauth.<provider>]`）。
    /// client id 是公开值；令牌仍只进 Keychain。
    pub connectors: ConnectorsConfig,
    /// 插件开关（ADR-0014）：编排者不重编也能关掉某个编译进来的插件。
    pub plugins: PluginsConfig,
    /// 前台 Chat Agent（双 Agent 主 Bot，ADR-0033）。
    pub chat: ChatConfig,
    /// octet 原生委派（ADR-0047）：子代理协作工具（spawn_agent 等）。
    pub delegation: DelegationConfig,
}

/// `[delegation]` 配置段：octet 原生委派运行时（ADR-0047）。
#[derive(Debug, Clone, serde::Deserialize)]
#[serde(default)]
pub struct DelegationConfig {
    /// 启用后每个 run 暴露六个协作工具；派发类（spawn / followup / send /
    /// interrupt）映射 `agent.delegate`（R2 逐次确认），等待与查看映射
    /// `agent.state`（R1 自动放行留审计）。
    pub enabled: bool,
}

impl Default for DelegationConfig {
    fn default() -> Self {
        Self { enabled: true }
    }
}

/// `[chat]` 配置段：前台 Chat Agent（双 Agent 主 Bot，ADR-0033）。
#[derive(Debug, Clone, serde::Deserialize)]
#[serde(default)]
pub struct ChatConfig {
    /// Chat Agent 绑定的模型 profile id（Key 在 Keychain `model-api-key:<id>`）。
    /// 空 = 跟随请求里助理钉扎的 profile，仍无则回落全局默认——
    /// 想要「前台快、后台强」的分档就在这里指定一个轻量 profile。
    pub model_profile: String,
    /// 后台任务仍在执行时的进度跟进间隔（秒，指数退避 ×2，最多 4 次）。0 = 关闭。
    pub tick_secs: u64,
}

impl Default for ChatConfig {
    fn default() -> Self {
        Self {
            model_profile: String::new(),
            tick_secs: 30,
        }
    }
}

/// `[connectors]` 配置段。
#[derive(Debug, Clone, Default, serde::Deserialize)]
#[serde(default)]
pub struct ConnectorsConfig {
    /// provider id（`gmail` / `outlook`）→ OAuth 客户端。
    pub oauth: std::collections::HashMap<String, crate::connectors::oauth::OAuthClient>,
}

/// `[plugins]` 配置段。
#[derive(Debug, Clone, Default, serde::Deserialize)]
#[serde(default)]
pub struct PluginsConfig {
    /// 按 id 禁用的插件：禁用的插件不登记任何挂点，`pally plugins` 标「已禁用」。
    pub disabled: Vec<String>,
}

/// `[account]` 配置段：登录服务地址。密钥 / token 不放这里（走 Keychain）。
#[derive(Debug, Clone, Default, serde::Deserialize)]
#[serde(default)]
pub struct AccountConfig {
    /// Better Auth 服务的基址，如 `https://auth.example.com`。
    pub base_url: String,
}

/// 主动服务流水线配置（PRD §7.2：免打扰、分级、摘要合并、频率上限）。
#[derive(Debug, Clone, serde::Deserialize)]
#[serde(default)]
pub struct ProactiveConfig {
    /// 总开关。默认关。
    pub enabled: bool,
    /// 轮询 connector 的间隔（秒；默认 300）。
    pub poll_interval_secs: u64,
    /// 免打扰窗口 [start_hour, end_hour)，**UTC 小时**（0-24；跨午夜如
    /// [22, 7]）。窗口内只累积建议不通知；退出窗口后按 source 合并投递。
    /// 本地时区换算例：北京时间 22:00-07:00 → quiet_hours = [14, 23] 见 UTC。
    /// （实现按 UTC 小时除法取整，不引本地时区依赖——配置时自行折算。）
    pub quiet_hours: Option<(u8, u8)>,
    /// 每小时最多通知条数（0 = 不限；默认 5）。
    pub max_notifications_per_hour: u32,
    /// 摘要合并：同 source 的多条建议合并为一条摘要通知（默认 true）。
    pub merge_digest: bool,
    /// Mail Source 白名单发件人（子串匹配，不区分大小写）。默认空 =
    /// mail Source 不启用（邮件噪音大，必须显式白名单才打扰用户）。
    #[serde(default)]
    pub mail_watch: Vec<String>,
    /// 审批 / 提问的系统通知：宿主做快照差分时据此决定弹不弹（默认开）。
    pub notify_approvals: bool,
    /// 任务完成 / 失败 / 中断的系统通知（默认开）。
    pub notify_tasks: bool,
}

impl Default for ProactiveConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            poll_interval_secs: 0,
            quiet_hours: None,
            max_notifications_per_hour: 0,
            merge_digest: false,
            mail_watch: Vec::new(),
            notify_approvals: true,
            notify_tasks: true,
        }
    }
}

/// 设置页「通知」分节写进 `[proactive]` 的四项（业务判定仍在 CLI）。
#[derive(Debug, Clone, Copy)]
pub struct NotificationSettings {
    pub notify_approvals: bool,
    pub notify_tasks: bool,
    pub merge_digest: bool,
    /// UTC 小时窗口；None = 不开免打扰。
    pub quiet_hours: Option<(u8, u8)>,
}

impl From<&ProactiveConfig> for NotificationSettings {
    fn from(p: &ProactiveConfig) -> Self {
        Self {
            notify_approvals: p.notify_approvals,
            notify_tasks: p.notify_tasks,
            merge_digest: p.merge_digest,
            quiet_hours: p.quiet_hours,
        }
    }
}

impl Default for Config {
    fn default() -> Self {
        let home = dirs_home();
        Self {
            data_dir: home.join(".pally"),
            work_dir: std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")),
            model_provider: "anthropic".to_string(),
            model_id: "claude-3-5-sonnet-latest".to_string(),
            model_base_url: String::new(),
            max_steps: 24,
            task_timeout_secs: 900,
            approval_mode: "allow_all".to_string(),
            bind: "127.0.0.1:0".to_string(),
            log_body: false,
            retention_days: 30,
            proactive: ProactiveConfig::default(),
            relay: None,
            account: AccountConfig::default(),
            connectors: ConnectorsConfig::default(),
            plugins: PluginsConfig::default(),
            chat: ChatConfig::default(),
            delegation: DelegationConfig::default(),
        }
    }
}

fn dirs_home() -> PathBuf {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."))
}

/// 把 `<data_dir>/.env` 里**进程环境尚未设置**的键补进环境变量。
///
/// 语法：`KEY=VALUE` / `export KEY=VALUE`，值可用单/双引号包裹，`#` 开头为注释；
/// 非法行忽略。真实环境变量永远优先（不覆盖）。只在启动配置阶段单线程调用，
/// 此时没有其他线程读环境变量，`set_var` 安全。
fn load_env_file(data_dir: &Path) {
    let Ok(text) = std::fs::read_to_string(data_dir.join(".env")) else {
        return;
    };
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        let key = key.trim();
        let key = key.strip_prefix("export ").map(str::trim).unwrap_or(key);
        let valid = !key.is_empty() && key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_');
        if !valid || std::env::var_os(key).is_some() {
            continue;
        }
        let value = value.trim();
        let value = value
            .strip_prefix('"')
            .and_then(|v| v.strip_suffix('"'))
            .or_else(|| value.strip_prefix('\'').and_then(|v| v.strip_suffix('\'')))
            .unwrap_or(value);
        std::env::set_var(key, value);
    }
}

/// 启动早期预热 `<data_dir>/.env`：`--data-dir` > `PALLY_DATA_DIR` > `~/.pally`。
///
/// 必须在 `init_tracing` 之前调用——`PALLY_LOG` 这类只读一次的值才来得及生效。
/// 之后 `Config::load` 会再按最终 data_dir 调一次（幂等：只补缺失键）。
pub fn prime_env(data_dir: Option<PathBuf>) {
    let dir = data_dir
        .or_else(|| std::env::var_os("PALLY_DATA_DIR").map(PathBuf::from))
        .unwrap_or_else(|| dirs_home().join(".pally"));
    load_env_file(&dir);
}

/// 将路径规范化为可安全比较的绝对路径：优先 canonicalize 最长已存在前缀，
/// 其余段做纯词法清理，避免 macOS `/var` ↔ `/private/var` 等符号链接造成误判。
fn normalize_path_for_check(path: &Path) -> PathBuf {
    let abs = if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir()
            .unwrap_or_else(|_| PathBuf::from("/"))
            .join(path)
    };
    let mut cleaned = PathBuf::new();
    for comp in abs.components() {
        match comp {
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                cleaned.pop();
            }
            other => cleaned.push(other.as_os_str()),
        }
    }
    if let Ok(canon) = std::fs::canonicalize(&cleaned) {
        return canon;
    }
    let mut existing = cleaned.as_path();
    let mut suffix: Vec<std::ffi::OsString> = Vec::new();
    while !existing.exists() {
        let Some(name) = existing.file_name() else {
            break;
        };
        suffix.push(name.to_os_string());
        match existing.parent() {
            Some(parent) => existing = parent,
            None => break,
        }
    }
    let mut base = std::fs::canonicalize(existing).unwrap_or_else(|_| existing.to_path_buf());
    for seg in suffix.into_iter().rev() {
        base.push(seg);
    }
    base
}

impl Config {
    /// 默认托管工作区：`<data_dir>/workspace`。
    ///
    /// 当进程当前目录不可用或不安全（例如 macOS `.app` 双击启动时 cwd 为 `/`、
    /// 或位于 `$HOME` / 系统目录 / `<data_dir>` 本身）时回落到此目录，既保证开箱可写，
    /// 又把文件工具沙箱严格隔离在 `pally.db` / `ipc.key` 之外。
    pub fn default_work_dir(data_dir: &Path) -> PathBuf {
        data_dir.join("workspace")
    }

    /// 校验工作目录是否安全：拒绝系统根目录、系统敏感目录、`.ssh`/`.gnupg`、
    /// 以及与 `data_dir` 重合或包含 `data_dir` 的目录（防止助理直接读写 `pally.db` / `ipc.key`）。
    pub fn validate_work_dir(work_dir: &Path, data_dir: &Path) -> Result<()> {
        if let Some(reason) = Self::unsafe_work_dir_reason(work_dir, data_dir) {
            return Err(Error::config(format!(
                "工作目录不安全（{}）：{reason}",
                work_dir.display()
            )));
        }
        Ok(())
    }

    /// 未显式指定工作目录时的回落解析：普通项目目录保持原样，不安全目录自动回落到
    /// `<data_dir>/workspace`。
    fn resolve_default_work_dir(cwd: PathBuf, data_dir: &Path) -> PathBuf {
        if Self::unsafe_work_dir_reason(&cwd, data_dir).is_some() {
            Self::default_work_dir(data_dir)
        } else {
            cwd
        }
    }

    fn unsafe_work_dir_reason(work_dir: &Path, data_dir: &Path) -> Option<&'static str> {
        let norm_work = normalize_path_for_check(work_dir);
        let norm_data = normalize_path_for_check(data_dir);

        if norm_work == Path::new("/") {
            return Some("不能将文件系统根目录 `/` 作为工作区");
        }
        for forbidden in [
            "/System",
            "/usr",
            "/etc",
            "/bin",
            "/sbin",
            "/Applications",
            "/Library",
            "/private/etc",
        ] {
            let f = Path::new(forbidden);
            if norm_work == f || norm_work.starts_with(f) {
                return Some("不能将系统目录作为工作区");
            }
        }
        for comp in norm_work.components() {
            if let std::path::Component::Normal(name) = comp {
                if name == ".ssh" || name == ".gnupg" {
                    return Some("不能将密钥目录（.ssh / .gnupg）作为工作区");
                }
            }
        }
        if norm_work == norm_data || norm_data.starts_with(&norm_work) {
            return Some("工作区不能与 Pally 数据目录重合或包含数据目录（会暴露数据库与密钥文件）");
        }
        None
    }

    /// 从环境变量 + 配置文件加载；`data_dir` 不存在时创建。
    pub fn load(data_dir: Option<PathBuf>) -> Result<Self> {
        let mut cfg = Config::default();
        if let Some(d) = data_dir {
            cfg.data_dir = d;
        }
        if let Ok(v) = std::env::var("PALLY_DATA_DIR") {
            cfg.data_dir = PathBuf::from(v);
        }
        // `.env` 先注入（只补缺失键）→ 与真实环境变量同级，优先于 config.toml。
        load_env_file(&cfg.data_dir);
        // 先读文件再读环境变量：约定的优先级是「命令行 > 环境变量 > config.toml」，
        // 反过来会让 `PALLY_ACCOUNT_URL` / `PALLY_MODEL_*` 被同一份 config.toml 静默覆盖。
        let mut explicit_work_dir = cfg.load_file()?;
        if let Ok(v) = std::env::var("PALLY_WORK_DIR") {
            let trimmed = v.trim();
            if !trimmed.is_empty() {
                cfg.work_dir = PathBuf::from(trimmed);
                explicit_work_dir = true;
            }
        }
        if !explicit_work_dir {
            cfg.work_dir = Self::resolve_default_work_dir(cfg.work_dir.clone(), &cfg.data_dir);
            std::fs::create_dir_all(&cfg.work_dir)?;
        } else {
            Self::validate_work_dir(&cfg.work_dir, &cfg.data_dir)?;
        }
        if let Ok(v) = std::env::var("PALLY_MODEL_PROVIDER") {
            cfg.model_provider = v;
        }
        if let Ok(v) = std::env::var("PALLY_MODEL_ID") {
            cfg.model_id = v;
        }
        if let Ok(v) = std::env::var("PALLY_BIND") {
            cfg.bind = v;
        }
        if let Ok(v) = std::env::var("PALLY_RELAY_URL") {
            if !v.trim().is_empty() {
                cfg.relay = Some(v);
            }
        }
        if let Ok(v) = std::env::var("PALLY_MAX_STEPS") {
            cfg.max_steps = v
                .parse()
                .map_err(|_| Error::config("PALLY_MAX_STEPS 不是数字"))?;
        }
        if let Ok(v) = std::env::var("PALLY_RETENTION_DAYS") {
            cfg.retention_days = v
                .parse()
                .map_err(|_| Error::config("PALLY_RETENTION_DAYS 不是数字"))?;
        }
        if let Ok(v) = std::env::var("PALLY_ACCOUNT_URL") {
            cfg.account.base_url = v.trim().to_string();
        }
        cfg.validate()?;
        Ok(cfg)
    }

    /// 返回 `config.toml` 是否显式配置了 `work_dir`。
    fn load_file(&mut self) -> Result<bool> {
        let path = self.config_file();
        let Ok(text) = std::fs::read_to_string(&path) else {
            return Ok(false);
        };
        // `toml` crate 正式解析（模型导入也用它）；缺省字段回落内置默认值。
        // 未知段（如老的 `[asr]`，ADR-0024 改为平台原生后已无对应字段）由 serde
        // 忽略：不报错、不影响其它配置。
        #[derive(Default, serde::Deserialize)]
        #[serde(default)]
        struct FileConfig {
            work_dir: Option<String>,
            model_provider: Option<String>,
            model_id: Option<String>,
            model_base_url: Option<String>,
            bind: Option<String>,
            max_steps: Option<u32>,
            task_timeout_secs: Option<u64>,
            approval_mode: Option<String>,
            log_body: Option<bool>,
            retention_days: Option<u32>,
            proactive: Option<ProactiveConfig>,
            relay: Option<String>,
            account: Option<AccountConfig>,
            connectors: Option<ConnectorsConfig>,
            plugins: Option<PluginsConfig>,
            chat: Option<ChatConfig>,
            delegation: Option<DelegationConfig>,
        }
        let fc: FileConfig = toml::from_str(&text)
            .map_err(|e| Error::config(format!("config.toml 解析失败：{e}")))?;
        let mut explicit_work_dir = false;
        if let Some(v) = fc.work_dir {
            let trimmed = v.trim();
            if !trimmed.is_empty() {
                self.work_dir = PathBuf::from(trimmed);
                explicit_work_dir = true;
            }
        }
        if let Some(v) = fc.model_provider {
            self.model_provider = v;
        }
        if let Some(v) = fc.model_id {
            self.model_id = v;
        }
        if let Some(v) = fc.model_base_url {
            self.model_base_url = v;
        }
        if let Some(v) = fc.bind {
            self.bind = v;
        }
        if let Some(v) = fc.max_steps {
            self.max_steps = v;
        }
        if let Some(v) = fc.task_timeout_secs {
            self.task_timeout_secs = v;
        }
        if let Some(v) = fc.approval_mode {
            self.approval_mode = v.trim().to_string();
        }
        if let Some(v) = fc.log_body {
            self.log_body = v;
        }
        if let Some(v) = fc.retention_days {
            self.retention_days = v;
        }
        if let Some(v) = fc.proactive {
            self.proactive = v;
        }
        if let Some(v) = fc.relay {
            self.relay = Some(v);
        }
        if let Some(v) = fc.account {
            if !v.base_url.trim().is_empty() {
                self.account = v;
            }
        }
        if let Some(v) = fc.connectors {
            self.connectors = v;
        }
        if let Some(v) = fc.plugins {
            self.plugins = v;
        }
        if let Some(v) = fc.chat {
            self.chat = v;
        }
        if let Some(v) = fc.delegation {
            self.delegation = v;
        }
        Ok(explicit_work_dir)
    }

    /// 本地 API 绑定校验：只允许 loopback TCP 或 UDS 路径。
    ///
    /// 黑名单（只拒 `0.0.0.0` / `[::]`）会让 `192.168.x.x` 这类局域网地址
    /// 直接绕过「仅 loopback」的安全口径（`PERMISSIONS.md` T-13）。这里改成
    /// 白名单：主机必须是 literal loopback 或 `localhost`；以 `/` 开头的 UDS 路径
    /// 直接放行（`serve` 会同时起 UDS 监听与 loopback TCP 转发）。
    pub fn validate_bind(bind: &str) -> Result<()> {
        if bind.starts_with('/') {
            return Ok(());
        }
        let host = bind.rsplit_once(':').map(|(h, _)| h).unwrap_or(bind);
        let host = host.trim_start_matches('[').trim_end_matches(']');
        let loopback = host.eq_ignore_ascii_case("localhost")
            || host
                .parse::<IpAddr>()
                .map(|ip| ip.is_loopback())
                .unwrap_or(false);
        if !loopback {
            return Err(Error::config(
                "本地 API 只允许 loopback（127.0.0.0/8、::1、localhost）或以 / 开头的 UDS 路径",
            ));
        }
        Ok(())
    }
    fn validate(&self) -> Result<()> {
        // 安全硬约束：本地 API 只允许 loopback 或 UDS 路径（PRD §6.3）；
        // UDS 路径由 `api::server::serve` 起 0600 socket 并转发到 loopback TCP。
        Self::validate_bind(&self.bind)?;
        if crate::policy::ApprovalMode::parse(&self.approval_mode).is_none() {
            return Err(Error::config(format!(
                "approval_mode 只能是 ask / allow_all（当前：{}）",
                self.approval_mode
            )));
        }
        std::fs::create_dir_all(&self.data_dir)?;
        std::fs::create_dir_all(self.sessions_dir())?;
        // 数据目录只给本用户：库里是任务正文与会话 JSONL（NFR-PRIV-1）。
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ =
                std::fs::set_permissions(&self.data_dir, std::fs::Permissions::from_mode(0o700));
        }
        Ok(())
    }

    /// Relay 基址（ws(s)://…）；空 = 未配置（不出站）。
    pub fn relay_base(&self) -> Option<String> {
        self.relay
            .as_ref()
            .map(|r| r.trim().to_string())
            .filter(|r| !r.is_empty())
    }

    /// 账户服务基址（`http(s)://…`，去掉尾部斜杠）；空 = 未启用登录。
    pub fn account_base(&self) -> Option<String> {
        let v = self.account.base_url.trim().trim_end_matches('/');
        if v.is_empty() {
            None
        } else {
            Some(v.to_string())
        }
    }

    /// 本机设备 id：隧道寻址（`relay_agent.json`）与 Federation 身份**同一份**。
    ///
    /// 文件缺失或损坏时生成并**持久化**一个。旧实现只在这边临时随机：
    /// `relay_agent.json` 一坏，隧道侧覆写持久化新 id、federation 侧每次调用
    /// 都换一个新的，两条身份路径当场分叉（联邦对端看到的发送方 id 永远对不上）。
    pub fn local_device_id(&self) -> String {
        match self.try_load_or_create_device_id() {
            Ok(id) => id,
            Err(error) => {
                tracing::warn!(
                    target: "pally::config",
                    %error,
                    "relay_agent.json 写入失败，本次使用临时设备 id"
                );
                Self::new_device_id()
            }
        }
    }

    fn new_device_id() -> String {
        format!("dev_{}", uuid::Uuid::now_v7().simple())
    }

    fn try_load_or_create_device_id(&self) -> Result<String> {
        let path = self.data_dir.join("relay_agent.json");
        if let Ok(raw) = std::fs::read_to_string(&path) {
            if let Ok(value) = serde_json::from_str::<serde_json::Value>(&raw) {
                if let Some(id) = value["device_id"]
                    .as_str()
                    .filter(|id| !id.trim().is_empty())
                {
                    return Ok(id.to_string());
                }
            }
        }
        std::fs::create_dir_all(&self.data_dir)?;
        let id = Self::new_device_id();
        let body = serde_json::to_vec_pretty(&serde_json::json!({ "device_id": id }))?;
        crate::util::write_atomic(&path, &body)?;
        Ok(id)
    }

    pub fn db_path(&self) -> PathBuf {
        self.data_dir.join("pally.db")
    }

    pub fn sessions_dir(&self) -> PathBuf {
        self.data_dir.join("sessions")
    }

    pub fn config_file(&self) -> PathBuf {
        self.data_dir.join("config.toml")
    }

    /// 持久化模型选择（模型配置导入 / `pally model use`）。
    ///
    /// 只改写 `model_provider` / `model_id` / `model_base_url` 三行，
    /// 其余行（含注释）原样保留。密钥不落这里（只在 Keychain）。
    pub fn save_model_selection(
        data_dir: &Path,
        provider: &str,
        model_id: &str,
        base_url: &str,
    ) -> Result<()> {
        let path = data_dir.join("config.toml");
        let existing = std::fs::read_to_string(&path).unwrap_or_default();
        let keys = ["model_provider", "model_id", "model_base_url"];
        let values = [
            provider.to_string(),
            model_id.to_string(),
            base_url.to_string(),
        ];
        let mut seen = [false; 3];
        let mut out = String::with_capacity(existing.len() + 128);
        // 只认**顶层**键：`model_provider` 等不属于任何 section。之前缺键时直接
        // 追加到文件末尾，config.toml 一旦含 `[account]` / `[chat]` 等段，三键就落进
        // 最后一个段，`FileConfig` 只读顶层键、子结构也无 `deny_unknown_fields` →
        // serde 静默忽略 → 重启后模型选择回落默认。缺键改为插到文件开头（同
        // `save_approval_mode`）。
        let mut top_level = true;
        for line in existing.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with('[') && trimmed.ends_with(']') {
                top_level = false;
            }
            // 按「键」而不是按字面前缀匹配：此前要求 `model_provider=` 紧贴等号，
            // 而下面的写入格式是 `model_provider = "…"`（等号前有空格），于是第二次
            // 保存认不出自己写的行，直接再追加三行 → 重复键，整个 config.toml 解析失败。
            // 同一个键出现多次时只保留第一次的替换结果，其余重复行丢弃（自愈旧文件）。
            let key = if top_level {
                line.split_once('=')
                    .map(|(k, _)| k.trim())
                    .filter(|k| !k.starts_with('#'))
            } else {
                None
            };
            match key.and_then(|k| keys.iter().position(|want| *want == k)) {
                Some(i) if !seen[i] => {
                    out.push_str(&format!("{} = \"{}\"\n", keys[i], values[i]));
                    seen[i] = true;
                }
                Some(_) => {}
                None => {
                    out.push_str(line);
                    out.push('\n');
                }
            }
        }
        let missing: String = keys
            .iter()
            .enumerate()
            .filter(|(i, _)| !seen[*i])
            .map(|(i, k)| format!("{k} = \"{}\"\n", values[i]))
            .collect();
        if !missing.is_empty() {
            out.insert_str(0, &missing);
        }
        crate::util::write_atomic(&path, out.as_bytes())?;
        Ok(())
    }

    /// 持久化审批模式（灵动岛「操作确认」；顶层键，不属于任何 section）。
    ///
    /// 只改写顶层 `approval_mode`；已有 section 原样保留。没有该键时**插到文件
    /// 开头**——追加到末尾会落进最后一个 `[section]`，变成那个段的字段。
    pub fn save_approval_mode(data_dir: &Path, mode: &str) -> Result<()> {
        let path = data_dir.join("config.toml");
        let existing = std::fs::read_to_string(&path).unwrap_or_default();
        let mut seen = false;
        let mut out = String::with_capacity(existing.len() + 32);
        let mut top_level = true;
        for line in existing.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with('[') && trimmed.ends_with(']') {
                top_level = false;
            }
            let key = if top_level {
                line.split_once('=')
                    .map(|(k, _)| k.trim())
                    .filter(|k| !k.starts_with('#'))
            } else {
                None
            };
            if key == Some("approval_mode") {
                if !seen {
                    out.push_str(&format!("approval_mode = \"{mode}\"\n"));
                    seen = true;
                }
                continue;
            }
            out.push_str(line);
            out.push('\n');
        }
        if !seen {
            out.insert_str(0, &format!("approval_mode = \"{mode}\"\n"));
        }
        crate::util::write_atomic(&path, out.as_bytes())?;
        Ok(())
    }

    /// 持久化通知偏好到 `[proactive]` 段（只改这四个键，别的行原样保留）。
    ///
    /// 文本级编辑而不是整段重写：`config.toml` 里还有 `enabled` / 轮询间隔 /
    /// 白名单等手写项，不能因为设置页一次开关就被清掉；注释同样保留。
    pub fn save_notification_settings(data_dir: &Path, s: &NotificationSettings) -> Result<()> {
        let path = data_dir.join("config.toml");
        let existing = std::fs::read_to_string(&path).unwrap_or_default();
        let mut out = String::with_capacity(existing.len() + 160);
        let mut in_proactive = false;
        let mut has_section = false;
        let mut seen = [false; 4];
        let lines = [
            format!("notify_approvals = {}\n", s.notify_approvals),
            format!("notify_tasks = {}\n", s.notify_tasks),
            format!("merge_digest = {}\n", s.merge_digest),
            s.quiet_hours
                .map(|(a, b)| format!("quiet_hours = [{a}, {b}]\n"))
                .unwrap_or_default(),
        ];
        let keys = [
            "notify_approvals",
            "notify_tasks",
            "merge_digest",
            "quiet_hours",
        ];
        let missing = |seen: &[bool; 4]| -> String {
            seen.iter()
                .enumerate()
                .filter(|(_, written)| !**written)
                .map(|(i, _)| lines[i].clone())
                .collect()
        };
        for line in existing.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with('[') && trimmed.ends_with(']') {
                if in_proactive {
                    out.push_str(&missing(&seen));
                }
                in_proactive = trimmed == "[proactive]";
                has_section |= in_proactive;
                out.push_str(line);
                out.push('\n');
                continue;
            }
            if in_proactive {
                let key = line
                    .split_once('=')
                    .map(|(k, _)| k.trim())
                    .filter(|k| !k.starts_with('#'));
                if let Some(i) = key.and_then(|k| keys.iter().position(|want| *want == k)) {
                    if !seen[i] {
                        out.push_str(&lines[i]);
                        seen[i] = true;
                    }
                    continue;
                }
            }
            out.push_str(line);
            out.push('\n');
        }
        if in_proactive {
            out.push_str(&missing(&seen));
        } else if !has_section {
            out.push_str("\n[proactive]\n");
            out.push_str(&missing(&seen));
        }
        if !out.ends_with('\n') {
            out.push('\n');
        }
        crate::util::write_atomic(&path, out.as_bytes())?;
        Ok(())
    }

    /// 相对路径一律以 `work_dir` 为根，且禁止逃逸（见 `tools/`）。
    pub fn resolve(&self, p: impl AsRef<Path>) -> PathBuf {
        let p = p.as_ref();
        if p.is_absolute() {
            p.to_path_buf()
        } else {
            self.work_dir.join(p)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `relay_agent.json` 损坏时必须**重新持久化**一个 id 并复用：否则隧道
    /// 身份（覆写新值）与 federation 身份（每次临时随机）会分叉。
    #[test]
    fn corrupt_relay_agent_file_persists_one_device_id() {
        let dir = tempfile::tempdir().expect("tempdir");
        std::fs::write(dir.path().join("relay_agent.json"), "{ not json").expect("write");
        let cfg = Config {
            data_dir: dir.path().to_path_buf(),
            ..Config::default()
        };
        let first = cfg.local_device_id();
        assert!(first.starts_with("dev_"), "{first}");
        assert_eq!(
            cfg.local_device_id(),
            first,
            "损坏后必须持久化并复用同一个 id"
        );
        assert_eq!(
            crate::relay_agent::agent_device_id(&cfg).expect("relay id"),
            first,
            "隧道身份与 federation 身份必须同源"
        );
        // 落盘的是合法 JSON，重启后（读同一文件）仍是同一个 id。
        let raw = std::fs::read_to_string(dir.path().join("relay_agent.json")).expect("read");
        let parsed: serde_json::Value = serde_json::from_str(&raw).expect("合法 JSON");
        assert_eq!(parsed["device_id"], first);
    }

    // LO-1（P0 退出标准）：本地 API 只允许 loopback 或 UDS 路径。
    #[test]
    fn public_binds_are_rejected() {
        for bind in [
            "0.0.0.0:8787",
            "[::]:8787",
            "0.0.0.0:0",
            "192.168.1.10:8787",
            "10.0.0.1:8787",
            "example.com:8787",
        ] {
            let cfg = Config {
                bind: bind.to_string(),
                data_dir: std::env::temp_dir().join("pally-cfg-test"),
                ..Config::default()
            };
            let err = cfg.validate().expect_err("非 loopback 绑定必须拒绝");
            assert!(err.to_string().contains("只允许 loopback"), "{err}");
        }
        // literal loopback、localhost 与 UDS 路径允许。
        for bind in [
            "127.0.0.1:0",
            "127.0.0.1:8787",
            "127.0.0.2:8787",
            "[::1]:8787",
            "localhost:8787",
            "/tmp/pally.sock",
        ] {
            let cfg = Config {
                bind: bind.to_string(),
                data_dir: std::env::temp_dir().join("pally-cfg-test"),
                ..Config::default()
            };
            cfg.validate().expect("loopback 允许");
        }
    }

    #[test]
    fn connectors_oauth_client_id_is_read_from_toml() {
        let dir = tempfile::tempdir().expect("tempdir");
        std::fs::write(
            dir.path().join("config.toml"),
            "[connectors.oauth.gmail]\nclient_id = \"my-google-client\"\n",
        )
        .expect("write config");
        let mut cfg = Config {
            data_dir: dir.path().to_path_buf(),
            ..Config::default()
        };
        cfg.load_file().expect("load");
        assert_eq!(
            cfg.connectors.oauth.get("gmail").unwrap().client_id,
            "my-google-client"
        );
        assert!(!cfg.connectors.oauth.contains_key("outlook"));
    }

    #[test]
    fn approval_mode_saves_top_level_without_touching_sections() {
        let dir = tempfile::tempdir().expect("tempdir");
        std::fs::write(
            dir.path().join("config.toml"),
            "[plugins]\ndisabled = [\"legacy\"]\n",
        )
        .expect("write config");
        Config::save_approval_mode(dir.path(), "allow_all").expect("save");
        let text = std::fs::read_to_string(dir.path().join("config.toml")).expect("read");
        assert!(
            text.starts_with("approval_mode = \"allow_all\"\n"),
            "{text}"
        );
        let parsed: toml::Value = toml::from_str(&text).expect("toml");
        assert_eq!(parsed["approval_mode"].as_str(), Some("allow_all"));
        assert_eq!(
            parsed["plugins"]["disabled"].as_array().map(|a| a.len()),
            Some(1)
        );

        // 再次保存只替换，不追加重复键。
        Config::save_approval_mode(dir.path(), "ask").expect("save again");
        let text = std::fs::read_to_string(dir.path().join("config.toml")).expect("read");
        assert_eq!(text.matches("approval_mode").count(), 1, "{text}");
    }

    /// 老 `config.toml` 里的 `[asr]` 段已无对应字段（ADR-0024 改为平台原生）：
    /// 加载时不报错、也不影响其它段落。
    #[test]
    fn legacy_asr_section_is_ignored() {
        let dir = tempfile::tempdir().expect("tempdir");
        std::fs::write(
            dir.path().join("config.toml"),
            "[asr]\nprovider = \"openai\"\nmodel = \"whisper\"\napp_id = \"x\"\n\n[chat]\ntick_secs = 7\n",
        )
        .expect("write config");
        let mut cfg = Config {
            data_dir: dir.path().to_path_buf(),
            ..Config::default()
        };
        cfg.load_file().expect("legacy [asr] 段应被忽略");
        assert_eq!(cfg.chat.tick_secs, 7);
    }

    // 配置优先级契约：进程环境 > `<data_dir>/.env` > config.toml
    // （此前 load_file 在 env 之后执行，config.toml 会反向覆盖环境变量）。
    #[test]
    fn env_and_env_file_beat_config_file() {
        let dir = tempfile::tempdir().expect("tempdir");
        std::fs::write(
            dir.path().join("config.toml"),
            "[account]\nbase_url = \"http://from-file:1\"\n",
        )
        .expect("write config");
        std::fs::write(
            dir.path().join(".env"),
            "# 注释与 export 前缀都应被支持\nexport PALLY_ACCOUNT_URL=\"http://from-envfile:3\"\nPALLY_MAX_STEPS=7\n",
        )
        .expect("write env");

        std::env::remove_var("PALLY_ACCOUNT_URL");
        std::env::remove_var("PALLY_MAX_STEPS");
        let from_env_file = Config::load(Some(dir.path().to_path_buf())).expect("load");
        assert_eq!(
            from_env_file.account_base().as_deref(),
            Some("http://from-envfile:3")
        );
        assert_eq!(from_env_file.max_steps, 7);

        std::env::set_var("PALLY_ACCOUNT_URL", "http://from-env:2/");
        let from_env = Config::load(Some(dir.path().to_path_buf())).expect("load");
        std::env::remove_var("PALLY_ACCOUNT_URL");
        std::env::remove_var("PALLY_MAX_STEPS");
        assert_eq!(
            from_env.account_base().as_deref(),
            Some("http://from-env:2")
        );
    }

    // 保存模型选择必须幂等、且能自愈重复键：写入格式是 `key = "…"`（等号前有空格），
    // 曾经的匹配器只认 `key=`，第二次保存认不出自己写的行，追加出重复键让整份
    // config.toml 解析失败（serve 起不来）。
    #[test]
    fn save_model_selection_is_idempotent() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("config.toml");
        std::fs::write(
            &path,
            "# 保留这行注释\n[account]\nbase_url = \"http://a:1\"\n",
        )
        .expect("write config");
        for _ in 0..3 {
            Config::save_model_selection(dir.path(), "openai-compatible", "m-1", "http://x/v1")
                .expect("save");
        }
        let text = std::fs::read_to_string(&path).expect("read");
        assert_eq!(text.matches("model_provider").count(), 1, "{text}");
        assert_eq!(text.matches("model_id").count(), 1, "{text}");
        assert_eq!(text.matches("model_base_url").count(), 1, "{text}");
        assert!(text.contains("# 保留这行注释"), "{text}");
        assert!(text.contains("base_url = \"http://a:1\""), "{text}");
        // 三键必须在**顶层**：落进 `[account]` 的话 `FileConfig` 读不到，
        // 重启后模型选择就静默回落默认。
        let parsed: toml::Value = toml::from_str(&text).expect("toml");
        assert_eq!(
            parsed["model_provider"].as_str(),
            Some("openai-compatible"),
            "{text}"
        );
        assert_eq!(parsed["model_id"].as_str(), Some("m-1"), "{text}");
        assert_eq!(
            parsed["model_base_url"].as_str(),
            Some("http://x/v1"),
            "{text}"
        );

        // 已经是重复键的旧文件：保存一次就该收敛成单份。
        std::fs::write(
            &path,
            "model_id = \"old\"\nmodel_provider = \"p\"\nmodel_id = \"dup\"\nmodel_provider = \"p\"\n",
        )
        .expect("write dup");
        Config::save_model_selection(dir.path(), "openai-compatible", "m-2", "http://y/v1")
            .expect("save");
        let text = std::fs::read_to_string(&path).expect("read");
        assert_eq!(text.matches("model_provider").count(), 1, "{text}");
        assert_eq!(text.matches("model_id").count(), 1, "{text}");
        assert!(text.contains("model_id = \"m-2\""), "{text}");

        let mut cfg = Config {
            data_dir: dir.path().to_path_buf(),
            ..Config::default()
        };
        cfg.load_file().expect("保存后的文件必须能被解析");
        assert_eq!(cfg.model_provider, "openai-compatible");
        assert_eq!(cfg.model_id, "m-2");
    }

    // 设置页「通知」分节写的是 `[proactive]` 的四个键：别的键（enabled /
    // 上限 / 白名单）与注释必须原样活着，关掉免打扰时旧键要被移除而不是留下
    // 一个过期窗口。
    #[test]
    fn notification_settings_edit_only_their_own_keys() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("config.toml");
        std::fs::write(
            &path,
            "# 手写注释\nmodel_id = \"m\"\n\n[proactive]\nenabled = true\nmax_notifications_per_hour = 3\nmail_watch = [\"boss@example.com\"]\n",
        )
        .expect("write config");
        let mut settings = NotificationSettings {
            notify_approvals: false,
            notify_tasks: true,
            merge_digest: true,
            quiet_hours: Some((14, 23)),
        };
        Config::save_notification_settings(dir.path(), &settings).expect("save");
        let text = std::fs::read_to_string(&path).expect("read");
        assert!(text.contains("# 手写注释"), "{text}");
        assert!(text.contains("enabled = true"), "{text}");
        assert!(text.contains("max_notifications_per_hour = 3"), "{text}");
        assert!(text.contains("mail_watch"), "{text}");
        assert!(text.contains("notify_approvals = false"), "{text}");
        assert!(text.contains("quiet_hours = [14, 23]"), "{text}");
        let parsed: toml::Value = toml::from_str(&text).expect("toml");
        assert_eq!(
            parsed["proactive"]["notify_approvals"].as_bool(),
            Some(false)
        );
        assert_eq!(parsed["proactive"]["enabled"].as_bool(), Some(true));
        assert_eq!(
            parsed["proactive"]["quiet_hours"]
                .as_array()
                .map(|a| a.len()),
            Some(2)
        );

        settings.quiet_hours = None;
        Config::save_notification_settings(dir.path(), &settings).expect("save off");
        let text = std::fs::read_to_string(&path).expect("read");
        assert!(!text.contains("quiet_hours"), "{text}");
        assert_eq!(text.matches("notify_tasks").count(), 1, "{text}");

        let mut cfg = Config {
            data_dir: dir.path().to_path_buf(),
            ..Config::default()
        };
        cfg.load_file().expect("保存后的文件必须能被解析");
        assert!(!cfg.proactive.notify_approvals);
        assert!(cfg.proactive.notify_tasks);
        assert_eq!(cfg.proactive.quiet_hours, None);
    }

    // 老 config.toml 没有 notify_* 键时必须继续弹通知（默认开），不能因为
    // serde 缺省变成 false 而静默关掉审批 / 任务通知。
    #[test]
    fn notification_defaults_stay_on_for_old_configs() {
        let dir = tempfile::tempdir().expect("tempdir");
        std::fs::write(
            dir.path().join("config.toml"),
            "[proactive]\nenabled = true\n",
        )
        .expect("write config");
        let cfg = Config::load(Some(dir.path().to_path_buf())).expect("load");
        assert!(cfg.proactive.notify_approvals);
        assert!(cfg.proactive.notify_tasks);
    }

    #[test]
    fn unsafe_work_dirs_are_rejected_and_default_workspace_is_allowed() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let fake_home = tmp.path().join("home");
        let data_dir = fake_home.join(".pally");
        let project_dir = fake_home.join("Projects/demo");
        std::fs::create_dir_all(&data_dir).expect("data_dir");
        std::fs::create_dir_all(&project_dir).expect("project_dir");

        for bad in [
            PathBuf::from("/"),
            PathBuf::from("/System"),
            PathBuf::from("/etc"),
            fake_home.clone(),
            data_dir.clone(),
            fake_home.join(".ssh"),
        ] {
            assert!(
                Config::validate_work_dir(&bad, &data_dir).is_err(),
                "不安全工作区必须拒绝：{}",
                bad.display()
            );
        }

        // 默认托管工作区 `<data_dir>/workspace` 与普通项目目录必须放行。
        Config::validate_work_dir(&Config::default_work_dir(&data_dir), &data_dir)
            .expect("默认托管工作区允许");
        Config::validate_work_dir(&project_dir, &data_dir).expect("普通项目目录允许");
    }

    #[test]
    fn default_work_dir_falls_back_when_cwd_is_unsafe() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let data_dir = tmp.path().join(".pally");
        let project_dir = tmp.path().join("my-app");
        std::fs::create_dir_all(&data_dir).expect("data_dir");
        std::fs::create_dir_all(&project_dir).expect("project_dir");

        assert_eq!(
            Config::resolve_default_work_dir(PathBuf::from("/"), &data_dir),
            data_dir.join("workspace")
        );
        assert_eq!(
            Config::resolve_default_work_dir(data_dir.clone(), &data_dir),
            data_dir.join("workspace")
        );
        assert_eq!(
            Config::resolve_default_work_dir(project_dir.clone(), &data_dir),
            project_dir
        );
    }

    #[test]
    fn work_dir_reads_from_config_toml_and_env_overrides() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let data_dir = tmp.path().join(".pally");
        let from_toml = tmp.path().join("from-toml");
        let from_env = tmp.path().join("from-env");
        std::fs::create_dir_all(&data_dir).expect("data_dir");
        std::fs::create_dir_all(&from_toml).expect("from_toml");
        std::fs::create_dir_all(&from_env).expect("from_env");
        std::fs::write(
            data_dir.join("config.toml"),
            format!("work_dir = \"{}\"\n", from_toml.display()),
        )
        .expect("write config");

        std::env::remove_var("PALLY_WORK_DIR");
        let cfg = Config::load(Some(data_dir.clone())).expect("load toml");
        assert_eq!(cfg.work_dir, from_toml);

        std::env::set_var("PALLY_WORK_DIR", &from_env);
        let cfg = Config::load(Some(data_dir)).expect("load env");
        std::env::remove_var("PALLY_WORK_DIR");
        assert_eq!(cfg.work_dir, from_env);
    }
}
