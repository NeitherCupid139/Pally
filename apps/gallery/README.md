# apps/gallery —— 组件画廊（Fumadocs 版式）

回答一个问题：**这些组件在真实文档站里长什么样、怎么用？**

版式与交互**逐项对照** Fumadocs 文档站的 `Manual Installation` 页：左栏 268 的侧栏
+ 中间 `rounded-2xl` 的文档面板，浅色主题（`--color-fd-*` 的 light 档）；正文占满面板宽，
不设右栏 `On this page` 目录。

> 不是「像 Fumadocs」，而是**同一组数值**：颜色 / 间距 / 圆角 / 字号全部来自
> [`shared/components/src/kit/tokens.ts`](../../shared/components/src/kit/tokens.ts)，与截图里的
> CSS 变量一一对应。

画廊本身**不是套件**：套件本体在 [`shared/components/src/kit/`](../../shared/components/src/kit/)，
这里只是它的文档与展示壳。示例从新位置导入。

## 命令

在仓库根（`./nsh` 路由器）或本目录里跑：

```bash
nsh run gallery        # = cd apps/gallery && nsh run          开发宿主里打开
nsh check gallery      # = cd apps/gallery && nsh check        类型检查
nsh build gallery      # = cd apps/gallery && nsh build        产出 bundle
nsh test gallery       # = cd apps/gallery && nsh test         无头测试（文字与层级，不做视觉验证）
```

`nsh test` 跑同目录的 `App.test.tsx`（17 项：首屏清单与页面、平台过滤换档与双形态 tab、
⌘K 跳转、点侧栏换页、ActionNode 悬停展开、EmojiReactions 选择器与反应条、
MagneticSelect 改选、ContextMeter 折叠与占比、DynamicIsland 开合与内层按钮、
Carousel 页 Bencho 转盘、InputOTP 页 Bencho 变体的两条路径、StepPlayer 走步与回卷、
WeatherCard 预报日切换、CryptoChart 周期切换、SnapshotToolbar 菜单与 Snap 变形、
BoardingPass 状态切换与值机状态机、JapaneseReceipt 票面数据）。

## 套件分层

侧栏是**一份合并清单**（`src/nav.ts` 的 `CATEGORY_NAV`，101 条 / 15 个分类），摊平后
**不分组、按 label 字母序**：

| 分类 | 条数 |
| --- | --- |
| Buttons | 6 |
| Forms | 20 |
| Controls | 8 |
| Data Display | 7 |
| Layout | 6 |
| Media | 3 |
| Navigation | 10 |
| Feedback | 7 |
| Overlays | 7 |
| Collections | 1 |
| Date and Time | 6 |
| Colors | 6 |
| Icons | 1 |
| Intelligent UI | 8 |
| Typography and Utilities | 5 |

每个条目一个文档页（`src/pages.ts` 按同一批 id 生成一句话描述，正文只有内嵌的活示例）：

- **双形态组件**（桌面与移动同一颗组件）只占一条，页面右上角出「桌面 / 移动」tab；
  条目的 `mobile` 指针指向它的 `m-*` 移动页。这类共 31 条。
- **移动专属**（`m-*`，共 7 条：LinkButton / ControlField / ListGroup / SkeletonGroup /
  BottomSheet / Text / PressableFeedback）与**桌面专属**（其余 58 条）各自单条出现，不出 tab。
- **Icons、ActionNode、ContextMeter、DynamicIsland、EmojiReactions、MagneticSelect、StepPlayer、WeatherCard 与 CryptoChart** 是桌面与移动同一张页（`platform: "common"`），标「共通」但不出形态 tab。

侧栏顶部是**平台过滤选择器**（桌面 / 移动 / 共通）：选哪档，清单就只剩该档条目，行尾
badge 与过滤同源（`platformOf`：`m-*` = 移动、有 `mobile` 指针 = 共通、显式 `platform`
优先、其余 = 桌面）。

## 两栏从哪来

| 区域 | 宽度 | 内容 |
| --- | --- | --- |
| 侧栏 `src/Sidebar.tsx` | 268 | 顶行 ⌘K 搜索（铺满）、平台过滤选择器、过滤后的组件清单（行尾带平台档 badge） |
| 面板 `src/PagePanel.tsx` | 自适应，正文上限 760 | 面包屑顶栏、h1、操作行、导语、示例、链接卡片 |

正文左右内边距：面板宽 − 760 后居中分摊（至少 24，见 `App.tsx` 的 `contentInset`）。

## 图标：苹果宿主用 SF Symbols，其余画 lucide

分流键是**宿主探针**，不是 `platform.os`（开发宿主在 macOS 上也不注册原生组件，按平台
分流会让图标全空白）：

- 宿主注册了 `PallySFSymbol`（探针 `PallyComponentsCapability` 的 ready 负载）：
  `NSImage(systemSymbolName:)` / `UIImage(systemName:)`，颜色走 `contentTintColor` /
  `withTintColor`；
- 其余一切情形（`nsh run` 开发宿主、桌面宿主、未注册的宿主）：`<Canvas>` + `Path2D` 画
  lucide 路径——图标永不空白。

图标**不手抄**：`shared/components/src/icons-data.ts` 是生成物，含 lucide 1.62.0 的
**全部 1908 个**字形（`node shared/components/gen-icons.mjs` 重跑）；画廊与主 app
（`shared/ui`）共用同一份数据族与同一个 `Icons` 组件
（[`shared/components/src/Icons.tsx`](../../shared/components/src/Icons.tsx)）。lucide 名 →
符号名的白名单在 [`shared/components/src/sf-symbols.ts`](../../shared/components/src/sf-symbols.ts)
（只有真实存在的 SF Symbol 才写进去；没映射的继续画 lucide 路径）。

当前注册 `PallySFSymbol` 的是 **iOS 壳**（`apps/mobile/Pally/PallyGlassComponents.swift`，
经 `PallyComponents.register`）；桌面壳（`apps/desktop/src/main.rs`）只注册数据桥
`PallyBridge`，所以 macOS 画廊里所有图标都走 lucide。

## 交互

| 交互 | 在哪 | 行为 |
| --- | --- | --- |
| 平台过滤 | `Sidebar.tsx` + `App.tsx` | 选择器换档（桌面 / 移动 / 共通）→ 侧栏清单只留该档条目、页面跳到该档首个组件（字母序首个），面包屑跟着换组名 |
| 桌面 / 移动切换 | `PagePanel.tsx` + `App.tsx` | **双形态组件页右上角**的自绘分段 tab（静态双树 + `<If>`）：条目的 `mobile` 指针（nav.ts）指到 `m-*` 移动页，切形态只换页面内容、侧栏高亮不动；移动 / 桌面专属组件没有这个 tab |
| 切页 | `App.tsx` | 侧栏、⌘K 都走同一个 `navigate` |
| ⌘K 搜索 | `overlays.tsx` | `Dialog` 模态层，输入过滤（当前平台档的条目），↑↓ 选择、↵ 打开、esc 关闭；点背景幕也关闭（Dialog 默认行为） |
| 平台过滤选择器 | `overlays.tsx` + `Sidebar.tsx` | **自绘下拉**：触发钮与条目全是 `Button.onPress`；菜单由 `KitPopover`（层 1 `Overlay`）承载——根 surface 顶层、点面板与触发器以外的区域或 ESC 都收起（再点触发钮仍是开合），选中项打勾 |
| 图标总表 | `src/demos-icons.tsx`（侧栏「Icons」） | 铺开 `shared/components/src/icons-data.ts` 的全部 1908 个字形 + 实心品牌标（按名字字母序），点一格 `Clipboard.writeText` 复制图标名，1.6s 高亮后还原；宿主注册了 `PallySFSymbol` 时命中的那批显示系统符号（分流同 `Icons`）。网格交给 `<List>` 原生虚拟化（列数按窗口宽 4 / 3 / 2，`estimatedItemSize` 38，自己的滚动框 320–560 高）：只有视口附近的 cell 真的挂载 / 有 `<Canvas>`，格子复用后按 `item()` 现读重绘 |
| 复制 | `PagePanel.tsx` | `Clipboard.writeText`（标题 / 描述 / 导语拼成 markdown），1.6s 后标签从「已复制」回到「复制」 |
| 取色 | `shared/components/src/kit/kit-colors.tsx` | ColorPicker 弹层里三段是**同一份 HSV 状态**：点色板把该 hex 反解回 `hue/sat/val`（`hexToHsv`），拖色域改 `sat` 与 `val`，拖色带改 `hue`；色域 / 色带走 `PanResponder` 真拖拽（拇指 `pointerEvents: "none"`），选中态与拇指位置一律传访问器 |
| 组件示例 | `src/demos.tsx` + `shared/components/src/kit/kit-*.tsx` | 组件页内嵌**活示例**（真渲染、可交互）。**示例区不套背景卡，直接渲染组件本体**（卡的底色与 `overflow: hidden` 会限制浮层 / 阴影 / 自撑高度组件的展示）。**Kit / Kit Mobile 两档是 Pally 组件套件**：视觉对照 HeroUI v3 全量文档（react 64 篇 + react-native 40 篇，色值 = 其 light 主题 oklch 精确换算，尺寸按组件 css 桌面档）；命名不挂来源名，出处只写在注释与 README |
| 浮层 | `shared/components/src/kit/kit.tsx` | **全部自绘浮层（下拉 / 菜单 / 气泡 / 日历 / 取色）由 `KitPopover`（层 1 `Overlay`）承载**：渲染在根 surface 顶层——不被后面的示例块盖住、不随父布局裁切、随触发器滚动移动；点外部（`onPressOutside`，触发器不算外部）、ESC（`onCancel`）、选中条目、再按触发器都收起。锚定 Overlay **不继承触发器宽度**，面板宽由调用方给定 |

## 结构

```
App.tsx                   # 两栏装配 + 状态 + 快捷键（⌘K / ↑↓ / ↵ / esc）
src/ui.tsx                # 按钮 / 卡片 / kbd / 分隔线 / 徽章
src/nav.ts                # 套件合并清单（双形态条目带 mobile 指针；platformOf 推导平台档与过滤）
src/pages.ts              # 组件文档页（按 id 生成：描述）
src/demos.tsx             # 示例注册表（套件页从 shared/components/src/kit/ 导入 *Demo）
src/demos-icons.tsx       # Icons 页：全量字形总表（点一格复制图标名）
src/ActionNode.tsx        # Bencho 的 Action node（MIT）：折进角里的四个操作 + 活示例
src/Carousel.tsx          # Bencho 的 Carousel（MIT）：转盘卡片环 / 拖转与惯性（CarouselDemo 挂在 Carousel 页尾）
src/ContextMeter.tsx      # Bencho 的 Context meter（MIT）：上下文点阵 / 涟漪折叠（含 ContextMeterDemo）
src/DynamicIsland.tsx     # Bencho 的 Dynamic island（MIT）：灵动岛胶囊开合 / 四张活活动（含 DynamicIslandDemo）
src/EmojiReactions.tsx    # Bencho 的 Emoji reactions（MIT）：消息变选择器 + 反应飞行 + 活示例
src/CryptoChartDemo.tsx   # transitions.dev 的 Crypto Candle Chart：种子数据 + 活示例
src/MagneticSelect.tsx    # Bencho 的 Magnetic select（MIT）：选中项把周围圆盘推开（含 MagneticSelectDemo）
src/OneTimeCode.tsx       # Bencho 的 One-time code（MIT）：验证码融成胶囊 / 错码排空（OneTimeCodeDemo 挂在 InputOTP 页尾）
src/StepPlayer.tsx        # Bencho 的 Step player（MIT）：圆点步进长条 / 单步推进与尾波（含 StepPlayerDemo）
src/Sidebar.tsx           # 左栏
src/PagePanel.tsx         # 中间面板（面包屑顶栏 + 正文 + 形态 tab）
src/overlays.tsx          # ⌘K 面板、平台过滤选择器
App.test.tsx              # 无头测试（17 项）
tsconfig.json             # extends .nsh/tsconfig.json（生成物）
nsh.json                  # app 元数据（id dev.pally.gallery，锁浅色外观；clipboard 供复制按钮，network.hosts 供演示图源，openUrl 供演示外链）
```

## 可复用导出

套件组件本体都在 `shared/components/src/kit/`，按文件直接引（文件已在公共组件层）：

```tsx
import { Switch } from "../../../shared/components/src/kit/kit-forms";
import { Avatar, Card } from "../../../shared/components/src/kit/kit-display";
```

可复用面（随文件）：

- `kit.tsx`：主题令牌 `T` / `TShadow` / `BUTTON_VARIANTS` / `BUTTON_SIZES`、`StyledButton`、`Spinner`、`DemoBlock`、`KitPopover`、`KitTooltip`；
- `kit-buttons.tsx`：ButtonGroup、CloseButton、ToggleButton、ToggleButtonGroup（+ `GroupSpec` / `ToggleSpec`）；
- `kit-forms.tsx`：Input、SearchField、NumberField、InputGroup、InputOTP、Checkbox、Radio、Select（+ `selectFlat`）、Switch、FieldLabel、FieldDescription、FieldErrorText（+ `SelectItem` / `SelectSection`）；
- `kit-display.tsx`：Avatar、AvatarGroup、Badge、Card 及五个子件（Header / Title / Description / Content / Footer）、Chip、Kbd、Table 七件套（Root / Header / HeaderCell / Row / ScrollBody / Cell / Footer）；
- `kit-navigation.tsx`：Breadcrumbs、Disclosure、Link、Pagination、Tabs、MenuBody（+ `MenuEntry`）；
- `kit-feedback.tsx`：Alert、ProgressCircle、Skeleton、Track（Meter / ProgressBar 的公共条）；
- `kit-overlays.tsx`：AlertDialog、BottomSheet、Modal、ToastRegion（+ `mkToastQueue`）；
- `kit-datetime.tsx`：Calendar（+ `YMD`）；
- `kit-controls.tsx`：Slider、Autocomplete、ScrollShadow（+ `AutocompleteItem` / `AutocompleteSection`）；
- `kit-colors.tsx`：ColorArea、ColorSlider、ColorSwatch、`hexToHsv` / `hsvToHex`；
- `kit-interactive.tsx`：Carousel、Flashcard、Timer、Celebration；
- `kit-charts.tsx`：ChartFrame、CartesianChart、RadarChart、RadialChart、ShadcnPieChart，以及对齐 shadcn/ui 的 70 款具名图表导出（`AreaChart*` / `BarChart*` / `LineChart*` / `PieChart*` / `RadarChart*` / `RadialChart*` / `Tooltip*`）；
- `kit-crypto.tsx`：CryptoChart（+ `CcCandle` / `CcPeriod`）；
- `kit-snapshot.tsx`：SnapshotToolbar（+ `SN_MOTION` / `SN_EASE` / `SN_STAGE`）；
- `kit-boarding.tsx`：BoardingPass（+ `BP_MOTION` / `BP_EASE` / `BP_STAGE`）；
- `kit-receipt.tsx`：JapaneseReceipt（+ `RcData` / `RcItem` / `RcTax`）；
- `kit-charts-data.ts`：MONTHS_ROW、RADAR_ROW、BROWSER_ROW、DAILY_ROW、ACTIVITY_ROW 等基础数据集；
- `kit-bot.tsx`：Bot（矢量画的形象组件，待机动画与固定表情档）（+ `BOT_EXPRESSIONS`）；
- `kit-map.tsx`：MapView（+ `MapMarkerData`）；
- `kit-lanyard.tsx`：LanyardBadge；
- `tokens.ts`：颜色 / 间距 / 圆角 / 字号 / 布局 / 阴影 / `MONO`。

**演示内组合、没有独立组件**（要复用先提炼）：ListBox、ListGroup、Menu / Dropdown（= `MenuBody` + `KitPopover`）、Meter / ProgressBar（= `Track` 组合）、Drawer、Dialog / Popover / Tooltip 的 demo 包装、DisclosureGroup、ComboBox、Date(Time)Field / Picker、RangeCalendar、ColorField / ColorPicker / ColorSwatchPicker、Accordion、TagGroup、Separator、Surface、Toolbar、Typography、Spinner、SkeletonGroup、ButtonGroup 之外的 CheckboxGroup / RadioGroup / TextField / TextArea / Fieldset / Form / Label / Description / ErrorMessage / ControlField、LinkButton。演示脚手架（`DemoBlock` / `StyledButton` / `BUTTON_*`）随 `kit.tsx` 导出。

## 在 Pally 宿主里打开

画廊可以独立跑，也可以由宿主壳打开（bundle 编进二进制）：

- **macOS**：`cd apps/desktop && cargo build && cargo run`，菜单栏「开发 → 组件画廊…」（⌥⌘G）。
  `build.rs` 会把 `nsh build apps/gallery` 的产物编进二进制——改了画廊 TSX 必须重新 `cargo build`。
- **iOS**：`apps/mobile` 主界面右上角「组件」（`GalleryViewController`，经 `scripts/sync.sh`
  把 `bundle.js` 放进 `nsh-gallery/`）。

宿主里能顺带验到**原生分流**：iOS 注册了 `PallyComponents`（玻璃组件 + `PallySFSymbol`
探针），所以那里的图标走系统符号；桌面壳不注册，图标走 lucide。跑画廊不需要先起 `pally serve`。

## 边界

- 只做展示与交互，不连 `pally` CLI、零业务逻辑；
- 组件页内容按套件清单（`src/nav.ts`）生成，是静态文档，不是运行时状态；用法展示走页面内嵌的活示例（`src/demos.tsx`）。