# ROADMAP — 个人 Agent 交付路线图

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-ROADMAP |
| 状态 | 生效 |
| 负责 | 阶段划分与交付物编号、退出标准、1.0.0 冻结门槛对照 |
| 不负责 | 需求本身（`PRD.md`）、系统结构（`ARCHITECTURE.md`）、部署与构建步骤（`DEPLOYMENT.md`）、人工验收步骤（`ACCEPTANCE-RUNBOOK.md`） |
| 上游 | `PRD.md` §8（NFR）、§10（七个边界）；`adr/ADR-0009`、`ADR-0013` |
| 下游 | `ARCHITECTURE.md`、`AGENT_RUNTIME.md`、`MATRIX.md`、`TESTING.md`、`ACCEPTANCE-RUNBOOK.md`、`COST-MODEL.md` |

> **阶段标识**：`P0–P3` 为**范围**划分，阶段内交付物用 `P{n}.{m}` 细分，编号一经分配不再变动。
> 阶段完成以退出标准（Exit Criteria）判定，不按日历顺延。
>
> **状态图例**：`未开始` / `进行中` / `已完成` / `已冻结（暂缓）`

---

## 0. 路线图总览

| 阶段 | 主题 | 主战场 | 状态 | 关键风险 |
| --- | --- | --- | --- | --- |
| P0 | 核心个人 Agent：**CLI 单独跑通闭环** | `apps/backend` | 已完成 | 任务状态机与审批完整性（§1.2 退出标准全部勾选） |
| P1 | 展示层接入 + 托管与主动服务 | `apps/backend` + 壳 + `apps/server` | 进行中 | 单用户成本未验证；Managed 灰度与真实账单未收口 |
| P2 | 跨 Bot 事件共享 | `apps/backend` + `apps/server` | 已完成 | 授权语义与不可撤回的数据（§3.2 退出标准全部勾选） |
| P3 | 高级协作与优化 | 待定 | 进行中 | 复杂度与收益不匹配；P3.3 需第二网络环境，P3.5 / P3.6 暂缓 |

> **排序铁律**：先 CLI，后 UI，最后 server。每一项必须在 `apps/backend` 里能单独验证，才允许接展示层。
> UI 与 server 永不成为某个能力的唯一实现处。

**贯穿原则**（每阶段都适用，不单独排期）：

1. 风险等级由策略引擎判定，不由模型判定。
2. 有副作用的工具必须有幂等键。
3. 高风险界面走宿主原生组件（例外：审批确认按 ADR-0035 走应用内 Kit 弹窗，决定仍由 CLI 独断）。
4. 未实测的指标不写入对外材料。

---

## 1. P0 — 核心个人 Agent

**目标**：`pally` CLI 在**纯终端、无 UI、无网络**条件下跑通「说一句话 → 规划 → 请求审批 → 执行 → 审计可查」的完整闭环。

> 本阶段**不建任何 UI**。P0 的验收只用终端完成，这样能保证业务逻辑全部沉在 CLI。

### 1.1 交付物

**A. CLI 本体（`apps/backend`）—— P0 主战场**

| 编号 | 交付物 | 状态 | 验收方式 |
| --- | --- | --- | --- |
| P0.1 | CLI 骨架：子命令（`run`/`task`/`approval`/`audit`/`policy`/`serve`）+ `loop/` 接入 `octet-agent`/`octet-ai` + Task Store（SQLite） | 已完成 | 纯终端可创建、恢复、查询任务 |
| P0.1b | Session 层接入 octet `Session`（JSONL + Pally transcript 侧车 + 崩溃恢复） | 已完成 | 崩溃后从最后提交帧恢复，不重放整轮 |
| P0.2 | 持久化任务状态机 + `waiting_approval` 闸门 | 已完成 | 状态机不可跳过审批态 |
| P0.3 | Policy Engine（R0–R3 分级）+ Approval Service（终端交互式审批） | 已完成 | 参数哈希变化或过期即失效；过期在**执行侧**也复核；工具声明风险是策略**下限**（`evaluate_with_floor`），判定事件带 `policy_version` |
| P0.4 | Tool Registry + 进程内受控工具接口 + 幂等键 | 已完成 | 重试不产生重复副作用；结果未知不盲目重放；参数按工具 schema 校验后才交给 runner |
| P0.5 | Model Gateway（`ModelProvider` 可替换）+ BYOK 配置 | 已完成 | 换一家 provider 不改 Agent Loop |
| P0.6 | Secret Store（OS Keychain）+ 日志脱敏 | 已完成 | 日志无 Key、无正文 |
| P0.7 | Event Store + Audit Log（`event_id`/`seq`/`schema_version`） | 已完成 | `pally audit` 可回溯每个动作到授权记录 |
| P0.8 | 本地 IPC（loopback）+ Typed Client API 契约 v1（从 `src/api/` 导出） | 已完成 | 未监听公网端口（`config.validate()` 拒绝 `0.0.0.0` / `[::]`；UDS 路径已接 0600 socket → loopback TCP）；类型由 Go 生成 |

**B. 展示层（壳 + TSX，无业务逻辑）**

| 编号 | 交付物 | 状态 | 验收方式 |
| --- | --- | --- | --- |
| P0.9 | NSGo 最小 UI：会话、任务、审批卡、设置（`shared/ui/`，导入 `nsh`） | 已完成 | macOS + iOS 跑通与 CLI 相同的闭环（`PallyBridge` 推 snapshot、模块出 `createTask`/`decideApproval` 命令；审批确认走应用内 Kit 弹窗，见 ADR-0035；应用从空状态起步，只显示真实任务与真实连接器数据）；逐项差异见 `shared/ui/COMPAT.md` |
| P0.10 | 宿主壳最小实现：`AppView`(macOS) + `NshAppView`(iOS) 嵌入 + `grantCapabilities` | 已完成 | 首方模块随包内置，不走签名下载；两端同一份最小 grant（`shared/host-capabilities.json`：网络仅放行 `images.unsplash.com` / `tile.openstreetmap.org`、`clipboard` 授给模块，无 loopback / 无 `webview` / 无 `statusBar`） |
| P0.11 | 高风险界面：审批确认 / 密钥设置 | 已完成 | 2026-11-11 按 ADR-0035 调整：审批决定改由应用内 Kit 审批弹窗采集（`ApprovalDialog`，R3 在窗内采集二次认证），模块只发 `decideApproval { id, approved, secondFactor? }` 意图、宿主转发 `/v1/approval/decide`，风险 / 放行 / 哈希复核 / 状态转移仍在 CLI；密钥设置、`grant.*` / `device.*` 仍只由宿主原生界面发起 |

**C. 中转层（`apps/server`，无业务决策）**

| 编号 | 交付物 | 状态 | 验收方式 |
| --- | --- | --- | --- |
| P0.12 | 最小控制面：设备注册 + 连接票据（仅用于把壳接回 CLI） | 已完成 | Relay 不可用时 CLI 本地仍可跑：CLI 本地承载 `devices` 表、短期 HMAC 票据（900 秒、撤销即时生效）与 `POST /v1/auth/ticket`；`apps/server` 提供同形端点（D1 承载，见 P1.1） |
| P0.13 | 模型配置一键导入：Onboarding 独立步骤导入本机 pi / OpenCode / Codex 配置的模型 | 已完成 | `pally model scan/use` 终端可验证；导入后任务免重启换模型（密钥直写 Keychain，结果不含密钥） |

**D. 平台控件（Kit 组件）**：原生顶栏控件、桌面弹窗与发送键统一由 Kit 组件承担，不另立宿主原生控件路径（`shared/ui/COMPAT.md` C-12 / C-29 / C-32 / C-33）。

### 1.2 退出标准（Exit Criteria）

**CLI 层（必须全过）**

- [x] 纯终端、无 UI、无网络环境能完成一次带审批的任务：离线 `faux` provider + 脚本工具调用 → 停在 `waiting_approval`（R2 `shell.exec`）→ `pally approval grant <id>` → 恢复执行 → `succeeded`，审计事件链闭合（approval_requested → state_changed → approval_decided → tool_started/finished → succeeded）。
- [x] 冷启动后未完成任务可恢复，**不盲目重放**未知副作用：运行中崩溃的任务标为 `interrupted` 并告警，需人工 `pally task resume|abandon` 显式决断，未决断前不得进入成功态。
- [x] R2/R3 动作在无授权时必须停在 `waiting_approval`；驳回/过期同样不走执行路径。
- [x] 审批绑定 `action + resource + normalized_parameters_hash + expiry`：参数变化即失效、过期即标记。
- [x] NFR-SEC-2（审批完整性）、NFR-REL-2（任务一致性）跑通专项用例：`approval/mod.rs` 5 项 + `runtime/task.rs` 6 项 + `store` 4 项。

**展示/中转层**

- [x] 卸载所有 UI 后 CLI 能力不降级（`cargo tree -p pally` 的 nsh-\* 依赖数为 0）。
- [x] 断开 server 后 CLI 本地闭环不降级（未配置 `PALLY_RELAY_URL` 时端到端可跑；`serve` 的本地路径不经过 `apps/server`）。
- [x] 本地 API 仅监听 loopback（拒绝 `0.0.0.0`/`[::]`，所有冒烟在 `127.0.0.1` 绑定）。

### 1.3 不在 P0 范围

Relay、托管、跨 Bot、主动服务、多 Agent DAG、**签名下发模块**（P0 只跑首方随包模块）。

---

## 2. P1 — 托管与主动服务

**目标**：从「本地能用」到「跨端可托管 + 可主动提醒」，且成本口径可复算。

### 2.1 交付物

| 编号 | 交付物 | 状态 | 验收方式 |
| --- | --- | --- | --- |
| P1.1 | 控制面：Auth/Account、Device 注册、设备公钥、心跳、连接票据 | 已完成 | 设备可注册、换票、心跳、设置公钥与撤销，撤销即时生效：CLI 与云端同形（register/list/revoke/auth.ticket + `device/heartbeat` + `device/pubkey`），云端 `owner_id` 从 Better Auth 会话绑定并隔离，旧无主行不自动认领；`device.pair/start` 为移动端创建 5 分钟一次性加密邀请，iOS 只经原生界面导入且凭据写 ThisDeviceOnly Keychain；`last_seen` 注册即置、换票与显式心跳刷新（`PRD.md` §6.1），公钥为 64 hex Ed25519；账户登录按 ADR-0015 接入 Better Auth（OAuth + RFC 8628 设备授权码，token 只进 Keychain） |
| P1.2 | 数据面 Relay：出站长连接、加密帧转发、限额、短期凭证 | 已完成 | Relay 不存模型 Key、默认不存会话内容、只见密文：帧协议与 close 语义按 `ADR-0013`（`apps/server/src/tunnel.ts` 的 TunnelDO，每设备一个 SQLite-backed DO + WebSocket Hibernation），CLI 出站端 `relay_agent.rs` 退避重连并转发本进程 loopback IPC；E2E 为 HKDF 根换票下发 + AES-256-GCM 帧体，iOS Relay 请求体与设备票据也端到端加密；限流走 256 在途 + 24 MiB 帧上限（不做主动停读） |
| P1.3 | 连接恢复：`last_acked_seq` 续传 + 退避重连 | 已完成 | 断线重连不丢不重（NFR-REL-1）：`sync_cursors` 表按客户端隔离且跨重启持久，`GET /v1/sync/events` 按全局 `position` 续传，`POST /v1/sync/ack` 只前进（回退 409 `cursor_regressed`、越界 409 `cursor_ahead`、同值重放幂等），Relay 在 agent 重连后重放未响应在途请求 |
| P1.4 | 主动流水线：Source → Normalize → Deduplicate → Classify → Policy → Suggest → Audit → Notify | 已完成 | 外部事件不能直接触发 R2/R3 工具：流水线（`apps/backend/src/proactive.rs`）只把建议写入 `suggestions` 表并记审计，`accept` 才走 `runtime::create_task`，R2+ 照常停审批闸门；Source 可注入（Reminders / Calendar / `mail_watch` 白名单未读邮件），建议卡走 `suggest/list` + `suggest/decide` |
| P1.5 | 免打扰、分级、摘要合并、频率上限 | 已完成 | `[proactive]` 配置项均生效且可验证：`enabled`（默认关）、`poll_interval_secs`、`quiet_hours`（跨午夜窗口，窗口内累积不投递）、`max_notifications_per_hour`（超限记录）、`merge_digest`（同 source 合并为摘要卡）；建议带 Policy 分级与 reason |
| P1.6 | 跨端验收矩阵（iOS / Android / macOS / Windows / Linux / Web，ADR-0038） | 已完成 | 逐交付面 × 六端每格有结论（通过 / 已知差异 / 不支持），见 `MATRIX.md`；未接入端给出接入前提 |
| P1.7 | 成本基线：单用户月成本实测（NFR-COST-1）+ 定价复核 | 进行中 | 成本表可复算、定价不早于成本：`usage_records` 每次模型调用一条（只存数字不落正文），`pally usage --days N` 与 `GET /v1/usage?days=N` 按模型聚合，`pally cost model` 用真实记账 × 用户配置单价；余项为真实 provider 账单、真云 Worker/DO/D1 账单与托管形态开销（三项缺口未补，NFR-COST-1 未验收，定价仍为商业假设） |
| P1.8 | 托管部署（Self-hosted 指南 + Managed 灰度） | 进行中 | 数据导出与迁移可用（NFR-PORT-1）：`pally port export/import`（19 张业务表 JSON 快照，不含模型 Key / `ipc.key` / session JSONL，`--replace` 或合并，文件 0600，快照版本高于本机即拒导）；Self-hosted 步骤见 `DEPLOYMENT.md` §5；计费链路已接（Dodo 托管收银台 + webhook 权益 + CLI 配额闸门，ADR-0016），真实支付联调待商户凭据；余项为 Managed 灰度（托管形态，产品决策） |
| P1.9 | 签名下发：`.nshpkg` 发布链（keygen → certify → publish → revoke）+ 设备端验签 | 进行中 | 可下发一个非关键界面并成功吊销：发布链 `nsh keygen` → `certify` → `publish` → `verify` → `revoke` → 验签报 `revoked`；设备端 macOS `packages.rs` / iOS `TrustedPackages.swift` 接线，离线吊销状态（序列号 + 最高 build）持久化且序列回退即拒；余项为真机装包与吊销演练 |
| P1.10 | 沙箱限额分级（按屏类型设 `Limits` / `NshLimits`） | 已完成 | 按屏类型分档：macOS 主 app 768 MB / 400k 节点、画廊 512 MB / 600k 节点（`apps/host/src/limits.rs`）；iOS 主 app 384 MB / 400k、画廊 256 MB / 600k + 3s 调用预算（`HomeViewController` / `GalleryViewController`）。超限由 NSGo 引擎按自身语义终止或报错，壳不做降级猜测；档位有单测护栏（`tiers_are_ordered_and_sane`）；限额只影响沙箱资源，不参与业务判定。任务侧另有 `max_steps`（默认 24）与 `task_timeout_secs`（默认 900）上限，超限由运行时把任务转 `failed` / `timed_out` |
| P1.11 | 插件边界（ADR-0014）已下线；仓库转闭源见 ADR-0016 | 已下线 | 「开源核心零收费代码」约束撤销，商业代码直接进主仓；**插件挂点已随 ADR-0014 下线**（不再提供用量汇 / 准入 / 工具 / Source / `/v1/x/<id>` 端点 / `pally x <id>` / 生命周期 / 功能开关），能力扩展只走 `rpi` 生态扩展与 MCP；`src/plugin/` 代码待清理。原记录），`API_VERSION` 不等即启动失败、`config.toml` `[plugins] disabled` 生效、`GET /v1/plugins` 只影响展示；不变量见 `PERMISSIONS.md` §13。支付通道定 **Dodo Payments**：`apps/server/src/billing.ts`（checkout 跳转 / Standard Webhooks 验签 / entitlements）+ D1 `billing_orders`/`billing_entitlements`（按邮箱对齐账户）；CLI 不碰动钱端点。**余项**：Dodo 商户账户与 Payment Link 创建、`wrangler secret put DODO_WEBHOOK_SECRET`、真实支付联调（人工） |
| P1.12 | 外围连接器：天气 / 健康 / 音乐 / 便签 / 相册 / 消费 / 心情的真实数据源 | 进行中（天气 / 照片 / 音乐 / 备忘录 / 提醒 / 日历 / 心情←HRV / 静息心率 / 睡眠 / 消费已落） | 2026-11-05 按人工指示定形「**按需取**」：内建工具只在用户让助理查时发起一次只读读取，无后台轮询、无首页卡数据源（卡仍不展示，C-70）。已落：照片 / 音乐 / 备忘录连接器读、`photos_recent` / `music_now_playing` / `notes_list`（Apple 连接器，AppleScript 方案与 mail/calendar 同族，映射 `connector.read`=R1 自动放行留审计；照片只取元数据文件名+库总数——Photos 接口逐项访问实测 ~0.6–0.9 秒/项且 `whose date` 报 -1700，已如实取舍）、`mood_check`（心情 ← HRV：iOS 壳 `HealthSync` 经 HealthKit 授权读取近 30 天 SDNN、每小时节流推 `POST /v1/connector/health/sync`（原生专用）入 `health_samples`（v16）；工具对照个人基线给三档参考并强制免责声明——HRV 不是情绪测量；consent-first，只在设置开「Apple 健康」才请求授权）。实测：迁移实库副本/全新库两态收敛 v16、端点校验（越界值 / 缺原生头拒收）、7 条样本入库 → 工具给出真实基线分析。`spend_log` / `spend_summary`（消费，2026-11-05 追加）：账本内容全部来自**用户在会话里发的账单**（产品拍板「用户发账单」），模型提取后记账——`spend_records`（v17）、`spend.log`/`spend.read`=R1；金额限 `(0, 1e6]`、日期 `YYYY-MM-DD` 解析失败如实报错；实测真记账 → 汇总（分类小计/最大单笔）与两条拒绝路径。健康摄取口语义=「苹果健康聚合」而非 Apple 专属（2026-11-05 人工点拨）：佳明/Polar/Zepp 等经各自官方 App 的「同步到苹果健康」开关即进现有管线（零代码），`health_samples` 表本身来源无关；各厂商直连（Garmin Connect API 是合作制、第三方非官方库不稳）不做，等真需求。非苹果来源的第二条摄取路已落：`health_import`（CSV 文件导入，路径限 work_dir、`health.write`=R1，策略对 work_dir 外路径另抬 R2）——用户把佳明/华米等导出的 CSV 丢给助理即入库。**静息心率 / 睡眠已扩进同一管线（2026-11-06）**：`health_samples` v18 重建为主键 `(metric, recorded_at)` + 通用 `value` 列（存量行归属 `hrv_sdnn`），端点 `health/sync` 收 `metric` 并按指标校验范围（`resting_hr` 20–250 bpm、`sleep_minutes` 1–1440 分钟，缺省仍兼容旧壳的 HRV 推送），iOS 壳三类指标各推一次——睡眠把分期样本归并成会话（相邻睡着段间隔 ≤2 小时视为同一晚、只数睡着段、时间戳取会话结束），新增 `heart_rate_check` / `sleep_check` 两工具（`connector.read`=R1，与 `mood_check` 同口径对照个人基线给参考），`health_import` 加 `metric` 参数进同一张表。**提醒 / 日历按需读 + 受控写（2026-11-10）**：`reminders_list` / `calendar_today`（`connector.read`=R1）+ `reminder_add`（`connector.write`）/ `calendar_add`（`calendar.write`，R2 逐次审批、`retryable=false` 走 G-3）——BASE_RULES 的两个连接器写槽位首次有工具使用；全部过 `ConnectorGate`（设置里没连接就拿不到工具），写参数 ISO 8601 解析失败如实报错，目标列表/日历缺省取第一个并在结果回显实际写入目标，AppleScript 日期用 `current date` 逐分量赋值避开 locale 解析。**余项**：FIT 文件解析（fitparser 0.12 能解 HRV 消息，但 RR 间隔无独立时间戳、需按文件内 timestamp 消息重建绝对时间——待拿到真实厂商导出文件再对齐）；播放控制类动作（如切歌）属写操作另议 |
| P1.13 | 每个助理独立模型（模型 Profile） | 已完成（待人工验收） | 对话页助理卡片里可查看与切换该助理用的模型：`model_profiles` 表（v19，id 复用导入候选 id）+ Key 按档案进 Keychain 具名条目 `model-api-key:<profile_id>`（`Store::open_named`，连接器凭据同机制）；指派存壳侧 Bot（`pally.bots` 的 `model` 字段），任务创建时经 `task.create` / `task.run` / `task.chat` 的 `model_profile` 钉扎到 `tasks.model_profile`，`run_task` / `continue_task`（含排队消息递归续跑）按它解析——profile 不存在或缺 Key 显式失败不回落；`GET /v1/model/profiles`（需鉴权不含密钥）；`model.import.apply` 总是建档，`set_default` 缺省 `true` 保持引导流程原行为、`false` 只建档不动全局。未指派任务走全局默认，解析路径与历史零差异。iOS 桥已透传 `modelProfiles`；余项：手动 BYOK 建档未做（只从本机导入配置建档） |
| P1.14 | 天气走结构化消息（ADR-0018 / ADR-0022） | 已完成（行为口径见 ADR-0022） | 判据：模型在回答末尾只写请求形状的 `weather` 围栏（`{"city","days"}`），CLI 在结果落库前用 Open-Meteo 确定性补全成完整 `WeatherView`（本机城市表兜底地理编码，ADR-0021）；模块解析为正文 + `kind:"weather"` 消息（ready 态、带 `data`），由首方 `WeatherCard` 渲染。**仍无专用天气工具 / `/v1/weather` 端点 / 桥命令**（ADR-0020 D1 有效）；模型不生成任何 UI 程序。取不到就如实说明，不补数 |
| P1.15 | 产物预览（ADR-0018） | 已完成（两端运行行为待验收） | 判据：任务交付的 `.html` / `.htm` 文件在「资源」页可点 → 发 `previewArtifact { path }` → 宿主原生 WKWebView 打开（macOS 独立窗口、iOS 模态）。宿主校验四件：绝对路径 canonicalize 后落在 `GET /v1/resources` 的 `data.storage.work_dir` 内、普通文件、扩展名 `.html`/`.htm`、≤ 20 MiB；失败只记日志。载入只授予该文件所在目录读权限，`WKNavigationDelegate` 拒绝一切非 `file:` 导航；预览页与 CLI / NSGo 沙箱隔离。`shared/host-capabilities.json` 不改，模块仍无 `webview` |
| P1.16 | 本地 dev server 预览（ADR-0018） | 已完成（两端运行行为待验收） | 判据：任务最终回复给出回环 dev server URL → `GET /v1/deliverables` 的 `dev_servers` 列出 → 「资源」页点开 → 发 `previewArtifact { url }` → 宿主原生 WKWebView 载入。URL 闸门两端同构：`http` + 字面回环地址 `127.0.0.1` / `[::1]` + 显式端口（1–65535）、无 userinfo；导航只放行同 origin。dev server 由 agent 经 bash 启动，CLI 不托管进程；模块仍无 `webview` 能力，预览页不携带 token |
| P1.17 | 会话富卡片（ADR-0022） | 已完成（待人工验收） | 判据：任务结果里的 `map` / `stock` / `event` / `calendar` / `boarding` / `receipt` / `heart` / `focus` 围栏被 UI 严格解析为 `kind:"card"` 消息并渲染对应套件组件。地图（OSM Nominatim）与股市（Yahoo Finance chart）由 CLI 在落库前确定性补全，失败如实说明；日程 / 活动 / 登机牌 / 小票 / 心率只认真实来源，专注只带分钟数。地图底图瓦片放行 `tile.openstreetmap.org`；无新增工具 / 端点 / 桥命令 |

| P1.18 | Bot 头像换手绘 2D 动物（ADR-0027） | 已完成（待人工验收） | 判据：`Look` 仍为 `{ entity, color }`，头像由 `avatars/species.ts`（29 只参数化物种表）+ `avatars/painter.tsx`（Canvas 2D 正脸手绘：圆形底板氛围色混入、耳朵 / 物种特征 / 点眼瞳孔微朝右 / 鼻嘴腮红）绘制；眨眼与思考浮动走 AnimatedValue 原生通道，只在侧栏与聊天 typing 行启用，消息流静态。3D 烘焙管线（bake 脚本 + vendor + data.ts ≈2.2MB）整体删除；EntityPicker / 画廊 OwAvatar 条目 / Look 迁移语义不变。验证：`nsh check ui` / `nsh check gallery` 通过；观感逐只人工过目（物种表纯数据、一行级微调） |
| P1.19 | 语音识别（原云端多 Provider，ADR-0024 已改为平台原生） | 已取消：云端识别管线与 8 条 `/v1/asr/*` 端点已删除，契约升 `v4` | 不交付：识别改由平台原生能力承担（ADR-0024）。`apps/backend/src/asr/` 与 `config.toml` 的 `[asr]` 段已移除（老段加载时被忽略）；Keychain 里既有的 `asr-api-key:<provider>` 条目**待定、尚未清理**；两端壳的系统识别改造属后续交付物（编号待定） |
| P1.20 | 助理头像改 GrokBot 表情脸（ADR-0027） | 已完成（待人工验收） | 判据：`Look` 为 `{ face, expression }`——12 张空白脸肖像之一 + 20 套保留眼廓（原站 25 套剔除 03 / 09 / 11 / 12 / 21，标签保原序号）；`shared/components/src/kit/grok-face.tsx` 用 Canvas 绘制并按肖像脸框仿射落位，`Avatar` 保持 `<Avatar look size>`；新建助理与引导页都只用 `FacePicker`（表情取默认值，不在创建时选）；存量 `{ entity, color }` 按 `entity/color/shape/face` 拼串哈希确定性迁移，`Avatar` 二次兜底；动物物种表 / painter / EntityPicker / CustomColorPicker 删除，头像无动画。验证：`nsh check`（shared/ui、gallery）与 `nsh build`（12 张肖像入包）通过；观感留人工验收 |
| P1.21 | 桌面宿主完善：通知 / 托盘 / 单实例 / 窗口记忆 / `openExternal` | 已完成（待人工验收） | 判据：原生通知只展示 CLI 事实（待审批 / 任务中断 / 终态，任务标题可出现）；Dock 徽标与菜单栏计数 = 待审批 + `interrupted`；关窗驻留菜单栏、Dock 重开、托盘退出；单实例 flock + 激活已有实例；窗口位置跨启动记忆；模块外链改走宿主 `openExternal`（scheme 白名单，模块不再声明 `openUrl`）。验证：`cargo check` / desktop 单测 / `observe-bridge.sh`；通知与托盘观感留人工 |
| P1.22 | 主动通知 feed（CLI `notifications` 表 + 端点 + 桌面消费） | 已完成（待人工验收） | 判据：`notifications`（v20）按免打扰窗口与每小时上限写入；`GET /v1/notifications/pending` / `POST /v1/notifications/ack` 原生专用；桌面快照第 13 段消费并弹通知、ack 幂等。建议通知正文只写「新建议 / 来源」，不落邮件正文；免打扰结束后下一轮补发 |
| P1.23 | 桌面应用更新 | 已取消（改用平台官方更新渠道，不引入第三方更新框架；ADR-0028 已下线） | 不交付：签名 / 公证后由官网与商店分发。代码里的 Sparkle 接线（`fetch-sparkle.sh`、`updater.rs`、`make-app.sh` 的 framework 拷贝、`release.sh` 的 appcast / `sign_update`）待清理移除 |
| P1.24 | 跨 agent skill / MCP 迁移（扫描 + 软连接 / 配置合并） | 已完成 | 判据：`pally import scan` 只读扫描 Claude Code / Codex / Gemini / opencode / Cursor / `~/.agents/skills` 的 SKILL.md 技能与各 agent 的 MCP 配置，结果不含密钥值（只有 `has_secret`）；`pally import apply <id>` 技能软连接进 `<data_dir>/skills/`（源 canonicalize、只增不覆盖），MCP 合并进 `mcp.json`（同名不覆盖，密钥从源重读直写不过 UI）；端点 `GET /v1/import/scan` / `POST /v1/import/apply` 原生专用（`API_SPEC.md` §6.3.7b）；目录技能进 `skills.list` 且随任务注入提示词（frontmatter 剥离），`skills.remove` 只解 Pally 建的软连接。终端 + loopback API 实测：去重 / 已装识别 / 不覆盖 / 原生头 403 闸门均通过；设置页接入为余项 |
| P1.25 | 助理长期记忆（`memories` 表 v21 用户级 + `memory_save`/`memory_search`/`memory_delete` 工具 R1 + `AGENT_RULES` 提取引导；v23 FTS trigram 检索 + v24 治理列 + 接任务自动注入） | 已完成（待人工验收） | 判据：模型在对话里对「以后还会有用」的用户事实主动存取（不存闲聊与敏感凭据）；中文子串检索可命中——≥3 字查询走 FTS5 trigram（bm25 排序，中文子串语义），短查询回落 LIKE，同内容重存幂等（只刷新时间戳）；接任务时 `memory_scan_terms` 自动检索 top 3 注入「相关长期记忆」段（首跑与续跑同口径，零命中不加段）；`memory_invalidate`（v24 `invalid_at`）把过时记忆标记失效，检索与注入不再返回。全部本库，不出本机（NFR-PRIV-1）。验证：`cargo test` / 新增单测（FTS 命中与索引同步、扫描排序、失效隐藏、注入段）；提取质量与注入观感留人工。余项：语义检索（sqlite-vec + embedding）、按助理分域、会话页记忆管理入口 |
| P1.26 | 助理 Soul：按助理人格底稿（`souls` 表 v22 + 提示词注入 + `soul_note` 自进化工具 + UI 创建/编辑；supersede 替换 + 4000 字上限 + `pally bot` 卡片导入导出） | 已完成（待人工验收） | 判据：每个助理可有独立人格底稿——新建助理时填写、设置里可整段编辑（经桥 `soulGet`/`soulSet` 现取真源）；run 时按任务标题前缀注入「## 你的 Soul」段（首跑与续跑同口径）；模型收到风格反馈经 `soul_note` 自我追加（R1 留审计，AGENT_RULES 引导并要求告知用户），与旧条目矛盾时经 `replaces` 原地作废（supersede，不留矛盾两条）；全文超 4000 字拒绝写入提示合并；`pally bot export|import` 与 Character Card V3 JSON 互换（纯文本字段子集，`name` 以 bot_id 占位）。全部本库（NFR-PRIV-1）。验证：`cargo test` / 新增单测（替换 + 上限）；人格观感与自进化质量留人工。余项：技能自写、会话页 Soul 查看、iOS 桥 `soulGet`/`soulSet` 透传（COMPAT C-107） |
| P1.27 | 任务后反思提案流（自进化第三级：`reflection.rs` 失败复盘 → `suggestions` 人审 → 采纳应用） | 已完成（待人工验收） | 判据：任务转 `failed` 时后台一次 `complete_once` 轻量复盘（faux/离线/无 Key 静默跳过，绝不影响主流程），产出 0–2 条候选（`soul: `/`memory: ` 行，无归属 bot 的 soul 候选丢弃）落 `suggestions`（source=`reflection:soul|memory`，24h 预算 3 条，`seen_sources` 去重）；`POST /v1/suggest/decide` 对 reflection 来源 accept 时直接应用 `soul_append`/`memory_save`、不建任务——未经人审的持久事实不自动注入（注入前必经人审）。验证：`cargo test` / 新增单测（解析 + faux 端到端落库 + 预算封顶）；反思质量留人工。余项：技能自写（OpenClaw Skill Workshop 式提案流）、会话页反思提案入口（现有建议卡通用渲染，零 UI 改动即可用） |
| P1.28 | 双 Agent 主 Bot：前台 Chat Agent + 后台 Agentic Agent（ADR-0033） | 已恢复生效（曾被 P1.32/ADR-0040 收敛，ADR-0045 恢复；见 P1.64） | 原判据：`POST /v1/chat/send` 发消息**先有即时回应**（前台短回合，响应带当场回复，至多等 8s）；插话**句句有回响**（双写后台 Queue + 前台 Steering，`agent_steer` 把排队消息注入当前执行、`agent_cancel` 取消，均 R1 留审计落在焦点任务）；后台任务**永不直接回复用户**（每轮 `set_result` 经通知通道转达，前台可用 `{{report}}` 原文转发卡片围栏；Chat 模型失败确定性回落原文直达）；进度跟进 Tick（30s×2ⁿ ≤4 次，`[chat].tick_secs=0` 关）；`chat_messages` 表 v25 + `GET /v1/chat/messages` + `sync/latest` 复合游标 + 桌面 `chatSend`/`chatMessages`/快照第 14 键（COMPAT C-113）；iOS 不动走 `/v1/task/chat`（契约只增不改）。验证：`cargo clippy` / `cargo check`（cli+desktop）/ `nsh check ui` / 隔离 `--offline` serve 冒烟；steering 晋升真实链路与手感留人工（faux 不主动调工具）。余项：流式增量（SSE）、后台中途主动汇报工具、审批闸门触发前台回合、iOS 接线 |

| P1.29 | 项目（个人工作区）：任务作用域 + 共享上下文 + 看板（ADR-0034） | 已完成（终端实测；壳侧未接） | 判据：任务创建时**确定性**归属项目（显式 `--project` → 工作目录所属 `root_dir` 最具体者 → 无归属；钉扎在 `tasks.project_id`，之后不随 cwd 变）；`projects` / `project_docs`（v26，同标题覆盖、单条 8 000 字上限）注入项目内每个执行任务的提示词（`project::context_block`，「## 项目：…（共享上下文）」段，总量截 12 000 字；首跑与续跑同口径，前台 Chat Agent 不注入）；写入口两个——人 `pally project doc set|list|rm`、模型 `project_note`（R1 / `project.write`，经 `GuardedRunner` 全管线）；看板 `pally project board` 与 `GET /v1/project/board` 复用既有状态与 DAG 事实，**不改状态机、不加项目级并发 / 预算、不新增委派能力**；契约 v2 加法（`project.*` 8 端点 + `TaskView.project` + 四个创建入口的 `project` 字段），快照只增行；`projects` / `project_docs` 进 `pally port` 导出（19 张表）。实测：终端全流程（新建 / 文档 / 自动归属 / 看板 / 移入移出 / 归档 / `pally tool project_note` 审计可见 `project.write` R1）；`pally serve` + curl 逐端点通了 |
| P1.31 | Craft：模型现写的小应用（原 TSX 形态，ADR-0037） | 已取消：形态改为网页（ADR-0037 新结论），交付物按新形态重排、编号待定 | 原判据（`nsh-bundler` 编译 TSX → 原地加载 ES module）不再维护；代码仍留在 `apps/backend/src/craft/` 与 `apps/host/src/craft.rs`，随改造清理或改写。新形态的验收项：会话内卡片 → 宿主 WebView 打开本地页面、零凭据 / 零回环 / 零远程资源、移动端产物落地通道 |
| P1.32 | 主 Bot 收敛：单前台 Agent + `task_send` 派发工具（ADR-0040，取代 P1.28） | 已被 P1.64 取代（ADR-0045 恢复双 Agent） | 判据：`POST /v1/chat/send` 前台直接回答（纯问答**一消息一模型调用**，零后台派发）；派发由前台模型调 `task_send {message, task_id?}`——无 id 新建任务开跑、running steering 注入（通道不在回落排队，绝不丢消息）、queued 排队、闸门态拒绝、终态报错；`agent_cancel` 参数化取消；chat 级工具经 `ChatToolRunner` → `Executor::execute_chat_tool`（策略 R1 下限 `task.dispatch`、幂等、审计落 `chat:<bot>` 伪 id，无审批分叉）；后台任务**终态产出懒投递**——`record_bot_event` 落 event 行（成功 / 失败 / 超时 / 取消 / 中断 / 拒绝全覆盖，只服务 `bot:` 前缀任务），下次开口经历史自然带上，不触发回合；`{{report}}` / 每轮 Round 通知 / Tick 回合 / REPORT_ADDENDUM / `round_tx` 全删；确定性直派（`dispatch_chat` + `classify_message`）只剩 iOS `/v1/task/chat` 与 `--offline` faux 冒烟；离线跳过任务命名（Keychain 挂死规避）；A2UI 流式回执生产绑 `chat:<bot>` 伪 owner。验证：`cargo test` 全绿 / 契约 fixture 重生成（`chat.send.stream` 等路由补进骨架）/ 隔离 `--offline` serve 冒烟（直派 → succeeded → event 行实测）；`task_send` 真实调用链与 steering 手感留人工（faux 不主动调工具） |
| P1.30 | 会话 Mermaid 图表（ADR-0018） | 已完成（待人工验收） | 判据：任务结果里的 ```mermaid 围栏被 UI 严格解析为 `kind:"card"`（`parseMermaid()`：非 JSON、首行图类型头、≤ 32 KiB，非法整段回落正文）并渲染 `MermaidDiagram`。桌面宿主注册 `PallyDiagram`（WKWebView + vendored Pele 1.13.0 MIT 同步渲染 SVG，页面零网络）；能力探针合并到 `probe.rs` 报全部组件；`MermaidDiagram` 优先走 `kit-mermaid.ts`（flowchart / sequenceDiagram / pie 解析成图模型后经 `Canvas` 原生绘制，不经过 WebView）；其余图类型在桌面宿主仍由 `PallyDiagram` 渲染，无宿主时代码块兜底；渲染失败显示 Pele 报错文案。`AGENT_RULES` 增「## 图表」段引导模型产围栏；CLI 不参与补全（图表无外部数据源）；无新增工具 / 端点 / 桥命令 |
| P1.33 | 通讯连接器多平台：钉钉 / 微信 / 企业微信 / Slack | 钉钉 / 微信已实现（真实链路待人工验收）；企业微信 / Slack 后置 | **钉钉已接**（扫码 + 手填，与飞书同构，2026-11-15）：注册走 `oapi.dingtalk.com/app/registration` device flow（init→begin→poll，自写约百行，参考 openclaw-channel-dingtalk / AstrBot 的跨语言实现，落 `im/dingtalk.rs`）；收消息只有 Stream Mode 长连接一条路（机器人无 REST 拉消息 API）——`gateway/connections/open` 取 wss+ticket、CALLBACK 帧 `data` 为 JSON 字符串、10s 内回 ACK（回显 messageId）、WS Ping 保活、SYSTEM `disconnect` 退避重连；发送走 OpenAPI（`oauth2/accessToken` + 单聊 `oToMessages/batchSend` / 群聊 `groupMessages/send`）。会话列表无 API：CLI 进程内缓存（`Chat.cached=true`，重启清空）。限制：扫码授权页模板钉在钉钉服务端注册的 source（现仅 openClaw，功能不受影响；自有品牌页需一次性申请）。契约已泛化（v4 内加法）：请求体可选 `provider`（缺省 feishu）、status 新增 `providers` 数组、`im.json` 升 v1 按 provider 分槽（读 v0 迁移）、Keychain `im-dingtalk:<app_key>`、通讯页 provider 选择。**下一轮企业微信**：无扫码创建（BotID/Secret 管理后台手动拿），官方最简路径 = 智能机器人 WebSocket 长连接（`wss://openws.work.weixin.qq.com`，`aibot_subscribe` 帧 `bot_id`+`secret` 订阅鉴权，纯 JSON 帧无消息级加解密、30s 心跳、`aibot_msg_callback` / `aibot_respond_msg` 透传回调 req_id、支持流式回复与 `aibot_send_msg` 主动推送，官方文档 developer.work.weixin.qq.com/document/path/101463）；这条路径经企微「微信插件」可达个人微信——即「扫码绑定的微信 bot」的实际形态。**Slack**：无 device flow，Socket Mode 的 app-level token（`xapp-`）必须控制台手动生成，只能半自动（OAuth 浏览器授权拿 bot token + 手动 app-level token），UX 低一档。**微信已接（2026-11-15，前轮「个人微信不做」结论作废——事实变化）**：2026-03-22 微信官方上线「ClawBot」插件，个人微信经腾讯微信团队维护的 `@tencent-weixin/openclaw-weixin` 插件（**iLink 官方协议**，非逆向、不封号）把 AI 助手接入为「微信 ClawBot」联系人。协议对拍该插件 npm 包 2.4.10（dist 带 sourcemap）自写 Go 实现（`im/wechat.rs`）：扫码登录 `get_bot_qrcode?bot_type=3` → `get_qrcode_status` 长轮询（wait/scaned/need_verifycode/expired 自动换码/binded_redirect/scaned_but_redirect 换轮询域/confirmed 回 `bot_token`/`ilink_bot_id`/`baseurl`；need_verifycode 时 UI 回填手机上显示的数字，新端点 `/v1/im/scan/verify`）；收 `getupdates` 35s 长轮询（游标按 bot 落盘断点续收，`ret=-14`=token 失效），发 `sendmessage`（`context_token` 回显最近一条入站消息）；请求头 `iLink-App-Id: bot` + 版本编码 + `AuthorizationType: ilink_bot_token`，`base_info.channel_version` 跟随官方插件版本（服务端校验），`bot_agent` 固定 OpenClaw（与钉钉授权页钉 openClaw 同理：通道只对官方客户端口径开放）。通讯页改**平台卡片**（与应用页同语言，点「连接」开扫码弹窗、已连接「进入会话」）；官方限制：仅私信、不支持转发、下行 24h 窗口、协议不含昵称，媒体本轮占位 |

| P1.34 | 插件宿主交互面：ask_user / delegate_task 接通 | 已下线 | **已随 ADR-0046 下线**（插件宿主移除）：原 `ActionBridge` 接线：`engine::build_action_bridge` 在 serve 主路径构造会话级 bridge + `UiDialogMailbox`，loader 把 bridge 按插件作用域分发（`PluginToolHandle.runtime_handle` 由此赋值）；插件工具改 **per-task 适配器**（`plugin_runners_for` 注入 cwd/sessionId，与 `ToolExecutionScope` 的 execution context 对齐 delegate_task 的 fail-closed 校验）。`ask_user` 经 bridge 自带邮箱：`/v1/ask/pending` + `/v1/ask/answer` 两条新端点（契约只增，CONTRACT_VERSION 不变），桌面 / iOS 桥命令 `askAnswer` + snapshot `asks` 节，会话里渲染提问卡（selector / 多选 / input）；工具调用阻塞至插件超时。`delegate_task` 经 `PallyActionHost::child_agent`（start/poll/cancel/dispose 四 op 转发 `ActionSink`）：子任务是**真实任务行**（`bot:<id>:[委派·<role>] …`，复用 `task_send` 派发路径），完成后经 `record_bot_event` 回流 feed；同一回合多个调用经 rpi loop 并行批次（默认 `Parallel`）**并发执行，即子代理并行**；`websearch` 插件同轮移除（外部检索走 MCP，ADR-0012）。`AGENT_RULES` 增 ask_user / delegate_task 指引；`rpi-permissions` 插件移除（职责并入 Policy Engine），`fs.write`/`fs.edit` 抬 R2 对齐官方 `rpi-permission-gate` 的逐次确认语义（gate 本体不装，见 PERMISSIONS.md §4.2）；真实扫码到弹卡与子任务回报链路待人工验收 |
| P1.35 | 定位能力：助理按需取一次当前位置（ADR-0043 + ADR-0044） | 已完成（待人工验收） | 判据：`location_current` 工具（`tools/location.rs`，动作 `location.read`=R1 自动放行留审计）落一条待满足请求，宿主在 2s 轮询里看到（`GET /v1/connector/location/pending`，原生专用）就取一次位，经 `POST /v1/connector/location/fix`（原生专用）回传——桌面壳 CoreLocation / iOS 壳 CLLocationManager；**系统授权框由工具请求按需触发**（ADR-0044）：系统尚未授权时直接弹原生框，同意即取位、拒绝如实回；设置里的「位置」是总开关、默认开、只作显式关闭用（关掉后不取位也不弹框）。**按需取位、不跟踪**：没有请求时不取位、不留位置历史。失败如实回码（`not_enabled` = 显式关了总开关 / `denied` = 授权被拒或弹框超时 / `unavailable`），宿主没回话 15s 超时也如实说，不用 IP / 时区编坐标。验证：隔离 `--offline` serve + 冒充宿主 curl 全链路（pending 空 → 起任务 → 1 拍内看到请求 → 回传 `accepted:true` → 重复回传 `accepted:false` → 坏坐标 / 未知码 400 → 缺原生头 403 → 工具拿到「纬度 31.230416，经度 121.473701（精度约 35 米）」），三条失败码文案与 15s 超时文案实测；iOS 壳 `xcodebuild`（arm64 模拟器）编译通过。**待人工**：全新安装不碰开关 → 让助理问位置 → 系统弹授权框 → 允许后看坐标与天气 / 地图卡；拒绝后 App 内不再重弹；显式关总开关后不弹框；macOS 侧 TCC 需要签名的 .app（开发态 ad-hoc 可能不弹授权框，见 ACCEPTANCE-RUNBOOK） |
| P1.36 | 会话计算卡扩充批（五张）：颜色对比度 / 1RM / 宏量分配 / IPv4 子网 / 回本估算 | 已完成（待人工验收） | 判据：`contrast` / `onerepmax` / `macros` / `subnet` / `roi` 五张新围栏走既有卡片管线（`chat.rs` 围栏白名单 → `card-directive` 解析 → kit 组件渲染），输入只认用户原话，**派生值由 UI 确定性推算、模型写了整卡拒绝**——对比度与 AA / AAA 按 WCAG 相对亮度、1RM 与训练表按 Brzycki、蛋白 / 脂肪 / 碳水按体重与目标拆、网络 / 广播 / 可用主机数按位运算、回本月份与各年回报率按线性口径；`AGENT_RULES` 同步引导。无新增工具 / 端点 / 桥命令；全量围栏清单以 `AGENT_RUNTIME.md` 为准（COMPAT C-81）。验证：`nsh test` 五卡「围栏解析与确定性派生」专项通过 + 围栏白名单防漂移比对 |
| P1.37 | 卡片同义合并（第 1 批）：同一个意思的多张卡收成一个卡型，旧围栏名保留为别名 | 已完成（待人工验收） | 判据：七组合并——对比 / 决策 / 评分 → `rank`、房贷 / 分期 → `debt`、分账 / 小费 → `bill`、倒数日 / 日期间隔 / 周数 → `date`、换算 / Base64 / 进制 / 中文数字 / 时间戳 → `rep`、税后 / 时薪 / 加班 → `pay`、涂料 / 瓷砖 → `material`（`data.variant` 区分档）；历史 `task.result` 用旧围栏名仍解析成卡、不回落正文。侧栏 `preview()` 按消息对象 WeakMap 缓存（长会话刷新不再重跑全部卡片的分支），文本转写（`card-text.ts`）按合并卡共一个入口（COMPAT C-142）。验证：`nsh test` 全过，三处旧卡型名期望已改按合并卡断言（`convert`→`rep`、`hourly`/`overtime`→`pay`、`tile`→`material`） |
| P1.38 | 卡片索引搜索 | 已完成（待人工验收） | 判据：会话页顶栏卡片索引面板带搜索框，摘要与卡型名同权匹配（无命中给一行空态），点面板外 / 关闭钮 / 跳到卡片都收起并清词，切会话重置（`Chat.tsx` `indexQuery`；行为口径见 `AGENT_RUNTIME.md` 卡片索引段）。验证：无自动化专项（纯壳内面板交互；ui.test 的卡片索引专项只覆盖数据层 alias），2026-11-18 复跑 ui 49 项全绿无回归 |
| P1.39 | 画廊：卡片规格档位（小 2×2 / 中 4×2）+ 三件复刻组件（行李箱 / 磁带机 / 复古收音机） | 已完成（待人工验收） | 判据：卡片页「示例」上方档位钮**只约束示例宽度**、不裁内容——卡片接 `size` 自己重排（`TodoCard` / `CountdownCard` 已接：小档收紧字号与内边距、少露几项，中档整宽改横排；其余逐张接），档位只在 `apps/gallery/src/card-size.tsx` 一处定义；复刻人工提供原型三件并登记演示页与 COMPAT（行李箱尺寸选择 C-139 / 磁带播放卡 C-140 / 复古收音机 C-141）。验证：档位钮入版后 ActionNode / MagneticSelect / StepPlayer / WeatherCard / BoardingPass 五个演示页测试定位与等待已同步，gallery `nsh check` / `nsh test` 全过 |
| P1.40 | 会话 feed 增量消费按正文变化重放（修「发了消息，对话里不显示回复」，2026-11-17 人工报） | 已完成（待人工验收） | 判据：壳侧消费不再只按 `seq > 游标` 判新——`src/chat-feed.ts` 的 `selectChatRowsToApply` 除新行外，把正文相对上次应用快照有变化的旧行也重放（A2UI 流回合的 feed 行是「回合开始即插空行、正文随帧原地 UPDATE、seq 不变」，游标一旦越过在途回合的占位行，完成后的正文就永远到不了）；从未记录过正文的旧行（上游历史 / 旧版本按旧逻辑跳过）补放一次；应用按稳定 id 幂等原位更新，不会重复（`App.tsx` `consumedRowTexts`）。CLI 侧 `store::chat_assistant_since` 的快照拉取（`after ≤ 0`，桌面桥 `?limit=50`）改回**最近 limit 条**（倒序取窗再正序输出）——原正序截断会让会话超过 limit 后壳永远看不到新回复；`after > 0` 增量分页语义不变。契约口径已写进 `API_SPEC.md`（无 after 回最近 limit 条；`seq ≤ 游标` 但正文有变化的行要重放应用）。验证：a2ui.test 新增 `selectChatRowsToApply` 专项（新行 / 越过游标的正文变化行 / 已见正文不变不重放 / 未见过旧行补放）；`cargo test -p pally`（211 单测 + 29 集成契约）/ `nsh test` 49 项 / gallery 22 项全过；真实链路发消息出回复留人工 |
| P1.41 | 卡片分类体系：应用内卡片一览页与画廊侧栏按同一六组口径分组 | 已完成（待人工验收） | 判据：六场景组（日程与效率 / 财务与消费 / 生活与出行 / 健康与运动 / 学习与开发 / 决策与通用）落两处——应用内「卡片」一览页（`CardsGallery`：段标题带图标与计数、可折叠收起；合并卡的同义形态收进一张卡样，Tabs 切档对照）与画廊侧栏（`nav.ts` `CATEGORY_NAV` 场景分组 + `Sidebar.tsx` 分组折叠）。搜索无命中给空态的行为不变。验证：`nsh test`（ui 49 / gallery 22）全过；分组归属与折叠手感留人工 |
| P1.42 | 卡片多档设计变体（第 1 批 13 张，variant 1–3） | 已完成（待人工验收） | 判据：`bmi / budget / countdown / datediff / eta / expense / fx / habit / meeting / month / timeline / weeknum / worldclock` 十三张卡各接三档设计（`variant` 1 = 默认，画廊页并排比对——倒数日 1 深色巨字 / 2 撕页日历 / 3 柔和读数，时区 1 深色时刻表 / 2 三栏对照 / 3 表盘对照，时间线 1 深色轨道 / 2 横向步进 / 3 变更日志）；**围栏不收 variant**——模型不感知设计档，应用里恒为 1 档，档位只进画廊比对与后续选型。无新增工具 / 端点 / 桥命令。验证：`nsh test`（ui 49 / gallery 22）全过；三档观感逐张人工过目 |
| P1.43 | 卡样文案口径收口：脚注按需显示 + 画廊单一示例页不再显示描述行 | 已完成（待人工验收） | 判据：卡组件的脚注段改按需渲染——模型没写 note 就不显示内置口径说明（80 个 kit 卡组件已改，不再整批落「××来自你的原话 · 派生由界面算」缺省文案）；画廊页名下的描述行只在多档变体页显示（`demos.tsx` `MULTI_VARIANT_DEMOS` 白名单 + `demoHasVariants`，单一示例页描述与示例重复，2026-11-17 人工指示），新增多档示例要同步白名单。验证：`nsh test`（ui 49 / gallery 22）全过；文案显隐观感留人工 |
| P1.44 | 侧栏账户菜单与设备配对入口 | 已完成（待人工验收） | 判据：侧栏底部头像改为「账户菜单」入口——菜单内为用户名、订阅计划（「升级」经桥 `billingCheckout` 交宿主开收银台，壳内不碰动钱）、最近 30 天用量汇总（只累加本地日记录里的真实调用与 token）、设置、退出登录；右侧「连接手机」钮独立，经桥 `openDevicePairing` 交给宿主打开原生配对面板（`device.*` 仍只由宿主原生界面发起）。验证：`nsh test`「侧栏账户菜单按顺序显示用户、订阅、用量、设置与退出，连接手机入口独立」专项通过（2026-11-18 复跑 ui 49 项全绿）；菜单观感与真实配对链路留人工 |
| P1.45 | ⌘K 消息检索：卡片与天气可回找，搜到即定位 | 已完成（待人工验收） | 判据：⌘K 面板有搜索词时扫各助理本地消息——文字气泡按原文，卡片与 ready 天气走 `card-text.ts` 确定性转写（表格 / 计算结果正是最需要回找的内容），审批 / 提问 / loading 与 error 天气给空串不参与；转写按消息对象 WeakMap 缓存（每敲一字扫全量，消息不可变所以缓存安全）；点命中行**切进会话并滚到那一条、着色 1.6 秒**（复用引用跳回的 `jumpToMessage` 登记 + measure 基建，目标行未登记时不定位，同引用跳回边界）。行为口径见 COMPAT C-129。验证：`nsh test`「⌘K 消息检索覆盖卡片与天气：卡片内容可回找，其余消息给空串」专项通过（2026-11-18 复跑 ui 49 项全绿）；真实会话回找手感留人工 |
| P1.46 | 消息字号档（设置 → 消息） | 已完成（待人工验收） | 判据：`Prefs.fontScale` 三档 sm / md / lg（缺省 md），theme `fontScaleFactor` 给乘数 0.9 / 1 / 1.15（未知档落 1），**只乘正文**——用户气泡、助理气泡 Markdown 正文、系统行与输入框；卡片与图标不跟着放大（数据视图尺寸由内容决定）。行为口径见 COMPAT C-134。验证：`nsh test`「消息字号档：设置项可达，乘数只作用于正文」专项通过（2026-11-18 复跑 ui 49 项全绿）；三档观感留人工 |
| P1.47 | 会话草稿按助理落盘（跨启动保留） | 已完成（待人工验收） | 判据：输入框半句话按助理落盘到壳存储独立键 `pally.drafts`（不写进 `pally.bots`）——切会话 / 切页 / 重开应用都不丢；改动 400ms 防抖合并落盘，空草稿不落；读回存量完成前不落盘（免得空 Map 覆盖磁盘），读回晚于首帧时回填且**以现场输入优先**；坏 JSON 静默丢弃、照常启动。行为口径见 COMPAT C-130 / C-137。验证：`nsh test`「会话草稿落盘：空草稿不落、坏数据静默丢弃、读回以现场输入为准」专项通过（2026-11-18 复跑 ui 49 项全绿）；跨启动找回半句话的真实链路留人工 |
| P1.48 | 输入区「发送历史」回填 | 已完成（待人工验收） | 判据：发送成功即入队模块级 `SEND_HISTORY`（`Map<botId, string[]>`，按助理隔离、从旧到新、封顶 20 条、相邻重复不记）；输入区左侧「历史」圆钮（`clock`，与「添加」钮同型，该助理还没有历史时不出现），点开 `KitPopover` 菜单（最近在最上、超 40 字截断省略），点一条回填输入框、**不自动发送**，回填不改动历史本身。NSGo 的 `Input` 拿不到方向键，不做 ↑ 调历史、改显式一颗钮；历史只在内存、跨启动不保留（与草稿同口径，不落盘用户正文）。行为口径见 COMPAT C-133。验证：无自动化专项（纯壳内交互），2026-11-18 复跑 ui 49 项全绿无回归；回填手感留人工 |
| P1.49 | 消息引用回复与点按跳回原消息（含日期分隔线） | 已完成（待人工验收） | 判据：消息操作扇加「引用」钮（user / bot 文字气泡与卡片 / ready 天气——卡片引 `card-text.ts` 确定性转写；系统行与 loading / error 天气没有可引正文），挂引用即退出编辑态（二者互斥）；发送时 `quotePrefix`（lib.ts 纯函数：出处一行 + 正文最多 3 行、每行 120 字封顶、超出给「还有 N 行」）把引用头拼成 markdown blockquote 随正文发——CLI 与助理都看得到出处，`task.result` 契约零改动。气泡把正文里的引用段掐掉换成可点**引用 chip**（结构化快照 `quote { id, who, at?, text }` 随消息落库；掐头用 `stripQuotePrefix`，与 `quotePrefix` 同函数产出、前后必然咬合，手改过前缀的原样显示），点 chip 走 `jumpToMessage`：行节点登记 + `ViewRef.measure()` 量目标行与滚动视口的 pagePosition 差值算视口内位置，滚过去落点行着色 1.6 秒（目标行在窗口外先「加载更早」，未登记时不定位）——该锚点基建后续被卡片索引跳转（P1.38）与 ⌘K 搜索定位（P1.45）复用。相邻消息跨本地日历日插居中日期分隔线（`message-layout.ts` 纯函数，今天 / 昨天 / M月D日 周X）。行为口径见 COMPAT C-135 / C-136。验证：`nsh test`「日期分隔线与引用头：按本地日历日分组，引用块折行封顶」专项通过（2026-11-18 复跑 ui 49 项全绿）；跳转落点与观感留人工 |
| P1.50 | 消息「重新生成」：按原问题重跑回合 | 已完成（待人工验收） | 判据：助理回复的「更多」菜单（扇钮 / 整行右键同一份）加「重新生成」（`rotate-ccw`，会话页有、任务详情没有）——`previousUserPrompt`（lib.ts 纯函数）找这条回复之前最近一条**可重跑**的用户原话（有正文、带 `feedSeq`；旧消息没有 feed 游标、按 seq 重跑无从定位，与编辑重发同边界），走 `editAndResend` 同一链路：以该问题的 feed seq 为锚，其后本地消息收起、回复重来、不标「已编辑」；找不到锚点如实播报「这条回复之前没有可重跑的问题」。CLI 侧配套编辑重发按 feed seq 收起后续消息（`chat.rs`），无新增端点 / 桥命令。验证：2026-11-18 复跑 `cargo test -p pally`（211 单测 + 29 集成契约）与 ui 49 项全绿无回归；真实重跑链路留人工 |
| P1.51 | 会话页「只看卡片」过滤 | 已完成（待人工验收） | 判据：顶栏「只看卡片」钮（`layers`，toggle 换「显示全部消息」），开启后消息流只留卡片与 ready 且有数据的天气行——文字气泡 / 系统行 / loading 与 error 天气全收起；切会话自动重置，过滤后无卡片的会话给「这个会话还没有卡片」空态。长对话回翻算过的账更直接，与卡片索引（P1.38：列表 + 跳转）互补——过滤看、索引跳。验证：无自动化专项（纯壳内过滤），2026-11-18 复跑 ui 49 项全绿无回归；观感留人工 |
| P1.52 | 会话计算卡扩充批（五张）：税后工资 / 饮水 / 下载时长 / 加权成绩 / 配比缩放 | 已完成（待人工验收） | 判据：`salary` / `water` / `download` / `grade` / `ratio` 五张新围栏走既有卡片管线（`chat.rs` 围栏白名单 → `card-directive` 解析 → kit 组件渲染），输入只认用户原话、派生值由 UI 确定性推算——个税按内置月度税率表算税额与到手、饮水按体重 × 30ml 算推荐量与剩余、下载按十进制口径换算耗时（bit/byte ÷8 收在界面）、成绩按学分加权平均、配比按主料等比缩放；`AGENT_RULES` 同步引导，无新增工具 / 端点 / 桥命令（全量围栏清单以 `AGENT_RUNTIME.md` 为准）。`salary` 围栏现并入 `pay` 卡（P1.37 别名）；同批交付的引用跳回单列 P1.49。验证：`nsh test` 五卡围栏解析与确定性派生专项通过（2026-11-18 复跑 ui 49 项全绿）+ 围栏白名单防漂移比对 |
| P1.53 | 会话计算卡扩充批（十张）：算式 / 折扣满减 / 倍速播放 / 到达时刻 / 直线距离 / 中文数字 / 分期年化 / 孕周 / 身份证 / 周数 | 已完成（待人工验收） | 判据：十张围栏全部沿用「参数进围栏、派生值由界面确定性推算」口径——算式走白名单递归下降求值器、折扣满减按先折后满推算、倍速耗时按时长 ÷ 倍速、到达时刻按本机日历回绕、直线距离按 haversine、中文数字与大写金额按万进制转写（角分全无写「整」）、分期按等本等费与 IRR 二分解实际年化、孕周按 LMP + 280 天（Naegele）、身份证按 GB 11643 校验位与 34 省码推算（卡上号码打码）、周数按 ISO 8601（跨年周归 ISO 周）；⌘K 消息检索经确定性转写覆盖新卡（大写金额 / IRR 年化 / 省份都可搜到，见 P1.45）。`numcn` 现并入 `rep`、`installment` 并入 `debt`、`weeknum` 并入 `date`（P1.37 别名）。验证：`nsh test` 各卡围栏解析与确定性派生专项通过（2026-11-18 复跑 ui 49 项全绿）+ 围栏白名单防漂移比对 |
| P1.54 | 会话计算卡扩充批（九张）：小费分摊 / 价税分离 / 目标分数 / 步数换算 / 购买力 / 时薪 / 加班费 / 涂料 / 缺口热量 | 已完成（待人工验收） | 判据：`tip` / `vat` / `target` / `steps` / `inflate` / `hourly` / `overtime` / `paint` / `deficit` 九张围栏，参数只进围栏、派生值全部由界面按法定 / 通行口径确定性推算（21.75 计薪天、劳动法 1.5 / 2 / 3 倍加班费、7700 千卡每公斤、小费每人向上取整到分），模型无从编造数字；另修 `parseTarget` 分数未按满分夹紧、卡片复制文本金额保两位小数。`tip` 现并入 `bill`、`hourly` / `overtime` 并入 `pay`、`paint` 并入 `material`（P1.37 别名）；同批交付的卡片引用与重新生成单列 P1.49 / P1.50。验证：`nsh test` 各卡围栏解析与确定性派生专项通过（2026-11-18 复跑 ui 49 项全绿）+ 围栏白名单防漂移比对 |
| P1.55 | 会话计算卡扩充批（五张）：电费 / 停车 / 瓷砖 / 体脂 / 订阅 | 已完成（待人工验收） | 判据：`power` / `parking` / `tile` / `bodyfat` / `subscription` 五张围栏沿用同口径——电费按功率 × 台数 × 小时 ÷ 1000 与 30 / 365 天折算、停车费按免费时段后半小时向上取整并支持封顶、瓷砖按面积 × (1 + 损耗) ÷ 单片面积向上取整、体脂率按美国海军围度公式与 ACE 分级、订阅按周 52 / 月 12 / 季 4 / 年 1 折算年支出与月均；解析层直接复用各 kit 的推算器校验可渲染性（体脂围栏取值域与 kit 严格对齐，避免解析放行而渲染空白）；复制 / 检索转写与画廊样例同步补齐。`tile` 现并入 `material`（P1.37 别名）；同批交付的「只看卡片」单列 P1.51。验证：`nsh test` 五卡「围栏解析与确定性派生」专项通过（2026-11-18 复跑 ui 49 项全绿）+ 围栏白名单防漂移比对 |
| P1.56 | 会话计算卡扩充批（五张）：油费 / 百分比 / 进制 / 咖啡因 / 年龄 | 已完成（待人工验收） | 判据：`fuel` / `percent` / `radix` / `caffeine` / `age` 五张围栏沿用「输入只认用户原话（带量级上限，超出整卡拒绝）、派生值由 UI 确定性推算」口径——油量与总油费按里程折算（不含过路费）、百分比与剩余由 UI 算（进度条封顶 100%，超出单独标出）、各进制表示与位宽由 UI 算（只收安全整数，二进制按 4 位分组）、睡前残留按 5 小时半衰期推算（就寝早于摄入按次日回绕）、周岁 / 生肖 / 星座按本地日历算（2 月 29 日生日平年按次年 3 月 1 日，出生日不晚于今天）；`AGENT_RULES` 同步引导。`radix` 现并入 `rep` 卡（P1.37 别名）；同批交付的引用回复与日期分隔线单列 P1.49。验证：`nsh test` 五卡围栏解析与确定性派生专项通过（2026-11-18 复跑 ui 49 项全绿）+ 围栏白名单防漂移比对 |
| P1.57 | 会话计算卡扩充批（五张）：Base64 / 比价 / 运动消耗 / 配速 / 日期间隔 | 已完成（待人工验收） | 判据：`base64` / `unitprice` / `burn` / `pace` / `datediff` 五张围栏同口径——Base64 结果由 UI 本机 UTF-8 严格编解码器算（解析层用同一解码器先校验，非法 Base64 / 解不出合法 UTF-8 整卡拒绝，同 Cron / 正则先例）、比价单位价按 price / qty 折算且只在同一单位内排名（跨单位不参与）、消耗热量按内置 MET 表推算（活动未命中整卡拒绝，同化学元素先例）、配速 / 速度 / 完赛预测按 Riegel 公式、天数 / 工作日 / 周末日 / 周数由两个真实日历日推算（工作日不含法定节假日，脚注明示口径）。`base64` 现并入 `rep`、`datediff` 并入 `date`（P1.37 别名）；同批交付的发送历史回填与消息字号档单列 P1.48 / P1.46。验证：`nsh test` 五卡围栏解析与确定性派生专项通过（2026-11-18 复跑 ui 49 项全绿）+ 围栏白名单防漂移比对 |
| P1.58 | 会话计算卡扩充批（五张）：日出日落 / 每日代谢 / 化学元素 / 时间戳 / 空气质量 | 已完成（待人工验收） | 判据：`sun` / `tdee` / `element` / `epoch` / `aqi` 五张围栏——日出日落各时刻按 NOAA 太阳算法从经纬度推算（民用晨昏蒙影 96°、黄金时刻取太阳高度 +6°，时角无解按正午高度角分极昼 / 极夜明示）、BMR / TDEE 与三大营养素按 Mifflin-St Jeor 公式（活动档五档枚举同表）、化学元素围栏里只有原子序数（符号 / 中文名 / 原子量 / 周期族全取内置 118 元素表，模型无从编造）、时间戳的本地 / UTC / ISO / 相对时间按渲染时刻换算（上限按单位感知，秒数域封顶 3000 年）、空气质量分级 / 颜色 / 建议按 HJ 633 六档口径映射（六档色带标当档）；`epoch` 现并入 `rep`（P1.37 别名）；同批另含五处 UX 修复（天气卡实况条 / 任务状态中文化与倒序 / 会话重命名 / 发送键提示 / 任务详情结果复制，未单列）。验证：`nsh test` 五卡围栏解析与确定性派生专项通过（2026-11-18 复跑 ui 49 项全绿）+ 围栏白名单防漂移比对 |
| P1.59 | 会话计算卡扩充批（五张）：二维码 / 复利储蓄 / 正则 / 文本统计 / 睡眠周期 | 已完成（待人工验收） | 判据：`qrcode` / `savings` / `regex` / `textstats` / `sleep` 五张围栏——二维码 `text` 只来自用户原话或真实链接、码由 UI 本机编码器 Canvas 自绘（解析层用同一编码器校验可编码性，编不出整卡拒绝，同 Cron 先例）、复利未来价值与利息按月复利月末存入口径推算、正则 pattern 编译失败整卡拒绝（flags 只认 i/m/s/u/d 子集，匹配结果在示例上确定性求值，零宽命中不计入）、文本统计按 CJK 字 + 拉丁词计数（阅读时长同源）、睡眠各档建议按 90 分钟周期 + 14 分钟入睡延迟推算（5 周期档标「推荐」，跨午夜回绕）；五张均未被 P1.37 合并收编。同批的消息流「回到底部」浮钮与侧栏「导出对话」（transcriptOf 压 Markdown 复制、卡片走确定性转写，不落盘）未单列、随本行登记。验证：`nsh test` 五卡围栏解析与确定性派生专项通过（2026-11-18 复跑 ui 49 项全绿）+ 围栏白名单防漂移比对 |
| P1.60 | 会话计算卡扩充批（五张）：统计图 / 记账 / 目标 / 换算 / 链接 | 已完成（待人工验收） | 判据：`chart` / `expense` / `goal` / `convert` / `links` 五张围栏——统计图条长、记账合计、目标完成百分比由界面按条目确定性算（模型不写汇总数字；记账与目标的金额 / 进度必须来自用户原话或工具结果）、换算为生成型内容、链接 `url` 只收真实 http(s)（来自工具或用户原话）；本批起 `chat.rs` 围栏白名单与 TS LANGS 加防漂移比对测试（漏改一边 `cargo test` 直接红）。卡片一览页补小票实样（原标签写了小票只有购物车）并新增按名称与说明过滤的搜索框（一览页后续演进见 P1.41 分类体系）。`convert` 现并入 `rep`（P1.37 别名）。验证：`nsh test` 五卡围栏解析与确定性派生专项通过（2026-11-18 复跑 ui 49 项全绿）+ 围栏白名单防漂移比对 |
| P1.61 | 会话计算卡扩充批（五张）：房贷 / 健康指标 / 快捷键 / 代码对比 / 决策 | 已完成（待人工验收） | 判据：`loan` / `bmi` / `shortcut` / `gitdiff` / `decision` 五张围栏——房贷月供与利息、健康指标 BMI 分级按公式由界面算（本金 / 利率 / 年限 / 身高体重只来自用户原话），快捷键 / 代码对比 / 决策为生成型内容（决策 weight 与评分 max 同「全有或全无」口径）；代码对比卡命名避开模型自发常用的 ```diff 围栏，防非 JSON 自发围栏把整段回复打回正文。一览页卡样抽成 `CardSampleSpec` 数组（搜索无命中整段隐藏并给空态、筛选档记住上次选择 `pally.gallery_filter`，store 异步回填）；会话空流不再整页空白、给 `InlineEmpty` 起步指引。`loan` 现并入 `debt`、`decision` 现并入 `rank`（P1.37 别名）。验证：`nsh test` 五卡围栏解析与确定性派生专项通过（2026-11-18 复跑 ui 49 项全绿）+ 围栏白名单防漂移比对 |
| P1.62 | 会话计算卡扩充批（五张）：时区 / 密码 / Cron / 语录 / 月历 | 已完成（待人工验收） | 判据：`worldclock` / `password` / `cron` / `quote` / `month` 五张围栏——时区对照 offset 为 15 分钟步进的 UTC 偏移、各地时刻由 UI 按渲染时刻推算（快照，模型不写「现在几点」）、密码只有参数进围栏、密码本体由 UI 本机生成并卡内复制（围栏里出现密码整卡拒绝，密钥不出本机）、Cron 同一解析器跑校验与渲染两侧（Vixie 语义、dom×dow 并集，触发时刻按本机时区推算）、语录纯生成型（同翻译先例）、月历 `marks` 必须落在该月内且星期排版按真实日历（周一起始）；五张均未被 P1.37 合并收编。同批的一览页卡样收藏（星标置顶 + 跨启动保留）与筛选 chip 计数未单列、随本行登记。验证：`nsh test` 五卡围栏解析与确定性派生专项通过（2026-11-18 复跑 ui 49 项全绿）+ 围栏白名单防漂移比对 |
| P1.63 | 会话计算卡扩充批（五张）：预算 / 抽签 / 测验 / 训练计划 / 评分 | 已完成（待人工验收） | 判据：`budget` / `pick` / `quiz` / `workout` / `scorecard` 五张围栏——预算合计与剩余由界面按条目累加（超支整行标红，金额来自用户原话或工具结果）、抽签抽中结果由 UI 本机随机抽（候选 2–10 个不重复，围栏出现 picked / result / winner 整卡拒绝，同密码先例；按消息 id 作 seedKey 缓存，同一条卡跨重挂载不换结果）、测验 q / a 必填且答案默认收起（同单词先例）、训练计划总组数由界面累加（sets 1–20 整数，同食谱先例）、评分总分与占比由界面推算（score 在 0..max 内、max 全有或全无，缺省 5 分制）。`scorecard` 现并入 `rank`（P1.37 别名）。同批的卡片消息行时间戳（悬停淡入 / 触屏常显，与文本气泡同口径）、输入框草稿按助理保留（内存级，落盘跨启动见 P1.47）与 ⌘K 首次可搜会话消息（封顶 12 条；卡片与天气确定性转写覆盖见 P1.45）未单列、随本行登记。验证：`nsh test` 五卡围栏解析与确定性派生专项通过（2026-11-18 复跑 ui 49 项全绿）+ 围栏白名单防漂移比对 |
| P1.64 | 主 Bot 恢复双 Agent（ADR-0045，恢复 ADR-0033；取消 P1.32 的收敛） | 已完成（待人工验收） | 判据：`chat.send` 恢复消息双写（classify → 派发 / 排队 + 前台回合 ≤8s）；每轮产出经 `ChatNotice::Round` 汇报、通知泵落 event 行 + 触发汇报回合（`{{report}}` 原文展开含卡片围栏；`[无需汇报]` 静默）；非成功终态经 `Terminal` 汇报；Tick 进度检查回归（30s×2ⁿ ≤4，`tick_secs=0` 关）；`agent_steer` / `agent_cancel` 任务级回归（排队消息晋升注入、失败回队首）、`task_send` 移除；`chat.send` 响应 `task` 必非空 + `user_seq` 加法回填；桌面壳发送回 `chatSend` 阻塞通道 + `chatMessages` 事件 + 快照重放（流式端点保留、壳不再走）；A2UI 围栏确定性补回与编辑重发保留。验证：`cargo test` 全绿（含 SSE 契约）/ 新增单测（{{report}} 展开 / NO_REPORT 静默 / 未转达查询）/ 隔离 `--offline` serve 双写 → 汇报回合冒烟；汇报手感与 steering 晋升留人工 |
| P1.65 | 思考气泡直接显示当前步骤（三点 + 动作文字） | 已完成（待人工验收） | 判据：消息流尾部的灰底思考气泡从纯三点改为「三点 + 当前动作」（运行命令 / 获取当前位置 / 排队中 / 思考中…），文字来自 CLI 任务的活动步；纯对话回合活动步为空时只显示三点、不冒充具体动作；动作落定后与状态行不重复。验证：无自动化专项；`cargo test -p pally`（215 单测 + 集成契约）/ ui 49 项 / gallery 22 项 2026-11-18 复跑全绿；观感与文字节奏留人工 |
| P1.66 | 任务终态即时推送与桌面同步延迟缩短 | 已完成（待人工验收） | 判据：`Store::transition` 落终态的同一点经 broadcast + SSE 推 `task.terminal`（task_id + state），不等快照轮询——桌面桥收到即直转模块、处理中气泡即时收掉；广播队列落后补发 `task.terminal.resync`，桥据此重拉快照对齐，另有 15s 无帧兜底；桌面常态轮询 2s→1s，断线恢复发现 `ipc.json` 变化即重探。验证：无自动化专项；`cargo test -p pally` / ui 49 项 / gallery 22 项 2026-11-18 复跑全绿；推送时延观感留人工 |
| P1.67 | 画廊侧栏字母序视图（分组折叠之外的第二种视图） | 已完成（待人工验收） | 判据：画廊侧栏在 P1.41 的场景分组折叠（六组、「全部收起 / 全部展开」）之外新增字母序摊平视图——「视图：字母序 / 视图：分组」两态互切；字母序视图下不显示折叠钮，切回分组恢复；随附断言全量卡片页可打开渲染（FxCard 活示例出卡面货币）。验证：gallery `App.test` 专项（分组折叠与字母序互切，2026-11-18 复跑 22 项全绿） |
| P1.68 | 后台任务注入近期对话上下文（双 Agent 追问不断层） | 已完成（待人工验收） | 判据：dual 任务（ADR-0045 双 Agent）新建后台执行时，`Runtime::dual_chat_history` 从 `chat_messages` 取该 bot 最近记录（≤20 条）注入 `engine::run` 的 `RunConfig.history` 作初始上下文，追问已完成任务时后台不再断层；截断以本次触发的 `prompt` 在最近记录中最后出现处为界，其后并发产生的前台接话（含 assistant 回话）不注入，避免重复与干扰；`run` 与 `run_continue` 共用 `history_to_messages` 把 `(role, text)` 历史转初始消息（user / assistant 直入，toolCall / toolResult 以带标签 user 消息回喂，跨审批边界弱模型不重发同参数调用）；event 行等非 assistant 角色归一为 user 注入。验证：`cargo test -p pally` 全绿（lib 217 单测 = 原有 + 新增 `run_supports_initial_history_via_continue_run`、`dual_chat_history_excludes_current_prompt_and_concurrent_reply`，含集成契约，2026-11-18 复跑）；追问手感留人工 |
| P1.69 | 画廊改版为 Figma 式组件工作台（三栏 + 无限画布 + 属性检查器） | 已完成（待人工验收） | 判据：画廊从 Fumadocs 文档站版式改版为 Figma 式工作台——左栏「页面 + 图层」（分类 = 画布页面，图层可搜索过滤）、中间无限画布按页铺开全部组件帧（滚轮平移、ctrl/⌘+滚轮以光标为锚缩放 0.25–3、空白拖拽平移、点帧选中、打开/适配按整页内容自动缩放且 fit 允许低于滚轮下限）、右栏属性检查器；属性编辑走 `playground.tsx` 注册表（默认值 + ControlDef + 渲染函数，模块级信号 store），v1 接入 ~30 个组件（按钮变体/尺寸/文案/禁用、表单录入件、Slider、Badge/Chip/Avatar/Kbd、Alert/Track/ProgressCircle/Spinner、Tabs、ColorSwatch、6 张卡的标量属性与设计档 1–3），检查器改动写信号、帧内实时重渲染，未注册的组件帧照常渲染 `demos.tsx` 活示例；卡片帧宽随规格档（`card-size.tsx` 保留全局档位信号与 `galleryCardSize`，`CardSizeStage` 退役、档位钮移到工具栏），其余帧检查器可设帧宽档（窄 280/标准 420/宽 680，宽件与移动形态帧各有默认）；旧文档视图（`Sidebar.tsx` / `PagePanel.tsx` / `MULTI_VARIANT_DEMOS` 描述行门控）整体退役。验证：gallery `nsh check` + `App.test` 10 项（三栏首屏 / 图层选中→检查器 / 属性改文案→帧内实时 / 数字步进→滑杆读数 / 页面切换清选中 / 卡片页规格档与帧宽提示 / 缩放控件 / ⌘K 跳页选中 / 图层筛选 / 帧内活按钮交互联动）2026-11-18 全绿；平移缩放手感与视觉留人工（`nsh run gallery`） |
| P1.70 | 画廊去系统标题栏改三标签（组件/页面/架构）+ 画布选中/抓手工具 | 已完成（待人工验收） | 判据：App 挂载即 `currentWindow().set({ titleBar: { style: "hidden", height: 40 } })`（`nsh.json` 加 `windows` 能力），自绘标题栏（`TitleBar.tsx`）挂三个无关闭钮标签点击切换，栏背景 `desktop={{ windowDrag: true }}` 拖窗、`titleBar().left` 给系统窗控让位、不生效时退化普通页头条；**组件**标签画布加选中/抓手两档工具（抓手=覆盖层接管拖拽平移、光标 grab/grabbing；选中=点帧单选 + 空白虚线框选多选 + 点空清选，选中帧带四角手柄），选中态改多选数组口径（检查器多选给计数与清单、单选才给属性编辑器，图层行按集合高亮）；**页面**标签为 P1.69 退役的文档视图回归（`PagePanel.tsx` + `DemoSection`/`MULTI_VARIANT_DEMOS`/`CardSizeStage` 自 git 恢复），导航复用左栏；**架构**标签（`Architecture.tsx`）为覆盖全部功能的 Mermaid 流程图（`ARCH_MERMAID`：宿主壳/业务 UI/套件/Agent 运行时聊天管线·双 Agent·任务状态机·策略·审批·工具 Executor·存储·本地 API·IM 五通道/扩展），桌面壳走 `PallyDiagram`（WKWebView+Pele）渲图、dev host 显示源码兜底，右栏按层分组的子系统清单点选看负责/不负责/关键文件（口径对齐 docs/ARCHITECTURE.md）。`icons-used.ts` 经生成器补 `hand` / `mouse-pointer-2`（236→240）。验证：gallery `nsh check` + `App.test` 13 项（原 10 项 + 页面标签 / 架构标签 / 工具切换）与 shared/ui 49 项 2026-11-18 复跑全绿；隐藏标题栏与拖窗、框选手感、Mermaid 出图（桌面壳）留人工 |
| P1.71 | 画廊按人工指示收敛：删顶栏改底部工具条 + 单组件页聚焦 + 页面标签换软件页面总览 | 已完成（待人工验收） | 判据：顶部工具栏整体退役——页面下拉与搜索按钮、⌘K 面板（`overlays.tsx`）删除，选中/抓手、卡片规格档、缩放 −/百分比/+/适配全部移入画布底部浮动胶囊（`CanvasToolbar.tsx`，渲染在抓手覆盖层之后保证抓手档可点）；标题栏只留三个居中标签（「组件画廊」等文案删净）；选中一个组件可「单独查看」进**单组件页**（聚焦态：画布只剩该组件的大幅面，上半活实例可调属性、下半 `demos.tsx` 铺开全部形态，底部「返回画布」/esc 退出，进出自动适配），选中态期间检查器给聚焦提示；**页面**标签从文档视图换成**软件真实页面总览**（`screens.tsx`：开局 Onboarding / 首页工作台 / 聊天 / 任务详情 / 卡片一览 / 设置 / 连接器七屏，每屏 macOS 窗口框 + 真套件组件活搭，开关可拨输入可打字），`PagePanel.tsx` 与上轮恢复的 `DemoSection`/`MULTI_VARIANT_DEMOS`/`CardSizeStage` 再次退役；画布/工具条共享件抽到叶子模块 `canvas-base.ts` / `canvas-constants.ts` 断开循环 import（QuickJS 循环初始化会报 binding 未初始化）。验证：gallery `nsh check` + `App.test` 13 项（含单组件页聚焦进出、页面七屏、底部工具条）2026-11-18 复跑全绿；底部工具条悬浮观感、单组件页版式、七屏版式留人工 |
| P1.72 | 图层树可折叠 + 检查器改 Figma Design 口径（删单独查看钮） | 已完成（待人工验收） | 判据：图层树组件行可**折叠展开**——点**本体**进单组件页看全部（活实例 + 全部形态），点行左箭头展开**具体形态**子项（`variantPresets` 从 playground 控件派生：select 选项 / 开关两态），点子项 = 属性设成那档 + 进单组件页单独看，无形态可派生的组件不给箭头；检查器删「单独查看」钮，改 Figma Design 面板五分区——**主题颜色**（`setColorScheme` 深浅切换，套件令牌 Proxy 整画布跟随）、**大小**（实测 w×h + 帧宽档，卡片帧保持规格档提示）、**布局**（帧在画布行内的水平/垂直对齐六钮，经 `rowJustify`/`rowAlign` 信号真生效）、**复制**（组件名与 id 进剪贴板，1.6s 已复制）、**属性**（playground 控件不变）；多选与空选视图不变。验证：gallery `nsh check` + `App.test` 14 项（图层本体→全部 / 子项→单独形态 / 检查器五分区）2026-11-18 复跑全绿；折叠箭头观感、深浅切换效果、布局对齐效果留人工 |
| P1.73 | 检查器补信息/外观/导出三区，右栏成为全组件通用的实例编辑器 | 已完成（待人工验收） | 判据：右栏单选视图从五分区扩到七分区——**信息**（`pageFor` 一句话描述 + 分类 Chip + `variantPresets` 形态数 + 移动形态指针）、**外观**（帧实例编辑器：背景色板 / 圆角四档 / 内边距四档 + 恢复默认，覆盖存 `frameStyles` 信号、画布 `Frame` 读覆盖渲染，对全部组件通用——没接 playground 属性的帧也有实例级编辑器）、**复制与导出**（原复制组件 + 新增复制当前属性 JSON）；深浅切换 / 大小 / 布局 / 属性不变。逐组件深度属性仍按 `playground.tsx` 注册表增量接。验证：gallery `nsh check` + `App.test` 14 项（检查器分区断言扩为信息/外观/导出 + 档位切换 + 恢复默认）2026-11-18 复跑全绿；外观编辑的视觉效果与面板满溢度留人工 |
| P1.74 | 左栏去掉「页面」下拉，合并为一棵可折叠的完整组件树（搜索全库、跨组直达） | 已完成（待人工验收） | 判据：左栏不再有页面列表——分类组头直接住进图层树（可折叠，当前画布分组默认展开且高亮），搜索框对**全部分类**生效（结果组强制展开、显示「全库匹配 N 项」）；点组件本体 / 形态子项都一步进单组件页，画布分组自动跟过去（返回画布即新分组）——看单独一个组件不再需要先切分类；`switchPage` 退役，`LayersPanel` props 收敛为 pageTitle/selected/onOpen。验证：gallery `nsh check` + `App.test` 14 项（跨组直达 / 组折叠 / 全库搜索断言替换页面导航）2026-11-18 复跑全绿；树折叠观感与长列表滚动留人工 |
| P1.75 | 右栏分区全改现成套件组件 + 背景自选色；图层树砍掉形态子项下拉 | 已完成（待人工验收） | 判据：右栏按人工指示「都用已有的组件」重做——主题颜色 / 大小帧宽档 / 外观圆角 / 外观内边距换 kit `Tabs`（受控 active + onChange），布局六钮与复制导出换 kit `ButtonGroup`（label 即 a11y），外观背景在色板外加**自选 hex 输入**（BaseInput，`#rgb/#rrggbb/#rrggbbaa` 合法即实时生效）；图层树砍掉形态子项下拉（分类 → 组件两级到顶，`variantPresets` 仅供检查器「形态数」Chip），删对应测试。验证：gallery `nsh check` + `App.test` 13 项（删展开子项测试；Tabs/ButtonGroup 的 label 断言与 nth 区分）2026-11-18 复跑全绿；Tabs/ButtonGroup 观感、hex 输入手感留人工 |
| P1.76 | 检查器收敛 + 图层行悬浮变体浮层 + 卡片规格档改三端；画布去手柄 | 已完成（待人工验收） | 判据：按人工指示再收敛一轮——**检查器**删属性 / 大小（帧宽档）/ 外观（背景·圆角·内边距）三区，同批第二刀连**信息介绍区**（一句话描述 / 分类与形态数 Chip / mono id）也撤：单选只给**组件名** + 主题颜色 / **背景**（同批按人工指示恢复但收敛到**五色板**：白 / 浅灰 / 深 / 强调蓝 / 紫，`frameStyles` 以单键 `bg` 回归、圆角 / 内边距 / hex 自选不回来）/ **布局**（水平对齐左中右三枚图标钮 `align-*-horizontal`，选中档实底）/ 复制（组件名与 id），`rowAlign` / `widths` 管线随编辑器一并退役（画布帧宽走固定规则），`variantPresets` 平铺口径随「形态数」Chip 退役（派生只留 `variantGroups`）；**画布**删选中帧四角手柄（不能改大小就不给手柄），选中只剩蓝框；**图层行悬浮**弹变体浮层（新 `VariantFlyout.tsx`：按 playground 控件分组列形态、当前档带 ✓，点一条 = 设档 + 进单组件页定位；浮层渲染在画布之后盖住其左缘，指针跨界走 90ms 延迟收起防闪没；无可派生形态的行不弹）；**卡片规格档**（小 2×2 / 中 4×2）改名**三端档**——移动端 402（卡片整宽紧凑）/ 平板 567（半宽）/ 电脑 760（整宽宽形态），`DEVICE_SIZE_SPEC` 带设备图标（smartphone / tablet / monitor）。验证：gallery `nsh check` + `App.test` 11 项（删属性编辑两测试；分区断言改「介绍与已撤分区不出现」+ 三端档）2026-11-18 全绿；`icons-used.ts` 经生成器补 align×3 + tablet（240→244）。浮层悬浮手感与定位、三端档下卡片重排观感留人工 |
| P1.77 | 页面 / 架构标签统一三栏壳；页面标签改挂 shared/ui 真组件（受阻） | 部分完成（受阻待决策） | 判据：人工指示「页面与架构界面要和组件标签同款，页面必须来自真实项目、不要自己生成」——**架构**标签改同款三栏壳（子系统清单从右栏移入左栏 `LAYERS_WIDTH`、Mermaid 总览居中、详情进右栏 `INSPECTOR_WIDTH`，行为与断言不变）；**页面**标签的手搭假版式（`screens.tsx` 七个窗口框 mock）按指示删除，改为三栏壳：左栏 = shared/ui 真实页面清单（会话 / 引导 / 任务 / 设置 / 新建助理 / 卡片一览 / 工作面板，全部标「待接」）、中间活预览、右栏 = 页面名 + 复制。**受阻**：挂真组件需跨 app 共享 shared/ui 组件图，而 ① nsh 打包器拒绝 app 目录外的二进制资源（`the files an app imports ship with it`——真页面全部经 `Avatar.tsx` 14 项 + `face-assets.ts` 12 项 png / svg / webp，连不含 Avatar 的 CardsGallery 也经依赖图撞上），② 引擎不支持 data: URL 图片（临时探针实测 onLoad / onError 均不触发）。解锁三选一待人工拍板：nsh 加外部资源根（最干净）｜shared/ui 资源管道改造（含引擎 data: 支持）｜fork 组件（与「不要自己生成」冲突，不推荐）。验证：gallery `nsh check` + `App.test` 11 项全绿（页面测试断言三栏壳 + 待接标记 + 受阻说明存在、假版式文案不存在）；预览区与清单观感留人工 |

| P1.78 | 工具条与检查器全量换套件件；卡片三端档挪右栏（kit `Tabs`） | 已完成（待人工验收） | 判据：按人工指示「能用到套件组件的都要用」——**卡片三端档**从底部工具条挪到**右栏顶部**（kit `Tabs`：移动端 / 平板 / 电脑，档名即标签；`hasCards` 由 `App` 按 `isCardPage` 算好传入，只有卡片页显示，档位信号仍在 `card-size.tsx` 一处）；**底部工具条**重写为套件件——返回画布与缩放 −/百分比/+/适配换 kit `StyledButton`（幽灵档，百分比 label 即 a11y 跟信号走）、选中/抓手换 kit `ToggleButton` 连体组（受控 selected）；**检查器**的布局三钮换 `ToggleButton` 连体组（带图标、1px 分隔线，受控于 `rowJustify`）、复制与恢复默认换 `StyledButton`（描边 / 幽灵档）；**页面标签**右栏复制换 `StyledButton`；手搭的 `ui.tsx`（UIButton 等 Fumadocs 皮）随之无人使用，整文件删除。验证：gallery `nsh check` + `App.test` 11 项（断言随套件 a11y 口径更新：返回钮 = 组件名、复制后 = 已复制、百分比钮 = 当前档、三端档 = 右栏 Tabs）2026-11-18 全绿；工具条与右栏观感留人工 |

| P1.79 | 「页面」标签接 shared/ui 真组件（asset-registry 资源接缝） | 已完成（待人工验收） | 判据：P1.77 的「受阻」复核后部分推翻——跨 app 二进制资源确实进不了 bundle（打包器 `ship()` 对 canonicalize 后路径做 `strip_prefix(app 根)`，软链同拒，实测定案），但「引擎不支持 data: URL 图片」已失效：真宿主 probe `onLoad` 实测通过（2026-11-18）。据此建**资源接缝**：shared/ui 新 `asset-registry.ts`（零资源引用），组件经 `facePortrait` / `appIcon` / `brandSvg` 读资源，主应用入口引 `face-assets.ts` + 新 `app-icons.ts` 注册文件资源（随主应用入包，Avatar / FacePicker / badge-card 三叶子改读注册表）；画廊用生成脚本 `scripts/gen-ui-assets.mjs` 产出 `ui-assets.gen.ts`（29 个资源 → data: URL，gen-icons 先例）注册同一接缝，**「页面」标签挂真组件**——卡片一览（CardsGallery）/ 引导（Onboarding）/ 设置（SettingsPage）三页活渲染（状态由画廊自备：真组件 + 画廊信号）；任务页实测是**手机档页面**（`TasksPage` 带 `!isDesktop()` 守卫，桌面端任务在工作面板），如实待接；会话 / 新建助理 / 工作面板同样待接（要 App 层会话管线状态抽件，不是资源问题）；`GrokFacePortrait.src` 放宽为 `ImageAsset | string`。验证：shared/ui `nsh check` + `nsh build`（29 资源照常 ships）+ 50 项测试全绿；gallery `nsh check` + `nsh build`（bundle 2.6→4.4MB，data URL 内联）+ `App.test` 11 项全绿（页面测试改断言真挂载：卡片一览出筛选条、引导出首步文案、设置出分区清单）。三页真组件观感与 data: URL 头像渲染留人工（`nsh run gallery`） |

| P1.80 | 顶栏搜索钮 + 搜索面板（按标签各自搜索） | 已完成（待人工验收） | 判据：按人工指示——搜索回到顶栏，且跟着标签走、不混搜：标题栏右端加**搜索钮**（套件 `StyledButton` 图标钮，⌘K 同效开关），点开 **KitPopover 搜索面板**（`SearchPanel.tsx`：autoFocus 输入框 + 结果清单，点外 / ESC / 再按收起）；范围按当前标签——**组件**搜全库组件（label / id 匹配，点选 = 进单组件页，与图层搜索同一选中口径）、**页面**搜页面清单（点选 = 切到那页，`screens.selectPage` 导出）、**架构**搜子系统（title / path 匹配，点选 = 右栏详情，`selectArchNode` 导出）；结果行给名称 + 副标题（分组·id / 页面状态 / 仓库路径）。验证：gallery `nsh check` + `App.test` 11 项全绿（三条既有测试各加一段面板搜索断言：组件进单组件页、页面切页出真组件、架构出「负责什么」；首屏测试补搜索钮在位计数）。面板悬浮观感与键盘导航（上下键 / Enter 选第一条）留人工，未实现快捷键导航 |
| P1.81 | rpi→octet 迁移收尾：死代码与死链清理 | 已完成 | 判据：插件构建管线整体删除（`apps/backend/build.rs` + `scripts/build-plugins.sh`——运行时已无人加载 `plugins/`，每次构建白烧 6 个 cdylib）；ask 旧链路死代码清除（CLI 死类型 `AskAnswer`、桌面 `askAnswer` 命令臂与快照 `asks` 恒空段、iOS `askAnswer` + `IPCClient.answerAsk`、shared/ui `LiveAsk` / `liveAsks` / `kind:"ask"` 全链、`AskMessage`、Sidebar / `messageSearchText` 分支）；死工具映射清除（`trace-rows.ts` 8 条、`tool_action` 死臂——`BASE_RULES` 的 `agent.state` / `web.fetch` / `agent.delegate` 槽位**保留**供历史审计）；AGENT_RULES 里教模型调用已下线工具的两段删除；文档回改（cli README / 画廊架构图 / COMPAT C-112·C-125 / AGENT_RUNTIME / PERMISSIONS）。验证：cli 251 + desktop 33 + shared/ui 50（1 项样本工具 websearch→grep）+ gallery 11 全绿（2026-11-19） |
| P1.82 | 准入执行点随 octet 准入管线 + Pally Kit + 原生委派（ADR-0047） | 已完成（待人工验收） | 判据：①**权威翻转**——loop 路径退役 `GuardedRunner`，每 run 注册 `engine::PolicyHook`（octet `ToolCallHook::before_tool_call`：`policy::Engine` 确定性判定 → in-flight 审批等待；Err 即 octet 原生拒绝）；审批改 in-flight 等待（`ApprovalService::wait_decided`：Notify + 兜底复检；批准同 run 续跑、拒绝转 `rejected` 并中止 run、过期回 `running`），重启时 `waiting_approval` → `interrupted` 而审批行保留（同绑定未决复用）；记账拆 `Executor::execute_admitted`（loop 与直调同源），直调路径（`exec_tool` / `execute_pending_approval`）语义不变；`ToolOutcome.terminate` / `ActiveCalls` 退役。②**Pally Kit**（`loop/kit.rs`）：`todo` / `goal` / `plan_mode_start` / `plan_mode_complete` / `ask_user` 与内建同管线（`agent.state` R1 自动放行留审计）；状态落 `agent_todos` / `agent_goals`（v36，只追加）；规划模式 = hook 共享标志拦截非只读工具；ask 走进程内 `AskHub`（问题不落盘）+ `GET /v1/ask/pending` / `POST /v1/ask/answer`（契约追加，快照 fixture 同步）+ 桌面 / iOS `askAnswer` 命令与快照 `asks` 段 + shared/ui 提问卡（choices 字符串数组新形状）。③**原生委派**：`enable_v2_delegation`（`[delegation] enabled`，目录 `<data_dir>/delegation`）+ `ParentModelResolver`（子代理 = 父任务模型）；六协作工具映射 `agent.delegate`（R2）/ `agent.state`（R1）；`DelegationUpdated` 按 revision 去重落 Note。④AGENT_RULES 恢复任务推进 / 提问 / 委派指引（新工具名）。文档：ADR-0047 新开（ADR-0046 决策 2 标注被修正）、AGENT_RUNTIME §2.4/§4/§5/§7、PERMISSIONS（`agent.state` / `agent.delegate` 复活 + T-01）、TECH_STACK §1、AGENTS.md 铁律 4、COMPAT C-112/C-125 回归口径。验证：cli 260（228 单测含 kit 6 + e2e 7 含 loop 路径 in-flight 批准 / 拒绝两新测试 + contract_api 20 含 ask 端点往返）+ desktop 33 + shared/ui 50 + gallery 11 全绿（2026-11-19）；iOS 编译与真实模型下的委派 / 提问 / 规划链路留人工 |
| P1.83 | 侧栏底部入口换五枚贴纸位图 + Tab 配色互换 | 已完成（待人工验收） | 判据：面板底部入口（工作台 / 任务 / 记忆 / 应用 / 通讯）五个 tab 全部走位图贴纸——源贴纸图去阴影后按白边紧裁转无损 WebP（`shared/ui/src/assets/ui/tab-*.webp`，带 alpha），`ui-icons.ts` 注册 `tab-home / tab-tasks / tab-memory / tab-apps / tab-comms`，`SidePanel` 的 `tabImageIcons` 五位全接（未注册仍回落图标字体；`task-clipboard` 保留——画廊 `ui-assets.gen.ts` 仍引用）；配色与原档互换（2026-11-22 人工指示）：kit `Tabs` 新增浅色档 `barColor` / `pillColor` 覆盖，底部入口传白轨道 `#FFFFFF` + 灰胶囊 `T.defaultBg`。验证：shared/ui `nsh check` 绿；`nsh test` 68/70——2 项失败均为 `_visual.smoke`（1 项截图需 `--target` 真平台、headless 恒不可跑，1 项卡引导页「跳过」、并发引导改动所致），与本批无关；「右侧工作面板是一页工作台 + 底部入口，子页可进可回」专项通过。webp 观感与灰胶囊对比度留人工 |
| P1.84 | 负一屏默认清空（去掉看板与三卡） | 已完成（待人工验收） | 判据：左栏负一屏不再默认放任务看板（等待处理 / 进行中 / 今日完成）与日历 / 提醒事项 / 邮件卡（2026-11-22 人工指示：一开始就是空的）。根因：`parseLayout` 旧迁移把 ≤5 槽的存量布局（含用户清空的 `[]`）一律弹回默认布局，随后又被持久化——存档里的空布局被覆盖成看板 + 三卡。处置：`DEFAULT_LAYOUT` 清空，`LAYOUT_KEY` 升 `bots.home.widgets.v2` 弃用被污染的 v1 存量（v1 键保留在重置清理名单），`parseLayout` 收敛为纯校验（空数组合法、坏数据回默认 = 空）；清空后主页不再画「主页还是空的，加几个组件开始吧」引导与添加钮，加组件走「自定义主页」入口。验证：shared/ui `nsh check` 绿；`nsh test` 68/70（2 项失败仍是 `_visual.smoke` 的并发引导改动与真平台依赖，与本批无关）；空屏观感留人工 |
| P1.85 | 阶段一止血批：换机漏表 / Relay 挂起 / 预览泄漏 / iOS 幂等撞键 / IPC 连接池 | 已完成（待人工验收） | 判据（「全面性能优化实施指南」阶段一，2026-11-23 人工立目标）：①`export_data` 硬编码 19→53 表补全（souls / memories / chat_messages / model_profiles / agents / agent_todos / agent_goals / collab_\* / a2ui_\* / runs 等——此前换机导出静默漏掉核心个人资产），新增 `export_covers_all_schema_tables` 单测对照 sqlite_master 防再漏（只放行 sqlite 内部表与 FTS 虚表 / shadow 表），DATA_MODEL §7.3 同步。②Relay `tunnel.ts::dropTunnels` 的空 timer 换 `DISCONNECT_GRACE_MS = 15s` 真宽限：期内重连重放（P1.3 不变），过期 `headResolve(502)` 释放客户端与 DO 内存，已回头的流直接断流（半截响应无法重放）；`authorizeDevice` 改 `crypto.subtle.verify` 常量时间验签（原 `===` 比较 hex MAC 有时序侧信道）。③桌面 `preview.rs` 关窗回收：`OpenPreview` 加 token，`windowWillClose:`（照 pip.rs 的 delegate 模式）停加载 + 摘导航 delegate + 摘 `PREVIEWS` 条目——关掉的预览窗不再常驻 WebContent 进程内存。④iOS `chatIdempotencyKey` 与桌面桥同口径（requestId 优先、缺省哈希 + 毫秒时间戳——连续发「好的」「继续」不再撞键被吞）+ 失败补发 `chatSendError`（此前只 NSLog，三点动画干等看门狗 15s）。⑤桌面 `ipc.rs` JSON 请求改 `ureq` 进程级 Keep-Alive 连接池（原每请求 `TcpStream::connect` + `Connection: close`），传输失败用一次性连接重试一次再走 Relay 回退（池连接被重启断掉 ≠ 本机下线）。验证：`cargo test --workspace` 全绿（cli 263 含新增防漏表单测 / 桌面 39 / 契约 20 / e2e 7）+ server `bun run check` + `cargo fmt` 过；预览关窗内存回落、iOS 真机发送失败重试链路留人工 |
| P1.86 | 助理头像整包换成 open-bot-avatar 官方 7 款（1:1，Canvas 平铺）；脸拆成独立组件 | 已完成（待人工验收） | 判据：①**整包迁移**——上游 `examples.ts` 的 7 款定义（controller / barbell / mug / lightbulb / chat / sprout / watering-can）原样 vendored 到 `oba/examples.ts`（MIT）；`agent-head-characters.ts` 只留这 7 款 + 旧版 13 款 id 的回退表（存量 bot 不必迁移）。②**画法照上游**——`spec.flat` 造型用原生 Canvas 平铺：`fill(Path2D(官方 body.path), "evenodd")` 填主色 + 两颗墨色药丸眼，不跑体积切片推演（切片透视会把轮廓揉成方块，形状就不再是官方那张脸），也没有投影 / 高光 / 渐变 / 挤压微动。③**脸独立成组件**——`agent-face-eyes.tsx` 按上游 `eyes.ts` / `render.ts` 1:1 实现眼型（药丸 / 开心弧 / 等待细缝按 `{ arc, slit }` 逐点混合）、睁眼高度（眨眼 + 眯眼）与视线（`gazeRange` 行程内平移），六状态 + happy 心情，切换 420ms 形变；`<AgentFaceEyes>` 不牵渲染管线、按 1.75 倍眼距取景可单独平铺；贴纸多边形模块 `agent-face-stickers.ts` 删除。④**开销**——不再编译体积（原来 13 造型 ≈97 ms / 5.1 万轮廓点 / 410 KB 路径串），平铺造型每款只缓存一条 Path2D + 眼睛倍数 + 视线行程。实测（`nsh test --target macos --fps` 开画廊 AgentFace 页）：首屏 JS 峰值 1802→65 ms，内存 126.7→109.9 MB，JS 堆 24.3→17.3 MB。验证：`nsh check`（gallery / ui）通过、`nsh build gallery` 通过（3.1 MB js / 9.7 MB bytecode）；`nsh test --target macos` 截图与上游官方 `renderAvatarSvg` 逐款比对（手柄双侧握把 / 杠铃片 / 杯耳 / 壶嘴均在位）；画廊无头与 ui 的既有失败经 stash 基线复现，非本次引入 |

### 2.2 退出标准

- [ ] 本地 / Self-hosted / Managed 三种模式下同一任务行为一致：Local 与 Self-hosted 行为一致（策略判定、审批闸门、执行结果与审计语义相同；Self-hosted 经公网隧道复核）；**Managed 未实测**（需托管形态 + 计费环境），该项未过。
- [x] 主动服务在无用户授权时只产出「建议」，不执行副作用动作（流水线只写 `suggestions`，`accept` 才建任务且仍过策略引擎；`enabled=false` 时零产出）。
- [ ] 单用户月成本实测完成，定价文档与实测口径一致（算式可复算、中转层本地实测已交付；真实账单三项缺口未补，单用户月成本数字不出，定价与「无限中继」类表述禁止对外）。
- [x] 六端矩阵逐项有结论（通过 / 已知差异 / 不支持），见 `MATRIX.md`。
- [x] 签名下发闭环：能发布、能验证、能吊销；离线吊销过期策略已定义（序列回退与根不符一律拒绝）。
- [x] 可下发模块无法调用 `approval.*` / `grant.*` / `device.*`：模块 grant 无 loopback 网络、缺 `x-pally-native` 头的请求返回 `native_only`、契约标注三重防线。

### 2.3 明确不做

「无限中继」「无限任务」类表述；未测成本的对外报价承诺。

---

## 3. P2 — 跨 Bot 事件共享（Federation）

**目标**：在两个可信 Bot 之间安全共享**单个事件的部分字段**，全程可撤销、可审计。

### 3.1 交付物

| 编号 | 交付物 | 状态 | 验收方式 |
| --- | --- | --- | --- |
| P2.1 | Federation 身份：可验证身份 + 设备密钥（轮换/撤销） | 已完成 | 撤销后旧密钥不可再验签：Ed25519 身份（`federation.json` 0600，密钥可轮换、旧 key_id 退役）+ 对端公钥表（`federation_peers`，撤销即时不可验签），`fed identity` / `fed rotate` / `fed peer add` / `revoke` / `list` |
| P2.2 | 端到端加密通道 + 消息信封（`message_id`/`sender`/`recipient`/`created_at`/`expires_at`/`schema_version`/防重放） | 已完成 | 重放被拒、篡改信封「签名不符」：信封规范化 JSON 签名、过期即拒（TTL 上限 24h 夹取）、`federation_seen` 唯一约束防重放（先验签再登记）；出站默认加密（临时 X25519 ECDH + HKDF `pally-fed-v1` → AES-256-GCM，AAD 绑定信封头，密文在签名覆盖内），明文信封仅在对端未登记加密公钥时使用；跨端投递走 Relay 隧道并以投递证明鉴权（不共享 IPC token） |
| P2.3 | 字段白名单 + 大小校验 + 对方内容按不可信输入处理 | 已完成 | 恶意载荷不影响本地状态机：白名单 8 字段（title/start/end/location/notes/attendees/ticket_code/url），单字段 4 KiB、字段区 16 KiB、数组 ≤64、禁 null 与嵌套；字段只存 `serde_json::Value`，无路径把载荷变成工具调用 |
| P2.4 | 一次性短时许可 + 双边回执 | 已完成 | 许可与回执侧端到端可用：`federation_permits`（`pally fed permit issue --to --field --ttl`；`pally fed send --permit` 授权并**原子消费**，复用/过期/字段不匹配一律拒绝）+ 双边回执（收件自动签 `Receipt`、发送方 `pally fed receipt` 验签记 `federation_receipts`）+ 任务页「来自其他 Bot」预览段（已读只标记、不删数据）。界面预览卡已接（2026-11-05）：「共享…」打开预览卡——逐字段编辑（白名单 8 项、表单从空开始）+ 实时预览实际将发送的字段 + 确认才发 `fedShare`，结果含 `skipped_fields` 如实回显；未覆盖字段落入 `skipped_fields` 不发出（`ADR-0005`、`API_SPEC.md` §6.3） |
| P2.5 | 持续规则：范围有限、可撤销、有期限（`mode`/`scope`/`expires_at`） | 已完成 | 撤销即时生效：`federation_rules`（peer + scope + `mode=recurring` + `expires_at` 必填 + `revoked_at`），`authorize_share` 逐字段判授权且**默认不分享**，scope 外 / 过期 / 已撤销即拒；`fed rule add` / `revoke` / `list` |
| P2.6 | 共享审计（双边）与用户可查的共享清单 | 已完成 | 每条共享可定位到授权记录：出站写审计（含 message_id / 对端 / 字段数 / 授权来源 permit id 或 rule id，不含字段值）；收件自动签 `Receipt`（只声明收到、不回传字段），发送方 `fed receipt` 验签后记 `federation_receipts`；共享清单 = `fed outbox`（待回执/已确认）+ `fed inbox` 两侧 |
| P2.7 | 数据删除的诚实边界说明（已合法接收的数据无法保证远程物理删除） | 已完成 | 产品文案与文档一致：`MULTI_AGENT.md` §4.5 与 `pally fed` 帮助文本、`ADR-0005` 后果段一致；`PUBLIC-COPY.md` 给出 5 段可复用表述 + 禁语清单 + 发布前核对表 |

### 3.2 退出标准

- [x] 默认不分享：未显式授权时不会产生任何出站共享（`authorize_share` 无许可且无覆盖规则即拒；出站入口无授权直接失败）。
- [x] 每次共享只传白名单必要字段，无整包转发（加密信封的明文区为空，密文只有字段区）。
- [x] 一次性许可过期/撤销后不可重放（原子消费 `UPDATE … WHERE consumed_at IS NULL AND expires_at > now`；信封层另有 `federation_seen` 防重放）。
- [x] 不传远程执行权限：信封只有字段数据，没有工具名 / 调用位。
- [x] Persona 不参与安全判定（判定输入只有 action + resource + parameters + now + grants）。

---

## 4. P3 — 高级协作与优化

**目标**：在 P0–P2 已验证的前提下，才投入的复杂度。

| 编号 | 候选能力 | 状态 | 进入前提 / 验收方式 |
| --- | --- | --- | --- |
| P3.1 | 持续规则编排（多条件、多接收方） | 已完成 | 判据：多接收方 × 字段的授权矩阵可查（`federation::orchestrate` / `pally fed orchestrate`），批量发送只发被授权字段（`federation::share_to_many` / `pally fed send-many`），ACK 分组可复算（`federation::aggregate_acks` / `pally fed acks`）；授权判定全部在 CLI（`federation::authorize_share`），界面只读 `federation/inbox` 与 `federation/peers` 快照 |
| P3.2 | 多 Bot DAG 协同 | 已完成 | 判据：DAG 准入归 Scheduler（`ADR-0009`），`run_task` 准入闸门拦住依赖未满足的任务，失败传播确定性（failed/timed_out → failed，cancelled → cancelled，interrupted 不传播，不自动重试），**编排不跳过审批闸门**；依赖边由 `pally task dep` 建立并拒绝自依赖与环 |
| P3.3 | 直连/打洞实验（P2P 优先） | 进行中 | 判据：`pally relay probe` 给出 loopback 基线与隧道往返 P50/P95，`pally relay nat` 给出 NAT 映射分类（只测映射行为、不测过滤行为），真实网络数据不与本地模拟混用；未收口项为第二网络 NAT 分类与两端真实互连成功率（需另一网络环境） |
| P3.4 | Go Relay 迁移评估 | 已取消（迁移门槛随 ADR-0010 下线，改按实测成本与性能再议） | 原判据：`pally relay assess` 按 C1–C4 逐条给出「已满足 / 未触发 / 缺数据」，缺数据不给臆测结论；当前读数 C1 缺数据（真云账单未实测）、C2–C4 未触发，结论为「不动，继续用 Workers/DO」；**延迟不是判据**（迁 Go 省的是费用与控制权）。C1 复评需真实 provider 与真云 Relay 账单跑满两个计费月 |
| P3.5 | 好友 Bot / 关系 Persona | 已冻结（暂缓） | 先做可信个人 Agent，再做社交网络 |
| P3.6 | 多人协同 | 已冻结（暂缓） | 同上 |

**P3 的准入门槛**：P0–P2 的 NFR 关键项（SEC / REL / COST）已验收；未达标不立项。当前 SEC / REL 已验收、COST 未验收（§5.1 B），因此 P3.1–P3.4 只推进不依赖 COST 结论的部分，P3.5 / P3.6 保持冻结。

---

## 5. 冻结门槛

> 冻结条件（`PRD.md` §10 末尾）：**七个边界全部有结论 + NFR 关键项（SEC / REL / COST）完成验收 → 升 `1.0.0`**。
> 本节只做「结论在哪、验收到哪」的对照；结论原文不在此复述，一律指向所在文档。

### 5.1 1.0.0 冻结门槛对照

**A. `PRD.md` §10 上线前必须回答的七个边界**

| 边界 | 结论所在 | 状态 |
| --- | --- | --- |
| 数据边界 | 本机优先与分级（`DATA_MODEL.md` §7；保留期 `retention_days` 默认 30，§7.2）；Relay 不落盘、只见密文（`ADR-0013`、P1.2 E2E）；导出/迁移（P1.8）；删除的诚实边界（P2.7、`PUBLIC-COPY.md`） | 有结论 |
| 授权边界 | `PERMISSIONS.md`：R0–R3 分级、审批绑定 `action + resource + params_hash + expiry`、撤销即时生效；跨 Bot 用一次性许可 / 持续规则（P2.4 / P2.5） | 有结论 |
| 身份边界 | 设备公钥与轮换/撤销（P1.1）、联邦身份 `rotate/retire` 与对端撤销即不可验签（P2.1）、Persona 不参与安全判定（§3.2） | 有结论（多账户体系待需求，单用户自托管下 owner 即账户，不构成缺口） |
| 失败边界 | 幂等键 `task:step:params_hash` + 结果未知不盲目重放 + 冷启动 `interrupted` 需显式决断（P0.4、§1.2；`PERMISSIONS.md` 威胁清单） | 有结论 |
| 成本边界 | `COST-MODEL.md`：算式可复算、中转层本地实测；**真实 provider 账单 / 真云 Relay 账单 / 托管开销三项缺口**（P1.7） | **无结论** |
| 适配边界 | `MATRIX.md` 六端逐格结论（P1.6）+ 版本锁定（`TECH_STACK.md` §7） | 有结论 |
| 责任边界 | 企业 / 跨境 / 日志保留 / 删除 / 第三方条款下的安全责任划分——尚无成文结论（仅 `ADR-0001` 提及一句），也未排期 | **无结论** |

**B. NFR 验收（`PRD.md` §8；关键项 = SEC / REL / COST，与 §4 准入门槛同口径）**

| 编号 | 证据所在 | 状态 |
| --- | --- | --- |
| NFR-SEC-1 权限隔离 | work_dir 越界即拒、模块 grant 无 loopback / 高危接口（§2.2）、审批只影响绑定任务、联邦信封不传远程执行权限（§3.2）、落盘 0600 / 0700（`DEPLOYMENT.md` §6） | 已验收 |
| NFR-SEC-2 审批完整性 | §1.2 第 5 条（`approval` 5 项专项用例） | 已验收 |
| NFR-REL-1 断线恢复 | P1.3：位置型游标续传 + 409 回退 / 越界 + Relay 在途重放 | 已验收 |
| NFR-REL-2 任务一致性 | §1.2 第 5 条（状态机 6 项 + store 4 项） | 已验收 |
| NFR-PRIV-1 数据最小化 | 日志脱敏四层规则、`usage_records` 只存数字、联邦只传白名单字段（§3.2） | 已验收 |
| NFR-COST-1 单用户月成本 | P1.7 / §2.2 第 4 条 | **未验收**（关键项） |
| NFR-UX-1 跨端一致性 | `MATRIX.md`（P1.6） | 已验收 |
| NFR-PORT-1 可迁移 | P1.8 `pally port export/import`（17 张表；联邦私钥不导出） | 已验收 |
| NFR-PERF-1 性能 | 延迟项有定义环境下的 P50/P95（中转层本地 372 req/s、P50 2.4 / P95 3.4 ms；隧道本地模拟附加 2.56 ms、真云经代理 P50 769 ms）。进程 RSS 已实测（2026-11-05，测法见 `TESTING.md` §3.3；本机 Apple Silicon / macOS 26 / debug 构建 / faux provider，2s 采样）：`pally serve` 空闲 P50=P95≈13.7 MB（n=45）、3 个 faux 任务在跑 P50=P95≈19.1 MB（n=40）、桌面壳空闲 ≈175 MB（n=30，档位上限 768 MB） | 部分（非关键项；真实 provider 负载与 release 构建未测） |

**C. 冻结前剩余阻塞**（按 A / B 两表汇总）

- [ ] **成本边界 / NFR-COST-1**：真实 provider 账单跑满一个计费周期 + 真云 Worker/DO/D1 账单 + 托管形态开销 → 回填 `COST-MODEL.md`，勾选 §2.2 第 4 条，定价复核（P1.7）。
- [ ] **责任边界**：企业 / 跨境 / 日志保留 / 删除 / 第三方条款的安全责任划分——需产品拍板后成文（直接在 `PRD.md` §10 作答或另立文档，并同步 `PUBLIC-COPY.md` 禁语）。未排期。
- [x] **NFR-PERF-1 的 RSS 口径**：2026-11-05 已在定义环境实测（serve 空闲 ≈13.7 MB / 轻载 ≈19.1 MB、桌面壳 ≈175 MB，测法与口径见 `TESTING.md` §3.3）。真实 provider 负载与 release 构建数字待有账单环境时一并补（随 P1.7）。

**D. 不阻塞冻结、但尚未收口**（各自在交付物行内有「余项」，此处只汇总）

| 项 | 卡在哪 | 性质 |
| --- | --- | --- |
| P1.8 Managed 灰度 | 托管形态 + 计费（§2.2 第 1 条「Managed 未实测」） | 产品决策 |
| P1.9 真机装包与吊销演练 | 同一代码路径已在模拟器脚本化（`apps/host/scripts/drill-signing.sh`），真机留人工 | 人工验收 |
| P1.11 余项 | Dodo 商户账户 / Payment Link / secrets 配置与真实支付联调（ADR-0016）；真实上报端点 | 商业版发布前提 |
| P3.3 第二网络 NAT 分类 + 两端互连 | 需另一网络环境 | 实验项 |
| P1.1 多账户体系 | 待需求（单用户自托管下 owner 即账户） | 待需求 |
