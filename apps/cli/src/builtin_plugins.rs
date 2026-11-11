//! 官方 rpi 生态插件的随包内嵌与自动解包（ADR-0032）。
//! `build.rs` 把七个官方 cdylib 经 `include_bytes!` 编进二进制（生成清单在
//! 库解包到 `<data_dir>/plugins`，让官方插件开箱即用——只覆盖这七个官方库，
//! 不动用户另装的产品插件 / MCP。解包失败只告警，不阻塞启动。
/// 确保内嵌的官方插件已落到 `plugins_dir`（版本戳一致且文件齐全则跳过）。
            "本构建未内嵌官方 rpi 插件（PALLY_PLUGINS_ALLOW_STUB）；\
             todo/goal/plan-mode/ask-user/delegate_task/websearch/webfetch 工具不可用"
        tracing::warn!(target: "pally::plugin", error = %e, "建插件目录失败，跳过官方插件解包");
            tracing::warn!(target: "pally::plugin", plugin = %name, error = %e, "解包官方插件失败");
        tracing::warn!(target: "pally::plugin", error = %e, "写官方插件版本戳失败");
        "已解包随包内嵌的官方插件"
