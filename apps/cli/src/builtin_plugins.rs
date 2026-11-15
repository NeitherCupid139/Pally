//! 官方 rpi 生态插件的目录解析（ADR-0032 修订）。
//!
//! 官方七个 cdylib 由 `build.rs` 产出到可执行文件旁（`<exe>/plugins`），发布时随
//! 二进制一起打包。本模块只**找目录**：不写盘、不解包、不维护版本戳——插件字节
//! 不再进二进制，用户数据目录只保留用户自装的插件（`pally plugins --install`）。
//!
//! 加载顺序由调用点决定（官方目录在前，`<data_dir>/plugins` 在最后），实际加载走
//! `engine::load_extension_tools`；与官方同名的用户插件会被忽略，避免同一插件注册两次。

use std::path::{Path, PathBuf};

/// 官方插件目录候选（按优先级，只返回存在的）：
/// `<exe>/plugins`（随二进制分发）、`<exe>/../Resources/plugins`（打进 `.app` 时）、
/// `<exe>/../lib/pally/plugins`（`bin/` + `lib/` 的包管理器布局）。
pub fn official_dirs() -> Vec<PathBuf> {
    let Ok(exe) = std::env::current_exe() else {
        return Vec::new();
    };
    let Some(bin) = exe.parent() else {
        return Vec::new();
    };
    [
        bin.join("plugins"),
        bin.join("../Resources/plugins"),
        bin.join("../lib/pally/plugins"),
    ]
    .into_iter()
    .filter(|p| p.is_dir())
    .map(|p| std::fs::canonicalize(&p).unwrap_or(p))
    .collect()
}

/// 用户自装插件目录（`pally plugins --install`、手工放入；可能不存在）。
pub fn user_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("plugins")
}

/// 官方目录缺失时给用户看的说明（调用点决定告警级别：启动时 warn、`pally plugins` 时打印）。
pub fn missing_hint(user: &Path) -> String {
    format!(
        "未找到官方 rpi 插件目录（应与可执行文件同目录：<exe>/plugins）；\
         todo / goal / plan_mode / ask_user / delegate_task / webfetch 不可用。\
         源码环境可运行 `pally plugins --install` 安装到 {}",
        user.display()
    )
}
