//! 构建期把首方模块（`shared/ui`）编译进产物：`nsh build` 的 bundle.js
//! 经 `include_str!` 进入二进制，宿主不依赖任何下载或签名下发路径
//! （ROADMAP P0.10 验收项：首方模块随包内置）。

use std::{path::PathBuf, process::Command};

/// 与 `Cargo.toml` 的 `nsh-engine`、`apps/mobile/scripts/sync.sh` 的
/// `NSH_VERSION` 必须是同一版本：bundle 的字节码与运行时版本绑定
/// （`BYTECODE_VERSION`），CLI 版本漂了就会构建出壳加载不了的包。
const NSH_VERSION: &str = "0.2.0";

/// 找 nsh：`NSH` 环境变量 → PATH 上的 `nsh` → `~/.nsh/bin/nsh`（install.sh 的
/// 安装位置）。选第一个版本对得上的；都对不上就报错，并告诉你各自是什么版本。
fn resolve_nsh() -> String {
    let mut candidates: Vec<String> = Vec::new();
    if let Ok(explicit) = std::env::var("NSH") {
        candidates.push(explicit);
    }
    candidates.push("nsh".to_string());
    if let Some(home) = std::env::var_os("HOME") {
        candidates.push(
            PathBuf::from(home)
                .join(".nsh/bin/nsh")
                .display()
                .to_string(),
        );
    }

    let mut seen = Vec::new();
    for candidate in &candidates {
        let output = match Command::new(candidate).arg("--version").output() {
            Ok(o) => o,
            Err(_) => continue,
        };
        let out = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if out.contains(NSH_VERSION) {
            return candidate.clone();
        }
        seen.push(format!("{candidate}: {out}"));
    }

    panic!(
        "没有找到 {NSH_VERSION} 版的 `nsh`（试过的有：{}）。\n\
         shared/ui 的产物与 nsh-engine 的字节码版本必须一致。\n\
         装锁版本：curl -fsSL https://nsh.dev/install.sh | NSH_VERSION=v{NSH_VERSION} sh\n\
         或者用 NSH=/path/to/nsh 指定。",
        if seen.is_empty() {
            "没有找到任何 nsh".to_string()
        } else {
            seen.join(", ")
        }
    )
}

fn main() {
    let manifest = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    let ui = manifest.join("../../shared/ui");
    let dest = PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("nsh");
    let nsh = resolve_nsh();

    println!("cargo:rerun-if-changed={}", ui.display());
    println!(
        "cargo:rerun-if-changed={}",
        manifest.join("build.rs").display()
    );
    println!("cargo:rerun-if-env-changed=NSH");

    check_version(&nsh);

    // 主包：App.tsx（主窗口的整个界面）。
    let status = Command::new(&nsh)
        .arg("build")
        .arg(&ui)
        .arg("--release")
        .arg("--out")
        .arg(&dest)
        .status()
        .unwrap_or_else(|e| {
            panic!(
                "找不到 `nsh` CLI（{e}）：桌面壳构建时要把 shared/ui 编译进二进制。\
                 先安装并锁定版本（见 docs/TECH_STACK.md §7）：\
                 curl -fsSL https://nsh.dev/install.sh | NSH_VERSION=v{NSH_VERSION} sh\
                 （或用 NSH=/path/to/nsh 指定）"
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
        let status = Command::new(&nsh)
            .arg("build")
            .arg(ui.join(entry))
            .arg("--release")
            .arg("--out")
            .arg(&dialog_dest)
            .status()
            .expect("nsh build 失败：dialog 包与主包同源，CLI 存在性已在上一步验证");
        assert!(status.success(), "nsh build {entry} 失败");
    }

    // 组件画廊（Layer 3）：独立的 `apps/components`，同样编进二进制；
    // 菜单「开发 → 组件画廊…」打开一个独立窗口。
    let components = manifest.join("../../apps/components");
    let gallery_dest = PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("nsh-gallery");
    println!("cargo:rerun-if-changed={}", components.display());
    let status = Command::new(&nsh)
        .arg("build")
        .arg(&components)
        .arg("--release")
        .arg("--out")
        .arg(&gallery_dest)
        .status()
        .expect("nsh build 失败：画廊包与主包同源，CLI 存在性已在上一步验证");
    assert!(status.success(), "nsh build apps/components 失败");
}

/// 版本不对时直接失败，别让壳链着一个版本的运行时、加载另一个版本产出的 bundle。
fn check_version(nsh: &str) {
    let output = Command::new(nsh)
        .arg("--version")
        .output()
        .unwrap_or_else(|e| panic!("跑不了 `{nsh} --version`（{e}）"));
    let out = String::from_utf8_lossy(&output.stdout);
    if !out.contains(NSH_VERSION) {
        panic!(
            "`{nsh}` 的版本不是 {NSH_VERSION}（它说：{}）：\
             shared/ui 的产物与 nsh-engine 的字节码版本必须一致。",
            out.trim()
        );
    }
}
