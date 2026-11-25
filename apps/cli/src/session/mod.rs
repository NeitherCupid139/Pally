//! Session 层 —— octet `Session`（Agent 会话） + Pally transcript 侧车。
//!
//! **session ≠ 任务状态机**（`ARCHITECTURE.md` §1.1）：
//! - session 是「对话与执行的连续记录」，是崩溃恢复的单位；
//! - `Task` / `TaskEvent` / `Audit` 是业务状态与审计，是授权判定依据。
//!
//! 两个文件分开落盘（同一目录、同一 task id）：
//! - `<task>.jsonl`：octet 的会话日志（agent 上下文、工具结果、用量），
//!   由 `loop/` 在运行时打开/追加，崩溃语义由 octet 自己保证；
//! - `<task>.transcript.jsonl`：Pally 的文本 transcript 侧车（role + text），
//!   供 `task.continue` 注入历史与 UI 回看；每行一次 `write`，坏尾行读取时跳过。
//!
//! 本模块只把**路径**交给上层（[`TaskSession`]）：octet 的 `Session` 不是 `Sync`，
//! 跨 `tokio::spawn` 传递它的共享引用会让整个 run future 变成 `!Send`。

use std::path::{Path, PathBuf};

use crate::error::{Error, Result};
use octet_agent::Session;

/// 一个任务的会话句柄（只是路径；octet 会话由 `loop/` 打开）。
#[derive(Clone, Debug)]
pub struct TaskSession {
    path: PathBuf,
}

impl TaskSession {
    /// octet 会话文件路径。
    pub fn path(&self) -> &Path {
        &self.path
    }
}

/// 会话目录句柄。
#[derive(Clone)]
pub struct Sessions {
    dir: PathBuf,
}

impl Sessions {
    pub fn new(dir: impl Into<PathBuf>) -> Result<Self> {
        let dir = dir.into();
        std::fs::create_dir_all(&dir)?;
        // 会话正文只给本用户（NFR-PRIV-1）。
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700));
        }
        Ok(Self { dir })
    }

    pub fn dir(&self) -> &PathBuf {
        &self.dir
    }

    fn path_for(&self, task_id: &str) -> PathBuf {
        self.dir.join(format!("{task_id}.jsonl"))
    }

    /// transcript 侧车路径（与 octet 会话同目录、同 task id）。
    fn transcript_path(&self, task_id: &str) -> PathBuf {
        self.dir.join(format!("{task_id}.transcript.jsonl"))
    }

    /// 为一个任务**创建或恢复** session。
    pub async fn open_or_create(&self, task_id: &str) -> Result<TaskSession> {
        let path = self.path_for(task_id);
        if path.exists() {
            tracing::info!(target: "pally::session", task_id, path = %path.display(), "恢复已有 session");
        } else {
            // 只建头部就关：真正的读写由 loop/ 里的 octet agent 持有。
            Session::create(&path).map_err(|e| Error::store(format!("创建 session 失败：{e}")))?;
        }
        Ok(TaskSession { path })
    }

    /// 列出本机所有 session 文件（按修改时间倒序；不含 transcript 侧车）。
    pub fn list(&self) -> Result<Vec<PathBuf>> {
        let mut out = Vec::new();
        let Ok(rd) = std::fs::read_dir(&self.dir) else {
            return Ok(out);
        };
        for e in rd.flatten() {
            let p = e.path();
            let name = p.file_name().and_then(|s| s.to_str()).unwrap_or("");
            if name.ends_with(".jsonl") && !name.ends_with(".transcript.jsonl") {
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
    /// octet 会话与 transcript 侧车任一有内容即算有记录：正常运行时两者都写，
    /// 侧车是历史注入的唯一来源，因此不能只看 octet 的 entries。
    pub async fn has_records(&self, session: &TaskSession) -> Result<bool> {
        let opened = Session::open_read_only(&session.path)
            .map_err(|e| Error::store(format!("读取 session 失败：{e}")))?;
        if !opened.entries().is_empty() {
            return Ok(true);
        }
        Ok(!self.read_transcript(session).await?.is_empty())
    }

    /// 读取会话的**文本 transcript**（(role, text) 升序）。
    pub async fn read_transcript(&self, session: &TaskSession) -> Result<Vec<(String, String)>> {
        let path = session.path.with_extension("transcript.jsonl");
        let Ok(raw) = std::fs::read_to_string(&path) else {
            return Ok(Vec::new());
        };
        let mut out = Vec::new();
        for line in raw.lines() {
            let Ok(value) = serde_json::from_str::<serde_json::Value>(line) else {
                // 撕裂尾行 / 半帧：跳过，不重放整轮。
                continue;
            };
            let role = value.get("role").and_then(|v| v.as_str()).unwrap_or("");
            let text = value.get("text").and_then(|v| v.as_str()).unwrap_or("");
            if !text.trim().is_empty() {
                out.push((role.to_string(), text.to_string()));
            }
        }
        Ok(out)
    }

    /// 删除某任务的 session 文件（含 transcript 侧车；存在才删；幂等）。
    pub fn remove(&self, task_id: &str) -> Result<bool> {
        let mut removed = false;
        for path in [self.path_for(task_id), self.transcript_path(task_id)] {
            if path.exists() {
                std::fs::remove_file(&path)?;
                removed = true;
            }
        }
        Ok(removed)
    }

    /// 显式新建（丢弃同名旧文件）。
    pub async fn recreate(&self, task_id: &str) -> Result<TaskSession> {
        self.remove(task_id)?;
        self.open_or_create(task_id).await
    }
}

/// 把一次运行的 transcript 追加进侧车文件（JSONL，逐条提交）。
pub async fn append_transcript(session: &TaskSession, role: &str, text: &str) -> Result<()> {
    use std::io::{Read, Seek, SeekFrom, Write};
    let path = session.path.with_extension("transcript.jsonl");
    let line = serde_json::json!({ "role": role, "text": text }).to_string();
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .read(true)
        .append(true)
        .open(&path)?;
    // 上一次崩溃留下无换行的撕裂尾帧：先补换行，否则新帧会被粘在坏行上。
    let len = file.metadata()?.len();
    if len > 0 {
        file.seek(SeekFrom::Start(len - 1))?;
        let mut last = [0u8; 1];
        file.read_exact(&mut last)?;
        if last[0] != b'\n' {
            file.write_all(b"\n")?;
        }
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = file.set_permissions(std::fs::Permissions::from_mode(0o600));
    }
    writeln!(file, "{line}")?;
    Ok(())
}

/// 备用：建一个临时文件会话（诊断 / 快速命令用）。
pub fn ephemeral(task_id: &str) -> Result<TaskSession> {
    let path = std::env::temp_dir().join(format!(
        "pally-ephemeral-{task_id}-{}.jsonl",
        uuid::Uuid::now_v7()
    ));
    Session::create(&path).map_err(|e| Error::store(format!("创建内存 session 失败：{e}")))?;
    Ok(TaskSession { path })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sessions_dir_for_test() -> PathBuf {
        std::env::temp_dir().join(format!(
            "pally-session-test-{}",
            uuid::Uuid::now_v7().simple()
        ))
    }

    // CR-1（NFR-REL-1 / P0.1b）：transcript 逐条提交；撕裂尾帧被跳过，
    // 已提交条目仍在，**不重放整轮**。
    #[tokio::test]
    async fn torn_tail_is_skipped_and_committed_entries_survive() {
        let dir = sessions_dir_for_test();
        let sessions = Sessions::new(&dir).expect("sessions");
        let task_id = "t-cr1";

        let session = sessions.open_or_create(task_id).await.expect("create");
        append_transcript(&session, "user", "第一问")
            .await
            .expect("u1");
        append_transcript(&session, "assistant", "第一答")
            .await
            .expect("a1");

        // 模拟崩溃：写入一个**撕裂的半帧**（无换行、非合法 JSON）。
        {
            use std::io::Write;
            let path = session.path().with_extension("transcript.jsonl");
            let mut f = std::fs::OpenOptions::new()
                .append(true)
                .open(&path)
                .expect("open jsonl");
            f.write_all(b"{\"type\":\"message\",\"partial\":tr")
                .expect("torn write");
        }

        let reopened = sessions.open_or_create(task_id).await.expect("reopen");
        assert!(sessions.has_records(&reopened).await.expect("has_records"));
        let transcript = sessions.read_transcript(&reopened).await.expect("read");
        assert_eq!(transcript.len(), 2, "坏尾行应被跳过");
        assert_eq!(transcript[0], ("user".to_string(), "第一问".to_string()));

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
        append_transcript(&reopened, "user", "崩溃后继续")
            .await
            .expect("append after repair");
        let after = sessions.read_transcript(&reopened).await.expect("read2");
        assert_eq!(after.len(), 3);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn transcript_path_is_derived_from_session_path() {
        let dir = sessions_dir_for_test();
        let sessions = Sessions::new(&dir).expect("sessions");
        let session = sessions.open_or_create("task-42").await.expect("create");
        assert_eq!(
            session.path().with_extension("transcript.jsonl"),
            dir.join("task-42.transcript.jsonl")
        );
        let _ = std::fs::remove_dir_all(&dir);
    }
}
