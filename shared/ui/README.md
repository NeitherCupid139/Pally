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
App.tsx                  # 入口：mount(App)，对应设计稿 apps/design/src/App.tsx
DialogsSettings.tsx      # 设置窗口的入口（P0.15：原生 NSWindow 的内容）
DialogsNewBot.tsx        # 新建 bot 窗口的入口（同上）
src/
  theme.ts               # 设计稿 index.css 的等价物（含 .glass 的内联复刻）
  lib.ts                 # cn / sleep / clock / uid / useIsDesktop
  store.ts               # 本地状态（跨启动持久化归宿主 Adapter）
  data.ts                # 中性静态素材（不含 mock 演示数据，见 COMPAT C-26）
  bridge.tsx             # 宿主桥客户端：snapshot 订阅 + createTask/decideApproval/modelImport*
  dialoghost.tsx         # 主窗侧弹窗宿主桥（P0.15）：开窗命令 / 快照外发 / 补丁接收
  dialui.tsx             # 弹窗窗口侧宿主桥（P0.15）：快照接收 / apply 补丁回写 / close
  nativeui.tsx           # 顶栏按钮的平台分流（BarButton）+ 原生玻璃按钮能力探针
  components/
    Icon.tsx             # 26 个图标：Canvas + Path2D，几何数据照抄设计稿
    Avatar.tsx           # blob/drop/round/group + AppTile
    ui.tsx               # Pill / Card / Btn / Resolved / GlassButton
    Messages.tsx         # 消息卡（审批 / 权限 / 进度 / 报告；GenUI 四卡经此分发）
    GenUI.tsx            # hotels / ride / pr / deploy 四张流程卡（Canvas 地图）
    Chat.tsx             # 会话：头部 / 消息流 / Composer
    Sidebar.tsx          # Bot 列表：搜索 / 置顶网格 / 更多菜单
    Tasks.tsx            # 任务页 + deriveTasks + TabBar
    Home.tsx             # 主页：9 个 widget + 编辑模式
    Settings.tsx         # 设置：移动端 Page / 桌面端原生窗口内容（SettingsDialog）
    Onboarding.tsx       # 四步引导（含第 2 步「一键导入模型」卡）
    NewBotDialog.tsx     # 新建 Bot 表单（桌面端由原生窗口承载，P0.15）
    ComputerScreen.tsx   # Bot 的电脑画面（Wallpaper / Login / Accounts）
```

## 与设计稿的关系

**1:1 移植**自 `apps/design`（React 原型）。逐文件状态与每一处刻意差异见
[`COMPAT.md`](COMPAT.md)——包括所有「需要人工视觉确认」的项（自定义 keyframe、
hover 态、波形动画等）。

**界面已人工视觉过关（2026-10-22）**；C-1–C-24 是已知且接受的视觉差异，
C-25–C-27 是设计稿之外的交付增量（真实任务段、模型导入卡、mock 移除），
C-28 是 NSH 语义差异（响应式写法），C-29/C-32 是平台控件分流（顶栏玻璃按钮、
原生 NSSwitch）。

## 边界（不得违反）

1. 不做业务判定：风险等级 / 该不该执行 / 任务状态由 `pally` CLI 决定。
2. 高危界面（R3 二次认证、密钥）由宿主**原生组件**渲染，不走本模块。
3. 契约类型来自 `apps/cli/src/api/`（`pally contract`），不得手写。
4. 禁止 `react` / `react-dom` / DOM API。
5. **不放 mock 演示数据**：真实状态一律经宿主桥来自 CLI，无数据时显示空状态。
