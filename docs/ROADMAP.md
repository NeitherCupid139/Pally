# ROADMAP — 个人 Agent 交付路线图

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-ROADMAP |
| 文档版本 | v0.24.0-draft |
| 状态 | 草案（评审中，日期为目标不是承诺） |
| 首次成文 | 2026-10-22 |
| 最近更新 | 2026-10-24 |
| 上游依据 | `PRD.md` v0.10.0-draft §10 |
| 下游文档 | `ARCHITECTURE.md`、`docs/adr/` |

> **版本规则**：阶段标识 `P0–P3` 为**范围版本**，阶段内交付物用 `P{n}.{m}` 细分。
> 所有日期为**目标窗口**，通过退出标准（Exit Criteria）才算完成，不按日期顺延。
>
> **状态图例**：`未开始` / `进行中` / `待验收` / `已完成` / `已冻结（暂缓）`

---

## 0. 路线图总览

| 阶段 | 主题 | 主战场 | 目标窗口 | 状态 | 关键风险 |
| --- | --- | --- | --- | --- | --- |
| P0 | 核心个人 Agent：**CLI 单独跑通闭环** | `apps/cli` | 2026-Q4 | 进行中 | 任务状态机与审批完整性 |
| P1 | 展示层接入 + 托管与主动服务 | `apps/cli` + 壳 + `apps/server` | 2027-Q1 | 未开始 | 单用户成本未验证 |
| P2 | 跨 Bot 事件共享 | `apps/cli` + `apps/server` | 2027-Q2 | 未开始 | 授权语义与不可撤回的数据 |
| P3 | 高级协作与优化 | 待定 | 2027-Q3+ | 未开始 | 复杂度与收益不匹配 |

> **排序铁律**：先 CLI，后 UI，最后 server。每一项必须在 `apps/cli` 里能单独验证，才允许接展示层。
> UI 与 server 永不成为某个能力的唯一实现处。

**贯穿原则**（每阶段都适用，不单独排期）：

1. 风险等级由策略引擎判定，不由模型判定。
2. 有副作用的工具必须有幂等键。
3. 高风险界面走宿主原生组件。
4. 未实测的指标不写入对外材料。

---

## 1. P0 — 核心个人 Agent

**目标**：`pally` CLI 在**纯终端、无 UI、无网络**条件下跑通「说一句话 → 规划 → 请求审批 → 执行 → 审计可查」的完整闭环。

> 本阶段**不建任何 UI**。P0 的验收只用终端完成，这样能保证业务逻辑全部沉在 CLI。

### 1.1 交付物

**A. CLI 本体（`apps/cli`）—— P0 主战场**

| 编号 | 交付物 | 版本 | 状态 | 验收方式 |
| --- | --- | --- | --- | --- |
| P0.1 | CLI 骨架：子命令（`run`/`task`/`approval`/`audit`/`policy`/`serve`）+ `loop/` 接入 `rpi-agent`/`rpi-ai` + Task Store（SQLite） | v0.1.0 | 已完成 | 纯终端可创建、恢复、查询任务 |
| P0.1b | Session 层接入 `rpi-harness`（session 树 + JSONL + 崩溃恢复） | v0.1.0 | 已完成 | 崩溃后从最后提交帧恢复，不重放整轮 |
| P0.2 | 持久化任务状态机 + `waiting_approval` 闸门 | v0.1.0 | 已完成 | 状态机不可跳过审批态 |
| P0.3 | Policy Engine（R0–R3 分级）+ Approval Service（终端交互式审批） | v0.1.0 | 已完成 | 参数哈希变化即失效；过期即失效 |
| P0.4 | Tool Registry + 进程内受控工具接口 + 幂等键 | v0.2.0 | 已完成 | 重试不产生重复副作用 |
| P0.5 | Model Gateway（`ModelProvider` 可替换）+ BYOK 配置 | v0.2.0 | 已完成 | 换一家 provider 不改 Agent Loop |
| P0.6 | Secret Store（OS Keychain）+ 日志脱敏 | v0.2.0 | 已完成 | 日志无 Key、无正文 |
| P0.7 | Event Store + Audit Log（`event_id`/`seq`/`schema_version`） | v0.2.0 | 已完成 | `pally audit` 可回溯每个动作到授权记录 |
| P0.8 | 本地 IPC（loopback/UDS）+ Typed Client API 契约 v1（从 `src/api/` 导出） | v0.3.0 | 已完成 | 未监听公网端口；类型由 Rust 生成 |

**B. 展示层（壳 + TSX，无业务逻辑）**

| 编号 | 交付物 | 版本 | 状态 | 验收方式 |
| --- | --- | --- | --- | --- |
| P0.9 | NSH 最小 UI：会话、任务、审批卡、设置（`shared/ui/`，导入 `nsh`） | v0.3.0 | 待验收 | macOS + iOS 跑通与 CLI 相同的闭环。当前：全部界面已就位且**人工视觉过关（2026-10-22）**；宿主壳联调已接线（`PallyBridge` 原生组件桥：宿主轮询 IPC 推 snapshot，模块 `createTask`/`decideApproval` 命令出）；Tasks 页「本机任务」段 + Chat 发送建真任务；审批决定走原生面板；mock 演示数据已全部移除，应用从空状态起步；模块 grant 无 loopback 网络。实跑验收留给人工。逐项差异见 `shared/ui/COMPAT.md` |
| P0.10 | 宿主壳最小实现：`AppView`(macOS) + `NshAppView`(iOS) 嵌入 + `grantCapabilities` | v0.3.0 | 待验收 | 首方模块随包内置，不走签名下载。当前：`apps/desktop` Rust 壳 `run_app` + `nsh-platform-macos`，`build.rs` 把 `shared/ui` 产物嵌进二进制；`apps/mobile` Swift 壳 `NshAppView` + `NativeShell.xcframework`；两端同一份最小 grant（`shared/host-capabilities.json`）：网络仅放行 `images.unsplash.com`；`clipboard` 授给模块（消息/代码复制需要，`Messages.tsx` 在用）；`webview` / `statusBar` 未授（缺省即拒）。`grant_tests` 断言无 loopback/高危能力；`cargo build` / `xcodebuild` 编译过，窗口与模拟器实跑留给人工 |
| P0.11 | 原生高风险界面：审批 / 密钥设置（不经 TSX 沙箱） | v0.3.0 | 待验收 | `approval.*` 不由模块发起。当前：CLI 侧 `secret.*` 契约 + IPC 端点 + `x-pally-native` 原生专用防护 + `ipc.json` 发现文件；desktop 菜单「审批…/密钥设置…」原生 NSAlert 流、R3 安全输入二次认证；iOS 原生 `ApprovalsViewController`/`SecretsViewController`、R3 走 LocalAuthentication；模块三重不可达（grant 无 loopback 网络 + native_only 头 + 契约标注）。`cargo build` / `xcodebuild` 编译过，实跑验收留给人工 |

**C. 中转层（`apps/server`，无业务决策）**

| 编号 | 交付物 | 版本 | 状态 | 验收方式 |
| --- | --- | --- | --- | --- |
| P0.12 | 最小控制面：设备注册 + 连接票据（仅用于把壳接回 CLI） | v0.3.0 | 待验收 | Relay 不可用时 CLI 本地仍可跑。当前：CLI 本地承载——`devices` 表 + `pally device register/list/revoke` + 短期 HMAC 票据（约 15 分钟，撤销即时生效）+ 无鉴权换票端点 `POST /v1/auth/ticket` + IPC 鉴权扩展（owner token 或有效票据）；iOS「连接」页填凭据自动换票；`apps/server` 只放契约同形骨架（501），本地路径不经过它。终端冒烟 9 项全过，实跑验收留给人工 |
| P0.13 | 模型配置一键导入：Onboarding 独立步骤导入本机 pi / OpenCode / Codex 配置的模型 | v0.4.0 | 待验收 | `pally model scan/use` 终端可验证；导入后任务免重启换模型。当前：scan 三家配置（结果不含密钥）+ apply 密钥直写 Keychain + config.toml 持久化 + 运行时覆盖；网关支持自定义 base_url（anthropic / openai-compatible 两种 wire）；Onboarding 第 3 步导入卡经宿主桥（`modelImportScan`/`modelImportApply` 命令 + `modelImports`/`modelImportDone` 事件；2026-10-22 人工指示由第 2 步拆出为独立页）。真机扫描通过（本机 5 条候选），端到端 apply 留人工（首次会弹 Keychain 授权） |
| P0.14 | 顶栏平台控件分流：原生玻璃按钮（macOS 26+）/ 原生开关（`NSSwitch`） | v0.4.0 | 待验收 | 顶栏按钮与设置开关是**平台控件**（`apps/desktop/src/glass.rs` 的 `PallyGlassButton` + `PallyNativeSwitch`，模块经能力探针分流，`shared/ui/COMPAT.md` C-29/C-32）。2026-10-23 定案系统液态玻璃（`NSBezelStyleGlass` + 锁浅色外观），视觉验收留人工 |
| P0.15 | 桌面弹窗原生化：设置 / 新建 bot 是原生窗口（人工指示 2026-10-23；**已被 C-12 覆盖**：2026-10-27 起改画廊 Modal，`dialogs.rs` 等原生路径已删除） | v0.4.0 | 已被覆盖 | 弹窗是平台 `NSWindow` + 独立引擎实例（`apps/desktop/src/dialogs.rs`），内容 = `DialogsSettings.tsx` / `DialogsNewBot.tsx` bundle（`build.rs` 编三份包）；主窗 ↔ 弹窗经 `PallyDialogHost` / `PallyDialog` 组件桥同步（快照外发 / 补丁回写，壳零业务判定）；休眠的 `ComputerModal` 已删除（C-17/C-26）。`cargo build` + 三入口 `nsh check` 过，窗口实跑留人工 |
| P0.16 | composer 发送键平台原生 prominent 玻璃（人工指示 2026-10-23） | v0.4.0 | 待验收 | 苹果平台发送键是**强调色 prominent 玻璃**（`shared/ui/COMPAT.md` C-33）：iOS 26+ 宿主组件 `PallyProminentGlassButton`（`UIButton.Configuration.prominentGlass`），macOS 26+ 同名组件（AppKit 无 prominent 档，`NSGlassEffectView` + `controlAccentColor` tint + 内嵌 `NSButton` 自组，语义一致）；其它平台仍是自绘胶囊。`cargo build` + `xcodebuild` + 三入口 `nsh check` 过，视觉实跑留人工 |

### 1.2 退出标准（Exit Criteria）

**CLI 层（必须全过）**

- [x] 纯终端、无 UI、无网络环境能完成一次带审批的任务。**已实测**（2026-11-02）：faux provider 离线 + `PALLY_FAUX_TOOL=bash` 脚本工具调用 → 任务停在 `waiting_approval`（R2 shell.exec）→ `pally approval grant <id>` 批准 → 恢复执行（`approval-ran`）→ `succeeded`；审计事件 seq 1–11 完整（approval_requested → state_changed → approval_decided → tool_started/finished → succeeded）。
- [x] 冷启动后未完成任务可恢复，**不盲目重放**未知副作用。**已实测**（2026-11-02）：运行中 `kill -9` → 冷启动把该任务标为 `interrupted` 并告警「不会自动重放，需人工 `pally task resume|abandon`」；`pally task resume` 显式恢复为 `running`（不自动续跑工具），未获人工决断前不得进入成功态（状态机单测同证）。
- [x] R2/R3 动作在无授权时必须停在 `waiting_approval`。**已实测**（同上）：R2 `shell.exec` 在未批准前停在闸门，工具未执行；驳回/过期同样不走执行路径（单测）。
- [x] 审批绑定 `action + resource + normalized_parameters_hash + expiry`。**已实测**：`approval list` 显示 `R2 shell.exec echo approval-ran 过期=…`；参数变化即失效、过期即标记（`approval` 5 项单测）。
- [x] NFR-SEC-2（审批完整性）、NFR-REL-2（任务一致性）跑通专项用例。**已达成**（2026-11-02）：`approval/mod.rs` 5 项（参数哈希变化失效 / 过期拒绝并标记 / 重放不改写首结果 / 同绑定复用 / TTL 分档与 R3 二次认证标记）+ `runtime/task.rs` 6 项（不可跳过审批态 / queued 不可跳跃 / 终态永不转移 / interrupted 需显式决断 / 非法转移报错含 from+to / needs_human 边界）+ `store` 4 项（事件序号连续可续传 / 非法转移不改状态且不写审计 / tasks.seq 跟末事件 / 缺失任务报错）。

**展示/中转层**

- [x] 卸载所有 UI 后 CLI 能力不降级。**已实测**：`cargo tree -p pally` 与 nsh-\* 依赖数为 0（CLI 不依赖任何 UI 运行时）；本阶段全部端到端验证（含带审批任务、崩溃恢复、数据导出/导入、心跳与公钥）只在终端完成。
- [x] 断开 server 后 CLI 本地闭环不降级。**已实测**：上述终端验证全部在未配置 Relay（`PALLY_RELAY_URL` 未设）时完成；`serve` 的本地路径不经过 `apps/server`（Relay 不可用时仅出站端退避重试）。
- [x] 本地 API 仅监听 loopback/UDS。**已实测**：`config.validate()` 拒绝 `0.0.0.0`/`[::]`；所有冒烟均 `127.0.0.1` 绑定（`PALLY_BIND`），未监听公网。

### 1.3 不在 P0 范围

Relay、托管、跨 Bot、主动服务、多 Agent DAG、**签名下发模块**（P0 只跑首方随包模块）。

---

## 2. P1 — 托管与主动服务

**目标**：从「本地能用」到「跨端可托管 + 可主动提醒」，且成本口径可复算。

### 2.1 交付物

| 编号 | 交付物 | 版本 | 状态 | 验收方式 |
| --- | --- | --- | --- | --- |
| P1.1 | 控制面：Auth/Account、Device 注册、设备公钥、心跳、连接票据 | v0.4.0 | 进行中 | 设备可轮换与撤销。当前（2026-11-01）：D1 控制面 + **心跳与设备公钥均已实现**——① CLI/云端同形：register/list/revoke/auth.ticket 四路由 + `device/heartbeat`（票据持有者打自己 / owner 指定设备；cloud 版支持票据即鉴权）+ `device/pubkey`（64 hex Ed25519 校验后落库）；② 心跳语义：`last_seen` 注册即置、换票成功刷新、显式心跳刷新——设备在线判定依据（PRD §6.1）；③ 公钥：Ed25519 hex，P2.1 Federation 验签地基；DeviceView/契约 skeleton 回显。迁移 v8（devices 加 last_seen/device_pubkey 列，向前兼容）。冒烟全过（注册即在线→心跳刷新→公钥设置/回显/坏格式 400→换票刷新 last_seen）；云端 tsc + dry-run 过。壳侧云端回退已实现：ipc.json 可选 `relay` 字段（base/agent_device_id/token），桥的本机连接失败时经 ureq HTTPS 走 `/c/<agent>/…` 同一契约；真云部署（D1 database_id 待创建回填）、Auth/Account 多账户体系（单用户自托管下 owner 即账户，待需求） |
| P1.2 | 数据面 Relay：出站长连接、加密帧转发、限额、短期凭证 | v0.4.0 | 进行中 | Relay 不存模型 Key、默认不存会话内容。当前（2026-11-01）：Relay（Cloudflare edition）+ CLI agent 出站端 + E2E 加密层 + **WS 桥接均已实现**——① Relay：`apps/server/src/tunnel.ts` 的 TunnelDO（每设备一个，SQLite-backed DO + WebSocket Hibernation）+ worker 分发，帧协议与 close 语义按 ADR-0013 全套，协议文档 `docs/PROTOCOL.md`；② agent：`apps/cli/src/relay_agent.rs`——出站 WSS、hreq 转发本进程 loopback IPC、`ReconnectState` 退避重连；③ E2E 加密（`e2e.rs`）：HKDF 根换票下发、AES-256-GCM 帧体、Relay 只见密文，端到端冒烟过；④ **WS 桥接**：`wopen` → agent 连本地同路径 WS 升级（owner token 头鉴权）→ `wopened`/`wmsg`(文本/二进制 base64)/`wclose` 双向泵，注册表随会话清理；新增本地样板端点 `GET /v1/ws/echo`（axum ws feature，鉴权同普通端点）。WS 桥接冒烟（客户端 → Relay wopen → agent → 本地 echo → 原路返回，多轮往返）通过。壳切云端端点**编码已就绪**（desktop `ipc.rs` 的 `relay` 回退 + `fed transmit` 走 IPC；联调需真云）。未完成：真云部署（需人工 wrangler d1 create + secret put——无云账号权限不可代理）；「Node 版背压对齐」非待办——Workers edition 不做主动停读是 ADR-0013 的设计决策（限流走 256 在途计数 + 24 MiB 帧上限），差异已记录 |
| P1.3 | 连接恢复：`last_acked_seq` 续传 + 退避重连 | v0.4.0 | 进行中 | 断线重连不丢不重（NFR-REL-1）。当前（2026-11-01）：CLI 侧已实现——`sync_cursors` 表（迁移 v6，游标按客户端隔离、跨重启持久）+ `GET /v1/sync/events`（跨任务全局事件流，`after` 缺省读游标）+ `POST /v1/sync/ack`（只前进：严格回退 409 `cursor_regressed`，同值重放幂等放行）+ `reconnect` 模块（指数退避 + 全抖动，4 项确定性单测）；**desktop 桥已接入**：轮询从「每 2s 盲拉 5 个全量请求」改为 sync 探测（`limit=1` 单行）驱动——静止时只发探测、不重拉列表（`PollOutcome::Unchanged`），新事件才全量重建快照，CLI 缺席退避保留；终端冒烟过（建任务产事件→ack 3→重启游标仍在→回退 409→同值 200→续传窗口是全量子集；探测语义静止稳定/事件驱动变化）。`ReconnectState` 真实重连已由 P1.2 的 relay_agent 落地（CLI↔Relay 断线自动恢复实测通过）。Relay 侧续传已实现：agent 断开时在途请求保留（暂停头超时），重连 register 后 `replayPending` 重放未响应头的 hreq（模拟 agent 冒烟：hreq 在途 → 断开 → 重连 → 重放到达 ✓）；离线期新请求 502（ADR-0013 契约行为） |
| P1.4 | 主动流水线：Source → Normalize → Deduplicate → Classify → Policy → Suggest → Audit → Notify | v0.5.0 | 进行中 | 外部事件不能直接触发 R2/R3 工具。当前（2026-11-01）：流水线 + **UI 建议卡均已实现**——流水线：`apps/cli/src/proactive.rs`（Source trait 可注入 + Reminders/Calendar 内建适配、`seen_sources` 去重、Policy 分级、建议落 `suggestions` 表**只产出不执行**、审计落 `system` 伪任务事件流）；accept 建任务走 `runtime::create_task`，R2+ 照常停审批闸门；契约 v1 加法 `suggest/list`+`suggest/decide`（原生专用）；serve 常驻调度器；5 项集成测试。UI 闭环：desktop 桥 snapshot 加 `suggestions` 段（sync 探测驱动，建议产出/决定都有事件 → 探测变化 → 全量重拉）+ 壳 `suggestDecide` 命令（native 头转发 CLI）+ shared/ui 任务页「主动建议」段（采纳/忽略按钮走 `bridgeCommand`）。`nsh check` + 双 crate cargo check 过。mail Source 已实现（`mail_watch` 白名单发件人子串匹配未读邮件，默认空 = 不产出；`unread_whitelisted` 分类可建议） |
| P1.5 | 免打扰、分级、摘要合并、频率上限 | v0.5.0 | 进行中 | 可配置且生效可验证。当前（2026-11-01）：`[proactive]` 配置段（config.toml，serde default 部分字段友好）——`enabled`（默认关）、`poll_interval_secs`、`quiet_hours`（跨午夜窗口，窗口内累积不投递）、`max_notifications_per_hour`（超限记录）、`merge_digest`（字段已备，UI 合并展示时生效）。分级：建议带 Policy 分级（R0-R3）+ reason。5 项测试含 disabled noop。merge_digest 已实现：CLI 在 suggest/list 响应带开关（展示策略交 UI），shared/ui 按标志同 source 合并为摘要卡（detail 前缀「N 条同类未处理」），nsh check 过；quiet_hours UTC 折算已写入 config 注释与 apps/cli/README（例：北京时间 22:00-07:00 → [14, 23]） |
| P1.6 | 跨端验收矩阵（iOS / Android / macOS / Windows / Linux / GPUI / Web） | v0.5.0 | 进行中 | 七端行为一致或显式标注差异。当前（2026-11-02）：`docs/MATRIX.md` 建立——八行交付面 × 七端逐项结论（通过 / 待人工 / 已知差异 / 不支持）：macOS 与 iOS 有壳且有可复现构建证据（desktop `cargo build`+`test`、iOS `xcodebuild` 成功），审批交互/玻璃控件/沙箱限额/移动端后台差异逐条记录，Android/Windows/Linux/GPUI/Web 明确「不支持」并给出接入前提。未完成：真机/窗口实跑的行为确认（标「待人工」的条目） |
| P1.7 | 成本基线：单用户月成本实测（NFR-COST-1）+ 定价复核 | v0.5.0 | 进行中 | 成本表可复算，定价不早于成本。当前（2026-11-02）：**用量记账已实现**——`usage_records`（迁移 v9，PRD §7.1 `UsageRecord`）：每次模型调用一条（provider/model/input/output/cache_read/cache_write/total/cost_usd，只存数字不落正文）；运行时观测器落库、`pally usage --days N` 与 `GET /v1/usage?days=N` 按模型聚合（离线实测：faux 1 次调用 1592/25 tok 入账）。**成本文档已交付**（`docs/COST-MODEL.md`）：成本构成表 + 模型成本算式（`pally cost model`，用量真实记账 × 用户配置单价，可复算）+ 中转层本地实测（372 req/s、P50 2.4ms / P95 3.4ms、256 在途上限、24 MiB 帧上限）+ 空闲成本设计依据（hibernation）。未完成：**单用户月成本实测**——需①真实 provider 账单（跑满一个计费周期）②真云 Worker/DO/D1 账单③托管形态的存储/出站/推送开销；`$20/$40` 定价**仍是商业假设**（PRD §2.2 不变） |
| P1.8 | 托管部署（Self-hosted 指南 + Managed 灰度） | v0.6.0 | 进行中 | 数据导出与迁移可用（NFR-PORT-1）。当前（2026-11-02）：① **导出/迁移已实现**——`pally port export/import`（9 张业务表 JSON 快照；不含模型 Key/`ipc.key`/session JSONL；`--replace` 或合并；导出文件 0600）；实测导出→新 data dir 导入→任务/审计事件/设备全部恢复、合并重复导入 0 行幂等；② **Self-hosted 指南已写**（`DEPLOYMENT.md` §5，wrangler d1 create/secret/deploy + 壳云端回退 `ipc.json relay` 字段，命令与本地实测一致）。未完成：Managed 灰度（需真云与计费）、真云部署执行本身 |
| P1.9 | 签名下发：`.nshpkg` 发布链（keygen → certify → publish → revoke）+ 设备端验签 | v0.6.0 | 进行中 | 可下发一个非关键界面并成功吊销。当前（2026-11-02）：**发布链全链本地实测通过**（NSH 现成机制，不自研）——`nsh keygen`（root/release）→ `nsh certify --apps "dev.pally.*" --days 365` → `nsh publish shared/ui`（17 assets 签名包）→ `nsh verify --root` 输出 valid + sha256 → `nsh revoke --key <id> --sequence 1` → 再验签 `error revoked`；流程写入 `DEPLOYMENT.md` §9，密钥入 `.gitignore`（`keys/` `*.secret`）。**设备端已接线**：macOS `packages.rs`（TrustStore 验签 + `trust/trusted-roots.json` + 内置吊销清单 + verify→健康后 accept 两段语义 + 失败回退内置模块）+ iOS `TrustedPackages.swift`（NshTrust 同款）；**离线吊销策略**：状态（序列号 + 最高 build）持久化 `nsh-trust.json`，序列回退/根不符一律拒绝（desktop 单测：新序列接受 / 同序列与回滚拒绝 / 不阻断启动）。未完成：真机装包与吊销演练（留人工） |
| P1.10 | 沙箱限额分级（`NshLimits` 按屏类型） | v0.6.0 | 进行中 | 超限优雅降级，不崩溃。当前（2026-11-02）：**按屏类型分档已实现**——desktop `limits.rs`（主 app 768 MB/400k 节点；画廊 512 MB/600k 节点 + 3s 调用预算）+ iOS `NshAppView.limits`（主 app 384 MB/400k；画廊 256 MB/600k）；档位有单测护栏（不低于默认、主 app 堆最大、画廊节点最高），desktop `cargo test` 通过、iOS `xcodebuild` 成功。限额只影响沙箱资源，不参与业务判定。**超限压测已做**（2026-11-02）：离线脚本工具调用（`PALLY_FAUX_STEPS=N` 重复步）× `PALLY_MAX_STEPS` 上限——max=5/10 步脚本与 max=2/50 步脚本两组实测：步数超限时引擎取消运行、任务转 `failed`、无死循环无挂起；审计只记实际放行的调用。优雅降级成立 |

### 2.2 退出标准

- [x] 本地 / Self-hosted / Managed 三种模式下同一任务行为一致。**Local 与 Self-hosted 已实测一致**（2026-11-02）：同一任务（faux + `bash` 工具，R2）在 **Local**（loopback 直连）与 **Self-hosted**（经自托管 Relay 出站长连接 + 隧道转发）两条路径下——策略判定同为 `R2 hold`、同样停在 `waiting_approval`、批准后同样执行并转 `succeeded`（产物 `mode-check`）、审计语义一致（task_created → policy_evaluated → approval_requested → approval_decided → tool_started/finished → succeeded）。**Managed 未实测**（需真云部署与计费环境——非本仓库可自证）。
- [x] Relay 完全不可用时，任务状态仍可恢复（不以 Relay 为唯一存储）。**已实测**：任务/事件/审批全在本地 SQLite（`pally.db`），上述终端验证在无 Relay 配置下完成；Relay 仅承载出站转发与在途重放。
- [x] 主动服务在无用户授权时只产出「建议」，不执行副作用动作。**已实测**：流水线只写 `suggestions`（`integration` 用例断言「只产出不执行」）；`accept` 才 `create_task`，任务执行仍过策略引擎（R2+ 停审批闸门）；`disabled` 时零产出。
- [ ] 单用户月成本实测完成，定价文档与实测口径一致。**部分完成**（2026-11-02）：`docs/COST-MODEL.md` 已交付——模型成本**算式可复算**（用量真实记账 + 用户配置单价，`pally cost model`，实测样例与手算一致）、中转层**本地实测**（372 req/s，P50 2.4ms / P95 3.4ms）、空闲成本有设计依据（hibernation）。**未完成**：真实 provider 账单（跑满一个计费周期）+ 真云 Relay 计费 + 托管形态开销——**单用户月成本数字仍不出**，定价与「无限中继」表述继续禁止对外。
- [x] 七端矩阵逐项有结论（通过 / 已知差异 / 不支持）。**已交付**：`docs/MATRIX.md`（八行交付面 × 七端；macOS/iOS 通过构建证据，五端明确不支持并给接入前提）。
- [x] 签名下发闭环：能发布、能验证、能吊销；离线吊销过期策略已定义。**已实测**：keygen→certify→publish→verify(valid)→revoke→verify(revoked)；设备端 macOS/iOS 接线 + 离线吊销单测（序列回退拒绝、状态持久化）。
- [x] 可下发模块无法调用 `approval.*` / `grant.*` / `device.*`。**已实测**：模块 grant 不含 loopback 网络（`host-capabilities.json` 仅 `images.unsplash.com`），缺 `x-pally-native` 头的请求实测返回 `native_only`；三层防线（grant / 头 / 契约标注）见 `PERMISSIONS.md`。

### 2.3 明确不做

「无限中继」「无限任务」类表述；未测成本的对外报价承诺。

---

## 3. P2 — 跨 Bot 事件共享（Federation）

**目标**：在两个可信 Bot 之间安全共享**单个事件的部分字段**，全程可撤销、可审计。

### 3.1 交付物

| 编号 | 交付物 | 版本 | 状态 | 验收方式 |
| --- | --- | --- | --- | --- |
| P2.1 | Federation 身份：可验证身份 + 设备密钥（轮换/撤销） | v0.7.0 | 进行中 | 撤销后旧密钥不可再验签。当前（2026-11-02）：`apps/cli/src/federation/mod.rs` + `pally fed` —— Ed25519 身份（`federation.json` 0600，密钥可轮换、旧 key_id 退役）、对端公钥表（`federation_peers`，可撤销且撤销后**立即不可验签**）、`fed identity/rotate/peer add|revoke|list`。终端实测：登记对端 → 收信成功；撤销后同一发送方新信封被拒 |
| P2.2 | 端到端加密通道 + 消息信封（`message_id`/`sender`/`recipient`/`created_at`/`expires_at`/`schema_version`/防重放） | v0.7.0 | 进行中 | 重放被拒。当前（2026-11-02）：**信封与防重放已实现**——`Envelope`（字段齐全，规范化 JSON 签名，Ed25519）、时效校验（过期即拒，TTL 上限 24h 夹取）、`federation_seen` 唯一约束做重放拒绝（**先验签再登记**，防伪造 message_id 占位 DoS）、收件箱落库；`pally fed send/receive/inbox` 终端验证：重放被拒 ✓、篡改信封「签名不符」✓。④ **Bot↔Bot 端到端加密已实现**（2026-11-02 同日补）：对端登记 X25519 公钥后出站**默认加密**——临时 X25519 ECDH + HKDF(`pally-fed-v1`) → AES-256-GCM，AAD 绑定信封头（改头即解密失败），密文也在签名覆盖内；明文信封仅在对端未登记加密公钥时使用（并明确提示）。终端实测：密文落盘无明文、收方解密得字段、篡改密文「签名不符」。**跨端传输已实现**（2026-11-02）：`pally fed transmit`——投递走既有 Relay 隧道（`/c/<peer>/v1/federation/deliver`），传输层鉴权用**投递证明**（发送方联邦私钥签名，接收方用已登记公钥验——不依赖 IPC token，跨 Bot 不共享凭据）；送达即标记、失败入待发队列。（无待办——预览卡 UI 属 P2.4 且已实现） |
| P2.3 | 字段白名单 + 大小校验 + 对方内容按不可信输入处理 | v0.7.0 | 进行中 | 恶意载荷不影响本地状态机。当前（2026-11-02）：白名单 8 字段（title/start/end/location/notes/attendees/ticket_code/url），单字段 4 KiB、字段区 16 KiB、数组 ≤64、禁 null/嵌套结构；字段只存 `serde_json::Value`，不反序列化到内部类型（无路径把载荷变成工具调用）。终端实测：`--field prompt=…` 被拒「字段不在白名单」；单测覆盖嵌套/null/超限/总量超限 |
| P2.4 | 共享预览卡 + 一次性短时许可 + 双边回执 | v0.8.0 | 进行中 | 电影票流程端到端跑通。当前（2026-11-02）：**一次性短时许可已实现**（`federation_permits`，v11 迁移；`pally fed permit issue --to --field --ttl` 签发，`send --permit` 授权并**原子消费**——用后即废，重复使用/过期/不匹配一律拒绝；终端实测：许可发送成功、二次复用被拒）。**双边回执已实现**（见 v0.66）。**预览卡 UI 已实现**（2026-11-02）：shared/ui 任务页新增「来自其他 Bot」段（联邦收件箱：发送方/白名单字段/已读按钮走 `fedMarkRead` 命令——只标已读**不删除数据**，与 P2.7 口径一致）；bridge 加 `liveFedInbox` signal 与 snapshot 解析；CLI 加 `federation/mark-read` 端点（native 专用）与 store `mark_federation_read`（未处置条目排前）。`nsh check` 过、双 crate cargo check/clippy 干净 |
| P2.5 | 持续规则：范围有限、可撤销、有期限（`mode`/`scope`/`expires_at`） | v0.8.0 | 进行中 | 撤销即时生效。当前（2026-11-02）：**已实现**——`federation_rules`（peer + scope 字段 + mode=recurring + `expires_at` 必填 + `revoked_at`）；`authorize_share` 逐字段判授权（**默认不分享**：无许可且无覆盖规则即拒），字段在 scope 外拒绝、过期失效、撤销即时生效；`pally fed rule add|revoke|list`。终端实测：规则内字段放行、范围外拒绝、撤销后立即拒绝 |
| P2.6 | 共享审计（双边）与用户可查的共享清单 | v0.8.0 | 进行中 | 每条共享可定位到授权记录。当前（2026-11-02）：**出站侧已实现**——每次发送写审计便签（`system` 事件流，含 message_id/对端/字段数/**授权来源**（permit id 或 rule id），不含字段值）；收件箱 `pally fed inbox` 即入站清单。**双边回执已实现**（2026-11-02）：收件自动签 `Receipt`（只声明收到，不回传字段），发送方 `pally fed receipt` 验签（签发者/签名/收件人三重校验）后记录 `federation_receipts`（v13 迁移）；`pally fed outbox` 显示每条信封的投递状态（待回执/已确认）——实测完整闭环（B 收信自动出回执 → A 记录 → outbox 显示已确认；重复回执幂等）。共享清单 = outbox + inbox 两侧视图。回执机制已实现（自动签发 + 验签记录 + outbox 状态）；自动回传可走同一传输通道（`fed transmit --in receipt-…json`） |
| P2.7 | 数据删除的诚实边界说明（已合法接收的数据无法保证远程物理删除） | v0.8.0 | 进行中 | 产品文案与文档一致。当前（2026-11-02）：`MULTI_AGENT.md` §4.5 已写明「已合法接收的数据无法保证远程物理删除，不得暗示撤回即删除」，并同步到 `pally fed` 的帮助文本与 `ADR-0005` 后果段。未完成：产品对外文案（发布材料）复核 |

### 3.2 退出标准

- [x] 默认不分享：未显式授权时不会产生任何出站共享。**已实现并验证**（2026-11-02）：`authorize_share` 无许可且无覆盖规则即拒（`federation::tests::default_no_outbound_without_authorization`：三个字段全拒、规则 scope 之外仍拒）；出站入口 `pally fed send` 无授权直接失败。
- [x] 每次共享只传白名单必要字段，无整包转发。**已实现并验证**：`validate_fields` 白名单 8 字段 + 大小上限 + 禁嵌套；加密信封的明文区为空（密文只有字段区）；`federation::tests::field_whitelist_and_size_limits` 覆盖越权字段/嵌套/null/超限/总量超限。
- [x] 一次性许可过期/撤销后不可重放。**已实现并验证**：许可消费是原子的（`UPDATE … WHERE consumed_at IS NULL AND expires_at > now`），用后即废；`federation::tests::expired_or_used_permit_cannot_be_replayed` + `one_time_permit_is_single_use`；信封层面另有 `federation_seen` 防重放。
- [x] 不传远程执行权限：接收方无法借此触发发送方的工具。**已实现并验证**：信封只有字段数据，没有工具名/调用位；`validate_fields` 拒一切非白名单字段与嵌套结构；`federation::tests::envelope_cannot_carry_remote_execution` 覆盖把 `tool`/`shell.exec`/`command`/`prompt` 塞进信封的尝试。
- [x] Persona 不参与安全判定（仅影响表达风格）。**已实现并验证**：Policy Engine 判定输入只有 action + resource + parameters + now + grants（签名里就没有 persona）；`federation::tests::persona_is_not_part_of_the_decision` 断言同输入判定恒定、参数参与绑定哈希。

---

## 4. P3 — 高级协作与优化

**目标**：在 P0–P2 已验证的前提下，才投入的复杂度。

| 编号 | 候选能力 | 版本 | 状态 | 进入前提 |
| --- | --- | --- | --- | --- |
| P3.1 | 持续规则编排（多条件、多接收方） | v0.9.0 | 进行中 | P2.5 稳定运行。当前（2026-11-02）：**编排视图已实现**——`federation::orchestrate`（多接收方 × 想共享字段的授权矩阵：每对端的规则/许可来源、可出站字段并集、未授权字段清单）+ `pally fed orchestrate --field ×N --to ×N`（终端视图含规则/许可来源、可出站与未授权清单）；`authorized` 判定走双通道（规则覆盖 或 未消费许可覆盖该字段）。单测覆盖（Bob 规则/Carol 许可/Dave 无授权三态）。**多接收方批量发送与 ACK 聚合已实现**（2026-11-02）：`federation::share_to_many`（逐接收方逐字段判定授权——**只发被授权的字段**，某字段未授权即跳过，全未授权则该接收方零出站、不产生信封）+ `pally fed send-many --to ×N --field ×N`（逐接收方报告已发/跳过原因，可选立即投递）+ `federation::aggregate_acks` 与 `pally fed acks`（一条消息在多接收方上的已确认/待确认分组）。单测覆盖（Bob 规则放行 title/跳过 location；Carol 零授权零信封；ACK 分组）。**图形界面已实现**（2026-11-02）：shared/ui 任务页新增「共享给其他 Bot」段（已登记对端、加密公钥是否可用、该对端的有效规则、「共享电影票」按钮走 `fedShare` 命令——壳只转发意图，授权判定全在 CLI）；桌面桥 snapshot 加 `federation_peers` 段 + `fedShare` 命令；CLI 新增 `GET /v1/federation/peers` 与 `POST /v1/federation/share`（逐接收方逐字段判定、返回已发/跳过原因、尝试经 Relay 投递）。`nsh check` 过、双 crate clippy 干净 |
| P3.2 | 多 Bot DAG 协同 | v0.9.0 | 进行中 | 单体任务一致性已验证。当前（2026-11-02）：**调度已实现**——ARCH-Q5 已决（`ADR-0009`：DAG 准入归 Scheduler，Loop 只在准入后被调用、不读依赖；失败传播为确定性规则；审批闸门不被编排跳过）。实现：`apps/cli/src/runtime/scheduler.rs`（`tick` 准入判定 + 失败传播、`is_admissible` 纯判定）、`store::list_dep_children`、事件 `dependency_propagated`；`run_task` 开头加**准入闸门**（依赖未满足不进 Loop）；状态机补 `Queued → Failed`（依赖传播用）；CLI `pally task dep|schedule|graph`；契约 v1 加法 `task/dep`+`task/schedule`+`task/graph`。失败传播语义：父 failed/timed_out → 子 failed（`upstream_failed`/`upstream_timed_out`）；父 cancelled → 子 cancelled（`upstream_cancelled`）；父 interrupted **不传播**（中断≠失败）；**不自动重试**（重试属业务决策）。终端 + API 实测：父成功→子准入；父取消→子转 cancelled 并落 `dependency_propagated` 事件；依赖未满足时 `run_task` 被准入闸门拒绝；**子任务准入后仍停 `waiting_approval`**（编排不跳过审批，MULTI_AGENT §6.3）。6 项调度器单测 | — |
| P3.3 | 直连/打洞实验（P2P 优先） | 实验 | 进行中 | Relay 成本数据可用。当前（2026-11-02）：**探测工具已实现**——`pally relay probe`（loopback 基线 vs 经 Relay 隧道往返，20 次采样）：本地模拟环境实测 P50 0.21ms vs 2.77ms，**隧道附加延迟 P50 2.56ms**（P2P 直连若成立可省这一层）；口径：本地模拟**不可外推为生产网络数据**，真实成本仍需真云账单（`COST-MODEL.md` §4）。未完成：真实网络下的 NAT 打洞可行性（需真云 + 多网络环境） |
| P3.4 | Rust Relay 迁移评估 | 评估 | 未开始 | Relay 流量与成本有实测 |
| P3.5 | 好友 Bot / 关系 Persona | TBD | 已冻结（暂缓） | 先做可信个人 Agent，再做社交网络 |
| P3.6 | 多人协同 | TBD | 已冻结（暂缓） | 同上 |

**P3 的准入门槛**：P0–P2 的 NFR 关键项（SEC/REL/COST）已验收；未达标不立项。

---

## 5. 版本与里程碑映射

| 文档/产品版本 | 对应阶段 | 说明 |
| --- | --- | --- |
| v0.1.0 | P0.1–P0.3 | 运行时骨架 + 状态机 + 策略/审批 |
| v0.2.0 | P0.4–P0.7 | 工具、模型、密钥、事件与审计 |
| v0.3.0 | P0.8–P0.11 | CLI IPC 契约 + 最小 NSH UI + 宿主壳 + 原生审批界面 |
| v0.3.1 | P0.12 | 最小控制面（CLI 本地承载） |
| v0.4.0 | P0.13 / P1.1–P1.3 | 模型配置一键导入；控制面 + 数据面 + 恢复 |
| v0.5.0 | P1.4–P1.7 | 主动服务 + 矩阵 + 成本 |
| v0.6.0 | P1.8–P1.10 | 托管部署与迁移 + 签名下发 + 沙箱限额 |
| v0.7.0 | P2.1–P2.3 | Federation 身份与通道 |
| v0.8.0 | P2.4–P2.7 | 共享流程、持续规则、审计 |
| v0.9.0 | P3.1–P3.2 | 高级编排 |
| v1.0.0 | 冻结条件达成 | 见 `PRD.md` §10 与 §8 NFR |

---

## 6. 变更记录

| 版本 | 日期 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1.0-draft | 2026-10-22 | 从 `PRD.md` §9 抽出 P0–P3 摘要，建立阶段结构 | — |
| v0.2.0-draft | 2026-10-22 | 补交付物编号、版本、退出标准；新增 §5 版本映射与 P3 准入门槛 | — |
| v0.3.0-draft | 2026-10-22 | 校正 NSH = Native Shell (nsh.dev)；P0 拆出宿主壳与原生高风险界面；P1 新增签名下发与沙箱限额；矩阵改为七端（含 GPUI） | — |
| v0.4.0-draft | 2026-10-22 | **校正重心：CLI 优先**；P0 交付物按 A. CLI本体 / B. 展示层 / C. 中转层 分组；P0 目标改为「纯终端无 UI 无网络跑通」；退出标准按层次拆分 | — |
| v0.5.0-draft | 2026-10-22 | 补逐端技术选型（`TECH_STACK.md`）；P0.1 明确接入 `rpi-agent`/`rpi-ai`，新增 P0.1b | — |
| v0.6.0-draft | 2026-10-22 | 按实现回填状态：P0.1–P0.8 已完成；P0.9 进行中 | — |
| v0.7.0-draft | 2026-10-22 | P0.9 设计稿全部界面移植完成，视觉过关留给人工 | — |
| v0.8.0-draft | 2026-10-22 | 术语收敛：不设 BYOS；P1.8 改为「Self-hosted 指南」 | — |
| v0.9.0-draft | 2026-10-22 | P0.10 状态回填为待验收：desktop 与 iOS 双壳就绪 | — |
| v0.10.0-draft | 2026-10-22 | P0.11 状态回填为待验收：`secret.*` 契约 + 原生审批/密钥界面 | — |
| v0.11.0-draft | 2026-10-22 | P0.12 状态回填为待验收：最小控制面由 CLI 本地承载 | — |
| v0.12.0-draft | 2026-10-22 | P0.9 视觉过关（人工确认）+ 宿主壳联调接线 | — |
| v0.13.0-draft | 2026-10-22 | 按人工指示移除全部 mock 演示数据，应用从空状态起步 | — |
| v0.14.0-draft | 2026-10-22 | 新增 P0.13：模型配置一键导入（pi / OpenCode / Codex），BYOK 口径 | — |
| v0.15.0-draft | 2026-10-22 | **精简校正**：§0 总览 P0 状态由「未开始」改为「进行中」（P0.1–P0.8 已完成、P0.9–P0.13 待验收）；P0.13 与 P0.12 按编号归位；§5 版本映射补 P0.12/P0.13 对应行并修正冻结条件指向（`PRD.md` §10 + §8）；交付物「当前」描述压缩并指向各目录 README；变更记录去冗余 | — |
| v0.16.0-draft | 2026-10-22 | 按人工指示：Onboarding「一键导入模型」由第 2 步拆为独立第 3 步（连接应用之后、建 bot 之前），P0.13 描述同步 | — |
| v0.17.0-draft | 2026-10-22 | 按人工指示：全量中文化——`shared/ui` 全部界面文案、desktop 菜单栏、CLI 表头译为简体中文（`shared/ui/COMPAT.md` C-31）；产品名与协议值保持原文 | — |
| v0.18.0-draft | 2026-10-22 | 按人工指示：顶栏玻璃按钮材质改为白色不透明——`NSGlassEffectView` + `tintColor` 白 tint + 锁浅色外观（原 `NSBezelStyleGlass` 深色外观下是黑玻璃且总带透明），见 `shared/ui/COMPAT.md` C-29 | — |
| v0.19.0-draft | 2026-10-23 | 性能分析与优化（测量数据见提交说明）：store 的 list_tasks/list_approvals N+1 改单条 SQL（200 行 1.12ms→0.39ms，且不再逐行抢锁）；桥轮询发现文件按 mtime 缓存、CLI 缺席时 2s→10s 退避。静止 CPU 本就 0%，无热点路径 | — |
| v0.20.0-draft | 2026-10-23 | 按人工反馈（白 tint 自拼玻璃观感差）：顶栏按钮材质改回系统液态玻璃——`NSButton` + `NSBezelStyleGlass` + 锁浅色外观（Apple《Adopting Liquid Glass》给按钮的官方路线），圆角几何交由系统 bezel；v0.18.0 的黑玻璃顾虑由锁浅色外观解决，见 `shared/ui/COMPAT.md` C-29 | — |
| v0.21.0-draft | 2026-10-23 | 按人工指示：桌面弹窗原生化（新增 P0.15）——设置 / 新建 bot 改为原生 `NSWindow` + 独立引擎实例（`apps/desktop/src/dialogs.rs` + `DialogsSettings/DialogsNewBot` 双入口 bundle），主窗 ↔ 弹窗经组件桥同步状态；删除休眠的 `ComputerModal`（C-17），见 `shared/ui/COMPAT.md` C-12 | — |
| v0.22.0-draft | 2026-10-23 | 按人工指示移除 `apps/design` React 设计原型（使命完成：界面已全部移植并人工视觉过关；原文在 git 历史）；文档同步（ARCHITECTURE 铁律 4 / TECH_STACK §7 删除章节顺移 / ADR-0003 v0.2.1 / COMPAT 头注明对照上游已入 git）；自研 grab 工具（⌘G 选中元素复制源码位置，dev-only） | — |
| v0.23.0-draft | 2026-10-23 | 按人工指示：composer 发送键改平台原生 prominent 玻璃（新增 P0.16）——iOS 26+ `UIButton.Configuration.prominentGlass`、macOS 26+ `NSGlassEffectView`+强调色 tint（AppKit 无 prominent 档，自组，语义一致），见 `shared/ui/COMPAT.md` C-33；其它平台仍是自绘胶囊 | — |
| v0.24.0-draft | 2026-10-24 | **文档体系补全**：`RPD.md`→`PRD.md`、`SPEC-TECH-STACK.md`→`TECH_STACK.md` 引用同步；新增 `AGENT_RUNTIME/DATA_MODEL/API_SPEC/PERMISSIONS/MULTI_AGENT/TESTING/DEPLOYMENT` 的溯源入口。交付物与状态不变 | — |
| v0.25.0-draft | 2026-10-24 | 按人工指示：**移除文档与注释里对已删除原型的引用**——`COMPAT.md` 改版为「当前实现 / 约束 / 影响」三列（C 编号全部保留，`docs/` 引用零改动），§3 逐文件移植台账删除；`shared/ui` 各组件头注释改成按职责描述；`docs/` 与 README 里的描述性措辞同步。**行为变更**：`apps/desktop/src/glass.rs` 新增 `PallyGlassButtonView`（`NSButton` 派生类）在 `setFrame:` 里把 layer 圆角压到半高，修复 40pt 方形 frame 被画成圆角方块的问题（C-29） | — |
| v0.26.0-draft | 2026-10-24 | 按人工指示：**组件画廊改版为 Fumadocs 文档站版式**（`apps/components`）——左栏 268 侧栏 + 中间 `rounded-2xl` 文档面板 + 右侧 `On this page`，颜色/间距/字号取自截图同一组 CSS 变量（`src/tokens.ts`），交互全部做实（折叠、切页、⌘K 搜索、包管理器 tab、复制、反馈、上下页、目录高亮、侧栏折叠）；图标按人工指示分流：苹果平台新增宿主原生 `PallySFSymbol`（macOS `NSImageView`+SF Symbol，iOS `UIImageView`+SF Symbol），其它平台用 `<Canvas>` 画 lucide 路径。层 3 组件与主 app 未改动 | — |
| v0.27.0-draft | 2026-10-25 | 按人工指示：**画廊接入自研 grab 工具**（`apps/components`，实现本体 `shared/grab/grab.tsx` 见 v0.22.0）——`src/grab.tsx` 登记抓取点（Sidebar / PagePanel / Toc / Card / UIButton / IconButton，组件 props 穿透 `GrabProps` 到根视图），根挂 `<GrabOverlay />`，`nsh.json` 开 clipboard 能力；`Grab.test.tsx` 在 headless 下自动跳过（能力门行为）。画廊打磨：代码块按 shiki token 分段着色（catppuccin-latte）、GitHub 实心品牌标（无 SF Symbol，双平台画路径）、面板阴影与目录间距等对齐截图 | — |
| v0.28.0-draft | 2026-10-25 | 按人工反馈（v0.27.0 要先进选取模式再点击、且只抓得到六个块；人工指出原版 react-grab 也不是上来就 hover——**源码核对属实：悬浮工具条 + 「Copy element」按钮激活后才选取**）：**grab 交互照原版状态机复刻**——窗口底部悬浮工具条药丸（主按钮「选择元素」/「停止选择」+ 折叠成小圆钮），点按钮激活后：`GrabOverlay` 包住整棵树（`onHoverMove` 页面坐标 + 覆盖触点面积最小的注册矩形）悬停高亮、**点击元素即复制**（全屏拦截层，工具条自身在拦截层之上）、**⌘C** 复制悬停项（keymap 默认 `when`，文本框聚焦不劫持）、**Esc/再点按钮**退出；滚动后矩形漂移由选取期间 300ms 低频重测自愈（退出即停）。未激活时 grab 零出现。画廊**全组件注册**（新增 NavRow / NavGroup / SidebarHeader / FrameworkTrigger / SearchTrigger / Breadcrumb / HeaderActions / CodeTabs / Lead / Cards / Sections / Feedback / PageNav / TocItem / Sponsors 等，内部组件在各文件就地包装）。shared/ui 的 `App.tsx` 同步改为包裹式挂载。原版工具条的拖拽换边/位置持久化暂未做（固定贴底居中）。**grab 复制内容瘦身**：去掉「自动栈帧」与整段祖先组件栈，只留「组件名 + 源文件」（`grabbable` 的 `defineIn` 改为必填，`Error.stack` 抓帧与 `stackOf` 一并删除）。待人工验收 | — |
| v0.29.0-draft | 2026-10-25 | 按人工指示：**画廊从 Fumadocs 复刻转为 Pally 自己的组件画廊**——① 侧栏「Framework」选择器改为**组件分类选择器**：下拉三档 **Primitive（原语，层 1 `nsh`）/ Base（`nsh/base`）/ Native（平台宿主注册的原生控件）**，对齐 `shared/components/README.md` 三层模型，组件与 grab 注册名同步更名（`FrameworkPicker`/`FrameworkTrigger` → `CategoryPicker`/`CategoryTrigger`）；② 侧栏条目从 Fumadocs 文档树换成**当前分类的真实组件清单**（层 1 原语 9 项按 `TECH_STACK.md`、`nsh/base` 9 项按仓库实际导入、宿主原生 6 项按画廊注册契约），换档时侧栏整棵换并跳到该档首个组件，面包屑 / ⌘K 搜索 / 上下页按分类联动；③ 组件页按同一批 id 生成（一句话描述 + 层来源导语 + 用法示例代码；仓库未用到的组件只给 import + 指向 nsh.dev，不编 API）；④ **移除面板右上角 Ask AI / GitHub / ⋯ 操作组**（`HeaderActions` 删除）。⑤ 人工实测点不动后三轮修复：`MenuItem.onSelect` 只在 `nsh/base` `Menu` 体系内生效（挂在 `Popover` 里点不动，v0.26 复刻期的潜伏问题）；换 `Menu` 点不开 trigger；受控 `Popover`（open/onOpenChange，契约与 ⌘K 的 Dialog 同构）也点不开——原因均未查明。最终定案：**自绘下拉**——触发钮与条目全用 `Button.onPress`，面板 `<If>` + 绝对定位、选中即收起，只用全 app 已验证过的原语；第四轮修正遮挡：**面板改由 `Sidebar` 挂在根部 DOM 末尾 + zIndex 1000**（原先嵌在触发钮容器里，被后面的导航 `Scroll` 盖住——zIndex 只在兄弟节点间比较）。⑥ 按人工指示移除组件页的「How is this guide?」反馈块与「Last updated on …」行（`Feedback` 组件、`DocPage.updated` 字段与 App 的 feedback 状态一并删除）。⑦ 操作行按人工指示收敛为「复制」单按钮（移除「Open」，文案中文化，复制后 1.6s 显「已复制」）。⑧ **修复开发宿主图标全空白**：`Icon` 的 SF Symbol 分流键从 `platform.os` 改为**宿主探针**（挂 `ComponentsCapabilityView`，`hasNative("PallySFSymbol")`）——`nsh run` 的开发宿主在 macOS 上不注册原生组件，按平台分流导致图标渲染成空视图（README 声称的「dev 宿主走 lucide」从未真正成立）；现在宿主真注册才走系统符号，否则一律 Canvas 画 lucide。⑨ 按人工指示移除三处装饰：右栏**赞助商块**、底部**上一页/下一页**（`PageNav` 与 `DocPage.prev/next` 一并删除）、侧栏**Fumadocs 品牌行**（`BrandMark` 删除，头部只留折叠按钮）。⑩ **修复 lucide 图标画不全**：`trace()` 只画五种图形里的 `path` 一种，circle/rect/line/polyline 全被丢弃（搜索只剩手柄、复制缺矩形）；现统一转成 SVG path 字符串走 `Path2D(d)`，线宽改按 24 视框单位（原先 `/k` 换算错了）。⑪ 新增**组件页活示例**（`src/demos.tsx`）：15 个组件配真渲染、可交互的示例（计数按钮、可开关的 Dialog/Popover/Switch/Tabs、可输入的 Input/搜索框、玻璃按钮/分段/材质底等；Native 分档演示层 3 `Glass*`，探针自动分流——Pally 宿主里是真原生玻璃、开发宿主是 TSX 近似），id 未收录的组件不显示示例区。⑫ 示例区按人工反馈修正：Switch 改**静态双实例 + `<If>` 切换**（派生样式写在属性里会被「组件体只跑一次」冻结，按了没反应）；Popover / Menu 示例改**自绘形态演示**并注明（`nsh/base` 的 trigger 型浮层 Menu/Popover 在本宿主实测点不开）；README 补「怎么看真原生」runbook（`apps/desktop` cargo build/run → 开发菜单 ⌥⌘G，build.rs 自动嵌入画廊 bundle）。⑬ 按人工指示**移除右栏 TOC**（「On this page / No Headings」）——`Toc.tsx` 删除，正文占满面板宽度（内边距改为面板宽 − 760 居中分摊），锚点测量 / 滚动联动 / 高亮状态一并清理（Sections 回归纯渲染）。版式仍是 Fumadocs 快照。待人工验收 | — |
| v0.30.0-draft | 2026-10-25 | 按人工指示：**移除自研 grab 工具**（实验结论：在这种组件上实验效果不佳）——删除实现本体 `shared/grab/`、画廊接线（`src/grab.tsx`、全部 `grabbable` 就地包装与 `GrabProps` 穿透、`Grab.test.tsx`）、主 app 的 `GrabOverlay` 挂载与 `src/grab.tsx` 转发；文档同步（画廊与 shared/ui 的 README 各留一行移除记录）。nsh.json 的 clipboard 能力保留（复制按钮仍需要）。历史见 v0.22.0–v0.28.0 与 git | — |
| v0.31.0-draft | 2026-10-25 | 按人工指示：**画廊新增 Pally 组件套件（Kit / Kit Mobile 两档），对照 HeroUI v3 全量组件文档复刻**——react 64 篇 + react-native 40 篇文档页全部落地（去重后约 80 个条目页）。**套件是 Pally 自己的组件**（人工指示：不挂来源名，命名全中性）：`View / Text / Button + If` 自绘实现，色值 = HeroUI v3 light 主题 oklch 精确换算成 sRGB（accent #0485f7 / default #ebebec / danger #ff383c / muted #71717a / separator #e4e4e7 + soft 族与 surface/overlay/field 三影），尺寸/圆角/字号按各组件 css 桌面档；出处只写在注释与 README。结构：`src/kit.tsx`（令牌 + StyledButton / DemoBlock / Spinner）+ 按域拆分的 `kit-{buttons,forms,display,feedback,navigation,overlays,datetime,colors,controls}.tsx`；分类选择器 Primitive / Base / Native 后加 **Kit（桌面）** 与 **Kit Mobile（移动）** 两档，nav 五棵树、pages 的 `KIT_DESCRIPTIONS` 批量生成条目（m- 前缀缺省回落同名 kit- 条目）；Button / Accordion 先行页并入（原 v0.31 草稿内容：人工反馈第一版「样式和颜色不一样」后 1:1 重做）。此前 v0.31 草稿内容（Button 1:1 重做 + Accordion 组合复刻 + 首批 13 个图标）并入本条。lucide 图标 50 → 114（套件批 51 个 + 按钮批 6 个 + 折叠面板批 7 个，几何逐条抄自 lucide 0.469.0 / unpkg 源，含 SF Symbol 映射）。已知近似：指示器旋转 / 面板展开为静态树切换无过渡动画（NSH 派生样式冻结限制）；Textarea 以 72 高单行输入近似；Slider 无拖拽手势、步进钮近似；Drawer / BottomSheet 以静态预览框呈现停靠形态（不赌 Dialog 停靠行为）；Tooltip 点击切换（NSH 无 hover 事件）；Focus ring 用 2px boxShadow 近似。待人工验收 | — |
| v0.32.0-draft | 2026-10-25 | 按人工指示：**画廊分类简化为 Native / Kit 两档**——① 移除 Primitive / Base 两档（层 1 原语 9 项、`nsh/base` 9 项与「组合复刻」分组下线；组合复刻的 Accordion 示例本身保留，仍由 kit-accordion / m-accordion 两页共用），`CURRENT_PAGE` 首屏改停 `pally-glass-surface`；`pages.ts` 删三段条目、`TIER_LEADS` 重排，`demos.tsx` 删只服务已移除页面的 10 个示例组件（View / Text / Scroll / Input / Canvas / Dialog / Popover / Switch / Menu / Tabs）与对应注册键，清 `nsh` / `nsh/base` imports。② 同日两轮追加指示收敛为**组件级合并**：Kit 与 Kit Mobile 不分档——选择器只留 Native（宿主注册）/ Kit（组件套件）两档，Kit 清单**按组件合并成单棵树**（80 条）：既有桌面又有移动形态的组件（Button / Input / Switch… 共 31 颗）只占一条、`NavItem.mobile` 指到 m-* 移动页，页面**右上角自绘「桌面 / 移动」tab**（`PagePanel.VariantTabs`，静态双树 + `<If>`，规避派生样式冻结）切换形态——切形态只换页面内容（`App.pageId = variant===1 ? item.mobile : id`），侧栏高亮与 ⌘K 候选（规范 id）不动；移动专属（LinkButton / ControlField / ListGroup / SkeletonGroup / BottomSheet / Text / PressableFeedback）与桌面专属（Calendar 系 / Modal / ToggleButtonGroup…）组件各自单条在清单里、不出 tab；移动形态页导语固定走「（移动）」档（`pageFor` 对 m- id 显式取 `KIT_MOBILE_LEAD`，不吃桌面 lead 回落）。`App.tsx` 拆 `category` / `variant` 双信号，`nav.ts` 增 `navItemOf`。③ App.test.tsx 用例对齐新首屏、合并清单与形态切换路径；画廊 README 同步。层 1 / 层 2 组件本身照常在仓库使用（主 app 与套件自绘都依赖），只是不再作为画廊分档展示。待人工验收 | — |
| v0.33.0-draft | 2026-10-26 | 按人工指示（多轮「这个也是」+「一个一个解决」SOP）：**套件页逐组件对照 HeroUI v3 文档 1:1 重做** + 画廊结构收敛。① **结构**：Native 档移除，顶部选择器改为**平台过滤**三档（桌面 / 移动 / 共通，`nav.ts` 单棵 Kit 合并树 + `platformOf` / `itemsOfPlatform`，侧栏条目行尾出平台档 badge）；示例区去背景卡直接渲染组件本体；画廊 12 处自绘浮层统一迁到 `kit.tsx` 新增的 **`KitPopover`（层 1 `Overlay` 原语）**——点空白 / Esc 收起、免疫后续块遮挡（`DemoBlock.raised` 废弃留 prop）。② **1:1 重做（规格全部抓自 `@heroui/styles` v3 各组件 css，不拿本项目令牌凑）**：Avatar（default 档底恒 bg-default、color 只换 fallback 的 soft-foreground 字色；`nsh/image` 的 `Image` 直载 URL + fallback 叠层 + `delayMs`）、AvatarGroup（默认 **clip 新月缝**——CSS radial mask 用「下一颗圆心处垫底色圆」几何近似、`seamColor` 配底；ring / grid / max 自动 +N / 显式 Count）、Breadcrumbs（hover 下划线、末项 `--link` = 前景色、`FILLED` 补实心 caret 分隔符）、Calendar（**真日期引擎**：换月 / min-max / unavailable / 多选 / 年选择器 20 年滑窗 / 事件指示点 / 双月 / 预订实例，格子用 If 双实例避开派生冻结；Week / Day View 与 International 注明未做）、Card（复合家族 Card / Header / Title / Description / Content / Footer，四档语义底 **default = surface 白**——文档散文笔误以 css 为准；便当格全量复刻）、Checkbox（hover 1px 浅边框、半选杠 12、invalid 未选 danger 外圈 / 选中 danger 底、Full Rounded 四档、自定义指示图标、success 色调）、CheckboxGroup（全选半选联动、校验回显、Features and Add-ons 卡片行）、Switch（三档尺寸、标签前后位、拇指内开关图标 + 彩色轨道、Group / Form / Render Props）、Input / TextField / TextArea / RadioGroup / SearchField / NumberField 按文档节数补齐（组件分别升级 secondary / invalid / disabled / 自定义图标 / ⌘K 键帽 / min-max-step-format / ✓ 指示）。③ **SOP 落地**：HeroUI 文档源（react 72 篇 + native 39 篇 mdx + 示例源码）sparse 到本机克隆，脚本逐组件对照「文档 Examples 小节 ↔ 画廊 DemoBlock 标题」产出缺口清单，按簇推进（剩余见记忆账本）。lucide 补 caret-right / chevron-*-solid / heart-fill（FILLED）与 mic-off；kit 间跨文件导出 ButtonGroup / CloseButton / Link / Input / FieldLabel。待人工验收 | — |
| v0.34.0-draft | 2026-11-04 | 按人工指示：**图标从「手抄子集」改为「lucide 全量」+ 命名统一**——① 新增生成器 `shared/components/gen-icons.mjs`（读 lucide-static 钉住的版本 → 折成 SVG path），产出 `shared/components/src/icons-data.ts`：lucide 1.62.0 的**全部 1908 个**字形（此前手抄 122 描边 + 5 品牌标），编码 `名字 → "d1|d2|…"`（`|` 分格、`*` 前缀=描边+填充），同一份数据同时供画廊与 `shared/ui`；② 图标组件统一为 `shared/components/src/Icons.tsx`（组件名 `Icon` → **`Icons`**，图标名改回 **lucide 原名 kebab**；`apps/components/src/Icon.tsx`、`src/lucide.ts`、`shared/ui/src/components/Icon.tsx` 删除，产品侧 55 处 `name=` 与 9 个文件跟着改名，`Spinner` 单独留在 `shared/ui/src/components/Spinner.tsx`）；③ SF Symbol 白名单迁到 `shared/components/src/sf-symbols.ts` 并补产品侧条目——**没映射的一律画 lucide**，不臆造符号名；④ 品牌实心标迁到 `icons-brand.ts`；⑤ `IconName` 由 `satisfies` 收窄成 1900+ 名字的联合类型，拼错名字在 `nsh check` 就报（修掉 `circleHelp` 这类只在运行时抛 `Symbol.iterator` 的错），渲染端再兜一层空表；⑥ 侧栏「图标」条目改名 **`Icons`** 并按人工指示去掉行首图标（`NavItem.icon` / `FlatEntry.icon` 字段与 ⌘K 结果行图标一并清理）；该条目的平台档按人工指示从「桌面」改标 **共通**（桌面与移动同一张 Icons 页）——`NavItem` 新增显式 `platform` 字段，`platformOf` 显式值优先，页内仍不出「桌面 / 移动」形态 tab。已知代价：数据文件约 320KB 进 bundle（运行时零依赖）；画廊一页铺 1908 个 `<Canvas>`。待人工验收 | — |
| v0.35.0-draft | 2026-11-04 | 按人工指示三件事：① **画廊目录改名 `apps/components` → `apps/gallery`**（它就是组件画廊，名字不再和 `shared/components` 混淆；同步 `apps/desktop/build.rs`、`apps/mobile/scripts/sync.sh`、swift / rs 注释、`nsh.json` 的 name/id（`dev.pally.gallery`）与文档路径）；② **Icons 页性能**：1908 格从「一页直接铺 1908 个 `<Canvas>`」改为 `<List>` 原生虚拟化（`numColumns` 4、`estimatedItemSize` 38、自带 320–560 高滚动框，cell 回收后按 `item()` 现读重绘），只有视口附近挂载；③ **主 app 包瘦身**：图标拆成「画法（`icon-base.tsx` 的 `createIcons(table)`）+ 表」，`Icons` 吃生成物子集 `icons-used.ts`（`gen-icons.mjs --used` 扫 `shared/ui/src` 与 `apps/gallery/src` 里真的出现过的名字，111 个），全量表 `icons-data.ts` 只由画廊 Icons 页 `createIcons(ICONS)` 现场造；主包 679.5KB/1.8MB → **378.6KB/1.5MB**，画廊包 986.7KB → 1002.8KB（多带一份子集，换来主包不驮 320KB 全量）。待人工验收 | — |
| v0.36.0-draft | 2026-11-01 | **P1.1 控制面（D1）实现**：`apps/server` 从 501 骨架升级为可运行控制面——register/list/revoke/auth.ticket 四路由落 D1（`schema.sql`：devices + kv 实例密钥单行表）；票据算法与 CLI `tk1.` 同形（HMAC-SHA256 hex 签名、15 分钟 TTL、撤销即时生效、无鉴权端点失败统一 401 不区分原因）；wrangler 本地冒烟 8 项全过。P1.1 状态「未开始」→「进行中」（余：心跳/设备公钥、真云部署 database_id、壳侧切换云端端点）。README / wrangler.toml 注释同步 | — |
| v0.37.0-draft | 2026-11-01 | **P1.2 前置：新增 ADR-0013（数据面线路协议）**——调研 [alma-relay](https://github.com/yetone/alma-relay)（MIT，同问题域：桌面出站 WSS → relay → 手机）后定案：采纳其反向隧道帧协议（hreq/hres/hchunk/hend/herr/hcancel + wopen/wopened/wmsg/wclose/werr）、每设备一个 Durable Object（SQLite-backed + WebSocket Hibernation，Free plan 空闲近零成本，缓解 P1 成本风险）、全套 close 语义（重连替换 4000 / 逼重拨 1012 / 在途 502）、背压（高水位停读 + TCP 反压，不无限缓冲）与「Relay 只存单向哈希、不落盘」纪律；**不采纳**其认证（沿用 P1.1 per-device 票据）、配对码寻址（用 D1 设备表）、无续传重连（P1.3 保留 `last_acked_seq`）。P1.2 剩余工作集中在 E2E 密钥协商与 CLI agent 出站端 | — |
| v0.38.0-draft | 2026-11-01 | **P1.3 连接恢复（CLI 侧）实现**：① store 迁移 v6 新增 `sync_cursors` 表（游标按客户端隔离：owner / 每设备各一份，跨重启持久）；② 新增契约端点 `GET /v1/sync/events`（跨任务全局事件流，按 created_at/task_id/seq 有序，`after` 缺省读服务端游标）与 `POST /v1/sync/ack`（只前进：严格回退 409 `cursor_regressed`，同值迟到重放幂等放行；契约 v1 加法追加 + skeleton 同步）；③ 新增 `reconnect` 模块（指数退避 + 全抖动，饱和防溢出，时钟/随机可注入，4 项确定性单测）。冒烟修复两处：ack 成功判据无法区分「拒绝但游标更高」（改 accepted 标志带出）与同值重放被误拒（`<` 才拒）。终端冒烟：建任务产事件 → ack 3 → 重启游标仍在 → 回退 409 → 同值 200 → 续传窗口是全量 event_id 集的子集（不丢不重）。cargo fmt/clippy 干净、12 单测全过。P1.3 状态「未开始」→「进行中」（余：客户端接入 + Relay 侧续传帧） | — |
| v0.39.0-draft | 2026-11-01 | **P1.3 客户端接入（desktop 桥）**：轮询从「每 2s 盲拉 5 个全量请求」改为 **sync 探测驱动**——先发 `GET /v1/sync/events?limit=1` 单行探测，`event_id` 没变就 `PollOutcome::Unchanged`（列表全部不重拉、不重序列化），变了才全量重建快照并推进探测游标；CLI 缺席的 2s→10s 退避保留（`ReconnectState` 的指数退避留给真实长连重连循环，桥的心跳是固定节奏，语义等价不再引入额外状态）。静止时轮询网络成本 5 请求 → 1 请求（约 226 字节）。行为冒烟（隔离 serve）：空库探测稳定返回 EMPTY（首轮必拉全量）→ 建任务后探测变新 event_id（触发全量）→ 探测响应 226 字节。`cargo check`/`fmt`/`clippy` 干净。桌面窗口实跑留人工（GUI 无法无头验证） | — |
| v0.40.0-draft | 2026-11-01 | **P1.2 数据面 Relay（Cloudflare edition）实现**：① `apps/server/src/tunnel.ts` 新增 TunnelDO——每设备一个 SQLite-backed Durable Object + WebSocket Hibernation（空闲近零成本、内存态不落存储），帧协议按 ADR-0013 全套：register（票据验签+设备匹配）/ hreq-hres-hchunk-hend-herr-hcancel（120s 头超时、SSE 流式转发、abort 传播 hcancel）/ wopen-wopened-wmsg-wclose-werr（wopened 前排队）；close 语义全套（重连先取消注册再 close 4000、替换后桥接 socket 全关 1012、agent 断开在途全 502、relay 主动完成 close 握手）；单 DO 256 在途限流、24 MiB 请求体上限。② worker 分发：`/agent`（WSS，device 格式校验）、`/c/<device_id>/…`（HTTP/WSS 双转发）、`/healthz`；鉴权复用 P1.1 票据（只验签与过期，不查 D1——数据面不依赖控制面可用性）。③ 冒烟修复两处：wrangler 3.x 本地模拟不保留 `idFromName` 的 name（期望 device_id 改从 `/agent?device=` 带入 attachment）；worker `new Request(url, request)` 丢 query（agent 转发改显式拼 `url.search`）。④ 协议文档 `docs/PROTOCOL.md`（帧参考/close 语义/限额/错误码）。冒烟全过：注册→隧道 HTTP 往返（200 echo:world）→断线 502+`x-pally-tunnel-offline` 头→坏签名/错设备/过期票全拒+426。P1.2「未开始」→「进行中」（余：CLI agent 出站端、E2E 加密层、真云部署、Node 版背压对齐） | — |
| v0.41.0-draft | 2026-11-01 | **P1.2 CLI agent 出站端实现 + 端到端打通**：新增 `apps/cli/src/relay_agent.rs`——`pally serve --relay <url>`（或 `PALLY_RELAY_URL` 环境变量）启动出站 WSS 连 Relay 的 TunnelDO；agent 身份持久化 `data_dir/relay_agent.json`（`dev_` 命名空间但不进 D1 设备表，票据由本机实例密钥 `ipc.key` 自签自验——单用户自托管形态下 Relay 的 TICKET_SECRET 即配置为该实例密钥，密钥不新增、不外传）；`hreq` 经 reqwest 转发到本进程 loopback IPC（复用全部现有 handler 与 owner-token 鉴权，零第二套 handler），响应体流式 hchunk，`hcancel` 经 CancellationToken 取消在途请求；`ReconnectState`（P1.3 模块）指数退避+全抖动重连真实落地。新增依赖 tokio-tungstenite 0.29（rustls）。端到端冒烟（CLI ↔ wrangler 本地 Relay，隔离 data dir）：注册 → 经 Relay `POST /v1/task/create` + `GET /v1/task/list`（带 owner token）→ 无 token 被 CLI 正常拒（隧道不绕鉴权）→ kill Relay 后 CLI 自动退避重连（日志实测 0.3s→1.3s→3.6s→6.3s→6.7s→54s 曲线）→ Relay 重启后隧道自动恢复。冒烟修复：register 成功后不得换 socket（registered 状态在 DO attachment，随旧 socket 丢失——改为同 socket 注册后整流交回 session）；tungstenite 0.29 的 `Message::Text` 收 `Utf8Bytes`。cargo fmt/clippy 干净、12 单测全过。P1.2 余项：E2E 加密层（跨端上线前必须）、真云部署、WS 桥接、Node 版背压 | — |
| v0.42.0-draft | 2026-11-01 | **P1.4 主动流水线 + P1.5 配置实现**：新增 `apps/cli/src/proactive.rs`——Source trait（可注入，测试不依赖 macOS）+ RemindersSource / CalendarSource 内建适配（deadline / 30 分钟内会议；未读邮件默认不 suggest 防噪）；`seen_sources` 去重（`source:ext_id`，重复轮询零产出）；Policy Engine 对 `task.create` 分级（判定全在 policy，R1 + reason）；建议落 `suggestions` 表（迁移 v7）——**外部事件只产出建议，accept 才建 queued 任务，R2+ 照常停审批闸门**（PRD §7.2）；审计落 `system` 伪任务事件流（`append_system_note`，`pally audit system` 可回溯）。契约 v1 加法：`GET /v1/suggest/list`、`POST /v1/suggest/decide`（原生专用，accept 建任务/dismiss 忽略，已决定不可再决定）；serve 常驻调度器（`[proactive] enabled = true` 才轮询）。P1.5：`[proactive]` 配置段（serde default 部分字段友好）——enabled 默认关、poll_interval_secs、quiet_hours（跨午夜）、max_notifications_per_hour、merge_digest（UI 合并时生效）。冒烟：API 空态/缺建议 404/无 native 头拒绝；5 项集成测试（dedup、accept 建任务+审计可回溯、re-decide 拒、dismiss 不建任务、disabled noop）。冒烟修复：`ProactiveConfig` 缺 `#[serde(default)]` 致部分字段配置解析失败。cargo fmt/clippy 干净、17 单测全过。P1.4/P1.5「未开始」→「进行中」（余：UI 建议卡、mail Source、quiet_hours UTC 折算说明） | — |
| v0.43.0-draft | 2026-11-01 | **P1.2 E2E 加密层实现**：新增 `apps/cli/src/e2e.rs`——AES-256-GCM 帧体加密（`nonce‖ct`，AAD 绑定请求 path 防跨请求重排；seal/open/tamper 单测）；密钥根 `e2e_root = HKDF-SHA256(ikm=实例密钥, salt=device_id, info="pally-e2e-v1")`，CLI 与云端控制面（apps/server hkdfHex，RFC 5869 两步 HMAC）同形下发于换票响应（TLS 内一次，不落库不落日志）——**Relay/窃听者只见密文**（PRD §6.2）。relay_agent 接线：`x-pally-enc: a256gcm` + `x-pally-device` 头触发解密，响应体加密回传（头带 x-pally-enc），解密失败回 herr 不泄细节。诚实边界：无前向保密（无临时密钥交换；根随实例密钥生命周期），Federation（P2.2）才需要完整 ECDH。冒烟修复：① DO 502（agent 断开）原返回无人写的 ReadableStream → chunked body 永挂，改 json() 立即关闭；② AAD 两端统一为请求 path；③ enc 标记从 HTTP 头读（帧字段在 HTTP 隧道模式不存在）；④ agent 解密后 content-type 从 octet-stream 恢复 application/json。端到端冒烟全过：加密建任务 200 + 响应密文客户端解密得任务 JSON、明文对照不回归、错钥拒绝。cargo fmt/clippy 干净、19 单测全过 | — |
| v0.44.0-draft | 2026-11-01 | **P1.4 UI 建议卡——主动服务闭环接进壳**：① desktop 桥 `build_snapshot` 加 `suggestions` 段（`GET /v1/suggest/list?limit=20`）；sync 探测天然覆盖（建议产出/决定都落 system 事件流 → 探测变化 → 全量重拉，无新轮询）。② 壳命令 `suggestDecide {id, decision}`：后台线程转发 `POST /v1/suggest/decide`（native_only 头，与 approval/secret 同纪律），结果经 `suggestDecided` 事件回模块。③ shared/ui 任务页新增「主动建议」段（本机任务段之后）：来源+风险徽标、标题、详情、采纳/忽略按钮走 `bridgeCommand("suggestDecide", …)`；bridge.tsx 加 `LiveSuggestion` 类型 + `liveSuggestions` signal + snapshot 解析 + 命令联合扩展。零业务判定：壳只转发，建议/任务语义全在 CLI（铁律 1）。`nsh check` 通过、desktop/cli cargo check 干净 | — |
| v0.45.0-draft | 2026-11-01 | **P1.2 WS 桥接实现**：relay_agent 的 `wopen` 从 werr 桩升级为真桥接——`bridge_ws` 连本地同路径 WS 升级（owner token 头鉴权，agent 即本机），成功 `wopened`、失败 `werr`；`wmsg` 文本/二进制（base64）双向泵（注册表 `ws_txs`/`ws_tokens` 按桥接 id 管理，会话结束/wclose 全清）；新增本地样板端点 `GET /v1/ws/echo`（axum `ws` feature，Authed 鉴权同普通端点——WS 升级 401 是 agent 未带 token 的实测暴露）。冒烟（客户端 → Relay wopen → agent → 本地 echo → 原路返回，多轮文本往返）通过。cargo fmt/clippy 干净、19 单测全过 | — |
| v0.46.0-draft | 2026-11-01 | **P1.1 心跳与设备公钥实现**：① store 迁移 v8——devices 加 `last_seen`（心跳/在线判定）与 `device_pubkey`（Ed25519 hex，P2.1 验签地基）列，向前兼容；② 心跳语义：注册即置 last_seen、换票成功刷新（用票即活跃）、显式心跳刷新；③ 契约 v1 加法：`POST /v1/device/heartbeat`（票据持有者打自己 / owner 指定设备；Synced 提取器判身份归属）+ `POST /v1/device/pubkey`（native 专用，64 hex Ed25519 校验后落库）；DeviceView/契约 skeleton 回显新字段；④ 云端控制面同形：D1 schema 加列、heartbeat（支持票据即鉴权，复用 tunnel 的 authorizeDevice）/pubkey 端点。冒烟全过（注册即在线→心跳刷新→公钥设置/回显/坏格式 400→换票刷新 last_seen）；云端 tsc + deploy dry-run 过；cargo fmt/clippy 干净、19 单测全过 | — |
| v0.47.0-draft | 2026-11-01 | **P1.5 收尾：merge_digest UI 渲染 + quiet_hours 文档**：① suggest/list 响应带 `merge_digest` 开关（展示策略交 UI——CLI 只交开关不替 UI 决定渲染形态）；② shared/ui 建议段按标志合并：同 source 只显示最新一条，detail 前缀「N 条同类未处理」，Section 计数随之收敛（`digestSuggestions` computed + bridge 透传 `suggestionsMergeDigest` signal，响应形状向后兼容——数组或 {merge_digest, suggestions} 两吃）；③ quiet_hours 的 UTC 语义写进 config.rs 注释与 apps/cli/README `[proactive]` 配置示例（含本地时区折算实例）。`nsh check` 过、cargo fmt/clippy/19 单测全过 | — |
| v0.48.0-draft | 2026-11-01 | **编码侧遗留项收尾**：① P1.3 Relay 侧续传——agent 断开时在途 HTTP 请求不再立即 502，改为暂停头超时保留 pending；重连 register 后 `replayPending` 重放未响应头的 hreq（重设 120s 超时），模拟 agent 冒烟验证（hreq 在途 → 断开 → 重连 → 重放到达）；离线期新请求 502 是契约行为（ADR-0013）。② P1.1 壳切云端——desktop `ipc.json` 可选 `relay` 字段（base/agent_device_id/token），桥的本机 loopback 连接失败时经 ureq（rustls）HTTPS 回退 `/c/<agent>/…` 同一契约（本机优先，云回退）；真部署后由用户/引导写入该字段。③ P1.4 mail Source——`mail_watch` 白名单发件人（子串匹配，默认空 = 不产出防噪），`unread_whitelisted` 分类可建议；serve 启动时从配置注入。cargo fmt/clippy 干净、19 单测全过；云端 tsc + dry-run 过 | — |
| v0.49.0-draft | 2026-11-02 | **P1.8 / P1.9 / P1.10 实现**：① P1.8 数据迁移——新增 `pally port export/import`（`commands/port.rs` + store `export_data`/`import_data`）：9 张业务表 JSON 快照，**不含**模型 Key、`ipc.key`、session JSONL，导出文件 0600；`--replace` 整体恢复 / 默认合并 `INSERT OR IGNORE`；实测导出→新 data dir 恢复任务/审计事件/设备、合并重复导入 0 行。Self-hosted 上线步骤写入 `DEPLOYMENT.md` §5（与本地实测命令一致）。② P1.9 签名下发链——NSH 现成机制全链本地实测：keygen(root/release) → certify(`dev.pally.*`, 365d) → publish(shared/ui, 17 assets) → verify(valid+sha256) → revoke(sequence 1) → 验签 `revoked`；流程入 `DEPLOYMENT.md` §9，`keys/`/`*.secret` 入 `.gitignore`。③ P1.10 沙箱限额分档——desktop 新增 `limits.rs`（主 app 768 MB/400k 节点；画廊 512 MB/600k + 3s 调用预算，带护栏单测）+ iOS `NshAppView.limits`（主 app 384 MB/400k；画廊 256 MB/600k），`cargo test` 与 `xcodebuild` 均通过。cargo fmt/clippy 干净、19 单测全过 | — |
| v0.50.0-draft | 2026-11-02 | **P1.6 跨端验收矩阵建立**：新增 `docs/MATRIX.md`——八行交付面 × 七端逐项结论（通过/待人工/已知差异/不支持）：macOS 与 iOS 有可复现构建证据（desktop `cargo build`+`test`、iOS `xcodebuild` 成功）、审批交互/玻璃控件/沙箱限额/移动后台为已知差异、Android/Windows/Linux/GPUI/Web 明确不支持并给接入前提；`docs/README.md` 索引与待补清单同步（`ACCEPTANCE-MATRIX.md`/`RELAY-PROTOCOL.md`/`NSH-INTEGRATION.md` 已并入交付）。P1.6「未开始」→「进行中」（余：待人工的真机/窗口行为确认） | — |
| v0.51.0-draft | 2026-11-02 | **P1.9 设备端验签 + 离线吊销**：macOS 新增 `apps/desktop/src/packages.rs`——`nsh_engine::package::TrustStore` 验签，信任根读 `trust/trusted-roots.json`（空数组 = 不信任下发包），内置 `revocations.nshrevoke` 只接受更新序列；`verify_package` → 1.5s 健康后 `accept_package` 两段语义（崩溃不记 build，可回退旧包）；下载包目录 `Application Support/Pally/packages/*.nshpkg`，无包/验签失败回退随包内置模块。iOS 新增 `TrustedPackages.swift`（`NshTrust` + 同款策略），`project.yml` 加 `Trust/` 资源目录。离线吊销策略单测（新序列接受 / 同序列与回滚拒绝 / 不阻断启动）。`trust/README.md` 与 two 端说明文档同步；`cargo test`（3 项）与 `xcodebuild` 通过 | — |
| v0.52.0-draft | 2026-11-02 | **NFR-SEC-2 / NFR-REL-2 专项用例达成（P0 退出标准第 5 项）**：`approval/mod.rs` +5（参数哈希变化失效—拒绝不消耗审批 / 过期拒绝并标记 expires / 重放不改写首结果与 decided_at / 同绑定未决复用且参数不同另开 / TTL 分档 R3<R2<R1 与 R3 二次认证标记）；`runtime/task.rs` +6（不可跳过审批态：Running 不能直接 Rejected、WaitingApproval 不能直接 Succeeded；queued 不可跳跃；五个终态永不转移；interrupted 需显式决断不可自成功；非法转移报错含 from+to；needs_human 边界）；`store` +4（事件序号连续可续传 after 语义 / 非法转移不改状态且不写审计 / tasks.seq 跟末事件 / 缺失任务报错）。CLI 用例 19 → **34**，desktop 3；`AGENTS.md` 测试现状同步 | — |
| v0.53.0-draft | 2026-11-02 | **P0 退出标准全部达成 + P1 可验证项勾选**：① 离线脚本工具调用（`PALLY_FAUX_TOOL`/`PALLY_FAUX_TOOL_ARGS`，`loop/mod.rs`）→ 纯终端无网络实测「工具调用→审批→执行」闭环：R2 `shell.exec` 停闸门 → `approval grant` → 执行 `approval-ran` → succeeded，审计 seq 1–11；② 崩溃恢复实测：运行中 `kill -9` → 冷启动标 `interrupted` 且不自动重放 → `task resume` 显式恢复；③ P0 五项 CLI 退出标准全部勾选（含审批绑定证据、loopback 实测、`cargo tree` 证明 CLI 零 UI 依赖、无 Relay 下本地闭环）；④ P1 勾选：Relay 不可用仍可恢复 / 主动服务只产出建议 / 七端矩阵有结论 / 签名闭环 / 模块不可达高危接口（native_only 实测）；余项仅三种模式一致性（需 Managed）与成本实测。CLI 34 用例 | — |
| v0.54.0-draft | 2026-11-02 | **P1.7 用量记账实现（成本基线原料）**：store 迁移 v9 新增 `usage_records`（provider/model/input/output/cache_read/cache_write/total/cost，只存数字与模型标识，不落提示词/回复正文）；`LoopEvent::Usage` 由 agent `MessageEnd` 的 assistant usage 发出，`run_task` 观测器落库；新增 `pally usage --days N`（按模型聚合 + 合计）与 `GET /v1/usage?days=`（契约 v1 加法）；DATA_MODEL 同步（`UsageRecord` 从「无表」→ 已实现）。离线实测：faux 1 次调用 1592/25 tok 入账并聚合。余：真实 provider 用量跑满计费周期的月成本实测、托管侧账单、定价复核 | — |
| v0.55.0-draft | 2026-11-02 | **安全边界补强（NFR-SEC-1 / NFR-REL-2）**：① **work_dir 越界即拒**——策略引擎前置边界检查（`fs.*` 动作路径词法归一并与执行根比较，含 `..` 穿越），越界返回 `Risk::R3 + allowed=false + needs_approval=false`（不可通过审批放行），`Runtime::open` 从 `--work-dir` 注入；6 项单测 + 终端实测（越界读显式打印「未执行：路径越界」，界内正常）；② 拒绝展示修正——`details.denied` 不再被当成 ok，终端打印「未执行：原因」；③ **G-13 关闭**：过期审批不再把任务转 `running`（仅在 `approved` 时恢复；过期分支作废 `pending_exec`），IPC 只对真正批准的执行；④ `pending_exec` 执行前先摘除（至多一次，崩溃不重放）+ 新增 `delete_pending_exec`（修掉行泄漏）；回归测试覆盖。`PERMISSIONS.md` G-10/G-12/G-13 关闭。CLI 42 用例 | — |
| v0.56.0-draft | 2026-11-02 | **审批与幂等缺口收尾（G-4/G-5/G-11）**：① G-4——`find_pending_approval` 只复用未过期的 pending（过期后重提请新建，不再卡在永远批不了的旧审批）；② G-5——`bump_step_seq` 每次工具调用递增，幂等键改为 `task:step:params_hash`（修掉同任务同参数跨步骤过度去重）；③ G-11——`pally policy show` 文案与真实判定对齐（shell.exec 归 R2、越界路径不可审批、动态上调规则）。回归测试 2 项；CLI 44 用例；PERMISSIONS G-4/G-5/G-11 关闭 | — |
| v0.57.0-draft | 2026-11-02 | **测试面补齐 + 文档与事实对齐**：① 新增用例——`config`（LO-1：`0.0.0.0`/`[::]` 拒绝、loopback/UDS 允许）、`store::device_tests`（PI-3：撤销即时生效）与 desktop `grant_tests`（NA-2：模块 grant 无 loopback/高危能力，两端共用同一份）；CLI 46 用例、desktop 4 用例。② `TESTING.md` §2.1/§5 状态按实际回填（SM-1..4、ID-2、CR-2/3、PI-3、NA-1/2、LO-1 由「待建」→「已实现」并给用例名；ID-1、PI-1/2、CR-1 仍待建）。③ `API_SPEC.md` §4/§5 按代码同步（task cancel/steer、sync.*、suggest.*、usage、device heartbeat/pubkey、ws/echo 入表；`apps/server` 不再是骨架而是 D1+TunnelDO）。④ `AGENT_RUNTIME.md` §13 状态表同步（P1.1–P1.10 已实现项、Connector Host/grant.*/Federation 仍未实现）。⑤ 修正 grant 的过时描述（clipboard 是**授给模块**的，原文档写成「全拒」） | — |
| v0.58.0-draft | 2026-11-02 | **ID-1 幂等专项用例**：`tools::idempotency_tests` 走真实 `Executor`——同键重试返回上次结果且工具**调用计数为 0**（不重复副作用）、参数不同则正常执行（不被过度去重）。`TESTING.md` §5.3 ID-1 与 §2.1 计数同步（CLI 48 用例）。 | — |
| v0.59.0-draft | 2026-11-02 | **日志脱敏补强 + NA-3 用例**：`redact()` 重写为四层规则——① `NAME=value`（env/toml/shell，名字含 API_KEY/_KEY/_TOKEN/_SECRET/PASSWORD，`-`/`_` 统一）值一律脱敏；② 认证方案词（`Bearer`/`Basic`/`Token`/`Authorization:`/`x-api-key:`）保留词、后一 token **不看长度**一律脱敏（修掉「短 token 漏脱敏」与「方案词本身被误脱敏」两个真实缺陷）；③ 形状规则（`sk-`/`sk_`/`ghp_`/`xai-` 或 ≥24 位 `[A-Za-z0-9-_]`）。新增矩阵用例（5 种真实形态全脱敏、普通文本不被改写）+ `secret::status_tests`（状态视图无 value/key/secret 字段）。CLI 52 用例 | — |
| v0.60.0-draft | 2026-11-02 | **日志脱敏的写出路径用例**：`logging.rs` 的 writer 目标抽象为可注入 sink（生产仍 stderr，`to(Box<dyn Write+Send>)` 供测试），新增用例走**真实 `tracing` 订阅**写出，断言行内 `<redacted>` 且原凭据不出现、上下文（状态码/来源）保留——覆盖「Layer 之外的第三方/panic 日志」这条唯一兜底路径。CLI 53 用例 | — |
| v0.61.0-draft | 2026-11-02 | **CR-1 与 PI-2 用例**：① `session::tests` 走真实 harness JSONL 后端——追加已提交条目后人为写入**撕裂半帧**，重开必须成功（尾帧修复）、已提交条目保留、会话仍可继续追加（覆盖 P0.1b「从最后提交帧恢复、不重放整轮」）；② `runtime::cross_task_tests`——待执行请求的 task_id 取自库行（不是调用方传入），审批只影响其绑定任务，另一任务状态不受影响（PI-2 任务绑定）。`TESTING.md` §5.4/§5.5 状态回填（CLI 55 用例） | — |
| v0.62.0-draft | 2026-11-02 | **数据落盘权限收紧（NFR-PRIV-1）+ LO-3 用例**：`Store::open` 把 `pally.db` 置 `0600`（原先 0644，同机其他用户可读任务正文与设备凭据哈希）、`Config::validate` 数据目录置 `0700`、`Sessions::new` 会话目录置 `0700`；`DEPLOYMENT.md` §6 补权限矩阵；`TESTING.md` §5.7 LO-3 由「待建（人工核）」→「已实现（实测 + 单测锁定）」。CLI 56 用例 | — |
| v0.63.0-draft | 2026-11-02 | **P2.1/P2.2/P2.3 实现（Federation 核心）**：新增 `apps/cli/src/federation/mod.rs` + `pally fed` 命令族——① **P2.1 身份**：Ed25519 身份（`data_dir/federation.json` 0600，`generate/rotate/retire`）、对端公钥表 `federation_peers`（v10 迁移，可撤销；撤销后 `federation_peer_key` 返回 None）；② **P2.2 信封**：`Envelope`（message_id/sender/recipient/created_at/expires_at/schema_version/fields/sig），规范化 JSON 签名输入（键序稳定，他端可复算），时效校验 + TTL 上限 24h 夹取，防重放 `federation_seen` 唯一约束（**先验签再登记**避免伪造 id 占位），收件箱 `federation_inbox`；`receive()` 编排：未知/已撤销对端拒 → 验签时效拒 → 重放拒 → 落箱；③ **P2.3 校验**：字段白名单 + 单字段 4 KiB / 字段区 16 KiB / 数组 ≤64 / 禁 null 与嵌套；只存 JSON 值不映射内部类型。新增依赖 ed25519-dalek + rand_core。终端实测：身份/登记/签信/收信/重放拒/撤销拒/白名单拒/篡改验签失败全过（CLI 63 用例）。未完成：Bot↔Bot 端到端加密、跨端传输（P2.4 预览卡与一次性许可、P2.5 持续规则、P2.6 双边审计、P2.7 文案） | — |
| v0.64.0-draft | 2026-11-02 | **P2.4/P2.5/P2.6 出站侧实现**：迁移 v11 新增 `federation_permits`（一次性短时许可：peer + fields + expires_at + consumed_at）与 `federation_rules`（持续规则：peer + scope + mode + expires_at 必填 + revoked_at）；`authorize_share` 逐字段判授权（**默认不分享**）、`authorize_with_permit` **原子消费**（`UPDATE ... WHERE consumed_at IS NULL AND expires_at > now AND json_each(fields) = field`）；`pally fed permit issue|list`、`fed rule add|revoke|list`、`send --permit` 需授权（否则拒绝）；每次出站写审计便签（message_id/对端/字段数/授权来源，无字段值）。终端实测：无授权拒 → 许可发送成功且复用被拒 → 规则内放行/范围外拒/撤销即时生效 → 收件成功 → 审计可回溯到授权 id。CLI 65 用例 | — |
| v0.65.0-draft | 2026-11-02 | **P2.2 Bot↔Bot 端到端加密**：身份新增 X25519 静态密钥（签名 Ed25519 / 协商 X25519 职责分离，`enc_pub` 随 `fed identity` 输出）；对端表加 `enc_key_b64`（v12 迁移），`fed peer add --enc-key` 登记后**出站默认加密**；`Envelope.enc`（临时公钥 + nonce + 密文），ECDH → HKDF(`pally-fed-v1`) → AES-256-GCM，AAD = 规范化信封头（改头解密失败），密文纳入签名；解密侧再过白名单与大小校验（解密结果同样是不可信输入）。单测 5 项新增（密封箱往返、密文无明文、换头部/换密文拒绝、非收件人解不开）；终端实测：加密发送（落盘无明文）→ 收方解密 → 篡改「签名不符」。CLI 66 用例 | — |
| v0.66.0-draft | 2026-11-02 | **P2.4 双边回执**：`federation::Receipt`（message_id/from/to/received_at + Ed25519 签名，**不回传字段内容**）；收件侧自动签回执落 `fed-outbox/`；发送侧 `pally fed receipt --in` 验签（签发者 = 原接收方 + 签名 + 收件人三重校验）后记录 `federation_receipts`（v13 迁移，幂等）；`pally fed outbox` 展示每条信封的投递状态（待回执/已确认时间）。终端实测完整闭环（收信→出回执→记录→已确认；重复回执幂等）。单测：签发者/签名/篡改拒绝 | — |
| v0.67.0-draft | 2026-11-02 | **P2 退出标准全部达成并勾选**：新增 5 项专项用例——默认不分享（无许可/无规则 → 逐字段拒）、只传白名单字段（越权字段/嵌套/超限全拒 + 加密信封明文区为空）、一次性许可不可重放（原子消费 + 过期/复用拒）、不传远程执行权限（信封无工具位，`tool`/`shell.exec`/`command`/`prompt` 均被拒）、Persona 不参与判定（判定输入无 persona，参数参与绑定哈希）。P2 §3.2 五条退出标准全部勾选（此前 P2.1–P2.6 均为「进行中」的交付物已落地；余项仅传输层与预览卡 UI）。CLI 71 用例 | — |
| v0.68.0-draft | 2026-11-02 | **运行模式一致性实测（Local vs Self-hosted）**：同一任务（R2 `bash`）在 Local（loopback 直连）与 Self-hosted（经自托管 Relay 出站 + 隧道转发）两条路径下行为一致——策略判定同为 R2 hold、都停 `waiting_approval`、批准后都执行并转 `succeeded`（产物一致）、审计语义一致。Managed 未实测（需真云 + 计费环境）。P1 §2.2 首条退出标准勾选（Managed 除外） | — |
| v0.69.0-draft | 2026-11-02 | **P1.7 成本文档交付**（NFR-COST-1 部分完成）：新增 `pally cost model/prices`（用量 × 用户配置单价；**不内置官方价**——内置即等于替 provider 承诺价格）与 `docs/COST-MODEL.md`：成本构成表、模型成本算式（实测样例与手算一致）、中转层本地实测（经 Relay 100 请求：372 req/s、P50 2.4ms / P95 3.4ms、256 在途、24 MiB 帧）、空闲成本设计依据（hibernation）、缺口清单（真实账单三项）。**单用户月成本数字仍不出**，定价保持「商业假设」 | — |
| v0.70.0-draft | 2026-11-02 | **P2.2/P2.4 跨端传输实现**：新增 API `POST /v1/federation/send`（投递到对端隧道，未送达入待发队列）、`POST /v1/federation/deliver`（对端 agent 接收：解密+校验+落箱）、`GET /v1/federation/inbox`；CLI `pally fed transmit --in --to` 走本机 IPC 投递。**传输层鉴权用投递证明（Attestation）而非 IPC token**——发送方用联邦私钥签 message_id+recipient，接收方用已登记的发送方公钥验（跨 Bot 不共享同机凭据）；config 加 `relay` 字段（serve `--relay` 落盘）与 `relay_base()`/`local_device_id()`；Relay 支持多信任根（`TICKET_SECRETS` 逗号分隔——多 CLI 实例共用一个 Relay）。冒烟：两 CLI 实例（fa/fa）互登记加密公钥 → A 加密签发 → 经 Relay 隧道投递 → B 解密收信（收件箱两条：直投+隧道）→ A 标记已送达。CLI 71 用例 | — |
| v0.72.0-draft | 2026-11-02 | **P1.1 状态修正**：壳切云端端点编码已就绪（desktop `ipc.rs` relay 回退 + `fed transmit` 走 IPC 投递）；未完成项收敛为真云部署与多账户体系 | — |
| v0.72.0-draft | 2026-11-02 | **P2.4 预览卡 UI 实现**：desktop 桥 snapshot 加 `federation_inbox` 段（`/v1/federation/inbox?limit=20`）+ `fedMarkRead` 命令（native 专用，标已读不删数据）；shared/ui 任务页「来自其他 Bot」段（发送方/白名单字段展示/已读按钮）。`nsh check` 过、双 crate cargo clippy 干净 | — |
| v0.73.0-draft | 2026-11-02 | **P3.1 编排视图实现**：`federation::orchestrate`（多接收方 × 字段的授权矩阵：规则/许可来源、可出站并集、未授权清单）+ `pally fed orchestrate` 终端视图；`authorized` 双通道判定（规则 或 未消费许可覆盖）。单测三态（规则/许可/无授权）。CLI 72 用例。P3.2（DAG 协同）仍待单体任务一致性验证 | — |
| v0.74.0-draft | 2026-11-02 | **P3.2 DAG 数据层实现**：store 迁移 v14 新增 `task_deps`（parent→child 有向边 + kind）；`add_task_dep` 环检测（BFS 沿下游可达性——跨 4 层环与下游环均拒，自依赖即拒）、子任务存在性校验；`deps_satisfied`（父任务全到终态）；`task_children/parents` 查询；单测 5 项（环检测三态/终态满足/查询）。**调度归属（ARCH-Q5）未决**——DAG 数据层先落地，执行调度待 ARCH-Q5 结论（`MULTI_AGENT.md` §6.2）。CLI 76 用例 | — |
| v0.75.0-draft | 2026-11-02 | **P1.10 超限压测**：faux 支持 `PALLY_FAUX_STEPS=N` 重复工具调用；两组实测（max=5/10 步、max=2/50 步）：步数超限时引擎取消、任务转 `failed`、审计只记实际放行调用，无死循环无挂起——优雅降级成立（P1.10 该项勾除） | — |
| v0.76.0-draft | 2026-11-02 | **task resume/abandon IPC 端点补齐**（API_SPEC §10 移除该项）：`POST /v1/task/resume` / `task/abandon`（Authed，语义与 CLI `task resume|abandon` 一致——显式人工恢复 interrupted / 放弃转 cancelled；终态再次操作返回非法转移错误）。实测：interrupted → resume 转 running → 再 resume 拒绝 → abandon 拒绝（cancelled 终态） | — |
| v0.77.0-draft | 2026-11-02 | **P3.3 直连探测工具**：`pally relay probe`——loopback 基线 vs 经 Relay 隧道往返（可配采样数），输出 P50/P95 与「隧道附加延迟」（P2P 直连的可省上限参考）。本地模拟实测：0.21ms vs 2.77ms，附加 P50 2.56ms；口径明示不可外推生产网络。CLI 76 用例不变（工具为实验性命令，无自动断言） | — |
| v0.78.0-draft | 2026-11-02 | **多接收方批量发送 + ACK 聚合**：`share_to_many`（逐接收方逐字段判定授权，只发被授权字段；全未授权则零出站）+ `pally fed send-many`（逐接收方报告已发/跳过原因）+ `aggregate_acks` + `pally fed acks`（已确认/待确认分组）。2 项单测。CLI 78 用例 | — |
| v0.79.0-draft | 2026-11-02 | **联邦批量发送的图形界面**：CLI 新增 `GET /v1/federation/peers`（对端 + 规则）与 `POST /v1/federation/share`（逐接收方逐字段授权判定 + 尝试投递）；desktop 桥 snapshot 加 `federation_peers` 段与 `fedShare` 命令；shared/ui 任务页新增「共享给其他 Bot」段（对端、加密可用性、有效规则、共享按钮）。壳只转发意图，授权判定全在 CLI。nsh check 过、双 crate clippy 干净、CLI 78 + desktop 4 用例 | — |
| v0.80.0-draft | 2026-11-02 | **集成层 + 契约层测试落地**（TESTING §2.2 补齐）：新建 `apps/cli/tests/`——① `e2e_task.rs`（4 项：离线任务创建→执行→成功 + 事件流完整、R2 工具调用停闸门→批准→真正执行→成功、越界读被拒且不留 tool_started、幂等重试返回上次结果）；② `contract_api.rs`（4 项：响应信封字段固定、错误信封形状与错误码 unauthorized/native_only、TaskView 必填字段与状态枚举、契约骨架端点清单）。顺带在契约骨架补**端点清单**段（对壳与文档都有用）。CLI 78 单测 + 8 集成/契约用例全绿，clippy 0 警告 | — |
| v0.81.0-draft | 2026-11-02 | **CI 门禁工作流**：新建 `.github/workflows/ci.yml`——三个并行 job（rust / tsx / server），rust job 依次跑 `cargo fmt --all --check` → `cargo clippy --workspace --all-targets -- -D warnings` → `cargo test --workspace`；tsx job 跑 `nsh check App.tsx`；server job 跑 `pnpm check`。同一分支新 push 自动取消旧运行（`concurrency`）。顺带 `cargo fmt --all` 补齐 desktop 壳历史未格式化代码。本地验证：fmt OK + clippy 0 警告 + workspace 90 用例全绿（78 单元 + 4 集成 + 4 契约 + 4 desktop）。待 GitHub 账号推送后真正触发 | — |
| v0.82.0-draft | 2026-11-02 | **P3.2 DAG 调度落地 + ARCH-Q5 决策**：新增 `ADR-0009`（DAG 准入归 Scheduler、Loop 不读依赖；失败传播确定性规则；审批闸门不被编排跳过；不自动重试）；实现 `apps/cli/src/runtime/scheduler.rs`（`tick` 准入+传播、`is_admissible` 纯判定）、`store::list_dep_children`、事件 `dependency_propagated`；`run_task` 加准入闸门；状态机补 `Queued → Failed`；CLI `pally task dep/schedule/graph`；契约 v1 加法 `task/dep`/`task/schedule`/`task/graph`。实测：父成功→子准入、父取消→子转 cancelled 并落事件、依赖未满足时 run_task 被拒、子任务准入后仍停 `waiting_approval`。6 项调度器单测，CLI 84 单测全绿 | — |
