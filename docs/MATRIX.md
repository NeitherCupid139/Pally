# MATRIX — 跨端验收矩阵

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-MATRIX |
| 状态 | 生效 |
| 负责 | 端 × 交付面的验收结论、跨端已知差异、未接入端的接入前提、复现命令 |
| 不负责 | 需求本身（`PRD.md` §3.7）、逐端选型理由（`TECH_STACK.md`）、构建与发布步骤（`DEPLOYMENT.md` §4） |
| 上游 | `PRD.md` §3.7、`ROADMAP.md` §2.2（退出标准）、`TECH_STACK.md`（逐端选型） |
| 下游 | `PUBLIC-COPY.md` §3–§4（平台范围口径）、`DEPLOYMENT.md` §10（上线检查清单）、`ACCEPTANCE-RUNBOOK.md` §1–§2（人工验收步骤） |

> **结论口径**（`ROADMAP.md` §2.2 退出标准）：
> `通过` = 本仓库有代码，且有可复现的构建/自动检查证据或运行时证据；
> `已知差异` = 行为按设计不同且已记录；
> `不支持` = 本仓库无该端壳，不承诺；
> `未验` = 代码与构建就位，运行行为尚无证据。

## 1. 端 × 交付面

| 交付面 | macOS（`apps/desktop`） | iOS（`apps/mobile`） | Android | Windows | Linux | Web |
| --- | --- | --- | --- | --- | --- | --- |
| 壳存在 | 通过（Rust + AppKit；`cargo build` + 21 项单测） | 通过（Swift + UIKit；`xcodebuild` 成功，13 项 XCUITest） | 不支持 | 不支持 | 不支持 | 不支持 |
| 首方模块随包内置 | 通过（`build.rs` 构建期把 `shared/ui` 编成字节码并嵌入） | 通过（`scripts/sync.sh` 把同一份产物拷入 `Pally/nsh/`） | 不支持 | 不支持 | 不支持 | 不支持 |
| 最小 grant（网络仅 `images.unsplash.com` / `tile.openstreetmap.org` + `clipboard`；webview / statusBar / openUrl / keychain / fs / process 不授） | 通过（`shared/host-capabilities.json` 为唯一真源，编译期 `include_str!` 嵌入） | 通过（`sync.sh` 拷贝同一份 grant） | 不支持 | 不支持 | 不支持 | 不支持 |
| 高风险界面（审批 / 密钥 / 连接） | 通过（审批 = 应用内 Kit 弹窗；菜单入口 `panels.rs` NSAlert 流；密钥原生） | 通过（审批 = 应用内 Kit 弹窗；密钥 / 连接 `SecretsViewController` / `ConnectionViewController`） | 不支持 | 不支持 | 不支持 | 不支持 |
| 桥：snapshot 轮询 + 命令 | 通过（运行时抓包）：`apps/desktop/scripts/observe-bridge.sh` 起日志代理并启动壳，首轮 `sync/latest` 探测 + **十三段**请求（`task/list?brief=1`、`approval/list`、mail / reminders / calendar、`suggest/list`、`notifications/pending`、federation inbox / peers、`resources`、`deliverables`、`account/session`、`connectors`），此后静止状态只发 2s 一次的 `sync/latest` 探测；新事件到达才全量刷新快照；单段失败（如 calendar 超时 500）只让该段为空，不影响其余段；`bridge` 模块单测断言首轮/空表判定、十三段映射与降级为 null | 通过（同一契约，**十三段**（含通知 feed），两端同形；iOS 新增 8 个命令与通知投递的运行时行为待真机人工验收）：静止时只发 `sync/latest` 探测，与桌面同形；首轮并发请求经单飞合并为一次换票 | 不支持 | 不支持 | 不支持 | 不支持 |
| 主动建议卡（采纳 / 忽略） | 通过（窗口实跑：采纳 → CLI `status=accepted` 并建任务；`nsh check App.tsx` 过） | 通过（同一条链路：采纳 → CLI `status=accepted` 并建任务；`[proactive] merge_digest = true` 且同源多条建议时合并为 1 张卡，`detail` 前缀「N 条同类未处理」；忽略与采纳走同一判定路径） | 不支持 | 不支持 | 不支持 | 不支持 |
| 沙箱限额分档 | 通过（`limits.rs`：主 app 768MB / 400k 节点；画廊 512MB / 600k） | 通过（`HomeViewController`：384MB / 400k；`GalleryViewController`：256MB / 600k） | 不支持 | 不支持 | 不支持 | 不支持 |
| 云端 Relay 回退 | 通过（`ipc.rs` 的 `relay` 字段 + ureq HTTPS；`relay_url()` 拼 `/c/<agent><path>`，单测锁定） | 通过（`IPCClient.fireRelay` + 「连接」页三项配置；本机不可达自动回退，语义同 macOS） | 不支持 | 不支持 | 不支持 | 不支持 |
| 签名包验签 + 离线吊销 | 通过（`packages.rs`，含回滚拒绝单测） | 通过（`TrustedPackages.swift`；加载 → 吊销拒绝的演练脚本见 `DEPLOYMENT.md` §9.1） | 不支持 | 不支持 | 不支持 | 不支持 |
| 天气结构化消息（模型写 `weather` 请求围栏 → CLI 补全 → `WeatherCard`） | 未验（围栏补全已本机实测；无专用端点/桥命令，ADR-0022；窗口实跑待验收） | 未验（同一份 `shared/ui` 解析与渲染；模拟器实跑待验收） | 不支持 | 不支持 | 不支持 | 不支持 |
| 富卡片（地图 / 股市 / 日程 / 活动 / 登机牌 / 小票 / 心率 / 专注，ADR-0022） | 未验（地图 / 股市由 CLI 补全；窗口实跑待验收） | 未验（同一份 `shared/ui` 解析与渲染；模拟器实跑待验收） | 不支持 | 不支持 | 不支持 | 不支持 |
| 产物预览（宿主原生 WKWebView） | 未验（`apps/desktop/src/preview.rs` 的文件四闸 + URL 闸门有单测；打开窗口与导航拦截待人工验收） | 未验（`PreviewViewController` 与 `previewArtifact` 命令已就位，文件 / URL 校验同构；模拟器实跑待验收） | 不支持 | 不支持 | 不支持 | 不支持 |
| 语音输入（平台原生，ADR-0024） | 不提供（入口已摘：CLI 端点、本壳采样上行与 `asr.rs` 均已删除；按发送键只提示「改造中」，不发请求） | 不提供（同左：`VoiceController` 与桥命令已删） | 不支持 | 不支持 | 不支持 | 不支持 |
| 桌面原生通知 + Dock 徽标 | 未验（代码与构建通过；通知授权 / 横幅 / 点击 / 徽标计数待窗口人工验收） | 已接本地通知 feed（通知授权 / 横幅 / 点击待人工）；APNs 远端推送未接 | 不支持 | 不支持 | 不支持 | 不支持 |
| 菜单栏托盘 + 关窗驻留 + 单实例 | 未验（代码与构建通过；托盘菜单、关窗驻留、Dock 重开、第二个实例激活待人工验收） | 未接（backlog） | 不支持 | 不支持 | 不支持 | 不支持 |
| 宿主 `openExternal` 外链 | 通过（scheme 白名单单测 + 构建；实际打开系统 App 待人工） | 未验（同款 scheme 白名单 + `UIApplication.open`；构建通过，实际打开待人工） | 不支持 | 不支持 | 不支持 | 不支持 |
| 应用更新 | 已取消（改走平台官方渠道，ADR-0028 已下线；Sparkle 接线待清理） | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 |

## 2. 跨端一致性与已知差异

| 项 | 一致性 | 差异记录 |
| --- | --- | --- |
| 业务判定位置 | 一致：全部在 `apps/cli` | 壳零业务逻辑（`ARCHITECTURE.md` 铁律 1） |
| 契约（API v1） | 一致 | 同一 `api/` 真源 |
| 审批交互 | **已知差异** | 两端 = 应用内 Kit 审批弹窗（R3 在窗内采集二次认证，ADR-0035）；桌面菜单「审批…」与通知入口仍走 `panels.rs` 的 NSAlert 流 |
| 顶栏 / 发送键控件 | 一致 | 两端同一套 `shared/components` Kit 组件（`COMPAT.md` C-29 / C-33）；仅窗口拖拽等平台行为分流 |
| 沙箱限额 | **已知差异** | macOS 主 app 768MB vs iOS 384MB（内存预算按桌面/移动分档） |
| 后台执行 | **已知差异** | 移动端不作 7×24 主机（`PRD.md` §2.3），只承担交互 / 通知 / 审批 |
| 断网恢复 | 一致 | CLI 侧 `ReconnectState` + Relay 在途重放（与端无关） |
| 项目（任务作用域 / 共享上下文 / 看板，ADR-0034） | 一致 | 归属判定、上下文注入与看板全在 CLI 侧（`projects` / `project_docs` + `project::context_block`），与端无关；端点 `/v1/project/*` 非原生专用，两端壳都还没接（`API_SPEC.md` §10） |
| 主模块外链 | 一致 | 两端都走宿主 `openExternal`：macOS `external.rs` 的 scheme 白名单 + `NSWorkspace`，iOS 同款白名单 + `UIApplication.open`；模块始终不声明 `openUrl`。 |
| 产物预览 | **已知差异** | 文件模式校验两端同构（绝对路径 / `work_dir` 内 / 普通文件 / `.html`·`.htm` / ≤ 20 MiB）；URL 模式（ADR-0018）同构（`http` + 字面回环地址 + 显式端口 + 同 origin 导航）；呈现形态不同：macOS 独立 `NSWindow`，iOS 模态 `PreviewViewController` |
| 天气消息 | 一致 | 同一份 `shared/ui` 解析 `weather` 围栏并渲染 `WeatherCard`；模型只写请求形状，CLI 在落库前确定性补全（ADR-0022）；天气专用端点/桥命令仍不存在（ADR-0022） |
| 富卡片消息 | 一致 | 同一份 `shared/ui` 解析 `map` / `stock` / `event` / `calendar` / `boarding` / `receipt` / `heart` / `focus` 围栏并渲染对应套件组件；地图 / 股市由 CLI 补全，个人数据卡只认真实来源（ADR-0022）；底图瓦片走 `tile.openstreetmap.org`（局域 grant 已放行） |

## 3. 未实现端的前提

Android / Windows / Linux / Web 无壳目录（`apps/` 下不存在）。GPUI 已移出交付范围（ADR-0038）。
按 `ROADMAP.md` 的排序铁律，先 CLI 后 UI 最后 server；新端接入只需：

1. 用 NSH（[Native Shell](https://nsh.dev/)）对应 target 宿主嵌入同一份首方模块（`shared/ui`）；
2. 复用同一份 grant（`shared/host-capabilities.json`）与同一契约的桥（`ipc.json` 发现或 `relay` 回退）；
3. 高风险界面用该端原生组件重写（不可下发模块承担）。

**在这些端接入前一律标注「不支持」**，不得对外宣传跨端能力（`DEPLOYMENT.md` §10 检查清单）。

## 4. 复现命令

```bash
# macOS 壳
cd apps/desktop && cargo build && cargo test

# macOS 壳的桥流量（日志代理 + 启动壳；--assert 断言首轮十三段、静止期只发探测）
apps/desktop/scripts/observe-bridge.sh --assert 16

# iOS 壳（先同步生成物）
cd apps/mobile && ./scripts/sync.sh && xcodegen generate
xcodebuild -project Pally.xcodeproj -scheme Pally -sdk iphonesimulator \
  -destination 'platform=iOS Simulator,name=iPhone 17' \
  -derivedDataPath build/DD test

# 模块（两端共用）
cd shared/ui && nsh check App.tsx
```