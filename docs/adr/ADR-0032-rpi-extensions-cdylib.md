# ADR-0032：`rpi` 生态扩展以 cdylib 安装和加载

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0032 |
| 状态 | 已采纳；更新 ADR-0006 中官方扩展的接入方式 |
| 负责 | 官方 `rpi` 扩展的构建、安装、加载、ABI 兼容与策略映射 |
| 不负责 | Pally 产品级插件（ADR-0014）和 MCP 协议扩展（ADR-0031） |
| 上游 | ADR-0006；`AGENT_RUNTIME.md` §5、§7 |
| 下游 | `apps/cli/src/loop/`、`builtin_plugins.rs`、`scripts/build-plugins.sh`、`TECH_STACK.md` §1.1 |

## 背景

ADR-0006 曾计划直接以 Rust crate 引入官方生态扩展。实际扩展的工具行为依赖插件宿主的会话生命周期；直接链接只能得到注册外壳，不能得到完整事件、取消和部分结果语义，还会把插件 ABI 混入 CLI 的核心依赖树。

## 决策

### 构建与加载形态

以下七个官方扩展以 cdylib 形式安装到 `<data_dir>/plugins`，由 `rpi-extensions` 的 session loader 加载，不进入 `apps/cli` 的直接依赖树：

- `rpi-todo`
- `rpi-goal`
- `rpi-plan-mode`
- `rpi-ask-user`
- `rpi-subagents`
- `rpi-websearch`
- `rpi-webfetch`

macOS 发布构建由 `apps/cli/build.rs` 调用 `scripts/build-plugins.sh`，构建后内嵌于 `OUT_DIR/plugins`，并由 `include_bytes!` 编入 `pally`。启动时 `builtin_plugins::ensure` 按平台、文件扩展名和插件版本戳解包这七个官方库；不覆盖用户另外安装的产品插件或 MCP 配置。源码环境可使用 `pally plugins --install` 构建安装；支持离线模式和发行版目录参数。安装或升级后需重启进程。

`PALLY_PLUGINS_ALLOW_STUB=1` 是显式测试逃生口：跳过内嵌，使用空清单并输出警告，不得静默伪装成完整发布构建。CI 可通过 `PALLY_PLUGINS_DIR` 指向预构建目录。

### ABI 与版本

宿主 `rpi-extensions` 0.7.1 与插件 SDK `rpi-plugin-sdk` 0.3.20 的 `RPI_PLUGIN_ABI_VERSION_UNIFIED` 均为 4；升级任一端都要整体复核 ABI。

| 扩展 | 版本 |
| --- | --- |
| `rpi-todo` | 0.3.1 |
| `rpi-goal` | 0.2.1 |
| `rpi-plan-mode` | 0.2.1 |
| `rpi-ask-user` | 0.1.8 |
| `rpi-subagents` | 0.1.11 |
| `rpi-websearch`、`rpi-webfetch` | 0.1.7 |

### 失败处理与策略

插件加载诊断进入 tracing；ABI 不兼容、插件损坏或未接通的注册槽位必须可见。单个插件失败只告警，不阻止 CLI 启动或其他插件加载。

所有插件工具仍先经 `wrap_builtin` 和 Registry，再走 Executor 的策略、幂等和审计：

| 工具类别 | 策略动作 | 风险 |
| --- | --- | --- |
| todo、goal、plan mode、ask user | `agent.state` | R1 |
| websearch、webfetch | `web.fetch` | R2；查询词或 URL 会发送到外部服务 |
| `delegate_task` | `agent.delegate` | R2；子 Agent 可继续执行自己的工具 |

不接入 `rpi-server`；当前没有对应流式服务端产品路径。`rpi-mcp-adapter` 仍按现有库形式集成。

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| 直接以 rlib 链接官方扩展 | 不能提供其所需的完整宿主生命周期语义，并把 ABI 引入核心依赖树 |
| 自行重写官方扩展 | 重复实现已有生态能力，违背复用优先原则 |
| 插件加载失败就让整个 CLI 拒绝启动 | 单个非核心插件故障不应影响任务运行和其他扩展 |

## 后果

- 官方扩展可在不把每个 crate 加入核心依赖树的情况下使用完整插件行为。
- macOS 发布版需构建并携带七个平台相关 cdylib，二进制体积与构建时间增加；其他平台需要各自的 target 产物。
- 当前加载的 cdylib 解包到数据目录后未自动签名；若由 hardened-runtime 桌面壳以 sidecar 方式加载，需验证 library validation 是否允许，必要时为产物签名或调整加载策略。
- 新插件必须同步更新风险动作映射与日志显示名称，不能依赖默认风险回退。
