//! Secret Store —— OS Keychain 封装与轮换。
//!
//! 硬约束：
//! - 明文 Key **不入库、不落磁盘缓存、不进日志**（RPD §6.1 / NFR-PRIV-1）。
//! - 只暴露「取出来交给 Model Gateway」这一步，且调用点集中在 `model/`。

use crate::error::{Error, Result};

/// Keychain 服务名（同一台机器上的多个实例靠 `account` 区分）。
const SERVICE: &str = "dev.pally.runtime";

/// 一条密钥的引用。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SecretKind {
    /// 模型 API Key（BYOK）。
    ModelApiKey,
    /// 设备签名私钥（Federation / Relay 身份）。
    DeviceKey,
    /// 连接票据（短期，可轮换）。
    RelayTicket,
}

impl SecretKind {
    fn account(&self) -> &'static str {
        match self {
            SecretKind::ModelApiKey => "model-api-key",
            SecretKind::DeviceKey => "device-signing-key",
            SecretKind::RelayTicket => "relay-ticket",
        }
    }
}

/// 密钥存储。优先 OS Keychain；不可用时**显式降级**到进程内内存（并告警），
/// 绝不静默写明文文件。
///
/// 全部方法收 `&self`（内部可变）：`Runtime` 在 `Arc` 里被 IPC 与任务并发共享，
/// Keychain 条目本身就是 `&self` 写入，内存降级档用锁兜住。
pub struct Store {
    kind: Backend,
}

enum Backend {
    Keychain(keyring::Entry),
    /// 降级：仅进程内（退出即失效），用于无 Keychain 的 CI / 容器。
    Memory(std::sync::Mutex<Option<String>>),
}

impl Store {
    pub fn open(kind: SecretKind) -> Result<Self> {
        match keyring::Entry::new(SERVICE, kind.account()) {
            Ok(entry) => Ok(Self {
                kind: Backend::Keychain(entry),
            }),
            Err(e) => {
                tracing::warn!(
                    target: "pally::secret",
                    "OS Keychain 不可用（{e}），降级为进程内内存；退出后会要求重新输入"
                );
                Ok(Self {
                    kind: Backend::Memory(std::sync::Mutex::new(None)),
                })
            }
        }
    }

    /// 读取密钥。返回 `None` 表示未配置（不是错误）。
    pub fn get(&self, kind: SecretKind) -> Result<Option<String>> {
        match &self.kind {
            Backend::Keychain(e) => match e.get_password() {
                Ok(v) => Ok(Some(v)),
                Err(keyring::Error::NoEntry) => Ok(None),
                Err(e) => Err(Error::config(format!("读取 Keychain 失败：{e}"))),
            },
            Backend::Memory(slot) => {
                let _ = kind;
                Ok(slot.lock().map(|g| g.clone()).unwrap_or(None))
            }
        }
    }

    pub fn set(&self, kind: SecretKind, value: &str) -> Result<()> {
        match &self.kind {
            Backend::Keychain(e) => e
                .set_password(value)
                .map_err(|e| Error::config(format!("写入 Keychain 失败：{e}"))),
            Backend::Memory(slot) => {
                let _ = kind;
                if let Ok(mut g) = slot.lock() {
                    *g = Some(value.to_string());
                }
                Ok(())
            }
        }
    }

    /// 删掉密钥（轮换 / 撤销）。
    pub fn delete(&self) -> Result<()> {
        match &self.kind {
            Backend::Keychain(e) => match e.delete_credential() {
                Ok(()) => Ok(()),
                Err(keyring::Error::NoEntry) => Ok(()),
                Err(e) => Err(Error::config(format!("删除 Keychain 条目失败：{e}"))),
            },
            Backend::Memory(slot) => {
                if let Ok(mut g) = slot.lock() {
                    *g = None;
                }
                Ok(())
            }
        }
    }

    pub fn is_keychain(&self) -> bool {
        matches!(self.kind, Backend::Keychain(_))
    }
}

/// 日志脱敏：把形如 `sk-…`、`Bearer …` 的片段抹掉。
///
/// 所有 `tracing` 输出都应经过这里（`main.rs` 里安装的过滤层调用它）。
pub fn redact(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for token in input.split_inclusive([' ', '\n', '\t', '"', '\'']) {
        let t = token.trim();
        let looks_secret = t.starts_with("sk-")
            || t.starts_with("sk_")
            || t.starts_with("Bearer")
            || (t.len() > 32
                && t.chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'));
        if looks_secret && t.len() >= 8 {
            out.push_str("<redacted>");
            out.push_str(&token[t.len()..]);
        } else {
            out.push_str(token);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_api_keys() {
        let s = redact("calling with sk-abc123def456ghi789 end");
        assert!(!s.contains("sk-abc123"));
        assert!(s.contains("<redacted>"));
    }

    #[test]
    fn keeps_normal_text() {
        assert_eq!(redact("hello world"), "hello world");
    }
}
