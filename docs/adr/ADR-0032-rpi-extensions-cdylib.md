# ADR-0032：rpi 生态扩展以 cdylib 插件加载

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0032 |
| 状态 | 生效（取代 ADR-0006 中「生态扩展直接 rlib 引入」的接入方式） |
| 负责 | `rpi-todo` / `rpi-goal` / `rpi-plan-mode` / `rpi-ask-user` / `rpi-subagents` / `rpi-websearch` / `rpi-webfetch` 的构建、安装、加载与策略映射 |
| 不负责 | 产品级 / 商业插件边界（ADR-0014）、MCP 协议（ADR-0031） |
| 上游 | `AGENT_RUNTIME.md` §5、§7；`ARCHITECTURE.md` §1.1；ADR-0006 |
| 下游 | `apps/cli/src/loop/mod.rs`、`apps/cli/build.rs`、`apps/cli/src/builtin_plugins.rs`、`apps/cli/scripts/build-plugins.sh`、`apps/cli/src/cli/commands/plugins.rs`、`TECH_STACK.md` §1.1 |

## 背景

ADR-0006 按「生态复用优先」直接以 rlib 引入 rpi 扩展 crate。实际这些 crate 的 `crate-type` 是 `["cdylib", "rlib"]`，工具语义依赖插件宿主的会话生命周期（事件分发、session 分支、取消、partial 结果），rlib 直连只拿到注册壳，拿不到完整行为；而且它们与 `rpi-extensions` 的 ABI 绑定，直接链接会把插件 ABI 混进核心依赖树。

## 决策

- 七个扩展只以 **cdylib** 形态安装到 `<data_dir>/plugins`，由 `rpi-extensions` 的 `load_session` 加载；插件 crate 不进 `apps/cli` 的依赖树。
- **随包内嵌（macOS 发布版）**：`apps/cli/build.rs` 构建期调 `scripts/build-plugins.sh` 把七个 cdylib 建到 `OUT_DIR/plugins`（隔离 `CARGO_TARGET_DIR`，避免与父 cargo 争抢 workspace `target/` 锁），经 `include_bytes!` 编进 `pally` 二进制；运行时 `builtin_plugins::ensure` 在加载前按版本戳（平台 + 扩展名 + 各插件版本）解包到 `<data_dir>/plugins`，只覆盖这七个官方库、不动用户另装的产品插件 / MCP，开箱即用。`build.rs` 与桌面壳同模式，逃生口 `PALLY_PLUGINS_ALLOW_STUB=1` 显式跳过内嵌（空清单 + 构建期与运行时各告警一次，不静默降级）；CI 快路径 `PALLY_PLUGINS_DIR` 指向预构建目录。
- 安装入口：源码环境也可 `pally plugins --install`（调用 `scripts/build-plugins.sh` 按 registry 源码构建并复制到数据目录）；脚本支持 `--dist` 与 `PALLY_OFFLINE=1`。加载在 `Runtime::open` 与 `pally plugins` 两处发生，安装后重启进程生效。
- ABI：宿主 `rpi-extensions 0.7.1` 与插件 `rpi-plugin-sdk 0.3.20` 的 `RPI_PLUGIN_ABI_VERSION_UNIFIED` 同为 **4**；升级任一侧时必须整组复核。
- 加载诊断接 tracing（ABI 不匹配 / 坏插件 / 未接的注册槽位不再静默）；单个插件失败只告警，不影响启动与其余插件。
- 工具仍经 `wrap_builtin` → `Registry` → `Executor`（策略 / 幂等 / 审计一个不少）。策略映射：`todo` / `goal` / `plan_mode_*` / `ask_user` → `agent.state`（R1）；`websearch` / `webfetch` → `web.fetch`（R2，查询词 / URL 对外发送）；`delegate_task` → `agent.delegate`（R2，子 agent 可继续执行任意工具）。
- `rpi-server` 不接入（当前产品没有流式服务端点），删除 `engine::server` 再导出；`rpi-mcp-adapter` 仍以库形态接入（ADR-0031）。

## 后果

- 插件可独立升级、不再触发核心重编；坏插件不会把宿主锁在门外。
- 启动时加载七个 cdylib（本机实测约 5–6 秒），失败只告警；安装/升级后需重启进程生效。
- macOS 发布版已把七个 cdylib 内嵌进二进制，启动自动解包，用户无需手动安装；源码环境构建需 `cargo` 与插件源码缓存（或网络），无插件环境用 `PALLY_PLUGINS_ALLOW_STUB=1` 跳过内嵌。内嵌使二进制体积增大（七个 release cdylib），且 cdylib 平台相关——跨平台发行需按 target 各内嵌一份（当前仅 macOS 落地）。
- **macOS 签名 caveat**：解包到数据目录的 cdylib 未签名。终端直跑 `pally` 不受 library validation 限制；若随签名的桌面壳（hardened runtime）以 sidecar 加载，需对解包产物补签名或放宽 library validation，否则 dlopen 可能被拒——此项留真机验收。
- 插件工具的风险分级依赖 `tool_action` 映射；新增插件必须同步补映射与 `trace-rows` 展示名，否则落到默认 R1 且 UI 显示原始工具名。
