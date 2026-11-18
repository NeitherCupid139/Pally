//! `pally plugins` / `pally x` —— 插件一览与子命令透传（ADR-0014）。
//!
//! 这一层只做展示与转交：装了什么插件、它们声明了什么，一眼看全；
//! `x <id> …` 把参数原样交给插件自己的 clap 命令树。

use std::sync::Arc;

use crate::config::Config;
use crate::error::{Error, Result};
use crate::plugin::PluginSet;

/// 列出已装插件：id / 版本 / 声明（requires / provides）/ 挂点 / 是否禁用。
pub fn list(_cfg: &Config, set: &Arc<PluginSet>) {
    if set.is_empty() {
        println!(
            "（未装产品插件——这是开源发行版；商业版在私有仓库用 pally::cli::main(plugins) 编出）"
        );
    } else {
        println!(
            "{:<16} {:<10} {:<10} {:<24} {:<22} 挂点",
            "插件", "版本", "状态", "requires", "provides"
        );
        for info in set.infos() {
            let requires: Vec<String> = info
                .requires
                .iter()
                .map(|r| format!("{r:?}").to_lowercase())
                .collect();
            println!(
                "{:<16} {:<10} {:<10} {:<24} {:<22} {}",
                info.id,
                info.version,
                if info.disabled { "已禁用" } else { "启用" },
                if requires.is_empty() {
                    "-".to_string()
                } else {
                    requires.join(",")
                },
                if info.provides.is_empty() {
                    "-".to_string()
                } else {
                    info.provides.join(",")
                },
                if info.hooks.is_empty() {
                    "-".to_string()
                } else {
                    info.hooks.join(",")
                }
            );
        }
    }
    let features = set.features();
    if !features.is_empty() {
        println!();
        println!("功能开关（只影响壳 / UI 展示，不参与判定）：");
        for (owner, f) in features {
            println!(
                "  {:<16} {:<20} {} {}",
                owner,
                f.id,
                if f.enabled { "on " } else { "off" },
                f.label
            );
        }
    }
}

/// `pally x <id> <args…>`：找到插件的子命令树，用插件 id 当命令名解析后交给它跑。
pub async fn passthrough(
    cfg: Config,
    set: &Arc<PluginSet>,
    id: Option<String>,
    args: Vec<String>,
) -> Result<()> {
    let Some(id) = id else {
        let ids = set.cli_ids();
        if ids.is_empty() {
            println!("没有插件提供子命令。");
        } else {
            println!(
                "有子命令的插件：{}（用 `pally x <id> --help` 看用法）",
                ids.join(", ")
            );
        }
        return Ok(());
    };
    let ext = set.cli(&id).ok_or_else(|| {
        Error::config(format!(
            "插件 {id} 不存在或没有子命令（`pally plugins` 查看）"
        ))
    })?;
    let cmd = ext.command().name(id.clone());
    let matches = match cmd.try_get_matches_from(std::iter::once(id.clone()).chain(args)) {
        Ok(m) => m,
        Err(e) => {
            // clap 把 --help / --version 也当 Err 返回：原样打印后正常退出；
            // 真正的参数错误才算失败。
            use clap::error::ErrorKind;
            let benign = matches!(e.kind(), ErrorKind::DisplayHelp | ErrorKind::DisplayVersion);
            let _ = e.print();
            return if benign {
                Ok(())
            } else {
                Err(Error::config(format!("pally x {id}：参数不合法")))
            };
        }
    };
    ext.run(cfg, matches).await
}
