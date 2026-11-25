//! 云端回退的帧加密（与 `apps/cli/src/e2e.rs` 同口径）。
//!
//! Relay 只见密文：请求体、短期票据与响应体都用 `ipc.json` 的 `relay.e2e_root`
//! 派生出的密钥加解密（`pally serve` 写入，与 `/v1/auth/ticket` 响应里的
//! `e2e_root` 同源）。线格式：
//!
//! - 请求：`x-pally-enc: a256gcm-frames`、`x-pally-token-enc`（AAD
//!   `pally-auth-v1:<path>`）与加密 body（AAD = path）。
//! - 响应：每块密文前 4 字节大端长度，块内 `nonce(12) || ciphertext+tag`，
//!   AAD = path。单帧（普通 JSON）与多帧（SSE / 大响应）同一读取器。
//!
//! 没有 `e2e_root` 就不走 Relay 回退：宁可报错，也不把 owner token 与正文
//! 明文交给 Relay（见 `ipc.rs::relay_key`）。

use std::io::Read;

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};

/// 帧加密标记（与 CLI `relay_agent` 的 `a256gcm-frames` 分支对应）。
pub const ENC: &str = "a256gcm-frames";

/// 单帧上限：超过它直接当协议错误（避免畸形长度把内存吃光）。
const MAX_FRAME: usize = 64 * 1024 * 1024;

/// `e2e_root`（32 字节 hex）→ AES 密钥。
pub fn key_from_hex(value: &str) -> Result<[u8; 32], String> {
    let bytes = hex::decode(value.trim()).map_err(|_| "e2e_root 不是合法 hex".to_string())?;
    if bytes.len() != 32 {
        return Err("e2e_root 长度非法（应为 32 字节）".into());
    }
    let mut key = [0u8; 32];
    key.copy_from_slice(&bytes);
    Ok(key)
}

/// 票据的 AAD 与 CLI 一致：`pally-auth-v1:<path>`。
pub fn token_aad(path: &str) -> String {
    format!("pally-auth-v1:{path}")
}

/// 加密 body（`nonce || ciphertext+tag`）。
pub fn seal(key: &[u8; 32], aad: &str, plaintext: &[u8]) -> Result<Vec<u8>, String> {
    let mut nonce_bytes = [0u8; 12];
    getrandom::getrandom(&mut nonce_bytes).map_err(|e| format!("生成 nonce 失败：{e}"))?;
    let cipher = Aes256Gcm::new(key.into());
    let ct = cipher
        .encrypt(
            Nonce::from_slice(&nonce_bytes),
            Payload {
                msg: plaintext,
                aad: aad.as_bytes(),
            },
        )
        .map_err(|_| "帧加密失败".to_string())?;
    let mut out = Vec::with_capacity(12 + ct.len());
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ct);
    Ok(out)
}

/// 解一段密文。`body` 为 `nonce || ciphertext+tag`。
pub fn open(key: &[u8; 32], aad: &str, body: &[u8]) -> Result<Vec<u8>, String> {
    if body.len() < 12 + 16 {
        return Err("密文过短".into());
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
        .map_err(|_| "帧解密失败（密钥不匹配或密文损坏）".to_string())
}

/// 加密请求体（AAD = path）。
pub fn seal_body(key: &[u8; 32], path: &str, plaintext: &[u8]) -> Result<Vec<u8>, String> {
    seal(key, path, plaintext)
}

/// 加密短期票据（base64，AAD = `pally-auth-v1:<path>`）。
pub fn seal_token(key: &[u8; 32], path: &str, token: &str) -> Result<String, String> {
    use base64::Engine;
    let sealed = seal(key, &token_aad(path), token.as_bytes())?;
    Ok(base64::engine::general_purpose::STANDARD.encode(sealed))
}

/// 把分帧密文流解密成明文流（SSE 也走这里逐行读）。
pub struct FrameReader<R: Read> {
    inner: R,
    key: [u8; 32],
    aad: String,
    pending: Vec<u8>,
    offset: usize,
}

impl<R: Read> FrameReader<R> {
    pub fn new(inner: R, key: [u8; 32], aad: impl Into<String>) -> Self {
        Self {
            inner,
            key,
            aad: aad.into(),
            pending: Vec::new(),
            offset: 0,
        }
    }
}

impl<R: Read> Read for FrameReader<R> {
    fn read(&mut self, out: &mut [u8]) -> std::io::Result<usize> {
        while self.offset == self.pending.len() {
            let mut len = [0u8; 4];
            let mut filled = 0;
            while filled < len.len() {
                match self.inner.read(&mut len[filled..]) {
                    Ok(0) if filled == 0 => return Ok(0),
                    Ok(0) => {
                        return Err(std::io::Error::new(
                            std::io::ErrorKind::UnexpectedEof,
                            "密文帧被截断",
                        ))
                    }
                    Ok(n) => filled += n,
                    Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
                    Err(e) => return Err(e),
                }
            }
            let n = u32::from_be_bytes(len) as usize;
            if !(12 + 16..=MAX_FRAME).contains(&n) {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::InvalidData,
                    format!("密文帧长度非法：{n}"),
                ));
            }
            let mut frame = vec![0u8; n];
            self.inner.read_exact(&mut frame)?;
            self.pending = open(&self.key, &self.aad, &frame)
                .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
            self.offset = 0;
        }
        let n = (self.pending.len() - self.offset).min(out.len());
        out[..n].copy_from_slice(&self.pending[self.offset..self.offset + n]);
        self.offset += n;
        Ok(n)
    }
}

/// 读完整个分帧响应（普通 JSON 请求用）。AAD = path。
pub fn read_all<R: Read>(reader: R, key: &[u8; 32], path: &str) -> Result<Vec<u8>, String> {
    let mut plain = Vec::new();
    FrameReader::new(reader, *key, path)
        .read_to_end(&mut plain)
        .map_err(|e| e.to_string())?;
    Ok(plain)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frames_roundtrip_with_path_aad() {
        let key = [9u8; 32];
        let first = seal_body(&key, "/v1/x", b"hello").expect("seal");
        let second = seal_body(&key, "/v1/x", b" world").expect("seal");
        let mut wire = Vec::new();
        for frame in [first, second] {
            wire.extend_from_slice(&(frame.len() as u32).to_be_bytes());
            wire.extend_from_slice(&frame);
        }
        let plain = read_all(&wire[..], &key, "/v1/x").expect("read");
        assert_eq!(plain, b"hello world");
        // AAD 绑定 path：换路径即解不开。
        assert!(read_all(&wire[..], &key, "/v1/y").is_err());
    }

    #[test]
    fn token_is_sealed_and_path_bound() {
        let key = [3u8; 32];
        let token = seal_token(&key, "/v1/x", "owner-token").expect("seal");
        use base64::Engine;
        let raw = base64::engine::general_purpose::STANDARD
            .decode(token)
            .expect("base64");
        let plain = open(&key, &token_aad("/v1/x"), &raw).expect("open");
        assert_eq!(plain, b"owner-token");
        assert!(open(&key, &token_aad("/v1/y"), &raw).is_err());
    }

    #[test]
    fn key_from_hex_rejects_bad_input() {
        assert!(key_from_hex("nothex").is_err());
        assert!(key_from_hex(&"ab".repeat(31)).is_err());
        assert!(key_from_hex(&"ab".repeat(32)).is_ok());
    }
}
