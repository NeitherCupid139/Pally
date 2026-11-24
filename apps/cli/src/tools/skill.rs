//! `skill_read`：按需读取可用技能目录中的完整 `SKILL.md` 正文。只读、无副作用、不联网。

use std::path::PathBuf;
use std::sync::Arc;

use async_trait::async_trait;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::Result;

const MAX_BODY_BYTES: usize = 16 * 1024;

#[derive(Clone)]
pub struct SkillReadTool {
    data_dir: PathBuf,
}

impl SkillReadTool {
    pub fn new(data_dir: PathBuf) -> Self {
        Self { data_dir }
    }
}

fn truncate_utf8_bytes(s: &str, max_bytes: usize) -> String {
    if s.len() <= max_bytes {
        return s.to_string();
    }
    let mut end = max_bytes;
    while end > 0 && !s.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}\n…（技能正文已截断）", &s[..end])
}

#[async_trait]
impl ToolRunner for SkillReadTool {
    fn name(&self) -> &str {
        "skill_read"
    }

    fn description(&self) -> &str {
        "按名称读取可用技能目录中某个技能的完整使用说明（SKILL.md）。\
         只在当前用户任务明确匹配该技能适用场景时调用；只读无副作用。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "name": {
                    "type": "string",
                    "description": "技能名称（来自可用技能目录）"
                }
            },
            "required": ["name"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let name = params
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        if name.is_empty() {
            return Ok(ToolOutcome {
                text: "请提供要读取的技能名称（name）。".into(),
                details: Value::Null,
                is_error: true,
            });
        }
        match crate::skills::read_skill(&self.data_dir, name) {
            Some((resolved, body)) => Ok(ToolOutcome {
                text: truncate_utf8_bytes(&body, MAX_BODY_BYTES),
                details: serde_json::json!({ "name": resolved, "found": true }),
                is_error: false,
            }),
            None => Ok(ToolOutcome {
                text: format!("未找到可用技能「{name}」"),
                details: serde_json::json!({ "name": name, "found": false }),
                is_error: true,
            }),
        }
    }
}
