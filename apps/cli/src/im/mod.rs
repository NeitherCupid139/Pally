//! IM 连接器：飞书 / Lark。
//!
//! 这一层只做真实协议，不做演示态：
//! - `app_secret` 只进 OS Keychain；`im.json` 只存 `app_id` / `domain` / 连接时间。
//! - 连接成功由**真取一次 tenant_access_token** 判定，不是改布尔值。
//! - 会话列表与历史消息走飞书开放平台 HTTP API；发送也只走官方接口。
//!
//! 目前只接飞书 / Lark——`rpi-im-message` 也只覆盖这一家。钉钉、微信、
//! WhatsApp、Slack 需要各自的授权与收发协议，不能用一个飞书连接器冒充。

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::error::{Error, Result};

const TOKEN_PATH: &str = "/open-apis/auth/v3/tenant_access_token/internal";
const CHATS_PATH: &str = "/open-apis/im/v1/chats";
const MESSAGES_PATH: &str = "/open-apis/im/v1/messages";
const KEYCHAIN_PREFIX: &str = "im-feishu";
const PAGE_SIZE: u32 = 50;
const MAX_TEXT_CHARS: usize = 8_000;
const HTTP_TIMEOUT_SECS: u64 = 20;

/// 飞书开放平台域名。企业自建应用在中国大陆用 `feishu`，国际版用 `lark`。
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Domain {
    #[default]
    Feishu,
    Lark,
}

impl Domain {
    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "" | "feishu" => Some(Self::Feishu),
            "lark" => Some(Self::Lark),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Feishu => "feishu",
            Self::Lark => "lark",
        }
    }

    fn base_url(self) -> &'static str {
        match self {
            Self::Feishu => "https://open.feishu.cn",
            Self::Lark => "https://open.larksuite.com",
        }
    }
}

/// 连接的非敏感元数据；**没有 secret**。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Account {
    pub app_id: String,
    #[serde(default)]
    pub domain: Domain,
    pub added_at: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct ImFile {
    account: Option<Account>,
}

/// 一个飞书会话（群 / 单聊）。
#[derive(Debug, Clone, Serialize)]
pub struct Chat {
    pub chat_id: String,
    pub name: String,
    pub description: String,
    pub chat_mode: String,
    pub chat_type: String,
    pub external: bool,
}

/// 一条归一化后的消息；只保留界面需要、且飞书 API 真给得出的字段。
#[derive(Debug, Clone, Serialize)]
pub struct Message {
    pub message_id: String,
    pub chat_id: String,
    pub sender: String,
    pub sender_type: String,
    pub outgoing: bool,
    pub msg_type: String,
    pub text: String,
    pub created_at: i64,
}

/// 扫码注册会话的共享快照：后台注册任务写，轮询端点读。
///
/// 飞书设备码协议没有「已扫码」事件，所以二维码就绪后一直停在
/// `QrReady`，直到授权完成（`Connected`）或终态失败——UI 在 `QrReady`
/// 阶段提示「扫码并在飞书里确认」即可，不必区分扫没扫。
#[derive(Debug, Clone)]
pub enum ScanPhase {
    /// 已发起，二维码还没到（begin 在途）。
    Starting,
    /// 二维码就绪，等用户扫码并在飞书里确认。
    QrReady { qr_url: String, expire_in_secs: u64 },
    /// 凭据已回填并落库。
    Connected,
    /// 终态失败：拒绝 / 过期 / 落库失败。
    Failed { message: String },
}

/// 一个进行中的扫码注册会话；`task` 用于重发起 / 取消时停掉后台任务。
struct ScanSession {
    phase: Arc<Mutex<ScanPhase>>,
    task: tokio::task::AbortHandle,
}

/// 凭据 / 状态读写。进程内共享；Keychain 是唯一放 secret 的地方。
pub struct ImManager {
    path: PathBuf,
    file: Mutex<ImFile>,
    token: Mutex<Option<CachedToken>>,
    scan: Mutex<Option<ScanSession>>,
    http: reqwest::Client,
}

#[derive(Clone)]
struct CachedToken {
    app_id: String,
    token: String,
    expires_at: i64,
}

struct FeishuClient {
    base: String,
    token: String,
    http: reqwest::Client,
}

impl ImManager {
    pub fn load(data_dir: &Path) -> Result<Self> {
        let path = data_dir.join("im.json");
        let file = match std::fs::read_to_string(&path) {
            Ok(raw) => serde_json::from_str(&raw)
                .map_err(|e| Error::config(format!("im.json 不合法：{e}")))?,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => ImFile::default(),
            Err(e) => return Err(e.into()),
        };
        let http = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(HTTP_TIMEOUT_SECS))
            .build()
            .map_err(|e| Error::config(format!("IM HTTP 客户端初始化失败：{e}")))?;
        Ok(Self {
            path,
            file: Mutex::new(file),
            token: Mutex::new(None),
            scan: Mutex::new(None),
            http,
        })
    }

    pub fn account(&self) -> Option<Account> {
        self.file.lock().ok().and_then(|f| f.account.clone())
    }

    fn secret_name(app_id: &str) -> String {
        format!("{KEYCHAIN_PREFIX}:{app_id}")
    }

    fn secret_store(app_id: &str) -> Result<crate::secret::Store> {
        crate::secret::Store::open_named(&Self::secret_name(app_id))
    }

    fn read_secret(&self, account: &Account) -> Result<Option<String>> {
        Self::secret_store(&account.app_id)?.get_named()
    }

    /// 连接状态：元数据在、Keychain 里也有 secret 才算已连接。
    pub fn status(&self) -> Value {
        let account = self.account();
        let connected = account
            .as_ref()
            .map(|a| self.read_secret(a).ok().flatten().is_some())
            .unwrap_or(false);
        json!({
            "provider": "feishu",
            "connected": connected,
            "account": account,
        })
    }

    /// 用 App ID / Secret 真取一次 tenant_access_token；失败不落任何状态。
    pub async fn connect(&self, app_id: &str, app_secret: &str, domain: Domain) -> Result<Value> {
        let app_id = app_id.trim();
        let app_secret = app_secret.trim();
        if app_id.is_empty() {
            return Err(Error::config("请填写飞书应用的 App ID"));
        }
        if app_secret.is_empty() {
            return Err(Error::config("请填写飞书应用的 App Secret"));
        }
        self.connect_with(app_id, app_secret, domain).await
    }

    /// 校验后的真实落库：换 token → Keychain → im.json → 预热 token 缓存。
    /// 手填路径（`connect`）与扫码注册回填共用；调用方保证参数非空。
    async fn connect_with(&self, app_id: &str, app_secret: &str, domain: Domain) -> Result<Value> {
        let (token, expire_secs) =
            fetch_token(&self.http, domain.base_url(), app_id, app_secret).await?;
        let account = Account {
            app_id: app_id.to_string(),
            domain,
            added_at: crate::util::now_ms(),
        };

        // 先写 Keychain，再落非敏感元数据；文件写失败就回滚 Keychain。
        let secret_store = Self::secret_store(app_id)?;
        secret_store.set_named(app_secret)?;
        let mut guard = self
            .file
            .lock()
            .map_err(|_| Error::store("IM 状态锁已损坏"))?;
        let mut next = guard.clone();
        next.account = Some(account.clone());
        if let Err(e) = self.persist(&next) {
            let _ = secret_store.delete_named();
            return Err(e);
        }
        *guard = next;
        if let Ok(mut cache) = self.token.lock() {
            *cache = Some(CachedToken {
                app_id: app_id.to_string(),
                token,
                expires_at: crate::util::now_ms() + expire_secs * 1000,
            });
        }
        Ok(json!({
            "provider": "feishu",
            "connected": true,
            "account": account,
        }))
    }

    /// 断开：先移除元数据，再删 Keychain（删失败不回滚连接状态，避免卡死）。
    pub fn disconnect(&self) -> Result<Value> {
        let mut guard = self
            .file
            .lock()
            .map_err(|_| Error::store("IM 状态锁已损坏"))?;
        let previous = guard.account.clone();
        let mut next = guard.clone();
        next.account = None;
        self.persist(&next)?;
        *guard = next;
        if let Some(account) = previous {
            if let Err(e) = Self::secret_store(&account.app_id)?.delete_named() {
                tracing::warn!(target: "pally::im", error = %e, "删除飞书 Keychain 条目失败");
            }
        }
        if let Ok(mut cache) = self.token.lock() {
            *cache = None;
        }
        Ok(json!({ "provider": "feishu", "connected": false }))
    }

    async fn client(&self) -> Result<FeishuClient> {
        let account = self
            .account()
            .ok_or_else(|| Error::config("飞书未连接：先在通讯页填写 App ID / Secret"))?;
        let secret = self
            .read_secret(&account)?
            .ok_or_else(|| Error::config("飞书凭据不在 Keychain 中，请重新连接"))?;
        let cached = self.token.lock().ok().and_then(|c| c.clone()).filter(|c| {
            c.app_id == account.app_id && c.expires_at > crate::util::now_ms() + 60_000
        });
        let (token, expires_at) = if let Some(cached) = cached {
            (cached.token, cached.expires_at)
        } else {
            let (token, expire_secs) = fetch_token(
                &self.http,
                account.domain.base_url(),
                &account.app_id,
                &secret,
            )
            .await?;
            let expires_at = crate::util::now_ms() + expire_secs * 1000;
            if let Ok(mut cache) = self.token.lock() {
                *cache = Some(CachedToken {
                    app_id: account.app_id.clone(),
                    token: token.clone(),
                    expires_at,
                });
            }
            (token, expires_at)
        };
        let _ = expires_at;
        Ok(FeishuClient {
            base: account.domain.base_url().to_string(),
            token,
            http: self.http.clone(),
        })
    }

    pub async fn chats(&self, page_token: Option<&str>) -> Result<Value> {
        let client = self.client().await?;
        let data = client.list_chats(page_token).await?;
        let chats: Vec<Chat> = data["items"]
            .as_array()
            .map(|items| items.iter().filter_map(normalize_chat).collect())
            .unwrap_or_default();
        Ok(json!({
            "chats": chats,
            "has_more": data["has_more"].as_bool().unwrap_or(false),
            "page_token": data["page_token"].as_str(),
        }))
    }

    pub async fn messages(&self, chat_id: &str, page_token: Option<&str>) -> Result<Value> {
        let chat_id = chat_id.trim();
        if chat_id.is_empty() {
            return Err(Error::config("缺少会话 ID"));
        }
        let client = self.client().await?;
        let data = client.list_messages(chat_id, page_token).await?;
        let mut messages: Vec<Message> = data["items"]
            .as_array()
            .map(|items| {
                items
                    .iter()
                    .filter_map(|item| normalize_message(item, chat_id))
                    .collect()
            })
            .unwrap_or_default();
        // 飞书按时间倒序返回；界面从旧到新读。
        messages.reverse();
        Ok(json!({
            "messages": messages,
            "has_more": data["has_more"].as_bool().unwrap_or(false),
            "page_token": data["page_token"].as_str(),
        }))
    }

    pub async fn send(&self, chat_id: &str, text: &str) -> Result<Value> {
        let chat_id = chat_id.trim();
        let text = text.trim();
        if chat_id.is_empty() {
            return Err(Error::config("缺少会话 ID"));
        }
        if text.is_empty() {
            return Err(Error::config("消息不能为空"));
        }
        if text.chars().count() > MAX_TEXT_CHARS {
            return Err(Error::config(format!(
                "消息太长：最多 {MAX_TEXT_CHARS} 个字符"
            )));
        }
        let client = self.client().await?;
        let data = client.send_text(chat_id, text).await?;
        Ok(json!({
            "message_id": data["message_id"].as_str(),
            "chat_id": chat_id,
        }))
    }

    fn persist(&self, file: &ImFile) -> Result<()> {
        if let Some(parent) = self.path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(&self.path, serde_json::to_vec_pretty(file)?)?;
        Ok(())
    }

    /// 发起「扫码一键创建飞书应用」（RFC 8628 设备码注册）。
    ///
    /// 注册轮询跑在后台任务里（协议实现来自 larksuite-oapi-sdk-rs 的
    /// `registration` 模块，轮询节奏 / slow_down / 过期都由它管理）；本方法
    /// 立刻返回，二维码等快照经 [`Self::scan_phase`] 读。重新发起 = abort
    /// 上一次任务（同 `oauth_task` 的先发起先取消做法）。
    pub fn scan_start(self: Arc<Self>) -> Result<()> {
        {
            let mut slot = self
                .scan
                .lock()
                .map_err(|_| Error::store("IM 状态锁已损坏"))?;
            if let Some(prev) = slot.take() {
                prev.task.abort();
            }
        }
        let phase = Arc::new(Mutex::new(ScanPhase::Starting));
        let phase_for_qr = Arc::clone(&phase);
        let phase_for_task = Arc::clone(&phase);
        let manager = Arc::clone(&self);
        let handle = tokio::task::spawn(async move {
            let phase = phase_for_task;
            use larksuite_oapi_sdk_rs::registration::{register_app, Options};

            let outcome = register_app(Options {
                // 空串 = SDK 默认账号域（accounts.feishu.cn / accounts.larksuite.com）。
                source: "pally".into(),
                domain: String::new(),
                lark_domain: String::new(),
                app_preset: None,
                addons: None,
                create_only: false,
                app_id: String::new(),
                on_qr_code: Box::new(move |info| {
                    if let Ok(mut guard) = phase_for_qr.lock() {
                        *guard = ScanPhase::QrReady {
                            qr_url: info.url.clone(),
                            expire_in_secs: info.expire_in,
                        };
                    }
                }),
                // slow_down / domain_switched 只是节奏提示，SDK 内部已处理；不进状态机。
                on_status_change: None,
            })
            .await;
            match outcome {
                Ok(cred) => {
                    let domain = match cred.user_info.as_ref().map(|u| u.tenant_brand.as_str()) {
                        Some("lark") => Domain::Lark,
                        _ => Domain::Feishu,
                    };
                    let result = manager
                        .connect_with(&cred.client_id, &cred.client_secret, domain)
                        .await;
                    if let Ok(mut guard) = phase.lock() {
                        *guard = match result {
                            Ok(_) => ScanPhase::Connected,
                            Err(e) => ScanPhase::Failed {
                                message: e.to_string(),
                            },
                        };
                    }
                }
                Err(e) => {
                    // 终态错误统一包在 LarkError::Registration 里；把官方错误码
                    // 翻成给人看的话，其余原样透出。
                    let raw = e.to_string();
                    let message = if raw.contains("access_denied") {
                        "你在飞书里拒绝了授权".to_string()
                    } else if raw.contains("expired_token") {
                        "二维码已过期，请重新发起".to_string()
                    } else {
                        raw
                    };
                    if let Ok(mut guard) = phase.lock() {
                        *guard = ScanPhase::Failed { message };
                    }
                }
            }
        });
        let mut slot = self
            .scan
            .lock()
            .map_err(|_| Error::store("IM 状态锁已损坏"))?;
        *slot = Some(ScanSession {
            phase,
            task: handle.abort_handle(),
        });
        Ok(())
    }

    /// 读扫码会话快照（本地内存读，无外呼）。
    pub fn scan_phase(&self) -> Result<ScanPhase> {
        let guard = self
            .scan
            .lock()
            .map_err(|_| Error::store("IM 状态锁已损坏"))?;
        match guard.as_ref() {
            Some(session) => session
                .phase
                .lock()
                .map(|p| p.clone())
                .map_err(|_| Error::store("扫码会话锁已损坏")),
            None => Ok(ScanPhase::Failed {
                message: "扫码会话不存在，请重新发起".into(),
            }),
        }
    }

    /// 取消扫码会话：停掉后台注册任务（弹窗关闭 / 断开时调用）。
    pub fn scan_cancel(&self) -> Result<()> {
        if let Some(session) = self
            .scan
            .lock()
            .map_err(|_| Error::store("IM 状态锁已损坏"))?
            .take()
        {
            session.task.abort();
        }
        Ok(())
    }
}

impl FeishuClient {
    async fn list_chats(&self, page_token: Option<&str>) -> Result<Value> {
        let mut request = self.http.get(format!("{}{CHATS_PATH}", self.base)).query(&[
            ("page_size", PAGE_SIZE.to_string()),
            ("user_id_type", "open_id".to_string()),
        ]);
        if let Some(token) = page_token.filter(|t| !t.trim().is_empty()) {
            request = request.query(&[("page_token", token)]);
        }
        self.get(request).await
    }

    async fn list_messages(&self, chat_id: &str, page_token: Option<&str>) -> Result<Value> {
        let mut request = self
            .http
            .get(format!("{}{MESSAGES_PATH}", self.base))
            .query(&[
                ("container_id_type", "chat".to_string()),
                ("container_id", chat_id.to_string()),
                ("page_size", PAGE_SIZE.to_string()),
                ("sort_type", "ByCreateTimeDesc".to_string()),
            ]);
        if let Some(token) = page_token.filter(|t| !t.trim().is_empty()) {
            request = request.query(&[("page_token", token)]);
        }
        self.get(request).await
    }

    async fn send_text(&self, chat_id: &str, text: &str) -> Result<Value> {
        let content = serde_json::to_string(&json!({ "text": text }))?;
        let response = self
            .http
            .post(format!("{}{MESSAGES_PATH}", self.base))
            .query(&[("receive_id_type", "chat_id")])
            .bearer_auth(&self.token)
            .json(&json!({
                "receive_id": chat_id,
                "msg_type": "text",
                "content": content,
            }))
            .send()
            .await
            .map_err(|e| Error::config(format!("飞书发送失败：{e}")))?;
        parse_envelope(response).await
    }

    async fn get(&self, request: reqwest::RequestBuilder) -> Result<Value> {
        let response = request
            .bearer_auth(&self.token)
            .send()
            .await
            .map_err(|e| Error::config(format!("飞书请求失败：{e}")))?;
        parse_envelope(response).await
    }
}

async fn fetch_token(
    http: &reqwest::Client,
    base: &str,
    app_id: &str,
    app_secret: &str,
) -> Result<(String, i64)> {
    let response = http
        .post(format!("{base}{TOKEN_PATH}"))
        .json(&json!({ "app_id": app_id, "app_secret": app_secret }))
        .send()
        .await
        .map_err(|e| Error::config(format!("飞书授权请求失败：{e}")))?;
    let value = parse_envelope(response).await?;
    let token = value["tenant_access_token"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| Error::config("飞书授权响应缺少 tenant_access_token"))?;
    let expire = value["expire"].as_i64().unwrap_or(7200).max(60);
    Ok((token.to_string(), expire))
}

async fn parse_envelope(response: reqwest::Response) -> Result<Value> {
    let status = response.status();
    let raw = response
        .text()
        .await
        .map_err(|e| Error::config(format!("读取飞书响应失败：{e}")))?;
    let value: Value = serde_json::from_str(&raw)
        .map_err(|e| Error::config(format!("飞书返回了非 JSON 响应（HTTP {status}）：{e}")))?;
    let code = value["code"].as_i64().unwrap_or(0);
    if !status.is_success() || code != 0 {
        let msg = value["msg"].as_str().unwrap_or("未知错误");
        return Err(Error::config(format!(
            "飞书 API 错误（HTTP {status}，code {code}）：{msg}"
        )));
    }
    Ok(value)
}

fn normalize_chat(value: &Value) -> Option<Chat> {
    let chat_id = value["chat_id"].as_str()?.trim();
    if chat_id.is_empty() {
        return None;
    }
    Some(Chat {
        chat_id: chat_id.to_string(),
        name: value["name"]
            .as_str()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("未命名会话")
            .to_string(),
        description: value["description"].as_str().unwrap_or("").to_string(),
        chat_mode: value["chat_mode"].as_str().unwrap_or("").to_string(),
        chat_type: value["chat_type"].as_str().unwrap_or("").to_string(),
        external: value["external"].as_bool().unwrap_or(false),
    })
}

fn normalize_message(value: &Value, fallback_chat: &str) -> Option<Message> {
    let message_id = value["message_id"].as_str()?.trim();
    if message_id.is_empty() {
        return None;
    }
    let msg_type = value["msg_type"].as_str().unwrap_or("unknown");
    let content = value["body"]["content"]
        .as_str()
        .or_else(|| value["content"].as_str())
        .unwrap_or("");
    let sender = &value["sender"];
    let sender_type = sender["sender_type"].as_str().unwrap_or("");
    let outgoing = sender_type == "app";
    let sender_id = sender["id"].as_str().unwrap_or("");
    let sender = if outgoing {
        "机器人".to_string()
    } else {
        short_sender(sender_id)
    };
    Some(Message {
        message_id: message_id.to_string(),
        chat_id: value["chat_id"]
            .as_str()
            .filter(|s| !s.is_empty())
            .unwrap_or(fallback_chat)
            .to_string(),
        sender,
        sender_type: sender_type.to_string(),
        outgoing,
        msg_type: msg_type.to_string(),
        text: extract_text(msg_type, content),
        created_at: value["create_time"]
            .as_str()
            .and_then(|s| s.parse::<i64>().ok())
            .or_else(|| value["create_time"].as_i64())
            .unwrap_or(0),
    })
}

fn short_sender(id: &str) -> String {
    let id = id.trim();
    if id.is_empty() {
        return "用户".to_string();
    }
    let tail: String = id
        .chars()
        .rev()
        .take(6)
        .collect::<String>()
        .chars()
        .rev()
        .collect();
    format!("用户 ·{tail}")
}

/// 从飞书消息 content 里抽出可展示文本。未知类型如实给出占位，不丢消息。
fn extract_text(msg_type: &str, content: &str) -> String {
    let parsed: Value = serde_json::from_str(content).unwrap_or(Value::Null);
    match msg_type {
        "text" => parsed["text"].as_str().unwrap_or("").to_string(),
        "post" => post_text(&parsed),
        "image" => "[图片]".to_string(),
        "file" => parsed["file_name"]
            .as_str()
            .map(|name| format!("[文件] {name}"))
            .unwrap_or_else(|| "[文件]".to_string()),
        "audio" => "[语音]".to_string(),
        "media" => "[视频]".to_string(),
        "sticker" => "[表情]".to_string(),
        "interactive" => "[卡片]".to_string(),
        "share_chat" => "[群名片]".to_string(),
        "share_user" => "[个人名片]".to_string(),
        "system" => parsed["text"].as_str().unwrap_or("[系统消息]").to_string(),
        other => format!("[{other}]"),
    }
}

fn post_text(value: &Value) -> String {
    let mut lines = Vec::new();
    if let Some(title) = value["title"].as_str().filter(|s| !s.trim().is_empty()) {
        lines.push(title.to_string());
    }
    if let Some(paragraphs) = value["content"].as_array() {
        for paragraph in paragraphs {
            let Some(elements) = paragraph.as_array() else {
                continue;
            };
            let mut line = String::new();
            for element in elements {
                match element["tag"].as_str().unwrap_or("") {
                    "text" => line.push_str(element["text"].as_str().unwrap_or("")),
                    "a" => line.push_str(
                        element["text"]
                            .as_str()
                            .or_else(|| element["href"].as_str())
                            .unwrap_or(""),
                    ),
                    "at" => {
                        line.push('@');
                        line.push_str(
                            element["user_name"]
                                .as_str()
                                .or_else(|| element["user_id"].as_str())
                                .unwrap_or("用户"),
                        );
                    }
                    "img" => line.push_str("[图片]"),
                    "media" => line.push_str("[视频]"),
                    "emotion" => line.push_str("[表情]"),
                    _ => {}
                }
            }
            if !line.trim().is_empty() {
                lines.push(line);
            }
        }
    }
    if lines.is_empty() {
        "[富文本消息]".to_string()
    } else {
        lines.join("\n")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::TcpListener;

    #[test]
    fn extracts_text_and_rich_text() {
        assert_eq!(
            extract_text("text", r#"{"text":"你好"}"#),
            "你好".to_string()
        );
        let post = r#"{"title":"标题","content":[[{"tag":"text","text":"第一段"},{"tag":"a","text":"链接"}],[{"tag":"at","user_name":"小明","user_id":"u1"}]]}"#;
        assert_eq!(extract_text("post", post), "标题\n第一段链接\n@小明");
        assert_eq!(extract_text("image", "{}"), "[图片]");
        assert_eq!(extract_text("unknown_type", "{}"), "[unknown_type]");
    }

    #[test]
    fn normalizes_message_sender_and_time() {
        let value = json!({
            "message_id": "om_1",
            "msg_type": "text",
            "create_time": "1700000000000",
            "body": { "content": "{\"text\":\"hi\"}" },
            "sender": { "id": "ou_abcdef123456", "sender_type": "user" }
        });
        let message = normalize_message(&value, "oc_1").unwrap();
        assert_eq!(message.chat_id, "oc_1");
        assert_eq!(message.sender, "用户 ·123456");
        assert!(!message.outgoing);
        assert_eq!(message.created_at, 1_700_000_000_000);
        assert_eq!(message.text, "hi");
    }

    #[test]
    fn domain_parses_and_maps_base_urls() {
        assert_eq!(Domain::parse(""), Some(Domain::Feishu));
        assert_eq!(Domain::parse("LARK"), Some(Domain::Lark));
        assert_eq!(Domain::parse("wechat"), None);
        assert!(Domain::Feishu.base_url().contains("feishu.cn"));
        assert!(Domain::Lark.base_url().contains("larksuite.com"));
    }

    /// 起一个顺序应答的本地 HTTP 服务：每个请求核对路径前缀，返回固定 JSON。
    fn mock_server(responses: Vec<(&'static str, &'static str)>) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            for (expected_path, body) in responses {
                let (mut stream, _) = listener.accept().unwrap();
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut request_line = String::new();
                reader.read_line(&mut request_line).unwrap();
                assert!(
                    request_line.contains(expected_path),
                    "expected {expected_path}, got {request_line}"
                );
                let mut content_length = 0usize;
                loop {
                    let mut line = String::new();
                    reader.read_line(&mut line).unwrap();
                    if line == "\r\n" || line.is_empty() {
                        break;
                    }
                    if let Some(raw) = line.strip_prefix("content-length:") {
                        content_length = raw.trim().parse().unwrap_or(0);
                    } else if let Some(raw) = line.strip_prefix("Content-Length:") {
                        content_length = raw.trim().parse().unwrap_or(0);
                    }
                }
                if content_length > 0 {
                    let mut buf = vec![0u8; content_length];
                    reader.read_exact(&mut buf).unwrap();
                }
                let response = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                stream.write_all(response.as_bytes()).unwrap();
            }
        });
        format!("http://{addr}")
    }

    #[tokio::test]
    async fn talks_to_feishu_http_endpoints() {
        let base = mock_server(vec![
            (
                "/open-apis/auth/v3/tenant_access_token/internal",
                r#"{"code":0,"msg":"ok","tenant_access_token":"t-test","expire":7200}"#,
            ),
            (
                "/open-apis/im/v1/chats",
                r#"{"code":0,"data":{"items":[{"chat_id":"oc_1","name":"项目群","chat_mode":"group","chat_type":"private","external":false}],"has_more":false}}"#,
            ),
            (
                "/open-apis/im/v1/messages",
                r#"{"code":0,"data":{"items":[{"message_id":"om_1","chat_id":"oc_1","msg_type":"text","create_time":"1700000000000","body":{"content":"{\"text\":\"hi\"}"},"sender":{"id":"ou_1","sender_type":"user"}}],"has_more":false}}"#,
            ),
            (
                "/open-apis/im/v1/messages",
                r#"{"code":0,"data":{"message_id":"om_2","chat_id":"oc_1"}}"#,
            ),
        ]);
        let http = reqwest::Client::new();
        let (token, expire) = fetch_token(&http, &base, "cli_test", "secret")
            .await
            .unwrap();
        assert_eq!(token, "t-test");
        assert_eq!(expire, 7200);
        let client = FeishuClient { base, token, http };
        let chats = client.list_chats(None).await.unwrap();
        assert_eq!(chats["data"]["items"][0]["name"], "项目群");
        let messages = client.list_messages("oc_1", None).await.unwrap();
        assert_eq!(messages["data"]["items"][0]["message_id"], "om_1");
        let sent = client.send_text("oc_1", "hello").await.unwrap();
        assert_eq!(sent["data"]["message_id"], "om_2");
    }
}
