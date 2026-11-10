//! `pally import` —— 跨 agent 扩展导入（skill 软链迁移 / MCP 配置合并）。

use clap::Subcommand;

use crate::config::Config;
use crate::error::Result;
use crate::runtime::Runtime;
use crate::util::truncate;

#[derive(Subcommand)]
pub enum ImportCmd {
    /// 扫描其他 agent 装的 skill 与 MCP 配置（结果不含密钥值）
    Scan,
    /// 应用一条导入（skill 软链 / MCP 并入 mcp.json；只增不覆盖）
    Apply { id: String },
}

pub fn run(cfg: Config, cmd: ImportCmd) -> Result<()> {
    let rt = Runtime::open(cfg)?;
    match cmd {
        ImportCmd::Scan => {
            let items = rt.scan_ext_imports()?;
            if items.is_empty() {
                println!("（本机没找到其他 agent 的 skill 或 MCP 配置）");
                return Ok(());
            }
            println!(
                "{:<28} {:<6} {:<18} {:<8} 说明",
                "ID", "类型", "来源", "状态"
            );
            for c in items {
                println!(
                    "{:<28} {:<6} {:<18} {:<8} {}",
                    c.id,
                    c.kind,
                    truncate(&c.sources.join(","), 18),
                    if c.installed {
                        "已识别"
                    } else {
                        "可导入"
                    },
                    truncate(&c.description, 40),
                );
            }
            println!("\n`pally import apply <ID>` 迁移：skill 软链、MCP 合并，只增不覆盖。");
            Ok(())
        }
        ImportCmd::Apply { id } => {
            let a = rt.apply_ext_import(&id)?;
            match a.action.as_str() {
                "linked" => println!(
                    "已软链迁移：{} → {}",
                    a.name,
                    rt.config.data_dir.join("skills").join(&a.name).display()
                ),
                "merged" => println!(
                    "已并入 mcp.json：{}（{}）",
                    a.name,
                    rt.config.data_dir.join("mcp.json").display()
                ),
                _ => println!("已存在，跳过：{}", a.name),
            }
            Ok(())
        }
    }
}
