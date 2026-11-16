//! `pally` —— 个人 Agent 的 Rust Agent Runtime。
//!
//! 本 crate 是**全仓唯一拥有业务逻辑**的地方（ADR-0002）。架构与边界见
//! `docs/ARCHITECTURE.md`；需求唯一权威是 `docs/PRD.md`。
//!
//! 模块划分与硬边界：
//!
//! | 模块 | 职责 | 约束 |
//! | --- | --- | --- |
//! | [`runtime`] | 任务状态机 + 编排 | 自研，不可由框架替代 |
//! | [`policy`] | R0–R3 风险分级与授权判定 | 确定性、可审计、**不由模型决定** |
//! | [`approval`] | 审批绑定 / 参数哈希 / 过期 | 不做动作执行 |
//! | [`tools`] | Tool Registry + ToolExecutor | 策略前置 + 幂等 + 审计 |
//! | [`mcp`] | MCP 客户端（stdio JSON-RPC） | 外挂工具仍走 `tools` 的策略/幂等/审计 |
//! | [`browser`] | agent-browser 观察面（会话发现 + 截屏流落盘） | 只观察不参与；操作全走 agent-browser 自己的 MCP server（R2 闸门） |
//! | [`builtin_plugins`] | 官方 rpi 插件目录解析（可执行文件旁 / 用户数据目录，ADR-0032） | 只解析目录，不写盘、不解包；加载仍走 [`engine`]，工具同路过 Executor |
//! | [`desktop`] | agent-desktop 观察面（目标提取 + 逐帧截图落盘，ADR-0030） | 同上；目标来自 MCP 客户层瞬时通报（审计只存哈希，NFR-PRIV-1） |
//! | [`skills`] | 全局技能指令包（`skills.json` + SKILL.md 目录） | 只拼提示词，不授予工具、不改策略 |
//! | [`craft`] | Craft：模型现写的 NSH 小应用（TSX → 可原地加载的 ES module） | 只编译与落盘；加载、授予与取数由宿主壳按 ADR-0037 决定 |
//! | [`project`] | 项目（个人工作区，ADR-0034） | 任务作用域 + 共享上下文：只拼提示词 / 只做归属判定，不改状态机与策略 |
//! | [`ext_import`] | 跨 agent skill / MCP 扫描与迁移 | scan 不含密钥值；只增不覆盖 |
//! | [`store`] | SQLite：任务 / 事件 / 审计 / 审批 | 不落密钥与正文 |
//! | [`device`] | 设备注册 + 连接票据（P0.12 最小控制面） | 只存 secret 哈希；票据短期 |
//! | [`session`] | `rpi-harness` session 树与 JSONL | session ≠ 任务状态机 |
//! | [`reconnect`] | 断线退避重连（纯状态机，P1.3） | 时钟与随机可注入 |
//! | [`engine`] | `rpi-*` 的唯一隔离层 | 其他模块禁止 `use rpi_*` |
//! | [`model`] | Model Gateway（Provider 适配） | 不持有明文 Key |
//! | [`secret`] | OS Keychain 封装 + 日志脱敏 | 不缓存明文到磁盘 |
//! | [`api`] | Typed Client API（唯一契约真源） | 高危接口不可下发给模块 |
//! | [`config`] | 运行时配置 | 本地 API 仅 loopback TCP / UDS 路径 |
//! | [`plugin`] | 开源核心与闭源插件的唯一接缝（ADR-0014） | 插件只能拒不能放；工具同路过 Executor |
//! | [`cli`] | clap 定义与薄分发（供任何发行版的 `main.rs` 复用） | 零业务逻辑 |
//!
//! `engine` 对应的目录是 `src/loop/`（`loop` 是关键字，无法直接做模块名）。
//! [`logging`] 是 `tracing` 的脱敏出口。

pub mod account;
pub mod api;
pub mod approval;
pub mod browser;
pub mod builtin_plugins;
pub mod cli;
pub mod collaboration;
pub mod config;
pub mod connectors;
pub mod craft;
pub mod deliverables;
pub mod desktop;
pub mod device;
pub mod e2e;
#[path = "loop/mod.rs"]
pub mod engine;
pub mod error;
pub mod ext_import;
pub mod federation;
pub mod fx;
pub mod im;
pub mod ipc_client;
pub mod location;
pub mod logging;
pub mod mail_card;
pub mod map;
pub mod mcp;
pub mod model;
pub mod nat;
pub mod plugin;
pub mod policy;
pub mod proactive;
pub mod project;
pub mod reconnect;
pub mod reflection;
pub mod relay_agent;
pub mod runtime;
pub mod secret;
pub mod session;
pub mod skills;
pub mod stock;
pub mod store;
pub mod tools;
pub mod util;
pub mod weather;

/// 版本号（`pally --version` 与契约声明共用）。
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// 契约版本（与 [`api::CONTRACT_VERSION`] 同源）。
pub const CONTRACT_VERSION: u32 = api::CONTRACT_VERSION;
