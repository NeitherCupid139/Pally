# DATA_MODEL — 数据模型与本地存储

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-DATA-MODEL |
| 版本 | v0.1.3-draft |
| 状态 | 草案 |
| 首次成文 | 2026-10-24 |
| 最近更新 | 2026-11-02 |
| 上游依据 | `PRD.md` §7（核心实体、事件字段）、§5（授权字段与风险等级）、§8（NFR 编号）；`ARCHITECTURE.md` §3.5（存储）、§1.1（`session/` 与 `store/` 边界）；`TECH_STACK.md` §1.4（`rusqlite` / 迁移） |
| 下游文档 | `PERMISSIONS.md`（授权与审批）、`API_SPEC.md`（接口形状）、`COST-MODEL.md`（待补，P1.7）、`ROADMAP.md`（交付顺序） |

> **代码是唯一真源。** 本文记录**已经落地**的存储事实（以 `apps/cli/src/store/mod.rs`、`runtime/task.rs`、
> `device/mod.rs`、`approval/mod.rs`、`policy/mod.rs`、`session/mod.rs` 为准），
> 并把尚未实现的实体明确标注为「规划中」。
> 当本文与代码冲突时，**先以代码为准修正本文**，必要时再改代码。

---

## 1. 本文职责与不负责

**本文负责**

- 核心实体（`PRD.md` §7.1）与本地落地表之间的对应关系，以及每个实体的实现状态。
- 本地 SQLite **实际** schema：逐表列出字段、类型、主键、索引与约束。
- 事件模型：`event_id`、`seq`、`type`、`created_at`、`schema_version` 的语义与不变量。
- 迁移与版本化规则（`schema_version`、向前兼容、禁止隐式降级、时间格式）。
- `session`（JSONL）与业务表（SQLite）的边界。
- 留存、删除、导出/迁移的现状与托管映射（规划）。

**本文不负责**

- 任务状态机的状态集合与合法转移表 → 见 `PRD.md` §4.4（定义）与 `ARCHITECTURE.md` §3.3（实现侧不变量）；
  本文只记「`state` 列取这些值」。
- 权限与审批的语义、撤销规则 → 见 `PRD.md` §5；细则文档 [`PERMISSIONS.md`](PERMISSIONS.md)。
- IPC 契约字段与端点 → 见 `ARCHITECTURE.md` §4。
- 具体 DDL 迁移脚本的文本 → 以 `apps/cli/src/store/mod.rs` 的 `MIGRATIONS` 数组为准，本文不复制脚本。

---

## 2. 核心实体总表

实体清单来自 `PRD.md` §7.1。下表的「落地」列如实反映当前代码，而非目标形态。

| 实体 | 定义来源 | 当前落地 | 状态 |
| --- | --- | --- | --- |
| `User` | PRD §7.1 | **无表**。P0 为单用户本机场景；身份由 owner token 与 `Device` 隐式承载 | 规划中（`ROADMAP` P1.1） |
| `Device` | PRD §7.1 / `device/mod.rs` | `devices` 表（只存 `device_secret` 哈希） | **本地 SQLite 已实现**（`ROADMAP` P0.12） |
| `AgentInstance` | PRD §7.1 | **无表**。实例密钥落 `data_dir/ipc.key`（0600），主 token 为进程内 `instance_token` | 规划中（`ROADMAP` P1.1） |
| `Conversation` / `Message` | PRD §7.1 | **不落 SQLite**；落 session JSONL（见 §6） | **已实现（非 SQLite 落盘）** |
| `Task` / `TaskEvent` | PRD §7.1 / `runtime/task.rs` | `tasks` + `task_events` | **本地 SQLite 已实现**（`ROADMAP` P0.1 / P0.2 / P0.7） |
| `Tool` / `Connector` | PRD §7.1 / `tools/mod.rs` | **无表**。工具在 `Registry` 内存注册；`connectors/` 目录为空 | 部分实现；`Connector` 规划中（`ROADMAP` P1.4） |
| `ApprovalRequest` | PRD §4.5 / `approval/mod.rs` | `approvals` + `pending_exec` | **本地 SQLite 已实现**（`ROADMAP` P0.3） |
| `Policy` / `Grant` | PRD §5.1 / `policy/mod.rs` | **无表**。`Engine::permissive_local()` 内存态，`grants` 默认空；`Grant` 结构与匹配逻辑已实现但未持久化 | 部分实现；持久化规则见 `PERMISSIONS.md`，排期见 `ROADMAP.md` P0.3 |
| `SharedEvent` | PRD §5.4 | **无表** | 规划中（`ROADMAP` P2.2） |
| `AuditRecord` | PRD §7.1 | **未单独建表**；审计视图 `EventView` 复用 `task_events` | **已实现（复用事件表）**（`ROADMAP` P0.7） |
| `federation_permits`（v11） | P2.4 | 一次性短时许可（peer + fields + expires_at + consumed_at） | `pally fed permit`；消费后不可复用 |
| `federation_rules`（v11） | P2.5 | 持续规则（peer + scope + mode + expires_at + revoked_at） | `pally fed rule`；撤销即时生效 |
| `federation_receipts`（v13） | P2.4 | 投递确认（message_id 唯一，幂等） | `pally fed receipt/outbox` |
| `federation_peers`（v10+v12） | P2.1 / P2.2 | 对端 Ed25519 签名公钥 + **X25519 加密公钥**（v12）+ 撤销时间 | `pally fed peer`；撤销后立即不可验签 |
| `federation_seen`（v10） | P2.2 | 已见 `message_id`（唯一约束 = 防重放） | `receive()` 先验签后登记 |
| `federation_inbox`（v10） | P2.2 | 收件箱（白名单字段原样 JSON，按不可信输入处理） | `pally fed inbox` |
| `UsageRecord` | PRD §7.1 | `usage_records`（v9） | 每次模型调用一条：provider/model/input/output/cache/total/cost（只存数字，不落正文）；`pally usage` 与 `GET /v1/usage` 聚合 |

> 说明：`AuditRecord` 在当前实现中**没有独立表**，`pally audit` / `audit.list` 直接读 `task_events`
> （见 `apps/cli/src/api/mod.rs` 的 `EventView`）。这是有意的复用，不是遗漏。

---

## 3. 本地 SQLite 实际 schema

### 3.0 文件位置与连接设置

| 项 | 值 | 来源 |
| --- | --- | --- |
| 数据库文件 | `<data_dir>/pally.db` | `config.rs` `db_path()` |
| 默认 `data_dir` | `~/.pally`（可由 `--data-dir` 或 `PALLY_DATA_DIR` 覆盖） | `config.rs` |
| 连接模型 | 单 `Connection` + `Arc<Mutex<..>>`（单进程运行时） | `store/mod.rs` `Store` |
| PRAGMA | `journal_mode=WAL`、`foreign_keys=ON`、`synchronous=NORMAL` | `store/mod.rs` `Store::open` |
| 版本记录 | `PRAGMA user_version` | `store/mod.rs` `migrate()` / `schema_version()` |

关于 `WAL` + `synchronous=NORMAL`：按 SQLite 语义，崩溃不会损坏数据库，但掉电可能丢失最近若干**已提交**事务。
这是显式选择，不是缺陷；需要更强持久性时应评估该 PRAGMA。

### 3.1 `tasks`

来源：`MIGRATIONS` v1。行 → 结构体映射见 `runtime/task.rs` 的 `Task`。

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `id` | `TEXT` | **PK** | 任务 id，`uuid::Uuid::now_v7()` 的字符串 |
| `title` | `TEXT` | `NOT NULL` | 标题（缺省取 prompt 前 40 字符） |
| `prompt` | `TEXT` | `NOT NULL` | 用户输入原文 |
| `state` | `TEXT` | `NOT NULL` | 任务状态，取值见 `PRD.md` §4.4；解析失败即报错 |
| `seq` | `INTEGER` | `NOT NULL DEFAULT 0` | **该任务最新事件的 `seq`**（`task_events` 最大 `seq` 的镜像） |
| `step_seq` | `INTEGER` | `NOT NULL DEFAULT 0` | 步骤计数，参与幂等键（见 §3.5） |
| `session_id` | `TEXT` | 可空 | 绑定的 session id；当前运行时写为 `task.id` |
| `last_error` | `TEXT` | 可空 | 最近错误摘要（**不含正文**） |
| `created_at` | `INTEGER` | `NOT NULL` | Unix epoch **毫秒**（`timestamp_millis`） |
| `updated_at` | `INTEGER` | `NOT NULL` | 同上 |

索引：仅主键。列表查询 `ORDER BY created_at DESC`（无二级索引）。

### 3.2 `task_events`

来源：`MIGRATIONS` v1。这是事件模型（§4）与审计（`AuditRecord`）的落地表。

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `event_id` | `TEXT` | **PK** | 事件 id，`uuid::Uuid::now_v7()` |
| `task_id` | `TEXT` | `NOT NULL` | 所属任务（逻辑外键 → `tasks.id`） |
| `seq` | `INTEGER` | `NOT NULL` | **任务内单调递增**序号，从 1 开始 |
| `kind` | `TEXT` | `NOT NULL` | 事件类型名字符串（如 `task_created`），见 §4.2 |
| `payload` | `TEXT` | `NOT NULL` | 结构化载荷的 JSON 文本（**契约**） |
| `schema_version` | `INTEGER` | `NOT NULL` | 行级事件 schema 版本，当前恒为 `1` |
| `created_at` | `INTEGER` | `NOT NULL` | Unix epoch 毫秒 |

索引：`idx_events_task_seq ON task_events(task_id, seq)`。

> `kind` 与 `payload` 的关系：`payload` 才是契约（读取时反序列化 `payload`），`kind` 列用于按类型索引/查询。
> 读取路径 `Store::events()` 会解析 `payload` 并**忽略** `kind` 列的差异。

### 3.3 `approvals`

来源：`MIGRATIONS` v1。结构体见 `approval/mod.rs` 的 `ApprovalRequest`。

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `id` | `TEXT` | **PK** | 审批 id，`uuid::Uuid::now_v7()` |
| `task_id` | `TEXT` | `NOT NULL` | 所属任务（逻辑外键 → `tasks.id`） |
| `action` | `TEXT` | `NOT NULL` | 动作类别（如 `fs.write`、`net.share`） |
| `resource` | `TEXT` | `NOT NULL` | 资源标识（路径/URL/接收方/日历 id…） |
| `params_hash` | `TEXT` | `NOT NULL` | 规范化参数哈希（SHA-256 hex，作用于 `action`+`resource`+规范化参数） |
| `risk` | `TEXT` | `NOT NULL` | `R0` / `R1` / `R2` / `R3` |
| `expires_at` | `INTEGER` | `NOT NULL` | 过期时刻，epoch 毫秒；`0` 表示无过期（仅 R0） |
| `status` | `TEXT` | `NOT NULL` | `pending` / `approved` / `denied` / `expired` |
| `reason` | `TEXT` | 可空 | 决定原因或过期说明 |
| `created_at` | `INTEGER` | `NOT NULL` | epoch 毫秒 |
| `decided_at` | `INTEGER` | 可空 | 决定时刻，epoch 毫秒 |

索引：`idx_approvals_task ON approvals(task_id, status)`。

有效期来源：`approval::Service::ttl_for(risk)` 返回**秒**，落库时转毫秒（`now + ttl * 1000`）：
R1 = 1800s、R2 = 900s、R3 = 300s、R0 = 0（无窗口）。

### 3.4 `pending_exec`

来源：`MIGRATIONS` v2。作用：让「审批通过后」的动作在**跨进程**批准时仍能真正执行。

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `approval_id` | `TEXT` | **PK** | 对应 `approvals.id`（逻辑外键） |
| `task_id` | `TEXT` | `NOT NULL` | 所属任务 |
| `tool` | `TEXT` | `NOT NULL` | 工具名 |
| `resource` | `TEXT` | `NOT NULL` | 资源标识 |
| `params` | `TEXT` | `NOT NULL` | 待执行参数（JSON 文本） |
| `created_at` | `INTEGER` | `NOT NULL` | epoch 毫秒 |

写入用 `INSERT OR REPLACE`（按 `approval_id` 去重）。
注意：读取函数名为 `take_pending_exec`，但当前实现只做 `SELECT`，**不删除行**；因此 `pending_exec` 目前没有清理路径。

### 3.5 `idempotency`

来源：`MIGRATIONS` v1。防止重试产生重复副作用。

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `key` | `TEXT` | **PK** | 幂等键 |
| `tool` | `TEXT` | `NOT NULL` | 工具名 |
| `result` | `TEXT` | `NOT NULL` | 上次执行结果（命中即直接返回） |
| `created_at` | `INTEGER` | `NOT NULL` | epoch 毫秒 |

写入用 `INSERT OR REPLACE`。
**幂等键的实际组成**：执行器（`tools/mod.rs`）用 `{task_id}:{step_seq}:{parameters_hash}`。
`runtime/task.rs` 另有 `Task::idempotency_key()`，返回两段式 `{task_id}:{step_seq}`；
**落库的是执行器的三段式键**，两段式方法当前未被写入路径使用——此处以执行器为准。

**同表另有一类「结果未知」标记行**（2026-11-02，PERMISSIONS G-3）：键为
`unknown:{task_id}:{tool}:{parameters_hash}`（**不含 `step_seq`**——它要识别的是同一任务里
同一工具同一参数**跨步骤**的重放），`result` 存截断后的错误串。工具 runner 返回 `Err`
（传输失败 / 取消 / 崩溃，副作用是否发生不可知）且该工具 `retryable=false` 时写入；
下一次同参调用据此升级为人工确认；拿到已知结果后 `idempotent_delete` 删除。
前缀 `unknown:` 与真实幂等键（以 UUID 开头）不会冲突；随 §7.2 的保留清理一起按
`created_at` 删除。

### 3.6 `devices`

来源：`MIGRATIONS` v3（P0.12 最小控制面）。结构体见 `device/mod.rs` 的 `DeviceRecord`。

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `id` | `TEXT` | **PK** | 设备 id，形如 `dev_<uuid-v7-simple>` |
| `name` | `TEXT` | `NOT NULL` | 设备名 |
| `secret_hash` | `TEXT` | `NOT NULL` | `device_secret` 的 SHA-256 hex（**明文不落库**） |
| `created_at` | `INTEGER` | `NOT NULL` | epoch 毫秒 |
| `revoked_at` | `INTEGER` | 可空 | 撤销时刻；`NULL` = 有效 |

索引：仅主键。撤销即时生效（票据校验时查此表），重复撤销幂等（`WHERE revoked_at IS NULL` 不覆盖时间戳）。
票据本身**无状态、不落表**：格式 `tk1.<b64url(payload)>.<b64url(hmac)>`，`payload={"d","e","n"}`，
`e` 为 **epoch 秒**过期；有效期见 `runtime::TICKET_TTL_SECS = 900`（约 15 分钟）。

### 3.7 表间关系与未声明的约束

- 逻辑外键：`task_events.task_id`、`approvals.task_id`、`pending_exec.task_id` → `tasks.id`；
  `pending_exec.approval_id` → `approvals.id`。
- **DDL 中未声明任何 `FOREIGN KEY`**：即使 `PRAGMA foreign_keys = ON` 已开启，当前也没有 FK 生效。
  关联由应用层维护，删除任务不会级联清理子表。
- 除主键（隐含 UNIQUE）与 `NOT NULL` 外，**没有 `CHECK`、没有额外 `UNIQUE`、没有默认值以外的约束**。
- 表级 `schema_version` 列：**仅 `task_events` 有行级 `schema_version`**；数据库级版本在 `PRAGMA user_version`。
  `ARCHITECTURE.md` §3.5 表述为「所有表带 `schema_version`」，与当前实现存在差异——以代码为准，
  差异待后续对齐（见 §8）。

### 3.8 环境变量与秘密的落点（不属于业务表）

- 模型 API Key、`DeviceKey`、`RelayTicket` → OS Keychain（`secret/mod.rs`，service `dev.pally.runtime`）；
  不可用时**显式降级**为进程内内存并告警，**绝不静默写明文文件**。
- 实例密钥 → `data_dir/ipc.key`（0600）。
- 模型选择（`model_provider` / `model_id` / `model_base_url`）→ `data_dir/config.toml`。密钥不入该文件。

---

## 4. 事件模型

### 4.1 字段与不变量

结构体 `TaskEvent`（`runtime/task.rs`）：

| 字段 | 类型 | 不变量 |
| --- | --- | --- |
| `event_id` | `String` | 全局唯一，UUIDv7（时间有序） |
| `task_id` | `String` | 归属任务 |
| `seq` | `u64` | **任务内单调递增**，由存储分配（`SELECT COALESCE(MAX(seq),0)+1 WHERE task_id=?`），从 1 开始 |
| `created_at` | `i64` | Unix epoch **毫秒** |
| `schema_version` | `u32` | 行级事件 schema 版本；常量 `TaskEvent::SCHEMA_VERSION = 1` |
| `kind` | `EventKind` | 事件类型（序列化后即 DB 的 `kind` / `payload`） |

`seq` 与任务续传/幂等对齐（`NFR-REL-1`）：`Store::events(task_id, after)` 按 `seq ASC` 取 `seq > after`，
即「按序号续传」。

### 4.2 事件类型（DB `kind` 字符串）

| `kind` | 载荷字段 | 写入时机 |
| --- | --- | --- |
| `task_created` | — | `insert_task` |
| `state_changed` | `from`, `to` | 每次合法状态转移 |
| `policy_evaluated` | `risk`, `allowed`, `reason`, `policy_version`, `grant_id?` | 每次**工具调用**的判定（可解释、可回溯到策略版本与命中的授权；`grant_id` 为 `Grant::id()` 的 16 hex，续期不变、无授权时缺省。纯预览 `/v1/policy/evaluate` 不写事件） |
| `approval_requested` | `approval_id` | 创建审批请求 |
| `approval_decided` | `approval_id`, `approved`, `reason` | 批准 / 拒绝 / 过期 |
| `tool_started` | `tool`, `idempotency_key`, `params_hash` | 工具开始执行前 |
| `tool_finished` | `tool`, `ok`, `idempotency_key` | 工具执行结束后 |
| `agent_message` | `role`, `preview` | 模型/用户消息（**仅预览，非全文**） |
| `note` | `text` | 自由备注（如失败摘要） |
| `dependency_propagated` | `reason` | DAG 上游终态导致本任务被终结（P3.2 / ADR-0009；reason ∈ `upstream_failed` / `upstream_timed_out` / `upstream_cancelled`） |
| `plugin_denied` | `plugin` / `code` / `reason` | 插件准入拒绝（ADR-0014）：配额 / 订阅层面不让进 Agent Loop，任务转 `failed`；与 `policy_evaluated` 的策略拒绝分开记。创建前被拒没有任务行，记到 `system` 伪任务便签 |

序列化契约：`#[serde(tag = "type", rename_all = "snake_case")]`，即 `payload` JSON 内含 `type` 字段。

### 4.3 默认不含正文与密钥（`NFR-PRIV-1`）

事件**默认不含正文与密钥**，由类型设计保证：

- `tool_started` 只落 `params_hash`（参数哈希），**不落明文参数**。
- `agent_message` 只落 `preview`（预览片段），**不落完整对话正文**。
- 审批事件只落 `approval_id` 与布尔/原因，**不落参数明文**。

> 注意事项：`note.text` 是自由文本（例如 `run_task` 失败时写入错误字符串），其是否含敏感内容取决于写入方。
> `secret::redact` **只作用于 tracing 日志**（`logging.rs` 的 writer），**不经过事件写入路径**；
> 因此事件里自由文本字段的脱敏由调用方负责。

---

## 5. 迁移与版本化

- **机制**：`MIGRATIONS: &[&str]` 数组，索引 + 1 即版本号；逐条与 `PRAGMA user_version` 比较，
  只执行未应用的脚本，执行后写回 `user_version`（`store/mod.rs` `migrate()`）。
- **只追加，不改历史**：已发布的迁移脚本一经提交不再修改；新增 schema 变更只能追加新脚本（v4、v5…）。
- **向前兼容**：旧库能跑到新版本；读取侧对未知状态**报错而非静默降级**（如 `TaskState::parse` 遇到未知值返回错误）。
- **不支持隐式降级**：不支持用新版本二进制打开的库回退到旧版本；也不做自动 down-migration。
- **当前版本**：`MIGRATIONS.len() == 3` → `user_version = 3`（v1 基础表 / v2 `pending_exec` / v3 `devices`）。
  `Store::schema_version()` 返回该值。
- **时间格式**：所有时刻列（`created_at` / `updated_at` / `expires_at` / `decided_at` / `revoked_at`）统一为
  **Unix epoch 毫秒（i64）**，由 `chrono::Utc::now().timestamp_millis()` 生成。
  例外：连接票据载荷里的 `e` 为 **epoch 秒**（`device/mod.rs`）。
- **行级事件版本**：`task_events.schema_version` 与数据库级 `user_version` **相互独立**；
  前者描述单条事件的载荷契约，后者描述表结构。

---

## 6. `session`（JSONL）与业务表（SQLite）的边界

`ARCHITECTURE.md` §1.1 已规定：`session/` 与 `store/` 是两套东西，**不可合并**。本节记录其存储形态。

| 维度 | session（JSONL） | 业务表（SQLite） |
| --- | --- | --- |
| 落点 | `<data_dir>/sessions/<task_id>.jsonl` | `<data_dir>/pally.db` |
| 实现 | `rpi-harness` 的 `JsonlSessionStorage`（header `version = 4`） | `store/` 自研 SQL |
| 内容 | 对话与执行的**连续记录**（每帧一行） | 任务状态、事件、审批、幂等、设备 |
| 角色 | **崩溃恢复单位**（从最后提交帧恢复，撕裂尾帧修复，不重放整轮） | **授权判定依据**（可回溯到授权与参数） |
| 关联 | 由 `tasks.session_id` 指向（当前等于 `task.id`） | 逻辑外键 `task_id` → `tasks.id` |

关键约束：

- **不能互相替代**：业务表不能当 session 用（它不保证执行连续性），session 不能当业务/审计用
  （它不是授权判定的权威来源）。
- **正文留在这里**：对话正文只在 session JSONL；业务表默认不落正文（§4.3）。
- **恢复语义不自动重放**：`interrupted` 任务需人工 `pally task resume|abandon`；
  session 只提供「恢复到哪一帧」，是否继续由人或策略决定。

---

## 7. 留存、删除与导出/迁移

### 7.1 默认不采集正文（`NFR-PRIV-1`）

- 业务表默认不落正文与密钥（§4.3）；`Config.log_body` 默认 `false`。
- 日志侧统一脱敏（`secret::redact`）后才写出 stderr。
- 共享场景下只传白名单字段（`PRD.md` §7.3）——该能力随连接器/主动流水线实现（`ROADMAP` P1.4）。

### 7.2 删除与撤销的现状（如实）

- **保留清理已落地（2026-11-01）**：新增配置项 `retention_days`（默认 30，`0` = 永久保留）。
  `pally serve` 启动时与每日定时清理两张表：`task_events`（按 `created_at`）与 `idempotency`
  （后者存工具输出全文，是历史增长最快的表）。`tasks` / `task_events` 之外的表不清理。
- `approvals` / `pending_exec`：无保留期，随任务保留。
- `devices` 用**软撤销**（写 `revoked_at`），不物理删行。
- 审批过期是**状态标记**（`sweep_expired` 写 `status = expired`），不删行。
- 目前**没有**「按任务删除」或「整库擦除」的 API。

### 7.3 导出 / 迁移（`NFR-PORT-1`）：已实现（P1.8）

`pally export` / `pally import`（`apps/cli/src/commands/port.rs`）：

- **导出**：全部业务表（tasks / events / approvals / 幂等 / `pending_exec` / devices / sync 游标 / 去重来源 / 主动建议 / **用量** / **联邦七表**：对端、规则、许可、收件箱、出站、回执、防重放）的 JSON 快照。
  文件写盘权限 **0600**（含设备凭据哈希，按敏感文件对待）。
- **不含**：实例密钥 `ipc.key`、Keychain 里的模型 Key、联邦私钥 `federation.json`、
  `session/` 的会话 JSONL（前两者按 `NFR-PRIV-1` 不出本机；联邦私钥不导出 = 换机后需重新签发身份）。
- **导入**：`--replace` 清空业务表整体恢复；默认合并（`INSERT OR IGNORE`，同主键保留本地，重复导入幂等）。
- **不随快照导出**（迁移时需单独处理）：`config.toml`（非密钥配置，可直接复制）、`mcp.json`（MCP server 配置）、
  联邦私钥 `federation.json`、Relay agent 身份 `relay_agent.json`、`sessions/`（会话正文）、`ipc.key`。
  前三者不含密钥但属「本机身份/配置」，复制与否由用户决定；后三者按 `NFR-PRIV-1` 不出本机。

实测（P1.8）：导出 → 新 data dir 导入 → 任务/审计事件/设备全部恢复；重复导入 0 行。
托管形态的表映射仍属 §7.4 的规划，不在本文承诺。

### 7.4 托管 PostgreSQL 映射（规划，未实现）

`ARCHITECTURE.md` §3.5 给出的本地/托管对应关系，**托管侧当前未实现**。映射预期如下（仅方向，非承诺）：

| 数据 | 本地（现状） | 托管（规划） | 阶段 |
| --- | --- | --- | --- |
| 任务 / 事件 / 审计 | SQLite（`tasks`/`task_events`） | PostgreSQL | `ROADMAP` P1.8 |
| 会话正文 | 本地 JSONL，默认不上云 | 可选上云（按用户开关） | `ROADMAP` P1.8 |
| 密钥 | OS Keychain | 托管 Secret 后端 | `ROADMAP` P1.8 |
| 设备 / 票据 | SQLite `devices` + 无状态票据 | 云端控制面 | `ROADMAP` P1.1 |
| Schema | 手写 SQL + `user_version` | 同（版本化迁移向前兼容） | — |

> 托管映射的字段级对照留待 P1.8 设计时另文给出；本文不臆造托管表结构。

---

## 8. 变更记录

| 版本 | 日期 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1.0-draft | 2026-10-24 | 初稿 | — |
| v0.1.1-draft | 2026-11-01 | §7.2：保留清理落地（`retention_days`，默认 30；serve 启动 + 每日清理 `task_events` 与 `idempotency`） | — |
| v0.1.2-draft | 2026-11-02 | §3.5：`idempotency` 表新增「结果未知」标记行说明（`unknown:` 前缀键，不含 step；G-3）；头部版本号与变更记录对齐（此前头部仍写 v0.1.0） | — |
| v0.1.3-draft | 2026-11-02 | §4 事件种类加 `plugin_denied`（ADR-0014 插件准入拒绝；加法，旧事件不受影响） | — |

---

## 附：本文引用的关键源码

- `apps/cli/src/store/mod.rs` —— `MIGRATIONS`（实际 DDL）、`Store`（PRAGMA、迁移、各表读写）
- `apps/cli/src/runtime/task.rs` —— `Task`、`TaskState`、`TaskEvent`、`EventKind`、`SCHEMA_VERSION`
- `apps/cli/src/runtime/mod.rs` —— `Runtime::open`（恢复扫描、实例密钥/主 token）、`TICKET_TTL_SECS`、设备与票据
- `apps/cli/src/approval/mod.rs` —— `ApprovalRequest`、`ApprovalStatus`、`ttl_for`
- `apps/cli/src/policy/mod.rs` —— `Risk`、`Action`（`parameters_hash`）、`Grant`、`Engine`
- `apps/cli/src/device/mod.rs` —— `DeviceRecord`、票据签发/校验、实例密钥
- `apps/cli/src/session/mod.rs` —— session JSONL 落盘与崩溃恢复
- `apps/cli/src/secret/mod.rs`、`apps/cli/src/config.rs` —— 密钥落点与 `data_dir`/`db_path`
- `apps/cli/src/api/mod.rs` —— `EventView`（审计视图复用 `task_events`）
