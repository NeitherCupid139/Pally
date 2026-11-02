# API_SPEC — Typed Client API 与宿主桥契约

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-API-SPEC |
| 版本 | v0.1.5-draft |
| 状态 | 草案 |
| 首次成文 | 2026-10-24 |
| 最近更新 | 2026-11-02 |
| 上游依据 | `docs/ARCHITECTURE.md` v0.12.0-draft §2.4、§2.4.1、§4；`docs/PRD.md` v0.10.0-draft §3.4、§6.3；源码 `apps/cli/src/api/`、`apps/cli/src/runtime/mod.rs`、`apps/cli/src/device/mod.rs`、`apps/cli/src/secret/mod.rs`、`apps/cli/src/model/import.rs`、`apps/cli/README.md`、`shared/ui/src/bridge.tsx`、`apps/server/src/index.ts` |
| 下游文档 | `shared/ui/`（类型由本契约生成，不手写）、`apps/desktop` / `apps/mobile`（宿主壳按本规格接入）、`apps/server`（控制面与数据面已实现，尚未真云部署） |

> **本文写什么**：Typed Client API v1 的**逐端点契约**（传输、鉴权、请求/响应、错误码、版本规则）与**宿主桥 PallyBridge v1** 的事件/命令。
>
> **事实口径**：字段、路径、错误码、常量一律以源码为准；源码与旧文档冲突时以源码为准并在正文标注。文中所有 `已实现` 都可追溯到代码，未实现项显式标注并给出 ROADMAP 指向。
>
> **NSH** 首次出现即指 [Native Shell](https://nsh.dev/)（TSX 模块 + Rust runtime，用各平台原生控件绘制）。

---

## 1. 本文职责与边界

| | 内容 |
| --- | --- |
| **负责** | Typed Client API 的**线级契约**：传输与发现、鉴权、`/v1/*` 逐端点、请求/响应字段、错误码、`CONTRACT_VERSION` 规则、原生专用边界、宿主桥 `PallyBridge` v1 的事件与命令。 |
| **不负责** | ① 类型定义本身——唯一真源在 `apps/cli/src/api/`（本文只摘录关键字段，**不复制完整类型表**）；② 业务语义（任务状态机、风险分级、策略求值、审批绑定规则）分别见 `PRD.md` §4.4、`PRD.md` §5、`ARCHITECTURE.md` §3；③ 云侧 Relay/Federation 线协议（P1/P2，见 `ROADMAP.md` §2、§3 与待补文档 `PROTOCOL.md`）；④ 各端宿主壳的原生界面实现。 |

**契约与实现的关系**（`ARCHITECTURE.md` §2.4）：契约的**唯一真源在 `apps/cli/src/api/`**；`shared/ui` 的 TS 类型由这里导出，**不得手写**。本文是它的**规范说明**，不是第二真源——两者冲突时以 `apps/cli/src/api/` 为准。

---

## 2. 传输与发现

### 2.1 监听与地址

- 载体：**最薄的 HTTP/JSON**（axum）。路由前缀固定 `/v1`（`apps/cli/src/api/server.rs`）。
- 仅 **loopback**：`config.validate()` 硬拒 `0.0.0.0` 与 `[::]` 开头的地址（`PRD.md` §6.3「本地 API 暴露面」：默认只监听 loopback / UDS）。违反时报 `本地 API 禁止监听公网地址`。
- 监听地址来自 `Config.bind`（`apps/cli/src/config.rs`）：
  - **内置默认值 `127.0.0.1:0`** —— `:0` 表示端口由内核分配，**实际端口在启动后才确定**，写在发现文件里。
  - 覆盖优先级：命令行 `pally serve --bind <addr>` > 环境变量 `PALLY_BIND` > `~/.pally/config.toml` 的 `bind`。
  - 文档示例常用固定端口 `pally serve --bind 127.0.0.1:8787`（`apps/cli/README.md`）。**代码里没有「默认 8787」的常量**，8787 只是示例值。
- `pally serve` 只起 HTTP 服务；UDS 是口径/规划（`PRD.md` §6.3），当前实现是 TCP loopback，未实现 UDS 监听。

### 2.2 发现文件 `ipc.json`

服务启动时写入 `<data_dir>/ipc.json`（`data_dir` 默认 `~/.pally`），权限 **0600**（仅本用户可读；TSX 模块在 QuickJS 沙箱内无文件系统能力，读不到）。

```json
{
  "addr": "127.0.0.1:51234",
  "token": "0198f3c1-....",
  "contract_version": 1
}
```

| 字段 | 含义 |
| --- | --- |
| `addr` | 实际监听地址（含内核分配的端口） |
| `token` | 本次 `serve` 的**主 token**（owner 凭据），每次启动重新生成 |
| `contract_version` | 契约版本，须与客户端一致（见 §8） |

- 实例密钥单独落在 `<data_dir>/ipc.key`（0644→0600 写入，32 字节 hex），用于签发/校验连接票据（`apps/cli/src/device/mod.rs`）。它与 `ipc.json` 的 `token` 互相独立。

---

## 3. 鉴权

### 3.1 两条凭据路径

除换票端点外，**每个请求都必须带 `x-pally-token`**。判定收敛在 `Runtime::authenticate`（`apps/cli/src/runtime/mod.rs`），有三种结果：

| 凭据 | `AuthOutcome` | 来源 | 场景 |
| --- | --- | --- | --- |
| **主 token（owner）** | `Owner` | `ipc.json` 的 `token` | 本机同用户路径（宿主壳直连） |
| **短期连接票据** | `Device(device_id)` | `POST /v1/auth/ticket` 换取 | 已注册设备（如手机）接回本机 CLI |
| 无效 | `Invalid` | — | 返回 `401 unauthorized` |

- 鉴权失败统一返回 `{"code":"unauthorized"}`（消息 `缺少或错误的 x-pally-token`），**不区分**缺头 / 错 token。
- 审计只记「身份类别 + 设备 id」，不落凭据（`AuthOutcome` 文档注释）。

### 3.2 换票端点（唯一无鉴权）

`POST /v1/auth/ticket` 是**唯一不带鉴权**的端点：凭据本身就是鉴权。失败一律返回 `401 invalid_device_credentials`，**不区分**「设备不存在 / 凭据错 / 已撤销」，避免给探测者喂信息。

```mermaid
sequenceDiagram
    autonumber
    participant D as 设备 / 壳
    participant C as pally CLI（IPC）
    participant S as store.devices
    D->>C: POST /v1/auth/ticket {device_id, device_secret}
    C->>S: 查设备 + 比对 secret 哈希
    S-->>C: 记录（存在且未撤销？）
    C-->>D: {ticket, expires_at}
    D->>C: 其他 /v1/* 带 x-pally-token: <ticket>
    C->>C: verify_ticket（HMAC+过期）+ 查表未撤销
    C-->>D: 正常响应
```

### 3.3 票据格式与时效

- 格式（`apps/cli/src/device/mod.rs`）：`tk1.<b64url(payload)>.<b64url(hmac)>`，
  payload = `{"d":device_id,"e":exp_secs,"n":nonce}`，HMAC-SHA256，域分隔串 `pally-ticket-v1|`。
- **无状态**：不建票据表。过期靠 `e` 判定；**撤销即时生效**靠校验时回查 `devices` 表（`revoked_at`）。
- 有效期：`TICKET_TTL_SECS = 900`，即 **约 15 分钟**（CTA 打印为 `900 / 60 = 15` 分钟）。
- 设备 `device_secret` 只在 `POST /v1/device/register` 的响应里出现一次；服务端只存 SHA-256 哈希。
- 撤销一台设备后，它已签发的票据在**下一次校验时**立刻失效（`device revoke`）。

---

## 4. 方法族总览

**快照锁定**：`pally contract` 的骨架由 `apps/cli/tests/contract_snapshot.rs` 与
`tests/fixtures/contract-v1.ts` 逐字比对——任何改动都会让 CI 变红，必须在评审里显式
出现（只允许**增加**行；不兼容变更须升主版本）。

风险分级口径见 [`ARCHITECTURE.md` §4.1](ARCHITECTURE.md)（不在此复制）。`状态` 列：**已实现** = 代码存在端点；**P1 / P2** = 未实现并按 ROADMAP 规划。所有路径均以 `/v1` 为前缀。

| 方法族 | 端点 | 状态 |
| --- | --- | --- |
| `conversation.*` | —— | 未实现（会话正文默认本地、不上云，`ARCHITECTURE.md` §3.5） |
| `task.*` | `POST /task/create`、`POST /task/run`、`GET /task/list`、`GET /task/show`、`POST /task/cancel`、`POST /task/steer`、`POST /task/resume`、`POST /task/abandon`、`POST /task/dep`、`POST /task/schedule`、`GET /task/graph` | 已实现（P0.8 / P0.9；`resume`/`abandon` 于 2026-11-02 补齐 IPC 端点；`dep`/`schedule`/`graph` 于 2026-11-02 随 P3.2 新增） |
| `approval.*` | `GET /approval/list`、`POST /approval/decide` | 已实现（P0.3 / P0.11）；`decide` 后**真正执行**待决请求（G-8 关闭） |
| `policy.*` | `POST /policy/evaluate`（**纯预览**：只回风险/原因，不写审计事件——它不是一次动作） | 已实现（P0.3，只判定不执行） |
| `grant.*` | —— | **不新增该方法族**：P2.5 的「范围有限、可撤销、有期限」已由 `federation.rule` / `federation.permit` 提供（判定见 `federation::authorize_share`），授权入口是 CLI 与原生面板；`PERMISSIONS.md` G-6 已同步 |
| `connector.*` | `GET /connector/mail/list`、`GET /connector/reminders/list`、`GET /connector/calendar/list` | 只读列表已实现（P0 连接器）；写操作走工具（R2 审批）。独立 Connector Host 目录为空，能力由 `tools/` 承担 |
| `resources.*` | `GET /resources` | 已实现（v1.50，2026-11-02）：本机资源**只读事实**——`{ model: {provider, model, base_url, offline}, plugins, tools: [{name, declared_risk, retryable}], storage: {data_dir, db_bytes, retention_days}, relay }`；不含密钥、不碰 Keychain（有没有 Key 走 `secret/status`），时间线「资源」面板数据源（COMPAT C-70） |
| `device.*` | `POST /device/register`、`GET /device/list`、`POST /device/revoke`、`POST /device/heartbeat`、`POST /device/pubkey` | 已实现（P0.12 + P1.1：心跳与 Ed25519 公钥） |
| `auth.ticket` | `POST /auth/ticket` | 已实现（P0.12，唯一无鉴权端点；响应附 E2E 根） |
| `secret.*` | `GET /secret/status`、`POST /secret/set`、`POST /secret/clear` | 已实现（P0.6 / P0.11） |
| `model.import.*` | `GET /model/import/scan`、`POST /model/import/apply` | 已实现（P0.13） |
| `audit.*` | `GET /audit/list` | 已实现（P0.7，只读） |
| `sync.*` | `GET /sync/events`（返回 `after` / `next_position` / 每事件 `position`）、`GET /sync/latest`（最新 `event_id`，**探测用**）、`POST /sync/ack`（ack 的是**全局 `position`**，兼容旧字段名 `seq`） | 已实现（P1.3）。2026-11-02 两处修正：`latest` 补上（`events?limit=1` 给的是最旧一条）；游标语义由「任务内 seq」改为**全局位置**（旧实现跨任务会跳事件） |
| `suggest.*` | `GET /suggest/list`、`POST /suggest/decide` | 已实现（P1.4/P1.5 主动服务；`decide` 原生专用） |
| `federation.*` | `POST /federation/send`（投递到对端隧道，未送达入待发队列）、`POST /federation/deliver`（对端 agent 收信：验投递证明 → 解密 → 白名单校验 → 落箱）、`GET /federation/inbox`、`POST /federation/mark-read`（只标已读不删数据）、`GET /federation/peers`（对端 + 有效规则）、`POST /federation/share`（多接收方逐字段授权判定 + 尝试投递） | 已实现（P2.2 / P2.4 / P3.1）；`send` / `mark-read` / `share` 原生专用；`deliver` **不走 IPC token**——用发送方联邦私钥签的投递证明（Attestation），接收方以已登记公钥验签 |
| `usage` | `GET /usage` | 已实现（P1.7 用量记账：按模型聚合） |
| `plugins` | `GET /plugins`（已装插件 + 功能开关；`features` 只影响壳 / UI 展示，不参与判定；开源发行版为空） | 已实现（ADR-0014，`Authed`；契约 v1 加法） |
| `x.*`（插件端点） | `/v1/x/<plugin_id>/…`，由编入的插件各自提供 | ADR-0014：鉴权与核心同一套（`Authed` / `NativeOnly` 提取器）、响应同包裹；**不进契约 v1 骨架**（`pally contract` 不含），插件自带契约。开源发行版没有任何此类端点 |
| （无方法族前缀） | `GET /health`、`GET /ws/echo` | 已实现，需鉴权；`ws` 为桥接样板端点 |

> `apps/server` **不再是骨架**：控制面（D1：设备/票据/心跳/公钥）与数据面（每设备一个 TunnelDO，
> 帧协议见 [`PROTOCOL.md`](PROTOCOL.md)）已实现，`GET /healthz` 返回 `data_plane: true`；
> 部署见 [`DEPLOYMENT.md`](DEPLOYMENT.md) §5。本地路径仍**不经过** `apps/server`（Relay 不可用时本地闭环不降级）。
> 数据面路由不在 `/v1` 下：`GET /agent`（WSS 注册）、`ANY /c/<device_id>/…`（隧道）。

---

## 5. 原生专用接口（`x-pally-native`）

以下端点除鉴权外，还要求请求头 `x-pally-native: 1`（值为字符串 `"1"`）；缺头返回 `403 native_only`。这道头是**纵深防御**，不是唯一边界。

| 端点 | 校验 `x-pally-native` | 出处 |
| --- | --- | --- |
| `POST /approval/decide` | 是 | `approval_decide` |
| `POST /secret/set` | 是 | `secret_set` |
| `POST /secret/clear` | 是 | `secret_clear` |
| `POST /device/register` | 是 | `device_register` |
| `GET /device/list` | 是 | `device_list` |
| `POST /device/revoke` | 是 | `device_revoke` |
| `POST /device/pubkey` | 是 | `device_set_pubkey` |
| `POST /suggest/decide` | 是 | `suggest_decide` |
| `GET /model/import/scan` | 是 | `model_import_scan` |
| `POST /model/import/apply` | 是 | `model_import_apply` |
| `POST /federation/send` | 是 | `federation_send` |
| `POST /federation/mark-read` | 是 | `federation_mark_read` |
| `POST /federation/share` | 是 | `federation_share` |
| `GET /secret/status` | **否**（仅鉴权） | `secret_status` |
| `GET /approval/list` | **否** | `approval_list` |
| `POST /device/heartbeat` | **否**（仅鉴权；票据持有者打自己的） | `device_heartbeat` |
| `GET /suggest/list` | **否** | `suggest_list` |
| `GET /federation/inbox` | **否** | `federation_inbox` |
| `GET /federation/peers` | **否** | `federation_peers` |
| `POST /federation/deliver` | **否**（也不走 token：验**投递证明**，见 §4） | `federation_deliver` |

**以代码为准的两处口径差异**（本文如实记录，不当作 bug 追认）：

1. `GET /model/import/scan` 在代码里**要求** `x-pally-native`（其注释：读他人配置属敏感读，与 approval/secret 同纪律），但 `ARCHITECTURE.md` §4.2 的原生专用清单只列了 `model.import.apply`，未列 `scan`。
2. `GET /secret/status` 在代码里**不要求** `x-pally-native`（只鉴权）；而 `contract_skeleton()` 的 TS 注释把 `GET /v1/secret/status` 归在「原生专用」块内。规范侧（`ARCHITECTURE.md` §4.2）的原生专用清单也不含 `secret.status`。

**真正的边界**：宿主 `grantCapabilities` 不给 TSX 模块 loopback 网络能力，模块**根本连不到本端口**；模块也不得携带 `x-pally-native` 头。上表的头校验只是万一将来误放开网络能力后的兜底（`server.rs` 注释、`ARCHITECTURE.md` §2.4 / §4.2、`PRD.md` §3.4）。

**硬约束**（不可授予任何可下发模块）：`approval.*` / `grant.*` / `device.*`（`ARCHITECTURE.md` §2.3；`PRD.md` §3.4）。

---

## 6. 通用约定

### 6.1 响应包裹

成功与失败共用信封 `ApiResponse<T>`（`apps/cli/src/api/mod.rs`，`serde` tag = `status`）：

```json
// 成功
{ "status": "ok",  "data": { }, "schema_version": 1 }
// 失败
{ "status": "err", "error": { "code": "not_found", "message": "任务不存在", "retryable": false }, "schema_version": 1 }
```

`ApiError` 字段：`code`（机器可读）、`message`（人类可读）、`retryable`（**仅当幂等键相同**时才允许按此位重试）。

### 6.2 请求公共头与公共体（`RequestMeta`）

`RequestMeta` 由写操作请求体 `#[serde(flatten)]` 展开：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `schema_version` | `u32` | 默认 `= CONTRACT_VERSION`（1） |
| `idempotency_key` | `string?` | 幂等键；同一次用户意图的重试**必须复用** |
| `client` | `string?` | 调用方标识（`cli` / `desktop` / `ios`…），**仅用于审计**；默认 `"cli"` |

- HTTP 请求头：`x-pally-token`（鉴权，见 §3）；`x-pally-native: 1`（原生专用，见 §5）。
- `POST /v1/auth/ticket` 的请求体**不含** `RequestMeta`（无 `schema_version`）。
- **时间戳一律为毫秒整数**（`created_at` / `updated_at` / `expires_at` / `revoked_at`）；`seq` 为单调递增整数。
- 所有 `GET` 端点用查询串取参，参数名 `id`（`task/show`、`audit/list`、`approval/list` 共用 `Query<IdQuery>`）。

### 6.3 端点明细

下例以 `http://127.0.0.1:8787` 为演示基址（实际端口见 `ipc.json`）。仅展示**关键字段**；完整类型见 `apps/cli/src/api/mod.rs`。

#### 6.3.1 `GET /v1/health`（需鉴权）

响应：

```json
{ "status": "ok", "data": { "contract_version": 1, "tasks": 0 }, "schema_version": 1 }
```

`data.tasks` 为当前任务数；`data.contract_version` 供客户端快速对版本。

#### 6.3.2 `task.*`

`POST /v1/task/create`（需鉴权，非原生专用）——仅创建，状态 `queued`。

```json
// 请求
{ "schema_version": 1, "idempotency_key": "intent-42", "client": "ios",
  "prompt": "帮我把这周的日程整理一下", "title": null }
// 响应（data = TaskCreated）
{ "status": "ok", "schema_version": 1,
  "data": { "task": {
    "id": "0198f3c1-...", "title": "帮我把这周的日程整理一下", "state": "queued",
    "needs_human": false, "seq": 1,
    "created_at": 1761000000000, "updated_at": 1761000000000, "last_error": null } } }
```

`POST /v1/task/run`（需鉴权，非原生专用）——创建并**后台执行**。请求体与 `task/create` 相同（`TaskRun`）。执行事件**不推送**给壳；壳用 `task.list` 轮询（宿主桥 2s 周期，见 §9）。任务停在 `waiting_approval` 时，决定必须走原生 `approval.decide`。响应同 `TaskCreated`。

`GET /v1/task/list`（需鉴权）——响应 `data = { "tasks": [TaskView...] }`。
可选查询参数 `?brief=1`（契约加法，2026-11-01）：`result` 截为预览（前 ~120 字符），
列表轮询用（宿主桥默认走 brief），完整 `result` 用 `task/show` 按 id 取。

`GET /v1/task/show?id=<task_id>`（需鉴权）——响应 `data = TaskView`；不存在返回 `404 not_found`。

`POST /v1/task/cancel`（需鉴权）——取消任务：排队中直接转 `cancelled`；**运行中的任务会真正被中止**
（进程内 CancellationToken 通知运行中的 agent loop，工具调用收到取消信号；已产生的副作用不回滚）。
取消后任务保持 `cancelled`，不再被标 `failed`。

`TaskView` 字段：`id`、`title`、`state`、`needs_human`、`seq`、`created_at`、`updated_at`、`last_error`、`result`。
`state` 取值集合（`apps/cli/src/api/server.rs::contract_skeleton`）：`queued` / `running` / `waiting_approval` / `succeeded` / `failed` / `cancelled` / `timed_out` / `rejected` / `interrupted`。

#### 6.3.3 `approval.*`

`GET /v1/approval/list?id=<task_id>`（需鉴权，**非**原生专用）——列出该任务**待处理**审批。响应 `data = ApprovalView[]`。

```json
// ApprovalView（data 数组元素）
{
  "id": "apr_0198f3c1...", "task_id": "0198f3c1-...",
  "action": "fs.write", "resource": "/home/u/.ssh/id_rsa",
  "normalized_parameters_hash": "sha256:9f2c...",
  "risk": "R3", "requires_second_factor": true,
  "status": "pending", "expires_at": 1761000900000, "created_at": 1761000000000
}
```

- `risk` ∈ `R0|R1|R2|R3`；`status` ∈ `pending|approved|denied|expired`。
- **`normalized_parameters_hash` 客户端不得自行计算或改写**（`ARCHITECTURE.md` §4.2；`NFR-SEC-2`）。

`POST /v1/approval/decide`（需鉴权 **+ 原生专用**）——批准或拒绝。

```json
// 请求（ApprovalDecide）
{ "schema_version": 1, "client": "ios",
  "approval_id": "apr_0198f3c1...", "approved": true,
  "reason": null, "second_factor": "…" }
// 响应：data = 更新后的 ApprovalView
```

行为（`approval_decide`）：

- `approved:false` → 审批置 `denied`，任务转 `rejected`。
- `approved:true` 且该审批 `requires_second_factor == true`（R3）而 `second_factor` 缺失 → `400 second_factor_required`。
- 批准时用**存库的参数哈希**复核（`approve_with_hash`），客户端值不参与判定；参数变化即失效。
- 审批不存在 → `404 not_found`。

#### 6.3.4 `policy.*`

`POST /v1/policy/evaluate`（需鉴权，非原生专用）——**只判定不执行**，供 UI 预览。

```json
// 请求（PolicyProbe）
{ "schema_version": 1, "action": "fs.write",
  "resource": "/home/u/.ssh/id_rsa", "parameters": { "path": "/home/u/.ssh/id_rsa" } }
// 响应（PolicyResult）
{ "status": "ok", "schema_version": 1, "data": {
  "risk": "R3", "allowed": false, "needs_approval": true,
  "requires_second_factor": true, "reason": "…",
  "normalized_parameters_hash": "sha256:9f2c..." } }
```

#### 6.3.5 `secret.*`

`GET /v1/secret/status`（需鉴权，**非**原生专用）——**永不返回明文**，只回「是否配置 + 长度 + 后端」（`NFR-PRIV-1`）。

```json
{ "status": "ok", "schema_version": 1, "data": {
  "configured": true, "length": 48, "backend": "keychain" } }
```

`backend` ∈ `keychain`（OS Keychain）/ `memory`（无 Keychain 时进程内降级，退出即失效）。

`POST /v1/secret/set`（需鉴权 **+ 原生专用**）——写入模型 API Key，立即入 Keychain，**不入库、不落盘、不进日志**。响应 = 写入后的 `SecretStatus`。

```json
// 请求（SecretSet）
{ "schema_version": 1, "client": "desktop", "value": "sk-..." }
```

`POST /v1/secret/clear`（需鉴权 **+ 原生专用**）——删除模型 Key。请求体可为空。响应：

```json
{ "status": "ok", "data": { "cleared": true }, "schema_version": 1 }
```

#### 6.3.6 `device.*` 与 `auth.ticket`

`POST /v1/device/register`（需鉴权 **+ 原生专用**）：

```json
// 请求（DeviceRegister）
{ "schema_version": 1, "client": "desktop", "name": "iPhone 17" }
// 响应（DeviceRegistered）——device_secret 只出现这一次
{ "status": "ok", "schema_version": 1, "data": {
  "device_id": "dev_0198f3c1...", "device_secret": "a1b2...e9f0",
  "name": "iPhone 17", "created_at": 1761000000000 } }
```

`GET /v1/device/list`（需鉴权 **+ 原生专用**）——响应 `data = DeviceView[]`：

```json
{ "status": "ok", "schema_version": 1, "data": [
  { "id": "dev_0198f3c1...", "name": "iPhone 17",
    "created_at": 1761000000000, "revoked_at": null } ] }
```

`POST /v1/device/revoke`（需鉴权 **+ 原生专用**）——撤销即时生效（该设备所有票据下一次校验即失效）。响应：

```json
// 请求 { "schema_version": 1, "device_id": "dev_0198f3c1..." }
{ "status": "ok", "data": { "revoked": "dev_0198f3c1..." }, "schema_version": 1 }
```

`POST /v1/auth/ticket`（**唯一无鉴权**）——设备凭据换短期票据。请求体**无** `RequestMeta`：

```json
// 请求（DeviceTicketRequest）
{ "device_id": "dev_0198f3c1...", "device_secret": "a1b2...e9f0" }
// 响应（TicketIssued）
{ "status": "ok", "schema_version": 1, "data": {
  "ticket": "tk1.eyJkIjoiZGV2Xy4uLiIsImUiOjE3NjEwMDA5MDB9.9c3f...",
  "expires_at": 1761000900000 } }
```

失败：`401 invalid_device_credentials`（不区分原因）。

#### 6.3.7 `model.import.*`

`GET /v1/model/import/scan`（需鉴权 **+ 原生专用**）——扫描本机 pi / OpenCode / Codex 的模型配置。**结果不含密钥**（只有 `has_key`），可安全展示。响应 `data = ModelImportCandidate[]`：

```json
{ "status": "ok", "schema_version": 1, "data": [
  { "id": "codex:openai", "source": "codex", "provider": "openai",
    "api": "openai-compatible", "base_url": "https://api.openai.com/v1",
    "model": "gpt-5", "model_label": "OpenAI（官方档）", "has_key": true } ] }
```

- `id` 形如 `"{source}:{provider_id}"`，`apply` 时用它回查。
- `source` ∈ `pi|opencode|codex`；`api` ∈ `anthropic|openai-compatible`。

`POST /v1/model/import/apply`（需鉴权 **+ 原生专用**）——应用一条导入：从来源**重读密钥**直写 Keychain + 更新 `config.toml` 三行 + 设置运行时覆盖（免重启）。响应 `data = ModelImported`：

```json
// 请求（ModelImportApply）
{ "schema_version": 1, "client": "desktop", "id": "codex:openai" }
// 响应
{ "status": "ok", "schema_version": 1, "data": {
  "provider": "openai-compatible", "id": "gpt-5",
  "base_url": "https://api.openai.com/v1" } }
```

#### 6.3.8 `audit.*`

`GET /v1/audit/list?id=<task_id>`（需鉴权，只读）——按 `seq` 升序返回事件。响应 `data = EventView[]`：

```json
{ "status": "ok", "schema_version": 1, "data": [
  { "event_id": "evt_0198f3c1...", "seq": 1, "created_at": 1761000000000,
    "schema_version": 1, "kind": "task_created", "payload": { } } ] }
```

`kind` 取值（`api/mod.rs::event_kind_name`）：`task_created`、`state_changed`、`policy_evaluated`、`approval_requested`、`approval_decided`、`tool_started`、`tool_finished`、`agent_message`、`note`。`payload` 为结构化载荷，**不含密钥与正文**。

---

## 7. 错误码表

以 `apps/cli/src/api/server.rs` 的实现为准。`retryable` 均为 `false`。

| `code` | HTTP | 触发点 | `message`（现状） |
| --- | --- | --- | --- |
| `unauthorized` | 401 | `check()` 鉴权失败（除换票端点外的所有端点） | `缺少或错误的 x-pally-token` |
| `native_only` | 403 | `require_native()` 缺 `x-pally-native: 1` | `此接口只允许宿主原生界面调用（approval.*/secret.* 不对模块开放）` |
| `invalid_device_credentials` | 401 | `POST /v1/auth/ticket` 凭据无效 | `设备凭据无效` |
| `second_factor_required` | 400 | `approval.decide` 批准 R3 但缺 `second_factor` | `R3 动作需要二次认证` |
| `not_found` | 404 | `task.show` / `approval.decide` 目标不存在 | `任务不存在` / `审批请求不存在` |
| `cursor_regressed` | 409 | `sync/ack` 的位置**小于**已 ack 值（迟到重放） | `同步游标回退：已 ack 到 N，拒绝 M` |
| `cursor_ahead` | 409 | `sync/ack` 的位置**超过事件总数**（实现 bug / 伪造） | `同步游标越界：确认到 N，但事件总数只有 M` |
| `internal` | 500 | `internal()` 包装内部 `Error` | 透出内部错误文本 |

> 框架级错误（axum 的缺 JSON body、非法 JSON、方法/路径不匹配）**不经过**上述信封，返回 axum 默认响应。客户端应把「非 `application/json` 或非 `status` 字段」视为传输层错误单独处理。

---

## 8. 契约版本规则

- `CONTRACT_VERSION = 1`（`apps/cli/src/api/mod.rs`；`apps/cli/src/lib.rs` 再导出同名常量）。
- **只增不改**：加法变更（新端点、新可选字段）在同版本内追加；**只有不兼容变更才升主版本**（`ARCHITECTURE.md` §2.4）。
- 版本校验是**等值**判定：`assert_compatible(peer)` 在 `peer != CONTRACT_VERSION` 时直接报错（`契约版本不匹配：客户端 {peer}，运行时 {CONTRACT_VERSION}`）——不是「>=」或最小兼容。
- 发现文件 `ipc.json` 携带 `contract_version`，客户端应在连接时对表（见 §2.2）。
- 每个请求带 `schema_version`，每个响应回 `schema_version`；事件另有自己的 `schema_version`（`EventView.schema_version`）。
- **类型的唯一真源在 `apps/cli/src/api/`**；`shared/ui` 的 TS 类型由此导出，**不手写**（`ARCHITECTURE.md` §1.1 / §4）。`pally contract` 打印的骨架（`contract_skeleton()`）是给 TSX 侧的参照，非真源。
- 任意契约变更的流程：升版本（或加法追加）→ 同步两端类型 → 在各文档「变更记录」与 git 提交留痕（`ARCHITECTURE.md` §2.4、§4.2）。

---

## 9. 宿主桥（PallyBridge v1）

模块与 CLI 之间的**唯一通道**（`ARCHITECTURE.md` §2.4.1）：TSX 模块**不直接**连 CLI 的 IPC（宿主 `grantCapabilities` 不含 loopback 网络）；数据由宿主原生代码取来，经 NSH 原生组件桥递进模块。

> **实现现状（2026-10-27）**：宿主侧的原生组件注册已按人工指示撤销，本节契约保留、暂无实现；
> 重新接线时按此处的组件名 / 事件 / 命令实现宿主端即可，模块侧（`shared/ui/src/bridge.tsx`）
> 不用改。

```mermaid
flowchart LR
    CLI["pally CLI（loopback /v1/*）"] <--> HOST["宿主原生代码（轮询 + 代发请求）"]
    HOST -->|emit event, JSON 字符串| MOD["TSX 模块（shared/ui）"]
    MOD -->|ref.command name, args| HOST
```

### 9.1 事件（宿主 → 模块）

组件：`PallyBridge`（`nativeComponent`，`shared/ui/src/bridge.tsx`），声明事件 `snapshot` / `modelImports` / `modelImportDone`，载荷均为 **JSON 字符串**（模块侧 `JSON.parse`，坏帧丢弃）。

| 事件 | 载荷 | 说明 |
| --- | --- | --- |
| `snapshot` | `{ "tasks": LiveTask[], "approvals": LiveApproval[] }` | 任务 + 待审批快照，宿主约 **2s 轮询**一次友好推送 |
| `modelImports` | `ModelImportCandidate[]` | 模型候选（**不含密钥**，只有 `has_key`） |
| `modelImportDone` | `{ "ok": boolean, "id": string, "provider"?: string, "model"?: string, "error"?: string }` | 一次导入的结果 |

- `LiveTask`：`id`、`title`、`state`、`needs_human`、`updated_at`（对应 `task.list` 行的子集）。
- `LiveApproval`：`id`、`task_id`、`action`、`resource`、`risk`、`requires_second_factor`、`expires_at`（对应 `approval.list` 行的子集）。
- `ModelImportCandidate` 字段同 §6.3.7 的 `ModelImportCandidate`。
- 收到至少一次 `snapshot` 后，模块置 `bridgeOnline = true`；空数组表示「CLI 没跑或没任务」。

### 9.2 命令（模块 → 宿主）

调用形式：`ref.command(name, args?)`（未连宿主时 no-op，无宿主环境里全部安全空转）。

| 命令 | 参数 | 说明 |
| --- | --- | --- |
| `createTask` | 透传（`args`） | 请宿主创建任务（落地为 `POST /v1/task/run`） |
| `decideApproval` | 透传（`args`） | 只转发「我要审批」这个**意图**，实际决定在宿主**原生确认面板**完成 |
| `modelImportScan` | 无 | 请宿主扫描（`GET /v1/model/import/scan`） |
| `modelImportApply` | `{ "id": string }` | 请宿主导入一条（`POST /v1/model/import/apply`） |

**硬约束**（`ARCHITECTURE.md` §2.4.1）：`approval.*` / `secret.*` / `model.import.apply` 的**决定与密钥**只在宿主原生路径与 CLI 之间流动；桥只转发**数据与意图**。`createTask` / `decideApproval` 的命令参数形状由宿主壳约定，桥只透传（`shared/ui` 不解释业务）。

---

## 10. 未实现项与 ROADMAP 指向

| 项 | 现状 | 指向 |
| --- | --- | --- |
| `conversation.*` | 无端点 | 无独立编号；会话正文默认本地（`ARCHITECTURE.md` §3.5），数据模型见 `PRD.md` §7.1 |
| `task.*` 取消/恢复/放弃 | **已实现**（`task/cancel` P0.9；`task/resume`、`task/abandon` 2026-11-02 补齐） | 无独立编号 |
| `task.*` DAG 依赖与调度 | **已实现**（P3.2 / ADR-0009：`task/dep` 建边（拒环/自依赖）、`task/schedule` 跑一轮准入判定与失败传播、`task/graph` 查父/子/可准入） | P3.2 |
| `grant.*` 对外接口 | **不新增**（2026-11-02 定案）：授权能力由 `federation.rule` / `federation.permit`（P2.5 / P2.4）与审批承担，不另开方法族（`PERMISSIONS.md` G-6 已闭合） | P2.4 / P2.5 |
| `connector.*` | **已实现**（`GET /connector/{mail,reminders,calendar}/list`，由 `tools/` 的连接器能力承担；独立 `src/connectors/` 目录未建）。calendar 在无权限环境会超时（`retryable:false`，调用方降级为空） | P1.4（`ROADMAP.md` §2.1） |
| 云侧控制面端点 | **已实现并已上线**（D1：设备 / 票据 / 心跳 / 公钥；数据面 TunnelDO，见 §3 与 `PROTOCOL.md`；2026-11-02 真云部署 `DEPLOYMENT.md` §5.2） | P1.1 / P1.2（已完成） |

---

## 11. 变更记录

| 版本 | 日期 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1.0-draft | 2026-10-24 | 初稿 | — |
| v0.1.1-draft | 2026-11-01 | 契约加法：`GET /task/list?brief=1`（result 截为预览）；`task/cancel` 语义补全（运行中任务真正中止，终态 `cancelled`） | v1 只增不改 |
| v0.1.2-draft | 2026-11-02 | §4 补 `federation.*` 方法族（六个端点自 P2.2 / P2.4 / P3.1 起已在线但此前漏记）；§5 原生专用表补 `federation/send`、`mark-read`、`share`（是）与 `inbox`、`peers`（否）、`deliver`（不走 token，验投递证明）；§10 更正 `grant.*`（不新增，G-6 闭合）与云侧控制面（已上线）两行；头部版本号与「最近更新」对齐此前就地同步的 `sync/latest`、position 游标、`cursor_ahead`、`task/resume|abandon|dep|schedule|graph`、`usage`、`device/heartbeat|pubkey` | v1 只增不改 |
| v0.1.3-draft | 2026-11-02 | §1「不负责」行的 `RELAY-PROTOCOL.md` 更正为已交付的 `PROTOCOL.md` | v1 只增不改 |
| v0.1.5-draft | 2026-11-02 | §4 新增 `resources.*`（`GET /v1/resources`，契约 v1 加法；时间线「资源」面板数据源，COMPAT C-70） | v1 只增不改 |
| v0.1.4-draft | 2026-11-02 | §4 补 `x.*` 插件端点命名空间（`/v1/x/<plugin_id>/…`，ADR-0014；鉴权同核心、不进契约骨架）；CLI 新增 `pally plugins` / `pally x <id> …`（见 `apps/cli/README.md`） | v1 只增不改 |
| v0.1.5-draft | 2026-11-02 | §4 补 `GET /plugins`（ADR-0014 壳侧数据源：已装插件 + 功能开关） | v1 只增不改 |
