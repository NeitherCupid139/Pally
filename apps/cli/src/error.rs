//! 运行时统一错误类型。
//!
//! 规则（见 `docs/ARCHITECTURE.md` §3）：
//! - 库内错误用 `thiserror` 显式建模，禁止用 `anyhow` 穿透业务层。
//! - 二进制边界（`main.rs`）才允许 `anyhow`。

use std::fmt;

/// 运行时错误。涵盖存储、策略、审批、工具与配置五类。
#[derive(Debug, thiserror::Error)]
pub enum Error {
    /// 存储层（SQLite）失败。
    #[error("store: {0}")]
    Store(String),

    /// 任务状态机非法转移。
    #[error("非法状态转移：{from} -> {to}（task={task}）")]
    IllegalTransition {
        task: String,
        from: String,
        to: String,
    },

    /// 策略引擎拒绝（不是审批，是根本不允许）。
    #[error("policy denied: {reason}")]
    PolicyDenied { reason: String },

    /// 审批请求不存在或已失效。
    #[error("approval: {0}")]
    Approval(String),

    /// 工具执行失败。
    #[error("tool `{tool}`: {reason}")]
    Tool { tool: String, reason: String },

    /// 配置缺失或非法（模型 Key、路径、环境变量）。
    #[error("config: {0}")]
    Config(String),

    /// 插件准入拒绝（ADR-0014）：不是策略拒绝，是配额 / 订阅层面的「不让做」。
    #[error("{plugin} 拒绝（{code}）：{reason}")]
    PluginDenied {
        plugin: String,
        code: String,
        reason: String,
    },

    /// 序列化 / 反序列化。
    #[error("serde: {0}")]
    Serde(#[from] serde_json::Error),

    /// rpi 底座错误（由 `loop/` 隔离层转换后暴露）。
    #[error("agent: {0}")]
    Agent(String),

    /// 任意 IO。
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
}

impl Error {
    pub fn store(msg: impl fmt::Display) -> Self {
        Error::Store(msg.to_string())
    }

    pub fn config(msg: impl fmt::Display) -> Self {
        Error::Config(msg.to_string())
    }

    pub fn approval(msg: impl fmt::Display) -> Self {
        Error::Approval(msg.to_string())
    }

    pub fn tool(tool: impl Into<String>, reason: impl fmt::Display) -> Self {
        Error::Tool {
            tool: tool.into(),
            reason: reason.to_string(),
        }
    }

    pub fn agent(msg: impl fmt::Display) -> Self {
        Error::Agent(msg.to_string())
    }

    pub fn plugin_denied(
        plugin: impl Into<String>,
        code: impl fmt::Display,
        reason: impl fmt::Display,
    ) -> Self {
        Error::PluginDenied {
            plugin: plugin.into(),
            code: code.to_string(),
            reason: reason.to_string(),
        }
    }
}

impl From<rusqlite::Error> for Error {
    fn from(e: rusqlite::Error) -> Self {
        Error::Store(e.to_string())
    }
}

/// 运行时统一结果类型。
pub type Result<T> = std::result::Result<T, Error>;
