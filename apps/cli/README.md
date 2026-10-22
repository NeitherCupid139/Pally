# apps/cli —— `pally`：Rust Agent Runtime

**这是全仓唯一拥有业务逻辑的地方**（ADR-0002）。`desktop` / `mobile` / `web` 只是它的
展示壳，`server` 只是中转。

## 验收基线

`pally` CLI 在**纯终端、无 UI、无网络、无 Relay** 的条件下能独立跑完一个完整任务。

## 用法

```bash
# 一次性任务
pally run "帮我把这周的日程整理一下"

# 交互式（TUI）
pally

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

# 模型与 BYOM 导入（P0.13：pi / OpenCode / Codex）
pally model scan                 # 列出本机可导入的模型配置（不含密钥）
pally model use <id>             # 导入：密钥入 Keychain + 写 config.toml（免重启生效）
pally model show                 # 当前模型选择

# 设备注册与连接票据（P0.12 最小控制面，本地承载）
pally device register "iPhone 17"   # → device_id + 一次性 device_secret
pally device list | revoke <id>     # 撤销即时生效（该设备的票据立刻全部失效）

# 本地 IPC（仅 loopback，供 NSH 壳连接）
pally serve --bind 127.0.0.1:8787   # 启动后写 ~/.pally/ipc.json（0600，壳的发现文件）

# 打印 Typed Client API 契约（shared/ui 的类型来源）
pally contract
```

**鉴权两条路（P0.12）**：主 token（`ipc.json`，owner / 本机路径）或**短期连接票据**
——设备凭据 `POST /v1/auth/ticket`（唯一无鉴权端点，凭据即鉴权）换约 15 分钟的
HMAC 票据，撤销走 `device revoke`（校验时查表，即时生效）。

**原生专用接口（P0.11）**：`approval.decide` / `secret.set` / `secret.clear` /
`device.register|list|revoke` 只接受带 `x-pally-native: 1` 头的请求（宿主原生
界面专用）；TSX 模块没有 loopback 网络能力，也不得携带该头，缺头一律返回
`native_only`。真正的边界是宿主能力授予，这道头是纵深防御。

全局参数：`--data-dir`、`--work-dir`、`--offline`（faux provider，不联网）。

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
| `src/model/` | Model Gateway（BYOK、可替换 provider） | 不持有明文 Key，不直调工具 |
| `src/secret/` | OS Keychain 封装 + `redact()` | 不缓存明文到磁盘 |
| `src/logging.rs` | `tracing` 脱敏 writer | 写出前统一脱敏 |
| `src/api/` | Typed Client API（唯一契约真源） | 高危接口不可下发给模块 |

## 已实现（P0.1–P0.8）

- **P0.1** 子命令骨架（`run`/`task`/`approval`/`audit`/`policy`/`serve`/`tool`/`secret`/`contract`）
  + `loop/` 接入 `rpi-agent`/`rpi-ai` + SQLite Task Store。
- **P0.1b** Session 层接入 `rpi-harness`：JSONL 落盘、逐条提交、崩溃后从最后提交帧恢复。
- **P0.2** 持久化任务状态机 + `waiting_approval` 闸门（非法转移拒绝，NFR-REL-2）。
- **P0.3** Policy Engine（R0–R3 + 敏感性/不可逆/系统目录上调）+ 终端交互式审批。
- **P0.4** Tool Registry + 受控 ToolExecutor + 幂等键（`task_id:step_seq:params_hash`）。
- **P0.5** Model Gateway：`faux`（离线）/ `anthropic` / `openai` 可替换，BYOK。
- **P0.6** Secret Store（OS Keychain）+ 日志脱敏 writer。
- **P0.7** Event Store + Audit Log（`event_id`/`seq`/`schema_version`）。
- **P0.8** 本地 IPC（loopback + token 鉴权）+ Typed Client API v1。
- **P0.11（CLI 侧）** `secret.*` 契约与 IPC 端点（status 永不回明文）；
  审批/密钥接口的 `x-pally-native` 原生专用防护；`ipc.json` 发现文件
  （宿主壳据此连接）。原生界面本体在 `apps/desktop` / `apps/mobile`。
- **P0.12（CLI 本地承载）** 最小控制面：`devices` 表 + `pally device
  register/list/revoke` + 短期 HMAC 连接票据（`device/`，只存 secret 哈希）
  + `POST /v1/auth/ticket` 换票端点 + IPC 鉴权扩展（owner token 或有效票据）。
  `apps/server` 只放契约同形的骨架，本地路径不经过它。
- **P0.9 联调（CLI 侧）** `POST /v1/task/run`：创建并后台执行，壳经
  `task.list` 轮询状态；停在审批闸门时由壳发起原生审批。
- **P0.13 BYOM 一键导入** `model/import.rs`：扫 pi / OpenCode / Codex 的
  本机配置（scan 不含密钥），apply 密钥直写 Keychain + config.toml +
  运行时覆盖（serve 不重启换模型）；网关支持自定义端点
  （`model_base_url`，anthropic / openai-compatible 两种 wire 协议）。

## 尚未实现

- `rpi-tui` 的完整终端 UI（当前 `pally` 用干净的行式交互）。
- Connector Host 与 Federation（P1/P2 范围）。
- `grant.*` 的对外接口（授权与撤销；`device.*` 已随 P0.12 就位）。
