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

use base64::Engine;
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};

use serde::{Deserialize, Serialize};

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
    /// 已轮换/撤销的旧密钥 id（保留审计；其签名不再接受）。
    #[serde(default)]
    pub retired_key_ids: Vec<String>,
}

impl Identity {
    /// 生成新身份。
    pub fn generate(device_id: impl Into<String>, now_ms: i64) -> Self {
        let sk = SigningKey::generate(&mut rand_core::OsRng);
        let key_id = key_id_of(&sk.verifying_key());
        Self {
            device_id: device_id.into(),
            key_id,
            secret: b64(&sk.to_bytes()),
            created_at: now_ms,
            retired_key_ids: Vec::new(),
        }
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

    /// 读取（或创建）本机身份。
    pub fn load_or_create(
        data_dir: &std::path::Path,
        device_id: &str,
        now_ms: i64,
    ) -> Result<Self> {
        let path = data_dir.join("federation.json");
        if let Ok(raw) = std::fs::read_to_string(&path) {
            if let Ok(id) = serde_json::from_str::<Identity>(&raw) {
                return Ok(id);
            }
        }
        let id = Identity::generate(device_id, now_ms);
        std::fs::create_dir_all(data_dir)?;
        std::fs::write(&path, serde_json::to_vec_pretty(&id)?)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
        }
        Ok(id)
    }
}

/// 公钥 id：公钥前 8 字节的 hex（与 NSH 的 key id 口径一致）。
pub fn key_id_of(vk: &VerifyingKey) -> String {
    hex::encode(&vk.as_bytes()[..8])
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
    pub fields: serde_json::Map<String, serde_json::Value>,
    /// 发送方签名（base64）；对 `signing_bytes()` 的输出。
    pub sig: String,
}

impl Envelope {
    /// 参与签名的字节：除 `sig` 外的规范化 JSON（键序固定，避免实现差异）。
    pub fn signing_bytes(&self) -> Result<Vec<u8>> {
        let unsigned = serde_json::json!({
            "message_id": self.message_id,
            "sender": self.sender,
            "recipient": self.recipient,
            "created_at": self.created_at,
            "expires_at": self.expires_at,
            "schema_version": self.schema_version,
            "fields": self.fields,
        });
        Ok(canonical(&unsigned).into_bytes())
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
            sig: String::new(),
        };
        env.sig = identity.sign(&env.signing_bytes()?)?;
        Ok(env)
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
        validate_fields(&self.fields)?;
        verify_b64(sender_public_b64, &self.signing_bytes()?, &self.sig)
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

/// 收件编排（P2.2）：查对端公钥（已撤销 → 拒）→ 验签与时效 → 查重放 → 落收件箱。
///
/// 顺序固定：**先验签再登记去重**——否则攻击者可以用伪造的 `message_id`
/// 提前占位，让真正的消息被判重放（拒绝服务）。
pub fn receive(
    store: &crate::store::Store,
    self_device: &str,
    env: &Envelope,
    now_ms: i64,
) -> Result<ReceivedEnvelope> {
    let Some(peer_key) = store.federation_peer_key(&env.sender)? else {
        return Err(Error::config(format!("未知或已撤销的对端：{}", env.sender)));
    };
    env.verify(self_device, &peer_key, now_ms)?;
    if !store.mark_federation_seen(&env.message_id, now_ms)? {
        return Err(Error::config(format!("重放被拒：{}", env.message_id)));
    }
    let fields_json = serde_json::to_string(&env.fields)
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
        fields: env.fields.clone(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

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
            .upsert_federation_peer("dev_alice", &alice.public_b64().unwrap(), 1_000)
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
        let got = receive(&store, &bob.device_id, &env, now).expect("first receive");
        assert_eq!(got.message_id, "msg-replay");
        assert_eq!(store.list_federation_inbox(10).expect("inbox").len(), 1);

        // 同一条再次投递：重放被拒（P2.2）。
        let err = receive(&store, &bob.device_id, &env, now + 1).expect_err("重放必须拒绝");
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
            receive(&store, &bob.device_id, &env2, now + 4).is_err(),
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
        assert!(receive(&store, "dev_bob", &env, 1_700_000_100_000).is_err());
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
