//! 助理 Soul（P1.26）：按助理的人格底稿 + 模型自我追加（自进化）。
//!
//! 存储在 CLI `souls` 表（v22），run 时按任务标题前缀归属注入系统提示词。
//! 本工具是**任务级注册**（不在全局 Registry）——构造时钉住当前 bot，实例
//! 随 `guarded_toolset` 一起包 `GuardedRunner` 过策略 / 幂等 / 审计管线。
//! 自进化口径 = Letta core-memory 同款「模型自己维护人格块」：append-only
//! 防漂移，用户可在设置里整段编辑或清空。

use async_trait::async_trait;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::{Error, Result};
use crate::store::Store;
use serde_json::Value;
use std::sync::Arc;
use tokio_util::sync::CancellationToken;

/// `soul_note`：往当前助理的 Soul 追加一条自我调整。
#[derive(Clone)]
pub struct SoulNoteTool {
    store: Store,
    bot_id: String,
}

impl SoulNoteTool {
    pub fn new(store: &Store, bot_id: &str) -> Self {
        Self {
            store: store.clone(),
            bot_id: bot_id.to_string(),
        }
    }
}

#[async_trait]
impl ToolRunner for SoulNoteTool {
    fn name(&self) -> &str {
        "soul_note"
    }

    fn description(&self) -> &str {
        "把一条对自己的长期调整写进你的 Soul（人格底稿）：用户明确反馈的说话方式、\
         做事风格、长期偏好等，一句话一条。只记长期有效的调整；一次性任务细节不要\
         写。写完顺口告诉用户「已记进我的 Soul」。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "note": {
                    "type": "string",
                    "description": "一条自我调整，一句话（如「回复再短一点，用户嫌啰嗦」）"
                }
            },
            "required": ["note"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let note = params["note"]
            .as_str()
            .ok_or_else(|| Error::tool("soul_note", "缺少 note 参数"))?;
        self.store.soul_append(&self.bot_id, note)?;
        Ok(ToolOutcome {
            text: format!("已记进 Soul：{note}"),
            details: serde_json::json!({ "bot": self.bot_id, "note": note.trim() }),
            is_error: false,
            terminate: false,
        })
    }
}

#[cfg(test)]
mod soul_tool_tests {
    use super::*;

    #[tokio::test]
    async fn append_accumulates_and_clear_resets() {
        let s = Store::in_memory().expect("in-memory store");
        let tool = SoulNoteTool::new(&s, "b1");
        let out = tool
            .run(
                "c1",
                serde_json::json!({ "note": "回复再短一点" }),
                CancellationToken::new(),
                Arc::new(|_| {}),
            )
            .await
            .expect("first note");
        assert!(out.text.contains("已记进 Soul"));

        let _ = tool
            .run(
                "c2",
                serde_json::json!({ "note": "别用 emoji" }),
                CancellationToken::new(),
                Arc::new(|_| {}),
            )
            .await
            .expect("second note");
        let soul = s.soul_get("b1").unwrap().expect("soul row");
        assert!(soul.contains("回复再短一点") && soul.contains("别用 emoji"));

        // 清空 = 删行；再追加从头开始。
        s.soul_set("b1", "").unwrap();
        assert!(s.soul_get("b1").unwrap().is_none());
    }
}
