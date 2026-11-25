//! AskHub —— ask_user（Pally Kit，ADR-0047）的进程内问答枢纽。
//!
//! 旧插件宿主的 `/v1/ask/*` 邮箱语义以 in-process 形态回归：`ask_user` 工具
//! 在 [`crate::loop::kit`] 里开一条待答问题（oneshot 回执），宿主桥的快照
//! `asks` 段从 [`AskHub::pending`] 读取，`/v1/ask/answer` 经 [`AskHub::answer`]
//! 把决定送回工具。问题不落盘：进程重启即消失（工具收到取消/失败，如实回给
//! 模型），与「会话正文不落密钥与正文」同一口径——问答内容只进任务审计的
//! tool_result 预览，不单独存表。

use std::collections::HashMap;
use std::sync::Mutex;

use tokio::sync::oneshot;

use crate::error::{Error, Result};

/// 一条回答（宿主桥 `/v1/ask/answer` 的载荷归一）。
#[derive(Debug, Clone)]
pub struct AskAnswer {
    /// 选择题的选项值（单选一个、多选多个；自由输入为空）。
    pub values: Vec<String>,
    /// 自由文本回答（选择题为空）。
    pub text: Option<String>,
}

struct PendingAsk {
    task_id: String,
    payload: serde_json::Value,
    created_at: i64,
    reply: oneshot::Sender<AskAnswer>,
}

/// 待答问题表：`request_id → PendingAsk`。
#[derive(Default)]
pub struct AskHub {
    inner: Mutex<HashMap<String, PendingAsk>>,
}

impl AskHub {
    pub fn new() -> Self {
        Self::default()
    }

    /// 开一条待答问题：返回 `(request_id, 回执接收端)`。
    pub fn open(
        &self,
        task_id: &str,
        payload: serde_json::Value,
    ) -> Result<(String, oneshot::Receiver<AskAnswer>)> {
        let id = uuid::Uuid::now_v7().to_string();
        let (tx, rx) = oneshot::channel();
        let mut map = self
            .inner
            .lock()
            .map_err(|_| Error::store("AskHub 被毒化"))?;
        map.insert(
            id.clone(),
            PendingAsk {
                task_id: task_id.to_string(),
                payload,
                created_at: crate::util::now_ms(),
                reply: tx,
            },
        );
        Ok((id, rx))
    }

    /// 宿主桥快照的 `asks` 段：待答问题（最新在前）。
    pub fn pending(&self) -> Vec<serde_json::Value> {
        let Ok(map) = self.inner.lock() else {
            return Vec::new();
        };
        let mut rows: Vec<(&String, &PendingAsk)> = map.iter().collect();
        rows.sort_by_key(|a| std::cmp::Reverse(a.1.created_at));
        rows.into_iter()
            .map(|(id, p)| {
                serde_json::json!({
                    "request_id": id,
                    "task_id": p.task_id,
                    "created_at": p.created_at,
                    "ui": p.payload,
                })
            })
            .collect()
    }

    /// 回答一条问题；`request_id` 不存在（已答 / 已取消 / 重启丢失）返回 false。
    pub fn answer(
        &self,
        request_id: &str,
        values: Option<Vec<String>>,
        text: Option<String>,
    ) -> bool {
        let pending = self.take(request_id);
        match pending {
            Some(p) => p
                .reply
                .send(AskAnswer {
                    values: values.unwrap_or_default(),
                    text,
                })
                .is_ok(),
            None => false,
        }
    }

    /// 任务收尾时清掉它的未答问题（防悬挂；发送端被丢弃 = 工具收到取消）。
    pub fn sweep_task(&self, task_id: &str) {
        let Ok(mut map) = self.inner.lock() else {
            return;
        };
        map.retain(|_, p| p.task_id != task_id);
    }

    fn take(&self, request_id: &str) -> Option<PendingAsk> {
        let Ok(mut map) = self.inner.lock() else {
            return None;
        };
        map.remove(request_id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_answer_roundtrip_and_missing_id() {
        let hub = AskHub::new();
        let payload = serde_json::json!({"question": "选一个", "choices": ["a", "b"]});
        let (id, mut rx) = hub.open("t1", payload).expect("open");
        assert_eq!(hub.pending().len(), 1);
        assert!(hub.answer(&id, Some(vec!["b".into()]), None), "应答成功");
        let got = rx.try_recv().ok();
        assert!(got.is_some(), "回答应送达回执");
        assert!(!hub.answer(&id, None, None), "重复应答返回 false");
        assert!(!hub.answer("nope", None, Some("x".into())), "未知 id false");
        assert!(hub.pending().is_empty());
    }

    #[test]
    fn sweep_task_only_clears_its_own() {
        let hub = AskHub::new();
        let (_a, _ra) = hub.open("t1", serde_json::json!({})).expect("a");
        let (b, _rb) = hub.open("t2", serde_json::json!({})).expect("b");
        hub.sweep_task("t1");
        let rest = hub.pending();
        assert_eq!(rest.len(), 1);
        assert_eq!(rest[0]["request_id"], b.as_str());
    }
}
