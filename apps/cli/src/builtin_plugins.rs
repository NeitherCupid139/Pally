//! 官方 rpi 生态插件的随包内嵌与自动解包（ADR-0032）。
//!
//! `build.rs` 把七个官方 cdylib 经 `include_bytes!` 编进二进制（生成清单在
//! `OUT_DIR/plugins/embedded.rs`）。本模块在加载扩展工具前，按版本戳把这些
//! 库解包到 `<data_dir>/plugins`，让官方插件开箱即用——只覆盖这七个官方库，
//! 不动用户另装的产品插件 / MCP。解包失败只告警，不阻塞启动。

use std::path::Path;

include!(concat!(env!("OUT_DIR"), "/plugins/embedded.rs"));

/// 确保内嵌的官方插件已落到 `plugins_dir`（版本戳一致且文件齐全则跳过）。
pub fn ensure(plugins_dir: &Path) {
    if BUILTIN_PLUGINS.is_empty() {
        tracing::warn!(
            target: "pally::plugin",
            "本构建未内嵌官方 rpi 插件（PALLY_PLUGINS_ALLOW_STUB）；\
             todo/goal/plan-mode/ask-user/delegate_task/websearch/webfetch 工具不可用"
        );
        return;
    }

    let stamp_path = plugins_dir.join(".builtin-stamp");
    let current = std::fs::read_to_string(&stamp_path).unwrap_or_default();
    let all_present = BUILTIN_PLUGINS
        .iter()
        .all(|(name, _)| plugins_dir.join(name).is_file());
    if current == BUILTIN_PLUGINS_STAMP && all_present {
        return;
    }

    if let Err(e) = std::fs::create_dir_all(plugins_dir) {
        tracing::warn!(target: "pally::plugin", error = %e, "建插件目录失败，跳过官方插件解包");
        return;
    }
    for (name, bytes) in BUILTIN_PLUGINS {
        if let Err(e) = std::fs::write(plugins_dir.join(name), bytes) {
            tracing::warn!(target: "pally::plugin", plugin = %name, error = %e, "解包官方插件失败");
            return;
        }
    }
    if let Err(e) = std::fs::write(&stamp_path, BUILTIN_PLUGINS_STAMP) {
        tracing::warn!(target: "pally::plugin", error = %e, "写官方插件版本戳失败");
        return;
    }
    tracing::info!(
        target: "pally::plugin",
        count = BUILTIN_PLUGINS.len(),
        dir = %plugins_dir.display(),
        "已解包随包内嵌的官方插件"
    );
}
