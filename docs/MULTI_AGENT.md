# MULTI_AGENT — 已下线

> 本文对应旧结构（Rust `apps/cli` / 中转 `apps/server` / NSH 壳），随 ADR-0048 下线。当前结构见 [`ARCHITECTURE.md`](ARCHITECTURE.md) 与 [`AGENT_RUNTIME.md`](AGENT_RUNTIME.md)。

# MULTI_AGENT — 多任务、助理间共享与多 Agent 编排

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-MULTI-AGENT |
| 状态 | 生效 |
| 负责 | 单机多任务 / 助理间共享 / 多 Agent DAG 的范围澄清、共享约束、Persona 定位、准入门槛与风险清单 |
| 上游 | `PRD.md` §0（决策 5/6）、§5.3–§5.4、§7.2、§8；`ARCHITECTURE.md` §6、§8（ARCH-Q5）；`ROADMAP.md` §3（P2）、§4（P3）；`adr/ADR-0005`、`adr/ADR-0009`、`adr/ADR-0034` |
| 下游 | `PROTOCOL.md`（数据面线路协议）、`PERMISSIONS.md`（授权与撤销语义）、`PUBLIC-COPY.md`（对外文案口径） |

> **数值纪律（全文适用）**：涉及成本、并发、延迟的数值一律以实测为限，未实测不得写成承诺（`PRD.md` §0 决策 7、§8）。

