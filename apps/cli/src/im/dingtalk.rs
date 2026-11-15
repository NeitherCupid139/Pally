//! 钉钉收发子模块：扫码一键创建（device flow）+ Stream Mode 长连接接收 +
//! REST 发送。
//!
//! 钉钉机器人**没有 REST 拉消息 API**——收消息只有 Stream Mode 长连接一条
//! 路（`wss://...?ticket=`，无需公网回调）。收到的消息进进程内会话缓存
//!（`Chat.cached = true`，重启清空），发送走官方 OpenAPI。
//!
//! 协议事实（2026-11-15 对拍官方 SDK 与 openclaw-channel-dingtalk）：
//! - 注册：`oapi.dingtalk.com/app/registration/` init(source→nonce) →
//!   begin(nonce→device_code+verification_uri_complete+expires_in+interval)
//!   → poll(device_code→WAITING|SUCCESS|FAIL|EXPIRED)。授权页模板钉在钉钉
//!   服务端注册的 source（现仅 openClaw，功能不受影响）。
//! - Stream：POST `api.dingtalk.com/v1.0/gateway/connections/open` 得
//!   endpoint+ticket；入站帧 `{specVersion,type,headers{messageId,topic},data}`
//!   其中 data 是 **JSON 字符串**（要二次解析）；须在 10s 内回 ACK
//!   `{code:200,headers:{messageId:<回显>}}`；WS Ping 保活；SYSTEM topic
//!   `disconnect` = 服务端要求断开（重连）。
//! - 发送：token `POST /v1.0/oauth2/accessToken`；单聊 `oToMessages/batchSend`
//!   （userIds=[senderStaffId]）；群聊 `groupMessages/send`
//!   （openConversationId）；`msgParam` 是 JSON **字符串**。

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use futures::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio_tungstenite::tungstenite::Message as WsMessage;

use super::{Chat, ImManager, Message, Provider, ScanPhase};
use crate::error::{Error, Result};

const OAPI_BASE: &str = "https://oapi.dingtalk.com";
const API_BASE: &str = "https://api.dingtalk.com";
const TOKEN_PATH: &str = "/v1.0/oauth2/accessToken";
const GATEWAY_OPEN_PATH: &str = "/v1.0/gateway/connections/open";
/// 机器人消息回调 topic（单聊直发 + 群聊 @机器人）。
const BOT_MSG_TOPIC: &str = "/v1.0/im/bot/messages/get";
const GROUP_SEND_PATH: &str = "/v1.0/robot/groupMessages/send";
const OTO_SEND_PATH: &str = "/v1.0/robot/oToMessages/batchSend";
const UA: &str = concat!("pally-cli/", env!("CARGO_PKG_VERSION"));

/// 会话缓存容量：最近 20 个会话、每会话最近 50 条。
const CACHE_CONVERSATIONS: usize = 20;
const CACHE_MESSAGES: usize = 50;
/// WS Ping 周期（秒）；断线重连退避（正常关闭 3s / 出错 10s）。
const PING_SECS: u64 = 60;
const RECONNECT_OK_SECS: u64 = 3;
const RECONNECT_ERR_SECS: u64 = 10;

type ConversationCache = Arc<Mutex<Vec<Chat>>>;
type MessageCache = Arc<Mutex<HashMap<String, Vec<Message>>>>;

pub(crate) async fn fetch_access_token(
    http: &reqwest::Client,
    app_key: &str,
    app_secret: &str,
) -> Result<(String, i64)> {
    let response = http
        .post(format!("{API_BASE}{TOKEN_PATH}"))
        .json(&json!({ "appKey": app_key, "appSecret": app_secret }))
        .send()
        .await
        .map_err(|e| Error::config(format!("钉钉授权请求失败：{e}")))?;
    let value = parse_v1_response(response, "钉钉授权").await?;
    let token = value["accessToken"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| Error::config("钉钉授权响应缺少 accessToken"))?;
    let expire = value["expireIn"].as_i64().unwrap_or(7200).max(60);
    Ok((token.to_string(), expire))
}

/// `api.dingtalk.com` v1.0 OpenAPI 的响应判读：HTTP 非 2xx 或带 errcode 即错。
async fn parse_v1_response(response: reqwest::Response, what: &str) -> Result<Value> {
    let status = response.status();
    let raw = response
        .text()
        .await
        .map_err(|e| Error::config(format!("读取钉钉响应失败：{e}")))?;
    let value: Value = serde_json::from_str(&raw)
        .map_err(|e| Error::config(format!("钉钉返回了非 JSON 响应（HTTP {status}）：{e}")))?;
    if let Some(errcode) = value["errcode"].as_i64().filter(|c| *c != 0) {
        return Err(Error::config(format!(
            "{what}失败（errcode {errcode}）：{}",
            value["errmsg"].as_str().unwrap_or("未知错误")
        )));
    }
    if !status.is_success() {
        return Err(Error::config(format!(
            "{what}失败（HTTP {status}）：{}",
            value["message"]
                .as_str()
                .or_else(|| value["errmsg"].as_str())
                .unwrap_or("未知错误")
        )));
    }
    Ok(value)
}

/// 注册/网关接口（oapi）的响应判读：`errcode != 0` 即错。
async fn parse_oapi_response(response: reqwest::Response, step: &str) -> Result<Value> {
    let status = response.status();
    let raw = response
        .text()
        .await
        .map_err(|e| Error::config(format!("读取钉钉响应失败：{e}")))?;
    let value: Value = serde_json::from_str(&raw)
        .map_err(|e| Error::config(format!("钉钉返回了非 JSON 响应（HTTP {status}）：{e}")))?;
    let errcode = value["errcode"].as_i64().unwrap_or(0);
    if !status.is_success() || errcode != 0 {
        return Err(Error::config(format!(
            "钉钉注册 {step} 失败（HTTP {status}，errcode {errcode}）：{}",
            value["errmsg"].as_str().unwrap_or("未知错误")
        )));
    }
    Ok(value)
}

async fn oapi_post(http: &reqwest::Client, path: &str, body: Value) -> Result<Value> {
    let response = http
        .post(format!("{OAPI_BASE}{path}"))
        .json(&body)
        .send()
        .await
        .map_err(|e| Error::config(format!("钉钉注册请求失败：{e}")))?;
    parse_oapi_response(response, path).await
}

// ---------------------------------------------------------------------------
// 扫码一键创建（device flow，自写实现；字段对拍 openclaw-channel-dingtalk）
// ---------------------------------------------------------------------------

pub(crate) fn spawn_scan(
    manager: Arc<ImManager>,
    phase: Arc<Mutex<ScanPhase>>,
) -> tokio::task::AbortHandle {
    let phase_for_task = Arc::clone(&phase);
    tokio::task::spawn(async move {
        let phase = phase_for_task;
        let http = manager.http().clone();
        match run_device_flow(&manager, &http, &phase).await {
            Ok(()) => {}
            Err(message) => {
                if let Ok(mut guard) = phase.lock() {
                    *guard = ScanPhase::Failed { message };
                }
            }
        }
    })
    .abort_handle()
}

async fn run_device_flow(
    manager: &Arc<ImManager>,
    http: &reqwest::Client,
    phase: &Arc<Mutex<ScanPhase>>,
) -> std::result::Result<(), String> {
    // ① init → nonce
    let init = oapi_post(http, "/app/registration/init", json!({ "source": "pally" }))
        .await
        .map_err(|e| e.to_string())?;
    let nonce = init["nonce"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| "钉钉注册 init 响应缺少 nonce".to_string())?
        .to_string();

    // ② begin → device_code + verification_uri_complete
    let begin = oapi_post(http, "/app/registration/begin", json!({ "nonce": nonce }))
        .await
        .map_err(|e| e.to_string())?;
    let device_code = begin["device_code"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| "钉钉注册 begin 响应缺少 device_code".to_string())?
        .to_string();
    let qr_url = begin["verification_uri_complete"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| "钉钉注册 begin 响应缺少 verification_uri_complete".to_string())?
        .to_string();
    let expires_in = begin["expires_in"].as_u64().unwrap_or(7200).max(60);
    let interval = Duration::from_secs(begin["interval"].as_u64().unwrap_or(3).max(2));

    if let Ok(mut guard) = phase.lock() {
        *guard = ScanPhase::QrReady {
            qr_url,
            expire_in_secs: expires_in,
        };
    }

    // ③ poll：WAITING 继续轮；SUCCESS 回填凭据；FAIL/EXPIRED 终态。
    //    网络抖动只重试不终止（到 expires_in 截止）；errcode 协议错立即失败。
    let deadline = tokio::time::Instant::now() + Duration::from_secs(expires_in);
    loop {
        if tokio::time::Instant::now() >= deadline {
            return Err("二维码已过期，请重新发起".to_string());
        }
        tokio::time::sleep(interval).await;
        let poll = match http
            .post(format!("{OAPI_BASE}/app/registration/poll"))
            .json(&json!({ "device_code": device_code }))
            .send()
            .await
        {
            Ok(response) => response,
            Err(_) => continue, // 网络抖动：到截止时间前一直重试
        };
        let value = match parse_oapi_response(poll, "poll").await {
            Ok(value) => value,
            Err(e) => return Err(e.to_string()),
        };
        match value["status"]
            .as_str()
            .unwrap_or("")
            .to_ascii_uppercase()
            .as_str()
        {
            "WAITING" => continue,
            "SUCCESS" => {
                let client_id = value["client_id"]
                    .as_str()
                    .filter(|s| !s.trim().is_empty())
                    .ok_or_else(|| "钉钉注册 poll 响应缺少 client_id".to_string())?
                    .to_string();
                let client_secret = value["client_secret"]
                    .as_str()
                    .filter(|s| !s.trim().is_empty())
                    .ok_or_else(|| "钉钉注册 poll 响应缺少 client_secret".to_string())?
                    .to_string();
                let result = manager
                    .connect(Provider::DingTalk, &client_id, &client_secret, None, None)
                    .await;
                if let Ok(mut guard) = phase.lock() {
                    *guard = match result {
                        Ok(_) => ScanPhase::Connected,
                        Err(e) => ScanPhase::Failed {
                            message: e.to_string(),
                        },
                    };
                }
                return Ok(());
            }
            "EXPIRED" => return Err("二维码已过期，请重新发起".to_string()),
            other => {
                let reason = value["fail_reason"]
                    .as_str()
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| format!("授权失败（{other}）"));
                return Err(reason);
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Stream Mode 长连接（收消息唯一入口）
// ---------------------------------------------------------------------------

/// 拉起（或替换）钉钉 Stream 监听任务。会话缓存尽量沿用：重连不清历史。
pub(crate) fn ensure_listener(
    manager: Arc<ImManager>,
    app_key: String,
    app_secret: String,
) -> Result<()> {
    let existing = manager.stream_slot(Provider::DingTalk)?;
    let (conversations, messages) = match existing {
        Some((conversations, messages, _)) => (conversations, messages),
        None => (
            Arc::new(Mutex::new(Vec::new())),
            Arc::new(Mutex::new(HashMap::new())),
        ),
    };
    let task_manager = Arc::clone(&manager);
    let task_conversations = Arc::clone(&conversations);
    let task_messages = Arc::clone(&messages);
    let handle = tokio::task::spawn(async move {
        stream_loop(
            task_manager,
            app_key,
            app_secret,
            task_conversations,
            task_messages,
        )
        .await;
    });
    manager.set_stream_slot(
        Provider::DingTalk,
        Some(super::StreamSlot {
            task: handle.abort_handle(),
            conversations,
            messages,
            // 钉钉发送不需要 context_token 回执，空置。
            context: Arc::new(Mutex::new(HashMap::new())),
        }),
    )
}

/// 永久循环：正常断开 3s 重连、出错 10s 重连，直到任务被 abort / 断开连接。
async fn stream_loop(
    manager: Arc<ImManager>,
    app_key: String,
    app_secret: String,
    conversations: ConversationCache,
    messages: MessageCache,
) {
    loop {
        let http = manager.http().clone();
        match run_stream_once(
            &manager,
            &http,
            &app_key,
            &app_secret,
            &conversations,
            &messages,
        )
        .await
        {
            Ok(()) => {
                tracing::info!(target: "pally::im", "钉钉 Stream 连接关闭，{}s 后重连", RECONNECT_OK_SECS);
                tokio::time::sleep(Duration::from_secs(RECONNECT_OK_SECS)).await;
            }
            Err(e) => {
                tracing::warn!(target: "pally::im", error = %e, "钉钉 Stream 连接异常，{}s 后重试", RECONNECT_ERR_SECS);
                tokio::time::sleep(Duration::from_secs(RECONNECT_ERR_SECS)).await;
            }
        }
    }
}

/// 一段完整的连接生命周期：取网关 → 连 WSS → 收帧 / 回 ACK / Ping。
async fn run_stream_once(
    manager: &Arc<ImManager>,
    http: &reqwest::Client,
    app_key: &str,
    app_secret: &str,
    conversations: &ConversationCache,
    messages: &MessageCache,
) -> Result<()> {
    // ① 取 wss endpoint + ticket（订阅机器人消息回调 topic）。
    let open = http
        .post(format!("{API_BASE}{GATEWAY_OPEN_PATH}"))
        .json(&json!({
            "clientId": app_key,
            "clientSecret": app_secret,
            "subscriptions": [{ "type": "CALLBACK", "topic": BOT_MSG_TOPIC }],
            "ua": UA,
        }))
        .send()
        .await
        .map_err(|e| Error::config(format!("钉钉 Stream 网关请求失败：{e}")))?;
    let open = parse_v1_response(open, "钉钉 Stream 网关").await?;
    let endpoint = open["endpoint"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| Error::config("钉钉 Stream 网关响应缺少 endpoint"))?;
    let ticket = open["ticket"].as_str().unwrap_or_default().to_string();

    // ② 建连（ticket 经 URL 编码拼到 endpoint 上）。
    let uri = format!("{endpoint}?ticket={}", percent_encode(&ticket));
    let (ws, _) = tokio::time::timeout(
        Duration::from_secs(30),
        tokio_tungstenite::connect_async(&uri),
    )
    .await
    .map_err(|_| Error::config("钉钉 WebSocket 连接超时"))?
    .map_err(|e| Error::config(format!("钉钉 WebSocket 连接失败：{e}")))?;
    let (write, mut read) = ws.split();
    // 写端共享给 Ping 任务与收帧循环（同一时刻只有一个发送者，互斥保序）。
    let write = Arc::new(tokio::sync::Mutex::new(write));

    // ③ Ping 保活（连接断开 / 任务 abort 时随之结束）。
    let mut ping = tokio::time::interval(Duration::from_secs(PING_SECS));
    ping.tick().await; // 第一个 tick 立即返回，不当心跳用
    let pinger_write = Arc::clone(&write);
    let pinger = tokio::task::spawn(async move {
        loop {
            ping.tick().await;
            let mut write = pinger_write.lock().await;
            if write
                .send(WsMessage::Ping(Vec::new().into()))
                .await
                .is_err()
            {
                break;
            }
        }
    });

    // ④ 收帧：CALLBACK 落缓存，SYSTEM disconnect 断开重连；每帧都回 ACK。
    while let Some(frame) = read.next().await {
        let raw = match frame {
            Ok(WsMessage::Text(text)) => text.to_string(),
            Ok(WsMessage::Pong(_)) | Ok(WsMessage::Ping(_)) => continue,
            Ok(WsMessage::Close(_)) | Err(_) => break,
            Ok(_) => continue,
        };
        let value: Value = match serde_json::from_str(&raw) {
            Ok(value) => value,
            Err(_) => continue, // 非 JSON 帧：忽略，不 ACK（钉钉不重发无主帧）
        };
        let headers = &value["headers"];
        let message_id = headers["messageId"].as_str().unwrap_or("").to_string();
        let topic = headers["topic"].as_str().unwrap_or("").to_string();
        let frame_type = value["type"].as_str().unwrap_or("").to_ascii_uppercase();

        let ack_code = if frame_type == "SYSTEM" && topic == "disconnect" {
            // 服务端要求断开（新连接互踢 / 下线）。回 ACK 后跳出重连。
            let _ = write
                .lock()
                .await
                .send(WsMessage::Text(
                    serde_json::to_string(&ack_frame(&message_id, 200))
                        .unwrap_or_default()
                        .into(),
                ))
                .await;
            break;
        } else if frame_type == "CALLBACK" && topic == BOT_MSG_TOPIC {
            // data 是 JSON 字符串，二次解析。
            let data: Value =
                serde_json::from_str(value["data"].as_str().unwrap_or("{}")).unwrap_or(Value::Null);
            if let Some(message) = cache_bot_message(conversations, messages, app_key, &data) {
                // 绑定了助理就自动回复（未绑定 = 面板手动模式）。
                super::autoreply::hook_inbound(manager, Provider::DingTalk, &message);
            }
            200
        } else {
            // 未订阅 / 未实现的主题：按 SDK 口径回 not implement。
            404
        };
        let ack = serde_json::to_string(&ack_frame(&message_id, ack_code)).unwrap_or_default();
        if write
            .lock()
            .await
            .send(WsMessage::Text(ack.into()))
            .await
            .is_err()
        {
            break;
        }
        if ack_code == 404 {
            tracing::debug!(target: "pally::im", topic = %topic, "忽略未实现的钉钉 Stream 帧");
        }
    }

    pinger.abort();
    Ok(())
}

/// ACK 帧：code 200 = 已处理；404 = 未实现；回显 messageId。
fn ack_frame(message_id: &str, code: u16) -> Value {
    json!({
        "code": code,
        "headers": {
            "messageId": message_id,
            "contentType": "application/json",
        },
        "message": if code == 200 { "OK" } else { "not implement" },
        "data": if code == 200 { "Accepted" } else { "" },
    })
}

/// 最小 percent-encode：只处理 ticket 里可能出现的非安全字符（base64 的
/// `+ / =`），其余原样。钉钉的 ticket 是 URL 安全变体，但按保守口径编码。
fn percent_encode(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for byte in value.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char)
            }
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

/// 把一条机器人回调消息归一化入缓存；会话置顶（LRU）。返回**新插入**的消息
/// （重复 / 非文本落 None），调用方据此触发自动回复。
fn cache_bot_message(
    conversations: &ConversationCache,
    messages: &MessageCache,
    app_key: &str,
    data: &Value,
) -> Option<Message> {
    let msg_id = data["msgId"].as_str().unwrap_or("").to_string();
    let conversation_type = data["conversationType"].as_str().unwrap_or("");
    let sender_staff_id = data["senderStaffId"].as_str().unwrap_or("");
    // 单聊发送走 oToMessages（key = senderStaffId）；群聊走 groupMessages
    //（key = openConversationId）。UI 的 chat_id 与发送键一一对应。
    let (chat_id, name, chat_type) = if conversation_type == "2" {
        (
            data["conversationId"].as_str().unwrap_or("").to_string(),
            data["conversationTitle"]
                .as_str()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or("群聊")
                .to_string(),
            "group",
        )
    } else {
        (
            sender_staff_id.to_string(),
            data["senderNick"]
                .as_str()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or("单聊")
                .to_string(),
            "single",
        )
    };
    if chat_id.is_empty() {
        return None;
    }
    let msg_type = data["msgtype"].as_str().unwrap_or("unknown").to_string();
    let text = match msg_type.as_str() {
        "text" => data["text"]["content"]
            .as_str()
            .unwrap_or_default()
            .to_string(),
        "richText" => "[富文本]".to_string(),
        "picture" => "[图片]".to_string(),
        "audio" => "[语音]".to_string(),
        "video" => "[视频]".to_string(),
        "file" => "[文件]".to_string(),
        other => format!("[{other}]"),
    };
    let message = Message {
        message_id: msg_id.clone(),
        chat_id: chat_id.clone(),
        sender: data["senderNick"]
            .as_str()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("用户")
            .to_string(),
        sender_type: "user".to_string(),
        outgoing: false,
        msg_type,
        text,
        created_at: data["createAt"].as_i64().unwrap_or(0),
    };

    let inserted = if let Ok(mut all) = messages.lock() {
        let list = all.entry(chat_id.clone()).or_default();
        // msgId 去重：钉钉偶尔重推；线性扫 50 条上限可接受。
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
            let mut chat = convs.remove(pos);
            chat.name = name; // 群名可能变化，取最新
            convs.insert(0, chat);
        } else {
            convs.insert(
                0,
                Chat {
                    chat_id,
                    name,
                    description: String::new(),
                    chat_mode: String::new(),
                    chat_type: chat_type.to_string(),
                    external: false,
                    cached: true,
                },
            );
            convs.truncate(CACHE_CONVERSATIONS);
        }
    }
    let _ = app_key;
    inserted
}

// ---------------------------------------------------------------------------
// 会话 / 消息 / 发送（REST）
// ---------------------------------------------------------------------------

pub(crate) fn chats(manager: &ImManager) -> Result<Value> {
    let (conversations, _, _) = cached(manager)?;
    let guard = conversations
        .lock()
        .map_err(|_| Error::store("钉钉会话缓存锁已损坏"))?;
    Ok(json!({
        "chats": guard.iter().collect::<Vec<_>>(),
        "has_more": false,
        "page_token": Value::Null,
    }))
}

pub(crate) fn messages(manager: &ImManager, chat_id: &str) -> Result<Value> {
    let chat_id = chat_id.trim();
    if chat_id.is_empty() {
        return Err(Error::config("缺少会话 ID"));
    }
    let (_, cache, _) = cached(manager)?;
    let guard = cache
        .lock()
        .map_err(|_| Error::store("钉钉会话缓存锁已损坏"))?;
    let list = guard.get(chat_id).cloned().unwrap_or_default();
    Ok(json!({
        "messages": list,
        "has_more": false,
        "page_token": Value::Null,
    }))
}

pub(crate) async fn send(manager: &ImManager, chat_id: &str, text: &str) -> Result<Value> {
    let (conversations, _, _) = cached(manager)?;
    let kind = conversations
        .lock()
        .map_err(|_| Error::store("钉钉会话缓存锁已损坏"))?
        .iter()
        .find(|c| c.chat_id == chat_id)
        .map(|c| c.chat_type.clone())
        .ok_or_else(|| {
            Error::config("钉钉会话不存在：机器人收不到消息前没有会话（先给它发一条消息）")
        })?;

    let provider = Provider::DingTalk;
    let account = manager
        .account(provider)
        .ok_or_else(|| Error::config("钉钉未连接：先在通讯页完成扫码或填写 AppKey / Secret"))?;
    let secret = manager
        .read_secret(provider, &account)?
        .ok_or_else(|| Error::config("钉钉凭据不在 Keychain 中，请重新连接"))?;
    let token = match manager.cached_token(provider, &account.app_id) {
        Some((token, _)) => token,
        None => {
            let (token, expire_secs) =
                fetch_access_token(manager.http(), &account.app_id, &secret).await?;
            manager.cache_token(provider, &account.app_id, token.clone(), expire_secs);
            token
        }
    };

    let msg_param = serde_json::to_string(&json!({ "content": text }))?;
    let (path, body) = if kind == "group" {
        (
            GROUP_SEND_PATH,
            json!({
                "robotCode": account.app_id,
                "openConversationId": chat_id,
                "msgKey": "sampleText",
                "msgParam": msg_param,
            }),
        )
    } else {
        (
            OTO_SEND_PATH,
            json!({
                "robotCode": account.app_id,
                "userIds": [chat_id],
                "msgKey": "sampleText",
                "msgParam": msg_param,
            }),
        )
    };
    let response = manager
        .http()
        .post(format!("{API_BASE}{path}"))
        .header("x-acs-dingtalk-access-token", &token)
        .json(&body)
        .send()
        .await
        .map_err(|e| Error::config(format!("钉钉发送失败：{e}")))?;
    parse_v1_response(response, "钉钉发送").await?;
    Ok(json!({
        "message_id": Value::Null,
        "chat_id": chat_id,
    }))
}

fn cached(manager: &ImManager) -> Result<super::StreamCaches> {
    manager
        .stream_slot(Provider::DingTalk)?
        .ok_or_else(|| Error::config("钉钉未连接：先在通讯页完成扫码或填写 AppKey / Secret"))
}
