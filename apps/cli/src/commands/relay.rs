//! `pally relay probe` —— 直连可行性探测（P3.3 实验）。
//!
//! **这是实验工具，不是承诺**：它测量「同一台机器上，经 Relay 隧道的一次
//! 往返」与「直接 loopback 的一次往返」的延迟差，给出「若 P2P 直连成立，
//! 能省掉多少中转延迟」的**上界参考**。
//!
//! 口径：
//! - loopback 基线：直连本机 IPC（不经过 Relay）。
//! - 隧道往返：经 Relay 的 `/c/<agent>/v1/health`（真实出站长连接 + 隧道）。
//! - 两者都是本地模拟环境，**不能外推为生产网络延迟**（与
//!   `docs/COST-MODEL.md` §3 同一纪律）。
//!
//! 退出标准（P3.3「Relay 成本数据可用」）：本工具产出延迟与吞吐数据；
//! 真实成本仍需真云账单（`COST-MODEL.md` §4 列了缺口）。

use std::time::Instant;

use clap::Subcommand;

use pally::config::Config;
use pally::error::{Error, Result};
use pally::runtime::Runtime;

#[derive(Subcommand)]
pub enum RelayCmd {
    /// 探测：loopback 基线 vs 经 Relay 隧道的往返延迟（P3.3 实验）
    Probe {
        /// 采样次数（默认 20）
        #[arg(long, default_value_t = 20)]
        samples: usize,
    },
}

pub async fn run(cfg: Config, cmd: RelayCmd) -> Result<()> {
    match cmd {
        RelayCmd::Probe { samples } => probe(cfg, samples.clamp(1, 500)).await,
    }
}

async fn probe(cfg: Config, samples: usize) -> Result<()> {
    let rt = Runtime::open(cfg)?;
    let Some(relay) = rt.config.relay_base() else {
        return Err(Error::config(
            "未配置 Relay（`pally serve --relay <url>` 或 PALLY_RELAY_URL）",
        ));
    };
    let http_base = if let Some(rest) = relay.strip_prefix("wss://") {
        format!("https://{rest}")
    } else if let Some(rest) = relay.strip_prefix("ws://") {
        format!("http://{rest}")
    } else {
        relay.clone()
    };
    let agent = rt.config.local_device_id();
    let token = rt.instance_token.clone();
    let client = reqwest::Client::new();

    // loopback 基线：用发现文件里的**实际**监听地址（bind 可能是 :0 随机端口）。
    let discovery = std::fs::read_to_string(rt.config.data_dir.join("ipc.json"))
        .ok()
        .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
        .and_then(|v| v["addr"].as_str().map(str::to_string))
        .unwrap_or_else(|| rt.config.bind.clone());
    let local_url = format!("http://{discovery}/v1/health");
    let base = measure(&client, &local_url, &token, samples).await?;

    // 隧道往返（经 Relay → 对端 agent → 本地 IPC）。
    let tunnel_url = format!("{}/c/{}/v1/health", http_base.trim_end_matches('/'), agent);
    let tunnel = measure(&client, &tunnel_url, &token, samples).await?;

    println!("采样 {samples} 次（本地模拟环境，非生产网络数据）");
    println!(
        "loopback 基线   P50 {:>6.2}ms  P95 {:>6.2}ms",
        base.p50_ms, base.p95_ms
    );
    println!(
        "经 Relay 隧道   P50 {:>6.2}ms  P95 {:>6.2}ms",
        tunnel.p50_ms, tunnel.p95_ms
    );
    let overhead = tunnel.p50_ms - base.p50_ms;
    println!(
        "隧道附加延迟    P50 {:>6.2}ms  （P2P 直连若成立，可省下这一层）",
        overhead
    );
    println!();
    println!("口径：本地 wrangler/loopback 模拟，**不可外推为生产延迟**；");
    println!("真实 Relay 成本仍需真云账单（docs/COST-MODEL.md §4）。");
    Ok(())
}

struct Stats {
    p50_ms: f64,
    p95_ms: f64,
}

async fn measure(
    client: &reqwest::Client,
    url: &str,
    token: &str,
    samples: usize,
) -> Result<Stats> {
    let mut lat: Vec<f64> = Vec::with_capacity(samples);
    for _ in 0..samples {
        let t0 = Instant::now();
        let resp = client
            .get(url)
            .header("x-pally-token", token)
            .timeout(std::time::Duration::from_secs(10))
            .send()
            .await
            .map_err(|e| Error::config(format!("探测请求失败：{e}")))?;
        let _ = resp.bytes().await;
        lat.push(t0.elapsed().as_secs_f64() * 1000.0);
    }
    lat.sort_by(|a, b| a.partial_cmp(b).expect("延迟非 NaN"));
    Ok(Stats {
        p50_ms: lat[lat.len() / 2],
        p95_ms: lat[(lat.len() as f64 * 0.95) as usize % lat.len()],
    })
}
