//! Session 层 —— `rpi-harness` 接入（session 树 + JSONL 增量落盘 + 崩溃恢复）。
//!
//! **session ≠ 任务状态机**（`ARCHITECTURE.md` §1.1）：
//! - session 是「对话与执行的连续记录」，是崩溃恢复的单位；
//! - `Task` / `TaskEvent` / `Audit` 是业务状态与审计，是授权判定依据；
//!
//! 两者分开存储，不可合并。
//!
//! 落盘格式：`<data_dir>/sessions/<task_id>.jsonl`，
//! `rpi-harness` 以「每帧一行」写入；崩溃后从最后提交帧恢复，**不重放整轮**。
//! 撕裂的尾帧由 harness 自己修复（torn tail repair）。

use std::path::PathBuf;
use std::sync::Arc;

use crate::engine::env::{FileContent, FileSystem, OsExecutionEnv};
use crate::engine::harness::{
    Clock, DefaultIdGenerator, EntryOrder, EntryQuery, HeaderKind, IdGenerator,
    JsonlSessionStorage, JsonlV4Header, Session, SessionCreateOptions, SessionRepo, SessionStorage,
    SystemClock,
};
use crate::error::{Error, Result};

/// 会话目录句柄。
#[derive(Clone)]
pub struct Sessions {
    dir: PathBuf,
    fs: Arc<dyn FileSystem>,
}

impl Sessions {
    pub fn new(dir: impl Into<PathBuf>) -> Result<Self> {
        let dir = dir.into();
        std::fs::create_dir_all(&dir)?;
        // 会话 JSONL 含对话正文：目录只给本用户（NFR-PRIV-1）。
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700));
        }
        // harness 的 JSONL 后端需要 FileSystem 抽象：这里用真实的 OS 实现。
        let fs: Arc<dyn FileSystem> = Arc::new(OsExecutionEnv::with_cwd(dir.clone()));
        Ok(Self { dir, fs })
    }

    pub fn dir(&self) -> &PathBuf {
        &self.dir
    }

    fn path_for(&self, task_id: &str) -> String {
        self.dir
            .join(format!("{task_id}.jsonl"))
            .to_string_lossy()
            .into_owned()
    }

    /// 为一个任务**创建或恢复** session。
    ///
    /// - 文件不存在 → `create`（写 v4 header）。
    /// - 文件已存在 → `load`（重放记录 + 修复撕裂尾帧）。
    pub async fn open_or_create(&self, task_id: &str) -> Result<Session> {
        let path = self.path_for(task_id);
        let clock: Arc<dyn Clock> = Arc::new(SystemClock);
        let ids: Arc<dyn IdGenerator> = Arc::new(DefaultIdGenerator::new());

        let storage: Arc<dyn SessionStorage> = if std::path::Path::new(&path).exists() {
            tracing::info!(target: "pally::session", task_id, path, "恢复已有 session");
            Arc::new(
                JsonlSessionStorage::load(self.fs.clone(), &path, clock, ids)
                    .await
                    .map_err(|e| Error::store(format!("加载 session 失败：{e}")))?,
            )
        } else {
            let header = JsonlV4Header {
                kind: HeaderKind,
                version: 4,
                id: task_id.to_string(),
                created_at: chrono::Utc::now().timestamp_millis(),
                cwd: self.dir.to_string_lossy().into_owned(),
                parent_session_id: None,
                legacy_parent_session_path: None,
                metadata: None,
            };
            let _ = FileContent::Text(String::new()); // 类型提示：该后端用文本帧
            Arc::new(
                JsonlSessionStorage::create(self.fs.clone(), &path, header, clock, ids)
                    .await
                    .map_err(|e| Error::store(format!("创建 session 失败：{e}")))?,
            )
        };

        Ok(Session::new(storage, None))
    }

    /// 列出本机所有 session 文件（按修改时间倒序）。
    pub fn list(&self) -> Result<Vec<PathBuf>> {
        let mut out = Vec::new();
        let Ok(rd) = std::fs::read_dir(&self.dir) else {
            return Ok(out);
        };
        for e in rd.flatten() {
            let p = e.path();
            if p.extension().and_then(|s| s.to_str()) == Some("jsonl") {
                out.push(p);
            }
        }
        out.sort_by_key(|p| {
            std::fs::metadata(p)
                .and_then(|m| m.modified())
                .ok()
                .map(std::cmp::Reverse)
        });
        Ok(out)
    }

    /// 会话是否已有记录（= 有没有未完成的工作）。
    ///
    /// 语义对齐 harness 的 `has_pending_resume()`：**不自动重放**，
    /// 由人工或策略决定继续还是放弃（`ROADMAP` P0 退出标准）。
    pub async fn has_records(&self, session: &Session) -> Result<bool> {
        let entries = session
            .find_entries(&EntryQuery::default())
            .await
            .map_err(|e| Error::store(format!("读取 session 失败：{e}")))?;
        Ok(!entries.is_empty())
    }

    /// 读取会话的**文本 transcript**（(role, text) 升序；只取 user / assistant
    /// 文本帧，custom 条目与工具帧忽略）。供 `task.continue` 注入历史。
    pub async fn read_transcript(&self, session: &Session) -> Result<Vec<(String, String)>> {
        let entries = session
            .find_entries(&EntryQuery {
                order: Some(EntryOrder::OldestFirst),
                ..Default::default()
            })
            .await
            .map_err(|e| Error::store(format!("读取 session 失败：{e}")))?;
        let mut out = Vec::new();
        for e in entries {
            if let Some(m) = e.as_message() {
                match m {
                    rpi_agent::AgentMessage::User(u) => {
                        if let rpi_ai::types::UserContent::Text(t) = &u.content {
                            // 空白 user 帧不进历史：事件流会落空文本帧（与空
                            // assistant 帧同源），喂回模型只是噪声。
                            if !t.trim().is_empty() {
                                out.push(("user".into(), t.clone()));
                            }
                        }
                    }
                    rpi_agent::AgentMessage::Assistant(a) => {
                        let text = rpi_ai::types::Content::text_only(&a.content, "\n");
                        if !text.trim().is_empty() {
                            out.push(("assistant".into(), text));
                        }
                    }
                    _ => {}
                }
                continue;
            }
            // assistant 侧落盘是 `pally.transcript` custom 条目（见
            // `append_transcript`），续跑历史必须把它读回来。
            let flat = e.to_flat_json();
            if flat.get("customType").and_then(|v| v.as_str()) == Some("pally.transcript") {
                let Some(d) = flat.get("data") else { continue };
                let role = d.get("role").and_then(|v| v.as_str()).unwrap_or("");
                let text = d.get("text").and_then(|v| v.as_str()).unwrap_or("");
                if !text.trim().is_empty() {
                    out.push((role.to_string(), text.to_string()));
                }
            }
        }
        Ok(out)
    }

    /// 删除某任务的 session 文件（存在才删；幂等）。
    /// `running` 任务不得调用——会话是它的崩溃恢复单位（NFR-REL-1）。
    pub fn remove(&self, task_id: &str) -> Result<bool> {
        let path = self.path_for(task_id);
        if std::path::Path::new(&path).exists() {
            std::fs::remove_file(&path)?;
            Ok(true)
        } else {
            Ok(false)
        }
    }

    /// 显式新建（丢弃同名旧文件）。
    pub async fn recreate(&self, task_id: &str) -> Result<Session> {
        let path = self.path_for(task_id);
        if std::path::Path::new(&path).exists() {
            std::fs::remove_file(&path)?;
        }
        self.open_or_create(task_id).await
    }
}

/// 把一次运行的 transcript 追加进 session 文件（JSONL，逐条提交）。
///
/// 崩溃语义：每条 append 独立提交；先落用户消息，再落助手消息，
/// 因此重启后看到的是「最后提交的那一条」，不会出现半截消息。
pub async fn append_transcript(session: &Session, role: &str, text: &str) -> Result<()> {
    let msg = if role == "user" {
        crate::engine::user_text_message(text, chrono::Utc::now().timestamp_millis())
    } else {
        // 助手消息允许缺省（这里只持久化用户侧与自定义条目）；
        // 复杂消息由 harness 在真实运行时自己落盘，此处兜底为 custom 条目。
        session
            .append_custom_entry(
                "pally.transcript",
                Some(serde_json::json!({ "role": role, "text": text })),
            )
            .await
            .map_err(|e| Error::store(format!("写 session 失败：{e}")))?;
        return Ok(());
    };
    session
        .append_message(msg)
        .await
        .map_err(|e| Error::store(format!("写 session 失败：{e}")))?;
    Ok(())
}

/// 备用：用 `SqliteSessionRepo` 建一个内存态 session（诊断 / 快速命令用）。
pub async fn ephemeral(task_id: &str) -> Result<Session> {
    let repo = crate::engine::harness::SqliteSessionRepo::open(":memory:")
        .map_err(|e| Error::store(format!("打开内存 session 失败：{e}")))?;
    let storage = repo
        .create(&SessionCreateOptions {
            id: Some(task_id.to_string()),
            parent_session_id: None,
            metadata: None,
        })
        .await
        .map_err(|e| Error::store(format!("创建内存 session 失败：{e}")))?;
    Ok(Session::new(Arc::new(storage), None))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::harness::EntryQuery;

    // CR-1（NFR-REL-1 / P0.1b）：每帧一行、逐条提交；崩溃后从最后提交帧恢复，
    // 撕裂尾帧被修复，**不重放整轮**。
    #[tokio::test]
    async fn torn_tail_is_repaired_and_committed_entries_survive() {
        let dir = std::env::temp_dir().join(format!(
            "pally-session-test-{}",
            uuid::Uuid::now_v7().simple()
        ));
        let sessions = Sessions::new(&dir).expect("sessions");
        let task_id = "t-cr1";

        {
            let session = sessions.open_or_create(task_id).await.expect("create");
            append_transcript(&session, "user", "第一问")
                .await
                .expect("u1");
            append_transcript(&session, "assistant", "第一答")
                .await
                .expect("a1");
        }
        let committed = {
            let session = sessions.open_or_create(task_id).await.expect("reopen");
            session
                .find_entries(&EntryQuery::default())
                .await
                .expect("entries")
                .len()
        };
        assert!(committed >= 2, "已提交的条目应保留（得到 {committed}）");

        // 模拟崩溃：写入一个**撕裂的半帧**（无换行、非合法 JSON）。
        let path = dir.join(format!("{task_id}.jsonl"));
        {
            use std::io::Write;
            let mut f = std::fs::OpenOptions::new()
                .append(true)
                .open(&path)
                .expect("open jsonl");
            f.write_all(b"{\"type\":\"message\",\"partial\":tr")
                .expect("torn write");
        }

        // 重新打开：必须成功（修复尾帧），且已提交条目仍在。
        let session = sessions
            .open_or_create(task_id)
            .await
            .expect("恢复必须成功（修复撕裂尾帧）");
        let after = session
            .find_entries(&EntryQuery::default())
            .await
            .expect("entries after repair");
        assert!(
            after.len() >= committed,
            "恢复后条目不得减少：{committed} → {}",
            after.len()
        );
        assert!(sessions.has_records(&session).await.expect("has_records"));

        // 目录权限：会话正文只给本用户。
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(&dir)
                .expect("dir meta")
                .permissions()
                .mode()
                & 0o777;
            assert_eq!(mode, 0o700, "会话目录必须是 0700，实际 {mode:o}");
        }

        // 恢复后再追加一条：文件仍可用（不是只读降级）。
        append_transcript(&session, "user", "崩溃后继续")
            .await
            .expect("append after repair");

        let _ = std::fs::remove_dir_all(&dir);
    }
}
