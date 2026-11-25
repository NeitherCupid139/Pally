//! `pally` —— **开源发行版**入口：零插件。
//!
//! 商业发行版在私有仓库里用同一个 `pally::cli::main` 传入自己的插件表
//! （计费 / 配额 / Managed …），开源仓库里不出现任何收费代码（ADR-0014）。
//! CLI 定义与分发都在库内 `pally::cli`，这里只剩转换错误类型。

fn main() -> anyhow::Result<()> {
    pally::cli::main(Vec::new())?;
    Ok(())
}
