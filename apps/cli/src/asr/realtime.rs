//! 流式识别（边录边转，ADR-0024）：每个会话一个 tokio 任务持有到 provider 的
//! WebSocket，样本经 mpsc 送入，finish 后回传最终文本。
//!
//! 三个协议家族各一个适配器（协议事实以各家文档为准）：
//! - **OpenAI Realtime 风格**（JSON 文本帧 + base64 PCM）：OpenAI
//!   `wss://api.openai.com/v1/realtime?intent=transcription`、SenseAudio
//!   `wss://api.senseaudio.cn/ws/v1/realtime/transcriptions`——首条配置消息
//!   两家形状不同，`input_audio_buffer.append` 与转写完成事件同名同形。
//! - **Deepgram Flux**（JSON 控制 + 二进制 s16le 帧）：
//!   `wss://api.deepgram.com/v2/listen`，`Authorization: Token`。
//! - **火山 v3 sauc**（自定义 4 字节头二进制帧 + gzip）：
//!   `wss://openspeech.bytedance.com/api/v3/sauc/bigmodel_async`。
//!
//! 音频只在本机内存与所选 provider 之间流转：不落盘、不进日志。
//! shortcut: 火山帧内序号与负序号收尾的细节以官方文档推得，尚未用真实凭证
//! 联调，首次实测可能要校正字节序。

use std::collections::BTreeMap;
use std::time::Duration;

use base64::Engine as _;
use futures::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio::sync::{mpsc, oneshot};
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;
use tokio_tungstenite::{connect_async, tungstenite::Message};

use super::wav;
use crate::error::{Error, Result};

/// 会话内控制消息：一批 [-1,1] 单声道 16kHz 样本，或收尾指令。
pub enum SessionCmd {
    Audio(Vec<f32>),
    Finish,
}

/// finish 后等服务端最终文本的最长时间。
const FINAL_TIMEOUT: Duration = Duration::from_secs(20);

/// 一个流式会话的壳侧句柄：`append` 随时可发（连接未就绪时静默丢弃，
/// 首帧样本丢失可接受——录音起步通常是无声段）；`finish` 前必须先发过 Finish。
pub struct SessionHandle {
    tx: mpsc::UnboundedSender<SessionCmd>,
    done: std::sync::Mutex<Option<oneshot::Receiver<Result<String>>>>,
}

impl SessionHandle {
    /// 只由 `AsrManager::open_session` 构造（字段私有）。
    pub fn new(
        tx: mpsc::UnboundedSender<SessionCmd>,
        done: std::sync::Mutex<Option<oneshot::Receiver<Result<String>>>>,
    ) -> Self {
        Self { tx, done }
    }

    pub fn append(&self, samples: Vec<f32>) {
        let _ = self.tx.send(SessionCmd::Audio(samples));
    }
    pub fn request_finish(&self) {
        let _ = self.tx.send(SessionCmd::Finish);
    }
    /// 取走最终结果通道（只此一次；之后 `finish` 等它）。
    pub fn take_done(&self) -> oneshot::Receiver<Result<String>> {
        self.done
            .lock()
            .expect("asr session done")
            .take()
            .expect("done 已被取走")
    }
}

/// 会话任务入口：跑在独立 tokio 任务里，结束时把结果（或错误）发回 oneshot。
pub async fn run(
    provider: &'static str,
    model: String,
    app_id: String,
    key: String,
    mut rx: mpsc::UnboundedReceiver<SessionCmd>,
    done: oneshot::Sender<Result<String>>,
) {
    let result = match provider {
        "openai" | "senseaudio" => openai_realtime(provider, &model, &key, &mut rx).await,
        "deepgram" => deepgram_flux(&model, &key, &mut rx).await,
        "volcengine" => volcengine_stream(&model, &app_id, &key, &mut rx).await,
        other => Err(Error::config(format!("{other} 不支持流式识别"))),
    };
    let _ = done.send(result);
}

// ---- 共用件 ----

type WsStream =
    tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;
type WsParts = (
    futures::stream::SplitSink<WsStream, Message>,
    futures::stream::SplitStream<WsStream>,
);

/// 建连并拆成（写、读）两半；`headers` 附加鉴权头。
async fn connect(url: &str, provider: &str, headers: &[(&str, String)]) -> Result<WsParts> {
    let mut req = url
        .into_client_request()
        .map_err(|e| Error::config(format!("{provider} WebSocket 请求构造失败：{e}")))?;
    for (k, v) in headers {
        let name = tokio_tungstenite::tungstenite::http::HeaderName::from_bytes(k.as_bytes())
            .map_err(|e| Error::config(format!("{provider} 请求头 {k} 非法：{e}")))?;
        req.headers_mut().insert(
            name,
            HeaderValue::from_str(v)
                .map_err(|e| Error::config(format!("{provider} 请求头值非法：{e}")))?,
        );
    }
    let (ws, _) = connect_async(req)
        .await
        .map_err(|e| Error::config(format!("{provider} 连接失败：{e}")))?;
    Ok(ws.split())
}

async fn send_text(
    write: &mut futures::stream::SplitSink<WsStream, Message>,
    provider: &str,
    v: &Value,
) -> Result<()> {
    write
        .send(Message::text(v.to_string()))
        .await
        .map_err(|e| Error::config(format!("{provider} 发送失败：{e}")))
}

fn ws_err(provider: &str, e: impl std::fmt::Display) -> Error {
    Error::config(format!("{provider} 连接中断：{e}"))
}

fn parse_text_frame(raw: &str) -> Value {
    serde_json::from_str(raw).unwrap_or(Value::Null)
}

/// finish 之后等服务端收尾的统一超时臂：`deadline = None` 时永远 pending。
async fn deadline_tick(deadline: &mut Option<tokio::time::Instant>) {
    match deadline {
        Some(at) => tokio::time::sleep_until(*at).await,
        None => std::future::pending().await,
    }
}

// ---- 家族一：OpenAI Realtime 风格（OpenAI / SenseAudio）----

async fn openai_realtime(
    provider: &'static str,
    model: &str,
    key: &str,
    rx: &mut mpsc::UnboundedReceiver<SessionCmd>,
) -> Result<String> {
    let url = match provider {
        "openai" => "wss://api.openai.com/v1/realtime?intent=transcription",
        _ => "wss://api.senseaudio.cn/ws/v1/realtime/transcriptions",
    };
    // 首条配置消息两家形状不同（字段名以各自文档为准）；finish 事件也不同。
    let (session_update, finish_event) = if provider == "openai" {
        (
            json!({"type": "transcription_session.update", "session": {
                "input_audio_format": "pcm16",
                "input_audio_transcription": {"model": model}
            }}),
            json!({"type": "input_audio_buffer.commit"}),
        )
    } else {
        (
            json!({"type": "session.update", "session": {"type": "transcription", "audio": {"input": {
                "format": {"type": "audio/pcm", "rate": 16000},
                "transcription": {"model": model}
            }}}}),
            json!({"type": "sense_asr.session.finish"}),
        )
    };

    let (mut write, mut read) =
        connect(url, provider, &[("Authorization", format!("Bearer {key}"))]).await?;
    send_text(&mut write, provider, &session_update).await?;

    let mut deltas = String::new();
    let mut final_text: Option<String> = None;
    let mut deadline: Option<tokio::time::Instant> = None;
    let outcome: Result<()> = loop {
        tokio::select! {
            cmd = rx.recv() => match cmd {
                Some(SessionCmd::Audio(samples)) => {
                    let b64 = base64::engine::general_purpose::STANDARD.encode(wav::pcm_s16le(&samples));
                    let msg = json!({"type": "input_audio_buffer.append", "audio": b64});
                    if let Err(e) = send_text(&mut write, provider, &msg).await {
                        break Err(e);
                    }
                }
                Some(SessionCmd::Finish) | None => {
                    deadline = Some(tokio::time::Instant::now() + FINAL_TIMEOUT);
                    if let Err(e) = send_text(&mut write, provider, &finish_event).await {
                        break Err(e);
                    }
                }
            },
            msg = read.next() => match msg {
                Some(Ok(Message::Text(t))) => {
                    let v = parse_text_frame(t.as_str());
                    let ty = v["type"].as_str().unwrap_or("");
                    if ty.ends_with("input_audio_transcription.completed") {
                        if let Some(tr) = v["transcript"].as_str() {
                            final_text = Some(tr.to_string());
                        }
                        if deadline.is_some() {
                            break Ok(());
                        }
                        // 未收尾时的自动分段：只记录，不结束。
                    } else if ty.ends_with("input_audio_transcription.delta") {
                        if let Some(d) = v["delta"].as_str() {
                            deltas.push_str(d);
                        }
                    } else if ty.contains("error") {
                        let msg = v["error"]["message"]
                            .as_str()
                            .or_else(|| v["message"].as_str())
                            .unwrap_or("未知错误");
                        break Err(Error::config(format!("{provider} 流式识别错误：{msg}")));
                    }
                }
                Some(Ok(Message::Ping(p))) => {
                    let _ = write.send(Message::Pong(p)).await;
                }
                Some(Ok(_)) => {}
                Some(Err(e)) => {
                    // 收尾阶段服务端主动关连接不算错误。
                    if deadline.is_none() {
                        break Err(ws_err(provider, e));
                    }
                    break Ok(());
                }
                None => break Ok(()), // 服务端关连接：以已收到的为准
            },
            _ = deadline_tick(&mut deadline) => break Ok(()),
        }
    };
    let _ = write.close().await;
    outcome?;
    let text = final_text.unwrap_or(std::mem::take(&mut deltas));
    Ok(text.trim().to_string())
}

// ---- 家族二：Deepgram Flux（JSON 控制 + 二进制音频）----

async fn deepgram_flux(
    model: &str,
    key: &str,
    rx: &mut mpsc::UnboundedReceiver<SessionCmd>,
) -> Result<String> {
    let provider = "Deepgram";
    let url = format!(
        "wss://api.deepgram.com/v2/listen?model={model}&encoding=linear16&sample_rate=16000"
    );
    let (mut write, mut read) =
        connect(&url, provider, &[("Authorization", format!("Token {key}"))]).await?;

    // TurnInfo 按 turn_index 归位（同一轮会有多次更新），最终按轮次拼接；
    // 个别响应缺 turn_index 时回落到「最后一条 transcript」。
    let mut turns: BTreeMap<u64, String> = BTreeMap::new();
    let mut latest = String::new();
    let mut deadline: Option<tokio::time::Instant> = None;
    let outcome: Result<()> = loop {
        tokio::select! {
            cmd = rx.recv() => match cmd {
                Some(SessionCmd::Audio(samples)) => {
                    let bytes = wav::pcm_s16le(&samples);
                    if let Err(e) = write.send(Message::Binary(bytes.into())).await {
                        break Err(ws_err(provider, e));
                    }
                }
                Some(SessionCmd::Finish) | None => {
                    deadline = Some(tokio::time::Instant::now() + FINAL_TIMEOUT);
                    if let Err(e) = send_text(&mut write, provider, &json!({"type": "CloseStream"})).await {
                        break Err(e);
                    }
                }
            },
            msg = read.next() => match msg {
                Some(Ok(Message::Text(t))) => {
                    let v = parse_text_frame(t.as_str());
                    match v["type"].as_str().unwrap_or("") {
                        "TurnInfo" => {
                            if let Some(tr) = v["transcript"].as_str() {
                                latest = tr.to_string();
                                let idx = v["turn_index"].as_u64().unwrap_or(u64::MAX);
                                turns.insert(idx, tr.to_string());
                            }
                        }
                        "Fatal" => {
                            let msg = v["err_msg"]
                                .as_str()
                                .or_else(|| v["message"].as_str())
                                .unwrap_or("未知错误");
                            break Err(Error::config(format!("{provider} 流式识别错误：{msg}")));
                        }
                        _ => {}
                    }
                }
                Some(Ok(Message::Ping(p))) => {
                    let _ = write.send(Message::Pong(p)).await;
                }
                Some(Ok(_)) => {}
                Some(Err(e)) => {
                    if deadline.is_none() {
                        break Err(ws_err(provider, e));
                    }
                    break Ok(());
                }
                None => break Ok(()),
            },
            _ = deadline_tick(&mut deadline) => break Ok(()),
        }
    };
    let _ = write.close().await;
    outcome?;
    let text = if turns.is_empty() {
        latest
    } else {
        turns.values().cloned().collect::<Vec<_>>().join(" ")
    };
    Ok(text.trim().to_string())
}

// ---- 家族三：火山 v3 sauc（自定义二进制帧 + gzip）----
// 帧 = 4 字节头 + 4 字节 payload 大小（大端）+ payload。
// 头：B0 高 4 位版本(1)/低 4 位头长(1)；B1 高 4 位消息类型/低 4 位 flags；
//     B2 高 4 位序列化(JSON=1, raw=0)/低 4 位压缩(gzip=1, 无=0)；B3 保留 0。
// 消息类型：1=full client request、2=audio only、9=full server response、15=错误。

fn gzip(data: &[u8]) -> Vec<u8> {
    use flate2::write::GzEncoder;
    use std::io::Write as _;
    let mut enc = GzEncoder::new(Vec::new(), flate2::Compression::fast());
    let _ = enc.write_all(data);
    enc.finish().unwrap_or_default()
}

fn gunzip(data: &[u8]) -> Option<Vec<u8>> {
    use flate2::read::GzDecoder;
    use std::io::Read as _;
    let mut out = Vec::new();
    GzDecoder::new(data).read_to_end(&mut out).ok()?;
    Some(out)
}

/// 组一帧：`msg_flags` 是 B1 低 4 位（序号语义），`ser_comp` 是 B2（序列化+压缩）。
fn vc_frame(msg_type: u8, msg_flags: u8, ser_comp: u8, payload: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(8 + payload.len());
    out.push(0x11); // 版本 1 + 头长 1
    out.push((msg_type << 4) | msg_flags);
    out.push(ser_comp);
    out.push(0x00);
    out.extend_from_slice(&(payload.len() as u32).to_be_bytes());
    out.extend_from_slice(payload);
    out
}

async fn volcengine_stream(
    model: &str,
    app_id: &str,
    key: &str,
    rx: &mut mpsc::UnboundedReceiver<SessionCmd>,
) -> Result<String> {
    const MSG_FULL_REQ: u8 = 0b0001;
    const MSG_AUDIO: u8 = 0b0010;
    const MSG_SERVER: u8 = 0b1001;
    const MSG_ERROR: u8 = 0b1111;
    const FLAG_SEQ: u8 = 0b0001; // payload 前带 4 字节序号
    const FLAG_LAST: u8 = 0b0011; // 最后一包（负序号）
    const SER_JSON_GZIP: u8 = 0b0001_0001;
    const SER_RAW_GZIP: u8 = 0b0000_0001;

    let provider = "火山引擎";
    let url = "wss://openspeech.bytedance.com/api/v3/sauc/bigmodel_async";
    let headers = [
        ("X-Api-App-Key", app_id.to_string()),
        ("X-Api-Access-Key", key.to_string()),
        ("X-Api-Resource-Id", "volc.bigasr.sauc.duration".to_string()),
        ("X-Api-Request-Id", uuid::Uuid::now_v7().to_string()),
        ("X-Api-Connect-Id", uuid::Uuid::now_v7().to_string()),
        ("X-Api-Sequence", "-1".to_string()),
    ];
    let (mut write, mut read) = connect(url, provider, &headers).await?;

    // 首帧：full client request（JSON + gzip，无序号）。
    let init = json!({
        "user": {"uid": "pally"},
        "audio": {"format": "pcm", "rate": 16000, "bits": 16, "channel": 1},
        "request": {"model_name": model, "enable_punc": true}
    });
    let init_payload = gzip(init.to_string().as_bytes());
    write
        .send(Message::Binary(
            vc_frame(MSG_FULL_REQ, 0, SER_JSON_GZIP, &init_payload).into(),
        ))
        .await
        .map_err(|e| ws_err(provider, e))?;

    let mut seq: i32 = 1;
    let mut latest = String::new();
    let mut deadline: Option<tokio::time::Instant> = None;
    let mut finished = false;
    let outcome: Result<()> = loop {
        tokio::select! {
            cmd = rx.recv() => match cmd {
                Some(SessionCmd::Audio(samples)) => {
                    let payload = gzip(&wav::pcm_s16le(&samples));
                    let mut frame = seq.to_be_bytes().to_vec();
                    frame.extend_from_slice(&payload);
                    seq += 1;
                    let pkt = vc_frame(MSG_AUDIO, FLAG_SEQ, SER_RAW_GZIP, &frame);
                    if let Err(e) = write.send(Message::Binary(pkt.into())).await {
                        break Err(ws_err(provider, e));
                    }
                }
                Some(SessionCmd::Finish) | None => {
                    // 最后一包：负序号 + 空 payload，触发服务端收尾。
                    let mut frame = (-(seq as i64) as i32).to_be_bytes().to_vec();
                    frame.extend_from_slice(&gzip(&[]));
                    let pkt = vc_frame(MSG_AUDIO, FLAG_LAST, SER_RAW_GZIP, &frame);
                    if let Err(e) = write.send(Message::Binary(pkt.into())).await {
                        break Err(ws_err(provider, e));
                    }
                    finished = true;
                    deadline = Some(tokio::time::Instant::now() + FINAL_TIMEOUT);
                }
            },
            msg = read.next() => match msg {
                Some(Ok(Message::Binary(b))) => {
                    let b = b.as_ref();
                    if b.len() < 8 || b[0] != 0x11 {
                        continue; // 不认识的帧忽略
                    }
                    let msg_type = b[1] >> 4;
                    let flags = b[1] & 0x0f;
                    let size = u32::from_be_bytes([b[4], b[5], b[6], b[7]]) as usize;
                    let payload = b.get(8..8 + size).unwrap_or(&[]);
                    if msg_type == MSG_ERROR {
                        let code = if payload.len() >= 4 {
                            u32::from_be_bytes([payload[0], payload[1], payload[2], payload[3]])
                        } else {
                            0
                        };
                        let text = String::from_utf8_lossy(payload.get(8..).unwrap_or(&[]));
                        break Err(Error::config(format!(
                            "{provider} 流式识别错误（{code}）：{}",
                            text.chars().take(200).collect::<String>()
                        )));
                    } else if msg_type == MSG_SERVER {
                        // 有序号位时 payload 前面是 4 字节序列号，跳过。
                        let body = if flags & FLAG_SEQ != 0 { payload.get(4..).unwrap_or(&[]) } else { payload };
                        let Some(json_bytes) = gunzip(body) else {
                            continue;
                        };
                        let Ok(v) = serde_json::from_slice::<Value>(&json_bytes) else {
                            continue;
                        };
                        if let Some(t) = v["result"]["text"].as_str() {
                            latest = t.to_string();
                        }
                        if flags & FLAG_LAST != 0 || (finished && deadline.is_some()) {
                            break Ok(());
                        }
                    }
                }
                Some(Ok(Message::Text(t))) => {
                    // 部分错误走 JSON 文本帧（尽力解析）。
                    let v = parse_text_frame(t.as_str());
                    if let Some(m) = v["message"].as_str().or_else(|| v["error"].as_str()) {
                        break Err(Error::config(format!("{provider} 流式识别错误：{m}")));
                    }
                }
                Some(Ok(Message::Ping(p))) => {
                    let _ = write.send(Message::Pong(p)).await;
                }
                Some(Ok(_)) => {}
                Some(Err(e)) => {
                    if deadline.is_none() {
                        break Err(ws_err(provider, e));
                    }
                    break Ok(());
                }
                None => break Ok(()),
            },
            _ = deadline_tick(&mut deadline) => break Ok(()),
        }
    };
    let _ = write.close().await;
    outcome?;
    Ok(latest.trim().to_string())
}
