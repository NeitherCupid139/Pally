# apps/components —— 组件画廊（Fumadocs 版式）

回答一个问题：**这些外壳组件在真实文档站里长什么样、怎么用？**

版式与交互**逐项对照** Fumadocs 文档站的 `Manual Installation` 页（2026-10-24 快照）：
左栏 268 的侧栏、中间 `rounded-2xl` 的文档面板、右侧 `On this page`，
浅色主题（`--color-fd-*` 的 light 档）。

> 不是「像 Fumadocs」，而是**同一组数值**：颜色/间距/圆角/字号全部来自
> [`src/tokens.ts`](src/tokens.ts)，与截图里的 CSS 变量一一对应。

## 命令

```bash
nsh run apps/components     # 开发宿主里打开
nsh test apps/components    # 无头测试（文字与层级，不做视觉验证）
nsh build apps/components   # 产出 bundle
nsh check apps/components   # 类型检查
```

## 三栏从哪来

| 区域 | 宽度 | 内容 |
| --- | --- | --- |
| 侧栏 `src/Sidebar.tsx` | 268（可折叠成 56） | 品牌、Framework 选择器、⌘K 搜索、四组导航 |
| 面板 `src/PagePanel.tsx` | 自适应，正文上限 760 | 面包屑顶栏、h1、操作行、正文、代码 tab、链接卡片、反馈、上下页 |
| 目录 `src/Toc.tsx` | 240（`--fd-toc-width` 304 含 64 的内缩） | `On this page` + 章节列表、Sponsors |

正文左右内边距按截图那条公式算：
`max(24, (面板宽 − 760 − 目录宽) / 2)`。

## 图标：苹果用 SF Symbols，其它平台用 lucide

人工指示（2026-10-24）：**苹果平台必须用系统符号**。

- macOS / iOS：宿主原生组件 `PallySFSymbol`（`NSImage(systemSymbolName:)` /
  `UIImage(systemName:)`），颜色走 `contentTintColor` / `withTintColor`；
- 其它平台：`<Canvas>` + `Path2D` 画 lucide 路径（`src/lucide.ts`，几何逐条抄自
  lucide 0.469.0）。

两条路的尺寸与颜色由调用方给同一组值，换平台时布局不跳。lucide 名 → 符号名的
映射在 `src/lucide.ts` 的 `SF_SYMBOL`。宿主实现：
[`apps/desktop/src/chrome.rs`](../desktop/src/chrome.rs) 的 `SFSymbol`、
[`apps/mobile/Pally/PallyGlassComponents.swift`](../mobile/Pally/PallyGlassComponents.swift)。

## 交互

| 交互 | 在哪 | 行为 |
| --- | --- | --- |
| 分组 / 子项折叠 | `Sidebar.tsx` | `chevron` 旋转 90°，「Manual Installation」「AsyncAPI」默认展开（同截图） |
| 切页 | `App.tsx` | 侧栏、链接卡片、上一页/下一页、⌘K 都走同一个 `navigate` |
| ⌘K 搜索 | `overlays.tsx` | `Dialog` 模态层，输入过滤，↑↓ 选择、↵ 打开、esc 关闭 |
| Framework 选择器 | `overlays.tsx` | `Popover` 锚定在触发按钮下方，选中项打勾 |
| 包管理器 tab | `PagePanel.tsx` | `Tabs`，选中项主色下划线 + 对应命令 |
| 复制 | `PagePanel.tsx` | `Clipboard.writeText`，1.6s 后标签回到 `Copy Markdown` |
| 反馈 | `PagePanel.tsx` | Good/Bad 互斥选中，再点一次取消 |
| 目录高亮 / 跳转 | `Sections` + `Toc` | 章节 `onLayout` 累加出内容坐标，滚动位置决定高亮，点条目 `scrollTo` |
| 侧栏折叠 | `App.tsx` | 宽 56 的窄条 + 展开按钮；窄窗（< 900）自动收起 |

## 开发辅助：元素抓取（悬停 + ⌘C）

接的是 [`shared/grab/grab.tsx`](../../shared/grab/grab.tsx)（nsh 版 react-grab），
**交互与原版一致：悬停任意可抓块即高亮，⌘C 把「组件名 + 源码位置 + 组件栈」
复制给编码 agent**——没有选取模式、不用点击，点击/滚动/悬停样式一切照常。

```bash
nsh run apps/components      # 必须有热更新（dev 宿主）：grab 门在 `__nsh_hot` 上
```

抓取点（全部画廊组件都已注册；「就地包装」写在各组件文件里，三栏壳在
`src/grab.tsx`）：

| 名字 | 是什么 |
| --- | --- |
| `Sidebar` / `SidebarHeader` / `NavGroup` / `NavRow` | 左栏整列 / 品牌行 / 分组 / 单条目 |
| `FrameworkTrigger` / `SearchTrigger` | Framework 选择器 / 搜索按钮（⌘K） |
| `PagePanel` / `Breadcrumb` / `HeaderActions` | 中间面板 / 面包屑 / Ask AI·GitHub·⋯ 操作组 |
| `CodeTabs` / `Lead` / `Cards` / `Card` | 代码块（含 tab）/ 导语 / 卡片区 / 单张卡片 |
| `Sections` / `Feedback` / `PageNav` | 章节区 / 「How is this guide?」/ 上下页 |
| `UIButton` / `IconButton` | 操作按钮 / 图标方按钮 |
| `Toc` / `TocItem` / `Sponsors` | 右栏目录 / 单条目 / 赞助商块 |

四点要知道：

- **悬停高亮取最深层**：触点上覆盖的注册矩形里面积最小的那个（≈ 最内层组件），
  与 react-grab 取最近组件的语义一致。
- **被包装的组件必须把 `ref` / `onLayout` 落到自己的根视图**（nsh 不像 React
  自动转发），所以每个组件的 props 都带 `GrabProps` 穿透。
- **⌘C 不打扰编辑**：keymap 默认 `when`——文本输入框聚焦时不触发（复制是
  输入框自己的键）；模态（⌘K 面板那种 `Dialog`）是独立 surface，抓不到。
- **grab 只在 dev 里存在**：`__nsh_hot` 只由开发宿主注入。`nsh test` 的 headless
  引擎不注入它，所以 `Grab.test.tsx` 会直接跳过——这是能力门在起作用，不是测试
  缺失。真要跑那条用例：`nsh test . --filter "Grab" --target macos`。

## 结构

```
App.tsx                   # 三栏装配 + 状态 + 快捷键
src/tokens.ts             # 设计令牌（= Fumadocs 的 light 档变量）
src/lucide.ts             # 50 个图标的几何 + SF Symbol 名
src/Icon.tsx              # 图标（平台分流）+ 品牌标
src/ui.tsx                # 按钮 / 卡片 / kbd / 分隔线 / 徽章
src/nav.ts                # 导航树（侧栏 1:1）
src/pages.ts              # 页面内容（默认 Manual Installation）
src/Sidebar.tsx           # 左栏
src/PagePanel.tsx         # 中间面板（含章节与上下页）
src/Toc.tsx               # 右栏目录 + 赞助商
src/overlays.tsx          # ⌘K 面板、Framework 选择器
src/grab.tsx              # 元素抓取的接线（grabbable 包装 + 抓取点清单）
App.test.tsx              # 无头测试
Grab.test.tsx             # 抓取的行为用例（headless 下自动跳过，见上）
nsh.json                  # app 元数据（id dev.pally.components，锁浅色外观）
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

## 边界

- 只做展示与交互，不连 `pally` CLI、零业务逻辑；
- 页面文案是文档站的内容（不是 Pally 的真实状态），仅用于把版式与组件跑在真实语境里。
