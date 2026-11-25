//! `meme_lookup`：按需查本机网络梗库。只读、无副作用、不联网。
//!
//! 自动注入（`meme::inject_prompt`）覆盖「用户这句话里就带梗」的常规情况；
//! 本工具兜底「用户直接问 XX 是什么梗」或注入没命中的情况。

use std::path::PathBuf;
use std::sync::Arc;

use async_trait::async_trait;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::Result;

#[derive(Clone)]
pub struct MemeLookupTool {
    data_dir: PathBuf,
}

impl MemeLookupTool {
    pub fn new(data_dir: PathBuf) -> Self {
        Self { data_dir }
    }
}

#[async_trait]
impl ToolRunner for MemeLookupTool {
    fn name(&self) -> &str {
        "meme_lookup"
    }

    fn description(&self) -> &str {
        "查本机网络梗/黑话词库：给一个词或一句话，返回梗的含义、常见接法与出处。\
         用户问「XX 是什么梗」或你没听懂用户的梗时用；词库是本地的，不联网。\
         查不到就直说，别自己编一个。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "要查的梗 / 黑话 / 句子片段"
                },
                "limit": {
                    "type": "integer",
                    "description": "最多返回几条，默认 5，上限 10"
                }
            },
            "required": ["query"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let query = params["query"].as_str().unwrap_or("").trim();
        if query.is_empty() {
            return Ok(ToolOutcome {
                text: "给个要查的词或句子。".into(),
                details: Value::Null,
                is_error: false,
            });
        }
        let limit = params["limit"].as_u64().unwrap_or(5).min(10) as usize;
        let lib = crate::meme::library(&self.data_dir);
        let hits = crate::meme::scan(query, lib.as_slice(), limit);
        Ok(ToolOutcome {
            text: crate::meme::format_lookup(&hits),
            details: serde_json::json!({ "count": hits.len() }),
            is_error: false,
        })
    }
}
