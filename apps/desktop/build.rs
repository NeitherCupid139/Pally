//! 构建期把首方模块（`shared/ui`）编译进产物：`nsh build` 的 bundle.js
//! 经 `include_str!` 进入二进制，宿主不依赖任何下载或签名下发路径
//! （ROADMAP P0.10 验收项：首方模块随包内置）。

use std::{path::PathBuf, process::Command};

fn main() {
    let manifest = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    let ui = manifest.join("../../shared/ui");
    let dest = PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("nsh");

    println!("cargo:rerun-if-changed={}", ui.display());
    println!("cargo:rerun-if-changed={}", manifest.join("build.rs").display());

    // 主包：App.tsx（主窗口的整个界面）。
    let status = Command::new("nsh")
        .arg("build")
        .arg(&ui)
        .arg("--release")
        .arg("--out")
        .arg(&dest)
        .status()
        .unwrap_or_else(|e| {
            panic!(
                "找不到 `nsh` CLI（{e}）：桌面壳构建时要把 shared/ui 编译进二进制。\
                 先安装并锁定版本（见 docs/SPEC-TECH-STACK.md §7）：brew install nsh"
            )
        });
    assert!(status.success(), "nsh build shared/ui 失败");

    // dialog 包 ×2：DialogsSettings.tsx / DialogsNewBot.tsx（P0.15 的原生
    // 弹窗窗口内容）。独立入口独立引擎实例——弹窗窗口是平台 NSWindow，
    // nsh 一窗一引擎。引擎环境（Environment）没有自定义参数口子，弹窗
    // 种类就落在**编译期入口**上：宿主按种类加载对应的 bundle。
    for (name, entry) in [
        ("nsh-dialog-settings", "DialogsSettings.tsx"),
        ("nsh-dialog-new-bot", "DialogsNewBot.tsx"),
    ] {
        let dialog_dest = PathBuf::from(std::env::var("OUT_DIR").unwrap()).join(name);
        let status = Command::new("nsh")
            .arg("build")
            .arg(ui.join(entry))
            .arg("--release")
            .arg("--out")
            .arg(&dialog_dest)
            .status()
            .expect("nsh build 失败：dialog 包与主包同源，CLI 存在性已在上一步验证");
        assert!(status.success(), "nsh build {entry} 失败");
    }
}
