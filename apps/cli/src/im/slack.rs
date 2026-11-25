//! Slack 收发子模块：Socket Mode（WSS，不需要公网 webhook）收消息 +
//! chat.postMessage 发送。
//!
//! 凭据两枚：xoxb bot token（调 Web API）+ xapp app-level token（Socket Mode
//! 握手），打包成一个 JSON blob 存单一 Keychain 条目（persist / disconnect /
//! status 零改动）。会话无列表 API——只来自已收到的事件（进程内缓存，重启
//! 清空，仿钉钉）。自动回复语义：单聊（message.im）必回；频道 / 群组只在
//! `app_mention`（@机器人）时回——普通频道消息只进面板缓存。

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use futures::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio_tungstenite::tungstenite::Message as WsMessage;

use super::autoreply;
use super::{ImManager, Message, Provider};
use crate::error::{Error, Result};

const API_BASE: &str = "https://slack.com/api";
const CONNECTIONS_OPEN_PATH: &str = "apps.connections.open";
const POST_MESSAGE_PATH: &str = "chat.postMessage";
const AUTH_TEST_PATH: &str = "auth.test";
const API_SECS: u64 = 15;
/// Socket Mode 的 WSS URL 有效期有限：单次连接超过这个时长主动重连。
const SOCKET_TTL_SECS: u64 = 30 * 60;
/// 会话 / 消息缓存条数上限（与钉钉 / 微信监听同口径）。
const CACHE_CONVERSATIONS: usize = 20;
const CACHE_MESSAGES: usize = 50;

// ---------------------------------------------------------------------------
// 凭据（两枚 token 打包成 blob 存单一 Keychain 条目）
// ---------------------------------------------------------------------------

struct Tokens {
    /// xoxb-…：Web API（发送 / auth.test）。
    bot: String,
    /// xapp-…：Socket Mode 握手（apps.connections.open）。
    app: String,
}

pub(crate) fn bundle_tokens(bot: &str, app: &str) -> String {
    json!({ "bot": bot, "app": app }).to_string()
}

fn parse_tokens(blob: &str) -> Result<Tokens> {
    let value: Value = serde_json::from_str(blob)
        .map_err(|_| Error::config("Slack 凭据缓存不合法，请重新连接"))?;
    let bot = value["bot"]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| Error::config("Slack 凭据缺 bot token，请重新连接"))?
        .to_string();
    let app = value["app"]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| Error::config("Slack 凭据缺 app token，请重新连接"))?
        .to_string();
    Ok(Tokens { bot, app })
}

fn tokens(manager: &ImManager) -> Result<Tokens> {
    let account = manager
        .account(Provider::Slack)
        .ok_or_else(|| Error::config("Slack 未连接：先在通讯页填写两个 token"))?;
    let blob = manager
        .read_secret(Provider::Slack, &account)?
        .ok_or_else(|| Error::config("Slack 凭据不在 Keychain 中，请重新连接"))?;
    parse_tokens(&blob)
}

// ---------------------------------------------------------------------------
// Web API（auth.test / chat.postMessage）
// ---------------------------------------------------------------------------

async fn web_api(http: &reqwest::Client, token: &str, method: &str, body: &Value) -> Result<Value> {
    let response = http
        .post(format!("{API_BASE}/{method}"))
        .timeout(Duration::from_secs(API_SECS))
        .bearer_auth(token)
        .json(body)
        .send()
        .await
        .map_err(|e| Error::config(format!("Slack {method} 请求失败：{e}")))?;
    let value: Value = response
        .json()
        .await
        .map_err(|e| Error::config(format!("Slack 返回了非 JSON 响应：{e}")))?;
    if value["ok"].as_bool() != Some(true) {
        let error = value["error"].as_str().unwrap_or("未知错误");
        return Err(Error::config(format!("Slack API 错误：{error}")));
    }
    Ok(value)
}

/// 校验 bot token 并解析 team / bot 身份（回填 Account.app_id）。
pub(crate) async fn auth_test(http: &reqwest::Client, bot_token: &str) -> Result<String> {
    let value = web_api(http, bot_token, AUTH_TEST_PATH, &json!({})).await?;
    let team = value["team_id"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| Error::config("Slack auth.test 响应缺少 team_id"))?;
    Ok(team.to_string())
}

/// 发送文本（chat.postMessage； Slack 单条上限约 40k 字符，通用 8000 上限够用）。
pub(crate) async fn send(manager: &ImManager, chat_id: &str, text: &str) -> Result<Value> {
    let tokens = tokens(manager)?;
    let http = manager.http().clone();
    let value = web_api(
        &http,
        &tokens.bot,
        POST_MESSAGE_PATH,
        &json!({ "channel": chat_id, "text": text }),
    )
    .await?;
    Ok(json!({
        "message_id": value["ts"].as_str(),
        "chat_id": chat_id,
    }))
}

// ---------------------------------------------------------------------------
// Socket Mode 监听（自动回复的收消息入口）
// ---------------------------------------------------------------------------

/// 拉起（或替换）Slack 监听任务。会话 / 消息缓存尽量沿用。
pub(crate) fn ensure_listener(manager: Arc<ImManager>) -> Result<()> {
    let existing = manager.stream_slot(Provider::Slack)?;
    let (conversations, messages) = match existing {
        Some((conversations, messages, _)) => (conversations, messages),
        None => (
            Arc::new(Mutex::new(Vec::new())),
            Arc::new(Mutex::new(HashMap::new())),
        ),
    };
    let task_manager = Arc::clone(&manager);
    let task_caches: super::StreamCaches = (
        Arc::clone(&conversations),
        Arc::clone(&messages),
        Arc::new(Mutex::new(HashMap::new())),
    );
    let handle = tokio::task::spawn(async move {
        stream_loop(task_manager, task_caches).await;
    });
    manager.set_stream_slot(
        Provider::Slack,
        Some(super::StreamSlot {
            task: handle.abort_handle(),
            conversations,
            messages,
            // Slack 发送不需要 context_token 回执，空置。
            context: Arc::new(Mutex::new(HashMap::new())),
        }),
    )
}

/// 永久循环：单次连接按 TTL 主动重连（WSS URL 有时效）；出错 10s 重试。
async fn stream_loop(manager: Arc<ImManager>, caches: super::StreamCaches) {
    loop {
        let outcome = run_socket_once(&manager, caches.clone()).await;
        match outcome {
            Ok(()) => {
                tracing::info!(target: "pally::im", "Slack Socket Mode 连接关闭，3s 后重连");
                tokio::time::sleep(Duration::from_secs(3)).await;
            }
            Err(e) => {
                tracing::warn!(target: "pally::im", error = %e, "Slack Socket Mode 连接异常，10s 后重试");
                tokio::time::sleep(Duration::from_secs(10)).await;
            }
        }
    }
}

async fn run_socket_once(manager: &Arc<ImManager>, caches: super::StreamCaches) -> Result<()> {
    let tokens = tokens(manager)?;
    let http = manager.http().clone();

    // ① 取 WSS endpoint（xapp token；Socket Mode 必须在 Slack App 里开启）。
    let open = web_api(&http, &tokens.app, CONNECTIONS_OPEN_PATH, &json!({})).await?;
    let url = open["url"]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| Error::config("Slack apps.connections.open 响应缺少 url"))?
        .to_string();

    // ② 建连。
    let (ws, _) = tokio::time::timeout(
        Duration::from_secs(30),
        tokio_tungstenite::connect_async(&url),
    )
    .await
    .map_err(|_| Error::config("Slack WebSocket 连接超时"))?
    .map_err(|e| Error::config(format!("Slack WebSocket 连接失败：{e}")))?;
    let (write, mut read) = ws.split();
    let write = Arc::new(tokio::sync::Mutex::new(write));
    let deadline = tokio::time::Instant::now() + Duration::from_secs(SOCKET_TTL_SECS);

    // ③ 收帧：events_api 先 ACK 再处理；服务端 Ping 回 Pong（宿主不自动回）。
    while let Ok(frame) = tokio::time::timeout_at(deadline, read.next()).await {
        let raw = match frame {
            Some(Ok(WsMessage::Text(text))) => text,
            Some(Ok(WsMessage::Ping(payload))) => {
                let _ = write.lock().await.send(WsMessage::Pong(payload)).await;
                continue;
            }
            Some(Ok(WsMessage::Pong(_))) => continue,
            Some(Ok(WsMessage::Close(_))) | None => return Ok(()),
            Some(Ok(_)) => continue,
            Some(Err(e)) => return Err(Error::config(format!("Slack WebSocket 读帧失败：{e}"))),
        };
        let value: Value = match serde_json::from_str(&raw) {
            Ok(value) => value,
            Err(_) => continue, // 非 JSON 帧：忽略
        };
        let envelope_id = value["envelope_id"].as_str().unwrap_or("").to_string();
        let frame_type = value["type"].as_str().unwrap_or("").to_string();

        // Socket Mode 要求 3s 内 ACK，否则同一事件会重推——先回执再处理。
        if !envelope_id.is_empty() {
            let ack = json!({ "envelope_id": envelope_id });
            let _ = write
                .lock()
                .await
                .send(WsMessage::Text(ack.to_string().into()))
                .await;
        }
        if frame_type != "events_api" {
            continue; // hello / disconnect 等：已回执（或无需），不落缓存。
        }
        let event = &value["payload"]["event"];
        let event_type = event["type"].as_str().unwrap_or("");
        // 触发闸门：单聊 message（channel_type=im）必回；app_mention（频道里
        // @机器人）才回；bot 自己的消息与编辑 / 回执等 subtype 不触发。
        let is_dm = event["channel_type"].as_str() == Some("im");
        let is_mention = event_type == "app_mention";
        if event_type != "message" && event_type != "app_mention" {
            continue;
        }
        if !is_dm && !is_mention {
            continue; // 频道普通消息：只进缓存（slack 缓存不含纯频道消息）。
        }
        if let Some(message) = normalize_event(event) {
            if let Some(message) = cache_bot_message(&caches, message) {
                // 绑定了助理就自动回复（未绑定 = 面板手动模式）。
                autoreply::hook_inbound(manager, Provider::Slack, &message);
            }
        }
    }
    Ok(())
}

/// 一条 Slack 事件 → 归一化消息。bot 自己的消息（bot_id 存在）与带 subtype 的
/// 编辑 / 回执事件不归一化。
fn normalize_event(event: &Value) -> Option<Message> {
    if event["bot_id"].as_str().is_some() {
        return None;
    }
    if event["subtype"].as_str().is_some() {
        return None;
    }
    let text = event["text"]
        .as_str()
        .unwrap_or_default()
        .trim()
        .to_string();
    if text.is_empty() {
        return None;
    }
    let channel = event["channel"].as_str()?.trim().to_string();
    if channel.is_empty() {
        return None;
    }
    let sender = event["user"]
        .as_str()
        .map(|u| format!("<@{u}>"))
        .unwrap_or_else(|| "Slack 用户".to_string());
    let ts = event["event_ts"]
        .as_str()
        .and_then(|s| s.parse::<f64>().ok())
        .map(|f| (f * 1000.0) as i64)
        .unwrap_or(0);
    Some(Message {
        message_id: event["client_msg_id"]
            .as_str()
            .or_else(|| event["ts"].as_str())
            .unwrap_or_default()
            .to_string(),
        chat_id: channel,
        sender,
        sender_type: "user".to_string(),
        // Socket Mode 推的是别人发给 bot 的消息；恒为入站。
        outgoing: false,
        msg_type: "text".to_string(),
        text,
        created_at: ts,
    })
}

/// 把一条入站消息入缓存（去重）；返回**新插入**的消息（重复落 None）。
fn cache_bot_message(caches: &super::StreamCaches, message: Message) -> Option<Message> {
    let (conversations, messages, _) = caches;
    let chat_id = message.chat_id.clone();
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
                    name: "Slack 会话".to_string(),
                    description: String::new(),
                    chat_mode: String::new(),
                    chat_type: "single".to_string(),
                    external: false,
                    cached: true,
                },
            );
            convs.truncate(CACHE_CONVERSATIONS);
        }
    }
    inserted
}

// ---------------------------------------------------------------------------
// 会话 / 消息（进程内缓存；无列表 API）
// ---------------------------------------------------------------------------

fn caches(manager: &ImManager) -> Result<super::StreamCaches> {
    manager
        .stream_slot(Provider::Slack)?
        .ok_or_else(|| Error::config("Slack 未连接：先在通讯页填写两个 token"))
}

pub(crate) fn chats(manager: &ImManager) -> Result<Value> {
    let (conversations, _, _) = caches(manager)?;
    let guard = conversations
        .lock()
        .map_err(|_| Error::store("Slack 会话缓存锁已损坏"))?;
    Ok(json!({
        "chats": guard.iter().collect::<Vec<_>>(),
        "has_more": false,
        "page_token": Value::Null,
    }))
}

pub(crate) fn messages(manager: &ImManager, chat_id: &str) -> Result<Value> {
    let (_, messages, _) = caches(manager)?;
    let guard = messages
        .lock()
        .map_err(|_| Error::store("Slack 消息缓存锁已损坏"))?;
    let rows = guard.get(chat_id).cloned().unwrap_or_default();
    Ok(json!({ "messages": rows, "has_more": false, "page_token": Value::Null }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn normalizes_dm_message_and_skips_bot_and_subtypes() {
        let dm = json!({
            "type": "message",
            "channel": "D0ABC",
            "channel_type": "im",
            "user": "U1",
            "text": "帮我查个天气",
            "event_ts": "1700000000.000200",
            "client_msg_id": "cm_1"
        });
        let message = normalize_event(&dm).unwrap();
        assert_eq!(message.chat_id, "D0ABC");
        assert_eq!(message.sender, "<@U1>");
        assert_eq!(message.text, "帮我查个天气");
        assert!(!message.outgoing);
        assert_eq!(message.created_at, 1_700_000_000_000);

        // bot 自己的回应：不归一化（否则自己会触发自己）。
        let bot = json!({
            "type": "message", "channel": "D0ABC", "channel_type": "im",
            "bot_id": "B1", "text": "好的"
        });
        assert!(normalize_event(&bot).is_none());
        // 编辑 / 回执等 subtype：不归一化。
        let edited = json!({
            "type": "message", "channel": "D0ABC", "channel_type": "im",
            "user": "U1", "text": "改了", "subtype": "message_changed"
        });
        assert!(normalize_event(&edited).is_none());
        // 空文本（如链接 unfurl 无正文）：不归一化。
        let empty = json!({
            "type": "message", "channel": "D0ABC", "channel_type": "im",
            "user": "U1", "text": ""
        });
        assert!(normalize_event(&empty).is_none());
    }

    type StreamCaches = super::super::StreamCaches;

    #[test]
    fn cache_dedupes_by_message_id() {
        let caches: StreamCaches = (
            Arc::new(Mutex::new(Vec::new())),
            Arc::new(Mutex::new(HashMap::new())),
            Arc::new(Mutex::new(HashMap::new())),
        );
        let message = Message {
            message_id: "cm_1".into(),
            chat_id: "D0ABC".into(),
            sender: "<@U1>".into(),
            sender_type: "user".into(),
            outgoing: false,
            msg_type: "text".into(),
            text: "hi".into(),
            created_at: 0,
        };
        assert!(cache_bot_message(&caches, message.clone()).is_some());
        assert!(cache_bot_message(&caches, message).is_none());
        let (conversations, _, _) = caches;
        let guard = conversations.lock().unwrap();
        assert_eq!(guard.len(), 1);
        assert_eq!(guard[0].chat_id, "D0ABC");
    }

    #[test]
    fn tokens_round_trip_and_reject_missing() {
        let blob = bundle_tokens("xoxb-1", "xapp-2");
        let tokens = parse_tokens(&blob).unwrap();
        assert_eq!(tokens.bot, "xoxb-1");
        assert_eq!(tokens.app, "xapp-2");
        assert!(parse_tokens("{\"bot\":\"xoxb-1\"}").is_err());
    }
}
