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
DialogsSettings.tsx      # 设置窗口的入口（P0.15：原生 NSWindow 的内容）
DialogsNewBot.tsx        # 新建 bot 窗口的入口（同上）
src/
  theme.ts               # 设计令牌：字体 / 颜色 / 玻璃材质的内联样式（NSH 无 CSS 文件）
  lib.ts                 # cn / sleep / clock / uid / useIsDesktop
  store.ts               # 本地状态（跨启动持久化归宿主 Adapter）
  data.ts                # 中性静态素材（不含 mock 演示数据，见 COMPAT C-26）
  bridge.tsx             # 宿主桥客户端：snapshot 订阅 + createTask/decideApproval/modelImport*
  dialoghost.tsx         # 主窗侧弹窗宿主桥（P0.15）：开窗命令 / 快照外发 / 补丁接收
  dialui.tsx             # 弹窗窗口侧宿主桥（P0.15）：快照接收 / apply 补丁回写 / close
  nativeui.tsx           # 顶栏按钮的平台分流（BarButton）+ 原生玻璃按钮能力探针
  grab.tsx               # 开发辅助（react-grab 的 nsh 版，实现在 shared/grab）：悬停高亮 + ⌘C 拿「组件名+源码位置」
  components/
    Icon.tsx             # 26 个图标：Canvas + Path2D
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

## 开发辅助：元素抓取（`src/grab.tsx`）

在跑起来的 app 里把某个 UI 的「组件名 + TSX 源文件：行号」复制到剪贴板，贴给
编码 agent——nsh 版 [react-grab](https://github.com/aidenybai/react-grab)
（没有 DOM / React Fiber，机制不同，见 `grab.tsx` 头注释）：

1. 给想抓的组件包一层：`const GrabbableCard = grabbable("Card", Card)`，
   渲染处换用 `GrabbableCard`（props 原样透传；该组件自己的 `ref` /
   `onLayout` 被 grab 接管，组件要把它们落到根视图）。
2. 应用根用 `<GrabOverlay>{app}</GrabOverlay>` **包住整棵树**（`App.tsx`
   已包；hover 监听靠「视图或其子视图」语义，不能当兄弟节点挂）。
3. `nsh run` 等开发宿主里：**悬停**任意已注册块即高亮（蓝色框 + 名字徽标，
   取最深的可抓层）→ **⌘C** 直接复制。没有选取模式、不用点击；文本输入框
   聚焦时 ⌘C 不劫持正常复制。

剪贴板能力要求 `nsh.json` 的 `"capabilities": { "clipboard": true }`
（已开）**且**宿主 grant——desktop 生产壳的 `GRANTED` 故意不含 clipboard，
grab 在那里复制会静默失败：它是开发辅助，不进生产路径。

**生产环境直接不存在**：grab 的全部行为（hover、⌘C、覆盖层、注册表）都门在
`isDevBundle` 上——`__nsh_hot` 全局只在开发 bundle 场景存在（nsh 热更
系统，"development bundles only"），生产 bundle 里 `grabbable` 原样返回
组件本身、`GrabOverlay` 原样交回子树，打包产物里相关函数被 tree-shake 干净。
