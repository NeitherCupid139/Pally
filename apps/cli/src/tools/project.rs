//! 项目共享上下文（P1.29，ADR-0034）：任务把结论写进所属项目的上下文文档。
//!
//! 文档存本库 `project_docs` 表（v26），项目内**每个任务**的提示词都带一段
//! 「## 项目：<名字>（共享上下文）」（`project.rs::context_block`）——某个任务
//! 里定下的结论，之后同项目的任务都能读到；这就是「共享上下文」的全部机制：
//! 一次构建、随工作不断丰富，纯本地、不出本机（NFR-PRIV-1）。
//!
//! 本工具**任务级注册**（不在全局 Registry）——构造时钉住当前项目，实例随
//! `guarded_toolset_for` 一起包 `GuardedRunner` 过策略 / 幂等 / 审计管线
//! （风险 R1，动作 `project.write`，与 `memory.write` / `soul.write` 同级）。

use async_trait::async_trait;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::{Error, Result};
use crate::store::Store;
use serde_json::Value;
use std::sync::Arc;
use tokio_util::sync::CancellationToken;

/// `project_note`：写一条当前项目的共享上下文文档（同标题覆盖）。
#[derive(Clone)]
pub struct ProjectNoteTool {
    store: Store,
    project_id: String,
}

impl ProjectNoteTool {
    pub fn new(store: &Store, project_id: &str) -> Self {
        Self {
            store: store.clone(),
            project_id: project_id.to_string(),
        }
    }
}

#[async_trait]
impl ToolRunner for ProjectNoteTool {
    fn name(&self) -> &str {
        "project_note"
    }

    fn description(&self) -> &str {
        "把结论、约定或决定写进当前项目的共享上下文：项目里所有任务（包括之后新开的）\
         都会在提示词里读到这份上下文。用**稳定的标题**归拢同类内容——同标题即覆盖，\
         写入前先看你已经拿到的项目上下文里有没有同标题的条目，有就整段重写它（保留\
         仍然有效的旧内容），别另起同义标题。只写对同项目后续工作有用的事：设计决定、\
         约定口径、进度结论、待办取舍；不要写一次性闲聊。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "title": {
                    "type": "string",
                    "description": "文档标题（如「数据库口径」「接口约定」）；同标题即覆盖"
                },
                "body": {
                    "type": "string",
                    "description": "完整正文（覆盖式写入：带上仍然有效的旧内容）"
                }
            },
            "required": ["title", "body"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let title = params["title"]
            .as_str()
            .ok_or_else(|| Error::tool("project_note", "缺少 title 参数"))?;
        let body = params["body"]
            .as_str()
            .ok_or_else(|| Error::tool("project_note", "缺少 body 参数"))?;
        let doc = self.store.project_doc_set(&self.project_id, title, body)?;
        Ok(ToolOutcome {
            text: format!(
                "已写入项目文档「{}」（{} 字，同项目后续任务都会读到）",
                doc.title,
                doc.body.chars().count()
            ),
            details: serde_json::json!({
                "project": self.project_id,
                "title": doc.title,
                "chars": doc.body.chars().count(),
            }),
            is_error: false,
            terminate: false,
        })
    }
}
