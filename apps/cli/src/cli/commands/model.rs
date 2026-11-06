//! `pally model` —— 模型选择与 BYOK 配置导入（P0.13：pi / OpenCode / Codex）。

use clap::Subcommand;

use crate::config::Config;
use crate::error::Result;
use crate::runtime::Runtime;
use crate::util::truncate;

#[derive(Subcommand)]
pub enum ModelCmd {
    /// 扫描本机其他工具的模型配置（结果不含密钥）
    Scan,
    /// 应用一条导入（密钥入 Keychain，写 config.toml）
    Use { id: String },
    /// 当前模型选择
    Show,
}

pub fn run(cfg: Config, cmd: ModelCmd) -> Result<()> {
    let rt = Runtime::open(cfg)?;
    match cmd {
        ModelCmd::Scan => {
            let items = rt.scan_model_imports()?;
            if items.is_empty() {
                println!("（本机没找到可导入的模型配置）");
                return Ok(());
            }
            println!(
                "{:<24} {:<10} {:<20} {:<34} 模型",
                "ID", "来源", "Provider", "模型"
            );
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
            let sel = rt.apply_model_import(&id, true)?;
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
