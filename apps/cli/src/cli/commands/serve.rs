//! `pally serve` 与 `pally contract` —— 本地 IPC 启动与契约打印。

use std::sync::Arc;

use crate::api;
use crate::config::Config;
use crate::error::Result;
use crate::runtime::Runtime;

/// 启动本地 IPC（**仅 loopback TCP**；UDS 是 PRD 允许的另一形态，当前未实现）；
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
    // Relay 基址先落进 config（联邦投递要用同一条隧道），再开 Runtime。
    let relay = relay.or_else(|| std::env::var("PALLY_RELAY_URL").ok());
    if relay.is_some() {
        cfg.relay = relay.clone();
    }
    let bind = cfg.bind.clone();
    let rt = Arc::new(Runtime::open(cfg)?);

    // Relay 出站端（P1.2）：CLI 主动出站连 Relay，把远端客户端的请求
    // 转给本进程的 loopback IPC。Relay 不可达不影响本地闭环（退避重连）。
    if let Some(relay_url) = relay.clone() {
        // 先把 agent 身份落盘，再起出站端：发现文件 `ipc.json` 的
        // `relay.agent_device_id` 与出站端注册用的必须是同一个 id。
        crate::relay_agent::agent_device_id(&rt.config)?;
        let rt2 = rt.clone();
        tokio::spawn(async move {
            if let Err(e) = crate::relay_agent::run(rt2, relay_url).await {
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

/// 打印 Typed Client API 契约（TS 侧类型来源）。
pub fn print_contract() {
    println!("{}", api::server::contract_skeleton());
}
