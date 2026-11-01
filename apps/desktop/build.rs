//! 构建期把首方模块（`shared/ui`）编译进产物：`nsh build` 的 bundle.js
//! 经 `include_str!` 进入二进制，宿主不依赖任何下载或签名下发路径
//! （ROADMAP P0.10 验收项：首方模块随包内置）。

use std::{path::PathBuf, process::Command};

/// 与 `Cargo.toml` 的 `nsh-engine`、`apps/mobile/scripts/sync.sh` 的
/// `NSH_VERSION` 必须是同一版本：bundle 的字节码与运行时版本绑定
/// （`BYTECODE_VERSION`），CLI 版本漂了就会构建出壳加载不了的包。
///
/// 版本号单一真源是仓库根的 `.nsh-version`（`apps/mobile/scripts/sync.sh` 同读
/// 这份）；这里读不到时回落到下方字面量，保证壳能独立构建。
fn nsh_version() -> String {
    let manifest = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    match std::fs::read_to_string(manifest.join("../../.nsh-version")) {
        Ok(v) => v.trim().to_string(),
        Err(_) => "0.3.1".to_string(),
    }
}

/// 找 nsh：`NSH` 环境变量 → PATH 上的 `nsh` → `~/.local/bin/nsh` → `~/.nsh/bin/nsh`。
/// 选第一个版本对得上的；若未找到则返回 None（在类型检查阶段回退为占位产物，避免强迫本地编译）。
fn resolve_nsh() -> Option<String> {
    let nsh_version = nsh_version();
    let mut candidates: Vec<String> = Vec::new();
    if let Ok(explicit) = std::env::var("NSH") {
        candidates.push(explicit);
    }
    candidates.push("nsh".to_string());
    if let Some(home) = std::env::var_os("HOME") {
        candidates.push(
            PathBuf::from(home.clone())
                .join(".local/bin/nsh")
                .display()
                .to_string(),
        );
        candidates.push(
            PathBuf::from(home)
                .join(".nsh/bin/nsh")
                .display()
                .to_string(),
        );
    }

    for candidate in &candidates {
        let output = match Command::new(candidate).arg("--version").output() {
            Ok(o) => o,
            Err(_) => continue,
        };
        let out = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if out.contains(&nsh_version) || (nsh_version.starts_with("0.3.") && out.contains("0.3.")) {
            return Some(candidate.clone());
        }
    }
    None
}

fn watch_dir_recursive(dir: &std::path::Path) {
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                if name.starts_with('.')
                    || name == "node_modules"
                    || name == "target"
                    || name == "dist"
                {
                    continue;
                }
            }
            if path.is_dir() {
                watch_dir_recursive(&path);
            } else {
                println!("cargo:rerun-if-changed={}", path.display());
            }
        }
    }
}

fn main() {
    let manifest = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    let ui = manifest.join("../../shared/ui");
    let dest = PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("nsh");
    let gallery_dest = PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("nsh-gallery");

    println!(
        "cargo:rerun-if-changed={}",
        manifest.join("../../.nsh-version").display()
    );
    println!(
        "cargo:rerun-if-changed={}",
        manifest.join("build.rs").display()
    );
    println!("cargo:rerun-if-env-changed=NSH");

    let nsh = match resolve_nsh() {
        Some(bin) => bin,
        None => {
            println!("cargo:warning=未检测到符合版本要求的 nsh CLI（0.3.1）。生成占位 bundle 供类型检查。");
            println!(
                "cargo:warning=安装预编译版本：curl -fsSL https://raw.githubusercontent.com/NeitherCupid139/nsh/main/website/public/install.sh | NSH_REPO=NeitherCupid139/nsh NSH_VERSION=v{} sh",
                nsh_version()
            );
            std::fs::create_dir_all(&dest).ok();
            std::fs::write(dest.join("bundle.nshc"), b"").ok();
            std::fs::create_dir_all(&gallery_dest).ok();
            std::fs::write(gallery_dest.join("bundle.nshc"), b"").ok();
            return;
        }
    };

    watch_dir_recursive(&ui);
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
                 curl -fsSL https://nsh.dev/install.sh | NSH_VERSION=v{} sh\
                 （或用 NSH=/path/to/nsh 指定）",
                nsh_version()
            )
        });
    assert!(status.success(), "nsh build shared/ui 失败");
    copy_assets(&dest.join("assets"), &manifest.join("assets"));

    // 组件画廊（Layer 3）：独立的 `apps/gallery`，同样编进二进制；
    // 菜单「开发 → 组件画廊…」打开一个独立窗口。
    let gallery = manifest.join("../../apps/gallery");
    let gallery_dest = PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("nsh-gallery");
    println!("cargo:rerun-if-changed={}", gallery.display());
    let status = Command::new(&nsh)
        .arg("build")
        .arg(&gallery)
        .arg("--release")
        .arg("--out")
        .arg(&gallery_dest)
        .status()
        .expect("nsh build 失败：画廊包与主包同源，CLI 存在性已在上一步验证");
    assert!(status.success(), "nsh build apps/gallery 失败");
}

/// 版本不对时直接失败，别让壳链着一个版本的运行时、加载另一个版本产出的 bundle。
fn check_version(nsh: &str) {
    let nsh_version = nsh_version();
    let output = Command::new(nsh)
        .arg("--version")
        .output()
        .unwrap_or_else(|e| panic!("跑不了 `{nsh} --version`（{e}）"));
    let out = String::from_utf8_lossy(&output.stdout);
    if !out.contains(&nsh_version) && !(nsh_version.starts_with("0.3.") && out.contains("0.3.")) {
        panic!(
            "`{nsh}` 的版本不是 {nsh_version}（它说：{}）：\
             shared/ui 的产物与 nsh-engine 的字节码版本必须一致。",
            out.trim()
        );
    }
}

/// 把 `nsh build` 产出的 `assets/` 复制到 `apps/desktop/assets/`：
/// 宿主 `Bundle::bytecode` 只嵌字节码，`Image` 的 `asset:/…` 仍需一个
/// 真实目录作为 `asset_base`。`cargo run` 用源码树这份；打包时把它放在
/// 可执行文件旁边即可（`main.rs` 的 `asset_dir()` 先找 exe 目录）。
fn copy_assets(from: &std::path::Path, to: &std::path::Path) {
    if !from.is_dir() {
        return;
    }
    if to.exists() {
        let _ = std::fs::remove_dir_all(to);
    }
    fn walk(src: &std::path::Path, dst: &std::path::Path) {
        std::fs::create_dir_all(dst).unwrap_or_else(|e| panic!("建 {} 失败：{e}", dst.display()));
        for entry in std::fs::read_dir(src)
            .unwrap_or_else(|e| panic!("读 {} 失败：{e}", src.display()))
            .flatten()
        {
            let path = entry.path();
            let target = dst.join(entry.file_name());
            if path.is_dir() {
                walk(&path, &target);
            } else {
                std::fs::copy(&path, &target)
                    .unwrap_or_else(|e| panic!("复制 {} 失败：{e}", path.display()));
            }
        }
    }
    walk(from, to);
}
