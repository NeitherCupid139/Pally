//! `pally cost` —— 成本测算（P1.7 / NFR-COST-1）。
//!
//! 口径（诚实声明）：
//! - **输入**是本机真实的模型用量记录（`usage_records`，P1.7 落库）：
//!   每次模型调用的 tokens 与 provider 自报成本。
//! - **价目表**来自 `config.toml` 的 `[pricing]` 段（**用户自己填**），或
//!   `PALLY_PRICING_JSON` 环境变量。不内置任何「官方价」——内置即意味着
//!   我们替 provider 承诺价格，而 PRD §2.2 明确禁止未验证的定价承诺。
//! - **输出是按当前价目表的估算**，不是账单。真实账单以 provider 发票为准；
//!   本命令的价值是「用量 × 单价」这个算式可复算、口径统一。
//! - **中转层（Relay）成本**不由此命令计算——它取决于真实流量与云厂商账单；
//!   本地只能给出吞吐与延迟实测（见 `docs/COST-MODEL.md`）。

use clap::Subcommand;

use pally::config::Config;
use pally::error::{Error, Result};
use pally::runtime::Runtime;

#[derive(Subcommand)]
pub enum CostCmd {
    /// 按最近 N 天的用量 × 价目表估算模型成本
    Model {
        /// 统计最近 N 天（默认 30）
        #[arg(long, default_value_t = 30)]
        days: u32,
    },
    /// 打印当前生效的价目表
    Prices,
}

pub fn run(cfg: Config, cmd: CostCmd) -> Result<()> {
    let rt = Runtime::open(cfg)?;
    let prices = load_prices()?;
    match cmd {
        CostCmd::Model { days } => {
            let days = days.clamp(1, 3650);
            let since = pally::util::now_ms() - i64::from(days) * 86_400_000;
            let rows = rt.store.usage_summary(since)?;
            if rows.is_empty() {
                println!("（近 {days} 天没有模型调用记录）");
                println!("先用 `pally run` 产生用量，再回来看成本。");
                return Ok(());
            }
            println!(
                "{:<20} {:<24} {:>8} {:>12} {:>12} {:>12}",
                "provider", "model", "调用", "输入tok", "输出tok", "估算USD"
            );
            let mut total_calls = 0u64;
            let mut total_input = 0i64;
            let mut total_output = 0i64;
            let mut total_cost = 0.0f64;
            let mut unpriced = 0usize;
            for r in &rows {
                let key = format!("{}/{}", r.provider, r.model);
                let p = prices.get(&key);
                let cost = match p {
                    Some(p) => {
                        r.input as f64 / 1_000_000.0 * p.input
                            + r.output as f64 / 1_000_000.0 * p.output
                    }
                    None => {
                        unpriced += 1;
                        0.0
                    }
                };
                total_calls += r.calls;
                total_input += r.input;
                total_output += r.output;
                total_cost += cost;
                println!(
                    "{:<20} {:<24} {:>8} {:>12} {:>12} {:>12}",
                    r.provider,
                    r.model,
                    r.calls,
                    r.input,
                    r.output,
                    if p.is_some() {
                        format!("{cost:.4}")
                    } else {
                        "—".into()
                    }
                );
            }
            println!(
                "\n合计：{total_calls} 次调用，输入 {total_input} tok，输出 {total_output} tok，估算 ${total_cost:.4}"
            );
            if unpriced > 0 {
                println!(
                    "（{unpriced} 个模型没有价目表 → 未计入；用 `pally cost prices` 或 [pricing] 配置补齐）"
                );
            }
            println!("口径：用量来自本机 usage_records；单价来自配置；结果是**估算**，不是账单。");
            Ok(())
        }
        CostCmd::Prices => {
            if prices.is_empty() {
                println!("（没有配置价目表）");
                println!("在 config.toml 加：");
                println!("[pricing]");
                println!(
                    "\"anthropic/claude-3-5-sonnet-latest\" = {{ input = 3.0, output = 15.0 }}"
                );
                println!("（单位：USD / 百万 tokens）");
                return Ok(());
            }
            let mut keys: Vec<&String> = prices.keys().collect();
            keys.sort();
            for k in keys {
                let p = &prices[k];
                println!(
                    "{:<44} 输入 ${:.4}/Mtok  输出 ${:.4}/Mtok",
                    k, p.input, p.output
                );
            }
            Ok(())
        }
    }
}

/// 单价（USD / 百万 tokens）。
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct Price {
    pub input: f64,
    pub output: f64,
}

/// 价目表：`provider/model` → 单价。
type Prices = std::collections::HashMap<String, Price>;

/// 价目表来源优先级：`PALLY_PRICING_JSON`（env）> `config.toml [pricing]`。
fn load_prices() -> Result<Prices> {
    if let Ok(raw) = std::env::var("PALLY_PRICING_JSON") {
        let p: Prices = serde_json::from_str(&raw)
            .map_err(|e| Error::config(format!("PALLY_PRICING_JSON 不是合法价目表：{e}")))?;
        return Ok(p);
    }
    let path = std::env::var("PALLY_CONFIG")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|_| {
            let home = std::env::var("HOME")
                .map(std::path::PathBuf::from)
                .unwrap_or_default();
            home.join(".pally").join("config.toml")
        });
    let Ok(text) = std::fs::read_to_string(&path) else {
        return Ok(Prices::new());
    };
    let v: toml::Value = text
        .parse()
        .map_err(|e| Error::config(format!("config.toml 解析失败：{e}")))?;
    let mut prices = Prices::new();
    if let Some(table) = v.get("pricing").and_then(|p| p.as_table()) {
        for (k, val) in table {
            let input = val.get("input").and_then(|x| x.as_float()).unwrap_or(0.0);
            let output = val.get("output").and_then(|x| x.as_float()).unwrap_or(0.0);
            prices.insert(k.clone(), Price { input, output });
        }
    }
    Ok(prices)
}
