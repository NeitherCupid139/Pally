//! Secret Store —— OS Keychain 封装与轮换。
//!
//! 硬约束：
//! - 明文 Key **不入库、不落磁盘缓存、不进日志**（PRD §6.1 / NFR-PRIV-1）。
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
    /// 账户会话（Better Auth session token + 用户身份；JSON，仅本机 Keychain）。
    AccountSession,
}

impl SecretKind {
    fn account(&self) -> &'static str {
        match self {
            SecretKind::ModelApiKey => "model-api-key",
            SecretKind::DeviceKey => "device-signing-key",
            SecretKind::RelayTicket => "relay-ticket",
            SecretKind::AccountSession => "account-session",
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
    /// 条目名（Keychain account / 内存表 key），`delete` 没有入参时用它。
    name: String,
}

enum Backend {
    Keychain(keyring::Entry),
    /// 降级：仅进程内（退出即失效），用于无 Keychain 的无头环境（容器 / SSH）。
    /// 共享一张全局表：同一进程里不同 `Store::open` 拿到同一份值
    /// （登录写会话、随后状态查询读出；此前每个 Store 各持一个空槽）。
    Memory,
}

static MEMORY: std::sync::OnceLock<std::sync::Mutex<std::collections::HashMap<String, String>>> =
    std::sync::OnceLock::new();

fn memory() -> &'static std::sync::Mutex<std::collections::HashMap<String, String>> {
    MEMORY.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()))
}

impl Store {
    /// 强制后端的环境变量：`PALLY_SECRET_BACKEND=memory`。
    ///
    /// 用途：**无头环境**（容器 / SSH / 无 GUI 会话）。这类环境里 Keychain 可能
    /// 既不返回条目也不立即报错，而是**阻塞等待系统授权**——实测 `pally secret
    /// check` 会一直挂住。显式切到进程内内存可让测试与冒烟确定性通过。
    ///
    /// 安全口径不变：内存后端不落盘、退出即失效；日志只记「已按环境变量降级」。
    const BACKEND_ENV: &'static str = "PALLY_SECRET_BACKEND";

    pub fn open(kind: SecretKind) -> Result<Self> {
        if std::env::var(Self::BACKEND_ENV).as_deref() == Ok("memory") {
            tracing::warn!(
                target: "pally::secret",
                "按 {} = memory 使用进程内内存后端（不入 Keychain；退出即失效）",
                Self::BACKEND_ENV
            );
            return Ok(Self {
                kind: Backend::Memory,
                name: kind.account().to_string(),
            });
        }
        match keyring::Entry::new(SERVICE, kind.account()) {
            Ok(entry) => Ok(Self {
                kind: Backend::Keychain(entry),
                name: kind.account().to_string(),
            }),
            Err(e) => {
                tracing::warn!(
                    target: "pally::secret",
                    "OS Keychain 不可用（{e}），降级为进程内内存；退出后会要求重新输入"
                );
                Ok(Self {
                    kind: Backend::Memory,
                    name: kind.account().to_string(),
                })
            }
        }
    }
    /// 打开一条**具名**条目（连接器凭据这类：同一 provider 可能连多个账号，
    /// 条目名由调用方给，如 `connector-gmail-user@example.com`）。
    pub fn open_named(name: &str) -> Result<Self> {
        if std::env::var(Self::BACKEND_ENV).as_deref() == Ok("memory") {
            return Ok(Self {
                kind: Backend::Memory,
                name: name.to_string(),
            });
        }
        match keyring::Entry::new(SERVICE, name) {
            Ok(entry) => Ok(Self {
                kind: Backend::Keychain(entry),
                name: name.to_string(),
            }),
            Err(e) => {
                tracing::warn!(
                    target: "pally::secret",
                    "OS Keychain 不可用（{e}），降级为进程内内存；退出后会要求重新输入"
                );
                Ok(Self {
                    kind: Backend::Memory,
                    name: name.to_string(),
                })
            }
        }
    }

    /// 读具名条目。
    pub fn get_named(&self) -> Result<Option<String>> {
        match &self.kind {
            Backend::Keychain(e) => match e.get_password() {
                Ok(v) => Ok(Some(v)),
                Err(keyring::Error::NoEntry) => Ok(None),
                Err(e) => Err(Error::config(format!("读取 Keychain 失败：{e}"))),
            },
            Backend::Memory => Ok(memory()
                .lock()
                .ok()
                .and_then(|g| g.get(&self.name).cloned())),
        }
    }

    /// 写具名条目。
    pub fn set_named(&self, value: &str) -> Result<()> {
        match &self.kind {
            Backend::Keychain(e) => e
                .set_password(value)
                .map_err(|e| Error::config(format!("写入 Keychain 失败：{e}"))),
            Backend::Memory => {
                if let Ok(mut g) = memory().lock() {
                    g.insert(self.name.clone(), value.to_string());
                }
                Ok(())
            }
        }
    }

    /// 删具名条目。
    pub fn delete_named(&self) -> Result<()> {
        match &self.kind {
            Backend::Keychain(e) => match e.delete_credential() {
                Ok(()) => Ok(()),
                Err(keyring::Error::NoEntry) => Ok(()),
                Err(e) => Err(Error::config(format!("删除 Keychain 条目失败：{e}"))),
            },
            Backend::Memory => {
                if let Ok(mut g) = memory().lock() {
                    g.remove(&self.name);
                }
                Ok(())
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
            Backend::Memory => Ok(memory()
                .lock()
                .ok()
                .and_then(|g| g.get(kind.account()).cloned())),
        }
    }

    pub fn set(&self, kind: SecretKind, value: &str) -> Result<()> {
        match &self.kind {
            Backend::Keychain(e) => e
                .set_password(value)
                .map_err(|e| Error::config(format!("写入 Keychain 失败：{e}"))),
            Backend::Memory => {
                if let Ok(mut g) = memory().lock() {
                    g.insert(kind.account().to_string(), value.to_string());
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
            Backend::Memory => {
                if let Ok(mut g) = memory().lock() {
                    g.remove(&self.name);
                }
                Ok(())
            }
        }
    }

    pub fn is_keychain(&self) -> bool {
        matches!(self.kind, Backend::Keychain(_))
    }
}

/// 日志脱敏：把形如 `sk-…`、`Bearer …`、`Authorization: …` 的片段抹掉。
///
/// 所有 `tracing` 输出都应经过这里（`main.rs` 里安装的过滤层调用它）。
/// 规则（两层）：
/// 1. **认证前缀后的一 token 一律脱敏**（`Bearer` / `Basic` / `Token` /
///    `Authorization:` / `api_key`…）——不看长度与字符集（短 token 同样是凭据）。
/// 2. 形状像密钥的 token：`sk-` / `sk_` / `ghp_` / `xai-` 前缀，或长度 ≥ 24
///    且全部为 `[A-Za-z0-9-_]`（长随机串）。
pub fn redact(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut redact_next = false;
    for token in input.split_inclusive([' ', '\n', '\t', '"', '\'']) {
        let t = token.trim();
        if t.is_empty() {
            out.push_str(token);
            continue;
        }
        let tail = &token[t.len()..];

        // 1) `NAME=value`（env / toml / shell）：按名字判，值一律脱敏。
        if let Some((name, value)) = t.split_once('=') {
            if is_secret_name(name) && !value.is_empty() {
                out.push_str(name);
                out.push_str("=<redacted>");
                out.push_str(tail);
                continue;
            }
        }

        // 2) 认证方案词：保留词本身，下一个 token（真正的凭据）脱敏。
        //    连续方案词（`Authorization: Bearer <token>`）不打断链条。
        let scheme = matches!(t, "Bearer" | "Basic" | "Token")
            || matches!(
                t,
                "Authorization:" | "authorization:" | "apikey" | "api_key" | "API_KEY"
            )
            || is_secret_name(t.trim_end_matches(':'));
        if scheme {
            out.push_str(token);
            redact_next = true;
            continue;
        }

        // 3) 方案之后的凭据：不看长度/形状一律脱敏（短 token 同样是凭据）。
        if redact_next {
            out.push_str("<redacted>");
            out.push_str(tail);
            redact_next = false;
            continue;
        }

        // 4) 形状像密钥的独立 token。
        let looks_secret = t.starts_with("sk-")
            || t.starts_with("sk_")
            || t.starts_with("ghp_")
            || t.starts_with("xai-")
            || (t.len() >= 24
                && t.chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'));
        if looks_secret && t.len() >= 8 {
            out.push_str("<redacted>");
            out.push_str(tail);
        } else {
            out.push_str(token);
        }
    }
    out
}

/// 名字像凭据（`ANTHROPIC_API_KEY` / `*_TOKEN` / `*_SECRET` / `*PASSWORD`）。
fn is_secret_name(name: &str) -> bool {
    // `x-api-key` 与 `X_API_KEY` 同判：统一分隔符后再看后缀。
    let n = name.to_ascii_uppercase().replace('-', "_");
    n.ends_with("API_KEY")
        || n.ends_with("_KEY")
        || n.ends_with("_TOKEN")
        || n.ends_with("_SECRET")
        || n.ends_with("PASSWORD")
        || n == "KEY"
        || n == "TOKEN"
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

#[cfg(test)]
mod status_tests {
    use super::redact;

    // NA-3（P0.11）：状态视图只回「已配置 / 长度 / 后端」，永不回明文。
    #[test]
    fn status_view_never_contains_plaintext() {
        let status = crate::api::SecretStatus {
            configured: true,
            length: Some(12),
            backend: "memory".into(),
        };
        let json = serde_json::to_string(&status).expect("serialize");
        assert!(json.contains("configured") && json.contains("length") && json.contains("backend"));
        // 结构里没有承载明文的字段。
        assert!(!json.contains("\"value\""), "{json}");
        assert!(!json.contains("\"key\""), "{json}");
        assert!(!json.contains("\"secret\""), "{json}");
    }

    // 脱敏出口对「像密钥」的串必须替换（日志纪律 NFR-PRIV-1）。
    #[test]
    fn redact_covers_common_key_shapes() {
        for sample in [
            "sk-abcdefghijklmnopqrstuvwxyz",
            "Bearer abcdefghijklmnopqrstuvwxyz012345",
            "ANTHROPIC_API_KEY=abcdefghijklmnopqrstuvwxyz",
        ] {
            let out = redact(sample);
            assert!(
                !out.contains("abcdefghijklmnopqrstuvwxyz"),
                "未脱敏：{sample} → {out}"
            );
        }
    }
}

#[cfg(test)]
mod redact_matrix_tests {
    use super::redact;

    #[test]
    fn redacts_auth_headers_short_tokens_and_env_forms() {
        let cases = [
            ("Authorization: Bearer short1", "short1"),
            ("Authorization: Basic dXNlcjpwYXNz", "dXNlcjpwYXNz"),
            (
                "curl -H 'x-api-key: {{SECRET_5dfauu2f}}'",
                "{{SECRET_5dfauu2f}}",
            ),
            ("OPENAI_API_KEY={{SECRET_4ignx6et}}", "{{SECRET_4ignx6et}}"),
            ("token = ghp_a1b2c3d4e5", "ghp_a1b2c3d4e5"),
        ];
        for (input, secret) in cases {
            let out = redact(input);
            assert!(!out.contains(secret), "未脱敏：{input} → {out}");
            assert!(out.contains("<redacted>"), "未标记：{out}");
        }
    }

    #[test]
    fn keeps_harmless_text_readable() {
        for s in [
            "任务 3a91 → succeeded",
            "读 a.txt 完成",
            "policy R2 hold · shell.exec",
        ] {
            assert_eq!(redact(s), s, "普通文本不得被改写：{s}");
        }
    }
}
