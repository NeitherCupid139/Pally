//! `pally relay assess` —— P3.4「Relay 迁 Rust」的判据核对（ADR-0010）。
//!
//! **这是判据核对工具，不是迁移建议器**：它按 ADR-0010 的 C1–C4 逐条列出
//! 「已满足 / 未触发 / 缺数据」，缺数据时**不臆测**结论。
//!
//! 数据来源：
//! - C1：真云 Workers/D1/DO 月账单 vs 自托管月成本 —— **仓库外**（需用户提供
//!   `cloudflare_bill_usd` / `self_hosted_cost_usd` / `billing_months`）。
//! - C2：能力缺口 —— 由调用方声明（`--capability-gap`）。
//! - C3：合规/隐私 —— 由调用方声明（`--compliance-blocker`）。
//! - C4：迁移范围 —— 由调用方声明（`--migration-plan`）。
//!
//! 延迟**不是**判据（ADR-0010）：本工具可复现 `relay probe` 的隧道附加延迟
//! 并明确标注「不参与判据」，避免把「Rust 更快」当成迁移理由。

use clap::Subcommand;

use pally::config::Config;
use pally::error::Result;

#[derive(Subcommand)]
pub enum RelayCmd {
    /// 探测：loopback 基线 vs 经 Relay 隧道的往返延迟（P3.3 实验）
    Probe {
        /// 采样次数
        #[arg(long, default_value_t = 20)]
        samples: usize,
    },
    /// NAT 映射行为探测（STUN Binding；P3.3 直连/打洞可行性的前置分类）
    Nat {
        /// STUN 服务器 host:port，可重复；缺省为三台公共服务器
        #[arg(long = "server")]
        servers: Vec<String>,
        /// 每台服务器等待应答的超时（毫秒）
        #[arg(long, default_value_t = 3000)]
        timeout_ms: u64,
        /// 以 JSON 输出完整报告（便于记录到 MATRIX / RUNBOOK）
        #[arg(long)]
        json: bool,
        /// 把探测 socket 绑到指定网卡（如 en0）：绕开代理 TUN 的默认路由测物理网络；
        /// 此时系统解析器可能返回 fake-IP，服务器请用真实 IP 指定
        #[arg(long)]
        interface: Option<String>,
    },
    /// 判据核对：按 ADR-0010 的 C1–C4 评估「是否该把 Relay 迁到 Rust」（P3.4）
    Assess {
        /// 真云 Workers/D1/DO 上月账单（美元）。缺数据则 C1 判「缺数据」。
        #[arg(long)]
        cloudflare_bill_usd: Option<f64>,
        /// 自托管 Relay 的全包月成本（美元：机器 + 域名 + 带宽）。
        #[arg(long)]
        self_hosted_cost_usd: Option<f64>,
        /// 已连续实测的计费月数（C1 要求 ≥ 2）。
        #[arg(long, default_value_t = 0)]
        billing_months: u32,
        /// 声明存在 Workers/DO 无法提供的能力缺口（C2）。
        #[arg(long)]
        capability_gap: bool,
        /// 声明中转层构成合规/隐私瓶颈（C3）。
        #[arg(long)]
        compliance_blocker: bool,
        /// 声明已有迁移范围与回归验证方案（C4）。
        #[arg(long)]
        migration_plan: bool,
    },
}

/// 单条判据的核对结果。
struct Criterion {
    id: &'static str,
    title: &'static str,
    /// `satisfied` 已满足 / `not_triggered` 未触发 / `missing_data` 缺数据。
    verdict: &'static str,
    detail: String,
}

pub async fn run(cfg: Config, cmd: RelayCmd) -> Result<()> {
    match cmd {
        RelayCmd::Probe { samples } => probe(cfg, samples.clamp(1, 500)).await,
        RelayCmd::Nat {
            servers,
            timeout_ms,
            json,
            interface,
        } => nat(servers, timeout_ms.clamp(200, 30_000), json, interface).await,
        RelayCmd::Assess {
            cloudflare_bill_usd,
            self_hosted_cost_usd,
            billing_months,
            capability_gap,
            compliance_blocker,
            migration_plan,
        } => {
            assess(
                cfg,
                AssessArgs {
                    cloudflare_bill_usd,
                    self_hosted_cost_usd,
                    billing_months,
                    capability_gap,
                    compliance_blocker,
                    migration_plan,
                },
            )
            .await
        }
    }
}

/// 判据核对的输入。
pub struct AssessArgs {
    pub cloudflare_bill_usd: Option<f64>,
    pub self_hosted_cost_usd: Option<f64>,
    pub billing_months: u32,
    pub capability_gap: bool,
    pub compliance_blocker: bool,
    pub migration_plan: bool,
}

/// 按 ADR-0010 逐条核对判据，输出结论。
///
/// 结论规则：**全部满足才建议迁移**；缺数据时明说「缺数据」，不给臆测。
pub async fn assess(cfg: Config, args: AssessArgs) -> Result<()> {
    let mut criteria: Vec<Criterion> = Vec::new();

    // C1：成本——连续 ≥2 个计费月实测，且 Workers ≥ 自托管 2×。
    let c1 = match (args.cloudflare_bill_usd, args.self_hosted_cost_usd) {
        (Some(cf), Some(sh)) => {
            let months_ok = args.billing_months >= 2;
            let ratio_ok = sh > 0.0 && cf >= sh * 2.0;
            let verdict = if months_ok && ratio_ok {
                "satisfied"
            } else if !months_ok {
                "missing_data"
            } else {
                "not_triggered"
            };
            let detail = format!(
                "Workers ${cf:.2}/月 vs 自托管 ${sh:.2}/月（比值 {:.2}×，阈值 2×）；实测 {} 个计费月（阈值 2）",
                if sh > 0.0 { cf / sh } else { 0.0 },
                args.billing_months
            );
            Criterion {
                id: "C1",
                title: "成本：Workers 真云账单 ≥ 自托管全包成本 2×，且连续 ≥2 个计费月实测",
                verdict,
                detail,
            }
        }
        _ => Criterion {
            id: "C1",
            title: "成本：Workers 真云账单 ≥ 自托管全包成本 2×，且连续 ≥2 个计费月实测",
            verdict: "missing_data",
            detail: "缺真云账单或自托管成本（--cloudflare-bill-usd / --self-hosted-cost-usd）。\
                     docs/COST-MODEL.md §4 的缺口仍在：单用户月成本数字**未实测**。"
                .into(),
        },
    };
    criteria.push(c1);

    // C2：Workers/DO 无法提供的能力。
    criteria.push(Criterion {
        id: "C2",
        title: "能力缺口：需要 Workers/DO 无法提供的能力（自定义出站协议 / 同机直连 / 有状态流量整形）",
        verdict: if args.capability_gap {
            "satisfied"
        } else {
            "not_triggered"
        },
        detail: if args.capability_gap {
            "已声明能力缺口（--capability-gap）".into()
        } else {
            "未声明能力缺口".into()
        },
    });

    // C3：合规/隐私瓶颈。
    criteria.push(Criterion {
        id: "C3",
        title: "合规/隐私：中转层成为瓶颈（出站元数据必须留在自有网络且 E2E 覆盖不到）",
        verdict: if args.compliance_blocker {
            "satisfied"
        } else {
            "not_triggered"
        },
        detail: if args.compliance_blocker {
            "已声明合规/隐私瓶颈（--compliance-blocker）".into()
        } else {
            "未声明合规/隐私瓶颈（E2E 加密已覆盖帧体，见 e2e.rs）".into()
        },
    });

    // C4：迁移工程范围可估。
    criteria.push(Criterion {
        id: "C4",
        title: "工程可估：迁移范围明确（帧协议/鉴权/路由）且有回归验证方案",
        verdict: if args.migration_plan {
            "satisfied"
        } else {
            "not_triggered"
        },
        detail: if args.migration_plan {
            "已声明迁移计划（--migration-plan）；迁移须保持 ADR-0013 帧协议不变，CLI 侧不改".into()
        } else {
            "未声明迁移计划".into()
        },
    });

    // 复现隧道附加延迟——**明确不参与判据**（ADR-0010）。
    let overhead = measure_overhead(&cfg).await;

    println!("P3.4 Relay 迁移判据核对（ADR-0010）");
    println!();
    for c in &criteria {
        let mark = match c.verdict {
            "satisfied" => "✓ 满足",
            "missing_data" => "? 缺数据",
            _ => "— 未触发",
        };
        println!("{} {}. {}", mark, c.id, c.title);
        println!("     {}", c.detail);
    }
    println!();
    match overhead {
        Some((base, tunnel)) => {
            println!(
                "参考（**不参与判据**）：隧道附加延迟 P50 {:.2}ms（loopback {:.2}ms → 隧道 {:.2}ms）",
                tunnel - base,
                base,
                tunnel
            );
            println!("  延迟不是迁移理由（ADR-0010）——迁 Rust 省的是费用与控制权，不是延迟。");
        }
        None => {
            println!("参考（**不参与判据**）：未能复现隧道延迟（无 Relay 配置或不可达）。");
        }
    }
    println!();

    let satisfied = criteria.iter().filter(|c| c.verdict == "satisfied").count();
    let missing = criteria
        .iter()
        .filter(|c| c.verdict == "missing_data")
        .count();
    if satisfied == criteria.len() {
        println!("结论：C1–C4 全部满足 → **满足迁移条件**（按 ADR-0010 的硬约束执行：帧协议不变、");
        println!("      E2E 与不落盘纪律不变、控制面不动、双跑对比后再切换）。");
    } else if missing > 0 {
        println!("结论：**缺数据，不给迁移结论**（{missing} 条判据缺实测数据）。");
        println!("      ADR-0010 要求 C1 有连续 2 个计费月的真云账单——在那之前不动。");
    } else {
        println!("结论：**不迁**（{satisfied}/4 条判据满足，缺一不动）。");
        println!("      继续用 Workers/DO（ADR-0013）；迁 Rust 只在成本、能力、合规、工程四项同时成立时才做。");
    }
    Ok(())
}

/// 测量 loopback 基线与隧道往返的 P50（仅作参考展示）。
async fn measure_overhead(cfg: &Config) -> Option<(f64, f64)> {
    let rt = pally::runtime::Runtime::open(cfg.clone()).ok()?;
    let relay = rt.config.relay_base()?;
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
    let discovery = std::fs::read_to_string(rt.config.data_dir.join("ipc.json"))
        .ok()
        .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
        .and_then(|v| v["addr"].as_str().map(str::to_string))
        .unwrap_or_else(|| rt.config.bind.clone());
    let local_url = format!("http://{discovery}/v1/health");
    let tunnel_url = format!("{}/c/{}/v1/health", http_base.trim_end_matches('/'), agent);
    let base = measure(&client, &local_url, &token, 5).await.ok()?;
    let tunnel = measure(&client, &tunnel_url, &token, 5).await.ok()?;
    Some((base.p50_ms, tunnel.p50_ms))
}

/// 探测：loopback 基线 vs 经 Relay 隧道的往返延迟（P3.3 实验）。
///
/// 口径与 `docs/COST-MODEL.md` §3 一致：本地模拟环境，**不可外推为生产延迟**。
async fn probe(cfg: Config, samples: usize) -> Result<()> {
    let rt = pally::runtime::Runtime::open(cfg)?;
    let Some(relay) = rt.config.relay_base() else {
        return Err(pally::error::Error::config(
            "未配置 Relay（config.toml 的 [relay] base，或环境变量 PALLY_RELAY_URL）",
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
    let client = reqwest::Client::new();

    // loopback 基线：用发现文件里的**实际**监听地址（bind 可能是 :0 随机端口）；
    // token 也取发现文件的——本进程 `Runtime::open` 自生成的 instance_token
    // 与正在跑的 `serve` 不是同一个，拿它探测只会量到一串 401。
    let discovery = std::fs::read_to_string(rt.config.data_dir.join("ipc.json"))
        .ok()
        .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok());
    let addr = discovery
        .as_ref()
        .and_then(|v| v["addr"].as_str().map(str::to_string))
        .unwrap_or_else(|| rt.config.bind.clone());
    let token = discovery
        .as_ref()
        .and_then(|v| v["token"].as_str().map(str::to_string))
        .unwrap_or_else(|| rt.instance_token.clone());
    let local_url = format!("http://{addr}/v1/health");
    let base = measure(&client, &local_url, &token, samples).await?;

    // 隧道往返（经 Relay → 对端 agent → 本地 IPC）。
    let tunnel_url = format!("{}/c/{}/v1/health", http_base.trim_end_matches('/'), agent);
    let tunnel = measure(&client, &tunnel_url, &token, samples).await?;

    // 口径随目标走：Relay 在本机（wrangler dev）是模拟数据；在公网主机上
    // 才是真实网络数据——但仍只是「这一台机器到这一个 Relay」的一次采样。
    let host = http_base
        .trim_start_matches("https://")
        .trim_start_matches("http://")
        .split('/')
        .next()
        .unwrap_or("")
        .to_string();
    let is_local =
        host.starts_with("127.0.0.1") || host.starts_with("localhost") || host.starts_with("[::1]");
    if is_local {
        println!("采样 {samples} 次（本地模拟环境，非生产网络数据）");
    } else {
        println!("采样 {samples} 次（真实网络：{host}）");
    }
    println!(
        "loopback 基线   P50 {:.2}ms  P95 {:.2}ms",
        base.p50_ms, base.p95_ms
    );
    println!(
        "Relay 隧道往返  P50 {:.2}ms  P95 {:.2}ms",
        tunnel.p50_ms, tunnel.p95_ms
    );
    let overhead = tunnel.p50_ms - base.p50_ms;
    println!("隧道附加延迟   P50 {overhead:.2}ms（P2P 直连若成立可省这一层）");
    println!();
    if is_local {
        println!("口径：本地 wrangler/loopback 模拟，**不可外推为生产延迟**；");
    } else {
        println!("口径：本机 → {host} 的单点采样，随网络位置与 Relay/DO 所在区域变化，");
        println!("不代表其他用户的体验；NAT 打洞可行性仍需多网络环境验证（P3.3）；");
    }
    println!("真实 Relay 成本仍需真云账单（docs/COST-MODEL.md §4）。");
    Ok(())
}

/// NAT 映射行为探测（P3.3）：从同一本地端口向多台 STUN 服务器发 Binding，
/// 比较映射地址，给出 EIM / ADM 分类。只测映射行为，不测过滤行为。
async fn nat(
    servers: Vec<String>,
    timeout_ms: u64,
    json: bool,
    interface: Option<String>,
) -> Result<()> {
    let servers: Vec<String> = if servers.is_empty() {
        pally::nat::DEFAULT_SERVERS
            .iter()
            .map(|s| s.to_string())
            .collect()
    } else {
        servers
    };
    let report = pally::nat::probe(
        &servers,
        std::time::Duration::from_millis(timeout_ms),
        interface.as_deref(),
    )
    .await?;
    if json {
        println!(
            "{}",
            serde_json::to_string_pretty(&report)
                .map_err(|e| pally::error::Error::config(format!("序列化失败：{e}")))?
        );
        return Ok(());
    }
    println!("NAT 映射探测（STUN Binding，P3.3 直连实验）");
    println!("本机出口    {}", report.local_addr);
    if let Some(name) = &report.interface {
        println!("绑定网卡    {name}（绕开默认路由）");
    }
    if report.egress_looks_like_proxy_tun {
        println!("⚠ 出口 IP 落在 198.18.0.0/15：本机默认路由在走代理 TUN，下面测的是**代理隧道**的 NAT，");
        println!(
            "  不是物理网络的。要测物理网络：--interface <物理网卡> 并用真实 IP 指定 --server。"
        );
    }
    for r in &report.servers {
        match (&r.mapped, &r.rtt_ms, &r.error) {
            (Some(m), Some(rtt), _) => println!(
                "  {:<28} → {:<21} rtt {:>7.1}ms",
                r.server,
                m.to_string(),
                rtt
            ),
            (_, _, Some(e)) => println!("  {:<28} ✗ {e}", r.server),
            _ => println!("  {:<28} ✗ 无应答", r.server),
        }
    }
    println!();
    println!("判定：{}", report.mapping.label());
    println!("      {}", report.mapping.implication());
    if let Some(ip) = report.public_ip {
        println!(
            "公网 IP {ip}；端口保持：{}",
            match report.port_preserved {
                Some(true) => "是（映射端口 = 本地端口）",
                Some(false) => "否",
                None => "未知",
            }
        );
    }
    println!();
    println!("口径：只测映射行为，过滤行为未测（公共 STUN 不支持 RFC 5780 CHANGE-REQUEST）；");
    println!(
        "      结论只描述当前网络；打洞成功率需两端在不同网络各跑一次后做互连实验（P3.3 余项）。"
    );
    Ok(())
}

/// 延迟分位统计。
struct Stats {
    p50_ms: f64,
    p95_ms: f64,
}

/// 连续采样并统计延迟分位。
async fn measure(
    client: &reqwest::Client,
    url: &str,
    token: &str,
    samples: usize,
) -> Result<Stats> {
    let mut lat: Vec<f64> = Vec::with_capacity(samples);
    for _ in 0..samples {
        let t0 = std::time::Instant::now();
        let resp = client
            .get(url)
            .header("x-pally-token", token)
            .timeout(std::time::Duration::from_secs(10))
            .send()
            .await
            .map_err(|e| pally::error::Error::config(format!("探测请求失败：{e}")))?;
        // 只统计成功的往返：401 / 502（agent 离线）量出来的不是「隧道延迟」，
        // 与其给一个看着合理的数字，不如直接报出去。
        let status = resp.status();
        if !status.is_success() {
            return Err(pally::error::Error::config(format!(
                "探测 {url} 返回 HTTP {status}——token 不对或 agent 未在线（先用同一数据目录 `pally serve --relay …`）"
            )));
        }
        let _ = resp.bytes().await;
        lat.push(t0.elapsed().as_secs_f64() * 1000.0);
    }
    lat.sort_by(|a, b| a.partial_cmp(b).expect("延迟非 NaN"));
    Ok(Stats {
        p50_ms: lat[lat.len() / 2],
        p95_ms: lat[(lat.len() as f64 * 0.95) as usize % lat.len()],
    })
}
