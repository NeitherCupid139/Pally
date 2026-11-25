# ADR-0012：MCP 外部工具经统一执行与授权管线接入

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0012 |
| 状态 | 已采纳 |
| 负责 | Pally 作为 MCP client 的传输方式、可消费能力、风险映射与执行边界 |
| 不负责 | MCP server 的安装与生命周期管理、工具自报风险的可信度、`PERMISSIONS.md` §4 的风险分级表本身 |
| 上游 | `AGENT_RUNTIME.md` §7、§7.6；`PERMISSIONS.md` §4；`ARCHITECTURE.md` §3.2 |
| 下游 | `AGENT_RUNTIME.md` §7.6；`API_SPEC.md` §4；Tool Registry 与 ToolExecutor |

## 背景

逐个开发外部服务连接器需要同步改动 Rust 代码、策略映射和 API 契约，也限制用户接入现成工具。MCP 提供了通用的外部工具协议，但 MCP server 是不受 Pally 控制的程序；因此连接方式必须避免绕过策略、审批、幂等与审计。

MCP server 由用户配置并作为独立进程或远端服务连接。它不是嵌入 Pally 的业务 UI JavaScript 环境，不改变“NSH QuickJS 是唯一业务 UI JS 环境”的边界。

## 决策

### 角色：只做 client

Pally 只实现 **MCP client**，不发布 MCP server。Pally 的需求是调用用户已有的工具，而不是对外提供工具面。

### 传输

支持两种传输：

- **stdio**：本地进程，双向通道。
- **Streamable HTTP**：POST JSON-RPC，接受 JSON 或 SSE 响应，并在后续请求中携带初始化返回的会话标识。

远端鉴权头由用户配置，设置界面只回显键名，不回显凭据值。复用已有 HTTP 依赖，不引入新的网络栈。

### 可消费能力

除初始化与工具能力外，消费资源与提示词能力：

- `tools/list`、`tools/call`
- `resources/list`、`resources/read`
- `prompts/list`、`prompts/get`

这些能力统一以 `mcp__<server>__<capability>` 命名进入 Tool Registry，与工具调用一样经 `GuardedRunner` 与 `Executor`，保留策略、幂等和审计。Server 未实现对应方法时返回真实 JSON-RPC 错误，不伪装成成功，也不静默当作能力缺失。

### 不支持 sampling

不实现 `sampling`。它允许 MCP server 反向要求客户端发起模型调用，会令外部 server 间接越过 Pally 的审批与策略。双向通道收到该请求时明确返回方法不存在；单向 HTTP 请求路径不提供反向调用通道。

### 风险与执行

- 所有 MCP 动作统一映射到 `mcp.call`，风险固定为 **R2**。不因 server 声明只读或提供其他提示而降低等级；Pally 无法可信地判断外部工具的真实副作用。
- 必须沿 `ToolRunner` → `GuardedRunner` → `Executor` 执行，使策略、幂等、审批与审计保持统一。禁止为 MCP 建立直通执行路径。
- 工具声明为不可幂等的外部动作时，一律停在审批闸门，不依赖工具自述分流。

### 加载与故障

- Server 按需懒加载；普通 CLI 操作不因列出任务等动作启动全部外部 server。
- 配置缺失或解析失败时不启用 MCP，不改变其他功能的默认行为。
- 单个 server 故障只告警，不阻止 Pally 启动，也不影响其他 server。
- 配置变更需重启服务生效，界面应明确提示这一点。

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| Pally 同时承担 server 与 client | 扩大产品责任与安全面；Pally 的需求是调用用户工具 |
| 只允许 stdio | 无法兑现远端 URL 配置，也限制用户接入远端 MCP 服务 |
| 只暴露 tools | 资源与提示词是 MCP 的明确能力，忽略会形成“配置了却不可用” |
| 按 server 自报的只读标记降低风险 | 无法验证外部程序是否遵守声明，会把授权判断交给不可信输入 |
| 支持 sampling | 外部 server 可借此请求模型调用，扩大反向调用与授权边界 |
| MCP 绕过 Executor 直接执行 | 失去统一策略、幂等和审计保护 |
| 启动时连接所有 server | 增加普通命令延迟，并让单个坏配置影响整体启动 |

## 后果

- 外部工具与资源可以被 Agent 发现和调用，但每次仍受 R2 与统一执行管线约束。
- 远端 URL 与鉴权头成为真实有效配置；用户需自行管理远端服务与凭据。
- 外部 server 不可用时，相关工具可能失败；该错误必须如实返回，不得伪装成功或盲目重试。
- 协议与权限事实以 `API_SPEC.md` §4 与 `PERMISSIONS.md` §4 为准，本文只约束角色、风险与执行边界。
