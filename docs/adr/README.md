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

NSH 特指 [nsh.dev](https://nsh.dev/) 的 Native Shell。

## 1. 决策索引

| 编号 | 标题 | 状态 | 主要关联 |
| --- | --- | --- | --- |
| [ADR-0001](ADR-0001-byom-byok.md) | BYOM 与 BYOK 分开定义；不另设 BYOS | 已采纳 | `PRD.md` §0、§2.1；`COST-MODEL.md` |
| [ADR-0002](ADR-0002-rust-runtime-boundary.md) | `apps/cli` 是唯一 Agent 业务运行时 | 已采纳 | `PRD.md` §0、§4；`ARCHITECTURE.md` §0–§3 |
| [ADR-0003](ADR-0003-nsh-cross-platform-ui.md) | UI 使用 NSH，不自建跨端框架 | 部分取代：唯一 UI 运行时由 ADR-0018 修正；平台清单由 ADR-0038 取代 | `ARCHITECTURE.md` §2；ADR-0007、ADR-0011、ADR-0018、ADR-0038 |
| [ADR-0004](ADR-0004-relay-control-data-plane.md) | Relay 控制面与数据面分离，数据面可替换 | 已采纳 | `PRD.md` §6；`ARCHITECTURE.md` §5；ADR-0010、ADR-0013 |
| [ADR-0005](ADR-0005-cross-bot-sharing-defaults.md) | 跨 Bot 默认不共享；风险由策略引擎判定 | 已采纳 | `PRD.md` §5、§7；`PERMISSIONS.md`；`ARCHITECTURE.md` §6 |
| [ADR-0006](ADR-0006-llm-framework-as-adapter.md) | 复用 `rpi` Agent Loop，业务状态与权限由 Pally 持有 | 部分取代：扩展插件的构建与加载由 ADR-0032 细化 | `AGENT_RUNTIME.md`；ADR-0002、ADR-0014、ADR-0032 |
| [ADR-0007](ADR-0007-first-party-module-packaging.md) | 首方 NSH 模块随宿主内嵌；第三方模块用签名包 | 已采纳 | `ARCHITECTURE.md` §2；`DEPLOYMENT.md` §9；ADR-0003、ADR-0011、ADR-0018 |
| [ADR-0009](ADR-0009-dag-scheduling-ownership.md) | DAG 准入由 Scheduler 判定；Loop 只负责执行 | 已采纳 | `ARCHITECTURE.md` ARCH-Q5；`MULTI_AGENT.md` §6；ADR-0002、ADR-0006 |
| [ADR-0010](ADR-0010-rust-relay-migration-criteria.md) | Relay 迁移到 Rust 的可验证门槛 | 已采纳 | `COST-MODEL.md`；ADR-0004、ADR-0013 |
| [ADR-0011](ADR-0011-nsh-version-locking.md) | NSH 版本严格锁定并整体升级 | 已采纳 | `TECH_STACK.md` §7；`DEPLOYMENT.md`；ADR-0003、ADR-0007 |
| [ADR-0012](ADR-0012-mcp-external-tools.md) | MCP 外部工具沿统一执行与风险管线接入 | 部分取代：传输与协议能力由 ADR-0031 更新 | `AGENT_RUNTIME.md` §7.6；`PERMISSIONS.md` §4；ADR-0031 |
| [ADR-0013](ADR-0013-relay-wire-protocol.md) | Relay 使用反向隧道帧与逐设备 Durable Object | 已采纳 | `PROTOCOL.md`；ADR-0004、ADR-0010 |
| [ADR-0014](ADR-0014-plugin-boundary-open-core.md) | 产品插件边界与“只能收紧”的安全不变量 | 部分取代：开源核心/商业隔离前提由 ADR-0016 取消 | `PERMISSIONS.md` §13；ADR-0002、ADR-0006、ADR-0016 |
| [ADR-0015](ADR-0015-account-login-better-auth.md) | 账户身份与会话由 Better Auth 管理 | 部分取代：登录传输由 ADR-0017 更新 | `API_SPEC.md` §3；`DATA_MODEL.md` §3；ADR-0017 |
| [ADR-0016](ADR-0016-closed-source-dodo-payments.md) | 仓库闭源；支付通道采用 Dodo Payments | 已采纳；取代 ADR-0014 的开源隔离前提 | `apps/server/src/billing.ts`；`ROADMAP.md` P1.7、P1.8、P1.11 |
| [ADR-0017](ADR-0017-direct-oauth-loopback.md) | 通过 OAuth 直登，并以本机回环接收一次性令牌 | 已采纳 | `API_SPEC.md` §3.4；`DEPLOYMENT.md` §5；ADR-0015 |
| [ADR-0018](ADR-0018-host-side-artifact-preview.md) | 产物由宿主 WKWebView 预览；结构化数据由 CLI 与首方组件处理 | 部分更新：dev-server 回环预览见 ADR-0019；天气实现见 ADR-0020、ADR-0021 | `ARCHITECTURE.md` §2、§7；`API_SPEC.md` §6、§9；ADR-0003、ADR-0007 |
| [ADR-0019](ADR-0019-dev-server-preview.md) | 本地开发服务器通过受限回环 URL 预览 | 已采纳；修正 ADR-0018 的回环限制 | `API_SPEC.md` §4、§6、§9；`PERMISSIONS.md` §8.3；ADR-0018 |
| [ADR-0020](ADR-0020-weather-endpoint-removal.md) | 移除专用天气工具与端点，天气以结构化围栏呈现 | 部分更新：围栏由 CLI 补全的方式见 ADR-0021 | `AGENT_RUNTIME.md` §6、§7.6；`API_SPEC.md`；ADR-0012、ADR-0018 |
| [ADR-0021](ADR-0021-weather-local-fill.md) | CLI 在任务结果落库前确定性补全天气围栏 | 已采纳 | `apps/cli/src/weather.rs`；`shared/ui/src/weather-directive.ts`；ADR-0020 |
| [ADR-0022](ADR-0022-rich-card-fences.md) | 富卡片围栏：地图与股市由 CLI 补全，个人数据只用真实来源 | 已采纳 | `AGENT_RUNTIME.md` §6.5；`shared/ui/src/card-directive.ts`；ADR-0018、ADR-0021 |
| [ADR-0023](ADR-0023-bot-avatar-baked-pipeline.md) | Bot 头像的 3D 离线烘焙方案 | 已被 ADR-0025 取代；头像方向后由 ADR-0027 再次取代 | ADR-0025、ADR-0027 |
| [ADR-0024](ADR-0024-cloud-asr-providers.md) | 语音识别采用用户自带密钥的云端 Provider | 已采纳 | `AGENT_RUNTIME.md` §6.6；`apps/cli/src/asr/`；`Settings.tsx` |
| [ADR-0025](ADR-0025-canvas-2d-avatars.md) | 动物头像改为 Canvas 2D 参数化绘制 | 已被 ADR-0027 取代 | ADR-0023、ADR-0027 |
| [ADR-0026](ADR-0026-map-host-webview.md) | 地图平移与缩放由宿主内嵌 Leaflet 页面处理 | 已采纳 | `apps/desktop/src/mapview.rs`；`kit-map.tsx`；ADR-0018、ADR-0022 |
| [ADR-0027](ADR-0027-grokbot-expression-avatars.md) | 助理头像采用 GrokBot 风格的表情脸 | 已采纳 | `shared/components/src/kit/grok-face*.ts(x)`；ADR-0025 |
| [ADR-0028](ADR-0028-desktop-updater-sparkle.md) | macOS 桌面应用更新使用 Sparkle 2 | 已采纳 | `TECH_STACK.md` §2；`DEPLOYMENT.md` §4.2 |
| [ADR-0029](ADR-0029-browser-observe-pip.md) | 浏览器自动化复用 agent-browser，观察与画中画由宿主承担 | 已采纳 | `apps/cli/src/browser.rs`；`apps/desktop/src/pip.rs`；ADR-0012、ADR-0018、ADR-0019 |
| [ADR-0030](ADR-0030-desktop-observe-pip.md) | 桌面自动化复用 agent-desktop 与 ADR-0029 观察管线 | 已采纳 | `apps/cli/src/desktop.rs`；`apps/desktop/src/bridge.rs`；ADR-0029 |
| [ADR-0031](ADR-0031-mcp-dual-transport-capabilities.md) | MCP 支持 stdio / Streamable HTTP，并消费 resources / prompts | 已采纳；明确不支持 sampling | `apps/cli/src/mcp/`；`API_SPEC.md` §4；ADR-0012 |
| [ADR-0032](ADR-0032-rpi-extensions-cdylib.md) | `rpi` 生态扩展以 cdylib 安装和加载 | 已采纳；更新 ADR-0006 的扩展接入方式 | `apps/cli/src/loop/`；`AGENT_RUNTIME.md` §5；ADR-0006 |
| [ADR-0033](ADR-0033-dual-agent-chat-front.md) | 主 Bot 由前台 Chat Agent 与后台 Agentic Agent 协作 | 已采纳 | `AGENT_RUNTIME.md` §5.6；`API_SPEC.md` §5；ADR-0002、ADR-0006、ADR-0022 |
| [ADR-0034](ADR-0034-project-personal-workspace.md) | 项目作为个人多智能体工作区，不引入多人协作或委派 | 已采纳 | `MULTI_AGENT.md` §3.4；`DATA_MODEL.md` §3；ADR-0002、ADR-0005、ADR-0009 |
| [ADR-0035](ADR-0035-approval-in-app-kit-dialog.md) | 审批交互改由应用内 Kit 弹窗采集；裁决仍由 CLI 执行 | 已采纳 | `ARCHITECTURE.md` §2.4.1；`API_SPEC.md` §9；`PERMISSIONS.md` §5 |
| [ADR-0036](ADR-0036-mermaid-diagram-host-webview.md) | Mermaid 图表由宿主 WKWebView 渲染 | 已采纳 | `apps/desktop/src/diagramview.rs`；`kit-diagram.tsx`；ADR-0026 |
| [ADR-0037](ADR-0037-craft-in-place-nsh-apps.md) | 模型生成的 NSH 小应用在宿主中原地加载 | 已采纳 | `apps/cli/src/craft/`；`apps/desktop/src/craft.rs`；ADR-0003、ADR-0007、ADR-0011、ADR-0018 |
| [ADR-0038](ADR-0038-platform-scope-six-ends.md) | 产品目标平台收敛为六端，移除 GPUI | 已采纳；取代 ADR-0003 的平台清单 | `PRD.md` §3、§10；`MATRIX.md`；ADR-0003 |
| [ADR-0039](ADR-0039-cloudflare-d1-only-storage.md) | 本地 SQLite、云端 D1；不引入 PostgreSQL | 已采纳 | `PRD.md` §4.2；`ARCHITECTURE.md` §3.5；`DATA_MODEL.md` §7.4 |

`ADR-0008` 是预留空号，不创建、不重新分配。

## 2. 编写与维护规则

- 文件名采用 `ADR-000N-lowercase-kebab-case.md`；编号只增不复用。
- 每份 ADR 都包含元数据表（编号、状态、负责、不负责、上游、下游），并说明背景、决策、备选方案及后果。
- 旧结论被新 ADR 改变时，不覆盖其历史记录：旧 ADR 标明具体被取代的范围，新 ADR 链接回旧编号。部分取代必须写清仍然有效的部分。
- 事实变化但决策未变时，更新对应 ADR 正文；无需保留修订日期或修订流水。事实以代码为准。
- ADR 记录取舍理由；需求写在 `PRD.md`，系统结构写在 `ARCHITECTURE.md`，具体行为与契约留在相应专题文档。
- 术语和安全边界应与 `PRD.md`、`PERMISSIONS.md` 保持一致。NSH 首次出现时链接到 [nsh.dev](https://nsh.dev/)。
