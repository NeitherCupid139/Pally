# apps/backend —— Go 后端（PiG 运行时）

> 迁移目标（ADR-0050）：Agent 运行时换成 [PiG](https://pi-in-go.dev/)，后端改写为 Go，
> 契约换成新的 `/api/*`。Rust 后端 `apps/cli` 在迁移完成前**仍是生产后端**。

## 是什么

- **PiG 内嵌**：`github.com/MichaelKinsy/PiG/coding` 的 `Services` + `Runtime` + `Session`
  在同进程跑 Agent Loop（模型请求、工具循环、会话 JSONL、事件流）。
- **Pally 仍是业务层**：风险分级、审批、幂等、审计、存储、任务状态机、宿主桥契约都
  不交给 PiG。工具放行点将来接在 PiG 的 `BeforeToolCall` 钩子上（与现在 Rust 版
  `PolicyHook` 同一个位置）。
- **新契约**：`/api/*`，与 Rust 版 `/v1/*` **不兼容**。切换时宿主与 UI 一起改。

## 当前状态

| 能力 | 状态 |
| --- | --- |
| 会话创建 / 列举 / 消息读取 | 已实现 |
| 对话（SSE 流：delta / tool_start / tool_end / done） | 已实现 |
| 多轮会话 | 已实现 |
| 本机 token 鉴权 + `ipc.json` 发现文件 | 已实现 |
| 离线确定性 provider（无 Key、无网络） | 已实现（`PALLY_OFFLINE=1`） |
| SQLite 存储（`tasks` / `task_events`，带版本化迁移） | 已实现（`internal/store`） |
| 任务状态机（9 状态、合法转移表、事件落库） | 已实现（`internal/tasks`） |
| 任务端点（create / list / show / events / run / cancel） | 已实现 |
| 策略引擎（R0–R3、上调、授权、work_dir 边界） | 已实现（`internal/policy`） |
| 审批服务（绑定、哈希校验、幂等决定、过期、in-flight 等待） | 已实现（`internal/approval`） |
| 工具准入闸门（PiG `BeforeToolCall` 钩子） | 已实现（`internal/gate`） |
| 内建工具（read / write / edit / grep / find / ls / bash）穿过闸门执行 | 已实现（`internal/tools`；文件工具复用 PiG，bash 为 Pally 薄壳） |
| 幂等执行记账（run/step、`run:{run_id}:step:{hash}`、tool_started/finished 审计） | 已实现（`internal/store` + `internal/tools`） |
| `EnableTools()` 打开工具集 | 已实现（启动即开） |
| 策略预览与审批决定端点 | 已实现 |
| Soul 读写（`/api/soul`） | 已实现 |
| 用量日报（`/api/usage/daily`，按 bot 过滤） | 已实现 |
| 策略状态与模式（`/api/settings/policy`） | 已实现 |
| 记忆管理（`/api/memory/*` + `/api/agent/register`） | 已实现 |
| 定时任务（`/api/schedules/*`） | 已实现 |
| 通知偏好（`/api/settings/notifications`） | 已实现 |
| 外部工具/桌面权限探测（`/api/status/*`） | 已实现（未知即 null） |
| 对话 feed（`/api/chat/send` + `/api/chat/messages`） | 已实现 |
| 助理工作区（`/api/agent/workspace`） | 已实现（绝对路径 + 存在性校验） |
| 技能指令包（`/api/skills/*`，`skills.json`） | 已实现 |
| MCP server 配置（`/api/mcp/*`，`mcp.json`） | 已实现 |
| 对话删除与工作区文件清单 | 已实现 |
| 本地自检（`/api/diagnostics/run`） | 已实现 |
| 模型档案（`/api/model/profiles*`） | 已实现（密钥仍留 OS Keychain） |
| 模型导入扫描（`/api/model/import/*`） | 已实现（pi / OpenCode / Codex；只建档案） |
| 记忆迁移（`/api/memory/migrate`） | 已实现 |
| 设备注册表与短期票据（`/api/device/*`、`/api/auth/ticket`） | 已实现（只存 secret 哈希；票据 HMAC 签出） |
| 助理群组与协作事件（`/api/collab/*`） | 已实现（群组/消息/任务/事件/上下文预览） |
| 本机连接器（`/api/connectors`） | 已实现（Apple 三件经 AppleScript 真读；Gmail/Outlook 走 OAuth 设备码或 IMAP 密码，真读邮箱才算连上） |
| 演示录制（`/api/teach/*`） | 已实现（工具顺序 → 技能草稿） |
| 账户会话与登录（`/api/account/*`，Keychain + 回环回调） | 已实现（需 `PALLY_ACCOUNT_URL`） |
| 联邦读写（peers / inbox / rules / send / deliver） | 已实现（白名单字段、签名、X25519+AES-GCM 信封、投递证明、防重放） |
| 工作面板资源（`/api/resources`） | 已实现（只读事实） |
| 产物清单（`/api/deliverables`） | 已实现（只列工作区内被引用的文件） |
| 通知 feed（`/api/notifications/*`） | 已实现（待读 + ack） |
| Craft 清单（`/api/craft`） | 已实现（只列目录与入口） |
| Apple 连接器数据（`/api/connectors/*`） | 已实现（AppleScript 真读；失败如实报错） |
| Pally Kit 工具（todo / goal / plan_mode / ask_user） | 已实现（与文件工具同走闸门与记账） |
| 问答枢纽（`/api/ask/*`） | 已实现（进程内，重启即失效） |
| 轮询游标与审计（`/api/sync/latest`、`/api/audit`） | 已实现 |
| 对话上下文压缩（`/api/chat/context/compact`） | 已实现（保留最近 6 条，摘要在原位） |
| 模型 Key 状态（`/api/secret/*`，Keychain） | 已实现（只回长度与后端，不回明文） |
| 跨 agent 导入（`/api/import/*`） | 已实现（技能软链 + MCP 合并，只增不覆盖） |
| 项目与共享文档（`/api/projects*`） | 已实现 |
| 主动建议（`/api/suggestions*`） | 已实现（清单与决定；生成管线未移植） |
| 定时任务执行（`/api/schedules*`） | 已实现（`robfig/cron/v3` 解析 + 后台 ticker） |
| A2UI 流（`/api/chat/send/stream` / `streams/{id}`） | 已实现（A2UI 围栏 → 有序帧 → SSE 增量回补） |
| MCP 运行时（`/api/mcp/*`） | 已实现（官方 `modelcontextprotocol/go-sdk`；stdio / Streamable HTTP，工具穿闸门） |
| Relay 出站与帧加密 | 已实现（HTTP 桥接 + WS 桥接，HKDF + AES-256-GCM，`a256gcm` / `a256gcm-frames`） |
| 任务编排 | 已实现（steer / continue / resume / abandon / dependency / graph / session clear） |
| 健康、定位、消费工具 | 已实现（按需摄取端点 + `health_*` / `location_current` / `spend_*` 工具） |
| 项目看板与归档 | 已实现（board / assign / archive） |
| 模型 Key 导入 | 已实现（导入时写具名 Keychain 条目 `model-api-key:<profile_id>`） |
| 纯终端 CLI | 已实现（`cmd/pally`，Cobra 子命令：`run` / `task` / `approval` / `audit` / `policy` / `port`） |
| IM 收发（`/api/im/*`） | 已实现（飞书/Lark/Telegram/微信/钉钉/Slack 全部：连接、收发、监听与自动回复） |

## 跑起来

```bash
cd apps/backend

# 离线确定性模式：不需要任何 Key，不联网
PALLY_OFFLINE=1 go run .

# 真实 provider（需 PiG 自己的凭据，落在 ~/.pig/agent/auth.json）
PALLY_MODEL=github-copilot/gpt-4o-mini go run .
```

| 环境变量 | 含义 | 默认 |
| --- | --- | --- |
| `PALLY_DATA_DIR` | 数据目录（发现文件、会话） | `~/.pally-go`（Rust 后端退役后改 `~/.pally`） |
| `PALLY_BIND` | 监听地址（只接受 loopback） | `127.0.0.1:0`（内核分配端口） |
| `PALLY_MODEL` | 模型 id（`<provider>/<model>`） | `faux/faux-1` |
| `PALLY_TOKEN` | 本机主 token | 随机生成并写入 `ipc.json` |
| `PALLY_OFFLINE` | `1` = 离线确定性 provider | 关闭 |

发现文件写 `<data_dir>/ipc.json`（0600）：`{addr, token, contract, contract_version}`。

## 端点

| 端点 | 说明 |
| --- | --- |
| `GET /api/health` | 契约 id、运行时、模型、离线档、工具是否可用 |
| `POST /api/sessions` | 建会话（`{}` 新建；`{"id":"<path>"}` 续跑已有会话） |
| `GET /api/sessions` | 列举本进程内的会话 id |
| `GET /api/sessions/{id}/messages` | 读会话消息（role + text） |
| `POST /api/chat` | 发一轮对话，SSE 流式返回 |
| `POST /api/tasks` | 建任务（`{"prompt":…,"title":…}`；标题缺省取 prompt 前 40 字） |
| `GET /api/tasks` | 任务列表（`?limit=`），新到旧 |
| `GET /api/tasks/{id}` | 读任务（状态、结果、session_id、seq…） |
| `GET /api/tasks/{id}/events` | 读事件流（`?after=&limit=`，按 seq 升序） |
| `POST /api/tasks/{id}/run` | 跑任务，SSE 流式返回（delta / done / error / task_done） |
| `POST /api/tasks/{id}/cancel` | 取消任务（排队中 → cancelled；运行中中止） |
| `POST /api/policy/evaluate` | 纯预览：回判定、不落事件（它不是一次动作） |
| `GET /api/tasks/{id}/approvals` | 该任务的待审批清单 |
| `POST /api/approvals/{id}/approve` | 批准（带 `params_hash`；参数变了返回 409） |
| `POST /api/approvals/{id}/deny` | 拒绝（带 `reason`） |
| `POST /api/chat/send/stream`；`GET /api/chat/streams/{id}?after_seq=` | A2UI 流：启动与增量帧回补 |
| `POST /api/tasks/{id}/steer` / `continue` / `resume` / `abandon` / `session/clear` | 任务编排与恢复 |
| `POST /api/tasks/deps` / `schedule`；`GET /api/tasks/graph` | DAG 边、准入与失败传播 |
| `POST /api/device/{register,revoke,heartbeat,pubkey,pair/start}`；`GET /api/device/list`；`POST /api/auth/ticket` | 设备控制面 |
| `GET /api/federation/{peers,inbox,rules}`；`POST /api/federation/{peer/add,rule/add,rule/revoke,send,deliver}` | 联邦读写 |
| `POST /api/connector/remote/start` / `remote/poll`；`POST /api/connector/connect`（gmail/outlook） | 第三方邮箱 OAuth 设备码 / IMAP 密码连接 |
| `POST /api/connector/health/sync`；`GET /api/connector/location/pending`；`POST /api/connector/location/fix` | 原生数据摄取（需 `x-pally-native: 1`） |
| `POST /api/mcp/test` | 列出某个 MCP server 的工具 |
| `GET /api/projects/board`；`POST /api/projects/{archive,assign}` | 项目看板与归属 |

除 `GET /api/health` 外都要带 `x-pally-token`。

```bash
TOKEN=$(python3 -c "import json;print(json.load(open('$PALLY_DATA_DIR/ipc.json'))['token'])")
curl -N -H "x-pally-token: $TOKEN" -H 'Content-Type: application/json' \
     -d '{"session_id":"","message":"你好"}' http://127.0.0.1:8793/api/chat
```

## 存储与状态机（已落地）

- `internal/store`：SQLite（`modernc.org/sqlite`，纯 Go 无 cgo），迁移**只追加**、版本记在
  `PRAGMA user_version`、时刻一律 epoch 毫秒、未知状态**报错**而非静默降级（`DATA_MODEL.md` §5）。
- `internal/tasks`：9 个状态与合法转移表只写一处（`store.State.CanTransitionTo`），
  非法转移报错且**不改动**任务；每次状态转移与事件行同事务落库，任务的 `seq` 镜像最新事件。
- 事件默认**不含正文**：`agent_message` 只落 `preview`（`NFR-PRIV-1`）。

```bash
go test ./...            # 存储与任务服务的用例
```

## 策略与审批（已落地）

- `internal/policy`：R0–R3 分级**确定性**判定（`PERMISSIONS.md` §4）——BASE_RULES 表、
  敏感 / 不可逆上调、系统目录至少 R2、`fs.*` 路径越界**直接拒绝**（不可经审批放行）、
  工具声明风险只升不降、授权（`Grant`）匹配与「过期即无授权」、`allow_all` 放 R2 不放 R3。
- `internal/approval`：绑定四元组（action + resource + params_hash + expiry）；
  哈希不符**不批准**；同一决定**幂等**（重复决定返回首次结果）；R1/R2/R3 窗口 1800/900/300s；
  过期清扫启动跑一次；决定唤醒 in-flight 等待者（500ms 兜底复检）。
- `internal/gate`：PiG `BeforeToolCall` 钩子 = Rust 版 `PolicyHook` 的位置。每次工具调用：
  判定 → `policy_evaluated` 审计 → 直接放行 / 硬拒 / 停 `waiting_approval` in-flight 等人。
  **判定不由模型、不由 UI**；模型只能看到拒绝原因。

```bash
go test ./...            # 存储 / 状态机 / 策略 / 审批 / 闸门的用例
```

## 下一步（按依赖顺序）

1. **宿主桥收尾**：`apps/nsgo-host` 已接任务、审批、对话、设置、模型、连接器、IM、联邦读面等命令；剩余少数原生专用命令（设备配对弹窗、计费）按平台能力实现。
2. **生产切换**：确认新契约端到端后，生产入口从 `apps/cli` 切到本后端，再删除 Rust 后端与 NSH 依赖（ADR-0050）。

工具与幂等记账已经落地：`read` / `write` / `edit` / `grep` / `find` / `ls` 来自 PiG 的内建实现
（`coding.Create*ToolDefinition`），`bash` 是 Pally 的薄壳；每个调用都经闸门（策略/审批）→
记账（run/step、幂等键、`tool_started` / `tool_finished` 审计）才执行。
