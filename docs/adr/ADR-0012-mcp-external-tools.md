# ADR-0012：以 MCP 作外部工具接入协议（仅 stdio 客户端，风险按 R2 兜底）

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0012 |
| 状态 | 被 ADR-0031 取代（传输与协议面结论） |
| 关联 | `AGENT_RUNTIME.md` §7（Tool Registry）、§7.6（外部工具：MCP）；`PERMISSIONS.md` §4（R2 语义）；`ARCHITECTURE.md` §3.2；`TECH_STACK.md` §1 |

## 背景

**要解决什么**：内建工具只有两类来源——`rpi-tools` 的内建工具，和硬编码连接器（`tools/mail.rs` 的 Apple Mail）。接一个新的外部集成得同时改 Rust 代码、`policy::BASE_RULES`、契约路由三处；用户没法自己接。

**为什么是 MCP**：它已是外部工具接入的事实标准（Claude Desktop / Cursor / VS Code 都有 server 生态），用户可以把现成的 server 直接接进来，宿主不必逐个写连接器。

**与铁律的冲突点**：`AGENTS.md` 铁律 7 禁止「第二个 JavaScript 运行时」，而 MCP server 生态里大量是 `npx` 起的 Node 进程。判定口径：该条约束的是**业务 UI 内嵌的 JS 环境**（NSH（[nsh.dev](https://nsh.dev/)）的 QuickJS 是唯一一个；宿主为产物预览嵌入的原生 WKWebView 承载的是文档内容，不是业务运行时，见 ADR-0018）。MCP server 是用户自己安装、宿主只按配置 spawn 的**独立进程**，宿主不打包、不内置、不发布任何 server，因此不构成第二个内嵌运行时。

## 决策

**只做客户端，只做 stdio，风险由策略兜底。**

> 本 ADR 的「仅 stdio」「不做 `resources` / `prompts`」两条结论已被 [ADR-0031](ADR-0031-mcp-dual-transport-capabilities.md) 取代；只做 client、R2、唯一执行入口、懒加载等结论继续生效。

| 决策项 | 选择 | 理由 |
| --- | --- | --- |
| 角色 | 只做 client | 宿主是被调用方；发布 server 会把「谁负责它的风险」搅乱 |
| 传输 | 仅 stdio + 换行分隔 JSON-RPC（协议版本 `2024-11-05`） | 本地进程够用；HTTP/SSE 会引入远端鉴权与网络面，且要新依赖 |
| 依赖 | 零新增 | 上面这点用 `serde_json` + `std::process` 就够 |
| 协议面 | `initialize` / `notifications/initialized` / `tools/list` / `tools/call` | `resources` / `prompts` / `sampling` / roots 当前没有消费方，不做 |
| 配置 | `<data_dir>/mcp.json`，键 `mcpServers` | 与 Claude / Cursor 同形，可整段拷贝；文件不存在或解析失败 = 不启用（默认零行为变化） |
| 工具名 | `mcp__<server>__<tool>`（非 `[A-Za-z0-9]` 字符转 `_`；原始名保留在 `wire` 里供 `tools/call`） | provider 侧只接受 `[A-Za-z0-9_-]`，且要能反查 server。当前 `qualified()` 只做字符替换、不做长度截断 |
| 策略动作 | 统一 `mcp.call` → **R2** | 宿主不知道外部工具到底干什么；不按 server 自报的 `readOnlyHint` 降级（那是把风险判给不可信输入） |
| 执行路径 | 仍是 `ToolRunner` → `GuardedRunner` → `Executor` | 策略 / 幂等 / 审计一个都不能少（`AGENT_RUNTIME.md` §7.2 的唯一执行入口） |
| 加载时机 | `Registry` 懒加载（`set_extern_source`），首次需要工具时才连 | `pally task list` 这类命令不该替用户起子进程；坏 server 只警告不影响其余 |

## 备选与否决理由

| 备选 | 不采纳理由 |
| --- | --- |
| 同时做 MCP client 与 server | 发布 server 会把「谁负责它的风险」搅乱；宿主是被调用方 |
| 支持 HTTP/SSE 传输 | 引入远端鉴权与网络面，且要新依赖；本地进程够用 |
| 实现 `resources` / `prompts` / `sampling` / roots | 当前没有消费方；协议面越小越好维护 |
| 按 server 自报的 `readOnlyHint` 降级风险 | 把风险判定交给不可信输入；宿主无法验证外部工具的实际行为 |
| 启动时预连全部 server | 普通 CLI 命令会被子进程拖慢；坏 server 会影响启动 |
| 为 MCP 工具开一条绕过 `Executor` 的直通路径 | 违反唯一执行入口（`AGENT_RUNTIME.md` §7.2）：策略 / 幂等 / 审计一个都不能少 |

## 后果

**成立**：外部工具能被模型看到并按 `mcp__` 名字调用；`pally mcp list` 能在不跑模型的情况下验证连通性与工具清单；单个 server 起不来不影响宿主启动。

**代价**：所有外部工具同 R2，只读的也要逐次审批——噪声换不漏判；请求串行（一个 server 同时只有一次调用）；单次请求 60s 超时后报错，不自动重试（未知结果不盲目重放，见 `AGENT_RUNTIME.md` §8 口径）。

**安全闭环**：MCP 工具经 `GuardedRunner` 进入 `Executor`，模型发起的 MCP 工具调用自动停在 R2 审批闸门，任务转为 `waiting_approval`，待用户在终端（`pally approval grant`）或原生 UI 批准后由 `pending_exec` 接续执行。

**不做**：MCP server 的安装 / 生命周期管理界面、每工具细粒度风险、远端传输、`resources` 与 `prompts`。
