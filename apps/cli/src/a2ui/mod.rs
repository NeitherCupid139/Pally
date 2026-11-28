//! A2UI v1.0 protocol surface for the Rust runtime.
//!
//! Protocol JSON resources are pinned under `spec/v1_0`; this module never fetches
//! schemas or catalogs at runtime. Unknown catalogs and malformed protocol data fail closed.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

pub mod protocol;
pub mod schema;
pub mod stream;

pub const BASIC_CATALOG_ID: &str =
    "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
pub const PALLY_CARD_CATALOG_ID: &str =
    "https://pally.ai/a2ui/v1_0/catalogs/cards/catalog.json";
pub const MAX_POLL_FRAME_LIMIT: usize = 100;
pub const DEFAULT_POLL_RETRY_AFTER_MS: u64 = 250;

pub fn is_allowlisted_catalog_id(id: &str) -> bool {
    id == BASIC_CATALOG_ID || id == PALLY_CARD_CATALOG_ID
}

/// Errors returned for invalid or unsupported A2UI protocol messages.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct A2uiProtocolError {
    pub code: String,
    pub message: String,
    pub retryable: bool,
}

impl A2uiProtocolError {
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

/// Outer host-to-shared-UI stream frame. `type` is the tagged union discriminator;
/// each A2UI envelope remains an unmodified official agent-to-renderer JSON object.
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
    A2ui {
        task_id: String,
        bot_id: String,
        session_id: String,
        source_message_id: String,
        stream_id: String,
        seq: u64,
        envelope: Value,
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
        error: A2uiProtocolError,
    },
}

/// Receipt for the stable assistant feed row and one chat-turn stream.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatStreamStartReceipt {
    pub request_id: String,
    pub task_id: String,
    /// Resolved by the server from the persisted conversation owner, never echoed
    /// from a stream/event request payload.
    pub bot_id: String,
    pub session_id: String,
    /// Decimal `chat_messages.seq`, persisted before the model turn starts.
    pub source_message_id: String,
    pub stream_id: String,
    pub after_seq: u64,
    /// 触发本流的 user 行 seq：壳用它把本地用户消息与 feed 行对上（编辑重发
    /// 以该行 seq 为锚）。仅即时启动回执携带；幂等重放与 renderer follow-up
    /// 回执为 None（壳已有该行，无需重放）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub user_message_seq: Option<i64>,
}

impl ChatStreamStartReceipt {
    pub fn validate_identity(&self) -> Result<(), A2uiProtocolError> {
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
            return Err(A2uiProtocolError::new(
                "INVALID_STREAM_RECEIPT",
                "A2UI start receipt 的 stream/source/afterSeq 字段无效",
            ));
        }
        Ok(())
    }
}

/// Bounded persisted-frame response for clients that can read one complete HTTP body.
/// This is not an end-to-end Relay transport guarantee; desktop/local may use SSE.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatStreamPollResponse {
    pub task_id: String,
    pub bot_id: String,
    pub session_id: String,
    pub source_message_id: String,
    pub stream_id: String,
    pub frames: Vec<ChatStreamFrame>,
    /// Inclusive cursor of the last returned frame; send it as `after_seq` next time.
    pub next_seq: u64,
    pub terminal: bool,
    pub retry_after_ms: u64,
}

impl ChatStreamPollResponse {
    pub fn validate_identity(&self) -> Result<(), A2uiProtocolError> {
        validate_task_session(&self.task_id, &self.session_id)?;
        if self.stream_id.is_empty()
            || self.bot_id.is_empty()
            || self
                .source_message_id
                .parse::<i64>()
                .ok()
                .filter(|seq| *seq > 0)
                .is_none()
        {
            return Err(A2uiProtocolError::new(
                "INVALID_STREAM_POLL",
                "A2UI stream poll 的 owner/source 字段无效",
            ));
        }
        for frame in &self.frames {
            frame.validate_identity()?;
            let matches = match frame {
                ChatStreamFrame::TextDelta {
                    task_id,
                    bot_id,
                    session_id,
                    source_message_id,
                    stream_id,
                    ..
                }
                | ChatStreamFrame::A2ui {
                    task_id,
                    bot_id,
                    session_id,
                    source_message_id,
                    stream_id,
                    ..
                }
                | ChatStreamFrame::Complete {
                    task_id,
                    bot_id,
                    session_id,
                    source_message_id,
                    stream_id,
                    ..
                }
                | ChatStreamFrame::Error {
                    task_id,
                    bot_id,
                    session_id,
                    source_message_id,
                    stream_id,
                    ..
                } => {
                    task_id == &self.task_id
                        && bot_id == &self.bot_id
                        && session_id == &self.session_id
                        && source_message_id == &self.source_message_id
                        && stream_id == &self.stream_id
                }
            };
            if !matches {
                return Err(A2uiProtocolError::new(
                    "STREAM_OWNER_MISMATCH",
                    "poll frame owner 与响应 owner 不一致",
                ));
            }
        }
        Ok(())
    }
}

impl ChatStreamFrame {
    pub fn validate_identity(&self) -> Result<(), A2uiProtocolError> {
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
            | Self::A2ui {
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
            return Err(A2uiProtocolError::new(
                "INVALID_STREAM_FRAME",
                "A2UI frame 的 stream/source/seq 字段无效",
            ));
        }
        Ok(())
    }
}

/// Official A2UI v1.0 renderer data-model transport metadata.
///
/// This object is outside the raw `renderer_to_agent` event envelope. The server
/// accepts it only for persisted surfaces configured with `sendDataModel: true`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct A2uiRendererDataModel {
    pub version: String,
    pub surfaces: BTreeMap<String, Value>,
}

/// UI-to-host command payload; `event` is one raw official renderer-to-agent envelope.
/// `a2uiRendererDataModel`, when present, is separate transport metadata, never action.context.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct A2uiRendererEventRequest {
    pub task_id: String,
    pub session_id: String,
    pub source_message_id: String,
    pub stream_id: String,
    pub event_id: String,
    pub event: Value,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub a2ui_renderer_data_model: Option<A2uiRendererDataModel>,
}

impl A2uiRendererEventRequest {
    pub fn validate_identity(&self, path_session_id: &str) -> Result<(), A2uiProtocolError> {
        validate_task_session(&self.task_id, &self.session_id)?;
        if path_session_id != self.session_id
            || !valid_opaque_id(&self.stream_id)
            || !valid_opaque_id(&self.event_id)
            || self
                .source_message_id
                .parse::<i64>()
                .ok()
                .filter(|seq| *seq > 0)
                .is_none()
        {
            return Err(A2uiProtocolError::new(
                "EVENT_OWNER_MISMATCH",
                "renderer event path/body 的 task/session/source/stream/event owner 不匹配",
            ));
        }
        Ok(())
    }
}

/// Result of one idempotent renderer event. Actions/function requests may start a new
/// streamed assistant turn; responses/errors are acknowledged without running code.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct A2uiRendererEventResponse {
    pub duplicate: bool,
    pub task_id: String,
    pub bot_id: String,
    pub session_id: String,
    pub source_message_id: String,
    pub stream_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stream: Option<ChatStreamStartReceipt>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent_function_response: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<A2uiProtocolError>,
}

/// Runtime-only context attached to a real `ChatTrigger::User` stream.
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
    pub fn receipt(&self) -> ChatStreamStartReceipt {
        ChatStreamStartReceipt {
            request_id: self.request_id.clone(),
            task_id: self.task_id.clone(),
            bot_id: self.bot_id.clone(),
            session_id: self.session_id.clone(),
            source_message_id: self.source_message_id.clone(),
            stream_id: self.stream_id.clone(),
            after_seq: 0,
            user_message_seq: None,
        }
    }

    pub fn validate_identity(&self) -> Result<(), A2uiProtocolError> {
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
            return Err(A2uiProtocolError::new(
                "INVALID_STREAM_CONTEXT",
                "A2UI runtime stream context 缺少有效 owner/source",
            ));
        }
        Ok(())
    }
}

fn validate_task_session(task_id: &str, session_id: &str) -> Result<(), A2uiProtocolError> {
    if task_id.is_empty() || session_id.is_empty() || task_id != session_id {
        return Err(A2uiProtocolError::new(
            "TASK_SESSION_MISMATCH",
            "A2UI taskId 与 sessionId 必须存在且严格相等",
        ));
    }
    Ok(())
}
/// Caller-owned idempotency key plus the unchanged legacy chat request body.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ChatSendStreamRequest {
    pub request_id: String,
    pub chat: crate::api::ChatSend,
}

impl ChatSendStreamRequest {
    pub fn validate(&self) -> Result<(), A2uiProtocolError> {
        if !valid_opaque_id(&self.request_id) {
            return Err(A2uiProtocolError::new(
                "INVALID_REQUEST_ID",
                "requestId 必须是 1–128 个 ASCII 字母、数字或 - _ . :",
            ));
        }
        if self.chat.prompt.trim().is_empty() {
            return Err(A2uiProtocolError::new(
                "INVALID_PROMPT",
                "chat.prompt 不能为空",
            ));
        }
        Ok(())
    }
}

/// Accept caller-owned opaque IDs without permitting control characters or paths.
fn valid_opaque_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 128
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b':'))
}
