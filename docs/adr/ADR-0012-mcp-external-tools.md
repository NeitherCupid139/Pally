# ADR-0012：以 MCP 作外部工具接入协议（仅 stdio 客户端，风险按 R2 兜底）

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0012 |
| 版本 | v0.1.0-draft |
| 状态 | 草案 |
| 日期 | 2026-10-30 |
| 关联 | `AGENT_RUNTIME.md` §7（Tool Registry）、§7.5（Policy 前置现状）；`PERMISSIONS.md`（R2 语义）；`ARCHITECTURE.md` §3.2；`TECH_STACK.md` §1 |

## 背景

**要解决什么**：当前工具来源只有两类——`rpi-tools` 的内建工具，和硬编码连接器（`tools/mail.rs` 的 Apple Mail）。要接一个新的外部集成，得同时改 Rust 代码、`policy::BASE_RULES`、契约路由三处；用户没法自己接。

**为什么是 MCP**：它已经是外部工具接入的事实标准（Claude Desktop / Cursor / VS Code 都有 server 生态），用户可以把现成的 server 直接接进来，宿主不必逐个写连接器。

**与铁律的冲突点**：`AGENTS.md` 铁律 7 禁止「第二个 JavaScript 运行时」，而 MCP server 生态里大量是 `npx` 起的 Node 进程。判定口径：该条约束的是**宿主内嵌的 JS 环境**（NSH 的 QuickJS 是唯一一个）。MCP server 是用户自己安装、宿主只按配置 spawn 的**独立进程**，宿主不打包、不内置、不发布任何 server，因此不构成第二个内嵌运行时。

## 决策

**只做客户端，只做 stdio，风险由策略兜底。**

| 决策项 | 选择 | 理由 |
| --- | --- | --- |
| 角色 | 只做 client | 宿主是被调用方；发布 server 会把「谁负责它的风险」搅乱 |
| 传输 | 仅 stdio + 换行分隔 JSON-RPC（协议版本 `2024-11-05`） | 本地进程够用；HTTP/SSE 会引入远端鉴权与网络面，且要新依赖 |
| 依赖 | 零新增 | 上面这点用 `serde_json` + `std::process` 就够 |
| 协议面 | `initialize` / `notifications/initialized` / `tools/list` / `tools/call` | `resources` / `prompts` / `sampling` / roots 当前没有消费方，不做 |
| 配置 | `<data_dir>/mcp.json`，键 `mcpServers` | 与 Claude / Cursor 同形，可整段拷贝；文件不存在 = 不启用（默认零行为变化） |
| 工具名 | `mcp__<server>__<tool>`（非字母数字转 `_`，截 64） | provider 侧只接受 `[A-Za-z0-9_-]`，且要能反查 server |
| 策略动作 | 统一 `mcp.call` → **R2** | 宿主不知道外部工具到底干什么；不按 server 自报的 `readOnlyHint` 降级（那是把风险判给不可信输入） |
| 执行路径 | 仍是 `ToolRunner` → `Executor` | 策略 / 幂等 / 审计一个都不能少（铁律 1 的「唯一执行入口」） |
| 加载时机 | `Registry` 懒加载，首次需要工具时才连 | `pally task list` 这类命令不该替用户起子进程；坏 server 只警告不影响其余 |

## 后果

**成立**：外部工具能被模型看到并按 `mcp__` 名字调用；`pally mcp list` 能在不跑模型的情况下验证连通性与工具清单；单个 server 起不来不影响宿主启动。

**代价**：所有外部工具同 R2，只读的也要逐次审批——噪声换不漏判；请求串行（一个 server 同时只有一次调用）；单次请求 60s 超时后报错，不自动重试（未知结果不盲目重放，见 §8 口径）。

**安全闭环**：通过 `GuardedRunner`，Agent Loop 路径（`Runtime::run_task`）已打通 `Executor` 前置，模型发起的 MCP 工具调用自动停在 R2 审批闸门，任务转为 `waiting_approval`，待用户在终端（`pally approval grant`）或原生 UI 批准后由 `pending_exec` 接续执行。

**不做**：MCP server 的安装 / 生命周期管理界面、每工具细粒度风险、远端传输、`resources` 与 `prompts`。

## 变更记录

| 版本 | 日期 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1.0-draft | 2026-10-30 | 初稿：MCP 只做 stdio 客户端，统一 `mcp.call` R2，配置在 `mcp.json`，懒加载 | — |
| v0.1.1-draft | 2026-10-30 | 闭合 Agent Loop 路径：MCP 工具经 `GuardedRunner` 自动受 R2 审批闸门拦截与审计 | — |
