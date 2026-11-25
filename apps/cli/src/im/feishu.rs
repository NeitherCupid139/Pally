//! 飞书 / Lark 收发子模块：REST 拉取会话与消息 + 发送 + 扫码一键创建。
//!
//! 收消息 = 官方 REST 拉取（会话列表 / 历史消息）；这与钉钉的「长连接收、
//! 无列表 API」不同，归一化后的对外形状（`Chat` / `Message`）保持一致。

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::{ImManager, Message, Provider, ScanPhase};
use crate::error::{Error, Result};

const TOKEN_PATH: &str = "/open-apis/auth/v3/tenant_access_token/internal";
const CHATS_PATH: &str = "/open-apis/im/v1/chats";
const MESSAGES_PATH: &str = "/open-apis/im/v1/messages";
const PAGE_SIZE: u32 = 50;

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

    pub(crate) fn base_url(self) -> &'static str {
        match self {
            Self::Feishu => "https://open.feishu.cn",
            Self::Lark => "https://open.larksuite.com",
        }
    }
}

struct FeishuClient {
    base: String,
    token: String,
    http: reqwest::Client,
}

/// 会话列表（REST 拉取）。
pub(crate) async fn chats(
    manager: &ImManager,
    provider: Provider,
    page_token: Option<&str>,
) -> Result<Value> {
    let client = client(manager, provider).await?;
    let data = client.list_chats(page_token).await?;
    let chats: Vec<super::Chat> = data["items"]
        .as_array()
        .map(|items| items.iter().filter_map(normalize_chat).collect())
        .unwrap_or_default();
    Ok(json!({
        "chats": chats,
        "has_more": data["has_more"].as_bool().unwrap_or(false),
        "page_token": data["page_token"].as_str(),
    }))
}

/// 历史消息（REST 拉取，按时间倒序返回、界面从旧到新读）。
pub(crate) async fn messages(
    manager: &ImManager,
    provider: Provider,
    chat_id: &str,
    page_token: Option<&str>,
) -> Result<Value> {
    let chat_id = chat_id.trim();
    if chat_id.is_empty() {
        return Err(Error::config("缺少会话 ID"));
    }
    let client = client(manager, provider).await?;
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
    messages.reverse();
    Ok(json!({
        "messages": messages,
        "has_more": data["has_more"].as_bool().unwrap_or(false),
        "page_token": data["page_token"].as_str(),
    }))
}

/// 发送文本。
pub(crate) async fn send(
    manager: &ImManager,
    provider: Provider,
    chat_id: &str,
    text: &str,
) -> Result<Value> {
    let client = client(manager, provider).await?;
    let data = client.send_text(chat_id, text).await?;
    Ok(json!({
        "message_id": data["message_id"].as_str(),
        "chat_id": chat_id,
    }))
}

// ---------------------------------------------------------------------------
// 轮询监听（自动回复的收消息入口）
// ---------------------------------------------------------------------------

/// 轮询间隔（秒）：个人 bot 的会话量级下足够及时，也不至于刷接口限频。
const LISTENER_POLL_SECS: u64 = 8;
/// 一次轮询最多看的会话数（超出只晚看到，不丢——游标按会话记）。
const LISTENER_CHAT_CAP: usize = 30;
/// 每会话一次看回的消息条数（ByCreateTimeDesc 第一页翻成旧→新）。
/// 消息缓存条数上限（与钉钉 / 微信监听同口径）。
const CACHE_MESSAGES: usize = 50;

/// 拉起（或替换）飞书 / Lark 轮询监听任务。游标（每会话最后见过的 create_time）
/// 落 `im-<provider>-<app_id>.syncbuf`，重启接着增量走；首次启动以当前最新消息
/// 为基线，不重放历史。
pub(crate) fn ensure_listener(manager: Arc<ImManager>, provider: Provider) -> Result<()> {
    let account = manager.account(provider).ok_or_else(|| {
        Error::config(format!(
            "{}未连接：先在通讯页填写 App ID / Secret",
            provider.label()
        ))
    })?;
    let existing = manager.stream_slot(provider)?;
    let (conversations, messages) = match existing {
        Some((conversations, messages, _)) => (conversations, messages),
        None => (
            Arc::new(Mutex::new(Vec::new())),
            Arc::new(Mutex::new(HashMap::new())),
        ),
    };
    let task_manager = Arc::clone(&manager);
    let handle = tokio::task::spawn(async move {
        listener_loop(task_manager, provider, account.app_id).await;
    });
    manager.set_stream_slot(
        provider,
        Some(super::StreamSlot {
            task: handle.abort_handle(),
            conversations,
            messages,
            // 飞书 / Lark 发送不需要 context_token 回执，空置。
            context: Arc::new(Mutex::new(HashMap::new())),
        }),
    )
}

/// 永久循环：轮询会话 → 逐会话拉最新消息 → 增量入缓存 → 触发自动回复。
/// 群聊**不**自动回复（REST 拉取拿不到可靠的 @ 信号，避免刷屏）——消息照常
/// 进面板缓存；单聊（p2p）的 text / post 才回。
async fn listener_loop(manager: Arc<ImManager>, provider: Provider, app_id: String) {
    let mut cursors: HashMap<String, i64> = load_cursors(&manager, provider, &app_id);
    // 无游标文件 = 首次启动：本轮只记基线，不触发回复。
    let mut first = cursors.is_empty();
    loop {
        if let Err(e) = poll_once(&manager, provider, &mut cursors, &mut first, &app_id).await {
            tracing::warn!(target: "pally::im", provider = provider.as_str(), error = %e, "飞书/Lark 监听轮询失败");
        }
        tokio::time::sleep(Duration::from_secs(LISTENER_POLL_SECS)).await;
    }
}

async fn poll_once(
    manager: &Arc<ImManager>,
    provider: Provider,
    cursors: &mut HashMap<String, i64>,
    first: &mut bool,
    app_id: &str,
) -> Result<()> {
    let Some((conversations, messages, _)) = manager.stream_slot(provider)? else {
        // 任务已被 abort / 断开连接：静默退出本轮（循环很快随任务终止）。
        return Ok(());
    };
    let client = client(manager, provider).await?;
    let chats_data = client.list_chats(None).await?;
    let chats: Vec<super::Chat> = chats_data["items"]
        .as_array()
        .map(|items| items.iter().filter_map(normalize_chat).collect())
        .unwrap_or_default();
    if let Ok(mut guard) = conversations.lock() {
        *guard = chats.clone();
    }

    for chat in chats.iter().take(LISTENER_CHAT_CAP) {
        let data = match client.list_messages(&chat.chat_id, None).await {
            Ok(data) => data,
            Err(e) => {
                tracing::warn!(target: "pally::im", provider = provider.as_str(), chat = %chat.chat_id, error = %e, "飞书/Lark 拉取会话消息失败");
                continue;
            }
        };
        let mut items: Vec<Message> = data["items"]
            .as_array()
            .map(|items| {
                items
                    .iter()
                    .filter_map(|item| normalize_message(item, &chat.chat_id))
                    .collect()
            })
            .unwrap_or_default();
        items.reverse(); // 倒序（新→旧）翻成旧→新
        let newest_ts = items.iter().map(|m| m.created_at).max().unwrap_or(0);

        if *first {
            // 基线：只记住位置，历史不触发回复。
            let entry = cursors.entry(chat.chat_id.clone()).or_insert(0);
            *entry = (*entry).max(newest_ts);
            continue;
        }
        let cursor = *cursors.get(&chat.chat_id).unwrap_or(&0);
        let fresh: Vec<Message> = items
            .into_iter()
            .filter(|m| m.created_at > cursor && !m.outgoing)
            .collect();

        // 入缓存（message_id 去重，条数照套件口径收敛）。
        if let Ok(mut all) = messages.lock() {
            let list = all.entry(chat.chat_id.clone()).or_default();
            for message in &fresh {
                if list.iter().any(|m| m.message_id == message.message_id) {
                    continue;
                }
                list.push(message.clone());
            }
            let overflow = list.len().saturating_sub(CACHE_MESSAGES);
            list.drain(0..overflow);
        }

        // 触发：单聊 + 真文本（text / post）；一轮多条连发拼成一条提示词，
        // 符合 IM 语义（连着发的几行是一句话）。其余类型（图片等）只进面板。
        let prompt: Vec<Message> = fresh
            .iter()
            .filter(|m| matches!(m.msg_type.as_str(), "text" | "post") && !m.text.trim().is_empty())
            .cloned()
            .collect();
        if chat.chat_mode == "p2p" && !prompt.is_empty() {
            let latest = prompt.last().unwrap().clone();
            let joined = prompt
                .iter()
                .map(|m| m.text.clone())
                .collect::<Vec<_>>()
                .join("\n");
            let merged = Message {
                text: joined,
                ..latest.clone()
            };
            super::autoreply::hook_inbound(manager, provider, &merged);
        }
        cursors.insert(chat.chat_id.clone(), newest_ts.max(cursor));
    }
    *first = false;
    save_cursors(manager, provider, app_id, cursors);
    Ok(())
}

fn cursors_path(manager: &ImManager, provider: Provider, app_id: &str) -> PathBuf {
    manager
        .data_dir()
        .join(format!("im-{}-{app_id}.syncbuf", provider.as_str()))
}

fn load_cursors(manager: &ImManager, provider: Provider, app_id: &str) -> HashMap<String, i64> {
    serde_json::from_str(
        &std::fs::read_to_string(cursors_path(manager, provider, app_id)).unwrap_or_default(),
    )
    .unwrap_or_default()
}

fn save_cursors(
    manager: &ImManager,
    provider: Provider,
    app_id: &str,
    cursors: &HashMap<String, i64>,
) {
    if let Ok(body) = serde_json::to_string(cursors) {
        let _ = std::fs::write(cursors_path(manager, provider, app_id), body);
    }
}

/// 组装已授权的 REST 客户端：元数据在、Keychain 有 secret、token 缓存未过期。
async fn client(manager: &ImManager, provider: Provider) -> Result<FeishuClient> {
    let label = provider.label();
    let account = manager
        .account(provider)
        .ok_or_else(|| Error::config(format!("{label}未连接：先在通讯页填写 App ID / Secret")))?;
    let secret = manager
        .read_secret(provider, &account)?
        .ok_or_else(|| Error::config(format!("{label}凭据不在 Keychain 中，请重新连接")))?;
    let domain = account.domain.unwrap_or(match provider {
        Provider::Lark => Domain::Lark,
        _ => Domain::Feishu,
    });
    let cached = manager.cached_token(provider, &account.app_id);
    let token = if let Some((token, _)) = cached {
        token
    } else {
        let (token, expire_secs) =
            fetch_token(manager.http(), domain.base_url(), &account.app_id, &secret).await?;
        manager.cache_token(provider, &account.app_id, token.clone(), expire_secs);
        token
    };
    Ok(FeishuClient {
        base: domain.base_url().to_string(),
        token,
        http: manager.http().clone(),
    })
}

pub(crate) async fn fetch_token(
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

fn normalize_chat(value: &Value) -> Option<super::Chat> {
    let chat_id = value["chat_id"].as_str()?.trim();
    if chat_id.is_empty() {
        return None;
    }
    Some(super::Chat {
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
        cached: false,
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

/// 发起「扫码一键创建飞书 / Lark 应用」（RFC 8628 设备码注册）。
///
/// 协议实现来自 larksuite-oapi-sdk-rs 的 `registration` 模块，轮询节奏 /
/// slow_down / 过期都由它管理；凭据回填走 manager 的统一 connect 路径。
pub(crate) fn spawn_scan(
    manager: Arc<ImManager>,
    provider: Provider,
    phase: Arc<Mutex<ScanPhase>>,
) -> tokio::task::AbortHandle {
    let phase_for_qr = Arc::clone(&phase);
    let phase_for_task = Arc::clone(&phase);
    tokio::task::spawn(async move {
        let phase = phase_for_task;
        use larksuite_oapi_sdk_rs::registration::{register_app, Options};

        let outcome = register_app(Options {
            // 空串 = SDK 默认飞书国内域；Lark 国际版显式指定 accounts.larksuite.com。
            source: "pally".into(),
            domain: match provider {
                Provider::Lark => "https://accounts.larksuite.com".into(),
                _ => String::new(),
            },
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
                let domain = match provider {
                    Provider::Lark => Domain::Lark,
                    _ => match cred.user_info.as_ref().map(|u| u.tenant_brand.as_str()) {
                        Some("lark") => Domain::Lark,
                        _ => Domain::Feishu,
                    },
                };
                let result = manager
                    .connect(
                        provider,
                        &cred.client_id,
                        &cred.client_secret,
                        None,
                        Some(domain),
                    )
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
                    format!("你在{}里拒绝了授权", provider.label())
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
    })
    .abort_handle()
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
