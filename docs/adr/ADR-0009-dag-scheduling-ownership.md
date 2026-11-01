# ADR-0009：多 Agent DAG 的调度归属——Scheduler 拥有「何时可跑」，Loop 拥有「跑什么」

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0009 |
| 版本 | v0.1.0-draft |
| 状态 | 草案（已采纳） |
| 日期 | 2026-11-02 |
| 关联 | `ARCHITECTURE.md` ARCH-Q5；`ROADMAP.md` P3.2；`MULTI_AGENT.md` §6.3；ADR-0002（`apps/cli` 是唯一业务层） |

## 背景

P3.2「多 Bot DAG 协同」的数据层已落地（`task_deps` 表 + 环检测 + `deps_satisfied`），但**执行调度**无处安放。`ARCHITECTURE.md` ARCH-Q5 把这个问题挂在「Scheduler vs Loop」上：

- **Task Scheduler**（`apps/cli/src/runtime/`）：排队、定时、并发上限——已声明的职责是「不做审批」。
- **Agent Loop**（`apps/cli/src/loop/`，`rpi-agent`）：规划、调模型、调度工具——已声明的职责是「不推进业务状态机、不判定风险」。

若不先定归属，P3.2 的实现会在两个候选落点之间摇摆：

| 落点 | 主张 | 风险 |
| --- | --- | --- |
| 放进 Loop | DAG 依赖关系本质是「这一轮该做什么」，Loop 已经在决定动作序列 | Loop 边界是「模型适配层」，塞进业务调度会污染 ADR-0006 的隔离承诺；环检测、失败传播、重试都变成模型可影响的路径 |
| 放进 Scheduler | 依赖满足是**准入条件**（gate），与已有的 `waiting_approval` 闸门同类；Scheduler 已经在管排队与并发 | 若 Scheduler 顺带「决定做什么」，就变成第二个决策中心 |

同时有三个不能破的约束（`MULTI_AGENT.md` §6.3 + 铁律 1/4）：

1. **审批闸门不可被编排跳过**——DAG 依赖满足不等于授权通过，R2/R3 仍须停 `waiting_approval`。
2. **风险等级与任务状态由 `apps/cli` 决定，不由模型决定**。
3. **`rpi-*` 的 API 只允许出现在 `apps/cli/src/loop/`**（ADR-0006）——DAG 调度若需要读依赖关系，不得让 `loop/` 直接碰 `store::task_deps`。

## 决策

### 归属：Scheduler 拥有 DAG 准入，Loop 只在准入通过后被调用

分三层，**方向单向**：

```
DAG 依赖关系 (store::task_deps)
      │  deps_satisfied(child) == true
      ▼
Scheduler 准入闸门 (runtime::scheduler)      ← 唯一「何时可跑」的判定处
      │  准入通过 → 建/唤醒任务
      ▼
Agent Loop (loop::engine)                    ← 只决定「跑什么」，不读 task_deps
```

具体规定：

1. **Scheduler 是唯一的依赖判定处**。`deps_satisfied` 的调用只在 `apps/cli/src/runtime/` 内；`loop/` 模块**不得**引用 `task_deps`、不得查询父任务状态。
2. **准入 = 依赖满足 ∧ 自身授权通过**。依赖满足只解除「排队等待父任务」这一阻塞，**不解除**审批闸门：R2/R3 子任务照样走 `waiting_approval` → 宿主审批 → 执行，与单任务完全同路径。
3. **失败传播语义由 Scheduler 定义，不由模型定义**（Scheduler 侧确定性规则）：

   | 父任务终态 | 子任务行为 |
   | --- | --- |
   | `succeeded` | 依赖满足，可准入 |
   | `cancelled` / `abandoned` | 子任务转 `cancelled`，**不**自动执行（未完成的上游不构成下游依据） |
   | `failed` | 子任务转 `failed`（原因：`upstream_failed`），**不**自动重试 |
   | `timed_out` | 同 `failed`（原因：`upstream_timed_out`） |
   | `interrupted`（崩溃遗留） | **不**传播——中断不等于失败，子任务保持等待，等人工恢复 |

   「失败不自动重试、不自动降级」是刻意选择：重试策略属于业务决策（成本 + 副作用），由用户显式发起，不由编排系统替用户决定（铁律 4）。
4. **不新增第二个 Agent Loop 实例**。DAG 展开的是**多个独立任务**，每个任务各自跑自己已有的 Loop；编排不产生「群聊式」的多 Agent 会话。
5. **环检测在写入侧，不在调度侧**（已实现于 `store::add_task_dep`）：调度器只消费已无环的图，不做图修复。
6. **并发上限对 DAG 生效**：准入通过的任务进入既有并发闸门排队，不因「有上游」而插队（Scheduler 职责之一）。

### 明确不采纳

| 备选 | 不采纳理由 |
| --- | --- |
| 把 DAG 调度放进 Agent Loop | 违反 ADR-0006 的隔离承诺；依赖关系会进入模型可见路径，违背「状态由 CLI 决定」 |
| 让模型决定「下一个该跑哪个子任务」 | 编排是确定性依赖闭包，不是模型判断题；会让 DAG 不可复现、不可审计 |
| 父任务失败时自动重试子任务 | 重试含成本与副作用，属业务决策；自动重试会绕过用户的显式授权 |
| 单独的 `scheduler` 进程/线程（与 runtime 并列） | 状态机只有一处（铁律 1）；多一份调度状态就要多一份一致性证明 |
| 编排跳过审批闸门以「批量完成」 | 违反 `MULTI_AGENT.md` §6.3；批量不降低风险等级 |

## 后果

- **正面**：P3.2 调度有唯一落点（`apps/cli/src/runtime/`），实现路径确定；`loop/` 边界不被污染，ADR-0006 的「移除 `rpi-*` 后 Agent Loop 与 Policy Engine 无需改动」承诺继续成立；失败传播是确定性规则（可审计、可复现）；DAG 与单任务共用同一条审批路径，不产生第二套安全模型。
- **负面**：跨任务的「联合推理」（例如父任务产出作为子任务上下文）需显式建模，本次不做——P3.2 的 DAG 只表达**准入依赖**，不表达数据流；父子任务之间要传数据，走显式的字段参数，不靠隐式上下文。
- **约束**：本 ADR 是 ARCH-Q5 的结论；变更须走新 ADR 并标注取代关系。`docs/adr/README.md` 的「待补 ADR」表中 ADR-0009 一行据此移除。

## 变更记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| v0.1.0-draft | 2026-11-02 | 初稿：定 ARCH-Q5——DAG 准入归 Scheduler（`runtime/`），Loop 只在准入后被调用、不读依赖；失败传播为确定性规则（失败/超时→子任务 failed，不自动重试；取消→取消；中断不传播）；审批闸门不因编排而跳过 |
