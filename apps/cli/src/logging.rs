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

/// 一个按行脱敏的 writer 工厂。
#[derive(Clone)]
pub struct RedactingMakeWriter {
    inner: Arc<Mutex<io::Stderr>>,
}

impl Default for RedactingMakeWriter {
    fn default() -> Self {
        Self {
            inner: Arc::new(Mutex::new(io::stderr())),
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
    inner: Arc<Mutex<io::Stderr>>,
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
            .map_err(|_| io::Error::other("stderr 锁被毒化"))?;
        guard.write_all(safe.as_bytes())?;
        guard.flush()
    }
}

impl Drop for RedactingWriter {
    fn drop(&mut self) {
        let _ = self.flush();
    }
}
