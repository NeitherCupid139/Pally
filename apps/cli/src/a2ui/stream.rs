use crate::error::Error;
use crate::store::a2ui::{A2uiFrameMutation, A2uiStreamRecord};
use crate::store::Store;
use crate::util::now_ms;
use serde_json::Value;

use super::protocol::A2uiProtocolSession;
use super::{schema, A2uiProtocolError, ChatStreamContext, ChatStreamFrame};

const OPEN_MARKER: &str = "```a2ui";
const MAX_ENVELOPE_BYTES: usize = 256 * 1024;

#[derive(Debug)]
enum ParsedItem {
    Text(String),
    Envelope(Value),
    Error(A2uiProtocolError),
}

/// Incremental parser for model output. Only fenced official JSON envelopes are
/// removed from user-visible text; every envelope is schema-validated before use.
#[derive(Debug, Default)]
pub struct A2uiOutputParser {
    pending: String,
    in_block: bool,
    failed: bool,
}

impl A2uiOutputParser {
    fn push(&mut self, input: &str) -> Vec<ParsedItem> {
        if self.failed || input.is_empty() {
            return Vec::new();
        }
        self.pending.push_str(input);
        let schema = match schema::get() {
            Ok(schema) => schema,
            Err(error) => {
                self.failed = true;
                return vec![ParsedItem::Error(error)];
            }
        };
        self.drain(false, schema)
    }

    fn finish(&mut self) -> Vec<ParsedItem> {
        if self.failed {
            return Vec::new();
        }
        let schema = match schema::get() {
            Ok(schema) => schema,
            Err(error) => {
                self.failed = true;
                return vec![ParsedItem::Error(error)];
            }
        };
        self.drain(true, schema)
    }

    fn drain(&mut self, final_chunk: bool, schema: &super::schema::A2uiSchema) -> Vec<ParsedItem> {
        let mut output = Vec::new();
        loop {
            if !self.in_block {
                let Some(marker_at) = self.pending.find(OPEN_MARKER) else {
                    if final_chunk {
                        emit_text(&mut output, std::mem::take(&mut self.pending));
                    } else {
                        let possible_marker_suffix = (1..OPEN_MARKER.len())
                            .any(|length| self.pending.ends_with(&OPEN_MARKER[..length]));
                        if possible_marker_suffix {
                            break;
                        }
                        let keep = OPEN_MARKER.len().saturating_sub(1);
                        if self.pending.len() > keep {
                            let mut split = self.pending.len() - keep;
                            while !self.pending.is_char_boundary(split) {
                                split += 1;
                            }
                            let rest = self.pending.split_off(split);
                            emit_text(&mut output, std::mem::replace(&mut self.pending, rest));
                        }
                    }
                    break;
                };
                let after_marker = marker_at + OPEN_MARKER.len();
                let remaining = &self.pending[after_marker..];
                let newline_len = if remaining.starts_with("\r\n") {
                    2
                } else if remaining.starts_with('\n') {
                    1
                } else if remaining.is_empty() || remaining == "\r" {
                    emit_text(&mut output, self.pending[..marker_at].to_string());
                    self.pending.drain(..marker_at);
                    if final_chunk {
                        emit_text(&mut output, std::mem::take(&mut self.pending));
                    }
                    break;
                } else {
                    0
                };
                if newline_len == 0 {
                    let end = marker_at + 1;
                    emit_text(&mut output, self.pending[..end].to_string());
                    self.pending.drain(..end);
                    continue;
                }
                emit_text(&mut output, self.pending[..marker_at].to_string());
                self.pending.drain(..after_marker + newline_len);
                self.in_block = true;
                continue;
            }

            match find_closing_fence(&self.pending, final_chunk) {
                Some((close_at, end_at)) => {
                    let raw = self.pending[..close_at].trim();
                    let envelope = match serde_json::from_str::<Value>(raw) {
                        Ok(envelope) => match schema.validate_agent_to_renderer(&envelope) {
                            Ok(()) => Some(envelope),
                            Err(error) => {
                                output.push(ParsedItem::Error(error));
                                self.failed = true;
                                return output;
                            }
                        },
                        Err(error) => {
                            output.push(ParsedItem::Error(A2uiProtocolError::new(
                                "INVALID_A2UI_JSON",
                                format!("A2UI fence 必须包含一条 JSON envelope：{error}"),
                            )));
                            self.failed = true;
                            return output;
                        }
                    };
                    self.pending.drain(..end_at);
                    self.in_block = false;
                    if let Some(envelope) = envelope {
                        output.push(ParsedItem::Envelope(envelope));
                    }
                }
                None if self.pending.len() > MAX_ENVELOPE_BYTES => {
                    output.push(ParsedItem::Error(A2uiProtocolError::new(
                        "A2UI_ENVELOPE_TOO_LARGE",
                        "A2UI envelope exceeds the 256 KiB protocol limit",
                    )));
                    self.failed = true;
                    return output;
                }
                None if final_chunk => {
                    output.push(ParsedItem::Error(A2uiProtocolError::new(
                        "TRUNCATED_A2UI_ENVELOPE",
                        "A2UI fence 未闭合，拒绝把不完整 envelope 当普通文本显示",
                    )));
                    self.failed = true;
                    return output;
                }
                None => break,
            }
        }
        output
    }
}

fn find_closing_fence(text: &str, final_chunk: bool) -> Option<(usize, usize)> {
    let mut from = 0;
    while let Some(relative) = text[from..].find("\n```") {
        let start = from + relative;
        let after = start + 4;
        if after == text.len() {
            return final_chunk.then_some((start, after));
        }
        let tail = &text[after..];
        if tail.starts_with("\r\n") {
            return Some((start, after + 2));
        }
        if tail.starts_with('\n') {
            return Some((start, after + 1));
        }
        if tail == "\r" && !final_chunk {
            return None;
        }
        from = start + 1;
    }
    None
}

fn emit_text(output: &mut Vec<ParsedItem>, text: String) {
    if !text.is_empty() {
        output.push(ParsedItem::Text(text));
    }
}

#[derive(Clone)]
pub struct A2uiStreamWriter {
    store: Store,
    context: ChatStreamContext,
}

impl A2uiStreamWriter {
    pub fn new(store: Store, context: ChatStreamContext) -> Result<Self, A2uiProtocolError> {
        let record = store
            .a2ui_validate_stream_owner(
                &context.stream_id,
                &context.task_id,
                &context.session_id,
                &context.source_message_id,
            )
            .map_err(storage_error)?;
        if record.bot_id != context.bot_id {
            return Err(A2uiProtocolError::new(
                "STREAM_OWNER_MISMATCH",
                "A2UI stream context botId 与持久化 owner 不匹配",
            ));
        }
        Ok(Self { store, context })
    }

    pub fn text(&self, text: &str) -> Result<(), A2uiProtocolError> {
        if text.is_empty() {
            return Ok(());
        }
        let mutation = A2uiFrameMutation {
            append_visible_text: Some(text.to_string()),
            ..A2uiFrameMutation::default()
        };
        self.append_frame(None, mutation, |record, seq| {
            Ok(ChatStreamFrame::TextDelta {
                task_id: record.task_id.clone(),
                bot_id: record.bot_id.clone(),
                session_id: record.session_id.clone(),
                source_message_id: record.source_message_id(),
                stream_id: record.stream_id.clone(),
                seq,
                text: text.to_string(),
            })
        })
    }

    pub fn envelope(
        &self,
        envelope: &Value,
        mutation: A2uiFrameMutation,
    ) -> Result<(), A2uiProtocolError> {
        self.append_frame(None, mutation, |record, seq| {
            Ok(ChatStreamFrame::A2ui {
                task_id: record.task_id.clone(),
                bot_id: record.bot_id.clone(),
                session_id: record.session_id.clone(),
                source_message_id: record.source_message_id(),
                stream_id: record.stream_id.clone(),
                seq,
                envelope: envelope.clone(),
            })
        })
    }

    pub fn complete(&self, final_text: &str) -> Result<(), A2uiProtocolError> {
        let mutation = A2uiFrameMutation {
            replace_visible_text: Some(final_text.to_string()),
            ..A2uiFrameMutation::default()
        };
        self.append_frame(Some("complete"), mutation, |record, seq| {
            Ok(ChatStreamFrame::Complete {
                task_id: record.task_id.clone(),
                bot_id: record.bot_id.clone(),
                session_id: record.session_id.clone(),
                source_message_id: record.source_message_id(),
                stream_id: record.stream_id.clone(),
                seq,
            })
        })
    }

    pub fn error(&self, error: A2uiProtocolError) -> Result<(), A2uiProtocolError> {
        self.append_frame(
            Some("error"),
            A2uiFrameMutation::default(),
            |record, seq| {
                Ok(ChatStreamFrame::Error {
                    task_id: record.task_id.clone(),
                    bot_id: record.bot_id.clone(),
                    session_id: record.session_id.clone(),
                    source_message_id: record.source_message_id(),
                    stream_id: record.stream_id.clone(),
                    seq,
                    error,
                })
            },
        )
    }

    fn append_frame<T: serde::Serialize>(
        &self,
        terminal: Option<&str>,
        mutation: A2uiFrameMutation,
        build: impl FnOnce(&A2uiStreamRecord, u64) -> crate::error::Result<T>,
    ) -> Result<(), A2uiProtocolError> {
        self.store
            .a2ui_append_frame(&self.context.stream_id, terminal, mutation, now_ms(), build)
            .map(|_| ())
            .map_err(storage_error)
    }
}

pub struct A2uiStreamProcessor {
    parser: A2uiOutputParser,
    writer: A2uiStreamWriter,
    protocol: A2uiProtocolSession,
    envelopes: Vec<Value>,
    failed: bool,
    terminal: bool,
}

impl A2uiStreamProcessor {
    pub fn new(store: Store, context: ChatStreamContext) -> Result<Self, A2uiProtocolError> {
        let writer = A2uiStreamWriter::new(store.clone(), context.clone())?;
        let protocol = A2uiProtocolSession::new(store, &context.session_id)?;
        Ok(Self {
            parser: A2uiOutputParser::default(),
            writer,
            protocol,
            envelopes: Vec::new(),
            failed: false,
            terminal: false,
        })
    }

    pub fn feed_delta(&mut self, actual_delta: &str) -> Result<(), A2uiProtocolError> {
        if self.failed || self.terminal {
            return Err(A2uiProtocolError::new(
                "STREAM_FAILED",
                "A2UI stream 已进入终态错误",
            ));
        }
        let items = self.parser.push(actual_delta);
        self.process(items)
    }

    /// Finalizes parser state and updates the same assistant placeholder row before
    /// appending the terminal frame; this does not create a second chat bubble.
    pub fn complete(&mut self, final_message: &str) -> Result<(), A2uiProtocolError> {
        self.complete_with(final_message, str::to_string)
    }

    /// 回合末尾确定性补发一段文本（如后台产出被模型改写丢掉的卡片围栏）：
    /// 既作为 text_delta 发给 UI（UI 的 complete 帧用累积文本），也纳入 DB 最终
    /// 文本（`replace_visible_text`），两路保持一致。围栏不含 ` ```a2ui `，parser
    /// 不会把它当 envelope，无一致性校验风险。
    pub fn inject_relay_text(&self, text: &str) -> Result<(), A2uiProtocolError> {
        if self.failed || self.terminal || text.trim().is_empty() {
            return Ok(());
        }
        self.writer.text(text)
    }

    pub fn complete_with(
        &mut self,
        final_message: &str,
        transform: impl FnOnce(&str) -> String,
    ) -> Result<(), A2uiProtocolError> {
        if self.failed || self.terminal {
            return Err(A2uiProtocolError::new(
                "STREAM_FAILED",
                "A2UI stream 已失败或终结，不能再次 complete",
            ));
        }
        let items = self.parser.finish();
        self.process(items)?;
        let (final_text, final_envelopes) = sanitized_final_message(final_message)?;
        if final_envelopes != self.envelopes {
            let error = A2uiProtocolError::new(
                "A2UI_DELTA_MISMATCH",
                "最终 assistant 消息的 A2UI envelopes 与真实 Delta 不一致",
            );
            self.fail(error.clone())?;
            return Err(error);
        }
        self.writer.complete(&transform(&final_text))?;
        self.terminal = true;
        Ok(())
    }

    pub fn fail(&mut self, error: A2uiProtocolError) -> Result<(), A2uiProtocolError> {
        if self.failed || self.terminal {
            return Ok(());
        }
        self.failed = true;
        self.terminal = true;
        self.writer.error(error)
    }

    fn process(&mut self, items: Vec<ParsedItem>) -> Result<(), A2uiProtocolError> {
        for item in items {
            match item {
                ParsedItem::Text(text) => {
                    self.writer.text(&text)?;
                }
                ParsedItem::Envelope(envelope) => {
                    let record = self.protocol_record().map_err(storage_error)?;
                    let plan = self.protocol.plan_agent_envelope(&record, &envelope)?;
                    self.writer.envelope(&envelope, plan.mutation.clone())?;
                    self.protocol.commit_agent_plan(&plan);
                    self.envelopes.push(envelope);
                }
                ParsedItem::Error(error) => {
                    self.failed = true;
                    self.terminal = true;
                    let _ = self.writer.error(error.clone());
                    return Err(error);
                }
            }
        }
        Ok(())
    }

    fn protocol_record(&self) -> crate::error::Result<A2uiStreamRecord> {
        // The writer owns the same Store and source context; resolve immutable IDs
        // from SQLite for each envelope to avoid trusting model content.
        self.writer
            .store
            .a2ui_stream_record(&self.writer.context.stream_id)
    }
}

fn sanitized_final_message(raw: &str) -> Result<(String, Vec<Value>), A2uiProtocolError> {
    let mut parser = A2uiOutputParser::default();
    let mut items = parser.push(raw);
    items.extend(parser.finish());
    let mut text = String::new();
    let mut envelopes = Vec::new();
    for item in items {
        match item {
            ParsedItem::Text(chunk) => text.push_str(&chunk),
            ParsedItem::Envelope(envelope) => envelopes.push(envelope),
            ParsedItem::Error(error) => return Err(error),
        }
    }
    Ok((text, envelopes))
}

fn storage_error(_error: Error) -> A2uiProtocolError {
    A2uiProtocolError::retryable(
        "A2UI_STORAGE_ERROR",
        "A2UI stream state could not be committed",
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse_all(input: &str) -> Vec<ParsedItem> {
        let mut parser = A2uiOutputParser::default();
        let mut items = parser.push(input);
        items.extend(parser.finish());
        items
    }

    #[test]
    fn parser_keeps_text_and_extracts_official_envelope() {
        let input = "before\n```a2ui\n{\"version\":\"1.0\",\"createSurface\":{\"surfaceId\":\"main\"}}\n```\nafter";
        let items = parse_all(input);
        assert!(matches!(&items[0], ParsedItem::Text(text) if text == "before\n"));
        assert!(
            matches!(&items[1], ParsedItem::Envelope(value) if value["createSurface"]["surfaceId"] == "main")
        );
        assert!(matches!(&items[2], ParsedItem::Text(text) if text == "after"));
    }

    #[test]
    fn parser_handles_marker_split_across_real_deltas() {
        let mut parser = A2uiOutputParser::default();
        let mut items = parser.push("text\n```a2");
        items.extend(
            parser
                .push("ui\n{\"version\":\"1.0\",\"createSurface\":{\"surfaceId\":\"main\"}}\n```"),
        );
        items.extend(parser.finish());
        assert!(matches!(&items[0], ParsedItem::Text(text) if text == "text\n"));
        assert!(items
            .iter()
            .any(|item| matches!(item, ParsedItem::Envelope(_))));
    }

    #[test]
    fn parser_is_byte_boundary_safe_for_marker_json_and_consecutive_frames() {
        let first = r#"{"version":"1.0","createSurface":{"surfaceId":"main"}}"#;
        let second = r#"{"version":"1.0","createSurface":{"surfaceId":"next"}}"#;
        let wire = format!("before\n```a2ui\n{first}\n```\nbetween\n```a2ui\n{second}\n```\nafter");
        let expected_envelopes = vec![
            serde_json::json!({"version":"1.0","createSurface":{"surfaceId":"main"}}),
            serde_json::json!({"version":"1.0","createSurface":{"surfaceId":"next"}}),
        ];

        for split in 0..=wire.len() {
            assert!(wire.is_char_boundary(split));
            let mut parser = A2uiOutputParser::default();
            let mut items = parser.push(&wire[..split]);
            items.extend(parser.push(&wire[split..]));
            items.extend(parser.finish());

            let mut text = String::new();
            let mut envelopes = Vec::new();
            let mut errors = Vec::new();
            for item in items {
                match item {
                    ParsedItem::Text(part) => text.push_str(&part),
                    ParsedItem::Envelope(envelope) => envelopes.push(envelope),
                    ParsedItem::Error(error) => errors.push(error),
                }
            }

            assert!(errors.is_empty(), "split at byte {split}: {errors:?}");
            assert_eq!(text, "before\nbetween\nafter", "split at byte {split}");
            assert_eq!(envelopes, expected_envelopes, "split at byte {split}");
        }
    }

    #[test]
    fn parser_rejects_truncated_or_invalid_envelopes() {
        let truncated = parse_all("```a2ui\n{\"version\":\"1.0\"");
        assert!(matches!(truncated.last(), Some(ParsedItem::Error(_))));
        let invalid = parse_all("```a2ui\n{\"version\":\"9.0\",\"createSurface\":{}}\n```");
        assert!(invalid
            .iter()
            .any(|item| matches!(item, ParsedItem::Error(_))));
    }
}
