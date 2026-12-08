# Pally 架构决策记录（ADR）

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-ADR |
| 状态 | 生效 |
| 负责 | ADR 索引、编号规则、写作与维护约定 |
| 不负责 | 各项决策本身；具体结论见对应 ADR |
| 上游 | [`PRD.md`](../PRD.md)、[`ARCHITECTURE.md`](../ARCHITECTURE.md)、[`docs/README.md`](../README.md) |
| 下游 | `docs/` 专题文档中的决策依据与引用 |

ADR 解释**为什么采用某项架构方案**。产品需求以 `PRD.md` 为准，系统结构与代码职责以 `ARCHITECTURE.md` 为准；ADR 记录取舍及其理由。若需求与架构冲突，应按需求调整架构，并另行记录决策。

NSGo 特指 [nsgo.dev](https://nsgo.dev/) 的 Native Shell（Go 实现）。当前架构以 Go 后端（`apps/backend`，内嵌 PiG）与 NSGo UI 为准（ADR-0050）。

## 1. 决策索引

| 编号 | 标题 | 状态 | 主要关联 |
| --- | --- | --- | --- |
| [ADR-0001](ADR-0001-byom-byok.md) | 分别定义 BYOM 与 BYOK | 已采纳 | `PRD.md` §0、§2.1；`COST-MODEL.md` |
| [ADR-0002](ADR-0002-backend-runtime-boundary.md) | `apps/backend` 是唯一 Agent 业务运行时 | 已采纳 | `PRD.md` §0、§4；`ARCHITECTURE.md` §0–§3；ADR-0050 |
| [ADR-0003](ADR-0003-nsgo-cross-platform-ui.md) | UI 使用 NSGo，不自建跨端框架 | 已采纳 | `ARCHITECTURE.md` §2；ADR-0007；ADR-0038；ADR-0049 |
| [ADR-0004](ADR-0004-relay-control-data-plane.md) | Relay 控制面与数据面分离，数据面可替换 | 已被 ADR-0053 取代 | `PRD.md` §6；`ARCHITECTURE.md` §5；ADR-0013 |
| [ADR-0005](ADR-0005-cross-bot-sharing-defaults.md) | 助理之间共享本人上下文，不做跨用户共享与逐字段授权 | 已采纳 | `PRD.md` §5、§7；`PERMISSIONS.md`；`MULTI_AGENT.md` §2 |
| [ADR-0006](ADR-0006-llm-framework-as-adapter.md) | 复用 PiG Agent Loop，业务状态与权限由 Pally 持有 | 已被 ADR-0046 取代，经 ADR-0050 恢复同类分工 | `AGENT_RUNTIME.md`；ADR-0002、ADR-0050 |
| [ADR-0007](ADR-0007-first-party-module-packaging.md) | 首方 NSGo 模块内嵌；第三方模块使用签名包 | 已采纳 | `ARCHITECTURE.md` §2；`DEPLOYMENT.md` §9；ADR-0003 |
| [ADR-0009](ADR-0009-dag-scheduling-ownership.md) | Scheduler 判定 DAG 何时可运行，Loop 决定如何执行 | 已采纳 | `ARCHITECTURE.md` ARCH-Q5；`MULTI_AGENT.md` §6；ADR-0002、ADR-0006 |
| [ADR-0012](ADR-0012-mcp-external-tools.md) | MCP 外部工具经统一执行与授权管线接入 | 已采纳 | `AGENT_RUNTIME.md` §7.6；`PERMISSIONS.md` §4；`API_SPEC.md` §4 |
| [ADR-0013](ADR-0013-relay-wire-protocol.md) | Relay 使用反向隧道帧与逐设备隔离 | 已被 ADR-0053 取代 | `PROTOCOL.md`；ADR-0004 |
| [ADR-0015](ADR-0015-account-login-better-auth.md) | 账户身份与会话由服务端统一管理 | 已被 ADR-0053 取代 | `API_SPEC.md` §3；`DATA_MODEL.md` §3；ADR-0017 |
| [ADR-0016](ADR-0016-closed-source-dodo-payments.md) | 仓库闭源，支付通道采用 Dodo Payments | 已被 ADR-0053 取代 | `ROADMAP.md` P1.7 / P1.8 / P1.11；`PERMISSIONS.md` |
| [ADR-0017](ADR-0017-direct-oauth-loopback.md) | OAuth 直接授权，通过本机回环接收一次性令牌 | 已被 ADR-0053 取代 | `API_SPEC.md` §3.4；`DEPLOYMENT.md` §5；ADR-0015 |
| [ADR-0018](ADR-0018-host-side-artifact-preview.md) | 产物预览与富媒体只由宿主渲染，模块永不持有浏览器内核 | 已采纳 | `ARCHITECTURE.md` §2、§7；`API_SPEC.md` §6、§9；ADR-0022、ADR-0037 |
| [ADR-0022](ADR-0022-rich-card-fences.md) | 富数据以结构化围栏表达，真实数据由后端确定性补全 | 已采纳 | `AGENT_RUNTIME.md` §6.5；`shared/ui` 的围栏解析；ADR-0018 |
| [ADR-0024](ADR-0024-cloud-asr-providers.md) | 语音识别使用平台原生能力 | 已采纳 | `AGENT_RUNTIME.md` §6.6；`API_SPEC.md` §9 |
| [ADR-0027](ADR-0027-grokbot-expression-avatars.md) | 助理头像采用肖像 + 表情脸的组合 | 已采纳 | `shared/components`；`shared/ui/COMPAT.md` |
| [ADR-0029](ADR-0029-browser-observe-pip.md) | 自动化工具经 MCP 接入，观察画面由后端取帧、宿主展示 | 已采纳 | ADR-0012、ADR-0018；`AGENT_RUNTIME.md` |
| [ADR-0033](ADR-0033-dual-agent-chat-front.md) | 主 Bot 由前台 Chat Agent 与后台 Agentic Agent 协作 | 已采纳 | `AGENT_RUNTIME.md` §5.6；`API_SPEC.md` §5；ADR-0045 |
| [ADR-0034](ADR-0034-project-personal-workspace.md) | 项目是个人工作区，不是第二套任务系统 | 已采纳 | `MULTI_AGENT.md` §3.4；`DATA_MODEL.md` §3；ADR-0009 |
| [ADR-0035](ADR-0035-approval-in-app-kit-dialog.md) | 审批决定由应用内弹窗采集，裁决仍由后端执行 | 已采纳 | `ARCHITECTURE.md` §2.4.1；`API_SPEC.md` §9；`PERMISSIONS.md` §5 |
| [ADR-0037](ADR-0037-craft-in-place-nsh-apps.md) | Craft 生成的卡片以网页形态在宿主中打开 | 已采纳 | ADR-0018；`ROADMAP.md` P1.31 |
| [ADR-0038](ADR-0038-platform-scope-six-ends.md) | 跨端目标收敛为六端，移除 GPUI | 已采纳 | `PRD.md` §3、§10；`MATRIX.md`；ADR-0003 |
| [ADR-0039](ADR-0039-sqlite-only-no-postgresql.md) | 本地与云端统一使用 SQLite 方言，不引入 PostgreSQL | 已采纳 | `PRD.md` §4.2；`ARCHITECTURE.md` §3.5；`DATA_MODEL.md` §7.4 |
| [ADR-0040](ADR-0040-single-agent-chat-tool.md) | 主 Bot 收敛为单前台 Agent + 一个任务派发工具 | 已被 ADR-0045 取代 | `AGENT_RUNTIME.md` §5.6；`API_SPEC.md` §5；`PERMISSIONS.md` §4 |
| [ADR-0041](ADR-0041-im-bound-to-assistant-auto-reply.md) | IM 通道绑定当前助理并由其自动回复 | 已采纳 | `API_SPEC.md` §5（`im.*`）；`ACCEPTANCE-RUNBOOK.md` |
| [ADR-0042](ADR-0042-telegram-slack-skip-whatsapp.md) | 通讯接入 Telegram 与 Slack，WhatsApp 暂不接入 | 已采纳 | `API_SPEC.md` §5（`im.*`）；`ACCEPTANCE-RUNBOOK.md` §6 |
| [ADR-0043](ADR-0043-location-host-native.md) | 定位由宿主原生按需获取，后端只发请求 | 部分被 ADR-0044 取代 | `PERMISSIONS.md` §4；`API_SPEC.md` §9；`AGENT_RUNTIME.md` §6 |
| [ADR-0044](ADR-0044-location-on-demand-consent.md) | 定位授权改为工具请求时按需弹框 | 已采纳 | `PERMISSIONS.md` §4；`API_SPEC.md` §9；ADR-0043 |
| [ADR-0045](ADR-0045-restore-dual-agent-chat.md) | 主 Bot 恢复双 Agent 结构（恢复 ADR-0033） | 已采纳 | `AGENT_RUNTIME.md` §5.6；`API_SPEC.md` §5；`DATA_MODEL.md` §3；`PERMISSIONS.md` §4 |
| [ADR-0046](ADR-0046-octet-as-only-agent-runtime.md) | 采用 `octet` 作为唯一 Agent 运行时，移除 `rpi` | 已被 ADR-0050 取代 | `ARCHITECTURE.md`；`AGENT_RUNTIME.md`；`PERMISSIONS.md`；ADR-0006 |
| [ADR-0047](ADR-0047-octet-admission-and-native-collaboration.md) | 准入执行点随运行时准入管线，能力走原生协作与内建 Kit | 已被 ADR-0050 取代 | `ARCHITECTURE.md`；`AGENT_RUNTIME.md`；`PERMISSIONS.md`；ADR-0046 |
| [ADR-0049](ADR-0049-nsgo-dev-gallery-migration.md) | 开发画廊与主应用迁移到 NSGo | 已采纳 | ADR-0003；`ARCHITECTURE.md`；`TECH_STACK.md` |
| [ADR-0050](ADR-0050-pig-go-backend.md) | Agent 运行时换成 PiG，后端改写为 Go，逐步移除 Rust 与 NSH | 已采纳 | ADR-0002；ADR-0006；ADR-0046；`ARCHITECTURE.md`；`TECH_STACK.md` |
| [ADR-0051](ADR-0051-mygo-slack-agent-client.md) | 产品收敛为 Slack 客户端与 Agent 协作台，UI 与业务同进制单二进制 | 已采纳 | ADR-0049；ADR-0050；`ARCHITECTURE.md`；`TECH_STACK.md` |
| [ADR-0052](ADR-0052-pkce-and-slack-task-policy.md) | 桌面用户身份走 PKCE，Slack 来源任务使用 Ask 策略基线 | 已采纳 | ADR-0005；ADR-0051；`ARCHITECTURE.md`；`PERMISSIONS.md` |

| [ADR-0053](ADR-0053-local-only-no-relay.md) | 产品改为纯本地，移除中转、设备注册与跨 Bot 投递 | 已采纳 | ADR-0002；ADR-0051；`ARCHITECTURE.md`；`DEPLOYMENT.md` |

### 不再复用的编号

`ADR-0008` 未使用：没有对应的决策记录，该编号保留为空。

以下编号曾使用，其决策已被合并或下线，**编号不回收、不重分配**：
`0010`、`0011`、`0014`、`0019`、`0020`、`0021`、`0023`、`0025`、`0026`、`0028`、`0030`、`0031`、`0032`、`0036`。

## 2. 编写与维护规则

- 文件名采用 `ADR-000N-lowercase-kebab-case.md`；编号只增不复用，已下线编号永久保留为空洞。
- 每份 ADR 都包含元数据表（编号、状态、负责、不负责、上游、下游），并说明背景、决策、备选方案及后果。
- **ADR 只写决策与理由**：不写实现落点、文件路径、常量、版本号、表名或限额数值；这些事实属于对应专题文档与代码，ADR 只给链接。
- **历史不删除**：结论变更时新开 ADR，**旧 ADR 的原决策正文保持原样**，只在「状态」注明被哪一份取代、取代了哪一部分（部分取代必须写清仍然有效的部分），并链接新编号。不得改写或删除已生效的结论段落。
- 决策未变而事实变化（路径、常量、版本）时，更新对应专题文档；ADR 不承载这类修订。
- ADR 记录取舍理由；需求写在 `PRD.md`，系统结构写在 `ARCHITECTURE.md`，具体行为与契约留在相应专题文档。
- 术语和安全边界应与 `PRD.md`、`PERMISSIONS.md` 保持一致。NSGo 首次出现时链接到 [nsgo.dev](https://nsgo.dev/)。
