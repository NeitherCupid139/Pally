//! 日志脱敏层（P0.6 / NFR-PRIV-1）。
//!
//! `tracing` 默认把参数原样写进 stderr，一旦某处不小心带上 Key 就泄漏。
//! 这里在**写出前**统一过一遍 [`crate::secret::redact`]，把 `sk-…`、
//! `Bearer …`、高熵长串抹成 `<redacted>`。
//!
//! 为什么做在 writer 上而不是 Layer 上：writer 覆盖**全部**输出路径
//! （含 `panic`/第三方库日志），而 Layer 只覆盖本 crate 的事件字段。

use std::io::{self, Write};
use std::sync::{Arc, Mutex};

use crate::secret::redact;

/// 任意可写目标（生产是 stderr；测试用内存缓冲，便于断言脱敏确实生效）。
type Sink = Arc<Mutex<Box<dyn Write + Send>>>;

/// 一个按行脱敏的 writer 工厂。
#[derive(Clone)]
pub struct RedactingMakeWriter {
    inner: Sink,
}

impl Default for RedactingMakeWriter {
    fn default() -> Self {
        Self {
            inner: Arc::new(Mutex::new(Box::new(io::stderr()))),
        }
    }
}

impl RedactingMakeWriter {
    /// 指定输出目标（测试用）。
    pub fn to(sink: Box<dyn Write + Send>) -> Self {
        Self {
            inner: Arc::new(Mutex::new(sink)),
        }
    }
}

impl<'a> tracing_subscriber::fmt::MakeWriter<'a> for RedactingMakeWriter {
    type Writer = RedactingWriter;

    fn make_writer(&'a self) -> Self::Writer {
        RedactingWriter {
            inner: Arc::clone(&self.inner),
            buf: Vec::new(),
        }
    }
}

/// 行缓冲 + 脱敏的 writer。
pub struct RedactingWriter {
    inner: Sink,
    buf: Vec<u8>,
}

impl Write for RedactingWriter {
    fn write(&mut self, data: &[u8]) -> io::Result<usize> {
        self.buf.extend_from_slice(data);
        // 只 flush 完整的行，保证脱敏不会把一行拆开。
        while let Some(pos) = self.buf.iter().position(|b| *b == b'\n') {
            let line: Vec<u8> = self.buf.drain(..=pos).collect();
            let text = String::from_utf8_lossy(&line);
            let safe = redact(&text);
            let mut guard = self
                .inner
                .lock()
                .map_err(|_| io::Error::other("stderr 锁被毒化"))?;
            guard.write_all(safe.as_bytes())?;
            guard.flush()?;
        }
        Ok(data.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        if self.buf.is_empty() {
            return Ok(());
        }
        let text = String::from_utf8_lossy(&self.buf).to_string();
        self.buf.clear();
        let safe = redact(&text);
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| io::Error::other("日志目标锁被毒化"))?;
        guard.write_all(safe.as_bytes())?;
        guard.flush()
    }
}

impl Drop for RedactingWriter {
    fn drop(&mut self) {
        let _ = self.flush();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tracing_subscriber::layer::SubscriberExt;

    /// 用一个可断言的内存目标替换 stderr，验证**写出路径**确实脱敏
    /// （不只是 `redact()` 单测）：整行缓冲——密钥不会被拆成半行漏掉。
    #[derive(Clone, Default)]
    struct SharedBuf(Arc<Mutex<Vec<u8>>>);

    impl Write for SharedBuf {
        fn write(&mut self, data: &[u8]) -> io::Result<usize> {
            self.0.lock().expect("buf lock").extend_from_slice(data);
            Ok(data.len())
        }
        fn flush(&mut self) -> io::Result<()> {
            Ok(())
        }
    }

    #[test]
    fn writer_redacts_before_writing() {
        let sink = SharedBuf::default();
        let make = RedactingMakeWriter::to(Box::new(sink.clone()));
        {
            let subscriber = tracing_subscriber::registry().with(
                tracing_subscriber::fmt::layer()
                    .with_writer(make)
                    .with_ansi(false)
                    .with_target(false),
            );
            let _guard = tracing::subscriber::set_default(subscriber);
            tracing::error!("provider 返回 401：Authorization: Bearer abc123shorttoken");
            tracing::warn!("OPENAI_API_KEY={{SECRET_vu2yitdg}}");
        }
        let out = String::from_utf8(sink.0.lock().expect("buf").clone()).expect("utf8");
        assert!(out.contains("<redacted>"), "未脱敏：{out}");
        for leaked in ["abc123shorttoken", "{{SECRET_vu2yitdg}}"] {
            assert!(!out.contains(leaked), "泄漏：{leaked} in {out}");
        }
        // 有意义的上下文仍保留。
        assert!(out.contains("401") || out.contains("provider"), "{out}");
    }
}
