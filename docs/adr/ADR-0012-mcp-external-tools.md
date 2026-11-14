# ADR-0012：MCP 外部工具必须经过 Pally 的统一执行与授权管线

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0012 |
| 状态 | 部分取代：传输与 resources/prompts 能力由 ADR-0031 更新；客户端角色与安全约束仍有效 |
| 负责 | Pally 作为 MCP client 接入外部工具时的信任、风险和执行边界 |
| 不负责 | MCP server 的安装管理、工具自报风险可信度与协议传输细节（见 ADR-0031） |
| 上游 | `AGENT_RUNTIME.md` §7、§7.6；`PERMISSIONS.md` §4；`ARCHITECTURE.md` §3.2 |
| 下游 | `apps/cli/src/mcp/`、`Tool Registry` 与 `ToolExecutor`；ADR-0031 |

## 背景

逐个开发外部服务连接器需要同步改动 Rust 代码、策略映射和 API 契约，也限制用户接入现成工具。MCP 提供了通用的外部工具协议，但 MCP server 是不受 Pally 控制的程序；因此连接方式必须避免绕过策略、审批、幂等与审计。

MCP server 由用户配置并作为独立进程或远端服务连接。它不是嵌入 Pally 的业务 UI JavaScript 环境，不改变“NSH QuickJS 是唯一业务 UI JS 环境”的边界。

## 决策

- Pally 只实现 **MCP client**，不发布 MCP server。传输方式及可消费的协议能力遵循 ADR-0031；该 ADR 取代了本文早先“仅 stdio”及“不消费 resources/prompts”的限制。
- 所有 MCP 工具统一映射到 `mcp.call`，风险固定为 **R2**。不能因 server 声明只读或提供其他风险提示而降低等级；Pally 无法可信地判断外部工具的真实副作用。
- 工具必须沿 `ToolRunner` → `GuardedRunner` → `Executor` 执行，使策略、幂等、审批与审计保持统一。禁止为 MCP 建立直通执行路径。
- MCP server 按需懒加载；普通 CLI 操作不应为了列任务等动作启动全部外部 server。单个 server 故障只告警，不应阻止 Pally 启动。
- 配置放在 `<data_dir>/mcp.json`，以 `mcpServers` 描述连接。配置缺失或解析失败时不启用 MCP，不改变其他功能的默认行为。MCP 工具名采用 `mcp__<server>__<tool>`，原始工具名保留用于调用协议。

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| Pally 同时承担 server 与 client | 扩大产品责任与安全面；Pally 的需求是调用用户工具 |
| 按 server 自报的只读标记降低风险 | 无法验证外部程序是否遵守声明，会把授权判断交给不可信输入 |
| MCP 绕过 Executor 直接执行 | 失去 Pally 统一策略、幂等和审计保护 |
| 启动时连接所有 MCP server | 增加普通命令延迟，并让单个坏配置影响整体启动 |

## 后果

- 外部工具可以被 Agent 发现和调用，但每次仍受到 R2 审批与统一执行管线约束。
- 外部 server 不可用时，相关工具可能失败；该错误必须如实返回，不得伪装成功或盲目重试。
- 传输、`resources`、`prompts` 与 `sampling` 的当前支持情况以 ADR-0031 为准；本文继续约束角色、风险与执行边界。
