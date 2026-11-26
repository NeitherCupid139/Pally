# AGENT_RUNTIME — Agent 运行时实现地图与 `octet` 边界

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-AGENT-RUNTIME |
| 状态 | 生效 |
| 负责 | `apps/cli` 运行时的实现落点、`octet` 隔离边界、任务生命周期实现侧不变量、工具执行与幂等、崩溃恢复、并发调度、配置与日志脱敏的实现事实 |
| 上游 | `PRD.md` §4.1–§4.5、§8；`ARCHITECTURE.md` §1.1、§3.1–§3.5；`TECH_STACK.md` §1；`ROADMAP.md` §1.1；`adr/ADR-0002`、`adr/ADR-0006`；`apps/cli/README.md` |
| 下游 | `API_SPEC.md`（端点级契约）、`DATA_MODEL.md`（表与字段）、`PERMISSIONS.md`（授权与审批）、`TESTING.md`（关键用例）；源码模块注释 |

> **状态声明（全文适用）**：本文是 `apps/cli` 运行时的**实现地图**，不是需求或契约的第二真源。组件职责的规范定义在 `ARCHITECTURE.md` §3.1，任务状态机在 `PRD.md` §4.4，端点契约在 `API_SPEC.md`，表结构在 `DATA_MODEL.md`。本文只写**代码里实际怎么落地、边界在哪里、哪些还没做到**；与代码冲突时以代码为准，并回改本文。凡未实测的数值（性能、并发、成本）一律不作承诺。

---

## 1. 本文职责与不负责

### 1.1 本文负责

- 说明 `apps/cli` 作为**唯一业务层**的运行时定位与独立运行边界（§2）。
- 给出**组件 → 代码落点 → 实现要点**的对照表，区分自研与 `octet-*`（§3）。
- 记录任务生命周期的**实现侧不变量**（不复制状态机图，只给规范链接）（§4）。
- 划清 Agent Loop 与 `octet` 的边界，并给出「换运行时只动 `loop/`」的判定标准与事实（§5）。
- 记录 Model Gateway 的 BYOK 与 provider 解析口径（§6）。
- 记录 Tool Registry / ToolExecutor 的执行顺序、幂等键与审计（§7）。
- 记录幂等与副作用、崩溃恢复、并发/调度、配置、日志脱敏的实现事实（§8–§12）。
- 列出**当前实现状态**（已实现 / 未实现）与实现边界（§13）。

### 1.2 本文不负责

- **不重写需求**：产品要什么以 `PRD.md` 为唯一权威；阶段与退出标准以 `ROADMAP.md` 为准。
- **不重画结构图**：系统全景与分层铁律在 `ARCHITECTURE.md` §0、§1；本文只给实现落点。
- **不复制状态机与跨 Bot 时序**：任务状态机只在 `PRD.md` §4.4，跨 Bot 共享时序只在 `PRD.md` §5.3；本文只引用。
- **不重复端点契约**：`/v1/*` 的传输、鉴权、错误码见 `API_SPEC.md`；本文只写运行时如何被调用。
- **不重复表结构**：SQLite 表、字段、索引与迁移见 `DATA_MODEL.md`；本文只写读写语义。
- **不代替测试文档**：用例与门禁见 `TESTING.md`。
- **不做选型论证**：为什么用 `octet`、为什么自研状态机见 `adr/ADR-0002`、`adr/ADR-0046`。

---

## 2. 运行时定位

### 2.1 唯一业务层

`apps/cli` 是全仓**唯一拥有业务逻辑**的地方（ADR-0002，`apps/cli/src/lib.rs` 模块注释）：

- 产物是一个二进制 `pally`，全部为**子命令式用法**，不做交互式终端 UI（`TECH_STACK.md` §1.5）。
- 展示层是 NSH（[Native Shell](https://nsh.dev/)）宿主壳（`apps/desktop` / `apps/mobile` + `shared/ui`），零业务逻辑；Android / Windows / Linux / Web 壳未建（ADR-0038）。
- `apps/server` 只是中转：身份、设备、票据、加密帧转发与限额，不做任务语义、审批判定、策略求值、会话正文落盘、模型 Key 存储。

### 2.2 「无 UI、无网络、无 Relay 可独立跑完任务」

验收基线来自 `apps/cli/README.md` 与 `PRD.md` §4。落到代码上，三个维度分别是：

| 维度 | 独立运行的含义 | 代码依据 | 边界 |
| --- | --- | --- | --- |
| 无 UI | 纯终端子命令即可创建、执行、审批、审计任务 | `cli/mod.rs` 的 `Cmd` 枚举；`serve` 是可选入口 | 不启动 `serve` 时没有任何 UI/IPC 依赖 |
| 无网络 | `pally run --offline` 走 `faux` provider，不访问任何模型端点 | `Runtime::run_task(offline = true)` 把 `spec.provider` / `spec.id` 置为 `faux`；`model::resolve` 的 `faux` 分支 | **非离线模式仍要访问 provider 端点**；`POST /v1/task/run` 的离线与否取自 `pally serve --offline`（`ApiState::offline`） |
| 无 Relay | 本地闭环不经过 `apps/server`；设备票据在本地签发与校验 | `device/mod.rs` 的 HMAC 票据；`Runtime::authenticate` | `apps/server` 已实现控制面与数据面，但本地路径仍不经过它 |

因此「无网络」的准确含义是：**用离线 provider 时，整条业务链路（状态机、策略、审批、工具、存储、审计）不依赖远端**；需要真实模型时必须有网络与 Key。这一点不应被读成「任何模式下都不联网」。

### 2.3 进程与存储边界

单进程、单实例视角：

- 业务状态与审计落本地 SQLite（`<data_dir>/pally.db`）。
- 执行连续性落 `<data_dir>/sessions/<task_id>.jsonl`。
- 模型 Key 落 OS Keychain（不可用时降级为进程内内存）。
- 本地 IPC 只监听 loopback（`config.validate()` 拒绝 `0.0.0.0` 与 `[::]`）。

### 2.4 工具执行路径

运行时有**两条受控执行路径**，记账口径同源（ADR-0047）：

```mermaid
flowchart TB
    subgraph RunPath["pally run / POST /v1/task/run —— Agent Loop 路径"]
        A1["Runtime::run_task"] --> A2["toolset_for(task_id) + RunAdmission"]
        A2 --> A3["engine::run → octet Agent 循环"]
        A3 --> A4["PolicyHook::before_tool_call<br/>（判定 → in-flight 审批等待）"]
        A4 --> A5["ToolBridge::execute → Executor::execute_admitted"]
    end
    subgraph ExecPath["pally tool / 审批批准 —— Executor 路径"]
        B1["Runtime::exec_tool / execute_pending_approval"] --> B2["tools::Executor::execute"]
        B2 --> B3["参数校验 → policy → approval → idempotency → audit"]
        B3 --> B4["ToolRunner::run"]
    end
    A5 --> B3
```

- **Executor 路径**（直调）是 `ARCHITECTURE.md` §3.2 要求的受控路径：`Executor` 先校验参数，再做策略、过审批闸门（停在 `waiting_approval` + `pending_exec`，批准后经 `execute_approved` 执行）、查幂等，最后审计。
- **Agent Loop 路径**的放行在 octet 准入钩子（`engine::PolicyHook`）：`Runtime::run_task` 把原始工具集 + `RunAdmission` 交给 `engine::run`，每个工具经 `ToolBridge` 包成 octet `Tool`，octet 在 effect 准入后 / 执行前调用 hook——判定（`policy::Engine` 确定性规则）与审批等待都在 hook 里，批准后 `ToolBridge` 经 `Executor::execute_admitted`（run/step 记账 + 幂等 + 审计，与直调路径同源）真正执行。
- `pally tool` 走 `Runtime::exec_tool`，审批批准后走 `Runtime::execute_pending_approval` → `Executor::execute_approved`，两者都不绕过 `Executor`。

---

## 3. 组件与职责

### 3.1 组件表（实现口径）

> 组件的规范职责与「明确不做」列见 `ARCHITECTURE.md` §3.1；本表只补**代码落点**与**实现要点**，不重复该表的结构性描述。

| 组件 | 代码落点 | 实现要点 |
| --- | --- | --- |
| Runtime API | `apps/cli/src/api/{mod,server}.rs`；`runtime::Runtime` | axum 只绑 loopback TCP；`Authed` / `Synced` / `NativeOnly` 三个提取器；只把请求转给 `runtime::*` |
| Agent Loop | `apps/cli/src/loop/mod.rs`（`engine::run`）；`Runtime::run_task` | 组装 `AgentBuilder`、把 `AgentEvent` 译成 `LoopEvent`、驱动 prompt → 模型 → 工具 |
| Model Gateway | `apps/cli/src/model/mod.rs`、`model/import.rs` | 解析 provider、构造 `StreamFn`、BYOK 导入（`scan` / `apply`） |
| Tool Registry | `apps/cli/src/tools/mod.rs`（`Registry`） | schema、`declared_risk` 下限、`retryable`、外挂工具懒加载（`set_extern_source`） |
| ToolExecutor | `apps/cli/src/tools/mod.rs`（`Executor`） | 唯一执行入口：校验 → 策略 → 审批 → 幂等 → 审计 |
| Task Scheduler | `Runtime::create_task` / `run_task`；`api/server.rs::task_run` | `serve` 为每个 `task.run` 起一个 `tokio::spawn`；无持久队列 / 限流（§10） |
| DAG 准入调度 | `apps/cli/src/runtime/scheduler.rs` | `tick` 做准入判定与失败传播；`is_admissible` 供 `run_task` 预检；唯一读取 `task_deps` 的地方 |
| 任务状态机 | `apps/cli/src/runtime/task.rs`；`Store::transition` | 9 个状态、合法转移表、终态与 `needs_human` 判定 |
| Session | `apps/cli/src/session/mod.rs`；`engine::harness` | session 树 + JSONL 增量落盘、加载、撕裂尾帧修复；`read_transcript` 供续跑注入历史，`remove` 供终态任务清除会话 |
| Policy Engine | `apps/cli/src/policy/mod.rs` | R0–R3 确定性分级、上调规则、`evaluate_with_floor`、授权匹配 |
| Approval Service | `apps/cli/src/approval/mod.rs` | 绑定 `action + resource + params_hash + expiry`、TTL、幂等决定、`sweep_expired` |
| Event Store | `apps/cli/src/store/mod.rs`（`task_events`） | 追加事件、per-task 单调 `seq`、`schema_version` |
| Connector Host | `apps/cli/src/tools/mail.rs`、`tools/{reminders,calendar}.rs`；`/v1/connector/*/list` | 无独立 `connectors/` 目录 |
| Audit Log | `Store::events`；`pally audit`；`GET /v1/audit/list` | 与 Event Store 同表，按 `seq` 回溯 |
| Secret Store | `apps/cli/src/secret/mod.rs` | OS Keychain 存取、内存降级、`redact()` |
| 设备与连接票据 | `apps/cli/src/device/mod.rs` | 只存 secret 哈希、短期 HMAC 票据、撤销即时生效 |
| Federation | `apps/cli/src/federation/mod.rs` | Ed25519 身份、信封验签、防重放、字段白名单、许可 / 回执、编排 |
| Relay 出站 / E2E / NAT / 重连 | `relay_agent.rs`、`e2e.rs`、`nat.rs`、`reconnect.rs` | 出站长连接、AES-256-GCM 帧体、NAT 映射探测、退避重连（纯状态机，时钟与随机可注入） |
| Craft（模型现写的应用） | `apps/cli/src/craft/mod.rs`、`tools/craft.rs`、`GET /v1/craft` | 产物是模型现写的网页，CLI 只落盘与列清单；打开、能力边界与退回在宿主 WebView（ADR-0037）。**代码现状**：仍是改造前的 TSX 编译链路，待改造 |

补充说明：

- **没有独立的 Audit 表**。审计复用 `task_events`，`pally audit` 与 `/v1/audit/list` 都是按 `seq` 读同一批事件。表结构见 `DATA_MODEL.md`。
- **没有持久队列**：`queued` 只是任务的初始状态，不是队列；DAG 准入调度器（`runtime/scheduler.rs`）只做准入判定与失败传播，不领取任务、不限流；详见 §10。
- `session/` 与 `store/` 不可合并：session 是「不丢」，Task/Event 是「不越权」（`ARCHITECTURE.md` §1.1、ADR-0006）。

### 3.2 调用约束在代码里的落点

| 约束（`ARCHITECTURE.md` §3.2 / ADR-0006） | 代码落点 | 现状 |
| --- | --- | --- |
| Model Gateway 不得直接调 Tool Registry | `model/` 不依赖 `tools/`；工具只在 `Runtime`/`engine` 侧接线 | 成立 |
| 外部事件不得直接调 Tool Registry | Federation 收件只落收件箱与建议，不产生工具调用；主动流水线同样**只产出建议**，`accept` 才建任务 | `federation::receive`、`proactive::run_cycle`；R2+ 仍停审批 |
| UI 不得直接改 Task 状态 | IPC 的状态类端点（`task/cancel`、`task/resume`、`task/abandon`、`task/steer`、`approval/decide`）只调用 `runtime::*`，状态一律经 `Store::transition`；没有直接写状态字段的接口 | 成立 |
| 模型与策略是平行外发路径 | 模型只产出消息/工具意图；风险判定在 `policy::Engine` | 成立；Agent Loop 的判定执行点在 octet 准入钩子 `engine::PolicyHook`（ADR-0047，§5.1 / §7.5） |
| 内建工具必须经 `ToolExecutor` 包装 | `tools::builtin` 的工具实现 `ToolRunner`，`ToolBridge` 再包成 octet `Tool` | 包装成立；`Runtime::run_task` 经 `guarded_toolset` 穿透 `Executor`（§7.5） |

---

## 4. 任务生命周期

### 4.1 规范的唯一出处

状态集合与转移的**语义定义**见 [`PRD.md` §4.4](PRD.md)，本文不复制状态图。实现侧的三个真源是：

- 状态枚举与合法转移表：`apps/cli/src/runtime/task.rs::TaskState::can_transition_to`（注释明确「唯一真源，禁止在别处再写一份 if-else」）。
- 唯一写入路径：`apps/cli/src/store/mod.rs::Store::transition`（先校验、再 `UPDATE`、再追加 `state_changed`）。
- 恢复扫描：`apps/cli/src/runtime/mod.rs::Runtime::open`。

### 4.2 实现侧不变量

| 不变量 | 实现 | 说明 |
| --- | --- | --- |
| 非法转移一律拒绝 | `TaskState::transition` 返回 `Error::IllegalTransition { task, from, to }` | `Store::transition` 只在合法时写库并追加 `state_changed`；**被拒的转移不会产生事件**，错误交由调用方处理 |
| `waiting_approval` 不可跳过 | 转移表没有 `waiting_approval → succeeded / failed / timed_out` | 只允许回到 `running`，或转 `rejected` / `cancelled` / `interrupted`；loop 路径（ADR-0047）hook 等待期间任务停在该状态，批准后由 `approve_and_resume` / hook 转回 `running` |
| `waiting_approval` 不可超时自动通过 | `ApprovalRequest.expires_at`；`ApprovalService::wait_decided` 到期即标记过期并唤醒 hook；`sweep_expired` 在启动时清理；`execute_approved` 执行前复核有效期 | 过期审批无法执行；loop 路径模型收到拒绝可改道，任务回 `running` |
| `waiting_approval` 的跨进程持久性由**审批行**承担 | loop 路径的等待是 in-flight 的（run 活着才等待），重启即等待中断：`Runtime::open` 把该形态转 `interrupted`，**审批行保留**（pending / 已决定照旧） | resume 重跑时 hook 对同绑定未决请求复用、再次等待——「重启即丢审批」仍违反 NFR-REL-2，丢的只能是任务态不是审批行 |
| `interrupted` 不盲目重放 | `open` 把 `running` 转 `interrupted`；`resume` / `abandon` 是显式人工动作 | 启动后不会自动调用 `run_task`；重跑时副作用受 `Executor` 幂等表保护（§7.3、§8） |
| `interrupted` 不是终态 | `TaskState::is_terminal` 不包含它；`needs_human` 包含 `waiting_approval` 与 `interrupted` | 必须经 `resume`（→ `running`）或 `abandon`（→ `cancelled`）离开 |
| 终态集合 | `succeeded`、`failed`、`cancelled`、`timed_out`、`rejected` | 终态不再发生转移 |

**`interrupted → failed`**：`can_transition_to` 允许这条边，用于把无法恢复的残留任务终态化；`PRD.md` §4.4 的图与代码一致。

### 4.3 审批状态与有效期

审批状态：`pending` → `approved` / `denied` / `expired`。决定一次即封存，重复决定返回首次结果（幂等）。

| 风险 | `ApprovalService::ttl_for` | 说明 |
| --- | --- | --- |
| R0 | 0 | R0 不需要审批，不会创建审批请求 |
| R1 | 1800 秒 | 仅当 R1 未命中自动白名单时才请求审批 |
| R2 | 900 秒 | 默认逐次确认；`allow_all` 模式下自动执行 |
| R3 | 300 秒 | 高风险窗口更短，且要求二次认证 |

`Service::default_ttl_secs = 900` 只是默认字段；`request` 实际使用 `ttl_for(risk)`。`expires_at = 0` 表示不过期，但 R0 不会走到审批请求。

### 4.4 启动恢复扫描（`Runtime::open`）

1. 打开 SQLite（WAL、`foreign_keys=ON`、`synchronous=NORMAL`）并跑迁移。
2. 建 session 目录与文件系统句柄。
3. `ApprovalService::sweep_expired(now)`：把已过期的 `pending` 审批标记为 `expired`（不允许「挂着永远有效」）。
4. 遍历任务：`running` 转 `interrupted`；`waiting_approval` 也转 `interrupted`（ADR-0047：等待是 in-flight 的，重启即等待中断；审批行保留，resume 重跑时复用）；**无 DAG 父依赖**的 `queued` 转 `timed_out`（排队超时——执行是进程内显式调用 `run_task`，没有跨进程队列 runner，孤儿排队行永远不会被拾起，不能冒充「排队中」）；有父依赖的 `queued`（合法跨进程等待）原样保留。
5. 有中断任务时打 `warn` 日志，提示需人工 `pally task resume` 或 `pally task abandon`；有孤儿排队任务时同样打 `warn`（已标 `timed_out`，不自动重放）。
6. 构造 registry、`Engine::permissive_local()`（注入 `approval_mode` 共享句柄）、`Executor`、Secret Store、实例密钥与主 token。

---

## 5. Agent Loop 与 `octet` 边界

### 5.1 运行时能力分工

| 能力 | 谁提供 | 代码落点 | 我们不依赖它做什么 |
| --- | --- | --- | --- |
| Agent Loop | `octet-agent` 的 `Agent` / `Run` / `AgentEvent`：轮次、工具批次、取消、steering、会话提交 | `engine::run` / `run_continue` / `drive`（`loop/mod.rs`） | 不推进任务状态机；判定内容仍来自 `policy::Engine`（见下） |
| Provider / 模型 | `octet-ai` 的 `AiClient`、`ModelCatalog`、`Endpoint`、`FauxProvider` | `engine::provider_from_spec`、`engine::offline_provider` | 不持有明文 Key（Key 每次从 `secret/` 取） |
| 工具执行 | octet `Tool` trait（`definition` / `effect` / `execute`） | `engine` 的 `ToolBridge` 把 Pally `ToolRunner` 包成 octet 工具 | hook 放行后经 `Executor::execute_admitted` 记账执行（见下） |
| **准入钩子** | octet `ToolCallHook::before_tool_call`（effect 准入后 / 执行前，Err 即拒） | `engine::PolicyHook`（每 run 一个；ADR-0047）：`policy::Engine` 确定性判定 + in-flight 审批等待 | 判定**内容**仍是 Pally 规则；octet 只提供执行点与原生拒绝路径 |
| 内建工具 | Pally 自研（`tools/builtin.rs`）：`read` / `write` / `edit` / `bash` / `grep` / `find` / `ls` | `engine::builtin_toolset` → `tools::builtin::toolset` | 不直接对外暴露：全部经 hook 准入 + `Executor::execute_admitted` |
| 技能说明 | Pally 自研（`tools/skill.rs`）：`skill_read`，按名称读取本机 `SKILL.md` 正文 | 与内建工具同管线注册；目录技能只在系统提示词里列名称 + description，命中任务后才按需读取 | 只读 R0（`skill.read`），不把技能命令无条件塞进提示词、不执行技能里的命令 |
| Pally Kit | Pally 自研（`loop/kit.rs`）：`todo` / `goal` / `plan_mode_start` / `plan_mode_complete` / `ask_user` | 与内建同管线注册（hook + `execute_admitted`）；状态落 `agent_todos` / `agent_goals`（v36），问答走 `runtime::ask::AskHub` | 不开子进程、不绕记账；`agent.state` 动作（R1 自动放行留审计） |
| 原生委派 | octet V2 协作运行时（`enable_v2_delegation`）：`spawn_agent` 等六协作工具 | `engine::enable_delegation`（目录 `<data_dir>/delegation`，`[delegation] enabled`）；子代理模型 = 父任务模型（`ParentModelResolver`） | 派发类动作映射 `agent.delegate`（R2 逐次确认）；子代理工具调用继承父 hook，审计记父任务 |
| 会话持久化 | octet `Session`（JSONL、崩溃语义由运行时保证） | `session/mod.rs` 的 `Sessions` / `TaskSession`；实际读写由 `loop/` 打开的 `Session` 持有 | 不代替任务状态机、不自动重放副作用 |
| Effect 策略档 | octet `EffectBroker` | `engine::new_agent` 固定 `EffectPolicy::UnsafeHost`，`ToolBridge::effect` 按工具名给出宿主分类 | 档位是**固定三档枚举**且 `Controlled` 会硬禁 Network / Delegation / Extension（MCP 与委派无法存活），故不可用；放行权威在 `PolicyHook` |

为什么 broker 是 `UnsafeHost`：`EffectPolicy` 不是可编程策略面，`Controlled` 档位直接禁死 Pally 需要的能力类别；真正的放行权威是 octet 准入管线的 `ToolCallHook::before_tool_call`（ADR-0047）——判定内容是 Pally 的确定性规则，Err 即走 octet 原生拒绝路径。工具名 → effect 的映射是确定性宿主代码（`read`/`grep`/`find`/`ls` → `WorkspaceRead`，`write`/`edit` → `WorkspaceMutation`，`bash` → `HostProcess`，其余 → `Pure`），不接受模型提供的分类。

能力扩展的现状（ADR-0046 / ADR-0047）：`rpi` 的 cdylib 插件宿主与子进程 manifest 扩展**都不启用**；Pally Kit 以运行时内建件形态经同一 `ToolRunner` 管线注册（CoreTools 同款一等边界），octet 原生 V2 委派运行时已启用；MCP（Pally 自研客户端，`mcp/`）继续承担外挂工具。`/v1/ask/*` 以 AskHub 形态回归（问题不落盘）。

MCP 客户端是 Pally 自己的实现（stdio / Streamable HTTP，`mcp/mod.rs`），不依赖任何运行时适配器；外挂工具仍走 hook 准入与记账管线。

### 5.2 隔离层 `loop/` 暴露的抽象

目录名 `loop` 是 Rust 关键字，模块名取 `engine`（`lib.rs` 中用 `#[path = "loop/mod.rs"] pub mod engine;`）。对外只暴露**我方口径**的类型：

- `ToolRunner`：工具执行契约（`name` / `description` / `schema` / `run`），与 octet `Tool` 解耦。
- `ToolOutcome`：文本 + 结构化 `details` + `is_error`（审批等待在 `PolicyHook`，不再用 terminate 语义）。
- `RunAdmission`：一次运行的准入上下文（task_id + `Executor`）；`PolicyHook` 判定与 `ToolBridge` 记账共用。
- `ModelProvider`：`Arc<Provider>`（octet `AiClient` + 已解析模型）；`ModelDescriptor`：octet `Model` 的别名，`Provider::model()` 取用。
- `LoopEvent`：`Started` / `Delta` / `Message` / `ToolStarted` / `ToolFinished` / `Usage` / `Finished` / `Failed` / `Note`；UI 与审计只认这个枚举。
- `RunConfig` / `ContinueConfig`：模型、provider、系统提示词、工具、观察者、取消 token、admission、委派目录、AskHub、`include_kit`、工作区与 octet 会话路径；前台短回合不挂 Kit / 委派 / AskHub，避免持 turn_lock 阻塞。
- `run`、`run_continue`、`complete_once`、`builtin_toolset`、`provider_from_spec`、`offline_provider`、`context_window_of`、`estimate_history_tokens`、`compact_history_if_needed`。

### 5.3 事件翻译

octet 的 `AgentEvent` 已是增量口径，不需要再做快照差分：

- `OutputDelta { channel: Text, .. }` → `LoopEvent::Delta`（reasoning 通道丢弃）。
- `TurnFinished { message, turn_usage, turn_cost, .. }` → 先发 `LoopEvent::Usage`（input/output/cache token、`turn_cost.total` 微美元换算 USD），再发 `LoopEvent::Message`；空文本帧不落 transcript。
- `ToolStarted { id, name, args }` / `ToolFinished { id, result }` → `LoopEvent::ToolStarted` / `ToolFinished`；`preview` 取输出文本截断，`Err` 与 `is_error` 都记为未成功。
- `RunFinished { reason }`：`Completed` 正常收尾，`Aborted` / `MaxTurns` / `Failed(e)` 转成 `LoopEvent::Failed` 与 `Error`。
- 其余事件（重试、压缩）只落 `LoopEvent::Note` 或忽略；`DelegationUpdated` 遥测按 revision 去重后落 `Note`（每条是子代理名 + 状态摘要，无正文）。

transcript 由事件泵累积：assistant 文本、`toolCall`（工具名 + 参数摘要）、`toolResult`（预览），运行结束后由 `session::append_transcript` 写入 `<task>.transcript.jsonl` 侧车。

### 5.4 「换运行时只动 `loop/`」的判定与事实

ADR-0046 要求：`octet-*` 只出现在 `loop/`，其余模块只看见我方类型。按代码核对：

| 判定项 | 事实 |
| --- | --- |
| Policy Engine 零运行时依赖 | 成立：`policy/mod.rs` 没有任何 `octet_*` 引用 |
| 运行时 API 只在 `loop/` | 成立：`octet_agent` / `octet_ai` 的直接使用集中在 `loop/mod.rs` |
| 非 `loop/` 模块零 `octet_*` 引用 | 成立：`session/` 只用 `TaskSession` 路径与 octet `Session` 的创建/读取（经 `loop/` 与 `session/` 各自的最小面），其余模块经 `ModelDescriptor` / `ToolRunner` 取用 |
| 换运行时只需重写 `loop/` | 成立：`loop/` 是唯一的运行时接缝；会话文件格式由 `session/` 与 `loop/` 共同约定 |

会话格式变更不提供隐式降级：旧 `rpi` session 文件不能被 octet 打开，`Sessions::open_or_create` 对无法解析的文件报错，任务需重建会话（ADR-0046）。

### 5.5 系统提示词的运行时拼装与任务后反思

`system_prompt(data_dir)` = `AGENT_RULES`（`runtime/mod.rs`，全局一份）+ 已启用技能块（`skills::enabled_prompt`，16KB 上限）。`skills.json` 手动启用的技能写入指令片段；`<data_dir>/skills/` 与 `~/.agents/skills/` 的目录技能只注入「名称 + description」目录，模型判定任务明确匹配后用 `skill_read` 按需读正文，避免查本地文件时误触发无关技能的命令。`system_prompt_for(title, query, project_id, work_dir)` 在其上追加当前工作目录与以下几段，**首跑（`RunConfig`）与续跑（`ContinueConfig`）两条路径同口径**（续跑漏接 = 续跑丢人格/记忆/项目上下文）：

1. **项目共享上下文**（ADR-0034，按任务行钉扎的 `project_id`）：`project::block_for_task` 拼「## 项目：<名字>（共享上下文）」段 = 项目名 + 工作目录 + 各 `project_docs` 全文（按 `updated_at` 倒序，总量截 12 000 字，超出部分不注入并在段内说明）。没有项目 / 项目已删 → 不加段；项目没有文档也照样加段（模型要知道自己在哪个项目、结论写哪儿）。**只拼提示词**（同技能）：不授予工具；写入走 `project_note`（动作 `project.write`，R1）。
2. **相关长期记忆**（自动注入）：`memory_terms(query)` 按字母数字连续段抽取查询词（>8 字取前 4 字，最多 8 个）→ `memory_scan_terms_for_agent` 只扫描当前助理与 `legacy_shared`，子串命中取 top 3、总量截 1200 字；正文标记 `[当前助理]` / `[历史共享]`，不读取其他助理的私有记忆。无助理前缀的任务只看 `legacy_shared`；零命中不加段。只读 R1，模型不可用/空库静默无段。
3. **你的 Soul**：按标题前缀 `bot:<id>:` 归属助理（`bot_id_from_title`），有底稿才拼。
4. **相关网络梗**（自动注入）：`meme::inject_prompt(data_dir, query)` 按查询词匹配本机梗库的标题 / 别名，取 top 3、每条字段截 400 字、总量截 1600 **字**（按字符计，非字节），拼「## 相关网络梗」段；零命中不加段。词库 = `<data_dir>/memes.db`（兼容梗百科 `memes` 表，可整库替换）+ 内置种子（`meme/seed.json`）；只读、不联网。

   匹配口径对齐上游 `查词库`（精确 → 前缀 → 反向 → 包含）：键统一小写、去空白与中文标点，标题尾部括号注释一并剥成匹配键（`16加8减肥法（曲解版）` 能被 `16加8减肥法` 命中）；别名按逗号系 + 空格切分。分五档命中：整词 > 键是词前缀（`48` → `48上单`）> 键包含词（`码头` → `去码头整点薯条`）> 词包含键（`整点薯条` → 同条）。日常常用词（jieba 高频 ∩ 词库，如 `房间` / `洗头` / `nice`）只在消息本身在问梗（含「什么梗 / 什么意思 / 怎么接」等）或整条消息就是该裸词时才认，避免闲聊被误判成玩梗。词条的 `summary` 与 `origin` 大量重复（库里 6567/6792 条互为前缀），展示时合并为一份，不再并排打印两遍。

前台 Chat Agent 另走 `chat.rs::build_system`：在 `CHAT_RULES` + Soul + 后台摘要之上追加同一段梗注入，所以用户抛梗时前台与后台都能认得。按需查词走 `meme_lookup`（动作 `meme.read`，R0，见 [`PERMISSIONS.md`](PERMISSIONS.md) §4.2）。

任务后反思（自进化第三级，`reflection.rs`）：任务转 `failed` 时后台 `tokio::spawn` 一次 `complete_once` 轻量调用（Reflexion 同款——只在失败时写；faux/离线/无 Key 静默跳过），产出 0–2 条候选（`soul: ` / `memory: ` 行）落 `suggestions` 表（source=`reflection:soul|memory`，24h 预算 3 条，`seen_sources` 去重）。**执行永远由用户 accept 触发**（`POST /v1/suggest/decide` 对 reflection 来源直接应用 `soul_append` / `memory_save`，不建任务）；memory 提案从关联任务标题绑定助理 owner，无助理前缀的任务才保留到 `legacy_shared`——未经人审的持久事实不得自动注入（Cursor Memories 移除的教训）。

### 5.6 双 Agent 主 Bot（ADR-0033，经 ADR-0045 恢复）

用户看到的主 Bot = **前台 Chat Agent + 后台 Agentic Agent** 的组合（`runtime/chat.rs`）；后台就是本节以上的 `run_task` / `continue_task`，管线原样复用。时序图唯一图源在 [ADR-0033](adr/ADR-0033-dual-agent-chat-front.md)，这里只记实现落点：

- **前台是事件驱动的短回合**（不是常驻循环），触发三类（`ChatTrigger`）：用户消息、后台汇报（`ChatNotice::Round` / `Terminal` → event 行 + 汇报回合）、进度检查（Tick：派发后 30s 起指数退避 ×2、至多 4 次，`[chat].tick_secs = 0` 关闭；`store.event_count` 有新增才触发）。每回合 = 每 bot 一把 `tokio::sync::Mutex` 串行 + 上下文（最近 40 条 `chat_messages` + Soul + 后台状态摘要）跑一轮 `run_continue`。**对前台永远 Steering**：新的用户消息 `replace_turn_token` 取消该 bot 在途回合后带全量历史重跑；汇报 / Tick 回合用 `current_turn_token`（被新用户消息取消时自行退出）。
- **消息双写**（`chat_send_inner`）：user 行落 `chat_messages` → `dispatch_chat` 归类（`classify_message`）→ 续跑（忙则 `queue_message` 入 Queue，当前轮结束串行消化）/ 新建并开跑（标题兜底 `bot:<id>:` 前缀）→ `mark_dual` 登记 dual → 通知泵（per-request `tokio::mpsc`）接住每轮汇报 → 前台回合至多等 8s（壳 IPC 读超时 10s）。`edit_seq` 编辑重发 = 原地更新既有 user 行并以它为锚重跑。
- **每轮汇报**：`run_task` / `continue_task` 收 `round_tx: Option<Arc<ChatTx>>`；dual 任务成功收尾 `fill_card_fences` → `set_result` → `ChatNotice::Round{body}`。通知泵 `handle_notice` 落 `[后台汇报 task=…]` event 行并触发汇报回合；`[无需汇报]` / 空汇报静默丢弃。非成功终态（failed / timed_out / cancelled / rejected）由 `dispatch_chat` 的 `report_terminal` 包装发 `Terminal`；中断（uncertain steps）不报（人工恢复通道）。汇报回合失败回落 `fallback_report`（原文直达）。dual 任务的系统提示词追加 `REPORT_ADDENDUM`（回复是给前台的汇报）。审批通过后的续跑发生在另一次 IPC 调用里，`continue_after_approval` 按 `bot:` 标题前缀补开 `notice_channel`（serve 重启后 dual 标记丢失也能恢复汇报）。
- **`{{report}}` 原文转发**：前台在回复里写占位符，运行时经 `Store::chat_event_undelivered`（最新一条其后尚无 assistant 行的 event 行）展开为汇报全文——卡片围栏不经模型重写；找不到就替换成说明文案，绝不漏占位符给用户。
- **前台控制工具（任务级注册，同 `soul_note`）**：焦点任务存活（Queued/Running）才挂 `AgentSteerTool`；存在 Queued/Running 或 WaitingApproval 任务时挂 `AgentCancelTool`（默认任务可传 `task_id` 覆盖），经 hook 准入 + `ToolBridge` 记账（策略 / 幂等 / 审计管线，ADR-0047），审计落在目标任务。`agent_steer` = `ChatHub::promote_queued`（排队消息捞成 steering 注入，通道不在的消息**原样放回队首**——晋升只改时机，绝不丢消息）；`agent_cancel` 可取消待审批任务并同步拒绝其未决审批以关闭界面卡片（绝不代替用户批准），终态直接拒。`tool_action` 映射 `agent_steer`→`task.steer`、`agent_cancel`→`task.cancel`（漏映射 = 停审批风暴）。
- **真 steering 通道不变**：`register_signal` 时同步开 `ChatHub::steer_senders`（收端进 `RunConfig.steer` / `ContinueConfig.steer`，`run_agent` 的注入泵喂 `Agent::steer()`；收尾关通道排空残留）；`RunCleanup` 守卫统一清理 signal / steering。
- **派发边界**：确定性直派（`dispatch_chat` + `classify_message`，无通知通道）服务 iOS `/v1/task/chat` 与无通知的调用方——产出只进任务表，不镜像进桌面会话。A2UI 流式端点保留（帧由前台回合写），回执 owner 生产绑 `chat:<bot>` 伪任务；桌面壳的发送走阻塞 `chat.send` 通道，不依赖流式。
- **对话 feed**：`chat_messages` 表 v25（`DATA_MODEL.md` §3）；`chat.send` 响应带前台当场回复 + 本条派发到的任务 + `user_seq`（本轮 user 行 seq，壳回填本地消息的编辑锚点）。前台 User 回合失败（取消除外）在 `chat_turn` 外层落一条固定文案的 `assistant` 结果行（`[回复失败] …`，不含正文 / 密钥 / 工具原始错误）；Report 回合失败由 `fallback_report` 原文直达兜底；A2UI 流另有 error 帧路径。
- **转述卡片确定性补回**：后台产出的富卡片围栏（weather / map / stock / …）只在 `role='event'` 行里，对话 feed 的接口（`chat_assistant_since`）只取 `role='assistant'`。流式回合若模型把围栏改写丢掉（纯转述、本轮没调工具），`chat_turn` 在 `complete` 前从触发 seq 之前最近的 event 行抽出卡片围栏，经 `A2uiStreamProcessor::inject_relay_text` 补回；`{{report}}` 展开路径的围栏随汇报原文原样到达，不经模型。UI 的 A2UI 流与快照两路都用 sourceMessageId 派生的稳定卡片 id 拆卡、幂等去重。


---

## 6. Model Gateway

### 6.1 解析流程

1. `Runtime::run_task` 构造 `ModelSpec`（默认 `provider = anthropic`、`id = claude-3-5-sonnet-latest`）。
2. `offline = true` 时，`provider` / `id` 都置为 `faux`。
3. 非离线时按**任务级模型**解析（`Runtime::model_source_for`）：任务行钉扎了 `model_profile`（创建时经 `task.create` / `task.run` / `task.chat` 的可选字段写入，v19）则走对应 `model_profiles` 行；否则走全局默认——`Runtime::model_selection` 优先取运行时覆盖（`pally model use` / 导入），再回落 `config.toml` 的 `model_provider` / `model_id` / `model_base_url`。续跑（`continue_task`，含排队消息递归）沿用任务创建时的钉扎。模型真实上下文窗口随导入迁来（pi `contextWindow` / OpenCode `limit.context` / Codex `model_context_window`，v28 落 `model_profiles.context_window`）：profile 行缺失时按 profile id 回查来源配置补；全局默认按同 provider/model/base_url 回查 profile。窗口进 `ModelSpec.context_window` → octet `Model.context_window`，用量记账与压缩都按它算（未知才回落 128K）。
4. `model::resolve`：
   - `faux` / `offline` → `engine::offline_provider`，无需 Key。
   - 其他 provider → 从传入的 `SecretStore` 取 Key（全局默认 = `model-api-key` 主槽；任务级 profile = 具名条目 `model-api-key:<profile_id>`）；**缺失时显式报错**（含 profile 不存在），不会静默降级到 `faux` 或默认模型。
5. `engine::provider_from_spec` 按 provider 名选择 wire 协议与端点。
6. 从 provider 的模型列表里按 id 查找；找不到则报「provider X 不提供模型 Y」。
7. `engine::run` 用该 provider 构造 `StreamFn`。

### 6.2 provider 与端点

| provider 名 | wire 协议 | 默认端点 | 说明 |
| --- | --- | --- | --- |
| `faux` / `offline` | 无 | 无 | `FauxProvider`，无需 Key；用于 `pally run --offline` 与本地端到端用例 |
| `anthropic` | `AnthropicMessages` | `https://api.anthropic.com` | `AnthropicProvider` |
| `openai` | `OpenaiCompletions` | `https://api.openai.com/v1` | 官方档；未自定义 `base_url` 时允许从环境补 Key |
| `openai-compatible` | `OpenaiCompletions` | 未提供时回落 `https://api.openai.com/v1` | 自定义端点用 `with_models_without_env_api_key`，**显式不继承** `OPENAI_API_KEY`，避免环境变量顶掉导入的密钥 |

未知 provider 直接报错，错误信息列出支持范围：`anthropic / openai-compatible / faux`。

### 6.3 BYOK 与密钥纪律

- Key 只存 `SecretStore`：`keyring` 服务名 `dev.pally.runtime`，account `model-api-key`（全局默认）；各模型 Profile 的 Key 在具名条目 `model-api-key:<profile_id>`（`Store::open_named`，与连接器凭据同机制）。
- `SecretStore::get` 是唯一把明文交给 Model Gateway 的入口；`ModelSpec` **没有** Key 字段，Key 也不会写入 SQLite、session JSONL 或日志。
- `Runtime::secret_status` 只返回 `configured`、`length`、`backend`（`keychain` / `memory`），永不返回明文。
- `secret.clear` 删除条目；`model.import.apply` 的密钥路径是「来源配置重读 → 直写 Keychain」，`scan` 结果只带 `has_key`，不含密钥（`model/import.rs`）。
- 无 Keychain 时 `secret::Store::open` **显式降级**到进程内内存并打 `warn`，退出即失效；不会静默写明文文件。

### 6.4 现状边界

- HTTP 共用同一个进程级 `reqwest::Client`（600 秒超时、连接池复用）；**没有重试循环**。`model::Usage` 类型已定义（`input_tokens` / `output_tokens` / `cost_usd`），运行路径未使用它；真实用量由 `LoopEvent::Usage` 落 `usage_records`（`pally usage` / `GET /v1/usage`），成本数值不对外承诺。
- Model Gateway 自身不调用 Tool Registry；工具由 Agent Loop 通过 `ToolRunner` 适配器调用，放行在 octet 准入钩子、记账经 `Executor::execute_admitted`（见 §7.5）。

### 6.5 回答的呈现：结构化卡片围栏与 Web 交付约定

模型**不生成界面**。系统提示词（`runtime/mod.rs::system_prompt`）只返回 `AGENT_RULES`
（行事规矩：只产出意图与参数、不判定风险、不假装已执行、不编造工具结果、数据不出本机；
开头另有「说话方式」人设——像朋友聊天、短句口语、可以适度玩梗，客服腔与 AI 腔是明确禁项），
并在其中写明天气与富卡片的输出形态。旧的声明式 UI 程序块路线已退役（`ADR-0018`）。

**工具结果是素材，不是终稿**（`AGENT_RULES` 的「## 用工具结果」段）：模型只看到工具返回的 `text`——结构化 `details` 只给宿主 / UI，不进模型上下文（`loop/mod.rs::ToolBridge` 把 `out.text` 作为 content、`out.details` 作为元数据）。因此要求模型按用户指令过滤、取舍、排版后再答：要表格就排表格，要某一天 / 某几条就只给那些，不得原样照抄工具的整段输出。用户限定日期 / 范围 / 数量时，优先用工具自带的过滤参数精确取数（如 `mail_list` 的 `since` / `until` 按收件日期、`limit` 控条数），而非拉全量再倒给用户。这是提示词约束，提高遵守率但不是硬保证。

**约定的输出形态**（天气）：模型在正文末尾只写**请求形状**的 ```weather 围栏块（一行 JSON）：

````
```weather
{"city":"舟山","days":5}
```
````

`days` 为 1–7（缺省 5）；`place` 与 `city` 等价。模型不负责气温、湿度与逐日数据。

**CLI 确定性补全**（`apps/cli/src/weather.rs::fill_fences`，ADR-0022）：首轮与续跑两条任务完成路径在
结果落库前识别请求围栏——本机城市坐标表优先，未命中再走 Open-Meteo 地理编码；用 Open-Meteo 预报取
真实数据，把围栏体替换成完整 `WeatherView`（`place` / `source` / `current` / `days[]`）。取数失败替换成
一句如实说明，**不补假数据**；模型若已产出完整视图（例如经搜索 MCP），原样保留。

**专用天气工具与端点仍不存在**（`adr/ADR-0022-weather-endpoint-removal.md` 的 D1）：`weather_fetch`、
`weather.read` 规则与 `GET /v1/weather` 都不再有；补全只是任务结果的后处理，不新增工具、端点或桥命令。

**其余富卡片**（ADR-0022）：模型在正文末尾附 `map` / `stock` / `event` / `calendar` / `boarding` /
`receipt` / `mail` / `heart` / `focus` / `parcel` / `cart` / `todo` / `countdown` / `translate` / `recipe` / `music` / `fx` / `word` / `compare` / `trip` / `palette` / `timeline` / `habit` / `snippet` / `meeting` / `split` / `chart` / `expense` / `goal` / `convert` / `links` / `loan` / `bmi` / `shortcut` / `gitdiff` / `decision` / `worldclock` / `password` / `cron` / `quote` / `month` / `budget` / `pick` / `quiz` / `workout` / `scorecard` / `qrcode` / `savings` / `regex` / `textstats` / `sleep` / `sun` / `tdee` / `element` / `epoch` / `aqi` / `base64` / `unitprice` / `burn` / `pace` / `datediff` / `fuel` / `percent` / `radix` / `caffeine` / `age` / `salary` / `water` / `download` / `grade` / `ratio` / `calc` / `discount` / `playback` / `eta` / `distance` / `numcn` / `installment` / `pregnancy` / `idcard` / `weeknum` / `tip` / `vat` / `target` / `steps` / `inflate` / `hourly` / `overtime` / `paint` / `deficit` / `power` / `parking` / `tile` / `bodyfat` / `subscription` / `contrast` / `onerepmax` / `macros` / `subnet` / `roi` 围栏。地图、股市与汇率仍是「请求形状」——`map` 只写地点清单、`stock` 只写标的、`fx` 只写货币对与金额,
由 CLI 在结果落库前确定性取数补全（`map.rs` 走 OSM Nominatim 地理编码，`stock.rs` 走 Yahoo Finance
chart，`fx.rs` 走 Frankfurter 的欧洲央行参考汇率）；取不到换成如实说明。邮件 / 日程 / 活动 / 登机牌 / 小票 / 心率 / 快递 / 购物车 / 待办 / 倒数日 / 正在播放没有公共数据源，**数据必须来自工具 /
连接器或用户原话**；邮件卡的 `items[]` 只放 `mail_list` / `mail_read` 的真实结果，专注卡只带分钟数，快递卡的物流更新按最新在前，购物车的条目与 `total` 只认真实金额，待办卡的条目只放 `reminders_list` 的结果或用户原话，倒数日卡的 `date` 只来自用户原话且必须是真实日历日（剩余天数由 UI 确定性计算，模型不写），正在播放卡只读 `music_now_playing` 的快照，打卡卡（`habit`）的 `days[]` 只来自用户原话 / 工具结果且 date 是已过去的真实日历日（连续天数由 UI 确定性计算），分账卡（`split`）的 `people` / `expenses[]` 只来自用户原话且 payer 必须在名单里（人均与「谁给谁多少」由 UI 按账目确定性结算，模型只给原始账目），记账卡（`expense`）的金额只来自用户原话 / 工具结果（合计由 UI 按分累加，模型不写），目标进度卡（`goal`）的 `done` / `target` 只来自用户原话 / 工具结果（百分比由 UI 算，`deadline` 是真实日历日），房贷卡（`loan`）的本金 / 利率 / 年限只来自用户原话（月供与利息由 UI 按等额本息 / 等额本金公式推算，模型不写），健康指标卡（`bmi`）的身高体重只来自用户原话（BMI 数值与分级由 UI 算，模型不写），预算卡（`budget`）的金额同样只来自用户原话 / 工具结果（合计与剩余由 UI 按条目累加，模型不写），空气质量卡（`aqi`）的地点 / AQI / 污染物浓度只来自用户原话或工具结果（分级、颜色与建议由 UI 按 HJ 633 六档口径映射，模型不写「污染等级」），Base64（`base64`）/ 比价（`unitprice`）/ 运动消耗（`burn`）/ 配速（`pace`）/ 日期间隔（`datediff`）卡的输入同样只来自用户原话（Base64 的原文与方向、比价的商品名与总价与规格、消耗的活动与时长与体重、配速的距离与用时、两个真实日历日），**派生值一律由 UI 确定性推算，模型不写**：Base64 结果由 UI 本机编码（解码方向解不出来整卡拒绝，同 Cron / 正则先例）、比价的单位价与「最划算」由 UI 按 price / qty 折算且只在同一规格内比（商品 2–8 件）、消耗热量由 UI 按内置 MET 表推算（活动必须命中内置表否则整卡拒绝，同化学元素先例）、配速与完赛预测由 UI 算（完赛时间为 Riegel 公式预测）、天数与工作日数由 UI 算（工作日不含法定节假日），油费（`fuel`）/ 百分比（`percent`）/ 进制（`radix`）/ 咖啡因（`caffeine`）/ 年龄（`age`）卡的输入同样只来自用户原话（油费的距离 / 油耗 / 油价、百分比的两个数、进制的数值与原进制、咖啡因的饮品 / 剂量 / 时间与就寝、出生日；都带量级上限，超出整卡拒绝），**派生值同样由 UI 推算，模型不写**：油量与总油费由 UI 按里程折算（不含过路费）、百分比与剩余由 UI 算（进度条封顶 100%，超出单独标出）、各进制表示与位宽由 UI 算（只收安全整数，二进制按 4 位分组）、睡前残留由 UI 按 5 小时半衰期推算（就寝早于摄入按次日回绕，脚注明示个体差异）、周岁 / 生肖 / 星座由 UI 按本地日历算（2 月 29 日生日在平年按次年 3 月 1 日，出生日必须不晚于今天），税后工资（`salary`）/ 饮水（`water`）/ 下载时长（`download`）/ 加权成绩（`grade`）/ 配比缩放（`ratio`）卡的输入同样只来自用户原话（税前月薪 / 五险一金个人合计 / 专项附加扣除、体重与每杯容量、文件大小与带宽、课名 / 分数（0–100）/ 学分、主料量与各配料「每 1 份主料配多少」；都带量级上限，下载与带宽单位只认白名单枚举，超出整卡拒绝），**派生值同样由 UI 推算，模型不写**：税额与到手由 UI 按起征点 5000 元与内置月度税率表推算（单月简化口径，脚注明示实际工资采用累计预扣法逐月递增）、推荐饮水量与剩余由 UI 按体重 × 30ml 算（进度条封顶 100%，超出单独标出）、下载耗时与有效速率由 UI 按十进制口径换算（带宽是 bit、文件是 byte，÷8 的换算收在界面）、加权平均与学分合计由 UI 按学分加权算（绩点换算各校口径不同，不做）、配料用量与总量由 UI 按主料缩放算（用量整数或 2 位小数内，不丢小配比精度）），算式（`calc`）/ 折扣满减（`discount`）/ 倍速播放（`playback`）/ 到达时刻（`eta`）/ 直线距离（`distance`）卡的输入同样只来自用户原话或常识参数（算式的 expr、原价与折扣 / 满减档、时长与倍速、出发时刻与各段耗时、两地地名与经纬度；都带量级上限，超出整卡拒绝），**派生值同样由 UI 推算，模型不写**：算式结果由 UI 按内置白名单求值器算（只认 + - * / ^ ( ) %，非法表达式整卡拒绝）、实付与省了多少由 UI 按「先折扣后满减、每满可叠加」推算、倍速耗时与省下多少由 UI 算（倍速只认播放器白名单档）、到达时刻由 UI 按本机日历推算（跨午夜自动标次日）、直线距离由 UI 按 haversine 推算（不是公路里程），中文数字（`numcn`）/ 分期年化（`installment`）/ 孕周（`pregnancy`）/ 身份证解析（`idcard`）/ 周数（`weeknum`）卡的输入同样只来自用户原话（数值、本金 / 期数 / 每期费率、末次月经、18 位号码、日期；末次月经与出生日一样必须是不晚于今天的真实日历日，身份证卡上号码打码只露前 6 后 4），**派生值同样由 UI 推算，模型不写**：中文数字与人民币大写由 UI 按万进制与元 / 角 / 分凭证口径转写（角分全无写「整」）、每期还款与实际年化由 UI 按等本等费与 IRR 二分解算（名义年化单独标出对照）、孕周 / 预产期 / 三阶段由 UI 按 LMP + 280 天（Naegele）推算、校验位 / 出生日期 / 性别 / 省份由 UI 按 GB 11643 与内置省码表推算（校验不符不算非法，如实给「应为 X」）、ISO 周数 / 年内第几天 / 季度 / 闰年由 UI 按 ISO 8601 推算（跨年周归 ISO 周）），小费分摊（`tip`）/ 价税分离（`vat`）/ 目标分数（`target`）/ 步数换算（`steps`）/ 购买力（`inflate`）卡的输入同样只来自用户原话或计步工具结果（账单 / 小费率 / 人数、金额 / 税率 / 方向、目标 / 各项分数与权重 / 剩余权重、步数与可选身高体重、金额 / 年通胀率 / 年限；都带量级上限，超出整卡拒绝），**派生值同样由 UI 推算，模型不写**：小费 / 总额 / 每人应付由 UI 算（每人向上取整到分，AA 不找零、多收零头单独标出）、税额与不含税 / 含税价由 UI 按价税分离口径算（含税 ÷ (1+税率) 或不含税 × 税率）、剩余部分所需分数由 UI 按加权口径反推（够不到如实标出还差多少而不是给假数字）、距离 / 热量 / 楼层由 UI 按步幅 = 身高 × 0.414 与平地步行口径推算（未给的身高 / 体重按 170 cm / 60 kg 估并明示）、等价金额由 UI 按年复利折算（通胀率是假设值，脚注明示），时薪换算（`hourly`）/ 加班费（`overtime`）/ 涂料用量（`paint`）/ 热量缺口（`deficit`）卡的输入同样只来自用户原话（月薪与可选工时 / 计薪天、月薪或时薪 / 加班小时 / 类型、房间尺寸与门窗面积 / 涂布面积 / 遍数、体重 / 目标或想减的量 / 日均缺口；都带量级上限，超出整卡拒绝），**派生值同样由 UI 推算，模型不写**：时薪与日薪由 UI 按 21.75 计薪天 ÷ 8 小时的法定口径折算、加班费由 UI 按《劳动法》44 条 1.5 / 2 / 3 倍算（基数 = 月薪 ÷ 21.75 ÷ 8，直接给时薪就当基数；休息日按不能补休口径）、涂料用量与桶数由 UI 按墙面 = 2(长+宽)×高 − 门窗、用量 = 面积 × 遍数 ÷ 每升涂布面积算（缺省 12 m²/L 与 2 遍，桶数向上取整）、减到目标所需天数由 UI 按 1 kg 脂肪 ≈ 7700 千卡折算（缺口超 1000 千卡给风险提醒，未给缺口按 500 千卡估并明示）。电费（`power`）/ 停车费（`parking`）/ 瓷砖用量（`tile`）/ 体脂率（`bodyfat`）/ 订阅账单（`subscription`）同批加入（2026-11-17）：电费卡的功率（瓦）/ 每天小时 / 电价 / 台数只来自用户原话（台数 1–100 整数），耗电量与电费由 `kit-power` 的 `powerReport` 按 功率 × 台数 × 小时 ÷ 1000 算（月按 30 天、年按 365 天，电价缺省 0.6 元/度；碳排放按 0.5703 kg/度估算并明示）；停车费卡的入场 / 出场时刻是 24 小时制 HH:MM（出场早于入场按次日）、费率 / 免费分钟 / 单次封顶只来自用户原话，停车时长与金额由 `kit-parking` 的 `parkingReport` 算（先扣免费时段，再按半小时向上取整，封顶价生效单独标出）；瓷砖用量卡的面积（m²）/ 砖规格（厘米）/ 损耗率（%）/ 每箱片数只来自用户原话，片数与箱数由 `kit-tile` 的 `tileReport` 按 面积 × (1 + 损耗) ÷ 单片面积向上取整、箱数再按每箱片数向上取整（规格缺省 60×60 cm、损耗缺省 8%）；体脂率卡的性别 / 身高 / 腰围 / 颈围（女性另需臀围）/ 体重只来自用户原话，体脂率与分级由 `kit-bodyfat` 的 `bodyFatReport` 按美国海军围度公式估算、分级按 ACE 参考区间（**不是医疗诊断**，脚注明示）；订阅账单卡的订阅名 / 每次扣费金额 / 周期（周 / 月 / 季 / 年）只来自用户原话（1–8 项），年支出与月均由 `kit-subscription` 的 `subscriptionReport` 按 周 52 / 月 12 / 季 4 / 年 1 折算，条目按年支出降序展示。统计图（`chart`）/ 单位换算（`convert`）卡是**生成型内容**（数值就是模型的回答，同 Mermaid 先例；条长按最大值由 UI 归一，模型不写百分比），可以直接出卡；链接卡（`links`）的 `url` 必须是真实 http(s) 链接且只来自工具 / 搜索结果或用户原话（界面上点条目交给宿主打开）。翻译 / 食谱 / 单词 / 对比 / 行程 / 配色 / 时间线 / 代码片段 / 会议纪要 / 快捷键 / 代码对比 / 决策 / 时区（`worldclock`）/ 密码（`password`）/ Cron（`cron`）/ 语录（`quote`）/ 月历（`month`）/ 抽签（`pick`）/ 测验（`quiz`）/ 训练计划（`workout`）/ 评分（`scorecard`）/ 二维码（`qrcode`）/ 复利储蓄（`savings`）/ 正则（`regex`）/ 文本统计（`textstats`）/ 睡眠周期（`sleep`）/ 日出日落（`sun`）/ 每日代谢（`tdee`）/ 化学元素（`element`）/ 时间戳（`epoch`）卡是**生成型内容**（译文就是模型的回答、食谱来自模型知识，同 Mermaid 先例），可以直接出卡；配色卡的 hex 必须是 6 位 `#RRGGBB`（UI 上点色块复制），代码片段卡的 `code` 超长会被整卡拒绝，代码对比卡（`gitdiff`）的 `op` 只有 add / del / ctx 三种，决策卡（`decision`）的 `chosen` 必须是候选之一、占比由 UI 按权重归一（模型不写），时区卡的 `offset` 是 -12..14 的 15 分钟步进 UTC 偏移（各地时刻由 UI 按渲染时刻推算，模型不写「现在几点」），密码卡只有参数进围栏（**密码本体由 UI 在本机生成，围栏里出现密码整卡拒绝**），Cron 卡的表达式必须能被解析（触发时刻由 UI 按本机时区推算，模型不写），月历卡的 `marks` date 必须落在该月内的真实日历日（星期排版由 UI 算），抽签卡（`pick`）的候选 2–10 个不重复且**抽中结果由 UI 在本机随机抽**（围栏里出现 picked / result / winner 整卡拒绝），测验卡（`quiz`）的 q / a 都必填（答案在卡上点开），训练计划卡（`workout`）的 sets 是 1–20 的整数（总组数由 UI 累加），评分卡（`scorecard`）的 score 在 0..max 内、max 要么全部给要么全部不给（缺省 5 分制，总分与占比由 UI 算），二维码卡的 `text` 只来自用户原话或真实链接且**码由 UI 用本机编码器渲染**（解析层用同一编码器校验可编码性，编不出整卡拒绝），复利储蓄卡的本金 / 月存（元）/ 年利率 / 年限只来自用户原话（未来价值与利息由 UI 按月复利推算，模型不写），正则卡的 pattern 必须能编译（flags 只认 i/m/s/u/d 子集；匹配结果由 UI 在示例上求值，模型不写命中数），文本统计卡的 text 是用户原话或模型草稿（字数 / 词数 / 行数 / 阅读时长由 UI 计数，模型不写），睡眠周期卡的 time 是 24 小时制 HH:MM（各档建议时刻由 UI 按 90 分钟周期推算，模型不写），日出日落卡的经纬度 / 时区 / 日期是常识参数（**所有时刻由 UI 按 NOAA 太阳算法从经纬度推算**，极昼极夜由 UI 明示，模型不写「几点日出」），每日代谢卡的性别 / 年龄 / 身高 / 体重 / 活动档只来自用户原话（BMR / TDEE 与三大营养素由 UI 按 Mifflin-St Jeor 公式推算，模型不写），化学元素卡**围栏里只有原子序数**（1–118，符号 / 中文名 / 原子量 / 类别 / 周期族全部取自内置元素表，模型无从编造数据），时间戳卡的原数与单位只来自用户原话（本地 / UTC / 相对时间由 UI 按本机时区换算，模型不写「这是哪天」）。模型若已产出完整视图（例如经高德 / 百度 / 搜索 MCP），原样保留。

**渲染侧**（`shared/ui`）：

- `src/card-directive.ts` 把任务 `result` 解析成 `{ text, cards }`：围栏块之外的正文仍是普通文字；
  `weather` 沿用 `src/weather-directive.ts` 的严格校验，其余卡片各自校验字段类型与体积（≤ 32 KiB）。
  任一围栏不合法即 **整段回落正文**（不猜、不半解析）。
- 合法视图直接成为 ready 态消息：天气是 `kind:"weather"`，其余是 `kind:"card"`（带 `card.type` 与 `data`）。
  不发桥命令、不等回执。
- `App.tsx` 把正文写成 `kind: "bot"` 文字气泡，每个视图 push 一条卡片消息。
- 渲染全部用首方套件组件（`shared/components/src/kit/`）：`WeatherCard` / `MapView` / `StockCard` /
  `EventCard` / `CalendarDayCard` / `BoardingPass` / `JapaneseReceipt` / `MailCard` / `HeartRateCard` /
  `FocusTimeCard` / `ParcelCard` / `CartCard` / `TodoCard` / `CountdownCard` / `TranslateCard` /
  `RecipeCard` / `MusicCard` / `FxCard` / `WordCard` / `CompareCard` / `TripCard` / `PaletteCard` /
  `TimelineCard` / `HabitCard` / `SnippetCard` / `MeetingCard` / `SplitCard` / `ChartCard` /
  `ExpenseCard` / `GoalCard` / `ConvertCard` / `LinksCard` / `LoanCard` / `BmiCard` / `ShortcutCard` /
  `GitDiffCard` / `DecisionCard` / `SunCard` / `TdeeCard` / `ElementCard` / `EpochCard` / `AqiCard` /
  `Base64Card` / `UnitPriceCard` / `BurnCard` / `PaceCard` / `DateDiffCard` / `FuelCard` /
  `PercentCard` / `RadixCard` / `CaffeineCard` / `AgeCard` / `SalaryCard` / `WaterCard` /
  `DownloadCard` / `GradeCard` / `RatioCard` / `CalcCard` / `DiscountCard` / `PlaybackCard` /
  `EtaCard` / `DistanceCard` / `NumCnCard` / `InstallmentCard` / `PregnancyCard` / `IdCardCard` /
  `WeekNumCard` / `TipCard` / `VatCard` / `TargetCard` / `StepsCard` / `InflateCard` /
  `HourlyCard` / `OvertimeCard` / `PaintCard` / `DeficitCard` / `PowerCard` / `ParkingCard` /
  `TileCard` / `BodyFatCard` / `SubscriptionCard` / `ContrastCard` / `OneRepMaxCard` /
  `MacrosCard` / `SubnetCard` / `RoiCard`；
  组件只渲染、不取数（派生数值的例外：倒数日的剩余天数、打卡卡的连续天数、分账卡的人均与转账、
  记账卡的合计、目标卡的百分比、统计图卡的条长归一、房贷卡的月供与利息、健康指标卡的 BMI 与分级、
  决策卡的占比归一、日出日落卡的 NOAA 太阳时刻、代谢卡的 BMR / TDEE、时间戳卡的本地 / UTC 换算、
  空气质量的六档分级、Base64 的本机编解码、比价的单位价折算、消耗的 MET 推算、配速的 Riegel 预测、
  日期间隔的天数与工作日、油费的油量与费用、百分比的占比与剩余、进制的各进制表示与位宽、
  咖啡因的半衰期残留、年龄的周岁 / 生肖 / 星座、工资的税额与到手（内置月度税率表）、
  饮水的推荐量与剩余、下载的耗时与单位换算、成绩的学分加权平均、配比的按主料缩放、
  算式的白名单求值器、折扣满减的先折后满推算、倍速的耗时与省下、到达的按本机日历推算、
  直线距离的 haversine、中文数字与大写的万进制转写、分期的等本等费与 IRR 二分、
  孕周的 LMP + 280 天、身份证的 GB 11643 校验与省码、周数的 ISO 8601 推算、
  AA 的人均凑整、价税的分离、目标分数的反推、步数的步幅换算、购买力的年复利、
  时薪的 21.75 天 ÷ 8 小时折算、加班的劳动法倍数、涂料的墙面面积与桶数、热量缺口的 7700 千卡折算、
  电费的耗电量与电费、停车费的时长与金额、瓷砖的片数与箱数、体脂率的海军围度公式与分级、
  订阅的年支出与月均、对比度的 WCAG 相对亮度、1RM 的 Brzycki 推算、宏量的蛋白 g/kg 与占比、
  子网的位运算边界、回本的线性月份与各年回报率，
  都按本地口径在渲染时确定性推算）。
  地图瓦片由 UI 直接向 `tile.openstreetmap.org` 取（宿主 `nsh.json` 已放行），
  其余卡片数据都经任务结果流动。
- 卡片消息悬停有**操作扇**（「复制」与「引用」两颗，`card-text.ts` 把已校验数据转成纯文本；
  引用把转写挂成引用条，与文字气泡同一条引用链路——发送带出处、气泡内可点回原消息）；
  天气只有 ready 态出扇（同样可复制 / 引用），loading / error 态没有真数据，不出扇。
- 消息有**共用菜单**：助理气泡扇上「更多」与整行右键 / 触屏长按开同一份 `ContextMenu`，
  收编辑、复制、重新生成、多选与删除；顶栏不再有「多选删除」入口，多选从菜单进。
  贴纸、引用仍在气泡的操作扇上。
- 会话页顶栏有**只看卡片**开关（`Chat.tsx` 的 `cardsOnly`）：打开后消息流只保留卡片与 ready
  天气行，文字气泡、审批与系统行收起；切会话自动关闭，避免把新会话清空。
- 会话页顶栏有**卡片索引**（`Chat.tsx` 的 `indexOpen` / `cardIndex`）：把全量消息里的卡片与
  ready 天气收成一份最新在前的清单（不受消息流尾部窗口限制），点行跳到那张卡并短暂着色
  （复用引用跳回的 `jumpToMessage`；目标行在窗口外时先把窗口放宽再跳）。摘要复用侧栏
  `preview()`，两处文案不会漂移。面板带搜索框（摘要与卡型名同权匹配，输入 `loan`
  也能筛出房贷卡；无命中给一行空态），点面板外或关闭钮收起；没有卡片时不显示入口。
- 会话草稿按助理保留并**落盘**（`pally.drafts`）：切会话 / 切页 / 重开应用都不丢没发出去的
  半句话；写入按 400ms 防抖合并，读到存量前不落盘，读回晚于首帧时回填（现场输入优先）。
- 会话页的卡片下方挂**快捷追问 chips**（每卡型 2–3 条预设文案，点按回填输入框，不自动发送）；
  任务详情页没有 Composer，不渲染（`Messages.tsx` 的 `FOLLOW_UPS` / `Actions.compose`）。
- 右侧工作面板有**卡片一览页**（`CardsGallery.tsx`，底部「卡片」入口）：顶部分类筛选条
  （全部 / 本机取数 / 工具与连接器 / 助理生成，只过滤本页展示，上次选择记到本地
  `pally.gallery_filter`）与搜索框（按卡样名称与说明过滤，同样只影响本页；
  无命中时给一句空态而不是留三行孤零零的段标题）+ 全部卡型的展示样例 +
  「问一问」chips——点按把示例问题交给当前助理（App 关面板并发送），页面本身零业务逻辑，
  样例数据不代表任何真实任务。
- 首页没有天气小部件（C-70）。

**Web 项目交付**（ADR-0018）：`AGENT_RULES` 要求模型二选一——直接可打开的 `.html`（单文件或相对
base 的构建产物入口），或在后台启动本地 dev server（显式 `127.0.0.1` 与端口）并在最终回复给出
`http://127.0.0.1:<端口>/`。CLI 只从最终回复抽取满足回环闸门的 URL 进 `GET /v1/deliverables` 的
`dev_servers`；dev server 生命周期由 agent / 用户负责，CLI 与宿主都不托管进程。预览通道见
`ADR-0018` 与 `API_SPEC.md` §9.2 的 `previewArtifact`。

**数据真源**：任务结果里的完整卡片围栏（`task.result` 字符串；天气 / 地图 / 股市 / 汇率由 CLI 在落库前补全）。
天气专用端点 `GET /v1/weather` 与工具 `weather_fetch` 仍然不存在（`adr/ADR-0022-weather-endpoint-removal.md`）。

**不改变契约**：`task.result` 仍是字符串，`TaskView` 字段没有变化；结构化数据只经任务结果流动。

### 6.6 语音识别：平台原生（ADR-0024）

- **由谁识别**：各平台的系统能力（macOS / iOS 的语音框架、Android 系统识别器、Web 浏览器自带识别）。
  CLI 侧没有识别管线：`apps/cli/src/asr/` 与 8 条 `/v1/asr/*` 端点已删除，契约随之升到 `v4`。
- **采集**：仍由宿主原生完成（桌面 `apps/desktop/src/asr.rs` 的 `AVAudioEngine` tap → 16kHz 单声道），
  模块没有麦克风 API；麦克风与语音识别授权由系统授予，产品只报状态。
- **音频去向**：只在内存交给系统识别服务——不落盘、不写日志、不进审计正文，也不上行第三方。
- **失败语义**：权限缺失或识别失败如实报错，不自动重试、不静默切换识别来源。
- **平台差异**：Linux 没有系统级识别，那里不提供语音输入；若将来要做只能用本地小模型，
  须另开 ADR 定案，不得回落到「云端 + 用户自带 Key」。
- **老配置兼容**：`config.toml` 的 `[asr]` 段已无对应字段，加载时被忽略
  （回归测试 `Config::legacy_asr_section_is_ignored`）。
- **Keychain 残留（待定）**：早前写入的 `asr-api-key:<provider>` 具名条目**尚未清理**，
  也没有代码再读它们；是否随升级删除待定。
- **客户端现状**：两端壳已摘掉对已删除端点的调用——桌面的 `asr.rs` 采集、
  `bridge.rs` 的 `asr.*` 命令族与 `voiceStart` / `voiceStop`、iOS 的 `VoiceController.swift`
  与桥命令都删了；`shared/ui` 去掉了设置里的语音识别段与 `asr.*` 桥命令，输入框为空时按发送键
  只给 5 秒自动消失的提示「语音输入暂不可用：原生识别改造中」。**没有会 404 的死按钮。**
- **待做**：壳内接入平台原生识别（macOS / iOS 的语音框架），届时重建入口与提示文案。

### 6.7 定位：宿主原生按需取位（ADR-0043 + ADR-0044）

- **取位归属**：坐标只能由**宿主原生**取（macOS CoreLocation / iOS CLLocationManager）；CLI 与 TSX 模块
  都拿不到系统定位（NSH 没有定位 API），CLI 侧也不从 IP / 时区推断。
- **触发口径：按需一次，不跟踪**。`location_current` 工具落一条待满足的请求；壳在 2s 一拍的轮询里
  看到（原生专用端点）就取一次位回传。没有请求时不取位、不留位置历史、不做后台定位。
- **同意与开关（ADR-0044）**：系统授权框由工具请求触发——`location_current` 落请求而系统尚未授权时，
  宿主直接弹原生框并等答复，同意即取位、拒绝如实回失败码；不再要求先去设置开开关。
  设置里的「位置」是总开关，默认开、只作显式关闭用：关掉后既不取位也不弹框。
  系统授权每个 App 只表态一次，拒绝后 App 内不再重弹，需去系统设置恢复。
- **风险与披露面**：`location_current` → `location.read` = R1（在 R1 自动白名单内，自动放行留审计）。
  坐标会进模型上下文并随后续提示词发往模型供应商——这条披露面写在 [`PERMISSIONS.md` §4](PERMISSIONS.md)，
  工具描述里要求模型只在必要时调用。
- **失败语义**：未开启（显式关了总开关）/ 授权被拒 / 取不到 / 宿主没回话（15s 超时），
  四种情形分别如实表达，**不编坐标**；两种「没开启」的成因用不同码区分（`not_enabled` vs `denied`）。
- **粒度与复用**：返回纬度 / 经度 / 精度（米）+ 取位时刻；同一次会话里 30 秒内复用过一次的结果
  （同一个任务里连问两次不必各甩一次系统取位），失败结果不复用。

---

## 7. Tool Registry / ToolExecutor

### 7.1 Registry 与工具元信息

`Registry::register(runner, retryable)` 按工具名推导 `declared_risk` 并保存 `schema`、`description`、`retryable`；`register_with_floor(runner, retryable, floor)` 供插件使用，取 `max(推导值, floor)`——插件只能抬高自己工具的风险下限，不能把内建分级压下来。`declared_risk` 作为**风险下限**喂给 `Engine::evaluate_with_floor`（`max(base_risk, floor)`），策略只能上调、不能下调；实际分级仍以 `policy::BASE_RULES` 为基线。

| 工具 | 策略动作（`tool_action`） | `declared_risk`（Registry） | `BASE_RULES` 基础风险 | 备注 |
| --- | --- | --- | --- | --- |
| `read` | `fs.read` | R0 | R0 | 只读 |
| `ls` | `fs.list` | R0 | R0 | 只读 |
| `grep` | `fs.grep` | R0 | R0 | 只读 |
| `find` | `fs.find` | R0 | R0 | 只读 |
| `write` | `fs.write` | R1 | R1 | 可逆本地写入 |
| `edit` | `fs.edit` | R1 | R1 | 可逆本地编辑 |
| `bash` | `shell.exec` | R2 | R2 | 声明与基础分级一致；命中敏感/不可逆词再上调 R3 |
| `echo` | `echo`（无匹配） | R1（默认分支） | 无匹配 → R1 | 离线冒烟用，无副作用 |
| `soul_note` / `project_note` | `soul.write` / `project.write` | R1 | R1 | **任务级工具**：构造时钉住当前助理 / 项目，不在全局 `Registry`（`Runtime::task_scoped_tools` 是唯一真源）；与内建同管线（hook 准入 + `execute_admitted` 记账） |
| `mail_list` / `mail_read` | 同名（`BASE_RULES` 无匹配） | R0 | R1（无匹配默认） | 最终风险 = `max(基础 R1, 声明下限 R0)` = **R1**；动作名不在 R1 自动白名单（`fs.write` / `fs.edit` / `connector.read`）内，故默认需确认，除非有匹配授权 |
| `mail_send` | 同名（`BASE_RULES` 无匹配） | R2 | R1（无匹配默认） | 对外通信；声明下限把 R1 抬到 **R2**，审计原因里注明「工具声明下限 R2」 |
| `mcp__*` | `mcp.call` | 无元信息（外挂） | R2 | 外部工具副作用宿主不可知，逐次确认；无元信息 → 按不可重试处理 |

### 7.2 `Executor::execute` 的固定顺序

1. 取 runner：`execute` 按工具名回 `Registry`（未注册 → `Error::tool(..., "工具未注册")`）；`execute_with` 由调用方给出 runner 并要求名一致。直调（`pally tool`）与批准后执行（`execute_approved`）按 `Runtime::runner_for` 解析：任务级工具优先，其次注册表。
2. `validate_params` 按 runner 的 schema 校验参数（只校验形状、不改写参数；schema 编译不过按「无法校验」放行并 warn）；不合即 `Err`，**不落 `tool_started`**。
3. 构造 `Action`（`action` 覆盖或按工具名推导、`resource`、`params`）。
4. `policy.evaluate_with_floor`（带工具声明的风险下限），并把结果写成 `policy_evaluated` 事件（含 risk / allowed / reason / `policy_version` / `grant_id`）。路径越界（`fs_boundary_violation`）直接拒绝，**不能通过审批放行**。
5. 不允许执行时：
   - `needs_approval` → `approvals.request`（同一绑定且未决时复用，避免刷屏）+ `save_pending_exec` → 返回 `WaitingApproval`。
   - 否则 → 返回 `Denied`（根本不允许，不是审批）。
6. 「结果未知」守卫（§8）：工具声明不可重试、且上一轮同参调用留下 `unknown:` 标记时，升级为人工确认（风险不低于 R2），落 Note 说明原因。
7. `bump_step_seq` 递增步序，计算幂等键并查 `idempotency` 表；命中则直接返回缓存文本（`from_cache = true`，策略事件仍落库）。
8. 追加 `tool_started` 事件（与策略判定同事务批量落库；只含 `tool`、`idempotency_key`、`params_hash`，不含明文参数）。
9. 调用 `runner.run`（带上取消信号）。
10. `idempotent_record` 记下结果文本；清除该工具的 `unknown:` 标记。
11. 追加 `tool_finished` 事件（含 `ok`）。
12. `outcome.is_error` 时返回 `Error::tool`。

### 7.3 幂等键

- 形式：`{task_id}:{step_seq}:{params_hash}`（`tools/mod.rs` 中 `Executor::execute` 与 `execute_approved` 都是这个形式）。
- `step_seq` 由 `Store::bump_step_seq` 在每次执行前递增，因此同一任务内**每次工具调用**的键都不同。
- `params_hash`：`policy::Action::parameters_hash()` = SHA-256(`action` + `0x00` + `resource` + `0x00` + `canonical_json(params)`)，十六进制。
- `canonical_json`：对象键递归排序后的紧凑 JSON，保证「同一语义 → 同一哈希」。
- 注意：`Task::idempotency_key()` 返回的是两段式 `task_id:step_seq`，**不是** `Executor` 使用的键，不要混用。

### 7.4 审批通过后的执行

`Executor::execute_approved` 的校验顺序：

1. 审批请求必须存在。
2. `status` 必须为 `Approved`，否则报「未批准」。
3. `params_hash` 必须与当前动作一致，否则报「参数已变化：审批失效，必须重新请求」。
4. 复核有效期：已过 `expires_at` 时把审批置 `expired`、落一条 Note，并报「批准后未在有效期内执行，必须重新请求」。
5. 再按 runner schema 校验一次参数（纵深防御：`execute_approved` 也是对外入口）。
6. 仍走幂等查重、`tool_started` / `tool_finished` 审计；但**跳过策略闸门**（已经人工批准），也**不套**「结果未知」守卫。
7. 执行结果不回写审批状态；审批本身在决定时已封存。

终端路径 `pally approval grant` 与 IPC `POST /v1/approval/decide` 都走 `Runtime::approve_and_resume` → `execute_pending_approval`。`pending_exec` 在执行前**不摘除**：先按 `approval_id` 查同名 durable 步骤，状态是崩溃分界的唯一依据。

- 没有步骤：副作用尚未派发。任务若处于 `interrupted`，此时才转回 `running`，随后 `execute_approved` 先落 `dispatched` 步骤再真正调用工具。
- `completed` / `failed` + 已知结果：只幂等清理 `pending_exec`，不再派发；重复批准不会制造无执行体的 `running`。
- `dispatched` / `uncertain`：副作用结果未知，**绝不重放**；审批不恢复任务，只留 `task.inbox.required_action = reconcile`，由 `pally task reconcile <step> [--applied]` 人工对账。

执行成功后把工具结果写回 session 并回灌给模型，通过 `continue_task` 续跑原任务（下一步再触发审批会重新停在 `waiting_approval`）。过期或已拒绝的审批不恢复任务，只作废待执行请求。

### 7.5 设计口径与实现落点

| 要求 | 代码落点 | 现状 |
| --- | --- | --- |
| Schema 校验 | `Registry` 保存 `schema`；`build_tool` 把它交给 octet 作为工具 schema；`tools::validate_params` 在 `Executor::execute` / `execute_approved` 入口按 runner 的 schema 校验参数 | 成立：Agent Loop 路径由 octet 按 schema 校验，直调与批准后执行两条对外入口由 `Executor` 自己校验（`jsonschema` 0.18）；只校验形状不改写参数；schema 本身编译不过按「无法校验」放行并 warn |
| Policy 前置 | `Executor::execute` | `pally tool`、`Runtime::exec_tool`、`execute_approved` 成立（直调路径） |
| Policy 前置（Agent Loop） | octet 准入钩子 `engine::PolicyHook::before_tool_call`（ADR-0047） | 成立：判定（`policy::Engine` + `declared_risk` 下限）在 hook，`policy_evaluated` 照落；需审批时 in-flight 等待（批准同 run 续跑、拒绝转 `rejected` 并中止 run、过期回 `running`）；记账（幂等 / run-step / 审计）经 `ToolBridge` → `Executor::execute_admitted` |
| 幂等键 | `Executor` + `idempotency` 表 | 成立（键见 §7.3，按步序区分） |
| 审计 | `task_events` | 成立：`policy_evaluated` / `tool_started` / `tool_finished` |
| 审批后真正执行 | loop 路径 = hook 唤醒后 `ToolBridge` 执行；直调路径 = CLI `approval grant` / IPC `approval.decide` → `execute_pending_approval`（`pending_exec`） | 两条路径并存（§2.4）；loop 路径的等待是 in-flight，不落 `pending_exec`（hook 在请求时清同 id 残留） |
| `retryable` | `ToolSpec.retryable` | 被消费：决定「结果未知」后能否自动放行同参重放（§8），不驱动自动重试循环 |
| `declared_risk` | `ToolSpec.declared_risk` | 被消费：作为风险下限喂给 `Engine::evaluate_with_floor` |

### 7.6 外部工具：MCP

决策与理由见 `adr/ADR-0012`（传输与协议面结论由 `adr/ADR-0012` 取代）。代码落点：`src/mcp/mod.rs`（客户端）+ `tools::Registry::set_extern_source`（懒加载挂载）。

| 项 | 实现 |
| --- | --- |
| 配置 | `<data_dir>/mcp.json`，键 `mcpServers`（与 Claude / Cursor 同形）；文件不存在 = 不启用。`command`(stdio) 与 `url`(HTTP) 二选一，设置页「MCP」分段可增删改与测试连通（`GET /v1/mcp/servers` 等，见 `API_SPEC.md` §5） |
| 传输 | stdio + 换行分隔 JSON-RPC，或 Streamable HTTP（POST JSON-RPC，响应 JSON / SSE，`Mcp-Session-Id` 会话保持）；协议版本 `2024-11-05`，复用已有 `reqwest`（ADR-0012） |
| 协议面 | `initialize` → `notifications/initialized` → `tools/list` / `tools/call` + `resources/list` / `resources/read` / `prompts/list` / `prompts/get`（四个能力工具同路进 Executor）；server→client 的 `sampling` 明确回 `-32601` |
| 工具名 | `mcp__<server>__<tool>`：非字母数字一律转 `_`，**不截断**（provider 侧名字上限由工具名本身承担）；`tools::tool_action` 把它映射为 `mcp.call` |
| 风险 | `BASE_RULES` 里 `mcp.call` = **R2**：外部工具能干什么宿主不可知，不按 server 自报的 `readOnlyHint` 降级 |
| 加载时机 | 懒加载：`Registry::get` / `all` / `names` 首次被调时才 spawn，`pally task list` 不会起子进程；单个 server 起不来只记 warning。`pally serve` 启动时在阻塞线程池里预热一次工具集，避免首笔调用把 async 路径钉住 |
| 超时 | 单次请求 60s，超时报错，不自动重试 |
| 结果映射 | 只拼 `content` 里的 `text` 块；非文本块留在 `details`；`isError` → `ToolOutcome.is_error` |

**安全闭环**：通过 octet 准入钩子（ADR-0047），模型在 `pally run` / `run_task` 里调用的 `mcp__*` 工具同样强制过判定。因 `mcp.call` 定为 R2，模型发起 MCP 工具调用时会停在审批闸门（in-flight 等待，§7.5），待用户在终端或原生 UI 批准后方才执行。

**验证路径**（不依赖模型）：`pally mcp list` 打印已连接 server 的工具；设置页「测试」按钮走 `POST /v1/mcp/test`，真连一次并列出 tools。

### 7.7 技能（全局 Skill 指令包）

代码落点：`src/skills.rs` + `runtime::system_prompt(data_dir)`。存储 `<data_dir>/skills.json`
（`[{id,name,instructions,enabled}]`），设置页「技能」分段经 `GET /v1/skills` 等端点增删改启停
（见 `API_SPEC.md` §5）。启用的指令在拼系统提示词时追加到 `AGENT_RULES` 之后，总量上限 16 KiB；
**只影响模型看到的文字**，不注册工具、不改 `BASE_RULES`、不碰审批与任务状态机。技能正文是用户
本机数据，不落日志正文。文件不存在 / 坏数据按空列表处理，不改变默认行为。

---

## 8. 幂等与副作用

| 概念 | 实现 | 现状 |
| --- | --- | --- |
| 幂等键 | `task_id:step_seq:params_hash`（§7.3） | 稳定；每次工具调用 `bump_step_seq` 递增，按步骤区分 |
| 重复调用拦截 | `idempotent_lookup` 命中直接返回缓存文本 | 成立 |
| 结果记账 | `idempotent_record(key, tool, outcome.text)` | 工具**自报失败**（`is_error`）也写入——那是已知结果，失败文本同样会被缓存 |
| 结果未知 | runner 返回 `Err`（传输失败 / 取消 / 崩溃）：**不记幂等结果**，但落 `tool_finished ok=false` + Note；工具 `retryable=false` 时另落 `unknown:{task}:{tool}:{hash}` 标记（`idempotency` 表，不含 step） | 成立：下一次同参调用在 `Executor::execute` 放行路径上升级为人工确认（审批闸门，≥ R2）；拿到已知结果即清标记；`execute_approved` 不套该守卫 |
| 未知结果状态 | `ExecOutcome` 只有 `Done` / `WaitingApproval` / `Denied` | **没有「未知」态**：未知结果以 `unknown:` 标记 + 审批升级表达（与 `ARCHITECTURE.md` §3.4 一致），不建模为独立状态 |
| 自动重试 | 无重试循环 | `retryable` 只用于「结果未知」后的放行/升级判定，不驱动重试 |
| 外部不可幂等 | 无独立标记 | 用 `retryable = false` 表达：`Runtime::build_registry` 把内建工具与 `echo` 注册为可重试，`mail_*` 与 MCP 外挂工具不可重试 |

结论：在 Executor 路径（包含终端调用、IPC 直调与 Agent Loop）上，相同幂等键不会重复执行；「结果未知」不会被静默重放——可重试工具照常放行，不可重试工具转人工确认。重试策略本身（按 `retryable` 自动重试）不存在。

---

## 9. 崩溃恢复

### 9.1 两层存储，各回答一个问题

| 层 | 载体 | 单位 | 回答什么 | 详细 schema |
| --- | --- | --- | --- | --- |
| 业务状态与审计 | `<data_dir>/pally.db`（SQLite） | 任务 | 该不该执行、执行过什么、谁批准的 | `DATA_MODEL.md` |
| 执行连续性 | `<data_dir>/sessions/<task_id>.jsonl` | session | 崩溃后恢复到哪一帧 | `DATA_MODEL.md` |

两者不可合并：session 保「不丢」，Task/Event 保「不越权」（ADR-0006）。

### 9.2 启动恢复

1. SQLite 打开后跑迁移：`PRAGMA user_version` 记录版本，`MIGRATIONS` 数组**只追加、不改历史**（新增迁移只能 push 到数组末尾）。
2. 过期审批先清理（§4.4）。
3. 仍处于 `running` 的任务转 `interrupted`；`waiting_approval` 保留。Run/Step 同时核对：`dispatched` 步骤有幂等结果即提交，读与明确幂等写回到 `prepared`，其余写转 `uncertain`，Run 进入 `waiting_user`。
4. 不自动调用 `run_task`，不自动重放任何副作用；`pally task resume` 只接受满足安全条件的 `interrupted` 任务。

### 9.3 Session 的落盘与恢复

- 路径：`<data_dir>/sessions/<task_id>.jsonl`，文件名即任务 id。
- 不存在时 `JsonlSessionStorage::create` 写入 `JsonlV4Header { version: 4, id: task_id, ... }`。
- 已存在时 `JsonlSessionStorage::load`：重放已提交记录，并由 harness 修复撕裂的尾帧（torn tail repair）。
- `append_transcript` 的写入顺序是「先用户、后模型输出」：`run_task` 在驱动 Agent Loop 之前先把用户 prompt 落盘，因此崩溃后至少能恢复「问过什么」。
- 用户消息以 `append_message` 写入；助手消息作为自定义条目 `pally.transcript` 写入（`role` + `text`）。
- `Sessions::read_transcript` 按 `OldestFirst` 读回 user / assistant 文本（含 `pally.transcript`），供 `task.continue` 注入历史。
- 每条 append 独立提交，不会出现半截消息。
- `Sessions::remove` 删除整份 JSONL（幂等）；只有**终态任务**允许清除，`running` / `waiting_approval` / `interrupted` 拒绝（会话是崩溃恢复单位）。

### 9.4 恢复语义的边界

- `Runtime::run_task` 对 `queued` 与 `interrupted` 都会先转 `running`，然后**重新打开 session、再次追加同一条用户输入、整轮重跑 Agent Loop**。
- `engine::run`（`run_task` 路径）每次都用新的 `pally-<uuid>` 作为 `AgentBuilder` 的 session id；**崩溃重跑不会注入历史**，仍是「同一 prompt 重来」。
- 对话续跑走独立路径：`task.chat` / `task.continue` → `Runtime::continue_task` → `engine::run_continue`，读取 `Sessions::read_transcript`（user / assistant 文本）后与新消息一起作为初始 transcript 注入（不新增状态转移边，任务保持非终态并复用同一行）。
- 重跑时副作用不会重复：所有工具调用都经 `Executor`，幂等键按步序区分（§7.3、§8）。
- 安全续跑不再因「已完成过非幂等写」永久拒绝：已确认结果（幂等记录或人工 `confirmed_applied`）是完成证据，`uncertain` 与未决审批才是硬阻断。`can_resume_run` 与 `task.inbox` 共用同一判定。
- `pally task resume` 只做 `interrupted → running` 的状态转移，不会自己启动执行；CLI 没有把已存在任务重新送入 `run_task` 的子命令。
- 审批执行前崩溃：批准决定已封存，但 durable 步骤决定后续动作。已派发/结果不明的步骤由 `pally task reconcile <step> [--applied]` 对账；`--applied` 留 `confirmed_applied` 证据（不伪造工具输出），不带则按未生效记失败。对账后 Run 回到 `failed`，人工 `resume` 才继续。
- 运行时没有显式的 pending 队列恢复入口：octet `Session` 保证崩溃后能从最后提交帧读回历史，但 Pally 仍按「不重放未知副作用」处理未完成任务（`task resume` 由人工触发）。

### 9.5 对话任务的分组、命名与清除

- **分组判定在 CLI**：`POST /v1/task/chat` 按 `bot:<id>:` 前缀找 `queued` / `running` 任务；`Runtime::classify_message` 用模型判定「延续 / 新任务」，判定结果落审计 note。离线 / 缺 Key / 模型失败回落确定性规则（最近一条同 bot 的可续任务），不阻塞消息。
- **续跑**：命中已有任务 → `Runtime::continue_task`：同一 `tasks` 行、同一 session；`queued` 先转 `running`。`waiting_approval` / `interrupted` / 终态任务拒绝（审批闸门与人工恢复不能被续跑绕过，也不新增状态转移边）。
- **摘要命名**：新任务首轮成功后 `Runtime::summarize_title` 用模型生成 ≤20 字任务名，保留 `bot:<id>:` 前缀（三端靠它绑定会话），原名写入审计 note；faux / 失败保持 `create_task` 的 prompt 前 40 字缺省名。
- **清除会话**：`pally task clear-session <id>` 与 `POST /v1/task/session/clear` 共用 `Runtime::clear_task_session`；只允许终态任务，删 JSONL 但保留任务行 / 审计 / 状态。

---

## 10. 并发与调度

- **单进程单实例**：`Store` 内部是一个 `rusqlite::Connection` + `Mutex`，所有数据库操作串行化。
- **`queued` 不是队列**：`create_task` 只插入 `queued` 并写 `task_created`；`run_task` 把它转 `running`。**没有后台 worker 去「领取」`queued` 任务**——`POST /v1/task/create` 创建的任务会一直停在 `queued`，直到有调用方触发 `run_task`。
- **DAG 准入调度器（ADR-0009）**：`apps/cli/src/runtime/scheduler.rs`——`tick()` 遍历有父依赖的任务，做**准入判定**（依赖满足才准入）与**失败传播**（上游 `failed` → 子 `failed`，`timed_out` → 子 `failed`，`cancelled` → 子 `cancelled`，`interrupted` 不传播；已是终态的子任务不覆盖），`is_admissible()` 供 `run_task` 的准入闸门与 `task/graph` 查询。它**不是** worker 队列：不领取任务、不起线程、不做并发限流；准入只解除「等上游」这一阻塞，审批闸门照旧。
- **`run_task` 的前置闸门**：DAG 准入（未满足即拒绝，不进入 Agent Loop）→ 状态转移。插件准入已下线（ADR-0014），不再有这道门。
- **`serve` 的并发模型**：`POST /v1/task/run` 创建任务后 `tokio::spawn(rt.run_task(...))`，每个请求一个后台任务；**没有队列、没有并发上限、没有背压**。
- **取消**：`run_task` 注册 `CancellationToken` 到 `Runtime::signals`，`cancel_task` 据此真正中止运行中的 agent（不只改 DB 状态）；工具执行读同一信号。
- **步数与墙钟上限**：`max_steps`（默认 24）在观察器里计数，超限即取消并标记 `step_limit_hit`（任务转 `failed`，落 Note）；`task_timeout_secs`（默认 900，`0` = 不限）用 `tokio::time::timeout` 包住执行，超时转 `timed_out`，`RunCleanup` 同步清掉 signal / steering，避免残留运行态。后台任务的事件泵积压以 `LoopEvent::Note` 落 `task_events`，收尾等待事件泵排完存量，不再用固定 2s 超时截断 transcript。
- **不要把它当承诺**：在实现持久队列、并发限流与背压之前，不要对外描述并发能力或任务时限保证。

---

## 11. 配置

### 11.1 路径

| 项 | 位置 |
| --- | --- |
| 数据目录 | `~/.pally`（`HOME` 缺失时回落 `.`） |
| 配置文件 | `<data_dir>/config.toml` |
| SQLite | `<data_dir>/pally.db` |
| session | `<data_dir>/sessions/` |
| IPC 发现文件 | `<data_dir>/ipc.json`（0600，含地址、token、`contract_version`） |
| 实例密钥 | `<data_dir>/ipc.key`（0600，32 字节 hex） |
| 实例锁 | `<data_dir>/ipc.lock`（0600，`flock` 独占：同一数据目录只允许一个 `serve`） |
| MCP server 配置 | `<data_dir>/mcp.json`（见 §7.6；不存在 = 不启用） |

数据目录在 `validate()` 里按 0700 建（库里有任务正文与会话 JSONL）。

### 11.2 `config.toml` 支持的键

| 键 | 类型 | 默认值 | 作用 |
| --- | --- | --- | --- |
| `model_provider` | string | `anthropic` | 模型 provider（`anthropic` / `openai` / `openai-compatible` / `faux`） |
| `model_id` | string | `claude-3-5-sonnet-latest` | 模型 id |
| `model_base_url` | string | 空 | 自定义端点；空 = provider 官方默认端点 |
| `bind` | string | `127.0.0.1:0` | 本地 IPC 监听地址；`0.0.0.0` / `[::]` 会被拒绝 |
| `max_steps` | int | `24` | 单任务工具步数上限（`run_task` 观测器强制） |
| `task_timeout_secs` | int | `900` | 单任务墙钟上限（`0` = 不限） |
| `log_body` | bool | `false` | 是否把工具输出全文与 assistant 回复全文落 debug 日志 |
| `retention_days` | int | `30` | 事件与幂等记录保留期（`pally serve` 每天清理一次，启动即清一次） |
| `relay` | string | 空 | Relay 基址；空 = 不出站 |
| `[proactive]` | table | `enabled = false`；`notify_approvals` / `notify_tasks` 默认 `true` | 主动服务开关、轮询间隔（`pally serve` 常驻轮询，实际取 `max(配置值, 30)` 秒）、免打扰窗口（UTC 小时）、每小时通知上限、摘要合并、`mail_watch` 白名单；`notify_approvals` / `notify_tasks` 随 `notifications/pending` 下发给宿主，决定审批 / 任务通知弹不弹（设置页可改，写入后即时生效） |
| `[plugins]` | table | 空 | **已下线**（ADR-0014）：字段仅为兼容旧配置保留，没有可启用的插件 |

`save_model_selection` 只改写 `model_provider` / `model_id` / `model_base_url` 三行，其余行（含注释）原样保留；密钥不会写进 `config.toml`。

**常驻循环的 panic 口径**：`proactive` 轮询、`browser::watch`、`desktop::watch` 每轮各套一层 `util::fenced`
（`catch_unwind`）——单轮 panic 记一条 `error` 后继续下一轮（睡在闸门外，不空转刷日志）。此前这些循环跑在
`tokio::spawn` 里，一轮 panic 只杀掉任务本身，用户看到的是「观察面自己没了」而日志里什么都没有。锁的取用
统一走 `util::lock`：中毒也接着用（锁后是普通 map / 计数器 / 标志位），不让一次故障放大成连锁故障。
API 侧另有一层最外层 `catch_panic`，见 `API_SPEC.md` §7 的 `internal` 行。

**观察循环的安装探测**：`browser::watch` 在 PATH 上找不到 `agent-browser` 时不起进程，每 30 秒复查一次路径
（`util::which`，只查路径）——一次失败的 spawn 照样要走完建管 / fork / exec，按 2 秒节奏空试就成了没装该工具的
机器上 `pally serve` 空闲时最贵的单项开销。`desktop::watch` 只在 120 秒内有过 agent-desktop 调用时才 spawn，不受此影响。

### 11.3 环境变量

`PALLY_DATA_DIR`、`PALLY_WORK_DIR`、`PALLY_MODEL_PROVIDER`、`PALLY_MODEL_ID`、`PALLY_BIND`、`PALLY_MAX_STEPS`、`PALLY_RETENTION_DAYS`、`PALLY_RELAY_URL`；日志过滤用 `PALLY_LOG`。

`PALLY_SECRET_BACKEND=memory`：**强制使用进程内内存后端**，不访问 Keychain。
用于**无头环境**（容器 / SSH / 无 GUI 会话）——这类环境里 Keychain 读取可能既不返回条目也不立即报错，而是**阻塞等待系统授权**（`pally secret check` 会挂住）。
安全口径不变：内存后端不落盘、退出即失效，日志记一条 warn。生产环境不要设置它。

### 11.4 实际优先级（以代码为准）

`Config::load` 的顺序是：

1. 内置默认值
2. `--data-dir`（若提供）
3. `PALLY_*` 环境变量
4. `config.toml`
5. `validate()`（拒绝公网 bind、创建数据目录与 session 目录）

`--work-dir` 不在 `Config::load` 里，而是在 `cli/mod.rs` 中最后覆盖。因此：

- `config.toml` 会在环境变量**之后**加载，同名键由文件覆盖环境变量。
- `PALLY_DATA_DIR` 会覆盖 `--data-dir`。

这与 `config.rs` 顶部注释声明的「命令行参数 > 环境变量 > `config.toml` > 内置默认值」**不完全一致**。本文按代码记录；若要改成注释所述优先级，需要调整 `load` / `load_file` 的调用顺序。

---

## 12. 日志与脱敏

- `cli/mod.rs::init_tracing` 用 `PALLY_LOG` 作 `EnvFilter`，缺省 `pally=info,warn`。
- 所有输出经 `logging::RedactingMakeWriter` 写到 stderr；该 writer **按行缓冲**，在写出前调用 `secret::redact`，因此 `panic` 与第三方库日志也会被覆盖（这是选择 writer 而不是 Layer 的原因）。
- `redact` 的判定（两层）：
  1. 认证方案词（`Bearer` / `Basic` / `Token` / `Authorization:` / `apikey` / `api_key`）之后的**一个 token** 一律替换为 `<redacted>`，不看长度与字符集；`NAME=value` 形式且 `NAME` 形如密钥名（`*API_KEY`、`*_KEY`、`*_TOKEN`、`*_SECRET`、`*PASSWORD`、`KEY`、`TOKEN`）时值一律脱敏。
  2. 形状像密钥的独立 token：`sk-` / `sk_` / `ghp_` / `xai-` 前缀，或长度 ≥ 24 且全为 `[A-Za-z0-9-_]`，且长度 ≥ 8。
- Secret Store 后端只有两种：OS Keychain（`keyring`）与进程内内存降级；降级会打 `warn`。
- 事件表默认只落 id、`seq`、哈希与结构化摘要：`tool_started` 存 `params_hash` 而非明文参数；`note` 存错误摘要（`log_body` 关闭时截 200 字）。
- `log_body` 开启时：`Executor::run_audited` 把工具输出全文落 debug 日志；`Runtime::run_task` 落 assistant 回复全文、错误 Note 不截断。默认关闭，正文不进日志（NFR-PRIV-1）。
- `EventKind::AgentMessage { role, preview }`（`preview` 截 200 字）由 `POST /v1/task/run` 的观察者在每条完整消息落定时写入；`pally run` 不写该事件。

---

## 13. 当前实现状态

### 13.1 状态总表

| 范围 | 状态 | 依据 |
| --- | --- | --- |
| P0.1 / P0.1b（CLI 骨架 + `loop/` + Task Store；Session + JSONL + 崩溃恢复） | 已实现 | `apps/cli/README.md`；`ROADMAP.md` §1.1 |
| P0.2–P0.8（状态机 + 审批闸门；Policy/Approval；Tool Registry/Executor + 幂等；Model Gateway；Secret/日志脱敏；Event/Audit；IPC + 契约 v1） | 已实现 | `apps/cli/README.md`；`ROADMAP.md` §1.1 |
| P0.9–P0.13 + 平台控件（Kit 组件）（宿主壳、原生高风险界面、模型配置导入） | CLI 侧与壳侧已实现；逐端验收结论见 `MATRIX.md` | `docs/MATRIX.md`；`ROADMAP.md` §1.1 |
| P1.1 控制面（D1 设备 / 票据 / 心跳 / 公钥） | 已实现并已部署到 Cloudflare（D1 `pally-control` + Worker `pally-server`） | `apps/server/src/index.ts`、`schema.sql`、`wrangler.toml`、`DEPLOYMENT.md` §5 |
| P1.2 数据面（TunnelDO + agent 出站 + E2E 加密 + WS 桥接） | 已实现并已部署到 Cloudflare | `apps/server/src/tunnel.ts`、`apps/cli/src/relay_agent.rs`、`e2e.rs`、`PROTOCOL.md` |
| P1.3 连接恢复（sync 游标 + 退避 + 在途重放） | 已实现 | `store`（`sync_cursors` 表）、`reconnect.rs`、`tunnel.ts` `replayPending` |
| P1.4 / P1.5 主动服务（流水线 + 建议卡 + 免打扰/分级/摘要） | 已实现 | `apps/cli/src/proactive.rs`、`shared/ui` 建议段、`ROADMAP.md` §2.1 |
| P1.6 跨端验收矩阵 | 已完成；逐端结论见 `MATRIX.md` | `docs/MATRIX.md` |
| P1.7 用量记账与成本基线 | 用量记账、`pally usage`、`/v1/usage`、`pally cost model` 已实现；真实账单未导出，NFR-COST-1 未验收 | `usage_records`、`COST-MODEL.md` §4、`ACCEPTANCE-RUNBOOK.md` §4.2 |
| P1.8 托管部署 | 导出 / 导入已实现；Managed 灰度（托管形态 + 计费）未开始 | `Store::export_data`、`pally port`、`DEPLOYMENT.md` §5 |
| P1.9 签名下发 | 发布链与设备端验签接线已实现；真机装包与吊销演练未验 | `apps/desktop/src/packages.rs`、`apps/mobile/Pally/TrustedPackages.swift`、`DEPLOYMENT.md` §9、`ACCEPTANCE-RUNBOOK.md` §3 |
| P1.10 沙箱限额分档 | 已实现 | `apps/desktop/src/limits.rs`、`apps/mobile/Pally/HomeViewController.swift` |
| P1.11 插件边界 | 已下线（ADR-0014）；能力扩展走 MCP（ADR-0012） | `plugin/` 代码待清理 |
| P1.12 外围连接器 | 进行中：天气（模型经搜索产出结构化围栏，专用工具/端点已移除，ADR-0022）/ 照片 / 音乐 / 备忘录 / 心情←HRV / 静息心率 / 睡眠 / 消费已落；余项见 `ROADMAP.md` P1.12 | `shared/ui/src/weather-directive.ts`、`runtime/mod.rs`；`shared/ui/COMPAT.md` C-70 |
| Connector Host（独立目录） | 无独立 `connectors/` 目录；连接器能力由 `tools/`（mail / reminders / calendar）承担，并经 `connector/*/list` 端点上浮 | `apps/cli/src/tools/` |
| Federation（跨 Bot） | 已实现：Ed25519 身份 + 信封 + 防重放 + 字段白名单 + 许可/规则 + 回执 + 编排 | `apps/cli/src/federation/mod.rs`；`docs/MULTI_AGENT.md` |
| `grant.*` 对外接口（授权与撤销） | **不新增该方法族**：范围有限、可撤销、有期限的授权由 `federation.rule` / `federation.permit` 提供（判定见 `federation::authorize_share`），入口是 CLI 与原生面板 | `API_SPEC.md` §4；`PERMISSIONS.md` §9 |
| 订阅权益闸门（ADR-0016） | 已实现：服务端会话鉴权权益查询 + CLI Free / Paid 收紧任务创建 + 收银台跳转地址端点；真实支付联调待商户凭据 | `apps/server/src/billing.ts`、`apps/cli/src/plugin/mod.rs`、`API_SPEC.md` §4 |
| 「教它一个任务」演示录制（ADR-0029） | 已实现：录制窗口 → `tool_started` 工具序列 → 技能草稿 → 用户确认后 `skills.save` 落盘 | `apps/cli/src/skills.rs`、`shared/ui/COMPAT.md` C-109 |
| 本机 API 限流 | 已实现：1 秒 120 次固定窗口、按 `x-pally-token` 分桶 | `api::server::rate_limit`、`PERMISSIONS.md` R-7 |
| 本地 IPC 的 UDS 监听 | 已实现：`--bind` 给 `/` 开头路径时起 0600 socket 转发到 loopback TCP，`ipc.json` 带 `uds` 字段；宿主壳仍读 `addr` | `api::server::serve`、`API_SPEC.md` §2 |
| MCP 双传输与能力消费 | 已实现：stdio / Streamable HTTP，`resources` / `prompts` 以工具进 Executor，`sampling` 明确回错（ADR-0012） | `apps/cli/src/mcp/`、`API_SPEC.md` §4 |
| 旧 rpi 生态扩展（cdylib） | **已由原生能力替代（ADR-0046 / ADR-0047）**：cdylib 宿主与 `build.rs` 插件管线已删（2026-11-19 清理批）；`todo` / `goal` / `plan_mode_*` / `ask_user` 以 Pally Kit 内建件回归（`loop/kit.rs`），`delegate_task` 由 octet 原生 V2 委派（六协作工具）替代，`webfetch` 语义由 MCP 承担；`/v1/ask/*` 以 AskHub 形态回归 | `loop/kit.rs`；`runtime/ask.rs`；`docs/adr/ADR-0047` |
| Relay / `apps/server` 数据面 | 已实现（Cloudflare edition，真云已部署） | `docs/PROTOCOL.md`；`apps/server/src/tunnel.ts` |

### 13.2 实现边界（代码事实，不是承诺）

| # | 边界 | 影响 | 代码依据 |
| --- | --- | --- | --- |
| E1 | 无持久队列、无并发上限、无背压 | `queued` 任务不会被自动领取；`serve` 的并发随请求增长 | `runtime/mod.rs::create_task`；`api/server.rs::task_run` |
| E2 | `ExecOutcome` 无「未知」态 | 未知结果靠 `unknown:` 标记 + 审批升级表达，不是独立状态 | `tools/mod.rs::ExecOutcome` |
| E3 | 无自动重试循环 | `retryable` 只影响「结果未知」后的放行/升级 | `Registry::is_retryable`；`Executor::execute` |
| E4 | 崩溃重跑不注入历史 | `run_task` 重跑仍是「同一 prompt 重来」；对话续跑（`task.continue`）才读回 transcript 并注入 | `loop/mod.rs::run` / `run_continue`；`runtime/mod.rs::continue_task` |
| E5 | 本地 IPC 默认 loopback TCP；UDS 路径起 0600 socket 转发到 loopback TCP | 口径见 `PRD.md` §6.3，落地见 `API_SPEC.md` §2 | `config.validate`；`api/server.rs` |
| E6 | `pally task resume` 只改状态 | 恢复后需重新触发执行（无 CLI 子命令直接重跑） | `runtime/mod.rs::resume`；`cli/commands/task.rs` |
| E7 | MCP 懒加载首调可阻塞至 60s | `pally serve` 启动预热一次规避首笔调用阻塞 | `mcp/mod.rs`；`api/server.rs` 预热 |
| E8 | 插件准入已下线（ADR-0014） | 不再有插件准入这道门；创建与运行的闸门只剩策略、审批与 DAG 准入 | — |

这些边界是**代码事实**，用于划清「设计口径」与「能保证什么」；收敛方向由 `ROADMAP.md` 与 `TESTING.md` 的用例决定，不在本文单方面承诺。
