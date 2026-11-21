//! 账户与登录（Better Auth，服务端见 `apps/server/src/auth.ts`）。
//!
//! 只做**身份**：谁登录了、会话 token 与用户资料。订阅档位 / 配额不在这一层，
//! 那属于私有插件（ADR-0014）。登录是「浏览器直连 OAuth + 本机回环一次性令牌」
//! （ADR-0017）：
//!
//! 1. CLI 在 `127.0.0.1` 随机端口开一个一次性回调监听，生成 state；
//! 2. 浏览器打开 `<账户服务>/desktop/login?provider=…&port=…&state=…`，直接进
//!    provider 的授权页；
//! 3. 授权完成后服务端 `/desktop/complete` 生成一次性令牌并 302 回本机回环；
//! 4. CLI 校验 state、用令牌换会话 token，写进 OS Keychain（[`crate::secret`]）。
//!
//! 没有设备码、没有人工批准页；token 不落配置文件、不进日志。

use std::time::Duration;

use serde::{Deserialize, Serialize};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

use crate::config::Config;
use crate::error::{Error, Result};
use crate::secret::{SecretKind, Store};

/// 等浏览器完成授权的上限。
const LOGIN_TIMEOUT_SECS: u64 = 300;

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
        return Err(Error::config(format!(
            "未配置账户服务：在 pally 进程环境设 PALLY_ACCOUNT_URL，或在 {} 写 PALLY_ACCOUNT_URL=…，\
             或在 {} 写 [account] base_url = \"https://…\"（apps/server/.env 只给 wrangler dev 用）",
            cfg.data_dir.join(".env").display(),
            cfg.config_file().display()
        )));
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

/// 以已登录账户调用控制面 JSON API；仅允许相对 `/v1/` 路由，避免 token 被带到别的主机。
pub async fn control_plane_post(
    session: &AccountSession,
    path: &str,
    body: &serde_json::Value,
) -> Result<serde_json::Value> {
    let route = path.trim_start_matches('/');
    if !route.starts_with("v1/") || route.contains("..") || route.contains(['?', '#']) {
        return Err(Error::config("账户控制面路由不合法"));
    }
    let url = format!("{}/{}", session.base.trim_end_matches('/'), route);
    let response = http_client()?
        .post(url)
        .bearer_auth(&session.token)
        .json(body)
        .send()
        .await
        .map_err(|e| reachable_err("控制面请求", e))?;
    let status = response.status();
    let value = response
        .json::<serde_json::Value>()
        .await
        .unwrap_or_default();
    if !status.is_success() || value["status"] == "err" {
        let message = value["error"]["message"]
            .as_str()
            .or_else(|| value["message"].as_str())
            .unwrap_or("控制面请求失败");
        return Err(Error::config(format!("账户控制面拒绝请求：{message}")));
    }
    Ok(value["data"].clone())
}

/// 发起一次直连 OAuth 登录：开本机回环监听，返回浏览器应打开的地址。
pub async fn begin(
    cfg: &Config,
    base_override: Option<&str>,
    provider: &str,
) -> Result<PendingLogin> {
    let base = require_base(cfg, base_override)?;
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .await
        .map_err(|e| Error::config(format!("登录回环端口绑定失败：{e}")))?;
    let port = listener
        .local_addr()
        .map_err(|e| Error::config(format!("登录回环端口读取失败：{e}")))?
        .port();
    let state = uuid::Uuid::new_v4().simple().to_string();
    let url = format!("{base}/desktop/login?provider={provider}&port={port}&state={state}");
    Ok(PendingLogin {
        url,
        state,
        base,
        listener,
    })
}

/// 在途登录：浏览器完成授权后经回环回调交来一次性令牌。
pub struct PendingLogin {
    /// 交给宿主 / 终端打开的地址（已带 provider / port / state）。
    pub url: String,
    state: String,
    base: String,
    listener: TcpListener,
}

impl PendingLogin {
    /// 等到浏览器回调（或超时），成功时把会话写进 Keychain。
    pub async fn wait(self) -> Result<AccountSession> {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(LOGIN_TIMEOUT_SECS);
        loop {
            let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
            if remaining.is_zero() {
                return Err(Error::config("登录超时（浏览器未完成授权）"));
            }
            let (mut stream, _) = tokio::time::timeout(remaining, self.listener.accept())
                .await
                .map_err(|_| Error::config("登录超时（浏览器未完成授权）"))?
                .map_err(|e| Error::config(format!("登录回调连接失败：{e}")))?;
            let mut buf = vec![0u8; 8192];
            let Ok(Ok(n)) =
                tokio::time::timeout(Duration::from_secs(5), stream.read(&mut buf)).await
            else {
                continue;
            };
            let req = String::from_utf8_lossy(&buf[..n]).to_string();
            let path = req
                .lines()
                .next()
                .and_then(|line| line.split_whitespace().nth(1))
                .unwrap_or("")
                .to_string();
            let Some(query) = path.split_once("/callback?").map(|(_, q)| q) else {
                respond(&mut stream, 404, "无效的回调").await;
                continue;
            };
            let params = parse_query(query);
            if params.get("state").map(String::as_str) != Some(self.state.as_str()) {
                respond(&mut stream, 400, "state 不匹配，已拒绝").await;
                continue;
            }
            let Some(token) = params.get("token") else {
                respond(&mut stream, 400, "缺少一次性令牌").await;
                continue;
            };
            match verify_token(&self.base, token).await {
                Ok(session) => {
                    respond(&mut stream, 200, "登录完成，可以关闭此页回到 Pally。").await;
                    return Ok(session);
                }
                Err(e) => {
                    respond(&mut stream, 400, "登录未完成，请回到 Pally 重试。").await;
                    return Err(e);
                }
            }
        }
    }
}

pub(crate) fn parse_query(query: &str) -> std::collections::HashMap<String, String> {
    query
        .split('&')
        .filter_map(|pair| pair.split_once('='))
        .map(|(k, v)| (pct_decode(k), pct_decode(v)))
        .collect()
}

/// `%XX` / `+` 解码（回调只带 URL-safe 值，够用且不引依赖）。
fn pct_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'%' if i + 2 < bytes.len() => {
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("");
                if let Ok(v) = u8::from_str_radix(hex, 16) {
                    out.push(v);
                    i += 3;
                    continue;
                }
                out.push(b'%');
                i += 1;
            }
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).to_string()
}

pub(crate) async fn respond(stream: &mut tokio::net::TcpStream, status: u16, message: &str) {
    let body =
        format!("<!doctype html><meta charset=\"utf-8\"><title>Pally</title><p>{message}</p>");
    let head = format!(
        "HTTP/1.1 {status} Error\r\ncontent-type: text/html; charset=utf-8\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(head.as_bytes()).await;
    let _ = stream.write_all(body.as_bytes()).await;
    let _ = stream.shutdown().await;
}

/// 用一次性令牌换会话 token（Better Auth `one-time-token/verify`，令牌用后即废）。
async fn verify_token(base: &str, token: &str) -> Result<AccountSession> {
    let client = http_client()?;
    let url = format!("{base}/api/auth/one-time-token/verify");
    let (status, value) = post_json(&client, &url, &serde_json::json!({ "token": token })).await?;
    if !status.is_success() {
        let msg = value["message"]
            .as_str()
            .or_else(|| value["error"].as_str())
            .unwrap_or("一次性令牌无效或已过期");
        return Err(Error::config(format!("登录失败：{msg}")));
    }
    let user = &value["user"];
    let session_token = value["session"]["token"]
        .as_str()
        .ok_or_else(|| Error::config("登录响应缺少会话 token"))?
        .to_string();
    let s = AccountSession {
        base: base.to_string(),
        token: session_token,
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

/// 终端登录：打开浏览器（provider 授权页），等回环回调后写 Keychain。
pub async fn login(
    cfg: &Config,
    base_override: Option<&str>,
    provider: &str,
    open_browser: bool,
) -> Result<AccountSession> {
    let pending = begin(cfg, base_override, provider).await?;
    println!("在浏览器打开：{}", pending.url);
    if open_browser {
        if let Err(e) = open_in_browser(&pending.url) {
            eprintln!("（无法自动打开浏览器：{e}；请手动访问上面的地址）");
        }
    }
    let s = pending.wait().await?;
    println!("已登录：{}（{}）", s.email, s.base);
    Ok(s)
}

/// 核对当前会话：读 Keychain → 服务端验一次；失效则清掉本机条目。
/// 显式配置（PALLY_ACCOUNT_URL / config.toml）优先于会话里缓存的 base：
/// 从 dev 切到 prod 后旧会话不会继续打 localhost，而是按新基址校验；token 属于旧服务则为失效。
pub async fn refresh(cfg: Option<&Config>) -> Result<Option<AccountSession>> {
    let Some(mut s) = stored()? else {
        return Ok(None);
    };
    if let Some(base) = cfg.and_then(Config::account_base) {
        s.base = base;
    }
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
pub async fn logout(cfg: Option<&Config>) -> Result<()> {
    let Some(mut s) = stored()? else {
        return Ok(());
    };
    if let Some(base) = cfg.and_then(Config::account_base) {
        s.base = base;
    }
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
    fn callback_query_is_parsed_and_decoded() {
        let params = parse_query("state=abc-123&token=xy%2Fz%2Bq&empty=");
        assert_eq!(params.get("state").map(String::as_str), Some("abc-123"));
        assert_eq!(params.get("token").map(String::as_str), Some("xy/z+q"));
        assert_eq!(params.get("empty").map(String::as_str), Some(""));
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
