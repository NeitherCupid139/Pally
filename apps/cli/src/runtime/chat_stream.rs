//! Resumable chat streaming types and frame writer (`text_delta`, `complete`, `error`).

use crate::error::Error;
use crate::store::chat_stream::{ChatFrameTextUpdate, ChatStreamRecord};
use crate::store::Store;
use crate::util::now_ms;
use serde::{Deserialize, Serialize};

/// Structured error carried in a terminal `error` stream frame.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatStreamError {
    pub code: String,
    pub message: String,
    pub retryable: bool,
}

impl ChatStreamError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
            retryable: false,
        }
    }

    pub fn retryable(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
            retryable: true,
        }
    }
}

/// Outer host-to-shared-UI stream frame.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub enum ChatStreamFrame {
    TextDelta {
        task_id: String,
        bot_id: String,
        session_id: String,
        source_message_id: String,
        stream_id: String,
        seq: u64,
        text: String,
    },
    Complete {
        task_id: String,
        bot_id: String,
        session_id: String,
        source_message_id: String,
        stream_id: String,
        seq: u64,
    },
    Error {
        task_id: String,
        bot_id: String,
        session_id: String,
        source_message_id: String,
        stream_id: String,
        seq: u64,
        error: ChatStreamError,
    },
}

impl ChatStreamFrame {
    pub fn validate_identity(&self) -> Result<(), ChatStreamError> {
        let (task_id, session_id, source_message_id, stream_id, bot_id, seq) = match self {
            Self::TextDelta {
                task_id,
                bot_id,
                session_id,
                source_message_id,
                stream_id,
                seq,
                ..
            }
            | Self::Complete {
                task_id,
                bot_id,
                session_id,
                source_message_id,
                stream_id,
                seq,
            }
            | Self::Error {
                task_id,
                bot_id,
                session_id,
                source_message_id,
                stream_id,
                seq,
                ..
            } => (
                task_id,
                session_id,
                source_message_id,
                stream_id,
                bot_id,
                seq,
            ),
        };
        validate_task_session(task_id, session_id)?;
        if bot_id.is_empty()
            || stream_id.is_empty()
            || *seq == 0
            || source_message_id
                .parse::<i64>()
                .ok()
                .filter(|source| *source > 0)
                .is_none()
        {
            return Err(ChatStreamError::new(
                "INVALID_STREAM_FRAME",
                "stream frame 的 stream/source/seq 字段无效",
            ));
        }
        Ok(())
    }
}

/// Receipt for the stable assistant feed row and one chat-turn stream.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatStreamStartReceipt {
    pub request_id: String,
    pub task_id: String,
    pub bot_id: String,
    pub session_id: String,
    /// Decimal `chat_messages.seq`, persisted before the model turn starts.
    pub source_message_id: String,
    pub stream_id: String,
    pub after_seq: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub user_message_seq: Option<i64>,
}

impl ChatStreamStartReceipt {
    pub fn validate_identity(&self) -> Result<(), ChatStreamError> {
        validate_task_session(&self.task_id, &self.session_id)?;
        if !valid_opaque_id(&self.request_id)
            || self.request_id == self.stream_id
            || self.request_id == self.source_message_id
            || self.stream_id.is_empty()
            || self.bot_id.is_empty()
            || self
                .source_message_id
                .parse::<i64>()
                .ok()
                .filter(|seq| *seq > 0)
                .is_none()
            || self.after_seq != 0
        {
            return Err(ChatStreamError::new(
                "INVALID_STREAM_RECEIPT",
                "stream start receipt 的 stream/source/afterSeq 字段无效",
            ));
        }
        Ok(())
    }
}

/// Runtime-only context attached to a `ChatTrigger::User` stream.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChatStreamContext {
    pub request_id: String,
    pub task_id: String,
    pub bot_id: String,
    pub session_id: String,
    pub source_message_id: String,
    pub stream_id: String,
}

impl From<&ChatStreamStartReceipt> for ChatStreamContext {
    fn from(receipt: &ChatStreamStartReceipt) -> Self {
        Self {
            request_id: receipt.request_id.clone(),
            task_id: receipt.task_id.clone(),
            bot_id: receipt.bot_id.clone(),
            session_id: receipt.session_id.clone(),
            source_message_id: receipt.source_message_id.clone(),
            stream_id: receipt.stream_id.clone(),
        }
    }
}

impl ChatStreamContext {
    pub fn validate_identity(&self) -> Result<(), ChatStreamError> {
        validate_task_session(&self.task_id, &self.session_id)?;
        if !valid_opaque_id(&self.request_id)
            || self.request_id == self.stream_id
            || self.request_id == self.source_message_id
            || self.bot_id.is_empty()
            || self.stream_id.is_empty()
            || self
                .source_message_id
                .parse::<i64>()
                .ok()
                .filter(|seq| *seq > 0)
                .is_none()
        {
            return Err(ChatStreamError::new(
                "INVALID_STREAM_CONTEXT",
                "runtime stream context 缺少有效 owner/source",
            ));
        }
        Ok(())
    }
}

/// Caller-owned idempotency key plus the legacy chat request body.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ChatSendStreamRequest {
    pub request_id: String,
    pub chat: crate::api::ChatSend,
}

impl ChatSendStreamRequest {
    pub fn validate(&self) -> Result<(), ChatStreamError> {
        if !valid_opaque_id(&self.request_id) {
            return Err(ChatStreamError::new(
                "INVALID_REQUEST_ID",
                "requestId 必须是 1–128 个 ASCII 字母、数字或 - _ . :",
            ));
        }
        if self.chat.prompt.trim().is_empty() {
            return Err(ChatStreamError::new(
                "INVALID_PROMPT",
                "chat.prompt 不能为空",
            ));
        }
        Ok(())
    }
}

fn validate_task_session(task_id: &str, session_id: &str) -> Result<(), ChatStreamError> {
    if task_id.is_empty() || session_id.is_empty() || task_id != session_id {
        return Err(ChatStreamError::new(
            "TASK_SESSION_MISMATCH",
            "taskId 与 sessionId 必须存在且严格相等",
        ));
    }
    Ok(())
}

/// Accept caller-owned opaque IDs without permitting control characters or paths.
pub fn valid_opaque_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 128
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b':'))
}

#[derive(Clone)]
pub struct ChatStreamWriter {
    store: Store,
    context: ChatStreamContext,
}

impl ChatStreamWriter {
    pub fn new(store: Store, context: ChatStreamContext) -> Result<Self, ChatStreamError> {
        let record = store
            .chat_validate_stream_owner(
                &context.stream_id,
                &context.task_id,
                &context.session_id,
                &context.source_message_id,
            )
            .map_err(storage_error)?;
        if record.bot_id != context.bot_id {
            return Err(ChatStreamError::new(
                "STREAM_OWNER_MISMATCH",
                "stream context botId 与持久化 owner 不匹配",
            ));
        }
        Ok(Self { store, context })
    }

    pub fn text(&self, text: &str) -> Result<(), ChatStreamError> {
        if text.is_empty() {
            return Ok(());
        }
        self.append_frame(
            None,
            Some(ChatFrameTextUpdate::Append(text.to_string())),
            |record, seq| {
                Ok(ChatStreamFrame::TextDelta {
                    task_id: record.task_id.clone(),
                    bot_id: record.bot_id.clone(),
                    session_id: record.session_id.clone(),
                    source_message_id: record.source_message_id(),
                    stream_id: record.stream_id.clone(),
                    seq,
                    text: text.to_string(),
                })
            },
        )
    }

    pub fn complete(&self, final_text: &str) -> Result<(), ChatStreamError> {
        self.append_frame(
            Some("complete"),
            Some(ChatFrameTextUpdate::Replace(final_text.to_string())),
            |record, seq| {
                Ok(ChatStreamFrame::Complete {
                    task_id: record.task_id.clone(),
                    bot_id: record.bot_id.clone(),
                    session_id: record.session_id.clone(),
                    source_message_id: record.source_message_id(),
                    stream_id: record.stream_id.clone(),
                    seq,
                })
            },
        )
    }

    pub fn error(&self, error: ChatStreamError) -> Result<(), ChatStreamError> {
        self.append_frame(Some("error"), None, |record, seq| {
            Ok(ChatStreamFrame::Error {
                task_id: record.task_id.clone(),
                bot_id: record.bot_id.clone(),
                session_id: record.session_id.clone(),
                source_message_id: record.source_message_id(),
                stream_id: record.stream_id.clone(),
                seq,
                error,
            })
        })
    }

    fn append_frame<T: serde::Serialize>(
        &self,
        terminal: Option<&str>,
        text_update: Option<ChatFrameTextUpdate>,
        build: impl FnOnce(&ChatStreamRecord, u64) -> crate::error::Result<T>,
    ) -> Result<(), ChatStreamError> {
        self.store
            .chat_append_frame(
                &self.context.stream_id,
                terminal,
                text_update,
                now_ms(),
                build,
            )
            .map(|_| ())
            .map_err(storage_error)
    }
}

pub struct ChatStreamProcessor {
    writer: ChatStreamWriter,
    failed: bool,
    terminal: bool,
}

impl ChatStreamProcessor {
    pub fn new(store: Store, context: ChatStreamContext) -> Result<Self, ChatStreamError> {
        let writer = ChatStreamWriter::new(store, context)?;
        Ok(Self {
            writer,
            failed: false,
            terminal: false,
        })
    }

    pub fn feed_delta(&mut self, actual_delta: &str) -> Result<(), ChatStreamError> {
        if self.failed || self.terminal {
            return Err(ChatStreamError::new(
                "STREAM_FAILED",
                "chat stream 已进入终态错误",
            ));
        }
        self.writer.text(actual_delta)
    }

    pub fn inject_relay_text(&self, text: &str) -> Result<(), ChatStreamError> {
        if self.failed || self.terminal || text.trim().is_empty() {
            return Ok(());
        }
        self.writer.text(text)
    }

    pub fn complete(&mut self, final_text: &str) -> Result<(), ChatStreamError> {
        if self.failed || self.terminal {
            return Err(ChatStreamError::new(
                "STREAM_FAILED",
                "chat stream 已失败或终结，不能再次 complete",
            ));
        }
        self.writer.complete(final_text)?;
        self.terminal = true;
        Ok(())
    }

    pub fn fail(&mut self, error: ChatStreamError) -> Result<(), ChatStreamError> {
        if self.failed || self.terminal {
            return Ok(());
        }
        self.failed = true;
        self.terminal = true;
        self.writer.error(error)
    }
}

fn storage_error(_error: Error) -> ChatStreamError {
    ChatStreamError::retryable(
        "CHAT_STREAM_STORAGE_ERROR",
        "Chat stream state could not be committed",
    )
}
