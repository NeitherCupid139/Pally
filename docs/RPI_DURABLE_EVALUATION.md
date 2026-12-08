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

> 本文是接入评估，不是架构决策，也不是需求变更。当前分支不改业务行为、不升依赖、不新增表。
> 任何把 harness 设为默认运行驱动的决定都必须新开 ADR，且不改写 `ADR-0006` 的原决策正文。

## 1. 结论

当前锁定的 `rpi-harness 0.7.1` 确实带 durable 运行层，但本仓仍应把自研 Run/Step 作为**业务副作用与人工对账的唯一权威**。本轮结论是：

- **已经用**：`Session` / `JsonlSessionStorage` / torn-tail repair，继续作为对话与执行的连续记录（`AGENT_RUNTIME.md` §9）。
- **试点可用**：`AgentHarness::create(allow_existing_session = true)` 的队列重建、commit-on-settle 产生的 transcript 修复、`steer` / `follow_up` 持久化队列；但只在 `apps/cli/internal/tasks/` 的显式开关试点里验证，不默认启用。
- **不可直接用**：`resume_pending()` 的自动续跑、`ToolReplay::Safe`、harness 的 `RetryPolicy` 默认值、以及把 harness 的 `tool_started` / unknown 结果当成业务完成或幂等证据。
- **不使用**：独立的 `rpi-durable` crate 与依赖升级；当前 0.7.1 依赖树没有它，也没有为了 checkpoint primitives 升版的必要。
- **边界仍成立**：工具经 `tools::Executor`，风险、审批、任务状态由 CLI 独断；`rpi-*` 类型只出现在 `loop/`，符合 `ADR-0006` 的移除判定。

把 harness 从「session 原语提供者」升级为「默认运行驱动」会改变执行层归属，必须先有 ADR。本文只给出可独立验证的试点范围，不做出该决定。

## 2. 两侧现状

### 2.1 `rpi-harness 0.7.1` 提供什么

锁定依赖的 `agent_harness.rs` 中，`AgentHarness::create` 在 `allow_existing_session = true` 时：

1. `rebuild_queues` 从 session record 恢复未消费的 steering / follow-up / next-run / context 队列；已有对应 entry 或已取消的记录不再恢复。
2. `finish_interrupted_operation` 把上一个未结 operation 记为 aborted，并修复其 transcript。
3. 可继续的中断运行会留下 `PendingResume`；`resume_pending()` 以 `MAX_RESUME_ATTEMPTS = 3` 为预算驱动一次**不携带新 prompt**的续跑，并在 transcript 写可见说明。

运行期的 durable 机制：

- `frame_progress` 在流式输出时逐帧写 session record；崩溃后 salvaged 为中断 partial，而不是整轮丢失。
- `settle` 在带 tool call 的 assistant 消息定稿时先提交消息，再写 `tool_started`，使工具调用与结果在 session 中有稳定配对。
- `tool_recovery` 对未落结果的调用：只有记录的 replay 策略和当前工具声明**同时**为 `Safe` 才重放；否则注入 unknown-outcome 结果。`ToolReplay` 默认是 `Never`。
- `send_message` / `steer` / `follow_up` 先写 `queue_enqueued` 记录，再进内存队列；消费通过保留 entry id 提交，避免「已接收但重启即丢」。

这些能力解决的是**会话连续性与 provider 请求合法性**，不是「外部副作用是否发生」的业务判定。

### 2.2 本仓自研 durable 解决什么

本仓的 `runs` / `run_steps` 与 `tools::Executor` 回答另一个问题：

- 步骤有 `prepared → dispatched → completed / failed / uncertain` 状态；`ActionType` 区分只读、可重试写与不可自动重试的外部写。
- 执行幂等键是 `{task_id}:{step_seq}:{params_hash}`；Run/Step 另有稳定逻辑键 `{run_id}:{logical_step_id}`；结果未知的不可重试工具落 `unknown:` 标记，下一次同参调用升级为人工确认。
- 重启时 `reconcile_interrupted_runs` 对 `dispatched` 步骤按幂等证据与动作类型分流：可自动重试的回到 `prepared`，其余转 `uncertain`，并把 Run 置 `waiting_user` 或 `failed`。
- `can_resume_run` 仍保守拒绝 uncertain 步骤、pending 审批、已完成的非幂等写；`run_inbox.required_action` 明确给出 `approval` / `reconcile` / `resume` / `review`。
- `waiting_approval` 跨进程保留；过期审批不可执行；`pally task resume` 只做状态转移，不自动重放副作用。

幂等与人工对账是产品安全边界，harness 没有对应的 Task/Approval 概念，不能替代。

## 3. 用 / 不用哪一部分

| 部分 | 结论 | 理由与约束 |
| --- | --- | --- |
| `Session` / `JsonlSessionStorage` | 继续用 | 已是崩溃恢复单位；无需换存储或升版本。 |
| `AgentHarness::create(allow_existing_session = true)` | 试点用 | 队列重建与未结 operation 修复都发生在这里；`false` 会拒绝已有 session。只能放在 `loop/`，对外暴露我方 facade。 |
| `steer` / `follow_up` durable queue | 首先迁 | 直接对应当前内存态 `pending_messages` 与 steering 发送；先写记录再入内存队列，能解决重启即丢。 |
| `next_run` / `context` 队列 | 不先迁 | 当前没有 worker，也不自动触发；迁它会模糊「显式恢复」边界。 |
| commit-on-settle | 仅作 transcript 修复 | 它让 provider 请求合法，但不代表业务步骤完成；harness 的 `tool_started` 只作为 session record，不进审计真源。 |
| `frame_progress` / `salvage_run_frames` | 试点观察 | 可避免长回复整轮丢失；不复制为 `task_events`，不据此判断工具是否执行。 |
| `ToolReplay::Safe` | 不用 | 与 CLI 的 `retryable` / `ActionType` / `unknown:` 语义不是一回事。试点所有工具保持 `Never`，外部写尤其不得重放。 |
| `resume_pending()` | 默认不用 | 它会在无人提问时驱动模型并可能调用工具。只有 CLI 在检查 `run_inbox`、task state、pending 审批与 uncertain 步骤后显式放行，且任务为 `interrupted` 时才可调用一次。 |
| `RetryPolicy` 默认值 | 不用 | 默认 `enabled=true, max_retries=10`，与本仓「无自动重试循环」冲突；试点显式关闭，保留 CLI 的 `max_steps` 与墙钟闸门。 |
| harness compaction / turn budget | 不先迁 | 当前有单级 history compaction 与 CLI 步数上限；`RPI_MAX_TURNS_PER_RUN` 与 harness compaction 先不接管。 |
| `agent_emitter` / `HarnessEventBus` | 试点用 | `RunStart` / `RunEnd` 由 bus 提供，逐事件流由 `agent_emitter` 接回现有 `LoopEvent` 翻译，避免重写 UI/审计口径。 |
| `rpi-durable` crate | 不用 | 0.7.1 依赖树没有它；checkpoint primitives 不足以要求整包升级。 |

## 4. 与 Run/Step 的共存规则

1. **权威分层**：`runs` / `run_steps` / `approvals` / `idempotency` 是业务事实；session record 只回答「恢复到哪一帧、哪条消息还在排队」。
2. **未知结果**：harness 注入的 unknown tool result 只让 provider 请求合法；Run/Step 仍按 `uncertain` + `required_action=reconcile` 等待人工。`tool_recovery` 不得写 `idempotent` 表，不得把步骤标成 `completed`。
3. **自动续跑顺序**：启动时先执行现有 `reconcile_interrupted_runs`；若存在 uncertain 步骤或 pending 审批，`resume_pending()` 永不调用。只有用户显式 `resume` 且 `can_resume_run` 通过，才允许在试点中消费一次 `PendingResume`。
4. **工具路径**：harness 的 `HarnessTool` 只包 `engine::build_tool(Arc::new(GuardedRunner))`；即使上游恢复路径直接调用 `AgentTool.execute`，也仍穿透 `Executor` 的策略、审批、幂等与审计。
5. **审批闸门**：`ToolOutcome.terminate` 必须继续让本轮结束；随后 queued follow-up 不得把已停在 `waiting_approval` 的任务推回运行。试点需人工验证这条边。
6. **隐私**：harness 的 `tool_started` record 保存完整 `effective_args`，而当前 `task_events.tool_started` 只存哈希。启用前必须把它视为 session 正文的一部分，评估留存与 `task clear-session` 行为，不得写入密钥或把它当审计公开。

## 5. 可先迁的内存态

| 当前内存态 | 是否先迁 | 迁移口径 |
| --- | --- | --- |
| `ChatHub.pending_messages` | 是 | 用户消息在接收时写 harness queue record；本轮结束后按 follow-up / next-run 语义提交，不再只存在 `HashMap`。 |
| `ChatHub.steer_senders` 中已接受的消息 | 是 | 由 `send_message` / `steer` 的 durable enqueue 取代；当前 `steer_send` 的 bool 返回改为按 harness 接受结果映射，失败仍回落排队。 |
| `Runtime.signals` / `turn_tokens` | 否 | 进程内取消令牌；重启后没有在途回合，重新创建即可。 |
| `chat_profiles` / `chat_offline` | 否 | 请求与配置派生；不是用户消息连续性。 |
| `chat_messages` feed | 否 | 已经是 SQLite 持久化结果，不是 agent 输入队列。 |
| `runs` / `run_steps` / `approvals` / `pending_exec` / `idempotency` | 否 | 业务、授权与人工对账真源，保持 SQLite。 |

`Sessions::read_transcript` 当前既读原生 user/assistant entry，也读 `pally.transcript` custom 条目；harness 会写原生 entry 和 tool record。试点必须让两侧 transcript 只保留一份权威，否则续跑会出现重复历史或丢失 toolCall / toolResult 镜像。

## 6. 最小试点

实施前先新开 ADR；试点本身必须是终端可验证、默认关闭、单任务范围的：

- 入口：`pally run --offline` 配一个显式 opt-in 开关与独立 `--data-dir`；chat、A2UI、server、native approval UI 都不接。
- 运行：只用 `run_task` 路径；`continue_task` 与 chat 主路径保持现状。模型 / provider / tools 仍由 `Runtime` 解析，tools 全部经 `GuardedRunner`。
- harness 配置：`allow_existing_session = true`；所有 `HarnessTool` 为 `ToolReplay::Never`；`RetryPolicy.enabled = false`；compaction 与 turn budget 关闭；steering / follow-up 使用 durable queue；`max_steps`、墙钟超时、取消令牌仍由 CLI 持有。
- 事件：`agent_emitter` 接回现有 `LoopEvent` 翻译；不新增契约字段、不改 `CONTRACT_VERSION`。
- 人工验证场景：
  1. 正常离线跑通一次，task state、task events 与 session 文本与现状口径一致。
  2. 运行中通过 `task.steer` 接受一条消息，杀进程后重启；session 中队列记录仍在，task 仍为 `interrupted`，不自动执行。
  3. 用户显式 `pally task resume` 后，恢复消息只消费一次；没有重复 prompt 或重复 assistant entry。
  4. 在不可重试写步骤中途崩溃；Run/Step 转 `uncertain`，`run_inbox.required_action = reconcile`，harness 不重放外部写。
  5. 停在 `waiting_approval` 时重启；审批仍待决定，harness 的 queue 不触发新一轮。
- 退出标准：无新增表、无依赖变更、无 API 变更；队列不丢不重；unknown 结果不冒充完成；所有 `rpi_*` 引用仍在 `loop/`；策略与审批无需改动。

## 7. 迁移风险

| 风险 | 表现 | 试点约束 |
| --- | --- | --- |
| 双重运行驱动 | 同时维护 `engine::run` / `run_continue` 与 harness run loop，事件、取消、步数口径漂移 | 一个开关只选一条路径；默认路径不动。 |
| 双重 transcript 权威 | `pally.transcript` custom 条目与 harness 原生 entry / tool record 重复或互补不全 | 试点前先确定 `read_transcript` 的唯一读法，并人工核对续跑历史。 |
| 双重恢复权威 | harness `PendingResume` 与 CLI `can_resume_run` 不一致，出现无人触发的工具调用 | CLI 先对账 Run/Step；显式 `resume` 前不调用 `resume_pending()`。 |
| replay 语义误配 | 上游 `Safe` 与 CLI `retryable` 不同，外部写被自动重放 | 全部工具 `Never`；任何放宽都要逐工具审查并仍走 `Executor`。 |
| 自动重试膨胀 | harness 默认重试 10 次，叠加 CLI 步数与墙钟 | 显式关闭 harness retry；只保留 CLI 上限。 |
| 审批终止边 | queued follow-up 在 `waiting_approval` 期间被注入，模型继续调工具 | 验证 `terminate` 后不消费 follow-up；批准仍由 CLI 执行。 |
| JSONL 结构变化 | 老 session 没有 operation / queue record；新记录含完整工具参数 | 先在副本数据目录试点；确认 `allow_existing_session = true` 加载旧文件不报错，并复核留存与清理。 |
| 可移除性回退 | harness 类型泄漏到 `runtime` / `session` / UI | 只通过 `engine` 暴露我方类型；`rpi_*` grep 只命中 `loop/`。 |

## 8. 不做什么

- 不改业务行为、不升依赖、不增加 `rpi-durable`。
- 不改 `CONTRACT_VERSION`、不动 UI 与 server。
- 不把 harness 的 unknown 结果写进幂等表，不让它替代人工对账。
- 不在本评估中改变 `ADR-0006`；若试点结论要默认启用 harness run loop，新开 ADR 后再改代码与 `AGENT_RUNTIME.md`。
