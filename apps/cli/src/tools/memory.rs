//! 助理长期记忆（P1.23）：存于本机 `memories` 表；任务工具实例固定绑定助理 ID。
//!
//! 提取 / 去重 / 修正的「决策」不做独立 pipeline——主对话的模型本来就在场，
//! 由它按 AGENT_RULES 的引导自己调这三个工具（Claude Code 同款路径）：
//! 重要事实主动 `memory_save`（同内容自动幂等）、接任务前主动 `memory_search`、
//! 过时记忆 `memory_delete`。检索是 LIKE 子串（中文可查；规模与隔离的升级
//! 路径见 store v21 注释）。全程本库，不出本机（NFR-PRIV-1）。

use async_trait::async_trait;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::{Error, Result};
use crate::store::Store;
use serde_json::Value;
use std::sync::Arc;
use tokio_util::sync::CancellationToken;

/// `memory_save`：把一条持久事实 / 偏好写进长期记忆。
#[derive(Clone)]
pub struct MemorySaveTool {
    store: Store,
    agent_id: String,
    task_id: Option<String>,
}

impl MemorySaveTool {
    pub fn new(store: &Store) -> Self {
        Self {
            store: store.clone(),
            agent_id: crate::store::LEGACY_SHARED_AGENT_ID.to_string(),
            task_id: None,
        }
    }

    pub fn for_agent(store: &Store, agent_id: &str, task_id: &str) -> Self {
        Self {
            store: store.clone(),
            agent_id: agent_id.to_string(),
            task_id: Some(task_id.to_string()),
        }
    }
}

#[async_trait]
impl ToolRunner for MemorySaveTool {
    fn name(&self) -> &str {
        "memory_save"
    }

    fn description(&self) -> &str {
        "把关于用户的持久事实或偏好写进当前助理的长期记忆。只存以后还会有用的事实：\
         身份、偏好、长期约定、常用项目与人名等；一次一条、一句话一个事实；不要存闲聊、\
         一次性任务细节，也不要自动保存敏感信息（如身份证、医疗信息、密码或凭据）；\
         系统会拒绝明显敏感内容。同一助理内相同内容会自动去重。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "content": {
                    "type": "string",
                    "description": "要记住的事实，一句话、一个事实（如「用户偏好中文回复」）"
                }
            },
            "required": ["content"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let content = params["content"]
            .as_str()
            .ok_or_else(|| Error::tool("memory_save", "缺少 content 参数"))?;
        let (id, created) =
            self.store
                .memory_save_for_agent(content, &self.agent_id, self.task_id.as_deref())?;
        let text = if created {
            format!("已记下：{content}")
        } else {
            format!("这条本来就在记忆里（已刷新时间戳）：{content}")
        };
        Ok(ToolOutcome {
            text,
            details: serde_json::json!({ "id": id, "created": created }),
            is_error: false,
            terminate: false,
        })
    }
}

/// `memory_search`：按关键词检索长期记忆（子串匹配，中文可查）。
#[derive(Clone)]
pub struct MemorySearchTool {
    store: Store,
    agent_id: String,
}

impl MemorySearchTool {
    pub fn new(store: &Store) -> Self {
        Self {
            store: store.clone(),
            agent_id: crate::store::LEGACY_SHARED_AGENT_ID.to_string(),
        }
    }

    pub fn for_agent(store: &Store, agent_id: &str) -> Self {
        Self {
            store: store.clone(),
            agent_id: agent_id.to_string(),
        }
    }
}

#[async_trait]
impl ToolRunner for MemorySearchTool {
    fn name(&self) -> &str {
        "memory_search"
    }

    fn description(&self) -> &str {
        "检索当前助理及旧共享区的长期记忆，不会读取其他助理的记录。接到任务时若可能涉及\
         用户的偏好、背景或以往交代过的事，先用它查一查（中文英文子串匹配）；不带关键词\
         = 列最近的记忆。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "关键词（子串匹配）；留空 = 列最近的记忆"
                },
                "limit": {
                    "type": "integer",
                    "description": "最多返回几条，默认 8，范围 1-50"
                }
            }
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let query = params["query"].as_str().unwrap_or("");
        let limit = params["limit"].as_u64().unwrap_or(8) as u32;
        let rows = self
            .store
            .memory_search_for_agent(&self.agent_id, query, limit)?;
        let text = if rows.is_empty() {
            "没有相关记忆。".to_string()
        } else {
            let lines: Vec<String> = rows
                .iter()
                .map(|m| {
                    let provenance = if m.agent_id == crate::store::LEGACY_SHARED_AGENT_ID {
                        "历史共享"
                    } else {
                        "当前助理"
                    };
                    format!("- [{provenance}] [{}] {}", m.id, m.content)
                })
                .collect();
            format!("找到 {} 条记忆：\n{}", rows.len(), lines.join("\n"))
        };
        Ok(ToolOutcome {
            text,
            details: serde_json::to_value(&rows).unwrap_or(Value::Null),
            is_error: false,
            terminate: false,
        })
    }
}

/// `memory_delete`：删一条过时 / 错误的记忆（先 `memory_search` 拿 id）。
#[derive(Clone)]
pub struct MemoryDeleteTool {
    store: Store,
    agent_id: String,
}

impl MemoryDeleteTool {
    pub fn new(store: &Store) -> Self {
        Self {
            store: store.clone(),
            agent_id: crate::store::LEGACY_SHARED_AGENT_ID.to_string(),
        }
    }

    pub fn for_agent(store: &Store, agent_id: &str) -> Self {
        Self {
            store: store.clone(),
            agent_id: agent_id.to_string(),
        }
    }
}

#[async_trait]
impl ToolRunner for MemoryDeleteTool {
    fn name(&self) -> &str {
        "memory_delete"
    }

    fn description(&self) -> &str {
        "删除当前助理的一条过时或错误记忆。先用 memory_search 找到记忆拿到 id，再删除；\
         无法删除其他助理或 legacy_shared 的记忆。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "id": { "type": "string", "description": "记忆 id（来自 memory_search）" }
            },
            "required": ["id"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let id = params["id"]
            .as_str()
            .ok_or_else(|| Error::tool("memory_delete", "缺少 id 参数"))?;
        let deleted = self.store.memory_delete_for_agent(id, &self.agent_id)?;
        Ok(ToolOutcome {
            text: if deleted {
                "已删除这条记忆。".to_string()
            } else {
                "没有找到这条记忆（可能已删过）。".to_string()
            },
            details: serde_json::json!({ "id": id, "deleted": deleted }),
            is_error: false,
            terminate: false,
        })
    }
}

#[cfg(test)]
mod memory_tool_tests {
    use super::*;

    fn store() -> Store {
        Store::in_memory().expect("in-memory store")
    }

    #[tokio::test]
    async fn save_is_idempotent_and_search_finds_chinese() {
        let s = store();
        let (id1, c1) = s.memory_save("用户偏好中文回复").unwrap();
        let (id2, c2) = s.memory_save("用户偏好中文回复").unwrap();
        assert!(c1);
        assert!(!c2);
        assert_eq!(id1, id2);

        let hits = s.memory_search("偏好", 8).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].content, "用户偏好中文回复");
        // LIKE 通配符不逃逸成万金油：字面 % 匹配不到任何东西。
        let none = s.memory_search("%", 8).unwrap();
        assert!(none.is_empty());
    }

    #[tokio::test]
    async fn delete_removes_row() {
        let s = store();
        let (id, _) = s.memory_save("测试一条").unwrap();
        assert!(s.memory_delete(&id).unwrap());
        assert!(!s.memory_delete(&id).unwrap());
        assert!(s.memory_search("测试", 8).unwrap().is_empty());
    }

    // ≥3 字查询走 FTS5 trigram（v23）：中文子串命中 + 删除后索引同步清空。
    #[tokio::test]
    async fn fts_long_query_hits_and_stays_in_sync() {
        let s = store();
        s.memory_save("用户通勤偏好搭地铁").unwrap();
        s.memory_save("用户偏好秋季活动").unwrap();
        let hits = s.memory_search("通勤偏好", 8).unwrap();
        assert_eq!(hits.len(), 1);
        assert!(hits[0].content.contains("通勤偏好"));
        // 短查询（2 字）回落 LIKE，照样命中。
        assert_eq!(s.memory_search("秋季", 8).unwrap().len(), 1);
        // 删除后 FTS 触发器同步清空，不残留索引行。
        assert!(s.memory_delete(&hits[0].id).unwrap());
        assert!(s.memory_search("通勤偏好", 8).unwrap().is_empty());
    }

    // v24：自动注入的多词扫描按命中词数排序；失效行检索与扫描都不再返回。
    #[tokio::test]
    async fn scan_terms_ranks_and_invalidate_hides() {
        let s = store();
        s.memory_save("用户喜欢花生酱").unwrap();
        s.memory_save("用户喜欢喝咖啡").unwrap();
        let hits = s.memory_scan_terms(&["花生".to_string()], 3).unwrap();
        assert_eq!(hits.len(), 1);
        assert!(hits[0].content.contains("花生"));
        // 命中词数多的排前，未命中词不带入噪声。
        let hits2 = s
            .memory_scan_terms(&["没有的词".to_string(), "咖啡".to_string()], 3)
            .unwrap();
        assert_eq!(hits2.len(), 1);
        assert!(hits2[0].content.contains("咖啡"));
        let id = hits2[0].id.clone();
        assert!(s.memory_invalidate(&id).unwrap());
        assert!(s
            .memory_scan_terms(&["咖啡".to_string()], 3)
            .unwrap()
            .is_empty());
        assert!(s.memory_search("咖啡", 8).unwrap().is_empty());
        // 幂等：已失效的行不再重复标记。
        assert!(!s.memory_invalidate(&id).unwrap());
    }

    #[tokio::test]
    async fn manager_blocks_sensitive_edits_and_hides_expired_memories() {
        let s = store();
        assert!(s.memory_save("用户的银行卡密码是 1234").is_err());
        let (id, _) = s.memory_save("用户偏好深色界面").unwrap();
        let expires_at = crate::util::now_ms() + 80;
        assert!(s
            .memory_update(&id, "用户偏好深色主题界面", Some(expires_at))
            .unwrap());
        assert!(s
            .memory_update(&id, "用户身份证号码是 123456789012345678", None)
            .is_err());

        let hits = s.memory_search("深色主题", 8).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].source, "user");
        assert!(hits[0].last_accessed.is_some());
        assert_eq!(hits[0].expires_at, Some(expires_at));

        std::thread::sleep(std::time::Duration::from_millis(100));
        assert!(s.memory_search("深色主题", 8).unwrap().is_empty());
        assert!(s
            .memory_scan_terms(&["深色主题".to_string()], 3)
            .unwrap()
            .is_empty());
    }
}
