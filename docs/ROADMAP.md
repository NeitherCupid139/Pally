# ROADMAP — 个人 Agent 交付路线图

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-ROADMAP |
| 文档版本 | v0.14.0-draft |
| 状态 | 草案（评审中，日期为目标不是承诺） |
| 首次成文 | 2026-10-22 |
| 最近更新 | 2026-10-22 |
| 上游依据 | `RPD.md` v0.2.0-draft §9、§10 |
| 下游文档 | `ARCHITECTURE.md`、`docs/adr/` |

> **版本规则**：阶段标识 `P0–P3` 为**范围版本**，阶段内交付物用 `P{n}.{m}` 细分。
> 所有日期为**目标窗口**，通过退出标准（Exit Criteria）才算完成，不按日期顺延。
>
> **状态图例**：`未开始` / `进行中` / `待验收` / `已完成` / `已冻结（暂缓）`

---

## 0. 路线图总览

| 阶段 | 主题 | 主战场 | 目标窗口 | 状态 | 关键风险 |
| --- | --- | --- | --- | --- | --- |
| P0 | 核心个人 Agent：**CLI 单独跑通闭环** | `apps/cli` | 2026-Q4 | 未开始 | 任务状态机与审批完整性 |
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
| P0.9 | NSH 最小 UI：会话、任务、审批卡、设置（`shared/ui/`，导入 `nsh`） | v0.3.0 | 待验收 | macOS + iOS 跑通与 CLI 相同的闭环（当前：设计稿全部界面已移植且**人工视觉过关（2026-10-22）**；宿主壳联调已接线——`PallyBridge` 原生组件桥（宿主轮询 IPC 推 snapshot，模块 `createTask`/`decideApproval` 命令出），Tasks 页「本机任务」段 + Chat 发送建真任务，审批决定走原生面板（P0.11 边界）；**mock 演示数据已全部移除（人工指示），应用从空状态起步**；模块 grant 仍无 loopback 网络。实跑验收留给人工） |
| P0.10 | 宿主壳最小实现：`AppView`(macOS) + `NshAppView`(iOS) 嵌入 + `grantCapabilities` | v0.3.0 | 待验收 | 首方模块随包内置，不走签名下载（当前：`apps/desktop` Rust 壳 `run_app` + `nsh-platform-macos`，`build.rs` 把 `shared/ui` 产物嵌进二进制；`apps/mobile` Swift 壳 `NshAppView` + `NativeShell.xcframework`；两端同一份最小 grant——仅放行 `images.unsplash.com`，clipboard/webview/statusBar 全拒；`cargo build` / `xcodebuild` 编译过，窗口与模拟器实跑留给人工） |
| P0.11 | 原生高风险界面：审批 / 密钥设置（不经 TSX 沙箱） | v0.3.0 | 待验收 | `approval.*` 不由模块发起（当前：CLI 侧 `secret.*` 契约 + IPC 端点 + `x-pally-native` 原生专用防护 + `ipc.json` 发现文件；desktop 菜单「审批…/密钥设置…」原生 NSAlert 流、R3 安全输入二次认证；iOS 原生 `ApprovalsViewController`/`SecretsViewController`、R3 走 LocalAuthentication；模块三重不可达=grant 无 loopback 网络 + native_only 头 + 契约标注。`cargo build` / `xcodebuild` 编译过，实跑验收留给人工） |

**C. 中转层（`apps/server`，无业务决策）**

| 编号 | 交付物 | 版本 | 状态 | 验收方式 |
| --- | --- | --- | --- | --- |
| P0.13 | 模型配置一键导入：Onboarding 导入本机 pi / OpenCode / Codex 配置的模型 | v0.4.0 | 待验收 | `pally model scan/use` 终端可验证；导入后任务免重启换模型（当前：scan 三家配置（结果不含密钥）+ apply 密钥直写 Keychain + config.toml 持久化 + 运行时覆盖；网关支持自定义 base_url（anthropic / openai-compatible 两种 wire）；Onboarding 第 2 步导入卡经宿主桥（`modelImportScan`/`modelImportApply` 命令 + `modelImports`/`modelImportDone` 事件）。真机扫描通过（本机 5 条候选），端到端 apply 留人工（首次会弹 Keychain 授权）） |
| P0.12 | 最小控制面：设备注册 + 连接票据（仅用于把壳接回 CLI） | v0.3.0 | 待验收 | Relay 不可用时 CLI 本地仍可跑（当前：CLI 本地承载——`devices` 表 + `pally device register/list/revoke` + 短期 HMAC 票据（约 15 分钟，撤销即时生效）+ 无鉴权换票端点 `POST /v1/auth/ticket` + IPC 鉴权扩展（owner token 或有效票据）；iOS「连接」页填凭据自动换票；`apps/server` 只放契约同形骨架（501），本地路径不经过它。终端冒烟 9 项全过，实跑验收留给人工） |

### 1.2 退出标准（Exit Criteria）

**CLI 层（必须全过）**

- [ ] 纯终端、无 UI、无网络环境能完成一次带审批的任务。
- [ ] 冷启动后未完成任务可恢复，**不盲目重放**未知副作用。
- [ ] R2/R3 动作在无授权时必须停在 `waiting_approval`。
- [ ] 审批绑定 `action + resource + normalized_parameters_hash + expiry`。
- [ ] NFR-SEC-2（审批完整性）、NFR-REL-2（任务一致性）跑通专项用例。

**展示/中转层**

- [ ] 卸载所有 UI 后 CLI 能力不降级（证明逻辑未下沉到 UI）。
- [ ] 断开 server 后 CLI 本地闭环不降级。
- [ ] 本地 API 仅监听 loopback/UDS（安全扫描确认）。

### 1.3 不在 P0 范围

Relay、托管、跨 Bot、主动服务、多 Agent DAG、**签名下发模块**（P0 只跑首方随包模块）。

---

## 2. P1 — 托管与主动服务

**目标**：从「本地能用」到「跨端可托管 + 可主动提醒」，且成本口径可复算。

### 2.1 交付物

| 编号 | 交付物 | 版本 | 状态 | 验收方式 |
| --- | --- | --- | --- | --- |
| P1.1 | 控制面：Auth/Account、Device 注册、设备公钥、心跳、连接票据 | v0.4.0 | 未开始 | 设备可轮换与撤销 |
| P1.2 | 数据面 Relay：出站长连接、加密帧转发、限额、短期凭证 | v0.4.0 | 未开始 | Relay 不存模型 Key、默认不存会话内容 |
| P1.3 | 连接恢复：`last_acked_seq` 续传 + 退避重连 | v0.4.0 | 未开始 | 断线重连不丢不重（NFR-REL-1） |
| P1.4 | 主动流水线：Source → Normalize → Deduplicate → Classify → Policy → Suggest → Audit → Notify | v0.5.0 | 未开始 | 外部事件不能直接触发 R2/R3 工具 |
| P1.5 | 免打扰、分级、摘要合并、频率上限 | v0.5.0 | 未开始 | 可配置且生效可验证 |
| P1.6 | 跨端验收矩阵（iOS / Android / macOS / Windows / Linux / GPUI / Web） | v0.5.0 | 未开始 | 七端行为一致或显式标注差异 |
| P1.7 | 成本基线：单用户月成本实测（NFR-COST-1）+ 定价复核 | v0.5.0 | 未开始 | 成本表可复算，定价不早于成本 |
| P1.8 | 托管部署（Self-hosted 指南 + Managed 灰度） | v0.6.0 | 未开始 | 数据导出与迁移可用（NFR-PORT-1） |
| P1.9 | 签名下发：`.nshpkg` 发布链（keygen → certify → publish → revoke）+ 设备端验签 | v0.6.0 | 未开始 | 可下发一个非关键界面并成功吊销 |
| P1.10 | 沙箱限额分级（`NshLimits` 按屏类型） | v0.6.0 | 未开始 | 超限优雅降级，不崩溃 |

### 2.2 退出标准

- [ ] 本地 / Self-hosted / Managed 三种模式下同一任务行为一致。
- [ ] Relay 完全不可用时，任务状态仍可恢复（不以 Relay 为唯一存储）。
- [ ] 主动服务在无用户授权时只产出「建议」，不执行副作用动作。
- [ ] 单用户月成本实测完成，定价文档与实测口径一致。
- [ ] 七端矩阵逐项有结论（通过 / 已知差异 / 不支持）。
- [ ] 签名下发闭环：能发布、能验证、能吊销；离线吊销过期策略已定义。
- [ ] 可下发模块无法调用 `approval.*` / `grant.*` / `device.*`（渗透用例验证）。

### 2.3 明确不做

「无限中继」「无限任务」类表述；未测成本的对外报价承诺。

---

## 3. P2 — 跨 Bot 事件共享（Federation）

**目标**：在两个可信 Bot 之间安全共享**单个事件的部分字段**，全程可撤销、可审计。

### 3.1 交付物

| 编号 | 交付物 | 版本 | 状态 | 验收方式 |
| --- | --- | --- | --- | --- |
| P2.1 | Federation 身份：可验证身份 + 设备密钥（轮换/撤销） | v0.7.0 | 未开始 | 撤销后旧密钥不可再验签 |
| P2.2 | 端到端加密通道 + 消息信封（`message_id`/`sender`/`recipient`/`created_at`/`expires_at`/`schema_version`/防重放） | v0.7.0 | 未开始 | 重放被拒 |
| P2.3 | 字段白名单 + 大小校验 + 对方内容按不可信输入处理 | v0.7.0 | 未开始 | 恶意载荷不影响本地状态机 |
| P2.4 | 共享预览卡 + 一次性短时许可 + 双边回执 | v0.8.0 | 未开始 | 电影票流程端到端跑通 |
| P2.5 | 持续规则：范围有限、可撤销、有期限（`mode`/`scope`/`expires_at`） | v0.8.0 | 未开始 | 撤销即时生效 |
| P2.6 | 共享审计（双边）与用户可查的共享清单 | v0.8.0 | 未开始 | 每条共享可定位到授权记录 |
| P2.7 | 数据删除的诚实边界说明（已合法接收的数据无法保证远程物理删除） | v0.8.0 | 未开始 | 产品文案与文档一致 |

### 3.2 退出标准

- [ ] 默认不分享：未显式授权时不会产生任何出站共享。
- [ ] 每次共享只传白名单必要字段，无整包转发。
- [ ] 一次性许可过期/撤销后不可重放。
- [ ] 不传远程执行权限：接收方无法借此触发发送方的工具。
- [ ] Persona 不参与安全判定（仅影响表达风格）。

---

## 4. P3 — 高级协作与优化

**目标**：在 P0–P2 已验证的前提下，才投入的复杂度。

| 编号 | 候选能力 | 版本 | 状态 | 进入前提 |
| --- | --- | --- | --- | --- |
| P3.1 | 持续规则编排（多条件、多接收方） | v0.9.0 | 未开始 | P2.5 稳定运行 |
| P3.2 | 多 Bot DAG 协同 | v0.9.0 | 未开始 | 单体任务一致性已验证 |
| P3.3 | 直连/打洞实验（P2P 优先） | 实验 | 未开始 | Relay 成本数据可用 |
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
| v0.3.0 | P0.8–P0.12 | CLI IPC 契约 + 最小 NSH UI + 宿主壳 + 原生审批界面 + 最小控制面 |
| v0.4.0 | P1.1–P1.3 | 控制面 + 数据面 + 恢复 |
| v0.5.0 | P1.4–P1.7 | 主动服务 + 矩阵 + 成本 |
| v0.6.0 | P1.8–P1.10 | 托管部署与迁移 + 签名下发 + 沙箱限额 |
| v0.7.0 | P2.1–P2.3 | Federation 身份与通道 |
| v0.8.0 | P2.4–P2.7 | 共享流程、持续规则、审计 |
| v0.9.0 | P3.1–P3.2 | 高级编排 |
| v1.0.0 | 冻结条件达成 | 见 `RPD.md` §12 冻结条件 |

---

## 6. 变更记录

| 版本 | 日期 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1.0-draft | 2026-10-22 | 从 `RPD.md` §9 抽出 P0–P3 摘要，建立阶段结构 | — |
| v0.2.0-draft | 2026-10-22 | 补交付物编号、版本、退出标准；新增 §5 版本映射与 P3 准入门槛 | — |
| v0.3.0-draft | 2026-10-22 | 校正 NSH = Native Shell (nsh.dev)；P0 拆出宿主壳与原生高风险界面（P0.10/P0.11）；P1 新增签名下发与沙箱限额（P1.9/P1.10）；矩阵改为七端（含 GPUI） | — |
| v0.4.0-draft | 2026-10-22 | **校正重心：CLI 优先**；P0 交付物按 A. CLI本体 / B. 展示层 / C. 中转层 分组（新增 P0.12）；P0 目标改为「纯终端无 UI 无网络跑通」；退出标准按层次拆分并新增「卸载 UI/断开 server 能力不降级」验收 | — |
| v0.5.0-draft | 2026-10-22 | 补逐端技术选型（`SPEC-TECH-STACK.md`）；P0.1 明确接入 `rpi-agent`/`rpi-ai`，新增 P0.1b（`rpi-harness` session 层） | — |
| v0.6.0-draft | 2026-10-22 | 按实现回填状态：P0.1–P0.8 已完成（`apps/cli` 可编译可跑，见 apps/cli/README.md）；P0.9 进行中（`shared/ui` 已移植会话/任务/审批卡/Sidebar，逐项对照见 COMPAT.md） | — |
| v0.7.0-draft | 2026-10-22 | P0.9 设计稿全部界面移植完成（Home / Settings / Onboarding / NewBotDialog / ComputerScreen+ComputerModal / GenUI 四卡），App 接线完毕、`Placeholders` 删除；差异清单扩至 C-1–C-22；视觉过关留给人工 | — |
| v0.8.0-draft | 2026-10-22 | 术语收敛：不设 BYOS（自托管并入 BYOM，ADR-0001 v0.2.0-draft）；P1.8 改为「Self-hosted 指南」，退出标准改为「本地 / Self-hosted / Managed」；补齐头部版本号（升 v0.7.0-draft 时遗漏） | — |
| v0.9.0-draft | 2026-10-22 | P0.10 状态回填为待验收：`apps/desktop`（Rust + `nsh-platform-macos` `run_app`，构建期内嵌 `shared/ui` 产物）与 `apps/mobile`（Swift + `NativeShell.xcframework` `NshAppView`）双壳就绪，两端同一份最小 `grantCapabilities`；实跑验收留给人工 | — |
| v0.10.0-draft | 2026-10-22 | P0.11 状态回填为待验收：CLI 新增 `secret.*` 契约与 IPC 端点、`approval.decide`/`secret.set`/`secret.clear` 的 `x-pally-native` 原生专用防护、`ipc.json` 发现文件；desktop 自持菜单栏（「审批…」「密钥设置…」原生 NSAlert 流，R3 安全输入二次认证）；iOS 新增原生 `ApprovalsViewController`/`SecretsViewController`（R3 走 LocalAuthentication）。两端 grant 仍无 loopback 网络；`approval.*` 不由模块发起 | — |
| v0.11.0-draft | 2026-10-22 | P0.12 状态回填为待验收：最小控制面由 CLI 本地承载（`device/` 设备注册 + 短期 HMAC 连接票据 + `/v1/auth/ticket` 换票 + IPC 鉴权双路：owner token 或有效票据，撤销查表即时生效）；iOS 新增「连接」页（凭据 → 自动换票）；`apps/server` 建立契约同形骨架（501，P1.1 迁 D1），本地路径不经过它——验收「Relay 不可用时 CLI 本地仍可跑」由构造保证 | — |
| v0.12.0-draft | 2026-10-22 | P0.9 视觉过关（人工确认 2026-10-22）并完成宿主壳联调：CLI 新增 `task.run`（建任务后台跑）；两端注册 `PallyBridge` 原生组件桥（宿主 2s 轮询推 snapshot，模块 `createTask`/`decideApproval` 命令出；desktop 决策回主线程弹原生 NSAlert，iOS 弹原生审批页）；`shared/ui` 新增 `src/bridge.tsx` + Tasks 页「本机任务」段（设计稿之外的增量，见 COMPAT C-25）。P0 全部交付物（P0.1–P0.12）均已实现，剩人工验收 | — |
| v0.13.0-draft | 2026-10-22 | 按人工指示移除全部 mock 演示数据：`data.ts` 的 INITIAL_BOTS/SALES_*/DEV_*/HOTELS/RIDE_OPTIONS/DEPLOY_LOGS/TRANSCRIPTS/APP_USAGE 删除，应用从空状态起步（Bot 由用户创建，真实状态经宿主桥来自 CLI）；引导页头像装饰保留为 ONBOARDING_LOOKS 纯外观素材；USER 中性化、连接默认全关；`nsh check` 顺带修掉 Each 导入与隐式 any（C-26 记档） | — |
| v0.14.0-draft | 2026-10-22 | 新增 P0.13（模型配置一键导入）：CLI `model/import.rs` 扫描 pi（settings.json+models.json）/ OpenCode（opencode.json JSONC+auth.json）/ Codex（config.toml+auth.json），apply 写 Keychain + `Config::save_model_selection`；网关支持自定义端点（`ModelSpec.base_url` + `with_models_without_env_api_key`，自定义档不继承 OPENAI 环境凭据）；`pally model scan/use/show`；IPC `/v1/model/import/*`（原生专用）；桥协议 +2 命令 +2 事件；Onboarding 第 2 步导入卡（C-27）。端到端 apply 因 dev 二进制首次访问 Keychain 会弹授权框，留人工验收 | — |
