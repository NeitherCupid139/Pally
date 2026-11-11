//! 构建期把官方 rpi 生态插件（cdylib）内嵌进 pally 二进制（ADR-0032）。
//!
//! 与桌面壳 `build.rs` 同模式：外部构建产物落到 `OUT_DIR`，再经 `include_bytes!`
//! 进二进制。插件工具语义依赖插件宿主的会话生命周期，rlib 直连只拿到注册壳，
//! 故必须保持 cdylib 形态；这里把七个官方 cdylib 随包内嵌，运行时由
//! `builtin_plugins::ensure` 按版本戳解包到 `<data_dir>/plugins`，开箱即用。
//!
//! 逃生口（不静默降级）：`PALLY_PLUGINS_ALLOW_STUB=1` 时，构建失败 / 缺源码则
//! 内嵌空清单并打告警，运行时再告警一次（todo / goal / … 工具不可用）。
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

fn main() {
    let manifest = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    let out_dir = PathBuf::from(std::env::var("OUT_DIR").unwrap());
    let plugins_out = out_dir.join("plugins");
    let script = manifest.join("scripts").join("build-plugins.sh");

    println!(
        "cargo:rerun-if-changed={}",
        manifest.join("build.rs").display()
    );
    println!("cargo:rerun-if-changed={}", script.display());
    println!("cargo:rerun-if-env-changed=PALLY_PLUGINS_DIR");
    println!("cargo:rerun-if-env-changed=PALLY_PLUGINS_ALLOW_STUB");
    println!("cargo:rerun-if-env-changed=PALLY_OFFLINE");

    std::fs::create_dir_all(&plugins_out).unwrap();

    // 逃生口（与桌面壳 NSH_ALLOW_STUB 同义）：显式不内嵌插件——跳过构建，
    // 内嵌空清单并打告警，运行时再告警一次。不静默降级。
    if std::env::var("PALLY_PLUGINS_ALLOW_STUB").as_deref() == Ok("1") {
        println!(
            "cargo:warning=PALLY_PLUGINS_ALLOW_STUB=1：未内嵌官方插件；\
             todo/goal/plan-mode/ask-user/delegate_task/websearch/webfetch 工具将不可用。"
        );
        write_embedded(&plugins_out, &[], "");
        return;
    }

    let ext = target_ext();
    let script_text = std::fs::read_to_string(&script).unwrap_or_default();
    let versions = plugin_versions(&script_text);
    let expected: Vec<String> = versions.iter().map(|v| lib_filename(v, ext)).collect();
    let stamp = format!(
        "{}-{};{}",
        std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default(),
        ext,
        versions.join(";")
    );

    // 来源目录：CI 快路径用预构建目录，否则嵌套构建到 OUT_DIR/plugins。
    let source_dir = match std::env::var_os("PALLY_PLUGINS_DIR") {
        Some(dir) => PathBuf::from(dir),
        None => {
            build_plugins(&script, &plugins_out, &out_dir);
            plugins_out.clone()
        }
    };

    let missing: Vec<&String> = expected
        .iter()
        .filter(|f| !source_dir.join(f).is_file())
        .collect();

    if !expected.is_empty() && missing.is_empty() {
        if source_dir != plugins_out {
            for f in &expected {
                std::fs::copy(source_dir.join(f), plugins_out.join(f))
                    .unwrap_or_else(|e| panic!("复制插件 {f} 失败：{e}"));
            }
        }
        write_embedded(&plugins_out, &expected, &stamp);
        return;
    }

    // 缺产物直接失败（不静默降级）；要跳过请显式设 PALLY_PLUGINS_ALLOW_STUB=1。
    let reason = if expected.is_empty() {
        "未能从 build-plugins.sh 解析出插件列表".to_string()
    } else {
        format!("缺少插件产物 {missing:?}（来源 {}）", source_dir.display())
    };
    panic!(
        "官方 rpi 插件内嵌失败：{reason}。\n\
         先 cargo fetch 缓存插件源码，或设 PALLY_PLUGINS_DIR=<预构建目录>；\n\
         仅想在无插件环境编译？设 PALLY_PLUGINS_ALLOW_STUB=1（内嵌空清单，运行时告警）。"
    );
}

/// 嵌套构建：调 `build-plugins.sh` 输出到 `plugins_out`。用隔离 target 与净化
/// 环境，避免与父 cargo 争抢 workspace `target/` 锁、继承编译期 `CARGO_*` 上下文。
fn build_plugins(script: &Path, plugins_out: &Path, out_dir: &Path) {
    std::fs::create_dir_all(plugins_out).unwrap();
    let mut cmd = Command::new("bash");
    cmd.arg(script).arg(plugins_out);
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

/// 生成 `include!` 用的嵌入清单：`include_bytes!` 相对本文件所在目录
/// （`OUT_DIR/plugins`），故 cdylib 必须先落到那里。
fn write_embedded(dir: &Path, files: &[String], stamp: &str) {
    let mut s = String::from("pub static BUILTIN_PLUGINS: &[(&str, &[u8])] = &[\n");
    for f in files {
        s.push_str(&format!("    (\"{f}\", include_bytes!(\"{f}\")),\n"));
    }
    s.push_str("];\n");
    s.push_str(&format!(
        "pub const BUILTIN_PLUGINS_STAMP: &str = \"{stamp}\";\n"
    ));
    std::fs::write(dir.join("embedded.rs"), s).unwrap();
}
