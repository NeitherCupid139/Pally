# ADR-0031：MCP 双传输与能力消费

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0031 |
| 状态 | 生效（取代 ADR-0012 的传输与协议面结论） |
| 负责 | MCP 客户端的传输形态、协议面与安全边界 |
| 不负责 | 工具风险分级（`PERMISSIONS.md` §4）、MCP server 的安装与生命周期 |
| 上游 | `AGENT_RUNTIME.md` §7.6、`ARCHITECTURE.md` §3.2 |
| 下游 | `apps/cli/src/mcp/`、`API_SPEC.md` §4、`apps/cli/README.md` |

## 背景

ADR-0012 把 MCP 客户端限定为本地 stdio 与 `tools/list` / `tools/call` 两个方法，理由是避免远端鉴权网络面、协议面越小越好。当前 `mcp.json` 允许写入远端 server（`url` + `headers`），设置页也能增删改，但只保存 `url` 配置而不连接、只暴露工具而不消费 `resources` / `prompts`：入口接上了，行为没有。

## 决策

- 传输：stdio 与 Streamable HTTP 二选一。HTTP 走 POST JSON-RPC，响应支持 JSON 与 SSE，`initialize` 下发的 `Mcp-Session-Id` 后续请求原样带回；复用已有 `reqwest`，不新增依赖。
- 协议面：在 `initialize` / `notifications/initialized` / `tools/list` / `tools/call` 之外，消费 `resources/list` / `resources/read` / `prompts/list` / `prompts/get`。四个能力以 `mcp__<server>__<cap>` 工具名进 Tool Registry，与 `tools/call` 同路经 `GuardedRunner` → `Executor`（策略 / 幂等 / 审计）；server 未实现对应方法时返回真实 JSON-RPC 错误，不假装支持。
- `sampling` 不做：它是 server→client 的反向调用，会让外部 server 借本客户端发起模型调用，越过审批与策略。stdio 双向通道收到这类请求明确回 `-32601 Method not found`，HTTP 单向传输没有这条通道。
- 风险口径不变：所有 MCP 工具仍统一 R2，不按 server 自报信息降级；懒加载与坏 server 只警告不影响启动的语义不变。

## 后果

- `mcp.json` 的 `url` 配置变成真实连接；远端 server 的鉴权头由用户自己填写，CLI 不托管凭据，设置页仍只回键名不回值。
- 能力工具会进工具清单，模型可能调用它们；server 返回错误时如实回包，不改变任务状态机。
- ADR-0012 的「仅 stdio」「不做 resources / prompts」两条结论失效，其余（只做 client、R2、唯一执行入口、懒加载）继续生效。
