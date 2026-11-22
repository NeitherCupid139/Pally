use crate::error::{Error, Result};
use rusqlite::{params, OptionalExtension, Transaction};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

use super::Store;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct A2uiStreamRecord {
    pub stream_id: String,
    pub task_id: String,
    pub bot_id: String,
    pub session_id: String,
    pub source_message_seq: i64,
    pub status: String,
    pub last_seq: i64,
    pub created_at: i64,
}

impl A2uiStreamRecord {
    pub fn source_message_id(&self) -> String {
        self.source_message_seq.to_string()
    }

    pub fn terminal(&self) -> bool {
        self.status != "open"
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct A2uiStoredFrame {
    pub seq: i64,
    pub frame_json: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct A2uiStreamBatch {
    pub record: A2uiStreamRecord,
    pub frames: Vec<A2uiStoredFrame>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum A2uiStartRequestState {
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

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct A2uiSurfaceState {
    pub session_id: String,
    pub task_id: String,
    pub bot_id: String,
    pub surface_id: String,
    /// Immutable assistant source row that created this surface.
    pub source_message_seq: i64,
    pub stream_id: String,
    pub catalog_id: Option<String>,
    pub send_data_model: bool,
    pub components: BTreeMap<String, Value>,
    pub data_model: Value,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct A2uiPendingFunction {
    pub function_call_id: String,
    pub surface_id: Option<String>,
    pub function_name: String,
    pub catalog_id: String,
    pub call_json: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct A2uiPendingFunctionRecord {
    pub session_id: String,
    pub task_id: String,
    pub bot_id: String,
    pub source_message_seq: i64,
    pub stream_id: String,
    pub function_call_id: String,
    pub surface_id: Option<String>,
    pub function_name: String,
    pub catalog_id: String,
    pub call_json: String,
    pub status: String,
    pub response_json: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum A2uiSurfaceWrite {
    Create(A2uiSurfaceState),
    Update(A2uiSurfaceState),
    Delete(String),
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct A2uiFrameMutation {
    /// The exact official A2UI v1.0 agent-to-renderer envelope.
    pub envelope_json: Option<String>,
    pub envelope_surface_id: Option<String>,
    pub surface: Option<A2uiSurfaceWrite>,
    pub pending_function: Option<A2uiPendingFunction>,
    /// Function id and serialized official response envelope.
    pub resolve_function: Option<(String, String)>,
    /// User-visible text appended/replaced atomically with its corresponding frame.
    pub append_visible_text: Option<String>,
    pub replace_visible_text: Option<String>,
}

impl Store {
    /// Persist one stream under the actual dispatched Task.id (or the `chat:<bot>`
    /// pseudo owner for front-chat streams, ADR-0040). Its A2UI sessionId
    /// is the same server-owned task ID, never a caller-generated identifier.
    pub fn a2ui_start_stream(
        &self,
        user_message_seq: i64,
        task_id: &str,
        stream_id: &str,
        now_ms: i64,
    ) -> Result<A2uiStreamRecord> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let (bot_id, stored_task_id): (String, Option<String>) = tx.query_row(
                "SELECT bot_id,task_id FROM chat_messages WHERE seq=?1 AND role='user'",
                params![user_message_seq],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?;
            if bot_id.trim().is_empty() || task_id.trim().is_empty() || stream_id.trim().is_empty() {
                return Err(Error::store("A2UI stream 缺少持久 task/bot/stream owner"));
            }
            if stored_task_id.as_deref().is_some_and(|owner| owner != task_id) {
                return Err(Error::store("A2UI user row 已绑定到其他 task"));
            }
            // `chat:<bot>` 伪 owner 合法（ADR-0040）：单前台 Agent 模式里，流式
            // 回执绑前台对话回合本身（帧由 chat_turn 写），owner 用 bot 级伪 id，
            // 唯一且持久；其余 id 必须是真实任务行。
            let task_exists: bool = task_id.starts_with("chat:")
                || tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM tasks WHERE id=?1)",
                    params![task_id],
                    |row| row.get(0),
                )?;
            if !task_exists {
                return Err(Error::store("A2UI task owner 不存在"));
            }
            tx.execute(
                "UPDATE chat_messages SET task_id=?1 WHERE seq=?2 AND bot_id=?3 AND role='user' AND (task_id IS NULL OR task_id=?1)",
                params![task_id, user_message_seq, bot_id],
            )?;
            let existing_bot = tx
                .query_row(
                    "SELECT bot_id FROM a2ui_sessions WHERE task_id=?1",
                    params![task_id],
                    |row| row.get::<_, String>(0),
                )
                .optional()?;
            if existing_bot.as_deref().is_some_and(|owner| owner != bot_id) {
                return Err(Error::store("A2UI task session 已绑定到其他 bot"));
            }
            if existing_bot.is_none() {
                tx.execute(
                    "INSERT INTO a2ui_sessions(session_id,task_id,bot_id,created_at) VALUES(?1,?1,?2,?3)",
                    params![task_id, bot_id, now_ms],
                )?;
            }
            let task_id = task_id.to_string();
            let session_id = task_id.clone();

            tx.execute(
                "INSERT INTO chat_messages(bot_id,role,text,task_id,created_at) VALUES(?1,'assistant','',?2,?3)",
                params![bot_id, task_id, now_ms],
            )?;
            let source_message_seq = tx.last_insert_rowid();
            tx.execute(
                "INSERT INTO a2ui_streams(stream_id,task_id,bot_id,session_id,source_message_id,status,last_seq,created_at,updated_at) VALUES(?1,?2,?3,?4,?5,'open',0,?6,?6)",
                params![stream_id, task_id, bot_id, session_id, source_message_seq, now_ms],
            )?;
            tx.commit()?;
            Ok(A2uiStreamRecord {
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

    pub fn a2ui_stream_record(&self, stream_id: &str) -> Result<A2uiStreamRecord> {
        self.with(|conn| {
            conn.query_row(
                "SELECT stream_id,task_id,bot_id,session_id,source_message_id,status,last_seq,created_at FROM a2ui_streams WHERE stream_id=?1",
                params![stream_id],
                stream_record_from_row,
            )
            .map_err(Into::into)
        })
    }

    /// 兑底把一条仍开着的流置为终态（不追加帧）。
    ///
    /// 只在「连 owner 校验都过不了、写不了 error 帧」这种几乎不可达的路径上用：
    /// 消费端（SSE unfold）只据 `status != 'open'` 结束轮询，留一条永远开着的
    /// 记录就等于让客户端无限每 250ms 查库。
    pub fn a2ui_abort_stream(&self, stream_id: &str, now_ms: i64) -> Result<bool> {
        self.with(|conn| {
            let changed = conn.execute(
                "UPDATE a2ui_streams SET status='error',updated_at=?2 WHERE stream_id=?1 AND status='open'",
                params![stream_id, now_ms],
            )?;
            Ok(changed == 1)
        })
    }

    /// The renderer event is accepted only when every caller-supplied owner ID
    /// matches the persisted stream and its assistant feed row.
    pub fn a2ui_validate_stream_owner(
        &self,
        stream_id: &str,
        task_id: &str,
        session_id: &str,
        source_message_id: &str,
    ) -> Result<A2uiStreamRecord> {
        let record = self.a2ui_stream_record(stream_id)?;
        if record.task_id != task_id
            || task_id != session_id
            || record.session_id != record.task_id
            || record.session_id != session_id
            || record.source_message_id() != source_message_id
        {
            return Err(Error::store("A2UI event owner 与持久化 stream 不匹配"));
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
                return Err(Error::store("A2UI source assistant row owner 不匹配"));
            }
            let (session_task_id, session_bot_id): (String, String) = conn.query_row(
                "SELECT task_id,bot_id FROM a2ui_sessions WHERE session_id=?1",
                params![record.task_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?;
            if session_task_id != record.task_id || session_bot_id != record.bot_id {
                return Err(Error::store("A2UI task/session owner 不匹配"));
            }
            Ok(record)
        })
    }

    pub fn a2ui_stream_after(
        &self,
        stream_id: &str,
        after_seq: i64,
        limit: usize,
    ) -> Result<A2uiStreamBatch> {
        self.with(|conn| {
            let record = conn.query_row(
                "SELECT stream_id,task_id,bot_id,session_id,source_message_id,status,last_seq,created_at FROM a2ui_streams WHERE stream_id=?1",
                params![stream_id],
                stream_record_from_row,
            )?;
            let mut statement = conn.prepare(
                "SELECT seq,frame_json FROM a2ui_stream_frames WHERE stream_id=?1 AND seq>?2 ORDER BY seq ASC LIMIT ?3",
            )?;
            let frames = statement
                .query_map(params![stream_id, after_seq, limit as i64], |row| {
                    Ok(A2uiStoredFrame {
                        seq: row.get(0)?,
                        frame_json: row.get(1)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(A2uiStreamBatch { record, frames })
        })
    }

    /// Appends frame, protocol envelope, surface mutation and function correlation
    /// in one SQLite transaction. `terminal` is `None`, `complete`, or `error`.
    pub fn a2ui_append_frame<T: Serialize>(
        &self,
        stream_id: &str,
        terminal: Option<&str>,
        mutation: A2uiFrameMutation,
        now_ms: i64,
        make_frame: impl FnOnce(&A2uiStreamRecord, u64) -> Result<T>,
    ) -> Result<T> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let mut record = tx.query_row(
                "SELECT stream_id,task_id,bot_id,session_id,source_message_id,status,last_seq,created_at FROM a2ui_streams WHERE stream_id=?1",
                params![stream_id],
                stream_record_from_row,
            )?;
            if record.status != "open" {
                return Err(Error::store("A2UI stream 已终结"));
            }
            if !matches!(terminal, None | Some("complete") | Some("error")) {
                return Err(Error::store("A2UI terminal 状态无效"));
            }
            let next_seq_i64 = record
                .last_seq
                .checked_add(1)
                .ok_or_else(|| Error::store("A2UI frame sequence 溢出"))?;
            let next_seq = u64::try_from(next_seq_i64)
                .map_err(|_| Error::store("A2UI frame sequence 非法"))?;

            if let Some(envelope_json) = mutation.envelope_json.as_deref() {
                tx.execute(
                    "INSERT INTO a2ui_session_envelopes(session_id,task_id,bot_id,source_message_id,stream_id,surface_id,envelope_json,created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
                    params![record.session_id, record.task_id, record.bot_id, record.source_message_seq, record.stream_id, mutation.envelope_surface_id, envelope_json, now_ms],
                )?;
            }
            if let Some(surface) = mutation.surface.as_ref() {
                apply_surface_mutation(&tx, &record, surface, now_ms)?;
            }
            if let Some(pending) = mutation.pending_function.as_ref() {
                insert_pending_function(&tx, &record, pending, now_ms)?;
            }
            if let Some((function_call_id, response_json)) = mutation.resolve_function.as_ref() {
                let changed = tx.execute(
                    "UPDATE a2ui_pending_functions SET status='resolved',response_json=?3,updated_at=?4 WHERE session_id=?1 AND function_call_id=?2 AND status='pending'",
                    params![record.session_id, function_call_id, response_json, now_ms],
                )?;
                if changed != 1 {
                    return Err(Error::store("A2UI function response 无匹配的 pending call"));
                }
            }
            if let Some(text) = mutation.replace_visible_text.as_deref() {
                let changed = tx.execute(
                    "UPDATE chat_messages SET text=?2 WHERE seq=?1 AND bot_id=?3 AND role='assistant'",
                    params![record.source_message_seq, text, record.bot_id],
                )?;
                if changed != 1 {
                    return Err(Error::store("A2UI assistant placeholder owner 不匹配"));
                }
            }
            if let Some(text) = mutation.append_visible_text.as_deref() {
                let changed = tx.execute(
                    "UPDATE chat_messages SET text=text || ?2 WHERE seq=?1 AND bot_id=?3 AND role='assistant'",
                    params![record.source_message_seq, text, record.bot_id],
                )?;
                if changed != 1 {
                    return Err(Error::store("A2UI assistant placeholder owner 不匹配"));
                }
            }

            let frame = make_frame(&record, next_seq)?;
            let frame_json = serde_json::to_string(&frame)?;
            tx.execute(
                "INSERT INTO a2ui_stream_frames(stream_id,seq,frame_json,created_at) VALUES(?1,?2,?3,?4)",
                params![record.stream_id, next_seq_i64, frame_json, now_ms],
            )?;
            let next_status = terminal.unwrap_or("open");
            tx.execute(
                "UPDATE a2ui_streams SET last_seq=?2,status=?3,updated_at=?4 WHERE stream_id=?1 AND status='open'",
                params![record.stream_id, next_seq_i64, next_status, now_ms],
            )?;
            tx.commit()?;
            record.last_seq = next_seq_i64;
            record.status = next_status.to_string();
            Ok(frame)
        })
    }

    pub fn a2ui_append_visible_text(&self, stream_id: &str, text: &str) -> Result<()> {
        let record = self.a2ui_stream_record(stream_id)?;
        self.with(|conn| {
            conn.execute(
                "UPDATE chat_messages SET text=text || ?2 WHERE seq=?1 AND bot_id=?3 AND role='assistant'",
                params![record.source_message_seq, text, record.bot_id],
            )?;
            Ok(())
        })
    }

    pub fn a2ui_set_source_text(&self, stream_id: &str, text: &str) -> Result<()> {
        let record = self.a2ui_stream_record(stream_id)?;
        self.with(|conn| {
            conn.execute(
                "UPDATE chat_messages SET text=?2 WHERE seq=?1 AND bot_id=?3 AND role='assistant'",
                params![record.source_message_seq, text, record.bot_id],
            )?;
            Ok(())
        })
    }

    pub fn a2ui_surface(
        &self,
        session_id: &str,
        surface_id: &str,
    ) -> Result<Option<A2uiSurfaceState>> {
        self.with(|conn| {
            conn.query_row(
                "SELECT session_id,task_id,bot_id,surface_id,source_message_id,stream_id,catalog_id,send_data_model,components_json,data_model_json FROM a2ui_surfaces WHERE session_id=?1 AND surface_id=?2",
                params![session_id, surface_id],
                surface_from_row,
            )
            .optional()
            .map_err(Into::into)
        })
    }

    pub fn a2ui_surfaces(&self, session_id: &str) -> Result<Vec<A2uiSurfaceState>> {
        self.with(|conn| {
            let mut statement = conn.prepare(
                "SELECT session_id,task_id,bot_id,surface_id,source_message_id,stream_id,catalog_id,send_data_model,components_json,data_model_json FROM a2ui_surfaces WHERE session_id=?1 ORDER BY surface_id",
            )?;
            let rows = statement.query_map(params![session_id], surface_from_row)?;
            let surfaces = rows.collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(surfaces)
        })
    }

    pub fn a2ui_insert_pending_function(
        &self,
        record: &A2uiStreamRecord,
        pending: &A2uiPendingFunction,
        now_ms: i64,
    ) -> Result<()> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            insert_pending_function(&tx, record, pending, now_ms)?;
            tx.commit()?;
            Ok(())
        })
    }

    pub fn a2ui_pending_function(
        &self,
        session_id: &str,
        function_call_id: &str,
    ) -> Result<Option<A2uiPendingFunctionRecord>> {
        self.with(|conn| {
            conn.query_row(
                "SELECT session_id,task_id,bot_id,source_message_id,stream_id,function_call_id,surface_id,function_name,catalog_id,call_json,status,response_json FROM a2ui_pending_functions WHERE session_id=?1 AND function_call_id=?2",
                params![session_id, function_call_id],
                pending_function_from_row,
            )
            .optional()
            .map_err(Into::into)
        })
    }

    pub fn a2ui_resolve_pending_function(
        &self,
        session_id: &str,
        function_call_id: &str,
        response_json: &str,
        now_ms: i64,
    ) -> Result<()> {
        self.with(|conn| {
            let changed = conn.execute(
                "UPDATE a2ui_pending_functions SET status='resolved',response_json=?3,updated_at=?4 WHERE session_id=?1 AND function_call_id=?2 AND status='pending'",
                params![session_id, function_call_id, response_json, now_ms],
            )?;
            if changed != 1 {
                return Err(Error::store("A2UI function response 无匹配的 pending call"));
            }
            Ok(())
        })
    }

    /// Inserts an idempotency claim before renderer-event execution. A duplicate
    /// with a different body or an in-flight duplicate is rejected, never replayed.
    pub fn a2ui_renderer_event_begin(
        &self,
        record: &A2uiStreamRecord,
        event_id: &str,
        request_hash: &str,
        now_ms: i64,
    ) -> Result<Option<String>> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let existing = tx
                .query_row(
                    "SELECT request_hash,status,response_json FROM a2ui_renderer_events WHERE session_id=?1 AND event_id=?2",
                    params![record.session_id, event_id],
                    |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?, row.get::<_, Option<String>>(2)?)),
                )
                .optional()?;
            if let Some((prior_hash, status, response)) = existing {
                if prior_hash != request_hash {
                    return Err(Error::store("A2UI eventId 已用于不同 payload"));
                }
                if status == "complete" || status == "error" {
                    return response
                        .map(Some)
                        .ok_or_else(|| Error::store("A2UI event terminal row 缺少 response"));
                }
                return Err(Error::store("A2UI event 正在处理"));
            }
            tx.execute(
                "INSERT INTO a2ui_renderer_events(session_id,event_id,task_id,bot_id,source_message_id,stream_id,request_hash,status,response_json,created_at,updated_at) VALUES(?1,?2,?3,?4,?5,?6,?7,'processing',NULL,?8,?8)",
                params![record.session_id, event_id, record.task_id, record.bot_id, record.source_message_seq, record.stream_id, request_hash, now_ms],
            )?;
            tx.commit()?;
            Ok(None)
        })
    }

    pub fn a2ui_renderer_event_finish(
        &self,
        record: &A2uiStreamRecord,
        event_id: &str,
        response_json: &str,
        terminal_status: &str,
        now_ms: i64,
    ) -> Result<()> {
        if terminal_status != "complete" && terminal_status != "error" {
            return Err(Error::store("A2UI renderer event 终态无效"));
        }
        self.with(|conn| {
            let changed = conn.execute(
                "UPDATE a2ui_renderer_events SET status=?5,response_json=?6,updated_at=?7 WHERE session_id=?1 AND event_id=?2 AND task_id=?3 AND stream_id=?4 AND status='processing'",
                params![record.session_id, event_id, record.task_id, record.stream_id, terminal_status, response_json, now_ms],
            )?;
            if changed != 1 {
                return Err(Error::store("A2UI renderer event 幂等记录不匹配"));
            }
            Ok(())
        })
    }
}

fn stream_record_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<A2uiStreamRecord> {
    Ok(A2uiStreamRecord {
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

fn surface_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<A2uiSurfaceState> {
    let send_data_model: i64 = row.get(7)?;
    let components_json: String = row.get(8)?;
    let data_model_json: String = row.get(9)?;
    let components = serde_json::from_str(&components_json).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(8, rusqlite::types::Type::Text, Box::new(error))
    })?;
    let data_model = serde_json::from_str(&data_model_json).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(9, rusqlite::types::Type::Text, Box::new(error))
    })?;
    Ok(A2uiSurfaceState {
        session_id: row.get(0)?,
        task_id: row.get(1)?,
        bot_id: row.get(2)?,
        surface_id: row.get(3)?,
        source_message_seq: row.get(4)?,
        stream_id: row.get(5)?,
        catalog_id: row.get(6)?,
        send_data_model: send_data_model != 0,
        components,
        data_model,
    })
}

fn pending_function_from_row(
    row: &rusqlite::Row<'_>,
) -> rusqlite::Result<A2uiPendingFunctionRecord> {
    Ok(A2uiPendingFunctionRecord {
        session_id: row.get(0)?,
        task_id: row.get(1)?,
        bot_id: row.get(2)?,
        source_message_seq: row.get(3)?,
        stream_id: row.get(4)?,
        function_call_id: row.get(5)?,
        surface_id: row.get(6)?,
        function_name: row.get(7)?,
        catalog_id: row.get(8)?,
        call_json: row.get(9)?,
        status: row.get(10)?,
        response_json: row.get(11)?,
    })
}

fn apply_surface_mutation(
    tx: &Transaction<'_>,
    record: &A2uiStreamRecord,
    mutation: &A2uiSurfaceWrite,
    now_ms: i64,
) -> Result<()> {
    match mutation {
        A2uiSurfaceWrite::Create(surface) => {
            validate_surface_owner(record, surface)?;
            let components_json = serde_json::to_string(&surface.components)?;
            let data_model_json = serde_json::to_string(&surface.data_model)?;
            tx.execute(
                "INSERT INTO a2ui_surfaces(session_id,surface_id,task_id,bot_id,source_message_id,stream_id,catalog_id,send_data_model,components_json,data_model_json,updated_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
                params![surface.session_id, surface.surface_id, surface.task_id, surface.bot_id, surface.source_message_seq, surface.stream_id, surface.catalog_id, surface.send_data_model as i64, components_json, data_model_json, now_ms],
            )?;
        }
        A2uiSurfaceWrite::Update(surface) => {
            validate_surface_owner(record, surface)?;
            let components_json = serde_json::to_string(&surface.components)?;
            let data_model_json = serde_json::to_string(&surface.data_model)?;
            let changed = tx.execute(
                "UPDATE a2ui_surfaces SET catalog_id=?6,send_data_model=?7,components_json=?8,data_model_json=?9,updated_at=?10 WHERE session_id=?1 AND surface_id=?2 AND task_id=?3 AND bot_id=?4 AND source_message_id=?5 AND stream_id=?11",
                params![surface.session_id, surface.surface_id, surface.task_id, surface.bot_id, surface.source_message_seq, surface.catalog_id, surface.send_data_model as i64, components_json, data_model_json, now_ms, surface.stream_id],
            )?;
            if changed != 1 {
                return Err(Error::store(
                    "A2UI updateSurface owner 不匹配或 surface 不存在",
                ));
            }
        }
        A2uiSurfaceWrite::Delete(surface_id) => {
            let changed = tx.execute(
                "DELETE FROM a2ui_surfaces WHERE session_id=?1 AND surface_id=?2",
                params![record.session_id, surface_id],
            )?;
            if changed != 1 {
                return Err(Error::store("A2UI deleteSurface 目标不存在"));
            }
            tx.execute(
                "DELETE FROM a2ui_pending_functions WHERE session_id=?1 AND surface_id=?2 AND status='pending'",
                params![record.session_id, surface_id],
            )?;
        }
    }
    Ok(())
}

fn validate_surface_owner(record: &A2uiStreamRecord, surface: &A2uiSurfaceState) -> Result<()> {
    if surface.session_id != record.session_id
        || surface.task_id != record.task_id
        || surface.bot_id != record.bot_id
        || surface.surface_id.is_empty()
        || surface.source_message_seq <= 0
        || surface.stream_id.is_empty()
    {
        return Err(Error::store("A2UI surface owner 与当前 session 不匹配"));
    }
    Ok(())
}

fn insert_pending_function(
    tx: &Transaction<'_>,
    record: &A2uiStreamRecord,
    pending: &A2uiPendingFunction,
    now_ms: i64,
) -> Result<()> {
    if pending.function_call_id.is_empty()
        || pending.function_name.is_empty()
        || pending.catalog_id.is_empty()
    {
        return Err(Error::store("A2UI pending function 字段为空"));
    }
    tx.execute(
        "INSERT INTO a2ui_pending_functions(session_id,function_call_id,task_id,bot_id,source_message_id,stream_id,surface_id,function_name,catalog_id,call_json,status,response_json,created_at,updated_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,'pending',NULL,?11,?11)",
        params![record.session_id, pending.function_call_id, record.task_id, record.bot_id, record.source_message_seq, record.stream_id, pending.surface_id, pending.function_name, pending.catalog_id, pending.call_json, now_ms],
    )?;
    Ok(())
}

impl Store {
    pub fn a2ui_start_request_begin(
        &self,
        bot_id: &str,
        request_id: &str,
        request_hash: &str,
        proposed_stream_id: &str,
        now_ms: i64,
    ) -> Result<A2uiStartRequestState> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            // stream_id 必须先写 NULL：表带 `REFERENCES a2ui_streams(stream_id)`，
            // 而此刻流还没建（finish 才落流并回填真实 stream_id）；带值写入会被
            // `PRAGMA foreign_keys=ON` 以 FOREIGN KEY constraint failed 拒掉。
            // 占坑的 proposed_stream_id 只经返回值交给调用方。
            let inserted = tx.execute(
                "INSERT OR IGNORE INTO a2ui_start_requests(bot_id,request_id,request_hash,stream_id,status,created_at,updated_at) VALUES(?1,?2,?3,NULL,'processing',?4,?4)",
                params![bot_id, request_id, request_hash, now_ms],
            )?;
            let (stored_hash, stream_id, status, receipt, error_code): (
                String,
                Option<String>,
                String,
                Option<String>,
                Option<String>,
            ) = tx.query_row(
                "SELECT request_hash,stream_id,status,receipt_json,error_code FROM a2ui_start_requests WHERE bot_id=?1 AND request_id=?2",
                params![bot_id, request_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
            )?;
            if stored_hash != request_hash {
                return Err(Error::store("A2UI requestId payload conflict"));
            }
            let state = match status.as_str() {
                "processing" => A2uiStartRequestState::Processing { stream_id },
                "complete" => A2uiStartRequestState::Complete {
                    stream_id: stream_id.ok_or_else(|| Error::store("A2UI receipt stream missing"))?,
                    receipt_json: receipt.ok_or_else(|| Error::store("A2UI receipt missing"))?,
                },
                "error" => A2uiStartRequestState::Failed {
                    error_code: error_code.unwrap_or_else(|| "CHAT_STREAM_START_FAILED".into()),
                },
                _ => return Err(Error::store("A2UI request state invalid")),
            };
            tx.commit()?;
            if inserted == 1 {
                Ok(A2uiStartRequestState::New {
                    stream_id: proposed_stream_id.to_string(),
                })
            } else {
                Ok(state)
            }
        })
    }

    pub fn a2ui_start_request_finish(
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
                "SELECT EXISTS(SELECT 1 FROM a2ui_streams WHERE stream_id=?1 AND bot_id=?2)",
                params![stream_id, bot_id],
                |row| row.get(0),
            )?;
            if !stream_exists {
                return Err(Error::store("A2UI receipt stream is not persisted"));
            }
            let changed = tx.execute(
                "UPDATE a2ui_start_requests SET stream_id=?4,status='complete',receipt_json=?5,error_code=NULL,updated_at=?6 WHERE bot_id=?1 AND request_id=?2 AND request_hash=?3 AND status='processing'",
                params![bot_id, request_id, request_hash, stream_id, receipt_json, now_ms],
            )?;
            if changed == 0 {
                let existing: Option<(String, String)> = tx
                    .query_row(
                        "SELECT request_hash,receipt_json FROM a2ui_start_requests WHERE bot_id=?1 AND request_id=?2 AND status='complete'",
                        params![bot_id, request_id],
                        |row| Ok((row.get(0)?, row.get(1)?)),
                    )
                    .optional()?;
                if existing.as_ref().map_or(true, |(hash, json)| hash != request_hash || json != receipt_json) {
                    return Err(Error::store("A2UI request finish conflict"));
                }
            }
            tx.commit()?;
            Ok(())
        })
    }

    pub fn a2ui_start_request_fail(
        &self,
        bot_id: &str,
        request_id: &str,
        request_hash: &str,
        error_code: &str,
        now_ms: i64,
    ) -> Result<()> {
        self.with_mut(|conn| {
            conn.execute(
                "UPDATE a2ui_start_requests SET status='error',receipt_json=NULL,error_code=?4,updated_at=?5 WHERE bot_id=?1 AND request_id=?2 AND request_hash=?3 AND status='processing'",
                params![bot_id, request_id, request_hash, error_code, now_ms],
            )?;
            Ok(())
        })
    }
}
