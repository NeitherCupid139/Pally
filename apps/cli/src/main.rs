//! `pally` —— CLI 入口。
//!
//! 一个二进制，两种用法，共享同一套 runtime 代码（`SPEC-TECH-STACK.md` §1.5）：
//!
//! ```text
//! pally                       # 进入 TUI
//! pally run "..."             # 一次性任务
//! pally task list|show|resume|abandon
//! pally approval list|grant|deny
//! pally audit [task_id]       # 审计回溯
//! pally policy show|test
//! pally tool <name> <json>
//! pally secret set|check|clear
//! pally device register|list|revoke   # 设备注册与连接票据（P0.12）
//! pally serve                 # 启动本地 IPC（供 NSH 壳连接）
//! pally contract              # 打印 Typed Client API 契约（TS 侧生成用）
//! ```
//!
//! **铁律**：`serve` 与子命令不得复制逻辑——都调同一组 `runtime::*`。

use std::path::PathBuf;
use std::sync::Arc;

use clap::{Parser, Subcommand};

use pally::{api, config, engine, error, policy, runtime, secret, tools};

use config::Config;
use error::Result;
use runtime::Runtime;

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
    /// 跑一次任务（一次性）
    Run {
        /// 任务描述
        prompt: String,
        /// 跳过交互，直接执行（只对 R0/R1 有意义）
        #[arg(long)]
        yes: bool,
    },
    /// 任务操作
    Task {
        #[command(subcommand)]
        cmd: TaskCmd,
    },
    /// 审批操作
    Approval {
        #[command(subcommand)]
        cmd: ApprovalCmd,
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
        cmd: PolicyCmd,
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
        cmd: SecretCmd,
    },
    /// 设备注册与撤销（P0.12 最小控制面）
    Device {
        #[command(subcommand)]
        cmd: DeviceCmd,
    },
    /// 模型与 模型配置导入（P0.13：pi / OpenCode / Codex）
    Model {
        #[command(subcommand)]
        cmd: ModelCmd,
    },
    /// 启动本地 IPC（仅 loopback / UDS）
    Serve {
        /// 监听地址，默认从配置读（127.0.0.1:0）
        #[arg(long)]
        bind: Option<String>,
    },
    /// 打印 Typed Client API 契约（TS 侧类型来源）
    Contract,
    /// 进入 TUI（无参数时的默认行为）
    Tui,
}

#[derive(Subcommand)]
enum TaskCmd {
    List,
    Show {
        id: String,
    },
    /// 人工恢复 `interrupted` 任务（不自动重放）
    Resume {
        id: String,
    },
    /// 放弃 `interrupted` 任务
    Abandon {
        id: String,
    },
}

#[derive(Subcommand)]
enum ApprovalCmd {
    List {
        #[arg(long)]
        task: Option<String>,
    },
    Grant {
        id: String,
    },
    Deny {
        id: String,
        #[arg(long)]
        reason: Option<String>,
    },
}

#[derive(Subcommand)]
enum PolicyCmd {
    /// 打印分级规则
    Show,
    /// 对一条动作试算风险等级（不执行）
    Test {
        /// 动作类别，如 fs.write / net.share / shell.exec
        action: String,
        /// 资源标识
        #[arg(long, default_value = "")]
        resource: String,
        /// 参数 JSON
        #[arg(long, default_value = "{}")]
        params: String,
    },
}

#[derive(Subcommand)]
enum SecretCmd {
    /// 从 stdin 读入并写入 Keychain
    Set,
    /// 只检查有没有配置（不打印明文）
    Check,
    /// 删除
    Clear,
}

#[derive(Subcommand)]
enum ModelCmd {
    /// 扫描本机其他工具的模型配置（结果不含密钥）
    Scan,
    /// 应用一条导入（密钥入 Keychain，写 config.toml）
    Use { id: String },
    /// 当前模型选择
    Show,
}

#[derive(Subcommand)]
enum DeviceCmd {
    /// 注册一台设备（打印一次性 device_secret——只在终端出现这一次）
    Register {
        /// 设备名，如 "iPhone 17"
        name: String,
    },
    /// 列出设备
    List,
    /// 撤销设备（即时生效：它的票据立刻不可用）
    Revoke { id: String },
}

fn main() -> anyhow::Result<()> {
    init_tracing();
    let cli = Cli::parse();
    let rt = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()?;
    rt.block_on(async move { dispatch(cli).await })?;
    Ok(())
}

async fn dispatch(cli: Cli) -> Result<()> {
    let mut cfg = Config::load(cli.data_dir.clone())?;
    if let Some(w) = cli.work_dir.clone() {
        cfg.work_dir = w;
    }
    let offline = cli.offline;

    match cli.cmd {
        None | Some(Cmd::Tui) => tui(cfg, offline).await,

        Some(Cmd::Run { prompt, .. }) => {
            let rt = Runtime::open(cfg)?;
            let task = rt.create_task(&prompt, None)?;
            println!("任务 {} 已创建（queued）", short(&task.id));
            let observer = Arc::new(|ev: engine::LoopEvent| match ev {
                engine::LoopEvent::Delta { text } => print!("{text}"),
                engine::LoopEvent::ToolStarted { tool, .. } => {
                    println!("\n[工具] {tool} …")
                }
                engine::LoopEvent::ToolFinished { tool, ok, .. } => {
                    println!("[工具] {tool} → {}", if ok { "ok" } else { "error" })
                }
                engine::LoopEvent::Failed { error } => eprintln!("\n[失败] {error}"),
                engine::LoopEvent::Finished { .. } => println!(),
                _ => {}
            });
            let done = rt.run_task(&task.id, offline, observer).await?;
            println!("\n任务 {} → {}", short(&done.id), done.state.as_str());
            if let Some(e) = done.last_error {
                eprintln!("错误：{e}");
            }
            Ok(())
        }

        Some(Cmd::Task { cmd }) => {
            let rt = Runtime::open(cfg)?;
            match cmd {
                TaskCmd::List => {
                    let tasks = rt.store.list_tasks()?;
                    if tasks.is_empty() {
                        println!("（没有任务）");
                        return Ok(());
                    }
                    println!("{:<10} {:<16} {:<6} TITLE", "ID", "STATE", "SEQ");
                    for t in tasks {
                        println!(
                            "{:<10} {:<16} {:<6} {}",
                            short(&t.id),
                            t.state.as_str(),
                            t.seq,
                            truncate(&t.title, 48)
                        );
                    }
                    Ok(())
                }
                TaskCmd::Show { id } => {
                    let id = resolve_id(&rt, &id)?;
                    let t = rt
                        .store
                        .get_task(&id)?
                        .ok_or_else(|| error::Error::store("任务不存在"))?;
                    println!("id      : {}", t.id);
                    println!("title   : {}", t.title);
                    println!("state   : {}", t.state);
                    println!("seq     : {}", t.seq);
                    println!("session : {}", t.session_id.unwrap_or_default());
                    println!("error   : {}", t.last_error.unwrap_or_default());
                    Ok(())
                }
                TaskCmd::Resume { id } => {
                    let id = resolve_id(&rt, &id)?;
                    let t = rt.resume(&id)?;
                    println!("任务 {} 已恢复为 {}", short(&t.id), t.state);
                    Ok(())
                }
                TaskCmd::Abandon { id } => {
                    let id = resolve_id(&rt, &id)?;
                    let t = rt.abandon(&id)?;
                    println!("任务 {} 已 {}", short(&t.id), t.state);
                    Ok(())
                }
            }
        }

        Some(Cmd::Approval { cmd }) => {
            let rt = Runtime::open(cfg)?;
            match cmd {
                ApprovalCmd::List { task } => {
                    let list = match task {
                        Some(t) => {
                            let id = resolve_id(&rt, &t)?;
                            rt.approvals.pending(&id)?
                        }
                        None => rt.approvals.pending("%")?,
                    };
                    if list.is_empty() {
                        println!("（没有待审批）");
                        return Ok(());
                    }
                    for a in list {
                        println!(
                            "{} {} {} {}  过期={}",
                            short(&a.id),
                            a.risk.as_str(),
                            a.action,
                            a.resource,
                            fmt_time(a.expires_at)
                        );
                    }
                    Ok(())
                }
                ApprovalCmd::Grant { id } => {
                    let id = resolve_id_approval(&rt, &id)?;
                    let ap = rt
                        .approvals
                        .get(&id)?
                        .ok_or_else(|| error::Error::approval("审批请求不存在"))?;
                    // 终端审批 = 用「存库哈希」复核，客户端无法改写。
                    rt.approvals
                        .approve_with_hash(&ap.id, &ap.params_hash, now_ms())?;
                    println!("已批准 {}", short(&ap.id));

                    // 从 waiting_approval / interrupted 回到 running
                    // （崩溃残留也要先显式恢复，不自动重放副作用）。
                    match rt.store.get_task(&ap.task_id)?.map(|t| t.state) {
                        Some(runtime::task::TaskState::Interrupted)
                        | Some(runtime::task::TaskState::WaitingApproval) => {
                            let _ = rt
                                .store
                                .transition(&ap.task_id, runtime::task::TaskState::Running);
                        }
                        _ => {}
                    }

                    // 真正执行那次被挡住的调用（跨进程也能执行）。
                    if let Some((task_id, tool, resource, params)) =
                        rt.store.take_pending_exec(&ap.id)?
                    {
                        let task = rt
                            .store
                            .get_task(&task_id)?
                            .ok_or_else(|| error::Error::store("任务不存在"))?;
                        match rt
                            .executor
                            .execute_approved(
                                &task,
                                tools::ExecRequest {
                                    tool: tool.clone(),
                                    params,
                                    resource,
                                    action: None,
                                },
                                &ap.id,
                            )
                            .await?
                        {
                            tools::ExecOutcome::Done { text, .. } => {
                                println!("执行 {} 完成：{}", tool, truncate(&text, 200));
                                let _ = rt
                                    .store
                                    .transition(&task_id, runtime::task::TaskState::Succeeded);
                            }
                            other => println!("执行结果：{other:?}"),
                        }
                    }
                    Ok(())
                }
                ApprovalCmd::Deny { id, reason } => {
                    let id = resolve_id_approval(&rt, &id)?;
                    let ap = rt
                        .approvals
                        .get(&id)?
                        .ok_or_else(|| error::Error::approval("审批请求不存在"))?;
                    rt.approvals.deny(&ap.id, reason.as_deref(), now_ms())?;
                    let _ = rt
                        .store
                        .transition(&ap.task_id, runtime::task::TaskState::Rejected);
                    println!("已拒绝 {}", short(&ap.id));
                    Ok(())
                }
            }
        }

        Some(Cmd::Audit { task_id, after }) => {
            let rt = Runtime::open(cfg)?;
            let id = match task_id {
                Some(t) => resolve_id(&rt, &t)?,
                None => match rt.store.list_tasks()?.into_iter().next() {
                    Some(t) => t.id,
                    None => {
                        println!("（没有任务）");
                        return Ok(());
                    }
                },
            };
            for e in rt.store.events(&id, after)? {
                println!(
                    "{:<6} {:<13} {:<20} {}",
                    e.seq,
                    fmt_time(e.created_at),
                    api::EventView::from(&e).kind,
                    truncate(&e.kind.to_string(), 90)
                );
            }
            Ok(())
        }

        Some(Cmd::Policy { cmd }) => match cmd {
            PolicyCmd::Show => {
                println!("{}", policy_table());
                Ok(())
            }
            PolicyCmd::Test {
                action,
                resource,
                params,
            } => {
                let rt = Runtime::open(cfg)?;
                let params: serde_json::Value = serde_json::from_str(&params)
                    .map_err(|e| error::Error::config(format!("参数不是合法 JSON：{e}")))?;
                let a = policy::Action::new(action, resource, params);
                let d = rt.evaluate(&tools::ExecRequest {
                    tool: "probe".into(),
                    params: serde_json::Value::Null,
                    resource: a.resource.clone(),
                    action: Some(a.action.clone()),
                });
                println!("风险等级 : {}", d.risk.as_str());
                println!("直接执行 : {}", if d.allowed { "是" } else { "否" });
                println!("需要审批 : {}", if d.needs_approval { "是" } else { "否" });
                println!(
                    "二次认证 : {}",
                    if d.requires_second_factor {
                        "是"
                    } else {
                        "否"
                    }
                );
                println!("参数哈希 : {}", a.parameters_hash());
                println!("理由     : {}", d.reason);
                Ok(())
            }
        },

        Some(Cmd::Tool {
            name,
            params,
            resource,
            task,
        }) => {
            let rt = Runtime::open(cfg)?;
            let task_id = match task {
                Some(t) => resolve_id(&rt, &t)?,
                None => rt.create_task(&format!("tool:{name}"), None)?.id,
            };
            let params: serde_json::Value = serde_json::from_str(&params)
                .map_err(|e| error::Error::config(format!("参数不是合法 JSON：{e}")))?;
            let out = rt
                .exec_tool(
                    &task_id,
                    tools::ExecRequest {
                        tool: name.clone(),
                        params,
                        resource,
                        action: None,
                    },
                )
                .await?;
            match out {
                tools::ExecOutcome::Done {
                    text, from_cache, ..
                } => {
                    println!("{text}");
                    if from_cache {
                        eprintln!("（幂等命中：这次没有重复产生副作用）");
                    }
                    // 一次性工具调用 = 一次完整任务，落到终态。
                    let _ = rt
                        .store
                        .transition(&task_id, runtime::task::TaskState::Succeeded);
                }
                tools::ExecOutcome::WaitingApproval { approval_id, risk } => {
                    println!(
                        "停在审批闸门（{}）。审批 id = {}。用 `pally approval grant {}` 批准。",
                        risk.as_str(),
                        short(&approval_id),
                        short(&approval_id)
                    );
                }
                tools::ExecOutcome::Denied { reason } => {
                    println!("策略拒绝：{reason}");
                }
            }
            Ok(())
        }

        Some(Cmd::Secret { cmd }) => {
            let s = secret::Store::open(secret::SecretKind::ModelApiKey)?;
            match cmd {
                SecretCmd::Set => {
                    let mut buf = String::new();
                    eprintln!("粘贴 API Key 后回车（不会回显到日志）：");
                    std::io::stdin().read_line(&mut buf)?;
                    s.set(secret::SecretKind::ModelApiKey, buf.trim())?;
                    println!(
                        "已写入 {}。",
                        if s.is_keychain() {
                            "OS Keychain"
                        } else {
                            "进程内存（本机无 Keychain）"
                        }
                    );
                    Ok(())
                }
                SecretCmd::Check => {
                    match s.get(secret::SecretKind::ModelApiKey)? {
                        Some(v) => println!("已配置（长度 {}，不打印明文）", v.len()),
                        None => println!("未配置"),
                    }
                    Ok(())
                }
                SecretCmd::Clear => {
                    s.delete()?;
                    println!("已删除");
                    Ok(())
                }
            }
        }

        Some(Cmd::Device { cmd }) => {
            let rt = Runtime::open(cfg)?;
            match cmd {
                DeviceCmd::Register { name } => {
                    let (record, secret) = rt.register_device(&name)?;
                    println!("已注册设备 {}（{}）", record.id, record.name);
                    println!("device_secret（只显示这一次，请立即交给设备）：");
                    println!("{secret}");
                    println!();
                    println!(
                        "设备侧凭它调 POST /v1/auth/ticket 换短期票据（{} 分钟）即可连接本 CLI。",
                        runtime::TICKET_TTL_SECS / 60
                    );
                    Ok(())
                }
                DeviceCmd::List => {
                    let list = rt.list_devices()?;
                    if list.is_empty() {
                        println!("（没有注册过设备）");
                        return Ok(());
                    }
                    println!("{:<22} {:<16} {:<10} NAME", "ID", "REGISTERED", "STATUS");
                    for d in list {
                        println!(
                            "{:<22} {:<16} {:<10} {}",
                            d.id,
                            fmt_time(d.created_at),
                            if d.active() { "active" } else { "revoked" },
                            d.name
                        );
                    }
                    Ok(())
                }
                DeviceCmd::Revoke { id } => {
                    rt.revoke_device(&id)?;
                    println!("已撤销 {id}（它的票据即刻全部失效）");
                    Ok(())
                }
            }
        }

        Some(Cmd::Model { cmd }) => {
            let rt = Runtime::open(cfg)?;
            match cmd {
                ModelCmd::Scan => {
                    let items = rt.scan_model_imports()?;
                    if items.is_empty() {
                        println!("（本机没找到可导入的模型配置）");
                        return Ok(());
                    }
                    println!("{:<24} {:<10} {:<20} {:<34} KEY", "ID", "SOURCE", "PROVIDER", "MODEL");
                    for c in items {
                        println!(
                            "{:<24} {:<10} {:<20} {:<34} {}",
                            c.id,
                            c.source,
                            truncate(&c.provider, 20),
                            truncate(&c.model, 34),
                            if c.has_key { "√" } else { "×" }
                        );
                    }
                    Ok(())
                }
                ModelCmd::Use { id } => {
                    let sel = rt.apply_model_import(&id)?;
                    println!(
                        "已导入：{} @ {}（{}）",
                        sel.id,
                        sel.base_url.unwrap_or_else(|| "(官方端点)".into()),
                        sel.provider
                    );
                    println!("正在运行的 `pally serve` 已即时生效；新进程读 config.toml 同样生效。");
                    Ok(())
                }
                ModelCmd::Show => {
                    let sel = rt.model_selection();
                    println!("provider : {}", sel.provider);
                    println!("model    : {}", sel.id);
                    println!(
                        "endpoint : {}",
                        sel.base_url.unwrap_or_else(|| "(官方端点)".into())
                    );
                    Ok(())
                }
            }
        }

        Some(Cmd::Serve { bind }) => {
            if let Some(b) = bind {
                cfg.bind = b;
            }
            let bind = cfg.bind.clone();
            let rt = Arc::new(Runtime::open(cfg)?);
            api::server::Server::new(rt).serve(&bind).await?;
            Ok(())
        }

        Some(Cmd::Contract) => {
            println!("{}", api::server::contract_skeleton());
            Ok(())
        }
    }
}

/// TUI 入口：P0 阶段用干净的终端交互，不引第三方 TUI 依赖。
///
/// 交互协议：一行输入 = 一个任务；`/approve <id>`、`/deny <id>`、`/tasks`、`/audit`、`/quit`。
async fn tui(cfg: Config, offline: bool) -> Result<()> {
    let rt = Runtime::open(cfg)?;
    println!(
        "pally {} —— 终端交互（输入任务描述，/help 看命令）",
        env!("CARGO_PKG_VERSION")
    );
    if offline {
        println!("（离线模式：使用 faux provider，不会调用模型 API）");
    }
    let mut line = String::new();
    loop {
        print!("pally> ");
        use std::io::Write;
        std::io::stdout().flush()?;
        line.clear();
        if std::io::stdin().read_line(&mut line)? == 0 {
            break;
        }
        let input = line.trim();
        if input.is_empty() {
            continue;
        }
        match input {
            "/quit" | "/q" | "exit" => break,
            "/help" => {
                println!(
                    "/tasks            列出任务\n/audit <id>       审计回溯\n/approval <id>    查看审批\n/approve <id>     批准\n/deny <id>        拒绝\n/resume <id>      恢复 interrupted\n/quit            退出\n其余输入当作任务描述"
                );
                continue;
            }
            "/tasks" => {
                for t in rt.store.list_tasks()? {
                    println!(
                        "{}  {:<16} {}",
                        short(&t.id),
                        t.state.as_str(),
                        truncate(&t.title, 50)
                    );
                }
                continue;
            }
            _ => {}
        }
        if let Some(rest) = input.strip_prefix("/approve ") {
            let id = resolve_id_approval(&rt, rest.trim())?;
            let ap = rt
                .approvals
                .get(&id)?
                .ok_or_else(|| error::Error::approval("不存在"))?;
            rt.approvals
                .approve_with_hash(&ap.id, &ap.params_hash, now_ms())?;
            println!("已批准 {}", short(&ap.id));
            continue;
        }
        if let Some(rest) = input.strip_prefix("/deny ") {
            let id = resolve_id_approval(&rt, rest.trim())?;
            rt.approvals.deny(&id, Some("用户在终端拒绝"), now_ms())?;
            println!("已拒绝 {}", short(&id));
            continue;
        }
        if let Some(rest) = input.strip_prefix("/audit") {
            let rest = rest.trim();
            let id = if rest.is_empty() {
                rt.store.list_tasks()?.into_iter().next().map(|t| t.id)
            } else {
                Some(resolve_id(&rt, rest)?)
            };
            if let Some(id) = id {
                for e in rt.store.events(&id, None)? {
                    println!(
                        "  {:<4} {:<13} {}",
                        e.seq,
                        fmt_time(e.created_at),
                        truncate(&e.kind.to_string(), 80)
                    );
                }
            }
            continue;
        }
        if let Some(rest) = input.strip_prefix("/resume ") {
            let id = resolve_id(&rt, rest.trim())?;
            let t = rt.resume(&id)?;
            println!("{} → {}", short(&t.id), t.state);
            continue;
        }

        // 普通输入 = 任务
        let task = rt.create_task(input, None)?;
        println!("任务 {} 已创建，开始执行…", short(&task.id));
        let observer = Arc::new(|ev: engine::LoopEvent| match ev {
            engine::LoopEvent::Delta { text } => print!("{text}"),
            engine::LoopEvent::ToolStarted { tool, .. } => println!("\n[工具] {tool} …"),
            engine::LoopEvent::ToolFinished { tool, ok, .. } => {
                println!("[工具] {tool} → {}", if ok { "ok" } else { "error" })
            }
            engine::LoopEvent::Failed { error } => eprintln!("\n[失败] {error}"),
            engine::LoopEvent::Finished { .. } => println!(),
            _ => {}
        });
        let done = rt.run_task(&task.id, offline, observer).await?;
        println!("→ {}\n", done.state.as_str());
        for a in rt.approvals.pending(&done.id)? {
            println!(
                "需要你确认：{} {} {}（审批 {}）",
                a.risk.as_str(),
                a.action,
                a.resource,
                short(&a.id)
            );
        }
    }
    Ok(())
}

// ---------- 小工具 ----------

fn init_tracing() {
    use tracing_subscriber::EnvFilter;
    let filter =
        EnvFilter::try_from_env("PALLY_LOG").unwrap_or_else(|_| EnvFilter::new("pally=info,warn"));
    // 写出前统一过一遍脱敏层（P0.6：日志不落密钥与正文）。
    let _ = tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(false)
        .with_writer(pally::logging::RedactingMakeWriter::default())
        .try_init();
}

fn short(id: &str) -> String {
    // UUIDv7 前 48 位是毫秒时间戳，取前缀会撞；取尾部 8 位才唯一。
    let chars: Vec<char> = id.chars().collect();
    let start = chars.len().saturating_sub(8);
    chars[start..].iter().collect()
}

fn truncate(s: &str, n: usize) -> String {
    if s.chars().count() <= n {
        return s.to_string();
    }
    let cut: String = s.chars().take(n).collect();
    format!("{cut}…")
}

fn fmt_time(ms: i64) -> String {
    if ms <= 0 {
        return "-".into();
    }
    chrono::DateTime::from_timestamp_millis(ms)
        .map(|d| d.format("%m-%d %H:%M:%S").to_string())
        .unwrap_or_else(|| "-".into())
}

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// 允许用短 id（前 8 位）指代任务。
fn resolve_id(rt: &Runtime, given: &str) -> Result<String> {
    let all = rt.store.list_tasks()?;
    if let Some(t) = all.iter().find(|t| t.id == given) {
        return Ok(t.id.clone());
    }
    let matches: Vec<_> = all.iter().filter(|t| t.id.contains(given)).collect();
    match matches.len() {
        0 => Err(error::Error::store(format!("找不到任务：{given}"))),
        1 => Ok(matches[0].id.clone()),
        _ => Err(error::Error::store(format!(
            "id 片段 {given} 命中多个任务，请写长一点"
        ))),
    }
}

/// 审批 id 解析：接受完整 id，或**任意唯一片段**（终端里显示的是尾部 8 位）。
fn resolve_id_approval(rt: &Runtime, given: &str) -> Result<String> {
    let all = rt.approvals.pending("%")?;
    if let Some(a) = all.iter().find(|a| a.id == given) {
        return Ok(a.id.clone());
    }
    let matches: Vec<_> = all.iter().filter(|a| a.id.contains(given)).collect();
    match matches.len() {
        0 => Err(error::Error::approval(format!("找不到待审批：{given}"))),
        1 => Ok(matches[0].id.clone()),
        _ => Err(error::Error::approval("id 片段命中多个审批，请写长一点")),
    }
}

fn policy_table() -> &'static str {
    r#"风险分级（由 Policy Engine 确定性判定，不由模型决定）

  R0  只读低风险      fs.read / fs.list / fs.grep / fs.find / audit.*
                      → 已有权限内自动执行
  R1  可逆本地操作    fs.write / fs.edit / shell.exec / connector.read
                      → 按配置自动执行，留审计
  R2  对外披露/通信   net.share / federation.send / calendar.write / mail.send
                      → 默认逐次确认；仅窄范围持续规则可自动
  R3  高影响副作用    key.* / device.* / approval.* / grant.* / payment.*
                      → 逐次强确认，部分要求二次认证

动态上调（敏感性 / 对象 / 可逆性）：
  · 命中 secret / credential / .env / id_rsa / token  → R3
  · 命中 rm -rf / mkfs / drop table 等不可逆操作       → R3
  · 资源位于系统目录（/etc /usr /System）              → 至少 R2
  · shell.exec 默认为 R3（任意命令）

不可下调：工具声明只影响自身，策略引擎只会持平或上调。"#
}
