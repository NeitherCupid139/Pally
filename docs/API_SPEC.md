# API_SPEC — Typed Client API 与宿主桥契约

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-API-SPEC |
| 状态 | 生效 |
| 负责 | Typed Client API 的**线级契约**：传输与发现、鉴权、`/v1/*` 逐端点、请求/响应字段、错误码、`CONTRACT_VERSION` 规则、原生专用边界、宿主桥 `PallyBridge` 的事件与命令 |
| 不负责 | ① 类型定义本身——唯一真源在 `apps/cli/src/api/`（本文只摘录关键字段，**不复制完整类型表**）；② 业务语义（任务状态机、风险分级、策略求值、审批绑定规则）分别见 `PRD.md` §4.4、`PRD.md` §5、`ARCHITECTURE.md` §3；③ 云侧 Relay 数据面线协议（见 [`PROTOCOL.md`](PROTOCOL.md)；控制面语义见 `ARCHITECTURE.md` §5）；④ 各端宿主壳的原生界面实现 |
| 上游 | `PRD.md` §3.4、§6.3；`ARCHITECTURE.md` §2.4、§2.4.1、§4 |
| 下游 | `shared/ui/`（类型由本契约生成，不手写）、`apps/desktop` / `apps/mobile`（宿主壳按本规格接入）、`apps/server`（云端控制面与数据面） |

> **本文写什么**：Typed Client API v2 的**逐端点契约**（传输、鉴权、请求/响应、错误码、版本规则）与**宿主桥 PallyBridge v2** 的事件/命令。
>
> **事实口径**：字段、路径、错误码、常量一律以源码为准（`apps/cli/src/api/`、`apps/cli/src/runtime/`、`apps/cli/src/device/`、`apps/cli/src/secret/`、`apps/cli/src/model/import.rs`、`shared/ui/src/bridge.tsx`、`apps/server/src/`）。源码与本文冲突时以源码为准并回改本文。
>
> **NSH** 首次出现即指 [Native Shell](https://nsh.dev/)（TSX 模块 + Rust runtime，用各平台原生控件绘制）。

---

## 1. 本文职责与边界

| | 内容 |
| --- | --- |
| **负责** | Typed Client API 的**线级契约**：传输与发现、鉴权、`/v1/*` 逐端点、请求/响应字段、错误码、`CONTRACT_VERSION` 规则、原生专用边界、宿主桥 `PallyBridge` v2 的事件与命令。 |
| **不负责** | ① 类型定义本身——唯一真源在 `apps/cli/src/api/`（本文只摘录关键字段，**不复制完整类型表**）；② 业务语义（任务状态机、风险分级、策略求值、审批绑定规则）分别见 `PRD.md` §4.4、`PRD.md` §5、`ARCHITECTURE.md` §3；③ 云侧 Relay 数据面线协议（见 [`PROTOCOL.md`](PROTOCOL.md)；控制面语义见 `ARCHITECTURE.md` §5）；④ 各端宿主壳的原生界面实现。 |

**契约与实现的关系**（`ARCHITECTURE.md` §2.4）：契约的**唯一真源在 `apps/cli/src/api/`**；`shared/ui` 的 TS 类型由这里导出，**不得手写**。本文是它的**规范说明**，不是第二真源——两者冲突时以 `apps/cli/src/api/` 为准。

---

## 2. 传输与发现

### 2.1 监听与地址

- 载体：**最薄的 HTTP/JSON**（axum 0.7）。路由前缀固定 `/v1`，全部路由定义在 `apps/cli/src/api/server.rs` 的 `Server::router`。
- 仅 **loopback**：`Config::validate_bind` 白名单只允许 `127.0.0.0/8`、`::1`、`localhost`，以及以 `/` 开头的 UDS 路径（PRD §6.3；UDS 起 0600 socket 并转发到 loopback TCP，见 §2.1）。`pally serve --bind` 覆盖后再校验一次。非 loopback 地址 / DNS 域名报 `本地 API 只允许 loopback（127.0.0.0/8、::1、localhost）或以 / 开头的 UDS 路径`。
- 监听地址来自 `Config.bind`（`apps/cli/src/config.rs`）：
  - **内置默认值 `127.0.0.1:0`** —— `:0` 表示端口由内核分配，**实际端口在启动后才确定**，写在发现文件里。
  - 覆盖优先级：命令行 `pally serve --bind <addr>` > `~/.pally/config.toml` 的 `bind` > 环境变量 `PALLY_BIND` > 内置默认值（`Config::load` 先读环境变量、再由 `load_file` 覆盖，`serve::run` 最后用 `--bind` 覆盖）。
  - 文档示例常用固定端口 `pally serve --bind 127.0.0.1:8787`（`apps/cli/README.md`）。**代码里没有「默认 8787」的常量**，8787 只是示例值。
- `pally serve` 起本地 IPC；默认是 TCP loopback，`--bind` 给 `/` 开头的路径时额外起 UDS 监听（0600 socket，双向转发到本机 loopback TCP；`ipc.json` 多一个 `uds` 字段，宿主壳仍读 `addr`）。配置了 `[proactive] enabled` 时同时启动主动服务调度器。
- `pally serve --relay <ws(s)://…>`（或环境变量 `PALLY_RELAY_URL`）同时启动 Relay 出站端（`apps/cli/src/relay_agent.rs`）；不给则为纯本地模式。

### 2.2 发现文件 `ipc.json`

服务启动时写入 `<data_dir>/ipc.json`（`data_dir` 默认 `~/.pally`，可用 `PALLY_DATA_DIR` 覆盖），权限 **0600**（仅本用户可读；TSX 模块在 QuickJS 沙箱内无文件系统能力，读不到）。

```json
{
  "addr": "127.0.0.1:51234",
  "token": "<本次 serve 生成的主 token>",
  "contract_version": 1
}
```

| 字段 | 含义 |
| --- | --- |
| `addr` | 实际监听地址（含内核分配的端口） |
| `token` | 本次 `serve` 的**主 token**（owner 凭据），每次启动重新生成 |
| `contract_version` | 契约版本，须与客户端一致（见 §8） |
| `relay` | 可选。配置了 Relay 时出现：`{ base, agent_device_id, token }`，供壳在本机 loopback 不可达时经 `https://<base>/c/<agent_device_id>/…` 回退到同一契约（`base` 由 `ws(s)://` 推导为 `http(s)://`） |

- 实例密钥单独落在 `<data_dir>/ipc.key`（0600，32 字节 hex），用于签发/校验连接票据（`apps/cli/src/device/mod.rs`）。它与 `ipc.json` 的 `token` 互相独立。
- 客户端读取顺序：`$PALLY_DATA_DIR/ipc.json`，否则 `~/.pally/ipc.json`（`apps/cli/src/ipc_client.rs`）。
- 单实例：`pally serve` 在 `<data_dir>/ipc.lock`（0600）上持有 `flock` 独占锁。同一数据目录的第二个实例启动即失败（报出占用者的 `addr`），避免它覆盖 `ipc.json` 后先退出、留下指向死端口的发现文件——宿主壳会因此永远显示「本机运行时不可用」。锁随进程退出（含崩溃）由内核释放。

---

## 3. 鉴权

### 3.1 两条凭据路径

除换票端点与联邦投递端点外，**每个请求都必须带 `x-pally-token`**。判定收敛在 `Runtime::authenticate`（`apps/cli/src/runtime/mod.rs`），有三种结果：

| 凭据 | `AuthOutcome` | 来源 | 场景 |
| --- | --- | --- | --- |
| **主 token（owner）** | `Owner` | `ipc.json` 的 `token` | 本机同用户路径（宿主壳直连） |
| **短期连接票据** | `Device(device_id)` | `POST /v1/auth/ticket` 换取 | 已注册设备（如手机）接回本机 CLI |
| 无效 | `Invalid` | — | 返回 `401 unauthorized` |

- 鉴权失败统一返回 `{"code":"unauthorized"}`（消息 `缺少或错误的 x-pally-token`），**不区分**缺头 / 错 token。
- 审计只记「身份类别 + 设备 id」，不落凭据（`AuthOutcome` 文档注释）。
- 提取器：`Authed`（只判定）；`Synced(String)`（判定并带出身份，用于按客户端隔离 `sync_cursors`：owner → `"owner"`，设备 → `device_id`）；`NativeOnly`（在 `Authed` 之上再要求 `x-pally-native: 1`，见 §5）。

### 3.2 换票端点（唯一无鉴权）

`POST /v1/auth/ticket` 是**唯一不带鉴权**的端点：凭据本身就是鉴权。失败一律返回 `401 invalid_device_credentials`（消息 `设备凭据无效`），**不区分**「设备不存在 / 凭据错 / 已撤销」，避免给探测者喂信息。

```mermaid
sequenceDiagram
    autonumber
    participant D as 设备 / 壳
    participant C as pally CLI（IPC）
    participant S as store.devices
    D->>C: POST /v1/auth/ticket {device_id, device_secret}
    C->>S: 查设备 + 比对 secret 哈希
    S-->>C: 记录（存在且未撤销？）
    C-->>D: {ticket, expires_at, e2e_root}
    D->>C: 其他 /v1/* 带 x-pally-token: <ticket>
    C->>C: verify_ticket（HMAC+过期）+ 查表未撤销
    C-->>D: 正常响应
```

### 3.3 票据格式与时效

- 格式（`apps/cli/src/device/mod.rs`）：`tk1.<b64url(payload)>.<hex(hmac)>`，
  payload = `{"d":device_id,"e":exp_secs,"n":nonce}`，HMAC-SHA256，域分隔串 `pally-ticket-v1|`。
- **无状态**：不建票据表。过期靠 `e` 判定；**撤销即时生效**靠校验时回查 `devices` 表（`revoked_at`）。
- 有效期：`runtime::TICKET_TTL_SECS = 900`，即 **约 15 分钟**（`pally device` 的 CTA 打印为 `900 / 60 = 15` 分钟）。CLI 出站 agent 例外，用实例密钥自签 24 小时票据（`relay_agent.rs`）。
- 换票成功即刷新该设备 `last_seen`（「用票即活跃」，心跳的另一条路径）。
- 设备 `device_secret` 只在 `POST /v1/device/register` 的响应里出现一次；服务端只存 SHA-256 哈希。
- 撤销一台设备后，它已签发的票据在**下一次校验时**立刻失效（`pally device revoke`）。

### 3.4 账户登录（直连 OAuth + 本机回环，ADR-0017）

- CLI 是 public client（无 client secret）：`POST /v1/account/login/start { provider }`
  会让 CLI 在 `127.0.0.1` 随机端口开一次性回调监听，返回
  `<账户服务>/desktop/login?provider=…&port=…&state=…`。
- 宿主用浏览器打开该地址：页面在账户服务同源下调 Better Auth 的
  `/api/auth/sign-in/social`，**直接跳 provider 授权页**（没有设备码、没有批准页）；
  授权完成后 `/desktop/complete` 用浏览器会话生成一次性令牌（5 分钟、哈希存库、用后即废），
  302 回 `127.0.0.1:<port>/callback?token=…&state=…`。
- CLI 校验 `state` 后用 `POST /api/auth/one-time-token/verify { token }` 换会话 token，
  写入 Keychain（`account-session`），**不落配置、不进日志、不回给模块**。
- `POST /v1/account/login/cancel`（原生专用）关掉本机回环监听；浏览器里没完成的授权自然过期。
- `GET /v1/account/session` 只读本机缓存，返回 `{authenticated, email?, name?, image?,
  user_id?, expires_at?, base?}`；未登录为 `{authenticated:false}`。
- `POST /v1/account/logout` 先调账户服务 `sign-out` 再删除本机条目；会话失效后
  `session` 回到未登录。
- 账户服务未配置（`PALLY_ACCOUNT_URL` / `[account] base_url` 为空）时，
  `login/start` 返回 `400 account_not_configured`，**不做本地假登录**。
- 账户服务另有公开端点 `GET /v1/auth/providers` → `{providers:[{id,label}]}`：
  只列出**真正配置好的**第三方 OAuth 方式（未配置的不出现）。登录不提供邮箱口令入口；
  环境变量取值见 [`apps/server/.env.example`](../apps/server/.env.example)。

---

## 4. 方法族总览

**快照锁定**：`pally contract` 的骨架由 `apps/cli/tests/contract_snapshot.rs` 与
`apps/cli/tests/fixtures/contract-v2.ts` 逐字比对——任何改动都会让门禁（CI）失败，必须在评审里显式
出现（只允许**增加**行；不兼容变更须升主版本）。

风险分级口径见 [`ARCHITECTURE.md` §4.1](ARCHITECTURE.md)（不在此复制）。所有路径均以 `/v1` 为前缀。

| 方法族 | 端点 | 约定 |
| --- | --- | --- |
| （无前缀） | `GET /v1/health`、`GET /v1/ws/echo` | 需鉴权；`ws` 为桥接样板端点（收到什么回什么，文本/二进制均可） |
| `conversation.*` | —— | 无端点：会话正文默认本地、不上云（`ARCHITECTURE.md` §3.5） |
| `task.*` | `POST /v1/task/create`、`POST /v1/task/run`、`POST /v1/task/chat`、`POST /v1/task/continue`、`POST /v1/task/session/clear`、`GET /v1/task/list`、`GET /v1/task/show`、`POST /v1/task/cancel`、`POST /v1/task/steer`、`POST /v1/task/resume`、`POST /v1/task/abandon`、`POST /v1/task/dep`、`POST /v1/task/schedule`、`GET /v1/task/graph`、`GET /v1/task/inbox` | 写操作带 `RequestMeta`；`create` / `run` / `chat` 支持可选 `model_profile`（创建时钉扎模型，见 `model.profiles` 行）与可选 `project`（创建时钉扎项目：给 id / 名字 / 唯一片段，缺省按工作目录归属、空串 = 不属于任何项目；ADR-0034）；`chat` 由 **CLI** 判定消息并入已有任务还是新建（模型判定 + 离线/失败确定性回落），并在新任务首轮成功后生成摘要名；`continue` 把消息并入指定 `queued` / `running` 任务续跑（审批 / 中断任务不参与）；`session/clear` 只允许终态任务；`resume` / `abandon` 面向 `interrupted` 任务（非法转移按 `500 internal` 返回，错误文本 `非法状态转移：{from} -> {to}`）；`dep` 建边（拒自依赖与环）；`schedule` 只跑一轮准入判定与失败传播，**不执行**任务；`inbox` 仅回脱敏待处理 Run 摘要，见 §6.3.2 |
| `chat.*` | `POST /v1/chat/send`、`GET /v1/chat/messages`、`POST /v1/chat/compact` | 聊天入口（双 Agent，ADR-0033/0045）：每条消息双写——归类派发后台任务（忙则排队）+ 前台 Chat Agent 当场先回；后台每轮产出经汇报回合主动进对话（`{{report}}` 原文展开 / 转述 / 静默）。`send` 响应带前台**当场**回复（可能为空——回合超时或被更新的消息取代，稍后经 `messages` 到达）、本条派发到的 `task` 与 `user_seq`（v4 加法回填）。`compact` 手动压缩早期对话并回真实 token 对比（v4 内加法）。工具面见 `PERMISSIONS.md` §4 |
| `project.*` | `GET /v1/project/list` / `show` / `board`、`POST /v1/project/create` / `doc/save` / `doc/remove` / `archive` / `assign` | 项目（个人工作区，ADR-0034；v2 加法）：任务的作用域 + 共享上下文文档。项目只决定「哪些任务共享同一份上下文」与「看板看哪些任务」，**不改状态机、不改策略、不新增调度**；文档同标题覆盖（写是幂等的），注入项目内每个任务的系统提示词（与 skills / 记忆同路：只拼提示词、不授予工具）。`project` 参数缺省一律按工作目录归属，空串 = 显式不属于任何项目。无成员 / 无邀请 / 无远程同步（多人协同 P3.6 冻结） |
| `collaboration.*` | `GET /v1/collaboration/assistants`、`GET /v1/collaboration/groups`、`POST /v1/collaboration/groups`、`GET /v1/collaboration/groups/{group_id}`、`GET /v1/collaboration/groups/{group_id}/messages`、`POST /v1/collaboration/groups/{group_id}/messages`、`GET /v1/collaboration/groups/{group_id}/tasks`、`POST /v1/collaboration/assignments` 与 `/{assignment_id}/accept` / `decline` / `cancel` / `delegate`、`POST /v1/collaboration/context/preview`、`GET /v1/collaboration/events` | owner 由服务端固定解析；preview 不创建授权 bundle，`preview_stale` 返回 409 且不可重试，必须刷新 preview 与幂等键；assignment cancel 映射到任务 / Run 取消。请求与响应细节见 §6.3.16 |
| `approval.*` | `GET /v1/approval/list`、`POST /v1/approval/decide` | `decide` 原生专用；批准后**真正执行**待决请求 |
| `policy.*` | `POST /v1/policy/evaluate`、`GET /v1/policy/mode`、`POST /v1/policy/mode` | `evaluate` 是**纯预览**：只回风险/原因/哈希，不写审计事件——它不是一次动作。`mode` 读/写全局审批模式（原生专用）：`allow_all`（默认，R1/R2 自动，R3 仍强确认；越界路径仍拒绝）/ `ask`（手填才生效，R1 自动、R2/R3 逐次确认）；写 config.toml 的 `approval_mode`，切换免重启；界面不提供切换入口 |
| `grant.*` | —— | **不新增该方法族**：范围有限、可撤销、有期限的授权由 `federation.rule` / `federation.permit` 提供（判定见 `federation::authorize_share`）；签发与撤销入口是 CLI（`pally fed permit\|rule`），`federation.share` 只按已有授权逐字段放行；`PERMISSIONS.md` G-6 |
| `connector.*` | `GET /v1/connectors`、`POST /v1/connector/connect`、`POST /v1/connector/disconnect`、`GET /v1/connector/mail/list` / `reminders/list` / `calendar/list`、`POST /v1/connector/health/sync`、`GET /v1/connector/location/pending`、`POST /v1/connector/location/fix` | 连接器授权与只读列表：授权落 `<data_dir>/connectors.json`，凭据只进 Keychain；未连接时列表端点返回 `403 connector_not_connected`。macOS Apple Mail / Calendar / Reminders + Gmail / Outlook（OAuth 2.0 浏览器授权码（点「允许」即完成）或 IMAP 账号密码；日历 / 提醒仍只有原生来源）。`health/sync` 原生专用、仅 iOS 壳调用：把 HealthKit 读到的数字对 `[[样本结束时间毫秒, 数值], …]` 按指标写入 `health_samples`（v18）——`metric` 缺省 `hrv_sdnn`（兼容旧壳），在册指标 `hrv_sdnn`（5–350 ms）/ `resting_hr`（20–250 bpm）/ `sleep_minutes`（1–1440 分钟），未知指标 400；≤400 条、40 天回看窗。供 `mood_check` / `heart_rate_check` / `sleep_check` 工具对照个人基线给参考。`location/*` 两条均**原生专用**（ADR-0043 + ADR-0044）：`pending` 返回 `{ request: { id, created_at } | null }`（CLI 侧 `location_current` 工具在等定位时才有请求，宿主轮询它决定要不要取一次位）；`fix` 收宿主的回传——坐标 `{ request_id, lat, lon, accuracy_m, at }` 或失败码 `{ request_id, at, error }`，`error` 只收 `not_enabled`（用户显式关了总开关）/ `denied`（系统授权被拒或弹框超时）/ `unavailable`；lat 须在 ±90、lon 在 ±180、精度 0–100000 米、`at` 与 CLI 时钟相差 ≤5 分钟，越界或不认识的码一律 400 `bad_fix`；同一条请求的第二个回传返回 `{ accepted: false }`（先到先得）。坐标只在本机内存里停几秒，不落库、不进审计正文 |
| `resources` | `GET /v1/resources` | 本机资源**只读事实**：`{ model: {provider, model, base_url, offline}, plugins, tools: [{name, declared_risk, retryable}], storage: {data_dir, db_bytes, retention_days, work_dir}, relay }`；`storage.work_dir` 是 CLI 的工作区根目录（绝对路径，宿主用它校验 `previewArtifact` 的路径边界）；不含密钥、不碰 Keychain（有没有 Key 走 `secret/status`），运行时事实端点（右侧工作台不再调用；面板只列交付文件，见 `shared/ui/COMPAT.md` C-70） |
| `im.*` | `GET /v1/im/status`、`POST /v1/im/connect` / `disconnect` / `bind` / `chats` / `messages` / `send`、`POST /v1/im/scan/start` / `scan/poll` / `scan/verify` / `scan/cancel` | IM 通讯连接器（右侧面板通讯页），**按 provider 泛化（v4 内加法）**：请求体可选 `provider`（缺省 `feishu`；`dingtalk` / `wechat` / `telegram` / `slack`；未知值 `400 im_provider_invalid`），`status` 保留 legacy 飞书字段并新增 `providers` 数组（每 provider `{provider, connected, account?}`）。secret 只进 Keychain（`im-<provider>:<标识>` 命名条目），`<data_dir>/im.json` v1 = `{schema_version:1, providers:{<provider>:{app_id, domain?, base_url?, added_at}}}`（读取兼容 v0 旧格式并迁移为 feishu；`base_url` 仅微信有义 = 登录 confirmed 返回的服务域）。`connect` 真取一次凭证判定成功（飞书 tenant_access_token；钉钉 accessToken，钉钉成功后即拉起 Stream 长连接；**微信不支持手填**——`bot_token` 只能由扫码登录换取，手填请求报错；**Telegram** `app_id` 留空、`app_secret` = Bot Token，经 `getMe` 验证并回填 `@username`，连接即拉起 getUpdates 长轮询；**Slack** `app_secret` = xoxb bot token、`app_secret2`（加法可选）= xapp app-level token，经 `auth.test` 验证回填 team id，连接即拉起 Socket Mode WSS，两枚 token 打包存单一 Keychain 条目）。`scan/*` 是**扫码一键创建**：飞书 RFC 8628（协议实现来自 `larksuite-oapi-sdk-rs` 的 `registration` 模块）、钉钉 `oapi.dingtalk.com/app/registration` device flow（授权页品牌钉在钉钉侧注册的 source，现挂 openClaw，不影响功能）、微信 iLink 登录（`get_bot_qrcode` → `get_qrcode_status` 长轮询，confirmed 回 `bot_token`/`ilink_bot_id`/`baseurl`；官方插件 2.4.10 对拍）；`start` 在 CLI 后台任务里发起注册（该 provider 已连接时 `409 im_already_connected`；重新发起自动停前次任务），`poll` 只读会话快照回 `{phase: starting\|qr_ready\|need_verifycode\|connected\|failed, qr_url?, expire_in_secs?, message?}`（无外呼；`connected` 时凭据已落库；`need_verifycode` 仅微信：手机上显示数字，用户在弹窗输入），`verify` 把回填的数字验证码交给后台登录任务继续轮询（`POST /v1/im/scan/verify`，无会话时 `409 im_scan_verify_failed`），`cancel` 停后台任务。`chats` / `messages` / `send` 未连接时回 `409 im_not_connected`（单账号不变式按 provider 独立）；飞书 `chats`/`messages` 走 REST 拉取；钉钉机器人**无 REST 拉消息 API**——收消息只有 Stream Mode 长连接，会话/消息是 CLI 进程内缓存（`Chat.cached=true`，重启清空），发送走官方 OpenAPI（单聊 `oToMessages/batchSend`、群聊 `groupMessages/send`）；微信 = **ClawBot 官方插件通道**（腾讯 iLink 协议，2026-03 官方开放，非逆向）：收 `getupdates` 长轮询（游标落盘断点续收，`ret=-14` = token 失效），发 `sendmessage`（`context_token` 必须回显最近一条入站消息的值，缺失照发可能被服务端拒），会话仅私信且无列表 API（CLI 进程内缓存，协议不含昵称，显示「微信用户」），媒体本轮只显示占位文案；官方限制：仅私信、不支持转发、下行 24h 窗口；`send` 上限 8000 字符。Telegram 收 = getUpdates 长轮询（offset 游标落盘，token 失效 401 → 60s 等待），发送 = sendMessage（超 4096 字按 Telegram 上限分条）；单聊必回，群聊只在实体 mention 命中 bot username 时回，其余群消息只进面板缓存。Slack 收 = Socket Mode（events_api 信封先 ACK 再处理；单聊 message.im 必回、频道 app_mention 才回，bot 自身 / subtype / 空文本事件不归一化），发送 = chat.postMessage；会话无列表 API（Telegram / Slack 均为进程内缓存，cached=true）。**WhatsApp 暂未接入**：官方 Cloud API 是 webhook 推送、需要公网 HTTPS 入口与 Meta 企业认证，本地 CLI 只监听 loopback 接不了（ADR-0042）。`bind`（v4 内加法，2026-11-15）= 绑定 / 解绑助理：`{provider, bot_id?}`（`bot_id` 缺省 = 解绑；字符集字母数字 + `- _ .`，与任务标题 `bot:<id>:` 同口径），写入 im.json 的 `bindings` 表并回全量 status；**绑定后该通道入站消息由绑定的助理自动回复**（走同一条 `chat_send` 管线：turn 锁 / steering / 审批 / 审计 `chat:<bot>`，回复轮询 chat feed 稳定后一次性发回通道，等不到就不发不伪造）；`status.providers[]` 加法字段 `bot_id`（null = 未绑定）。收消息入口：微信 getupdates 长轮询、钉钉 Stream 长连接、飞书 REST 轮询监听（8s 间隔，游标落盘；**群聊不自动回复**——REST 拿不到可靠 @ 信号，只进面板缓存；单聊 text / post 触发） |
| `deliverables` | `GET /v1/deliverables?limit=` | 最近任务**交付的文件**与**本地 dev server**（只读）：文件只收任务最终回复里引用、任务期间在工作区（`work_dir`）里产出的文件，生成脚本 / 中间产物等过程文件不列；`dev_servers` 收最终回复里出现的回环 dev server URL（`http` + 字面地址 `127.0.0.1` / `[::1]` + 显式端口，见 §6.3.10；ADR-0018）。右侧工作面板工作台的「交付文件」区块数据源（`shared/ui/COMPAT.md` C-116） |
| `mcp.*` | `GET /v1/mcp/servers`、`POST /v1/mcp/server/save` / `server/remove` / `test` | 设置页 MCP 配置（v2 加法）：读写 `<data_dir>/mcp.json`（`mcpServers`，与 Claude / Cursor 同形）。`servers` 回 `McpServerInfo[]`——**env / header 只给键名，值不回传**；`save` 收 `{name, command?, args?, env?, url?, headers?}`，`command` 与 `url` 必须且只能给一个；`remove` 收 `{name}`；`test` 收 `{name}`，真连 server 拉 `tools/list` 回 `{tools: [name, desc][]}`。stdio 与 Streamable HTTP（`url` + `headers`）都已接通：HTTP 走 POST JSON-RPC，响应支持 JSON 与 SSE，并在 `initialize` 后带回 `Mcp-Session-Id`；`resources/list` / `read`、`prompts/list` / `get` 以 `mcp__<server>__<cap>` 工具同路进 Executor，`sampling` 不做（ADR-0012） |
| `agent.register` | `POST /v1/agents/register` | 原生专用：宿主登记当前所选助理并建立本机记忆管理会话上下文；请求 `{schema_version, agent_id, name}`。记忆管理端点不接受请求自行指定 owner |
| `memory.*` | `GET /v1/memory/list`、`POST /v1/memory/create` / `update` / `delete` / `migrate` | 管理端点均原生专用。`create` 是记忆页「写一条」：owner 取服务端当前会话，来源 `user`、不绑定任务，同内容（未失效且未过期）幂等且不改 `created_at`（日记按写下的那天归档）。列表按更新时间倒序、`limit` 缺省 50 / 钳到 1–100，返回当前助理与 `legacy_shared` 行的 `{id, content, created_at, updated_at, source, last_accessed, expires_at, agent_id, source_task_id, source_task_title}`；失效行不返回，过期行保留供管理。更新 / 删除的 owner 由服务端当前会话确定（兼容 body 中的 `agent_id` 不授权跨助理访问）；编辑可设置未来到期时间或永不过期。旧 `legacy_shared` 记录不会自动迁移，用户须显式执行 `migrate` 才转归当前助理。模型工具 `memory_save` / `memory_search` 与提示词自动注入按任务标题绑定的助理读写；私有记忆不跨助理，历史共享项明确标为 `[历史共享]`。明显敏感的凭据、身份、财务或健康信息不会保存，保存 / 编辑会拒绝并提示 |
| `skills.*` | `GET /v1/skills`、`POST /v1/skills/save` / `skills/remove` / `skills/toggle` | 设置页技能（全局 Skill 指令包，v2 加法）：读写 `<data_dir>/skills.json`（`[{id,name,instructions,enabled}]`）。`save` 收 `{id?, name, instructions, enabled}`（`id` 省略则新建），`remove` 收 `{id}`，`toggle` 收 `{id, enabled}`；写操作均回完整列表。列表同时含 SKILL.md 目录技能（`<data_dir>/skills/` 与 `~/.agents/skills` 自动识别，id 形如 `dir:<目录名>`，恒启用，正文去 frontmatter）；目录技能不能 `save` / `toggle`（400），`remove` 对 `dir:` id 只解除 Pally 自有的迁移软链。启用的指令拼进系统提示词，只影响提示词、不授予工具、不改策略 |
| `import.*` | `GET /v1/import/scan`、`POST /v1/import/apply` | 跨 agent 扩展导入（v2 加法），两个端点都原生专用；终端同路 `pally import scan\|apply`。`scan` 只读本机其他 agent 的 skill 目录（claude / codex / gemini / opencode / cursor / `~/.agents/skills`）与 MCP 配置（`~/.claude.json` / `~/.cursor/mcp.json` / `~/.gemini/settings.json` 的 `mcpServers`、opencode.json 的 `mcp`、Codex config.toml 的 `[mcp_servers.*]`），回 `ExtImportCandidate[]`（`{id, kind, name, sources, description, installed, has_secret}`），**不含密钥值**。`apply` 收 `{id}`：skill 软链进 `<data_dir>/skills/`（`linked`），MCP 条目并入 `mcp.json`（`merged`，env / header 值此时才重读直写），同名已在回 `exists`——只增不覆盖 |
| `device.*` | `POST /v1/device/register`、`POST /v1/device/pair/start`、`GET /v1/device/list`、`POST /v1/device/revoke`、`POST /v1/device/heartbeat`、`POST /v1/device/pubkey` | `pair/start` 创建 5 分钟、一次性加密邀请：终端 / 原生界面直接发起，桌面壳也代应用内配对弹窗转发（仍由原生侧带 `x-pally-native`，模块不直连回环端口）；回传的一次性链接只用于本地绘制二维码与复制，不落日志 / 持久化。心跳与 Ed25519 公钥是控制面一部分；除 `heartbeat` 外均原生专用；权限中心复用 `device.list` / `device.revoke` |
| `auth.ticket` | `POST /v1/auth/ticket` | 唯一无鉴权端点；响应附 E2E 根。设备票据与账户登录是两回事（前者只用于接回本机 CLI） |
| `account.*` | `GET /v1/account/session`、`POST /v1/account/login/start`、`POST /v1/account/login/cancel`、`POST /v1/account/logout` | 账户登录（Better Auth，ADR-0017）。`session` 只回身份事实（`authenticated` / `email` / `name` / `expires_at`），**不含 token**；`login/start` 建本机回环监听并返回 provider 授权页地址，浏览器授权后一次性令牌回到本机，CLI 换会话写 Keychain；`login/cancel` 关掉监听。三者均原生专用；订阅 / 配额不在这一层 |
| `secret.*` | `GET /v1/secret/status`、`POST /v1/secret/set`、`POST /v1/secret/clear` | 永不回明文；`set` / `clear` 原生专用 |
| `model.import.*` | `GET /v1/model/import/scan`、`POST /v1/model/import/apply` | 两个端点都原生专用；`scan` 结果不含密钥。`apply` **总是建档**（`model_profiles` 行 + 具名 Key 条目 `model-api-key:<profile_id>`，`context_window` 随来源迁移），`set_default` 缺省 `true` 时再切全局默认（写 config.toml 三行 + 运行时覆盖）；`false` 只建档不动全局（契约保留；当前 UI 无此分支入口——面板只做指派，导入走引导流程或 CLI） |
| `model.profiles` | `GET /v1/model/profiles` | 全局默认 + 各助理可指派的模型 Profile 清单：`{ default: { provider, id, base_url }, profiles: [{ id, provider, model, base_url, label, context_window, created_at }] }`；`context_window` 是导入时从来源配置迁来的真实窗口（未知 = `null`）；**均不含密钥**（Key 在 Keychain 具名条目）。需鉴权、不强制原生专用（读的是自己实例的建档，非他人配置）。指派不落本端点——壳侧 Bot 存 profile id，任务创建时经 `task.create` / `task.run` / `task.chat` 的 `model_profile` 字段钉扎到任务行；续跑沿用，改指派只影响之后的对话 |
| `soul` | `GET /v1/soul?bot=<id>`、`POST /v1/soul/set` | 助理 Soul 人格底稿（P1.26）：读回 `{ bot, content: string \| null }`；`set` 全文覆盖、空串清空。需鉴权、不强制原生专用。模型的自我追加走任务内 `soul_note` 工具，不经本端点；run 时按任务标题前缀注入「## 你的 Soul」段（详见 §6.3.7a-2） |
| `audit.*` | `GET /v1/audit/list` | 只读，按任务内 `seq` 升序 |
| `sync.*` | `GET /v1/sync/events`（返回 `after` / `next_position` / 每事件 `position`）、`GET /v1/sync/latest`（最新 `event_id`，**探测用**）、`GET /v1/sync/terminal/stream`（任务终态 SSE 推流）、`POST /v1/sync/ack`（ack 的是**全局 `position`**，兼容旧字段名 `seq`） | 游标是全局位置而非任务内 `seq`；`latest` 用于「没变就不重拉」的轻量探测（`events?limit=1` 给的是最旧一条）；终态推流只是 `state_changed` 落库点的即时旁路，不另写库 |
| `suggest.*` | `GET /v1/suggest/list`、`POST /v1/suggest/decide` | 主动服务；`decide` 原生专用（`accept` 只建任务，R2+ 照常停审批闸门） |
| `notifications.*` | `GET /v1/notifications/pending`、`POST /v1/notifications/ack`、`GET/POST /v1/notifications/settings` | 桌面待投递通知（原生专用）。免打扰 / 频率上限在 CLI 落库时判定；`ack` 只表示宿主已弹通知，重复幂等。`settings` 读写 `config.toml [proactive]` 的四个通知键（审批 / 任务通知开关、免打扰窗口、摘要合并），写盘成功即生效；见 §6.3.11.1。 |
| `federation.*` | `POST /v1/federation/send`（投递到对端隧道，未送达入待发队列）、`POST /v1/federation/deliver`（对端 agent 收信：验投递证明 → 解密 → 白名单校验 → 落箱）、`GET /v1/federation/inbox`、`POST /v1/federation/mark-read`（只标已读不删数据）、`GET /v1/federation/peers`（对端 + 有效规则）、`GET /v1/federation/rules`（权限中心最小规则视图）、`POST /v1/federation/rule/revoke`、`POST /v1/federation/share`（多接收方逐字段授权判定 + 尝试投递） | `send` / `mark-read` / `share` / `rules` / `rule/revoke` 原生专用；`deliver` **不走 IPC token**——用发送方联邦私钥签的投递证明（Attestation），接收方以已登记公钥验签 |
| `usage` | `GET /v1/usage`、`GET /v1/usage/daily`（按本地自然日聚合，`bot=<id>` 过滤单个助理） | 用量记账：只含数字（前者按 provider+model 聚合、后者按天，均不含提示词/正文） |
| `browser` | `GET /v1/browser/status`、`GET /v1/browser/sessions` | agent-browser 观察面（ADR-0029）：安装状态 + 活跃会话与最新帧路径；帧落盘前压到最长边 960 / JPEG 75，每会话只留最近 3 帧；帧字节不过 API，浏览器操作本身走 agent-browser 的 MCP server（R2 闸门） |
| `desktop` | `GET /v1/desktop/status`、`GET /v1/desktop/sessions` | agent-desktop 观察面（ADR-0029）：安装/权限状态 + 活跃目标与最新帧路径；同 browser 做缩略与 3 帧环形清理；形状同 browser，宿主合并双源 |
| `diagnostics` | `GET /v1/diagnostics`（原生专用） | 按需检查本机服务、Relay、设备配对、连接器读取授权及桌面权限；只回状态、固定说明与恢复动作，不回原始错误、密钥、账号详情或消息正文 |
| `plugins` | `GET /v1/plugins`（**已下线**：固定返回空列表） | 插件挂点已下线（ADR-0014）；端点保留为空壳，不再扩展 |
| `billing` | `GET /v1/billing/checkout?plan=plus\|pro\|ultra`、`GET /v1/billing/status?refresh=` | `checkout` 只回 Dodo 托管收银台的 https 跳转地址：`plan` 可选，Worker 按档位选静态收款链接并写入 `metadata_pally_user_id` / `metadata_pally_plan`；CLI 不跟随重定向、不代收，宿主拿地址走 `openExternal` 白名单。`status` 只读（`refresh=true` 清缓存重读权益），回 `{ authenticated, plan, status, weekly_remaining_percent, weekly_resets_at, daily_tasks_used, daily_tasks_limit }`：`weekly_*` 是本周剩余百分比（0–100）与 UTC 周一 00:00 重置时刻（epoch ms），未登录离线模式为 `null`；底层隐藏周 token pool 的容量与原始耗量不出现在响应体，`daily_tasks_*` 仅作 v4 兼容字段、不再是配额口径。`GET /api/billing/entitlements` 用 Better Auth Bearer 会话鉴权，优先按用户 ID、旧账号回落 email 匹配权益；CLI 的权益闸门（`plugin::entitlement`）按权益档位执行周 token 额度准入，只拒不放（ADR-0016） |
| `teach` | `POST /v1/teach/start`、`POST /v1/teach/stop` | 「教它一个任务」演示录制（ADR-0029）：start 只记起点，stop 把录制窗口内 `tool_started` 事件的工具名归纳成技能草稿 `{draft, steps}`，不落盘；用户确认后经 `skills.save` 存成技能。只取工具名，不带参数明文与模型正文 |
| `x.*`（插件端点） | `/v1/x/<plugin_id>/…` | **已下线**（ADR-0014）：当前不存在任何此类端点，也不会再挂载新端点 |

> `apps/server` 的云端实现分两段：控制面（D1：设备 / 票据 / 心跳 / 公钥，`GET /healthz` 返回 `data_plane: true`）
> 与数据面（每设备一个 TunnelDO，帧协议见 [`PROTOCOL.md`](PROTOCOL.md)）；部署见 [`DEPLOYMENT.md`](DEPLOYMENT.md) §5。
> 本地路径**不经过** `apps/server`（Relay 不可用时本地闭环不降级）。
> 数据面路由不在 `/v1` 下：`GET /agent`（WSS 注册）、`ANY /c/<device_id>/…`（隧道）。

---

## 5. 原生专用接口（`x-pally-native`）

以下端点除鉴权外，还要求请求头 `x-pally-native: 1`（值为字符串 `"1"`）；缺头返回 `403 native_only`。这道头是**纵深防御**，不是唯一边界。

| 端点 | 校验 `x-pally-native` | 出处 |
| --- | --- | --- |
| `POST /v1/approval/decide` | 是 | `approval_decide` |
| `POST /v1/secret/set` | 是 | `secret_set` |
| `POST /v1/secret/clear` | 是 | `secret_clear` |
| `POST /v1/agents/register` | 是 | `agent_register` |
| `GET /v1/memory/list` | 是 | `memory_list` |
| `POST /v1/memory/update` | 是 | `memory_update` |
| `POST /v1/memory/delete` | 是 | `memory_delete` |
| `POST /v1/memory/migrate` | 是 | `memory_migrate` |
| `POST /v1/device/register` | 是 | `device_register` |
| `POST /v1/device/pair/start` | 是 | `device_pair_start` |
| `GET /v1/device/list` | 是 | `device_list` |
| `POST /v1/device/revoke` | 是 | `device_revoke` |
| `GET /v1/diagnostics` | 是 | `diagnostics_run` |
| `GET /v1/federation/rules` | 是 | `federation_rules` |
| `POST /v1/federation/rule/revoke` | 是 | `federation_rule_revoke` |
| `POST /v1/device/pubkey` | 是 | `device_set_pubkey` |
| `POST /v1/suggest/decide` | 是 | `suggest_decide` |
| `GET /v1/notifications/pending` | 是 | `notifications_pending` |
| `POST /v1/notifications/ack` | 是 | `notifications_ack` |
| `GET /v1/model/import/scan` | 是 | `model_import_scan` |
| `POST /v1/model/import/apply` | 是 | `model_import_apply` |
| `GET /v1/policy/mode` | 是 | `policy_mode_get` |
| `POST /v1/policy/mode` | 是 | `policy_mode_set` |
| `GET /v1/import/scan` | 是 | `import_scan` |
| `POST /v1/import/apply` | 是 | `import_apply` |
| `POST /v1/federation/send` | 是 | `federation_send` |
| `POST /v1/federation/mark-read` | 是 | `federation_mark_read` |
| `POST /v1/federation/share` | 是 | `federation_share` |
| `GET /v1/secret/status` | **否**（仅鉴权） | `secret_status` |
| `GET /v1/approval/list` | **否** | `approval_list` |
| `POST /v1/device/heartbeat` | **否**（`Synced`；票据持有者打自己的） | `device_heartbeat` |
| `GET /v1/suggest/list` | **否** | `suggest_list` |
| `GET /v1/federation/inbox` | **否** | `federation_inbox` |
| `GET /v1/federation/peers` | **否** | `federation_peers` |
| `POST /v1/federation/deliver` | **否**（也不走 token：验**投递证明**，见 §4） | `federation_deliver` |

**以代码为准的两处口径**：`GET /v1/model/import/scan` **要求** `x-pally-native`（读他人配置属敏感读，与 approval/secret 同纪律）；`GET /v1/secret/status` **不要求**（只鉴权），`contract_skeleton()` 的 TS 注释把它归在原生专用块内属于注释口径，以提取器为准。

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

`ApiError` 字段：`code`（机器可读）、`message`（人类可读）、`retryable`（**仅当幂等键相同**时才允许按此位重试；当前实现恒为 `false`）。

### 6.2 请求公共头与公共体（`RequestMeta`）

`RequestMeta` 由写操作请求体 `#[serde(flatten)]` 展开：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `schema_version` | `u32` | 默认 `= CONTRACT_VERSION`（1）；类型上是必填字段，客户端须显式给出 |
| `idempotency_key` | `string?` | 幂等键；同一次用户意图的重试**必须复用** |
| `client` | `string?` | 调用方标识（`cli` / `desktop` / `ios`…），**仅用于审计**；请求里可省略（`RequestMeta::default()` 构造时给 `"cli"`） |

- HTTP 请求头：`x-pally-token`（鉴权，见 §3）；`x-pally-native: 1`（原生专用，见 §5）。
- `POST /v1/auth/ticket` 的请求体**不含** `RequestMeta`（无 `schema_version`）。
- **时间戳一律为毫秒整数**（`created_at` / `updated_at` / `expires_at` / `revoked_at` / `last_seen`）；`seq` 为任务内单调递增整数，`position` 为跨任务全局位置。
- 所有 `GET` 端点用查询串取参，参数名 `id`（`task/show`、`task/graph`、`audit/list`、`approval/list` 共用 `Query<IdQuery>`）。
  `approval/list` 的 `id=%` 是通配：返回所有任务的待处理审批（壳的快照轮询走这条）。
- 列表端点有返回上限 `LIST_LIMIT = 200`（`apps/cli/src/api/server.rs`）：`task/list`、`audit/list` 固定 200 行；`sync/events`、`suggest/list`、`federation/inbox` 的 `limit` 缺省 200 且被钳到 200。`approval/list` 不设上限。
- 缺必填字段 / 非法 JSON 由 axum 提取器直接拒绝（`422` / `400` 纯文本，不走统一信封，见 §7 末尾）。

### 6.3 端点明细

下例以 `http://127.0.0.1:8787` 为演示基址（实际端口见 `ipc.json`）。仅展示**关键字段**；完整类型见 `apps/cli/src/api/mod.rs`。

#### 6.3.1 `GET /v1/health`（需鉴权）

响应：

```json
{ "status": "ok", "data": { "contract_version": 4, "tasks": 0, "uds_accept_failures": 0 }, "schema_version": 4 }
```

`data.tasks` 为当前任务数（`COUNT(*)`，不含正文）；`data.contract_version` 供客户端快速对版本。
`data.uds_accept_failures`（加法字段）为 UDS 模式下累计 accept 失败次数（非 UDS 默认绑定恒为 0）：
fd 耗尽时它能区分「没请求」与「接入层在退避重试」，只供观测，不参与业务判定。

`GET /v1/ws/echo`（需鉴权）——WebSocket 升级端点：收到文本回文本、收到二进制回二进制，收到 Close 帧即结束。用于桥接验证与将来实时推送的参考实现。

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

`title` 省略时取 `prompt` 前 40 字符（空则 `未命名任务`）。准入拒绝时创建直接失败（`500 internal`）。

`POST /v1/task/run`（需鉴权，非原生专用）——创建并**后台执行**。请求体与 `task/create` 相同（`TaskRun`）。执行事件**不推送**给壳；壳用 `task.list` 轮询（宿主桥 1s 周期，见 §9）。任务停在 `waiting_approval` 时，决定必须走原生 `approval.decide`。DAG 上游依赖未满足时不进入 Agent Loop（准入闸门在 `runtime::run_task`；后台执行失败只记日志，任务状态不被推进）。插件准入已下线（ADR-0014），不再参与这道闸门。响应同 `TaskCreated`。

`POST /v1/task/chat`（需鉴权）——壳的聊天闭环入口。请求 `{meta, prompt, bot_id?, title?}`。
CLI 按 `bot_id` 找 `queued` / `running` 任务，**模型判定**这条消息属于哪个任务的延续（判定结果落审计 note；
离线 / Key 缺失 / 模型失败回落「最近一条同 bot 可续任务」）。命中 → 后台 `continue_task`，
响应 `{continued:true, task}`；未命中 → 新建并后台执行，响应 `{continued:false, task}`。
新任务首轮成功后 CLI 用模型生成 ≤20 字摘要名（保留 `bot:<id>:` 前缀），失败保留 prompt 前 40 字。
派发体与 `chat.send` 共用（`runtime::chat::dispatch_chat`）；本端点不带通知通道 = 回复直接进 `tasks.result` 的旧路径（iOS 继续走这里）。

`POST /v1/chat/send`（需鉴权）——聊天入口（双 Agent，ADR-0033/0045）。请求 `{meta, prompt, bot_id?, title?, model_profile?, project?, edit_seq?}`。消息双写：归类派发后台任务（忙则排队）+ 前台 Chat Agent 当场先回。响应 `{reply: ChatMessageView[], task: TaskView | null, continued, user_seq?}`——`task` 是本条消息派发到的后台任务（**v4 语义改写**：双写下每次派发必非空；消费方仅 iOS `task.chat` 与离线 faux 依赖旧的「仅直派非空」口径）；`user_seq`（v4 加法）= 本轮 user 行的 feed seq，壳用它把本地用户消息与 feed 行对齐（编辑重发锚点）；A2UI 流式变体 `/v1/chat/send/stream` 的回执 owner 生产绑 `chat:<bot>` 伪任务（离线直派绑真任务）。流帧 SSE（`GET /v1/chat/streams/{stream_id}`）的事件名固定 `chat.stream.frame`，**`id:` 固定 `{streamId}:{seq}`** 且与帧体一致，消费方据此把帧绑定到 start receipt（契约测试 `chat_stream_sse_ids_bind_frames_to_their_stream`）。
**编辑重发**（v4 内加法）：`edit_seq` 非空 = 不插新 user 行，原地更新该 feed 行正文并以它为锚重跑回合（行必须存在、属该助理且 role=user，否则报错）；行不删（A2UI 多表外键引用 assistant 行），「其后回复不再进上下文」由 turn 的 `upto` 语义达成。流式回执随之带 `userMessageSeq`（触发本流的 user 行 seq；幂等重放与 renderer follow-up 回执不带）。壳据此把旧气泡原地换成新正文（其后本地回复收起、回复重新生成），不再追加重复消息。
前台回合对 Steering 永远开放：期间再来的用户消息会取消在途回合重跑。后台每轮产出经通知通道汇报给前台（event 行 + 汇报回合），非成功终态同样汇报；任务在跑时新消息入 Queue 串行消化。
响应 `{reply: [ChatMessageView], task, continued}`——`reply` 是前台**当场**给出的回复行，可能为空
（服务端至多等 8s；调用方读超时应给足余量，桌面桥用 20s）；超时的回复稍后经 `chat.messages` 到达。回合失败（取消除外）当场回一条 `[回复失败] …` 的 `assistant` 行（固定文案，不含正文 / 密钥 / 工具原始错误），不返回空回复。

`GET /v1/chat/messages?after=<seq>&bot_id=&limit=`（需鉴权）——对话 feed 增量拉取，只回 assistant 行
（含前台回合失败的 `[回复失败] …` 结果行；`seq` 单调递增；`after` = 上次见到的最大 seq；`limit` 缺省 50、上限 200）。响应 `{messages: [ChatMessageView]}`，
`ChatMessageView = { seq, source_message_id, bot_id, text, task_id?, created_at }`（`source_message_id` 是
`seq` 的字符串别名，供流式回复按稳定 id 关联）。**无 `after` 时回最近 `limit` 条**（快照拉取）；带 `after` 时正序增量分页。
A2UI 流回合的 assistant 行生命周期（回合开始空正文插入、正文随帧**原地 UPDATE**、`seq` 不变）的正源在
`DATA_MODEL.md` §3.20；对端点的含义：消费方除按 `seq` 去重外，还要对 `seq ≤ 游标` 但正文有变化的行重放应用。

`POST /v1/chat/compact`（需鉴权）——手动压缩指定助理的早期对话上下文。请求 `{ bot_id? }`（缺省 `default`）。CLI 在**同一事务**里删除较早消息并按其最大 `seq` 落一条 `role=event` 的摘要行，保留最近原文；响应 `CompactContextOutcome = { bot_id, compacted, message, compacted_messages, kept_messages, before_tokens, after_tokens, saved_tokens, context }`，`context` 与 `usage/daily` 同形且已刷新。对话较短无可压缩时 `compacted=false`，不写库；压缩只由 CLI 判定，UI 只展示按钮与结果。

`GET /v1/task/list`（需鉴权）——响应 `data = { "tasks": [TaskView...] }`，最多 200 行（按 `created_at` 倒序）。
可选查询参数 `?brief=1`：`result` 截为预览（`util::truncate(r, 160)`，超长补 `…`），
列表轮询用（桌面宿主桥默认走 brief），完整 `result` 用 `task/show` 按 id 取。
brief 时 CLI 不从库里读 `prompt` 与 `result` 全文（`result` 只取前 200 字再截成预览），响应形状不变。

`TaskView.activity`（契约加法）= 任务最近一步活动，**只在 `task/list` 对活动态任务**（`queued` / `running` / `waiting_approval`）回填：
`{ kind: "tool_started" | "tool_finished" | "approval_requested", tool?, ok?, seq, at }`。只回结构化事实（事件类型 / 工具名 / 成败 / 事件序号），
不含工具参数与结果正文（NFR-PRIV-1）；状态流转 / 策略判定不算活动（跳过，取更早的工具 / 审批事件）。
终态任务不带该字段（执行记录走 `audit/list`）。会话页灵动岛按它显示「运行命令 / 读取文件 / 联网搜索 / 等你确认」，
没有步骤信息时回落任务标题。

`GET /v1/task/show?id=<task_id>`（需鉴权）——响应 `data = TaskView`；不存在返回 `404 not_found`。

`POST /v1/task/cancel`（需鉴权）——请求 `{ "task_id": "..." }`。取消任务：排队中直接转 `cancelled`；**运行中的任务会真正被中止**（进程内 `CancellationToken` 通知运行中的 agent loop，工具调用收到取消信号；已产生的副作用不回滚）。取消后任务保持 `cancelled`，不再被标 `failed`。响应 = `TaskView`。已是终态的任务不能取消（按非法转移失败，`500 internal`）。

`POST /v1/task/steer`（需鉴权）——请求 `{ "task_id": "..." }`；把任务标题打上 `[steer]` 标记（`bot:<id>:…` 前缀的任务保留前缀，标题已含 `[steer]` 时不重复插入）。响应 = `TaskView`。

`POST /v1/task/continue`（需鉴权）——请求 `{task_id, message}`；只有 `queued` / `running` 任务可续。
读回 session transcript（user / assistant 文本）后与新消息一起注入同一任务续跑（同一行、同一 session）；
`waiting_approval` / `interrupted` / 终态任务拒绝（不能绕过审批闸门或人工恢复）。响应 `TaskCreated`。
`steer` 仍只改标题标记；带消息的续跑走 `continue` / `chat`。

`POST /v1/task/session/clear`（需鉴权）——请求 `{task_id}`；只有**终态**任务可清
（`running` / `waiting_approval` / `interrupted` 拒绝——会话是崩溃恢复单位）。删除
`<data_dir>/sessions/<task_id>.jsonl`；任务行、审计与状态不动。响应 `{task_id, cleared}`，重复清除幂等。

`POST /v1/task/resume`（需鉴权）——请求 `{ "task_id": "..." }`；人工恢复 `interrupted` 任务（转 `running`，显式动作、不自动重放）。响应 = `TaskView`。任务不在 `interrupted` 时按非法转移失败（`500 internal`，文本 `非法状态转移：{from} -> {to}`）。

`POST /v1/task/abandon`（需鉴权）——请求 `{ "task_id": "..." }`；放弃 `interrupted` 任务（终态 `cancelled`）。响应 = `TaskView`。同样只接受 `interrupted`。

`POST /v1/task/dep`（需鉴权）——请求 `{ "parent_id", "child_id", "kind" }`；`kind ∈ fanout|join`，缺省 `fanout`。拒绝自依赖与成环、拒绝不存在的子任务（`400 bad_dep`），未知 `kind` 为 `400 bad_request`。响应 `{ parent_id, child_id, kind }`。

`POST /v1/task/schedule`（需鉴权）——跑一轮 DAG 调度（准入判定 + 失败传播），**不执行**任务。响应：

```json
{ "status": "ok", "schema_version": 1, "data": {
  "admitted": ["..."], "propagated": ["..."], "waiting": ["..."], "settled": ["..."] } }
```

`GET /v1/task/graph?id=<task_id>`（需鉴权）——响应 `{ task_id, admissible: bool, parents: [...], children: [...] }`。

`GET /v1/task/inbox`（需鉴权）——响应 `data = { items: TaskInboxItem[] }`，只列需人工动作的 durable Run（`waiting_user`）与可安全恢复的 interrupted Run。`TaskInboxItem` 含 `run_id`、`task_id`、可选 `step_id`（均为短 ID）、`title`、`status`、`can_resume`、`required_action`、`resolution_options`。`title` 由固定动作白名单生成，绝不取任务标题、prompt、收件人、参数或模型输出；接口不回原始请求、错误正文、执行结果或 checkpoint 内容。`can_resume=true` 仅用于唯一可定位、无待审批/不确定写操作且当前步骤可安全续跑的 interrupted Run；已确认完成的外部写（幂等结果或人工 `confirmed_applied`）不再是阻断条件。`required_action` 为 `resume` / `approval` / `reconcile` / `review`：已批准但尚未派发的待执行请求归 `approval`，结果不明的步骤归 `reconcile`，只有 `reconcile` 提供 `confirmed_applied` / `confirmed_not_applied` 选项，且必须先对账，不会自动重发。

`TaskView` 字段：`id`、`title`、`state`、`needs_human`、`seq`、`created_at`、`updated_at`、`last_error`、`result`、`project`（v2 加法）、`activity`（v2 加法，仅 `task/list` 的活动态任务回填，见上）。
`state` 取值集合（`apps/cli/src/api/server.rs::contract_skeleton`）：`queued` / `running` / `waiting_approval` / `succeeded` / `failed` / `cancelled` / `timed_out` / `rejected` / `interrupted`。

#### 6.3.3 `approval.*`

`GET /v1/approval/list?id=<task_id>`（需鉴权，**非**原生专用）——列出该任务**待处理**审批；`id=%` 返回全部待处理。响应 `data = ApprovalView[]`（按 `created_at` 倒序，不设返回上限）。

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

- `approved:false` → 审批置 `denied`，任务（若在 `waiting_approval`）转 `rejected`。
- `approved:true` 且该审批 `requires_second_factor == true`（R3）而 `second_factor` 缺失 → `400 second_factor_required`。
- 批准时用**存库的参数哈希**复核（`approve_with_hash`），客户端值不参与判定；参数变化即失效。
- 批准且状态确实为 `approved` 时，后台执行那次被挡住的调用（`execute_pending_approval`），并把结果回灌给模型续跑原任务；过期审批不恢复任务、不执行。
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

`GET /v1/policy/mode`（需鉴权 **+ 原生专用**）——当前审批模式。

```json
{ "status": "ok", "schema_version": 1, "data": { "mode": "ask" } }
```

`POST /v1/policy/mode`（需鉴权 **+ 原生专用**）——切换并持久化；未知值 `400`。

```json
// 请求
{ "schema_version": 1, "mode": "allow_all" }
// 响应：data = { mode: "allow_all" }
```

`allow_all`：默认，R1/R2 自动，R3 仍强确认、越界路径仍拒绝；`ask`：手填才生效，R1 自动，R2/R3 逐次确认。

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
  "device_id": "dev_0198f3c1...", "device_secret": "<一次性凭据>",
  "name": "iPhone 17", "created_at": 1761000000000 } }
```

`POST /v1/device/pair/start`（需原生专用）——CLI 用当前账户会话注册手机设备、生成加密邀请并返回一次性链接：

```json
// 请求（DevicePairStart；RequestMeta，schema_version = 2）
{ "schema_version": 2, "client": "desktop-native",
  "idempotency_key": "device-pair-<uuid>", "name": "iPhone" }
// 响应（DevicePairStarted）
{ "status": "ok", "schema_version": 1, "data": {
  "pairing_url": "pally://pair/<relay-base>/<invite-id>#<key>",
  "expires_at": 1761000300000 } }
```

邀请密钥只在链接 fragment 中；模块不能直连此端点。桌面壳可从应用内配对弹窗收意图后转发（仍带 `x-pally-native`）；一次性链接回传给本地 Canvas 画二维码 / 复制，不写日志、不持久化。

`GET /v1/device/list`（需鉴权 **+ 原生专用**）——响应 `data = DeviceView[]`（按 `created_at` 升序）：

```json
{ "status": "ok", "schema_version": 1, "data": [
  { "id": "dev_0198f3c1...", "name": "iPhone 17",
    "created_at": 1761000000000, "revoked_at": null,
    "last_seen": 1761000300000, "device_pubkey": null } ] }
```

`last_seen` 是设备在线判定依据；`device_pubkey` 是 64 hex 的 Ed25519 公钥（Federation 验签的信任锚）。

`POST /v1/device/revoke`（需鉴权 **+ 原生专用**）——撤销即时生效（该设备所有票据下一次校验即失效）。响应：

```json
// 请求 { "schema_version": 1, "device_id": "dev_0198f3c1..." }
{ "status": "ok", "data": { "revoked": "dev_0198f3c1..." }, "schema_version": 1 }
```

`POST /v1/device/heartbeat`（需鉴权，**非**原生专用；`Synced` 提取器）——请求 `{ "device_id": "..." }`；票据持有者省略 `device_id` 时打自己的，owner 必须指定（否则 `400 missing_device_id`）。响应 `{ device_id, last_seen }`；设备不存在或已撤销 → `404 not_found`。

`POST /v1/device/pubkey`（需鉴权 **+ 原生专用**）——请求 `{ "device_id", "pubkey" }`；`pubkey` 必须是 64 hex（32 字节 Ed25519），否则 `400 bad_pubkey`。响应 `{ device_id, pubkey }`；设备不存在或已撤销 → `404 not_found`。

`POST /v1/auth/ticket`（**唯一无鉴权**）——设备凭据换短期票据。请求体**无** `RequestMeta`：

```json
// 请求（DeviceTicketRequest）
{ "device_id": "dev_0198f3c1...", "device_secret": "<注册时拿到的凭据>" }
// 响应（TicketIssued）
{ "status": "ok", "schema_version": 1, "data": {
  "ticket": "tk1.eyJkIjoiZGV2Xy4uLiIsImUiOjE3NjEwMDA5MDB9.9c3f...",
  "expires_at": 1761000900000,
  "e2e_root": "<32 字节 hex>" } }
```

- `e2e_root = HKDF-SHA256(ikm=实例密钥, salt=device_id, info="pally-e2e-v1")` 的 hex；只在换票响应（TLS 内）及客户端加密的短期邀请 payload 中传输，D1 不存明文、不落日志。客户端与 agent 用它派生帧加密密钥——Relay 只见密文（`PRD.md` §6.2）。
- 失败：`401 invalid_device_credentials`（不区分原因）。

**云端 Relay 配对（`apps/server`，区别于上面的本机 IPC 路由）**：设备注册、列表和撤销要求 Better Auth Bearer 会话；所有者只从会话用户取得，D1 用 `devices.owner_id` 隔离。换票只接受非空 `owner_id` 的设备；迁移留下的旧无主行不自动认领，必须重新注册并配对。

1. 桌面端先向 `POST /v1/device/pairing`（账户会话）提交随机邀请 id、已注册的 agent 设备 id 和客户端 AES-GCM 密文。服务端只存 id 的哈希与密文，邀请 5 分钟过期。
2. iOS 通过 `POST /v1/device/pairing/claim`（仅随机 id，不需账户会话）一次性领取密文；响应为 `Cache-Control: no-store`。链接形如 `pally://pair/<Relay-base 的 base64url>/<邀请 id>#<解密密钥>`，fragment 中的解密密钥不会随 HTTP 请求发送。
3. iOS 解密后把设备密钥与 E2E 根存入 ThisDeviceOnly Keychain。换票得到的 15 分钟 ticket 仅驻留内存。Relay 请求体与 `x-pally-token-enc` 中的 ticket 均用 AES-GCM 加密；后者的 AAD 是 `pally-auth-v1:` + 请求 path，agent 解密后才向本机 CLI 传入 `x-pally-token`。

#### 6.3.7 `model.import.*`

`GET /v1/model/import/scan`（需鉴权 **+ 原生专用**）——扫描本机 pi / OpenCode / Codex 的模型配置。**结果不含密钥**（只有 `has_key`），可安全展示。响应 `data = ModelImportCandidate[]`：

```json
{ "status": "ok", "schema_version": 1, "data": [
  { "id": "codex:openai", "source": "codex", "provider": "openai",
    "api": "openai-compatible", "base_url": "https://api.openai.com/v1",
    "model": "gpt-5", "model_label": "OpenAI（官方档）",
    "context_window": 1000000, "has_key": true } ] }
```

- `id` 形如 `"{source}:{provider_id}"`，`apply` 时用它回查。
- `source` ∈ `pi|opencode|codex`；`api` ∈ `anthropic|openai-compatible`。
- `context_window` = 来源配置里的真实窗口（pi `contextWindow` / OpenCode `limit.context` / Codex `model_context_window`）；来源没给则为 `null`，不猜。`apply` 时随 profile 落库（v28），每次调用据此记账与压缩。

`POST /v1/model/import/apply`（需鉴权 **+ 原生专用**）——应用一条导入：**总是建档**（`model_profiles` 表 upsert 一行 + 密钥写 Keychain 具名条目 `model-api-key:<id>`），`set_default` 缺省 `true` 时再做原有全局切换：从来源**重读密钥**直写主 Key 槽 + 更新 `config.toml` 三行 + 设置运行时覆盖（免重启）。`set_default: false` 只建档不动全局（契约保留；当前 UI 入口已撤——面板只做指派，导入走引导流程第 4 步或 CLI）。响应 `data = ModelImported`：

```json
// 请求（ModelImportApply）
{ "schema_version": 1, "client": "desktop", "id": "codex:openai", "set_default": false }
// 响应
{ "status": "ok", "schema_version": 1, "data": {
  "provider": "openai-compatible", "id": "gpt-5",
  "base_url": "https://api.openai.com/v1" } }
```

#### 6.3.7a `model.profiles`

`GET /v1/model/profiles`（需鉴权，**不强制原生专用**）——全局默认 + 各助理可指派的模型清单，**均不含密钥**：

```json
{ "status": "ok", "schema_version": 1, "data": {
  "default": { "provider": "openai-compatible", "id": "gpt-5", "base_url": "https://api.openai.com/v1" },
  "profiles": [
    { "id": "codex:openai", "provider": "openai-compatible", "model": "gpt-5",
      "base_url": "https://api.openai.com/v1", "label": "OpenAI（官方档）",
      "context_window": 1000000, "created_at": 1761000000000 } ] } }
```

指派关系不在本端点：壳侧 Bot 存 profile id；任务创建时经 `task.create` / `task.run` / `task.chat` 请求体的可选 `model_profile` 字段钉扎到任务行（`tasks.model_profile`，v19），`run_task` / `continue_task`（含排队消息递归续跑）按它解析——profile 不存在或缺 Key 显式失败、**不静默回落默认**。未指派（缺省/`null`）走全局默认，解析路径与历史版本零差异。

#### 6.3.7a-2 `soul`（助理 Soul 底稿，P1.26）

`GET /v1/soul?bot=<id>`（需鉴权）——读一个助理的人格底稿；没有 = `content: null`：

```json
{ "status": "ok", "schema_version": 1, "data": {
  "bot": "b_abc123",
  "content": "说话短、直接；用户赶时间，先给结论再给依据。\n- 回复别堆 emoji，用户提过嫌吵" } }
```

`POST /v1/soul/set`（需鉴权）——请求 `{ "bot": "<id>", "content": "全文覆盖" }`，响应 `{ ok, bot }`；`content` 空串 = 清空（删行，回到无人格底稿）。桌面上 UI 编辑器经宿主桥 `soulGet` / `soulSet` 命令转发到这两个端点。

写入方有两个，口径见 [`DATA_MODEL.md`](DATA_MODEL.md) §3.19：用户全文覆盖走本端点；模型自我追加（自进化）走任务内 `soul_note` 工具（R1 `soul.write`，append-only，任务级实例构造时钉住当前助理，仍过 `GuardedRunner` 全管线）。run 时（首跑与续跑同口径）按任务标题前缀 `bot:<id>:` 归属注入系统提示词「## 你的 Soul」段；没有底稿 = 与全局 `AGENT_RULES` 无差别。

#### 6.3.7b `import.*`（跨 agent skill / MCP 迁移）

`GET /v1/import/scan`（需鉴权 **+ 原生专用**）——只读扫描本机其他 agent 装的 skill 与 MCP 配置，绝不改对方文件。**结果不含密钥值**（MCP 只有 `has_secret`）。响应 `data = ExtImportCandidate[]`：

```json
{ "status": "ok", "schema_version": 2, "data": [
  { "id": "skill:grill-me", "kind": "skill", "name": "grill-me",
    "sources": ["codex", "opencode"], "description": "A relentless interview…",
    "installed": false, "has_secret": false },
  { "id": "mcp:exa", "kind": "mcp", "name": "exa", "sources": ["opencode", "codex"],
    "description": "http", "installed": false, "has_secret": false } ] }
```

- skill 来源目录：`~/.claude/skills`、`~/.codex/skills`、`~/.gemini/skills`、`~/.config/opencode/skills`、`~/.cursor/skills`、`~/.agents/skills`（含 SKILL.md 的子目录算一个；隐藏目录跳过）。
- MCP 来源：`~/.claude.json` / `~/.cursor/mcp.json` / `~/.gemini/settings.json` 的 `mcpServers`、`~/.config/opencode/opencode.json` 的 `mcp`（JSONC）、`~/.codex/config.toml` 的 `[mcp_servers.<name>]`。项目级配置不在范围。
- 同名按名字去重，`sources` 列全部来源、第一个为迁移源；`installed` = Pally 已生效（技能已识别 / MCP 已配置）。

`POST /v1/import/apply`（需鉴权 **+ 原生专用**）——应用一条导入，**只增不覆盖**。skill 把源目录软链进 `<data_dir>/skills/`（源留在原 agent，更新自动跟随；源本身是软链时解析到真实路径）；MCP 从来源**重读**条目（含 env / header 值）直写 `mcp.json`，值不经过界面与日志。响应 `data = ExtImported`：

```json
// 请求（ExtImportApply）
{ "schema_version": 2, "client": "desktop", "id": "skill:grill-me" }
// 响应
{ "status": "ok", "schema_version": 2, "data": {
  "id": "skill:grill-me", "kind": "skill", "name": "grill-me", "action": "linked" } }
```

`action` ∈ `linked`（软链已建）/ `merged`（已写 mcp.json）/ `exists`（同名已在，跳过）。迁移来的技能经 `skills.*` 列表可见（id `dir:<name>`），解除走 `skills.remove`；`~/.agents/skills` 共享目录无需迁移即自动识别。终端同路：`pally import scan|apply <id>`。

#### 6.3.8 `audit.*`

`GET /v1/audit/list?id=<task_id>`（需鉴权，只读）——按 `seq` 升序返回事件，最多 200 条。响应 `data = EventView[]`：

```json
{ "status": "ok", "schema_version": 1, "data": [
  { "event_id": "evt_0198f3c1...", "seq": 1, "created_at": 1761000000000,
    "schema_version": 1, "kind": "task_created", "payload": { } } ] }
```

`kind` 取值（`runtime::task::EventKind::kind_name`）：`task_created`、`state_changed`、`policy_evaluated`、`approval_requested`、`approval_decided`、`tool_started`、`tool_finished`、`dependency_propagated`、`plugin_denied`、`agent_message`、`note`。`payload` 为结构化载荷，**不含密钥与正文**。

`EventView.position` 只由 `sync/events` 填写（`seq` 是任务内的，两者在跨任务流里不是同一个量）；`audit/list` 不返回该字段。

#### 6.3.9 `sync.*`

`GET /v1/sync/events?after=<position>&limit=<n>`（需鉴权；`Synced` 带出客户端身份）——跨任务全局事件流，按 `(created_at, task_id, seq)` 有序。`after` 缺省 = 服务端为该客户端记录的游标；`limit` 缺省 200 且钳到 200。响应：

```json
{ "status": "ok", "schema_version": 1, "data": {
  "after": 12, "next_position": 14,
  "events": [ { "event_id": "evt_...", "seq": 3, "position": 13,
                "created_at": 1761000000000, "schema_version": 1,
                "kind": "state_changed", "payload": { } } ] } }
```

- 客户端按 `event_id` 去重（同毫秒排序不保证跨实现稳定），消费完调 `sync/ack`。
- `after` 缺省即「断线重连不丢」的服务端保障（`NFR-REL-1`）：客户端不需要自己记游标。

`GET /v1/sync/latest`（需鉴权）——响应 `{ "event_id": "<最新一条>", "chat_seq": <对话 feed 最新 seq> }`，无事件时 `event_id` 为 `null`。用于「没变就不重拉」的轻量探测（`events?limit=1` 是升序偏移分页，返回最旧一条）。`chat_seq` 与事件流是两个独立的量（对话消息不写 `task_events`），客户端把两者拼成复合游标比对。

`GET /v1/sync/terminal/stream`（需鉴权）——任务终态的本地 SSE 推流。CLI 在 `Store::transition` 把 `state_changed` 写入 `task_events` 的**同一事务点**广播终态，流里即时发 `event: task.terminal`，`data` 为 `{ "task_id": "...", "state": "succeeded" }`（`state` ∈ `succeeded` / `failed` / `cancelled` / `timed_out` / `rejected`）。只带 id 与状态，不带标题 / 正文 / 密钥；事件本体仍只在 `task_events` 里。广播队列落后时发 `event: task.terminal.resync`（`data: {}`），客户端据此重拉快照对齐。桌面壳持有长连接转给 UI 模块，用于任务完成时即时收掉「处理中」气泡，不等快照轮询。

`POST /v1/sync/ack`（需鉴权）——请求 `{ "schema_version": 1, "position": 14 }`（兼容旧字段名 `seq`）。响应 `{ "client_id": "owner", "position": 14 }`。

- 游标按客户端隔离（owner 一份、每台设备一份），**只前进**：同值重放幂等放行；严格回退 `409 cursor_regressed`；超过事件总数 `409 cursor_ahead`（只可能来自实现 bug 或伪造）。

#### 6.3.10 `usage` / `plugins` / `resources` / `deliverables`

`GET /v1/usage?days=<n>`（需鉴权）——按 provider+model 聚合，`days` 缺省 30 且钳到 `1..=3650`。响应：

```json
{ "status": "ok", "schema_version": 1, "data": { "days": 30, "models": [
  { "provider": "anthropic", "model": "claude", "calls": 12,
    "input": 1000, "output": 500, "cache_read": 0, "cache_write": 0,
    "total": 1500, "cost_usd": 0.015 } ] } }
```

只含数字与模型标识，不含提示词/正文；按 `cost_usd` 降序。

`GET /v1/usage/daily?days=<n>&bot=<id>`（需鉴权）——按**本地自然日**聚合（含今天；`days` 缺省 105 = 15 周，钳到 `1..=3650`；窗口起点对齐本地 0 点）。`bot` 给定时统计标题以 `bot:<id>:` 开头的任务，**加上该助理前台聊天回合的 `chat:<id>` 伪 task id**（正常对话没有后台任务行，只按标题过滤会漏掉聊天）；缺省 = 全部任务。响应：

```json
{ "status": "ok", "schema_version": 1, "data": { "days": 105, "bot": "default", "daily": [
  { "date": "2026-11-10", "calls": 3, "tokens": 1500, "cost_usd": 0.015 } ],
  "context": { "tokens": 12345, "model": "glm-4.6", "window": 200000,
               "updated_at": 1762700000000, "recent": [9100, 10400, 12345] } } }
```

`date` 是本地时区的 `YYYY-MM-DD`，升序；**没有调用的日子不出行**（消费方自行补零）。只含数字，不含提示词/正文、不含模型标识。`context`（v1 加法）= 最近一次调用的上下文占用（`input + cache_read + cache_write`，即该次调用时对话已占用的上下文）、该次模型的真实上下文窗口（`window`，token；v27 起随用量行落库，来源为模型导入时迁来的窗口（pi `contextWindow` / OpenCode `limit.context` / Codex `model_context_window`，v28 落 `model_profiles`），老记录 / 未知 = `null`，消费方回落 128K）与最近 12 次走势（`recent` 旧 → 新，末位 = 当前值）；没有调用记录 = `null`。`context.breakdown`（v4 内加法）= `{ sys, tools, files, chat, mem }`（系统 / 工具 / 文件 / 对话 / 记忆的真实占用估算，单位 token，五项之和严格等于 `context.tokens`；老记录缺字段 = `null`），灵动岛点阵五色分类吃这份。会话页灵动岛的用量与上下文（上下文 / Token / 活跃度三档，上下文档用点阵计量）吃这个端点（宿主桥按需拉取，不进周期快照）。

`GET /v1/browser/status`（需鉴权）——本机是否装了 agent-browser（ADR-0029）：`{ "installed": true, "version": "…" }`（`--version` 探测，3s 超时；未装 `{ "installed": false, "version": null }`）。设置页「浏览器」启用块吃这份。

`GET /v1/desktop/status`（需鉴权）——agent-desktop 观察面（ADR-0029）：`{ "installed": true, "version": "…", "permissions": { "accessibility": true, "screen_recording": false } }`（`--version` + `status --json` 探测；权限键解析不到 = `null` 未知，诚实呈现）。设置页「桌面」启用块吃这份。

`GET /v1/desktop/sessions`（需鉴权）——agent-desktop 观察面的活跃目标，形状与 `/v1/browser/sessions` 完全一致（`name` = 目标 app 名，`frame_path` = `<data_dir>/desktop-frames/` 下最新帧）；未装 / 最近 120s 内没有桌面工具调用 = 空数组。目标来自 MCP 客户层瞬时通报（审计只存哈希，不落参数）。宿主把 browser + desktop 两个来源**合并**进同一个 `browserSessions` 事件（按 `updated_at` 降序），模块与画中画零改动。

`GET /v1/browser/sessions`（需鉴权）——agent-browser 观察面的活跃会话（最近活跃在前；未装 / 没开会话 = 空数组）：

```json
{ "status": "ok", "schema_version": 1, "data": { "sessions": [
  { "name": "pally", "url": "https://example.com",
    "frame_path": "/home/u/.pally/browser-frames/pally-42.jpg",
    "frame_rev": 42, "updated_at": 1762700000000 } ] } }
```

`frame_path` 是 CLI 观察面落盘的最新帧**绝对路径**（每帧新文件名，消费方换名即破缓存；`<data_dir>/browser-frames/` 下每会话只留最新 3 张）。只含路径与元数据，**帧字节不过 API**；帧不进日志与审计正文。浏览器操作本身不走这两个端点——它走 agent-browser 自己的 MCP server（ADR-0012 的 R2 闸门）。消费方：右侧面板「本机」页屏幕卡（经宿主桥 `browserSessions` 事件，元数据 1s 一拍）与宿主画中画浮窗。

会话 / 目标消失后，它在帧目录里的帧会**整批删除**（`util::prune_frames`，`browser::watch` 按现存会话名单、`desktop::watch` 按当前目标）：按「只留最新 3 张」的裁旧只在写新帧时发生，不清理的话每用过一次就永久留下 3 张 JPEG，用得越多磁盘上孤儿越多。工具没装 / 探测失败时（名单拿不准）不删。

`GET /v1/plugins`（需鉴权）——**已下线**（ADR-0014）。响应固定为 `{ "status": "ok", "schema_version": 1, "data": { "plugins": [], "features": [] } }`：端点作为空壳保留，不再承载插件清单或功能开关，也不再接受新增字段。设置页不再展示插件区块。

`GET /v1/resources`（需鉴权）——本机资源只读事实：

```json
{ "status": "ok", "schema_version": 1, "data": {
  "model": { "provider": "anthropic", "model": "claude",
             "base_url": null, "offline": false },
  "plugins": [ /* 同 /plugins 的 PluginInfo */ ],
  "tools": [ { "name": "fs.write", "declared_risk": "R2", "retryable": false } ],
  "storage": { "data_dir": "/home/u/.pally", "db_bytes": 40960, "retention_days": 30,
               "work_dir": "/home/u/Projects" },
  "relay": null } }
```

`db_bytes` 取不到时为 `null`；`relay` 为出站 Relay 基址，无则 `null`；`work_dir` 为 CLI 工作区根目录的**绝对路径**（相对配置按当前目录展开）。此端点**不碰 Keychain**、不含密钥（有没有 Key 走 `secret/status`）。`work_dir` 的用途之一是宿主校验 `previewArtifact` 的路径边界（`ARCHITECTURE.md` §2.1、`PERMISSIONS.md` §8.3）。

`GET /v1/deliverables?limit=<n>`（需鉴权）——最近任务交付的文件（`limit` 缺省 100、钳到 300；扫描最近 80 个任务）：

```json
{ "status": "ok", "schema_version": 1, "data": {
  "files": [ { "path": "/Users/u/work/report.pdf", "name": "report.pdf",
               "dir": "", "bytes": 20480,
               "task_id": "01a1…", "task_title": "bot:…:季度报表",
               "created_at": 1761000000000 } ],
  "dev_servers": [ { "url": "http://127.0.0.1:5173/",
                     "task_id": "01a1…", "task_title": "bot:…:作品集页面",
                     "created_at": 1761000000000 } ] } }
```

**“交付”口径**（`apps/cli/src/deliverables.rs`）：路径来自任务 `result` 文本（Markdown 链接 / 行内代码 / 裸路径），必须能解析到 `work_dir` 内的普通文件、修改时间不早于任务创建时间、且不在数据目录里；同一路径只保留最新任务。生成报表用的脚本、中间 JSON 等过程文件通常不会出现在最终回复里，因此不列。`dev_servers` 与文件同源：只收 `succeeded` 任务最终回复里出现的 URL，且必须满足宿主的回环闸门（`http` + 字面地址 `127.0.0.1` / `[::1]` + 显式端口；拒 `localhost`、`0.0.0.0`、域名与 `https`）；按 URL 去重，`limit` 与文件列表同口径。dev server 由 agent 经 bash 启动、不由 CLI 托管（ADR-0018）。该端点只读、不含正文与密钥。结果带缓存：以「已成功且有结果的任务」集合的指纹（行数 + 最近修改时间）、`limit` 与 5 秒时间片为键——该集合没变就直接回上一份；文件系统那一侧的变化（交付文件被删、改名）最迟 5 秒后反映。

#### 6.3.10.1 `agent.register` / `memory.*`

这些管理端点需鉴权及 `x-pally-native: 1`，只由宿主记忆管家调用。先调用 `POST /v1/agents/register` 登记当前 UI 选择并建立本机服务端上下文：`{ "schema_version": 3, "agent_id": "assistantA", "name": "助理 A" }`。随后 `GET /v1/memory/list?limit=<n>` 不接收 owner 参数；owner 由服务端当前上下文决定。

`POST /v1/memory/create` 收 `{schema_version, agent_id, content, expires_at?}`，用于记忆页「写一条」：owner 同样取服务端当前会话，来源记 `user`、不绑定任务；同内容（未失效且未过期）幂等并回已有 `id`（不改 `created_at`，日记按写下的那天归档），疑似敏感内容 `400`。响应 `{created, id, agent_id}`。

列表响应含当前助理的 `agent_id` 和 `memories` 数组；每项有 `id`、`content`、`created_at`、`updated_at`、`source`、`last_accessed`、`expires_at`、`agent_id`、`source_task_id`、`source_task_title`。结果包括当前助理与 `legacy_shared`，按 `updated_at` 倒序；`limit` 缺省 50、钳到 1–100。失效行不返回，过期行保留供管理；读取列表不刷新 `last_accessed`。

`POST /v1/memory/update` 收 `{schema_version, agent_id, id, content, expires_at?}`，其中 `expires_at` 为 epoch 毫秒，省略 / `null` 表示永不过期，非未来时间会被拒绝。`POST /v1/memory/delete` 收 `{schema_version, agent_id, id}`，响应 `{deleted, id}`。这两个请求体中的 `agent_id` 只为契约兼容，服务端忽略它并使用当前 native 会话 owner；外助理记录不能编辑 / 删除。保存或编辑若命中明显敏感信息会被拒绝并提示。

旧共享行只有在用户明确选择后才通过 `POST /v1/memory/migrate` 收 `{schema_version, agent_id, id}` 迁到当前助理；响应包含 `{migrated, id, agent_id}`。列表 / 编辑不会隐式迁移。管理 API 的编辑、删除与迁移是用户主动操作；模型侧的 `memory_save` / `memory_search` 仍是任务级工具，owner 从服务端绑定的任务助理解析，自动注入只查当前助理与 `legacy_shared`，并标记 `[当前助理]` / `[历史共享]`。

#### 6.3.11 `suggest.*`

`GET /v1/suggest/list?limit=<n>`（需鉴权，**非**原生专用）——只列 `pending` 建议，`limit` 缺省 200 且钳到 200。响应：

```json
{ "status": "ok", "schema_version": 1, "data": {
  "merge_digest": false,
  "suggestions": [ { "id": "sug_...", "source": "reminders", "ext_id": "...",
                     "title": "…", "detail": "…", "risk": "R1",
                     "reason": "…", "status": "pending",
                     "created_at": 1761000000000 } ] } }
```

`merge_digest` 是展示策略开关（同 source 是否合并渲染），判定与渲染形态归 UI。

`POST /v1/suggest/decide`（需鉴权 **+ 原生专用**）——请求 `{ "id": "...", "decision": "accept" | "dismiss" }`；其他取值 `400 bad_decision`。响应 `{ id, status, task? }`：`accept` 只建 `queued` 任务（R2+ 照常停审批闸门），任务创建失败为 `500 task_create`；建议不存在或已决定 → `404 not_found`。**例外**：source 以 `reflection:` 开头的提案（任务后自我复盘产出，见 [`AGENT_RUNTIME.md`](AGENT_RUNTIME.md) §5.5）在 `accept` 时直接应用——`reflection:soul` 追加到提案挂的 bot Soul、`reflection:memory` 落长期记忆——不建任务，`task` 为 null；应用失败为 `500 reflection_apply`。

#### 6.3.11.1 `notifications.*`

`GET /v1/notifications/pending?limit=<n>`（需鉴权 **+ 原生专用**）——桌面待投递通知，`limit` 缺省 20 且钳到 1–200。响应：

```json
{ "status": "ok", "schema_version": 1, "data": {
  "notifications": [ { "id": "ntf_...", "kind": "suggestion", "ref_id": "sug_...",
                       "title": "新建议", "body": "来自 mail",
                       "created_at": 1761000000000 } ],
  "prefs": { "notify_approvals": true, "notify_tasks": true } } }
```

`prefs` 是宿主做快照差分时的开关：`notify_approvals = false` 表示审批 / 提问不弹系统通知，`notify_tasks = false` 表示任务完成 / 失败 / 中断不弹；应用内列表与 Dock 徽标不受影响。判定在 CLI，宿主只执行。

`POST /v1/notifications/ack`（需鉴权 **+ 原生专用**）——请求 `{ "ids": ["ntf_..."] }`；宿主弹完通知后确认，响应 `{ "acked": 1 }`。重复 ack 幂等；`pending` 只返回 `ack_at IS NULL` 的行。免打扰窗口、每小时上限、建议投递时机全部在 `apps/cli/src/proactive.rs` 判定；壳不做业务判断。

`GET /v1/notifications/settings`（需鉴权 **+ 原生专用**）——设置页「通知」分节的真实值，来源是 `config.toml` 的 `[proactive]`（未配置时为默认值）：

```json
{ "status": "ok", "schema_version": 1, "data": {
  "notify_approvals": true, "notify_tasks": true, "merge_digest": false,
  "quiet_hours": { "start": 14, "end": 23 } } }
```

`POST /v1/notifications/settings`（需鉴权 **+ 原生专用**）——请求体的四个字段都可缺省（缺省 = 不改）：`notify_approvals` / `notify_tasks` / `merge_digest` 为布尔；`quiet_hours` 传 `null` 关闭免打扰、传 `{ start, end }`（0–23 的 UTC 整点小时）设置窗口，其他形状 `400 bad_quiet_hours`。响应同 `GET`。写入只改 `[proactive]` 的这四个键，`enabled` / 轮询间隔 / `mail_watch` 与注释原样保留；写盘成功后即时生效（免重启），与 `policy.mode` 同纪律。

#### 6.3.12 `federation.*`

| 端点 | 鉴权 | 请求 | 响应 |
| --- | --- | --- | --- |
| `POST /v1/federation/send` | 原生专用 | `{ peer, envelope }`（`envelope` 是已签名的完整信封 JSON 字符串） | `{ message_id, peer, delivered }`；`delivered=false` 表示仍在待发队列 |
| `POST /v1/federation/deliver` | **不走 token**，验投递证明 | `{ envelope, attestation }` | `{ message_id, sender }` |
| `GET /v1/federation/inbox?limit=<n>` | 鉴权 | — | `ReceivedEnvelope[]`：`{ message_id, sender, received_at, expires_at, fields }`，未读在前、按接收时间倒序；`limit` 缺省 200 且钳到 200 |
| `POST /v1/federation/mark-read` | 原生专用 | `{ message_id }` | `{ message_id, read: true }`；只改展示状态，不删数据 |
| `GET /v1/federation/peers` | 鉴权 | — | `{ peers: [{ device_id, public_key_b64, revoked_at, enc_key_b64 }], rules: [{ id, peer, mode, expires_at, revoked_at }] }`；对端按登记顺序、规则按创建时间倒序 |
| `GET /v1/federation/rules` | 鉴权 + 原生专用 | — | `{ rules: [{ id, peer, fields, mode, expires_at, revoked_at }] }`；只回权限中心需要的规则字段，不返回对端密钥材料 |
| `POST /v1/federation/rule/revoke` | 鉴权 + 原生专用 | `{ schema_version, idempotency_key?, client?, id }` | `{ id, revoked: true }`；更新现存 `federation_rules.revoked_at`，不存在或已撤销 → `404 not_found` |
| `POST /v1/federation/share` | 原生专用 | `{ peers: [...], fields: {...}, ttl?: 600, permit?: "..." }` | `{ results: [{ peer, sent_fields, skipped_fields: [{ field, reason }] }], delivered: [...] }` |

- `send`：校验信封 JSON 可解析、收件人必须等于 `peer`（否则 `400 recipient_mismatch`），随后入待发队列并尝试经 Relay 的 `/c/<peer>/…` 隧道即时投递。**本端点不重判授权**：授权（一次性许可 / 持续规则，逐字段）在出信封之前由 `pally fed send` 与 `federation.share` 完成（默认不分享，`ADR-0005`）；本端点只信任调用方给出的已签名信封（接收方验签并按白名单校验）。
- `deliver`：接收方用**已登记的发送方公钥**验投递证明（对端不认发送方的 IPC token，跨 Bot 也不该共享同一台机器的凭据）。发送方未登记 → `404 not_found`；验签失败 → `401 attestation`；解密 / 白名单 / 时效校验失败 → `400 rejected`。
- `share`：逐接收方逐字段判定授权（`federation::share_to_many` / `federation::authorize_share`）；无授权的字段**不发给该接收方**（记在 `skipped_fields`），全部字段都无授权则不产生信封；壳只转发意图。

#### 6.3.12.1 `diagnostics`

`GET /v1/diagnostics`（需鉴权 **+ 原生专用**）——在用户主动运行时检查本机服务、Relay、设备配对、连接器与 agent-desktop 系统权限。响应 `DiagnosticsView`：

```json
{ "status": "ok", "schema_version": 2, "data": {
  "generated_at": 1761000000000, "checks": [
    { "id": "connector:gmail", "label": "Gmail", "status": "warning",
      "summary": "Gmail 已连接，但邮箱凭据无法读取或 IMAP 不可达",
      "recovery": "检查账号授权、Keychain 凭据和网络后重新连接。",
      "action": "connect_connector", "resource_id": "gmail" }
  ] } }
```

`status` 为 `ok` / `warning` / `not_configured` / `unknown` / `not_applicable`；`action` 只允许既有连接器授权与设备配对入口。CLI 丢弃探测异常的原始文本，仅输出固定分类说明。连接器检查会对已连接项尝试一次有时限的轻量读取；报告不得包含原始错误、凭据、账号详情、邮件 / 日历内容或对话正文。

#### 6.3.13 `connector.*`

| 端点 | 查询 / 请求体 | 响应 |
| --- | --- | --- |
| `GET /v1/connectors` | `probe`（可选，`true` 时对已连接项真读一次） | `{ connectors: [{ id, label, connected, available, error }] }` |
| `POST /v1/connector/connect` | Apple：`{ id: "mail" \| "calendar" \| "reminders" }`；第三方：`{ id: "gmail" \| "outlook", auth: "oauth-browser" \| "oauth" \| "password", email?, password?, imap_host?, imap_port?, device_code? }` | 成功 `{ id, connected: true, pending: false }`；`oauth-browser` 立即回 `{ id, connected: false, pending: true, verification_uri }`（CLI 自己打开浏览器，回调落地后 `GET /v1/connectors` 变 `connected: true`）；设备码第一步 `{ id, connected: false, pending: true, user_code, verification_uri, device_code, interval, expires_in }` |
| `POST /v1/connector/disconnect` | 同上（第三方可省略 `email`，断开该 provider 的全部账号） | `{ id, connected: false }` |
| `GET /v1/connector/mail/list` | `limit`（缺省 5，钳 `1..=30`）、`unread_only`（缺省 `true`） | `{ unread_count, messages: [{ id, sender, subject, date, unread }] }`；来源 = `mail_source()`（Apple Mail 或首个可用第三方邮箱） |
| `GET /v1/connector/reminders/list` | `limit`（缺省 20，钳 `1..=50`） | `{ total_pending, items: [{ id, title, due, priority, list, completed }] }` |
| `GET /v1/connector/calendar/list` | `limit`（缺省 20，钳 `1..=30`） | `{ count, events: [{ id, title, start, end, location, calendar }] }` |

连接器是**授权开关**，不是假布尔值：`connect` 只有真读一次数据成功才写 `<data_dir>/connectors.json`；`disconnect` 立即让列表端点与 Agent 邮件工具失效。

- **系统原生**（`mail` / `calendar` / `reminders`）：macOS AppleScript，`connect` 触发系统权限弹窗；无 GUI 会话时失败并返回 `connector_unavailable`。
- **第三方邮箱**（`gmail` / `outlook`）：
  - `auth: "oauth-browser"`（桌面 / iOS 设置里的「授权」按钮）走授权码 + PKCE（RFC 6749 §4.1 / RFC 7636）+ 回环回调（RFC 8252 §7.3）：API 起 `127.0.0.1` 临时监听并**由 CLI 打开系统浏览器**，用户在 provider 官方页面登录后点一次「允许」即完成，**不需要填邮箱、不需要抄授权码**；登录名从 `id_token` 的 `email` / `preferred_username` 读取。回调落地后真跑一次 IMAP `XOAUTH2` 才落授权，`GET /v1/connectors` 随即变 `connected: true`。
  - `auth: "oauth"`（设备码，保留给旧壳）走 RFC 8628，两步：第一次 POST 返回 `user_code` 与 `device_code`，用户在浏览器批准后再带 `device_code` POST 一次；成功后真跑一次 IMAP `XOAUTH2` 才落授权。
  - `auth: "password"` 走 IMAP `LOGIN`（Gmail 的应用专用密码 / 任意 IMAP 服务器），真登录 + `SELECT INBOX` 成功后才落授权。主机 / 端口可覆盖，缺省 `imap.gmail.com:993` / `outlook.office365.com:993`。
  - 令牌 / 密码只进 OS Keychain（`connector-<id>-<email>`），不进配置文件、不进日志；`connectors.json` 只存邮箱地址与授权方式。
  - OAuth 客户端在 `config.toml` 的 `[connectors.oauth.<provider>]` 配 `client_id`（公开值，不保密）；官方端点由 CLI 内置补齐，未配就返回 `connector_oauth_not_configured`。
  - 邮件读取 / 发送走 IMAP / SMTP（TLS：rustls + 系统证书）；`mail_read` 的 ID 形如 `imap-<uid>`。
  - 日历 / 提醒目前只有 macOS 原生数据源；Google / Microsoft 日历未列入可连接名单。

#### 6.3.14 `project.*`

项目（个人工作区，ADR-0034）。**不强制原生专用**（读写的是本机本库的工作区事实，不含密钥与他人数据）。

| 端点 | 查询 / 请求体 | 响应 |
| --- | --- | --- |
| `GET /v1/project/list` | `all`（可选，`true` 时含已归档） | `{ projects: ProjectView[] }`，按创建时间升序 |
| `GET /v1/project/show` | `id`（id / 名字 / 唯一片段；省略 = 工作目录所属项目） | `{ project: ProjectView, docs: ProjectDocView[] }`，`docs` **带正文**（UI 编辑用） |
| `GET /v1/project/board` | `id`（同上）、`limit`（缺省 50，钳 200） | `{ project: ProjectView, tasks: TaskView[] }`，按创建时间倒序；`TaskView` 为 brief（`result` 截断 160 字） |
| `POST /v1/project/create` | `{ name, root_dir? }`（`root_dir` 缺省 = 服务进程的工作目录） | `ProjectView`；重名 / 空名 → `400 invalid_request` |
| `POST /v1/project/doc/save` | `{ project?, title, body }` | `ProjectDocView`（不带正文）；同标题**覆盖**；正文超 8 000 字 → `400 invalid_request` |
| `POST /v1/project/doc/remove` | `{ project?, title }` | `{ removed, title }`（没有该标题 → `removed: false`，不算错误） |
| `POST /v1/project/archive` | `{ project }` | `ProjectView`（`archived: true`）；软删，任务与文档保留 |
| `POST /v1/project/assign` | `{ task_id, project? }`（`project` 空串 = 移出项目） | `TaskView`（含新的 `project`） |

`ProjectView` = `{ id, name, root_dir, created_at, updated_at, archived, task_count, doc_count }`；
`ProjectDocView` = `{ title, chars, updated_at, body? }`（正文只在 `show` 里出现）。

- 归属解析**确定性**：显式 `project`（写错 → `404 not_found`）→ 工作目录归属（`root_dir` 前缀匹配，最具体者胜出）→ 不属于任何项目。两侧都做同一种路径规范化（符号链接与 `/var` → `/private/var` 都吃掉），避免同一目录被判成两个项目。
- 解析不到「必需的项目」（`show` / `board` / `doc/save` / `doc/remove` 未显式给且工作目录不属于任何项目）→ `404 not_found` 并说明当前工作目录。
- 上下文注入不进前台 Chat Agent（`chat.*`）：它带 Soul 与后台状态摘要；项目上下文进的是**执行任务**的提示词。

#### 6.3.15 `craft.*`

Craft（ADR-0037）：模型现写的网页小应用。**清单是只读事实，产物是「要交给宿主打开的页面」**，因此两条端点的权限口径不同。

| 端点 | 查询 / 请求体 | 响应 |
| --- | --- | --- |
| `GET /v1/craft` | — | `{ root, apps: CraftApp[] }`；`root` = `<work_dir>/craft`。需鉴权，**不强制原生专用** |
| `GET /v1/craft/bundle` | `id`（app-id，`[a-z0-9._-]`，≤64） | `{ id, app_id, asset_root, code }`。**原生专用**（`x-pally-native: 1`）：返回的是要交给宿主 WebView 的页面产物文本 |

`CraftApp` = `{ id, dir, entry: string | null, built: CraftBuilt | null }`（`entry` 为 `null` = 目录里没有入口页面）；
`CraftBuilt` = `{ schema_version, id, title, entry, bundle, build, bytes, built_at, natives, url_schemes, assets, capabilities }`
（产物元数据的原样，**不含正文与密钥**）。

- 打开与能力边界都在宿主：页面零凭据、零回环、零远程资源，只经 `PallyCraft`（§9.3）开外链 / 预览产物 / 退回会话。
  端点只给事实与产物，不做任何放行判定。
- `bundle` 的失败码：`bad_request`（id 不合法）；产物还没生成 → `404 not_found`
  （宿主 UI 只记日志、界面停在原处，与 `previewArtifact` 同处置）。
- **代码现状**：仍是改造前的 TSX 形态——该端点回单文件 ES module、元数据落在 `build/meta.json`。按 ADR-0037
  改成网页产物时，响应与元数据形状随之调整；改之前先在本节留痕。

#### 6.3.16 `collaboration.*`

协作数据只属于本机配置的本地 owner；owner 身份由 CLI 服务端固定解析，不接受客户端传入。TSX 页面只经桌面/iOS 的 typed host bridge 调用，不直连 loopback HTTP 或任意 URL。

| 端点 | 查询 / 请求体 | 响应 |
| --- | --- | --- |
| `GET /v1/collaboration/assistants` | — | 当前可用于分派的助理摘要 |
| `GET /v1/collaboration/groups` | — | `{ groups, assistants, currentUserId }` |
| `POST /v1/collaboration/groups` | `{ schema_version: 3, title, memberIds, idempotencyKey }` | 新群组摘要 |
| `GET /v1/collaboration/groups/{group_id}` | — | 群组、成员、消息和 assignment 摘要 |
| `GET /v1/collaboration/groups/{group_id}/messages` / `POST .../messages` | 发送体含 `body, attachmentIds, idempotencyKey` | 消息列表 / `{ messageId, sequence }` |
| `GET /v1/collaboration/groups/{group_id}/tasks` | — | 该组的 assignment 摘要 |
| `POST /v1/collaboration/context/preview` | `{ schema_version: 3, groupId, recipientAgentId, messageIds, attachmentIds, requestedActions? }` | `CollaborationContextPreview`（仅供用户查看；不创建可访问 bundle） |
| `POST /v1/collaboration/assignments` | `{ schema_version: 3, groupId, title, recipientAgentId, previewId, idempotencyKey }` | `{ assignmentId, contextBundleId, status: "pending", bundleExpiresAt, runId: null }` |
| `POST /v1/collaboration/assignments/{id}/accept` | `{ schema_version: 3, idempotencyKey }` | `{ assignmentId, taskId, runId, runStatus, status }`；accept 成功前会持久化 Task、queued Run 及 assignment 来源关联 |
| `POST /v1/collaboration/assignments/{id}/decline` / `/cancel` / `/delegate` | 写请求带 `schema_version: 3`、`idempotencyKey`；cancel 还带 `groupId` | assignment/task 状态摘要；cancel 回传 `assignmentId` 与可用的 `runId` / `runStatus` |
| `GET /v1/collaboration/events` | `after`（单调递增 sequence）、`group_id?`、`limit?`（1–200） | 事件批次；掉线后用游标补拉 |

- `context.preview` 只存确认摘要和每个消息正文/附件 BLOB 的服务端 SHA-256 指纹。preview 绑定 owner、group、recipient、requested/effective actions 与具体 item；不会在 preview 阶段建立 `collab_context_bundles` 或向助理开放内容。创建 assignment 时在同一 SQLite transaction 内重新检查 owner/成员授权、动作范围、消息/附件指纹及附件与消息关联，全部通过后才创建 active bundle、assignment 并消费 preview。
- preview 过期、已消费/撤销、内容指纹变化、recipient 权限被收窄或有效 action 集合变化，均返回 `409`、`error.code = "preview_stale"`、`retryable = false`；不创建 assignment/bundle。页面必须重新调用 `context.preview` 并生成新的 `idempotencyKey`，不能重提旧 `previewId`。权限仍有效但请求字段错误则是普通 `400`/`409`，不自动扩大 scope。
- **只有明确的传输失败**（宿主没有收到权威 API 响应）在 `collaborationResult` 中表示为 `code = "network_failure"`、`retryable = true`。此时写操作可以由用户沿用完全相同的请求与幂等键重试；不得换 key 造成第二次写入，也不得把此规则用于 `preview_stale`。任何 API error envelope 的 `retryable` 仍为 `false`。同一 create key + 同一 request hash 会返回已持久化结果，key 被用于不同请求时返回 conflict。
- `assignments.create` 的相同 key 安全重放用于响应丢失后的对账：成功结果会返回同一 assignment；它不代表 stale preview 可以刷新或重复消费。更新上下文/recipient/action 后必须建立新 preview 和新 key。
- `assignments.accept` 为每个 `assignmentId` 在 Runtime Store 中建立唯一 Run 来源键；只有 `assignment.run_id` 关联持久化成功后才返回成功。运行器异步启动前 `runStatus` 为 `queued`，Runtime 真正启动后转为 `running`；相同 accept 幂等键重放会复用同一 `taskId` / `runId`。若关联写入失败，客户端应以相同请求和幂等键重试，服务端会按 `assignmentId` 找回既有 Run，不另建重复执行。
- 群组协作或角色并不授权外部副作用；有效 context bundle 只开放经过用户确认的 item/action，并有最长有效期。assignment 取消保留历史，未启动的 assignment 可以终结并撤销 bundle；已启动的任务返回 `cancel_requested`，必须等 runner 停止确认后才终结。

## 7. 错误码表

以 `apps/cli/src/api/server.rs` 的实现为准。API error envelope 的 `retryable` 均为 `false`；仅无权威响应的宿主传输失败会在 bridge 层单独给出 `network_failure/retryable=true`（见 §9.1）。

| `code` | HTTP | 触发点 | `message` |
| --- | --- | --- | --- |
| `unauthorized` | 401 | `Authed` / `Synced` / `NativeOnly` 鉴权失败（除换票端点与 `federation/deliver` 外的所有端点） | `缺少或错误的 x-pally-token` |
| `native_only` | 403 | `NativeOnly` 缺 `x-pally-native: 1` | `此接口只允许宿主原生界面调用（approval.*/secret.* 不对模块开放）` |
| `account_not_configured` | 400 | `POST /v1/account/login/start` 未配置账户服务（pally 进程环境 / `<data_dir>/.env` / `[account] base_url`；`apps/server/.env` 只给 wrangler dev 用） | `未配置账户服务：在 pally 进程环境设 PALLY_ACCOUNT_URL，或在 <data_dir>/.env 写 PALLY_ACCOUNT_URL=…，或在 <config.toml> 写 [account] base_url = "https://…"` |
| `account_unreachable` | 502 | `POST /v1/account/login/start` 绑定本机回环端口失败（浏览器授权失败会由回环回调返回 HTML 错误） | 透出原因 |
| `invalid_device_credentials` | 401 | `POST /v1/auth/ticket` 凭据无效（不区分不存在 / 凭据错 / 已撤销） | `设备凭据无效` |
| `second_factor_required` | 400 | `approval.decide` 批准 R3 但缺 `second_factor` | `R3 动作需要二次认证` |
| `not_found` | 404 | 目标不存在：`task.show`（`任务不存在`）、`approval.decide`（`审批请求不存在`）、`suggest.decide`（`建议不存在或已决定`）、`federation.deliver`（`发送方未登记或已撤销`）、`federation.mark-read`（`收件箱条目不存在`）、`device.heartbeat` / `device.pubkey`（`设备不存在或已撤销`） | 见括号 |
| `bad_request` | 400 | `task.dep` 未知 `kind`（`未知的依赖类型（可用：fanout / join）`）；`federation.share` 缺 `peers`/`fields`（`需要 peers 与 fields`）；`federation.mark-read` 缺 `message_id`（`缺少 message_id`） | 见括号 |
| `missing_device_id` | 400 | `device.heartbeat` 的 owner 未给 `device_id` | `owner 心跳需指定 device_id` |
| `bad_dep` | 400 | `task.dep` 建边失败（自依赖、成环、子任务不存在） | 存储层错误文本 |
| `bad_decision` | 400 | `suggest.decide` 的 `decision` 不是 `accept`/`dismiss` | `decision 只接受 accept/dismiss` |
| `task_create` | 500 | `suggest.decide` 接受建议后建任务失败 | 运行时错误文本 |
| `bad_envelope` | 400 | `federation.send` / `federation.deliver` 的 `envelope` 不是合法信封 JSON | 解析错误文本 |
| `recipient_mismatch` | 400 | `federation.send` 信封收件人与 `peer` 不一致 | `信封收件人与目标对端不一致` |
| `bad_attestation` | 400 | `federation.deliver` 的 `attestation` 解析失败 | 解析错误文本 |
| `attestation` | 401 | `federation.deliver` 投递证明验签失败 | 验签错误文本 |
| `rejected` | 400 | `federation.deliver` 解密 / 白名单 / 时效校验失败 | 校验错误文本 |
| `bad_fields` | 400 | `federation.share` 字段白名单校验失败 | 校验错误文本 |
| `bad_pubkey` | 400 | `device.pubkey` 的 `pubkey` 不是 64 hex（32 字节 Ed25519） | `pubkey 必须是 64 hex（32 字节 Ed25519 公钥）` |
| `cursor_regressed` | 409 | `sync/ack` 的位置**小于**已 ack 值（迟到重放） | `同步游标回退：已 ack 到 N，拒绝 M` |
| `cursor_ahead` | 409 | `sync/ack` 的位置**超过事件总数**（实现 bug / 伪造） | `同步游标越界：确认到 N，但事件总数只有 M` |
| `preview_stale` | 409 | `collaboration.assignments.create` 的 preview 过期/已消费/撤销、内容指纹变化、recipient 权限或 action scope 收窄 | `预览已变化或失效，请重新预览`；`retryable=false`，必须用新 `previewId` 与新幂等键 |
| `connector_not_connected` | 403 | `connector/*/list` 在没有任何可用来源时 | `{label} 未连接：先在桌面「设置 → 连接器」完成真实授权` |
| `connector_unavailable` | 400 | `connector/connect` 的真读失败（系统权限 / IMAP 登录 / 超时） | 系统错误文本 |
| `unsupported_connector` | 400 | id 不在 `mail` / `calendar` / `reminders` / `gmail` / `outlook` | `不支持的连接器：{id}` |
| `connector_oauth_not_configured` | 400 | 第三方 provider 缺 OAuth `client_id` | `未配置 OAuth 客户端：…` |
| `connector_oauth_failed` / `connector_oauth_denied` | 400 | 授权页打开失败 / 回调超时 / `state` 不匹配 / 用户拒绝 | 服务错误文本 |
| `connector_email_required` / `connector_password_required` / `connector_auth_required` | 400 | 第三方连接缺字段 | 见消息 |
| `connector_timeout` | 502 | 读邮箱超时 | `读取邮箱超时` |
| `internal` | 500 | 未归类的运行时错误（`?` 传播的 `Error`，文本为源错误）；**以及 handler panic**——最外层 `catch_panic`（`api/server.rs`）落一条 `error` 日志后回这个信封，不再让客户端只见连接被掐断 | 源错误文本 / `内部错误` |

> 框架级错误（axum 的缺 JSON body、非法 JSON、方法/路径不匹配）**不经过**上述信封，返回 axum 默认响应（缺必填字段为 `422`，响应体是纯文本）。客户端应把「非 `application/json` 或非 `status` 字段」视为传输层错误单独处理。

---

## 8. 契约版本规则

- `CONTRACT_VERSION = 4`（`apps/cli/src/api/mod.rs`；`apps/cli/src/lib.rs` 再导出同名常量）。
- **v2 变更**：移除了 `GET /v1/weather` 与宿主桥 `weather` / `weatherResult`（天气改由模型经搜索产出的结构化 `weather` 围栏渲染，见 `AGENT_RUNTIME.md`）；同版新增 `mcp.*` / `skills.*` 配置端点与 `settingsApi` / `settingsResult` 桥通道（加法）。详见 `adr/ADR-0022-weather-endpoint-removal.md`。
- **v3 变更**：新增 durable Run/Step 与 privacy-minimized `task.inbox`，以及 `collaboration.*` routes/typed host bridge。协作 stale preview 使用独立 `preview_stale` 错误码；传输失败只在 bridge 层标为 `network_failure`，不会伪装成可重试 API error。
- **v4 变更（不兼容）**：删除语音识别一族端点（`/v1/asr/status`、`/config`、`/key/set`、`/key/clear`、`/session`、`/session/append`、`/session/finish`、`/session/cancel`、`/transcribe`）——语音改由平台原生能力承担（ADR-0024），产品不再把音频上行给第三方识别服务。协作族请求体自带的 `schema_version: 3` 是**协作负载版本**，与契约版本无关，未随本次升版。
- **只增不改**：加法变更（新端点、新可选字段）在同版本内追加；**只有不兼容变更才升主版本**（`ARCHITECTURE.md` §2.4）。
- 版本校验是**等值**判定：`assert_compatible(peer)` 在 `peer != CONTRACT_VERSION` 时直接报错（`契约版本不匹配：客户端 {peer}，运行时 {CONTRACT_VERSION}`）——不是「>=」或最小兼容。
- 发现文件 `ipc.json` 携带 `contract_version`，客户端应在连接时对表（见 §2.2）。
- 每个请求带 `schema_version`，每个响应回 `schema_version`；事件另有自己的 `schema_version`（`EventView.schema_version`）。
- **类型的唯一真源在 `apps/cli/src/api/`**；`shared/ui` 的 TS 类型由此导出，**不手写**（`ARCHITECTURE.md` §1.1 / §4）。`pally contract` 打印的骨架（`contract_skeleton()`）是给 TSX 侧的参照，非真源。
- 任意契约变更的流程：升版本（或加法追加）→ 同步两端类型 → 更新契约快照（当前为 `apps/cli/tests/fixtures/contract-v4.ts`；旧 `contract-v3.ts` / `contract-v2.ts` 保留作兼容记录，由 `contract_snapshot` 测试逐字锁定；更新命令 `PALLY_UPDATE_CONTRACT=1 cargo test --test contract_snapshot`）→ 回改本文与引用它的文档。

---

## 9. 宿主桥（PallyBridge v2）

模块与 CLI 之间的**唯一通道**（`ARCHITECTURE.md` §2.4.1）：TSX 模块**不直接**连 CLI 的 IPC（宿主 `grantCapabilities` 不含 loopback 网络）；数据由宿主原生代码取来，经 NSH 原生组件桥递进模块。

```mermaid
flowchart LR
    CLI["pally CLI（loopback /v1/*）"] <--> HOST["宿主原生代码（轮询 + 代发请求）"]
    HOST -->|emit event, JSON 字符串| MOD["TSX 模块（shared/ui）"]
    MOD -->|ref.command name, args| HOST
```

### 9.1 事件（宿主 → 模块）

组件：`PallyBridge`（`nativeComponent`，`shared/ui/src/bridge.tsx`），声明事件 `snapshot` / `snapshotDelta` / `heartbeat` / `modelImports` / `modelProfiles` / `usageDaily` / `soulResult` / `browserSessions` / `browserPipClosed` / `modelImportDone` / `taskDetail` / `connectorResult` / `accountResult` / `sessionCleared` / `approvalDecision` / `fedShareResult` / `settingsResult` / `billingResult` / `teachResult` / `voiceResult` / `chatMessages` / `collaborationResult` / `collaborationEvent`，载荷均为 **JSON 字符串**（模块侧 `JSON.parse`，坏帧丢弃）。

| 事件 | 载荷 | 说明 |
| --- | --- | --- |
| `snapshot` | `{ tasks, task_inbox, approvals, asks, suggestions, notifications, notification_prefs, federation_inbox, federation_peers, mail, reminders, calendar, resources, deliverables, account, connectors, chat }` | **全量快照（首帧与显式 resync；桌面同形，iOS 暂无 `chat` 段）**：`tasks` 走 `task/list`（桌面加 `?brief=1`，iOS 取全量），`approvals` 走 `approval/list?id=%`，`notifications` 走 `notifications/pending`（原生专用），`connectors` 走 `GET /v1/connectors`，`account` 走 `account/session`，`deliverables` 走 `deliverables?limit=`，`chat` 走 `chat/messages?limit=50`（对话 feed，assistant 行；ADR-0033/0045）；前两段失败即整份失败，其余为可选段（失败退化为 `null`）。iOS 的 `notifications` 段同时驱动本地通知投递与 ack。 |
| `snapshotDelta` | 只含变化字段的 `snapshot` 子集 | 桌面壳在首帧全量之后按段哈希比对，只下发真正变化的段（各段只序列化一次：同一份字节既算哈希也拼载荷）；模块合并到本地缓存后按全量快照同一套 diff 更新信号。iOS 仍只发全量 `snapshot`。 |
| `chatMessages` | `{ messages: ChatFeedRow[], userSeq? }` | `chatSend` 的即时回复（ADR-0033/0045）：`chat/send` 响应里的 `reply` 数组原样转发，`userSeq` 为本轮 user 行 seq（v4 加法，壳回填编辑锚点）；与快照 `chat` 段同源，模块按持久化游标 `seq` 去重 |
| `collaborationResult` | `{ requestId, method, ok, data?, code?, retryable?, error? }` | typed collaboration host command 的关联响应。服务端 API 错误保留其 `code/retryable`；无权威响应的传输故障用 `network_failure/retryable=true`。`preview_stale` 为 `409/retryable=false`，需刷新预览和幂等键；网络失败写重试只能复用原 key |
| `collaborationEvent` | `{ sequence, group_id, type, payload, created_at }` | 宿主按单调游标轮询 `GET /v1/collaboration/events`，重连后从已处理游标补拉；收到序号缺口时模块自动补拉，事件按 sequence 去重 |
| `heartbeat` | 毫秒时间戳字符串 | 轮询探测成功但没有新快照（空闲）时由宿主发出；模块只更新「最近在线时刻」，让 8s 存活判定区分空闲与掉线 |
| `modelImports` | `ModelImportCandidate[]` | 模型候选（**不含密钥**，只有 `has_key`） |
| `modelImportDone` | `{ "ok": boolean, "id": string, "provider"?: string, "model"?: string, "error"?: string }` | 一次导入的结果（桌面壳当前只回 `ok` / `id` / `error`） |
| `taskDetail` | `{ "ok": boolean, "detail": { task: TaskView, events: EventView[] } \| null, "error"?: string }` | `task/show` 全量 + `audit/list` 事件 |
| `connectorResult` | `{ "ok": boolean, "id": string, "action": "connect" \| "disconnect", "error"?: string }` | 连接 / 断开命令的异步结果；失败时 UI 显示真实系统错误 |
| `sessionCleared` | `{ "ok": boolean, "id": string, "cleared"?: boolean, "error"?: string }` | `clearSession` 的异步结果；失败时任务详情页显示真实错误 |
| `approvalDecision` | `{ "ok": boolean, "id": string, "approved": boolean, "error"?: string }` | `decideApproval` 的异步结果：`POST /v1/approval/decide` 是否被 CLI 接受；失败时应用内审批弹窗留在原地并显示真实原因（ADR-0035） |
| `settingsResult` | `{ "ok": boolean, "requestId": string, "data"?: unknown, "error"?: string }` | 对 `settingsApi` 命令的异步结果：`data` 随 op 不同（list → 数组、test → `{tools}`、写操作 → 列表或 `{ok}`），`requestId` 原样回传；失败时 `error` 是真实原因 |
| `billingResult` | `{ "ok": boolean, "error"?: string }` | `billingCheckout` 的异步结果：宿主拿到收银台地址并成功打开外链才 `ok`；通道未配置 / 白名单拒绝都把真实原因放进 `error` |
| `teachResult` | `{ "ok": boolean, "draft"?: string, "steps"?: number, "error"?: string }` | `teachStop` 的异步结果：`draft` 是技能草稿正文，`steps` 是录到的工具调用步数；录制窗口内没有可归纳的步骤时 `steps = 0` 且 `draft` 为空串 |

- `LiveTask`：`id`、`title`、`state`、`needs_human`、`updated_at`（可含 `created_at` / `last_error` / `result`），对应 `task.list` 行的子集。
- `LiveApproval`：`id`、`task_id`、`action`、`resource`、`risk`、`requires_second_factor`、`expires_at`，对应 `approval.list` 行的子集。
- `ModelImportCandidate` 字段同 §6.3.7。
- 收到至少一次 `snapshot` 后，模块置 `bridgeOnline = true`；之后 `heartbeat` 也会推进 `lastSnapshotAt`（不是数据快照）。空数组表示「CLI 没跑或没任务」。
- 轮询节奏：桌面壳 **1s** 一次，先打 `GET /v1/sync/latest` 做探测，复合游标 `event_id|chat_seq` 未变就不重拉十六段并发 `heartbeat`（CLI 缺席时退避到 10s 封顶）；iOS 壳 `Timer` 2s，同样先探测 `sync/latest`，事件表为空时只拉一次全量，空闲时发 `heartbeat`。
- 桌面壳在建议决定后还会 `emit("suggestDecided", {ok, id, error})`；模块当前未在事件声明里列出该事件。

### 9.2 命令（模块 → 宿主）

调用形式：`ref.command(name, args?)`（未连宿主时 no-op，无宿主环境里全部安全空转）。宿主按命令名代发对应 IPC 请求（桌面与 iOS 实现同一组命令）：

| 命令 | 参数 | 宿主动作 |
| --- | --- | --- |
| `chatSend` | `{ prompt, botId?, modelProfile?, editSeq? }` | `POST /v1/chat/send`（读超时 20s，覆盖服务端 8s 的回复等待 + 归类 / 建任务开销）；响应里的 `reply` 与 `user_seq` 经 `chatMessages` 事件立即回模块（ADR-0033/0045，桌面主路径） |
| `createTask` | `{ prompt, botId?, mode? }` | `POST /v1/task/chat`（`botId` 存在时标题前缀 `bot:<id>:`，`mode = steer` 时插 `[steer]`）。CLI 判定并入已有任务还是新建；新任务摘要命名在 CLI 首轮成功后完成 |
| `decideApproval` | `{ id, approved, secondFactor? }` | 宿主转发 `POST /v1/approval/decide`（`approved` / `secondFactor` 由应用内 Kit 审批弹窗采集，ADR-0035）；结果经 `approvalDecision` 回模块。风险、放行与哈希复核仍在 CLI |
| `modelImportScan` | 无 | `GET /v1/model/import/scan`，结果经 `modelImports` 回模块 |
| `modelImportApply` | `{ id }` | `POST /v1/model/import/apply`，结果经 `modelImportDone` 回模块 |
| `cancelTask` | `{ taskId }` | `POST /v1/task/cancel` |
| `clearSession` | `{ taskId }` | `POST /v1/task/session/clear`（仅终态任务），结果经 `sessionCleared` 回模块 |
| `steerTask` | `{ taskId }` | `POST /v1/task/steer` |
| `taskDetail` | `{ taskId }` | `GET /v1/task/show?id=` + `GET /v1/audit/list?id=`，经 `taskDetail` 回模块 |
| `suggestDecide` | `{ id, decision }` | `POST /v1/suggest/decide`（原生专用头） |
| `fedMarkRead` | `{ id }` | `POST /v1/federation/mark-read`（原生专用头） |
| `fedShare` | `{ peers, fields, ttl? }` | `POST /v1/federation/share`（原生专用头），结果（实际发出 / 被跳过字段）经 `fedShareResult` 回模块 |
| `settingsApi` | `{ requestId, op, body? }` | 设置页 MCP / 技能配置：`op` 为 `mcp.list` / `mcp.save` / `mcp.remove` / `mcp.test` / `skills.list` / `skills.save` / `skills.remove` / `skills.toggle` 之一，宿主映射到 §5 对应端点（`GET` 或 `POST`，带原生头）；结果经 `settingsResult` 回模块。未知 op 直接回 `ok:false` |
| `collaboration.*` | typed methods 和允许的字段见 `shared/ui/src/bridge.tsx`；写操作带 `idempotencyKey` | 桌面/iOS host 仅通过固定 method allowlist 映射到 §6.3.16 路由并代发；不接收任意 URL 或客户端 owner。结果以 `requestId` 经 `collaborationResult` 返回，事件由 cursor poll 经 `collaborationEvent` 投递 |
| `previewArtifact` | `{ path }` 或 `{ url }`（互斥） | **宿主原生**打开产物预览。文件模式：校验绝对路径 canonicalize 后落在 `GET /v1/resources` 的 `data.storage.work_dir` 内、普通文件、扩展名 `.html`/`.htm`、≤ 20 MiB，然后原生 WKWebView（macOS 独立窗口 / iOS 模态）载入，只授予该文件所在目录读权限并拒绝一切非 `file:` 导航。URL 模式（本地 dev server，ADR-0018）：只收 `http` + 字面回环地址（`127.0.0.1` / `[::1]`）+ 显式端口（1–65535）、无 userinfo，载入只放行与目标 origin 完全一致的导航。失败只记宿主日志，**无回执**；模块不校验、不读文件 |
| `openExternal` | `{ url }` | 宿主白名单外链：`apps/desktop/src/external.rs` 校验 scheme（`https` / `message` / `music` / `ical` / `x-apple-reminderkit` / `notes` / `photos-redirect`）、长度、无 userinfo，再 `NSWorkspace.openURL`；iOS 用同款 scheme 白名单 + `UIApplication.open`（`PallyBridgeComponent.swift`）。拒绝 `file:` / `javascript:` / `data:` / `http:`。失败只记宿主日志 |
| `billingCheckout` | `{ plan?: "plus" \| "pro" \| "ultra" }` | `GET /v1/billing/checkout` 取 Dodo 托管收银台的 https 地址，再走宿主 `openExternal` 白名单打开；结果经 `billingResult` 回模块。引导页选付费档点「前往购买」时自动发一次并停在套餐页，设置 → 套餐也有入口（不带 plan） |
| `teachStart` / `teachStop` | 无 | `POST /v1/teach/start` / `stop`：屏幕卡「教它一个任务」的开始 / 结束意图；`stop` 的技能草稿经 `teachResult` 回模块，用户确认后由模块发 `settingsApi` 的 `skills.save` 落盘 |

**硬约束**（`ARCHITECTURE.md` §2.4.1）：`secret.*` / `model.import.apply` 的**密钥**只在宿主原生路径与 CLI 之间流动；`approval.*` 的决定由应用内 Kit 审批弹窗采集（ADR-0035），桥只转发**数据与意图**，风险分级 / 放行 / 哈希复核 / 状态转移全在 CLI。`createTask` / `decideApproval` 的命令参数形状由宿主壳约定，桥只透传（`shared/ui` 不解释业务）。

### 9.3 Craft 应用的受限桥（`PallyCraft`）

模型现写的网页（ADR-0037）**不接** `PallyBridge`：页面没有任何 CLI 数据通道——不轮询、不投递快照、不接受任何命令。它只有一条受限通道 `PallyCraft`（宿主注入的受限桥）：

| 命令 | 参数 | 宿主动作 |
| --- | --- | --- |
| `openExternal` | `{ url }` | 与 §9.2 的同名命令同一条宿主白名单（`external.rs`） |
| `previewArtifact` | `{ path }` 或 `{ url }`（互斥） | 与 §9.2 同名命令同一套校验与开窗（`preview.rs`） |
| `craftExit` | 无 | 退回主界面（宿主重新加载主产物） |

**没有事件**：v1 的 craft 页面不取 CLI 数据，命令都是「发出去就完」的宿主动作；失败只记宿主日志。
要给 craft 页面数据，先按 ADR-0037 的「与业务 UI 的关系」定下受限读端点，再在契约 `v1` 里加法追加。

---

## 10. 当前未实现项

| 项 | 现状 | 说明 |
| --- | --- | --- |
| `conversation.*` | 无端点 | 会话正文默认本地（`ARCHITECTURE.md` §3.5），数据模型见 `PRD.md` §7.1 |
| `grant.*` | **不新增**方法族 | 授权能力由 `federation.rule` / `federation.permit` 与审批承担，不另开方法族（`PERMISSIONS.md` G-6） |
| MCP `sampling` | 不做 | server→client 反向调用会让外部 server 借本客户端发起模型调用；stdio 双向通道明确回 `-32601`，HTTP 单向传输无此通道（ADR-0012） |
| 独立 Connector Host | 无独立目录 | `connector.*` 的授权闸门、OAuth / IMAP 读取与列表端点都在 `apps/cli/src/connectors/` + `api/`（见 §6.3.13） |
| 语音识别 | 无端点（v4 起） | 由平台原生能力承担（ADR-0024）：CLI 侧没有识别管线、音频不出本机；两端壳的系统识别改造见 `AGENT_RUNTIME.md` §6.6 |
| 项目（`project.*`）的壳侧接线 | 端点已就位，UI 未接 | 桌面 / iOS 目前只看任务列表；项目列表 / 共享上下文编辑 / 看板按 §6.3.14 接即可（不是原生专用接口，也不需要 `x-pally-native`）。终端侧已可用：`pally project …`（ADR-0034） |
