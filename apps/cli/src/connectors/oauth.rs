//! 第三方邮箱的**真授权**（Google / Microsoft OAuth 2.0 + IMAP 兜底）。
//!
//! 两条路，都是真的：
//!
//! - **OAuth 2.0（推荐）**：浏览器授权 → 拿 access token → IMAP `XOAUTH2`。
//!   Google / Microsoft 的客户端 id 与 scope 写在 `config.toml` 的
//!   `[connectors.oauth.<provider>]`；没有配置 id 时这个路径直接不可用，
//!   不做任何假装。
//! - **IMAP 账号密码（兜底）**：任何支持 IMAP 的邮箱都能用；密码只进 OS Keychain。
//!
//! 硬约束：
//! - 令牌 / 密码**只进 Keychain**（[`crate::secret`]），不落配置文件、不进日志。
//! - 授权成功与否由**真读一次邮箱**判定（`imap_probe`），不是改个布尔值。
//! - OAuth 走 RFC 8628 设备授权码：CLI 是 public client，不保存 client secret。

use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};

/// 第三方邮箱连接器的 id（与 macOS 原生的 `mail` / `calendar` / `reminders` 并列）。
pub const GMAIL: &str = "gmail";
pub const OUTLOOK: &str = "outlook";

/// 设备授权码流程的 grant type（RFC 8628）。
const DEVICE_GRANT: &str = "urn:ietf:params:oauth:grant-type:device_code";

/// OAuth 客户端的静态配置（`config.toml` 的 `[connectors.oauth.<provider>]`）。
///
/// client id 是**公开值**（OAuth 的 public client 不保密）；client secret 一律
/// 不收——需要 secret 的部署走本机的 service account 文件，不由本模块托管。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct OAuthClient {
    /// 授权端点。
    pub auth_url: String,
    /// 设备码端点。
    pub device_code_url: String,
    /// token 端点。
    pub token_url: String,
    /// client id（公开值）。
    pub client_id: String,
}

impl OAuthClient {
    /// 这个 provider 配没配好（够跑设备码流程）。
    pub fn configured(&self) -> bool {
        !self.client_id.trim().is_empty()
            && !self.device_code_url.trim().is_empty()
            && !self.token_url.trim().is_empty()
    }
}

/// provider 的官方端点（设备码流程）。
pub fn preset(id: &str) -> Option<(&'static str, &'static str, &'static str)> {
    match id {
        GMAIL => Some((
            "https://accounts.google.com/o/oauth2/v2/auth",
            "https://oauth2.googleapis.com/device/code",
            "https://oauth2.googleapis.com/token",
        )),
        OUTLOOK => Some((
            "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
            "https://login.microsoftonline.com/common/oauth2/v2.0/devicecode",
            "https://login.microsoftonline.com/common/oauth2/v2.0/token",
        )),
        _ => None,
    }
}

/// 补齐缺的端点（用户只需在 config.toml 里填 client_id）。
pub fn with_presets(id: &str, mut client: OAuthClient) -> OAuthClient {
    let Some((auth, device, token)) = preset(id) else {
        return client;
    };
    if client.auth_url.trim().is_empty() {
        client.auth_url = auth.to_string();
    }
    if client.device_code_url.trim().is_empty() {
        client.device_code_url = device.to_string();
    }
    if client.token_url.trim().is_empty() {
        client.token_url = token.to_string();
    }
    client
}

/// 已授权的第三方账号（落 `connectors.json`，**不含**令牌）。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct RemoteAccount {
    /// 连接器 id（`gmail` / `outlook`）。
    pub id: String,
    /// 登录名（邮箱地址）。
    pub email: String,
    /// 授权方式：`oauth` / `password`。
    pub auth: String,
    /// IMAP 主机（`password` 方式必填；`oauth` 方式用 provider 默认值）。
    pub imap_host: String,
    /// IMAP 端口（默认 993）。
    pub imap_port: u16,
}

/// 设备授权码请求的响应（RFC 8628 §3.2）。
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
    /// 用户要在浏览器里打开的地址（优先带完整码的地址）。
    pub fn open_url(&self) -> String {
        self.verification_uri_complete
            .clone()
            .unwrap_or_else(|| self.verification_uri.clone())
    }
}

/// 轮询令牌端点的结果。
#[derive(Debug, Clone)]
pub enum Poll {
    /// 还在等用户批准（按 `interval` 再等）。
    Pending,
    /// 拿到 access token。
    Granted { access_token: String },
    /// 用户拒绝或授权码过期。
    Denied(String),
}

/// 拿到的令牌（**只在内存里**，用完即丢；长期凭据另存 Keychain）。
#[derive(Debug, Clone, Deserialize)]
pub struct TokenResponse {
    pub access_token: String,
    #[serde(default)]
    pub refresh_token: Option<String>,
    #[serde(default)]
    pub expires_in: Option<u64>,
    #[serde(default)]
    pub token_type: Option<String>,
}

/// 凭据（写进 Keychain 的那一段 JSON）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Credentials {
    /// 登录名。
    pub email: String,
    /// 授权方式：`oauth` / `password`。
    pub auth: String,
    /// `oauth` 时的 access token（`password` 时为空）。
    #[serde(default)]
    pub access_token: Option<String>,
    /// `oauth` 时的 refresh token。
    #[serde(default)]
    pub refresh_token: Option<String>,
    /// `password` 时的密码。
    #[serde(default)]
    pub password: Option<String>,
}

/// Keychain 条目名：按连接器 + 账号区分（同一 provider 可连多个账号）。
pub fn keychain_account(id: &str, email: &str) -> String {
    format!("connector-{id}-{}", email.to_ascii_lowercase())
}

/// provider 的默认 IMAP 主机（`oauth` 方式用）。
pub fn default_imap_host(id: &str) -> (&'static str, u16) {
    match id {
        GMAIL => ("imap.gmail.com", 993),
        OUTLOOK => ("outlook.office365.com", 993),
        _ => ("", 993),
    }
}

/// provider 的 IMAP 主机（账号自填的优先）。
pub fn imap_host_for(id: &str, account: &RemoteAccount) -> (String, u16) {
    if !account.imap_host.trim().is_empty() {
        let port = if account.imap_port == 0 {
            993
        } else {
            account.imap_port
        };
        return (account.imap_host.clone(), port);
    }
    let (h, p) = default_imap_host(id);
    (h.to_string(), p)
}

/// provider 的默认 scope（邮箱只读 + 离线取新邮件）。
pub fn scope_for(id: &str) -> &'static str {
    match id {
        GMAIL => "https://mail.google.com/",
        OUTLOOK => "offline_access https://outlook.office.com/IMAP.AccessAsUser.All",
        _ => "",
    }
}

fn http_client() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| Error::config(format!("HTTP 客户端初始化失败：{e}")))
}

/// 请求设备码。
pub async fn device_start(client: &OAuthClient, scope: &str) -> Result<DeviceStart> {
    if !client.configured() {
        return Err(Error::config(
            "该 provider 未配置 OAuth 客户端（config.toml 的 [connectors.oauth.<provider>]）",
        ));
    }
    let http = http_client()?;
    let resp = http
        .post(&client.device_code_url)
        .form(&[
            ("client_id", client.client_id.clone()),
            ("scope", scope.to_string()),
        ])
        .send()
        .await
        .map_err(|e| Error::config(format!("请求设备码失败：{e}")))?;
    let status = resp.status();
    let text = resp
        .text()
        .await
        .map_err(|e| Error::config(format!("读取设备码响应失败：{e}")))?;
    if !status.is_success() {
        return Err(Error::config(format!(
            "授权服务拒绝（{status}）：{}",
            text.chars().take(200).collect::<String>()
        )));
    }
    serde_json::from_str(&text).map_err(|e| Error::config(format!("设备码响应格式不符：{e}")))
}

/// 轮询一次令牌端点。
pub async fn device_poll(client: &OAuthClient, device_code: &str) -> Result<Poll> {
    let http = http_client()?;
    let resp = http
        .post(&client.token_url)
        .form(&[
            ("client_id", client.client_id.clone()),
            ("device_code", device_code.to_string()),
            ("grant_type", DEVICE_GRANT.to_string()),
        ])
        .send()
        .await
        .map_err(|e| Error::config(format!("轮询令牌失败：{e}")))?;
    let status = resp.status();
    let text = resp
        .text()
        .await
        .map_err(|e| Error::config(format!("读取令牌响应失败：{e}")))?;
    if !status.is_success() {
        // `authorization_pending` / `slow_down` 是「还没批」，不是错误。
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) {
            match v["error"].as_str() {
                Some("authorization_pending") | Some("slow_down") => return Ok(Poll::Pending),
                Some("access_denied") => return Ok(Poll::Denied("用户拒绝了授权".into())),
                Some("expired_token") => return Ok(Poll::Denied("授权码已过期，请重试".into())),
                _ => {}
            }
        }
        return Err(Error::config(format!(
            "授权服务拒绝（{status}）：{}",
            text.chars().take(200).collect::<String>()
        )));
    }
    let tok: TokenResponse =
        serde_json::from_str(&text).map_err(|e| Error::config(format!("令牌响应格式不符：{e}")))?;
    Ok(Poll::Granted {
        access_token: tok.access_token,
    })
}

/// 用 refresh token 换新的 access token。
pub async fn refresh_access_token(
    client: &OAuthClient,
    refresh_token: &str,
) -> Result<TokenResponse> {
    let http = http_client()?;
    let resp = http
        .post(&client.token_url)
        .form(&[
            ("client_id", client.client_id.clone()),
            ("refresh_token", refresh_token.to_string()),
            ("grant_type", "refresh_token".to_string()),
        ])
        .send()
        .await
        .map_err(|e| Error::config(format!("刷新令牌失败：{e}")))?;
    let status = resp.status();
    let text = resp
        .text()
        .await
        .map_err(|e| Error::config(format!("读取刷新响应失败：{e}")))?;
    if !status.is_success() {
        return Err(Error::config(format!(
            "刷新令牌被拒（{status}）：{}",
            text.chars().take(200).collect::<String>()
        )));
    }
    serde_json::from_str(&text).map_err(|e| Error::config(format!("刷新响应格式不符：{e}")))
}

/// 复用 `tools::mail` 的信件类型（同一份 UI / 工具契约）。
pub use crate::tools::mail::{MailListResult, MailSummary};

/// XOAUTH2 的挑战应答（RFC 7628 §3.2）。
struct Xoauth2 {
    user: String,
    token: String,
}

impl Xoauth2 {
    fn new(user: &str, token: &str) -> Self {
        Self {
            user: user.to_string(),
            token: token.to_string(),
        }
    }
}

impl imap::Authenticator for Xoauth2 {
    type Response = String;

    fn process(&self, _challenge: &[u8]) -> Self::Response {
        format!("user={}\x01auth=Bearer {}\x01\x01", self.user, self.token)
    }
}

/// IMAP over TLS 的连接（rustls + 系统证书；不引入 OpenSSL）。
type ImapClient = imap::Client<super::tls::TlsStream<std::net::TcpStream>>;
type ImapSession = imap::Session<super::tls::TlsStream<std::net::TcpStream>>;

fn imap_connect(host: &str, port: u16) -> Result<ImapClient> {
    let tls = super::tls::connect(host, port)
        .map_err(|e| Error::tool("imap", format!("TLS 连接失败：{e}")))?;
    let mut client = imap::Client::new(tls);
    client
        .read_greeting()
        .map_err(|e| Error::tool("imap", format!("读取服务器问候失败：{e}")))?;
    Ok(client)
}

/// 登录（OAuth 走 XOAUTH2，密码走 LOGIN）。
fn imap_login(client: ImapClient, creds: &Credentials) -> Result<ImapSession> {
    match creds.auth.as_str() {
        "oauth" => {
            let token = creds
                .access_token
                .as_deref()
                .ok_or_else(|| Error::config("缺少 access token"))?;
            client
                .authenticate("XOAUTH2", &Xoauth2::new(&creds.email, token))
                .map_err(|(e, _)| Error::tool("imap", format!("OAuth 认证失败：{e}")))
        }
        _ => {
            let password = creds
                .password
                .as_deref()
                .ok_or_else(|| Error::config("缺少邮箱密码"))?;
            client
                .login(&creds.email, password)
                .map_err(|(e, _)| Error::tool("imap", format!("登录失败：{e}")))
        }
    }
}

/// 真读一次（验证授权真的可用）。
pub fn imap_probe(creds: &Credentials, host: &str, port: u16) -> Result<()> {
    let client = imap_connect(host, port)?;
    let mut session = imap_login(client, creds)?;
    session
        .select("INBOX")
        .map_err(|e| Error::tool("imap", format!("打开收件箱失败：{e}")))?;
    let _ = session.logout();
    Ok(())
}

/// 读信（未读数 + 最近的邮件）。
pub fn imap_list(
    creds: &Credentials,
    host: &str,
    port: u16,
    limit: usize,
    unread_only: bool,
) -> Result<MailListResult> {
    let client = imap_connect(host, port)?;
    let mut session = imap_login(client, creds)?;
    session
        .select("INBOX")
        .map_err(|e| Error::tool("imap", format!("打开收件箱失败：{e}")))?;

    let total_unread = session.search("UNSEEN").map(|s| s.len()).unwrap_or(0);
    let picked: Vec<String> = {
        let mut seqs: Vec<u32> = session
            .search(if unread_only { "UNSEEN" } else { "ALL" })
            .map_err(|e| Error::tool("imap", format!("检索邮件失败：{e}")))?
            .into_iter()
            .collect();
        seqs.sort_unstable();
        seqs.iter()
            .rev()
            .take(limit)
            .map(|n| n.to_string())
            .collect()
    };

    let mut messages = Vec::new();
    if !picked.is_empty() {
        let fetched = session
            .fetch(picked.join(","), "(FLAGS ENVELOPE)")
            .map_err(|e| Error::tool("imap", format!("取邮件失败：{e}")))?;
        for f in fetched.iter() {
            let Some(env) = f.envelope() else { continue };
            let sender = env
                .from
                .as_ref()
                .and_then(|v| v.first())
                .map(|a| {
                    let name = text_of(a.name);
                    let mailbox = text_of(a.mailbox);
                    if name.is_empty() {
                        mailbox
                    } else if mailbox.is_empty() {
                        name
                    } else {
                        format!("{name} <{mailbox}>")
                    }
                })
                .unwrap_or_default();
            let unread = !f
                .flags()
                .iter()
                .any(|fl| matches!(fl, imap::types::Flag::Seen));
            messages.push(MailSummary {
                id: format!(
                    "imap-{}",
                    f.uid
                        .map(|u| u.to_string())
                        .unwrap_or(f.message.to_string())
                ),
                sender,
                subject: text_of(env.subject),
                date: env
                    .date
                    .map(|d| String::from_utf8_lossy(d).to_string())
                    .unwrap_or_default(),
                unread,
            });
        }
    }
    let _ = session.logout();
    Ok(MailListResult {
        unread_count: total_unread,
        messages,
    })
}

fn text_of(v: Option<&[u8]>) -> String {
    v.map(|b| String::from_utf8_lossy(b).to_string())
        .unwrap_or_default()
}

/// 读单封邮件正文（`id` 形如 `imap-<uid>`）。
pub fn imap_read(
    creds: &Credentials,
    host: &str,
    port: u16,
    id: &str,
) -> Result<serde_json::Value> {
    let uid = id.strip_prefix("imap-").unwrap_or(id);
    let client = imap_connect(host, port)?;
    let mut session = imap_login(client, creds)?;
    session
        .select("INBOX")
        .map_err(|e| Error::tool("imap", format!("打开收件箱失败：{e}")))?;
    let fetched = session
        .uid_fetch(uid, "(ENVELOPE BODY.PEEK[TEXT])")
        .map_err(|e| Error::tool("imap", format!("取邮件失败：{e}")))?;
    let mut subject = String::new();
    let mut sender = String::new();
    let mut date = String::new();
    let mut content = String::new();
    if let Some(f) = fetched.iter().next() {
        if let Some(env) = f.envelope() {
            subject = text_of(env.subject);
            date = env
                .date
                .map(|d| String::from_utf8_lossy(d).to_string())
                .unwrap_or_default();
            sender = env
                .from
                .as_ref()
                .and_then(|v| v.first())
                .map(|a| {
                    let name = text_of(a.name);
                    let mailbox = text_of(a.mailbox);
                    if name.is_empty() {
                        mailbox
                    } else {
                        format!("{name} <{mailbox}>")
                    }
                })
                .unwrap_or_default();
        }
        if let Some(text) = f.text() {
            content = String::from_utf8_lossy(text).to_string();
        }
    }
    let _ = session.logout();
    Ok(serde_json::json!({
        "id": id,
        "subject": subject,
        "sender": sender,
        "date": date,
        "content": content,
    }))
}

/// SMTP 发信（隐式 TLS 465）。
///
/// 单连接上「读一行 → 写命令」交替进行：rustls 的流不可 clone，用一个
/// `BufReader` 包住连接，读走 `BufRead`、写走 `get_mut()`。
pub fn smtp_send(
    creds: &Credentials,
    smtp_host: &str,
    smtp_port: u16,
    to: &str,
    subject: &str,
    body: &str,
) -> Result<String> {
    let stream = if smtp_port == 465 {
        crate::connectors::tls::connect(smtp_host, smtp_port)
            .map_err(|e| Error::tool("smtp", format!("TLS 连接失败：{e}")))?
    } else {
        let tcp = std::net::TcpStream::connect((smtp_host, smtp_port))
            .map_err(|e| Error::tool("smtp", format!("连不上 {smtp_host}:{smtp_port}：{e}")))?;
        let mut plain = std::io::BufReader::new(tcp);
        expect_smtp(&read_smtp_line(&mut plain)?, "220")?;
        smtp_cmd(&mut plain, "EHLO pally.local")?;
        expect_smtp(&smtp_cmd(&mut plain, "STARTTLS")?, "220")?;
        let tcp = plain.into_inner();
        crate::connectors::tls::wrap(smtp_host, tcp)
            .map_err(|e| Error::tool("smtp", format!("STARTTLS 握手失败：{e}")))?
    };
    let mut io = std::io::BufReader::new(stream);
    if smtp_port == 465 {
        expect_smtp(&read_smtp_line(&mut io)?, "220")?;
    }
    smtp_cmd(&mut io, "EHLO pally.local")?;
    if creds.auth == "oauth" {
        let token = creds
            .access_token
            .as_deref()
            .ok_or_else(|| Error::config("缺少 access token"))?;
        smtp_cmd(
            &mut io,
            &format!(
                "AUTH XOAUTH2 {}",
                b64(format!("user={}\x01auth=Bearer {}\x01\x01", creds.email, token).as_bytes())
            ),
        )?;
    } else {
        let password = creds
            .password
            .as_deref()
            .ok_or_else(|| Error::config("缺少邮箱密码"))?;
        smtp_cmd(&mut io, "AUTH LOGIN")?;
        smtp_cmd(&mut io, &b64(creds.email.as_bytes()))?;
        smtp_cmd(&mut io, &b64(password.as_bytes()))?;
    }
    smtp_cmd(&mut io, &format!("MAIL FROM:<{}>", creds.email))?;
    smtp_cmd(&mut io, &format!("RCPT TO:<{to}>"))?;
    smtp_cmd(&mut io, "DATA")?;
    let raw = format!(
        "From: {from}\r\nTo: {to}\r\nSubject: {subject}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n{body}\r\n.\r\n",
        from = creds.email,
        subject = encode_subject(subject),
        body = wrap_base64(&b64(body.as_bytes())),
    );
    {
        use std::io::Write;
        let s = io.get_mut();
        s.write_all(raw.as_bytes())
            .and_then(|()| s.flush())
            .map_err(|e| Error::tool("smtp", format!("发送正文失败：{e}")))?;
    }
    expect_smtp(&read_smtp_line(&mut io)?, "250")?;
    let _ = smtp_cmd(&mut io, "QUIT");
    Ok("sent".into())
}

fn expect_smtp(line: &str, code: &str) -> Result<()> {
    if line.starts_with(code) {
        Ok(())
    } else {
        Err(Error::tool("smtp", format!("SMTP 响应异常：{line}")))
    }
}

fn read_smtp_line<R: std::io::BufRead>(reader: &mut R) -> Result<String> {
    let mut line = String::new();
    reader
        .read_line(&mut line)
        .map_err(|e| Error::tool("smtp", format!("读取失败：{e}")))?;
    let line = line.trim_end().to_string();
    if line.len() >= 4 && &line[3..4] == "-" {
        loop {
            let mut more = String::new();
            reader
                .read_line(&mut more)
                .map_err(|e| Error::tool("smtp", format!("读取失败：{e}")))?;
            let more = more.trim_end().to_string();
            if more.len() < 4 || &more[3..4] != "-" {
                return Ok(more);
            }
        }
    }
    Ok(line)
}

fn smtp_cmd<T: std::io::Read + std::io::Write>(
    io: &mut std::io::BufReader<T>,
    cmd: &str,
) -> Result<String> {
    let s = io.get_mut();
    s.write_all(format!("{cmd}\r\n").as_bytes())
        .and_then(|()| s.flush())
        .map_err(|e| Error::tool("smtp", format!("发送命令失败：{e}")))?;
    let line = read_smtp_line(io)?;
    if line.starts_with('4') || line.starts_with('5') {
        return Err(Error::tool("smtp", format!("SMTP 拒绝：{line}")));
    }
    Ok(line)
}

fn encode_subject(subject: &str) -> String {
    if subject.is_ascii() {
        subject.to_string()
    } else {
        format!("=?UTF-8?B?{}?=", b64(subject.as_bytes()))
    }
}

fn wrap_base64(s: &str) -> String {
    s.as_bytes()
        .chunks(76)
        .map(|c| String::from_utf8_lossy(c).to_string())
        .collect::<Vec<_>>()
        .join("\r\n")
}

fn b64(data: &[u8]) -> String {
    use base64::Engine as _;
    base64::engine::general_purpose::STANDARD.encode(data)
}

/// 读 Keychain 里的凭据。
pub fn load_credentials(id: &str, email: &str) -> Result<Option<Credentials>> {
    let account = keychain_account(id, email);
    let store = crate::secret::Store::open_named(&account)?;
    let Some(raw) = store.get_named()? else {
        return Ok(None);
    };
    serde_json::from_str(&raw)
        .map(Some)
        .map_err(|e| Error::config(format!("凭据格式不符：{e}")))
}

/// 写 Keychain 里的凭据。
pub fn save_credentials(id: &str, creds: &Credentials) -> Result<()> {
    let account = keychain_account(id, &creds.email);
    let store = crate::secret::Store::open_named(&account)?;
    store.set_named(&serde_json::to_string(creds)?)
}

/// 删掉 Keychain 里的凭据。
pub fn delete_credentials(id: &str, email: &str) -> Result<()> {
    let account = keychain_account(id, email);
    crate::secret::Store::open_named(&account)?.delete_named()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keychain_account_is_case_insensitive_on_email() {
        assert_eq!(
            keychain_account(GMAIL, "User@Example.COM"),
            keychain_account(GMAIL, "user@example.com")
        );
    }

    #[test]
    fn default_hosts_cover_supported_providers() {
        assert_eq!(default_imap_host(GMAIL), ("imap.gmail.com", 993));
        assert_eq!(default_imap_host(OUTLOOK), ("outlook.office365.com", 993));
    }

    #[test]
    fn account_host_overrides_provider_default() {
        let acc = RemoteAccount {
            id: GMAIL.into(),
            email: "a@b.c".into(),
            auth: "password".into(),
            imap_host: "mail.example.com".into(),
            imap_port: 1993,
        };
        assert_eq!(
            imap_host_for(GMAIL, &acc),
            ("mail.example.com".to_string(), 1993)
        );
    }

    #[test]
    fn oauth_client_must_be_configured() {
        assert!(!OAuthClient::default().configured());
        let c = OAuthClient {
            client_id: "id".into(),
            device_code_url: "https://x/device".into(),
            token_url: "https://x/token".into(),
            auth_url: String::new(),
        };
        assert!(c.configured());
    }

    #[test]
    fn official_endpoints_are_filled_in_for_known_providers() {
        let c = with_presets(
            GMAIL,
            OAuthClient {
                client_id: "google-client".into(),
                ..Default::default()
            },
        );
        assert!(c.configured());
        assert_eq!(c.token_url, "https://oauth2.googleapis.com/token");
        let m = with_presets(
            OUTLOOK,
            OAuthClient {
                client_id: "microsoft-client".into(),
                ..Default::default()
            },
        );
        assert!(m.configured());
        assert_eq!(
            m.token_url,
            "https://login.microsoftonline.com/common/oauth2/v2.0/token"
        );
    }

    #[test]
    fn credentials_roundtrip_and_delete() {
        std::env::set_var("PALLY_SECRET_BACKEND", "memory");
        let creds = Credentials {
            email: "user@example.com".into(),
            auth: "password".into(),
            access_token: None,
            refresh_token: None,
            password: Some("app-password".into()),
        };
        save_credentials(GMAIL, &creds).expect("save");
        let loaded = load_credentials(GMAIL, "USER@EXAMPLE.COM")
            .expect("load")
            .expect("credentials");
        assert_eq!(loaded.password.as_deref(), Some("app-password"));
        delete_credentials(GMAIL, "user@example.com").expect("delete");
        assert!(load_credentials(GMAIL, "user@example.com")
            .expect("load after delete")
            .is_none());
    }
}
