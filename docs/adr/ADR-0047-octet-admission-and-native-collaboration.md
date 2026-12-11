# ADR-0047：准入执行点随 octet 准入管线，能力走原生协作与内建 Kit

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0047 |
| 状态 | 已采纳（准入执行点与策略权威结论被 [ADR-0048](ADR-0048-mygo-native-acp-local-agents.md) 取代） |
| 负责 | 工具风险判定的**执行点**归属（放行语义随运行时）；octet 原生委派运行时的启用；Pally Kit（todo / goal / plan_mode / ask_user）的载体选型 |
| 不负责 | 策略判定的**规则内容**（BASE_RULES / R0–R3 / 边界 / 授权，仍由 `policy::Engine` 确定性给出）；任务状态机；审批弹窗的交互形态；UI 与宿主桥 |
| 上游 | `PRD.md` §4；ADR-0002、ADR-0046 |
| 下游 | `ARCHITECTURE.md`；`AGENT_RUNTIME.md`；`PERMISSIONS.md`；`TECH_STACK.md`；`ROADMAP.md` |

## 背景

ADR-0046 决策 2 写的是「工具的风险判定、准入与放行改由 `octet` 的 effect 策略承担；Pally 不再保留第二套策略权威」。落地时发现该决策与两个硬事实冲突，实现走了相反方向（`GuardedRunner → Executor` 仍是唯一权威，octet broker 配 `UnsafeHost` 橡皮章）：

1. octet 的 `EffectPolicy` 是**三档固定枚举**（`Controlled` / `ControlledBashApproval` / `UnsafeHost`），不是可编程策略面；`Controlled` 会硬禁 `Network` / `Delegation` / `Extension` 类 effect——Pally 的 MCP 外挂工具与 octet 原生委派都无法存活。broker 档位没有可调空间。
2. octet 给宿主的真正策略接缝是**准入管线钩子** `ToolCallHook::before_tool_call`：async、在 effect 准入之后 / 工具执行之前运行、可长时间等待、返回 Err 即走 octet 原生拒绝路径（副作用尚未发生）。

同时，ADR-0046 下线的旧插件能力（todo / goal / plan_mode / ask_user / delegate_task）经评估确认：octet 已原生提供**V2 委派运行时**（`enable_v2_delegation`：spawn_agent / wait_agent / list_agents / interrupt_agent / followup_task / send_message 六协作工具，子代理继承父工具面），其余四个属于「本地会话状态 + 问答」性质，适合作为运行时内建件（in-process `Tool`，CoreTools 同款注册边界），不需要子进程扩展宿主。

## 决策

1. **放行语义随运行时**：loop 路径的准入执行点迁入 octet 准入管线——每个 run 注册一个 `PolicyHook`（`loop/`，`ToolCallHook::before_tool_call`）。判定**内容**不变：仍由 `policy::Engine` 的确定性规则（BASE_RULES / R0–R3 / 动态上调 / fs 边界 / 授权 / 审批模式）给出；变的只是**在哪里执行与等待**。broker 保持 `UnsafeHost`（`Controlled` 无可调空间且会禁死 MCP 与委派），hook 是唯一放行权威，`GuardedRunner` 退役。
2. **审批改为 in-flight 等待**：hook 判定需要审批时创建审批请求并把任务转 `waiting_approval`，**在同一 run 内**等待人工决定（`ApprovalService::wait_decided`：Notify + 兜底复检）；批准后同 run 续跑，不再 terminate-and-resume。审批行跨进程持久（重启时该任务转 `interrupted`，审批行保留，重跑时同绑定未决请求复用）。拒绝 = deny + 任务 `rejected` + 唤醒运行信号中止 run。过期 = 标记过期 + 任务回 `running`，模型收到拒绝可改道。`/v1/ask/*` 之外的审批采集面（Kit 弹窗、`pally approval`、`approval.decide`）不变。
3. **启用 octet 原生委派**：每个任务 run 以 `enable_v2_delegation` 开启协作运行时（目录 `<data_dir>/delegation`，`[delegation] enabled` 可关）；子代理模型由 host resolver 解析为**父任务模型**（任务级模型钉扎天然覆盖）。六个协作工具的准入映射：spawn / followup / send / interrupt → `agent.delegate`（R2 逐次确认），wait / list → `agent.state`（R1 自动放行留审计）；子代理工具调用继承父 hook（审计记父任务）。`DelegationUpdated` 遥测按 revision 去重后落 `Note` 审计。
4. **Pally Kit 为运行时内建件**：todo / goal / plan_mode_start / plan_mode_complete / ask_user 实现为 `ToolRunner` 并经与内建工具完全相同的管线注册（hook 准入 + Executor 记账，动作映射 `agent.state`，R1 自动放行留审计）。状态落 SQLite `agent_todos` / `agent_goals`（v36）；规划模式以 hook 持有的共享标志实现（激活期非只读工具被拒，octet 无原生 plan mode）；ask_user 的问答枢纽是进程内 `AskHub`（问题不落盘，重启即失效），宿主桥快照 `asks` 段 + `GET /v1/ask/pending` / `POST /v1/ask/answer` 回归。
5. **记账口径收敛**：run/step 记账、幂等键、`tool_started` / `tool_finished` 审计从 `Executor` 的放行分支拆出 `execute_admitted`（loop 路径的 `ToolBridge` 与直调路径共用）；直调路径（`pally tool` / `exec_tool` / `execute_pending_approval`）保留完整策略前置——旧语义（停在闸门、批准后经 `pending_exec` 执行）只在直调路径保留。

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| 把 broker 档位改成 `Controlled` 并接受 MCP / 委派被禁 | 外挂工具与原生委派直接不可用；且 `Controlled` 的三档矩阵表达不了 Pally 的 R0–R3 与授权语义 |
| 保持 `GuardedRunner → Executor`（实现现状） | ADR-0046 决策 2 的字面要求落空；闸门只能靠 terminate-and-resume，等待审批期间 run 已死、续跑要再造会话注入 |
| hook 只做审批等待，策略判定留在工具内 | 判定执行点仍在工具（= Pally 侧），权威归属没有转移；且 hook 之后 tool 之前无人守门 |
| Kit 四件走 octet 子进程扩展宿主（manifest） | 「本地会话状态 + 问答」不需要进程隔离；子进程扩展要求 OS/VM 隔离后端，`Controlled` 下 effect 直接被禁；in-process 是 CoreTools 同款一等边界 |
| ask_user 走 octet `ToolProgress::Input` | run/step 记账与 `ToolRunner` 契约不携带 sink，要改 30+ 工具签名；AskHub 与既有 `/v1/ask/*` 宿主链路同构，采集面不变 |

## 后果

- ADR-0046 决策 2 的表述由本文取代：**判定内容仍由 Pally 确定性规则给出，放行的执行点与等待语义随 octet 准入管线**；「不再保留第二套策略权威」在 loop 路径成立（`GuardedRunner` 已退役），直调路径保留 Executor 前置属纵深防御而非第二权威。
- 审批等待语义变化：`waiting_approval` 不再是「run 已死」的持久态；重启后该形态一律转 `interrupted`。审批的跨进程持久性由**审批行**承担（NFR-REL-2 语义不变）。
- loop 路径的墙钟上限（`task_timeout_secs`）现在包含人工等待时间；审批 TTL 到期先于墙钟把模型放回继续。
- 委派工具的 R2 逐次确认意味着每次 spawn 都会停一次闸门（子代理可继续执行任意工具，与旧 `delegate_task` 同口径）。
- 旧插件能力全部回归且不再有 cdylib 分发面：`agent.state` / `agent.delegate` 动作槽位从「历史审计保留」复活为现役。
