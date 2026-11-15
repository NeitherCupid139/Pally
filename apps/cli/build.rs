//! 构建期把官方 rpi 生态插件（cdylib）产出到可执行文件旁（ADR-0032 修订）。
//!
//! 插件工具语义依赖插件宿主的会话生命周期，rlib 直连拿不到注册壳——`export_plugin!`
//! 生成的 `#[no_mangle] rpi_plugin_register` 只在 cdylib 产物里导出，rlib 里没有
//! 这个符号（实测 `nm` 为 0，`-Wl,-u` 强制拉取报 symbol not found），且七个插件同名，
//! 静态链接必然冲突。故插件必须保持 cdylib 形态。
//!
//! 2026-11-15 起不再 `include_bytes!` 内嵌、也不再往 `<data_dir>/plugins` 解包：
//! 七个 cdylib 直接落在 `target/<profile>/plugins`（与二进制同目录），发布时随二进制
//! 一起打包，运行时由 `builtin_plugins::official_dirs` 找到。好处是二进制不再背 12 MB
//! 字节，也不会在用户数据目录留下可被替换的库；代价是分发时必须带上 `plugins/` 目录。
//!
//! 逃生口（不静默降级）：`PALLY_PLUGINS_ALLOW_STUB=1` 时跳过构建与安装并告警，
//! 运行时再告警一次（todo / goal / … 工具不可用）。
//! CI 快路径：`PALLY_PLUGINS_DIR` 指向已构建好的 cdylib 目录，跳过嵌套构建。

use std::path::{Path, PathBuf};
use std::process::Command;

/// 从 `build-plugins.sh` 的 `plugins=( … )` 数组解析 name-version 列表，
/// 保持版本单一真源（不在两处各写一份）。
fn plugin_versions(script: &str) -> Vec<String> {
    let Some(start) = script.find("plugins=(") else {
        return Vec::new();
    };
    let rest = &script[start + "plugins=(".len()..];
    let Some(end) = rest.find(')') else {
        return Vec::new();
    };
    rest[..end]
        .split_whitespace()
        .map(|s| s.trim_matches('"').to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

/// name-version → cdylib 文件名（`lib` + 下划线名 + 平台扩展名）。
fn lib_filename(name_ver: &str, ext: &str) -> String {
    let base = name_ver
        .rsplit_once('-')
        .map(|(b, _)| b)
        .unwrap_or(name_ver);
    format!("lib{}.{}", base.replace('-', "_"), ext)
}

fn target_ext() -> &'static str {
    match std::env::var("CARGO_CFG_TARGET_OS").as_deref() {
        Ok("macos") => "dylib",
        Ok("windows") => "dll",
        _ => "so",
    }
}

/// 插件安装目录 = 可执行文件所在目录下的 `plugins/`。
///
/// 不能用 `OUT_DIR` 推：cargo 允许把构建脚本产物放到单独的 build-dir
/// （本机就配了，`OUT_DIR` 在 `~/.cargo/targets/…`，二进制在 `./target/…`）。
/// 所以按 cargo 的公开约定拼：`CARGO_TARGET_DIR`（若设）否则 `<workspace>/target`，
/// 交叉编译时插一层 `<triple>`（`TARGET != HOST`），再加 `PROFILE`。
fn dest_dir(manifest: &Path) -> PathBuf {
    let workspace = manifest
        .parent()
        .and_then(|p| p.parent())
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| manifest.to_path_buf());
    let mut dir = std::env::var_os("CARGO_TARGET_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| workspace.join("target"));
    let host = std::env::var("HOST").unwrap_or_default();
    let target = std::env::var("TARGET").unwrap_or_default();
    if !target.is_empty() && target != host {
        dir = dir.join(&target);
    }
    let profile = std::env::var("PROFILE").unwrap_or_else(|_| "debug".to_string());
    dir.join(profile).join("plugins")
}

fn main() {
    let manifest = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    let out_dir = PathBuf::from(std::env::var("OUT_DIR").unwrap());
    let script = manifest.join("scripts").join("build-plugins.sh");

    println!(
        "cargo:rerun-if-changed={}",
        manifest.join("build.rs").display()
    );
    println!("cargo:rerun-if-changed={}", script.display());
    println!("cargo:rerun-if-env-changed=PALLY_PLUGINS_DIR");
    println!("cargo:rerun-if-env-changed=PALLY_PLUGINS_ALLOW_STUB");
    println!("cargo:rerun-if-env-changed=PALLY_OFFLINE");

    // 逃生口（与桌面壳 NSH_ALLOW_STUB 同义）：显式不带插件——跳过构建与安装，
    // 运行时告警。不静默降级。
    if std::env::var("PALLY_PLUGINS_ALLOW_STUB").as_deref() == Ok("1") {
        println!(
            "cargo:warning=PALLY_PLUGINS_ALLOW_STUB=1：未产出官方插件；\
             todo/goal/plan-mode/ask-user/delegate_task/webfetch 工具将不可用。"
        );
        return;
    }

    let dest = dest_dir(&manifest);

    let ext = target_ext();
    let script_text = std::fs::read_to_string(&script).unwrap_or_default();
    let versions = plugin_versions(&script_text);
    let expected: Vec<String> = versions.iter().map(|v| lib_filename(v, ext)).collect();
    if expected.is_empty() {
        panic!(
            "官方 rpi 插件安装失败：未能从 build-plugins.sh 解析出插件列表。\n\
             仅想在无插件环境编译？设 PALLY_PLUGINS_ALLOW_STUB=1（运行时告警）。"
        );
    }

    // 来源目录：CI 快路径用预构建目录，否则嵌套构建直接输出到最终目录。
    match std::env::var_os("PALLY_PLUGINS_DIR") {
        Some(dir) => {
            let source = PathBuf::from(dir);
            let missing: Vec<&String> = expected
                .iter()
                .filter(|f| !source.join(f).is_file())
                .collect();
            if !missing.is_empty() {
                panic!(
                    "官方 rpi 插件安装失败：缺少插件产物 {missing:?}（来源 {}）。\n\
                     仅想在无插件环境编译？设 PALLY_PLUGINS_ALLOW_STUB=1。",
                    source.display()
                );
            }
            std::fs::create_dir_all(&dest).unwrap();
            for f in &expected {
                std::fs::copy(source.join(f), dest.join(f))
                    .unwrap_or_else(|e| panic!("复制插件 {f} 失败：{e}"));
            }
        }
        None => {
            std::fs::create_dir_all(&dest).unwrap();
            build_plugins(&script, &dest, &out_dir);
        }
    }

    let missing: Vec<&String> = expected
        .iter()
        .filter(|f| !dest.join(f).is_file())
        .collect();
    if !missing.is_empty() {
        panic!(
            "官方 rpi 插件安装失败：{} 缺少 {missing:?}。\n\
             先 cargo fetch 缓存插件源码，或设 PALLY_PLUGINS_DIR=<预构建目录>；\n\
             仅想在无插件环境编译？设 PALLY_PLUGINS_ALLOW_STUB=1（运行时告警）。",
            dest.display()
        );
    }
}

/// 嵌套构建：调 `build-plugins.sh` 输出到 `dest`。用隔离 target 与净化环境，
/// 避免与父 cargo 争抢 workspace `target/` 锁、继承编译期 `CARGO_*` 上下文。
fn build_plugins(script: &Path, dest: &Path, out_dir: &Path) {
    std::fs::create_dir_all(dest).unwrap();
    let mut cmd = Command::new("bash");
    cmd.arg(script).arg(dest);
    cmd.env_clear();
    for key in [
        "PATH",
        "HOME",
        "CARGO_HOME",
        "RUSTUP_HOME",
        "RUSTUP_TOOLCHAIN",
        "CARGO_REGISTRY_SRC",
        "PALLY_OFFLINE",
        "TMPDIR",
        "LANG",
        "LC_ALL",
    ] {
        if let Some(v) = std::env::var_os(key) {
            cmd.env(key, v);
        }
    }
    cmd.env("CARGO_TARGET_DIR", out_dir.join("plugin-target"));
    match cmd.status() {
        Ok(status) if status.success() => {}
        Ok(_) => println!("cargo:warning=build-plugins.sh 退出非零（详见上方 cargo 输出）"),
        Err(e) => println!("cargo:warning=运行 build-plugins.sh 失败：{e}"),
    }
}
