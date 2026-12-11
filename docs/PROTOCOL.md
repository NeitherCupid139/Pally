# PROTOCOL — 已下线

> 本文对应旧结构（Rust `apps/cli` / 中转 `apps/server` / NSH 壳），随 ADR-0048 下线。当前结构见 [`ARCHITECTURE.md`](ARCHITECTURE.md) 与 [`AGENT_RUNTIME.md`](AGENT_RUNTIME.md)。

# PROTOCOL — 数据面线路协议

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-PROTOCOL |
| 状态 | 生效 |
| 负责 | Relay 数据面的线级协议：拓扑与寻址、鉴权、帧格式、close 语义、限额、HTTP 层错误码 |
| 不负责 | 控制面语义与设备生命周期（`ARCHITECTURE.md` §5、`PRD.md` §6.1）；本地 IPC 契约（`API_SPEC.md`）；E2E 密钥派生的实现细节（`apps/cli/src/e2e.rs`） |
| 上游 | `PRD.md` §6.2；ADR-0004、ADR-0013 |
| 下游 | `apps/server`（Relay 侧）、`apps/cli/src/relay_agent.rs`（agent 侧）、`apps/desktop` / `apps/mobile`（经 Relay 回退的客户端） |

> 本文写「线上是什么」。权威实现是 `apps/server/src/tunnel.ts`（Relay 侧）与 `apps/cli/src/relay_agent.rs`（CLI agent 侧）；帧语义改动必须同步两侧与本文。

## 拓扑

```
CLI agent（桌面）──WSS GET /agent?device=<device_id
