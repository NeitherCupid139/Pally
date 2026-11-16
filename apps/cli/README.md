# apps/cli —— `pally`：Rust Agent Runtime

**这是全仓唯一拥有业务逻辑的地方**（[ADR-0002](../../docs/adr/ADR-0002-rust-runtime-boundary.md)）。
`desktop` / `mobile` 是它的展示壳（[NSH](https://nsh.dev/) 宿主），`shared/ui` 与
`apps/gallery` 是 TSX 界面，`server` 只是中转。CLI 只有子命令式用法，不做交互式终端 UI。

## 验收基线

`pally` CLI 在**纯终端、无 UI、无网络、无 Relay** 的条件下能独立跑完一个完整任务：
说一句话 → 规划 → 请求审批 → 执行 → 审计可查。落地口径见
[`docs/AGENT_RUNTIME.md`](../../docs/AGENT_RUNTIME.md) §2。

## 构建与运行

```bash
# 仓库根：只构建 CLI（workspace 成员 apps/cli，bin 名 pally）
cargo build -p pally                 # 产物 target/debug/pally

# 运行（仓库根）
cargo run -p pally -- run "帮我把这周的日程整理一下"

# 或进 crate 目录
cd apps/cli && cargo run -- task list

# 或走仓库的 nsh 路由器（cli 对应 apps/cli 本地后端，无参即启动 serve）
./nsh run cli                         # 启动本地后端 IPC 服务（等价 pally serve）
./nsh run cli task list               # 执行 CLI 子命令
```

MSRV 1.78（`apps/cli/Cargo.toml` 的 `rust-version`）。无子命令时打印帮助。

### 全局参数

| 参数 | 含义 | 缺省 |
| --- | --- | --- |
| `--data-dir <path>` | 数据目录（SQLite / session JSONL / 发现文件） | `~/.pally` |
| `--work-dir <path>` | 工具执行根目录，越界即拒 | 当前工作目录 |
| `--offline` | 使用 `faux` provider，不调用任何模型 API（仅 `run` 与 `serve` 消费该标志） | 关 |

数据目录：`--data-dir` 先取，`PALLY_DATA_DIR` 若设置则覆盖它；工作目录：`--work-dir`
覆盖 `PALLY_WORK_DIR`（配置文件不含这两项）。`serve --bind` 覆盖 `PALLY_BIND` 与
`config.toml` 的 `bind`。

### 环境变量

| 变量 | 作用 |
| --- | --- |
| `PALLY_ACCOUNT_URL` | 账户服务基址（桌面 / 移动端点登录用；未设 = 登录不可用） |
| `PALLY_DATA_DIR` / `PALLY_WORK_DIR` | 数据目录 / 工作目录 |
| `PALLY_MODEL_PROVIDER` / `PALLY_MODEL_ID` | 模型 provider 与 id |
| `PALLY_BIND` | 本地 IPC 监听地址 |
| `PALLY_RELAY_URL` | Relay 基址（与 `serve --relay` 同效） |
| `PALLY_MAX_STEPS` / `PALLY_RETENTION_DAYS` | 单任务步数上限 / 事件与幂等保留天数 |
| `PALLY_LOG` | `tracing` 过滤器（缺省 `pally=info,warn`） |
| `PALLY_SECRET_BACKEND` | `memory` = 进程内密钥后端（无头 / 测试；默认 OS Keychain） |
| `PALLY_CONFIG` | `pally cost` 读价目表用的 config.toml 路径 |
| `PALLY_PRICING_JSON` | 价目表 JSON，优先级高于 `[pricing]` 段 |
| `PALLY_FAUX_TOOL` / `PALLY_FAUX_TOOL_ARGS` / `PALLY_FAUX_STEPS` / `PALLY_FAUX_TEXT` | 离线脚本化（见「离线模式」） |

### 环境变量文件（`.env`）

启动时自动读取 `<data_dir>/.env`（默认 `~/.pally/.env`；`--data-dir` 优先，
其次 `PALLY_DATA_DIR`）。模板：[`apps/cli/.env.example`](.env.example)。

```bash
cp apps/cli/.env.example ~/.pally/.env   # 然后按需改值
```

优先级：命令行参数 > 进程环境变量 > `.env` > `config.toml` > 内置默认。
`.env` 只补「进程里没有」的键，不会覆盖真实环境变量；`PALLY_LOG` / `PALLY_DATA_DIR`
这类启动期只读一次的值也在初始化日志前注入。**`apps/server/.env` 是另一回事**：
它只喂 `wrangler dev` 里的 Worker，CLI 不读它。

配置文件是 `<data_dir>/config.toml`，可写字段：`model_provider`、`model_id`、
`model_base_url`、`bind`、`max_steps`（缺省 24）、`task_timeout_secs`（缺省 900）、
`log_body`（缺省 false）、`retention_days`（缺省 30，0 = 永久）、`relay`、
`[proactive]`、`[plugins]`、`[pricing]`。


## 子命令

参数以 `apps/cli/src/cli/` 的 clap 定义为唯一依据。任务 id / 审批 id 都接受完整 id
或任意唯一片段。

### 任务与执行

| 命令 | 行为 |
| --- | --- |
| `pally run <prompt> [--yes]` | 建任务并流式执行；停在审批闸门时提示用 `approval list/grant` |
| `pally task list` | 按创建时间倒序列出任务 |
| `pally task show <id>` | 单个任务的状态 / 序号 / session / 错误 / 结果 |
| `pally task resume <id>` | 把 `interrupted` 任务转回 `running`（**不自动重放副作用**） |
| `pally task abandon <id>` | 把 `interrupted` 任务转 `cancelled` |
| `pally task reconcile <step> [--applied]` | 人工核对结果不明的 Run 步骤（`task.inbox` 的 `reconcile` 动作）；`--applied` 表示确认副作用已生效，不带表示确认未生效 |
| `pally task clear-session <id>` | 删除该任务的对话 session JSONL；**只允许终态任务**（任务行 / 审计 / 状态不动） |
| `pally task dep <parent> <child> [--kind fanout\|join]` | 建 DAG 依赖边（拒自依赖与环） |
| `pally task schedule` | 跑一轮 DAG 准入判定 + 上游终态传播（**不执行**任务） |
| `pally task graph <id>` | 打印父任务 / 子任务 / 是否可准入 |
| `pally tool <name> <json> [--resource <r>] [--task <id>]` | 直接执行一个工具，仍走策略 → 审批 → 幂等 → 审计 |

`--yes` 只被解析，当前不影响执行：R2/R3 仍照常停审批闸门。

Apple 本机连接器工具（全部过 `ConnectorGate`，设置里没连接就拿不到）：
`photos_recent` / `music_now_playing` / `notes_list` / `reminders_list` / `calendar_today`
（`connector.read`，R1 自动放行留审计）与 `reminder_add` / `calendar_add`（R2，
`connector.write` / `calendar.write`，逐次审批，写目标缺省取第一个列表/日历并回显）。

### 审批与审计

| 命令 | 行为 |
| --- | --- |
| `pally approval list [--task <id>]` | 列出待审批（风险、动作、资源、过期时间） |
| `pally approval grant <id>` | 批准并**真正执行**那次被挡住的调用（哈希复核 + 过期复核） |
| `pally approval deny <id> [--reason <text>]` | 拒绝，任务转 `rejected` |
| `pally audit [task_id] [--after <seq>]` | 按 `seq` 升序打印事件；省略 task_id 时取最近创建的任务 |

审批绑定 `action + resource + normalized_parameters_hash + expiry`，参数变化即失效；
有效期按风险等级：R1 1800s、R2 900s、R3 300s（R0 无需审批）。详见
[`docs/PERMISSIONS.md`](../../docs/PERMISSIONS.md) §5。

### 策略

```bash
pally policy show                    # R0–R3 与动态上调规则
pally policy test fs.write --resource /home/u/.ssh/id_rsa
pally policy test shell.exec --params '{"command":"rm -rf /tmp/x"}'
```

`policy test` 只做确定性试算（风险等级 / 是否直接执行 / 是否需审批 / 是否二次认证 /
参数哈希 / 理由），不执行、不写审计。

### 密钥、设备、模型

```bash
pally secret set                     # 从 stdin 读 Key，写入 OS Keychain
pally secret check                   # 只报「已配置（长度 N）」或「未配置」
pally secret clear

pally device register "iPhone 17"    # → device_id + 一次性 device_secret
pally device list
pally device revoke <id>             # 即时生效：该设备的票据立刻全部失效

pally model scan                     # 扫描本机可导入的模型配置（不含密钥）
pally model use <id>                 # 密钥入 Keychain + 写 config.toml（当前进程即时生效）
pally model show                     # 当前 provider / model / endpoint
```

### 外部工具与本地服务

```bash
pally mcp list                       # 真的拉起 mcp.json 里的 server，列出其工具
pally serve [--bind 127.0.0.1:8787] [--relay wss://…]
pally contract                       # 打印 Typed Client API 契约（TS 骨架）
pally plugins                        # rpi 生态扩展工具一览
pally plugins --install              # 构建并把 rpi 生态扩展（cdylib）装到 <data_dir>/plugins（官方件已随二进制）
pally x [<plugin_id>] [args…]        # 生态扩展子命令透传；不带 id 时列出有子命令的插件
```

`--bind` 缺省读配置（内置 `127.0.0.1:0`，端口由内核分配，实际地址写进发现文件）。
`0.0.0.0` / `[::]` 一律拒绝。

### Craft（模型现写的网页小应用）

```bash
pally craft new <id> [--title <名字>]   # 建目录 + 模板（不覆盖已有文件）
pally craft list                        # 列出应用（入口 / 是否就绪）
pally craft build [<id>]                # 现状：TSX → ES module（ADR-0037 取消编译链路，待清理）
pally craft show <id>                   # 打印产物元数据
```

应用在 `<work_dir>/craft/<id>/`：按 ADR-0037 模型写的是**网页**（HTML + 样式 / 脚本），生成即产物，
不经过编译器；由宿主 WebView 打开，页面零凭据、零回环、零远程资源，数据默认不给。
**代码现状**：CLI 仍按 TSX 编译（`nsh-bundler`），改成网页产物尚未开工——
见 [`docs/adr/ADR-0037`](../../docs/adr/ADR-0037-craft-in-place-nsh-apps.md)。

### Relay、成本、用量、数据迁移

```bash
pally relay probe [--samples 20]     # loopback 基线 vs 经 Relay 隧道的往返延迟
pally relay nat [--server host:port]… [--timeout-ms 3000] [--json] [--interface en0]
pally relay assess [--cloudflare-bill-usd X --self-hosted-cost-usd Y --billing-months N]
                   [--capability-gap] [--compliance-blocker] [--migration-plan]

pally cost model [--days 30]         # 用量 × 价目表估算
pally cost prices                    # 打印当前生效价目表
pally usage [--days 30]              # 按 provider+model 聚合的用量与自报成本

pally port export [--out <path>]     # 默认 <data_dir>/export-<时间戳>.json（0600）
pally port import --in <path> [--replace]
```

`relay nat` 用 STUN Binding 从同一本地端口向多台服务器探测，给出 EIM / ADM 分类；
**只测映射行为，不测过滤行为**，出口落在 198.18/15（代理 TUN）时会打警告。
`relay assess` 汇总连通性探测数据；是否迁移按实测成本与性能再议，不设固定门槛。

### Federation

```bash
pally fed identity                   # device_id / key_id / 签名公钥 / 加密公钥
pally fed rotate                     # 轮换身份密钥（旧 key_id 退役）
pally fed peer add <device_id> <public_key_b64> [--enc-key <x25519_b64>]
pally fed peer revoke <device_id>
pally fed peer list

pally fed permit issue --to <device_id> --field <k>… [--ttl 600]
pally fed permit list
pally fed rule add --to <device_id> --field <k>… --ttl <secs>
pally fed rule revoke <id>
pally fed rule list

pally fed send --to <device_id> [--permit <id>] --field k=v… [--ttl 600] [--out <path>]
pally fed receive --in <envelope.json>
pally fed receipt --in <receipt.json>
pally fed inbox [--limit 20]
pally fed outbox [--limit 20]

pally fed orchestrate --field <k>… --to <device_id>…
pally fed send-many --to <device_id>… --field k=v… [--permit <id>] [--ttl 600] [--dry-run]
pally fed acks --message-id <id> --to <device_id>…
pally fed transmit --in <envelope.json> --to <device_id>
```

## 离线模式

`--offline` 走 `faux` provider，不联网、不需要 Key。缺 Key 时**显式失败**而不是静默降级到
faux，所以离线必须显式触发。纯终端跑通「工具调用 → 审批 → 执行」：

```bash
# faux 先发一次工具调用（默认 bash），再给一段文本；shell.exec 是 R2 → 停在审批闸门
PALLY_FAUX_TOOL=bash PALLY_FAUX_TOOL_ARGS='{"command":"echo approval-ran"}' \
  pally run --offline "跑一条需要审批的命令"

pally approval list                  # 待批（R2 shell.exec …）
pally approval grant <id>            # 批准后恢复执行；任务转 succeeded
pally audit <task-id>                # 事件 seq 1..N：approval → tool → succeeded
```

`PALLY_FAUX_STEPS` 重复 N 次工具调用（压测 `max_steps`），`PALLY_FAUX_TEXT` 指定回复文本。
`pally serve --offline` 把离线标志传给 API 层，IPC 触发的任务同样走 faux。

## 数据目录

`--data-dir`（缺省 `~/.pally`，权限 0700）内容：

| 文件 / 目录 | 内容 |
| --- | --- |
| `config.toml` | 运行配置（模型选择、bind、`[proactive]`、`[plugins]`、`[pricing]`） |
| `pally.db` | SQLite：18 张业务表，`PRAGMA user_version = 15`（15 条迁移，只向前） |
| `sessions/` | `rpi-harness` session 树 + 每帧一行的 JSONL（崩溃恢复单位） |
| `ipc.key` | 实例密钥（0600，32 字节 hex），签发/校验连接票据 |
| `ipc.json` | `serve` 写入的发现文件（0600）：`addr` / `token` / `contract_version`，配置 Relay 时多 `relay` 段 |
| `ipc.lock` | `serve` 持有进程生命周期的 `flock` 独占锁（0600）：同一数据目录只允许一个实例 |
| `mcp.json` | 外部 MCP server 配置（不存在 = 不启用） |
| `plugins/` | 用户自装的 rpi 生态扩展 cdylib（官方七个随二进制分发、不在这里；`pally plugins --install` 装到这里） |
| `federation.json` | Federation 身份（0600，Ed25519 + X25519 密钥） |
| `relay_agent.json` | Relay 出站端 agent 身份（`device_id` 等；文件权限未单独收紧，随 0700 数据目录） |
| `fed-outbox/` | `fed send` 签好的信封与自动回执 |
| `export-*.json` | `port export` 快照（0600，不含密钥与会话正文） |

表清单与字段见 [`docs/DATA_MODEL.md`](../../docs/DATA_MODEL.md)。`port export` 覆盖 17 张表，
`task_deps` 不在导出列表；`config.toml`、`mcp.json`、`federation.json`、`relay_agent.json`、
`sessions/`、`ipc.key`、`ipc.lock` 不随快照导出。

## 模型与 BYOK

- provider：`anthropic`（Anthropic Messages）、`openai` / `openai-compatible`
  （OpenAI Completions）、`faux` / `offline`（离线占位）。自定义端点由
  `model_base_url` 指定（缺省用官方端点）。
- Key 只存 OS Keychain（`pally secret set`），**不入库、不落磁盘缓存、不进日志**
  （日志 writer 在写出前统一脱敏）。导入的是 Key + 端点 + 模型 id，不是 BYOM
  （[ADR-0001](../../docs/adr/ADR-0001-byom-byok.md)）。
- `pally model scan` 读 pi（`~/.pi/agent/*.json`）、OpenCode（`~/.config/opencode/opencode.json`
  与 `~/.local/share/opencode/auth.json`）、Codex（`~/.codex/config.toml` 与 `~/.codex/auth.json`），
  结果只含 `has_key` 不含密钥；`model use <id>` 才重读密钥并写入 Keychain。
- `model use` 只改写 `config.toml` 的 `model_provider` / `model_id` / `model_base_url` 三行
  （其余行与注释保留），并给**当前进程**设运行时覆盖；新起的进程读 `config.toml` 生效。
  运行中的 `serve` 要免重启换模型，走 IPC 的 `model.import.apply`（同一段 import 逻辑）。

## 本地 IPC 与契约

### 启动与发现

`pally serve` 只起 loopback TCP 的 HTTP/JSON 服务（axum 0.7），路由前缀 `/v1`；
UDS 形态未实现。启动时写 `<data_dir>/ipc.json`（0600）：

```json
{ "addr": "127.0.0.1:51234", "token": "<本次 serve 的 owner token>", "contract_version": 1 }
```

配置 Relay 时多一个 `relay` 段（`base` / `agent_device_id` / `token`），供壳在本机不可达时
走 `https://<base>/c/<agent_device_id>/…` 回退到同一契约。
同一数据目录只允许一个 `pally serve`：第二个实例在 `flock(ipc.lock)` 上失败并退出
（报出占用者的 `addr`）。没有这道锁时，后来者会覆盖 `ipc.json`，一旦它先退出，
发现文件就指向死端口，壳的界面会一直停在「本机运行时不可用」。

### 鉴权

- 主 token（`ipc.json` 的 `token`，owner 凭据，每次启动重新生成）或
- 短期连接票据：设备用 `device_secret` 调 `POST /v1/auth/ticket`（唯一无鉴权端点）换
  HMAC 票据（有效期 900s），`pally device revoke` 撤销后校验查表即时失效。

### 原生专用接口

`approval.decide`、`secret.set` / `secret.clear`、`device.register|list|revoke|pubkey`、
`model.import.scan|apply`、`suggest.decide`、`federation.send|share|mark-read`、`craft.bundle` 在鉴权之上
还要求 `x-pally-native: 1` 头，缺头返回 `native_only`。TSX 模块没有 loopback 网络能力，
也不得携带该头；真正的边界是宿主能力授予，这道头是纵深防御。
`federation.deliver` 不用 IPC token，改用发送方联邦私钥签的投递证明。

### 端点（CLI 相关）

| 方法族 | 端点 | CLI 对应 |
| --- | --- | --- |
| `task.*` | `POST /v1/task/create`、`/run`、`/chat`、`/continue`、`/session/clear`、`/cancel`、`/steer`、`/resume`、`/abandon`、`/dep`、`/schedule`；`GET /v1/task/list`、`/show`、`/graph` | `run`、`task`；`/chat` 由 CLI 分组并命名，`/session/clear` 对应 `task clear-session` |
| `approval.*` | `GET /v1/approval/list`、`POST /v1/approval/decide` | `approval` |
| `audit.*` | `GET /v1/audit/list` | `audit` |
| `sync.*` | `GET /v1/sync/events`、`/sync/latest`、`POST /v1/sync/ack` | 壳的续传 |
| `policy.*` | `POST /v1/policy/evaluate`（纯预览，不写审计） | `policy test` |
| `secret.*` | `GET /v1/secret/status`、`POST /v1/secret/set`、`/clear` | `secret` |
| `device.*` | `POST /v1/device/register`、`/revoke`、`/heartbeat`、`/pubkey`；`GET /v1/device/list` | `device` |
| `model.import.*` | `GET /v1/model/import/scan`、`POST /v1/model/import/apply` | `model scan/use` |
| `federation.*` | `POST /v1/federation/send`、`/deliver`、`/share`、`/mark-read`；`GET /v1/federation/inbox`、`/peers` | `fed` |
| `suggest.*` | `GET /v1/suggest/list`、`POST /v1/suggest/decide` | 主动服务建议 |
| `notifications.*` | `GET /v1/notifications/pending`、`POST /v1/notifications/ack` | 桌面通知 feed（原生专用）；免打扰与频率上限在 `proactive` 判定 |
| `usage` / `plugins` / `resources` / `deliverables` | `GET /v1/usage`、`/plugins`、`/resources`、`/deliverables` | `usage`、`plugins` |
| `craft.*` | `GET /v1/craft`、`GET /v1/craft/bundle?id=`（**原生专用**） | `craft` |
| `connector.*` | `GET /v1/connector/mail/list`、`/reminders/list`、`/calendar/list` | 只读列表 |
| 无方法族 | `GET /v1/health`、`GET /v1/ws/echo` | 探活 / 桥接样板 |

完整定义、请求体、错误码与宿主桥见 [`docs/API_SPEC.md`](../../docs/API_SPEC.md)；
契约真源在 `src/api/`，`CONTRACT_VERSION = 4`，只增不改。`pally contract` 输出的 TS 骨架
由 `apps/cli/tests/fixtures/contract-v4.ts` 逐字比对（v3 / v2 保留作兼容记录）。

## MCP

配置在 `<data_dir>/mcp.json`（与 Claude / Cursor 的 `mcpServers` 同形），不存在即不启用：

```json
{
  "mcpServers": {
    "fs": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"] }
  }
}
```

传输支持 stdio + 换行分隔 JSON-RPC 与 Streamable HTTP（POST JSON-RPC，响应 JSON / SSE，`Mcp-Session-Id` 会话保持），协议版本 `2024-11-05`，单次请求 60s 超时。方法含
`initialize` / `notifications/initialized` / `tools/list` / `tools/call` / `resources/list` / `resources/read` / `prompts/list` / `prompts/get`；`sampling` 明确拒绝（ADR-0012）。
工具名映射为 `mcp__<server>__<tool>`，策略动作统一 `mcp.call`（R2，逐次审批），仍走
`tools` 的策略 / 幂等 / 审计。工具懒加载：`pally task list` 不起子进程，`pally mcp list`
才会真的拉起 server；`pally serve` 启动时会在阻塞线程池里预热工具集。

## Federation

本地可验证部分全部在 CLI 内：身份（Ed25519 签名 + X25519 加密，`fed rotate` 轮换后旧
`key_id` 退役）、对端公钥登记与撤销（撤销即不可验签）、信封签名/验签/时效/白名单/
防重放、收件箱、回执、出站目录。

- **默认不分享**：每个字段都要有授权——一次性许可（`fed permit`，TTL 上限 1 小时，用后即废）
  或覆盖该字段的持续规则（`fed rule`，TTL 上限 7 天，`revoke` 即时生效）。
- 字段白名单：`title`、`start`、`end`、`location`、`notes`、`attendees`、`ticket_code`、`url`，
  另有单字段大小上限；未知字段一律拒绝。
- 对端登记了 `--enc-key` 时出站默认端到端加密（X25519 + AES-256-GCM）；未登记则明文载荷。
- `fed send` 只签名落盘（`fed-outbox/`，dry-run），`fed transmit` 才经本机 IPC 的
  `federation/send` 走 Relay 隧道投递；对端离线进待发队列。传输只有 Relay 一条路径，
  没有直连。
- 信封只携带字段数据，不存在把信封内容变成工具调用的代码路径。

结构与威胁模型见 [`docs/MULTI_AGENT.md`](../../docs/MULTI_AGENT.md) 与
[ADR-0005](../../docs/adr/ADR-0005-cross-bot-sharing-defaults.md)。

## 扩展

产品级插件挂点已下线（ADR-0014）：不再提供声明 / 挂点 / `pally x` 插件子命令 / `/v1/x/<id>` 端点 /
功能开关，也不再维护「只能拒不能放」那套不变量。能力扩展只有两条路——下文的 `rpi` 生态扩展与
MCP（[ADR-0012](../../docs/adr/ADR-0012-mcp-external-tools.md)）。

`src/plugin/` 与 `[plugins]` 配置字段仅为兼容旧配置保留，代码待清理；不得再新增挂点或公开类型。
`GET /v1/plugins` 已下线，固定返回空列表。

### rpi 生态扩展（cdylib）

`rpi-todo` / `rpi-goal` / `rpi-plan-mode` / `rpi-ask-user` / `rpi-subagents` /
`rpi-webfetch` 以 cdylib 加载成 7 个工具（`todo`、`goal`、
`plan_mode_start`、`plan_mode_complete`、`ask_user`、`delegate_task`、
`webfetch`），经 `wrap_builtin` 同走策略 / 幂等 / 审计。外部检索不设内建插件，走 MCP（ADR-0012）。

- **官方件随二进制分发**：`build.rs` 在构建期把七个 cdylib 产出到
  `target/<profile>/plugins`（与 `pally` 可执行文件同目录），发布时把这个目录一起打包。
  启动查找顺序：`<exe>/plugins` → `<exe>/../Resources/plugins` → `<exe>/../lib/pally/plugins`。
  插件字节不进二进制，也不写数据目录——升级 CLI 即升级插件。
- **用户自装件**放 `<data_dir>/plugins`（`pally plugins --install`，或手工放入）；
  与官方同名的库会被忽略，不会重复注册。
- 静态链接不可行：`export_plugin!` 的 `#[no_mangle]` 入口只在 cdylib 产物里导出
  （rlib 里没有该符号），且七个插件同名。
- 安装 / 升级后重启 `pally serve` 生效；坏插件只告警，不影响启动。

## 结构

| 模块 / 目录 | 职责 | 约束 |
| --- | --- | --- |
| `src/runtime/` | 任务状态机 + 编排；`scheduler.rs` 是 DAG 准入与失败传播的唯一读取点 | 自研，不可由框架替代（[ADR-0006](../../docs/adr/ADR-0006-llm-framework-as-adapter.md)、[ADR-0009](../../docs/adr/ADR-0009-dag-scheduling-ownership.md)） |
| `src/policy/` | R0–R3 分级、授权判定、参数规范化哈希 | **确定性**，不由模型决定 |
| `src/approval/` | 审批绑定 `action+resource+params_hash+expiry` | 不做动作执行；参数变化即失效 |
| `src/tools/` | Tool Registry + ToolExecutor；内建工具与 mail / reminders / calendar 连接器 | 策略前置 + 幂等键 + 审计 |
| `src/mcp/` | MCP 客户端（stdio JSON-RPC） | 外挂工具仍走 `tools` 的策略 / 幂等 / 审计 |
| `src/store/` | SQLite：任务 / 事件 / 审批 / 幂等 / 设备 / 用量 / 联邦七表 | 不落密钥与正文；迁移只向前 |
| `src/device/` | 设备注册 + 短期连接票据 | 只存 secret 哈希；票据短期、撤销即时 |
| `src/session/` | `rpi-harness` session 树 + JSONL | session ≠ 任务状态机 |
| `src/reconnect/` | 断线退避重连（指数退避 + 全抖动） | 纯状态机，时钟与随机可注入 |
| `src/loop/` | **`rpi-*` 唯一隔离层**（模块名 `engine`） | 其他模块禁止 `use rpi_*` |
| `src/model/` | Model Gateway（provider 适配）+ `import.rs`（模型配置导入） | 不持有明文 Key，不直调工具 |
| `src/secret/` | OS Keychain 封装 + `redact()` | 不缓存明文到磁盘 |
| `src/api/` | Typed Client API（唯一契约真源） | 高危接口不可下发给模块 |
| `src/config.rs` | 配置读写（模型选择持久化到 `config.toml`） | 只允许 loopback 监听 |
| `src/plugin/` | 插件接缝（**已下线**，代码待清理） | 不得再新增挂点 |
| `src/cli/` | clap 定义与薄分发（`mod.rs` + `commands/`） | 零业务逻辑 |
| `src/federation/` | 身份、信封、验签、防重放、授权判定 | 默认不分享；字段白名单 |
| `src/proactive.rs` | 主动服务流水线（Source → 去重 → 分级 → 建议） | 只产出建议，accept 才建任务 |
| `src/relay_agent.rs` | Relay 出站端：`serve` 经 Relay 暴露本机 IPC | 只转发，不理解业务语义 |
| `src/e2e.rs` | 帧体端到端加密（Relay 只见密文） | 无前向保密 |
| `src/ipc_client.rs` | 终端 → 运行中的 `pally serve` 的本机 IPC 客户端 | 只读发现文件 + 发请求 |
| `src/nat.rs` | NAT 映射行为探测（STUN Binding） | 只测映射，不测过滤 |
| `src/logging.rs` | `tracing` 脱敏 writer | 写出前统一脱敏 |
| `src/error.rs` / `src/util.rs` | 统一错误类型 / 跨模块小工具 | — |

> 目录名 `loop` 是 Rust 关键字，模块名取 `engine`（`#[path = "loop/mod.rs"]`）。

## `[proactive]` 配置（config.toml）

```toml
[proactive]
enabled = true                  # 缺省 false——主动行为必须显式开启
poll_interval_secs = 300        # 轮询间隔；调度器取下限 30 秒
quiet_hours = [22, 7]           # 免打扰窗口，**UTC 小时**（可跨午夜）
max_notifications_per_hour = 5  # 每小时通知上限（0 = 不限）
merge_digest = true             # 同 source 建议合并为一条摘要卡（壳渲染）
mail_watch = ["@github.com"]    # Mail Source 白名单（子串匹配）；空 = 不启用
```

字段缺省值来自 `#[derive(Default)]`：`enabled = false`、`poll_interval_secs = 0`（生效下限
30 秒）、`max_notifications_per_hour = 0`、`merge_digest = false`、`quiet_hours` 未设、
`mail_watch` 为空。免打扰按 UTC 小时折算：北京时间 22:00–07:00 写 `[14, 23]`。

流水线只产出 `suggestions`（status=`pending`）并落审计便签；外部事件不直接触发 R2/R3 工具，
`accept` 才建任务、R2+ 照常停审批闸门。

## 测试

| 范围 | 数量 | 命令 |
| --- | --- | --- |
| lib 单测 | 95 | `cargo test -p pally --lib` |
| 集成与契约 | 16（`e2e_task` 5 / `contract_api` 10 / `contract_snapshot` 1） | `cargo test -p pally` |
| 全 workspace | — | `cargo test --workspace` |

契约快照有意变更时才重生成：

```bash
PALLY_UPDATE_CONTRACT=1 cargo test -p pally --test contract_snapshot
```

评审 diff 只允许增加行。测试分层与门禁见 [`docs/TESTING.md`](../../docs/TESTING.md)。

## 尚未实现

- MCP `sampling`（server→client 反向调用）不做（ADR-0012）；server 的安装与生命周期管理也没有界面。
- **Connector Host 独立目录不存在**：连接器能力由 `src/tools/`（mail / reminders / calendar）
  与 `api/server.rs` 的只读 `connector.*` 端点承担。
- `grant.*` 方法族**不新增**（[`docs/PERMISSIONS.md`](../../docs/PERMISSIONS.md) G-6）：
  授权与撤销由 `pally fed permit|rule` 与审批承担；契约里没有该端点族。
- `run --yes` 只被解析，不能跳过审批闸门。
- 缺 Key 时的错误文案提示「设置 `PALLY_OFFLINE=1` 使用离线 provider」，但代码里**没有**
  读这个环境变量：离线只能由 `--offline` 触发。
- 通知 feed 只覆盖主动建议；审批 / 任务中断 / 终态通知由桌面快照 diff 产生。免打扰窗口内建议仍落库，窗口结束后由下一轮 `run_cycle` 补写 `notifications` 行；每小时上限只限制通知行，不裁剪已落库建议。
- NAT 探测只测映射行为，打洞成功率与第二网络的分类仍缺实测数据；
  `relay assess` 的 C1 在缺真云账单时返回「缺数据」。
- `pally cost` 的单价必须用户自填，输出是估算而非账单；单用户月成本与真云 Relay 账单
  仍未实测（[`docs/COST-MODEL.md`](../../docs/COST-MODEL.md) §4）。
- Craft 的**打开**在宿主壳（macOS 菜单「Craft」），CLI 侧只有清单与产物；`shared/ui` 里的应用列表 /
  聊天内打开未接；iOS 壳差「取 `GET /v1/craft/bundle` 的文本 → 落沙盒 → WebView 载入」这一步；craft 页面拿不到任何 CLI 数据（受限桥只有开外链 / 预览产物 / 退回），
  要显示真实数据得先加受限读端点（[`docs/adr/ADR-0037`](../../docs/adr/ADR-0037-craft-in-place-nsh-apps.md)）。
- 代码仍是改造前的 TSX 编译 + 宿主原地加载，按 ADR-0037 改成网页产物尚未开工。
- 语音识别按 ADR-0024 改为**平台原生**：CLI 侧没有识别管线（`apps/cli/src/asr/` 与 8 条 `/v1/asr/*` 端点已删除，契约升 `v4`），音频不再上行第三方；老 `config.toml` 的 `[asr]` 段加载时被忽略；Keychain 里既有的 `asr-api-key:<provider>` 条目**待定、尚未清理**。客户端已摘掉对已删端点的调用（无 404 死按钮），两端壳接入平台原生识别待做。
