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
                 先安装并锁定版本（见 docs/SPEC-TECH-STACK.md §8）：brew install nsh"
            )
        });
    assert!(status.success(), "nsh build shared/ui 失败");
}
