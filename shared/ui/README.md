# shared/ui —— NSH TSX 模块（展示层）

一套 TSX 跑 iOS / Android / macOS / Windows / Linux / GPUI / Web；由宿主壳
（`apps/desktop` · `apps/mobile` · `apps/web`）嵌入。**零业务逻辑**。

## 命令

```bash
nsh check                # 类型检查（TypeScript 7，无需 Node）
nsh trace                # 无头运行，打印挂载指令与耗时（不进真机）
nsh run                  # 在开发宿主里跑（Mac Catalyst / AppKit / 模拟器 / 浏览器）
nsh package --target web # 产物
```

## 结构

```
App.tsx                  # 入口：mount(App)，主窗界面与交互接线
src/
  theme.ts               # 设计令牌：字体 / 颜色 / 玻璃材质的内联样式（NSH 无 CSS 文件）
  lib.ts                 # cn / sleep / clock / uid / useIsDesktop
  store.ts               # 本地持久化（`nsh` 0.3 `Storage`，异步接口；启动后异步回填）
  data.ts                # 中性静态素材（不含 mock 演示数据，见 COMPAT C-26）
  bridge.tsx             # 宿主桥客户端：snapshot 订阅 + createTask/decideApproval/modelImport*
  ui-program.ts          # 回答拆分：正文 + ```ui 程序块（校验走 ui-program-lang.ts）
  ui-program-lang.ts     # OpenUI Lang 解析器（自画廊迁入，智能 UI 卡的语言真源）
  components/
    Spinner.tsx          # 加载环形（Canvas + `spin` 动画；图标本体在 shared/components/src/Icons.tsx）
    Avatar.tsx           # blob/drop/round/group + AppTile
    ui.tsx               # Pill / Card / Btn / Resolved
    Messages.tsx         # 消息卡（审批 / 权限 / 进度 / 报告；GenUI 四卡与智能 UI 卡经此分发）
    GenUI.tsx            # hotels / ride / pr / deploy 四张流程卡（Canvas 地图）
    Chat.tsx             # 会话：头部 / 消息流（尾部窗口化）/ Composer
    Sidebar.tsx          # Bot 列表：搜索 / 置顶网格 / 更多菜单
    SidebarBgPicker.tsx  # 侧栏背景档位选择器（花瓣 / 薄雾 / 草地 / 黄昏 / 纯色）
    Tasks.tsx            # 任务页 + deriveTasks + TabBar
    Home.tsx             # 主页：widget 看板 + 编辑模式
    Settings.tsx         # 设置：移动端 Page / 桌面端 Modal（SettingsDialog）
    Onboarding.tsx       # 引导流程（含「一键导入模型」卡）
    NewBotDialog.tsx     # 新建 Bot 表单（画廊 Modal 卡）
    CommandPalette.tsx   # ⌘K 命令面板
    CustomColorPicker.tsx# 外观取色（Kit 取色组件）
    ComputerScreen.tsx   # Bot 的电脑画面（Wallpaper / Login / Accounts）
    Timeline.tsx         # 时间线停靠面板（日程 / 自动化 / 月历）
```

**组件画廊的 Kit 套件不在本目录**，在 `shared/components/src/kit/`（合法同向依赖：
`shared/ui` → `shared/components`）；`shared/components/src/` 另有 `Icons.tsx`、
`PrismaticBackground.tsx` 与智能 UI 卡 `intelligent-ui.tsx`。

## 与 COMPAT.md 的关系

逐条差异、每条「为什么不换成另一种做法」以及**必须遵守的 NSH 写法约定**
见 [`COMPAT.md`](COMPAT.md)。编号 `C-1`…`C-33` 是稳定锚点，被
`docs/TESTING.md`、`docs/ROADMAP.md` 与源码注释引用，不要重排或复用。

**界面已人工视觉过关（2026-10-22）**；C-1–C-24 是接受的视觉差异，
C-25–C-27 是交付增量（真实任务段、模型导入卡、mock 移除），
C-28 是 NSH 语义约束（响应式写法），C-29/C-32 是平台控件分流（顶栏玻璃按钮、
原生 NSSwitch）。

## 边界（不得违反）

1. 不做业务判定：风险等级 / 该不该执行 / 任务状态由 `pally` CLI 决定。
2. 高危界面（R3 二次认证、密钥）由宿主**原生组件**渲染，不走本模块。
3. 契约类型来自 `apps/cli/src/api/`（`pally contract`），不得手写。
4. 禁止 `react` / `react-dom` / DOM API。
5. **不放 mock 演示数据**：真实状态一律经宿主桥来自 CLI，无数据时显示空状态。

> 曾有自研 grab 开发辅助（react-grab 的 nsh 版，v0.22.0–v0.28.0），2026-10-25
> 按人工指示整体移除（组件上实验效果不佳）；历史见 git 与 `docs/ROADMAP.md`。
