//! 单实例锁：同一用户只允许一个 `Pally.app` 实例。
//!
//! 锁文件放在 `~/Library/Application Support/Pally/desktop.lock`，用
//! `flock(LOCK_EX | LOCK_NB)` 持有到进程退出（崩溃时由内核释放）。第二个实例
//! 不启动窗口，只激活已有实例——否则两个壳会各自持有自己的 `PallyBridge`，
//! 同时轮询 CLI、同时弹通知，用户会看到重复的审批与通知。

use std::fs::{File, OpenOptions};
use std::os::unix::fs::PermissionsExt;
use std::os::unix::io::AsRawFd;
use std::path::PathBuf;

use nsh_platform_macos::objc2::MainThreadMarker;
use nsh_platform_macos::objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication};
use nsh_platform_macos::objc2_foundation::NSString;

pub struct InstanceLock {
    _file: File,
}

fn app_support_dir() -> Result<PathBuf, String> {
    let home = std::env::var_os("HOME").ok_or("HOME 未设置")?;
    Ok(PathBuf::from(home).join("Library/Application Support/Pally"))
}

fn lock_path() -> Result<PathBuf, String> {
    let dir = app_support_dir()?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("创建 {} 失败：{e}", dir.display()))?;
    let _ = std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700));
    Ok(dir.join("desktop.lock"))
}

/// 尝试获取独占锁。
///
/// `Ok(Some(_))` = 本进程是唯一实例；`Ok(None)` = 已有实例在运行。
pub fn acquire() -> Result<Option<InstanceLock>, String> {
    let path = lock_path()?;
    let file = OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(&path)
        .map_err(|e| format!("打开 {} 失败：{e}", path.display()))?;
    let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));

    // SAFETY: fd 归 file 所有，flock 只在内核侧登记锁；file 活到进程退出。
    let rc = unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) };
    if rc == 0 {
        Ok(Some(InstanceLock { _file: file }))
    } else {
        Ok(None)
    }
}

/// 把已运行的实例带到前台。按 `make-app.sh` 写入的 bundle id 查找；
/// 从 `cargo run` 启动时没有 bundle id，只能给出提示。
pub fn activate_existing() {
    let Some(_mtm) = MainThreadMarker::new() else {
        return;
    };
    let bundle = NSString::from_str("dev.pally.desktop");
    let apps = NSRunningApplication::runningApplicationsWithBundleIdentifier(&bundle);
    if let Some(app) = apps.iter().next() {
        #[allow(deprecated)]
        app.activateWithOptions(NSApplicationActivationOptions::ActivateIgnoringOtherApps);
    } else {
        eprintln!("Pally 已在运行（未找到可激活的 .app 实例）");
    }
}
