//! Secret Store —— 单主密钥 Keychain + 本机 AES-256-GCM 加密 SQLite 密钥库（`secrets.db`）。
//!
//! 架构：
//! - OS Keychain 里**只存且只访问一条主密钥**（`account = "vault-master-key"`），整套应用最多只弹一次系统授权；
//! - 所有业务密钥（模型 API Key、各导入 Profile Key、账户会话、连接器 OAuth、IM 凭据、联邦身份私钥、设备私钥等）
//!   统一用 AES-256-GCM 加密后写入 `<data_dir>/secrets.db`（文件权限 0600，AAD 绑定条目名）；
//! - 读写/删除任何业务密钥都不会再按条目名访问 OS Keychain，进程内对主密钥的访问结果（成功或不可用）只查一次并缓存；
//! - 环境变量 `PALLY_SECRET_BACKEND=memory` 或无 Keychain 环境降级为进程内内存（退出失效，绝不落明文）。
//!
//! 硬约束：
//! - 明文 Key **不入库、不落磁盘缓存、不进日志**（PRD §6.1 / NFR-PRIV-1）。
//! - 只暴露「取出来交给 Model Gateway」这一步，且调用点集中在 `model/`。

use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use aes_gcm::aead::{Aead, Payload};
use aes_gcm::{Aes256Gcm, Key, KeyInit, Nonce};
use rand_core::{OsRng, RngCore};
use rusqlite::{params, Connection, OptionalExtension};

use crate::error::{Error, Result};

/// Keychain 服务名。
const SERVICE: &str = "dev.pally.runtime";
/// Keychain 中唯一的主密钥条目名：整套应用只申请这一条授权，不再按密钥逐条弹窗。
const MASTER_KEY_ACCOUNT: &str = "vault-master-key";

/// 一条密钥的引用。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SecretKind {
    /// 模型 API Key（BYOK）。
    ModelApiKey,
    /// 设备签名私钥（Federation / Relay 身份）。
    DeviceKey,
    /// 连接票据（短期，可轮换）。
    RelayTicket,
    /// 账户会话（Better Auth session token + 用户身份；JSON）。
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

/// 密钥存储。优先「单主密钥 Keychain + 加密 SQLite 密钥库」；不可用时**显式降级**到进程内内存
/// （并告警），绝不静默写明文文件。
///
/// 全部方法收 `&self`（内部可变）：`Runtime` 在 `Arc` 里被 IPC 与任务并发共享。
pub struct Store {
    kind: Backend,
    /// 条目名（vault 行键 / 内存表 key），`delete` 没有入参时用它。
    name: String,
    /// 内存后端隔离键（默认数据目录直接用 `name`，自定义目录带路径前缀避免并行测试串台）。
    memory_key: String,
}

enum Backend {
    /// 单主密钥（Keychain）+ 本机 AES-256-GCM 加密 SQLite（`<data_dir>/secrets.db`）。
    Vault { key: [u8; 32], db_path: PathBuf },
    /// 降级：仅进程内（退出即失效），用于无 Keychain 的无头环境（容器 / SSH）。
    /// 共享一张全局表：同一进程里不同 `Store::open` 拿到同一份值。
    Memory,
}

#[derive(Clone)]
enum MasterKeyCache {
    Loaded([u8; 32]),
    Unavailable(String),
}

static MEMORY: OnceLock<Mutex<std::collections::HashMap<String, String>>> = OnceLock::new();
/// 进程内缓存主密钥结果（无论成功还是被拒/不可用）：同一进程最多只访问 OS Keychain 一次。
static MASTER_KEY: OnceLock<Mutex<Option<MasterKeyCache>>> = OnceLock::new();
/// 串行化本进程对 `secrets.db` 的读写，避免多线程并发写冲突。
static VAULT_LOCK: OnceLock<Mutex<()>> = OnceLock::new();

fn memory() -> &'static Mutex<std::collections::HashMap<String, String>> {
    MEMORY.get_or_init(|| Mutex::new(std::collections::HashMap::new()))
}

fn master_key_cache() -> &'static Mutex<Option<MasterKeyCache>> {
    MASTER_KEY.get_or_init(|| Mutex::new(None))
}

fn vault_lock() -> &'static Mutex<()> {
    VAULT_LOCK.get_or_init(|| Mutex::new(()))
}

fn vault_db_path() -> PathBuf {
    let dir = std::env::var_os("PALLY_DATA_DIR")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            std::env::var_os("HOME")
                .map(PathBuf::from)
                .unwrap_or_else(|| PathBuf::from("."))
                .join(".pally")
        });
    dir.join("secrets.db")
}

/// 从 OS Keychain 读取（或首次生成）唯一 32 字节主密钥，并缓存在进程内。
///
/// 进程生命周期内最多访问一次 OS Keychain：即使用户取消授权或 Keychain 不可用，
/// 也会缓存失败态并降级内存后端，绝不反复弹窗。
fn load_or_create_master_key() -> Result<[u8; 32]> {
    let mut guard = master_key_cache().lock().unwrap_or_else(|e| e.into_inner());
    if let Some(cached) = guard.as_ref() {
        return match cached {
            MasterKeyCache::Loaded(k) => Ok(*k),
            MasterKeyCache::Unavailable(msg) => Err(Error::config(msg.clone())),
        };
    }

    let loaded = (|| -> Result<[u8; 32]> {
        let entry = keyring::Entry::new(SERVICE, MASTER_KEY_ACCOUNT)
            .map_err(|e| Error::config(format!("初始化 Keychain 主密钥条目失败：{e}")))?;
        match entry.get_password() {
            Ok(encoded) => {
                let bytes = hex::decode(encoded.trim())
                    .map_err(|e| Error::config(format!("解析 Keychain 主密钥失败：{e}")))?;
                if bytes.len() != 32 {
                    return Err(Error::config("Keychain 主密钥长度异常"));
                }
                let mut k = [0u8; 32];
                k.copy_from_slice(&bytes);
                Ok(k)
            }
            Err(keyring::Error::NoEntry) => {
                let mut k = [0u8; 32];
                OsRng.fill_bytes(&mut k);
                entry
                    .set_password(&hex::encode(k))
                    .map_err(|e| Error::config(format!("写入 Keychain 主密钥失败：{e}")))?;
                Ok(k)
            }
            Err(e) => Err(Error::config(format!("读取 Keychain 主密钥失败：{e}"))),
        }
    })();

    match loaded {
        Ok(key) => {
            *guard = Some(MasterKeyCache::Loaded(key));
            Ok(key)
        }
        Err(e) => {
            let msg = e.to_string();
            *guard = Some(MasterKeyCache::Unavailable(msg));
            Err(e)
        }
    }
}

fn open_vault_conn(path: &Path) -> Result<Connection> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(parent, std::fs::Permissions::from_mode(0o700));
        }
    }
    let conn =
        Connection::open(path).map_err(|e| Error::config(format!("打开加密密钥库失败：{e}")))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600));
    }
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA busy_timeout = 5000;
         CREATE TABLE IF NOT EXISTS secrets (
             name TEXT PRIMARY KEY,
             nonce BLOB NOT NULL,
             ciphertext BLOB NOT NULL,
             updated_at INTEGER NOT NULL
         );",
    )
    .map_err(|e| Error::config(format!("初始化加密密钥库表结构失败：{e}")))?;
    Ok(conn)
}

fn encrypt_secret(key: &[u8; 32], name: &str, plaintext: &str) -> Result<([u8; 12], Vec<u8>)> {
    let cipher = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(key));
    let mut nonce_bytes = [0u8; 12];
    OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher
        .encrypt(
            nonce,
            Payload {
                msg: plaintext.as_bytes(),
                aad: name.as_bytes(),
            },
        )
        .map_err(|_| Error::config("加密密钥失败"))?;
    Ok((nonce_bytes, ciphertext))
}

fn decrypt_secret(
    key: &[u8; 32],
    name: &str,
    nonce_bytes: &[u8],
    ciphertext: &[u8],
) -> Result<String> {
    if nonce_bytes.len() != 12 {
        return Err(Error::config("密钥库 nonce 长度异常"));
    }
    let cipher = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(key));
    let nonce = Nonce::from_slice(nonce_bytes);
    let plaintext = cipher
        .decrypt(
            nonce,
            Payload {
                msg: ciphertext,
                aad: name.as_bytes(),
            },
        )
        .map_err(|_| Error::config("解密密钥失败（主密钥不匹配或密文已损坏）"))?;
    String::from_utf8(plaintext).map_err(|_| Error::config("解密后的密钥不是合法 UTF-8"))
}

fn vault_get(db_path: &Path, key: &[u8; 32], name: &str) -> Result<Option<String>> {
    let _guard = vault_lock().lock().unwrap_or_else(|e| e.into_inner());
    let conn = open_vault_conn(db_path)?;
    let row: Option<(Vec<u8>, Vec<u8>)> = conn
        .query_row(
            "SELECT nonce, ciphertext FROM secrets WHERE name = ?1",
            params![name],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(|e| Error::config(format!("读取加密密钥库失败：{e}")))?;
    match row {
        Some((nonce, ct)) => Ok(Some(decrypt_secret(key, name, &nonce, &ct)?)),
        None => Ok(None),
    }
}

fn vault_set(db_path: &Path, key: &[u8; 32], name: &str, value: &str) -> Result<()> {
    let (nonce, ct) = encrypt_secret(key, name, value)?;
    let _guard = vault_lock().lock().unwrap_or_else(|e| e.into_inner());
    let conn = open_vault_conn(db_path)?;
    conn.execute(
        "INSERT INTO secrets (name, nonce, ciphertext, updated_at)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(name) DO UPDATE SET
             nonce = excluded.nonce,
             ciphertext = excluded.ciphertext,
             updated_at = excluded.updated_at",
        params![name, nonce.as_slice(), ct.as_slice(), crate::util::now_ms()],
    )
    .map_err(|e| Error::config(format!("写入加密密钥库失败：{e}")))?;
    Ok(())
}

fn vault_delete(db_path: &Path, name: &str) -> Result<()> {
    let _guard = vault_lock().lock().unwrap_or_else(|e| e.into_inner());
    let conn = open_vault_conn(db_path)?;
    conn.execute("DELETE FROM secrets WHERE name = ?1", params![name])
        .map_err(|e| Error::config(format!("删除加密密钥库条目失败：{e}")))?;
    Ok(())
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

    fn open_with_path(
        db_path: PathBuf,
        name: String,
        memory_key: String,
        warn_memory: bool,
    ) -> Result<Self> {
        if std::env::var(Self::BACKEND_ENV).as_deref() == Ok("memory") {
            if warn_memory {
                tracing::warn!(
                    target: "pally::secret",
                    "按 {} = memory 使用进程内内存后端（不入 Keychain；退出即失效）",
                    Self::BACKEND_ENV
                );
            }
            return Ok(Self {
                kind: Backend::Memory,
                name,
                memory_key,
            });
        }
        match load_or_create_master_key() {
            Ok(key) => Ok(Self {
                kind: Backend::Vault { key, db_path },
                name,
                memory_key,
            }),
            Err(e) => {
                tracing::warn!(
                    target: "pally::secret",
                    "OS Keychain 不可用（{e}），降级为进程内内存；退出后会要求重新输入"
                );
                Ok(Self {
                    kind: Backend::Memory,
                    name,
                    memory_key,
                })
            }
        }
    }

    fn open_with_name(name: String, warn_memory: bool) -> Result<Self> {
        let memory_key = name.clone();
        Self::open_with_path(vault_db_path(), name, memory_key, warn_memory)
    }

    pub fn open(kind: SecretKind) -> Result<Self> {
        Self::open_with_name(kind.account().to_string(), true)
    }

    /// 打开一条**具名**条目（连接器凭据、各导入模型 Key、IM 凭据等，统一存进加密 SQLite，不再逐条建 Keychain）。
    pub fn open_named(name: &str) -> Result<Self> {
        Self::open_with_name(name.to_string(), false)
    }

    /// 在指定 `data_dir` 的 `secrets.db` 中打开一条具名条目（供联邦身份等带显式目录的模块共用同一把主密钥）。
    pub fn open_named_in(data_dir: &Path, name: &str) -> Result<Self> {
        let db_path = data_dir.join("secrets.db");
        let memory_key = format!("{}::{name}", db_path.display());
        Self::open_with_path(db_path, name.to_string(), memory_key, false)
    }

    fn get_by_name(&self, name: &str, mem_key: &str) -> Result<Option<String>> {
        match &self.kind {
            Backend::Vault { key, db_path } => vault_get(db_path, key, name),
            Backend::Memory => Ok(memory().lock().ok().and_then(|g| g.get(mem_key).cloned())),
        }
    }

    fn set_by_name(&self, name: &str, mem_key: &str, value: &str) -> Result<()> {
        match &self.kind {
            Backend::Vault { key, db_path } => vault_set(db_path, key, name, value),
            Backend::Memory => {
                if let Ok(mut g) = memory().lock() {
                    g.insert(mem_key.to_string(), value.to_string());
                }
                Ok(())
            }
        }
    }

    fn delete_by_name(&self, name: &str, mem_key: &str) -> Result<()> {
        match &self.kind {
            Backend::Vault { db_path, .. } => vault_delete(db_path, name),
            Backend::Memory => {
                if let Ok(mut g) = memory().lock() {
                    g.remove(mem_key);
                }
                Ok(())
            }
        }
    }

    /// 读具名条目。
    pub fn get_named(&self) -> Result<Option<String>> {
        self.get_by_name(&self.name, &self.memory_key)
    }

    /// 写具名条目。
    pub fn set_named(&self, value: &str) -> Result<()> {
        self.set_by_name(&self.name, &self.memory_key, value)
    }

    /// 删具名条目。
    pub fn delete_named(&self) -> Result<()> {
        self.delete_by_name(&self.name, &self.memory_key)
    }

    /// 读取密钥。返回 `None` 表示未配置（不是错误）。
    pub fn get(&self, kind: SecretKind) -> Result<Option<String>> {
        let acc = kind.account();
        self.get_by_name(acc, acc)
    }

    pub fn set(&self, kind: SecretKind, value: &str) -> Result<()> {
        let acc = kind.account();
        self.set_by_name(acc, acc, value)
    }

    /// 删掉密钥（轮换 / 撤销）。
    pub fn delete(&self) -> Result<()> {
        self.delete_by_name(&self.name, &self.memory_key)
    }

    pub fn is_keychain(&self) -> bool {
        matches!(self.kind, Backend::Vault { .. })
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

    #[test]
    fn vault_encrypts_and_persists_in_sqlite_without_plaintext() {
        let dir = tempfile::tempdir().expect("tempdir");
        let db = dir.path().join("secrets.db");
        let key = [0x42u8; 32];
        let secret_val = "sk-super-secret-value-1234567890";

        vault_set(&db, &key, "model-api-key:codex", secret_val).expect("set");
        assert_eq!(
            vault_get(&db, &key, "model-api-key:codex").expect("get"),
            Some(secret_val.to_string())
        );

        // 磁盘上的 SQLite 文件不得包含明文密钥。
        let raw = std::fs::read(&db).expect("read db");
        assert!(
            !raw.windows(secret_val.len())
                .any(|w| w == secret_val.as_bytes()),
            "secrets.db 不得落明文"
        );

        // 覆盖写与删除均正常。
        vault_set(&db, &key, "model-api-key:codex", "sk-updated").expect("overwrite");
        assert_eq!(
            vault_get(&db, &key, "model-api-key:codex").expect("get updated"),
            Some("sk-updated".to_string())
        );
        vault_delete(&db, "model-api-key:codex").expect("delete");
        assert_eq!(
            vault_get(&db, &key, "model-api-key:codex").expect("get deleted"),
            None
        );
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
