# apps/components —— 组件画廊（Fumadocs 版式）

回答一个问题：**这些外壳组件在真实文档站里长什么样、怎么用？**

版式与交互**逐项对照** Fumadocs 文档站的 `Manual Installation` 页（2026-10-24 快照）：
左栏 268 的侧栏、中间 `rounded-2xl` 的文档面板、右侧 `On this page`，
浅色主题（`--color-fd-*` 的 light 档）。

> 不是「像 Fumadocs」，而是**同一组数值**：颜色/间距/圆角/字号全部来自
> [`src/tokens.ts`](src/tokens.ts)，与截图里的 CSS 变量一一对应。
>
> **侧栏与页面内容已是 Pally 自己的组件清单**（2026-10-25）：按
> Primitive（层 1 原语）/ Base（`nsh/base`）/ Native（宿主注册）三档切换，
> 版式仍对照 Fumadocs 快照。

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
| 侧栏 `src/Sidebar.tsx` | 268（可折叠成 56） | 品牌、组件分类选择器（Primitive / Base / Native）、⌘K 搜索、当前分类的组件清单 |
| 面板 `src/PagePanel.tsx` | 自适应，正文上限 760 | 面包屑顶栏、h1、操作行、导语、代码块、反馈、上下页 |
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
| 分类切换 | `Sidebar.tsx` + `App.tsx` | 选择器换档 → 侧栏整棵换成该分类清单、页面跳到该分类首个组件，面包屑跟着换组名 |
| 切页 | `App.tsx` | 侧栏、上一页/下一页、⌘K 都走同一个 `navigate` |
| ⌘K 搜索 | `overlays.tsx` | `Dialog` 模态层，输入过滤（当前分类的条目），↑↓ 选择、↵ 打开、esc 关闭 |
| 组件分类选择器 | `overlays.tsx` | `Popover` 锚定在触发按钮下方，Primitive / Base / Native 三档（对应三层模型），选中项打勾 |
| 代码 tab | `PagePanel.tsx` | `Tabs`，选中项主色下划线（组件页当前单 tab「用法」） |
| 复制 | `PagePanel.tsx` | `Clipboard.writeText`，1.6s 后标签回到 `Copy Markdown` |
| 反馈 | `PagePanel.tsx` | Good/Bad 互斥选中，再点一次取消 |
| 目录高亮 / 跳转 | `Sections` + `Toc` | 章节 `onLayout` 累加出内容坐标，滚动位置决定高亮，点条目 `scrollTo` |
| 侧栏折叠 | `App.tsx` | 宽 56 的窄条 + 展开按钮；窄窗（< 900）自动收起 |

> 曾接入自研 grab 工具（react-grab 的 nsh 版，v0.22.0–v0.28.0），2026-10-25
> 按人工指示整体移除（组件上实验效果不佳）；历史见 git 与 `docs/ROADMAP.md`。

## 结构

```
App.tsx                   # 三栏装配 + 状态 + 快捷键
src/tokens.ts             # 设计令牌（= Fumadocs 的 light 档变量）
src/lucide.ts             # 50 个图标的几何 + SF Symbol 名
src/Icon.tsx              # 图标（平台分流）+ 品牌标
src/ui.tsx                # 按钮 / 卡片 / kbd / 分隔线 / 徽章
src/nav.ts                # 三档分类的组件清单（Primitive / Base / Native）
src/pages.ts              # 组件文档页（按 id 生成：描述 / 来源导语 / 用法示例）
src/Sidebar.tsx           # 左栏
src/PagePanel.tsx         # 中间面板（含章节与上下页）
src/Toc.tsx               # 右栏目录 + 赞助商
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

## 边界

- 只做展示与交互，不连 `pally` CLI、零业务逻辑；
- 组件页内容按仓库真实组件生成（清单来自 `docs/TECH_STACK.md`、`nsh/base` 导入与
  `shared/components/README.md` 的契约；仓库未用到的只给 import + 指向 nsh.dev，不编 API），
  是静态文档，不是运行时状态。
