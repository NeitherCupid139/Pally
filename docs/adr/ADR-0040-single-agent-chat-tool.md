# ADR-0040：主 Bot 收敛为单前台 Agent + 一个任务派发工具

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0040 |
| 状态 | 已采纳（取代 ADR-0033 的双 Agent 结构） |
| 负责 | 聊天入口的派发语义、前台工具面（task_send / agent_cancel）、任务终态产出的懒投递、chat 级工具执行管线与 `chat:<bot>` 审计伪桶 |
| 不负责 | 任务状态机与审批、steering 泵实现（`loop/`）、chat feed 存储契约、各宿主桥传输 |
| 上游 | `PRD.md` §4.1–§4.2；ADR-0006、ADR-0022、ADR-0033 |
| 下游 | `AGENT_RUNTIME.md` §5.6；`API_SPEC.md` §5；`DATA_MODEL.md` §3；`PERMISSIONS.md` §4；`ROADMAP.md` P1.28 |

## 背景

ADR-0033 的双 Agent 结构里，每条 `chat/send` 都触发**两次模型调用**（后台自动派发 + 前台回合），中间还夹一次 LLM 归类（`classify_message`）；后台每轮产出再经 `ChatNotice::Round` 触发一个前台汇报回合（`{{report}}` 展开 / 转述 / 静默，失败另有 fallback 直达）。实测链路复杂、调用成本高，且「每条消息无条件派后台」违背直觉——纯问答也要烧一次归类 + 一次任务 run。重检后定为收敛。

## 决策

主 Bot 就是**一个前台 Agent**。用户消息只跑前台回合；需要真正执行时，前台模型调 **`task_send`** 工具把指令派给后台任务（`run_task` / `continue_task` 原管线原样复用：审批、幂等、DAG、状态机都不变）。

### 前台回合

- 用户消息写 `chat_messages`（user 行）后立即跑一轮前台回合，回复落 assistant 行并随 `chat/send` 返回；对前台永远 Steering（新用户消息取消在途回合重跑）。
- 纯问答 / 闲聊 / 查状态 = **一次模型调用**，零后台开销。
- 上下文与 ADR-0033 相同：最近 40 条对话行 + Soul + 后台状态摘要（`background_digest`，含活跃任务 id 供工具参数用）。

### `task_send` 工具（取代 agent_steer）

参数 `{ message, task_id? }`，语义按任务状态分派：

| 任务状态 | 动作 |
| --- | --- |
| 无 `task_id` | 新建任务（标题带 `bot:<id>:` 前缀）并立刻开跑 |
| running | steering 注入当前执行（`ChatHub::steer_send`；通道不在则回落排队，绝不丢消息） |
| queued / 忙 | 并入队列，当前轮结束后串行消化 |
| waiting_approval / interrupted | 拒绝（须人工处理） |
| 终态 | 报错，提示改新建 |

`agent_cancel` 保留，改为参数化 `task_id`。两工具都是 **chat 级工具**：不钉焦点任务，包 `ChatToolRunner` 走 `Executor::execute_chat_tool`——校验 → 策略（R1 下限，动作 `task.dispatch` / `task.cancel`）→ 幂等 → 审计；审计落在 `chat:<bot>` 伪 id 下（先例：用量记账）。没有审批分叉：chat 级动作只接受 R1 自动放行，策略不放行就如实拒给模型。后台任务侧的审批闸门与状态机照常生效。

### 任务终态产出：懒投递

后台任务的**终态产出**经 `record_bot_event` 落一条 `chat_messages` event 行（`[后台完成/失败/超时/取消/中断/拒绝 task=…]` 头 + 正文），**不触发前台回合**——用户下次开口时经 `build_history` 自然带上。只服务 `bot:` 前缀任务；CLI 直建任务不进对话 feed。卡片围栏原文转发契约（ADR-0022）由前台提示词约束。交付路径覆盖：成功（run_task / continue_task 的 set_result 挂点）、失败、超时、步数上限、中断、取消（`cancel_task_now` / abandon / agent_cancel）、拒绝（reject_approval）。`REPORT_ADDENDUM`、`{{report}}` 展开、每轮 `ChatNotice::Round`、Tick 进度回合、汇报 fallback 全部删除；`run_task` / `continue_task` 的 `round_tx` 参数随之移除。

### 派发边界与离线路径

- **生产聊天路径不再自动派发**。确定性直派（`dispatch_chat` + `classify_message`）保留给两个调用方：iOS 旧端点 `/v1/task/chat`（行为不变）与 `--offline` faux 冒烟（faux 不调工具，离线验证要能跑任务）；`chat_send` 离线直派时给无标题消息兜底 `bot:` 前缀。
- 离线运行跳过任务命名（`summarize_title` 新增 offline 短路）：命名要解析真模型摸 Keychain，faux 下无意义。
- A2UI 流式聊天照旧（帧由前台回合写）；回执 owner 在生产绑 `chat:<bot>` 伪任务（唯一且持久的 bot 级 owner，`a2ui_start_stream` 放行该前缀），离线直派绑真任务。任务页续聊流（`a2ui_followup_stream`）不动。
- `chat_send` 响应的 `task` 字段仅在确定性直派时非空；生产派发在对话过程中异步发生，任务发现走 `task.list`。

## 处理时序

```text
用户消息
  ├─ 写入 chat_messages(user)
  └─ 前台短回合直接回答（一次模型调用）
       ├─ 纯问答 → 结束
       └─ 要做事 → task_send
            ├─ 新建任务开跑 / steering 注入 / 排队
            └─ 任务终态 → record_bot_event → event 行
                 └─ 用户下次开口 → 前台回合经历史自然带上（含卡片围栏原文转发）
```

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| 终态触发一次前台回合主动播报 | 及时但每任务完成多一次模型调用；任务列表/系统通知已覆盖知情需求，「下次开口带上」符合对话节奏 |
| 保留每轮 Round 汇报（只删自动派发） | 汇报回合是调用成本大头；中间轮次对用户无价值，UI 有任务事件流 |
| 前台自己带全工具集执行（无后台任务） | 审批闸门、session 持久化、DAG、多任务并行全挂在任务管线上，砍掉等于重写执行层 |
| 模型不派发时回落 classify_message 自动归类 | 重新引入隐藏的两次调用与误归类面；派发应当显式可审计（工具调用留痕） |

## 后果

- 纯对话一消息一调用；做事 = 前台回合（含一次 `task_send`）+ 后台任务 run。成本以 `usage_records` 实测，不作固定承诺。
- 前台模型不调工具就不派活：离线 faux 验不到 `task_send` 真实链路（faux 不主动调工具），派发手感与 steering 注入留人工验收。
- chat 级审计在 `chat:<bot>` 伪 id 下，不进单任务审计流；`task_events` 出现伪 id 属预期。
- 任务完成不再主动推对话；用户感知依赖任务列表实时状态与宿主通知。
- 控制面动作 `task.dispatch` / `task.cancel` 必须同步维护 `tool_action` 映射与 BASE_RULES 槽位（漏映射 = 停审批风暴）。
