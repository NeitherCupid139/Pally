# ADR-0033：主 Bot = 前台 Chat Agent + 后台 Agentic Agent

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0033 |
| 状态 | 生效 |
| 负责 | 双 Agent 组合的架构归属：前台 Chat Agent 的回合模型与触发、后台任务的「汇报」出口、Queue/Steering 两种消息模式、`chat_messages` 表与 `/v1/chat/*` 端点、`agent_steer` / `agent_cancel` 控制工具 |
| 不负责 | 任务状态机与审批（`AGENT_RUNTIME.md` §4 / `PERMISSIONS.md`）、会话 JSONL 格式、`rpi` 隔离边界（ADR-0006 / ADR-0032）、桌面桥的传输细节（`apps/desktop/src/bridge.rs` 注释） |
| 上游 | `PRD.md` §4.1–§4.2；`ARCHITECTURE.md` §1.1、§3.1；ADR-0002、ADR-0006、ADR-0022 |
| 下游 | `AGENT_RUNTIME.md` §5.6；`API_SPEC.md` §5；`DATA_MODEL.md` §3（v25）；`PERMISSIONS.md` §4；`shared/ui/COMPAT.md` C-113；`apps/cli/src/runtime/chat.rs`、`apps/cli/src/tools/chat_control.rs` |

## 背景

用户对主 Bot 的体感是「不跟手」：发消息后没有任何即时回应——回复要等任务结束写进 `tasks.result`，桌面壳 2s 轮询再拉一次详情才整段出现；任务忙时插话只能进内存队列（`pending_messages`），本轮结束前杳无音信；`steer_task` 只是给标题打 `[steer]` 标记，没有任何运行时行为。上游 `rpi_agent::Agent::steer()`（当前工具批次结束后注入）现成但零调用。

对标 Muse / Grok Bot / Dots 的「跟手」体验：发一条消息，先立刻有回应，后台继续做事；期间可以随时插话，句句有回响。这不是 Steering 一个开关能做到的——需要「立刻回应」与「持续执行」由两个职责分离的 Agent 承担。

## 决策

- **主 Bot 由两个 Agent 组合而成**（对用户仍是同一个助理、同一份 Soul 人格）：
  - **前台 Chat Agent**（`runtime/chat.rs`）：事件驱动的**短回合**，不常驻循环。触发三类：用户消息、后台汇报（含终态）、进度检查（Tick）。每回合读「最近对话 + Soul + 后台状态摘要（活跃任务 + 最近事件投影 + 排队消息）」跑一轮 `engine::run_continue`；assistant 消息落定即写 `chat_messages`（rpi 的 `MessageEnd` 先于工具执行，「先回复用户，再动工具」由此成立）。回复为 `[静默]` 或空不落库。对前台**永远 Steering**：新的用户消息取消该 bot 在途回合（含未完成的汇报回合），带全量历史重跑——被取消回合还没转达的汇报留在历史里，下一回合仍可用 `{{report}}` 展开。
  - **后台 Agentic Agent**：现有 `run_task` / `continue_task` 管线**原样复用**（归类、排队、审批闸门、DAG、幂等全不动）。它永远不能直接回复用户：dual 任务的系统提示词追加「你的回复是给前台对话助理的汇报」段；每轮 `set_result` 时把回复经通知通道发给前台（`ChatNotice::Round`），前台决定转达方式——**原文转发**（回复里写 `{{report}}`，运行时展开为最新一条未转达的汇报原文，卡片围栏不经模型重写）、用自己的话转述、或静默。Chat 模型失败时确定性回落为汇报原文直达。非成功终态（failed / timed_out / cancelled / rejected）同样先落一条 `event` 行再触发汇报回合。
- **消息双写、模式不同**：`POST /v1/chat/send` 把用户消息①落 `chat_messages`（user 行）、②双写后台（classify → 续跑 / 新建，忙则进 Queue）、③触发前台回合。后台侧维持 Queue 语义（`pending_messages`，本轮结束串行消费）；前台持有「把排队消息捞成 Steering」的权力：`agent_steer` 工具（任务级注册，包 `GuardedRunner` 过策略 / 幂等 / 审计，审计落在焦点任务上）把该任务排队中的消息经 `Runtime` 开出的 steering 通道注入 `Agent::steer()`——注入不成的消息**原样放回队列**，晋升只改时机、绝不丢消息；steering 泵收尾时关通道排空残留，agent 里没消费完的 steering 用 `continue_run` 消化完。
- **进度检查（Tick）**：派发后每任务挂一个观察器，30s 起指数退避 ×2、最多 4 次，任务仍在跑且 `task_events` 有新增才触发前台回合（由前台决定说进展还是静默）。`[chat].tick_secs = 0` 关闭。
- **前台模型档**：`[chat].model_profile` → 请求带来的助理钉扎 profile → 全局默认；显式档解析失败回落全局默认。想要「前台快、后台强」就在 config 里给前台指定轻量档。
- **前台控制工具两个**：`agent_steer` → `task.steer`（R1 自动放行留审计）、`agent_cancel` → `task.cancel`（R1，仅用户明确叫停时用；终态与停在审批闸门的任务不受理）。先回复、再动工具。
- **对话 feed 存储**：SQLite `chat_messages` 表（v25），`role ∈ user | assistant | event`；`seq` 单调递增作壳的拉取游标；`event` 行只进前台上下文不对外。端点：`POST /v1/chat/send`（响应带前台当场回复，等待上限 8s——壳 IPC 读超时 10s，桌面侧给 20s）、`GET /v1/chat/messages?after=`；`sync/latest` 响应追加 `chat_seq`，桥的探测游标改为 `event_id|chat_seq` 复合比对（对话消息不写 `task_events`，避免审计流被聊天打满，也让快照变化检测覆盖 feed）。
- **桌面壳接线**：`chatSend` 命令 + `chatMessages` 事件 + 快照第 14 键 `chat`；模块删掉「任务结果回填 / 失败 system 消息」两支（转达职责移交前台），排队条与审批卡联动保留（COMPAT C-113）。iOS 不动，继续走 `/v1/task/chat`（契约只增不改，`dispatch_chat` 与旧路径共用同一套归类 / 排队 / 审批）。

双 Agent 时序（唯一图源，其余文档只链接到这里）：

```
用户消息
  │ POST /v1/chat/send
  ├─① chat_messages(user)                    ← Chat Agent 的上下文（壳不渲染 user 行）
  ├─② classify → continue_task / run_task    ← 后台：忙则排队（Queue）；审批闸门照旧
  │     │ 每轮 set_result ──ChatNotice::Round──▶ event 行 + 前台回合
  │     │ 终态(失败类)  ──ChatNotice::Terminal─▶ event 行 + 前台回合
  │     └─ Tick 观察器（30s×2ⁿ，≤4 次）──────▶ 前台回合（可静默）
  └─③ 前台回合（User 触发）──▶ chat_messages(assistant) ──▶ 随响应立即返回
        ├─ agent_steer：排队消息 → Agent::steer()（当前工具批次后注入）
        └─ agent_cancel：信号中止 + 转 cancelled
```

## 备选与否决理由

- **任务结果原文直达、前台只管寒暄**：最省最快，但违背「后台 Agent 永不直接回复用户」的组合原则——前台无法在汇报前后补充上下文，插话的「句句有回响」也断在汇报处。否决。
- **汇报一律由前台重写**：人设最统一，但长回答二次生成更慢更贵，结构化围栏有被改坏的风险。改为「前台可选 `{{report}}` 原文转发」，把成本和风险都变成可选路径。
- **前台做成常驻 Agent 循环（长驻进程内会话）**：与现有「任务跑完即弃、无跨任务会话」的运行时事实冲突，且常驻循环里的阻塞等待会让「对前台永远 Steering」变成打断长生成的复杂活。改为事件驱动短回合：steering 语义退化为「取消在途回合、带全量历史重跑」，简单且无状态残留。
- **`{{report}}` 之外再给后台一个中途主动汇报工具**：Tick + 事件投影已覆盖「过程可见」，中途汇报留待有真实需求再加（见后果）。

## 后果

- 发消息先有即时回应（前台短回合，通常是单次模型调用）；插话必有回应且可即时改道后台执行。
- 每条用户消息的模型成本从 1 次变为「后台 + 前台」两次调用级别；后台闲聊轮次以 `[无需汇报]` 静默；Tick 至多 4 次。成本基线口径仍以 `usage_records` 实测为准，不在此承诺数值。
- 首条回复随 `chat/send` 响应即达；后续回复仍走 2s 轮询（流式 / SSE 不在本决策内）。
- 任务结果回填路径从桌面上移除后，非对话端点（iOS `/v1/task/chat`）创建的同前缀任务不再镜像进桌面会话。
- 前台控制工具是模型发起的任务控制面操作：R1 自动放行但逐条审计（落在目标任务的事件流里），策略映射缺失会落默认 R1 并停审批——新增同族工具必须同步 `tool_action`。
- faux 离线（`--offline`）下前台回复即 faux 文本，链路可离线冒烟；steering 晋升的真实链路（模型主动调 `agent_steer`）需真模型人工验收。
