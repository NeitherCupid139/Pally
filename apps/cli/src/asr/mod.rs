//! 本地语音识别（SenseVoice-small，ADR-0024）。
//!
//! 分工：模型管理与推理都在本模块（业务层）；录音采集在宿主壳（平台能力）。
//! 模型文件放 `data_dir/models/sense-voice/`，文件即真值（无 DB 表）；
//! 下载走 ModelScope → hf-mirror 单文件直链逐源回退，按期望字节数校验后原子落盘。
//! 录音音频只在内存转写，**不落盘、不进日志**（与密钥同款口径）。
//! 识别器懒初始化后常驻（int8 模型一次加载，后续转写毫秒级排队）。

use std::io::Write as _;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use crate::error::{Error, Result};

/// 模型期望字节数（HF / ModelScope 对拍一致；下载完按此校验，防截断）。
const MODEL_BYTES: u64 = 239_233_841;
const TOKENS_BYTES: u64 = 315_894;

const MODEL_FILE: &str = "model.int8.onnx";
const TOKENS_FILE: &str = "tokens.txt";

/// 下载源（单文件直链，顺序回退）。镜像失效时改这里；
/// 两个源的文件已逐字节对拍（239,233,841 B）。
const SOURCES: &[&str] = &[
    "https://modelscope.cn/models/WEAAEW/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/master",
    "https://hf-mirror.com/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/main",
];

/// 对外状态（`GET /v1/asr/status` 的 `data`）。
#[derive(Clone, Debug, serde::Serialize)]
#[serde(tag = "state", rename_all = "snake_case")]
pub enum AsrStatus {
    /// 模型未下载（可在设置里下载）。
    NotInstalled,
    /// 下载中：`bytes` / `total` 为模型文件的进度（tokens 很小，不计入）。
    Downloading { bytes: u64, total: u64 },
    /// 就绪（含模型实际字节数）。
    Ready { model_bytes: u64 },
    /// 上一次下载失败（可重试）。
    Failed { error: String },
}

impl AsrStatus {
    pub fn is_ready(&self) -> bool {
        matches!(self, AsrStatus::Ready { .. })
    }
}

struct State {
    status: AsrStatus,
    cancel: Option<Arc<AtomicBool>>,
}

pub struct AsrManager {
    dir: PathBuf,
    state: Mutex<State>,
    /// 识别器懒初始化常驻；`Send + Sync` 由 sherpa-onnx 保证。
    engine: Mutex<Option<sherpa_onnx::OfflineRecognizer>>,
}

impl AsrManager {
    pub fn new(data_dir: &std::path::Path) -> Self {
        let dir = data_dir.join("models").join("sense-voice");
        let mgr = Self {
            dir,
            state: Mutex::new(State {
                status: AsrStatus::NotInstalled,
                cancel: None,
            }),
            engine: Mutex::new(None),
        };
        mgr.sync_from_disk();
        mgr
    }

    /// 以磁盘文件为准校正状态（启动 / 删除 / 下载完成后调用）。
    fn sync_from_disk(&self) {
        let model = self.dir.join(MODEL_FILE);
        let tokens = self.dir.join(TOKENS_FILE);
        let ready = std::fs::metadata(&model).map(|m| m.len()).ok() == Some(MODEL_BYTES)
            && std::fs::metadata(&tokens).map(|m| m.len()).ok() == Some(TOKENS_BYTES);
        let mut st = self.state.lock().expect("asr state");
        if ready {
            st.status = AsrStatus::Ready {
                model_bytes: MODEL_BYTES,
            };
        } else if matches!(st.status, AsrStatus::Ready { .. }) {
            // 文件被外部删掉 / 损坏：如实回落未安装。
            st.status = AsrStatus::NotInstalled;
        }
    }

    pub fn status(&self) -> AsrStatus {
        self.state.lock().expect("asr state").status.clone()
    }

    fn model_path(&self) -> PathBuf {
        self.dir.join(MODEL_FILE)
    }

    fn tokens_path(&self) -> PathBuf {
        self.dir.join(TOKENS_FILE)
    }

    /// 启动下载（幂等：已在下载直接返回；已就绪也直接返回）。
    pub fn start_download(self: &Arc<Self>, client: reqwest::Client) -> Result<()> {
        let mut st = self.state.lock().expect("asr state");
        if matches!(st.status, AsrStatus::Downloading { .. }) {
            return Ok(());
        }
        if st.status.is_ready() {
            return Ok(());
        }
        let cancel = Arc::new(AtomicBool::new(false));
        st.status = AsrStatus::Downloading {
            bytes: 0,
            total: MODEL_BYTES,
        };
        st.cancel = Some(Arc::clone(&cancel));
        drop(st);

        let mgr = Arc::clone(self);
        tokio::spawn(async move {
            let outcome = download_all(&client, &mgr.dir, &cancel, &mgr).await;
            let mut st = mgr.state.lock().expect("asr state");
            st.cancel = None;
            match outcome {
                Ok(()) => {
                    drop(st);
                    mgr.sync_from_disk();
                    // sync_from_disk 已把状态置 Ready（或因外部损坏回落）。
                    let mut st = mgr.state.lock().expect("asr state");
                    if !st.status.is_ready() {
                        st.status = AsrStatus::Failed {
                            error: "下载完成但文件校验失败".into(),
                        };
                    } else {
                        tracing::info!(target: "pally::asr", "SenseVoice 模型下载完成");
                    }
                }
                Err(_) if cancelled(&cancel) => {
                    mgr.sync_from_disk();
                    tracing::info!(target: "pally::asr", "模型下载已取消");
                }
                Err(e) => {
                    st.status = AsrStatus::Failed {
                        error: e.to_string(),
                    };
                    tracing::warn!(target: "pally::asr", error = %e, "模型下载失败");
                }
            }
        });
        Ok(())
    }

    /// 取消下载（未在下载时是幂等 no-op）。
    pub fn cancel_download(&self) {
        if let Some(cancel) = &self.state.lock().expect("asr state").cancel {
            cancel.store(true, Ordering::SeqCst);
        }
    }

    /// 删除模型（幂等；识别器随下一次转写重建）。
    pub fn delete(&self) -> Result<()> {
        self.cancel_download();
        if self.dir.exists() {
            std::fs::remove_dir_all(&self.dir).map_err(|e| {
                Error::config(format!("删除模型目录失败：{}", e))
            })?;
        }
        self.engine.lock().expect("asr engine").take();
        let mut st = self.state.lock().expect("asr state");
        st.status = AsrStatus::NotInstalled;
        Ok(())
    }

    /// 转写一段 16kHz 单声道 f32（[-1,1]）音频。调用方保证模型已就绪。
    pub fn transcribe(&self, samples: Vec<f32>, sample_rate: i32) -> Result<String> {
        if sample_rate != 16_000 {
            return Err(Error::config(format!(
                "音频采样率需为 16000，收到 {sample_rate}"
            )));
        }
        if samples.is_empty() {
            return Err(Error::config("音频为空"));
        }
        if !self.status().is_ready() {
            return Err(Error::config("模型未就绪"));
        }

        // 识别器懒初始化：首次加载 int8 模型（阻塞数百毫秒到数秒），之后常驻。
        let mut engine = self.engine.lock().expect("asr engine");
        if engine.is_none() {
            let model = self.model_path().to_string_lossy().to_string();
            let tokens = self.tokens_path().to_string_lossy().to_string();
            let threads = std::thread::available_parallelism()
                .map(|n| n.get())
                .unwrap_or(4)
                .clamp(1, 8) as i32;
            let config = sherpa_onnx::OfflineRecognizerConfig {
                model_config: sherpa_onnx::OfflineModelConfig {
                    sense_voice: sherpa_onnx::OfflineSenseVoiceModelConfig {
                        model: Some(model),
                        language: Some("auto".into()),
                        use_itn: true,
                    },
                    tokens: Some(tokens),
                    num_threads: threads,
                    provider: Some("cpu".into()),
                    model_type: Some("sense_voice".into()),
                    debug: false,
                    ..Default::default()
                },
                ..Default::default()
            };
            let recognizer = sherpa_onnx::OfflineRecognizer::create(&config).ok_or_else(|| {
                Error::config("识别器初始化失败（模型文件损坏？删除后重新下载）")
            })?;
            tracing::info!(target: "pally::asr", threads, "SenseVoice 识别器已加载");
            *engine = Some(recognizer);
        }
        let recognizer = engine.as_ref().expect("engine");

        // 推理是纯 CPU 重活，放阻塞线程池；音频不落盘、不进日志。
        let stream = recognizer.create_stream();
        stream.accept_waveform(sample_rate, &samples);
        recognizer.decode(&stream);
        let result = stream
            .get_result()
            .ok_or_else(|| Error::config("转写失败：引擎未返回结果"))?;
        Ok(result.text.trim().to_string())
    }
}

fn cancelled(flag: &AtomicBool) -> bool {
    flag.load(Ordering::SeqCst)
}

/// 依次下载 tokens + model；任一文件全源失败即中止。
async fn download_all(
    client: &reqwest::Client,
    dir: &std::path::Path,
    cancel: &Arc<AtomicBool>,
    progress: &AsrManager,
) -> std::result::Result<(), Box<dyn std::error::Error + Send + Sync>> {
    tokio::fs::create_dir_all(dir)
        .await
        .map_err(|e| format!("创建模型目录失败：{e}"))?;

    // tokens 很小，先下；进度只反映大文件。
    fetch_file(client, dir, TOKENS_FILE, TOKENS_BYTES, cancel, &|_| {}).await?;
    fetch_file(client, dir, MODEL_FILE, MODEL_BYTES, cancel, &|bytes| {
        let mut st = progress.state.lock().expect("asr state");
        if matches!(st.status, AsrStatus::Downloading { .. }) {
            st.status = AsrStatus::Downloading {
                bytes,
                total: MODEL_BYTES,
            };
        }
    })
    .await?;
    Ok(())
}

/// 从源列表逐个尝试下载单文件：写临时文件 → 字节数校验 → 原子 rename。
async fn fetch_file<F: Fn(u64) + Sync>(
    client: &reqwest::Client,
    dir: &std::path::Path,
    file: &str,
    expected: u64,
    cancel: &Arc<AtomicBool>,
    on_progress: &F,
) -> std::result::Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let dest = dir.join(file);
    let tmp = dir.join(format!("{file}.tmp"));
    let mut last_err: Option<String> = None;

    for base in SOURCES {
        if cancelled(cancel) {
            let _ = tokio::fs::remove_file(&tmp).await;
            return Err("已取消".into());
        }
        let url = format!("{base}/{file}");
        let attempt = match client.get(&url).send().await {
            Ok(resp) if resp.status().is_success() => resp,
            Ok(resp) => {
                last_err = Some(format!("{url} → HTTP {}", resp.status()));
                continue;
            }
            Err(e) => {
                last_err = Some(format!("{url} → {e}"));
                continue;
            }
        };

        // 目标文件可能比预期大几十 MB（模型 239MB）：开缓冲写。
        let out = std::fs::File::create(&tmp)
            .map_err(|e| format!("创建临时文件失败：{e}"))?;
        let mut writer = std::io::BufWriter::with_capacity(1 << 20, out);
        let mut got: u64 = 0;
        let mut io_err: Option<String> = None;
        use futures::StreamExt as _;
        let mut stream = attempt.bytes_stream();
        while let Some(chunk) = stream.next().await {
            if cancelled(cancel) {
                let _ = tokio::fs::remove_file(&tmp).await;
                return Err("已取消".into());
            }
            match chunk {
                Ok(bytes) => {
                    if let Err(e) = writer.write_all(&bytes) {
                        io_err = Some(format!("写盘失败：{e}"));
                        break;
                    }
                    got += bytes.len() as u64;
                    on_progress(got);
                }
                Err(e) => {
                    io_err = Some(format!("{url} → 传输中断：{e}"));
                    break;
                }
            }
        }
        if let Some(e) = io_err {
            let _ = tokio::fs::remove_file(&tmp).await;
            last_err = Some(e);
            continue;
        }
        writer.flush().map_err(|e| format!("写盘失败：{e}"))?;
        drop(writer);

        if got != expected {
            let _ = tokio::fs::remove_file(&tmp).await;
            last_err = Some(format!("{url} → 字节数不符（{got} ≠ {expected}）"));
            continue;
        }
        tokio::fs::rename(&tmp, &dest)
            .await
            .map_err(|e| format!("落盘失败：{e}"))?;
        return Ok(());
    }

    let _ = tokio::fs::remove_file(&tmp).await;
    Err(format!(
        "全部下载源失败，最后错误：{}",
        last_err.unwrap_or_else(|| "未知".into())
    )
    .into())
}
