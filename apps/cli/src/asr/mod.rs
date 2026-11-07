//! 语音识别（云端多 provider，ADR-0024）。
//!
//! 分工：provider 选择、转写与流式会话都在本模块（业务层）；录音采集在宿主壳
//! （平台能力）。11 家目录见 `providers::PROVIDERS`，支持文件转写的 11 家、
//! 流式（边录边转）的 4 家（OpenAI / SenseAudio / Deepgram / 火山）。
//!
//! 隐私口径（与密钥同款）：
//! - API Key 只进 OS Keychain（具名条目 `asr-api-key:<provider>`），不进
//!   config.toml、不进日志；
//! - 音频只在内存转发给**所选** provider，不落盘、不进日志；
//! - 取数失败如实报错，不重试、不静默换 provider。

pub mod providers;
pub mod realtime;
pub mod wav;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use crate::error::{Error, Result};
use crate::secret::Store as SecretStore;

/// `[asr]` 配置段 + 运行时覆盖的同一形状。`model` / `app_id` 为空 = 用默认。
/// Key 不在这里（Keychain）。
#[derive(Clone, Debug, Default, serde::Deserialize)]
#[serde(default)]
pub struct AsrSettings {
    /// 当前选中的 provider id；空 = 未配置。
    pub provider: String,
    /// 自定义模型 id；空 = 用 provider 默认。
    pub model: String,
    /// 火山引擎的 App ID（其余 provider 不用）。
    pub app_id: String,
}

impl AsrSettings {
    pub fn is_configured(&self) -> bool {
        !self.provider.trim().is_empty()
    }
}

/// API `GET /v1/asr/status` 的视图（不含任何密钥明文）。
#[derive(Clone, Debug, serde::Serialize)]
pub struct AsrStatusView {
    /// 当前选中 provider；未配置为 null。
    pub provider: Option<String>,
    /// 自定义模型（null = 用默认）。
    pub model: Option<String>,
    /// 火山引擎 App ID（公开值，可回显）。
    pub app_id: String,
    /// 当前 provider 的 Key 是否已配置。
    pub key_configured: bool,
    pub catalog: Vec<ProviderView>,
}

#[derive(Clone, Debug, serde::Serialize)]
pub struct ProviderView {
    pub id: String,
    pub label: String,
    pub default_model: String,
    pub needs_app_id: bool,
    /// 支持流式（边录边转）。
    pub realtime: bool,
    pub key_configured: bool,
}

struct SessionEntry {
    handle: Arc<realtime::SessionHandle>,
    abort: tokio::task::AbortHandle,
}

pub struct AsrManager {
    data_dir: PathBuf,
    /// config.toml `[asr]` 的落盘值。
    base: AsrSettings,
    /// 运行时覆盖（`POST /v1/asr/config` 写入，免重启生效）。与模型选择同模式。
    override_: Mutex<Option<AsrSettings>>,
    sessions: Mutex<HashMap<String, SessionEntry>>,
}

impl AsrManager {
    pub fn new(data_dir: &std::path::Path, base: AsrSettings) -> Self {
        Self {
            data_dir: data_dir.to_path_buf(),
            base,
            override_: Mutex::new(None),
            sessions: Mutex::new(HashMap::new()),
        }
    }

    /// 当前生效配置：覆盖优先，回落 config.toml。
    pub fn settings(&self) -> AsrSettings {
        self.override_
            .lock()
            .expect("asr override")
            .clone()
            .unwrap_or_else(|| self.base.clone())
    }

    /// 切换 provider / 模型 / App ID：写 config.toml `[asr]` 段 + 设运行时覆盖。
    pub fn apply_settings(&self, provider: &str, model: &str, app_id: &str) -> Result<()> {
        let provider = provider.trim();
        if !provider.is_empty() && providers::info(provider).is_none() {
            return Err(Error::config(format!("未知语音识别服务商：{provider}")));
        }
        let next = AsrSettings {
            provider: provider.to_string(),
            model: model.trim().to_string(),
            app_id: app_id.trim().to_string(),
        };
        crate::config::Config::save_asr(&self.data_dir, provider, &next.model, &next.app_id)?;
        *self.override_.lock().expect("asr override") = Some(next);
        tracing::info!(target: "pally::asr", provider, "已切换语音识别服务商");
        Ok(())
    }

    fn key_slot(provider: &str) -> Result<SecretStore> {
        SecretStore::open_named(&format!("asr-api-key:{provider}"))
    }

    /// 某家 provider 的 Key（不回传到界面之外；仅本模块用于转发上游）。
    pub fn key_for(&self, provider: &str) -> Result<Option<String>> {
        Self::key_slot(provider)?.get_named()
    }

    pub fn set_key(&self, provider: &str, key: &str) -> Result<()> {
        if providers::info(provider).is_none() {
            return Err(Error::config(format!("未知语音识别服务商：{provider}")));
        }
        let key = key.trim();
        if key.is_empty() {
            return Err(Error::config("API Key 不能为空"));
        }
        Self::key_slot(provider)?.set_named(key)
    }

    pub fn clear_key(&self, provider: &str) -> Result<()> {
        Self::key_slot(provider)?.delete_named()
    }

    /// Keychain 状态视图。Keychain 本身出错时显式失败（不静默当未配置）。
    pub fn status(&self) -> Result<AsrStatusView> {
        let cfg = self.settings();
        let mut catalog = Vec::with_capacity(providers::PROVIDERS.len());
        for p in providers::PROVIDERS {
            catalog.push(ProviderView {
                id: p.id.to_string(),
                label: p.label.to_string(),
                default_model: p.default_model.to_string(),
                needs_app_id: p.needs_app_id,
                realtime: p.realtime,
                key_configured: self
                    .key_for(p.id)?
                    .map(|k| !k.trim().is_empty())
                    .unwrap_or(false),
            });
        }
        Ok(AsrStatusView {
            provider: if cfg.is_configured() {
                Some(cfg.provider.clone())
            } else {
                None
            },
            model: if cfg.model.trim().is_empty() {
                None
            } else {
                Some(cfg.model.clone())
            },
            app_id: cfg.app_id.clone(),
            key_configured: if cfg.is_configured() {
                self.key_for(&cfg.provider)?.is_some()
            } else {
                false
            },
            catalog,
        })
    }

    /// 文件转写的就绪检查（未就绪时 handler 回 409 `asr_not_configured`）。
    pub fn file_ready(&self) -> bool {
        let cfg = self.settings();
        if !cfg.is_configured() {
            return false;
        }
        if providers::info(&cfg.provider)
            .map(|p| p.needs_app_id)
            .unwrap_or(false)
            && cfg.app_id.trim().is_empty()
        {
            return false;
        }
        matches!(self.key_for(&cfg.provider), Ok(Some(k)) if !k.trim().is_empty())
    }

    /// 文件转写一整段 16kHz 单声道 f32（[-1,1]）音频。
    pub async fn transcribe(&self, samples: Vec<f32>, sample_rate: i32) -> Result<String> {
        if sample_rate != 16_000 {
            return Err(Error::config(format!(
                "音频采样率需为 16000，收到 {sample_rate}"
            )));
        }
        if samples.is_empty() {
            return Err(Error::config("音频为空"));
        }
        let cfg = self.settings();
        if !cfg.is_configured() {
            return Err(Error::config("语音识别未配置"));
        }
        let Some(key) = self.key_for(&cfg.provider)? else {
            return Err(Error::config("语音识别密钥未配置"));
        };
        let wav = wav::encode_wav(&samples, 16_000);
        providers::transcribe_file(
            &cfg.provider,
            &providers::effective_model(&cfg.provider, &cfg.model),
            &cfg.app_id,
            &key,
            &wav,
        )
        .await
    }

    /// 开一个流式会话（当前 provider 必须支持流式且已配 Key）。
    /// 单麦克风一次只会有一路：先清掉遗留会话（壳崩溃留下的孤儿）。
    pub fn open_session(self: &Arc<Self>) -> Result<(String, Arc<realtime::SessionHandle>)> {
        self.cancel_all_sessions();
        let cfg = self.settings();
        if !cfg.is_configured() {
            return Err(Error::config("语音识别未配置"));
        }
        let Some(info) = providers::info(&cfg.provider) else {
            return Err(Error::config("语音识别未配置"));
        };
        if !info.realtime {
            return Err(Error::config(format!("{} 不支持流式识别", info.label)));
        }
        if info.needs_app_id && cfg.app_id.trim().is_empty() {
            return Err(Error::config("火山引擎需要 App ID"));
        }
        let Some(key) = self.key_for(&cfg.provider)? else {
            return Err(Error::config("语音识别密钥未配置"));
        };

        let id = uuid::Uuid::now_v7().simple().to_string();
        let (tx, rx) = tokio::sync::mpsc::unbounded_channel::<realtime::SessionCmd>();
        let (done_tx, done_rx) = tokio::sync::oneshot::channel();
        let handle = Arc::new(realtime::SessionHandle::new(tx, Mutex::new(Some(done_rx))));
        let model = providers::effective_model(&cfg.provider, &cfg.model);
        let provider_id: &'static str = providers::info(&cfg.provider).map(|p| p.id).unwrap_or("");
        let task = tokio::spawn(realtime::run(
            provider_id,
            model,
            cfg.app_id.clone(),
            key,
            rx,
            done_tx,
        ));
        self.sessions.lock().expect("asr sessions").insert(
            id.clone(),
            SessionEntry {
                handle: Arc::clone(&handle),
                abort: task.abort_handle(),
            },
        );
        Ok((id, handle))
    }

    fn entry(&self, id: &str) -> Result<Arc<realtime::SessionHandle>> {
        self.sessions
            .lock()
            .expect("asr sessions")
            .get(id)
            .map(|e| Arc::clone(&e.handle))
            .ok_or_else(|| Error::config(format!("流式会话不存在或已结束：{id}")))
    }

    pub fn session_append(&self, id: &str, samples: Vec<f32>) -> Result<()> {
        if samples.is_empty() {
            return Ok(());
        }
        self.entry(id)?.append(samples);
        Ok(())
    }

    /// 收尾并等待最终文本。会话随即从表里移除（取消与重复收尾都会话不存在）。
    pub async fn session_finish(&self, id: &str) -> Result<String> {
        let handle = self.entry(id)?;
        self.sessions.lock().expect("asr sessions").remove(id);
        handle.request_finish();
        // 会话任务自身有 20s 收尾超时；外层再兜 5s 余量，防挂死。
        let done = handle.take_done();
        let result = tokio::time::timeout(std::time::Duration::from_secs(25), done).await;
        match result {
            Ok(Ok(text)) => text,
            Ok(Err(_)) => Err(Error::config("流式会话已中断")),
            Err(_) => Err(Error::config("等待流式识别结果超时")),
        }
    }

    pub fn session_cancel(&self, id: &str) {
        if let Some(entry) = self.sessions.lock().expect("asr sessions").remove(id) {
            entry.abort.abort();
        }
    }

    /// 丢弃全部会话（serve 关停 / 测试隔离用；当前无调用方时也是幂等 no-op）。
    pub fn cancel_all_sessions(&self) {
        let mut map = self.sessions.lock().expect("asr sessions");
        for (_, e) in map.drain() {
            e.abort.abort();
        }
    }
}
