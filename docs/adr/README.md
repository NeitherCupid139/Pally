# ADR 索引 — 已采纳架构决策的唯一入口

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-ADR |
| 状态 | 生效 |
| 负责 | ADR 索引、编号规则与写作约定 |
| 不负责 | 任何决策内容本身——在各 ADR 正文里 |
| 上游 | `PRD.md`、`ARCHITECTURE.md` |
| 下游 | `docs/` 各专题文档的「为什么这样做」引用 |

ADR 记录**为什么这样做**，且只记录当前生效的结论；「要什么」在 `PRD.md`，分层与代码落点在 `ARCHITECTURE.md`。

NSH 指 [nsh.dev](https://nsh.dev/) 的 Native Shell。

## 1. 索引

| 编号 | 标题 | 状态 | 关联 |
| --- | --- | --- | --- |
| [ADR-0001](ADR-0001-byom-byok.md) | BYOM / BYOK 分别定义，不设 BYOS（自托管即 BYOM） | 已采纳 | `PRD.md` §0-1、§2.1 |
| [ADR-0002](ADR-0002-rust-runtime-boundary.md) | `apps/cli` 是唯一的业务层，UI 与 server 只是外围 | 已采纳 | `PRD.md` §0-2、§4；`ARCHITECTURE.md` §0、§1、§3 |
| [ADR-0003](ADR-0003-nsh-cross-platform-ui.md) | UI 层采用 Native Shell (NSH)，不自建跨端 UI 框架 | 被 ADR-0018 取代（「唯一 UI 运行时」结论部分）；平台清单被 ADR-0038 取代 | `PRD.md` §0-3、§3；`ARCHITECTURE.md` §2；ADR-0011、ADR-0007、ADR-0018、ADR-0038 |
| [ADR-0004](ADR-0004-relay-control-data-plane.md) | 中继控制面与数据面分层，数据面可替换 | 已采纳 | `PRD.md` §0-4、§6；`ARCHITECTURE.md` §5；ADR-0010、ADR-0013 |
| [ADR-0005](ADR-0005-cross-bot-sharing-defaults.md) | 跨 Bot 默认不共享，风险等级由策略引擎判定 | 已采纳 | `PRD.md` §0-5、§5、§7；`ARCHITECTURE.md` §6 |
| [ADR-0006](ADR-0006-llm-framework-as-adapter.md) | 以 `rpi` 作 Agent Loop 底座，状态机与权限自持 | 被 ADR-0032 取代（生态扩展接入方式） | `PRD.md` §0-2、§4.2、§4.3；`ARCHITECTURE.md` §1.1、§3；ADR-0002、ADR-0014 |
| [ADR-0007](ADR-0007-first-party-module-packaging.md) | 首方模块走 `nsh build` 内嵌，第三方模块走 `nsh publish` 签名包 | 已采纳 | `ARCHITECTURE.md` §2、§8（ARCH-Q1）；`ROADMAP.md` P0.10、P1.9；ADR-0003 |
| [ADR-0009](ADR-0009-dag-scheduling-ownership.md) | 多 Agent DAG 的调度归属——Scheduler 拥有「何时可跑」，Loop 拥有「跑什么」 | 已采纳 | `ARCHITECTURE.md` ARCH-Q5；`ROADMAP.md` P3.2；`MULTI_AGENT.md` §6；ADR-0002、ADR-0006 |
| [ADR-0010](ADR-0010-rust-relay-migration-criteria.md) | Relay 从 Workers 迁往 Rust 的判定标准 | 已采纳 | `ARCHITECTURE.md` ARCH-Q3；`ROADMAP.md` P3.4；`COST-MODEL.md` §3、§4；ADR-0004、ADR-0013 |
| [ADR-0011](ADR-0011-nsh-version-locking.md) | NSH 上游版本锁定策略——严格相等、不静默降级、整体升级 | 已采纳 | ADR-0003、ADR-0007；`TECH_STACK.md` §7；`DEPLOYMENT.md` §3、§9 |
| [ADR-0012](ADR-0012-mcp-external-tools.md) | 以 MCP 作外部工具接入协议（仅 stdio 客户端，风险按 R2 兜底） | 被 ADR-0031 取代（传输与协议面结论） | `AGENT_RUNTIME.md` §7、§7.6；`PERMISSIONS.md` §4；`ARCHITECTURE.md` §3.2 |
| [ADR-0013](ADR-0013-relay-wire-protocol.md) | 数据面线路协议采用反向隧道帧 + 每设备一个 Durable Object | 已采纳 | `PRD.md` §6.2、§6.4；`PROTOCOL.md`；ADR-0004、ADR-0010 |
| [ADR-0014](ADR-0014-plugin-boundary-open-core.md) | 开源核心 + 闭源插件——边界放在 Rust crate 层，插件只能收紧不能放行 | 已采纳 | `PRD.md` §2；`PERMISSIONS.md` §13；`ARCHITECTURE.md` §3；ADR-0002、ADR-0006、ADR-0012 |
| [ADR-0015](ADR-0015-account-login-better-auth.md) | 登录用 Better Auth：身份在服务端，本地只存短期会话 | 被 ADR-0017 取代（登录传输） | `API_SPEC.md` §3；`DEPLOYMENT.md` §5；`DATA_MODEL.md` §3；ADR-0004、ADR-0014 |
| [ADR-0017](ADR-0017-direct-oauth-loopback.md) | 登录直连 OAuth：浏览器进 provider 授权页，本机回环接收一次性令牌 | 已采纳 | `API_SPEC.md` §3.4；`DEPLOYMENT.md` §5；`DATA_MODEL.md` §3；ADR-0015 |
| [ADR-0018](ADR-0018-host-side-artifact-preview.md) | 产物预览由宿主原生 WKWebView 承担；结构化数据走 CLI 端点 + 首方组件 | 已采纳 | `PRD.md` §3.2；`ARCHITECTURE.md` §2.1、§2.1.1、§7；`API_SPEC.md` §6.3、§9.1、§9.2；`PERMISSIONS.md` §8；ADR-0003、ADR-0007 |
| [ADR-0019](ADR-0019-dev-server-preview.md) | 本地 dev server 预览：回环 URL 预览通道（修正 ADR-0018 的 loopback 约束） | 已采纳 | `PRD.md` §3.2；`ARCHITECTURE.md` §2.1、§7；`API_SPEC.md` §4、§6.3.10、§9.2；`PERMISSIONS.md` §8.3；`shared/ui/COMPAT.md` C-80；ADR-0012、ADR-0018 |
| [ADR-0020](ADR-0020-weather-endpoint-removal.md) | 移除专用天气工具与 `/v1/weather`，天气改由搜索产出的结构化围栏渲染（契约 v2） | 已采纳（D2 被 ADR-0021 调整） | `AGENT_RUNTIME.md` §6、§7.6；`API_SPEC.md` §5、§8、§9；`shared/ui/COMPAT.md` C-79；ADR-0012、ADR-0018 |
| [ADR-0021](ADR-0021-weather-local-fill.md) | 天气围栏由 CLI 在结果落库前确定性补全（Open-Meteo + 本机城市表），模型只写 `{city,days}` | 已采纳 | `AGENT_RUNTIME.md` §6.5；`apps/cli/src/weather.rs`；`shared/ui/src/weather-directive.ts`；ADR-0020 |
| [ADR-0022](ADR-0022-rich-card-fences.md) | 会话富卡片围栏：地图 / 股市由 CLI 补全，个人数据卡只认真实来源 | 已采纳 | `AGENT_RUNTIME.md` §6.5；`apps/cli/src/map.rs`、`stock.rs`；`shared/ui/src/card-directive.ts`；ADR-0012、ADR-0018、ADR-0021 |
| [ADR-0023](ADR-0023-bot-avatar-baked-pipeline.md) | Bot 头像 = OneWorks 几何 3D 离线烘焙管线，运行时画笔只渲染 | 被 ADR-0025 取代 | `shared/ui/scripts/avatar-bake/`、`shared/ui/src/avatars/`（已删除，历史见 git） |
| [ADR-0025](ADR-0025-canvas-2d-avatars.md) | 动物头像改 Canvas 2D 手绘（参数化物种表），3D 烘焙管线删除 | 被 ADR-0027 取代 | `shared/ui/src/avatars/`（已删除，历史见 git）；ADR-0023、ADR-0027 |
| [ADR-0024](ADR-0024-cloud-asr-providers.md) | 语音识别走云端多 Provider（用户自带 Key），本地 SenseVoice 移除 | 已采纳 | `AGENT_RUNTIME.md` §6.6；`apps/cli/src/asr/`；`apps/desktop/src/asr.rs`、`bridge.rs`；`shared/ui/src/components/Settings.tsx` |
| [ADR-0026](ADR-0026-map-host-webview.md) | 地图卡平移 / 缩放走宿主 WKWebView（vendored Leaflet 页面，探针分流 + TSX 兜底）；扩展 ADR-0018 的 WKWebView 适用面 | 已采纳 | `apps/desktop/src/mapview.rs`、`src/map_page/`；`shared/components/src/kit/kit-map.tsx`；铁律 7；COMPAT C-92 |
| [ADR-0027](ADR-0027-grokbot-expression-avatars.md) | 助理头像改 GrokBot 表情脸：12 张空白脸肖像 + 20 套眼廓，动物头像管线删除 | 已采纳 | `shared/components/src/kit/grok-face*.ts(x)`；`shared/ui/src/components/Avatar.tsx`、`FacePicker.tsx`；`shared/ui/COMPAT.md` C-93；ADR-0025 |
| [ADR-0028](ADR-0028-desktop-updater-sparkle.md) | 桌面应用更新走 Sparkle 2（EdDSA appcast，不自研替换逻辑） | 已采纳 | `TECH_STACK.md` §2；`DEPLOYMENT.md` §4.2；`apps/desktop/scripts/fetch-sparkle.sh`、`release.sh` |
| [ADR-0029](ADR-0029-browser-observe-pip.md) | 浏览器观察面走 agent-browser 截屏流 + 宿主画中画浮窗 | 已采纳 | `apps/cli/src/browser.rs`；`apps/desktop/src/pip.rs`；`shared/ui/COMPAT.md` C-106 |
| [ADR-0030](ADR-0030-desktop-observe-pip.md) | 桌面观察面走 agent-desktop 目标提取 + 逐帧截图 | 已采纳 | `apps/cli/src/desktop.rs`；`shared/ui/COMPAT.md` C-106 |
| [ADR-0031](ADR-0031-mcp-dual-transport-capabilities.md) | MCP 支持 stdio / Streamable HTTP 双传输并消费 `resources` / `prompts`，`sampling` 明确不做 | 已采纳 | `apps/cli/src/mcp/`；`API_SPEC.md` §4；ADR-0012 |
| [ADR-0032](ADR-0032-rpi-extensions-cdylib.md) | rpi 生态扩展以 cdylib 安装到 `<data_dir>/plugins`，由 `rpi-extensions` 加载 | 已采纳 | `apps/cli/src/loop/mod.rs`、`scripts/build-plugins.sh`；`AGENT_RUNTIME.md` §5；ADR-0006 |
| [ADR-0033](ADR-0033-dual-agent-chat-front.md) | 主 Bot = 前台 Chat Agent + 后台 Agentic Agent：即时回应、插话句句有回响、后台产出经汇报转达 | 已采纳 | `AGENT_RUNTIME.md` §5.6；`API_SPEC.md` §5；`DATA_MODEL.md` §3（v25）；`PERMISSIONS.md` §4；`shared/ui/COMPAT.md` C-113；ADR-0002、ADR-0006、ADR-0022 |
| [ADR-0034](ADR-0034-project-personal-workspace.md) | 项目 = 个人多智能体工作区：任务按工作目录归属、共享上下文注入提示词、看板复用既有状态；不含多人协作、不新增委派 | 已采纳 | `MULTI_AGENT.md` §3.4；`DATA_MODEL.md` §3.1、§3.21（v26）；`API_SPEC.md` §4、§6.3.14；`PERMISSIONS.md` §4.2；`ROADMAP.md` P1.29；ADR-0002、ADR-0005、ADR-0009 |
| [ADR-0035](ADR-0035-approval-in-app-kit-dialog.md) | 审批确认改由应用内 Kit 弹窗采集（批准 / 拒绝 / R3 二次认证），宿主只转发意图；风险、放行与哈希复核仍在 CLI | 已采纳 | `shared/ui/COMPAT.md` C-95；`ARCHITECTURE.md` §2.4.1；`API_SPEC.md` §9.1 / §9.2；`PERMISSIONS.md` §5.4 / §5.5；`ROADMAP.md` P0.11；ADR-0003 |
| [ADR-0036](ADR-0036-mermaid-diagram-host-webview.md) | Mermaid 图表由宿主 WKWebView 渲染：vendored Pele，```mermaid 围栏作为新卡片走既有管线；探针合并到 `probe.rs` | 已采纳 | `shared/ui/COMPAT.md` C-119；`apps/desktop/src/diagramview.rs`、`mermaid_page/`、`probe.rs`；`shared/components/src/kit/kit-diagram.tsx`；ADR-0026 |
| [ADR-0037](ADR-0037-craft-in-place-nsh-apps.md) | Craft：模型现写的 NSH 小应用在宿主里原地加载（编译用官方 `nsh-bundler`，应用放 `<work_dir>/craft/`，授予面为空集、只有受限桥 `PallyCraft`） | 已采纳 | `apps/cli/src/craft/`、`apps/cli/src/tools/craft.rs`、`apps/desktop/src/craft.rs`、`apps/desktop/src/bridge.rs`；`API_SPEC.md` §6.3.15、§9.3；`ROADMAP.md` P1.31；ADR-0003、ADR-0007、ADR-0011、ADR-0018 |
| [ADR-0038](ADR-0038-platform-scope-six-ends.md) | 跨端范围收敛为六端（macOS / iOS / Android / Windows / Linux / Web），移除 GPUI | 已采纳 | `PRD.md` §3、§10；`ARCHITECTURE.md` §0、§2.1；`MATRIX.md`；`TESTING.md` §6；`ROADMAP.md` P1.6；`DEPLOYMENT.md` §4；ADR-0003 |
| [ADR-0039](ADR-0039-cloudflare-d1-only-storage.md) | 存储统一为 SQLite 方言：本地 SQLite、云端 D1、Self-hosted SQLite，不引入 PostgreSQL | 已采纳 | `PRD.md` §4.2；`ARCHITECTURE.md` §3.5；`DATA_MODEL.md` §7.4；`TECH_STACK.md` §6；`DEPLOYMENT.md` §5 |

`0008` 为空号，不再分配。

## 2. 约定

- **命名**：`ADR-000N-短横线小写标题.md`。
- **必备字段**：编号、状态、关联、背景、决策、备选与否决理由、后果。
- **状态取值**：`已采纳` / `已废弃` / `被 ADR-000N 取代`。
- **只写当前生效的结论**：决策不变而事实变化（版本号、路径、常量、计数、端点名）时，
  直接更新 ADR 正文使其与代码一致，不保留旧值、不写修订记录。
- **结论改变走新 ADR**：结论变化写新 ADR，并在旧 ADR 的「状态」标注「被 ADR-000N 取代」，
  新 ADR 的「关联」指回旧编号。
- **编号不复用**：废弃或取代的编号保留，新决策取下一个未用编号。
- **与 PRD 的关系**：PRD 写「要什么」，ADR 写「为什么这样做」。冲突时以 PRD 需求为准，架构需改。
