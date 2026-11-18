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

## 深浅色

侧栏顶行搜索框右侧有日 / 月按钮：按一下在白天（浅色）与晚上（深色）之间切换，
所有组件与画廊外壳一起变。主题真源是 NSH 的 `colorScheme()`，切换走
`setColorScheme`；`tokens.ts` 的 `color` 与套件 `kit.tsx` 的 `T` / `TShadow`
都是读取时求值的 Proxy，所以内联样式会跟着当前档走。

美术化组件保持自己的固定设计，不随主题变色：`WeatherCard` 的天空、
`BoardingPass` 的票面、`StockCard` 的深色行情卡。`JapaneseReceipt` 与其它 Kit 卡片一样跟随 `T.surface` / `T.foreground`。

`SnapshotToolbar` 例外：它跟随深浅色。白天档是浅灰舞台 + 白色工具条 / 菜单 / 提示 +
黑色文字与图标；深色档保留原网页示例的纯黑舞台 + `#151515` chrome + 白色前景。
Snap 按钮在两档里都是 accent 蓝底白字。配色与 `T` 一样是读取时求值的 Proxy，
所以点日 / 月按钮时整块工具条会跟着翻。

## 命令

在仓库根（`./nsh` 路由器）或本目录里跑：

```bash
nsh run gallery        # = cd apps/gallery && nsh run          开发宿主里打开
nsh check gallery      # = cd apps/gallery && nsh check        类型检查
nsh build gallery      # = cd apps/gallery && nsh build        产出 bundle
nsh test gallery       # = cd apps/gallery && nsh test         无头测试（文字与层级，不做视觉验证）
```

`nsh test` 跑同目录的 `App.test.tsx`（22 项：首屏清单与页面、预览尺寸切换与双形态页、
⌘K 跳转、点侧栏换页、ActionNode 悬停展开、MagneticSelect 改选、
ContextMeter 折叠与占比、DynamicIsland 开合与内层按钮、
Carousel 页转盘、InputOTP 页动效变体的接受 / 拒绝两条路径、StepPlayer 走步与回卷、
WeatherCard 预报日切换、StockCard 周期切换、SnapshotToolbar 菜单与截图变形、
BoardingPass 状态切换与值机状态机、JapaneseReceipt 消费账单按日期重算商品 / 合计 / 结语 / 条码、
MailCard 页时间轴 / 同发件人合流 / 未读徽标清零、
侧栏场景分组折叠与字母序切换、Luggage 分段尺寸、CassettePlayer 播放与重绕、
RadioWidget 点刻度换台）。

## 套件分层

侧栏是**一份合并清单**（`src/nav.ts` 的 `CATEGORY_NAV`，108 条 / 15 个分类），摊平后
**不分组、按 label 字母序**：

| 分类 | 条数 |
| --- | --- |
| 按钮 | 6 |
| 表单 | 19 |
| 控件 | 12 |
| 数据展示 | 14 |
| 布局 | 6 |
| 媒体 | 2 |
| 导航 | 10 |
| 反馈 | 7 |
| 浮层 | 7 |
| 集合 | 1 |
| 日期与时间 | 6 |
| 颜色 | 4 |
| 图标 | 1 |
| 交互 | 7 |
| 排版与工具 | 6 |

每个条目一个文档页（`src/pages.ts` 按同一批 id 生成一句话描述，正文只有内嵌的活示例）：

清单**不按平台分档**：桌面专属（`kit-*` 里的单形态组件）、移动专属（`m-*`）与双形态
组件**都在同一份清单里**，没有平台 badge，也没有平台过滤。

- **双形态组件**（桌面与移动同一颗组件，共 31 条）只占一条，条目的 `mobile` 指针指向
  它的 `m-*` 移动页：侧栏切到「移动」时页面换到那张移动页，切回「桌面」换回来。
- 没有 `mobile` 指针的条目（单形态组件、Icons 这类两平台同一张页的）在同一页上
  按窄栏重排。

## 两栏从哪来

| 区域 | 宽度 | 内容 |
| --- | --- | --- |
| 侧栏 `src/Sidebar.tsx` | 268 | 顶行 ⌘K 搜索（铺满）、预览尺寸切换（桌面 / 移动）、整份组件清单 |
| 面板 `src/PagePanel.tsx` | 自适应，正文上限固定 760；移动档只把示例缩到 402 | 面包屑顶栏、h1、操作行、导语、示例、链接卡片 |

正文左右内边距：面板宽 − 桌面正文宽度后居中分摊（至少 24，见 `App.tsx` 的 `contentInset`）。

## 卡片规格

卡片页的「示例」上方多一排档位钮（`src/card-size.tsx`，2026-11-17 人工指示；4×4 已按同批指示去掉）：

| 档位 | 网格 | 说明 |
| --- | --- | --- |
| 小 | 2×2 | 最常见，适合显示单一信息 |
| 中 | 4×2 | 横向长方形，适合显示更多内容 |

应用面：侧栏五个「卡片 · …」分组里的全部条目，加上数据展示里同样是消息卡的富卡（Stock / Event / Calendar / Mail / Parcel / Cart 等）；Mermaid 图表除外——它是按源码画的图，不是内容卡。默认中档。

规格只约束**示例宽度**：格子宽 =（示例栏实测宽 − 3 × 12）/ 4，槽宽 = 列跨 × 格子 + 各自的缝；不画底板 / 描边（示例区本来就不套背景卡），也不约束高度。高度与内部排布由**卡片自己**按 `size` 重排：`TodoCard`、`CountdownCard` 已接（小档收紧字号 / 内边距、只露前几项，中档整宽改横排），其余卡片暂时只跟着变宽，后续逐张接。档位是模块级信号（只在 `CARD_SIZE_SPEC` 一处定义），翻页回来保持上次选的那一档。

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
| 预览尺寸（桌面 / 移动） | `Sidebar.tsx` + `App.tsx` | 侧栏顶部的自绘分段 tab：**只换页面里的活示例**——有 `mobile` 指针的条目换到它的 `m-*` 演示（没有的沿用原演示），并把示例放在 402 手机宽度里；文档标题 / 描述 / 复制 / 正文栏宽、清单、当前页与高亮都不动 |
| 切页 | `App.tsx` | 侧栏、⌘K 都走同一个 `navigate` |
| ⌘K 搜索 | `overlays.tsx` | `Dialog` 模态层，输入过滤（整份清单，不按平台收窄），↑↓ 选择、↵ 打开、esc 关闭；点背景幕也关闭（Dialog 默认行为） |
| 图标总表 | `src/demos-icons.tsx`（侧栏「Icons」） | 铺开 `shared/components/src/icons-data.ts` 的全部 1908 个字形 + 实心品牌标（按名字字母序），点一格 `Clipboard.writeText` 复制图标名，1.6s 高亮后还原；宿主注册了 `PallySFSymbol` 时命中的那批显示系统符号（分流同 `Icons`）。网格交给 `<List>` 原生虚拟化（列数按窗口宽 4 / 3 / 2，`estimatedItemSize` 38，自己的滚动框 320–560 高）：只有视口附近的 cell 真的挂载 / 有 `<Canvas>`，格子复用后按 `item()` 现读重绘 |
| 复制 | `PagePanel.tsx` | `Clipboard.writeText`（标题 / 描述 / 导语拼成 markdown），1.6s 后标签从「已复制」回到「复制」 |
| 取色 | `shared/components/src/kit/kit-colors.tsx` | ColorPicker 弹层里的色板组 / 色域 / 色带与页内的「直接输入色值」是**同一份 HSV 状态**：点色板把该 hex 反解回 `hue/sat/val`（`hexToHsv`），拖色域改 `sat` 与 `val`，拖色带改 `hue`，输入框写字也回解成同一份三元组；色域 / 色带走 `PanResponder` 真拖拽（拇指 `pointerEvents: "none"`），选中态与拇指位置一律传访问器，色板选中环走动画值淡入 + 缩放 |
| 卡片规格（小 / 中） | `src/card-size.tsx` | 卡片页「示例」上方一排档位钮（小 2×2 / 中 4×2，默认中）；口径与已接卡片见上文「卡片规格」节 |
| 组件示例 | `src/demos.tsx` + `shared/components/src/kit/kit-*.tsx` | 组件页内嵌**活示例**（真渲染、可交互）。**示例区不套背景卡，直接渲染组件本体**（卡的底色与 `overflow: hidden` 会限制浮层 / 阴影 / 自撑高度组件的展示）。**Kit / Kit Mobile 两档是 Pally 组件套件**：视觉规格按自己的设计档（色值按 oklch 主题变量精确换算成 sRGB，尺寸按桌面档） |
| 浮层 | `shared/components/src/kit/kit.tsx` | **全部自绘浮层（下拉 / 菜单 / 气泡 / 日历 / 取色）由 `KitPopover`（层 1 `Overlay`）承载**：渲染在根 surface 顶层——不被后面的示例块盖住、不随父布局裁切、随触发器滚动移动；点外部（`onPressOutside`，触发器不算外部）、ESC（`onCancel`）、选中条目、再按触发器都收起。锚定 Overlay **不继承触发器宽度**，面板宽由调用方给定 |

## 结构

```
App.tsx                   # 两栏装配 + 状态 + 快捷键（⌘K / ↑↓ / ↵ / esc）
src/ui.tsx                # 按钮 / 卡片 / kbd / 分隔线 / 徽章
src/nav.ts                # 套件合并清单（双形态条目带 mobile 指针；Preview = 预览尺寸）
src/pages.ts              # 组件文档页（按 id 生成：描述）
src/demos.tsx             # 示例注册表（套件页从 shared/components/src/kit/ 导入 *Demo）
src/demos-icons.tsx       # Icons 页：全量字形总表（点一格复制图标名）
src/ActionNode.tsx        # 折进角里的四个操作 + 活示例
src/Carousel.tsx          # 转盘卡片环 / 拖转与惯性（Carousel 页只上这个转盘变体）
src/ContextMeter.tsx      # 上下文点阵 / 涟漪折叠（含 ContextMeterDemo）
src/DynamicIsland.tsx     # 灵动岛胶囊开合 / 四张活活动（含 DynamicIslandDemo）
src/GrokFaceDemo.tsx      # 页面名「表情」：渲染 shared/components 的 GrokFace（含 GrokFaceDemo）
src/GrokFacePortraits.ts  # 画廊肖像底图映射（id → src/assets/portraits/*.webp）
src/assets/portraits/     # 肖像底图（用户提供）
src/StockCardDemo.tsx   # 种子数据 + 活示例
src/MailCardDemo.tsx    # 收件箱种子数据 + 活示例
src/RecommendationCardDemo.tsx  # 补货候选种子数据 + 活示例
src/MagneticSelect.tsx    # 选中项把周围圆盘推开（含 MagneticSelectDemo）
src/OneTimeCode.tsx       # 验证码融成胶囊 / 错码排空（InputOTP 页只上这个动效版）
src/StepPlayer.tsx        # 圆点步进长条 / 单步推进与尾波（含 StepPlayerDemo）
src/Sidebar.tsx           # 左栏（整份清单 + 预览尺寸切换）
src/Sticker.tsx           # 模切贴纸：选一颗飞到气泡角、撕下（含 StickerDemo）
src/Markdown.tsx          # `TextView markdown` 的元素总表（含 MarkdownDemo；表格按套件 Table 规格覆盖）
src/PagePanel.tsx         # 中间面板（面包屑顶栏 + 固定栏宽正文；移动档只缩示例）
src/card-size.tsx         # 卡片两档规格（2×2 / 4×2）+ 示例卡槽
src/overlays.tsx          # ⌘K 面板
App.test.tsx              # 无头测试（22 项）
tsconfig.json             # extends .nsh/tsconfig.json（生成物）
nsh.json                  # app 元数据（id dev.pally.gallery，锁浅色外观；clipboard 供复制按钮，network.hosts 供演示图源，openUrl 供演示外链）
```

`shared/components/src/kit/grok-face-data.ts` 的眼廓数据取自 [zhulin025/LaoA-GrokBot](https://github.com/zhulin025/LaoA-GrokBot)
（`original-data.js`，MIT，作者：老A玩AI）；署名与许可写在产品「设置 → 关于」，代码文件头不重复。原始 25 套中
按人工指定剔除 03 / 09 / 11 / 12 / 21，留 20 套，颜色 / 形状 / 身体部件 / 配饰 / 状态动作一律不带。
药丸标签保留原站序号（03 / 09 / 11 / 12 / 21 不再出现），不重排。

`src/assets/portraits/` 的 12 张空白脸肖像是用户提供的本地演示素材（未附许可证文件），
`shared/components/src/kit/grok-face-portraits.ts` 里每张按像素肤色量出空白脸的归一化矩形；
表情按该矩形整体缩放落位，换表情不换位置，切肖像只改这一个仿射变换。

眼廓原始数据每套的双眼连线还歪 ±6.5°~16.2° 且正负交替，`shared/components/src/kit/grok-face.tsx`
先绕钉死的双眼中心刚体旋到水平；统一角度由 `PAIR_ROLL_DEG` 设（默认 −6°），个别表情用
`EXPR_ROLL_DEG` 叠加微调。演示里有 −6°~+6° 的角度药丸，按当前表情单独调，切表情时角度与形状
一起插值、不会跳；调好的数值抄回 `EXPR_ROLL_DEG` 即固化。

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
- `kit-colors.tsx`：ColorArea、ColorSlider、ColorSwatch（单个 / 成组选择）、`hexToHsv` / `hsvToHex`；
- `kit-interactive.tsx`：Carousel、Flashcard、Celebration；
- `kit-focus.tsx`：FocusTimeCard / FocusCountdownCard（+ `FO_MOTION` / `FO_EASE` / `FO_STAGE`）；分钟刻度滑杆 + 数字逐位弹入 + 文案交叉模糊换字；倒计时卡共舞台，选完时长按 mm:ss 倒数，刻度随剩余比例熄灭，支持暂停 / 继续 / 重置；
- `kit-heart.tsx`：HeartRateCard（+ `HR_MOTION` / `HR_EASE` / `HR_STAGE`）；Canvas 心电扫掠 + bpm 数字弹入 + 区间下拉菜单；
- `kit-event.tsx`：EventCard（+ `EV_MOTION` / `EV_EASE` / `EV_STAGE` / `width`）；Canvas 地图头 + 日期牌 + 参会者手风琴 / 头像悬停 + 加入 / 拒绝形变；
- `kit-calendar-day.tsx`：CalendarDayCard（+ `CD_MOTION` / `CD_EASE` / `CD_STAGE` / `width`）；周条滑动药丸 + 日程滑入 / 交叉模糊 + 会议块头像悬停；
- `kit-charts.tsx`：ChartFrame、CartesianChart、RadarChart、RadialChart、ShadcnPieChart（画廊每种图只留一款基础形态）；
- `kit-stock.tsx`：StockCard（+ `StockCandle` / `StockPeriod`）；
- `kit-mail.tsx`：MailCard（+ `MailItem` / `MailAttachment` / `width` / `height` / `maxHeight` / `initialOpen` / `onOpenChange` / `onMarkAllRead` / `onMarkRead`）；收件箱列表，窄版行内展开正文与附件，卡内宽度到 620 自动切成列表 + 阅读双栏。时间固定在右上成一条时间轴，同一发件人的连续邮件合流（头像与发件人只画第一封），正文可按 Markdown 排版（`MailItem.markdown`），附件在两种形态里是同一种文件卡；`items` 传访问器（`() => MailItem[]`），父组件换列表后卡片跟着更新；
- `kit-recommendation.tsx`：RecommendationCard（+ `RecommendationOption` / `RecommendationLabels` / `width` / `maxWidth`）；一条推荐 + 列表可换候选的备选抽屉，主动作确认后可进「已采纳」态；候选清空时只出标题与一句话（审批卡即此形态）；
- `kit-ask-card.tsx`：AskCard（+ `AskQuestion` / `AskLabels` / `AskCardProps`）；一次一题，题干随题号上下滑入并让卡片高度跟着变，题号是里程表滚动数字，选项 hover 药丸滑动跟随，单选 480ms 自动前进、多选等「继续」，可填其他答案（⏎ 提交），末题发送后进「答案已发送」态；
- `kit-agent-screen.tsx`：AgentScreen（+ `AgentScreenProps`）；收起是带框画面（给 `src` 铺图，否则一张仿真 macOS 窗口）、悬停出「打开」药丸，展开成全屏查看器（教它一个任务 / 录制计时 / 结束 / 收起），ESC 走 `Overlay` 的 `onCancel`；
- `kit-snapshot.tsx`：SnapshotToolbar（+ `SN_MOTION` / `SN_EASE` / `SN_STAGE`）；配色 `SN` 是随 `colorScheme()` 求值的浅 / 深双档，Snap 文字走整串交叉淡入
- `kit-boarding.tsx`：BoardingPass（+ `BP_MOTION` / `BP_EASE` / `BP_STAGE`）；
- `kit-receipt.tsx`：JapaneseReceipt / SpendReceipt（+ `RcData` / `RcItem` / `RcTax` / `RcLabels` / `RcBillDay` / `width`）；统一 Kit surface 卡壳，按日期切换消费账单，保留等宽数字、点线引导与条码；日文票面可经 `dotFont` 用 DotGothic16 网点字（由本应用 `src/assets/fonts/` 持有），`data` 可传对象或访问器，传访问器时票面随数据源重算；
- `kit-charts-data.ts`：MONTHS_ROW、RADAR_ROW、BROWSER_ROW、DAILY_ROW、ACTIVITY_ROW 等基础数据集；
- `kit-map.tsx`：MapView（+ `MapMarkerData`）；底图取 OpenStreetMap XYZ 瓦片（`tile.openstreetmap.org`，WGS84 经 Web Mercator 投影），钉子与路线用 `lat` / `lon`，右下角常驻 OSM 署名；
- `kit-lanyard.tsx`：LanyardBadge；
- `kit-diagram.tsx`：MermaidDiagram（+ `MermaidDiagramProps`）；```mermaid 围栏卡片（ADR-0036）。桌面宿主注册 `PallyDiagram`（WKWebView + vendored Pele 1.13.0，MIT，同步把 Mermaid 渲染成 SVG）就分流过去，否则代码块兜底；渲染失败经 `onError` 显示原因；
- `kit-gradient.tsx`：GradientBackground（Canvas 复刻 WebGL shader 的三档背景：默认粉彩虹光，`variant="softGlow"` 柔光渐变，`variant="mintOrange"` 薄荷暖橙；`animated` 控制极缓慢漂移）；
- `grok-face.tsx`：GrokFace（+ `GrokFacePortrait`）；12 张空白脸肖像 + 20 套眼廓的 Canvas 头像，`expression` / `portrait` / `size`，外加可选的肖像 / 表情 / 滚转药丸。
- `tokens.ts`：颜色 / 间距 / 圆角 / 字号 / 布局 / 阴影 / `MONO`。

**演示内组合、没有独立组件**（要复用先提炼）：ListBox、ListGroup、Menu / Dropdown（= `MenuBody` + `KitPopover`）、Meter / ProgressBar（= `Track` 组合）、Drawer、Dialog / Popover / Tooltip 的 demo 包装、DisclosureGroup、ComboBox、Date(Time)Field / Picker、RangeCalendar、ColorPicker 的演示组合、Accordion、TagGroup、Separator、Surface、Toolbar、Typography、Spinner、SkeletonGroup、ButtonGroup 之外的 CheckboxGroup / RadioGroup / TextField / TextArea / Fieldset / Form / Label / Description / ErrorMessage、LinkButton。演示脚手架（`DemoBlock` / `StyledButton` / `BUTTON_*`）随 `kit.tsx` 导出。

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