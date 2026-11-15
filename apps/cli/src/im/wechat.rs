//! 微信收发子模块：微信「ClawBot」官方插件通道（iLink 协议，扫码登录）。
//!
//! 微信对个人 AI 助手的官方入口是 2026-03 上线的「微信 ClawBot」插件：
//! 助手侧用腾讯微信团队维护的 iLink bot 协议接入（官方协议，非逆向）。
//! 协议事实（2026-11-15 对拍 `@tencent-weixin/openclaw-weixin` 2.4.10，
//! npm 包 dist 带 sourcemap，端点与报文逐字段核对）：
//!
//! - 登录：POST `ilink/bot/get_bot_qrcode?bot_type=3` → `{qrcode,
//!   qrcode_img_content}`（后者是渲染成二维码的 URL）；GET
//!   `ilink/bot/get_qrcode_status?qrcode=` 长轮询 35s，`status` ∈ wait |
//!   scaned | need_verifycode | expired | verify_code_blocked |
//!   binded_redirect | scaned_but_redirect | confirmed。confirmed 回
//!   `bot_token` / `ilink_bot_id` / `baseurl`；need_verifycode 时把手机
//!   微信上显示的数字作为 `verify_code` 追加到下一次轮询；expired 自动换
//!   新码（最多 3 次）；scaned_but_redirect 按 `redirect_host` 换轮询域。
//! - 收：POST `ilink/bot/getupdates`（35s 长轮询）`{get_updates_buf,
//!   base_info}`，游标回显、落盘可断点续收；`ret`/`errcode` == -14 =
//!   token 失效（官方口径暂停会话）。消息仅私信（bot 不可加群）。
//! - 发：POST `ilink/bot/sendmessage` `{msg:{to_user_id, client_id,
//!   message_type=2, message_state=2, item_list:[{type=1,
//!   text_item:{text}}], context_token}}`；`context_token` 必须原样回显
//!   每用户最近一条入站消息携带的值，缺失时官方插件照发（可能被服务端拒）。
//! - 请求头：`iLink-App-Id: bot`、`iLink-App-ClientVersion`（0x00MMNNPP）、
//!   `AuthorizationType: ilink_bot_token`、`Authorization: Bearer <token>`、
//!   `X-WECHAT-UIN`（随机值）。`base_info.channel_version` 跟随官方插件
//!   版本（服务端按官方客户端校验，升级时对拍 npm 最新版），`bot_agent`
//!   固定 OpenClaw——与钉钉授权页钉 openClaw 同理：通道只对官方客户端
//!   开放，报文按官方口径发送。
//! - 官方限制：仅私信、不支持转发、下行消息 24h 窗口；协议不携带昵称
//!   （会话名固定「微信用户」）；媒体走 CDN + AES，本轮只做文本，
//!   媒体入站显示占位文案。

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine as _;
use serde_json::{json, Value};
use uuid::Uuid;

use super::{Account, Chat, ImManager, Message, Provider, ScanPhase};
use crate::error::{Error, Result};

const DEFAULT_BASE_URL: &str = "https://ilinkai.weixin.qq.com";
const BOT_TYPE: &str = "3";
const QR_PATH: &str = "/ilink/bot/get_bot_qrcode";
const QR_STATUS_PATH: &str = "/ilink/bot/get_qrcode_status";
const GETUPDATES_PATH: &str = "/ilink/bot/getupdates";
const SENDMESSAGE_PATH: &str = "/ilink/bot/sendmessage";
const NOTIFY_START_PATH: &str = "/ilink/bot/msg/notifystart";

/// 对拍官方插件 2.4.10：`iLink-App-ClientVersion` = 0x00MMNNPP，
/// `base_info.channel_version` 同源。服务端按官方插件版本校验。
const CHANNEL_VERSION: &str = "2.4.10";
const CLIENT_VERSION: u32 = (2 << 16) | (4 << 8) | 10;
const BOT_AGENT: &str = "OpenClaw";

/// 服务端长轮询 35s 必返；客户端超时放宽到 40s。
const LONG_POLL_HTTP_TIMEOUT: u64 = 40;
const API_HTTP_TIMEOUT: u64 = 15;
/// 登录总时限与二维码自动换新上限（对拍官方 480s / 3 次）。
const LOGIN_DEADLINE_SECS: u64 = 480;
const MAX_QR_REFRESH: usize = 3;
/// getUpdates 的 token 失效错误码（官方 session-guard 口径）。
const STALE_TOKEN_ERRCODE: i64 = -14;

/// MessageItemType / MessageType（proto 镜像值，见官方 types.js）。
const ITEM_TEXT: i64 = 1;
const ITEM_IMAGE: i64 = 2;
const ITEM_VOICE: i64 = 3;
const ITEM_FILE: i64 = 4;
const ITEM_VIDEO: i64 = 5;
const MSG_TYPE_USER: i64 = 1;

/// 会话缓存容量：最近 20 个会话、每会话最近 50 条（与钉钉同口径）。
const CACHE_CONVERSATIONS: usize = 20;
const CACHE_MESSAGES: usize = 50;

// ---------------------------------------------------------------------------
// 请求底层
// ---------------------------------------------------------------------------

/// `X-WECHAT-UIN`：随机 uint32 → 十进制字符串 → base64（对拍官方实现）。
fn random_wechat_uin() -> String {
    let id = Uuid::new_v4();
    let bytes = id.as_bytes();
    let n = u32::from_be_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
    B64.encode(n.to_string().as_bytes())
}

fn client_id() -> String {
    format!("pally-wechat-{}", Uuid::new_v4())
}

fn base_info() -> Value {
    json!({
        "channel_version": CHANNEL_VERSION,
        "bot_agent": BOT_AGENT,
    })
}

/// POST JSON：带鉴权头（token 为 None 时不带 Authorization，其余头照发，
/// 与官方 buildHeaders 行为一致）。
async fn api_post(
    http: &reqwest::Client,
    base: &str,
    path: &str,
    token: Option<&str>,
    body: &Value,
    timeout_secs: u64,
) -> Result<Value> {
    let mut request = http
        .post(format!("{base}{path}"))
        .header("Content-Type", "application/json")
        .header("AuthorizationType", "ilink_bot_token")
        .header("X-WECHAT-UIN", random_wechat_uin())
        .header("iLink-App-Id", "bot")
        .header("iLink-App-ClientVersion", CLIENT_VERSION.to_string())
        .timeout(Duration::from_secs(timeout_secs))
        .json(body);
    if let Some(token) = token.map(str::trim).filter(|s| !s.is_empty()) {
        request = request.header("Authorization", format!("Bearer {token}"));
    }
    let response = request
        .send()
        .await
        .map_err(|e| Error::config(format!("微信 iLink 请求失败（{path}）：{e}")))?;
    let status = response.status();
    let raw = response
        .text()
        .await
        .map_err(|e| Error::config(format!("读取微信 iLink 响应失败（{path}）：{e}")))?;
    let value: Value = serde_json::from_str(&raw).map_err(|e| {
        Error::config(format!(
            "微信 iLink 返回了非 JSON 响应（HTTP {status}）：{e}"
        ))
    })?;
    if !status.is_success() {
        return Err(Error::config(format!(
            "微信 iLink 请求失败（HTTP {status}）：{}",
            value["errmsg"].as_str().unwrap_or("未知错误")
        )));
    }
    Ok(value)
}

/// 最小 percent-encode（qrcode / verify_code 走查询串）。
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

fn base_url(account: &Account) -> &str {
    account
        .base_url
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(DEFAULT_BASE_URL)
}

// ---------------------------------------------------------------------------
// get_updates_buf 游标落盘（断点续收；按 bot 账号分文件）
// ---------------------------------------------------------------------------

fn sync_buf_path(manager: &ImManager, app_id: &str) -> PathBuf {
    manager.data_dir().join(format!(
        "im-weixin-{}.syncbuf",
        app_id.replace(['/', '\\'], "_")
    ))
}

fn load_sync_buf(manager: &ImManager, app_id: &str) -> String {
    std::fs::read_to_string(sync_buf_path(manager, app_id)).unwrap_or_default()
}

fn save_sync_buf(manager: &ImManager, app_id: &str, buf: &str) {
    let _ = std::fs::write(sync_buf_path(manager, app_id), buf);
}

// ---------------------------------------------------------------------------
// 扫码登录（get_bot_qrcode → get_qrcode_status 长轮询）
// ---------------------------------------------------------------------------

pub(crate) fn spawn_scan(
    manager: Arc<ImManager>,
    phase: Arc<Mutex<ScanPhase>>,
    verify: Arc<Mutex<Option<String>>>,
) -> tokio::task::AbortHandle {
    let phase_for_task = Arc::clone(&phase);
    tokio::task::spawn(async move {
        let phase = phase_for_task;
        let http = manager.http().clone();
        if let Err(message) = run_login(&manager, &http, &phase, &verify).await {
            if let Ok(mut guard) = phase.lock() {
                *guard = ScanPhase::Failed { message };
            }
        }
    })
    .abort_handle()
}

/// 换新二维码：get_bot_qrcode → 更新 QrReady 相位。
async fn refresh_qr(
    http: &reqwest::Client,
    phase: &Arc<Mutex<ScanPhase>>,
) -> std::result::Result<String, String> {
    let response = api_post(
        http,
        DEFAULT_BASE_URL,
        &format!("{QR_PATH}?bot_type={BOT_TYPE}"),
        None,
        &json!({ "local_token_list": [] }),
        API_HTTP_TIMEOUT,
    )
    .await
    .map_err(|e| e.to_string())?;
    let qrcode = response["qrcode"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| "微信登录响应缺少 qrcode".to_string())?
        .to_string();
    let qr_url = response["qrcode_img_content"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| "微信登录响应缺少 qrcode_img_content".to_string())?
        .to_string();
    if let Ok(mut guard) = phase.lock() {
        *guard = ScanPhase::QrReady {
            qr_url,
            expire_in_secs: LOGIN_DEADLINE_SECS,
        };
    }
    Ok(qrcode)
}

async fn run_login(
    manager: &Arc<ImManager>,
    http: &reqwest::Client,
    phase: &Arc<Mutex<ScanPhase>>,
    verify: &Arc<Mutex<Option<String>>>,
) -> std::result::Result<(), String> {
    let mut current_base = DEFAULT_BASE_URL.to_string();
    let mut qrcode = refresh_qr(http, phase).await?;
    let deadline = tokio::time::Instant::now() + Duration::from_secs(LOGIN_DEADLINE_SECS);
    let mut refreshes = 0usize;
    let mut pending_verify: Option<String> = None;

    loop {
        if tokio::time::Instant::now() >= deadline {
            return Err("登录超时，请重新发起".to_string());
        }
        // UI 提交的数字验证码（need_verifycode 阶段输入）。
        if let Ok(mut slot) = verify.lock() {
            if let Some(code) = slot.take() {
                pending_verify = Some(code);
            }
        }
        let mut status_url = format!(
            "{current_base}{QR_STATUS_PATH}?qrcode={}",
            percent_encode(&qrcode)
        );
        if let Some(code) = &pending_verify {
            status_url.push_str(&format!("&verify_code={}", percent_encode(code)));
        }
        let response = match http
            .get(&status_url)
            .header("iLink-App-Id", "bot")
            .header("iLink-App-ClientVersion", CLIENT_VERSION.to_string())
            .timeout(Duration::from_secs(LONG_POLL_HTTP_TIMEOUT))
            .send()
            .await
        {
            Ok(response) => response,
            // 长轮询超时 / 网络抖动：官方口径视为 wait 继续轮。
            Err(_) => {
                tokio::time::sleep(Duration::from_secs(1)).await;
                continue;
            }
        };
        let value: Value = match response.json().await {
            Ok(value) => value,
            Err(_) => {
                tokio::time::sleep(Duration::from_secs(1)).await;
                continue;
            }
        };
        match value["status"].as_str().unwrap_or("wait") {
            "wait" | "scaned" => {}
            "need_verifycode" => {
                if let Ok(mut guard) = phase.lock() {
                    let qr_url = match &*guard {
                        ScanPhase::QrReady { qr_url, .. }
                        | ScanPhase::NeedVerifyCode { qr_url } => qr_url.clone(),
                        _ => String::new(),
                    };
                    *guard = ScanPhase::NeedVerifyCode { qr_url };
                }
            }
            "expired" | "verify_code_blocked" => {
                if value["status"] == "verify_code_blocked" {
                    pending_verify = None;
                }
                refreshes += 1;
                if refreshes > MAX_QR_REFRESH {
                    return Err("二维码多次失效，连接流程已停止，请稍后再试".to_string());
                }
                qrcode = refresh_qr(http, phase).await?;
            }
            "binded_redirect" => {
                return Err(
                    "这个微信已绑定到其他助手的机器人：先在手机微信「我 - 设置 - 插件 - 微信 ClawBot」里解绑，再回来扫码"
                        .to_string(),
                );
            }
            "scaned_but_redirect" => {
                if let Some(host) = value["redirect_host"].as_str().filter(|s| !s.is_empty()) {
                    current_base = format!("https://{host}");
                }
            }
            "confirmed" => {
                let bot_token = value["bot_token"]
                    .as_str()
                    .filter(|s| !s.trim().is_empty())
                    .ok_or_else(|| "微信登录响应缺少 bot_token".to_string())?
                    .to_string();
                let bot_id = value["ilink_bot_id"]
                    .as_str()
                    .filter(|s| !s.trim().is_empty())
                    .ok_or_else(|| "微信登录响应缺少 ilink_bot_id".to_string())?
                    .to_string();
                let base = value["baseurl"]
                    .as_str()
                    .filter(|s| !s.trim().is_empty())
                    .map(str::to_string);
                manager
                    .persist_connection(
                        Provider::WeChat,
                        Account {
                            app_id: bot_id,
                            domain: None,
                            base_url: base,
                            added_at: crate::util::now_ms(),
                        },
                        &bot_token,
                    )
                    .map_err(|e| e.to_string())?;
                ensure_monitor(Arc::clone(manager)).map_err(|e| e.to_string())?;
                if let Ok(mut guard) = phase.lock() {
                    *guard = ScanPhase::Connected;
                }
                return Ok(());
            }
            _ => {}
        }
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
}

// ---------------------------------------------------------------------------
// 收：getupdates 长轮询监听（会话只来自已收消息，仅私信）
// ---------------------------------------------------------------------------

type ConversationCache = Arc<Mutex<Vec<Chat>>>;
type MessageCache = Arc<Mutex<HashMap<String, Vec<Message>>>>;
type ContextTokenCache = Arc<Mutex<HashMap<String, String>>>;

/// 拉起（或替换）微信监听任务。会话 / 消息 / context_token 缓存尽量沿用。
pub(crate) fn ensure_monitor(manager: Arc<ImManager>) -> Result<()> {
    let account = manager
        .account(Provider::WeChat)
        .ok_or_else(|| Error::config("微信未连接：先在通讯页扫码连接"))?;
    let secret = manager
        .read_secret(Provider::WeChat, &account)?
        .ok_or_else(|| Error::config("微信凭据不在 Keychain 中，请重新扫码连接"))?;
    let existing = manager.stream_slot(Provider::WeChat)?;
    let (conversations, messages, context) = match existing {
        Some((conversations, messages, context)) => (conversations, messages, context),
        None => (
            Arc::new(Mutex::new(Vec::new())),
            Arc::new(Mutex::new(HashMap::new())),
            Arc::new(Mutex::new(HashMap::new())),
        ),
    };
    let buf = load_sync_buf(&manager, &account.app_id);
    let base = base_url(&account).to_string();
    let task_manager = Arc::clone(&manager);
    let task_caches: super::StreamCaches = (
        Arc::clone(&conversations),
        Arc::clone(&messages),
        Arc::clone(&context),
    );
    let handle = tokio::task::spawn(async move {
        monitor_loop(task_manager, base, secret, account.app_id, buf, task_caches).await;
    });
    manager.set_stream_slot(
        Provider::WeChat,
        Some(super::StreamSlot {
            task: handle.abort_handle(),
            conversations,
            messages,
            context,
        }),
    )
}

/// 永久循环：长轮询 getupdates 直到任务被 abort / 断开连接。
async fn monitor_loop(
    manager: Arc<ImManager>,
    base: String,
    token: String,
    app_id: String,
    mut buf: String,
    caches: super::StreamCaches,
) {
    let (conversations, messages, context) = caches;
    let http = manager.http().clone();
    // 通知服务端客户端上线（best effort；官方启动时同发）。
    let _ = api_post(
        &http,
        &base,
        NOTIFY_START_PATH,
        Some(&token),
        &json!({ "base_info": base_info() }),
        API_HTTP_TIMEOUT,
    )
    .await;

    let mut failures = 0usize;
    let mut poll_timeout_ms = LONG_POLL_HTTP_TIMEOUT * 1000;
    loop {
        let request = json!({
            "get_updates_buf": buf,
            "base_info": base_info(),
        });
        match api_post(
            &http,
            &base,
            GETUPDATES_PATH,
            Some(&token),
            &request,
            // 服务端建议的长轮询时长 + 5s 余量。
            poll_timeout_ms / 1000 + 5,
        )
        .await
        {
            Ok(resp) => {
                let ret = resp["ret"].as_i64().unwrap_or(0);
                let errcode = resp["errcode"].as_i64().unwrap_or(0);
                if ret != 0 || errcode != 0 {
                    if ret == STALE_TOKEN_ERRCODE || errcode == STALE_TOKEN_ERRCODE {
                        // token 失效（可能已在手机微信解绑）：官方口径暂停，
                        // 这里按低频轮询等待用户重新扫码换新凭据。
                        tracing::warn!(target: "pally::im", "微信 bot token 已失效，1 分钟后重试（重新扫码可立即恢复）");
                        tokio::time::sleep(Duration::from_secs(60)).await;
                        continue;
                    }
                    failures += 1;
                    tracing::warn!(target: "pally::im", ret, errcode, error = %resp["errmsg"].as_str().unwrap_or(""), "微信 getupdates 失败");
                    let delay = if failures >= 3 {
                        failures = 0;
                        30
                    } else {
                        2
                    };
                    tokio::time::sleep(Duration::from_secs(delay)).await;
                    continue;
                }
                failures = 0;
                if let Some(ms) = resp["longpolling_timeout_ms"].as_u64() {
                    if ms > 0 && ms <= 60_000 {
                        poll_timeout_ms = ms;
                    }
                }
                if let Some(next) = resp["get_updates_buf"].as_str() {
                    if !next.is_empty() && next != buf {
                        save_sync_buf(&manager, &app_id, next);
                        buf = next.to_string();
                    }
                }
                if let Some(list) = resp["msgs"].as_array() {
                    for full in list {
                        if let Some(message) =
                            cache_bot_message(&conversations, &messages, &context, full)
                        {
                            // 绑定了助理就自动回复（未绑定 = 面板手动模式）。
                            super::autoreply::hook_inbound(&manager, Provider::WeChat, &message);
                        }
                    }
                }
            }
            Err(e) => {
                failures += 1;
                tracing::warn!(target: "pally::im", error = %e, "微信 getupdates 请求异常");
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

/// 一条入站消息的文本口径：首个 TEXT / 带转写的 VOICE 优先，媒体显示占位。
fn body_from_items(items: &Value) -> (String, String) {
    let empty = Vec::new();
    let list = items.as_array().unwrap_or(&empty);
    for item in list {
        let kind = item["type"].as_i64().unwrap_or(0);
        match kind {
            ITEM_TEXT => {
                let text = item["text_item"]["text"]
                    .as_str()
                    .unwrap_or_default()
                    .to_string();
                if !text.is_empty() {
                    return ("text".to_string(), text);
                }
            }
            ITEM_VOICE => {
                // 官方口径：语音消息若带转写文本直接用。
                let text = item["voice_item"]["text"].as_str().unwrap_or_default();
                if !text.is_empty() {
                    return ("voice".to_string(), text.to_string());
                }
                return ("voice".to_string(), "[语音]".to_string());
            }
            ITEM_IMAGE => return ("image".to_string(), "[图片]".to_string()),
            ITEM_FILE => return ("file".to_string(), "[文件]".to_string()),
            ITEM_VIDEO => return ("video".to_string(), "[视频]".to_string()),
            _ => {}
        }
    }
    ("unknown".to_string(), String::new())
}

/// message_id 兼容数字与字符串（proto 是 uint64，JSON 里两种形态都有）。
fn message_id_of(value: &Value) -> String {
    if let Some(n) = value["message_id"].as_u64() {
        return n.to_string();
    }
    value["message_id"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_default()
        .to_string()
}

/// 把一条 getupdates 消息归一化入缓存；会话置顶（LRU）；记录 context_token。
/// 返回**新插入**的消息（BOT / 未知类型 / 重复落 None），调用方据此触发自动回复。
fn cache_bot_message(
    conversations: &ConversationCache,
    messages: &MessageCache,
    context: &ContextTokenCache,
    full: &Value,
) -> Option<Message> {
    // BOT(2) / 其他非用户消息不入缓存。
    if full["message_type"].as_i64().unwrap_or(0) != MSG_TYPE_USER {
        return None;
    }
    let from_user_id = full["from_user_id"]
        .as_str()
        .unwrap_or_default()
        .to_string();
    if from_user_id.is_empty() {
        return None;
    }
    let msg_id = message_id_of(full);
    let (msg_type, text) = body_from_items(&full["item_list"]);
    if msg_type == "unknown" {
        return None;
    }
    // context_token 是下行发送的必要回执：按用户记录最近一条。
    if let Some(token) = full["context_token"].as_str().filter(|s| !s.is_empty()) {
        if let Ok(mut guard) = context.lock() {
            guard.insert(from_user_id.clone(), token.to_string());
        }
    }
    let message = Message {
        message_id: msg_id.clone(),
        chat_id: from_user_id.clone(),
        sender: "微信用户".to_string(),
        sender_type: "user".to_string(),
        outgoing: false,
        msg_type: msg_type.clone(),
        text,
        created_at: full["create_time_ms"].as_i64().unwrap_or(0),
    };
    let inserted = if let Ok(mut all) = messages.lock() {
        let list = all.entry(from_user_id.clone()).or_default();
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
        if let Some(pos) = convs.iter().position(|c| c.chat_id == from_user_id) {
            let chat = convs.remove(pos);
            convs.insert(0, chat);
        } else {
            convs.insert(
                0,
                Chat {
                    chat_id: from_user_id,
                    name: "微信用户".to_string(),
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
// 会话 / 消息 / 发送
// ---------------------------------------------------------------------------

fn caches(manager: &ImManager) -> Result<(ConversationCache, MessageCache, ContextTokenCache)> {
    manager
        .stream_slot(Provider::WeChat)?
        .ok_or_else(|| Error::config("微信未连接：先在通讯页扫码连接"))
}

pub(crate) fn chats(manager: &ImManager) -> Result<Value> {
    let (conversations, _, _) = caches(manager)?;
    let guard = conversations
        .lock()
        .map_err(|_| Error::store("微信会话缓存锁已损坏"))?;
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
    let (_, cache, _) = caches(manager)?;
    let guard = cache
        .lock()
        .map_err(|_| Error::store("微信消息缓存锁已损坏"))?;
    let list = guard.get(chat_id).cloned().unwrap_or_default();
    Ok(json!({
        "messages": list,
        "has_more": false,
        "page_token": Value::Null,
    }))
}

pub(crate) async fn send(manager: &ImManager, chat_id: &str, text: &str) -> Result<Value> {
    let account = manager
        .account(Provider::WeChat)
        .ok_or_else(|| Error::config("微信未连接：先在通讯页扫码连接"))?;
    let secret = manager
        .read_secret(Provider::WeChat, &account)?
        .ok_or_else(|| Error::config("微信凭据不在 Keychain 中，请重新扫码连接"))?;
    let base = base_url(&account).to_string();

    // context_token 来自最近一条入站消息；缺失时照发（官方插件同口径），
    // 服务端拒绝会把 ret/errmsg 原样报给 UI。
    let (_, _, context) = caches(manager)?;
    let context_token = context
        .lock()
        .ok()
        .and_then(|guard| guard.get(chat_id).cloned());
    if context_token.is_none() {
        tracing::warn!(target: "pally::im", chat_id, "缺少 context_token，照发（先在微信里给 ClawBot 发一条消息可恢复）");
    }

    let request = json!({
        "msg": {
            "from_user_id": "",
            "to_user_id": chat_id,
            "client_id": client_id(),
            "message_type": 2,
            "message_state": 2,
            "item_list": [{ "type": ITEM_TEXT, "text_item": { "text": text } }],
            "context_token": context_token,
        },
        "base_info": base_info(),
    });
    let resp = api_post(
        manager.http(),
        &base,
        SENDMESSAGE_PATH,
        Some(&secret),
        &request,
        API_HTTP_TIMEOUT,
    )
    .await?;
    let ret = resp["ret"].as_i64().unwrap_or(0);
    if ret != 0 {
        return Err(Error::config(format!(
            "微信发送失败（ret {ret}）：{}",
            resp["errmsg"].as_str().unwrap_or("未知错误")
        )));
    }
    let message_id = resp["message_id"].as_u64().map(|n| n.to_string());
    Ok(json!({
        "message_id": message_id,
        "chat_id": chat_id,
    }))
}
