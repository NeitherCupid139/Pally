//! `pally serve` 与 `pally contract` —— 本地 IPC 启动与契约打印。

use std::fs::File;
use std::path::Path;
use std::sync::Arc;

use crate::api;
use crate::config::Config;
use crate::error::{Error, Result};
use crate::runtime::Runtime;

/// 启动本地 IPC（loopback TCP，或以 `/` 开头的 UDS 路径 → UDS + loopback TCP 转发）；
/// `relay` 给出时同时启动 Relay 出站端。
pub async fn run(
    mut cfg: Config,
    bind: Option<String>,
    relay: Option<String>,
    offline: bool,
) -> Result<()> {
    if let Some(b) = bind {
        cfg.bind = b;
    }
    // `Config::load` 校验的是默认 bind；`--bind` 覆盖后必须再校验一次，
    // 否则 `pally serve --bind 192.168.1.10:8787` 会绕过 loopback 白名单。
    crate::config::Config::validate_bind(&cfg.bind)?;
    // Relay 基址先落进 config（联邦投递要用同一条隧道），再开 Runtime。
    let relay = resolve_relay(relay, std::env::var("PALLY_RELAY_URL").ok());
    if let Some(url) = &relay {
        cfg.relay = Some(url.clone());
    }
    let bind = cfg.bind.clone();

    // 实例锁必须在开运行时、写发现文件之前拿到：`data_dir/ipc.json` 是单槽的，
    // 同一数据目录的第二个 `pally serve` 会把地址覆盖成自己的端口；它一退出
    // （崩溃 / Ctrl-C），文件就指向死端口，宿主壳永远连不上。
    let _instance = lock_instance(&cfg.data_dir)?;
    let rt = Arc::new(Runtime::open(cfg)?);
    // 委派子任务（delegate_task）的离线标记与 serve 同源：faux 模式下
    // 子任务也走 faux，不会在无 Key 的机器上偷跑真实 provider。
    rt.set_offline(offline);

    // Relay 出站端（P1.2）：CLI 主动出站连 Relay，把远端客户端的请求
    // 转给本进程的 loopback IPC。Relay 不可达不影响本地闭环（退避重连）。
    if let Some(relay_url) = relay.clone() {
        // 先把 agent 身份落盘，再起出站端：发现文件 `ipc.json` 的
        // `relay.agent_device_id` 与出站端注册用的必须是同一个 id。
        crate::relay_agent::agent_device_id(&rt.config)?;
        rt.relay_state.store(
            crate::relay_agent::STATUS_CONNECTING,
            std::sync::atomic::Ordering::Relaxed,
        );
        let rt2 = rt.clone();
        tokio::spawn(async move {
            let error_state = rt2.clone();
            if let Err(e) = crate::relay_agent::run(rt2, relay_url).await {
                error_state.relay_state.store(
                    crate::relay_agent::STATUS_FAILED,
                    std::sync::atomic::Ordering::Relaxed,
                );
                tracing::error!(target: "pally::relay", "Relay 出站端退出：{e}");
            }
        });
    }

    // 主动服务与 IPC connector 端点共用同一份授权：断开后主动轮询也停。
    crate::proactive::set_connectors(Arc::clone(&rt.connectors));
    // 主动服务调度器（P1.4/P1.5）：config.toml [proactive] enabled = true 才轮询。
    if rt.config.proactive.enabled {
        crate::proactive::set_mail_watch(rt.config.proactive.mail_watch.clone());
        // 内建 Source + 插件 Source 同一条流水线（ADR-0014）。
        let mut sources = crate::proactive::default_sources();
        sources.extend(crate::plugin::installed().sources());
        crate::proactive::spawn(rt.clone(), sources);
    }

    // agent-browser 观察面（ADR-0027：会话发现 + 截屏流落盘，供面板与画中画）。
    // 未安装 agent-browser 时静默空转，sessions 恒空。
    crate::browser::spawn_watch(rt.config.data_dir.clone());
    // agent-desktop 观察面（ADR-0030：目标提取 + 逐帧截图落盘）。未装静默空转。
    crate::desktop::spawn_watch(rt.config.data_dir.clone());
    // 定时任务轮询器（v39）：按分钟级 Cron 触发已启用的定时任务，走正常策略与审批闸门。
    crate::runtime::scheduler::spawn_cron_ticker(rt.clone());

    // `pally serve --offline`：离线模式必须传给 API 层，否则 IPC 触发的任务
    // 仍走真实 provider（无 Key 直接失败），标志形同虚设。
    // 插件生命周期：运行时就绪、开始监听之前（ADR-0014）。失败即不起服务。
    crate::plugin::installed()
        .on_serve_start(rt.clone())
        .await?;
    api::server::Server::new(rt)
        .with_offline(offline)
        .serve(&bind)
        .await?;
    Ok(())
}

/// Relay 基址：命令行优先于环境变量；空串一律当「未配置」。
///
/// `.env` 模板里通常留着 `PALLY_RELAY_URL=`（空值 = 不启用），当它是普通字符串
/// 就会起一条连向空 URL 的出站端，日志里刷「Relay URL 非法」并无限重试。
fn resolve_relay(cli: Option<String>, env: Option<String>) -> Option<String> {
    let clean = |v: String| {
        let trimmed = v.trim().to_string();
        (!trimmed.is_empty()).then_some(trimmed)
    };
    cli.and_then(clean).or_else(|| env.and_then(clean))
}

/// 独占实例锁：同一 `data_dir` 只允许一个 `pally serve`。
///
/// 发现文件 `ipc.json` 只有一份：第二个实例覆盖后若先退出，宿主壳读到的
/// 就是死端口——界面停在「本机运行时不可用」，真正活着的实例无人知道。
/// 锁在进程存活期间一直持有（`flock`，随 fd 关闭自动释放，崩溃也不会残留）。
#[cfg(unix)]
fn lock_instance(data_dir: &Path) -> Result<Option<File>> {
    use std::os::unix::fs::OpenOptionsExt;
    use std::os::unix::io::AsRawFd;

    std::fs::create_dir_all(data_dir)
        .map_err(|e| Error::config(format!("无法创建数据目录 {}：{e}", data_dir.display())))?;
    let path = data_dir.join("ipc.lock");
    let file = std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .mode(0o600)
        .open(&path)
        .map_err(|e| Error::config(format!("无法打开实例锁 {}：{e}", path.display())))?;
    if unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) } == 0 {
        return Ok(Some(file));
    }
    let err = std::io::Error::last_os_error();
    if err.kind() != std::io::ErrorKind::WouldBlock {
        return Err(Error::config(format!(
            "实例锁 {} 加锁失败：{err}",
            path.display()
        )));
    }
    // 占用者地址：发现文件由持有锁的实例写，正常情况下就是它。
    let holder = std::fs::read_to_string(data_dir.join("ipc.json"))
        .ok()
        .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
        .and_then(|v| v["addr"].as_str().map(str::to_string));
    Err(Error::config(match holder {
        Some(addr) => format!(
            "同一数据目录已有一个 `pally serve` 在跑（{addr}）；先停掉它，或用 PALLY_DATA_DIR 另起一个数据目录"
        ),
        None => "同一数据目录已有一个 `pally serve` 在跑；先停掉它，或用 PALLY_DATA_DIR 另起一个数据目录"
            .to_string(),
    }))
}

/// 非 Unix 平台没有 `flock`：不提供实例互斥（发现文件仍会被覆盖）。
#[cfg(not(unix))]
fn lock_instance(_data_dir: &Path) -> Result<Option<File>> {
    Ok(None)
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn second_serve_on_the_same_data_dir_is_refused() {
        let dir = tempfile::tempdir().expect("tempdir");
        let first = lock_instance(dir.path()).expect("first lock");
        let err = lock_instance(dir.path()).expect_err("second lock must fail");
        assert!(err.to_string().contains("已有一个 `pally serve`"), "{err}");
        drop(first);
        lock_instance(dir.path()).expect("lock released with its holder");
    }

    // `.env` 里留空的 `PALLY_RELAY_URL=` 不能当成「配了空地址」：那会起一条连向
    // 空 URL 的出站端，日志刷「Relay URL 非法」并无限重试。
    #[test]
    fn empty_relay_means_disabled() {
        assert_eq!(resolve_relay(None, Some(String::new())), None);
        assert_eq!(resolve_relay(None, Some("   ".into())), None);
        assert_eq!(resolve_relay(Some(String::new()), None), None);
        assert_eq!(
            resolve_relay(None, Some(" wss://relay ".into())).as_deref(),
            Some("wss://relay")
        );
        // 命令行优先；命令行是空值时回落到环境变量。
        assert_eq!(
            resolve_relay(Some("wss://cli".into()), Some("wss://env".into())).as_deref(),
            Some("wss://cli")
        );
        assert_eq!(
            resolve_relay(Some(String::new()), Some("wss://env".into())).as_deref(),
            Some("wss://env")
        );
    }
}

/// 打印 Typed Client API 契约（TS 侧类型来源）。
pub fn print_contract() {
    println!("{}", api::server::contract_skeleton());
}
