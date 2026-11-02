//! `pally usage` —— 模型用量与成本汇总（P1.7 成本基线）。
//!
//! 数据源：`usage_records`（每次模型调用一条；只记数字与模型标识，不落
//! 提示词/回复正文）。输出按 provider+model 聚合——这是「成本表可复算」的
//! 原料；单用户月成本的**实测**仍需真实用量跑满一个计费周期。

use crate::config::Config;
use crate::error::Result;
use crate::runtime::Runtime;

pub fn run(cfg: Config, days: u32) -> Result<()> {
    let rt = Runtime::open(cfg)?;
    let since = crate::util::now_ms() - i64::from(days.max(1)) * 86_400_000;
    let rows = rt.store.usage_summary(since)?;
    if rows.is_empty() {
        println!("（近 {days} 天没有模型调用记录）");
        return Ok(());
    }
    println!(
        "{:<22} {:<26} {:>6} {:>12} {:>12} {:>10} {:>10}",
        "provider", "model", "调用", "输入tok", "输出tok", "缓存读", "成本USD"
    );
    let (mut calls, mut input, mut output, mut cost) = (0u64, 0i64, 0i64, 0.0f64);
    for r in &rows {
        calls += r.calls;
        input += r.input;
        output += r.output;
        cost += r.cost_usd;
        println!(
            "{:<22} {:<26} {:>6} {:>12} {:>12} {:>10} {:>10.4}",
            r.provider, r.model, r.calls, r.input, r.output, r.cache_read, r.cost_usd
        );
    }
    println!(
        "\n合计：{calls} 次调用，输入 {input} tok，输出 {output} tok，供应商自报成本 ${cost:.4}"
    );
    println!("（成本为 provider 自报值；定价口径与实测见 docs/DEPLOYMENT.md / ROADMAP P1.7）");
    Ok(())
}
