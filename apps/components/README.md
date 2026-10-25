# apps/components —— 组件画廊（Fumadocs 版式）

回答一个问题：**这些外壳组件在真实文档站里长什么样、怎么用？**

版式与交互**逐项对照** Fumadocs 文档站的 `Manual Installation` 页（2026-10-24 快照）：
左栏 268 的侧栏 + 中间 `rounded-2xl` 的文档面板（右栏 `On this page` 目录已按
人工指示移除，2026-10-25，正文占满面板宽），浅色主题（`--color-fd-*` 的 light 档）。

> 不是「像 Fumadocs」，而是**同一组数值**：颜色/间距/圆角/字号全部来自
> [`src/tokens.ts`](src/tokens.ts)，与截图里的 CSS 变量一一对应。
>
> **侧栏与页面内容已是 Pally 自己的组件清单**（2026-10-25）：按
> Native（宿主注册）/ Kit（组件套件）两档切换。**Kit 档按组件合并**：既有
> 桌面又有移动形态的组件（如 Button）只占一条，页面右上角用「桌面 / 移动」
> tab 切形态；移动专属（LinkButton / BottomSheet…）与桌面专属（Calendar /
> Modal…）的组件各自单条出现在清单里，不出 tab。版式仍对照 Fumadocs 快照。
> 曾有的 Primitive（层 1 原语）/ Base（`nsh/base`）两档同日按人工指示从画廊
> 移除——套件页已覆盖其上层的复刻与用法展示。

## 命令

```bash
nsh run apps/components     # 开发宿主里打开
nsh test apps/components    # 无头测试（文字与层级，不做视觉验证）
nsh build apps/components   # 产出 bundle
nsh check apps/components   # 类型检查
```

## 两栏从哪来

| 区域 | 宽度 | 内容 |
| --- | --- | --- |
| 侧栏 `src/Sidebar.tsx` | 268（可折叠成 56） | 组件分类选择器（Native / Kit）、⌘K 搜索、当前形态的组件清单 |
| 面板 `src/PagePanel.tsx` | 自适应，正文上限 760 | 面包屑顶栏、h1、操作行、导语、示例、代码块 |

正文左右内边距：面板宽 − 760 后居中分摊（至少 24）。

## 图标：苹果用 SF Symbols，其它平台用 lucide

人工指示（2026-10-24）：**苹果平台必须用系统符号**。分流键是**宿主探针**而非
`platform.os`（2026-10-25 修正：开发宿主在 macOS 上也不注册原生组件，按平台
分流会让图标全空白）：

- 宿主注册了 `PallySFSymbol`（探针 `PallyComponentsCapability` 的 ready 负载）：
  `NSImage(systemSymbolName:)` / `UIImage(systemName:)`，颜色走 `contentTintColor` /
  `withTintColor`；
- 其余一切情形（`nsh run` 开发宿主、Web、未注册的宿主）：`<Canvas>` + `Path2D`
  画 lucide 路径（`src/lucide.ts`，几何逐条抄自 lucide 0.469.0）——图标永不空白。

两条路的尺寸与颜色由调用方给同一组值，换平台时布局不跳。lucide 名 → 符号名的
映射在 `src/lucide.ts` 的 `SF_SYMBOL`。宿主实现：
[`apps/desktop/src/chrome.rs`](../desktop/src/chrome.rs) 的 `SFSymbol`、
[`apps/mobile/Pally/PallyGlassComponents.swift`](../mobile/Pally/PallyGlassComponents.swift)。

## 交互

| 交互 | 在哪 | 行为 |
| --- | --- | --- |
| 分类切换 | `Sidebar.tsx` + `App.tsx` | 选择器换档 → 侧栏整棵换成该档清单、页面跳到该档首个组件，面包屑跟着换组名 |
| 桌面 / 移动切换 | `PagePanel.tsx` + `App.tsx` | **双形态组件页右上角**的自绘分段 tab（静态双树 + `<If>`）：条目的 `mobile` 指针（nav.ts）指到 m-* 移动页，切形态只换页面内容、侧栏高亮不动；移动 / 桌面专属组件没有这个 tab |
| 切页 | `App.tsx` | 侧栏、⌘K 都走同一个 `navigate` |
| ⌘K 搜索 | `overlays.tsx` | `Dialog` 模态层，输入过滤（当前分类的条目），↑↓ 选择、↵ 打开、esc 关闭 |
| 组件分类选择器 | `overlays.tsx` + `Sidebar.tsx` | **自绘下拉**：触发钮与条目全是 `Button.onPress`；面板由 `Sidebar` 挂在**根部 DOM 末尾 + zIndex 1000**（嵌在触发钮容器里会被后面的导航 Scroll 盖住，zIndex 只在兄弟节点间比较）；选中即收起、再点触发钮开合；Native / Kit 两档（双形态组件在 Kit 档内用页面右上角 tab 切，不在这里分档），选中项打勾 |
| 代码 tab | `PagePanel.tsx` | `Tabs`，选中项主色下划线（组件页当前单 tab「用法」） |
| 复制 | `PagePanel.tsx` | `Clipboard.writeText`，1.6s 后标签从「已复制」回到「复制」 |
| 组件示例 | `src/demos.tsx` + `src/kit-*.tsx` | 组件页内嵌**活示例**（真渲染、可交互）。**Kit / Kit Mobile 两档是 Pally 组件套件**：套件是自己的组件（`View / Text / Button + If` 自绘），视觉对照 HeroUI v3 全量文档（react 64 篇 + react-native 40 篇，色值 = 其 light 主题 oklch 精确换算，尺寸按组件 css 桌面档）；命名不挂来源名，出处只写在注释与 README |
| 侧栏折叠 | `App.tsx` | 宽 56 的窄条 + 展开按钮；窄窗（< 900）自动收起 |

> 曾接入自研 grab 工具（react-grab 的 nsh 版，v0.22.0–v0.28.0），2026-10-25
> 按人工指示整体移除（组件上实验效果不佳）；历史见 git 与 `docs/ROADMAP.md`。

## 结构

```
App.tsx                   # 两栏装配 + 状态 + 快捷键
src/tokens.ts             # 设计令牌（= Fumadocs 的 light 档变量）
src/lucide.ts             # 114 个图标的几何 + SF Symbol 名
src/Icon.tsx              # 图标（平台分流：宿主探针→SF Symbol，否则 lucide 路径）
src/ui.tsx                # 按钮 / 卡片 / kbd / 分隔线 / 徽章
src/nav.ts                # 两棵树的组件清单（Native / Kit 合并清单；双形态条目带 mobile 指针）
src/pages.ts              # 组件文档页（按 id 生成：描述 / 来源导语 / 用法示例）
src/kit.tsx               # 组件套件底座：主题令牌（视觉对照 HeroUI v3 换算）+ StyledButton / DemoBlock / Spinner
src/kit-buttons.tsx       # 套件：ButtonGroup / CloseButton / ToggleButton(-Group)
src/kit-forms.tsx         # 套件：Input / TextField / TextArea / SearchField / NumberField / InputGroup / OTP / Checkbox / Radio / Select / Switch / 表单子件
src/kit-display.tsx       # 套件：Badge / Chip / Avatar(-Group) / Card / Table / ListBox / Toolbar / Kbd / Typography…
src/kit-feedback.tsx      # 套件：Alert / Meter / ProgressBar / ProgressCircle / Skeleton / Spinner
src/kit-navigation.tsx    # 套件：Breadcrumbs / Link / Pagination / Tabs / Menu / Dropdown / Disclosure
src/kit-overlays.tsx      # 套件：Modal / Drawer / AlertDialog / Dialog / Popover / Tooltip / Toast / BottomSheet
src/kit-datetime.tsx      # 套件：Calendar / RangeCalendar / Date(Time) Field / Picker
src/kit-colors.tsx        # 套件：ColorArea / Field / Slider / Swatch(-Picker) / Picker
src/kit-controls.tsx      # 套件：Slider / Autocomplete / ComboBox / ScrollShadow / PressableFeedback
src/demos.tsx             # 示例注册表（原生组件的活示例 + 全部套件页挂载）
src/Sidebar.tsx           # 左栏
src/PagePanel.tsx         # 中间面板（面包屑顶栏 + 正文 + 章节锚点）
src/Toc.tsx               # 右栏目录
src/overlays.tsx          # ⌘K 面板、组件分类选择器
App.test.tsx              # 无头测试
nsh.json                  # app 元数据（id dev.pally.components，锁浅色外观；clipboard 供复制按钮）
```

## 原生组件从哪来

画廊自己不实现原生组件，它读的是**宿主注册了什么**：

- 常规 `nsh run` 的开发宿主不注册原生组件 → 图标走 lucide 路径。**预期行为**。
- 由 Pally 宿主加载本 app 的 bundle 时，宿主注册
  `PallyGlassSurface` / `PallyGlassButton` / `PallyGlassSegmented` /
  `PallySearchField` / `PallySidebar` / `PallySFSymbol` 与探针
  `PallyComponentsCapability`：
  - macOS：菜单「开发 → 组件画廊…」（⌥⌘G）；
  - iOS：主界面右上角「组件」。

层 3 组件的契约见 [`../../shared/components/README.md`](../../shared/components/README.md)。

**怎么看真原生（macOS）**——`nsh run` 里永远只能看到 TSX 近似，真原生要走 Pally 宿主：

```bash
cd apps/desktop && cargo build && cargo run
# build.rs 会自动 nsh build apps/components 并把 bundle 编进二进制（改了画廊
# TSX 后必须重新 cargo build）；启动后菜单栏：开发 → 组件画廊…（⌥⌘G）
```

不需要先跑 `pally serve`（主窗口空着不影响画廊窗口）；探针 `ready` 后，
Native 分档的示例与全部图标会自动切到原生（SF Symbol / 液态玻璃）。

## 边界

- 只做展示与交互，不连 `pally` CLI、零业务逻辑；
- 组件页内容按仓库真实组件生成（清单来自 `shared/components/README.md` 的注册契约
  与套件清单 `src/kit-*.tsx`；仓库未用到的只给 import + 指向 nsh.dev，不编 API），
  是静态文档，不是运行时状态。
