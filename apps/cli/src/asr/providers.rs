//! 云端 ASR provider 目录与文件转写（录完再转；流式见 `realtime`）。
//!
//! Reuse-First 结论（ADR-0024）：7 家共享同一 OpenAI 兼容 multipart 形状
//! （`file` + `model` → `{text}`），一段函数吃掉；ElevenLabs（`xi-api-key` 头）、
//! Gemini（`inline_data` JSON）、Qwen（DashScope compatible-mode chat）、
//! 火山（v3 auc HTTP + App ID）各一个单点适配器。不引任何一家的 SDK——
//! 每家就一个端点，SDK 带的依赖面远超收益。
//!
//! 边界：音频只发给所选 provider，不带身份或正文上下文；不落盘、不进日志；
//! 失败如实报错，不重试不降级。

use base64::Engine as _;
use serde_json::{json, Value};

use crate::error::{Error, Result};

/// 一家 provider 的静态目录项（API `GET /v1/asr/status` 的 catalog 行）。
#[derive(Clone, Copy, Debug)]
pub struct ProviderInfo {
    pub id: &'static str,
    /// 设置页展示名（中文优先，产品名保留原文）。
    pub label: &'static str,
    /// 未填自定义模型时用的默认模型。
    pub default_model: &'static str,
    /// 除 API Key 外还需要 App ID（火山引擎）。
    pub needs_app_id: bool,
    /// 支持流式（边录边转）。
    pub realtime: bool,
}

/// 11 家（顺序即设置页展示顺序）。
pub const PROVIDERS: &[ProviderInfo] = &[
    ProviderInfo {
        id: "openai",
        label: "OpenAI",
        default_model: "gpt-4o-mini-transcribe",
        needs_app_id: false,
        realtime: true,
    },
    ProviderInfo {
        id: "senseaudio",
        label: "SenseAudio（商汤）",
        default_model: "senseaudio-asr-lite-1.5-260319",
        needs_app_id: false,
        realtime: true,
    },
    ProviderInfo {
        id: "qwen",
        label: "阿里 Qwen ASR",
        default_model: "qwen3-asr-flash",
        needs_app_id: false,
        realtime: false,
    },
    ProviderInfo {
        id: "volcengine",
        label: "火山引擎（豆包）",
        default_model: "bigmodel",
        needs_app_id: true,
        realtime: true,
    },
    ProviderInfo {
        id: "deepgram",
        label: "Deepgram",
        default_model: "nova-3",
        needs_app_id: false,
        realtime: true,
    },
    ProviderInfo {
        id: "gemini",
        label: "Google Gemini",
        default_model: "gemini-flash-latest",
        needs_app_id: false,
        realtime: false,
    },
    ProviderInfo {
        id: "groq",
        label: "Groq",
        default_model: "whisper-large-v3-turbo",
        needs_app_id: false,
        realtime: false,
    },
    ProviderInfo {
        id: "fireworks",
        label: "Fireworks AI",
        default_model: "whisper-v3-turbo",
        needs_app_id: false,
        realtime: false,
    },
    ProviderInfo {
        id: "mistral",
        label: "Mistral AI（Voxtral）",
        default_model: "voxtral-mini-transcribe-3",
        needs_app_id: false,
        realtime: false,
    },
    ProviderInfo {
        id: "elevenlabs",
        label: "ElevenLabs",
        default_model: "scribe_v1",
        needs_app_id: false,
        realtime: false,
    },
    ProviderInfo {
        id: "openrouter",
        label: "OpenRouter",
        default_model: "openai/whisper-1",
        needs_app_id: false,
        realtime: false,
    },
];

pub fn info(id: &str) -> Option<&'static ProviderInfo> {
    PROVIDERS.iter().find(|p| p.id == id)
}

/// 实际生效的模型：空 = provider 默认。
pub fn effective_model(id: &str, model: &str) -> String {
    match info(id) {
        Some(p) if model.trim().is_empty() => p.default_model.to_string(),
        _ => model.trim().to_string(),
    }
}

fn client() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .user_agent("pally-asr/1")
        .build()
        .map_err(|e| Error::config(format!("HTTP 客户端初始化失败：{e}")))
}

/// 非法响应统一映射：401/403 → 密钥无效；429 → 限流；其余截 200 字。
fn map_err(provider: &str, status: u16, body: &str) -> Error {
    let excerpt: String = body.trim().chars().take(200).collect();
    match status {
        401 | 403 => Error::config(format!("{provider} 密钥无效或未授权（HTTP {status}）")),
        429 => Error::config(format!("{provider} 触发限流（HTTP 429），稍后再试")),
        _ => Error::config(format!("{provider} 转写失败（HTTP {status}）：{excerpt}")),
    }
}

async fn send(provider: &str, req: reqwest::RequestBuilder) -> Result<Value> {
    let resp = req
        .send()
        .await
        .map_err(|e| Error::config(format!("{provider} 网络错误：{e}")))?;
    let status = resp.status().as_u16();
    let body = resp.text().await.unwrap_or_default();
    if !(200..300).contains(&status) {
        return Err(map_err(provider, status, &body));
    }
    serde_json::from_str(&body)
        .map_err(|e| Error::config(format!("{provider} 响应不是合法 JSON：{e}")))
}

/// 文件转写入口：把整段 WAV 交给所选 provider，返回识别文本。
pub async fn transcribe_file(
    provider: &str,
    model: &str,
    app_id: &str,
    key: &str,
    wav: &[u8],
) -> Result<String> {
    let text = match provider {
        // OpenAI 兼容 multipart 家族：file + model → {text}。
        "openai" => {
            multipart_family(
                provider,
                "https://api.openai.com/v1/audio/transcriptions",
                "Authorization",
                model,
                key,
                wav,
            )
            .await?
        }
        "groq" => {
            multipart_family(
                provider,
                "https://api.groq.com/openai/v1/audio/transcriptions",
                "Authorization",
                model,
                key,
                wav,
            )
            .await?
        }
        "fireworks" => {
            multipart_family(
                provider,
                "https://audio-prod.direct.fireworks.ai/v1/audio/transcriptions",
                "Authorization",
                model,
                key,
                wav,
            )
            .await?
        }
        "mistral" => {
            multipart_family(
                provider,
                "https://api.mistral.ai/v1/audio/transcriptions",
                "Authorization",
                model,
                key,
                wav,
            )
            .await?
        }
        "openrouter" => {
            multipart_family(
                provider,
                "https://openrouter.ai/api/v1/audio/transcriptions",
                "Authorization",
                model,
                key,
                wav,
            )
            .await?
        }
        "senseaudio" => {
            multipart_family(
                provider,
                "https://api.senseaudio.cn/v1/audio/transcriptions",
                "Authorization",
                model,
                key,
                wav,
            )
            .await?
        }
        // ElevenLabs：auth 换成 xi-api-key 头，表单字段叫 model_id。
        "elevenlabs" => {
            multipart_family(
                provider,
                "https://api.elevenlabs.io/v1/speech-to-text",
                "xi-api-key",
                model,
                key,
                wav,
            )
            .await?
        }
        "gemini" => gemini(provider, model, key, wav).await?,
        "qwen" => qwen(provider, model, key, wav).await?,
        "volcengine" => {
            if app_id.trim().is_empty() {
                return Err(Error::config("火山引擎需要 App ID（控制台应用页可查）"));
            }
            volcengine_http(provider, model, app_id, key, wav).await?
        }
        other => return Err(Error::config(format!("未知语音识别服务商：{other}"))),
    };
    let text = text.trim().to_string();
    if text.is_empty() {
        return Err(Error::config(format!("{provider} 返回了空转写结果")));
    }
    Ok(text)
}

/// OpenAI 兼容 multipart 家族的共享实现；`auth_header` 兼容 ElevenLabs 的
/// `xi-api-key`（无 Bearer 前缀），其余用 Bearer。
async fn multipart_family(
    provider: &str,
    url: &str,
    auth_header: &str,
    model: &str,
    key: &str,
    wav: &[u8],
) -> Result<String> {
    let form = reqwest::multipart::Form::new()
        .part(
            "file",
            reqwest::multipart::Part::bytes(wav.to_vec())
                .file_name("audio.wav")
                .mime_str("audio/wav")
                .map_err(|e| Error::config(format!("音频分片构造失败：{e}")))?,
        )
        .text(
            // ElevenLabs 的模型字段叫 model_id，其余叫 model；两家都多放一个不报错。
            if auth_header == "xi-api-key" {
                "model_id"
            } else {
                "model"
            },
            model.to_string(),
        );
    let mut req = client()?.post(url).multipart(form);
    req = if auth_header == "xi-api-key" {
        req.header(auth_header, key)
    } else {
        req.header(auth_header, format!("Bearer {key}"))
    };
    let v = send(provider, req).await?;
    v["text"]
        .as_str()
        .map(str::to_string)
        .ok_or_else(|| Error::config(format!("{provider} 响应缺少 text 字段")))
}

/// Gemini：generateContent + inline_data（base64 音频）。
async fn gemini(provider: &str, model: &str, key: &str, wav: &[u8]) -> Result<String> {
    let url =
        format!("https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent");
    let b64 = base64::engine::general_purpose::STANDARD.encode(wav);
    let body = json!({
        "contents": [{
            "parts": [
                {"text": "把这段音频逐字转写成文字，只输出原文，不要任何解释或标点说明。"},
                {"inline_data": {"mime_type": "audio/wav", "data": b64}}
            ]
        }]
    });
    let v = send(
        provider,
        client()?
            .post(&url)
            .header("x-goog-api-key", key)
            .json(&body),
    )
    .await?;
    let parts = v["candidates"][0]["content"]["parts"]
        .as_array()
        .ok_or_else(|| {
            Error::config(format!(
                "{provider} 响应缺少 candidates：{}",
                v["error"]["message"].as_str().unwrap_or("")
            ))
        })?;
    let text: String = parts
        .iter()
        .filter_map(|p| p["text"].as_str())
        .collect::<Vec<_>>()
        .join("");
    Ok(text)
}

/// Qwen（DashScope OpenAI 兼容模式）：chat/completions + input_audio（Data URI）。
async fn qwen(provider: &str, model: &str, key: &str, wav: &[u8]) -> Result<String> {
    let b64 = base64::engine::general_purpose::STANDARD.encode(wav);
    let body = json!({
        "model": model,
        "stream": false,
        "messages": [{
            "role": "user",
            "content": [
                {"type": "input_audio", "input_audio": {"data": format!("data:audio/wav;base64,{b64}")}}
            ]
        }]
    });
    let v = send(
        provider,
        client()?
            .post("https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions")
            .bearer_auth(key)
            .json(&body),
    )
    .await?;
    v["choices"][0]["message"]["content"]
        .as_str()
        .map(str::to_string)
        .ok_or_else(|| Error::config(format!("{provider} 响应缺少 choices[0].message.content")))
}

/// 火山引擎 v3 录音文件极速版（大模型 HTTP 一次性识别）。
/// shortcut: 请求/响应字段以官方文档为准，尚未用真实 App ID 实测，首次联调可能要校正字段名。
async fn volcengine_http(
    provider: &str,
    model: &str,
    app_id: &str,
    key: &str,
    wav: &[u8],
) -> Result<String> {
    let b64 = base64::engine::general_purpose::STANDARD.encode(wav);
    let body = json!({
        "user": {"uid": "pally"},
        "audio": {"format": "wav", "data": b64},
        "request": {"model_name": model}
    });
    let v = send(
        provider,
        client()?
            .post("https://openspeech.bytedance.com/api/v3/auc/bigmodel")
            .header("X-Api-App-Key", app_id)
            .header("X-Api-Access-Key", key)
            .header("X-Api-Resource-Id", "volc.bigasr.sauc.duration")
            .header("X-Api-Request-Id", uuid::Uuid::now_v7().to_string())
            .json(&body),
    )
    .await?;
    v["result"]["text"]
        .as_str()
        .map(str::to_string)
        .ok_or_else(|| Error::config(format!("{provider} 响应缺少 result.text")))
}
