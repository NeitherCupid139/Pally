# apps/gallery —— 组件画廊（Fumadocs 版式）

回答一个问题：**这些外壳组件在真实文档站里长什么样、怎么用？**

版式与交互**逐项对照** Fumadocs 文档站的 `Manual Installation` 页（2026-10-24 快照）：
左栏 268 的侧栏 + 中间 `rounded-2xl` 的文档面板（右栏 `On this page` 目录已按
人工指示移除，2026-10-25，正文占满面板宽），浅色主题（`--color-fd-*` 的 light 档）。

> 不是「像 Fumadocs」，而是**同一组数值**：颜色/间距/圆角/字号全部来自
> [`src/tokens.ts`](src/tokens.ts)，与截图里的 CSS 变量一一对应。
>
> **侧栏与页面内容是 Pally 自己的套件清单**（2026-10-25）：单棵合并清单，
> 既有桌面又有移动形态的组件（如 Button）只占一条，页面右上角用「桌面 / 移动」
> tab 切形态；移动专属（LinkButton / BottomSheet…）与桌面专属（Calendar /
> Modal…）的组件各自单条出现在清单里，不出 tab。**侧栏顶部是平台过滤选择器
> （桌面 / 移动 / 共通）**：选哪档清单就只剩该档条目，行尾 badge 与过滤同源
> （`nav.ts` 的 `platformOf`：`m-*` 移动、无 `mobile` 指针的 `kit-*` 桌面、
> 有 `mobile` 指针的双形态共通）。**Native（宿主注册原生组件）分类档同日按
> 人工指示整体移除**；更早的 Primitive（层 1 原语）/ Base（`nsh/base`）两档
> 也是同日移除的——套件页已覆盖其上层复刻。版式仍对照 Fumadocs 快照。

## 命令

```bash
nsh run apps/gallery         # 开发宿主里打开
nsh test apps/gallery        # 无头测试（文字与层级，不做视觉验证）
nsh build apps/gallery       # 产出 bundle
nsh check apps/gallery       # 类型检查
```

## 两栏从哪来

| 区域 | 宽度 | 内容 |
| --- | --- | --- |
| 侧栏 `src/Sidebar.tsx` | 268 | 顶行 ⌘K 搜索（铺满）、平台过滤选择器（桌面 / 移动 / 共通）、过滤后的组件清单（行尾带平台档 badge，`platformOf` 推导） |
| 面板 `src/PagePanel.tsx` | 自适应，正文上限 760 | 面包屑顶栏、h1、操作行、导语、示例 |

正文左右内边距：面板宽 − 760 后居中分摊（至少 24）。

## 图标：苹果用 SF Symbols，其它平台用 lucide

人工指示（2026-10-24）：**苹果平台必须用系统符号**。分流键是**宿主探针**而非
`platform.os`（2026-10-25 修正：开发宿主在 macOS 上也不注册原生组件，按平台
分流会让图标全空白）：

- 宿主注册了 `PallySFSymbol`（探针 `PallyComponentsCapability` 的 ready 负载）：
  `NSImage(systemSymbolName:)` / `UIImage(systemName:)`，颜色走 `contentTintColor` /
  `withTintColor`；
- 其余一切情形（`nsh run` 开发宿主、Web、未注册的宿主）：`<Canvas>` + `Path2D`
  画 lucide 路径——图标永不空白。

图标**不再手抄**：`shared/components/src/icons-data.ts` 是生成物，含 lucide 1.62.0
的**全部 1908 个**字形（`node shared/components/gen-icons.mjs` 重跑），画廊与主 app
（`shared/ui`）共用同一份数据与同一个 `Icons` 组件
（[`shared/components/src/Icons.tsx`](../../shared/components/src/Icons.tsx)）。
lucide 名 → 符号名的白名单在 `shared/components/src/sf-symbols.ts`（只有真实存在的
SF Symbol 才写进去；没映射的继续画 lucide 路径）。宿主实现：
[`apps/desktop/src/chrome.rs`](../desktop/src/chrome.rs) 的 `SFSymbol`、
[`apps/mobile/Pally/PallyGlassComponents.swift`](../mobile/Pally/PallyGlassComponents.swift)。

## 交互

| 交互 | 在哪 | 行为 |
| --- | --- | --- |
| 平台过滤 | `Sidebar.tsx` + `App.tsx` | 选择器换档（桌面 / 移动 / 共通）→ 侧栏清单只留该档条目、页面跳到该档首个组件（字母序首个），面包屑跟着换组名。档位由 `platformOf` 推：`m-*` = 移动、有 `mobile` 指针的双形态 = 共通、显式 `platform` 字段优先（**Icons 就是这一类：桌面与移动同一张页，标共通但不出形态 tab**）、其余 = 桌面 |
| 桌面 / 移动切换 | `PagePanel.tsx` + `App.tsx` | **双形态组件页右上角**的自绘分段 tab（静态双树 + `<If>`）：条目的 `mobile` 指针（nav.ts）指到 m-* 移动页，切形态只换页面内容、侧栏高亮不动；移动 / 桌面专属组件没有这个 tab |
| 切页 | `App.tsx` | 侧栏、⌘K 都走同一个 `navigate` |
| ⌘K 搜索 | `overlays.tsx` | `Dialog` 模态层，输入过滤（当前平台档的条目），↑↓ 选择、↵ 打开、esc 关闭；点背景幕也关闭（Dialog 默认行为） |
| 平台过滤选择器 | `overlays.tsx` + `Sidebar.tsx` | **自绘下拉**：触发钮与条目全是 `Button.onPress`；菜单由 `KitPopover`（层 1 `Overlay`）承载——根 surface 顶层、点面板与触发器以外的区域或 ESC 都收起（再点触发钮仍是开合），选中项打勾；桌面 / 移动 / 共通三档（与行尾 badge 同源） |
| 图标总表 | `src/demos-icons.tsx`（侧栏「Icons」） | 铺开 `shared/components/src/icons-data.ts` 的**全部 1908 个**字形 + 实心品牌标（按名字字母序），点一格 `Clipboard.writeText` 复制图标名，1.6s 高亮后还原；宿主注册了 `PallySFSymbol` 时命中的那批显示系统符号（分流同 `Icons`）。**网格交给 `<List>` 原生虚拟化**（`numColumns` 4、`estimatedItemSize` 38、自己的滚动框 320–560 高）：1908 格只有视口附近的 cell 真的挂载 / 有 `<Canvas>`，格子复用后按 `item()` 现读重绘（2026-11 性能优化） |
| 复制 | `PagePanel.tsx` | `Clipboard.writeText`（标题 / 描述 / 导语），1.6s 后标签从「已复制」回到「复制」 |
| 取色 | `src/kit-colors.tsx` | ColorPicker 弹层里三段是**同一份 HSV 状态**：点色板把该 hex 反解回 `hue/sat/val`，拖色域改 `sat` 与 `val`（横向饱和度 × 纵向明度），拖色带改 `hue`；色域 / 色带走 `PanResponder` 真拖拽（拇指 `pointerEvents "none"`，与 kit-controls 的 Slider 同款），选中态与拇指位置一律传访问器（组件体只跑一次，`picked() === color` 先算成布尔就是挂载快照） |
| 组件示例 | `src/demos.tsx` + `src/kit-*.tsx` | 组件页内嵌**活示例**（真渲染、可交互）。**示例区不套背景卡，直接渲染组件本体**（2026-10-25 人工指示——卡的底色与 `overflow: hidden` 会限制浮层 / 阴影 / 自撑高度组件的展示）。**Kit / Kit Mobile 两档是 Pally 组件套件**：套件是自己的组件（`View / Text / Button + If` 自绘），视觉对照 HeroUI v3 全量文档（react 64 篇 + react-native 40 篇，色值 = 其 light 主题 oklch 精确换算，尺寸按组件 css 桌面档）；命名不挂来源名，出处只写在注释与 README。**全部自绘浮层（下拉 / 菜单 / 气泡 / 日历 / 取色）由 `kit.tsx` 的 `KitPopover`（层 1 `Overlay`）承载**（2026-10-25 定案）：渲染在根 surface 顶层——不被后面的示例块盖住、不随父布局裁切、随触发器滚动移动；点外部（`onPressOutside`，触发器不算外部）、ESC（`onCancel`）、选中条目、再按触发器都收起。旧的「absolute 定位 + zIndex + DemoBlock raised 递减」方案整体废弃（zIndex 只在兄弟节点间比较导致的跨块压盖问题随之消失）；锚定 Overlay **不继承触发器宽度**，面板宽由调用方给定（stretch 的按所在容器传 `panelWidth` 定值） |
| 侧栏折叠 | — | 已按人工指示整体移除（折叠按钮与折叠功能，2026-10-25）；搜索框随之铺满顶行 |

> 曾接入自研 grab 工具（react-grab 的 nsh 版，v0.22.0–v0.28.0），2026-10-25
> 按人工指示整体移除（组件上实验效果不佳）；历史见 git 与 `docs/ROADMAP.md`。

## 结构

```
App.tsx                   # 两栏装配 + 状态 + 快捷键
src/tokens.ts             # 设计令牌（= Fumadocs 的 light 档变量）
# 图标：数据与组件都在 shared/components（icons-data.ts 全量生成物 / icons-used.ts 子集生成物 / icon-base.tsx 画法 / sf-symbols.ts 白名单）
src/ui.tsx                # 按钮 / 卡片 / kbd / 分隔线 / 徽章
src/nav.ts                # 套件合并清单（双形态条目带 mobile 指针；platformOf 推导平台档与过滤）
src/pages.ts              # 组件文档页（按 id 生成：描述 / 来源导语）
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
src/kit-charts.tsx        # 套件：Chart（对照 shadcn/ui 全量复刻 68 款图表：Area / Bar / Line / Pie / Radar / Radial / Tooltip）
src/kit-charts-data.ts   # 套件：图表演示数据集（月度、每日 90 天、浏览器、运动消耗，原样照抄上游）
src/kit-bot.tsx           # 套件：Bot（矢量形象：待机动画 + 十档固定表情）
src/demos.tsx             # 示例注册表（全部套件页挂载）
src/demos-icons.tsx       # Icons 页：全量字形总表（点一格复制图标名）
src/Sidebar.tsx           # 左栏
src/PagePanel.tsx         # 中间面板（面包屑顶栏 + 正文 + 章节锚点）
src/overlays.tsx          # ⌘K 面板、平台过滤选择器
App.test.tsx              # 无头测试
nsh.json                  # app 元数据（id dev.pally.gallery，锁浅色外观；clipboard 供复制按钮，network.hosts 供演示图源）
```

## 可复用导出

套件组件与演示同文件，但**组件本体都具名导出**，`*Demo` 只服务画廊页
（`src/demos.tsx` 注册）。其它模块按文件直接引，例如：

```tsx
import { Switch } from "../../../apps/gallery/src/kit-forms";
import { Avatar, Card } from "../../../apps/gallery/src/kit-display";
```

可复用面（随文件）：

- `kit.tsx`：主题令牌 `T` / `TShadow`、`KitPopover`、`KitTooltip`、`Spinner`；
- `kit-buttons.tsx`：ButtonGroup、CloseButton、ToggleButton(-Group)（+ `GroupSpec` / `ToggleSpec`）；
- `kit-forms.tsx`：Input、SearchField、NumberField、InputGroup、InputOTP、Checkbox、Radio、Select、Switch、FieldLabel、FieldDescription、FieldErrorText（+ `SelectItem` / `SelectSection`）；
- `kit-display.tsx`：Avatar(-Group)、Badge、Card 五件套、Chip、Kbd、Table 七件套（+ 色档与表格类型）；
- `kit-navigation.tsx`：Breadcrumbs、Link、Pagination、Tabs、Disclosure；
- `kit-feedback.tsx`：Alert、ProgressCircle、Skeleton、Track（Meter/ProgressBar 公共条，2026-10-26 复用提炼）（+ `AlertStatus`）；
- `kit-overlays.tsx`：AlertDialog、BottomSheet、Modal（Overlay 原语承载的居中模态卡，2026-10-27 复用提炼）、ToastRegion + `mkToastQueue`（+ 状态与 placement 类型）；
- `kit-datetime.tsx`：Calendar（+ `YMD`）；
- `kit-controls.tsx`：Slider、Autocomplete、ScrollShadow（+ `AutocompleteItem` / `AutocompleteSection`）；
- `kit-charts.tsx`：ChartFrame、CartesianChart、RadarChart、RadialChart、ShadcnPieChart，以及对齐 shadcn/ui 的 68 款具名图表导出（`AreaChart*` / `BarChart*` / `LineChart*` / `PieChart*` / `RadarChart*` / `RadialChart*` / `Tooltip*`），向下兼容通用 `Chart` 原语；
- `kit-charts-data.ts`：MONTHS_ROW、RADAR_ROW、BROWSER_ROW、DAILY_ROW、ACTIVITY_ROW 等基础数据集；
- `kit-bot.tsx`：Bot（矢量画的形象组件，待机动画与十档固定表情，2026-10-28）（+ `BotExpression` / `BOT_EXPRESSIONS`）。

**尚无独立组件**（目前是页面演示里组合出来的形态，要复用先提炼）：ListBox
（绑演示数据）、Menu / Dropdown（= MenuBody + KitPopover 组合）、Meter /
ProgressBar（= Track 组合）、Drawer、Date(Time)Field / Picker、
Color 族、DisclosureGroup、ComboBox。演示脚手架（`DemoBlock` /
`StyledButton` / `BUTTON_*`）不进复用面。

## 图标的原生分流从哪来

画廊不再单列原生组件（Native 分类档 2026-10-25 移除），但图标分流仍读**宿主注册了什么**：

- 常规 `nsh run` 的开发宿主不注册原生组件 → 图标走 lucide 路径。**预期行为**。
- 由 Pally 宿主加载本 app 的 bundle 时，宿主注册探针
  `PallyComponentsCapability` 与 `PallySFSymbol` 等组件（契约见
  [`../../shared/components/README.md`](../../shared/components/README.md)）：
  - macOS：菜单「开发 → 组件画廊…」（⌥⌘G）；
  - iOS：主界面右上角「组件」。

**怎么看真图标分流（macOS）**——`nsh run` 里永远只能看到 lucide，SF Symbol 要走 Pally 宿主：

```bash
cd apps/desktop && cargo build && cargo run
# build.rs 会自动 nsh build apps/gallery 并把 bundle 编进二进制（改了画廊
# TSX 后必须重新 cargo build）；启动后菜单栏：开发 → 组件画廊…（⌥⌘G）
```

不需要先跑 `pally serve`（主窗口空着不影响画廊窗口）；探针 `ready` 后，
全部套件图标会自动切到 SF Symbol。

## 边界

- 只做展示与交互，不连 `pally` CLI、零业务逻辑；
- 组件页内容按套件清单（`src/nav.ts` + `src/kit-*.tsx`）生成，是静态文档，
  不是运行时状态。用法展示走页面内嵌的活示例（`src/demos.tsx`）；
  底部代码块已按人工指示移除（2026-10-25）。
