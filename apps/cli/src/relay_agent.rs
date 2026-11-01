//! Relay agent 出站端（P1.2）—— `pally serve` 把本机 IPC 经 Relay 暴露给
//! 远端设备（ADR-0004 数据面 / ADR-0013 帧协议）。
//!
//! 拓扑：本进程既是 loopback IPC 服务端（`api::server`），又**主动出站** WSS
//! 连 Relay 的 TunnelDO，把客户端（壳/手机）经 Relay 打进来的 HTTP 请求转给
//! 自己的 runtime——即「desktop agent」角色。
//!
//! 硬约束：
//! - 鉴权：agent 用实例密钥给自己签 `tk1.` 票据（device_id = 本机 agent 身份，
//!   持久化在 `data_dir/relay_agent.json`）。Relay 只验签与过期。
//! - 重连：[`crate::reconnect::ReconnectState`] 指数退避 + 全抖动；
//!   注册成功才 reset（ADR-0013：注册失败不应以固定节奏打 Relay）。
//! - 帧语义：`hreq → 本地转发 → hres/hchunk/hend/herr`；`hcancel` 时取消
//!   在途转发。不理解业务语义——转发目标就是本进程的 API handler。
//! - 正文纪律：帧内容只进内存管道，不落日志（NFR-PRIV-1）。

use std::sync::Arc;
use std::time::Duration;

use futures::FutureExt;
use futures::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::Message;

use crate::error::{Error, Result};
use crate::reconnect::ReconnectState;
use crate::runtime::Runtime;

/// agent 身份持久化文件（`data_dir/relay_agent.json`）。
#[derive(Debug, serde::Serialize, serde::Deserialize)]
struct AgentIdentity {
    device_id: String,
}

fn load_or_create_identity(cfg: &crate::config::Config) -> Result<AgentIdentity> {
    let path = cfg.data_dir.join("relay_agent.json");
    if let Ok(raw) = std::fs::read_to_string(&path) {
        if let Ok(id) = serde_json::from_str::<AgentIdentity>(&raw) {
            return Ok(id);
        }
    }
    // 本机 agent 身份：与外部设备同一命名空间（Relay 按它寻址 DO），
    // 但不进 D1 设备表——它的票据由本机实例密钥自签自验。
    let id = AgentIdentity {
        device_id: format!("dev_{}", uuid::Uuid::now_v7().simple()),
    };
    std::fs::create_dir_all(&cfg.data_dir)?;
    std::fs::write(&path, serde_json::to_string_pretty(&id)?)
        .map_err(|e| Error::config(format!("写 {} 失败：{e}", path.display())))?;
    Ok(id)
}

/// 在途转发的取消句柄（hcancel 用）。
type AbortMap =
    std::sync::Mutex<std::collections::HashMap<String, tokio_util::sync::CancellationToken>>;

/// 启动 agent 出站循环（阻塞当前任务；由 `serve` 的调用方 spawn）。
///
/// `relay_url`：Relay 的 ws(s) 基址，如 `wss://pally.example.workers.dev`。
pub async fn run(rt: Arc<Runtime>, relay_url: String) -> Result<()> {
    let identity = load_or_create_identity(&rt.config)?;
    let ticket = sign_agent_ticket(&rt, &identity.device_id)?;
    let mut recon = ReconnectState::new();
    let aborts: Arc<AbortMap> = Arc::default();

    loop {
        let url = format!("{relay_url}/agent?device={}", identity.device_id);
        let ws = match connect_and_register(&url, &ticket).await {
            Ok(ws) => {
                recon.reset();
                tracing::info!(target: "pally::relay", relay = %relay_url, "Relay 隧道已注册");
                ws
            }
            Err(e) => {
                let delay = recon.failed(rng01());
                tracing::warn!(
                    target: "pally::relay",
                    "Relay 连接失败（{e}），{:.1}s 后重试",
                    delay.as_secs_f64()
                );
                tokio::time::sleep(delay).await;
                continue;
            }
        };

        // 单次连接的收发循环；断开（任何原因）回到外层重连。
        if let Err(e) = session(rt.clone(), ws, &aborts).await {
            tracing::warn!(target: "pally::relay", "隧道会话结束：{e}");
        }
        aborts.lock().expect("abort map poisoned").clear();
        let delay = recon.failed(rng01());
        tokio::time::sleep(delay).await;
    }
}

/// 全抖动的随机数（0..1）。重连节奏不需要密码学随机；
/// 用 uuid v4 的低位凑（无新依赖，熵足够分散重连时刻）。
fn rng01() -> f64 {
    let u = uuid::Uuid::new_v4();
    let n = u.as_u128() & 0xFFFF_FFFF;
    (n as f64 / 0x1_0000_0000u128 as f64).clamp(0.0, 0.999_999)
}

/// 用实例密钥给 agent 身份签一张短期票据（与 device/mod.rs 同格式）。
fn sign_agent_ticket(rt: &Runtime, device_id: &str) -> Result<String> {
    // issue_ticket 返回 (ticket, expires_at)；到期前我们总是整连接重建，
    // 这里直接签一张长 TTL（会话级）——票据只在 register 帧出现一次。
    let (ticket, _exp) = crate::device::issue_ticket(
        rt.instance_key(),
        device_id,
        86_400, // 24h：单次进程生命周期内足够；进程重启重签
        crate::util::now_ms(),
    )?;
    Ok(ticket)
}

async fn connect_and_register(
    url: &str,
    ticket: &str,
) -> std::result::Result<
    tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>,
    String,
> {
    let request = url
        .into_client_request()
        .map_err(|e| format!("Relay URL 非法：{e}"))?;
    let (mut ws, _resp) = tokio_tungstenite::connect_async(request)
        .await
        .map_err(|e| format!("连接失败：{e}"))?;
    // 不预 split：注册完成后要**原样**把整条流交回 session（同一 socket，
    // registered 状态在 DO 侧 attachment 里，换 socket 即丢失）。

    let register = json!({ "t": "register", "ticket": ticket });
    ws.send(Message::Text(register.to_string().into()))
        .await
        .map_err(|e| format!("register 发送失败：{e}"))?;

    // 只等一帧：registered 或 error。
    let reply = tokio::time::timeout(Duration::from_secs(10), async {
        loop {
            let msg = ws
                .next()
                .await
                .ok_or_else(|| "连接在注册前关闭".to_string())?
                .map_err(|e| format!("register 读失败：{e}"))?;
            if let Message::Text(t) = msg {
                return Ok::<Value, String>(serde_json::from_str(&t).unwrap_or(Value::Null));
            }
        }
    })
    .await
    .map_err(|_| "register 超时".to_string())??;

    if reply["t"] == "registered" {
        return Ok(ws);
    }
    Err(format!(
        "register 被拒：{}",
        reply["message"].as_str().unwrap_or("未知")
    ))
}

/// 一次已注册连接的收发循环。
async fn session(
    rt: Arc<Runtime>,
    ws: tokio_tungstenite::WebSocketStream<
        tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>,
    >,
    aborts: &Arc<AbortMap>,
) -> Result<()> {
    let (mut sink, mut stream) = ws.split();
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<Message>();

    // 出站写任务：所有发往 Relay 的帧都走 tx（handler 与会话层共用）。
    let writer = tokio::spawn(async move {
        while let Some(msg) = rx.recv().await {
            if sink.send(msg).await.is_err() {
                break;
            }
        }
    });

    let result = loop {
        let msg = match stream.next().await {
            Some(Ok(m)) => m,
            Some(Err(e)) => break Err(Error::config(format!("Relay 读失败：{e}"))),
            None => break Ok(()),
        };
        let text = match msg {
            Message::Text(t) => t,
            Message::Ping(_) | Message::Pong(_) | Message::Frame(_) => continue,
            Message::Close(_) => break Ok(()),
            Message::Binary(_) => continue,
        };
        let frame: Value = match serde_json::from_str(&text) {
            Ok(v) => v,
            Err(_) => continue,
        };
        match frame["t"].as_str() {
            Some("hreq") => {
                let tx = tx.clone();
                let rt = rt.clone();
                let aborts = aborts.clone();
                let frame = frame.clone();
                tokio::spawn(async move {
                    let res = std::panic::AssertUnwindSafe(handle_hreq(rt, frame, tx, aborts))
                        .catch_unwind()
                        .await;
                    if let Err(p) = res {
                        let msg = p
                            .downcast_ref::<&str>()
                            .map(|s| s.to_string())
                            .or_else(|| p.downcast_ref::<String>().cloned())
                            .unwrap_or_else(|| "unknown panic".into());
                        tracing::error!(target: "pally::relay", "handle_hreq panic: {msg}");
                    }
                });
            }
            Some("hcancel") => {
                if let Some(id) = frame["id"].as_str() {
                    if let Some(token) = aborts.lock().expect("poisoned").remove(id) {
                        token.cancel();
                    }
                }
            }
            Some("wopen") => {
                // WebSocket 桥接（浏览器/壳的 WS 场景）：P1.2 先回 werr——
                // 本地转发 HTTP 已覆盖壳的全部现有调用（纯 request/response）。
                let _ = tx.send(Message::Text(
                    json!({ "t": "werr", "id": frame["id"], "message": "ws bridging not yet supported" })
                        .to_string()
                        .into(),
                ));
            }
            _ => {}
        }
    };

    writer.abort();
    result
}

/// hreq → 本地 HTTP → hres/hchunk/hend。
///
/// 转发目标 = 本进程自己的 loopback IPC（runtime 未暴露 request 级接口，
/// 复用 `api::server` 的 HTTP 语义最薄——不需要第二套 handler）。
async fn handle_hreq(
    rt: Arc<Runtime>,
    frame: Value,
    tx: tokio::sync::mpsc::UnboundedSender<Message>,
    aborts: Arc<AbortMap>,
) {
    let id = frame["id"].as_str().unwrap_or("").to_string();
    if id.is_empty() {
        return;
    }
    let method = frame["method"].as_str().unwrap_or("GET").to_string();
    let path = frame["path"].as_str().unwrap_or("/").to_string();
    let mut body = frame["b"]
        .as_str()
        .and_then(base64_decode)
        .unwrap_or_default();

    let send = |tx: &tokio::sync::mpsc::UnboundedSender<Message>, v: Value| {
        let _ = tx.send(Message::Text(v.to_string().into()));
    };

    // E2E 帧体解密（P1.2）：客户端 HTTP 头带 `x-pally-enc: a256gcm` 标记 +
    // `x-pally-device`。密钥按 device_id 从实例密钥派生（与换票响应的
    // e2e_root 同源）——Relay 只见密文（PRD §6.2）。解密失败回 herr
    // （不回明文细节）。
    let enc = frame["headers"]["x-pally-enc"].as_str() == Some("a256gcm");
    tracing::info!(target: "pally::relay", id = %id, enc, headers = %frame["headers"], "hreq 到达 agent");
    let client_device = frame["headers"]["x-pally-device"]
        .as_str()
        .unwrap_or("")
        .to_string();
    let mut e2e_headers = serde_json::Map::new();
    let mut e2e_key = [0u8; 32];
    if enc {
        if client_device.is_empty() {
            send(
                &tx,
                json!({ "t": "herr", "id": id, "message": "e2e: missing device" }),
            );
            return;
        }
        match crate::e2e::frame_key(&rt.e2e_root_for_device(&client_device)) {
            Ok(k) => e2e_key = k,
            Err(_) => {
                send(
                    &tx,
                    json!({ "t": "herr", "id": id, "message": "e2e: bad key" }),
                );
                return;
            }
        }
        // AAD 与客户端约定 = 请求 path（客户端不知道 Relay 分配的帧 id）。
        body = match crate::e2e::open(&e2e_key, &path, &body) {
            Ok(b) => b,
            Err(e) => {
                tracing::warn!(target: "pally::relay", id = %id, "e2e 解密失败：{e}");
                send(
                    &tx,
                    json!({ "t": "herr", "id": id, "message": "e2e: decrypt failed" }),
                );
                return;
            }
        };
        tracing::info!(target: "pally::relay", id = %id, "e2e 解密成功，体 {}B", body.len());
        e2e_headers.insert(
            "x-pally-enc".to_string(),
            Value::String("a256gcm".to_string()),
        );
        // 客户端加密时 content-type 是传输外壳（octet-stream）；解密后
        // 恢复内层类型——本地 API 全 JSON，固定回来。
        e2e_headers.insert(
            "content-type".to_string(),
            Value::String("application/json".to_string()),
        );
    }

    // 本地 bind：agent 与 IPC 服务端同进程，直接连自己。
    let addr = format!("http://{}{}", rt.config.bind, path);
    let client = reqwest::Client::new();
    let mut req = client.request(
        reqwest::Method::from_bytes(method.as_bytes()).unwrap_or(reqwest::Method::GET),
        &addr,
    );
    if let Some(h) = frame["headers"].as_object() {
        for (k, v) in h {
            if let Some(vs) = v.as_str() {
                // 隧道逐跳头在 Relay 侧已剥；这里只透传业务头。
                // enc 时 content-type 由 e2e_headers 恢复（外壳是 octet-stream）。
                if k != "content-length" && !(enc && k == "content-type") {
                    req = req.header(k, vs);
                }
            }
        }
    }
    for (k, v) in &e2e_headers {
        if let Some(vs) = v.as_str() {
            req = req.header(k, vs);
        }
    }
    if !body.is_empty() {
        req = req.body(body);
    }

    let token = tokio_util::sync::CancellationToken::new();
    aborts
        .lock()
        .expect("poisoned")
        .insert(id.clone(), token.clone());

    match tokio::select! {
        r = req.send() => r,
        _ = token.cancelled() => {
            aborts.lock().expect("poisoned").remove(&id);
            return; // Relay 已不再等这个 id
        }
    } {
        Ok(resp) => {
            let status = resp.status().as_u16();
            let mut headers = serde_json::Map::new();
            for (k, v) in resp.headers() {
                if k == reqwest::header::CONTENT_LENGTH || k == reqwest::header::CONNECTION {
                    continue;
                }
                if let Ok(vs) = v.to_str() {
                    headers.insert(k.as_str().to_string(), Value::String(vs.to_string()));
                }
            }
            if !e2e_headers.is_empty() {
                for (k, v) in &e2e_headers {
                    headers.insert(k.clone(), v.clone());
                }
            }
            send(
                &tx,
                json!({ "t": "hres", "id": id, "status": status, "headers": headers }),
            );

            // 流式转发 body（SSE / 大响应不占死内存）。
            use futures::StreamExt as _;
            let mut stream = resp.bytes_stream();
            loop {
                tokio::select! {
                    chunk = stream.next() => match chunk {
                        Some(Ok(bytes)) => {
                            let payload = if enc {
                                match crate::e2e::seal(&e2e_key, &path, &bytes) {
                                    Ok(b) => b,
                                    Err(_) => {
                                        send(&tx, json!({ "t": "herr", "id": id, "message": "e2e: encrypt failed" }));
                                        break;
                                    }
                                }
                            } else {
                                bytes.to_vec()
                            };
                            send(&tx, json!({
                                "t": "hchunk", "id": id,
                                "b": base64_encode(&payload),
                            }));
                        }
                        Some(Err(e)) => {
                            send(&tx, json!({ "t": "herr", "id": id, "message": e.to_string() }));
                            break;
                        }
                        None => {
                            send(&tx, json!({ "t": "hend", "id": id }));
                            break;
                        }
                    },
                    _ = token.cancelled() => break, // hcancel 已发；无需再回帧
                }
            }
        }
        Err(e) => {
            send(
                &tx,
                json!({ "t": "herr", "id": id, "message": e.to_string() }),
            );
        }
    }
    aborts.lock().expect("poisoned").remove(&id);
}

fn base64_encode(bytes: &[u8]) -> String {
    use base64::Engine;
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

fn base64_decode(s: &str) -> Option<Vec<u8>> {
    use base64::Engine;
    base64::engine::general_purpose::STANDARD.decode(s).ok()
}
