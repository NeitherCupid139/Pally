//! `pally` CLI（clap 定义、初始化与薄分发）。放在**库**里而不是 bin 里，是为了
//! 让任何发行版都能用十行 `main.rs` 复用它：开源版传空插件表，商业版传自己的
//! 插件（`pally::cli::main(plugins)`，ADR-0014）。
//!
//! 一个二进制，全部是子命令，共享同一套 runtime 代码（`TECH_STACK.md` §1.5）：
//!
//! ```text
//! pally run "..."             # 一次性任务
//! pally task list|show|resume|abandon
//! pally approval list|grant|deny
//! pally audit [task_id]       # 审计回溯
//! pally policy show|test
//! pally tool <name> <json>
//! pally secret set|check|clear
//! pally device register|list|revoke   # 设备注册与连接票据（P0.12）
//! pally model scan|use|show           # 模型与 BYOK 配置导入（P0.13）
//! pally import scan|apply             # 跨 agent skill / MCP 扫描与迁移
//! pally project new|list|show|board|doc|assign|archive   # 项目（个人工作区，P1.29）
//! pally mcp list                      # 外部 MCP server 提供的工具
//! pally serve                 # 启动本地 IPC（供 NSH 壳连接）
//! pally contract              # 打印 Typed Client API 契约（TS 侧生成用）
//! ```
//!
//! **铁律**：`serve` 与子命令不得复制逻辑——都调同一组 `runtime::*`；
//! 各子命令的实现见 `commands/`，终端展示之外的代码一律在库内。

pub mod commands;

use std::path::PathBuf;

use clap::{Parser, Subcommand};

use crate::config::Config;
use crate::error::Result;
use crate::plugin::Plugin;

use commands::{
    account, approval, cost, device, federation, import, mcp, model, policy, port, project, relay,
    secret, task, usage,
};

#[derive(Parser)]
#[command(
    name = "pally",
    version,
    about = "pally —— 个人 Agent 的 Rust Agent Runtime（唯一业务层）",
    long_about = None
)]
struct Cli {
    /// 数据目录（默认 `~/.pally`）
    #[arg(long, global = true)]
    data_dir: Option<PathBuf>,

    /// 工作目录（工具执行根，越界即拒）
    #[arg(long, global = true)]
    work_dir: Option<PathBuf>,

    /// 离线模式：使用 faux provider，不调用任何模型 API
    #[arg(long, global = true)]
    offline: bool,

    #[command(subcommand)]
    cmd: Option<Cmd>,
}

#[derive(Subcommand)]
enum Cmd {
    /// 账户登录 / 状态 / 登出（Better Auth）
    Account {
        #[command(subcommand)]
        cmd: account::AccountCmd,
    },
    /// 跑一次任务（一次性）
    Run {
        /// 任务描述
        prompt: String,
        /// 跳过交互，直接执行（只对 R0/R1 有意义）
        #[arg(long)]
        yes: bool,
        /// 项目 id / 名字（省略则按当前工作目录归属项目，ADR-0034）
        #[arg(long)]
        project: Option<String>,
    },
    /// 任务操作
    Task {
        #[command(subcommand)]
        cmd: task::TaskCmd,
    },
    /// 审批操作
    Approval {
        #[command(subcommand)]
        cmd: approval::ApprovalCmd,
    },
    /// 审计回溯
    Audit {
        /// 任务 id；省略则列出最近的任务
        task_id: Option<String>,
        /// 只看某个序号之后的事件（续传）
        #[arg(long)]
        after: Option<u64>,
    },
    /// 策略操作
    Policy {
        #[command(subcommand)]
        cmd: policy::PolicyCmd,
    },
    /// 直接执行一个工具（仍走策略 + 幂等 + 审计）
    Tool {
        /// 工具名（read/write/edit/bash/grep/find/ls/echo）
        name: String,
        /// JSON 参数
        params: String,
        /// 资源标识（路径 / 接收方）
        #[arg(long, default_value = "")]
        resource: String,
        /// 关联任务 id；省略则自动建一个
        #[arg(long)]
        task: Option<String>,
    },
    /// 密钥操作（OS Keychain）
    Secret {
        #[command(subcommand)]
        cmd: secret::SecretCmd,
    },
    /// 设备注册与撤销（P0.12 最小控制面）
    Device {
        #[command(subcommand)]
        cmd: device::DeviceCmd,
    },
    /// 模型选择与配置导入（P0.13：pi / OpenCode / Codex）
    Model {
        #[command(subcommand)]
        cmd: model::ModelCmd,
    },
    /// 外部 MCP server（配置在 `<data_dir>/mcp.json`）
    Mcp {
        #[command(subcommand)]
        cmd: mcp::McpCmd,
    },
    /// 跨 agent 扩展导入：扫描其他 agent 的 skill / MCP，软链迁移或合并
    Import {
        #[command(subcommand)]
        cmd: import::ImportCmd,
    },
    /// 启动本地 IPC（loopback TCP / UDS 路径）
    Serve {
        /// 监听地址，默认从配置读（127.0.0.1:0）
        #[arg(long)]
        bind: Option<String>,
        /// Relay 基址（P1.2 数据面，如 wss://pally.example.workers.dev）；
        /// 给出时启动出站 agent，把远端客户端的请求转进本机。也可用
        /// 环境变量 PALLY_RELAY_URL。不给出 = 纯本地模式（现状不变）。
        #[arg(long)]
        relay: Option<String>,
    },
    /// Relay 工具：直连可行性探测（P3.3 实验）
    Relay {
        #[command(subcommand)]
        cmd: relay::RelayCmd,
    },
    /// 成本测算（P1.7 / NFR-COST-1）
    Cost {
        #[command(subcommand)]
        cmd: cost::CostCmd,
    },
    /// Federation：身份 / 对端 / 信封（P2.1–P2.3）
    Fed {
        #[command(subcommand)]
        cmd: federation::FedCmd,
    },
    /// 模型用量与成本汇总（P1.7 成本基线）
    Usage {
        /// 统计最近 N 天（默认 30）
        #[arg(long, default_value_t = 30)]
        days: u32,
    },
    /// 助理人格（Soul）导出 / 导入（Character Card V3 JSON）
    Bot {
        #[command(subcommand)]
        cmd: commands::bot::BotCmd,
    },
    /// 数据导出 / 导入（P1.8，NFR-PORT-1）
    Port {
        #[command(subcommand)]
        cmd: port::PortCmd,
    },
    /// 项目（个人工作区）：任务作用域 / 共享上下文 / 看板（P1.29）
    Project {
        #[command(subcommand)]
        cmd: project::ProjectCmd,
    },
    /// Craft：模型现写的 NSH 小应用（TSX → 宿主可原地加载的 ES module，ADR-0037）
    Craft {
        #[command(subcommand)]
        cmd: commands::craft::CraftCmd,
    },
    /// 打印 Typed Client API 契约（TS 侧类型来源）
    Contract,
    /// 已装插件一览（id / 版本 / 声明 / 挂点；开源发行版为空）
    Plugins {
        /// 构建并安装 rpi 生态扩展插件到 <data_dir>/plugins
        #[arg(long)]
        install: bool,
    },
    /// 插件子命令透传：`pally x <plugin_id> <args…>`（ADR-0014）。
    /// 关掉本层的 --help/--version，好让它们原样透传给插件自己的命令树。
    #[command(disable_help_flag = true, disable_version_flag = true)]
    X {
        /// 插件 id；留空列出有子命令的插件
        id: Option<String>,
        /// 交给插件自己解析的参数
        #[arg(trailing_var_arg = true, allow_hyphen_values = true)]
        args: Vec<String>,
    },
}

/// 发行版入口：装插件、解析参数、分发。开源 `main.rs` 传 `Vec::new()`。
pub fn main(plugins: Vec<Box<dyn Plugin>>) -> Result<()> {
    let cli = Cli::parse();
    // `<data_dir>/.env` 可能定义了 `PALLY_LOG` 这类只读一次的值：先注入，再初始化日志。
    crate::config::prime_env(cli.data_dir.clone());
    init_tracing();
    let rt = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .map_err(|e| crate::error::Error::config(format!("tokio 运行时启动失败：{e}")))?;
    rt.block_on(async move { dispatch(cli, plugins).await })
}

/// 薄分发：加载配置、装插件，把子命令转交 `commands/`。业务逻辑不在这一层。
async fn dispatch(cli: Cli, plugins: Vec<Box<dyn Plugin>>) -> Result<()> {
    let mut cfg = Config::load(cli.data_dir.clone())?;
    if let Some(w) = cli.work_dir.clone() {
        cfg.work_dir = w;
    }
    let offline = cli.offline;
    // 插件在任何 Runtime::open 之前装好；`[plugins] disabled` 只记档不登记。
    let plugin_set = crate::plugin::install(plugins, &cfg.plugins.disabled)?;

    match cli.cmd {
        // 无子命令：打印帮助（CLI 只有子命令式用法，不做交互式终端 UI）
        None => {
            use clap::CommandFactory;
            Cli::command().print_help()?;
            Ok(())
        }
        Some(Cmd::Account { cmd }) => account::run(cfg, cmd).await,
        Some(Cmd::Run {
            prompt, project, ..
        }) => commands::run::run_once(cfg, offline, &prompt, project.as_deref()).await,
        Some(Cmd::Task { cmd }) => task::run(cfg, cmd).await,
        Some(Cmd::Approval { cmd }) => approval::run(cfg, cmd).await,
        Some(Cmd::Audit { task_id, after }) => commands::audit::run(cfg, task_id, after).await,
        Some(Cmd::Policy { cmd }) => policy::run(cfg, cmd).await,
        Some(Cmd::Tool {
            name,
            params,
            resource,
            task,
        }) => commands::tool::run(cfg, name, params, resource, task).await,
        Some(Cmd::Secret { cmd }) => secret::run(cmd),
        Some(Cmd::Device { cmd }) => device::run(cfg, cmd),
        Some(Cmd::Model { cmd }) => model::run(cfg, cmd),
        Some(Cmd::Mcp { cmd }) => mcp::run(cfg, cmd),
        Some(Cmd::Import { cmd }) => import::run(cfg, cmd),
        Some(Cmd::Serve { bind, relay }) => commands::serve::run(cfg, bind, relay, offline).await,
        Some(Cmd::Relay { cmd }) => relay::run(cfg, cmd).await,
        Some(Cmd::Cost { cmd }) => cost::run(cfg, cmd),
        Some(Cmd::Fed { cmd }) => federation::run(cfg, cmd),
        Some(Cmd::Usage { days }) => usage::run(cfg, days),
        Some(Cmd::Bot { cmd }) => commands::bot::run(cfg, cmd),
        Some(Cmd::Port { cmd }) => port::run(cfg, cmd),
        Some(Cmd::Project { cmd }) => project::run(cfg, cmd).await,
        Some(Cmd::Craft { cmd }) => commands::craft::run(cfg, cmd).await,
        Some(Cmd::Contract) => {
            commands::serve::print_contract();
            Ok(())
        }
        Some(Cmd::Plugins { install }) => {
            if install {
                commands::plugins::install_extensions(&cfg)?;
            }
            commands::plugins::list(&cfg, &plugin_set);
            Ok(())
        }
        Some(Cmd::X { id, args }) => {
            commands::plugins::passthrough(cfg, &plugin_set, id, args).await
        }
    }
}

fn init_tracing() {
    use tracing_subscriber::EnvFilter;
    let filter =
        EnvFilter::try_from_env("PALLY_LOG").unwrap_or_else(|_| EnvFilter::new("pally=info,warn"));
    // 写出前统一过一遍脱敏层（P0.6：日志不落密钥与正文）。
    let _ = tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(false)
        .with_writer(crate::logging::RedactingMakeWriter::default())
        .try_init();
}
