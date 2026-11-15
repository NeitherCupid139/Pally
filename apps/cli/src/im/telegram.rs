//! Telegram Bot API 收发子模块：getUpdates 长轮询收消息 + sendMessage 发送。
//!
//! 与微信同款长轮询形状（游标落盘断点续收），与钉钉同款「无列表 API——会话
//! 只来自已收消息（进程内缓存，重启清空）」。凭据只有一枚 Bot Token
//! （@BotFather 签发，永不过期）；连接时经 `getMe` 验证并回填 @username。
//! 自动回复语义：单聊必回；群聊只在消息 @机器人 时回（实体里解析到
//! bot username）——群聊里其他消息只进面板缓存。

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{json, Value};

use super::autoreply;
use super::{ImManager, Message, Provider};
use crate::error::{Error, Result};

const API_BASE: &str = "https://api.telegram.org";
/// getUpdates 长轮询时长（秒）；请求超时要覆盖共享 client 的 20s 默认。
const LONG_POLL_SECS: u64 = 25;
const SEND_SECS: u64 = 15;
/// Telegram 单条正文上限（sendMessage 的硬限制）；超出按它分条发送。
pub(crate) const TG_TEXT_CHARS: usize = 4096;
/// 会话 / 消息缓存条数上限（与钉钉 / 微信监听同口径）。
const CACHE_CONVERSATIONS: usize = 20;
const CACHE_MESSAGES: usize = 50;

type ConversationCache = Arc<Mutex<Vec<super::Chat>>>;
type MessageCache = Arc<Mutex<HashMap<String, Vec<Message>>>>;

// ---------------------------------------------------------------------------
// 连接校验（getMe）与发送（sendMessage）
// ---------------------------------------------------------------------------

/// getMe 返回的机器人身份。
pub(crate) struct BotMe {
    pub username: Option<String>,
}

/// 校验 Bot Token 并解析机器人身份；无效 token 原样报错（不落任何状态）。
pub(crate) async fn get_me(http: &reqwest::Client, token: &str) -> Result<BotMe> {
    let value = api_call(http, token, "getMe", &json!({}), SEND_SECS).await?;
    let result = &value["result"];
    Ok(BotMe {
        username: result["username"].as_str().map(str::to_string),
    })
}

/// 发送文本；超 4096 字按 Telegram 上限分条（顺序发送，不重排）。
pub(crate) async fn send(manager: &ImManager, chat_id: &str, text: &str) -> Result<Value> {
    let account = manager
        .account(Provider::Telegram)
        .ok_or_else(|| Error::config("Telegram 未连接：先在通讯页填写 Bot Token"))?;
    let token = manager
        .read_secret(Provider::Telegram, &account)?
        .ok_or_else(|| Error::config("Telegram 凭据不在 Keychain 中，请重新连接"))?;
    let http = manager.http().clone();
    let chunks: Vec<String> = {
        let mut rest = text.to_string();
        let mut out = Vec::new();
        while rest.chars().count() > TG_TEXT_CHARS {
            let split: String = rest.chars().take(TG_TEXT_CHARS).collect();
            out.push(split);
            rest = rest.chars().skip(TG_TEXT_CHARS).collect();
        }
        out.push(rest);
        out
    };
    let mut last = Value::Null;
    for chunk in &chunks {
        last = api_call(
            &http,
            &token,
            "sendMessage",
            &json!({ "chat_id": chat_id, "text": chunk }),
            SEND_SECS,
        )
        .await?;
    }
    Ok(json!({
        "message_id": last["result"]["message_id"].as_i64(),
        "chat_id": chat_id,
        "chunks": chunks.len(),
    }))
}

async fn api_call(
    http: &reqwest::Client,
    token: &str,
    method: &str,
    body: &Value,
    timeout_secs: u64,
) -> Result<Value> {
    let response = http
        .post(format!("{API_BASE}/bot{token}/{method}"))
        .timeout(Duration::from_secs(timeout_secs))
        .json(body)
        .send()
        .await
        .map_err(|e| Error::config(format!("Telegram {method} 请求失败：{e}")))?;
    let raw = response
        .text()
        .await
        .map_err(|e| Error::config(format!("读取 Telegram 响应失败：{e}")))?;
    let value: Value = serde_json::from_str(&raw)
        .map_err(|e| Error::config(format!("Telegram 返回了非 JSON 响应：{e}")))?;
    if value["ok"].as_bool() != Some(true) {
        let description = value["description"].as_str().unwrap_or("未知错误");
        // 401/404 = token 失效或 Bot Token 格式不对：给人看的话，不透参数。
        return Err(Error::config(format!("Telegram API 错误：{description}")));
    }
    Ok(value)
}

// ---------------------------------------------------------------------------
// getUpdates 长轮询监听（自动回复的收消息入口）
// ---------------------------------------------------------------------------

/// 拉起（或替换）Telegram 监听任务。游标（update offset）落
/// `im-telegram-<app_id>.syncbuf`，重启接着增量走；会话 / 消息缓存尽量沿用。
pub(crate) fn ensure_listener(manager: Arc<ImManager>) -> Result<()> {
    let account = manager
        .account(Provider::Telegram)
        .ok_or_else(|| Error::config("Telegram 未连接：先在通讯页填写 Bot Token"))?;
    let secret = manager
        .read_secret(Provider::Telegram, &account)?
        .ok_or_else(|| Error::config("Telegram 凭据不在 Keychain 中，请重新连接"))?;
    let existing = manager.stream_slot(Provider::Telegram)?;
    let (conversations, messages) = match existing {
        Some((conversations, messages, _)) => (conversations, messages),
        None => (
            Arc::new(Mutex::new(Vec::new())),
            Arc::new(Mutex::new(HashMap::new())),
        ),
    };
    let offset = load_offset(&manager, &account.app_id);
    let task_manager = Arc::clone(&manager);
    let task_caches: super::StreamCaches = (
        Arc::clone(&conversations),
        Arc::clone(&messages),
        Arc::new(Mutex::new(HashMap::new())),
    );
    let handle = tokio::task::spawn(async move {
        listener_loop(task_manager, secret, account.app_id, offset, task_caches).await;
    });
    manager.set_stream_slot(
        Provider::Telegram,
        Some(super::StreamSlot {
            task: handle.abort_handle(),
            conversations,
            messages,
            // Telegram 发送不需要 context_token 回执，空置。
            context: Arc::new(Mutex::new(HashMap::new())),
        }),
    )
}

/// 永久循环：长轮询 getUpdates 直到任务被 abort / 断开连接。
/// 失败退避照微信口径：2s × 2 后放大到 30s；401（token 失效）等 60s。
async fn listener_loop(
    manager: Arc<ImManager>,
    token: String,
    app_id: String,
    mut offset: i64,
    caches: super::StreamCaches,
) {
    let (conversations, messages, _) = caches;
    let http = manager.http().clone();
    // 群聊 @ 提及按 bot username 判（连接时经 getMe 回填到 Account.app_id）。
    let bot_username = manager
        .account(Provider::Telegram)
        .and_then(|a| a.app_id.strip_prefix('@').map(str::to_string))
        .unwrap_or_default();
    let mut failures = 0usize;
    loop {
        let request = json!({
            "offset": offset,
            "timeout": LONG_POLL_SECS,
            // 只订阅文本载体：其余类型（贴纸 / 语音等）不进面板也不触发回复。
            "allowed_updates": ["message"],
        });
        let outcome = api_call(&http, &token, "getUpdates", &request, LONG_POLL_SECS + 5).await;
        match outcome {
            Ok(value) => {
                failures = 0;
                if let Some(updates) = value["result"].as_array() {
                    for update in updates {
                        offset = offset.max(update["update_id"].as_i64().unwrap_or(0) + 1);
                        let payload = &update["message"];
                        if let Some(message) = normalize_message(payload) {
                            // 触发闸门：单聊恒可回；群聊只在 @机器人 时回。
                            let triggerable = is_triggerable(payload, &bot_username);
                            if let Some(message) =
                                cache_bot_message(&conversations, &messages, message, triggerable)
                            {
                                // 绑定了助理就自动回复（未绑定 = 面板手动模式）。
                                autoreply::hook_inbound(&manager, Provider::Telegram, &message);
                            }
                        }
                    }
                    save_offset(&manager, &app_id, offset);
                }
            }
            Err(e) => {
                failures += 1;
                let stale = e.to_string().contains("Unauthorized");
                if stale {
                    tracing::warn!(
                        target: "pally::im",
                        "Telegram bot token 已失效，1 分钟后重试（重新连接可立即恢复）"
                    );
                    tokio::time::sleep(Duration::from_secs(60)).await;
                    continue;
                }
                tracing::warn!(target: "pally::im", error = %e, "Telegram getUpdates 失败");
                let delay = if failures >= 3 {
                    failures = 0;
                    30
                } else {
                    2
                };
                tokio::time::sleep(Duration::from_secs(delay)).await;
            }
        }
    }
}

/// getUpdates 的一条 update → 归一化消息。群聊里未 @ 机器人的消息带
/// `reply_to_group` 标记由调用方决定去留——这里直接返回，过滤在缓存/触发处。
fn normalize_message(value: &Value) -> Option<Message> {
    let message_id = value["message_id"].as_i64()?;
    let chat = &value["chat"];
    let chat_id = chat["id"].as_i64()?.to_string();
    // 只收文本载体：其余类型如实给占位文案（不触发回复）。
    let (msg_type, text) = match value["text"].as_str() {
        Some(text) => ("text", text.trim().to_string()),
        None => ("photo", format!("[图片] {}", value["caption"].as_str()?)),
    };
    let from = &value["from"];
    let sender = from["username"]
        .as_str()
        .map(|u| format!("@{u}"))
        .or_else(|| from["first_name"].as_str().map(str::to_string))
        .unwrap_or_else(|| "Telegram 用户".to_string());
    Some(Message {
        message_id: message_id.to_string(),
        chat_id,
        sender,
        sender_type: "user".to_string(),
        // getUpdates 不回显自己发出的消息；恒为入站。
        outgoing: false,
        msg_type: msg_type.to_string(),
        text,
        created_at: value["date"].as_i64().unwrap_or(0) * 1000,
    })
}

/// 触发闸门：单聊（private）恒可回；群聊只在实体 mention 命中 bot username
/// 时回（bot username 来自连接时 getMe 回填的 Account.app_id）。
fn is_triggerable(value: &Value, bot_username: &str) -> bool {
    let chat_type = value["chat"]["type"].as_str().unwrap_or("private");
    if chat_type == "private" {
        return true;
    }
    let Some(text) = value["text"].as_str() else {
        return false;
    };
    if bot_username.is_empty() {
        return false;
    }
    value["entities"]
        .as_array()
        .map(|entities| {
            entities.iter().any(|entity| {
                entity["type"].as_str() == Some("mention")
                    && text
                        .get(entity["offset"].as_i64().unwrap_or(0) as usize..)
                        .map(|slice| {
                            slice
                                .to_lowercase()
                                .starts_with(&format!("@{}", bot_username.to_lowercase()))
                        })
                        .unwrap_or(false)
            })
        })
        .unwrap_or(false)
}

/// 把一条入站消息入缓存（msg_id 去重）；返回**新插入**的消息——仅当
/// `triggerable`（单聊，或群聊已 @ 机器人）；未 @ 的只进缓存，不触发自动回复。
fn cache_bot_message(
    conversations: &ConversationCache,
    messages: &MessageCache,
    message: Message,
    triggerable: bool,
) -> Option<Message> {
    let chat_id = message.chat_id.clone();
    let is_group = message.chat_id.starts_with('-');
    let msg_id = message.message_id.clone();
    let inserted = if let Ok(mut all) = messages.lock() {
        let list = all.entry(chat_id.clone()).or_default();
        if !msg_id.is_empty() && list.iter().any(|m| m.message_id == msg_id) {
            None
        } else {
            list.push(message.clone());
            let overflow = list.len().saturating_sub(CACHE_MESSAGES);
            list.drain(0..overflow);
            Some(message)
        }
    } else {
        None
    };
    inserted.as_ref()?;
    if let Ok(mut convs) = conversations.lock() {
        if let Some(pos) = convs.iter().position(|c| c.chat_id == chat_id) {
            let chat = convs.remove(pos);
            convs.insert(0, chat);
        } else {
            convs.insert(
                0,
                super::Chat {
                    chat_id,
                    name: if is_group {
                        "群聊"
                    } else {
                        "Telegram 用户"
                    }
                    .to_string(),
                    description: String::new(),
                    chat_mode: if is_group { "group" } else { "p2p" }.to_string(),
                    chat_type: if is_group { "group" } else { "single" }.to_string(),
                    external: false,
                    cached: true,
                },
            );
            convs.truncate(CACHE_CONVERSATIONS);
        }
    }
    // 触发闸门由调用方按单聊 / @ 提及判定。
    triggerable.then_some(inserted.unwrap())
}

// ---------------------------------------------------------------------------
// 会话 / 消息（进程内缓存；Bot API 无列表 API）
// ---------------------------------------------------------------------------

fn caches(manager: &ImManager) -> Result<(ConversationCache, MessageCache)> {
    manager
        .stream_slot(Provider::Telegram)?
        .map(|(conversations, messages, _)| (conversations, messages))
        .ok_or_else(|| Error::config("Telegram 未连接：先在通讯页填写 Bot Token"))
}

pub(crate) fn chats(manager: &ImManager) -> Result<Value> {
    let (conversations, _) = caches(manager)?;
    let guard = conversations
        .lock()
        .map_err(|_| Error::store("Telegram 会话缓存锁已损坏"))?;
    Ok(json!({
        "chats": guard.iter().collect::<Vec<_>>(),
        "has_more": false,
        "page_token": Value::Null,
    }))
}

pub(crate) fn messages(manager: &ImManager, chat_id: &str) -> Result<Value> {
    let (_, messages) = caches(manager)?;
    let guard = messages
        .lock()
        .map_err(|_| Error::store("Telegram 消息缓存锁已损坏"))?;
    let rows = guard.get(chat_id).cloned().unwrap_or_default();
    Ok(json!({ "messages": rows, "has_more": false, "page_token": Value::Null }))
}

// ---------------------------------------------------------------------------
// 游标落盘（update offset；仿微信 syncbuf）
// ---------------------------------------------------------------------------

fn offset_path(manager: &ImManager, app_id: &str) -> PathBuf {
    let safe = app_id.replace(['/', '\\'], "_");
    manager
        .data_dir()
        .join(format!("im-telegram-{safe}.syncbuf"))
}

fn load_offset(manager: &ImManager, app_id: &str) -> i64 {
    std::fs::read_to_string(offset_path(manager, app_id))
        .ok()
        .and_then(|raw| raw.trim().parse().ok())
        .unwrap_or(0)
}

fn save_offset(manager: &ImManager, app_id: &str, offset: i64) {
    let _ = std::fs::write(offset_path(manager, app_id), offset.to_string());
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_private_text_message() {
        let value = json!({
            "message_id": 41,
            "from": { "id": 7, "username": "alice", "first_name": "Alice" },
            "chat": { "id": 7, "type": "private" },
            "date": 1_700_000_000,
            "text": "你好"
        });
        let message = normalize_message(&value).unwrap();
        assert_eq!(message.chat_id, "7");
        assert_eq!(message.sender, "@alice");
        assert_eq!(message.text, "你好");
        assert!(!message.outgoing);
        assert!(is_triggerable(&value, "pally_bot"), "单聊恒可触发");
        assert_eq!(message.created_at, 1_700_000_000_000);
    }

    #[test]
    fn group_mention_requires_bot_username_entity() {
        let base = json!({
            "message_id": 42,
            "from": { "id": 8, "first_name": "Bob" },
            "chat": { "id": -100123, "type": "group" },
            "date": 1_700_000_000,
            "text": "随便说一句"
        });
        // 未 @：可缓存，不可触发。
        assert!(!is_triggerable(&base, "pally_bot"));
        // @ 对象不是这个 bot：同样不触发。
        let other = json!({
            "message_id": 43,
            "from": { "id": 8, "first_name": "Bob" },
            "chat": { "id": -100123, "type": "group" },
            "date": 1_700_000_000,
            "text": "@someone 在吗",
            "entities": [{ "offset": 0, "length": 8, "type": "mention" }],
        });
        assert!(!is_triggerable(&other, "pally_bot"));
        // @ 这个 bot：触发。
        let hit = json!({
            "message_id": 44,
            "from": { "id": 8, "first_name": "Bob" },
            "chat": { "id": -100123, "type": "group" },
            "date": 1_700_000_000,
            "text": "@pally_bot 查下天气",
            "entities": [{ "offset": 0, "length": 10, "type": "mention" }],
        });
        assert!(is_triggerable(&hit, "pally_bot"));
    }

    #[test]
    fn cache_only_triggers_mentioned_or_private() {
        let conversations: ConversationCache = Arc::new(Mutex::new(Vec::new()));
        let messages: MessageCache = Arc::new(Mutex::new(HashMap::new()));
        // 群聊未 @：缓存有，钩子不触发（返回 None）。
        let plain = Message {
            message_id: "1".into(),
            chat_id: "-100".into(),
            sender: "bob".into(),
            sender_type: "user".into(),
            outgoing: false,
            msg_type: "text".into(),
            text: "hello".into(),
            created_at: 0,
        };
        assert!(cache_bot_message(&conversations, &messages, plain, false).is_none());
        // 单聊：返回消息，触发钩子。
        let private = Message {
            message_id: "2".into(),
            chat_id: "7".into(),
            sender: "alice".into(),
            sender_type: "user".into(),
            outgoing: false,
            msg_type: "text".into(),
            text: "hi".into(),
            created_at: 0,
        };
        assert!(cache_bot_message(&conversations, &messages, private, true).is_some());
        // 重复 id：去重，不二次触发。
        let dup = Message {
            message_id: "2".into(),
            chat_id: "7".into(),
            sender: "alice".into(),
            sender_type: "user".into(),
            outgoing: false,
            msg_type: "text".into(),
            text: "hi".into(),
            created_at: 0,
        };
        assert!(cache_bot_message(&conversations, &messages, dup, true).is_none());
    }

    #[test]
    fn provider_parse_covers_new_channels() {
        assert_eq!(Provider::parse("telegram"), Some(Provider::Telegram));
        assert_eq!(Provider::parse("SLACK"), Some(Provider::Slack));
        assert!(!Provider::Telegram.supports_scan());
        assert!(!Provider::Slack.supports_scan());
        assert_eq!(Provider::Telegram.as_str(), "telegram");
        assert_eq!(Provider::Slack.label(), "Slack");
    }
}
