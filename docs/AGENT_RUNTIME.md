# AGENT_RUNTIME — 本机 Agent 与 ACP 桥接实现地图

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-AGENT-RUNTIME |
| 状态 | 生效 |
| 负责 | `apps/ui/internal/acp` 的实现落点、本机 Agent 发现、ACP 生命周期、权限回调与流式更新的实现事实 |
| 不负责 | 产品需求（`PRD.md`）；系统结构（`ARCHITECTURE.md`）；逐端选型论证（`adr/`） |
| 上游 | `PRD.md`；`ARCHITECTURE.md` §3；`TECH_STACK.md`；ADR-0048 |
| 下游 | `PERMISSIONS.md`、`TESTING.md`；源码模块注释 |

> 本文是 `internal/acp` 的**实现地图**，不是需求或契约的第二真源。ACP 线缆格式以官方规范为准；与代码冲突时以代码为准，并回改本文。凡未实测的数值一律不作承诺。

---

## 1. 运行时定位

Pally 无自有 Agent 运行时。策略、审批、工具执行、会话正文全部归本机 Agent（pi / opencode）；Pally 只做进程发现、ACP 连接与界面呈现（ADR-0048）。

**独立运行边界**：无网络时，Agent 点名文件与命令仍在本机进程内执行；Pally 进程退出即释放子进程，不留后台服务。

**进程与存储边界**：Pally 与 Agent 是两个进程；会话正文、模型 Key、工具痕迹只落在 Agent 自有存储，Pally 不读、不写、不转发。

---

## 2. 组件与职责

| 组件 | 职责 | 落点 |
| --- | --- | --- |
| AgentSpec 发现 | 在 PATH 中找 `pi-acp` / `opencode`，拼出拉起命令 | `Agents()` |
| Client.Start | 拉起子进程、建管道、`initialize` 握手 | `Start()` |
| Client.NewSession | `session/new` 建会话（cwd 绝对路径） | `NewSession()` |
| Client.Prompt | `session/prompt` 发一轮，响应后回调 done | `Prompt()` |
| Client.Cancel | `session/cancel` 取消当前轮次 | `Cancel()` |
| clientImpl | `sdk.Client` 回调实现：流式更新、权限、文件/终端拒绝 | `clientImpl` |
| chat（main.go） | 消息信号、状态信号、`Post` 回主线程写信号 | `main.go` |

### 2.1 调用约束在代码里的落点

| 约束 | 落点 |
| --- | --- |
| 策略归 Agent、Pally 不二裁 | `RequestPermission` 只选首个 allow 项，无则取消 |
| 不代执行文件与终端 | `ReadTextFile` / `WriteTextFile` / 终端五方法一律报错返回 |
| 流式更新不在 goroutine 写信号 | `Client` 回调经 `Context.Post` 投递，`onUpdate` 在主线程执行 |
| 轮次结束归 Agent | `Prompt` 响应返回后才回调 `done`，错误走 `error` 通道 |

---

## 3. ACP 生命周期

```text
exec pi-acp / opencode acp
  → initialize（ProtocolVersionNumber、Fs + Terminal 能力、clientInfo pally）
  → session/new（cwd, mcpServers=[]）
  → session/prompt（TextBlock）
      ├─ session/update: AgentMessageChunk → 追加到当前回复信号
      ├─ session/update: ToolCall → 系统行；AgentThoughtChunk → 系统行
      └─ 响应返回 → done，收尾回复信号
  → session/cancel（Stop 按钮）
  → 退出：context 取消并 Kill 子进程
```

**失败处理**：`initialize` / `session/new` 失败时杀子进程并把错误写进状态行，不假装已连接；`Prompt` 错误经 `error` 通道进消息流并收尾。

**权限回调**：Agent 发起权限请求时，选项含 `allow_once` / `allow_always` 则选首个允许项回 `selected`；否则回 `cancelled`。裁决语义归 Agent，Pally 只转发选项序号。

---

## 4. 工具执行与审批位置

- 工具执行：Agent 在本机进程内直接执行（pi 经 `--mode rpc` 子进程、opencode 经其 server）；Pally 不经手工具参数与结果正文，只接收 `tool_call` 标题做系统行展示。
- 审批：Agent 内部策略决定是否发权限请求；发了，Pally 选首个允许项。不发，Pally 无从裁决——这是 ADR-0048「全交外部」的直接后果。
- 幂等、审计、任务状态机：随自有运行时下线而消失；如需恢复，另立 ADR。

---

## 5. 会话与恢复

- 会话归 Agent 自有存储（pi 的 `~/.pi/agent/sessions`、opencode 自有库）；Pally 每次启动新建会话，不做 load/resume，不做隐式迁移。
- Pally 侧消息信号纯内存，窗口重开从空开始；不做崩溃恢复。

---

## 6. 配置与日志

- 工作目录：进程启动目录（`os.Getwd()`），传给 `session/new`。
- 子进程 stderr 不接管（丢弃）；连接错误经状态行与消息流可见。
- 日志：不落会话正文、不落 Key；错误信息只进界面状态行。
