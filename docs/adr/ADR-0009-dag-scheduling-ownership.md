# ADR-0009：Scheduler 判定 DAG 何时可运行，Loop 决定如何执行

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0009 |
| 状态 | 已采纳 |
| 负责 | DAG 依赖的准入判定、失败传播和调度职责归属 |
| 不负责 | Agent 的任务内容、模型规划、审批判定和任务依赖图的业务含义 |
| 上游 | `ARCHITECTURE.md` ARCH-Q5；`MULTI_AGENT.md` §6 |
| 下游 | `apps/cli/src/runtime/`、`store::task_deps`；ADR-0002、ADR-0006 |

## 背景

DAG 存储回答“谁依赖谁”，却不决定“子任务何时可以开始”。Scheduler 已负责排队与任务触发；Agent Loop 负责调用模型与工具，但不应直接查询业务依赖或改变任务状态。必须指定唯一的准入判断位置，并确保依赖完成不能绕过审批。

## 决策

DAG 准入归 `apps/cli/src/runtime/` 的 Scheduler。Loop 只在准入后运行，既不读取 `task_deps`，也不查询父任务状态：

```text
store::task_deps → Scheduler 检查依赖 → 通过后调用 Agent Loop
```

### 准入与传播

- Scheduler 是唯一调用 `deps_satisfied` 的位置。依赖满足只解除“等待父任务”的阻塞，不代表任务已经获得授权；R2/R3 任务仍须经过 `waiting_approval` 和原有审批流程。未准入的任务不得先转为 `running`。
- 依赖图的环在写入时拒绝，包括自依赖、跨层环和下游环；Scheduler 只消费合法图，不负责修复。
- 父任务终态按下表确定性处理。传播只发生一次，不覆盖子任务已到达的终态，并写入 `dependency_propagated` 事件：

| 父任务状态 | 子任务行为 |
| --- | --- |
| `succeeded` | 依赖满足，可进入准入判断 |
| `rejected` | 视为依赖完成，子任务可进入准入判断 |
| `cancelled` | 子任务转为 `cancelled`，原因为 `upstream_cancelled` |
| `failed` | 子任务转为 `failed`，原因为 `upstream_failed` |
| `timed_out` | 子任务转为 `failed`，原因为 `upstream_timed_out` |
| `interrupted` | 不传播；子任务继续等待人工恢复 |

失败不自动重试，也不自动降级。重试可能带来额外成本和副作用，须由用户决定。DAG 表达准入关系，不隐式传递父任务上下文或结果；数据流必须通过显式参数建模。

不新增 Agent Loop 实例、专用队列或调度线程。`Scheduler::tick()` 是幂等判定轮次，`is_admissible()` 是可复用的纯判定；通过准入的任务不因有依赖关系而插队。

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| 在 Agent Loop 里调度 DAG | 让业务依赖进入模型适配层，破坏 ADR-0006 的隔离边界 |
| 由模型挑选下一个子任务 | 依赖闭包应确定、可复现、可审计，不是模型判断题 |
| 父任务失败后自动重试 | 重试含成本与副作用，不应绕过用户授权 |
| 单独建立 Scheduler 进程或线程 | 增加第二份业务状态与一致性负担，没有独立收益 |
| DAG 准入时跳过审批 | 依赖满足不等于授权通过，会破坏单任务安全闸门 |

## 后果

- DAG 判定与失败传播集中在 Scheduler，Loop 与任务状态机继续保持清晰分工。
- DAG 不自动形成跨任务联合推理；需要父子任务共享数据时，必须显式定义数据传递方式。
- DAG 任务与普通任务共用同一审批路径，编排不能降低风险等级或绕过授权。
