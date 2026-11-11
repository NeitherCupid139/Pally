//! `pally bot export|import` —— 助理人格（Soul）与 Character Card V3 JSON 的
//! 互换。V3 是 SillyTavern 生态的事实交换格式（spec v3 JSON，此处只取纯文本
//! 字段子集，不做 PNG 嵌入）。CLI 侧只有 souls 表（bot_id → 人格文本）；
//! bot 名字等元数据在桌面壳 storage.json 不归 CLI，导出的 `name` 以 bot_id
//! 占位——改名属壳侧 UI，导入同理只写人格文本。

use clap::Subcommand;

use crate::config::Config;
use crate::error::{Error, Result};
use crate::runtime::Runtime;

/// Character Card 规范标识（V3；导入时 V2 也认——字段同名兼容）。
const SPEC: &str = "chara_card_v3";

#[derive(Subcommand)]
pub enum BotCmd {
    /// 导出一个助理的人格为 Character Card V3 JSON
    Export {
        /// 助理 id（任务标题 `bot:<id>:` 里的那个 id）
        bot_id: String,
        /// 输出 JSON 路径
        #[arg(long)]
        out: String,
    },
    /// 从 Character Card V3/V2 JSON 导入人格文本到指定助理
    Import {
        /// 助理 id
        bot_id: String,
        /// 卡片 JSON 路径
        #[arg(long)]
        file: String,
    },
}

pub fn run(cfg: Config, cmd: BotCmd) -> Result<()> {
    let rt = Runtime::open(cfg)?;
    match cmd {
        BotCmd::Export { bot_id, out } => {
            let soul = rt.store.soul_get(&bot_id)?.unwrap_or_default();
            let card = serde_json::json!({
                "spec": SPEC,
                "spec_version": "3.0",
                "name": bot_id,
                "data": {
                    "name": bot_id,
                    // description 承载人格全文；soul 的 `- 条目` 列表原样保留。
                    "description": soul,
                    "personality": "",
                    "scenario": "",
                },
                "creator_notes": "导出自 pally（Soul 人格底稿）；name 为助理 id 占位。",
            });
            let text = serde_json::to_string_pretty(&card)?;
            std::fs::write(&out, text).map_err(|e| Error::config(format!("写 {out} 失败：{e}")))?;
            println!("已导出助理 {bot_id} 的人格到 {out}");
            Ok(())
        }
        BotCmd::Import { bot_id, file } => {
            let raw = std::fs::read_to_string(&file)
                .map_err(|e| Error::config(format!("读 {file} 失败：{e}")))?;
            let card: serde_json::Value = serde_json::from_str(&raw)
                .map_err(|e| Error::config(format!("{file} 不是合法 JSON：{e}")))?;
            // V3/V2 字段在 data 对象里；V1 是平铺六字段，也顺手兼容。
            let d = card.get("data").unwrap_or(&card);
            let parts = ["description", "personality", "scenario"]
                .iter()
                .filter_map(|k| d.get(*k).and_then(|v| v.as_str()).map(str::trim))
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>();
            if parts.is_empty() {
                return Err(Error::config(
                    "卡片里没有 description/personality/scenario 文本",
                ));
            }
            let soul = parts.join("\n\n");
            rt.store.soul_set(&bot_id, &soul)?;
            println!("已导入人格到助理 {bot_id}（{} 字）", soul.chars().count());
            Ok(())
        }
    }
}
