//! Secure, one-time device pairing over the account control plane and Relay.

use base64::Engine as _;
use serde::Serialize;

use crate::account::{self, AccountSession};
use crate::error::{Error, Result};
use crate::runtime::Runtime;

#[derive(Debug, Clone, Serialize)]
pub struct PairingInvite {
    pub pairing_url: String,
    pub expires_at: i64,
}

#[derive(Serialize)]
struct PairingPayload<'a> {
    version: u8,
    device_id: &'a str,
    device_secret: &'a str,
    device_name: &'a str,
    e2e_root: &'a str,
    relay_base: &'a str,
    relay_agent_id: &'a str,
}

/// Create an account-owned device and return a five-minute encrypted invitation link.
/// The control plane receives only ciphertext; the link key stays in its fragment.
pub async fn create(runtime: &Runtime, name: &str) -> Result<PairingInvite> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 80 {
        return Err(Error::config("设备名长度必须为 1–80 字符"));
    }
    let session = account::refresh(Some(&runtime.config))
        .await?
        .ok_or_else(|| Error::config("请先在 Pally 中登录账户，再创建设备配对"))?;
    let relay_base = runtime.config.relay_base().ok_or_else(|| {
        Error::config("尚未配置 Relay；先用 pally serve --relay <wss://…> 启动本机 CLI")
    })?;
    let relay_base = relay_http_base(&relay_base)?;
    let relay_agent_id = crate::relay_agent::agent_device_id(&runtime.config)?;

    let registration = account::control_plane_post(
        &session,
        "/v1/device/register",
        &serde_json::json!({ "name": name }),
    )
    .await?;
    let device_id = registration["device_id"]
        .as_str()
        .ok_or_else(|| Error::config("账户服务注册响应缺少 device_id"))?
        .to_string();
    let device_secret = registration["device_secret"]
        .as_str()
        .ok_or_else(|| Error::config("账户服务注册响应缺少 device_secret"))?
        .to_string();
    let registered_name = registration["name"].as_str().unwrap_or(name).to_string();

    if let Err(error) =
        runtime.register_device_with_credentials(&device_id, &registered_name, &device_secret)
    {
        let _ = revoke_remote(&session, &device_id).await;
        return Err(error);
    }

    let invite_id = uuid::Uuid::new_v4().simple().to_string();
    let key = pairing_key();
    let e2e_root = runtime.e2e_root_for_device(&device_id);
    let payload = PairingPayload {
        version: 1,
        device_id: &device_id,
        device_secret: &device_secret,
        device_name: &registered_name,
        e2e_root: &e2e_root,
        relay_base: &relay_base,
        relay_agent_id: &relay_agent_id,
    };
    let sealed = match serde_json::to_vec(&payload)
        .map_err(Error::from)
        .and_then(|plain| crate::e2e::seal(&key, &invite_id, &plain))
    {
        Ok(sealed) => sealed,
        Err(error) => {
            rollback(runtime, &session, &device_id).await;
            return Err(error);
        }
    };
    let ciphertext = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(sealed);
    let created = account::control_plane_post(
        &session,
        "/v1/device/pairing",
        &serde_json::json!({
            "id": invite_id,
            "device_id": device_id,
            "ciphertext": ciphertext,
        }),
    )
    .await;
    let created = match created {
        Ok(value) => value,
        Err(error) => {
            rollback(runtime, &session, &device_id).await;
            return Err(error);
        }
    };
    let Some(expires_at) = created["expires_at"].as_i64() else {
        rollback(runtime, &session, &device_id).await;
        return Err(Error::config("账户服务配对响应缺少有效 expires_at"));
    };

    let server_base =
        base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(session.base.as_bytes());
    let key = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(key);
    Ok(PairingInvite {
        pairing_url: format!("pally://pair/{server_base}/{invite_id}#{key}"),
        expires_at,
    })
}

async fn revoke_remote(session: &AccountSession, device_id: &str) -> Result<()> {
    account::control_plane_post(
        session,
        "/v1/device/revoke",
        &serde_json::json!({ "device_id": device_id }),
    )
    .await?;
    Ok(())
}

async fn rollback(runtime: &Runtime, session: &AccountSession, device_id: &str) {
    if let Err(error) = runtime.revoke_device(device_id) {
        tracing::warn!(target: "pally::device", device_id, "配对失败后本地设备撤销失败：{error}");
    }
    if let Err(error) = revoke_remote(session, device_id).await {
        tracing::warn!(target: "pally::device", device_id, "配对失败后云端设备撤销失败：{error}");
    }
}

fn pairing_key() -> [u8; 32] {
    let key = crate::device::new_instance_key();
    let bytes = hex::decode(key).expect("由本机 UUID 生成的配对密钥应为合法 hex");
    let mut out = [0u8; 32];
    out.copy_from_slice(&bytes);
    out
}

fn relay_http_base(raw: &str) -> Result<String> {
    let base = if let Some(rest) = raw.strip_prefix("wss://") {
        format!("https://{rest}")
    } else if let Some(rest) = raw.strip_prefix("ws://") {
        format!("http://{rest}")
    } else {
        return Err(Error::config("Relay 地址只接受 ws:// 或 wss://"));
    };
    let parsed = reqwest::Url::parse(&base).map_err(|_| Error::config("Relay 地址不是合法 URL"))?;
    if parsed.host_str().is_none()
        || parsed.path() != "/"
        || parsed.query().is_some()
        || parsed.fragment().is_some()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return Err(Error::config("Relay 地址必须是无路径、无凭据的 ws(s) 基址"));
    }
    Ok(base.trim_end_matches('/').to_string())
}

#[cfg(test)]
mod tests {
    use super::relay_http_base;

    #[test]
    fn relay_base_is_converted_and_restricted() {
        assert_eq!(
            relay_http_base("wss://relay.example").unwrap(),
            "https://relay.example"
        );
        assert_eq!(
            relay_http_base("ws://localhost:8787").unwrap(),
            "http://localhost:8787"
        );
        assert!(relay_http_base("wss://user:pass@relay.example").is_err());
        assert!(relay_http_base("wss://relay.example/path").is_err());
        assert!(relay_http_base("https://relay.example").is_err());
    }
}
