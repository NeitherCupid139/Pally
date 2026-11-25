//! panic 兜底（2026-11-13）：每炸一次都留一行可查的痕迹，再交给原钩子。
//!
//! 宿主 glue 的 panic 会穿过 ObjC 帧直接 abort（nsh 里没有 `catch_unwind`），
//! stderr 常随崩溃一起被截走；所以先落一行到 `~/Library/Logs/Pally/crash.log`
//!（目录按需建，IO 错误一律忽略），再原样调用既有钩子（终端 / 测试照旧）。

use std::io::Write as _;

/// 装钩子：包住既有钩子，每次 panic 先写一行摘要，再调用原钩子。
pub(crate) fn install_hook() {
    let prev = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let msg = info
            .payload()
            .downcast_ref::<&str>()
            .map(|s| (*s).to_string())
            .or_else(|| info.payload().downcast_ref::<String>().cloned())
            .unwrap_or_else(|| "<非字符串负载>".to_string());
        let line = format!(
            "{} [{}] {}：{}",
            local_now(),
            std::thread::current().name().unwrap_or("unnamed"),
            info.location().map_or_else(
                || "<unknown>".to_string(),
                |l| format!("{}:{}", l.file(), l.line())
            ),
            msg,
        );
        eprintln!("pally-desktop 崩溃：{line}");
        append(&line);
        prev(info);
    }));
}

/// 追加一行到 `~/Library/Logs/Pally/crash.log`（`HOME` 没有就只打印，不落盘）。
fn append(line: &str) {
    let Some(home) = std::env::var_os("HOME") else {
        return;
    };
    let dir = std::path::Path::new(&home).join("Library/Logs/Pally");
    if std::fs::create_dir_all(&dir).is_err() {
        return;
    }
    if let Ok(mut f) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(dir.join("crash.log"))
    {
        let _ = writeln!(f, "{line}");
    }
}

/// 本地时间戳 `YYYY-MM-DD HH:MM:SS`（走 `libc::localtime_r`；失败退回 epoch 秒）。
fn local_now() -> String {
    // SAFETY: 空指针只取当前秒数；`tm` 是未初始化但可写的栈内存。
    let secs = unsafe { libc::time(std::ptr::null_mut()) };
    let mut tm = std::mem::MaybeUninit::<libc::tm>::uninit();
    if unsafe { libc::localtime_r(&secs, tm.as_mut_ptr()) }.is_null() {
        return secs.to_string();
    }
    // SAFETY: 上一行返回非空即已写入。
    let tm = unsafe { tm.assume_init() };
    format!(
        "{:04}-{:02}-{:02} {:02}:{:02}:{:02}",
        tm.tm_year + 1900,
        tm.tm_mon + 1,
        tm.tm_mday,
        tm.tm_hour,
        tm.tm_min,
        tm.tm_sec,
    )
}
