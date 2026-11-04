//! 账户与登录（Better Auth，服务端见 `apps/server/src/auth.ts`）。
//!
//! 只做**身份**：谁登录了、会话 token 与用户资料。订阅档位 / 配额不在这一层，
//! 那属于私有插件（ADR-0014）。登录用 RFC 8628 设备授权码：
//!
//! 1. `POST /api/auth/device/code` 拿 `device_code` + `user_code`；
//! 2. 用户在浏览器里登录并批准（`/device`）；
//! 3. `POST /api/auth/device/token` 轮询到短期会话 token；
//! 4. token 只进 OS Keychain（[`crate::secret`]），不落配置文件、不进日志。
//!
//! CLI 是 public client：不需要、也不保存 client secret。

use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::config::Config;
use crate::error::{Error, Result};
use crate::secret::{SecretKind, Store};

/// Better Auth 的 device grant 类型（RFC 8628）。
const DEVICE_GRANT: &str = "urn:ietf:params:oauth:grant-type:device_code";
/// CLI 的 public client id（与 `apps/server/src/auth.ts` 的 `CLI_CLIENT_ID` 一致）。
pub const CLIENT_ID: &str = "pally-cli";

/// 设备授权码请求的响应。
#[derive(Debug, Clone, Deserialize)]
pub struct DeviceStart {
    pub device_code: String,
    pub user_code: String,
    pub verification_uri: String,
    #[serde(default)]
    pub verification_uri_complete: Option<String>,
    #[serde(default = "default_expires_in")]
    pub expires_in: u64,
    #[serde(default = "default_interval")]
    pub interval: u64,
}

fn default_expires_in() -> u64 {
    1800
}
fn default_interval() -> u64 {
    5
}

impl DeviceStart {
    /// 用户在浏览器里打开的地址（优先带 code 的完整地址）。
    pub fn open_url(&self) -> &str {
        self.verification_uri_complete
            .as_deref()
            .unwrap_or(&self.verification_uri)
    }
}

/// 轮询一次的结局。
#[derive(Debug, Clone)]
pub enum Poll {
    /// 用户还没批准，按 interval 继续。
    Pending,
    /// 轮询太快：把间隔 +5 秒继续。
    SlowDown,
    /// 用户拒绝。
    Denied,
    /// 设备码过期。
    Expired,
    /// 其他错误（网络 / 服务端）。
    Failed(String),
    /// 已批准：拿到会话 token。
    Granted { access_token: String },
}

/// 已登录会话（整段 JSON 存 Keychain 的 `account-session` 条目）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AccountSession {
    /// 账户服务基址（token 只对这个基址有效）。
    pub base: String,
    /// Better Auth session token（Bearer）。
    pub token: String,
    pub user_id: String,
    pub email: String,
    pub name: String,
    #[serde(default)]
    pub image: Option<String>,
    /// 会话过期时间（ISO-8601，来自服务端）。
    pub expires_at: String,
}

impl AccountSession {
    /// 给 UI / 状态接口的摘要（**不含 token**）。
    pub fn summary(&self) -> serde_json::Value {
        serde_json::json!({
            "authenticated": true,
            "email": self.email,
            "name": self.name,
            "image": self.image,
            "user_id": self.user_id,
            "expires_at": self.expires_at,
            "base": self.base,
        })
    }
}

/// 读 Keychain 里的会话；`None` = 未登录。
pub fn stored() -> Result<Option<AccountSession>> {
    let store = Store::open(SecretKind::AccountSession)?;
    match store.get(SecretKind::AccountSession)? {
        None => Ok(None),
        Some(raw) => match serde_json::from_str::<AccountSession>(&raw) {
            Ok(s) => Ok(Some(s)),
            Err(e) => {
                tracing::warn!(target: "pally::account", "Keychain 里的会话无法解析（{e}），按未登录处理");
                Ok(None)
            }
        },
    }
}

fn save(session: &AccountSession) -> Result<()> {
    let store = Store::open(SecretKind::AccountSession)?;
    let raw = serde_json::to_string(session)?;
    store.set(SecretKind::AccountSession, &raw)
}

/// 删除本机会话（不保证服务端已撤销；调用方先 `sign_out`）。
pub fn clear() -> Result<()> {
    Store::open(SecretKind::AccountSession)?.delete()
}

fn require_base(cfg: &Config, override_base: Option<&str>) -> Result<String> {
    let raw = override_base
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .or_else(|| cfg.account_base());
    let Some(base) = raw else {
        return Err(Error::config(
            "未配置账户服务：设置 PALLY_ACCOUNT_URL，或在 config.toml 写 [account] base_url = \"https://…\"",
        ));
    };
    let parsed = reqwest::Url::parse(&base)
        .map_err(|_| Error::config(format!("账户服务地址不是合法 URL：{base}")))?;
    match parsed.scheme() {
        "http" | "https" => Ok(base.trim_end_matches('/').to_string()),
        other => Err(Error::config(format!(
            "账户服务地址只接受 http(s)（当前 {other}）"
        ))),
    }
}

fn http_client() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| Error::config(format!("HTTP 客户端初始化失败：{e}")))
}

fn reachable_err(action: &str, e: reqwest::Error) -> Error {
    Error::config(format!("账户服务{action}失败：{e}"))
}

async fn post_json(
    client: &reqwest::Client,
    url: &str,
    body: &serde_json::Value,
) -> Result<(reqwest::StatusCode, serde_json::Value)> {
    let resp = client
        .post(url)
        .json(body)
        .send()
        .await
        .map_err(|e| reachable_err("请求", e))?;
    let status = resp.status();
    let value = resp.json::<serde_json::Value>().await.unwrap_or_default();
    Ok((status, value))
}

/// 请求设备码。
pub async fn start(base: &str) -> Result<DeviceStart> {
    let client = http_client()?;
    let url = format!("{base}/api/auth/device/code");
    let body = serde_json::json!({
        "client_id": CLIENT_ID,
        "scope": "openid profile email",
    });
    let (status, value) = post_json(&client, &url, &body).await?;
    if !status.is_success() {
        let msg = value["message"]
            .as_str()
            .or_else(|| value["error"].as_str())
            .unwrap_or("设备码签发失败");
        return Err(Error::config(format!("账户服务拒绝：{msg}")));
    }
    serde_json::from_value(value).map_err(|e| Error::config(format!("设备码响应格式不符：{e}")))
}

/// 轮询一次令牌端点。
pub async fn poll(base: &str, device_code: &str) -> Result<Poll> {
    let client = http_client()?;
    let url = format!("{base}/api/auth/device/token");
    let body = serde_json::json!({
        "grant_type": DEVICE_GRANT,
        "device_code": device_code,
        "client_id": CLIENT_ID,
    });
    let (status, value) = post_json(&client, &url, &body).await?;
    if status.is_success() {
        let token = value["access_token"]
            .as_str()
            .ok_or_else(|| Error::config("设备授权响应缺少 access_token"))?;
        return Ok(Poll::Granted {
            access_token: token.to_string(),
        });
    }
    Ok(match value["error"].as_str().unwrap_or("") {
        "authorization_pending" => Poll::Pending,
        "slow_down" => Poll::SlowDown,
        "access_denied" => Poll::Denied,
        "expired_token" => Poll::Expired,
        other => {
            let desc = value["error_description"].as_str().unwrap_or(other);
            Poll::Failed(format!("{other}: {desc}"))
        }
    })
}

/// 用 session token 取当前用户；失效返回 `Ok(None)`。
async fn fetch_user(base: &str, token: &str) -> Result<Option<serde_json::Value>> {
    let client = http_client()?;
    let url = format!("{base}/api/auth/get-session");
    let resp = client
        .get(url)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| reachable_err("查询会话", e))?;
    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Ok(None);
    }
    if !resp.status().is_success() {
        return Err(Error::config(format!(
            "账户服务查询会话失败：HTTP {}",
            resp.status()
        )));
    }
    let value = resp.json::<serde_json::Value>().await.unwrap_or_default();
    if value.is_null() || value["user"].is_null() {
        return Ok(None);
    }
    Ok(Some(value))
}

async fn session_from_token(base: &str, access_token: String) -> Result<AccountSession> {
    let Some(value) = fetch_user(base, &access_token).await? else {
        return Err(Error::config("设备已批准，但会话查询失败（token 无效）"));
    };
    let user = &value["user"];
    let s = AccountSession {
        base: base.to_string(),
        token: access_token,
        user_id: user["id"].as_str().unwrap_or_default().to_string(),
        email: user["email"].as_str().unwrap_or_default().to_string(),
        name: user["name"].as_str().unwrap_or_default().to_string(),
        image: user["image"].as_str().map(str::to_string),
        expires_at: value["session"]["expiresAt"]
            .as_str()
            .unwrap_or_default()
            .to_string(),
    };
    save(&s)?;
    Ok(s)
}

/// 终端登录：打印设备码、打开浏览器、轮询到批准。
pub async fn login(
    cfg: &Config,
    base_override: Option<&str>,
    open_browser: bool,
) -> Result<AccountSession> {
    let base = require_base(cfg, base_override)?;
    let start = start(&base).await?;
    println!("在浏览器打开：{}", start.verification_uri);
    println!("输入设备码：{}", start.user_code);
    if open_browser {
        if let Err(e) = open_in_browser(start.open_url()) {
            eprintln!("（无法自动打开浏览器：{e}；请手动访问上面的地址）");
        }
    }
    let s = wait_for_approval(&base, &start).await?;
    println!("已登录：{}（{}）", s.email, s.base);
    Ok(s)
}

/// 轮询到用户批准（或失败），成功时写 Keychain。IPC 的 `device/start` 用它在后台完成。
pub async fn wait_for_approval(base: &str, start: &DeviceStart) -> Result<AccountSession> {
    let deadline = std::time::Instant::now() + Duration::from_secs(start.expires_in.max(60));
    let mut interval = start.interval.max(1);
    loop {
        if std::time::Instant::now() >= deadline {
            return Err(Error::config("设备码已过期，请重新登录"));
        }
        tokio::time::sleep(Duration::from_secs(interval)).await;
        match poll(base, &start.device_code).await? {
            Poll::Granted { access_token } => {
                return session_from_token(base, access_token).await;
            }
            Poll::Pending => {}
            Poll::SlowDown => interval += 5,
            Poll::Denied => return Err(Error::config("登录被拒绝")),
            Poll::Expired => return Err(Error::config("设备码已过期，请重新登录")),
            Poll::Failed(msg) => return Err(Error::config(format!("登录失败：{msg}"))),
        }
    }
}

/// 核对当前会话：读 Keychain → 服务端验一次；失效则清掉本机条目。
pub async fn refresh() -> Result<Option<AccountSession>> {
    let Some(mut s) = stored()? else {
        return Ok(None);
    };
    match fetch_user(&s.base, &s.token).await? {
        None => {
            clear()?;
            Ok(None)
        }
        Some(value) => {
            let user = &value["user"];
            s.email = user["email"].as_str().unwrap_or(&s.email).to_string();
            s.name = user["name"].as_str().unwrap_or(&s.name).to_string();
            s.image = user["image"].as_str().map(str::to_string);
            s.expires_at = value["session"]["expiresAt"]
                .as_str()
                .unwrap_or(&s.expires_at)
                .to_string();
            save(&s)?;
            Ok(Some(s))
        }
    }
}

/// 服务端登出 + 删除本机会话。
pub async fn logout() -> Result<()> {
    let Some(s) = stored()? else {
        return Ok(());
    };
    let client = http_client()?;
    let url = format!("{}/api/auth/sign-out", s.base);
    // 失败不阻塞本地清除：token 只在本机，删掉后无法再用。
    let _ = client
        .post(url)
        .bearer_auth(&s.token)
        .json(&serde_json::json!({}))
        .send()
        .await;
    clear()
}

/// 用系统默认浏览器打开 URL（失败不影响登录：终端仍打印地址与设备码）。
pub fn open_in_browser(url: &str) -> Result<()> {
    #[cfg(target_os = "macos")]
    let mut cmd = std::process::Command::new("open");
    #[cfg(target_os = "windows")]
    let mut cmd = std::process::Command::new("cmd");
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let mut cmd = std::process::Command::new("xdg-open");

    #[cfg(target_os = "windows")]
    cmd.args(["/C", "start", ""]);
    cmd.arg(url);
    cmd.stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map(|_| ())
        .map_err(|e| Error::config(format!("打开浏览器失败：{e}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn device_start_prefers_complete_url() {
        let start = DeviceStart {
            device_code: "dc".into(),
            user_code: "ABCD".into(),
            verification_uri: "http://x/device".into(),
            verification_uri_complete: Some("http://x/device?user_code=ABCD".into()),
            expires_in: 1800,
            interval: 5,
        };
        assert_eq!(start.open_url(), "http://x/device?user_code=ABCD");
    }

    #[test]
    fn base_requires_http() {
        let mut cfg = Config::default();
        cfg.account.base_url = "ftp://example.com".into();
        assert!(require_base(&cfg, None).is_err());
        cfg.account.base_url = "https://example.com/".into();
        assert_eq!(require_base(&cfg, None).unwrap(), "https://example.com");
    }
}
