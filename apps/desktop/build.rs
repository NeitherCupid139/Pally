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
        Err(_) => "0.7.0".to_string(),
    }
}

/// 从 `nsh --version` 的输出里取出**语义版本号**。
///
/// 实际输出形如 `nsh 0.6.0 (5541637)`——严格比对不能被 commit 后缀干扰
/// （ADR-0011：版本必须严格相等，但比的是版本号本身）。
fn parse_version(out: &str) -> Option<&str> {
    out.split_whitespace()
        .find(|t| t.chars().next().is_some_and(|c| c.is_ascii_digit()) && t.contains('.'))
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
        let out = String::from_utf8_lossy(&output.stdout);
        // ADR-0011：版本必须**严格相等**于 `.nsh-version`。
        // 不放宽前缀——bundle.nshc 的字节码格式随版本变，0.5.1 的 CLI
        // 配 0.6.0 的运行时 = 加载失败或未定义行为。
        if parse_version(&out) == Some(nsh_version.as_str()) {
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
    // 应用更新（ADR-0028）：vendor/Sparkle.framework 存在时链接并写 rpath；
    // 不存在时保留可构建的开发壳（更新菜单会提示未编入）。
    println!("cargo:rustc-check-cfg=cfg(pally_sparkle)");
    println!(
        "cargo:rerun-if-changed={}",
        manifest.join("vendor/Sparkle.framework").display()
    );
    let sparkle = manifest.join("vendor/Sparkle.framework");
    if sparkle.is_dir() {
        println!(
            "cargo:rustc-link-search=framework={}",
            manifest.join("vendor").display()
        );
        println!("cargo:rustc-link-lib=framework=Sparkle");
        println!("cargo:rustc-link-arg=-Wl,-rpath,@executable_path/../Frameworks");
        // cargo test / cargo run 的二进制不在 .app 里，额外用 vendor 绝对路径兜底；
        // 发布包仍走 @executable_path/../Frameworks。
        println!(
            "cargo:rustc-link-arg=-Wl,-rpath,{}",
            manifest.join("vendor").display()
        );
        println!("cargo:rustc-cfg=pally_sparkle");
    }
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
    // 逃生口也必须被追踪：不重跑构建脚本时，上一次的 stub 产物会被当成
    // 正式产物继续用（界面为空、桥不挂载，看起来像「壳没在工作」）。
    println!("cargo:rerun-if-env-changed=NSH_ALLOW_STUB");

    let nsh = match resolve_nsh() {
        Some(bin) => bin,
        None => {
            // ADR-0011：**不静默降级**。一个「能编译但界面是空的」构建，
            // 比「编译失败」危险得多——前者会让人以为功能正常。
            // 逃生口仅用于「无 nsh 环境只跑 Rust 单测」：显式设
            // NSH_ALLOW_STUB=1，且产物带醒目标记（运行时立刻失败）。
            if std::env::var("NSH_ALLOW_STUB").as_deref() != Ok("1") {
                panic!(
                    "未检测到版本为 {} 的 `nsh` CLI（ADR-0011 要求严格相等）。\n\
                     安装：curl -fsSL https://nsh.dev/install.sh | NSH_VERSION=v{} sh\n\
                     或用 NSH=/path/to/nsh 指定。\n\
                     仅想在无 nsh 环境跑 Rust 单测？设 NSH_ALLOW_STUB=1（产物是 stub，不能运行界面）。",
                    nsh_version(),
                    nsh_version()
                );
            }
            println!(
                "cargo:warning=NSH_ALLOW_STUB=1：生成 **stub** bundle（不可运行界面，仅够类型检查）。"
            );
            let stub: &[u8] = b"PALLY_NSH_STUB:built without nsh CLI; UI cannot run";
            std::fs::create_dir_all(&dest).ok();
            std::fs::write(dest.join("bundle.nshc"), stub).ok();
            std::fs::create_dir_all(&gallery_dest).ok();
            std::fs::write(gallery_dest.join("bundle.nshc"), stub).ok();
            return;
        }
    };

    watch_dir_recursive(&ui);
    check_version(&nsh);

    // app id 的真源是 `shared/ui/nsh.json` 的 `"id"`（与 `app.json` 同值）。
    // 日志目录要它：`nsh_engine::logging::log_dir` 按 app id 分目录，否则不同
    // app 的 `app.log` 会互相覆盖。读不到就交给运行时用缺省名。
    let app_id = std::fs::read_to_string(ui.join("nsh.json"))
        .ok()
        .and_then(|json| serde_json::from_str::<serde_json::Value>(&json).ok())
        .and_then(|json| json.get("id")?.as_str().map(str::to_owned));
    println!(
        "cargo:rustc-env=PALLY_APP_ID={}",
        app_id.as_deref().unwrap_or("")
    );

    // 主包：App.tsx（主窗口的整个界面）。
    let status = nsh_build_cmd(&nsh)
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
    let assets = manifest.join("assets");
    copy_assets(&dest.join("assets"), &assets, true);

    // 组件画廊（Layer 3）：独立的 `apps/gallery`，同样编进二进制；
    // 菜单「开发 → 组件画廊…」打开一个独立窗口。
    let gallery = manifest.join("../../apps/gallery");
    let gallery_dest = PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("nsh-gallery");
    watch_dir_recursive(&gallery);
    println!("cargo:rerun-if-changed={}", gallery.display());
    let status = nsh_build_cmd(&nsh)
        .arg("build")
        .arg(&gallery)
        .arg("--release")
        .arg("--out")
        .arg(&gallery_dest)
        .status()
        .expect("nsh build 失败：画廊包与主包同源，CLI 存在性已在上一步验证");
    assert!(status.success(), "nsh build apps/gallery 失败");
    // 画廊底图与主包资源同目录，合并不清空。
    copy_assets(&gallery_dest.join("assets"), &assets, false);
}

/// 构造 `nsh build` 子进程命令。
///
/// `nsh build` 内部会调用 `cargo` 编译 `nsh.json` 声明的 Rust 依赖（如 `nsh-extra`）。
/// 清理外层 `cargo` 注入的构建脚本环境变量，并显式将 `CARGO_TARGET_DIR` 指向
/// `~/.nsh/target`——否则在 `huacnlee/cargo` 等全局重定向 target 目录的环境里，
/// 嵌套 `cargo` 会把 `nsh-app-nsh-extra-describe` 编到 `~/.cargo/targets/...`，
/// 而 `nsh` 去 `~/.nsh/target/debug/` 找从而报 `No such file or directory`。
fn nsh_build_cmd(nsh: &str) -> Command {
    let mut cmd = Command::new(nsh);
    for var in [
        "CARGO_TARGET_DIR",
        "CARGO_ENCODED_RUSTFLAGS",
        "CARGO_MAKEFLAGS",
        "OUT_DIR",
    ] {
        cmd.env_remove(var);
    }
    if let Some(home) = std::env::var_os("HOME") {
        cmd.env("CARGO_TARGET_DIR", PathBuf::from(home).join(".nsh/target"));
    }
    cmd
}

/// 版本不对时直接失败，别让壳链着一个版本的运行时、加载另一个版本产出的 bundle。
fn check_version(nsh: &str) {
    let nsh_version = nsh_version();
    let output = Command::new(nsh)
        .arg("--version")
        .output()
        .unwrap_or_else(|e| panic!("跑不了 `{nsh} --version`（{e}）"));
    let out = String::from_utf8_lossy(&output.stdout);
    // ADR-0011：严格相等，不放宽前缀（比版本号本身，不比整串输出）。
    if parse_version(&out) != Some(nsh_version.as_str()) {
        panic!(
            "`{nsh}` 的版本不是 {nsh_version}（它说：{}）：\
             shared/ui 的产物与 nsh-engine 的字节码版本必须一致（ADR-0011）。",
            out.trim()
        );
    }
}

/// 把 `nsh build` 产出的 `assets/` 复制到 `apps/desktop/assets/`：
/// 宿主 `Bundle::bytecode` 只嵌字节码，`Image` 的 `asset:/…` 仍需一个
/// 真实目录作为 `asset_base`。`cargo run` 用源码树这份；打包时把它放在
/// 可执行文件旁边即可（`main.rs` 的 `asset_dir()` 先找 exe 目录）。
/// `clear` 只给第一个来源（主包）用，画廊资源随后并入同一棵树。
fn copy_assets(from: &std::path::Path, to: &std::path::Path, clear: bool) {
    if !from.is_dir() {
        return;
    }
    if clear && to.exists() {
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
