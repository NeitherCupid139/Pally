//! 本地 IPC 客户端（桌面壳侧）—— 只连 `pally serve` 的 loopback 端口。
//!
//! 壳里零业务逻辑：这里只有「发请求、拿结果」；风险判定、参数哈希、
//! 状态转移全部在 `pally` CLI。发现机制：`~/.pally/ipc.json`
//! （`pally serve` 启动时写入，权限 0600）。
//!
//! 原生专用接口（`approval.*` / `secret.set` / `secret.clear`）必须带
//! `x-pally-native: 1`（P0.11：这些接口不对 TSX 模块开放）。

use std::io::{BufRead, BufReader, Read};
use std::path::PathBuf;
use std::sync::OnceLock;
use std::time::Duration;

use crate::relay_e2e;

/// 运行中的 `pally serve` 的连接信息。
#[derive(Debug, Clone)]
pub struct Endpoint {
    pub addr: String,
    pub token: String,
    /// 云端 Relay 基址（P1.1，可选）：本机 CLI 不可达时回退
    /// `https://…workers.dev/c/<agent_device_id>/…` 访问远端 agent。
    /// 来自 `ipc.json` 的 `relay` 字段（真部署后由用户/引导写入）。
    pub relay: Option<RelayEndpoint>,
}

/// 云端端点：Relay 基址 + agent 设备 id + 访问凭据。
#[derive(Debug, Clone)]
pub struct RelayEndpoint {
    pub base: String,
    pub agent_device_id: String,
    pub token: String,
    /// 帧加密根（与 `/v1/auth/ticket` 响应的 `e2e_root` 同源）：回退请求与
    /// 响应都用它加解密，Relay 只见密文。
    pub e2e_root: Option<String>,
}

impl Endpoint {
    /// 读 `~/.pally/ipc.json`。CLI 没在跑时给出可操作的错误提示。
    /// 可选 `relay` 字段：`{ base, agent_device_id, token }`——真云部署后
    /// 本机 CLI 不可达时回退云端（P1.1 壳切云端端点）。
    pub fn discover() -> Result<Self, String> {
        let path = match std::env::var_os("HOME") {
            Some(h) => PathBuf::from(h).join(".pally").join("ipc.json"),
            None => return Err("找不到 HOME 目录".into()),
        };
        let raw = std::fs::read_to_string(&path)
            .map_err(|_| format!("读取 {} 失败 —— 先启动 `pally serve`", path.display()))?;
        let v: serde_json::Value =
            serde_json::from_str(&raw).map_err(|e| format!("ipc.json 不合法：{e}"))?;
        // `r` 是 serde_json::Map：缺键时 `r["..."]` 会 panic（no entry found
        // for key），不像 `v["..."]`（Value）那样返回 Null。旧版 pally serve
        // 写的 ipc.json 没有 e2e_root，必须当 None 读，回退路径会拒绝明文。
        let relay = v["relay"].as_object().and_then(|r| {
            Some(RelayEndpoint {
                base: r.get("base")?.as_str()?.trim_end_matches('/').to_string(),
                agent_device_id: r.get("agent_device_id")?.as_str()?.to_string(),
                token: r.get("token")?.as_str()?.to_string(),
                e2e_root: r
                    .get("e2e_root")
                    .and_then(serde_json::Value::as_str)
                    .map(str::to_string),
            })
        });
        Ok(Self {
            addr: v["addr"].as_str().ok_or("ipc.json 缺 addr")?.to_string(),
            token: v["token"].as_str().ok_or("ipc.json 缺 token")?.to_string(),
            relay,
        })
    }
}
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChatStreamStartReceipt {
    pub request_id: String,
    pub task_id: String,
    pub bot_id: String,
    pub session_id: String,
    pub source_message_id: String,
    pub stream_id: String,
    pub after_seq: u64,
}

impl ChatStreamStartReceipt {
    pub fn parse(value: &serde_json::Value) -> Result<Self, String> {
        let id = |key: &str| -> Result<String, String> {
            let value = value[key]
                .as_str()
                .ok_or_else(|| format!("stream receipt 缺少 {key}"))?;
            validate_id(value, key)?;
            Ok(value.to_string())
        };
        let receipt = Self {
            request_id: id("requestId")?,
            task_id: id("taskId")?,
            bot_id: id("botId")?,
            session_id: id("sessionId")?,
            source_message_id: id("sourceMessageId")?,
            stream_id: id("streamId")?,
            after_seq: value["afterSeq"]
                .as_u64()
                .ok_or("stream receipt 缺少有效 afterSeq")?,
        };
        validate_source_message_id(&receipt.source_message_id)?;
        if receipt.task_id != receipt.session_id {
            return Err("stream receipt 的 taskId 与 sessionId 不一致".into());
        }
        if receipt.request_id == receipt.stream_id
            || receipt.request_id == receipt.source_message_id
        {
            return Err("stream receipt 的 requestId 必须独立于 stream/source id".into());
        }
        if receipt.after_seq != 0 {
            return Err("新建 stream 的 afterSeq 必须为 0".into());
        }
        Ok(receipt)
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct ChatStreamFrame {
    pub task_id: String,
    pub bot_id: String,
    pub session_id: String,
    pub source_message_id: String,
    pub stream_id: String,
    pub seq: u64,
    pub kind: String,
    pub value: serde_json::Value,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SseMessage {
    pub id: Option<String>,
    pub event: Option<String>,
    pub data: String,
}

#[derive(Default)]
pub struct SseParser {
    id: Option<String>,
    event: Option<String>,
    data: Vec<String>,
}

impl SseParser {
    pub fn push_line(&mut self, line: &str) -> Option<SseMessage> {
        let line = line.strip_suffix('\n').unwrap_or(line);
        let line = line.strip_suffix('\r').unwrap_or(line);
        if line.is_empty() {
            return self.take_message();
        }
        if line.starts_with(':') {
            return None;
        }
        let (field, value) = line.split_once(':').unwrap_or((line, ""));
        let value = value.strip_prefix(' ').unwrap_or(value).to_string();
        match field {
            "id" if !value.contains('\0') => self.id = Some(value),
            "event" => self.event = Some(value),
            "data" => self.data.push(value),
            _ => {}
        }
        None
    }

    pub fn finish(&mut self) -> Option<SseMessage> {
        self.take_message()
    }

    fn take_message(&mut self) -> Option<SseMessage> {
        if self.data.is_empty() {
            self.id = None;
            self.event = None;
            return None;
        }
        let message = SseMessage {
            id: self.id.take(),
            event: self.event.take(),
            data: self.data.join("\n"),
        };
        self.data.clear();
        Some(message)
    }
}

/// 与 CLI 契约同一套 id 语法（apps/cli/src/a2ui/mod.rs 的 `valid_opaque_id`）：
/// 字母数字 + `-` `_` `.` `:`。聊天流的 owner 是 `chat:<bot>` 伪任务（含冒号），
/// 桌面壳只做形状校验、不另设更严的字集——否则 CLI 合法的回执会在壳侧被拒。
pub fn validate_id(value: &str, name: &str) -> Result<(), String> {
    if value.is_empty()
        || value.len() > 128
        || !value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b':'))
    {
        return Err(format!("{name} 不是合法标识符"));
    }
    Ok(())
}

fn validate_source_message_id(value: &str) -> Result<(), String> {
    if value.parse::<i64>().ok().filter(|seq| *seq > 0).is_none() {
        return Err("sourceMessageId 必须是正数十进制 feed 序号".into());
    }
    Ok(())
}

fn validate_a2ui_envelope(value: &serde_json::Value, keys: &[&str]) -> Result<(), String> {
    let object = value.as_object().ok_or("A2UI envelope 必须是对象")?;
    if object.get("version").and_then(serde_json::Value::as_str) != Some("1.0") {
        return Err("A2UI envelope version 必须为 1.0".into());
    }
    let count = keys.iter().filter(|key| object.contains_key(**key)).count();
    if count != 1 || object.len() != 2 {
        return Err("A2UI envelope 必须只含 version 与一个官方消息字段".into());
    }
    Ok(())
}

impl ChatStreamFrame {
    pub fn parse(raw: &str) -> Result<Self, String> {
        let value: serde_json::Value =
            serde_json::from_str(raw).map_err(|e| format!("chat stream frame 不是 JSON：{e}"))?;
        let id = |key: &str| -> Result<String, String> {
            let value = value[key]
                .as_str()
                .ok_or_else(|| format!("stream frame 缺少 {key}"))?;
            validate_id(value, key)?;
            Ok(value.to_string())
        };
        let kind = value["type"]
            .as_str()
            .ok_or("stream frame 缺少 type")?
            .to_string();
        let seq = value["seq"]
            .as_u64()
            .filter(|n| *n > 0)
            .ok_or("stream frame seq 必须从 1 起")?;
        let task_id = id("taskId")?;
        let session_id = id("sessionId")?;
        let source_message_id = id("sourceMessageId")?;
        validate_source_message_id(&source_message_id)?;
        if task_id != session_id {
            return Err("stream frame 的 taskId 与 sessionId 不一致".into());
        }
        match kind.as_str() {
            "text_delta"
                if value["text"].is_string()
                    && value["envelope"].is_null()
                    && value["error"].is_null() => {}
            "a2ui" if value["text"].is_null() && value["error"].is_null() => {
                validate_a2ui_envelope(
                    &value["envelope"],
                    &[
                        "createSurface",
                        "updateComponents",
                        "updateDataModel",
                        "deleteSurface",
                        "callRendererFunction",
                        "agentFunctionResponse",
                    ],
                )?;
            }
            "complete"
                if value["text"].is_null()
                    && value["envelope"].is_null()
                    && value["error"].is_null() => {}
            "error" if value["text"].is_null() && value["envelope"].is_null() => {
                let error = value["error"]
                    .as_object()
                    .ok_or("error frame 缺少 error 对象")?;
                if !error.get("code").is_some_and(serde_json::Value::is_string)
                    || !error
                        .get("message")
                        .is_some_and(serde_json::Value::is_string)
                    || !error
                        .get("retryable")
                        .is_some_and(serde_json::Value::is_boolean)
                {
                    return Err("error frame 字段不完整".into());
                }
            }
            "text_delta" | "a2ui" | "complete" | "error" => {
                return Err(format!("stream frame {kind} payload 不符合 tagged union"));
            }
            _ => return Err(format!("未知 chat stream frame type：{kind}")),
        }
        Ok(Self {
            task_id,
            bot_id: id("botId")?,
            session_id,
            source_message_id,
            stream_id: id("streamId")?,
            seq,
            kind,
            value,
        })
    }
}

pub fn validate_renderer_event(value: &serde_json::Value) -> Result<(), String> {
    validate_a2ui_envelope(
        value,
        &[
            "action",
            "callAgentFunction",
            "rendererFunctionResponse",
            "error",
        ],
    )
}

/// Builds the only host route for raw official renderer-to-agent A2UI events.
/// The WebView cannot choose a URL or claim native user activation.
pub fn build_a2ui_renderer_event(
    args: &serde_json::Value,
) -> Result<(String, serde_json::Value), String> {
    let id = |key: &str| -> Result<String, String> {
        let value = args[key]
            .as_str()
            .ok_or_else(|| format!("A2UI renderer event 缺少 {key}"))?;
        validate_id(value, key)?;
        Ok(value.to_string())
    };
    let task_id = id("taskId")?;
    let session_id = id("sessionId")?;
    let source_message_id = id("sourceMessageId")?;
    let stream_id = id("streamId")?;
    let event_id = id("eventId")?;
    if task_id != session_id {
        return Err("A2UI renderer event 的 taskId 与 sessionId 不一致".into());
    }
    validate_source_message_id(&source_message_id)?;
    let event = args
        .get("event")
        .cloned()
        .ok_or("A2UI renderer event 缺少 event")?;
    validate_renderer_event(&event)?;

    let mut body = serde_json::json!({
        "taskId": task_id,
        "sessionId": session_id,
        "sourceMessageId": source_message_id,
        "streamId": stream_id,
        "eventId": event_id,
        "event": event,
        "userActivation": false,
    });
    if let Some(model) = args.get("a2uiRendererDataModel") {
        let object = model
            .as_object()
            .ok_or("a2uiRendererDataModel 必须是对象")?;
        if object.len() != 2
            || object.get("version").and_then(serde_json::Value::as_str) != Some("1.0")
            || !object
                .get("surfaces")
                .is_some_and(serde_json::Value::is_object)
        {
            return Err("a2uiRendererDataModel 必须是 v1.0 的 {version, surfaces}".into());
        }
        body["a2uiRendererDataModel"] = model.clone();
    }
    let path = format!("/v1/a2ui/sessions/{session_id}/events");
    Ok((path, body))
}

/// 读取一段 SSE 连接；调用方在断线后用最后一个 seq 重连补拉。
pub fn stream_sse<F>(
    ep: &Endpoint,
    path: &str,
    native_only: bool,
    mut on_message: F,
) -> Result<(), String>
where
    F: FnMut(SseMessage) -> bool,
{
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(5))
        .timeout_read(Duration::from_secs(30))
        .build();
    let local_url = format!("http://{}{}", ep.addr, path);
    let plain: Box<dyn Read> = match open_sse(&agent, &local_url, &ep.token, None, native_only) {
        Ok(response) => Box::new(response.into_reader()),
        Err(OpenSseError::Transport(local_error)) => {
            let Some(relay) = &ep.relay else {
                return Err(local_error);
            };
            // 经 Relay 的实时流也只走密文（分帧模式）；没有 e2e_root 就报错，
            // 不降级成明文。
            open_sse_relay(&agent, relay, path, native_only).map_err(|error| match error {
                OpenSseError::Transport(message) | OpenSseError::Response(message) => message,
            })?
        }
        Err(OpenSseError::Response(message)) => return Err(message),
    };
    let mut reader = BufReader::new(plain);
    let mut parser = SseParser::default();
    let mut line = String::new();
    loop {
        line.clear();
        match reader.read_line(&mut line) {
            Ok(0) => break,
            Ok(_) => {
                if let Some(message) = parser.push_line(&line) {
                    if !on_message(message) {
                        return Ok(());
                    }
                }
            }
            Err(error) => return Err(format!("SSE 响应读取失败：{error}")),
        }
    }
    if let Some(message) = parser.finish() {
        let _ = on_message(message);
    }
    Ok(())
}

enum OpenSseError {
    Transport(String),
    Response(String),
}

fn open_sse(
    agent: &ureq::Agent,
    url: &str,
    token: &str,
    device_id: Option<&str>,
    native_only: bool,
) -> Result<ureq::Response, OpenSseError> {
    let mut request = agent
        .get(url)
        .set("accept", "text/event-stream")
        .set("x-pally-token", token);
    if let Some(device_id) = device_id {
        request = request.set("x-pally-device", device_id);
    }
    if native_only {
        request = request.set("x-pally-native", "1");
    }
    let response = match request.call() {
        Ok(response) => response,
        Err(ureq::Error::Status(_, response)) => {
            let status = response.status();
            let body = response.into_string().unwrap_or_default();
            return Err(OpenSseError::Response(format!("SSE HTTP {status}: {body}")));
        }
        Err(error) => return Err(OpenSseError::Transport(format!("SSE 请求失败：{error}"))),
    };
    if !(200..300).contains(&response.status()) {
        return Err(OpenSseError::Response(format!(
            "SSE HTTP {}",
            response.status()
        )));
    }
    if !response
        .header("content-type")
        .is_some_and(|value| value.to_ascii_lowercase().starts_with("text/event-stream"))
    {
        return Err(OpenSseError::Response(
            "SSE 响应 Content-Type 不正确".into(),
        ));
    }
    Ok(response)
}

/// 回退所需的 e2e 密钥：没有 `e2e_root` 就不走 Relay（绝不降级成明文）。
fn relay_key(relay: &RelayEndpoint) -> Result<[u8; 32], String> {
    relay
        .e2e_root
        .as_deref()
        .ok_or_else(|| "Relay 回退需要 e2e 根：升级 CLI 并重启 `pally serve`".to_string())
        .and_then(relay_e2e::key_from_hex)
}

/// 给 Relay 请求加加密头（票据密文 + 帧加密标记）。
fn relay_headers(
    request: ureq::Request,
    relay: &RelayEndpoint,
    token: &str,
    native_only: bool,
) -> ureq::Request {
    let request = request
        .set("x-pally-enc", relay_e2e::ENC)
        .set("x-pally-device", &relay.agent_device_id)
        .set("x-pally-token-enc", token)
        .set("content-type", "application/octet-stream");
    if native_only {
        request.set("x-pally-native", "1")
    } else {
        request
    }
}

/// 经 Relay 的 SSE：与普通请求同一线格式（`a256gcm-frames`），返回解密后的
/// 明文读取器。
fn open_sse_relay(
    agent: &ureq::Agent,
    relay: &RelayEndpoint,
    path: &str,
    native_only: bool,
) -> Result<Box<dyn Read>, OpenSseError> {
    let key = relay_key(relay).map_err(OpenSseError::Transport)?;
    let url = relay_url(&relay.base, &relay.agent_device_id, path);
    let token = relay_e2e::seal_token(&key, path, &relay.token).map_err(OpenSseError::Transport)?;
    // 同移动端：GET 也发加密的空 body（agent 对所有 E2E 请求都解封）。
    let payload = relay_e2e::seal_body(&key, path, b"").map_err(OpenSseError::Transport)?;
    let request = relay_headers(agent.get(&url), relay, &token, native_only)
        .set("accept", "text/event-stream");
    let response = match request.send_bytes(&payload) {
        Ok(response) => response,
        Err(ureq::Error::Status(status, response)) => {
            let detail = relay_e2e::read_all(response.into_reader(), &key, path)
                .ok()
                .and_then(|plain| String::from_utf8(plain).ok())
                .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
                .and_then(|value| value["error"]["message"].as_str().map(str::to_string))
                .unwrap_or_else(|| "无法解密".to_string());
            return Err(OpenSseError::Response(format!(
                "SSE HTTP {status}: {detail}"
            )));
        }
        Err(error) => return Err(OpenSseError::Transport(format!("SSE 请求失败：{error}"))),
    };
    let status = response.status();
    if !(200..300).contains(&status) {
        return Err(OpenSseError::Response(format!("SSE HTTP {status}")));
    }
    if !response
        .header("content-type")
        .is_some_and(|value| value.to_ascii_lowercase().starts_with("text/event-stream"))
    {
        return Err(OpenSseError::Response(
            "SSE 响应 Content-Type 不正确".into(),
        ));
    }
    Ok(Box::new(relay_e2e::FrameReader::new(
        response.into_reader(),
        key,
        path,
    )))
}

/// JSON 请求共用的 loopback 连接池（HTTP Keep-Alive）：壳的轮询一拍要打十几个
/// 端点，此前每请求都 `TcpStream::connect` + `Connection: close`——16 次 TCP
/// 握手 + 一堆 TIME_WAIT 全是白付的。连接池让同端点的请求复用连接（COMPAT
/// C-60 的「探测连接直接发请求」只是它的一半）。重定向关掉：契约端点不 30x，
/// 真给了就按响应体处理，不静默跟随。
static LOOPBACK_AGENT: OnceLock<ureq::Agent> = OnceLock::new();

fn loopback_agent() -> ureq::Agent {
    LOOPBACK_AGENT
        .get_or_init(|| {
            ureq::AgentBuilder::new()
                .redirects(0)
                .max_idle_connections(8)
                .max_idle_connections_per_host(8)
                .build()
        })
        .clone()
}

/// 一次性 agent（连接池可能被 `pally serve` 重启断掉——传输失败时用它重试，
/// 「过期连接」不等于「本机下线」，不能直接掉进 Relay 回退）。
fn fresh_agent() -> ureq::Agent {
    ureq::AgentBuilder::new().redirects(0).build()
}

/// 发一次 IPC 请求，返回响应 JSON（`ApiResponse` 信封原样交回）。
///
/// `native_only = true` 的调用带 `x-pally-native: 1`——只有宿主原生界面
/// （本壳）会这么发；TSX 模块既没有 loopback 网络能力，也不得携带该头。
pub fn request(
    ep: &Endpoint,
    method: &str,
    path: &str,
    body: Option<&serde_json::Value>,
    native_only: bool,
) -> Result<serde_json::Value, String> {
    request_with_timeout(ep, method, path, body, native_only, Duration::from_secs(10))
}

/// 同 [`request`]，但超时可调——语音转写 / 流式收尾要等上游，10s 不够。
pub fn request_with_timeout(
    ep: &Endpoint,
    method: &str,
    path: &str,
    body: Option<&serde_json::Value>,
    native_only: bool,
    timeout: Duration,
) -> Result<serde_json::Value, String> {
    // 本机优先（loopback 直连，Keep-Alive 池复用连接）；连不上且有云端 Relay
    // 配置 → 走 HTTPS 回退（P1.1 壳切云端端点：远端 agent 经 TunnelDO 暴露
    // 同一契约）。
    let url = format!("http://{}{}", ep.addr, path);
    let mk_req = |agent: ureq::Agent| -> ureq::Request {
        let mut req = agent
            .request(method, &url)
            .set("Content-Type", "application/json")
            .set("x-pally-token", &ep.token)
            .timeout(timeout);
        if native_only {
            req = req.set("x-pally-native", "1");
        }
        req
    };
    let body_text = body.map(|b| b.to_string()).unwrap_or_default();
    let resp = match mk_req(loopback_agent()).send_string(&body_text) {
        Ok(response) => response,
        // 非 2xx 也带着 API 信封，不能当传输失败（ureq 2 的 Status 语义）。
        Err(ureq::Error::Status(_, response)) => response,
        Err(_) => {
            // 池连接可能已被对端关掉（`pally serve` 重启过）：用一次性连接重试
            // 一次，再失败才按「连不上本机」处理。
            match mk_req(fresh_agent()).send_string(&body_text) {
                Ok(response) => response,
                Err(ureq::Error::Status(_, response)) => response,
                Err(local_err) => {
                    if let Some(relay) = &ep.relay {
                        return request_relay(relay, method, path, body, native_only);
                    }
                    return Err(format!("连不上 {}：{local_err}", ep.addr));
                }
            }
        }
    };

    let mut raw = Vec::new();
    resp.into_reader()
        .read_to_end(&mut raw)
        .map_err(|e| format!("响应读取失败：{e}"))?;
    let text = String::from_utf8_lossy(&raw);
    let v: serde_json::Value = serde_json::from_str(text.trim())
        .map_err(|e| format!("响应不是 JSON：{e}（前 200 字节：{:.200}）", text.trim()))?;
    if v["status"] == "err" {
        if path.starts_with("/v1/collaboration/") {
            return Err(format!("PALLY_COLLAB_API_ERROR:{}", v["error"]));
        }
        return Err(v["error"]["message"]
            .as_str()
            .unwrap_or("未知错误（native_only？）")
            .to_string());
    }
    Ok(v)
}

/// 云端回退：HTTPS 经 Relay 的 `/c/<agent_id><path>`（TunnelDO 透传同一契约）。
/// ureq（阻塞，带 rustls）——壳的轮询节奏 2s，阻塞线程不进主线程。
fn request_relay(
    relay: &RelayEndpoint,
    method: &str,
    path: &str,
    body: Option<&serde_json::Value>,
    native_only: bool,
) -> Result<serde_json::Value, String> {
    // Relay 的路由是 `/c/<device_id>/…`（`apps/server/src/index.ts` 的数据面
    // 正则 `^/c/(dev_[0-9a-f]{32})(/.*)$`）——只拼 `base + path` 会落到控制面
    // 的 404。`x-pally-device` 头不参与路由。
    //
    // 请求与响应都走 e2e（`x-pally-enc: a256gcm-frames`）：以前这里把 owner
    // 主 token 明文放进 `x-pally-token`，Relay 运营方既能读全部正文，又能
    // 拿 token + URL 里的 device_id 直接接管本机 API。
    let key = relay_key(relay)?;
    let url = relay_url(&relay.base, &relay.agent_device_id, path);
    let body_text = body.map(|b| b.to_string());
    let payload = relay_e2e::seal_body(&key, path, body_text.as_deref().unwrap_or("").as_bytes())?;
    let token = relay_e2e::seal_token(&key, path, &relay.token)?;
    let req = relay_headers(ureq::request(method, &url), relay, &token, native_only);
    let resp = match req.send_bytes(&payload) {
        Ok(response) => response,
        // ureq 2 returns non-2xx responses as Status; the body still contains the
        // API envelope and must not be mistaken for a transport failure.
        Err(ureq::Error::Status(_, response)) => response,
        Err(error) => return Err(format!("Relay 请求失败：{error}")),
    };
    let status = resp.status();
    let plain = relay_e2e::read_all(resp.into_reader(), &key, path).map_err(|e| {
        format!("Relay 响应无法解密（HTTP {status}，可能是 Relay 侧错误或 CLI 未升级）：{e}")
    })?;
    let value: serde_json::Value =
        serde_json::from_slice(&plain).map_err(|e| format!("Relay 响应不是 JSON：{e}"))?;
    if value["status"] == "err" {
        if path.starts_with("/v1/collaboration/") {
            return Err(format!("PALLY_COLLAB_API_ERROR:{}", value["error"]));
        }
        return Err(value["error"]["message"]
            .as_str()
            .unwrap_or("未知错误（native_only？）")
            .to_string());
    }
    Ok(value)
}

/// 拼 Relay 数据面 URL：`{base}/c/{agent}{path}`。
///
/// 抽出来单独可测：路由前缀漏了会静默落到控制面 404（实测回归点）。
pub fn relay_url(base: &str, agent: &str, path: &str) -> String {
    let base = base.trim_end_matches('/');
    let suffix = if path.starts_with('/') {
        path.to_string()
    } else {
        format!("/{path}")
    };
    format!("{base}/c/{agent}{suffix}")
}

#[cfg(test)]
mod url_tests {
    use super::{relay_url, request, Endpoint, RelayEndpoint};

    /// 端到端：本机不可达且配置了 Relay 时，请求必须走到
    /// `/c/<agent>/<path>`（数据面路由），且只发密文（owner token 与正文都不出明文）。
    #[test]
    fn request_falls_back_to_relay_with_device_prefix() {
        use std::io::{BufRead, BufReader, Read as _, Write};
        use std::net::TcpListener;
        use std::sync::mpsc;

        let listener = TcpListener::bind("127.0.0.1:0").expect("bind");
        let relay_addr = listener.local_addr().expect("addr").to_string();
        let (tx, rx) = mpsc::channel::<String>();
        std::thread::spawn(move || {
            let Ok((mut stream, _)) = listener.accept() else {
                return;
            };
            let mut reader = BufReader::new(stream.try_clone().expect("clone"));
            let mut line = String::new();
            let _ = reader.read_line(&mut line);
            let path = line.split_whitespace().nth(1).unwrap_or("/").to_string();
            let mut headers = String::new();
            while reader.read_line(&mut headers).is_ok_and(|n| n > 2) {}
            // 读完请求体再回包：否则服务端先关连接、客户端发送中的 socket 会报错。
            let len = headers.lines().find_map(|line| {
                let (key, value) = line.split_once(':')?;
                (key.trim().eq_ignore_ascii_case("content-length"))
                    .then(|| value.trim().parse::<usize>().ok())
                    .flatten()
            });
            if let Some(len) = len {
                let mut body = vec![0u8; len];
                let _ = reader.read_exact(&mut body);
            }
            let _ = tx.send(format!("{path}\n{headers}"));
            // 回一封分帧密文（与 `pally serve` 的 `a256gcm-frames` 同格式）。
            let key = crate::relay_e2e::key_from_hex(&"ab".repeat(32)).expect("key");
            let plain = r#"{"status":"ok","data":{"contract_version":1},"schema_version":1}"#;
            let sealed =
                crate::relay_e2e::seal(&key, "/v1/health", plain.as_bytes()).expect("seal");
            let mut frame = (sealed.len() as u32).to_be_bytes().to_vec();
            frame.extend_from_slice(&sealed);
            let head = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nx-pally-enc: a256gcm-frames\r\nContent-Length: {}\r\n\r\n",
                frame.len()
            );
            let _ = stream.write_all(head.as_bytes());
            let _ = stream.write_all(&frame);
            let _ = stream.flush();
        });

        let ep = Endpoint {
            // 端口 1 必然连不上：强制走回退。
            addr: "127.0.0.1:1".into(),
            token: "device-ticket".into(),
            relay: Some(RelayEndpoint {
                base: format!("http://{relay_addr}"),
                agent_device_id: "dev_0123456789abcdef0123456789abcdef".into(),
                token: "relay-token".into(),
                e2e_root: Some("ab".repeat(32)),
            }),
        };

        let v = request(&ep, "GET", "/v1/health", None, true).expect("relay fallback");
        assert_eq!(v["status"], "ok");
        let seen = rx
            .recv_timeout(std::time::Duration::from_secs(5))
            .expect("server saw request");
        let lower = seen.to_lowercase();
        assert!(
            seen.starts_with("/c/dev_0123456789abcdef0123456789abcdef/v1/health"),
            "回退请求必须带数据面前缀：{seen}"
        );
        assert!(
            lower.contains("x-pally-device: dev_0123"),
            "应带 agent 头：{seen}"
        );
        assert!(
            lower.contains("x-pally-enc: a256gcm-frames"),
            "回退必须走分帧密文：{seen}"
        );
        assert!(
            lower.contains("x-pally-token-enc:"),
            "票据要加密透传：{seen}"
        );
        assert!(
            !lower.contains("x-pally-token: relay-token"),
            "owner token 不得明文出机：{seen}"
        );
        assert!(
            lower.contains("x-pally-native: 1"),
            "native 头要透传：{seen}"
        );
    }

    /// 没有 e2e 根就不回退：宁可报错，也不把 token 与正文明文交给 Relay。
    #[test]
    fn relay_fallback_requires_e2e_root() {
        let ep = Endpoint {
            addr: "127.0.0.1:1".into(),
            token: "device-ticket".into(),
            relay: Some(RelayEndpoint {
                base: "http://127.0.0.1:1".into(),
                agent_device_id: "dev_0123456789abcdef0123456789abcdef".into(),
                token: "relay-token".into(),
                e2e_root: None,
            }),
        };
        let err = request(&ep, "GET", "/v1/health", None, false).expect_err("必须拒绝明文回退");
        assert!(err.contains("e2e 根"), "{err}");
    }

    #[test]
    fn sse_parser_keeps_frame_id_event_and_data() {
        let mut parser = super::SseParser::default();
        assert!(parser.push_line("id: stream-1:1").is_none());
        assert!(parser.push_line("event: chat.stream.frame").is_none());
        assert!(parser
            .push_line("data: {\"type\":\"text_delta\"}")
            .is_none());
        let frame = parser
            .push_line("")
            .expect("blank line terminates SSE frame");
        assert_eq!(frame.id.as_deref(), Some("stream-1:1"));
        assert_eq!(frame.event.as_deref(), Some("chat.stream.frame"));
        assert_eq!(frame.data, "{\"type\":\"text_delta\"}");
    }

    #[test]
    fn stream_receipt_and_frame_use_task_scoped_identity() {
        let receipt = super::ChatStreamStartReceipt::parse(&serde_json::json!({
            "requestId": "req-1",
            "taskId": "task-1",
            "botId": "bot-1",
            "sessionId": "task-1",
            "sourceMessageId": "42",
            "streamId": "stream-1",
            "afterSeq": 0,
        }))
        .expect("valid start receipt");
        assert_eq!(receipt.request_id, "req-1");
        assert_eq!(receipt.task_id, "task-1");
        assert_eq!(receipt.session_id, "task-1");
        assert!(super::ChatStreamStartReceipt::parse(&serde_json::json!({
            "requestId": "req-1",
            "taskId": "task-1",
            "botId": "bot-1",
            "sessionId": "other-task",
            "sourceMessageId": "42",
            "streamId": "stream-1",
            "afterSeq": 0,
        }))
        .is_err());

        let raw = serde_json::json!({
            "taskId": "task-1",
            "botId": "bot-1",
            "sessionId": "task-1",
            "sourceMessageId": "42",
            "streamId": "stream-1",
            "seq": 1,
            "type": "text_delta",
            "text": "hello",
        })
        .to_string();
        let frame = super::ChatStreamFrame::parse(&raw).expect("valid stream frame");
        assert_eq!(frame.task_id, "task-1");
        assert_eq!(frame.seq, 1);
        let bad_source = raw.replace("\"42\"", "\"feed-42\"");
        assert!(super::ChatStreamFrame::parse(&bad_source).is_err());
    }

    #[test]
    fn renderer_event_builder_pins_cli_route_and_never_claims_user_activation() {
        let args = serde_json::json!({
            "taskId": "task-1",
            "sessionId": "task-1",
            "sourceMessageId": "42",
            "streamId": "stream-1",
            "eventId": "event-1",
            "event": { "version": "1.0", "action": {} },
            "userActivation": true,
            "a2uiRendererDataModel": { "version": "1.0", "surfaces": { "s1": {} } },
        });
        let (path, body) = super::build_a2ui_renderer_event(&args).expect("valid renderer event");
        assert_eq!(path, "/v1/a2ui/sessions/task-1/events");
        assert_eq!(body["taskId"], "task-1");
        assert_eq!(body["eventId"], "event-1");
        assert_eq!(body["event"], args["event"]);
        assert_eq!(body["userActivation"], false);
        let refusal = serde_json::json!({
            "taskId": "task-1",
            "sessionId": "task-1",
            "sourceMessageId": "42",
            "streamId": "stream-1",
            "eventId": "event-2",
            "event": {
                "version": "1.0",
                "rendererFunctionResponse": {
                    "functionCallId": "call-1",
                    "error": {
                        "code": "INVALID_FUNCTION_CALL",
                        "message": "Function 'openUrl' requires user activation context to execute."
                    }
                }
            }
        });
        let (_, refusal_body) =
            super::build_a2ui_renderer_event(&refusal).expect("official function refusal envelope");
        assert_eq!(
            refusal_body["event"]["rendererFunctionResponse"]["functionCallId"],
            "call-1"
        );
        assert_eq!(
            refusal_body["event"]["rendererFunctionResponse"]["error"]["code"],
            "INVALID_FUNCTION_CALL"
        );
        assert_eq!(
            refusal_body["event"]["rendererFunctionResponse"]["error"]["message"],
            "Function 'openUrl' requires user activation context to execute."
        );
        assert_eq!(refusal_body["userActivation"], false);
        assert!(super::build_a2ui_renderer_event(&serde_json::json!({
            "taskId": "task-1",
            "sessionId": "task-2",
            "sourceMessageId": "42",
            "streamId": "stream-1",
            "eventId": "event-1",
            "event": { "version": "1.0", "action": {} },
        }))
        .is_err());
    }

    #[test]
    fn relay_url_carries_the_device_prefix() {
        // 与 apps/server 的数据面路由一致：/c/<dev_id>/<path>
        assert_eq!(
            relay_url(
                "https://r.example",
                "dev_0123456789abcdef0123456789abcdef",
                "/v1/health"
            ),
            "https://r.example/c/dev_0123456789abcdef0123456789abcdef/v1/health"
        );
        // 尾斜杠与缺前导斜杠都要规范化。
        assert_eq!(
            relay_url("https://r.example/", "dev_x", "v1/task/list?brief=1"),
            "https://r.example/c/dev_x/v1/task/list?brief=1"
        );
    }
}
