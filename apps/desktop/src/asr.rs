//! 麦克风采集（ADR-0024，桌面先行）：AVAudioRecorder 直接产出 16kHz 单声道
//! f32 WAV（重采样由系统做），权限走 AVAudioApplication。本模块只负责
//! 「开始 / 停止并取样本」；传输与转写在 bridge.rs（IPC → /v1/asr/transcribe）。
//! 临时录音文件用完即删；音频不进日志。

use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2_avf_audio::{AVAudioApplication, AVAudioRecorder};
use objc2_foundation::{NSString, NSValue, NSNumber, NSURL};

/// 采样率与 CLI 转写端点的约定（`/v1/asr/transcribe` 只收 16kHz）。
const SAMPLE_RATE: f64 = 16_000.0;
/// 录音上限：超时由调用方（桥命令层）自动停，这里只做防御性校验。
pub const MAX_DURATION: Duration = Duration::from_secs(60);

/// kAudioFormatLinearPCM（'lpcm'）——AVFormatIDKey 的 FourCC 值。
const LPCM: i32 = 0x6C70_636Du32 as i32;

struct ActiveRecording {
    recorder: Retained<AVAudioRecorder>,
    path: PathBuf,
    started: Instant,
}

static RECORDING: Mutex<Option<ActiveRecording>> = Mutex::new(None);

/// 请求麦克风权限（首次会弹系统对话框；已授权 / 已拒绝时立即返回）。
fn ensure_permission() -> Result<(), String> {
    let (tx, rx) = std::sync::mpsc::channel();
    let block = block2::RcBlock::new(move |granted: objc2::runtime::Bool| {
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

/// 开始录音。已在录音时返回错误（先停再开）。
pub fn start() -> Result<(), String> {
    let mut guard = RECORDING.lock().expect("asr recording");
    if guard.is_some() {
        return Err("已在录音中".into());
    }
    ensure_permission()?;

    // 临时 WAV 放系统临时目录，转写完即删。
    let path = std::env::temp_dir().join(format!(
        "pally-voice-{}.wav",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0)
    ));

    // SAFETY: ObjC 对象构造；类方法按 Apple 文档语义调用。
    let recorder = unsafe {
        let keys = [
            &*objc2_avf_audio::AVFormatIDKey.unwrap(),
            &*objc2_avf_audio::AVSampleRateKey.unwrap(),
            &*objc2_avf_audio::AVNumberOfChannelsKey.unwrap(),
            &*objc2_avf_audio::AVLinearPCMBitDepthKey.unwrap(),
            &*objc2_avf_audio::AVLinearPCMIsFloatKey.unwrap(),
            &*objc2_avf_audio::AVLinearPCMIsBigEndianKey.unwrap(),
            &*objc2_avf_audio::AVLinearPCMIsNonInterleaved.unwrap(),
        ];
        // NSNumber → 根对象：NSNumber → NSValue → NSObject → AnyObject。
        let as_any = |n: Retained<NSNumber>| -> Retained<AnyObject> {
            let v: Retained<NSValue> = n.into_super();
            let o: Retained<objc2_foundation::NSObject> = v.into_super();
            o.into_super()
        };
        let values: Vec<Retained<AnyObject>> = vec![
            as_any(NSNumber::numberWithInt(LPCM)),
            as_any(NSNumber::numberWithDouble(SAMPLE_RATE)),
            as_any(NSNumber::numberWithInt(1)),
            as_any(NSNumber::numberWithInt(32)),
            as_any(NSNumber::numberWithBool(true)),
            as_any(NSNumber::numberWithBool(false)),
            as_any(NSNumber::numberWithBool(false)),
        ];
        let url = NSURL::fileURLWithPath_isDirectory_relativeToURL(
            &NSString::from_str(&path.to_string_lossy()),
            true,
            None,
        );
        let settings =
            objc2_foundation::NSDictionary::<NSString, AnyObject>::from_retained_objects(
                &keys, &values,
            );
        let mtm = objc2::MainThreadMarker::new()
            .ok_or_else(|| "录音必须在主线程发起".to_string())?;
        AVAudioRecorder::initWithURL_settings_error(mtm.alloc::<AVAudioRecorder>(), &url, &settings)
    }
    .map_err(|e| e.localizedDescription().to_string())?;

    // SAFETY: 普通方法调用；record() 返回是否成功开录。
    let recording = unsafe { recorder.record() };
    if !recording {
        return Err("录音启动失败（音频设备被占用？）".into());
    }
    *guard = Some(ActiveRecording {
        recorder,
        path,
        started: Instant::now(),
    });
    Ok(())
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

/// 停止录音并返回 16kHz 单声道 f32 样本。未在录音时返回 None。
/// 临时 WAV 文件在取完样本后删除。
pub fn stop_and_collect() -> Result<Option<Vec<f32>>, String> {
    let active = RECORDING
        .lock()
        .expect("asr recording")
        .take()
        .ok_or_else(|| "没有进行中的录音".to_string())?;
    let ActiveRecording {
        recorder, path, ..
    } = active;

    // SAFETY: 普通方法调用。
    unsafe { recorder.stop() };
    drop(recorder); // 先释放 recorder 再读文件（写入已 flush）。

    let bytes = std::fs::read(&path).map_err(|e| format!("读取录音文件失败：{e}"));
    let _ = std::fs::remove_file(&path); // 无论成败都删临时文件
    let bytes = bytes?;
    match parse_wav_f32(&bytes) {
        Some(samples) => Ok(Some(samples)),
        None => Err("录音文件格式异常（期望 16kHz 单声道 f32 PCM）".into()),
    }
}

/// 解析 RIFF/WAVE 的 data 块为 f32（小端）。只认我们写出的那种布局。
fn parse_wav_f32(bytes: &[u8]) -> Option<Vec<f32>> {
    if bytes.len() < 12 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        return None;
    }
    let mut off = 12usize;
    while off + 8 <= bytes.len() {
        let id = &bytes[off..off + 4];
        let size = u32::from_le_bytes(bytes[off + 4..off + 8].try_into().ok()?) as usize;
        let body = off + 8;
        if body + size > bytes.len() {
            return None;
        }
        if id == b"data" {
            return Some(
                bytes[body..body + size]
                    .chunks_exact(4)
                    .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
                    .collect(),
            );
        }
        off = body + size + (size & 1); // RIFF 块按字对齐
    }
    None
}
