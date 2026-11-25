//! 跨模块共用的小工具（时间 / 展示格式化）。
//!
//! 过去 `now_ms` / `short` / `truncate` / `fmt_time` 在 main、runtime、tools、
//! api 各自复制了一份；收敛到这里单一真源。

use std::future::Future;

/// 当前 Unix 毫秒时间戳。
pub fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// 在**非 runtime 上下文**的线程上跑一段阻塞代码，取回结果。
///
/// `reqwest::blocking` 的客户端不能建在 async 上下文里：它探测用的
/// current-thread runtime 在 async 线程上 drop 时，tokio 不允许阻塞，直接 panic
/// （debug 构建必现）。所有同步 HTTP 都从这里绕开。
pub fn off_runtime<T, F>(f: F) -> T
where
    F: FnOnce() -> T + Send + 'static,
    T: Send + 'static,
{
    std::thread::spawn(f)
        .join()
        .unwrap_or_else(|payload| std::panic::resume_unwind(payload))
}

/// 原子写文件：同目录临时文件 → `sync_all` → `rename` 覆盖。
///
/// 所有状态文件（`connectors.json` / `im.json` / `mcp.json` / `skills.json` /
/// `config.toml` / `ipc.json` / `ipc.key` …）的写路径都走这里。以前直接
/// `fs::write` 是 `O_TRUNC` 后写半截，崩溃或断电留下截断文件：
/// `connectors.json` / `im.json` / `config.toml` 解析失败会让 `Runtime::open`
/// 失败（所有命令起不来），`mcp.json` / `skills.json` 解析失败则静默降级为空
/// （配置无声消失）。
///
/// 临时文件与目标同目录（同一文件系统，`rename` 才是原子的）；目标已存在时
/// 继承它的权限位——`ipc.json` / `ipc.key` 的 0600 不会因为换 inode 退回默认。
pub fn write_atomic(path: &std::path::Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write as _;
    let parent = match path.parent() {
        Some(p) if !p.as_os_str().is_empty() => p,
        _ => std::path::Path::new("."),
    };
    std::fs::create_dir_all(parent)?;
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("state");
    let tmp = parent.join(format!(".{name}.{}.tmp", uuid::Uuid::new_v4().simple()));
    let result = (|| -> std::io::Result<()> {
        {
            let mut file = std::fs::File::create(&tmp)?;
            file.write_all(bytes)?;
            file.sync_all()?;
        }
        if let Ok(meta) = std::fs::metadata(path) {
            std::fs::set_permissions(&tmp, meta.permissions())?;
        }
        std::fs::rename(&tmp, path)
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    result
}

/// 毒化容忍加锁：统一 `.lock()` 的失败口径。
///
/// 这些锁背后是普通 map / 计数器 / 标志位，不变量都很弱：一个线程在持锁期间
/// panic 已经把那次故障暴露过了，再让后续每一次取锁都 panic（或者让整个功能
/// 永久失效）只会把一次偶发故障放大成连锁故障。直接取回毒化前的状态。
pub fn lock<T>(m: &std::sync::Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// 在 `PATH` 里找可执行文件：只查路径、**不起进程**，找到返回全路径。
///
/// 给常驻观察循环判断「某个外部工具装没装」用。没装时直接 `spawn` 也会失败，
/// 但一次失败的 spawn 照样要走完建管 / fork / exec 整套流程，比查一次路径贵
/// 两个数量级——按轮询节奏空试，就成了空闲 CPU 里最贵的一项。
pub fn which(bin: &str) -> Option<std::path::PathBuf> {
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path)
        .map(|dir| dir.join(bin))
        .find(|candidate| std::fs::metadata(candidate).is_ok_and(|m| m.is_file()))
}

/// 长驻循环的一轮包一层 panic 网：本轮 panic 就记日志、返回 `None`，循环继续。
///
/// 这些循环都跑在 `tokio::spawn` 的任务里：一轮 panic 只杀掉那个任务，日志里
/// 如果只记 `Err(_)`，用户看到的就是「功能自己悄悄没了」——没有任何线索。
/// `label` 用模块名（如 `browser::watch`）方便定位是哪条循环。
pub async fn fenced<F: Future>(label: &'static str, f: F) -> Option<F::Output> {
    use futures::FutureExt as _;
    match std::panic::AssertUnwindSafe(f).catch_unwind().await {
        Ok(v) => Some(v),
        Err(payload) => {
            let msg = payload
                .downcast_ref::<&str>()
                .map(|s| s.to_string())
                .or_else(|| payload.downcast_ref::<String>().cloned())
                .unwrap_or_else(|| "unknown panic".into());
            tracing::error!(target: "pally::util", "{label} 一轮 panic，继续循环：{msg}");
            None
        }
    }
}

/// 删掉帧目录里**不属于 `keep`** 的帧（`<名>-<序号>.jpg` 与半成品 `.<名>-<序号>.tmp`），
/// 返回删除条数。
///
/// 帧只在被新帧覆盖时才裁到 `KEEP_FRAMES` 张（`browser::write_frame`）：会话 / 目标
/// 一旦消失，最后那几张就永远留在磁盘上——用得越多、磁盘上留下的孤儿越多。`keep`
/// 必须是**权威的现存名单**；拿不准（工具没装 / 探测失败 / 目标未知）**不要**调用，
/// 否则会把还在用的帧删掉。
pub async fn prune_frames(frames_dir: &std::path::Path, keep: &[String]) -> usize {
    let Ok(mut rd) = tokio::fs::read_dir(frames_dir).await else {
        return 0;
    };
    let mut removed = 0;
    while let Ok(Some(entry)) = rd.next_entry().await {
        let fname = entry.file_name().to_string_lossy().to_string();
        // 文件名一律 `<名>-<序号>.<ext>`：名字里可以有 `-`，所以从右切一次。
        let stem = fname.trim_start_matches('.');
        let Some((name, _)) = stem.rsplit_once('-') else {
            continue;
        };
        if keep.iter().any(|k| k == name) {
            continue;
        }
        if tokio::fs::remove_file(entry.path()).await.is_ok() {
            removed += 1;
        }
    }
    removed
}

/// 把观察面 JPEG 帧压到面板预览尺寸，避免 Retina 全尺寸图在原生图片缓存里占几 MB。
/// macOS 用系统自带的 `sips`（不引图像库依赖）；其它平台原样保留，功能降级不报错。
pub async fn downscale_frame(path: &std::path::Path, max_dim: u32, quality: u8) -> bool {
    #[cfg(target_os = "macos")]
    {
        let out = path.with_extension("resized.jpg");
        let status = tokio::process::Command::new("sips")
            .arg("-Z")
            .arg(max_dim.to_string())
            .arg("--setProperty")
            .arg("format")
            .arg("jpeg")
            .arg("--setProperty")
            .arg("formatOptions")
            .arg(quality.to_string())
            .arg(path)
            .arg("--out")
            .arg(&out)
            .status()
            .await;
        if matches!(status, Ok(s) if s.success()) && tokio::fs::rename(&out, path).await.is_ok() {
            return true;
        }
        let _ = tokio::fs::remove_file(&out).await;
        false
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (path, max_dim, quality);
        true
    }
}

/// 展示用短 id：取尾部 8 位（UUIDv7 前 48 位是毫秒时间戳，取前缀会撞）。
pub fn short(id: &str) -> String {
    let mut start = id.len().saturating_sub(8);
    while start < id.len() && !id.is_char_boundary(start) {
        start += 1;
    }
    id[start..].to_string()
}

/// 截断到 n 个字符（超出补省略号）。
pub fn truncate(s: &str, n: usize) -> String {
    if s.chars().count() <= n {
        return s.to_string();
    }
    let cut: String = s.chars().take(n).collect();
    format!("{cut}…")
}

/// 毫秒时间戳 → `MM-dd HH:MM:SS`（非法 / 非正值显示 `-`）。
pub fn fmt_time(ms: i64) -> String {
    if ms <= 0 {
        return "-".into();
    }
    chrono::DateTime::from_timestamp_millis(ms)
        .map(|d| d.format("%m-%d %H:%M:%S").to_string())
        .unwrap_or_else(|| "-".into())
}

/// 宽松解析常见时间字符串为毫秒时间戳（解析失败返回 None）。
/// 接受 RFC2822（邮件）、RFC3339/ISO8601（日历）。
pub fn parse_time_ms(s: &str) -> Option<i64> {
    use chrono::{DateTime, Utc};
    if let Ok(dt) = DateTime::parse_from_rfc3339(s) {
        return Some(dt.with_timezone(&Utc).timestamp_millis());
    }
    if let Ok(dt) = DateTime::parse_from_rfc2822(s) {
        return Some(dt.with_timezone(&Utc).timestamp_millis());
    }
    None
}
