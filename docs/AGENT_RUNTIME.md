# AGENT_RUNTIME — Agent 运行时实现地图与 `rpi` 边界

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-AGENT-RUNTIME |
| 版本 | v0.1.5-draft |
| 状态 | 草案 |
| 首次成文 | 2026-10-24 |
| 最近更新 | 2026-11-02 |
| 上游依据 | `PRD.md` v0.10.0-draft §4.1–§4.5、§8；`ARCHITECTURE.md` v0.12.0-draft §1.1、§3.1–§3.5；`TECH_STACK.md` v0.3.0-draft §1；`ROADMAP.md` v0.23.0-draft §1.1；`adr/ADR-0002` v0.2.0-draft；`adr/ADR-0006` v0.3.0-draft；`apps/cli/README.md` |
| 下游文档 | `API_SPEC.md`（端点级契约）、`DATA_MODEL.md`（表与字段）、`PERMISSIONS.md`（授权与审批）、`TESTING.md`（关键用例）；源码模块注释 |

> **状态声明（全文适用）**：本文是 `apps/cli` 运行时的**实现地图**，不是需求或契约的第二真源。组件职责的规范定义在 `ARCHITECTURE.md` §3.1，任务状态机在 `PRD.md` §4.4，端点契约在 `API_SPEC.md`，表结构在 `DATA_MODEL.md`。本文只写**代码里实际怎么落地、边界在哪里、哪些还没做到**；与代码冲突时以代码为准，并回改本文。凡未实测的数值（性能、并发、成本）一律不作承诺。

---

## 1. 本文职责与不负责

### 1.1 本文负责

- 说明 `apps/cli` 作为**唯一业务层**的运行时定位与独立运行边界（§2）。
- 给出**组件 → 代码落点 → 实现来源**的对照表，区分自研与 `rpi-*`（§3）。
- 记录任务生命周期的**实现侧不变量**（不复制状态机图，只给规范链接）（§4）。
- 划清 Agent Loop 与 `rpi` 的边界，并给出「移除 `rpi` 仍可编译运行」的判定标准与当前达成度（§5）。
- 记录 Model Gateway 的 BYOK 与 provider 解析口径（§6）。
- 记录 Tool Registry / ToolExecutor 的执行顺序、幂等键与审计（§7）。
- 记录幂等与副作用、崩溃恢复、并发/调度、配置、日志脱敏的实现事实（§8–§12）。
- 列出**已实现 / 未实现**，以及当前代码与设计口径之间的已知差距（§13）。

### 1.2 本文不负责

- **不重写需求**：产品要什么以 `PRD.md` 为唯一权威；阶段与退出标准以 `ROADMAP.md` 为准。
- **不重画结构图**：系统全景与分层铁律在 `ARCHITECTURE.md` §0、§1；本文只给实现落点。
- **不复制状态机与跨 Bot 时序**：任务状态机只在 `PRD.md` §4.4，跨 Bot 共享时序只在 `PRD.md` §5.3；本文只引用。
- **不重复端点契约**：`/v1/*` 的传输、鉴权、错误码见 `API_SPEC.md`；本文只写运行时如何被调用。
- **不重复表结构**：SQLite 表、字段、索引与迁移见 `DATA_MODEL.md`；本文只写读写语义。
- **不代替测试文档**：用例与门禁见 `TESTING.md`。
- **不做选型论证**：为什么用 `rpi`、为什么自研状态机见 `adr/ADR-0002`、`adr/ADR-0006`。

---

## 2. 运行时定位

### 2.1 唯一业务层

`apps/cli` 是全仓**唯一拥有业务逻辑**的地方（ADR-0002，`apps/cli/src/lib.rs` 模块注释）：

- 产物是一个二进制 `pally`，全部为**子命令式用法**，不做交互式终端 UI（TUI 已移除，`TECH_STACK.md` §1.5）。
- 展示层是 NSH（[Native Shell](https://nsh.dev/)）宿主壳（`apps/desktop` / `apps/mobile` / `apps/web` + `shared/ui`），零业务逻辑。
- `apps/server` 只是中转：身份、设备、票据、加密帧转发与限额，不做任务语义、审批判定、策略求值、会话正文落盘、模型 Key 存储。

### 2.2 「无 UI、无网络、无 Relay 可独立跑完任务」

验收基线来自 `apps/cli/README.md` 与 `PRD.md` §4。落到代码上，三个维度分别是：

| 维度 | 独立运行的含义 | 代码依据 | 边界 |
| --- | --- | --- | --- |
| 无 UI | 纯终端子命令即可创建、执行、审批、审计任务 | `main.rs` 的 `Cmd` 枚举；`serve` 是可选入口 | 不启动 `serve` 时没有任何 UI/IPC 依赖 |
| 无网络 | `pally run --offline` 走 `faux` provider，不访问任何模型端点 | `Runtime::run_task(offline = true)` 把 `spec.provider` / `spec.id` 置为 `faux`；`model::resolve` 的 `faux` 分支 | **非离线模式仍要访问 provider 端点**；`POST /v1/task/run` 中 `offline` 硬编码为 `false` |
| 无 Relay | 本地闭环不经过 `apps/server`；设备票据在本地签发与校验 | `device/mod.rs` 的 HMAC 票据；`Runtime::authenticate` | `apps/server` 已实现控制面与数据面，但本地路径仍不经过它 |

因此「无网络」的准确含义是：**用离线 provider 时，整条业务链路（状态机、策略、审批、工具、存储、审计）不依赖远端**；需要真实模型时必须有网络与 Key。这一点不应被读成「任何模式下都不联网」。

### 2.3 进程与存储边界

单进程、单实例视角：

- 业务状态与审计落本地 SQLite（`<data_dir>/pally.db`）。
- 执行连续性落 `<data_dir>/sessions/<task_id>.jsonl`。
- 模型 Key 落 OS Keychain（不可用时降级为进程内内存）。
- 本地 IPC 默认只监听 loopback（`config.validate()` 拒绝 `0.0.0.0` 与 `[::]`）。

### 2.4 两条工具执行路径（实现现状）

运行时里**实际存在两条工具执行路径**，它们目前并不等价：

```mermaid
flowchart TB
    subgraph RunPath["pally run / POST /v1/task/run —— Agent Loop 路径"]
        A1["Runtime::run_task"] --> A2["engine::run"]
        A2 --> A3["rpi-agent 循环"]
        A3 --> A4["ToolRunner（registry 直连）"]
    end
    subgraph ExecPath["pally tool / pally approval grant —— Executor 路径"]
        B1["Runtime::exec_tool / Executor::execute_approved"] --> B2["tools::Executor"]
        B2 --> B3["policy → approval → idempotency → audit"]
        B3 --> B4["ToolRunner"]
    end
```

- **Executor 路径**是 `ARCHITECTURE.md` §3.2 要求的受控路径：`Executor` 先做策略、再过审批闸门、再查幂等、最后审计。
- **Agent Loop 路径**是 `pally run` 当前的实际接线：`Runtime::run_task` 把 `registry.all()` 直接交给 `engine::run`，`engine::run` 只做 `ToolRunner → AgentTool` 适配，**没有串 `Executor`**。
- 两条路径的差距在 §7.5 与 §13.2 中单列，不在正文里假装已统一。

---

## 3. 组件与职责

### 3.1 组件表（实现口径）

> 组件的规范职责与「明确不做」列见 `ARCHITECTURE.md` §3.1；本表只补**代码落点**与**实现来源/现状**，不重复该表的结构性描述。

| 组件 | 代码落点 | 职责（实现口径） | 实现来源 |
| --- | --- | --- | --- |
| Runtime API | `apps/cli/src/api/{mod,server}.rs`；`runtime::Runtime` | 本地 IPC（axum，当前只绑 loopback TCP）与 Typed Client API v1；鉴权（owner token 或设备票据）、`x-pally-native` 原生专用头；只把请求转给 `runtime::*` | 自研 |
| Agent Loop | `apps/cli/src/loop/mod.rs`（`engine::run`）；`Runtime::run_task` | 组装 `AgentBuilder`、订阅事件、驱动 prompt → 模型 → 工具 → transcript | `rpi-agent`（经 `loop/`）+ 自研编排 |
| Model Gateway | `apps/cli/src/model/mod.rs`、`model/import.rs` | 从配置与 Secret Store 解析 provider；构造 `StreamFn`；BYOK 配置导入 | 自研适配 + `rpi-ai` provider |
| Tool Registry | `apps/cli/src/tools/mod.rs`（`Registry`） | 工具注册、schema、声明风险、可重试标记 | 自研注册表；工具实现来自 `rpi-tools` |
| ToolExecutor | `apps/cli/src/tools/mod.rs`（`Executor`） | 策略前置 → 审批闸门 → 幂等 → 执行 → 审计；设计上唯一允许执行工具的入口 | **自研**（ADR-0006 明确不可交给 `rpi`） |
| Task Scheduler | `Runtime::create_task` / `run_task`；`api/server.rs::task_run` | 建任务并驱动执行；`serve` 为每个 `task.run` 起一个 `tokio::spawn` | 自研；**无持久队列/限流**（§10） |
| DAG 准入调度 | `apps/cli/src/runtime/scheduler.rs`（P3.2） | 依赖准入判定、失败传播、`is_admissible`；唯一读取 `task_deps` 的地方（ADR-0009） | **自研** |
| 任务状态机 | `apps/cli/src/runtime/task.rs`；`Store::transition` | 9 个状态、合法转移表、终态与 `needs_human` 判定 | **自研** |
| Session | `apps/cli/src/session/mod.rs`；`loop::harness` | session 树 + JSONL 增量落盘、加载、撕裂尾帧修复 | `rpi-harness` + 自研适配 |
| Policy Engine | `apps/cli/src/policy/mod.rs` | R0–R3 确定性分级、敏感性/不可逆/系统目录上调、授权匹配、可解释 `reason` | **自研** |
| Approval Service | `apps/cli/src/approval/mod.rs` | 绑定 `action + resource + params_hash + expiry`、TTL、幂等决定、过期清理 | **自研** |
| Event Store | `apps/cli/src/store/mod.rs`（`task_events`） | 追加事件、per-task 单调 `seq`、`schema_version` | 自研（SQLite） |
| Connector Host | `apps/cli/src/connectors/`（空目录） | 外部连接器最小权限访问 | 独立目录未建；能力由 `tools/`（mail/reminders/calendar）承担 |
| Audit Log | `Store::events`；`pally audit`；`GET /v1/audit/list` | 按 `seq` 回溯动作与授权记录 | 自研；与 Event Store **同表** |
| Secret Store | `apps/cli/src/secret/mod.rs` | OS Keychain 存取、无 Keychain 时的内存降级、`redact()` | 自研（`keyring`） |
| 设备与连接票据（补充，P0.12） | `apps/cli/src/device/mod.rs` | 设备注册（只存 secret 哈希）、短期 HMAC 票据、撤销即时生效 | 自研 |

补充说明：

- **没有独立的 Audit 表**。审计复用 `task_events`，`pally audit` 与 `/v1/audit/list` 都是按 `seq` 读同一批事件。表结构见 `DATA_MODEL.md`。
- **没有持久队列**：`queued` 只是任务的初始状态，不是队列；DAG 准入调度器（`runtime/scheduler.rs`）只做准入判定与失败传播，不领取任务、不限流；详见 §10。
- `session/` 与 `store/` 不可合并：session 是「不丢」，Task/Event 是「不越权」（`ARCHITECTURE.md` §1.1、ADR-0006）。

### 3.2 调用约束在代码里的落点

| 约束（`ARCHITECTURE.md` §3.2 / ADR-0006） | 代码落点 | 现状 |
| --- | --- | --- |
| Model Gateway 不得直接调 Tool Registry | `model/` 不依赖 `tools/`；工具只在 `Runtime`/`engine` 侧接线 | 成立 |
| 外部事件不得直接调 Tool Registry | Federation 收件只落收件箱与建议，不产生工具调用（P2 全链）；主动流水线同样**只产出建议** | `federation::receive`、`proactive::run`；R2+ 仍停审批 |
| UI 不得直接改 Task 状态 | IPC 没有状态写接口；状态只经 `Store::transition` 改变 | 成立 |
| 模型与策略是平行外发路径 | 模型只产出消息/工具意图；风险判定在 `policy::Engine` | 成立；Agent Loop 的工具调用经 `GuardedRunner` 穿透 `Executor`（§7.5） |
| 内建工具必须经 `ToolExecutor` 包装 | `wrap_builtin` 把 `rpi-tools` 工具包成 `ToolRunner` | 包装成立；`Runtime::run_task` 经 `guarded_toolset` 穿透 `Executor`（§7.5） |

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
| `waiting_approval` 不可跳过 | 转移表没有 `waiting_approval → succeeded / failed / timed_out` | 只允许回到 `running`，或转 `rejected` / `cancelled` / `interrupted`；即使调用方误把该状态送进 `run_task`，最终 `succeeded` 转移也会被拒 |
| `waiting_approval` 不可超时自动通过 | `ApprovalRequest.expires_at`；`ApprovalService::decide` 对过期请求置 `Expired`；`sweep_expired` 在启动时清理 | `execute_approved` 要求 `status == Approved`，过期审批无法执行 |
| `waiting_approval` 跨进程保留 | `Runtime::open` 的恢复扫描只处理 `running` | 代码注释明确：把 `waiting_approval` 当崩溃会导致「重启即丢审批」，违反 NFR-REL-2 |
| `interrupted` 不盲目重放 | `open` 只把 `running` 转 `interrupted`；`resume` / `abandon` 是显式人工动作 | 启动后不会自动调用 `run_task`；重跑是否重复副作用取决于执行路径：Executor 路径受幂等保护，Agent Loop 路径当前不受（§7.5、§8） |
| `interrupted` 不是终态 | `TaskState::is_terminal` 不包含它；`needs_human` 包含 `waiting_approval` 与 `interrupted` | 必须经 `resume`（→ `running`）或 `abandon`（→ `cancelled`）离开 |
| 终态集合 | `succeeded`、`failed`、`cancelled`、`timed_out`、`rejected` | 终态不再发生转移 |

**实现相对 PRD 图的一处补充**：`can_transition_to` 允许 `interrupted → failed`（`PRD.md` §4.4 的图只画了 `interrupted → running / cancelled`）。代码用它把无法恢复的残留终态化；这是一条实现侧新增边，不是对 PRD 的复制。

### 4.3 审批状态与有效期

审批状态：`pending` → `approved` / `denied` / `expired`。决定一次即封存，重复决定返回首次结果（幂等）。

| 风险 | `ApprovalService::ttl_for` | 说明 |
| --- | --- | --- |
| R0 | 0 | R0 不需要审批，不会创建审批请求 |
| R1 | 1800 秒 | 仅当 R1 未命中自动白名单时才请求审批 |
| R2 | 900 秒 | 默认逐次确认 |
| R3 | 300 秒 | 高风险窗口更短，且要求二次认证 |

`Service::default_ttl_secs = 900` 只是默认字段；`request` 实际使用 `ttl_for(risk)`。`expires_at = 0` 表示不过期，但 R0 不会走到审批请求。

### 4.4 启动恢复扫描（`Runtime::open`）

1. 打开 SQLite（WAL、`foreign_keys=ON`、`synchronous=NORMAL`）并跑迁移。
2. 建 session 目录与文件系统句柄。
3. `ApprovalService::sweep_expired(now)`：把已过期的 `pending` 审批标记为 `expired`（不允许「挂着永远有效」）。
4. 遍历任务：**只有 `running`** 被转成 `interrupted`；`waiting_approval` 原样保留。
5. 有中断任务时打 `warn` 日志，提示需人工 `pally task resume` 或 `pally task abandon`。
6. 构造 registry、`Engine::permissive_local()`、`Executor`、Secret Store、实例密钥与主 token。

---

## 5. Agent Loop 与 `rpi` 边界

### 5.1 四个 `rpi` crate 各管什么

| crate | 我们用它做什么 | 代码落点 | 我们不依赖它做什么 |
| --- | --- | --- | --- |
| `rpi-agent` | `AgentBuilder`、`AgentTool`、`AgentEvent`、`StreamFn`、`prompt` / `abort` / 事件订阅 | `loop/mod.rs::run` | 不推进任务状态机、不判定风险、不做审批 |
| `rpi-ai` | `Provider`、`StreamFn`、`Model`、`Tool` / `Schema`；`faux`、Anthropic、OpenAI 兼容 provider | `loop/mod.rs::provider_from_spec`、`offline_provider` | 不持有明文 Key（Key 每次从 `secret/` 取） |
| `rpi-tools` | `read` / `write` / `edit` / `bash` / `grep` / `find` / `ls`，以及 `ExecutionEnv` / `MutatingEnv` / `OsExecutionEnv` | `loop/mod.rs::builtin_toolset` | 内建工具默认不直接放行：必须包成 `ToolRunner` 并经 `Executor`（设计口径） |
| `rpi-harness` | `Session`、`JsonlSessionStorage`、`SystemClock`、`DefaultIdGenerator` | `loop/mod.rs::harness` 再导出；`session/mod.rs` 使用 | 不代替任务状态机、不自动重放副作用 |

`rpi-telemetry` / `rpi-plugin-sdk` 是传递依赖，本项目不直接使用；`rpi-tui` / `rpi-cli` / `rpi-extensions` 不采用（`TECH_STACK.md` §1.1）。

### 5.2 隔离层 `loop/` 暴露的抽象

目录名 `loop` 是 Rust 关键字，模块名取 `engine`（`lib.rs` 中用 `#[path = "loop/mod.rs"] pub mod engine;`）。对外只暴露**我方口径**的类型：

- `ToolRunner`：工具执行契约（`name` / `description` / `schema` / `run`），与 `rpi_agent::AgentTool` 解耦。
- `ToolOutcome`：只有文本 + 结构化 `details` + `is_error`。
- `ModelProvider`：`Arc<dyn rpi_ai::Provider>` 的类型擦除封装。
- `LoopEvent`：`Started` / `Delta` / `Message` / `ToolStarted` / `ToolFinished` / `Finished` / `Failed`；UI 与审计只认这个枚举。
- `RunConfig`：一次运行所需的模型、provider、系统提示词、工具、观察者、取消 token。
- `run`、`build_tool`、`wrap_builtin`、`builtin_toolset`、`offline_provider`、`provider_from_spec`、`stream_fn_for`。
- `harness`：把 session 所需的 `rpi-harness` 类型集中再导出。

### 5.3 事件翻译的一个关键点

`rpi_agent::AgentEvent::MessageUpdate` 携带的是**完整 partial 快照**，不是增量。`loop/mod.rs` 的 `Forwarder` 自己记录「已发出多少字符」，只把后缀作为 `LoopEvent::Delta` 发出去；快照被重写（重试/截断）时重置基线并整段重发。`MessageEnd` 时清空基线并发出完整 `Message`。这样上层不会把同一段话重复打印 N 次。

`AgentEvent::ToolExecutionStart` / `ToolExecutionEnd` 被翻译成 `LoopEvent::ToolStarted` / `ToolFinished`；`ToolFinished` 的 `preview` 取 `details.preview`，没有则为空串。

### 5.4 「移除 `rpi` 仍可编译运行」的判定标准与现状

ADR-0006 判定标准 1 是：**把全部 `rpi-*` 从依赖树移除后，Agent Loop 与 Policy Engine 无需改动即可编译运行（由 Adapter 层吸收）**。按当前代码逐项核对：

| 判定项 | 期望 | 当前事实 |
| --- | --- | --- |
| Policy Engine 零 `rpi` 依赖 | 成立 | 成立：`policy/mod.rs` 没有任何 `rpi_*` 引用 |
| Agent Loop 只经 `loop/` 接触 `rpi` 主路径 | 成立 | 基本成立：`rpi_agent` / `rpi_ai` 的直接使用集中在 `loop/mod.rs` |
| 非 `loop/` 模块零 `rpi_*` 引用 | 应成立 | **未完全成立**：`model/mod.rs` 直接使用 `rpi_ai::Model`；`session/mod.rs` 直接使用 `rpi_harness`、`rpi_tools`、`rpi_agent`、`rpi_ai` 的类型 |
| 移除后只需重写 `loop/` | 应成立 | **尚未达成**：还要改 `session/` 与 `model/` 中泄漏的 `rpi` 类型 |

结论：**隔离是「主路径隔离」，不是「零泄漏」**。ADR-0006 的判定标准仍是目标，不应被表述为已经通过。`loop::harness` 的再导出、`session/` 对 `JsonlV4Header` / `SessionStorage` 的直接使用、`model/` 对 `rpi_ai::Model` 的直接使用，都是需要收敛的接缝。

---

## 6. Model Gateway

### 6.1 解析流程

1. `Runtime::run_task` 构造 `ModelSpec`（默认 `provider = anthropic`、`id = claude-3-5-sonnet-latest`）。
2. `offline = true` 时，`provider` / `id` 都置为 `faux`。
3. 非离线时，`Runtime::model_selection` 优先取运行时覆盖（`pally model use` / 导入），否则回落 `config.toml` 的 `model_provider` / `model_id` / `model_base_url`。
4. `model::resolve`：
   - `faux` / `offline` → `engine::offline_provider`，无需 Key。
   - 其他 provider → 从 `SecretStore` 取 `ModelApiKey`；**缺失时显式报错**，不会静默降级到 `faux`。
5. `engine::provider_from_spec` 按 provider 名选择 wire 协议与端点。
6. 从 provider 的模型列表里按 id 查找；找不到则报「provider X 不提供模型 Y」。
7. `engine::run` 用该 provider 构造 `StreamFn`。

### 6.2 provider 与端点

| provider 名 | wire 协议 | 默认端点 | 说明 |
| --- | --- | --- | --- |
| `faux` / `offline` | 无 | 无 | `FauxProvider`，无需 Key；用于 `pally run --offline` |
| `anthropic` | `AnthropicMessages` | `https://api.anthropic.com` | `AnthropicProvider` |
| `openai` | `OpenaiCompletions` | `https://api.openai.com/v1` | 官方档；未自定义 `base_url` 时允许从环境补 Key |
| `openai-compatible` | `OpenaiCompletions` | 未提供时回落 `https://api.openai.com/v1` | 自定义端点用 `with_models_without_env_api_key`，**显式不继承** `OPENAI_API_KEY`，避免环境变量顶掉导入的密钥 |

未知 provider 直接报错，错误信息列出支持范围：`anthropic / openai-compatible / faux`。

### 6.3 BYOK 与密钥纪律

- Key 只存 `SecretStore`：`keyring` 服务名 `dev.pally.runtime`，account `model-api-key`。
- `SecretStore::get` 是唯一把明文交给 Model Gateway 的入口；`ModelSpec` **没有** Key 字段，Key 也不会写入 SQLite、session JSONL 或日志。
- `Runtime::secret_status` 只返回 `configured`、`length`、`backend`（`keychain` / `memory`），永不返回明文。
- `secret.clear` 删除条目；`model.import.apply` 的密钥路径是「来源配置重读 → 直写 Keychain」，`scan` 结果只带 `has_key`，不含密钥（`model/import.rs`）。
- 无 Keychain 时 `secret::Store::open` **显式降级**到进程内内存并打 `warn`，退出即失效；不会静默写明文文件。

### 6.4 现状边界

- HTTP 客户端超时 600 秒（`reqwest::Client::builder().timeout(...)`）。
- `model/mod.rs` 顶部注释提到「重试、超时、用量」，但代码中**没有重试循环**；`Usage` 类型已定义（`input_tokens` / `output_tokens` / `cost_usd`），当前未接入运行路径，也不对外承诺成本数值。
- Model Gateway 自身不调用 Tool Registry；工具由 Agent Loop 通过 `ToolRunner` 适配器调用，并通过 `GuardedRunner` 穿透 `Executor`（见 §7.5）。

### 6.5 回答的呈现：OpenUI 程序块

结构化数据（邮件 / 日程 / 待办 / 流水 / 对比表 / 时间线）**不应该只以文字回答**。系统提示词（`runtime/mod.rs::system_prompt`）由两部分拼成，契约落在代码里：

| 部分 | 常量 | 内容 |
| --- | --- | --- |
| 行事规矩 | `AGENT_RULES` | 只产出意图与参数、不判定风险、不假装已执行、不编造工具结果、数据不出本机 |
| 回答呈现 | `UI_PROGRAM` | 何时出界面、OpenUI Lang 语法、组件清单、内置函数、动作、一个示例 |

**约定的输出形态**：一两句结论 + 末尾一段以 ```` ```ui ```` 开头的代码块。程序块里的每个数值都必须来自真实工具结果；数据不齐时给普通文字，不硬凑。

**渲染侧**（`shared/ui`）：

- `src/ui-program.ts::parseReply` 用 `parseUI` 校验围栏块（能解析 + 有 `root` + 体积 ≤ 32KB），通过的才升格为程序；
- `App.tsx` 把任务 `result` 拆成两类消息：块外正文 → `kind: "bot"` 文字气泡，每个合法程序 → `kind: "intelligent"` 卡片；
- 校验失败**不做降级渲染**，原文整体当文字气泡（宁可显示原文，也不显示红的解析错误框）。

**保真边界**（当前代码事实）：

- 渲染器与语言层在 `apps/gallery/src/`，白名单组件之外的名字显示为「未实现的组件」；
- 模型不认识这门语言时不会输出程序块——路径相同，回落到文字气泡；
- 这不是结构化契约：`task.result` 仍是字符串，`API_SPEC.md` 的 `TaskView` 字段没有变化。

---

## 7. Tool Registry / ToolExecutor

### 7.1 Registry 与工具元信息

`Registry::register(runner, retryable)` 会推导 `declared_risk` 并保存 `schema`、`description`、`retryable`。实际分级**以 `policy::BASE_RULES` 为准**，`declared_risk` 只是元数据。

| 工具 | 策略动作（`tool_action`） | `declared_risk`（Registry） | `BASE_RULES` 基础风险 | 备注 |
| --- | --- | --- | --- | --- |
| `read` | `fs.read` | R0 | R0 | 只读 |
| `ls` | `fs.list` | R0 | R0 | 只读 |
| `grep` | `fs.grep` | R0 | R0 | 只读 |
| `find` | `fs.find` | R0 | R0 | 只读 |
| `write` | `fs.write` | R1 | R1 | 可逆本地写入 |
| `edit` | `fs.edit` | R1 | R1 | 可逆本地编辑 |
| `bash` | `shell.exec` | R3 | R2 | 两处不一致；最终以策略的 R2 为基础，命中敏感/不可逆词再上调 R3 |
| `echo` | `echo` | R1（默认分支） | 无匹配 → R1 | 离线冒烟用，无副作用 |

### 7.2 `Executor::execute` 的固定顺序

1. 从 registry 取 runner；未注册 → `Error::tool(..., "工具未注册")`。
2. 构造 `Action`（`action` 覆盖或按工具名推导、`resource`、`params`）。
3. `policy.evaluate`，并把结果写成 `policy_evaluated` 事件（含 risk / allowed / reason）。
4. 不允许执行时：
   - `needs_approval` → `approvals.request`（同一绑定且未决时复用，避免刷屏）+ `save_pending_exec` → 返回 `WaitingApproval`。
   - 否则 → 返回 `Denied`（根本不允许，不是审批）。
5. 计算幂等键并查 `idempotency` 表；命中则直接返回缓存文本（`from_cache = true`）。
6. 追加 `tool_started` 事件（只含 `tool`、`idempotency_key`、`params_hash`，不含明文参数）。
7. 调用 `runner.run`。
8. `idempotent_record` 记下结果文本。
9. 追加 `tool_finished` 事件（含 `ok`）。
10. `outcome.is_error` 时返回 `Error::tool`。

### 7.3 幂等键

- 形式：`{task_id}:{step_seq}:{params_hash}`（`tools/mod.rs` 中 `Executor::execute` 与 `execute_approved` 都是这个形式）。
- `params_hash`：`policy::Action::parameters_hash()` = SHA-256(`action` + `0x00` + `resource` + `0x00` + `canonical_json(params)`)，十六进制。
- `canonical_json`：对象键递归排序后的紧凑 JSON，保证「同一语义 → 同一哈希」。
- 注意：`Task::idempotency_key()` 返回的是两段式 `task_id:step_seq`，**不是** `Executor` 使用的键，不要混用。
- 当前代码没有递增 `step_seq` 的写入点（建表、读写都保留该字段，但运行路径没有 `+= 1`）。因此同一任务内相同参数会稳定命中同一键，**不同步骤的相同参数会被视为同一动作**。

### 7.4 审批通过后的执行

`Executor::execute_approved` 的校验顺序：

1. 审批请求必须存在。
2. `status` 必须为 `Approved`，否则报「未批准」。
3. `params_hash` 必须与当前动作一致，否则报「参数已变化：审批失效，必须重新请求」。
4. 仍然走幂等查重、`tool_started` / `tool_finished` 审计；但**跳过策略闸门**（因为已经人工批准）。
5. 执行结果不回写审批状态；审批本身在决定时已封存。

终端路径 `pally approval grant` 会 `take_pending_exec` 取出被挡住的请求并调用 `execute_approved`，所以「批准后真正执行」在终端成立。

### 7.5 设计口径 vs 当前实现

| 要求 | 代码落点 | 现状 |
| --- | --- | --- |
| Schema 校验 | `Registry` 保存 `schema`；`build_tool` 把它交给 `rpi-agent` 作为工具 schema；`tools::validate_params` 在 `Executor::execute` / `execute_approved` 入口按 runner 的 schema 校验参数 | **成立**（2026-11-02，G4 闭合）：Agent Loop 路径由 `rpi-agent` 校验，直调与批准后执行两条对外入口由 `Executor` 自己校验（`jsonschema` 0.18，与 `rpi-ai` 同版本）；只校验形状不改写参数；schema 本身编译不过按「无法校验」放行并 warn |
| Policy 前置 | `Executor::execute` | `pally tool`、`Runtime::exec_tool`、`execute_approved` 成立 |
| Policy 前置（Agent Loop） | `Runtime::run_task` | **已成立**：通过 `guarded_toolset`（`GuardedRunner`）将工具包装，强制穿透 `Executor`；遇未决审批任务转 `waiting_approval` 并退出循环，审计与幂等全量落盘 |
| 幂等键 | `Executor` + `idempotency` 表 | 成立（键见 §7.3） |
| 审计 | `task_events` | 成立：`policy_evaluated` / `tool_started` / `tool_finished` |
| 审批后真正执行 | CLI `approval grant` / IPC `approval.decide` | **已成立**：终端与 IPC 均取 `pending_exec` 执行 `execute_approved` 并回填任务 |
| `retryable` | `ToolSpec.retryable` | 仅记录，没有重试逻辑读取它 |
| `declared_risk` | `ToolSpec.declared_risk` | 仅记录，`Executor` 不使用；实际分级看 `BASE_RULES` |

### 7.6 外部工具：MCP

决策与理由见 `adr/ADR-0012`。代码落点：`src/mcp/mod.rs`（客户端）+ `tools::Registry::set_extern_source`（懒加载挂载）。

| 项 | 当前实现 |
| --- | --- |
| 配置 | `<data_dir>/mcp.json`，键 `mcpServers`（与 Claude / Cursor 同形）；文件不存在 = 不启用 |
| 传输 | 仅 stdio + 换行分隔 JSON-RPC（`2024-11-05`），零新增依赖 |
| 协议面 | `initialize` → `notifications/initialized` → `tools/list` / `tools/call` |
| 工具名 | `mcp__<server>__<tool>`（非字母数字转 `_`，截 64）；`tools::tool_action` 把它映射为 `mcp.call` |
| 风险 | `BASE_RULES` 里 `mcp.call` = **R2**：外部工具能干什么宿主不可知，不按 server 自报的 `readOnlyHint` 降级 |
| 加载时机 | 懒加载：`Registry::get` / `all` / `names` 首次被调时才 spawn，`pally task list` 不会起子进程；单个 server 起不来只记 warning |
| 超时 | 单次请求 60s，超时报错，不自动重试 |
| 结果映射 | 只拼 `content` 里的 `text` 块；非文本块留在 `details`；`isError` → `ToolOutcome.is_error` |

**安全闭环**：通过 `GuardedRunner`，模型在 `pally run` / `run_task` 里调用的 `mcp__*` 工具同样强制穿透 `Executor`。因 `mcp.call` 定为 R2，模型发起 MCP 工具调用时会自动停在审批闸门，任务转为 `waiting_approval`，待用户在终端或原生 UI 批准后方才执行。

**验证路径**（不依赖模型）：`pally mcp list` 打印已连接 server 的工具。

---

## 8. 幂等与副作用

| 概念 | 实现 | 现状 |
| --- | --- | --- |
| 幂等键 | `task_id:step_seq:params_hash`（§7.3） | 稳定；每次工具调用 `bump_step_seq` 递增（§13.2 G7 已闭合） |
| 重复调用拦截 | `idempotent_lookup` 命中直接返回缓存文本 | 成立 |
| 结果记账 | `idempotent_record(key, tool, outcome.text)` | 工具**自报失败**（`is_error`）也写入——那是已知结果，失败文本同样会被缓存 |
| 结果未知 | runner 返回 `Err`（传输失败 / 取消 / 崩溃）：**不记幂等结果**，但落 `tool_finished ok=false` + Note；工具 `retryable=false` 时另落 `unknown:{task}:{tool}:{hash}` 标记（`idempotency` 表，不含 step） | 成立（G-3，2026-11-02）：下一次同参调用在 `Executor::execute` 放行路径上升级为人工确认（审批闸门，≥ R2）；拿到已知结果即清标记；`execute_approved` 不套该守卫 |
| 未知结果 | `ExecOutcome` 只有 `Done` / `WaitingApproval` / `Denied` | **没有「未知」态**；`ARCHITECTURE.md` §3.4 的「未知结果需查询或人工确认」当前没有独立建模 |
| 自动重试 | 无重试循环 | `retryable` 存在但未被消费 |
| 外部不可幂等 | 无独立标记 | 只能用 `retryable = false` 表达，且没有消费方 |

结论：**在 Executor 路径（包含终端调用与 Agent Loop）上，当前能保证「相同幂等键不会重复执行」**；不能保证「未知结果被正确识别并转人工」，也不能保证「重试策略按 `retryable` 生效」。即使回到 Executor 路径，`step_seq` 不递增也会让同一任务同参数稳定命中同一键（§8）。这些作为后续增强项，而不是现有能力。

---

## 9. 崩溃恢复

### 9.1 两层存储，各回答一个问题

| 层 | 载体 | 单位 | 回答什么 | 详细 schema |
| --- | --- | --- | --- | --- |
| 业务状态与审计 | `<data_dir>/pally.db`（SQLite） | 任务 | 该不该执行、执行过什么、谁批准的 | `DATA_MODEL.md` |
| 执行连续性 | `<data_dir>/sessions/<task_id>.jsonl` | session | 崩溃后恢复到哪一帧 | `DATA_MODEL.md` |

两者不可合并：session 保「不丢」，Task/Event 保「不越权」（ADR-0006）。

### 9.2 启动恢复

1. SQLite 打开后跑迁移：`PRAGMA user_version` 记录版本，`MIGRATIONS` 数组只追加、不改历史（v1 初始表、v2 `pending_exec`、v3 `devices`）。
2. 过期审批先清理（§4.4）。
3. 只把 `running` 转 `interrupted`；`waiting_approval` 保留。
4. 不自动调用 `run_task`，不自动重放任何副作用。

### 9.3 Session 的落盘与恢复

- 路径：`<data_dir>/sessions/<task_id>.jsonl`，文件名即任务 id。
- 不存在时 `JsonlSessionStorage::create` 写入 `JsonlV4Header { version: 4, id: task_id, ... }`。
- 已存在时 `JsonlSessionStorage::load`：重放已提交记录，并由 harness 修复撕裂的尾帧（torn tail repair）。
- `append_transcript` 的写入顺序是「先用户、后模型输出」：`run_task` 在驱动 Agent Loop 之前先把用户 prompt 落盘，因此崩溃后至少能恢复「问过什么」。
- 用户消息以 `append_message` 写入；助手消息作为自定义条目 `pally.transcript` 写入（`role` + `text`）。
- 每条 append 独立提交，不会出现半截消息。

### 9.4 恢复语义的边界

- `Runtime::run_task` 对 `queued` 与 `interrupted` 都会先转 `running`，然后**重新打开 session、再次追加同一条用户输入、整轮重跑 Agent Loop**。
- `engine::run` 每次都用新的 `pally-<uuid>` 作为 `AgentBuilder` 的 session id；**加载到的历史 JSONL 不会注入本轮上下文**。因此 session 在当前实现里承担的是「记录 + 崩溃恢复单位」，不是「对话续跑的输入」。
- 重跑时副作用是否重复，取决于执行路径：均走 `Executor`（受幂等表保护）。`step_seq` 不递增会让同一任务同参数稳定命中同一键（§8）。
- `pally task resume` 只做 `interrupted → running` 的状态转移，不会自己启动执行；当前 CLI 也没有把已存在任务重新送入 `run_task` 的子命令。

---

## 10. 并发与调度

- **单进程单实例**：`Store` 内部是一个 `rusqlite::Connection` + `Mutex`，所有数据库操作串行化。
- **`queued` 不是队列**：`create_task` 只插入 `queued` 并写 `task_created`；`run_task` 把它转 `running`。**没有后台 worker 去「领取」`queued` 任务**——`POST /v1/task/create` 创建的任务会一直停在 `queued`，直到有调用方触发 `run_task`。
- **DAG 准入调度器（P3.2 / ADR-0009）**：`apps/cli/src/runtime/scheduler.rs`——`tick()` 遍历有父依赖的任务，做**准入判定**（依赖满足才准入）与**失败传播**（上游 failed/timed_out → 子 failed，cancelled → 子 cancelled，interrupted 不传播），`is_admissible()` 供 `run_task` 的准入闸门与 `task/graph` 查询。它**不是** worker 队列：不领取任务、不起线程、不做并发限流；准入只解除「等上游」这一阻塞，审批闸门照旧。
- **`serve` 的并发模型**：`POST /v1/task/run` 创建任务后 `tokio::spawn(rt.run_task(...))`，每个请求一个后台任务；**没有队列、没有并发上限、没有背压**。
- **取消**：`run_task` 注册 `CancellationToken` 到 `Runtime::signals`，`cancel_task` 据此真正中止运行中的 agent（不只改 DB 状态）；工具执行读同一信号。
- **步数与墙钟上限已接线**：`max_steps`（默认 24）在观测器里计数，超限即取消并标记 `step_limit_hit`；`task_timeout_secs`（默认 900，`0` = 不限）用 `tokio::time::timeout` 包住执行，超时转 `timed_out`。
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
| MCP server 配置 | `<data_dir>/mcp.json`（见 §7.6；不存在 = 不启用） |

### 11.2 `config.toml` 支持的键

| 键 | 类型 | 默认值 | 作用 |
| --- | --- | --- | --- |
| `model_provider` | string | `anthropic` | 模型 provider（`anthropic` / `openai` / `openai-compatible` / `faux`） |
| `model_id` | string | `claude-3-5-sonnet-latest` | 模型 id |
| `model_base_url` | string | 空 | 自定义端点；空 = provider 官方默认端点 |
| `bind` | string | `127.0.0.1:0` | 本地 IPC 监听地址；`0.0.0.0` / `[::]` 会被拒绝 |
| `max_steps` | int | `24` | 单任务工具步数上限（当前未强制） |
| `task_timeout_secs` | int | `900` | 单任务墙钟上限（当前未强制） |
| `log_body` | bool | `false` | 审计/日志是否落正文（当前 `logging.rs` 未读取） |

`save_model_selection` 只改写 `model_provider` / `model_id` / `model_base_url` 三行，其余行（含注释）原样保留；密钥不会写进 `config.toml`。

### 11.3 环境变量

`PALLY_DATA_DIR`、`PALLY_WORK_DIR`、`PALLY_MODEL_PROVIDER`、`PALLY_MODEL_ID`、`PALLY_BIND`、`PALLY_MAX_STEPS`；日志过滤用 `PALLY_LOG`。

`PALLY_SECRET_BACKEND=memory`：**强制使用进程内内存后端**，不访问 Keychain。
用于**无头环境**（CI、容器、无 GUI 会话）——这类环境里 Keychain 读取可能既不
返回条目也不立即报错，而是**阻塞等待系统授权**（实测 `pally secret check` 会挂住）。
安全口径不变：内存后端不落盘、退出即失效，日志记一条 warn。生产环境不要设置它。

### 11.4 实际优先级（以代码为准）

`Config::load` 的顺序是：

1. 内置默认值
2. `--data-dir`（若提供）
3. `PALLY_*` 环境变量
4. `config.toml`
5. `validate()`（拒绝公网 bind、创建数据目录与 session 目录）

`--work-dir` 不在 `Config::load` 里，而是在 `main.rs::dispatch` 中最后覆盖。因此：

- `config.toml` 会在环境变量**之后**加载，同名键由文件覆盖环境变量。
- `PALLY_DATA_DIR` 会覆盖 `--data-dir`。

这与 `config.rs` 顶部注释声明的「命令行参数 > 环境变量 > `config.toml` > 内置默认值」**不完全一致**。本文按代码记录；若要改成注释所述优先级，需要调整 `load`/`load_file` 的调用顺序。

---

## 12. 日志与脱敏

- `main.rs::init_tracing` 用 `PALLY_LOG` 作 `EnvFilter`，缺省 `pally=info,warn`。
- 所有输出经 `logging::RedactingMakeWriter` 写到 stderr；该 writer **按行缓冲**，在写出前调用 `secret::redact`，因此 `panic` 与第三方库日志也会被覆盖（这是选择 writer 而不是 Layer 的原因）。
- `redact` 的判定：token 以 `sk-` / `sk_` / `Bearer` 开头，或长度 > 32 且全为 ASCII alnum / `-` / `_`，且长度 ≥ 8 → 替换为 `<redacted>`。
- Secret Store 后端只有两种：OS Keychain（`keyring`）与进程内内存降级；降级会打 `warn`。
- 事件表默认只落 id、`seq`、哈希与结构化摘要：`tool_started` 存 `params_hash` 而非明文参数；`note` 存错误摘要。`EventKind::AgentMessage { role, preview }` 有类型定义与序列化，但当前运行路径**没有写入**该事件。
- `log_body` 目前没有被 `logging.rs` 读取；也就是说，无论配置如何，日志都走脱敏 writer。

---

## 13. 已实现 / 未实现

### 13.1 状态总表

| 范围 | 状态 | 依据 |
| --- | --- | --- |
| P0.1 / P0.1b（CLI 骨架 + `loop/` + Task Store；Session + JSONL + 崩溃恢复） | 已实现 | `apps/cli/README.md`；`ROADMAP.md` §1.1 |
| P0.2–P0.8（状态机 + 审批闸门；Policy/Approval；Tool Registry/Executor + 幂等；Model Gateway；Secret/日志脱敏；Event/Audit；IPC + 契约 v1） | 已实现 | `apps/cli/README.md`；`ROADMAP.md` §1.1 |
| P0.9–P0.16（UI 联调与宿主壳、原生高风险界面、平台控件、模型配置导入） | **CLI 侧与壳侧已落地**；视觉/真机验收「待人工」 | `docs/MATRIX.md`；`ROADMAP.md` §1.1 |
| P1.1 控制面（D1 设备/票据/心跳/公钥） | 已实现（未真云部署） | `apps/server/src/index.ts`、`schema.sql`、`git log` v0.36/v0.46 |
| P1.2 数据面（TunnelDO + agent 出站 + E2E 加密 + WS 桥接） | 已实现（未真云部署） | `apps/server/src/tunnel.ts`、`apps/cli/src/relay_agent.rs`、`e2e.rs`、`docs/PROTOCOL.md` |
| P1.3 连接恢复（sync 游标 + 退避 + 在途重放） | 已实现 | `store` v6、`reconnect.rs`、`tunnel.ts` `replayPending` |
| P1.4 / P1.5 主动服务（流水线 + 建议卡 + 免打扰/分级/摘要） | 已实现 | `apps/cli/src/proactive.rs`、`shared/ui` 建议段、`ROADMAP` v0.42/v0.44/v0.47 |
| P1.6 / P1.9 / P1.10（矩阵、签名下发、限额分档） | 已实现；真机演练待人工 | `docs/MATRIX.md`、`apps/desktop/src/packages.rs`、`limits.rs`、`TrustGate` 说明见 `DEPLOYMENT.md` §9 |
| P1.7 用量记账 | 已实现（成本基线的原料）；月成本实测未做 | `usage_records`、`pally usage`、`/v1/usage` |
| Connector Host（独立目录） | 独立 `connectors/` 目录**未建**；连接器能力由 `tools/`（mail / reminders / calendar）承担，并经 `connector/*/list` 端点上浮 | `apps/cli/src/tools/`；`apps/cli/src/connectors/` 仍为空 |
| Federation（跨 Bot，P2.1–P2.7） | **已实现**：Ed25519 身份 + 信封 + 防重放 + 字段白名单 + 许可/规则 + 回执 + 编排 | `apps/cli/src/federation/mod.rs`；`docs/MULTI_AGENT.md` §4 |
| `grant.*` 对外接口（授权与撤销） | **不新增该方法族**：能力由 `federation.rule` / `federation.permit` 提供（P2.5 已落地，默认不分享、可撤销、有期限） | `PERMISSIONS.md` G-6 |
| Relay / `apps/server` 数据面 | **已实现**（Cloudflare edition） | `docs/PROTOCOL.md`；`apps/server/src/tunnel.ts` |

### 13.2 已知实现差距（以代码为准，不是承诺）

| # | 差距 | 影响 | 代码依据 |
| --- | --- | --- | --- |
| ~~G1~~ | `pally run` 的模型工具调用绕过 `Executor`（已修复） | 已闭合：通过 `GuardedRunner` 强制走 `Executor` 前置判定与审批拦截 | `Runtime::guarded_toolset` |
| ~~G2~~ | IPC `approval.decide` 不执行 `pending_exec`（已修复） | 已闭合：IPC 批准时取 `pending_exec` 并异步执行 `execute_approved` | `api/server.rs::approval_decide` |
| ~~G3~~ | `rpi_*` 未完全收敛到 `loop/`（核对 2026-11-02：已闭合） | 已闭合：全仓 grep `rpi_` 在 `loop/` 之外只剩 `lib.rs` 一行模块表注释；`session/` 经 `engine::harness`、`model/` 经 `engine::ModelDescriptor` 等别名取用，ADR-0006 判定标准成立 | `src/loop/mod.rs` 的 `harness` / `env` 子模块与类型别名 |
| ~~G4~~ | `Executor` 自身没有 JSON Schema 校验（已修复 2026-11-02） | 已闭合：`tools::validate_params` 在 `execute` 与 `execute_approved` 入口按 runner 的 schema 校验，参数不合即 `Err`、不交给 runner、不落 `tool_started`；终端实测 `read` 缺 `path` / `path` 为数字 / 参数是数组、`mail_read` 缺 `id` 四种形态均在 Executor 被拒，合法参数照常。schema 编译失败（外挂工具 schema 写坏）按「无法校验」放行并 warn，不替工具关门。顺带：`pally tool` 自建的一次性任务在失败 / 被拒时落 `failed`（此前残留 `running`，下次启动被当「中断」） | `tools::validate_params`；`commands/tool.rs`；依赖 `jsonschema = 0.18.3`（与 `rpi-ai` 同版本，树零新增） |
| ~~G5~~ | `retryable` / `declared_risk` 未被消费（已修复 2026-11-02） | 已闭合：`retryable` 决定**结果未知**后能否自动重放（§8「结果未知」行，G-3）；`declared_risk` 作为**风险下限**喂给 `Engine::evaluate_with_floor`（`max(base_risk, floor)`，动态上调照常），`bash` 声明由 R3 对齐为 R2（与 `shell.exec` 基础分级一致，敏感命令仍由上调规则抬到 R3）；实测 `mail_send` 由默认 R1 变为 R2 并在审计原因里注明「工具声明下限 R2」 | `Registry::is_retryable` / `declared_risk`；`policy::Engine::evaluate_with_floor` |
| ~~G6a~~ | `max_steps` / `task_timeout_secs` 未接线（已修复） | 已闭合：步数计数超限即取消并标记；墙钟超时用 `tokio::time::timeout` 转 `timed_out` | `Runtime::run_task` |
| ~~G6b~~ | `log_body` 仍只是配置项（核对 2026-11-02：已闭合） | 已闭合：`Executor::run_audited` 开启时把工具输出全文落 debug 日志；`Runtime::run_task` 开启时落 assistant 回复全文、错误 Note 不截断（关闭时截 200 字）。默认关，正文不进日志（NFR-PRIV-1） | `tools/mod.rs`；`runtime/mod.rs` |
| ~~G7~~ | `step_seq` 不递增（已修复） | 已闭合：`Executor` 每次执行前 `bump_step_seq`，幂等键按步骤区分 | `tools/mod.rs`；`store::bump_step_seq` |
| ~~G8~~ | 没有取消入口（已修复） | 已闭合：`Runtime::signals` 注册 token，`cancel_task` / `POST /v1/task/cancel` 真正中止运行中的 agent | `runtime/mod.rs`；`api/server.rs` |

这些差距是**当前代码事实**，用于划清「设计口径」与「今天能保证什么」（每次改动后回填；已闭合项保留删除线以示历史）。修复顺序应由 `ROADMAP.md` 与 `TESTING.md` 的用例决定，不在本文单方面承诺。

---

## 变更记录

| 版本 | 日期 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1.0-draft | 2026-10-24 | 初稿 | — |
| v0.1.1-draft | 2026-10-30 | §6.5 补「回答的呈现：OpenUI 程序块」：系统提示词拆成 `AGENT_RULES` + `UI_PROGRAM`，模型在结构化回答末尾出 ```` ```ui ```` 程序块，`shared/ui/src/ui-program.ts` 校验后升格为 `kind:"intelligent"` 卡片；`task.result` 契约不变 | — |
| v0.1.2-draft | 2026-10-30 | §7.6 新增「外部工具：MCP」（ADR-0012）：`src/mcp/mod.rs` 只做 stdio 客户端（`initialize` / `tools/list` / `tools/call`），配置在 `<data_dir>/mcp.json`，工具名 `mcp__<server>__<tool>` 统一映射到 `mcp.call`（R2），`Registry` 懒加载挂载；§11.1 补路径 | — |
| v0.1.3-draft | 2026-10-30 | 修复 G1/G2：`Runtime::run_task` 工具集通过 `GuardedRunner` 包装，Agent Loop 工具调用强制穿透 `Executor`（策略前置、审批闸门、幂等查重、审计记录）；遇 R2/R3 未决审批任务自动转 `waiting_approval` 并退出循环，支持终端与 IPC 批准后 `pending_exec` 接续执行 | — |
| v0.1.4-draft | 2026-11-02 | §13.2 差距表与代码对齐：G3（`rpi_*` 收敛）与 G6b（`log_body`）核对为已闭合（文档滞后）；G5 关闭——`retryable` 进入「结果未知」语义（§8 新增行：runner `Err` 审计闭合 + 不可重试工具同参重放升级人工确认）、`declared_risk` 成为策略下限（`Engine::evaluate_with_floor`，`bash` 声明对齐 R2）；G4 改写为「Agent Loop 路径由 rpi-agent 校验、直调路径不校验」。§8 幂等表 `step_seq` 过期描述更正 | — |
| v0.1.5-draft | 2026-11-02 | **G4 闭合**：`tools::validate_params` 在 `Executor::execute` / `execute_approved` 入口按 runner schema 校验参数（`jsonschema` 0.18.3，与 `rpi-ai` 同版本），不合即拒、不落 `tool_started`；schema 编译失败按「无法校验」放行并 warn。§7.5「Schema 校验」行由「执行前没有」改为成立；§13.2 差距表 G1–G8 至此全部闭合。顺带修 `pally tool` 一次性任务失败残留 `running` 的问题（现落 `failed`） | — |
