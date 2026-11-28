use crate::error::{Error, Result};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

use super::Store;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ChatStreamRecord {
    pub stream_id: String,
    pub task_id: String,
    pub bot_id: String,
    pub session_id: String,
    pub source_message_seq: i64,
    pub status: String,
    pub last_seq: i64,
    pub created_at: i64,
}

impl ChatStreamRecord {
    pub fn source_message_id(&self) -> String {
        self.source_message_seq.to_string()
    }

    pub fn terminal(&self) -> bool {
        self.status != "open"
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChatStoredFrame {
    pub seq: i64,
    pub frame_json: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ChatStreamBatch {
    pub record: ChatStreamRecord,
    pub frames: Vec<ChatStoredFrame>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ChatStartRequestState {
    New {
        stream_id: String,
    },
    Processing {
        stream_id: Option<String>,
    },
    Complete {
        stream_id: String,
        receipt_json: String,
    },
    Failed {
        error_code: String,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ChatFrameTextUpdate {
    Append(String),
    Replace(String),
}

impl Store {
    /// Persist one chat stream under the dispatched Task.id (or the `chat:<bot>`
    /// pseudo owner for front-chat streams).
    pub fn chat_start_stream(
        &self,
        user_message_seq: i64,
        task_id: &str,
        stream_id: &str,
        now_ms: i64,
    ) -> Result<ChatStreamRecord> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let (bot_id, stored_task_id): (String, Option<String>) = tx.query_row(
                "SELECT bot_id,task_id FROM chat_messages WHERE seq=?1 AND role='user'",
                params![user_message_seq],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?;
            if bot_id.trim().is_empty()
                || task_id.trim().is_empty()
                || stream_id.trim().is_empty()
            {
                return Err(Error::store("chat stream 缺少持久 task/bot/stream owner"));
            }
            if stored_task_id
                .as_deref()
                .is_some_and(|owner| owner != task_id)
            {
                return Err(Error::store("chat user row 已绑定到其他 task"));
            }
            let task_exists: bool = task_id.starts_with("chat:")
                || tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM tasks WHERE id=?1)",
                    params![task_id],
                    |row| row.get(0),
                )?;
            if !task_exists {
                return Err(Error::store("chat stream task owner 不存在"));
            }
            tx.execute(
                "UPDATE chat_messages SET task_id=?1 WHERE seq=?2 AND bot_id=?3 AND role='user' AND (task_id IS NULL OR task_id=?1)",
                params![task_id, user_message_seq, bot_id],
            )?;
            let task_id = task_id.to_string();
            let session_id = task_id.clone();

            tx.execute(
                "INSERT INTO chat_messages(bot_id,role,text,task_id,created_at) VALUES(?1,'assistant','',?2,?3)",
                params![bot_id, task_id, now_ms],
            )?;
            let source_message_seq = tx.last_insert_rowid();
            tx.execute(
                "INSERT INTO chat_streams(stream_id,task_id,bot_id,session_id,source_message_id,status,last_seq,created_at,updated_at) VALUES(?1,?2,?3,?4,?5,'open',0,?6,?6)",
                params![stream_id, task_id, bot_id, session_id, source_message_seq, now_ms],
            )?;
            tx.commit()?;
            Ok(ChatStreamRecord {
                stream_id: stream_id.to_string(),
                task_id,
                bot_id,
                session_id,
                source_message_seq,
                status: "open".into(),
                last_seq: 0,
                created_at: now_ms,
            })
        })
    }

    pub fn chat_stream_record(&self, stream_id: &str) -> Result<ChatStreamRecord> {
        self.with(|conn| {
            conn.query_row(
                "SELECT stream_id,task_id,bot_id,session_id,source_message_id,status,last_seq,created_at FROM chat_streams WHERE stream_id=?1",
                params![stream_id],
                stream_record_from_row,
            )
            .map_err(Into::into)
        })
    }

    /// 兜底把一条仍开着的流置为终态（不追加帧），避免 SSE 消费端无限轮询。
    pub fn chat_abort_stream(&self, stream_id: &str, now_ms: i64) -> Result<bool> {
        self.with(|conn| {
            let changed = conn.execute(
                "UPDATE chat_streams SET status='error',updated_at=?2 WHERE stream_id=?1 AND status='open'",
                params![stream_id, now_ms],
            )?;
            Ok(changed == 1)
        })
    }

    pub fn chat_validate_stream_owner(
        &self,
        stream_id: &str,
        task_id: &str,
        session_id: &str,
        source_message_id: &str,
    ) -> Result<ChatStreamRecord> {
        let record = self.chat_stream_record(stream_id)?;
        if record.task_id != task_id
            || task_id != session_id
            || record.session_id != record.task_id
            || record.session_id != session_id
            || record.source_message_id() != source_message_id
        {
            return Err(Error::store("chat stream owner 与持久化 stream 不匹配"));
        }
        self.with(|conn| {
            let (bot_id, role, row_task_id): (String, String, Option<String>) = conn.query_row(
                "SELECT bot_id,role,task_id FROM chat_messages WHERE seq=?1",
                params![record.source_message_seq],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )?;
            if bot_id != record.bot_id
                || role != "assistant"
                || row_task_id.as_deref() != Some(record.task_id.as_str())
            {
                return Err(Error::store("chat source assistant row owner 不匹配"));
            }
            Ok(record)
        })
    }

    pub fn chat_stream_after(
        &self,
        stream_id: &str,
        after_seq: i64,
        limit: usize,
    ) -> Result<ChatStreamBatch> {
        self.with(|conn| {
            let record = conn.query_row(
                "SELECT stream_id,task_id,bot_id,session_id,source_message_id,status,last_seq,created_at FROM chat_streams WHERE stream_id=?1",
                params![stream_id],
                stream_record_from_row,
            )?;
            let mut statement = conn.prepare(
                "SELECT seq,frame_json FROM chat_stream_frames WHERE stream_id=?1 AND seq>?2 ORDER BY seq ASC LIMIT ?3",
            )?;
            let frames = statement
                .query_map(params![stream_id, after_seq, limit as i64], |row| {
                    Ok(ChatStoredFrame {
                        seq: row.get(0)?,
                        frame_json: row.get(1)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(ChatStreamBatch { record, frames })
        })
    }

    /// Appends one frame and optionally updates the assistant message row in a single transaction.
    /// `terminal` is `None`, `Some("complete")`, or `Some("error")`.
    pub fn chat_append_frame<T: Serialize>(
        &self,
        stream_id: &str,
        terminal: Option<&str>,
        text_update: Option<ChatFrameTextUpdate>,
        now_ms: i64,
        make_frame: impl FnOnce(&ChatStreamRecord, u64) -> Result<T>,
    ) -> Result<T> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let mut record = tx.query_row(
                "SELECT stream_id,task_id,bot_id,session_id,source_message_id,status,last_seq,created_at FROM chat_streams WHERE stream_id=?1",
                params![stream_id],
                stream_record_from_row,
            )?;
            if record.status != "open" {
                return Err(Error::store("chat stream 已终结"));
            }
            if !matches!(terminal, None | Some("complete") | Some("error")) {
                return Err(Error::store("chat stream terminal 状态无效"));
            }
            let next_seq_i64 = record
                .last_seq
                .checked_add(1)
                .ok_or_else(|| Error::store("chat stream frame sequence 溢出"))?;
            let next_seq = u64::try_from(next_seq_i64)
                .map_err(|_| Error::store("chat stream frame sequence 非法"))?;

            match text_update {
                Some(ChatFrameTextUpdate::Replace(text)) => {
                    let changed = tx.execute(
                        "UPDATE chat_messages SET text=?2 WHERE seq=?1 AND bot_id=?3 AND role='assistant'",
                        params![record.source_message_seq, text, record.bot_id],
                    )?;
                    if changed != 1 {
                        return Err(Error::store("chat assistant placeholder owner 不匹配"));
                    }
                }
                Some(ChatFrameTextUpdate::Append(text)) => {
                    let changed = tx.execute(
                        "UPDATE chat_messages SET text=text || ?2 WHERE seq=?1 AND bot_id=?3 AND role='assistant'",
                        params![record.source_message_seq, text, record.bot_id],
                    )?;
                    if changed != 1 {
                        return Err(Error::store("chat assistant placeholder owner 不匹配"));
                    }
                }
                None => {}
            }

            let frame = make_frame(&record, next_seq)?;
            let frame_json = serde_json::to_string(&frame)?;
            tx.execute(
                "INSERT INTO chat_stream_frames(stream_id,seq,frame_json,created_at) VALUES(?1,?2,?3,?4)",
                params![record.stream_id, next_seq_i64, frame_json, now_ms],
            )?;
            let next_status = terminal.unwrap_or("open");
            tx.execute(
                "UPDATE chat_streams SET last_seq=?2,status=?3,updated_at=?4 WHERE stream_id=?1 AND status='open'",
                params![record.stream_id, next_seq_i64, next_status, now_ms],
            )?;
            tx.commit()?;
            record.last_seq = next_seq_i64;
            record.status = next_status.to_string();
            Ok(frame)
        })
    }

    pub fn chat_start_request_begin(
        &self,
        bot_id: &str,
        request_id: &str,
        request_hash: &str,
        proposed_stream_id: &str,
        now_ms: i64,
    ) -> Result<ChatStartRequestState> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let inserted = tx.execute(
                "INSERT OR IGNORE INTO chat_start_requests(bot_id,request_id,request_hash,stream_id,status,created_at,updated_at) VALUES(?1,?2,?3,NULL,'processing',?4,?4)",
                params![bot_id, request_id, request_hash, now_ms],
            )?;
            let (stored_hash, stream_id, status, receipt, error_code): (
                String,
                Option<String>,
                String,
                Option<String>,
                Option<String>,
            ) = tx.query_row(
                "SELECT request_hash,stream_id,status,receipt_json,error_code FROM chat_start_requests WHERE bot_id=?1 AND request_id=?2",
                params![bot_id, request_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
            )?;
            if stored_hash != request_hash {
                return Err(Error::store("requestId payload conflict"));
            }
            let state = match status.as_str() {
                "processing" => ChatStartRequestState::Processing { stream_id },
                "complete" => ChatStartRequestState::Complete {
                    stream_id: stream_id
                        .ok_or_else(|| Error::store("chat stream receipt stream missing"))?,
                    receipt_json: receipt
                        .ok_or_else(|| Error::store("chat stream receipt missing"))?,
                },
                "error" => ChatStartRequestState::Failed {
                    error_code: error_code.unwrap_or_else(|| "CHAT_STREAM_START_FAILED".into()),
                },
                _ => return Err(Error::store("chat start request state invalid")),
            };
            tx.commit()?;
            if inserted == 1 {
                Ok(ChatStartRequestState::New {
                    stream_id: proposed_stream_id.to_string(),
                })
            } else {
                Ok(state)
            }
        })
    }

    pub fn chat_start_request_finish(
        &self,
        bot_id: &str,
        request_id: &str,
        request_hash: &str,
        stream_id: &str,
        receipt_json: &str,
        now_ms: i64,
    ) -> Result<()> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let stream_exists: bool = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM chat_streams WHERE stream_id=?1 AND bot_id=?2)",
                params![stream_id, bot_id],
                |row| row.get(0),
            )?;
            if !stream_exists {
                return Err(Error::store("chat receipt stream is not persisted"));
            }
            let changed = tx.execute(
                "UPDATE chat_start_requests SET stream_id=?4,status='complete',receipt_json=?5,error_code=NULL,updated_at=?6 WHERE bot_id=?1 AND request_id=?2 AND request_hash=?3 AND status='processing'",
                params![bot_id, request_id, request_hash, stream_id, receipt_json, now_ms],
            )?;
            if changed == 0 {
                let existing: Option<(String, String)> = tx
                    .query_row(
                        "SELECT request_hash,receipt_json FROM chat_start_requests WHERE bot_id=?1 AND request_id=?2 AND status='complete'",
                        params![bot_id, request_id],
                        |row| Ok((row.get(0)?, row.get(1)?)),
                    )
                    .optional()?;
                if existing
                    .as_ref()
                    .map_or(true, |(hash, json)| hash != request_hash || json != receipt_json)
                {
                    return Err(Error::store("chat start request finish conflict"));
                }
            }
            tx.commit()?;
            Ok(())
        })
    }

    pub fn chat_start_request_fail(
        &self,
        bot_id: &str,
        request_id: &str,
        request_hash: &str,
        error_code: &str,
        now_ms: i64,
    ) -> Result<()> {
        self.with_mut(|conn| {
            conn.execute(
                "UPDATE chat_start_requests SET status='error',receipt_json=NULL,error_code=?4,updated_at=?5 WHERE bot_id=?1 AND request_id=?2 AND request_hash=?3 AND status='processing'",
                params![bot_id, request_id, request_hash, error_code, now_ms],
            )?;
            Ok(())
        })
    }
}

fn stream_record_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ChatStreamRecord> {
    Ok(ChatStreamRecord {
        stream_id: row.get(0)?,
        task_id: row.get(1)?,
        bot_id: row.get(2)?,
        session_id: row.get(3)?,
        source_message_seq: row.get(4)?,
        status: row.get(5)?,
        last_seq: row.get(6)?,
        created_at: row.get(7)?,
    })
}
