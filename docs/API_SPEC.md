# API_SPEC — 后端 API 与宿主桥契约

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-API-SPEC |
| 状态 | 生效（新契约 `/api/*`；旧 `/v1/*` 随 Go 后端退役，见 ADR-0050） |
| 负责 | 新后端 API 的**线级契约**：传输与发现、鉴权、`/api/*` 逐端点、请求/响应字段、错误码、宿主桥事件 |
| 不负责 | ① 类型定义本身——唯一真源在 `apps/backend/`（本文只摘录关键字段，**不复制完整类型表**）；② 业务语义（任务状态机、风险分级、策略求值、审批绑定规则）分别见 `PRD.md` §4.4、`PRD.md` §5、`ARCHITECTURE.md` §3；③ 云侧 Relay 数据面线协议（见 [`PROTOCOL.md`](PROTOCOL.md)）；④ 各端宿主壳的原生界面实现 |
| 上游 | `PRD.md` §3.4、§6.3；`ARCHITECTURE.md` §2.4、§2.4.1、§4；ADR-0050 |
| 下游 | `shared/ui/`（类型由本契约生成，不手写）、`apps/host` / `apps/host`（宿主壳按本规格接入）、`apps/server`（云端控制面与数据面） |

> **本文写什么**：新后端 API 的**逐端点契约**（传输、鉴权、请求/响应、错误码）与宿主桥事件。
>
> **事实口径**：字段、路径、错误码一律以源码为准（`apps/backend/main.go`、`apps/backend/internal/`）。源码与本文冲突时以源码为准并回改本文。
>
> **契约不兼容**：新契约 `/api/*` 与旧 Go 后端的 `/v1/*` **不兼容**（ADR-0050）。切换时宿主与 UI 必须同步改，不提供兼容层。

---

## 1. 本文职责与边界

| | 内容 |
| --- | --- |
| **负责** | 新后端 API 的线级契约：传输与发现、鉴权、`/api/*` 逐端点、请求/响应字段、错误码、宿主桥事件。 |
| **不负责** | ① 类型定义本身——唯一真源在 `apps/backend/`；② 业务语义（任务状态机、风险分级、策略求值、审批绑定规则）分别见 `PRD.md` §4.4、`PRD.md` §5、`ARCHITECTURE.md` §3；③ 云侧 Relay 数据面线协议（见 [`PROTOCOL.md`](PROTOCOL.md)）；④ 各端宿主壳的原生界面实现。 |

**契约与实现的关系**：契约的**唯一真源在 `apps/backend/`**；`shared/ui` 的 TS 类型由这里导出，**不得手写**。本文是它的**规范说明**，不是第二真源——两者冲突时以源码为准。

---

## 2. 传输与发现

### 2.1 监听与地址

- 载体：**最薄的 HTTP/JSON**（Go 标准库 `net/http`）。路由前缀固定 `/api`，全部路由定义在 `apps/backend/main.go` 的 `runtime.handler`。
- 仅 **loopback**：`loadConfig` 只接受 loopback 地址（`127.0.0.0/8`、`::1`、`localhost`），非 loopback 直接启动失败。
- 监听地址来自 `PALLY_BIND`，缺省 `127.0.0.1:0`（内核分配端口，实际端口写在发现文件里）。
- 环境变量：

| 变量 | 含义 | 默认 |
| --- | --- | --- |
| `PALLY_DATA_DIR` | 数据目录（发现文件、会话） | `~/.pally-go`（Go 后端退役后改 `~/.pally`） |
| `PALLY_BIND` | 监听地址（只接受 loopback） | `127.0.0.1:0` |
| `PALLY_MODEL` | 模型 id（`<provider>/<model>`） | `faux/faux-1` |
| `PALLY_TOKEN` | 本机主 token | 随机生成并写入 `ipc.json` |
| `PALLY_OFFLINE` | `1` = 离线确定性 provider | 关闭 |
| `PALLY_WORK_DIR` | 工作目录（策略边界与工具 cwd） | 进程当前目录 |

### 2.2 发现文件 `ipc.json`

服务启动时写入 `<data_dir>/ipc.json`（权限 **0600**）：

```json
{
  "addr": "127.0.0.1:51234",
  "token": "<本次启动生成的主 token>",
  "contract": "pally/v2",
  "contract_version": 1
}
```

| 字段 | 含义 |
| --- | --- |
| `addr` | 实际监听地址（含内核分配的端口） |
| `token` | 本次启动的**主 token**（每次启动重新生成） |
| `contract` | 契约标识（`pally/v2`） |
| `contract_version` | 契约版本，须与客户端一致 |

- 客户端读取顺序：`$PALLY_DATA_DIR/ipc.json`，否则 `~/.pally-go/ipc.json`。

---

## 3. 鉴权

除 `GET /api/health` 外，**每个请求都必须带 `x-pally-token`**。

- 鉴权失败统一返回 `401 {"code":"unauthorized"}`，**不区分**缺头 / 错 token。
- 审计只记「身份类别」，不落凭据。
- 设备票据与账户登录（`auth.*` / `account.*`）尚未移植到新后端，见 §7。

---

## 4. 端点总览

| 端点 | 鉴权 | 说明 |
| --- | --- | --- |
| `GET /api/health` | 否 | 契约 id、运行时、模型、离线档、工具是否可用 |
| `POST /api/sessions` | 是 | 建会话（`{}` 新建；`{"id":"<id>"}` 续跑已有会话） |
| `GET /api/sessions` | 是 | 列举本进程内的会话 id |
| `GET /api/sessions/{id}/messages` | 是 | 读会话消息（role + text） |
| `POST /api/chat` | 是 | 发一轮对话，SSE 流式返回 |
| `POST /api/tasks` | 是 | 建任务 |
| `GET /api/tasks` | 是 | 任务列表（`?limit=`），新到旧 |
| `GET /api/tasks/{id}` | 是 | 读任务 |
| `GET /api/tasks/{id}/events` | 是 | 读事件流（`?after=&limit=`，按 seq 升序） |
| `POST /api/tasks/{id}/run` | 是 | 跑任务，SSE 流式返回 |
| `POST /api/tasks/{id}/cancel` | 是 | 取消任务 |
| `POST /api/policy/evaluate` | 是 | 纯预览：回判定、不落事件 |
| `GET /api/tasks/{id}/approvals` | 是 | 该任务的待审批清单 |
| `POST /api/approvals/{id}/approve` | 是 | 批准（带 `params_hash`） |
| `POST /api/approvals/{id}/deny` | 是 | 拒绝（带 `reason`） |
| `GET /api/soul?bot=` | 是 | 读助理 Soul 底稿 |
| `POST /api/soul` | 是 | 写助理 Soul 底稿（空串删除） |
| `GET /api/usage/daily?days=&bot=` | 是 | 按本地自然日聚合的 token 用量 |
| `GET /api/settings/policy` | 是 | 审批模式与策略版本 |
| `POST /api/settings/policy` | 是 | 切换审批模式（`ask` / `allow_all`） |
| `GET /api/memory/list?agent_id=&limit=` | 是 | 记忆管理视图（本助理 + legacy_shared） |
| `POST /api/memory/create` / `update` / `delete` | 是 | 用户手写/编辑/删除记忆 |
| `POST /api/agent/register` | 是 | 登记助理 id 与名字 |
| `GET /api/schedules` | 是 | 定时任务清单 |
| `POST /api/schedules/save` / `delete` / `toggle` | 是 | 定时任务增改删与启停 |
| `GET/POST /api/settings/notifications` | 是 | 通知偏好读写 |
| `GET /api/status/browser` / `desktop` | 是 | 外部工具与桌面权限探测（未知即 null） |
| `POST /api/chat/send` | 是 | 一轮助理对话（写 feed 行，回 `reply` + `user_seq`） |
| `POST /api/chat/send/stream`；`GET /api/chat/streams/{id}?after_seq=` | 是 | A2UI 流：启动回执与 SSE 增量帧回补 |
| `GET /api/chat/messages?bot=&after=&limit=` | 是 | 对话 feed 增量拉取 |
| `GET/POST /api/agent/workspace` | 是 | 助理工作区查询与绑定（绝对路径 + 存在性校验） |
| `GET /api/skills` / `POST /api/skills/{save,remove,toggle}` | 是 | 技能指令包（`skills.json`） |
| `GET /api/mcp` / `POST /api/mcp/{save,remove}` | 是 | MCP server 配置（`mcp.json`，`mcpServers` 同形） |
| `POST /api/chat/messages/delete` | 是 | 按 seq 删除对话 feed 行 |
| `GET /api/agent/workspace/files?bot=&q=&limit=` | 是 | 工作区文件清单（提及补全） |
| `POST /api/diagnostics/run` | 是 | 本地自检（库 / 工作区 / 工具 / 契约） |
| `GET /api/model/profiles` / `POST /api/model/profiles/save` | 是 | 模型档案清单与保存（不含密钥） |
| `GET /api/model/import/scan` / `POST /api/model/import/apply` | 是 | 扫描 pi / OpenCode / Codex 的模型配置并建档案（密钥仍在来源工具） |
| `POST /api/memory/migrate` | 是 | 旧共享记忆迁到指定助理 |
| `GET /api/permissions/devices` / `rules` | 是 | 设备与授权规则（当前为空清单） |
| `GET/POST /api/collab/groups*` | 是 | 助理群组：列表/读取/创建/发消息/建任务/改状态 |
| `GET /api/collab/events?after=` | 是 | 协作事件流（按 sequence 增量） |
| `POST /api/collab/context/preview` | 是 | 上下文预览（收窄动作、只读条目、5 分钟有效） |
| `POST /api/collab/groups/{id}/assignments/delegate` | 是 | 委派子任务（父任务与成员校验） |
| `GET /api/connectors` / `POST /api/connector/{connect,disconnect}` | 是 | 本机连接器（Apple Mail/Calendar/Reminders 经 AppleScript 真读一次判定；Gmail/Outlook 未移植） |
| `POST /api/teach/{start,stop}` | 是 | 演示录制：记工具顺序，生成技能草稿（不含参数） |
| `GET /api/account/session` / `POST /api/account/logout` | 是 | 账户会话（Keychain 读） |
| `POST /api/account/login/{start,cancel}` | 是 | 浏览器登录（回环回调 + 一次性令牌换会话；需 `PALLY_ACCOUNT_URL`） |
| `GET /api/resources` | 是 | 工作面板只读事实（模型 / 工具 / 存储 / 工作区） |
| `GET /api/deliverables` | 是 | 成功任务回复里引用的产物文件（限工作区内） |
| `GET /api/notifications/pending` / `POST /api/notifications/ack` | 是 | 宿主通知 feed（标题与短句，不含正文） |
| `GET /api/craft` | 是 | 模型生成的小应用清单（只列目录与入口） |
| `GET /api/connectors/{mail,reminders,calendar}` | 是 | Apple 连接器数据（未连接时回空并带 `connected:false`） |
| `GET /api/ask/pending` / `POST /api/ask/answer` | 是 | ask_user 问答枢纽（进程内，重启即失效） |
| `POST /api/chat/context/compact` | 是 | 压缩较早对话为一条摘要（保留最近 6 条） |
| `GET /api/secret/status` / `POST /api/secret/{set,clear}` | 是 | 模型 Key 状态（只回长度与后端，不回明文） |
| `GET /api/import/scan` / `POST /api/import/apply` | 是 | 跨 agent 导入技能与 MCP 配置（只增不覆盖） |
| `GET /api/sync/latest` | 是 | 轮询游标（最新事件 id + 最新对话 seq） |
| `GET /api/audit?id=` | 是 | 任务事件审计流（同 `/api/tasks/{id}/events`） |
| `GET/POST /api/projects*` | 是 | 项目（个人工作区）与共享文档 |
| `GET /api/suggestions` / `POST /api/suggestions/decide` | 是 | 主动建议清单与采纳/忽略 |
| `GET /api/federation/peers` / `inbox` / `rules` | 是 | 联邦读面：对端、规则、收到的信封 |
| `POST /api/federation/{peer/add,rule/add,rule/revoke,send,deliver,share,inbox/read}` | 是 | 联邦写面：白名单字段、签名、X25519+AES-GCM 信封、投递证明、防重放 |
| `GET /api/im/status` / `chats` / `messages` | 是 | IM 状态与收发（六个平台已移植） |
| `POST /api/im/{connect,disconnect,send,bind}` | 是 | 连接（真取一次 token 判定）/ 断开 / 发送 / 绑定助理 |
| `POST /api/im/scan/{start,poll,verify,cancel}` | 是 | 微信扫码登录（二维码 → 数字验证码 → connected） |
| — | — | 已连接的六个平台起轮询 / 长连接监听：新消息进缓存，绑定助理时自动回复（同一条聊天管线） |
| `POST /api/tasks/{id}/steer` / `continue` / `resume` / `abandon` / `session/clear` | 是 | 任务编排与人工恢复 |
| `POST /api/tasks/deps` / `schedule`；`GET /api/tasks/graph?id=` | 是 | DAG 边、准入判定与失败传播 |
| `POST /api/device/{register,revoke,heartbeat,pubkey,pair/start}`；`GET /api/device/list` | 是 | 设备注册表（只存 secret 哈希） |
| `POST /api/auth/ticket` | 是 | 短期 HMAC 连接票据（`tk1.<payload>.<sig>`） |
| `POST /api/connector/remote/start` / `remote/poll`；`POST /api/connector/connect`（gmail/outlook） | 是 | 第三方邮箱 OAuth 设备码 / IMAP 密码连接，真读邮箱才算连上 |
| `POST /api/connector/health/sync`；`GET /api/connector/location/pending`；`POST /api/connector/location/fix` | 是 + 原生头 | 按需健康 / 定位摄取 |
| `POST /api/mcp/test` | 是 | 连接 MCP server 并返回工具清单 |
| `GET /api/projects/board`；`POST /api/projects/{archive,assign}` | 是 | 项目看板、归档与任务归属 |

---

## 5. 通用约定

### 5.1 响应包裹

成功直接返回对象；失败返回统一错误信封：

```json
{ "code": "not_found", "message": "任务不存在" }
```

- `code`：机器可读错误码；`message`：人类可读说明（可省略）。
- **时间戳一律为毫秒整数**（`created_at` / `updated_at` / `expires_at`）；`seq` 为任务内单调递增整数。

### 5.2 端点明细

#### 5.2.1 `GET /api/health`（无需鉴权）

```json
{
  "contract": "pally/v2",
  "runtime": "pig",
  "model": "faux/faux-1",
  "offline": true,
  "work_dir": "/path/to/work",
  "tools_available": true
}
```

#### 5.2.2 会话

- `POST /api/sessions`：请求 `{"id": "<可选，续跑已有会话>"}`；响应 `{"id": "<session_id>", "created_at": <ms>}`。
- `GET /api/sessions`：响应 `{"sessions": ["<id>", …]}`。
- `GET /api/sessions/{id}/messages`：响应 `{"id": "<id>", "messages": [{"role": "user|assistant|tool", "text": "…"}]}`。

#### 5.2.3 `POST /api/chat`（SSE）

请求：`{"session_id": "<可选>", "message": "<非空>"}`。

响应：`text/event-stream`，每帧 `data: <json>\n\n`，`type` 取值：

| type | 字段 | 含义 |
| --- | --- | --- |
| `delta` | `text` | 模型文本增量 |
| `tool_start` | `text` | 工具名，开始执行 |
| `tool_end` | `text`、`code`（`ok` / `error`） | 工具结束 |
| `error` | `code`、`text` | 失败原因 |
| `done` | `stop_reason` | 回合结束 |

- 会话忙碌返回 `409 {"code":"session_busy"}`。
- 流不可用返回 `500 {"code":"stream_unavailable"}`。

#### 5.2.4 `task.*`

- `POST /api/tasks`：请求 `{"prompt": "<非空>", "title": "<可选>"}`；响应 `Task`（见下），状态 `queued`，HTTP `201`。
- `GET /api/tasks?limit=`：响应 `{"tasks": [Task…]}`，新到旧。
- `GET /api/tasks/{id}`：响应 `Task`；未知返回 `404 {"code":"not_found"}`。
- `GET /api/tasks/{id}/events?after=&limit=`：响应 `{"events": [Event…]}`，按 `seq` 升序。
- `POST /api/tasks/{id}/run`：SSE，`type` 取值 `delta` / `tool_start` / `tool_end` / `tool_error` / `done` / `error` / `task_done`；`task_done` 的 `text` 是任务 id、`stop_reason` 是终态。
- `POST /api/tasks/{id}/cancel`：响应 `Task`；未知 `404`。

```json
// Task
{
  "id": "<uuid>", "title": "…", "prompt": "…",
  "state": "queued|running|waiting_approval|succeeded|failed|cancelled|timed_out|rejected|interrupted",
  "seq": 3, "step_seq": 0,
  "session_id": "<可选>", "last_error": "<可选>", "result": "<可选>",
  "created_at": 1700000000000, "updated_at": 1700000000000
}
```

```json
// Event
{
  "event_id": "<id>", "task_id": "<id>", "seq": 3,
  "kind": "task_created|state_changed|policy_evaluated|approval_requested|approval_decided|tool_started|tool_finished|agent_message|note",
  "payload": { }, "schema_version": 1, "created_at": 1700000000000
}
```

- `agent_message` 的 payload 只含 `preview`（不落正文，NFR-PRIV-1）。
- `tool_started` payload：`{"type","tool","idempotency_key","params_hash"}`；`tool_finished` payload：`{"type","tool","ok","idempotency_key"}`。

#### 5.2.5 `policy.*`

`POST /api/policy/evaluate`：请求 `{"action": "<action>", "resource": "<resource>", "params": { }}`；响应 `Decision`。

```json
{
  "risk": "R0|R1|R2|R3",
  "allowed": false,
  "needs_approval": true,
  "requires_second_factor": false,
  "reason": "…",
  "grant_id": "<可选>",
  "policy_version": 1
}
```

- 纯预览：**不落事件**，因为它不是一次动作。

#### 5.2.6 `approval.*`

- `GET /api/tasks/{id}/approvals`：响应 `{"approvals": [Approval…]}`（只含待处理）。
- `POST /api/approvals/{id}/approve`：请求 `{"params_hash": "<绑定哈希>"}`；哈希不符返回 `409 {"code":"params_changed"}`；未知 `404`。批准后若任务停在 `waiting_approval`，后端把它转回 `running`（in-flight 等待者继续执行）。
- `POST /api/approvals/{id}/deny`：请求 `{"reason": "<可选>"}`；拒绝即终局：任务转 `rejected`，运行被中止。

```json
// Approval
{
  "id": "<id>", "task_id": "<id>", "action": "fs.write", "resource": "…",
  "params_hash": "…", "risk": "R2", "expires_at": 1700000000000,
  "status": "pending|approved|denied|expired", "reason": "<可选>",
  "created_at": 1700000000000, "decided_at": 0
}
```

---

## 6. 工具执行与审计（契约面）

新后端的工具集（`read` / `write` / `edit` / `grep` / `find` / `ls` / `bash`）全部经同一路径：

```text
模型工具调用 → BeforeToolCall 闸门（策略判定 + 审批 in-flight 等待）
            → 记账（run/step、幂等键、tool_started）
            → 执行
            → 幂等记录 + tool_finished
```

- 每次判定落 `policy_evaluated` 事件；放行后落 `tool_started`；结束时落 `tool_finished`。
- 幂等键为 `run:{run_id}:step:{sha256(logical_step_id)}`；同一逻辑步骤重放不重复副作用。
- 非幂等写操作失败且结果未知时，步骤转 `uncertain`、run 转 `waiting_user`，并落一条对账 `note`。
- 工具不可用时 `health.tools_available` 为 `false`；工具集默认启动即开。

---

#### 5.2.7 `soul` / `usage` / `settings`

- `GET /api/soul?bot=<id>` → `{"bot","content","found"}`。
- `POST /api/soul` 请求 `{"bot","content"}`；空串删除该助理底稿。
- `GET /api/usage/daily?days=105&bot=<id>` → `{"days","bot","daily":[{date,calls,tokens,cost_usd}],"context":null}`；
  `bot` 按任务标题前缀 `bot:<id>:` 过滤。用量只含数字（NFR-PRIV-1）。
- `GET /api/settings/policy` → `{"mode":"ask|allow_all","version":<n>}`。
- `POST /api/settings/policy` 请求 `{"mode"}`；未知模式返回 400。

#### 5.2.8 `chat` / `memory` / `schedules` / `notifications` / 状态探测

- `POST /api/chat/send` 请求 `{"bot_id","prompt"}` → `{"bot","reply":[ChatMessage],"user_seq"}`；
  feed 行 `{seq,bot_id,role,text,task_id?,created_at}`，`seq` 单调递增。
- `GET /api/chat/messages?bot=&after=&limit=` → `{"bot","messages":[ChatMessage…]}`，按 `seq` 升序。
- `GET /api/agent/workspace?bot=` → `{"bot","work_dir","effective_work_dir","default_work_dir","is_custom"}`；
  `POST` 带 `{"bot","work_dir"}`，相对路径 / 不存在目录 / 非法 id 一律 400。

- `GET /api/memory/list?agent_id=&limit=` → `{"agent_id","memories":[{id,content,agent_id,source,source_task_id,source_task_title,created_at,updated_at,last_accessed,expires_at}]}`；
  过期行不进列表（留在表里供审计）。
- `POST /api/memory/create` 请求 `{"agent_id","content","expires_at?"}`；`update` / `delete` 带 `id`，非本助理返回 404。
- `POST /api/agent/register` 请求 `{"agent_id","name"}`；重复登记为 no-op。
- `GET /api/schedules` → `{"schedules":[Schedule…]}`；`save` 以 `id` upsert；`delete` / `toggle` 带 `id`。
- `GET/POST /api/settings/notifications`：`{"notify_approvals","notify_tasks","quiet_hours"}`，存本地 prefs。
- `GET /api/status/browser` → `{"installed":false,"version":null}`；`desktop` 的权限字段为 `null`（后端读不到，不猜）。

## 7. 尚未移植的契约面

当前仍**未移植**或**有意不迁移**的部分：

- `billing.*`（按 ADR-0016 落在 `apps/server`，后端不碰动钱端点）。
- `plugins.*`（按 ADR-0014 已下线）。
- 宿主桥少数原生专用命令：设备配对弹窗、计费收银台需要平台原生界面，不由 `/api/*` 提供。

其余 Go `/v1/*` 能力已在 `/api/*` 有对应实现；端点形状按新契约定义，不提供兼容层。
