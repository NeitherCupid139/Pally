# MATRIX — 跨端验收矩阵（P1.6）

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-MATRIX |
| 版本 | v0.1.1-draft |
| 状态 | 草案（逐端结论，未通过项明确标注） |
| 日期 | 2026-11-02 |
| 上游依据 | `PRD.md` §3.5、`ROADMAP.md` P1.6；`TECH_STACK.md`（逐端选型） |

> **结论口径**（`ROADMAP.md` §2.2 退出标准）：
> `通过` = 本仓库有代码且有可复现的构建/自动检查证据；
> `待人工` = 代码与构建就位，运行行为需人在真机/窗口确认；
> `已知差异` = 行为按设计不同且已记录；
> `不支持` = 本仓库无该端壳，不承诺。

## 1. 端 × 交付面

| 交付面 | macOS（`apps/desktop`） | iOS（`apps/mobile`） | Android | Windows | Linux | GPUI | Web |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 壳存在 | 通过（Rust + AppKit，`cargo build` + 8 项单测） | 通过（Swift + UIKit，`xcodebuild` 成功；模拟器启动并渲染，11 项 XCUITest） | 不支持 | 不支持 | 不支持 | 不支持 | 不支持 |
| 首方模块随包内置 | 通过（`build.rs` 嵌字节码） | 通过（`scripts/sync.sh`） | — | — | — | — | — |
| 最小 grant（仅 `images.unsplash.com`；clipboard/webview/statusBar 拒） | 通过（`host-capabilities.json`） | 通过（同左） | — | — | — | — | — |
| 原生高风险界面（审批 / 密钥 / 连接） | 通过（`panels.rs` NSAlert） | 通过（`ApprovalsViewController` 等） | — | — | — | — | — |
| 桥：snapshot 轮询 + 命令 | **通过（运行时抓包）**：`apps/desktop/scripts/observe-bridge.sh` 起日志代理 + 启动壳，实测首轮 `sync/events?limit=1` + 八段请求（`task/list?brief=1`、`approval/list`、mail/reminders/calendar、suggest、federation inbox/peers），此后静止状态**只有** 2s 一次的 `sync/latest` 探测；新建任务后代理日志里立刻出现全量刷新（06:47:34）；calendar 超时（500）不影响其余段。另有 `bridge_tests` 2 项断言八段映射 | 通过（同契约，**八段齐全**；审批列表与任务页均实测到 CLI 真实数据）；**P1.3 探测驱动已对齐桌面**：静止时只发 `sync/latest`（代理抓包 4 次连续探测）；首轮并发 8 个请求只换 **1 次**票（单飞合并） | — | — | — | — | — |
| 主动建议卡（采纳/忽略） | 通过（2026-11-02 macOS 窗口人工实跑，与 P0.9 验收同一轮；`nsh check` 过） | **通过（模拟器实跑）**：采纳 → CLI `status=accepted` 并建任务；`merge_digest` 开启时同源建议合并为 1 张卡（detail 前缀「N 条同类未处理」）；忽略与采纳同一判定路径 | — | — | — | — | — |
| 沙箱限额分档（P1.10） | 通过（`limits.rs`：768MB/400k；画廊 512MB/600k） | 通过（384MB/400k；画廊 256MB/600k） | — | — | — | — | — |
| 云端 Relay 回退（P1.1） | 通过（`ipc.rs` `relay` 字段 + ureq HTTPS；URL 前缀 `/c/<agent>` 由 `relay_url` 拼装并单测锁定） | 通过（2026-11-02 接通：`IPCClient.fireRelay` + 「连接」页三项配置，本机不可达自动回退，语义同 macOS） | — | — | — | — | — |
| 签名包验签 + 离线吊销（P1.9） | 通过（`packages.rs`，含回滚拒绝单测） | 通过（`TrustedPackages.swift`；**模拟器演练实测**加载 → 吊销拒绝，脚本见 `DEPLOYMENT.md` §9.1） | — | — | — | — | — |

## 2. 跨端一致性与已知差异

| 项 | 一致性 | 差异记录 |
| --- | --- | --- |
| 业务判定位置 | 一致：全部在 `apps/cli` | 壳零业务逻辑（`ARCHITECTURE.md` 铁律 1） |
| 契约（API v1） | 一致 | 同一 `api/` 真源 |
| 审批交互 | **已知差异** | macOS = `NSAlert` 原生流；iOS = 原生 VC + LocalAuthentication（R3） |
| 顶栏/发送键控件 | **已知差异** | 苹果平台原生玻璃（P0.14/P0.16），其它平台自绘胶囊 |
| 沙箱限额 | **已知差异** | macOS 主 app 768MB vs iOS 384MB（内存预算按桌面/移动分档） |
| 后台执行 | **已知差异** | 移动端不作 7×24 主机（PRD §2.3），只交互/通知/审批 |
| 断网恢复 | 一致 | CLI 侧 `ReconnectState` + Relay 在途重放（与端无关） |

## 3. 未实现端的前提

Android / Windows / Linux / GPUI / Web 无壳目录（`apps/` 下不存在）。
按 `ROADMAP.md` 的排序铁律，先 CLI 后 UI 最后 server；新端接入只需：

1. 用 NSH 对应 target 宿主嵌入同一份首方模块（`shared/ui`）；
2. 复用同一份 grant（`host-capabilities.json`）与同一契约的桥（`ipc.json` 发现或 `relay` 回退）；
3. 高风险界面用该端原生组件重写（不可下发模块承担）。

**在未接入前，这些端一律标注「不支持」**，不得对外宣传跨端能力（`DEPLOYMENT.md` §10 检查清单）。

## 4. 复现命令

```bash
# macOS 壳
cd apps/desktop && cargo build && cargo test

# iOS 壳（先同步生成物）
cd apps/mobile && ./scripts/sync.sh && xcodegen generate
xcodebuild -scheme Pally -configuration Debug \
  -destination 'platform=iOS Simulator,name=iPhone 17e' build

# 模块（两端共用）
cd shared/ui && nsh check
```

## 5. 变更记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| v0.1.0-draft | 2026-11-02 | 初稿：七端逐项结论（macOS/iOS 通过构建与自动检查；五端不支持并给出接入前提）；已知差异表 |
| v0.1.1-draft | 2026-11-02 | 人工验收回填：主动建议卡 macOS「待人工」→ 通过（窗口实跑）；附录「仍未覆盖」段改为已人工验收（macOS 窗口观感 + 发送键视觉，按现行 Kit 判定）。矩阵不再有「待人工」格，P1.6 随之完成 |

## 附：iOS 模拟器实跑记录（2026-11-02）

在 Xcode 27 / iOS 27.0 模拟器（iPhone 17）上实跑，**发现并修复两个真实缺陷**：

| 缺陷 | 现象 | 根因 | 修复 |
| --- | --- | --- | --- |
| `fed peer add` 不校验参数 | 把显示名当 device_id 填（`peer add bob <pub>`）也能登记，但永远匹配不上信封，收信时才报「未知或已撤销的对端」；空/垃圾公钥同样能存 | 命令第一参数是 device_id 却被当名字用；代码只校验了 `--enc-key`，没校验 device_id 与 Ed25519 公钥 | 新增 `validate_device_id`（`dev_` + 32 位小写 hex）与 `validate_public_b64`（32 字节 base64）并在登记时早拒；单测覆盖四种坏形态。实测错误信息直接指出「应为 dev_ + 32 位小写 hex」 |
| 已撤销对端仍显示分享入口 | 撤销对端后，「共享给其他 Bot」仍列出它并给出「共享电影票」按钮——点了必然失败 | `federation/peers` 连 `revoked_at` 一起回（需要保留历史），但 UI 未过滤 | 分享段与计数都改用 `activeFedPeers()`（滤掉 `revoked_at`）；实测撤销假对端后分享成功（`federation_outbox` 3 → 4） |
| 建议卡片吞掉子控件 | 建议卡视觉正常，但「采纳 / 忽略」不在可访问性树里 | 卡片容器带 `role="button"` + `accessibilityLabel`，iOS 上折叠成一个元素（而卡片本身没有 onPress） | 去掉容器的角色与标签（注释说明原因）；实测两个按钮回到树中，滚动后点「采纳」→ CLI 建议转 `accepted` 且**新建任务**「明天 9 点提醒我交周报」 |
| 联邦对端卡片吞掉子控件 | 「共享电影票」按钮不在可访问性树里（容器 `accessibilityLabel` 折叠） | 同建议卡：容器带标签即成为单一可访问元素 | 去掉容器标签；实测按钮可达、点击后 CLI 生成出站信封 |
| 联邦卡片吞掉子控件 | 视觉上正常，但「已读」按钮**不在可访问性树里**（VoiceOver 点不到） | 卡片容器 View 带了 `accessibilityLabel`，在 iOS 上该容器成为单一可访问元素，子元素被折叠 | 去掉容器标签（内容文本本身可读）；实测「已读」按钮回到树中，滚动后可点，且 CLI 侧 `federation_inbox.read_at` 被写入 |
| 快照里的联邦段从未解析 | CLI 已登记对端，任务页「共享给其他 Bot / 来自其他 Bot」仍是 0 | `onSnapshot` 只解析 tasks/approvals/suggestions/mail/reminders/calendar，**漏了 `federation_inbox` 与 `federation_peers`**（宿主照发、UI 从不写入信号） | 补两段解析（含 peers/rules 与 message_id 去重比较）；实测登记对端后计数变 1 |
| 任务详情抽屉在 iOS 打不开 | 点任务行无反应；`detailTarget` 已置位但界面无变化 | 抽屉被 `<View style={{ display: "none" }}>` 包住——iOS 上整棵子树被裁掉，浮层不出现 | 改为按 `open()` 条件挂载（C-28 口径）；实测抽屉打开并显示「任务详情」 |
| iOS 任务详情审计恒为空 | 抽屉里「审计记录」总是「暂无审计事件。」，桌面端正常 | iOS `taskDetail` 只回 `task/show` 的 data，未合并 `audit/list`；桌面桥回的是 `{task, events}` | 两个请求并发后合并；实测显示真实事件（任务创建 / queued→running / running→interrupted） |
| 任务页整页不可达 | 本机任务 / 主动建议 / 联邦收件箱与共享等段**在任何端都进不去** | `tab` 只会被设为 `"home"`，`tab() === "tasks"` 恒假（`TasksPage` 实际上是不可达代码） | Home 页头加「任务」入口（`onTasks`），任务页加「‹ 主页」返回（`onBack`）；实测 iOS 可进出 |
| 任务页分节计数恒为 0 | 页面能进，但「本机任务（pally CLI）」等段的计数一直显示 0，即便 CLI 有 6 个任务 | `Section.count` 是**数值**且组件体只跑一次；页面先于首个快照挂载时它就冻在 0。同类问题：`{liveTasks().length > 0 && …}` 是一次性求值，段永远不出现 | `count` 改为访问器（`() => n`）；条件块改为 `<If when={() => …}>`。实测：CLI 6 个任务 → 段头显示 6 |
| 聊天回填长回答实测 | — | `task/list?brief=1` 的 `result` 只有 160 字；且 iOS 建任务未带 `bot:` 标题，任务与会话不绑定 | **通过（模拟器实跑）**：`serve --offline` + 脚本化 484 字回复 → 发送后聊天气泡出现结尾标记；修复点见 ROADMAP v1.25 |
| 新建 bot 对话框实测 | — | P0.15 已被 C-12 覆盖（弹窗改画廊 Modal），但移动端无侧栏入口 | **通过（iOS）**：首页「新建」→ 对话框渲染「招募新助理 / 名字 / 它要做什么？/ Alex·Nova·Leo 预置 / 确认招募 / 颜色」；**完整路径也已实测**：填名字 → 收键盘 → 确认招募 → 进入该助理会话，且 `Storage` 里 `pally.bots` 出现新条目（持久化成立）。用例 `testNewBotDialogOpens` + `testCreateBotEndToEnd` |
| 画廊（组件）实测 | — | C-12 把弹窗改成画廊 Modal，画廊包为独立 bundle | **通过（iOS）**：原生「组件」入口打开画廊，渲染 `Overlays / AlertDialog / Autocomplete / AvatarGroup` 等示例，可「关闭」返回；新增 `testGalleryOpensWithContent` |
| 摘要合并（P1.5）实测 | — | 需要 `[proactive] merge_digest = true` 与同源多条建议 | **通过**：注入两条 `reminders` 建议后，任务页只出现 1 张卡，`detail` 前缀「（1 条同类未处理）」，计数 1 —— 与 `pally` 侧开关一致 |
| 移动端设置不可达 | 首页、导航栏、侧栏都没有设置入口——外观 / 通知 / 重看引导 / 助手管理全都点不到 | `Sidebar` 在移动端隐藏（`visible={() => desktop() || …}`），导航栏四项里没有设置；`tab() === "settings"` 也从未被设置过 | Home 页头加「设置」入口（`onSettings` → `openDialog("settings")`）；实测弹层打开并渲染「关于 Pally 1.0.0 / 审批与安全 / 连接器 / 助理」等全部面板 |
| 扫描命令可能被丢弃 | Onboarding 的自动扫描（`modelImportScan`）依赖「桥在线」，但 `ref` 由宿主在挂载后回填——两者谁先到不保证；实测有「命令一次都没发出」的时序窗口 | `bridgeCommand` 在 `ref` 为空时静默 no-op，且 effect 只跑一次 | 新增 `bridgeReady` 信号（ref 回调里置位），Onboarding 改为「就绪且在线」才发；实测：Onboarding 走到第 4 步显示「5 份可导入」，选 `codex · custom` → 「导入 codex 的配置」→ 「✓ 已导入并立即生效」，CLI `config.toml` 变为 `model_provider = openai-compatible` / `model_id = workbuddy/deepseek-v4.1-flash`。**P0.13 在 iOS 上完整跑通**（此前误判为「移动端无入口」——入口需按流程登录 → 继续 → 继续到达第 4 步） |
| 掉线横幅冻死 | CLI 明明在跑却常驻「未连接本机 pally」；或 CLI 恢复后横幅不消失 | `bridgeStatus` 用 `computed` 但时钟来源是**非响应式**的 `Date.now()` + 普通变量 `lastSnapshotAt`——首次求值时 `lastSnapshotAt` 还没写入（判定为 offline），之后再无信号变化，状态冻结 | 把 `lastSnapshotAt` 改为 signal；加「现在」心跳（首次快照后才启动，2s 一拍）让基于时间的判定能重算；快照回调改为**先记时刻再置在线**。实测：CLI 运行→无横幅；停 CLI→横幅出现；重启 CLI→横幅自动消失且计数刷新 |
| **宿主桥从未挂载** | 两个壳都不轮询快照、`bridgeCommand` 全部静默失效（聊天发送不建任务、取消/引导/共享都无反应）；界面只剩样例数据 | `shared/ui/App.tsx` 只 `import` 了 `PallyBridgeView`，**没有在树里渲染**（注释还写着「必须挂在根节点」） | 在根 `<View>` 内、引导分支之外补 `<PallyBridgeView />`；实测 iOS 聊天发送 → CLI 出现 `iOS 桥闭环 …`（state=running） |
| macOS 云端回退 404 | 本机 CLI 不可达且配了 Relay 时仍拿不到数据 | `request_relay` 只拼 `{base}{path}`，缺数据面路由前缀 `/c/<device_id>/`（`apps/server/src/index.ts` 的正则） | 抽出 `relay_url()` 拼 `/c/<agent><path>`，单测锁定两种写法；iOS 侧同规则 |
| 审批列表永远读不到数据 | 「审批」面板只显示错误/空，即使 CLI 里确有审批 | `URL.appendingPathComponent` 把查询串里的 `?` 编码成 `%3F`，请求落到 `/v1/approval/list%3Fid=%25` → 404 | 改用 `URL(string:path, relativeTo: base)`；实测面板列出 CLI 的真实 `shell.exec` 审批（`LiveApprovalTests`） |
| 启动即崩溃（SIGTRAP） | 图标点开后立刻回桌面；崩溃报告 faulting frame 为 `UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption` | 壳用「AppDelegate 建 window」的旧生命周期，未声明 `UIApplicationSceneManifest`；iOS 26/27 起强制 UIScene | 新增 `SceneDelegate`（`UIWindowSceneDelegate`）+ `project.yml` 声明 scene manifest；`AppDelegate` 只留进程级回调 |
| 首页标题被导航栏按钮压住 | 「你好！我是 Pally」与顶部「审批/密钥/连接/组件」四个浮动玻璃胶囊重叠 | `NshAppView` 约束到 `view.topAnchor`，内容画到导航栏下方 | 约束改为 `view.safeAreaLayoutGuide`（上下均贴安全区） |

实跑证据：`xcrun simctl` 启动 → 截图确认 Onboarding 与 Home 正常渲染；`devices.last_seen`
在 App 启动后刷新 → 设备凭据换票链路（P0.12）在模拟器上真实走通。

**macOS 壳（无可见窗口时也能验证）**：`apps/desktop/scripts/observe-bridge.sh` 用日志代理
捕捉壳的真实 IPC 流量——首轮打八段、静止时只发 2s 一次的 sync 探测。窗口**观感**仍需人眼，
但「壳是否真的在驱动桥与轮询」已有运行时证据。

**触控交互的人工核验（2026-11-02，逐项做过）**：

| 路径 | 结果 |
| --- | --- |
| 审批面板 → 点行 → 批准 | CLI 审批 `approved`，任务执行并 `succeeded`（产物 `ios-approve`）——P0.11 与 P0.9 的审批方向 |
| 密钥面板 → 输入 → 保存 | 状态「已配置（11 字符，进程内存）」；空值保存被拒（「Key 为空。」）。无 GUI 会话时 Keychain 不可用，故用 `PALLY_SECRET_BACKEND=memory` 验证通道本身 |
| 聊天发送 | 桥建任务（`iOS 桥闭环 <ts>`，CLI 侧可见） |
| 任务详情 → 取消任务 → 确认 | `queued → cancelled` |
| 建议卡 → 采纳 | CLI `status=accepted` 并新建任务 |
| 联邦 → 共享电影票 / 已读 | `federation_outbox` 入队；`federation_inbox.read_at` 写入 |

**macOS 窗口观感与 composer 发送键视觉已于 2026-11-02 人工验收通过**（按
[`ACCEPTANCE-RUNBOOK.md`](ACCEPTANCE-RUNBOOK.md) §1–§2 执行；顶栏 / 发送键按**现行 Kit 视觉**判定——
P0.14 / P0.16 的原生玻璃已被 `COMPAT.md` C-29 / C-33 覆盖）。至此本矩阵不再有「待人工」格。

**已自动化**（`apps/mobile/PallyUITests`，9 项 XCUITest，其中 2 项需运行中的 `pally serve`、缺失时跳过）：
1. 启动后渲染出可读文本（**回归护栏**：回退 UIScene 生命周期时该项实测失败，恢复后通过）；
2. 四个原生入口「审批 / 密钥 / 连接 / 组件」可达、可打开、可关闭；
3. **审批面板渲染出标题与内容**（空态或列表，非空白页）；
4. **密钥面板渲染出标题与「Key 只进 OS Keychain」说明**（P0.11 的原生边界）；
5. 首屏截图作为附件存档（人工复核不必重搭环境）；
6. **实时审批**（`LiveApprovalTests`）：面板列出 CLI 的真实条目或「没有待审批。」空态，出现错误文本即失败；
7. **实时闭环**（`LiveChatTests`）：聊天输入 → 发送 → 桥建任务（CLI 侧实测出现对应任务）；
8. **任务页可达**（`testTasksPageOpensAndReturns`）：首页「任务」入口 → 任务页 → 「‹ 主页」返回；
9. **任务详情**（`LiveTaskDetailTests`）：点任务行 → 抽屉打开并列出 CLI 的真实审计事件。
CI 的 `ios-ui` job 在 macOS runner 上跑同一套。
