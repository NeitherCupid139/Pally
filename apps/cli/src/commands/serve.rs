//! `pally serve` 与 `pally contract` —— 本地 IPC 启动与契约打印。

use std::sync::Arc;

use pally::api;
use pally::config::Config;
use pally::error::Result;
use pally::runtime::Runtime;

/// 启动本地 IPC（仅 loopback / UDS）。
pub async fn run(mut cfg: Config, bind: Option<String>) -> Result<()> {
    if let Some(b) = bind {
        cfg.bind = b;
    }
    let bind = cfg.bind.clone();
    let rt = Arc::new(Runtime::open(cfg)?);
    api::server::Server::new(rt).serve(&bind).await?;
    Ok(())
}

/// 打印 Typed Client API 契约（TS 侧类型来源）。
pub fn print_contract() {
    println!("{}", api::server::contract_skeleton());
}
