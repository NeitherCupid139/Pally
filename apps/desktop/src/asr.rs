//! 麦克风采集（ADR-0024，桌面先行）：AVAudioEngine inputNode tap 实时产出
//! PCM，硬采样率 → 16kHz 单声道做 box 抗混叠重采样；边录边可取增量样本
//! （喂 CLI 流式会话），停止时交回全程样本（无流式能力的 provider 走录完
//! 再转）。权限走 AVAudioApplication。音频只在内存，不落盘、不进日志。
//!
//! 引擎生命周期全程在一个专职录音线程里（objc2 未把 AVAudioEngine 标为
//! Send，不能跨线程搬）；static 里只放 Send 的句柄（样本、停牌、结果通道）。

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use objc2::runtime::Bool;
use objc2_avf_audio::{AVAudioApplication, AVAudioEngine, AVAudioPCMBuffer};

/// 输出采样率与 CLI 端点的约定（`/v1/asr/transcribe` 与流式会话都收 16kHz）。
pub const OUTPUT_RATE: f64 = 16_000.0;
/// 录音上限：超时由录音线程自动收尾，调用方无需关心。
pub const MAX_DURATION: Duration = Duration::from_secs(60);

/// 请求麦克风权限（首次会弹系统对话框；已授权 / 已拒绝时立即返回）。
fn ensure_permission() -> Result<(), String> {
    let (tx, rx) = std::sync::mpsc::channel();
    let block = block2::RcBlock::new(move |granted: Bool| {
        let _ = tx.send(granted.as_bool());
    });
    // SAFETY: 系统类方法；block 被系统按约定 copy，RcBlock 存活到回调触发。
    unsafe {
        AVAudioApplication::requestRecordPermissionWithCompletionHandler(&block);
    }
    match rx.recv_timeout(Duration::from_secs(120)) {
        Ok(true) => Ok(()),
        Ok(false) => Err("麦克风权限被拒绝：请在系统设置里允许 Pally 使用麦克风".into()),
        Err(_) => Err("等待麦克风授权超时".into()),
    }
}

/// box 抗混叠重采样：硬采样率（44.1k/48k）→ 16kHz。输出 = 相位窗口内输入
/// 的均值（近似低通），窗口数随相位浮动，非整数比也连续。语音转写足够。
struct Decimator {
    ratio: f64,
    /// 距下一个输出点还差多少输入样本（相位推进）。
    pos: f64,
    acc: f64,
    n: u32,
}

impl Decimator {
    fn new(rate_in: f64) -> Self {
        Self {
            ratio: if rate_in > 0.0 {
                rate_in / OUTPUT_RATE
            } else {
                1.0
            },
            pos: 0.0,
            acc: 0.0,
            n: 0,
        }
    }

    fn push(&mut self, input: &[f32], out: &mut Vec<f32>) {
        if self.ratio <= 1.0 {
            out.extend_from_slice(input);
            return;
        }
        for &s in input {
            self.acc += s as f64;
            self.n += 1;
            self.pos += 1.0;
            if self.pos >= self.ratio {
                out.push((self.acc / self.n as f64) as f32);
                self.acc = 0.0;
                self.n = 0;
                self.pos -= self.ratio;
            }
        }
    }
}

#[derive(Default)]
struct Capture {
    /// 全程样本（停止时整体取走；文件转写回落路径用）。
    all: Vec<f32>,
    /// 自上次 `drain` 以来的增量（流式通道按 ~100ms 一批取走）。
    stream: Vec<f32>,
    dec: Option<Decimator>,
}

struct Recording {
    capture: Arc<Mutex<Capture>>,
    stop: Arc<AtomicBool>,
    started: Instant,
    /// 录音线程收尾后交回全程样本（一次）。
    done_rx: Option<std::sync::mpsc::Receiver<Result<Option<Vec<f32>>, String>>>,
}

static RECORDING: Mutex<Option<Recording>> = Mutex::new(None);

/// 开始录音。已在录音时返回错误（先停再开）。
/// 引擎失败（设备被占用等）同步返回；录音本身在专职线程里跑。
pub fn start() -> Result<(), String> {
    let mut guard = RECORDING.lock().expect("asr recording");
    if guard.is_some() {
        return Err("已在录音中".into());
    }
    ensure_permission()?;

    let stop = Arc::new(AtomicBool::new(false));
    let (started_tx, started_rx) =
        std::sync::mpsc::channel::<Result<Arc<Mutex<Capture>>, String>>();
    let (done_tx, done_rx) = std::sync::mpsc::channel::<Result<Option<Vec<f32>>, String>>();
    {
        let stop = Arc::clone(&stop);
        std::thread::spawn(move || {
            run_recorder(stop, started_tx, done_tx);
        });
    }
    // 等引擎启动结果（拿到样本缓冲才登记会话）。
    let capture = started_rx
        .recv_timeout(Duration::from_secs(5))
        .map_err(|_| "录音线程未响应".to_string())??;
    *guard = Some(Recording {
        capture,
        stop,
        started: Instant::now(),
        done_rx: Some(done_rx),
    });
    Ok(())
}

/// 录音线程主体：建引擎 → 挂 tap → 循环等停牌 → 摘 tap 停引擎 → 交样本。
/// 引擎只在本线程创建与使用（不跨线程搬）。
fn run_recorder(
    stop: Arc<AtomicBool>,
    started_tx: std::sync::mpsc::Sender<Result<Arc<Mutex<Capture>>, String>>,
    done_tx: std::sync::mpsc::Sender<Result<Option<Vec<f32>>, String>>,
) {
    // SAFETY: ObjC 对象构造；AVAudioEngine::new 是无参 init。
    let engine = unsafe { AVAudioEngine::new() };
    let node = unsafe { engine.inputNode() };
    let format = unsafe { node.outputFormatForBus(0) };
    let rate = unsafe { format.sampleRate() };
    if rate <= 0.0 {
        let _ = started_tx.send(Err("无法读取麦克风采样率".into()));
        return;
    }

    let capture = Arc::new(Mutex::new(Capture {
        all: Vec::with_capacity(OUTPUT_RATE as usize * 60),
        stream: Vec::with_capacity(OUTPUT_RATE as usize / 10),
        dec: Some(Decimator::new(rate)),
    }));
    let cap_for_block = Arc::clone(&capture);
    let tap = block2::RcBlock::new(
        move |buf: std::ptr::NonNull<AVAudioPCMBuffer>,
              _when: std::ptr::NonNull<objc2_avf_audio::AVAudioTime>| {
            unsafe { append_pcm_buffer(buf.as_ref(), &cap_for_block) };
        },
    );

    // SAFETY: tap block 被系统按约定 copy（RcBlock 存活到 removeTap）；buffer
    // 指针只在块内使用（立即复制样本，不留引用）。
    unsafe {
        node.installTapOnBus_bufferSize_format_block(
            0,
            4096,
            Some(&format),
            block2::RcBlock::as_ptr(&tap),
        );
    }
    // SAFETY: 普通方法调用；失败返回 NSError。
    if let Err(e) = unsafe { engine.startAndReturnError() } {
        unsafe { node.removeTapOnBus(0) };
        let _ = started_tx.send(Err(format!("录音启动失败：{}", e.localizedDescription())));
        return;
    }
    let _ = started_tx.send(Ok(Arc::clone(&capture)));

    while !stop.load(Ordering::Relaxed) {
        std::thread::sleep(Duration::from_millis(50));
        if let Some(elapsed) = recording_started().filter(|d| *d >= MAX_DURATION) {
            let _ = elapsed; // 60s 自动收尾
            break;
        }
    }
    // SAFETY: 普通方法调用；先摘 tap 再停引擎。
    unsafe { node.removeTapOnBus(0) };
    unsafe { engine.stop() };
    drop(node);
    drop(engine);

    let samples = capture.lock().expect("asr capture").all.clone();
    let _ = done_tx.send(Ok(if samples.is_empty() {
        None
    } else {
        Some(samples)
    }));
}

/// 借 static 里登记的 started 时间算已录时长（录音线程自身没有登记，
/// 它只负责收尾，计时口径以 start() 登记的为准）。
fn recording_started() -> Option<Duration> {
    RECORDING
        .lock()
        .expect("asr recording")
        .as_ref()
        .map(|r| r.started.elapsed())
}

/// 把一个输入 PCM buffer 的声道 0 喂进重采样（在系统音频线程的块内执行）。
unsafe fn append_pcm_buffer(buf: &AVAudioPCMBuffer, capture: &Mutex<Capture>) {
    let frames = buf.frameLength() as usize;
    if frames == 0 {
        return;
    }
    let channels = buf.floatChannelData();
    if channels.is_null() {
        return;
    }
    // SAFETY: floatChannelData 指向「声道指针数组」；取声道 0 的 frames 个 f32。
    let first = unsafe { *channels };
    let data = unsafe { std::slice::from_raw_parts(first.as_ptr(), frames) };
    if let Ok(mut cap) = capture.lock() {
        let Some(dec) = cap.dec.as_mut() else { return };
        let mut out = Vec::with_capacity(data.len() / 3 + 2);
        dec.push(data, &mut out);
        cap.all.extend_from_slice(&out);
        cap.stream.extend_from_slice(&out);
    }
}

pub fn is_recording() -> bool {
    RECORDING.lock().expect("asr recording").is_some()
}

pub fn elapsed() -> Option<Duration> {
    RECORDING
        .lock()
        .expect("asr recording")
        .as_ref()
        .map(|r| r.started.elapsed())
}

/// 取走自上次调用以来新产生的 16kHz 样本（流式通道喂 CLI 用）；录音继续。
pub fn drain_pending() -> Vec<f32> {
    let guard = RECORDING.lock().expect("asr recording");
    match guard.as_ref() {
        Some(rec) => {
            let mut cap = rec.capture.lock().expect("asr capture");
            std::mem::take(&mut cap.stream)
        }
        None => Vec::new(),
    }
}

/// 停止录音并返回全程 16kHz 单声道 f32 样本（一段都没录到时为 None）。
/// 幂等边界：未在录音时报错；重复调用第二次会因会话已摘除而报错。
pub fn stop_and_collect() -> Result<Option<Vec<f32>>, String> {
    let rec = RECORDING
        .lock()
        .expect("asr recording")
        .take()
        .ok_or_else(|| "没有进行中的录音".to_string())?;
    let done = rec.done_rx.ok_or_else(|| "录音已在收尾".to_string())?;
    rec.stop.store(true, Ordering::Relaxed);
    match done.recv_timeout(Duration::from_secs(5)) {
        Ok(res) => res,
        Err(_) => Err("等待录音收尾超时".into()),
    }
}
