//! 设备身份与连接票据 —— P0.12 最小控制面的核心。
//!
//! 职责（`ADR-0004` 控制面语义的 P0 本地形态）：
//! - 设备注册：`device_id` + 一次性 `device_secret`（只存哈希）。
//! - 连接票据：凭设备凭据换**短期** HMAC 票据；壳拿票据连 CLI，
//!   泄露只需撤销设备，不必轮换主 token。
//!
//! 硬约束：
//! - 这里是**判定**所在（身份与撤销），属于业务决策——P0 由 CLI 本地承载；
//!   `apps/server` 骨架承载同形契约，P1.1 迁云（D1），不在本地路径上。
//! - `Relay / server` 完全不可用时，CLI 本地闭环不降级（P0.12 验收）。
//!
//! 票据格式：`tk1.<b64url(payload)>.<b64url(hmac)>`，
//! payload = `{"d":device_id,"e":exp_secs,"n":nonce}`，
//! HMAC-SHA256(key = 实例密钥, data = `pally-ticket-v1|` + payload)。
//! 无状态（不建票据表）：过期靠 `e`，撤销靠校验时查 `devices` 表。

pub mod pairing;

use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};

use crate::error::{Error, Result};

type HmacSha256 = Hmac<Sha256>;

/// 票据前缀 + 版本。格式不兼容时只允许新增前缀，不改语义。
const TICKET_PREFIX: &str = "tk1.";
const HMAC_DOMAIN: &str = "pally-ticket-v1|";

/// 一台已注册设备的落库形态。
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct DeviceRecord {
    pub id: String,
    pub name: String,
    /// device_secret 的 SHA-256（明文不落库）。
    pub secret_hash: String,
    pub created_at: i64,
    pub revoked_at: Option<i64>,
    /// 最近活跃时间（ms；换票/用票成功时刷新——设备在线判定依据）。
    pub last_seen: Option<i64>,
    /// 设备 Ed25519 公钥（hex；P2.1 Federation 验签地基）。
    pub device_pubkey: Option<String>,
}

impl DeviceRecord {
    pub fn active(&self) -> bool {
        self.revoked_at.is_none()
    }
}

/// 注册一台设备：生成 id 与一次性 secret，返回（记录, 明文 secret）。
///
/// secret 由两个 UUIDv4 拼接（约 244 bit 随机），只在返回值里出现这一次。
pub fn register(name: &str, now_ms: i64) -> (DeviceRecord, String) {
    let id = format!("dev_{}", uuid::Uuid::now_v7().simple());
    let secret = format!(
        "{}{}",
        uuid::Uuid::new_v4().simple(),
        uuid::Uuid::new_v4().simple()
    );
    let record = DeviceRecord {
        id,
        name: name.to_string(),
        secret_hash: hash_secret(&secret),
        created_at: now_ms,
        revoked_at: None,
        last_seen: Some(now_ms),
        device_pubkey: None,
    };
    (record, secret)
}

/// 从账户控制面发放的凭据构造本地记录；明文 secret 只用于计算哈希，不落本地库。
pub fn record_with_credentials(
    id: &str,
    name: &str,
    secret: &str,
    now_ms: i64,
) -> Result<DeviceRecord> {
    let valid_id = id
        .strip_prefix("dev_")
        .is_some_and(|suffix| suffix.len() == 32 && suffix.bytes().all(|b| b.is_ascii_hexdigit()));
    if !valid_id || name.trim().is_empty() || name.chars().count() > 80 {
        return Err(Error::config("设备 ID 或名称格式不合法"));
    }
    if secret.len() != 64 || !secret.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(Error::config("设备凭据格式不合法"));
    }
    Ok(DeviceRecord {
        id: id.to_string(),
        name: name.trim().to_string(),
        secret_hash: hash_secret(secret),
        created_at: now_ms,
        revoked_at: None,
        last_seen: Some(now_ms),
        device_pubkey: None,
    })
}

/// 校验设备凭据（secret 哈希比对）。
pub fn verify_secret(record: &DeviceRecord, device_secret: &str) -> bool {
    // 常量时间不必要（本地进程、低价值目标），哈希相等即可。
    record.secret_hash == hash_secret(device_secret)
}

fn hash_secret(secret: &str) -> String {
    let mut h = Sha256::new();
    h.update(secret.as_bytes());
    hex::encode(h.finalize())
}

// ---------------------------------------------------------------------------
// 实例密钥与票据
// ---------------------------------------------------------------------------

/// 生成实例密钥（32 字节 → 64 hex）。**落盘一次**，后续所有票据都用它签。
pub fn new_instance_key() -> String {
    let a = uuid::Uuid::new_v4();
    let b = uuid::Uuid::new_v4();
    let mut key = [0u8; 32];
    key[..16].copy_from_slice(a.as_bytes());
    key[16..].copy_from_slice(b.as_bytes());
    hex::encode(key)
}

/// 读（或建）实例密钥：`data_dir/ipc.key`，权限 0600。
pub fn load_or_create_instance_key(data_dir: &std::path::Path) -> Result<Vec<u8>> {
    let path = data_dir.join("ipc.key");
    let text = match std::fs::read_to_string(&path) {
        Ok(t) => t,
        Err(_) => {
            let k = new_instance_key();
            crate::util::write_atomic(&path, k.as_bytes())?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
            }
            k
        }
    };
    let bytes = hex::decode(text.trim())
        .map_err(|_| Error::config("ipc.key 不是合法 hex——实例密钥已损坏，请删除后重开"))?;
    if bytes.len() != 32 {
        return Err(Error::config("ipc.key 长度非法（应为 32 字节）"));
    }
    Ok(bytes)
}

/// 签发一张短期票据。返回 (ticket, expires_at_ms)。
pub fn issue_ticket(
    key: &[u8],
    device_id: &str,
    ttl_secs: i64,
    now_ms: i64,
) -> Result<(String, i64)> {
    use base64::Engine;
    let exp = now_ms / 1000 + ttl_secs;
    let payload =
        serde_json::json!({ "d": device_id, "e": exp, "n": uuid::Uuid::new_v4().simple() });
    let body = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(payload.to_string());
    let mut mac =
        HmacSha256::new_from_slice(key).map_err(|e| Error::config(format!("票据密钥非法：{e}")))?;
    mac.update(format!("{HMAC_DOMAIN}{body}").as_bytes());
    Ok((
        format!(
            "{TICKET_PREFIX}{body}.{}",
            hex::encode(mac.finalize().into_bytes())
        ),
        exp * 1000,
    ))
}

/// 验一张票据：格式 / HMAC / 过期。撤销在调用方查表判定。
/// 返回 `device_id`。
pub fn verify_ticket(key: &[u8], ticket: &str, now_ms: i64) -> Result<String> {
    use base64::Engine;
    let rest = ticket
        .strip_prefix(TICKET_PREFIX)
        .ok_or_else(|| Error::config("票据格式非法"))?;
    let (body, mac_hex) = rest
        .split_once('.')
        .ok_or_else(|| Error::config("票据格式非法"))?;

    let mut mac =
        HmacSha256::new_from_slice(key).map_err(|e| Error::config(format!("票据密钥非法：{e}")))?;
    mac.update(format!("{HMAC_DOMAIN}{body}").as_bytes());
    let expect = hex::encode(mac.finalize().into_bytes());
    if expect != mac_hex {
        return Err(Error::config("票据签名不符"));
    }

    let raw = base64::engine::general_purpose::URL_SAFE_NO_PAD
        .decode(body)
        .map_err(|_| Error::config("票据载荷非法"))?;
    let payload: serde_json::Value =
        serde_json::from_slice(&raw).map_err(|_| Error::config("票据载荷不是 JSON"))?;
    let device_id = payload["d"]
        .as_str()
        .ok_or_else(|| Error::config("票据缺设备 id"))?
        .to_string();
    let exp = payload["e"]
        .as_i64()
        .ok_or_else(|| Error::config("票据缺过期时间"))?;
    if now_ms / 1000 >= exp {
        return Err(Error::config("票据已过期"));
    }
    Ok(device_id)
}
