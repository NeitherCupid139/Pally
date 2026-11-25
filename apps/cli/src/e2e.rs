//! 帧体端到端加密（P1.2，PRD §6.2「中继只见密文」）。
//!
//! 威胁模型与边界（诚实声明，ADR-0013 修订时同步）：
//! - 保护对象：Relay（TunnelDO）与链路窃听者——它们只见 `b` 字段密文。
//! - 密钥根：`e2e_root = HKDF-SHA256(ikm=instance_key, salt=device_id,
//!   info="pally-e2e-v1")`。agent（持实例密钥）与客户端（换票响应 TLS 内
//!   获得根）各自持有，**Relay 不知道**。
//! - 不做前向保密（无临时密钥交换）——根随票据生命周期轮换；P2.2 的
//!   Federation 信封才需要完整 ECDH。单用户自托管场景下这是够用且最薄
//!   的一层，ponytail：不为单人隧道造信号协议。
//!
//! 线格式（帧内 `b` 字段）：`nonce(12) || ciphertext+tag(16)`，
//! AES-256-GCM，AAD = 帧的 `id`（防跨请求重排）。帧标记 `enc: "a256gcm"`；
//! 无标记 = 明文（owner 本机路径不经 Relay，仍允许明文）。

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};

use crate::error::{Error, Result};

/// 帧体加密。`aad` 绑定帧 id。输出 `nonce || ct`。
pub fn seal(key: &[u8; 32], aad: &str, plaintext: &[u8]) -> Result<Vec<u8>> {
    let cipher = Aes256Gcm::new(key.into());
    let mut nonce_bytes = [0u8; 12];
    rand_fill(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ct = cipher
        .encrypt(
            nonce,
            Payload {
                msg: plaintext,
                aad: aad.as_bytes(),
            },
        )
        .map_err(|_| Error::config("帧加密失败"))?;
    let mut out = Vec::with_capacity(12 + ct.len());
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ct);
    Ok(out)
}

/// 帧体解密。`enc == "a256gcm"` 时 `body` 为 `nonce || ct`。
pub fn open(key: &[u8; 32], aad: &str, body: &[u8]) -> Result<Vec<u8>> {
    if body.len() < 12 + 16 {
        return Err(Error::config("密文过短"));
    }
    let cipher = Aes256Gcm::new(key.into());
    let (nonce_bytes, ct) = body.split_at(12);
    cipher
        .decrypt(
            Nonce::from_slice(nonce_bytes),
            Payload {
                msg: ct,
                aad: aad.as_bytes(),
            },
        )
        .map_err(|_| Error::config("帧解密失败（密钥不匹配或密文损坏）"))
}

/// 帧加密密钥：与 e2e_root 同一派生（runtime::e2e_root_for_device 的字节形式）。
pub fn frame_key(e2e_root_hex: &str) -> Result<[u8; 32]> {
    let mut key = [0u8; 32];
    let bytes = hex::decode(e2e_root_hex).map_err(|_| Error::config("e2e_root 不是合法 hex"))?;
    if bytes.len() != 32 {
        return Err(Error::config("e2e_root 长度非法"));
    }
    key.copy_from_slice(&bytes);
    Ok(key)
}

fn rand_fill(buf: &mut [u8]) {
    // uuid v4 的随机性足够当 nonce 源（122 bit 随机，取 96 bit 无碰撞重复风险量级）。
    let u = uuid::Uuid::new_v4();
    let bytes = u.as_bytes();
    let n = buf.len().min(bytes.len());
    buf[..n].copy_from_slice(&bytes[..n]);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_and_aad_binding() {
        let key = [7u8; 32];
        let ct = seal(&key, "h1", b"hello").expect("seal");
        assert_ne!(ct, b"hello");
        assert_eq!(ct.len(), 12 + 5 + 16);
        let pt = open(&key, "h1", &ct).expect("open");
        assert_eq!(pt, b"hello");

        // AAD 不匹配 → 拒（跨请求重排防护）。
        assert!(open(&key, "h2", &ct).is_err());
        // 错钥 → 拒。
        let key2 = [8u8; 32];
        assert!(open(&key2, "h1", &ct).is_err());
        // 篡改 → 拒。
        let mut tampered = ct.clone();
        tampered[15] ^= 0xff;
        assert!(open(&key, "h1", &tampered).is_err());
    }

    #[test]
    fn frame_key_rejects_bad_hex() {
        assert!(frame_key("nothex").is_err());
        assert!(frame_key(&"ab".repeat(31)).is_err());
        assert!(frame_key(&"ab".repeat(32)).is_ok());
    }
}
