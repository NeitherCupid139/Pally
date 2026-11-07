//! 技能（Skill 指令包）——全局可启停的指令片段，启用后拼进系统提示词。
//!
//! 存储：`<data_dir>/skills.json`（`[{id,name,instructions,enabled}]`）。
//! 这是纯本地、只影响「提示词内容」的能力：不授予新工具、不改变策略与审批
//! （风险仍由 Policy Engine 独断）。技能正文属于用户数据，不落日志正文。

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Skill {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub instructions: String,
    #[serde(default)]
    pub enabled: bool,
}

fn path(data_dir: &Path) -> PathBuf {
    data_dir.join("skills.json")
}

/// 读取全部技能（文件不存在 / 坏数据 → 空列表，不报错）。
pub fn load(data_dir: &Path) -> Vec<Skill> {
    let Ok(raw) = std::fs::read_to_string(path(data_dir)) else {
        return Vec::new();
    };
    serde_json::from_str(&raw).unwrap_or_else(|e| {
        tracing::warn!(target: "pally::skills", error = %e, "skills.json 解析失败，按空处理");
        Vec::new()
    })
}

/// 写回全部技能（pretty JSON）。
pub fn save(data_dir: &Path, skills: &[Skill]) -> Result<()> {
    let text = serde_json::to_string_pretty(skills)
        .map_err(|e| Error::config(format!("序列化技能失败：{e}")))?;
    std::fs::create_dir_all(data_dir)
        .map_err(|e| Error::config(format!("创建数据目录失败：{e}")))?;
    std::fs::write(path(data_dir), text)
        .map_err(|e| Error::config(format!("写入 skills.json 失败：{e}")))
}

/// 启用中的技能指令拼接成系统提示词片段。空 → 空串。
///
/// 设总量上限，避免技能堆太多把提示词撑爆。
pub fn enabled_prompt(data_dir: &Path) -> String {
    const MAX_TOTAL: usize = 16 * 1024;
    let mut out = String::new();
    for s in load(data_dir) {
        if !s.enabled || s.instructions.trim().is_empty() {
            continue;
        }
        let block = format!("\n## 技能：{}\n{}\n", s.name.trim(), s.instructions.trim());
        if out.len() + block.len() > MAX_TOTAL {
            break;
        }
        out.push_str(&block);
    }
    out
}
