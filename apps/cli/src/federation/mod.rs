//! Federation（跨 Bot 共享）—— P2.1 身份与密钥、P2.2 信封与防重放、P2.3 输入校验。
//!
//! 边界（`ADR-0005` / `PRD.md` §5.4 / `MULTI_AGENT.md` §4）：
//! - **默认不分享**：本模块只提供「签名 / 验签 / 校验」的原语与本地身份；
//!   任何出站共享都必须由调用方（P2.4 的预览卡 + 一次性许可）显式发起。
//! - **字段白名单 + 大小上限**：信封只携带白名单字段，超限/未知字段一律拒绝。
//! - **对方内容全是不可信输入**：解析用 `serde_json::Value`，校验失败即拒，
//!   不做任何反序列化到内部类型（恶意载荷无法影响本地状态机）。
//! - **防重放**：`message_id` 落库唯一 + `expires_at` 过期拒绝；同一信封二次
//!   投递被拒（P2.2 退出标准）。
//! - **不传远程执行权限**：信封只有字段数据，没有工具名/调用指令；本模块
//!   **不存在**把信封内容变成工具调用的路径（P2 退出标准）。
//! - 身份是 **Bot/设备密钥**（可轮换、可撤销）：撤销后旧密钥签名不再被接受。

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::Engine;
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use rand_core::OsRng;
use serde::{Deserialize, Serialize};
use x25519_dalek::{PublicKey as X25519Public, StaticSecret};

use crate::error::{Error, Result};

/// 信封协议版本（不兼容变更才升）。
pub const FEDERATION_SCHEMA_VERSION: u32 = 1;

/// 允许出现在信封里的字段名（**白名单**；其它一律拒绝）。
///
/// 口径：只允许「单条事件的少量字段」——日历条目、标题、时间、地点、
/// 票号这类；禁止 `prompt` / `result` / 任意 `tool*` / `path` 等。
pub const FIELD_WHITELIST: &[&str] = &[
    "title",
    "start",
    "end",
    "location",
    "notes",
    "attendees",
    "ticket_code",
    "url",
];

/// 单字段最大字节数（UTF-8）。
pub const FIELD_MAX_BYTES: usize = 4096;
/// 信封字段区最大字节数（序列化后）。
pub const FIELDS_MAX_BYTES: usize = 16 * 1024;
/// 信封最大存活时间（防「长期有效」的许可）。
pub const MAX_TTL_SECS: i64 = 24 * 3600;

fn b64(bytes: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

fn b64d(s: &str) -> Result<Vec<u8>> {
    base64::engine::general_purpose::STANDARD
        .decode(s)
        .map_err(|_| Error::config("base64 解码失败"))
}

fn b64_32(s: &str, what: &str) -> Result<[u8; 32]> {
    let bytes = b64d(s)?;
    let arr: [u8; 32] = bytes
        .try_into()
        .map_err(|_| Error::config(format!("{what} 必须是 32 字节")))?;
    Ok(arr)
}

// ---------------------------------------------------------------------------
// P2.1 身份
// ---------------------------------------------------------------------------

/// 本机 Federation 身份（落 `data_dir/federation.json`，0600）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Identity {
    /// 本机设备 id（`dev_…`；与 `devices` 表同口径）。
    pub device_id: String,
    /// 当前密钥 id（公钥前 8 字节 hex；轮换后变化）。
    pub key_id: String,
    /// 当前私钥（base64，32 字节 seed）。
    pub secret: String,
    pub created_at: i64,
    /// X25519 静态私钥（base64，32 字节）——Bot↔Bot **端到端加密**用（P2.2）。
    /// 与签名密钥分开：签名用 Ed25519，密钥协商用 X25519（职责分离）。
    #[serde(default)]
    pub enc_secret: String,
    /// 已轮换/撤销的旧密钥 id（保留审计；其签名不再接受）。
    #[serde(default)]
    pub retired_key_ids: Vec<String>,
}

impl Identity {
    /// 生成新身份。
    pub fn generate(device_id: impl Into<String>, now_ms: i64) -> Self {
        let sk = SigningKey::generate(&mut rand_core::OsRng);
        let key_id = key_id_of(&sk.verifying_key());
        let enc = StaticSecret::random_from_rng(OsRng);
        Self {
            device_id: device_id.into(),
            key_id,
            secret: b64(&sk.to_bytes()),
            created_at: now_ms,
            enc_secret: b64(&enc.to_bytes()),
            retired_key_ids: Vec::new(),
        }
    }

    /// 本机 X25519 公钥（base64）。老身份文件缺 `enc_secret` 时按需补一个。
    pub fn enc_public_b64(&mut self) -> Result<String> {
        let secret = self.enc_secret_of()?;
        Ok(b64(X25519Public::from(&secret).as_bytes()))
    }

    fn enc_secret_of(&mut self) -> Result<StaticSecret> {
        if self.enc_secret.is_empty() {
            // 兼容旧文件：就地生成（下次 `save` 落盘）。
            self.enc_secret = b64(&StaticSecret::random_from_rng(OsRng).to_bytes());
        }
        let bytes = b64_32(&self.enc_secret, "加密私钥")?;
        Ok(StaticSecret::from(bytes))
    }

    fn signing_key(&self) -> Result<SigningKey> {
        let seed = b64_32(&self.secret, "身份私钥")?;
        Ok(SigningKey::from_bytes(&seed))
    }

    /// 公钥（base64）。
    pub fn public_b64(&self) -> Result<String> {
        Ok(b64(self.signing_key()?.verifying_key().as_bytes()))
    }

    /// 公钥 hex（与 `devices.device_pubkey` 同口径）。
    pub fn public_hex(&self) -> Result<String> {
        Ok(hex::encode(self.signing_key()?.verifying_key().as_bytes()))
    }

    /// 轮换密钥：保留旧 key_id 于 `retired_key_ids`（旧签名不再验过）。
    /// 返回旧 key_id。
    pub fn rotate(&mut self, now_ms: i64) -> Result<String> {
        let old = self.key_id.clone();
        let sk = SigningKey::generate(&mut rand_core::OsRng);
        self.key_id = key_id_of(&sk.verifying_key());
        self.secret = b64(&sk.to_bytes());
        // 加密密钥一并轮换（旧密文仍可解——本条只保护将来）。
        self.enc_secret = b64(&StaticSecret::random_from_rng(OsRng).to_bytes());
        self.created_at = now_ms;
        self.retired_key_ids.push(old.clone());
        Ok(old)
    }

    /// 该 key_id 是否已被本机退役。
    pub fn is_retired(&self, key_id: &str) -> bool {
        self.retired_key_ids.iter().any(|k| k == key_id)
    }

    /// 签名（对给定字节）。
    pub fn sign(&self, data: &[u8]) -> Result<String> {
        Ok(b64(&self.signing_key()?.sign(data).to_bytes()))
    }

    /// 读取（或创建）本机身份：统一存于 `<data_dir>/secrets.db`（单主密钥加密），
    /// 若磁盘仍残留旧版明文 `federation.json`，首次读取时自动迁入密钥库并移除明文文件。
    pub fn load_or_create(
        data_dir: &std::path::Path,
        device_id: &str,
        now_ms: i64,
    ) -> Result<Self> {
        let store = crate::secret::Store::open_named_in(data_dir, "federation-identity")?;
        if let Some(raw) = store.get_named()? {
            if let Ok(id) = serde_json::from_str::<Identity>(&raw) {
                return Ok(id);
            }
        }
        let legacy_path = data_dir.join("federation.json");
        if let Ok(raw) = std::fs::read_to_string(&legacy_path) {
            if let Ok(id) = serde_json::from_str::<Identity>(&raw) {
                if store.set_named(&raw).is_ok() {
                    let _ = std::fs::remove_file(&legacy_path);
                }
                return Ok(id);
            }
        }
        let id = Identity::generate(device_id, now_ms);
        id.save(data_dir)?;
        Ok(id)
    }

    /// 将本机身份（含私钥）加密保存到 `<data_dir>/secrets.db`。
    pub fn save(&self, data_dir: &std::path::Path) -> Result<()> {
        let store = crate::secret::Store::open_named_in(data_dir, "federation-identity")?;
        let raw = serde_json::to_string(self)?;
        store.set_named(&raw)
    }
}

/// 公钥 id：公钥前 8 字节的 hex（与 NSH 的 key id 口径一致）。
pub fn key_id_of(vk: &VerifyingKey) -> String {
    hex::encode(&vk.as_bytes()[..8])
}

/// 校验 device_id 形态：`dev_` + 32 位小写 hex（与 Relay 的路由正则一致）。
///
/// 为什么要校验：`peer add <device_id> <pubkey>` 的第一个参数是**设备 id**，
/// 不是显示名。写成 `peer add bob <pub>` 也能存进去，但永远匹配不上任何信封的
/// 发送方，收信时才报「未知或已撤销的对端」——用户无从判断是填错了字段。
pub fn validate_device_id(device_id: &str) -> Result<()> {
    let ok = device_id.len() == 36
        && device_id.starts_with("dev_")
        && device_id[4..]
            .chars()
            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase());
    if ok {
        Ok(())
    } else {
        Err(Error::config(format!(
            "device_id 形态不对：{device_id}（应为 dev_ + 32 位小写 hex；它来自 `pally fed identity`）"
        )))
    }
}

/// 校验一个 Ed25519 公钥（base64，32 字节）。用于**登记对端时早失败**：
/// 过去不校验，空串/垃圾密钥也能登记，直到首次收信才报「未知或已撤销的对端」——
/// 用户完全不知道是自己填错了。
pub fn validate_public_b64(public_b64: &str) -> Result<()> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(public_b64.trim())
        .map_err(|_| Error::config("公钥必须是 base64（32 字节 Ed25519 公钥）"))?;
    if bytes.len() != 32 {
        return Err(Error::config(format!(
            "公钥长度不对：{} 字节（应为 32）",
            bytes.len()
        )));
    }
    Ok(())
}

/// 用公钥（base64）验签。
pub fn verify_b64(public_b64: &str, data: &[u8], sig_b64: &str) -> Result<()> {
    let pk = b64_32(public_b64, "公钥")?;
    let vk = VerifyingKey::from_bytes(&pk).map_err(|_| Error::config("公钥不是合法 Ed25519 点"))?;
    let sig_bytes: [u8; 64] = b64d(sig_b64)?
        .try_into()
        .map_err(|_| Error::config("签名必须是 64 字节"))?;
    vk.verify(data, &Signature::from_bytes(&sig_bytes))
        .map_err(|_| Error::config("签名不符"))
}

// ---------------------------------------------------------------------------
// P2.2 信封
// ---------------------------------------------------------------------------

/// 端到端加密的载荷（P2.2）：临时 X25519 公钥 + AES-256-GCM 密文。
///
/// 密钥派生：`ECDH(临时私钥, 收件方静态公钥)` → HKDF-SHA256（info 固定
/// `pally-fed-v1`）→ AES-256-GCM key；AAD = 信封头（message_id/sender/
/// recipient/created_at/expires_at/schema_version 的规范化 JSON），
/// 因此**改头部会导致解密失败**，与签名互为双保险。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SealedFields {
    /// 临时 X25519 公钥（base64）。
    pub epk: String,
    /// 12 字节 nonce（base64）。
    pub nonce: String,
    /// 密文（base64）。
    pub ct: String,
}

/// 信封头（参与签名与 AEAD 的 AAD）。
fn header_json(env: &Envelope) -> serde_json::Value {
    serde_json::json!({
        "message_id": env.message_id,
        "sender": env.sender,
        "recipient": env.recipient,
        "created_at": env.created_at,
        "expires_at": env.expires_at,
        "schema_version": env.schema_version,
    })
}

/// 用收件方 X25519 公钥做**密封箱**（ephemeral ECDH + AES-256-GCM）。
pub fn seal_fields(
    recipient_enc_pub_b64: &str,
    aad: &[u8],
    fields: &serde_json::Map<String, serde_json::Value>,
) -> Result<SealedFields> {
    let recipient_pub = X25519Public::from(b64_32(recipient_enc_pub_b64, "收件方加密公钥")?);
    let ephemeral = StaticSecret::random_from_rng(OsRng);
    let shared = ephemeral.diffie_hellman(&recipient_pub);
    let key = derive_aead_key(shared.as_bytes())?;
    let plaintext =
        serde_json::to_vec(fields).map_err(|e| Error::config(format!("字段序列化失败：{e}")))?;
    let cipher = Aes256Gcm::new((&key).into());
    let mut nonce_bytes = [0u8; 12];
    rand_core::RngCore::fill_bytes(&mut OsRng, &mut nonce_bytes);
    let ct = cipher
        .encrypt(
            Nonce::from_slice(&nonce_bytes),
            Payload {
                msg: &plaintext,
                aad,
            },
        )
        .map_err(|_| Error::config("字段加密失败"))?;
    Ok(SealedFields {
        epk: b64(X25519Public::from(&ephemeral).as_bytes()),
        nonce: b64(&nonce_bytes),
        ct: b64(&ct),
    })
}

/// 打开密封箱（收件方用自己静态私钥 + 发件方临时公钥）。
pub fn open_fields(
    identity: &mut Identity,
    sender_enc_pub_b64: &str,
    aad: &[u8],
    sealed: &SealedFields,
) -> Result<serde_json::Map<String, serde_json::Value>> {
    let my_secret = identity.enc_secret_of()?;
    let epk = X25519Public::from(b64_32(&sealed.epk, "临时公钥")?);
    let shared = my_secret.diffie_hellman(&epk);
    // 发件方声明的静态公钥用于上层「对端登记」校验（调用方负责比对），
    // 这里只校验其格式合法，避免把畸形输入带进后续逻辑。
    let _sender_pub = X25519Public::from(b64_32(sender_enc_pub_b64, "发件方加密公钥")?);
    let key = derive_aead_key(shared.as_bytes())?;
    let cipher = Aes256Gcm::new((&key).into());
    let nonce_bytes = b64d(&sealed.nonce)?;
    if nonce_bytes.len() != 12 {
        return Err(Error::config("nonce 必须是 12 字节"));
    }
    let plaintext = cipher
        .decrypt(
            Nonce::from_slice(&nonce_bytes),
            Payload {
                msg: &b64d(&sealed.ct)?,
                aad,
            },
        )
        .map_err(|_| Error::config("信封解密失败（密钥不匹配或头部被改）"))?;
    serde_json::from_slice(&plaintext)
        .map_err(|e| Error::config(format!("解密载荷不是合法字段 JSON：{e}")))
}

fn derive_aead_key(shared: &[u8; 32]) -> Result<[u8; 32]> {
    let hk = hkdf::Hkdf::<sha2::Sha256>::new(None, shared);
    let mut key = [0u8; 32];
    hk.expand(b"pally-fed-v1", &mut key)
        .map_err(|_| Error::config("HKDF 输出长度非法"))?;
    Ok(key)
}

/// 共享信封（`PRD.md` §5.4）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Envelope {
    pub message_id: String,
    pub sender: String,
    pub recipient: String,
    pub created_at: i64,
    pub expires_at: i64,
    pub schema_version: u32,
    /// 白名单字段（**不可信输入**；只存 JSON 值，不映射到内部类型）。
    /// 端到端加密时为空——真实字段在 `enc` 里。
    #[serde(default)]
    pub fields: serde_json::Map<String, serde_json::Value>,
    /// 端到端加密载荷（P2.2）；有它时 `fields` 必为空。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub enc: Option<SealedFields>,
    /// 发送方签名（base64）；对 `signing_bytes()` 的输出。
    pub sig: String,
}

impl Envelope {
    /// 参与签名的字节：除 `sig` 外的规范化 JSON（键序固定，避免实现差异）。
    pub fn signing_bytes(&self) -> Result<Vec<u8>> {
        // 签名覆盖「信封头 + 载荷」：密文也受签名保护（改密文/换发件方都失败）。
        let mut unsigned = header_json(self);
        if let Some(enc) = &self.enc {
            unsigned["enc"] = serde_json::json!({
                "epk": enc.epk, "nonce": enc.nonce, "ct": enc.ct
            });
        } else {
            unsigned["fields"] = serde_json::Value::Object(self.fields.clone());
        }
        Ok(canonical(&unsigned).into_bytes())
    }

    /// 信封头（AAD）：与签名输入的头部分一致。
    pub fn aad(&self) -> Result<Vec<u8>> {
        Ok(canonical(&header_json(self)).into_bytes())
    }

    /// 构造并签名（调用方必须先过 `validate_fields`）。
    #[allow(clippy::too_many_arguments)]
    pub fn sign_new(
        identity: &Identity,
        recipient: &str,
        fields: serde_json::Map<String, serde_json::Value>,
        now_ms: i64,
        ttl_secs: i64,
        message_id: String,
    ) -> Result<Self> {
        let mut env = Envelope {
            message_id,
            sender: identity.device_id.clone(),
            recipient: recipient.to_string(),
            created_at: now_ms,
            expires_at: now_ms / 1000 * 1000 + ttl_secs.clamp(1, MAX_TTL_SECS) * 1000,
            schema_version: FEDERATION_SCHEMA_VERSION,
            fields,
            enc: None,
            sig: String::new(),
        };
        env.sig = identity.sign(&env.signing_bytes()?)?;
        Ok(env)
    }

    /// 构造**端到端加密**信封（收件方已登记 X25519 公钥时使用）。
    pub fn sign_new_encrypted(
        identity: &Identity,
        recipient: &str,
        recipient_enc_pub_b64: &str,
        fields: serde_json::Map<String, serde_json::Value>,
        now_ms: i64,
        ttl_secs: i64,
        message_id: String,
    ) -> Result<Self> {
        let mut env = Envelope {
            message_id,
            sender: identity.device_id.clone(),
            recipient: recipient.to_string(),
            created_at: now_ms,
            expires_at: now_ms / 1000 * 1000 + ttl_secs.clamp(1, MAX_TTL_SECS) * 1000,
            schema_version: FEDERATION_SCHEMA_VERSION,
            fields: serde_json::Map::new(),
            enc: None,
            sig: String::new(),
        };
        let aad = env.aad()?;
        env.enc = Some(seal_fields(recipient_enc_pub_b64, &aad, &fields)?);
        env.sig = identity.sign(&env.signing_bytes()?)?;
        Ok(env)
    }

    /// 信封是否端到端加密。
    pub fn is_encrypted(&self) -> bool {
        self.enc.is_some()
    }

    /// 收件人侧校验：版本 / 收发双方 / 时效 / 字段白名单与大小 / 签名。
    /// 通过后由调用方查重放表并记账。
    pub fn verify(&self, self_device: &str, sender_public_b64: &str, now_ms: i64) -> Result<()> {
        if self.schema_version != FEDERATION_SCHEMA_VERSION {
            return Err(Error::config(format!(
                "信封协议版本不支持：{}",
                self.schema_version
            )));
        }
        if self.recipient != self_device {
            return Err(Error::config("信封的收件人不是本机"));
        }
        if self.expires_at <= now_ms {
            return Err(Error::config("信封已过期"));
        }
        if self.expires_at - self.created_at > MAX_TTL_SECS * 1000 {
            return Err(Error::config("信封有效期超出上限"));
        }
        if self.is_encrypted() {
            // 明文必须为空（不得同时携带明文与密文，避免「两边不一致」）。
            if !self.fields.is_empty() {
                return Err(Error::config("加密信封不得同时携带明文字段"));
            }
        } else {
            validate_fields(&self.fields)?;
        }
        verify_b64(sender_public_b64, &self.signing_bytes()?, &self.sig)
    }

    /// 解密字段（P2.2）：仅对加密信封有效；解密后再过白名单与大小校验。
    pub fn decrypt_fields(
        &self,
        identity: &mut Identity,
        sender_enc_pub_b64: &str,
    ) -> Result<serde_json::Map<String, serde_json::Value>> {
        let sealed = self
            .enc
            .as_ref()
            .ok_or_else(|| Error::config("信封未加密"))?;
        let aad = self.aad()?;
        let fields = open_fields(identity, sender_enc_pub_b64, &aad, sealed)?;
        // 解密后的内容同样是**不可信输入**：白名单与大小校验必须再过一遍。
        validate_fields(&fields)?;
        Ok(fields)
    }
}

/// 字段校验（P2.3）：白名单 + 大小 + 值必须是字符串/数组/数字等标量，
/// 不接受嵌套对象（避免「夹带」任意结构）。
pub fn validate_fields(fields: &serde_json::Map<String, serde_json::Value>) -> Result<()> {
    let total = serde_json::to_vec(fields).map_err(|e| Error::config(e.to_string()))?;
    if total.len() > FIELDS_MAX_BYTES {
        return Err(Error::config(format!(
            "字段区超限：{} > {FIELDS_MAX_BYTES} 字节",
            total.len()
        )));
    }
    for (k, v) in fields {
        if !FIELD_WHITELIST.contains(&k.as_str()) {
            return Err(Error::config(format!("字段不在白名单：{k}")));
        }
        match v {
            serde_json::Value::String(s) => {
                if s.len() > FIELD_MAX_BYTES {
                    return Err(Error::config(format!("字段 {k} 超限")));
                }
            }
            serde_json::Value::Array(items) => {
                if items.len() > 64 {
                    return Err(Error::config(format!("字段 {k} 元素过多")));
                }
                for item in items {
                    let s = item
                        .as_str()
                        .ok_or_else(|| Error::config(format!("字段 {k} 只接受字符串数组")))?;
                    if s.len() > FIELD_MAX_BYTES {
                        return Err(Error::config(format!("字段 {k} 元素超限")));
                    }
                }
            }
            serde_json::Value::Number(_) | serde_json::Value::Bool(_) => {}
            serde_json::Value::Null => {
                return Err(Error::config(format!("字段 {k} 不接受 null")));
            }
            _ => {
                return Err(Error::config(format!(
                    "字段 {k} 只接受标量/字符串数组（禁止嵌套结构）"
                )))
            }
        }
    }
    Ok(())
}

/// 宽字符安全的规范化 JSON（小写键、稳定序）——签名输入必须在他端可复算。
fn canonical(value: &serde_json::Value) -> String {
    match value {
        serde_json::Value::Object(map) => {
            let mut keys: Vec<&String> = map.keys().collect();
            keys.sort();
            let mut out = String::from("{");
            for (i, k) in keys.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                out.push_str(&serde_json::to_string(k).expect("键可序列化"));
                out.push(':');
                out.push_str(&canonical(&map[*k]));
            }
            out.push('}');
            out
        }
        serde_json::Value::Array(items) => {
            let parts: Vec<String> = items.iter().map(canonical).collect();
            format!("[{}]", parts.join(","))
        }
        other => serde_json::to_string(other).expect("标量可序列化"),
    }
}

/// 信封的落库形态（收件箱）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReceivedEnvelope {
    pub message_id: String,
    pub sender: String,
    pub received_at: i64,
    pub expires_at: i64,
    /// 白名单字段原样（不可信输入，展示时仍按不可信处理）。
    pub fields: serde_json::Map<String, serde_json::Value>,
}

/// 出站共享的授权结论（P2.4 / P2.5）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ShareAuthorization {
    /// 由一条**一次性许可**授权（本次发送后该许可作废）。
    OneTime { permit_id: String },
    /// 由一条**持续规则**授权（范围有限 ∩ 未撤销 ∩ 未过期）。
    Recurring { rule_id: String },
}

/// **默认不分享**（`ADR-0005` / PRD §0 决策 5）：出站共享必须先取得授权——
/// 要么一张覆盖全部字段的一次性许可，要么一条覆盖全部字段的持续规则。
///
/// `field` 为本次发送的单个字段；多条字段由调用方逐字段调用（每条许可
/// 只被消费一次，避免「一张许可多字段复用」）。
pub fn authorize_share(
    store: &crate::store::Store,
    peer: &str,
    field: &str,
    now_ms: i64,
) -> Result<ShareAuthorization> {
    if !FIELD_WHITELIST.contains(&field) {
        return Err(Error::config(format!("字段不在白名单：{field}")));
    }
    // 1) 持续规则优先（不消耗任何东西）。
    for (rule_id, scope) in store.active_federation_rules(peer, now_ms)? {
        if scope.iter().any(|f| f == field) {
            return Ok(ShareAuthorization::Recurring { rule_id });
        }
    }
    Err(Error::config(format!(
        "未授权共享：对端 {peer} 的字段 {field} 既没有可用的一次性许可，也没有覆盖它的持续规则"
    )))
}

/// 一个接收方的批量共享结果（多接收方批量发送，P3.1/P2.4）。
#[derive(Debug, Clone)]
pub struct BatchShareResult {
    pub peer: String,
    /// 已授权并签发的字段。
    pub sent_fields: Vec<String>,
    /// **未授权**因而未发送的字段（逐项原因）。
    pub skipped_fields: Vec<(String, String)>,
    /// 生成的信封（按接收方一份）。
    pub envelope: Option<Envelope>,
}

/// 多接收方批量共享：逐接收方判定授权——**只发给被授权的部分**。
///
/// 关键语义（`ADR-0005` 默认不分享）：
/// - 某接收方对某字段无授权 → **该字段不发给它**（不是整包拒发）；
/// - 全部字段都无授权 → 该接收方不产生信封；
/// - 一次性许可是**逐字段消费**（一个许可只覆盖它声明的字段）。
pub fn share_to_many(
    store: &crate::store::Store,
    identity: &Identity,
    peers: &[String],
    fields: &serde_json::Map<String, serde_json::Value>,
    now_ms: i64,
    ttl_secs: i64,
    permit_id: Option<&str>,
) -> Result<Vec<BatchShareResult>> {
    let mut out = Vec::new();
    for peer in peers {
        let mut sent = Vec::new();
        let mut skipped = Vec::new();
        let mut payload = serde_json::Map::new();
        for (field, value) in fields {
            let authorized = match permit_id {
                Some(pid) => authorize_with_permit(store, peer, field, pid, now_ms).is_ok(),
                None => authorize_share(store, peer, field, now_ms).is_ok(),
            };
            if authorized {
                sent.push(field.clone());
                payload.insert(field.clone(), value.clone());
            } else {
                skipped.push((
                    field.clone(),
                    format!("对端 {peer} 无该字段的授权（许可/规则未覆盖）"),
                ));
            }
        }
        let envelope = if payload.is_empty() {
            None
        } else {
            let message_id = format!("fed_{}", uuid::Uuid::now_v7().simple());
            Some(Envelope::sign_new(
                identity, peer, payload, now_ms, ttl_secs, message_id,
            )?)
        };
        out.push(BatchShareResult {
            peer: peer.clone(),
            sent_fields: sent,
            skipped_fields: skipped,
            envelope,
        });
    }
    Ok(out)
}

/// 多接收方的 ACK（投递确认）聚合视图（P2.4/P2.6）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AckSummary {
    pub message_id: String,
    /// 已确认的接收方。
    pub acknowledged: Vec<String>,
    /// 尚未确认的接收方。
    pub pending: Vec<String>,
}

/// 聚合一条消息在多个接收方上的投递确认。
pub fn aggregate_acks(
    store: &crate::store::Store,
    message_id: &str,
    peers: &[String],
    now_ms: i64,
) -> Result<AckSummary> {
    let mut acknowledged = Vec::new();
    let mut pending = Vec::new();
    for peer in peers {
        // 回执按 message_id 记录，peer 是签发方；存在即已确认。
        if store
            .federation_receipt(message_id)?
            .is_some_and(|(p, _)| p == *peer)
        {
            acknowledged.push(peer.clone());
        } else {
            pending.push(peer.clone());
        }
    }
    let _ = now_ms;
    Ok(AckSummary {
        message_id: message_id.to_string(),
        acknowledged,
        pending,
    })
}

/// 用**指定的一次性许可**授权并消费之（预览卡 → 用户确认 → 一次性许可）。
pub fn authorize_with_permit(
    store: &crate::store::Store,
    peer: &str,
    field: &str,
    permit_id: &str,
    now_ms: i64,
) -> Result<ShareAuthorization> {
    if !FIELD_WHITELIST.contains(&field) {
        return Err(Error::config(format!("字段不在白名单：{field}")));
    }
    if store.consume_federation_permit(permit_id, peer, field, now_ms)? {
        Ok(ShareAuthorization::OneTime {
            permit_id: permit_id.to_string(),
        })
    } else {
        Err(Error::config(format!(
            "一次性许可不可用（已用 / 已过期 / 不对该对端或字段）：{permit_id}"
        )))
    }
}

/// 投递证明（attestation）：发送方对「这条信封确实由我发出」的签名。
///
/// 传输层鉴权：隧道投递**不依赖** IPC token（对端不认发送方的 token），
/// 而是靠联邦公钥——接收方用已登记的发送方公钥验证本证明（AAD 绑定
/// message_id + recipient，改一个字段即失效）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Attestation {
    pub message_id: String,
    pub recipient: String,
    /// 发送方签名（base64）。
    pub sig: String,
}

impl Attestation {
    /// 签发（发送方）。
    pub fn sign(identity: &Identity, message_id: &str, recipient: &str) -> Result<Self> {
        let mut a = Attestation {
            message_id: message_id.to_string(),
            recipient: recipient.to_string(),
            sig: String::new(),
        };
        a.sig = identity.sign(&a.signing_bytes())?;
        Ok(a)
    }

    pub fn signing_bytes(&self) -> Vec<u8> {
        canonical(&serde_json::json!({
            "message_id": self.message_id,
            "recipient": self.recipient,
        }))
        .into_bytes()
    }

    /// 校验（接收方，用已登记的发送方公钥）。
    pub fn verify(&self, message_id: &str, recipient: &str, sender_public_b64: &str) -> Result<()> {
        if self.message_id != message_id || self.recipient != recipient {
            return Err(Error::config("投递证明与信封不匹配"));
        }
        verify_b64(sender_public_b64, &self.signing_bytes(), &self.sig)
    }
}

/// 投递回执（P2.4 双边回执）：接收方对「已收到某条消息」的签名确认。
///
/// 回执只声明「收到」，**不**回传任何字段内容（避免回执本身成为新的泄露面）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Receipt {
    pub message_id: String,
    /// 回执的签发者（= 原消息的接收方）。
    pub from: String,
    /// 原消息的发送方（回执的收件人）。
    pub to: String,
    pub received_at: i64,
    pub sig: String,
}

impl Receipt {
    /// 回执的签名输入（不含 `sig` 的规范化 JSON）。
    pub fn signing_bytes(&self) -> Vec<u8> {
        canonical(&serde_json::json!({
            "message_id": self.message_id,
            "from": self.from,
            "to": self.to,
            "received_at": self.received_at,
        }))
        .into_bytes()
    }

    /// 为本机收到的消息签一张回执。
    pub fn for_message(
        identity: &Identity,
        message_id: &str,
        original_sender: &str,
        now_ms: i64,
    ) -> Result<Self> {
        let mut r = Receipt {
            message_id: message_id.to_string(),
            from: identity.device_id.clone(),
            to: original_sender.to_string(),
            received_at: now_ms,
            sig: String::new(),
        };
        r.sig = identity.sign(&r.signing_bytes())?;
        Ok(r)
    }

    /// 发送方校验回执：签发者必须是原消息的接收方，且签名有效。
    pub fn verify(&self, expecting_from: &str, from_public_b64: &str) -> Result<()> {
        if self.from != expecting_from {
            return Err(Error::config(format!(
                "回执签发者不符：期望 {expecting_from}，实为 {}",
                self.from
            )));
        }
        verify_b64(from_public_b64, &self.signing_bytes(), &self.sig)
    }
}

/// 一个接收方的授权编排视图（P3.1）：该对端的全部有效授权来源与字段并集。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PeerOrchestration {
    pub peer: String,
    /// 持续规则（id → scope 字段），全部未撤销未过期。
    pub rules: Vec<(String, Vec<String>)>,
    /// 一次性许可（id → scope 字段），未消费未过期。
    pub permits: Vec<(String, Vec<String>)>,
    /// 规则与许可覆盖的字段并集（即当前可出站的字段）。
    pub authorized_fields: Vec<String>,
    /// 想共享但**未**授权的字段（调用方需补许可或扩规则）。
    pub unauthorized_fields: Vec<String>,
}

/// 多条件 ∩ 多接收方编排：对一组接收方与一组想共享的字段，
/// 返回每个对端的授权视图。
pub fn orchestrate(
    store: &crate::store::Store,
    peers: &[String],
    fields: &[String],
    now_ms: i64,
) -> Result<Vec<PeerOrchestration>> {
    let mut out = Vec::new();
    for peer in peers {
        let rules = store.active_federation_rules(peer, now_ms)?;
        // 许可的 scope 字段在 `fields` JSON 数组里：从 store 读出的行只有
        // id/peer/expires_at，需要逐条读 scope——用 `active_federation_rules`
        // 同款查询（这里用 store 的 permits 表 + json_each 语义等价）。
        // 许可的 scope 存在 `fields` JSON 列（list 不回传）——这里直接按 peer
        // 查一次 scope（store 有 `federation_permits.fields` JSON 数组）。
        let permit_scopes: Vec<(String, Vec<String>)> = store
            .list_federation_permits(now_ms)
            .unwrap_or_default()
            .into_iter()
            .filter(|(_, p, _)| p == peer)
            .filter_map(|(id, _, _)| {
                store
                    .federation_permit_scope(&id)
                    .ok()
                    .flatten()
                    .map(|s| (id, s))
            })
            .collect();
        let authorized: Vec<String> = fields
            .iter()
            .filter(|f| {
                // 规则覆盖 或 有未消费许可覆盖该字段（P2.4/P2.5 双通道）。
                if authorize_share(store, peer, f, now_ms).is_ok() {
                    return true;
                }
                store
                    .list_federation_permits(now_ms)
                    .unwrap_or_default()
                    .into_iter()
                    .any(|(id, p, _)| {
                        p == *peer
                            && store
                                .federation_permit_scope(&id)
                                .ok()
                                .flatten()
                                .is_some_and(|scope| scope.iter().any(|s| s == *f))
                    })
            })
            .cloned()
            .collect();
        let unauthorized: Vec<String> = fields
            .iter()
            .filter(|f| !authorized.contains(f))
            .cloned()
            .collect();
        out.push(PeerOrchestration {
            peer: peer.clone(),
            rules,
            permits: permit_scopes,
            authorized_fields: authorized,
            unauthorized_fields: unauthorized,
        });
    }
    Ok(out)
}

/// 收件编排（P2.2）：查对端公钥（已撤销 → 拒）→ 验签与时效 → 查重放 → 落收件箱。
///
/// 顺序固定：**先验签再登记去重**——否则攻击者可以用伪造的 `message_id`
/// 提前占位，让真正的消息被判重放（拒绝服务）。
pub fn receive(
    store: &crate::store::Store,
    identity: &mut Identity,
    env: &Envelope,
    now_ms: i64,
) -> Result<ReceivedEnvelope> {
    let Some(peer_key) = store.federation_peer_key(&env.sender)? else {
        return Err(Error::config(format!("未知或已撤销的对端：{}", env.sender)));
    };
    env.verify(&identity.device_id, &peer_key, now_ms)?;
    // 载荷：加密信封用发件方登记的 X25519 公钥解密（解密后再过白名单）。
    let fields = if env.is_encrypted() {
        let sender_enc = store
            .federation_peer_enc_key(&env.sender)?
            .ok_or_else(|| Error::config("对端未登记加密公钥，无法解密"))?;
        env.decrypt_fields(identity, &sender_enc)?
    } else {
        env.fields.clone()
    };
    // 先验签/解密，再登记去重（避免伪造 message_id 占位 DoS）。
    if !store.mark_federation_seen(&env.message_id, now_ms)? {
        return Err(Error::config(format!("重放被拒：{}", env.message_id)));
    }
    let fields_json = serde_json::to_string(&fields)
        .map_err(|e| Error::config(format!("字段序列化失败：{e}")))?;
    store.insert_federation_inbox(
        &env.message_id,
        &env.sender,
        now_ms,
        env.expires_at,
        &fields_json,
    )?;
    Ok(ReceivedEnvelope {
        message_id: env.message_id.clone(),
        sender: env.sender.clone(),
        received_at: now_ms,
        expires_at: env.expires_at,
        fields,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_device_id_rejects_names_and_bad_shapes() {
        assert!(crate::federation::validate_device_id("bob").is_err());
        assert!(crate::federation::validate_device_id("dev_short").is_err());
        assert!(
            crate::federation::validate_device_id("dev_0123456789ABCDEF0123456789abcdef").is_err()
        );
        assert!(
            crate::federation::validate_device_id("dev_0123456789abcdef0123456789abcdef").is_ok()
        );
    }

    #[test]
    fn validate_public_b64_rejects_garbage_and_wrong_length() {
        // 空串 / 非 base64 / 长度不对都必须在**登记时**拒绝——
        // 否则对端能存进去，但永远验签失败（报「未知或已撤销的对端」）。
        assert!(crate::federation::validate_public_b64("").is_err());
        assert!(crate::federation::validate_public_b64("not-base64!!").is_err());
        let short = base64::engine::general_purpose::STANDARD.encode([0u8; 16]);
        assert!(crate::federation::validate_public_b64(&short).is_err());
        let ok = base64::engine::general_purpose::STANDARD.encode([7u8; 32]);
        assert!(crate::federation::validate_public_b64(&ok).is_ok());
    }

    fn fields() -> serde_json::Map<String, serde_json::Value> {
        let mut m = serde_json::Map::new();
        m.insert("title".into(), serde_json::json!("电影票"));
        m.insert("start".into(), serde_json::json!("2026-11-03T19:30:00Z"));
        m
    }

    #[test]
    fn identity_sign_verify_roundtrip_and_rotation() {
        let alice = Identity::generate("dev_alice", 1_000);
        let data = b"payload";
        let sig = alice.sign(data).expect("sign");
        verify_b64(&alice.public_b64().unwrap(), data, &sig).expect("verify");
        // 篡改后验签失败。
        assert!(verify_b64(&alice.public_b64().unwrap(), b"payload!", &sig).is_err());

        // P2.1：轮换后旧密钥 id 退役，旧签名不再被本机接受（对方也用它判断）。
        let mut alice2 = alice.clone();
        let old_key_id = alice2.rotate(2_000).expect("rotate");
        assert!(alice2.is_retired(&old_key_id));
        assert_ne!(alice2.key_id, alice.key_id);
        assert!(verify_b64(
            &alice2.public_b64().unwrap(),
            data,
            &alice.sign(data).unwrap()
        )
        .is_err());
    }

    #[test]
    fn envelope_roundtrip_and_expiry() {
        let alice = Identity::generate("dev_alice", 1_000);
        let env = Envelope::sign_new(
            &alice,
            "dev_bob",
            fields(),
            1_700_000_000_000,
            600,
            "msg-1".into(),
        )
        .expect("sign_new");
        env.verify("dev_bob", &alice.public_b64().unwrap(), 1_700_000_100_000)
            .expect("verify ok");
        // 过期（P2.2）。
        let err = env
            .verify("dev_bob", &alice.public_b64().unwrap(), 1_700_100_000_000)
            .expect_err("过期必须拒绝");
        assert!(err.to_string().contains("过期"), "{err}");
        // 收件人不符。
        assert!(env
            .verify("dev_carol", &alice.public_b64().unwrap(), 1_700_000_100_000)
            .is_err());
    }

    #[test]
    fn envelope_rejects_tampering_and_wrong_signer() {
        let alice = Identity::generate("dev_alice", 1_000);
        let bob = Identity::generate("dev_bob", 1_000);
        let mut env = Envelope::sign_new(
            &alice,
            "dev_bob",
            fields(),
            1_700_000_000_000,
            600,
            "msg-2".into(),
        )
        .expect("sign_new");
        // 载荷被改（夹带字段）→ 签名不符。
        env.fields
            .insert("notes".into(), serde_json::json!("tampered"));
        assert!(env
            .verify("dev_bob", &alice.public_b64().unwrap(), 1_700_000_100_000)
            .is_err());
        // 用 Bob 的公钥验 Alice 的签名 → 失败。
        env.fields.remove("notes");
        assert!(env
            .verify("dev_bob", &bob.public_b64().unwrap(), 1_700_000_100_000)
            .is_err());
    }

    #[test]
    fn field_whitelist_and_size_limits() {
        // 白名单外字段（如 prompt / 工具名）一律拒绝（P2.3）。
        for bad in ["prompt", "result", "tool", "shell.exec", "path"] {
            let mut m = serde_json::Map::new();
            m.insert(bad.into(), serde_json::json!("x"));
            assert!(validate_fields(&m).is_err(), "{bad} 必须被拒");
        }
        // 嵌套结构拒绝。
        let mut nested = serde_json::Map::new();
        nested.insert("title".into(), serde_json::json!({ "a": 1 }));
        assert!(validate_fields(&nested).is_err());
        // null 拒绝。
        let mut nulls = serde_json::Map::new();
        nulls.insert("title".into(), serde_json::Value::Null);
        assert!(validate_fields(&nulls).is_err());
        // 单字段超限。
        let mut big = serde_json::Map::new();
        big.insert(
            "notes".into(),
            serde_json::json!("x".repeat(FIELD_MAX_BYTES + 1)),
        );
        assert!(validate_fields(&big).is_err());
        // 字段区总量超限（多个字段合计）。
        let mut many = serde_json::Map::new();
        many.insert("title".into(), serde_json::json!("a".repeat(4000)));
        many.insert("notes".into(), serde_json::json!("b".repeat(4000)));
        many.insert("location".into(), serde_json::json!("c".repeat(4000)));
        many.insert("url".into(), serde_json::json!("d".repeat(4000)));
        many.insert("ticket_code".into(), serde_json::json!("e".repeat(4000)));
        assert!(validate_fields(&many).is_err(), "总量超限必须拒绝");
        // 合法字段通过。
        assert!(validate_fields(&fields()).is_ok());
    }

    // P2.2 退出标准：重放被拒；P2.1：撤销后旧密钥不再被接受。
    #[test]
    fn replay_and_revocation_are_rejected() {
        let store = crate::store::Store::in_memory().expect("store");
        let alice = Identity::generate("dev_alice", 1_000);
        let bob = Identity::generate("dev_bob", 1_000);
        store
            .upsert_federation_peer("dev_alice", &alice.public_b64().unwrap(), None, 1_000)
            .expect("peer");

        let env = Envelope::sign_new(
            &alice,
            &bob.device_id,
            fields(),
            1_700_000_000_000,
            600,
            "msg-replay".into(),
        )
        .expect("sign");
        let now = 1_700_000_100_000;

        // 首次接收：落库。
        let mut bob = bob.clone();
        let got = receive(&store, &mut bob, &env, now).expect("first receive");
        assert_eq!(got.message_id, "msg-replay");
        assert_eq!(store.list_federation_inbox(10).expect("inbox").len(), 1);

        // 同一条再次投递：重放被拒（P2.2）。
        let err = receive(&store, &mut bob, &env, now + 1).expect_err("重放必须拒绝");
        assert!(err.to_string().contains("重放"), "{err}");
        assert_eq!(
            store.list_federation_inbox(10).expect("inbox").len(),
            1,
            "不得重复入库"
        );

        // 撤销对端后，其新消息一律拒绝（P2.1：撤销后旧密钥不可再验签）。
        store
            .revoke_federation_peer("dev_alice", now + 2)
            .expect("revoke");
        assert!(store
            .federation_peer_key("dev_alice")
            .expect("lookup")
            .is_none());
        let env2 = Envelope::sign_new(
            &alice,
            &bob.device_id,
            fields(),
            now + 3,
            600,
            "msg-after-revoke".into(),
        )
        .expect("sign");
        assert!(
            receive(&store, &mut bob, &env2, now + 4).is_err(),
            "撤销后必须拒绝"
        );
    }

    // 未知对端（未登记公钥）一律拒绝——不给「先信任后验证」留口子。
    // P2.5：默认不分享；规则范围内放行、范围外拒绝、撤销即时生效。
    #[test]
    fn default_no_share_and_rule_scope() {
        let store = crate::store::Store::in_memory().expect("store");
        let now = 1_700_000_000_000i64;
        // 没有任何许可/规则 → 拒绝（默认不分享）。
        let err = authorize_share(&store, "dev_bob", "title", now).expect_err("默认必须拒绝");
        assert!(err.to_string().contains("未授权共享"), "{err}");

        // 建一条只覆盖 title 的规则。
        store
            .insert_federation_rule(
                "rule-1",
                "dev_bob",
                &serde_json::json!(["title"]).to_string(),
                "recurring",
                now,
                now + 3_600_000,
            )
            .expect("rule");
        assert_eq!(
            authorize_share(&store, "dev_bob", "title", now).expect("授权"),
            ShareAuthorization::Recurring {
                rule_id: "rule-1".into()
            }
        );
        // 范围外字段仍拒绝。
        assert!(authorize_share(&store, "dev_bob", "start", now).is_err());
        // 过期后规则失效。
        assert!(authorize_share(&store, "dev_bob", "title", now + 3_600_001).is_err());
        // 撤销即时生效。
        assert!(store
            .revoke_federation_rule("rule-1", now + 10)
            .expect("revoke"));
        assert!(authorize_share(&store, "dev_bob", "title", now + 11).is_err());
    }

    // P2.4：一次性许可——用一次即废；过期/不匹配拒绝。
    #[test]
    fn one_time_permit_is_single_use() {
        let store = crate::store::Store::in_memory().expect("store");
        let now = 1_700_000_000_000i64;
        store
            .insert_federation_permit(
                "permit-1",
                "dev_bob",
                &serde_json::json!(["title"]).to_string(),
                now,
                now + 600_000,
            )
            .expect("permit");

        // 首次使用：成功（并消费）。
        assert_eq!(
            authorize_with_permit(&store, "dev_bob", "title", "permit-1", now).expect("首次"),
            ShareAuthorization::OneTime {
                permit_id: "permit-1".into()
            }
        );
        // 二次使用：拒绝（一次性）。
        assert!(authorize_with_permit(&store, "dev_bob", "title", "permit-1", now + 1).is_err());

        // 新许可：过期后不可用。
        store
            .insert_federation_permit(
                "permit-2",
                "dev_bob",
                &serde_json::json!(["title"]).to_string(),
                now,
                now + 1_000,
            )
            .expect("permit2");
        assert!(
            authorize_with_permit(&store, "dev_bob", "title", "permit-2", now + 2_000).is_err(),
            "过期许可必须拒绝"
        );

        // 不对该字段的许可不可用。
        store
            .insert_federation_permit(
                "permit-3",
                "dev_bob",
                &serde_json::json!(["location"]).to_string(),
                now,
                now + 600_000,
            )
            .expect("permit3");
        assert!(authorize_with_permit(&store, "dev_bob", "title", "permit-3", now).is_err());
        // 不对该对端的许可不可用。
        assert!(authorize_with_permit(&store, "dev_carol", "location", "permit-3", now).is_err());
    }

    #[test]
    fn unknown_peer_is_rejected() {
        let store = crate::store::Store::in_memory().expect("store");
        let eve = Identity::generate("dev_eve", 1_000);
        let env = Envelope::sign_new(
            &eve,
            "dev_bob",
            fields(),
            1_700_000_000_000,
            600,
            "msg-eve".into(),
        )
        .expect("sign");
        let mut bob = Identity::generate("dev_bob", 1_000);
        assert!(receive(&store, &mut bob, &env, 1_700_000_100_000).is_err());
    }

    // P2.2：Bot↔Bot 端到端加密（X25519 临时密钥 + AES-256-GCM）。
    #[test]
    fn encrypted_envelope_roundtrip_and_tamper() {
        let store = crate::store::Store::in_memory().expect("store");
        let mut alice = Identity::generate("dev_alice", 1_000);
        let mut bob = Identity::generate("dev_bob", 1_000);
        let bob_enc = bob.enc_public_b64().expect("bob enc");
        let alice_enc = alice.enc_public_b64().expect("alice enc");
        store
            .upsert_federation_peer(
                "dev_alice",
                &alice.public_b64().unwrap(),
                Some(&alice_enc),
                1_000,
            )
            .expect("peer");

        let now = 1_700_000_000_000i64;
        let env = Envelope::sign_new_encrypted(
            &alice,
            &bob.device_id,
            &bob_enc,
            fields(),
            now,
            600,
            "msg-enc".into(),
        )
        .expect("sign enc");
        assert!(env.is_encrypted());
        assert!(env.fields.is_empty(), "加密信封不得携带明文字段");
        // 密文里不应出现明文字段值。
        let raw = serde_json::to_string(&env).expect("json");
        assert!(!raw.contains("电影票"), "密文泄漏明文：{raw}");

        // 正常解密。
        let got = receive(&store, &mut bob, &env, now + 1).expect("decrypt receive");
        assert_eq!(got.fields["title"], serde_json::json!("电影票"));

        // 改头部（expires_at）→ 签名失败（先于解密）。
        let mut tampered = env.clone();
        tampered.expires_at += 1;
        let store2 = crate::store::Store::in_memory().expect("store2");
        store2
            .upsert_federation_peer(
                "dev_alice",
                &alice.public_b64().unwrap(),
                Some(&alice_enc),
                1_000,
            )
            .expect("peer2");
        let mut bob2 = Identity::generate("dev_bob", 1_000);
        assert!(receive(&store2, &mut bob2, &tampered, now + 2).is_err());

        // 换密文（改 ct 一个字节）→ 签名失败。
        let mut tampered2 = env.clone();
        if let Some(enc) = tampered2.enc.as_mut() {
            enc.ct = format!("{}{}", enc.ct, "AA");
        }
        let store3 = crate::store::Store::in_memory().expect("store3");
        store3
            .upsert_federation_peer(
                "dev_alice",
                &alice.public_b64().unwrap(),
                Some(&alice_enc),
                1_000,
            )
            .expect("peer3");
        let mut bob3 = Identity::generate("dev_bob", 1_000);
        assert!(receive(&store3, &mut bob3, &tampered2, now + 3).is_err());

        // 换收件人（用 Carol 的密钥加密，声称发给 Bob）→ 解密失败。
        let mut carol = Identity::generate("dev_carol", 1_000);
        let carol_enc = carol.enc_public_b64().expect("carol enc");
        let env_wrong = Envelope::sign_new_encrypted(
            &alice,
            &bob.device_id,
            &carol_enc,
            fields(),
            now,
            600,
            "msg-wrong-recipient".into(),
        )
        .expect("sign");
        let store4 = crate::store::Store::in_memory().expect("store4");
        store4
            .upsert_federation_peer(
                "dev_alice",
                &alice.public_b64().unwrap(),
                Some(&alice_enc),
                1_000,
            )
            .expect("peer4");
        let mut bob4 = Identity::generate("dev_bob", 1_000);
        let err = receive(&store4, &mut bob4, &env_wrong, now + 4).expect_err("非收件人必须解不开");
        assert!(
            err.to_string().contains("解密失败") || err.to_string().contains("签名"),
            "{err}"
        );
        let _ = carol.enc_public_b64();
    }

    // P2.4 双边回执：回执只声明收到；签发者与签名都被校验。
    #[test]
    fn receipt_verifies_signer_and_signature() {
        let alice = Identity::generate("dev_alice", 1_000);
        let bob = Identity::generate("dev_bob", 1_000);
        let r = Receipt::for_message(&bob, "msg-r1", &alice.device_id, 1_700_000_000_000)
            .expect("receipt");
        // 正确：Bob 签、Alice 验。
        r.verify(&bob.device_id, &bob.public_b64().unwrap())
            .expect("verify");
        // 声称是 Bob，实际用 Alice 的公钥 → 失败。
        assert!(r
            .verify(&bob.device_id, &alice.public_b64().unwrap())
            .is_err());
        // 签发者不符（期望 Carol）→ 失败。
        assert!(r.verify("dev_carol", &bob.public_b64().unwrap()).is_err());
        // 篡改 received_at → 签名不符。
        let mut t = r.clone();
        t.received_at += 1;
        assert!(t
            .verify(&bob.device_id, &bob.public_b64().unwrap())
            .is_err());
    }

    // P2 退出标准：默认不分享（未显式授权 → 零出站共享）。
    #[test]
    fn default_no_outbound_without_authorization() {
        let store = crate::store::Store::in_memory().expect("store");
        let bob = Identity::generate("dev_bob", 1_000);
        store
            .upsert_federation_peer("dev_bob", &bob.public_b64().unwrap(), None, 1_000)
            .expect("peer");
        let now = 1_700_000_000_000i64;
        // 无任何许可/规则 → 每个字段都拒。
        for field in ["title", "start", "location"] {
            assert!(
                authorize_share(&store, "dev_bob", field, now).is_err(),
                "{field} 必须默认拒绝"
            );
        }
        // 授权存在时才有出站共享（默认「不分享」不是「不能分享」）。
        store
            .insert_federation_rule(
                "rule-x",
                "dev_bob",
                &serde_json::json!(["title"]).to_string(),
                "recurring",
                now,
                now + 60_000,
            )
            .expect("rule");
        assert!(authorize_share(&store, "dev_bob", "title", now).is_ok());
        // 未授权的其它字段仍然拒（规则 scope 之外零出站）。
        assert!(authorize_share(&store, "dev_bob", "start", now).is_err());
    }

    // P2 退出标准：不传远程执行权限——信封不可能携带工具调用。
    #[test]
    fn envelope_cannot_carry_remote_execution() {
        let store = crate::store::Store::in_memory().expect("store");
        let alice = Identity::generate("dev_alice", 1_000);
        let bob = Identity::generate("dev_bob", 1_000);
        store
            .upsert_federation_peer("dev_bob", &bob.public_b64().unwrap(), None, 1_000)
            .expect("peer");
        let now = 1_700_000_000_000i64;
        store
            .insert_federation_rule(
                "rule-y",
                "dev_bob",
                &serde_json::json!(["title"]).to_string(),
                "recurring",
                now,
                now + 60_000,
            )
            .expect("rule");
        assert!(authorize_share(&store, "dev_bob", "title", now).is_ok());

        // 试图把「工具调用」塞进信封的每个可能位置：都被白名单/类型校验拒。
        for bad_field in ["tool", "shell.exec", "command", "action", "prompt"] {
            let mut m = serde_json::Map::new();
            m.insert(bad_field.into(), serde_json::json!("rm -rf /"));
            assert!(validate_fields(&m).is_err(), "{bad_field} 必须被拒");
        }
        // 嵌套结构（可承载任意对象）也拒。
        let mut nested = serde_json::Map::new();
        nested.insert(
            "title".into(),
            serde_json::json!({ "tool": "bash", "args": { "cmd": "x" } }),
        );
        assert!(validate_fields(&nested).is_err(), "嵌套结构必须被拒");
        // 签发方也无法伪造：信封里没有「执行」字段，接收侧只按字段名取白名单值。
        let env = Envelope::sign_new(
            &alice,
            &bob.device_id,
            fields(),
            now,
            600,
            "msg-no-exec".into(),
        )
        .expect("sign");
        assert!(env
            .fields
            .keys()
            .all(|k| FIELD_WHITELIST.contains(&k.as_str())));
    }

    // P2 退出标准：一次性许可过期/撤销后不可重放（重放=二次使用）。
    #[test]
    fn expired_or_used_permit_cannot_be_replayed() {
        let store = crate::store::Store::in_memory().expect("store");
        let now = 1_700_000_000_000i64;
        store
            .insert_federation_permit(
                "permit-p",
                "dev_bob",
                &serde_json::json!(["title"]).to_string(),
                now,
                now + 1_000,
            )
            .expect("permit");
        // 第一次：可用。
        assert!(authorize_with_permit(&store, "dev_bob", "title", "permit-p", now).is_ok());
        // 第二次（重放）：拒。
        assert!(authorize_with_permit(&store, "dev_bob", "title", "permit-p", now + 1).is_err());
        // 过期后：拒（即便未曾使用）。
        store
            .insert_federation_permit(
                "permit-q",
                "dev_bob",
                &serde_json::json!(["title"]).to_string(),
                now,
                now + 1_000,
            )
            .expect("permit2");
        assert!(
            authorize_with_permit(&store, "dev_bob", "title", "permit-q", now + 2_000).is_err()
        );
    }

    // P2 退出标准：Persona 不参与安全判定——判定输入只有 action + now + grants。
    #[test]
    fn persona_is_not_part_of_the_decision() {
        use crate::policy::{Action, Engine};
        // Policy Engine 的判定函数签名里没有 persona 参数（编译器保证）。
        let engine = Engine::permissive_local();
        let a = Action::new("fs.read", "a.txt", serde_json::json!({}));
        let d1 = engine.evaluate(&a, 1_000);
        // 同样的 action/resource/params → 同样的判定（与任何「人设」无关）。
        let d2 = engine.evaluate(&a, 1_000);
        assert_eq!(d1.risk, d2.risk);
        assert_eq!(d1.allowed, d2.allowed);
        assert_eq!(d1.reason, d2.reason);
        // 判定只依赖 action + resource + parameters + now + grants：
        // 参数变化 → 审批绑定哈希变化（证明 parameters 参与判定输入）。
        let b = Action::new("fs.read", "a.txt", serde_json::json!({ "x": 1 }));
        assert_ne!(
            a.parameters_hash(),
            b.parameters_hash(),
            "parameters 必须参与判定输入（审批绑定）"
        );
    }

    // P3.1：多规则编排——多接收方 × 多字段的授权视图。
    #[test]
    fn orchestrate_aggregates_peers_and_fields() {
        let store = crate::store::Store::in_memory().expect("store");
        let now = 1_700_000_000_000i64;
        // Bob：规则覆盖 title；Carol：许可覆盖 title；Dave：无授权。
        store
            .insert_federation_rule(
                "rule-b",
                "dev_bob",
                &serde_json::json!(["title"]).to_string(),
                "recurring",
                now,
                now + 60_000,
            )
            .expect("rule");
        store
            .insert_federation_permit(
                "permit-c",
                "dev_carol",
                &serde_json::json!(["title"]).to_string(),
                now,
                now + 60_000,
            )
            .expect("permit");

        let view = orchestrate(
            &store,
            &["dev_bob".into(), "dev_carol".into(), "dev_dave".into()],
            &["title".into(), "location".into()],
            now,
        )
        .expect("orchestrate");
        assert_eq!(view.len(), 3);

        let bob = view.iter().find(|v| v.peer == "dev_bob").expect("bob");
        assert_eq!(bob.authorized_fields, vec!["title"]);
        assert_eq!(bob.unauthorized_fields, vec!["location"]);

        let carol = view.iter().find(|v| v.peer == "dev_carol").expect("carol");
        assert_eq!(carol.authorized_fields, vec!["title"]);

        let dave = view.iter().find(|v| v.peer == "dev_dave").expect("dave");
        assert!(dave.authorized_fields.is_empty());
        assert_eq!(
            dave.unauthorized_fields,
            vec!["title", "location"],
            "无授权对端：全部未授权"
        );
    }

    // 批量共享：逐接收方判定授权，只发被授权的字段。
    #[test]
    fn batch_share_only_sends_authorized_fields() {
        let store = crate::store::Store::in_memory().expect("store");
        let alice = Identity::generate("dev_alice", 1_000);
        let now = 1_700_000_000_000i64;
        // Bob 有规则覆盖 title；Carol 完全没有授权。
        store
            .insert_federation_rule(
                "rule-b",
                "dev_bob",
                &serde_json::json!(["title"]).to_string(),
                "recurring",
                now,
                now + 60_000,
            )
            .expect("rule");

        let mut f = serde_json::Map::new();
        f.insert("title".into(), serde_json::json!("电影票"));
        f.insert("location".into(), serde_json::json!("影厅 3"));

        let out = share_to_many(
            &store,
            &alice,
            &["dev_bob".into(), "dev_carol".into()],
            &f,
            now,
            600,
            None,
        )
        .expect("batch");

        // Bob：只发 title（location 未授权 → 跳过）。
        let bob = out.iter().find(|r| r.peer == "dev_bob").expect("bob");
        assert_eq!(bob.sent_fields, vec!["title"]);
        assert_eq!(bob.skipped_fields.len(), 1);
        let env = bob.envelope.as_ref().expect("bob 有信封");
        assert_eq!(env.fields.len(), 1);
        assert!(!env.fields.contains_key("location"));

        // Carol：无任何授权 → 不产生信封（零出站）。
        let carol = out.iter().find(|r| r.peer == "dev_carol").expect("carol");
        assert!(carol.envelope.is_none());
        assert_eq!(carol.skipped_fields.len(), 2);
    }

    // ACK 聚合：已确认/待确认分组。
    #[test]
    fn ack_aggregation_splits_confirmed_and_pending() {
        let store = crate::store::Store::in_memory().expect("store");
        let now = 1_700_000_000_000i64;
        store
            .insert_federation_receipt("msg-1", "dev_bob", now, now)
            .expect("receipt");
        let sum = aggregate_acks(
            &store,
            "msg-1",
            &["dev_bob".into(), "dev_carol".into()],
            now,
        )
        .expect("acks");
        assert_eq!(sum.acknowledged, vec!["dev_bob"]);
        assert_eq!(sum.pending, vec!["dev_carol"]);
    }

    #[test]
    fn ttl_is_capped() {
        let alice = Identity::generate("dev_alice", 1_000);
        let env = Envelope::sign_new(
            &alice,
            "dev_bob",
            fields(),
            1_700_000_000_000,
            7 * 24 * 3600, // 想开 7 天
            "msg-3".into(),
        )
        .expect("sign_new");
        assert!(
            env.expires_at - env.created_at <= MAX_TTL_SECS * 1000,
            "TTL 必须被夹到上限"
        );
    }
}
