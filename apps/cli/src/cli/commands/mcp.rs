//! `pally mcp` —— 外部 MCP server 提供的工具。

use clap::Subcommand;

use crate::config::Config;
use crate::error::Result;
use crate::runtime::Runtime;
use crate::util::truncate;

#[derive(Subcommand)]
pub enum McpCmd {
    /// 列出 MCP server 提供的工具（会真的拉起配置里的 server）
    List,
}

pub fn run(cfg: Config, cmd: McpCmd) -> Result<()> {
    let mcp_path = cfg.data_dir.join("mcp.json");
    let rt = Runtime::open(cfg)?;
    match cmd {
        McpCmd::List => {
            let tools: Vec<(String, String)> = rt
                .registry
                .all()
                .into_iter()
                .filter(|t| t.name().starts_with("mcp__"))
                .map(|t| (t.name().to_string(), t.description().to_string()))
                .collect();
            if tools.is_empty() {
                println!("没有可用的 MCP 工具（配置文件：{}）", mcp_path.display());
                return Ok(());
            }
            println!("{:<40} 说明", "工具");
            for (name, desc) in tools {
                println!("{:<40} {}", name, truncate(&desc, 60));
            }
            println!("\n外部工具统一按 R2 判风险：`pally tool <名字> <json>` 会停在审批闸门。");
            Ok(())
        }
    }
}
