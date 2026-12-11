# DATA_MODEL — 已下线

> 本文对应旧结构（Rust `apps/cli` / 中转 `apps/server` / NSH 壳），随 ADR-0048 下线。当前结构见 [`ARCHITECTURE.md`](ARCHITECTURE.md) 与 [`AGENT_RUNTIME.md`](AGENT_RUNTIME.md)。

# DATA_MODEL — 数据模型与本地存储

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-DATA-MODEL |
| 状态 | 生效 |
| 负责 | 核心实体与落地表的对应、本地 SQLite schema、事件模型、迁移规则、留存与导出/迁移 |
| 不负责 | 任务状态机的状态集合与转移（`PRD.md` §4.4、`ARCHITECTURE.md` §3.3）；权限与审批语义（`PRD.md` §5、[`PERMISSIONS.md`](PERMISSIONS.md)）；IPC 契约字段与端点（`ARCHITECTURE.md` §4、[`API_SPEC.md`](API_SPEC.md)）；DDL 文本（以 `apps/cli/src/store/mod.rs` 的 `MIGRATIONS` 为准） |
| 上游 | `PRD.md` §7（核心实体与事件字段）、§5（授权字段与风险等级）、§8（NFR 编号）；`ARCHITECTURE.md` §3.5（存储）、§1.1（`session/` 与 `store/` 边界）；`TECH_STACK.md` §1.4（`rusqlite` 与迁移） |
| 下游 | `PERMISSIONS.md`（授权与审批落库）、`API_SPEC.md`（接口形状）、`COST-MODEL.md`（用量口径）、`AGENT_RUNTIME.md`（读写语义） |

> **代码是唯一真源。** 本文记录**已经落地**的存储事实（以 `apps/cli/src/store/mod.rs`、`runtime/task.rs`、
> `device/mod.rs`、`approval/mod.rs`、`policy/mod.rs`、`session/mod.rs` 为准），
> 尚未建表的实体在 §2 明确标注为「无表」。
> 当本文与代码冲突时，**先以代码为准修正本文**，必要时再改代码。

