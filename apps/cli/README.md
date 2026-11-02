# apps/cli —— `pally`：Rust Agent Runtime

**这是全仓唯一拥有业务逻辑的地方**（ADR-0002）。`desktop` / `mobile` / `web` 只是它的
展示壳，`server` 只是中转。CLI 只有子命令式用法，不做交互式终端 UI（TUI 已移除，
展示层由 NSH 宿主壳承担）。

## 验收基线

`pally` CLI 在**纯终端、无 UI、无网络、无 Relay** 的条件下能独立跑完一个完整任务。

## 用法

```bash
# 一次性任务
pally run "帮我把这周的日程整理一下"

# 任务
pally task list
pally task show <id>
pally task resume <id>      # 人工恢复 interrupted（不自动重放副作用）
pally task abandon <id>

# 审批（R2/R3 会停在 waiting_approval）
pally approval list
pally approval grant <id>   # 批准并真正执行那次被挡住的调用
pally approval deny <id>

# 审计回溯：每个动作都能定位到授权记录
pally audit [task_id] [--after <seq>]

# 策略（确定性分级，不执行）
pally policy show
pally policy test fs.write --resource /home/u/.ssh/id_rsa

# 直接执行一个工具（仍走 策略 → 幂等 → 审计）
pally tool read '{"path":"README.md"}' --resource README.md

# 密钥（OS Keychain；不进日志、不入库）
pally secret set | check | clear

# 模型与 BYOK 配置导入（P0.13：pi / OpenCode / Codex）
pally model scan                 # 列出本机可导入的模型配置（不含密钥）
pally model use <id>             # 导入：密钥入 Keychain + 写 config.toml（免重启生效）
pally model show                 # 当前模型选择

# 设备注册与连接票据（P0.12 最小控制面，本地承载）
pally device register "iPhone 17"   # → device_id + 一次性 device_secret
pally device list | revoke <id>     # 撤销即时生效（该设备的票据立刻全部失效）

# 外部 MCP server（配置写在 <data-dir>/mcp.json，不存在 = 不启用）
pally mcp list                      # 拉起配置里的 server，打印它们的工具

# 本地 IPC（仅 loopback，供 NSH 壳连接）
pally serve --bind 127.0.0.1:8787   # 启动后写 ~/.pally/ipc.json（0600，壳的发现文件）

# 打印 Typed Client API 契约（shared/ui 的类型来源）
pally contract
```

全局参数：`--data-dir`、`--work-dir`、`--offline`（faux provider，不联网）。

离线端到端验证（纯终端跑通「工具调用 → 审批 → 执行」，无需网络与 Key）：

```bash
# faux 先发一次工具调用（默认 bash），再给一段文本；shell.exec 是 R2 → 停在审批闸门
PALLY_FAUX_TOOL=bash PALLY_FAUX_TOOL_ARGS='{"command":"echo approval-ran"}' \
  pally run --offline "跑一条需要审批的命令"

pally approval list                 # 看待批（R2 shell.exec …）
pally approval grant <id>           # 批准后恢复执行；任务转为 succeeded
pally audit <task-id>               # 事件 seq 1..N：approval → tool → succeeded
```

**鉴权两条路（P0.12）**：主 token（`ipc.json`，owner / 本机路径）或**短期连接票据**
——设备凭据 `POST /v1/auth/ticket`（唯一无鉴权端点，凭据即鉴权）换约 15 分钟的
HMAC 票据，撤销走 `device revoke`（校验时查表，即时生效）。

**原生专用接口（P0.11/P0.13）**：`approval.decide` / `secret.set` / `secret.clear` /
`device.register|list|revoke` / `model.import.apply` 只接受带 `x-pally-native: 1` 头的请求
（宿主原生界面专用）；TSX 模块没有 loopback 网络能力，也不得携带该头，缺头一律返回
`native_only`。真正的边界是宿主能力授予，这道头是纵深防御。

## 结构

| 目录 | 职责 | 约束 |
| --- | --- | --- |
| `src/runtime/` | 任务状态机 + 编排 | 自研，rpi 不可接管（ADR-0006） |
| `src/policy/` | R0–R3 分级、授权判定、参数规范化哈希 | **确定性**，不由模型决定 |
| `src/approval/` | 审批绑定 `action+resource+params_hash+expiry` | 参数变化即失效 |
| `src/tools/` | Tool Registry + ToolExecutor | 策略前置 + 幂等键 + 审计 |
| `src/store/` | SQLite：tasks / task_events / approvals / pending_exec / idempotency | `schema_version` 版本化迁移 |
| `src/session/` | `rpi-harness` session 树 + JSONL | session ≠ 任务状态机 |
| `src/loop/` | **`rpi-*` 唯一隔离层**（模块名 `engine`） | 其他模块禁止 `use rpi_*` |
| `src/model/` | Model Gateway（BYOK、可替换 provider）+ `import`（模型配置导入） | 不持有明文 Key，不直调工具 |
| `src/device/` | 设备注册 + 短期连接票据（最小控制面，本地承载） | 撤销即时生效 |
| `src/secret/` | OS Keychain 封装 + `redact()` | 不缓存明文到磁盘 |
| `src/connectors/` | Connector Host（最小权限、路径/Schema 校验） | P1 范围，暂空 |
| `src/api/` | Typed Client API（唯一契约真源） | 高危接口不可下发给模块 |
| `src/config.rs` | 配置读写（模型选择等持久化到 `config.toml`） | — |
| `src/mcp/mod.rs` | MCP 客户端（stdio JSON-RPC，外挂工具） | 工具仍走 `tools` 的策略 / 幂等 / 审计 |
| `src/logging.rs` | `tracing` 脱敏 writer | 写出前统一脱敏 |
| `src/error.rs` | 统一错误类型 | — |

> 目录名 `loop` 是 Rust 关键字，模块名取 `engine`。

## 已实现

P0.1–P0.13 全部落地，细节见 `docs/ROADMAP.md` §1.1。CLI 侧要点：

- **P0.1 / P0.1b** 子命令骨架（`run`/`task`/`approval`/`audit`/`policy`/`tool`/`secret`/`device`/`model`/`serve`/`contract`）
  + `loop/` 接入 `rpi-agent`/`rpi-ai` + SQLite Task Store；
  `rpi-harness` session 树 + JSONL 落盘，崩溃后从最后提交帧恢复。
- **P0.2 / P0.3** 持久化任务状态机 + `waiting_approval` 闸门（非法转移拒绝，NFR-REL-2）；
  Policy Engine（R0–R3 + 敏感性/不可逆/系统目录上调）+ 终端交互式审批。
- **P0.4 / P0.5** Tool Registry + 受控 ToolExecutor + 幂等键（`task_id:step_seq:params_hash`）；
  Model Gateway：`faux`（离线）/ `anthropic` / `openai` 可替换，BYOK。
- **P0.6 / P0.7** Secret Store（OS Keychain）+ 日志脱敏 writer；Event Store + Audit Log
  （`event_id`/`seq`/`schema_version`）。
- **P0.8** 本地 IPC（loopback + token 鉴权）+ Typed Client API v1（`CONTRACT_VERSION = 1`，
  只增不改：不兼容变更才升主版本）。
- **P0.9 联调（CLI 侧）** `POST /v1/task/run`：创建并后台执行，壳经 `task.list` 轮询状态；
  停在审批闸门时由壳发起原生审批。
- **P0.11（CLI 侧）** `secret.*` 契约与 IPC 端点（status 永不回明文）；
  审批/密钥接口的 `x-pally-native` 原生专用防护；`ipc.json` 发现文件
  （宿主壳据此连接）。原生界面本体在 `apps/desktop` / `apps/mobile`。
- **P0.12（CLI 本地承载）** 最小控制面：`devices` 表 + `pally device
  register/list/revoke` + 短期 HMAC 连接票据（`device/`，只存 secret 哈希）
  + `POST /v1/auth/ticket` 换票端点 + IPC 鉴权扩展（owner token 或有效票据）。
  `apps/server` 只放契约同形的骨架，本地路径不经过它。
- **P0.13 模型配置一键导入** `model/import.rs`：扫 pi / OpenCode / Codex 的
  本机配置（scan 不含密钥），apply 密钥直写 Keychain + `config.toml` +
  运行时覆盖（serve 不重启换模型）；网关支持自定义端点
  （`model_base_url`，anthropic / openai-compatible 两种 wire 协议）。
  **BYOK 口径**——导入的是 Key + 端点 + 模型 id，不是 BYOM（ADR-0001）。
- **MCP 外部工具客户端** `mcp/`（ADR-0012）：只做 stdio + 换行 JSON-RPC
  （`initialize` / `tools/list` / `tools/call`），零新增依赖；配置在
  `<data_dir>/mcp.json`（`mcpServers`，与 Claude / Cursor 同形），工具名
  `mcp__<server>__<tool>` 统一映射到策略动作 `mcp.call`（R2），`Registry`
  懒加载挂载（`pally task list` 不会起子进程）。

- **P1.1 控制面补全** `device/heartbeat` + `device/pubkey`：心跳三路径
  （注册即置 / 换票刷新 / 显式心跳）+ Ed25519 公钥（P2.1 验签地基）；
  与 `apps/server` D1 控制面同形。
- **P1.2 数据面** `relay_agent.rs` + `e2e.rs`：`serve --relay <url>` 出站
  WSS（`PALLY_RELAY_URL` 同效），hreq 转发本进程 loopback IPC，
  `ReconnectState` 退避重连；E2E 加密（AES-256-GCM，Relay 只见密文）；
  WS 桥接（`wopen` → 本地同路径升级）。
- **P1.3 连接恢复** `sync_cursors`（迁移 v6）+ `GET /v1/sync/events` +
  `POST /v1/sync/ack`（游标只前进）；`reconnect.rs` 指数退避 + 全抖动。
- **P1.4 / P1.5 主动服务** `proactive.rs`：Reminders/Calendar Source →
  去重 → Policy 分级 → 建议落库（只产出不执行，accept 才建任务）；
  `[proactive]` 配置段（见下）。
- **P3.3 直连实验工具** `pally relay probe`（loopback 基线 vs 经 Relay 隧道往返）
  与 `pally relay nat`（`nat.rs`：从同一本地端口向多台公共 STUN 服务器发 Binding，
  比较映射地址，给出 EIM / ADM 分类；只测映射行为，不测过滤行为；`--json` 便于留档；
  `--interface <网卡>` 绑物理网卡绕开代理 TUN——出口落 198.18/15 会打 ⚠，绑网卡时解析到 fake-IP 会报错指引用真实 IP）。
  数据点与口径见 `docs/ROADMAP.md` P3.3 与 `docs/ACCEPTANCE-RUNBOOK.md` §5。
- **P1.11 插件边界（ADR-0014）** `plugin.rs` + `cli/`：开源核心与闭源商业插件的唯一接缝。
  插件 = 声明（`requires`: `StoreRead` / `Runtime`；`provides`: 单一来源）+ 挂点（用量汇 / 准入 /
  工具 / Source / `/v1/x/<id>` 端点 / `pally x <id>` 子命令 / 生命周期 / 功能开关）；**只能拒不能放**。
  CLI 整体在库内：任何发行版的 `main.rs` 只需 `pally::cli::main(plugins)`——开源版传空，
  商业版在私有仓库传自己的插件。`pally plugins` 列出已装插件与声明；`config.toml`
  `[plugins] disabled = ["id"]` 不重编即可关。参考实现：`cargo run --example plugin_quota -- --offline plugins`
  （每日配额 + 用量汇 + 子命令 + 端点 + 功能开关，就是商业版 `main.rs` 的形状）。

### `[proactive]` 配置（config.toml）

```toml
[proactive]
enabled = true                  # 默认关——主动行为必须显式开启
poll_interval_secs = 300        # connector 轮询间隔（最低 30）
# 免打扰窗口（UTC 小时！不是本地时区）：窗口内只累积建议不通知。
# 例：北京时间 22:00-07:00 静音 = UTC 14-23，写 quiet_hours = [14, 23]；
# 跨午夜（UTC 22 → 07）写 quiet_hours = [22, 7]。
quiet_hours = [22, 7]
max_notifications_per_hour = 5  # 每小时通知上限（0 = 不限）
merge_digest = true             # 同 source 建议合并为一条摘要卡（UI 渲染）
```

## 尚未实现

- MCP 只做本地 stdio 客户端：没有 HTTP/SSE 传输，也不消费 `resources` / `prompts` / `sampling`；server 的安装与生命周期管理没有界面。
- **Connector Host**（独立目录）：`src/connectors/` 仍为空；连接器能力由 `src/tools/`（mail / reminders / calendar）承担。（Federation 已在 P2 全链落地：`src/federation/` + `pally fed`，不再属于此清单。）
- `grant.*` 方法族**不新增**（2026-11-02 定案，`docs/PERMISSIONS.md` G-6）：授权与撤销由 `pally fed rule|permit` 与审批承担；`device.*` 已随 P0.12 就位，心跳/公钥随 P1.1。
