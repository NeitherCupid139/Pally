//! Pally 桌面宿主壳（macOS / AppKit）—— ROADMAP P0.10。
//!
//! 只做四件事，零业务逻辑（`ARCHITECTURE.md` §2）：
//! 启动窗口 → 嵌入 `AppView` → 授予最小能力集 → 加载随包内置的首方模块。
//! 任务状态机、策略、审批都在 `apps/cli`（`pally`），壳里没有任何一处业务判定。

use nsh_engine::{parse_capabilities, Bundle, Policy};
use nsh_platform_macos::{run_app, AppOptions, AppSource};

/// 首方模块：构建期由 `build.rs` 从 `shared/ui` 编译并嵌入本二进制。
/// 不走签名下载（P0 只跑首方随包模块，ROADMAP §1.3）。
const BUNDLE_JS: &str = include_str!(concat!(env!("OUT_DIR"), "/nsh/bundle.js"));

/// 宿主授予的**最小能力集**（ADR-0003 安全约束 3：默认最小集，按需放开）。
///
/// `shared/ui` 目前只加载 `images.unsplash.com` 的远程图片；
/// clipboard / webview / statusBar 一律不授。改这里必须同时改
/// `apps/mobile/Pally/HomeViewController.swift`（两份 grant 保持一致）。
const GRANTED: &str = r#"{ "network": { "hosts": ["images.unsplash.com"] } }"#;

fn main() -> std::process::ExitCode {
    let granted = parse_capabilities(GRANTED).expect("宿主能力授予 JSON 必须合法");
    let bundle =
        Bundle::source(BUNDLE_JS.to_owned()).with_policy(Policy {
            granted: Some(granted),
            ..Policy::default()
        });
    run_app(
        AppSource::Bundle(bundle),
        AppOptions {
            title: "Pally".to_owned(),
            size: (1200, 800),
            ..AppOptions::default()
        },
    )
}
