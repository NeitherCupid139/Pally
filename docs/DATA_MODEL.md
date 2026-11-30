# DATA_MODEL — 数据模型与本地存储

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-DATA-MODEL |
| 状态 | 生效 |
| 负责 | 核心实体与落地表的对应、本地 SQLite schema、事件模型、迁移规则、留存与导出/迁移 |
| 不负责 | 任务状态机的状态集合与转移（`PRD.md` §4.4、`ARCHITECTURE.md` §3.3）；权限与审批语义（`PRD.md` §5、[`PERMISSIONS.md`](PERMISSIONS.md)）；IPC 契约字段与端点（`ARCHITECTURE.md` §4、[`API_SPEC.md`](API_SPEC.md)）；DDL 文本（以 `apps/backend/src/store/mod.rs` 的 `MIGRATIONS` 为准） |
| 上游 | `PRD.md` §7（核心实体与事件字段）、§5（授权字段与风险等级）、§8（NFR 编号）；`ARCHITECTURE.md` §3.5（存储）、§1.1（`session/` 与 `store/` 边界）；`TECH_STACK.md` §1.4（`rusqlite` 与迁移） |
| 下游 | `PERMISSIONS.md`（授权与审批落库）、`API_SPEC.md`（接口形状）、`COST-MODEL.md`（用量口径）、`AGENT_RUNTIME.md`（读写语义） |

> **代码是唯一真源。** 本文记录**已经落地**的存储事实（以 `apps/backend/src/store/mod.rs`、`runtime/task.rs`、
> `device/mod.rs`、`approval/mod.rs`、`policy/mod.rs`、`session/mod.rs` 为准），
> 尚未建表的实体在 §2 明确标注为「无表」。
> 当本文与代码冲突时，**先以代码为准修正本文**，必要时再改代码。
>
> **迁移期有两套后端**（ADR-0050）：Go 版 `apps/backend` 仍是生产后端；Go 版 `apps/backend`
> 是迁移目标，它的存储与状态机在 `apps/backend/internal/{store,tasks}/`。两套**同语义**：
> 状态集合、合法转移表、事件模型、迁移规则、时间格式与本文一致；本文的字段口径对两者都适用，
> 具体 DDL 各自以代码为准。

---

## 1. 本文职责与不负责

**本文负责**

- 核心实体（`PRD.md` §7.1）与本地落地表之间的对应关系，以及每个实体的落地形态。
- 本地 SQLite **实际** schema：逐表列出字段、类型、主键、索引与约束。
- 事件模型：`event_id`、`seq`、`type`、`created_at`、`schema_version` 的语义与不变量。
- 迁移与版本化规则（`schema_version`、向前兼容、禁止隐式降级、时间格式）。
- `session`（JSONL）与业务表（SQLite）的边界。
- 留存、删除、导出/迁移的规则；托管映射只记未实现的方向。

**本文不负责**

- 任务状态机的状态集合与合法转移表 → 见 `PRD.md` §4.4（定义）与 `ARCHITECTURE.md` §3.3（实现侧不变量）；
  本文只记「`state` 列取这些值」。
- 权限与审批的语义、撤销规则 → 见 `PRD.md` §5；细则文档 [`PERMISSIONS.md`](PERMISSIONS.md)。
- IPC 契约字段与端点 → 见 `ARCHITECTURE.md` §4 与 [`API_SPEC.md`](API_SPEC.md)。
- 具体 DDL 迁移脚本的文本 → 以 `apps/backend/src/store/mod.rs` 的 `MIGRATIONS` 数组为准，本文不复制脚本。

---

## 2. 核心实体总表

实体清单来自 `PRD.md` §7.1。下表的「落地」列如实反映当前代码。

| 实体 | 定义来源 | 落地 | 状态 |
| --- | --- | --- | --- |
| `User` | PRD §7.1 / ADR-0015 | 本机不建表（owner token + `Device` 承载本机身份）；账户身份在 `apps/server` 的 D1 `user` 表（Better Auth） | 服务端 D1 已实现；本机仍无 `User` 表 |
| `Device` | PRD §7.1 / `device/mod.rs` | `devices` 表（只存 `device_secret` 哈希，另存心跳时间与 Ed25519 公钥） | 本地 SQLite 已实现 |
| `AgentInstance` | PRD §7.1 | **无表**。实例密钥落 `data_dir/ipc.key`（0600），主 token 为进程内 `instance_token` | 无表 |
| `Conversation` / `Message` | PRD §7.1 | **不落 SQLite**；落 session JSONL（见 §6） | 已实现（非 SQLite 落盘） |
| `Task` / `TaskEvent` | PRD §7.1 / `runtime/task.rs` | `tasks` + `task_events` | 本地 SQLite 已实现 |
| `Tool` / `Connector` | PRD §7.1 / `tools/mod.rs` | **无表**。工具在 `Registry` 内存注册；`connectors/` 目录未建，连接器能力由 `tools/`（mail / reminders / calendar）承担 | 部分实现；`Connector` 无表 |
| `ApprovalRequest` | PRD §4.5 / `approval/mod.rs` | `approvals` + `pending_exec` | 本地 SQLite 已实现 |
| `Policy` / `Grant` | PRD §5.1 / `policy/mod.rs` | **无表**。`Engine::permissive_local()` 内存态，`grants` 默认空；`Grant` 结构与匹配逻辑已实现但未持久化 | 部分实现；持久化规则见 `PERMISSIONS.md` |
| `SharedEvent` | PRD §5.4 | **无表**；跨 Bot 共享的落地形态是信封 + `federation_inbox`（见 §3.13） | 已实现（信封与收件箱，非 `SharedEvent` 表） |
| `AuditRecord` | PRD §7.1 | **未单独建表**；审计视图 `EventView` 复用 `task_events` | 已实现（复用事件表） |
| `federation_peers` | 跨 Bot 身份 | 对端 Ed25519 签名公钥 + X25519 加密公钥 + 撤销时间 | `pally fed peer`；撤销后立即不可验签 |
| `federation_permits` | 跨 Bot 授权 | 一次性短时许可（peer + fields + expires_at + consumed_at） | `pally fed permit`；消费后不可复用 |
| `federation_rules` | 跨 Bot 授权 | 持续规则（peer + scope + mode + expires_at + revoked_at） | `pally fed rule`；撤销即时生效 |
| `federation_receipts` | 跨 Bot 回执 | 投递确认（`message_id` 唯一，幂等） | `pally fed receipt/acks` |
| `federation_seen` | 跨 Bot 防重放 | 已见 `message_id`（唯一约束 = 防重放） | `receive()` 先验签后登记 |
| `HealthSample` | P1.12「心情 ← HRV」+ 心率 / 睡眠同一管线 | `health_samples`（只存数字：`(metric, recorded_at)` 主键 + 按指标的数值 + 同步时间；无正文） | iOS 壳经 HealthKit 授权读取后按指标经 `POST /v1/connector/health/sync`（原生专用）推送；同指标同时间戳幂等覆盖；厂商 CSV 走 `health_import` 进同一张表 |
| `SpendRecord` | P1.12「消费」 | `spend_records`（金额 + 分类/备注 + 消费/记账时间） | 用户在会话里发账单，模型提取后经 `spend_log` 工具记账；无系统数据源，不碰支付通道 |
| `federation_inbox` | 跨 Bot 收件 | 收件箱（白名单字段原样 JSON，按不可信输入处理） | `pally fed inbox` |
| `federation_outbox` | 跨 Bot 出站 | 待发 / 已发信封（`sent_at` 为空 = 待发） | `/v1/federation/send` 落队 |
| `UsageRecord` | PRD §7.1 | `usage_records` | 每次模型调用一条：provider/model/input/output/cache/total/cost（只存数字，不落正文）；`pally usage` 与 `GET /v1/usage` 聚合 |
| `Project` | ADR-0034（个人工作区） | `projects` + `project_docs`；`tasks.project_id` 指回项目 | 任务的作用域与共享上下文（同标题覆盖的文档，注入项目内每个任务的提示词）；本地单用户，无成员 / 无权限字段 |
| `user` / `session` / `account` / `verification` / `deviceCode` | ADR-0015 / ADR-0017（Better Auth） | `apps/server/schema.sql`（D1）；日期存 ISO-8601 文本，布尔存 0/1 | 登录身份（OAuth 会话 + 一次性令牌）；`deviceCode` 表随设备码流程停用而保留（不再写入）；**不含**订阅 / 配额 / 计费字段 |

> 说明：`AuditRecord` 没有独立表，`pally audit` / `audit.list` 直接读 `task_events`
> （见 `apps/backend/src/api/mod.rs` 的 `EventView`）。这是有意的复用，不是遗漏。
>
> 天气与产物预览都**不新增表**：天气围栏由 CLI 在结果落库前确定性补全（Open-Meteo + 本机城市表，
> ADR-0022），完整视图随 `kind:"weather"` 消息留在会话内存态（专用天气端点/工具仍不存在，ADR-0022）；
> 产物预览只读 `work_dir` 内的 HTML 文件，或打开 agent 经 bash 启动的回环
> dev server（URL 随 `GET /v1/deliverables` 的 `dev_servers` 列出，不落库；ADR-0018 / ADR-0018）；
> `tasks.result` 仍是字符串，不含结构化天气字段。

---

## 3. 本地 SQLite 实际 schema

### 3.0 文件位置与连接设置

| 项 | 值 | 来源 |
| --- | --- | --- |
| 数据库文件 | `<data_dir>/pally.db`（文件权限 `0600`，`data_dir` 为 `0700`） | `config.rs` `db_path()`、`store/mod.rs` `Store::open` |
| 默认 `data_dir` | `~/.pally`（可由 `--data-dir` 或 `PALLY_DATA_DIR` 覆盖） | `config.rs` |
| 连接模型 | 单 `Connection` + `Arc<Mutex<..>>`（单进程运行时） | `store/mod.rs` `Store` |
| PRAGMA | `journal_mode=WAL`、`foreign_keys=ON`、`synchronous=NORMAL`、`busy_timeout=5000ms`、`cache_size=-64000`（64 MiB）、`temp_store=MEMORY`、`mmap_size=268435456` | `store/mod.rs` `Store::open` |
| 版本记录 | `PRAGMA user_version` | `store/mod.rs` `migrate()` / `schema_version()` |
| 工作区根目录 `work_dir` | 配置项（`--work-dir` / `PALLY_WORK_DIR`），缺省为进程当前目录；**不落表**，`GET /v1/resources` 的 `data.storage.work_dir` 回其绝对路径 | `config.rs`；宿主用它校验产物预览的路径边界（`ADR-0018`） |
| Craft 应用目录 | `<work_dir>/craft/<app-id>/`：模型写的网页（HTML + 随附样式 / 脚本），目录即应用边界。**不落表**：事实就是那批文件，清单端点每次现读。代码仍是改造前的 TSX 目录（`App.tsx` + `build/*`），待改造 | `craft/mod.rs`；`ADR-0037` |

关于 `WAL` + `synchronous=NORMAL`：按 SQLite 语义，崩溃不会损坏数据库，但掉电可能丢失最近若干**已提交**事务。
这是显式选择，不是缺陷；需要更强持久性时应评估该 PRAGMA。

### 3.0b Go 后端（`apps/backend`）schema

Go 后端沿用同一套表名与事务语义，但使用独立数据目录 `~/.pally-go`（切换生产前与 Go 的 `~/.pally` 并存），`PRAGMA user_version` 当前到 v14。
新增表：`task_deps(parent_id, child_id, kind, created_at)`、`devices`（只存 secret 哈希、公钥、心跳）、`sync_cursors`、`seen_sources`、`federation_outbox` / `federation_receipts` / `federation_permits`、`health_samples(metric, recorded_at)`、`spend_records`、`location_requests`。`tasks` 补齐 `bot_id` / `work_dir` / `model_profile` / `project_id`；审批表由 `internal/approval` 在同库创建，字段与 Go 对齐。
v14 追加 `a2ui_sessions` / `a2ui_streams` / `a2ui_stream_frames` / `a2ui_surfaces` / `a2ui_pending_functions` / `a2ui_start_requests`。第三方邮箱账号元数据落 `<data_dir>/remote-connectors.json`（不含令牌），凭据只进具名 Keychain 条目 `connector:<provider>:<email>`。
`pally port export/import` 导出这些业务表的 JSON 快照（不含密钥、`ipc.key`、session JSONL），可从 Go 库合并到 Go 库。

### 3.1 `tasks`

来源：`MIGRATIONS` v1（`result` 列由 v5 追加，`model_profile` 列由 v19 追加）。行 → 结构体映射见 `runtime/task.rs` 的 `Task`。

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `id` | `TEXT` | **PK** | 任务 id，`uuid::Uuid::now_v7()` 的字符串 |
| `title` | `TEXT` | `NOT NULL` | 标题（缺省取 prompt 前 40 字符，空 prompt 为「未命名任务」） |
| `prompt` | `TEXT` | `NOT NULL` | 用户输入原文 |
| `state` | `TEXT` | `NOT NULL` | 任务状态，取值见 `PRD.md` §4.4；解析失败即报错 |
| `seq` | `INTEGER` | `NOT NULL DEFAULT 0` | **该任务最新事件的 `seq`**（`task_events` 最大 `seq` 的镜像） |
| `step_seq` | `INTEGER` | `NOT NULL DEFAULT 0` | 步骤计数，参与幂等键（见 §3.5） |
| `session_id` | `TEXT` | 可空 | 绑定的 session id；当前运行时写为 `task.id` |
| `last_error` | `TEXT` | 可空 | 最近错误摘要（**不含正文**） |
| `result` | `TEXT` | 可空 | 任务产出（助手回复或工具执行输出），由 `set_result` 写入 |
| `model_profile` | `TEXT` | 可空 | 创建时钉扎的模型 Profile id（→ `model_profiles.id`；NULL = 全局默认）。续跑 / 排队消息沿用，改助理的模型只影响之后的对话 |
| `project_id` | `TEXT` | 可空 | 创建时钉扎的项目（→ `projects.id`，v26；NULL = 不属于任何项目）。按 `--project` / 工作目录归属解析后**不再随 cwd 变化**；`pally project assign` 可改 |
| `created_at` | `INTEGER` | `NOT NULL` | Unix epoch **毫秒**（`timestamp_millis`） |
| `updated_at` | `INTEGER` | `NOT NULL` | 同上 |

索引：`idx_tasks_created_at ON tasks(created_at DESC)`（列表查询 `ORDER BY created_at DESC`）、
`idx_tasks_project ON tasks(project_id, created_at DESC)`（项目看板按项目取任务）。

列序由 `store/mod.rs` 的 `TASK_COLUMNS` 单一持有（`get_task` / `list_tasks` / `project_tasks` 三处共用同一串 SQL 片段）。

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

索引：`idx_approvals_task ON approvals(task_id, status)`、`idx_approvals_created_at ON approvals(created_at DESC)`、
`idx_approvals_status_created ON approvals(status, created_at DESC)`（后两者由 v4 建）。

有效期来源：`approval::Service::ttl_for(risk)` 返回**秒**，落库时转毫秒（`now + ttl * 1000`）：
R1 = 1800s、R2 = 900s、R3 = 300s、R0 = 0（无窗口）。

过期是**状态标记**：`sweep_expired` 走单条 SQL（`UPDATE … WHERE status='pending' AND expires_at > 0 AND expires_at <= now`），
不删行；`Runtime::open` 启动时扫一次。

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

写入用 `INSERT OR REPLACE`（按 `approval_id` 去重）。清理路径：
`Runtime::execute_pending_approval` **只读查看** `pending_exec`，并以同 `approval_id` 的 durable
`run_steps` 状态作为崩溃分界：没有步骤 = 副作用尚未派发，落 `dispatched` 步骤后才执行；
`completed` / `failed` = 结果已知，只幂等删除该行；`dispatched` / `uncertain` = 结果未知，
保留人工对账入口且绝不重放。审批过期或被拒时（`approve_and_resume` 中状态非 `approved`）也调用
`delete_pending_exec` 作废该行。因此该表不存在「只增不删」的悬挂行。

### 3.4b Go 后端的 run/step 记账表（`apps/backend`，ADR-0050）

新后端在 `apps/backend/internal/store/store.go` 的迁移 v3 建三张同语义表（字段是 Go 侧的最小同构子集，
**无 undo_* 列**——补偿机制尚未移植）：

| 表 | 列 | 说明 |
| --- | --- | --- |
| `runs` | `id` PK、`task_id`、`status`、`created_at`、`updated_at` | 一个任务的活动 run（`queued` / `running` / `waiting_user`）；`BeginRun` 复用活动 run，否则新建并直接置 `running` |
| `run_steps` | `id` PK（= 幂等键）、`run_id`、`action`、`action_type`、`status`、`attempts`、`idempotency_key` UNIQUE、`params_hash`、`created_at`、`updated_at` | 步骤状态机 `prepared → dispatched → completed / failed / uncertain`；`completed` 永不重派，`dispatched`/`uncertain` 拒绝重发，失败的不可重试写需人工处理 |
| `idempotency` | `key` PK、`tool`、`result`、`created_at` | 与 Go 侧同语义：已确认结果按幂等键回放 |

幂等键为 `run:{run_id}:step:{sha256(logical_step_id)}`（`logical_step_id` = 工具名 + 参数哈希）；
`tool_started` / `tool_finished` 事件与 Go 侧同口径。`uncertain` 步骤会把 run 置 `waiting_user` 并落一条对账 `note`。

迁移 v5 另建 `memories`（`id` PK、`content`、`agent_id`、`source`、`source_task_id`、时间戳、`expires_at`、`invalid_at`）、
`scheduled_tasks`（cron 定义与运行状态）、`agents`（助理登记）与 `prefs`（通知偏好等小配置）；
迁移 v4 另建 `souls`（`bot_id` PK、`content`、`updated_at`）与 `usage_records`
（`id` PK、`task_id`、`created_at`、`provider`、`model`、四类 token 计数、`total_tokens`、`cost_usd`），
与 Go 侧同构；用量只落数字，不落提示词或回复正文（NFR-PRIV-1）。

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

**同表另有一类「结果未知」标记行**：键为
`unknown:{task_id}:{tool}:{parameters_hash}`（**不含 `step_seq`**——它要识别的是同一任务里
同一工具同一参数**跨步骤**的重放），`result` 存截断后的错误串。工具 runner 返回 `Err`
（传输失败 / 取消 / 崩溃，副作用是否发生不可知）且该工具 `retryable=false` 时写入；
下一次同参调用据此升级为人工确认；拿到已知结果后 `idempotent_delete` 删除。
前缀 `unknown:` 与真实幂等键（以 UUID 开头）不会冲突；随 §7.2 的保留清理一起按
`created_at` 删除。

### 3.6 `devices`

来源：`MIGRATIONS` v3（`last_seen` / `device_pubkey` 由 v8 追加）。结构体见 `device/mod.rs` 的 `DeviceRecord`。

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `id` | `TEXT` | **PK** | 设备 id，形如 `dev_<uuid-v7-simple>` |
| `name` | `TEXT` | `NOT NULL` | 设备名 |
| `secret_hash` | `TEXT` | `NOT NULL` | `device_secret` 的 SHA-256 hex（**明文不落库**） |
| `created_at` | `INTEGER` | `NOT NULL` | epoch 毫秒 |
| `revoked_at` | `INTEGER` | 可空 | 撤销时刻；`NULL` = 有效 |
| `last_seen` | `INTEGER` | 可空 | 最近活跃时刻（换票 / 用票成功 / 显式心跳），设备在线判定依据 |
| `device_pubkey` | `TEXT` | 可空 | 设备 Ed25519 公钥（hex），Federation 验签地基；注册/轮换时设置 |

索引：仅主键。撤销即时生效（票据校验时查此表），重复撤销幂等（`WHERE revoked_at IS NULL` 不覆盖时间戳）；
`last_seen` / `device_pubkey` 的更新同样带 `revoked_at IS NULL` 守卫。
票据本身**无状态、不落表**：格式 `tk1.<b64url(payload)>.<b64url(hmac)>`，`payload={"d","e","n"}`，
`e` 为 **epoch 秒**过期；有效期见 `runtime::TICKET_TTL_SECS = 900`（约 15 分钟）。

### 3.7 表间关系与未声明的约束

- 逻辑外键：`task_events.task_id`、`approvals.task_id`、`pending_exec.task_id`、`usage_records.task_id`
  → `tasks.id`；`pending_exec.approval_id` → `approvals.id`；
  `task_deps.parent_id` / `task_deps.child_id` → `tasks.id`；
  `tasks.model_profile` / 指派关系里的 profile id → `model_profiles.id`（解析失败显式报错，不级联）。
- 联邦各表的 `peer` / `sender` / `device_id` 列存对端 `device_id`，但**不要求该对端已登记**
  （`federation_permits` / `federation_outbox` 允许先签发后登记；只有收信验签时要求公钥存在且未撤销）。
- **DDL 中未声明任何 `FOREIGN KEY`**：即使 `PRAGMA foreign_keys = ON` 已开启，当前也没有 FK 生效。
  关联由应用层维护，删除任务不会级联清理子表。
- 除主键（隐含 UNIQUE）与 `NOT NULL` 外，**没有 `CHECK`、没有额外 `UNIQUE`**；默认值仅三处：
  `tasks.seq` / `tasks.step_seq`（`DEFAULT 0`）与 `suggestions.status`（`DEFAULT 'pending'`）。
- 行级 `schema_version` 列：**仅 `task_events` 有**；其余表的版本只在 `PRAGMA user_version`。
- 固定伪任务：`Store::append_system_note` 会在 `tasks` 里 `INSERT OR IGNORE` 一行 `id = 'system'`
  （标题「系统事件」、状态 `succeeded`），供无任务归属的审计便签（主动流水线、联邦出站共享）复用事件表。

### 3.8 环境变量与秘密的落点（不属于业务表）

- 模型 API Key、`DeviceKey`、`RelayTicket` → OS Keychain（`secret/mod.rs`，service `dev.pally.runtime`）；
  不可用时**显式降级**为进程内内存并告警，**绝不静默写明文文件**。
  各模型 Profile 的 Key 是具名条目 `model-api-key:<profile_id>`（`Store::open_named`，连接器凭据同机制）。
- 实例密钥 → `data_dir/ipc.key`（0600）。
- 联邦身份（Ed25519 + X25519 私钥）→ `data_dir/federation.json`（0600）。
- 模型选择（`model_provider` / `model_id` / `model_base_url`）→ `data_dir/config.toml`。密钥不入该文件。

### 3.9 `task_deps`

来源：`MIGRATIONS`（`CREATE TABLE IF NOT EXISTS`；同一建表语句在数组末尾幂等重放）。父任务 → 子任务的有向边。

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `parent_id` | `TEXT` | **PK(联合)** | 父任务 id（逻辑外键 → `tasks.id`） |
| `child_id` | `TEXT` | **PK(联合)** | 子任务 id（逻辑外键 → `tasks.id`） |
| `kind` | `TEXT` | `NOT NULL` | `fanout`（委派）或 `join`（聚合依赖）；CLI 写入时校验取值 |
| `created_at` | `INTEGER` | `NOT NULL` | epoch 毫秒 |

索引：`idx_deps_child ON task_deps(child_id)`。主键 `(parent_id, child_id)` 使同一条边重复写入幂等。

写入侧不变量（`store::add_task_dep`，单事务）：自依赖即拒；子任务必须已存在；环检测为从 `child` 沿
`parent_id` 方向 BFS，可达 `parent` 即拒（覆盖跨层环与下游环）。

### 3.10 `sync_cursors`

来源：`MIGRATIONS` v6。断线续传的位置型游标，按客户端隔离。

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `client_id` | `TEXT` | **PK** | 客户端身份：`owner` 或某台设备 id |
| `last_acked_seq` | `INTEGER` | `NOT NULL` | 已确认消费到的**全局位置**（不是任务内 `seq`） |
| `acked_at` | `INTEGER` | `NOT NULL` | 最近一次 ack 的时刻，epoch 毫秒 |

不变量（`Store::ack_sync`）：游标**只前进**；同值重放幂等放行；严格回退返回冲突（API 侧 `409 cursor_regressed`）；
位置超过当前事件总数返回冲突（`409 cursor_ahead`）。从未 ack 过的客户端读作 `0`。

### 3.11 `seen_sources` 与 `suggestions`

来源：`MIGRATIONS` v7。主动服务流水线的去重与产出：外部事件**只产出建议**，执行永远由用户 accept 触发（`PRD.md` §7.2）。

`seen_sources`：

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `dedupe_key` | `TEXT` | **PK** | 去重键 `{source}:{ext_id}` |
| `seen_at` | `INTEGER` | `NOT NULL` | 首次见到该来源条目的时刻，epoch 毫秒 |

`suggestions`：

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `id` | `TEXT` | **PK** | 建议 id，形如 `sug_<uuid-v7-simple>` |
| `source` | `TEXT` | `NOT NULL` | 来源（Source 名，如 `reminders` / `calendar`） |
| `ext_id` | `TEXT` | `NOT NULL` | 来源侧条目 id |
| `title` | `TEXT` | `NOT NULL` | 建议标题 |
| `detail` | `TEXT` | `NOT NULL` | 建议正文（给用户看的摘要，**不含正文全文**，`NFR-PRIV-1`） |
| `risk` | `TEXT` | `NOT NULL` | 策略引擎给出的 `R0`–`R3` |
| `reason` | `TEXT` | `NOT NULL` | 可解释原因（Policy 产出） |
| `dedupe_key` | `TEXT` | `NOT NULL` | 与 `seen_sources.dedupe_key` 同值 |
| `status` | `TEXT` | `NOT NULL DEFAULT 'pending'` | `pending` / `accepted` / `dismissed` |
| `created_at` | `INTEGER` | `NOT NULL` | epoch 毫秒 |
| `decided_at` | `INTEGER` | 可空 | 用户决定时刻，epoch 毫秒 |

索引：`idx_suggestions_status ON suggestions(status, created_at DESC)`。

写入不变量：`insert_suggestion_dedup` 在同一事务里「查 `seen_sources` → 登记去重 → 落建议」，
同一条外部事件只产生一次建议（重复即常态，不算错误）。决定走 `decide_suggestion`，
只对 `status='pending'` 生效；`accept` 另建任务，`dismiss` 仅改状态，两者都写 `system` 审计便签。

### 3.12 `usage_records`

来源：`MIGRATIONS` v9（`PRD.md` §7.1 `UsageRecord`，成本基线原料）；`context_window` 由 v27 追加。每次模型调用一条，**只存数字与模型标识**。

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `id` | `TEXT` | **PK** | 记录 id，UUIDv7 |
| `task_id` | `TEXT` | `NOT NULL` | 所属任务（逻辑外键 → `tasks.id`） |
| `created_at` | `INTEGER` | `NOT NULL` | epoch 毫秒 |
| `provider` | `TEXT` | `NOT NULL` | 模型供应商 |
| `model` | `TEXT` | `NOT NULL` | 模型标识 |
| `input_tokens` | `INTEGER` | `NOT NULL` | 输入 token 数 |
| `output_tokens` | `INTEGER` | `NOT NULL` | 输出 token 数 |
| `cache_read` | `INTEGER` | `NOT NULL` | 缓存读 token 数 |
| `cache_write` | `INTEGER` | `NOT NULL` | 缓存写 token 数 |
| `total_tokens` | `INTEGER` | `NOT NULL` | 合计 token 数 |
| `cost_usd` | `REAL` | `NOT NULL` | 供应商自报成本（美元） |
| `context_window` | `INTEGER` | 可空 | 该次模型真实上下文窗口（v27；老记录 = `NULL`，展示侧回落 128K） |

索引：`idx_usage_created ON usage_records(created_at DESC)`。聚合查询 `usage_summary(since_ms)`
按 `provider + model` 分组，输出 `calls` / `input` / `output` / `cache_read` / `cache_write` / `total` / `cost_usd`，
由 `pally usage --days N` 与 `GET /v1/usage?days=N` 暴露。

### 3.13 Federation 七表

来源：`MIGRATIONS` v11（peers / seen / inbox，`read_at` 由 `ensure_column` 守卫补列）、
v12（outbox / receipts）、v13（`federation_peers.enc_key_b64`）、v14（permits / rules）。
字段区一律按**不可信输入**处理（§4.3、`MULTI_AGENT.md` §4.3）。

`federation_peers`：

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `device_id` | `TEXT` | **PK** | 对端设备 id（`dev_<32 hex>`） |
| `public_key_b64` | `TEXT` | `NOT NULL` | 对端 Ed25519 验签公钥（base64，32 字节，登记时校验长度） |
| `added_at` | `INTEGER` | `NOT NULL` | 登记时刻，epoch 毫秒 |
| `revoked_at` | `INTEGER` | 可空 | 撤销时刻；`NULL` = 有效。撤销后 `federation_peer_key` 返回 `None` |
| `enc_key_b64` | `TEXT` | 可空 | 对端 X25519 加密公钥；为空 = 出站走明文并明确提示 |

`federation_seen`（防重放）：

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `message_id` | `TEXT` | **PK** | 已见信封 id；插入失败即重放 |
| `seen_at` | `INTEGER` | `NOT NULL` | 登记时刻，epoch 毫秒 |

`federation_inbox`（收件箱）：

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `message_id` | `TEXT` | **PK** | 信封 id |
| `sender` | `TEXT` | `NOT NULL` | 发送方 device_id |
| `received_at` | `INTEGER` | `NOT NULL` | 接收时刻，epoch 毫秒 |
| `expires_at` | `INTEGER` | `NOT NULL` | 信封过期时刻（发送侧声明，上限 24h） |
| `fields` | `TEXT` | `NOT NULL` | 白名单字段的 JSON（原样存储，不映射内部类型） |
| `read_at` | `INTEGER` | 可空 | 已处置时刻（`mark_federation_read`）；不删行 |

`federation_outbox`（出站队列）：

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `message_id` | `TEXT` | **PK** | 信封 id |
| `peer` | `TEXT` | `NOT NULL` | 目标对端 |
| `envelope` | `TEXT` | `NOT NULL` | 完整信封 JSON（含密文载荷） |
| `queued_at` | `INTEGER` | `NOT NULL` | 入队时刻，epoch 毫秒 |
| `sent_at` | `INTEGER` | 可空 | 送达时刻；`NULL` = 待发（`pending_federation_envelopes` 按入队顺序取出未发项，当前无调用方） |

`federation_receipts`（双边回执）：

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `message_id` | `TEXT` | **PK** | 被确认的信封 id（唯一约束 = 幂等） |
| `peer` | `TEXT` | `NOT NULL` | 回执签发者（= 原消息接收方） |
| `received_at` | `INTEGER` | `NOT NULL` | 回执声明收到时刻，epoch 毫秒 |
| `recorded_at` | `INTEGER` | `NOT NULL` | 本机记录时刻，epoch 毫秒 |

`federation_permits`（一次性短时许可）：

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `id` | `TEXT` | **PK** | 许可 id（`permit_<uuid-v7-simple>`） |
| `peer` | `TEXT` | `NOT NULL` | 被授权接收的对端 |
| `fields` | `TEXT` | `NOT NULL` | 允许字段的 JSON 数组（白名单内） |
| `created_at` | `INTEGER` | `NOT NULL` | 签发时刻，epoch 毫秒 |
| `expires_at` | `INTEGER` | `NOT NULL` | 过期时刻（`pally fed permit issue` 上限 1h） |
| `consumed_at` | `INTEGER` | 可空 | 非空 = 已用（一次性） |

消费是**原子**的：单条 `UPDATE … SET consumed_at=? WHERE id=? AND peer=? AND consumed_at IS NULL
AND expires_at > now AND EXISTS (SELECT 1 FROM json_each(fields) WHERE value = ?field)`，
返回受影响行数 > 0 才算授权成功。

`federation_rules`（持续规则）：

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `id` | `TEXT` | **PK** | 规则 id（`rule_<uuid-v7-simple>`） |
| `peer` | `TEXT` | `NOT NULL` | 被授权接收的对端 |
| `fields` | `TEXT` | `NOT NULL` | 允许字段（即 `scope`）的 JSON 数组 |
| `mode` | `TEXT` | `NOT NULL` | `once` / `recurring`；CLI 建的规则写 `recurring` |
| `created_at` | `INTEGER` | `NOT NULL` | 建立时刻，epoch 毫秒 |
| `expires_at` | `INTEGER` | `NOT NULL` | **必填**：有期限（`pally fed rule add` 上限 7 天） |
| `revoked_at` | `INTEGER` | 可空 | 撤销时刻；`revoke_federation_rule` 即时生效且幂等 |

无许可也无规则覆盖 = 拒绝出站（**默认不分享**）。撤销只写 `revoked_at`，不删行。

---

### 3.14 `health_samples`（v18）

`P1.12「心情 ← HRV」+ 余项「心率 / 睡眠同一管线」`：iOS 壳经 HealthKit 授权读取的健康样本，`POST /v1/connector/health/sync`（原生专用，iOS only）**按指标**推送入库；`health_import` 工具从厂商 CSV 导入走同一张表。

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `metric` | `TEXT NOT NULL`（主键之一） | 指标：`hrv_sdnn` / `resting_hr` / `sleep_minutes`（未知指标在端点与导入工具两侧拒收） |
| `recorded_at` | `INTEGER NOT NULL`（主键之一） | 样本结束时间（epoch 毫秒）；主键 `(metric, recorded_at)` → 同指标同样本重复推送幂等覆盖，不同指标同刻度不互踩 |
| `value` | `REAL NOT NULL` | 按 `metric` 的数值；范围（生理合理区间，越界拒收）：`hrv_sdnn` 5–350 ms、`resting_hr` 20–250 bpm、`sleep_minutes` 1–1440 分钟 |
| `synced_at` | `INTEGER NOT NULL` | 最近一次入库时间（epoch 毫秒） |

v16→v18：原表主键只有 `recorded_at`，多指标会同刻度相撞，且 `value_ms` 列名绑死 HRV 单位——v18 重建表为主键 `(metric, recorded_at)` + 通用 `value` 列，存量行全部归属 `hrv_sdnn`（v16 时代只有 HRV 一种指标）。

消费方：`mood_check`（HRV）/ `heart_rate_check`（静息心率）/ `sleep_check`（睡眠时长）三个内建工具（`tools/health.rs`）各按自己的指标读 30 天窗口对照个人基线给参考提示；`health_import` 工具（`health.write`=R1，路径限 work_dir、策略对 work_dir 外路径另行抬 R2）从佳明/华米等厂商导出的 CSV 导入——每行「时间戳,数值」，范围按指标校验；数据最小化——只存数字，无正文（`NFR-PRIV-1`）。

### 3.15 `spend_records`（v17）

`P1.12「消费」`：账本内容全部来自**用户主动发来的账单**（会话里说一句或粘贴文本），`spend_log` 内建工具（`spend.log`=R1）由模型提取字段后写入；无系统数据源、不碰支付通道。

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | 行号 |
| `amount` | `REAL NOT NULL` | 支出金额（正数；端侧限 `(0, 1e6]`） |
| `category` / `note` | `TEXT` | 分类 / 备注原文，可空 |
| `spent_at` | `INTEGER NOT NULL` | 消费发生时间（epoch 毫秒；日期缺省=现在，给 `YYYY-MM-DD` 按本地午间落点） |
| `created_at` | `INTEGER NOT NULL` | 记账时间（epoch 毫秒） |

消费方：`spend_summary` 内建工具（`spend.read`=R1）按天数窗聚合总额/分类小计/最大单笔。

### 3.16 `model_profiles`（v19）

**每个助理可绑各自的模型**：可指派的命名模型清单。导入（`POST /v1/model/import/apply`）总是建档；指派关系不在本表——存在壳侧 Bot 的 `model` 字段（profile id）与任务行的 `tasks.model_profile`（创建时钉扎）。**不含密钥**——每个 profile 的 Key 在 OS Keychain 具名条目 `model-api-key:<profile_id>`（`secret::Store::open_named`，与连接器凭据同机制），永不入库、不进 API 响应。

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `TEXT PRIMARY KEY` | profile id，复用导入候选 id（如 `pi:openai` / `codex:openai`），upsert 天然去重 |
| `provider` | `TEXT NOT NULL` | wire 协议口径：`anthropic` / `openai-compatible` |
| `model` | `TEXT NOT NULL` | 模型 id（如 `gpt-4o`） |
| `base_url` | `TEXT` | 自定义端点，可空 |
| `label` | `TEXT` | 展示名（导入来源给的 `model_label`），可空 |
| `context_window` | `INTEGER` | 该模型的真实上下文窗口（v28）。导入时随模型数据迁来：pi `models[].contextWindow` / `modelOverrides.<id>.contextWindow`、OpenCode `models.<id>.limit.context`（含 models.dev 本地缓存）、Codex `model_context_window`。`NULL` = 来源没给，**不拿 128K 冒充**；展示侧才回落缺省口径 |
| `created_at` | `INTEGER NOT NULL` | 建档时间（epoch 毫秒）；upsert 不改 |

「跟随全局默认」（未指派）不走本表：全局默认仍是 config.toml 三行 + 运行时覆盖 + 主 Key 槽（`model-api-key`），解析路径零变化；但全局默认解析时会按同 provider/model/base_url 回查本表的 `context_window`（导入时两处同源），让「跟随全局默认」也用真实模型窗口。

### 3.17 `notifications`（v20）

桌面通知 feed。**投递时机是业务判定**：主动建议在免打扰窗口内只累积；窗口外且未超 `max_notifications_per_hour` 才写一行。桌面只取未 ack 的行并弹原生通知，不自行判断作息。

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `TEXT PRIMARY KEY` | `ntf_<uuid>` |
| `dedupe_key` | `TEXT NOT NULL UNIQUE` | 幂等键：本轮为 `suggestion:<id>` |
| `kind` | `TEXT NOT NULL` | `suggestion`（审批/任务通知当前由桌面快照 diff 产生） |
| `ref_id` | `TEXT` | 关联对象 id（建议 id） |
| `title` / `body` | `TEXT NOT NULL` | 短句；不落 prompt / 回复 / 邮件正文 |
| `created_at` | `INTEGER NOT NULL` | 写入时间（epoch 毫秒） |
| `ack_at` | `INTEGER` | 宿主已弹通知的时间；NULL = 待投递 |

索引：`idx_notifications_pending ON notifications(ack_at, created_at)`。该表是投递状态，不进入 `pally port export/import` 的业务表快照。

### 3.18 `memories`（v21；v23 FTS / v24 治理 / v29 管理 / v31 助理隔离）

助理长期记忆（P1.23）保存以后还会有用的事实与偏好，不保存对话正文。v31 起新记忆按助理隔离：任务级记忆工具由服务端从 `bot:<agent_id>:` 任务标题绑定 owner，不让模型选择归属；检索、提示词注入、编辑与删除都在 SQL 层限制到当前助理。升级前的记录通过 v31 的默认值保留在保留 owner `legacy_shared`，供各助理作为历史共享内容查看；不会自动改归属，只有用户显式执行 `memory.migrate` 才会迁入当前助理。

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `TEXT PRIMARY KEY` | UUIDv7 |
| `content` | `TEXT NOT NULL` | 一句话一个事实；同 owner 内同内容重复保存 = 幂等并刷新更新时间 |
| `created_at` / `updated_at` | `INTEGER NOT NULL` | epoch 毫秒 |
| `source` | `TEXT NOT NULL DEFAULT 'legacy/unknown'`（v29） | `assistant`（助理保存）、`user`（用户编辑 / 显式迁移）或存量未知来源 |
| `expires_at` | `INTEGER`（v29） | 可选失效时间，epoch 毫秒；`NULL` 表示永不过期。过期行不检索 / 注入，但仍在管理页显示 |
| `importance` | `INTEGER NOT NULL DEFAULT 5`（v24） | 重要度（1–10）；自动注入以命中词数优先、再以重要度和更新时间排序 |
| `last_accessed` | `INTEGER`（v24） | 最近检索 / 自动注入命中时间 |
| `invalid_at` | `INTEGER`（v24） | 双时态失效时间；行保留供审计，但不进入管理列表、检索或注入 |
| `agent_id` | `TEXT NOT NULL DEFAULT 'legacy_shared'`（v31） | 记忆 owner；旧行固定留在共享区，只有 `memory.migrate` 可改变归属 |
| `source_task_id` | `TEXT`（v31） | 来源任务 ID；仅作溯源，不存任务正文；管理列表可联表显示标题 |

v31 同时建 `agents(agent_id PRIMARY KEY, name, created_at, updated_at)` 登记表，用于校验非共享 owner。`legacy_shared` 是保留值，不登记为普通助理。记忆管理列表返回当前助理与旧共享记录的 owner、来源、最近使用与过期信息，列表读取本身不刷新 `last_accessed`；编辑 / 删除只作用于当前助理，旧共享记录须先显式迁移。记忆页手写的一条经 `memory.create` 以 `source='user'` 直接落在当前助理名下（不绑 `source_task_id`）。保存与编辑会保守拒绝明显的凭据、身份、财务及健康敏感内容；这是防线而非完整的敏感信息分类器。

**检索**：≥3 字搜索走 `memories_fts`（v23，FTS5 **trigram** external-content 虚表 + INSERT / UPDATE / DELETE 触发器，迁移内回填存量），按 bm25 排序；短查询与 FTS 零命中回落 LIKE 子串。`memory_search_for_agent` 在数据库过滤当前助理 + `legacy_shared`，不读取其他助理；自动注入 `memory_scan_terms_for_agent` 仅扫描同一范围，并把来源分别标作 `[当前助理]` 与 `[历史共享]`。任一查询词子串命中即入选，按命中词数、重要度、更新时间排序（见 [`AGENT_RUNTIME.md`](AGENT_RUNTIME.md)）。语义检索（sqlite-vec + embedding）待实测后再立项。

助理内写入经任务级 `memory_save` / `memory_delete` / `memory_invalidate` 工具；管理器经原生专用 `memory.update` / `memory.delete` / `memory.migrate` 端点。助理工具仍过 `GuardedRunner` / R1 审计（见 [`PERMISSIONS.md`](PERMISSIONS.md)）。

### 3.19 `souls`（v22）

助理 Soul（P1.26）——按助理的**人格底稿**（OpenClaw SOUL.md / Letta core-memory 的本库化）。真源在 CLI：用户经 `POST /v1/soul/set` 编辑（桌面桥 `soulGet`/`soulSet` 转发），模型经任务内 `soul_note` 工具自我追加或原地替换（自进化；任务级工具实例构造时钉住 bot，仍过 `GuardedRunner` 全管线）。run 时按任务标题前缀归属注入提示词（「## 你的 Soul」段）；没有底稿 = 与全局 `AGENT_RULES` 无差别。

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `bot_id` | `TEXT PRIMARY KEY` | 助理 id（UI 侧 `uid("b")`，与任务标题前缀同口径） |
| `content` | `TEXT NOT NULL` | 底稿全文；`soul_note` = 末尾追加 `- 一条调整`（带 `replaces` 时原地作废旧条目，supersede 语义）；全文上限 4000 字，超限拒绝写入提示合并；空串写 = 删行 |
| `updated_at` | `INTEGER NOT NULL` | epoch 毫秒 |

人格互换：`pally bot export|import`（Character Card V3 JSON 纯文本字段子集，`description` 承载 soul 全文；bot 名字等元数据在壳侧 storage.json，导出 `name` 以 bot_id 占位）。

### 3.20 `chat_messages`（v25）

对话 feed（单前台 Agent 主 Bot，ADR-0040）：前台 Chat Agent 的会话行。`user` 行是 `chat.send` 写入的用户消息（前台上下文；壳不渲染）；`assistant` 行是对用户可见的回复（落定即写——octet `TurnFinished` 先于工具执行，「先回复用户，再动工具」由此成立），前台回合失败（取消除外）也落一条固定文案的 `assistant` 结果行（`[回复失败] …`，不含正文 / 密钥 / 工具原始错误），与回复走同一拉取路径；`event` 行是后台产出的**汇报行**（双 Agent 通知泵落库：`[后台汇报 task=…]` / `[后台结束 task=… state=…]` 头 + 正文，只服务双 Agent 派发、`bot:` 前缀的任务），进上下文、经通知泵触发前台汇报回合（ADR-0033/0045）——`{{report}}` 展开取最新一条未转达的 event 行；端点不回。壳经 `GET /v1/chat/messages`（快照 = 最近 limit 条）与 `chatMessages` 事件按 `seq` 增量消费。

**A2UI 流回合的行生命周期**：`assistant` 行在**回合开始**即以空正文插入（`a2ui_start_stream`，流与稳定行由此锚定主键），正文随帧**原地 UPDATE**（delta 追加、complete 覆盖终稿，`seq` 不变）。消费方不能只按 `seq > 游标` 判新——游标越过在逧行后，完成正文就到不了；壳按「行 seq → 上次正文快照」对正文有变化的行重放应用（`chat-feed.ts`）。

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `seq` | `INTEGER PRIMARY KEY AUTOINCREMENT` | 单调递增，壳的拉取游标（`sync/latest` 的 `chat_seq` 即 `MAX(seq)`） |
| `bot_id` | `TEXT NOT NULL` | 助理 id（无 bot_id 的消息落 `default`） |
| `role` | `TEXT NOT NULL` | `user` / `assistant` / `event` |
| `text` | `TEXT NOT NULL` | 正文。会话语义下的落库（与 `tasks.result` / session JSONL 同口径）；event 行首行是 `[后台… task=…]` 头，正文为任务终态产出原文（含卡片围栏） |
| `task_id` | `TEXT`（可空） | 关联的后台任务（`event` 行与转达自该任务的回复行带） |
| `created_at` | `INTEGER NOT NULL` | epoch 毫秒 |

索引进迁移：`idx_chat_bot (bot_id, seq)`。表本身无主动裁剪（快照与拉取都只取尾部窗口）；接入保留策略待真实使用量再定。

### 3.21 `projects` 与 `project_docs`（v26）

项目（个人工作区，ADR-0034）：任务的作用域 + 一份共享上下文。两张表都**只有本地单用户语义**——无成员、无权限、无远程同步字段；共享上下文不出本机（`NFR-PRIV-1`）。

`projects`：

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `TEXT PRIMARY KEY` | 项目 id，UUIDv7（终端显示尾部 8 位） |
| `name` | `TEXT NOT NULL` | 项目名，**唯一**（`idx_projects_name`）：CLI / 契约允许用名字指代项目，重名就有歧义 |
| `root_dir` | `TEXT NOT NULL` | 项目工作目录的规范绝对路径（`project::normalize_root`：词法清理 + 存在则 canonicalize）。任务归属按它做前缀匹配（最具体者胜出） |
| `created_at` / `updated_at` | `INTEGER NOT NULL` | epoch 毫秒 |
| `archived_at` | `INTEGER`（可空） | 归档时刻（软删：任务与文档保留；归档后不参与按目录归属） |

`project_docs`：

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `TEXT PRIMARY KEY` | 文档 id，UUIDv7；同标题覆盖时 **id 不变**（是同一份文档） |
| `project_id` | `TEXT NOT NULL` | 所属项目（逻辑外键 → `projects.id`） |
| `title` | `TEXT NOT NULL` | 标题；`(project_id, title)` **唯一**（`idx_project_docs_title`）——覆盖的键，也是注入时的段落标题 |
| `body` | `TEXT NOT NULL` | 正文，**上限 8 000 字**（`Store::PROJECT_DOC_MAX_CHARS`）：注入无裁剪，超限写入即拒（与 Soul 的同一条纪律） |
| `updated_at` | `INTEGER NOT NULL` | epoch 毫秒 |

写入路径：人经 `pally project doc set|rm` 与 `POST /v1/project/doc/save|remove`；模型经任务级工具 `project_note`（动作 `project.write`，R1）。读取路径：项目内每个任务的系统提示词（`project::context_block`，总量上限 12 000 字，超出不注入并在提示词里说明）+ `pally project show --prompt`（看原文）。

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

单一写入点：`insert_event_on_tx` —— `append_events` / `insert_task` / `transition` 都经由它，
保证「事件行 + `tasks.seq` 更新」永远成对且与业务写同事务。

`seq` 与任务续传/幂等对齐（`NFR-REL-1`）：`Store::events(task_id, after)` 按 `seq ASC` 取 `seq > after`，
即「按序号续传」；跨任务续传另用全局位置（§3.10）。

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
| `note` | `text` | 自由备注（如失败摘要、出站共享便签） |
| `dependency_propagated` | `reason` | DAG 上游终态导致本任务被终结（ADR-0009；reason ∈ `upstream_failed` / `upstream_timed_out` / `upstream_cancelled`） |
| `plugin_denied` | `plugin` / `code` / `reason` | **已随插件挂点下线**（ADR-0014）：不再新增；历史行仅用于回溯旧任务，与 `policy_evaluated` 的策略拒绝始终分开记 |

序列化契约：`#[serde(tag = "type", rename_all = "snake_case")]`，即 `payload` JSON 内含 `type` 字段。
`kind_name()` 是入库 `kind` 列与 `audit.list` 契约共用的稳定名，**只增不改**；读取侧对缺字段容错
（`policy_version` 缺省 `0`、`grant_id` 缺省 `None`）。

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
- **只追加，不改历史**：已发布的迁移脚本一经提交不再修改；新增 schema 变更只能追加新脚本。
  **往已发布的 `CREATE TABLE` 里加列、加表同属改历史**，会让已越过该版本的库缺列缺表。
- **版本号 = 数组位置**：注释里的 `vN` 必须与位置一致；新迁移只能 push 到**末尾**——
  插到中间会被已越过该位置的老库永远跳过。
- **向前兼容**：旧库能跑到新版本；读取侧对未知状态**报错而非静默降级**（如 `TaskState::parse`
  遇到未知值返回错误）。
- **不支持隐式降级**：不支持用新版本二进制打开的库回退到旧版本；也不做自动 down-migration。
- **当前版本**：`MIGRATIONS.len() == 26` → `user_version = 26`。`Store::schema_version()` 返回该值。
- **列级补齐守卫**：`migrate()` 末尾的 `ensure_column` 按 `PRAGMA table_info` 判存在性后补
  `ALTER TABLE … ADD COLUMN`（幂等，缺列才补），当前只覆盖 `federation_inbox.read_at`。
  **新加列的正道是追加一条 `ALTER TABLE … ADD COLUMN` 迁移**，不要往 `ensure_column` 里堆。
- **时间格式**：所有时刻列（`created_at` / `updated_at` / `expires_at` / `decided_at` / `revoked_at` /
  `seen_at` / `acked_at` / `queued_at` / `sent_at` / `received_at` / `recorded_at` / `read_at` /
  `consumed_at` / `last_seen`）统一为 **Unix epoch 毫秒（i64）**，由
  `chrono::Utc::now().timestamp_millis()` 生成。
  例外：连接票据载荷里的 `e` 为 **epoch 秒**（`device/mod.rs`）。
- **行级事件版本**：`task_events.schema_version` 与数据库级 `user_version` **相互独立**；
  前者描述单条事件的载荷契约，后者描述表结构。

---

## 6. `session`（JSONL）与业务表（SQLite）的边界

`ARCHITECTURE.md` §1.1 已规定：`session/` 与 `store/` 是两套东西，**不可合并**。本节记录其存储形态。

| 维度 | session（JSONL） | 业务表（SQLite） |
| --- | --- | --- |
| 落点 | `<data_dir>/sessions/<task_id>.jsonl` | `<data_dir>/pally.db` |
| 实现 | octet `Session`（JSONL；Pally transcript 侧车 `<task>.transcript.jsonl`） | `store/` 自研 SQL |
| 内容 | 对话与执行的**连续记录**（每帧一行） | 任务状态、事件、审批、幂等、设备、用量、联邦 |
| 角色 | **崩溃恢复单位**（从最后提交帧恢复，撕裂尾帧修复，不重放整轮） | **授权判定依据**（可回溯到授权与参数） |
| 关联 | 由 `tasks.session_id` 指向（当前等于 `task.id`） | 逻辑外键 `task_id` → `tasks.id` |

关键约束：

- **不能互相替代**：业务表不能当 session 用（它不保证执行连续性），session 不能当业务/审计用
  （它不是授权判定的权威来源）。
- **正文留在这里**：对话正文只在 session JSONL；业务表默认不落正文（§4.3）。
- **恢复语义不自动重放**：`interrupted` 任务需人工 `pally task resume|abandon`；
  session 只提供「恢复到哪一帧」，是否继续由人或策略决定。
- **续跑读回**：`Sessions::read_transcript` 按时间顺序读 user / assistant 文本（含 `pally.transcript` custom 条目），供 `task.continue` 注入同一任务的下一轮；任务行与 `session_id` 不变。
- **可显式清除**：`pally task clear-session <id>` / `POST /v1/task/session/clear` 删除整份 JSONL；只有终态任务允许（`running` / `waiting_approval` / `interrupted` 是恢复单位）。任务行、`task_events` 审计与状态不受影响；之后再续跑 / 重跑会由 `open_or_create` 重建。

---

## 7. 留存、删除与导出/迁移

### 7.1 默认不采集正文（`NFR-PRIV-1`）

- 业务表默认不落正文与密钥（§4.3）；`Config.log_body` 默认 `false`。
- 日志侧统一脱敏（`secret::redact`）后才写出 stderr。
- 共享场景下只传白名单字段（`PRD.md` §7.3；`MULTI_AGENT.md` §4.3）——信封与收件箱是唯一落点。

### 7.2 删除与撤销

- **保留清理**：配置项 `retention_days`（默认 30，`0` = 永久保留；可被 `PALLY_RETENTION_DAYS` 覆盖）。
  `pally serve` 启动时立即清一次，此后每日一次，只清两张表：`task_events`（按 `created_at`）与
  `idempotency`（存工具输出全文，是增长最快的表）。其余表不清理。
- `approvals`：无保留期、不物理删行（过期只写 `status = expired`）。
- `pending_exec`：无保留期清理；行在审批被批准或拒绝处理后由 `delete_pending_exec` 删除。
- `devices` 用**软撤销**（写 `revoked_at`），不物理删行。
- `federation_inbox` 的「已读」是**状态标记**（写 `read_at`），不删行；撤销联邦规则/对端同理只写 `revoked_at`。
- 目前**没有**「按任务删除」或「整库擦除」的 API。

### 7.3 导出 / 迁移（`NFR-PORT-1`）

`pally port export` / `pally port import`（`apps/backend/src/cli/commands/port.rs`，落库逻辑在
`Store::export_data` / `Store::import_data`）：

- **导出**：schema **全部业务表**的 JSON 快照，逐表为行数组。防漏表护栏：
  `export_covers_all_schema_tables` 单测对照 `sqlite_master` 清点（只放行
  sqlite 内部表与 FTS 虚表 / shadow 表——索引由正文重建，不随快照走），
  新迁移建表漏补清单会直接红（此前联邦表、记忆 / 会话 / 协作 / A2UI 先后漏过）：

  | 分组 | 表 |
  | --- | --- |
  | 任务与执行 | `tasks`、`task_deps`、`task_events`、`runs`、`run_steps` |
  | 审批 | `approvals` |
  | 会话 | `chat_messages` |
  | 幂等与续传 | `idempotency`、`pending_exec`、`sync_cursors`、`seen_sources` |
  | 设备 | `devices` |
  | 主动服务与通知 | `suggestions`、`notifications` |
  | 成本与记账 | `usage_records`、`spend_records` |
  | 记忆与人格 | `memories`、`souls`、`model_profiles` |
  | 健康 | `health_samples` |
  | 助理绑定与面板 | `agents`、`agent_todos`、`agent_goals` |
  | 联邦 | `federation_peers`、`federation_rules`、`federation_permits`、`federation_inbox`、`federation_outbox`、`federation_receipts`、`federation_seen` |
  | 项目 | `projects`、`project_docs` |
  | 协作群组 | `collab_groups`、`collab_group_members`、`collab_messages`、`collab_events`、`collab_assignments`、`collab_assignment_runs`、`collab_attachments`、`collab_context_bundles`、`collab_context_items`、`collab_previews`、`collab_preview_items`、`collab_idempotency` |
  | A2UI | `a2ui_streams`、`a2ui_stream_frames`、`a2ui_sessions`、`a2ui_surfaces`、`a2ui_start_requests`、`a2ui_pending_functions`、`a2ui_renderer_events`、`a2ui_session_envelopes` |

  快照顶层另含 `schema_version`（`PRAGMA user_version`）与 `pally_version`。
  文件写盘权限 **0600**（含设备凭据哈希与联邦公钥，按敏感文件对待）。
- **导入**：`--replace` 只清空**快照里出现的表**（外加技术表 `idempotency` /
  `pending_exec`，两者同在快照内）再恢复：旧版本快照不认识后加的表（如 `projects` / `project_docs`），不能因此被删掉；默认合并（`INSERT OR IGNORE`，
  同主键保留本地，重复导入幂等）。版本护栏：快照 `schema_version` **高于**本机 `user_version` 时直接拒绝
  并提示「请先升级 pally」，不做部分导入。
- **不随快照导出**（迁移时需单独处理）：`ipc.key`（实例密钥）、Keychain 里的模型 Key、
  `federation.json`（联邦身份私钥，不导出 = 换机后需重新签发身份）、`relay_agent.json`（Relay agent 身份）、
  `sessions/`（会话正文）；另有 `config.toml`（非密钥配置）与 `mcp.json`（MCP server 配置）——这两者不含密钥，
  但属「本机配置」，复制与否由用户决定。前五项按 `NFR-PRIV-1` 不出本机。

### 7.4 托管 D1 映射（未实现）

`ARCHITECTURE.md` §3.5 给出的本地/托管对应关系，**托管侧当前未实现**。存储统一为 SQLite 方言
（ADR-0039）：云端用 Cloudflare D1，不引入 PostgreSQL。映射方向如下（仅方向，非承诺）：

| 数据 | 本地（当前） | 托管（未实现） |
| --- | --- | --- |
| 任务 / 事件 / 审计 | SQLite（`tasks`/`task_events`） | D1（SQLite 方言） |
| 会话正文 | 本地 JSONL，默认不上云 | 可选上云（按用户开关） |
| 密钥 | OS Keychain | 托管 Secret 后端 |
| 设备 / 票据 | SQLite `devices` + 无状态票据 | 云端控制面（现有 D1：`apps/server/migrations/`） |
| Schema | 手写 SQL + `user_version` | 同（版本化迁移向前兼容） |

> 托管映射的字段级对照另文给出；本文不臆造托管表结构。D1 的容量、写入速率与租户隔离策略属未验指标，
> 实测前不写数字（`COST-MODEL.md` §4、`ROADMAP.md` P1.7 / P1.8）。

---

## 附：本文引用的关键源码

- `apps/backend/src/store/mod.rs` —— `MIGRATIONS`（实际 DDL）、`Store`（PRAGMA、迁移、各表读写、导出/导入）
- `apps/backend/src/runtime/task.rs` —— `Task`、`TaskState`、`TaskEvent`、`EventKind`、`SCHEMA_VERSION`
- `apps/backend/src/runtime/mod.rs` —— `Runtime::open`（恢复扫描、实例密钥/主 token）、`TICKET_TTL_SECS`、设备与票据
- `apps/backend/src/runtime/scheduler.rs` —— DAG 准入判定与失败传播（`dependency_propagated`）
- `apps/backend/src/approval/mod.rs` —— `ApprovalRequest`、`ApprovalStatus`、`ttl_for`、`sweep_expired`
- `apps/backend/src/policy/mod.rs` —— `Risk`、`Action`（`parameters_hash`）、`Grant`、`Engine`
- `apps/backend/src/device/mod.rs` —— `DeviceRecord`、票据签发/校验、实例密钥
- `apps/backend/src/federation/mod.rs` —— `Identity`、`Envelope`、`Receipt`、白名单与大小上限、`receive`
- `apps/backend/src/proactive.rs` —— `Suggestion`、去重键、流水线
- `apps/backend/src/tools/mod.rs` —— 幂等键与「结果未知」标记（`unknown_key`）
- `apps/backend/src/session/mod.rs` —— session JSONL 落盘与崩溃恢复
- `apps/backend/src/secret/mod.rs`、`apps/backend/src/config.rs` —— 密钥落点与 `data_dir`/`db_path`/`retention_days`/`work_dir`
- `apps/backend/src/api/mod.rs` —— `EventView`（审计视图复用 `task_events`）
- `apps/backend/src/api/server.rs` —— `sync_events` / `sync_ack`（游标与 409 错误码）、`usage_summary`、联邦端点
