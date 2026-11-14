# ADR-0031：MCP 支持双传输并消费 resources 与 prompts

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0031 |
| 状态 | 已采纳；取代 ADR-0012 对 MCP 传输及协议能力的旧限制 |
| 负责 | MCP client 的传输方式、可消费能力和反向调用边界 |
| 不负责 | 工具风险分级（`PERMISSIONS.md` §4）及 MCP server 的安装与生命周期 |
| 上游 | `AGENT_RUNTIME.md` §7.6；ADR-0012 |
| 下游 | `apps/cli/src/mcp/`；`API_SPEC.md` §4 |

## 背景

MCP 配置已能描述本地 stdio server 和远端 URL，但早期实现只实际连接 stdio，并且只暴露工具调用。仅存储远端配置而不连接、或忽略 `resources` 与 `prompts`，会让用户界面看似支持但功能不可用。

## 决策

### 支持的传输

MCP client 支持 stdio 与 Streamable HTTP 两种传输。HTTP 使用 POST JSON-RPC，接受 JSON 或 SSE 响应，并在后续请求中携带初始化返回的 `Mcp-Session-Id`。实现复用已有 HTTP 依赖，不增加新的网络栈。远端鉴权头由用户配置，设置界面只回显键名，不回显凭据值。

### 支持的协议能力

除 `initialize`、`notifications/initialized`、`tools/list` 和 `tools/call` 外，消费以下能力：

- `resources/list` 与 `resources/read`
- `prompts/list` 与 `prompts/get`

这些能力以 `mcp__<server>__<capability>` 命名的工具进入 Tool Registry，与 MCP 工具调用一样经 `GuardedRunner` 和 `Executor`，保留策略、幂等和审计。Server 未实现对应方法时返回真实 JSON-RPC 错误，不伪装成成功。

### 不支持 sampling

不实现 `sampling`。它允许 MCP server 反向要求客户端发起模型调用，会令外部 server 间接越过 Pally 的审批与策略。stdio 双向通道收到 sampling 请求时明确返回 `-32601 Method not found`；Streamable HTTP 单向请求路径不提供该反向调用通道。

### 安全与加载

所有 MCP 工具仍统一映射到 `mcp.call` 并固定为 R2，不按 server 自报的属性降低风险。懒加载规则不变；单个 server 故障只告警，不阻止 CLI 启动。

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| 继续只允许 stdio | 无法兑现已存在的远端 URL 配置，也限制用户接入远端 MCP 服务 |
| 只暴露 tools | resources 和 prompts 已是 MCP 的明确能力，忽略会形成配置与实际行为不一致 |
| 支持 sampling | 外部 server 可借此请求模型调用，扩大反向调用和授权边界 |
| 让 resources/prompts 绕过 Executor | 会使外部输入逃离统一的策略、幂等与审计控制 |

## 后果

- `mcp.json` 中的远端 URL 与鉴权头成为真实有效配置；用户需自行管理远端服务与凭据。
- Agent 可发现并调用资源/提示词能力；协议错误需原样表达，不能静默当作能力缺失或成功。
- ADR-0012 的“仅 stdio”“不支持 resources/prompts”不再生效；client-only、R2、统一执行和懒加载原则继续有效。
