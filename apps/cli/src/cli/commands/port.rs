//! `pally export` / `pally import` —— 数据导出与迁移（P1.8，NFR-PORT-1）。
//!
//! 导出：全部业务表的 JSON 快照——tasks / events / approvals / 幂等 /
//! pending_exec / devices / sync 游标 / 去重来源 / 建议 / **用量** /
//! **联邦七表**（对端、规则、许可、收件箱、出站、回执、防重放）。
//! **不含**实例密钥 `ipc.key`、Keychain 里的模型 Key、联邦私钥
//! `federation.json`、`session/` 的会话 JSONL——前两者按设计不出本机
//! （NFR-PRIV-1）；联邦私钥不导出意味着换机后需重新签发身份。设备表含凭据哈希（恢复后设备免重新配对），因此导出文件
//! 按敏感文件对待：写盘权限 0600。
//!
//! 导入：`--replace` 清空业务表整体恢复；默认合并（`INSERT OR IGNORE`，
//! 同主键保留本地）。
//!
//! **不随快照导出**（迁移时单独处理）：`config.toml` 与 `mcp.json`（非密钥，
//! 可直接复制）、`federation.json` / `relay_agent.json`（本机身份/凭据）、
//! `sessions/` 与 `ipc.key`（不出本机）。本文不代拷配置，避免把别的机器设置
//! 覆盖回来。

use std::io::Write;

use clap::Subcommand;

use crate::config::Config;
use crate::error::{Error, Result};
use crate::runtime::Runtime;

#[derive(Subcommand)]
pub enum PortCmd {
    /// 导出全部业务数据到 JSON 文件（不含密钥与会话正文）
    Export {
        /// 输出路径（默认 `<data_dir>/export-<时间戳>.json`）
        #[arg(long)]
        out: Option<String>,
    },
    /// 从导出文件恢复数据
    Import {
        /// 导出文件路径
        #[arg(long)]
        r#in: String,
        /// 清空现有业务表后整体恢复（默认合并：同主键保留本地）
        #[arg(long)]
        replace: bool,
    },
}

pub fn run(cfg: Config, cmd: PortCmd) -> Result<()> {
    match cmd {
        PortCmd::Export { out } => {
            let data_dir = cfg.data_dir.clone();
            let rt = Runtime::open(cfg)?;
            let snapshot = rt.store.export_data()?;
            let path = match out {
                Some(p) => std::path::PathBuf::from(p),
                None => data_dir.join(format!(
                    "export-{}.json",
                    chrono::Utc::now().format("%Y%m%d-%H%M%S")
                )),
            };
            let text = serde_json::to_string_pretty(&snapshot)
                .map_err(|e| Error::store(format!("序列化导出失败：{e}")))?;
            {
                let mut f = std::fs::File::create(&path)
                    .map_err(|e| Error::store(format!("创建 {} 失败：{e}", path.display())))?;
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    let _ = f.set_permissions(std::fs::Permissions::from_mode(0o600));
                }
                f.write_all(text.as_bytes())
                    .map_err(|e| Error::store(format!("写入 {} 失败：{e}", path.display())))?;
            }
            let tables = snapshot["tables"].as_object().map(|t| t.len()).unwrap_or(0);
            println!("已导出 {tables} 张表 → {}", path.display());
            println!("（不含模型 Key、实例密钥与会话 JSONL；文件权限 0600）");
            Ok(())
        }
        PortCmd::Import { r#in, replace } => {
            let text = std::fs::read_to_string(&r#in)
                .map_err(|e| Error::config(format!("读取 {in} 失败：{e}")))?;
            let data: serde_json::Value = serde_json::from_str(&text)
                .map_err(|e| Error::config(format!("{in} 不是合法 JSON：{e}")))?;
            let rt = Runtime::open(cfg)?;
            let n = rt.store.import_data(&data, replace)?;
            println!(
                "已导入 {n} 行（{}）",
                if replace {
                    "replace：先清空业务表"
                } else {
                    "合并模式：同主键保留本地"
                }
            );
            Ok(())
        }
    }
}
