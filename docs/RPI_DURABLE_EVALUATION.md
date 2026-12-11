# RPI_DURABLE_EVALUATION — 已下线

> 本文对应旧结构（Rust `apps/cli` / 中转 `apps/server` / NSH 壳），随 ADR-0048 下线。当前结构见 [`ARCHITECTURE.md`](ARCHITECTURE.md) 与 [`AGENT_RUNTIME.md`](AGENT_RUNTIME.md)。

# RPI_DURABLE_EVALUATION — `rpi-harness` durable 接入评估

> **历史文档（2026-11-18）**：本评估针对 `rpi-harness`，该运行时已被 [ADR-0046](adr/ADR-0046-octet-as-only-agent-runtime.md) 整体替换为 `octet`。文中关于 durable 队列 / 恢复的结论仅作历史参考，不再约束实现。

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-RPI-DURABLE-EVAL |
| 状态 | 评估：不接入默认运行路径；实施前需新开 ADR |
| 负责 | `rpi-harness 0.7.1` 的 durable 能力与本仓 Run/Step、排队、审批语义的边界判定 |
| 不负责 | 任务状态机、策略与审批语义（`PRD.md`、`PERMISSIONS.md`）；端点契约（`API_SPEC.md`）；表结构（`DATA_MODEL.md`）；依赖升级 |
| 上游 | `AGENT_RUNTIME.md` §5、§9；`ADR-0006`；`ARCHITECTURE.md` §1.1、§3.1 |
| 下游 | 后续接入 ADR 与试点实现；`AGENT_RUNTIME.md` 的实现事实更新 |

> 本文是
