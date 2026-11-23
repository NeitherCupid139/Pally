# shared/ui —— NSH TSX 模块（展示层）

一套 TSX 跑 iOS / Android / macOS / Windows / Linux / Web（六端，ADR-0038）；打包后由宿主壳
（`apps/desktop` · `apps/mobile`）嵌入。**零业务逻辑**。

NSH 见 <https://nsh.dev/>；仓库锁的版本以根目录 `.nsh-version` 为准（当前 `0.6.0`），
`apps/desktop/Cargo.toml` 的 `nsh-engine` / `nsh-platform-macos` 用精确版本 `=0.6.0`，
`apps/desktop/build.rs` 要求 `nsh --version` 与 `.nsh-version` 严格相等，否则构建失败。

## 命令

```bash
nsh check                     # 类型检查（TypeScript 7，无需 Node）
nsh test tests/ui.test.tsx    # 无头引擎跑界面逻辑（宿主无关）
nsh run                       # 在开发宿主里跑（AppKit / Mac Catalyst / 模拟器 / 浏览器）
nsh build                     # 产出 bundle.nshc（宿主壳构建期取它内嵌）
nsh package --target web      # 打包静态站产物
```

仓库根的 `./nsh` 路由器另有 `nsh check ui` / `nsh build ui` / `nsh run ui`
（`nsh run ui` 跑的是 `DevApp.tsx`，带 UI 预览模拟桥）。

`nsh run ui` 默认按 `--release` 起开发宿主：nsh `0.6.0` 的宿主对单帧有 16 MiB
上限，本 app 的 debug 包（`bundle.nshc` + `bundle.js.map`）已约 16.3 MB，超限时
宿主连上即被掐断、日志反复出现 `connected` / `disconnected`。release 包约 1.7 MB，
热重载与模拟桥不变；要给错误栈找回行号时用 `nsh run ui --debug`（包体回落到
16 MiB 以下后才能连上）。

## 结构

```
App.tsx                  # 生产入口：mount(AppView)，主窗界面与交互接线（不引 mock）
DevApp.tsx               # 开发入口（`nsh run ui`）：额外装 UI 预览用的模拟桥
src/AppView.tsx          # 界面与交互接线本体（App.tsx 与 DevApp.tsx 共用）
src/mock-bridge.tsx      # UI 预览模式的模拟桥（只在 DevApp.tsx 里被引入，不进生产 bundle）
nsh.json                 # app 元数据（id dev.pally.app + capabilities）
tsconfig.json            # extends .nsh/tsconfig.json（生成物）
tests/ui.test.tsx        # 无头测试
src/
  theme.ts               # 设计令牌：字体 / 颜色 / 玻璃材质 / 侧栏背景档 / 状态表（NSH 无 CSS 文件）
  lib.ts                 # cn / sleep / clock / msgTime / uid / isWide / isDesktop / useIsDesktop / px
  store.ts               # 本地持久化（`nsh` 的 `Storage`，异步接口；读到前不回写）
  data.ts                # 中性静态素材（不含 mock 演示数据，见 COMPAT C-26）
  face-assets.ts         # 肖像 id → src/assets/portraits/*.webp 的映射（脸框标定在 shared/components）
  bridge.tsx             # 宿主桥客户端：快照订阅 + createTask / decideApproval / modelImport* /
                         #   taskDetail / cancelTask / live* 信号（tasks / approvals / mails /
                         #   reminders / calendarEvents / resources / deliverables / devServers / fed* / settingsResult）
  weather-directive.ts   # 回答拆分：正文 + ```weather 天气指令（结构见文首注释）
  assets/apps/           # 应用图标与品牌 mark（`import` 进来的本地资源）
  assets/brands/
  assets/portraits/      # 12 张空白脸底图（本地静态资源）
  components/
    Avatar.tsx           # 助理头像（GrokFace 表情脸，可随任务状态切换）+ AppTile
    ui.tsx               # Pill / Card / Btn / Resolved（Kit 适配后的基础件）
    Messages.tsx         # 消息卡（user / system / bot 文字 / approval 审批卡 / weather 天气卡，经此分发）
    GenUI.tsx            # hotels / ride / pr / deploy 四张流程卡（Canvas 地图）
    Chat.tsx             # 会话：头部（助理信息 Popover）/ 消息流（尾部窗口化）/ Composer
    Sidebar.tsx          # 左栏两屏：助理列表（搜索 / 置顶网格 / 更多菜单 / 侧栏背景）+ 负一屏（原主页内容）
    SidebarBgPicker.tsx  # 侧栏背景档位选择器（花瓣 / 薄雾 / 草地 / 黄昏 / 纯色）
    Tasks.tsx            # 任务页（需你 / 进行中 / 已完成）+ 本机任务段 + deriveTasks
    TaskDetailPage.tsx   # 本机任务详情页（状态 / 结果 / 执行记录 / 取消；会话区与任务页里推入）
    BridgeBanner.tsx     # 桥掉线横幅（online / offline / none 三态）
    Home.tsx             # 负一屏内容入口（主页已并入左栏，见 C-123；实现拆在 home/，见下）
    Settings.tsx         # 设置：移动端 Page / 桌面端 Modal（SettingsDialog）
    Onboarding.tsx       # 引导流程入口（实现拆在 onboarding/）
    NewBotDialog.tsx     # 新建 Bot 表单（画廊 Modal 卡）
    CommandPalette.tsx   # ⌘K 命令面板
    FacePicker.tsx       # 空白脸肖像选择网格（新建助理 / 引导共用）
    ComputerScreen.tsx   # Bot 的电脑画面（Wallpaper / Login / Accounts）
    SidePanel.tsx        # 右侧工作面板（工作台 + 底部四入口）
    SidePanelTabs.tsx    # 面板页面：工作台 / 任务 / 记忆 / 应用 / 通讯
    ModelPicker.tsx      # 灵动岛展开态的模型选择（全局默认 / 已导入 Profile）
    Spinner.tsx          # 加载环形（Canvas + `spin` 动画）
    home/                # common / tiles / widgets / edit / board + index
    onboarding/          # tiers / badge-card + step1…step5（左栏与右栏各自的内容块）
```

**Kit 组件套件不在本目录**，在 `shared/components/src/kit/`（合法同向依赖：
`shared/ui` → `shared/components`）；`shared/components/src/` 另有 `Icons.tsx`。

第三方邮箱的真授权 / 读取在 `apps/cli/src/connectors/`（OAuth 2.0 设备码、IMAP / SMTP、TLS），本目录只负责连接对话框与状态展示。

## 与 COMPAT.md 的关系

平台差异入口是 [`COMPAT.md`](COMPAT.md)：§1 是**必须遵守的 NSH 写法约定**，§2 逐条列
「当前实现 / 约束原因 / 用户可见影响」（编号 `C-1`…`C-70`，有删除留空，**不重排、
不复用**），§3 是边界纪律。编号被 `docs/TESTING.md`、`docs/ROADMAP.md`、
`docs/ACCEPTANCE-RUNBOOK.md` 与源码注释引用。

## 视觉验收口径

- 按约定**不做自动视觉验证**：`nsh check` 管类型，`nsh test tests/ui.test.tsx` 只管
  headless 引擎下的可达性与布局契约（6 项，清单见 [`docs/TESTING.md`](../../docs/TESTING.md) §2.2）。
- 视觉由人工逐条对照 [COMPAT.md](COMPAT.md) §2 判定接受与否；界面改动或 NSH 升级后按
  [`docs/ACCEPTANCE-RUNBOOK.md`](../../docs/ACCEPTANCE-RUNBOOK.md) §1 的复验清单重跑
  （macOS 窗口观感、原生面板、顶栏 / 发送键、红绿灯与双击缩放不抖动）。
- 宿主层另有 iOS 自动化：`apps/mobile/PallyUITests/`（13 项 XCUITest，含实时审批与
  实时闭环用例），详见 [`docs/TESTING.md`](../../docs/TESTING.md)。

## 边界（不得违反）

1. 不做业务判定：风险等级 / 该不该执行 / 任务状态由 `pally` CLI 决定。
2. 高危界面（R3 二次认证、密钥）由宿主**原生组件**渲染，不走本模块。
3. 契约类型来自 `apps/cli/src/api/`（`pally contract`），不得手写。
4. 禁止 `react` / `react-dom` / DOM API / `localStorage`。
5. **不放 mock 演示数据**：真实状态一律经宿主桥来自 CLI，无数据时显示空状态。