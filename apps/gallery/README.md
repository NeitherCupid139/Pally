# apps/gallery —— 开发副本

> 本目录是 [`apps/gallery`](../gallery/README.md) 与 `shared/ui` 的 **NSGo 开发副本**（ADR-0049）。
> 真源仍在 NSGo 路径；这里只做界面验证，不连 CLI、不进生产包。
> 迁移范围：六页画廊 + 主应用预览入口。原 README 的 NSGo 细节保留在下文供对照。


回答四个问题：**有哪些组件？长什么样、交互手感如何？属性改一改是什么效果？整体架构长什么样？**

自绘标题栏挂着三个**无关闭钮**的标签页，点击切换：

- **组件** —— Figma 式工作台：左栏是一棵**可折叠的完整组件树**（分类组 → 组件两级，
  无「页面」下拉；搜索对全部分类生效——点任何组件一步进它的单组件页，
  画布分组自动跟过去；**悬浮组件行**从行右侧弹**变体浮层**快选形态）、中间无限画布、
  右检查器（收敛口径：组件名 / 主题颜色 / 背景 / 布局 / 复制）；帧内是**活组件**。
- **页面** —— 真实项目页面的活预览：与组件 / 架构标签**同款三栏壳**（左栏页面
  清单 + 中间活预览 + 右栏页面名）。挂的是 `shared/ui` 的**真组件**（手搭的
  假版式已按人工指示删除、不再回去）。资源经 **asset-registry 接缝**注入：
  nsh 打包器只随包 app 目录内的二进制资源（软链也被拒），画廊用生成脚本把
  shared/ui 的头像 / 角标 / 品牌标转成 **data: URL** 注册（引擎实测支持）——
  见 `shared/ui/src/asset-registry.ts` 头注与 `scripts/gen-ui-assets.mjs`。
  六页（引导 / 设置 / 会话 / 任务 / 新建助理 / 工作面板）全部挂真组件；卡片一览属于「组件」标签；
  会话 / 任务 / 新建助理 / 工作面板所需的 App 层状态由 [`src/page-state.ts`](src/page-state.ts)
  在画廊侧自备，不反写 `shared/ui`。
- **架构** —— 一张覆盖全部功能的 **Mermaid 流程图**（宿主壳 / 业务 UI / 套件 /
  Agent 运行时各环节），与另两标签同款三栏壳：左栏子系统清单、中间图、
  右栏点选子系统看「负责什么 / 不负责什么 / 关键文件」。

标题栏本身走 NSGo 的隐藏档：App 挂载时 `currentWindow().set({ titleBar: { style: "hidden", height: 40 } })`
（`nsh.json` 需要 `windows` 能力），系统窗控钮由引擎画进自绘栏，栏背景
`desktop={{ windowDrag: true }}` 拖动窗口、栏内按钮照常可点；隐藏不生效时
（dev host 不支持 / 能力未授予）退化为普通页头条，标签照常工作。

> 画廊本身**不是套件**：套件本体在 [`shared/components/src/kit/`](../../shared/components/src/kit/)，
> 这里是它的展示与试验壳。视觉令牌一律来自
> [`shared/components/src/kit/tokens.ts`](../../shared/components/src/kit/tokens.ts)。

## 组件标签：面板 / 画布 / 底部工具条

顶部**没有工具栏**——工具与缩放在画布底部的浮动胶囊（`src/CanvasToolbar.tsx`），
卡片三端档在**右栏顶部**（2026-11-18 人工指示从工具条挪去右栏）；页面切换走左栏的
页面列表（下拉与搜索按钮已按人工指示移除）。

| 区域 | 宽度 | 内容 |
| --- | --- | --- |
| 标题栏 `src/TitleBar.tsx` | 40 | 三标签（组件 / 页面 / 架构，无关闭钮、居中）+ 右端**搜索钮**（打开搜索面板，⌘K 同效）+ `windowDrag` 拖窗区 |
| 左栏 `src/LayersPanel.tsx` | 240 | 一棵可折叠的完整组件树（无「页面」下拉）：分类组头（可折叠，当前画布分组默认展开、高亮）→ **组件行，到这一级为止**；**搜索对全部分类生效**（搜索结果强制展开 + 「全库匹配 N 项」）；点组件 = 一步进单组件页；**悬浮组件行**弹变体浮层（无可派生形态的行不弹） |
| 变体浮层 `src/VariantFlyout.tsx` | 浮动 | 悬浮组件行时从行右侧弹出（盖在画布上）：按 playground 控件分组列出全部形态，当前档带 ✓；点一条 = 设成那档 + 进单组件页定位。信号与收起计时在 `App`（指针跨面板→浮层走 90ms 延迟防闪没） |
| 画布 `src/Canvas.tsx` | 自适应 | 点阵背景 + 无限平移/缩放的 surface；组件帧 = 标签（名 + mono id）+ 活示例 + 选中蓝框；底部浮着工具条 |
| 底部工具条 `src/CanvasToolbar.tsx` | 浮动胶囊 | **选中 / 抓手**两档工具（kit `ToggleButton` 连体组）、缩放 −/百分比/+/适配（kit `StyledButton`）；聚焦组件时左端给「返回画布」（kit `StyledButton`） |
| 右栏 `src/Inspector.tsx` | 280 | 顶部常驻**卡片三端档**（kit `Tabs`：移动端 / 平板 / 电脑，只有卡片页显示）；无选中：页面信息；单选只给**组件名** + 四分区全用**现成套件组件**——**主题颜色**（kit `Tabs` 浅色·深色）/ **背景**（帧实例底色，kit `ColorSwatch` 五色板：白 / 浅灰 / 深 / 强调蓝 / 紫，+ kit `StyledButton` 恢复默认）/ **布局**（帧行内水平对齐，kit `ToggleButton` 连体组，真生效）/ **复制**（组件名与 id，kit `StyledButton`）；多选：计数与清单。属性编辑 / 大小 / 圆角 / 内边距 / 信息介绍（描述·分类·形态数 Chip·id）已按人工指示撤除（2026-11-18） |

**单组件页（聚焦）**：从图层进——点**组件本体**看全部（活实例 + 全部形态），
或在变体浮层点一条形态先设档再进；底部工具条的「返回画布」或 esc 退出，进出都自动适配。

画布工具（Figma 的 V / H 两档，暂未接字母快捷键——避免和输入框打字冲突）：

- **选中**：点帧单选、空白拖出**虚线框选**（松手选中相交帧，可多选）、原地点空清空选中；
- **抓手**：整块覆盖层接管拖拽做平移（帧不响应点击），光标 `grab` / 拖动中 `grabbing`。

通用：滚轮平移、ctrl / ⌘+滚轮以光标为锚缩放（0.25–3）；打开与「适配」按整页内容
自动缩放（fit 允许比滚轮下限更小，长页也能整页塞进来）。图层选中组件会连页面
一起切、并让画布居中该帧（`ViewRef.measure()` 返回未应用 transform 的 surface 坐标，
正好反算 viewport）。多选来自框选；检查器只作信息展示，可调的只有布局对齐。

## 形态与属性（playground 注册表）

登记处在 [`src/playground.tsx`](src/playground.tsx)：每个可编辑组件登记
**默认值 + ControlDef 清单 + 渲染函数**，渲染函数直接挂 kit 组件、在 JSX 表达式里读
属性信号（模块级单例 store，翻页 / 重排不丢已改的值）。属性**编辑器**已按人工指示
撤出检查器（2026-11-18）——改属性的入口只剩左栏悬浮的**变体浮层**：
`variantGroups(id)` 按控件分组派生形态预设（select 选项 / 开关两态，带当前档判定
`is`），点一条写 store、画布帧实时重渲染（原平铺口径 `variantPresets` 随检查器的
「形态数」Chip 一并退役）。

- v1 已接 ~30 个：按钮（变体 / 尺寸 / 文案 / 禁用）、表单（Input / SearchField /
  NumberField / Checkbox / RadioGroup / Select / Switch）、控件（Slider）、
  数据展示（Badge / Chip / Avatar / Kbd）、反馈（Alert / Track / ProgressCircle /
  Spinner）、导航（Tabs）、颜色（ColorSwatch）、卡片（todo / countdown / habit / fx /
  expense / budget 的标量属性与设计档 1–3）。
- **没登记的组件帧照常渲染** `src/demos.tsx` 的活示例（全交互，没有形态可派生）。
- 加一条 = 一个 `registerPlayground` 调用；访问器 prop 的组件把信号访问器直接传下去，
  组件体一次性读掉的快照 prop（尺寸 / 档位）用 `Live` 壳（依赖变 → 键变 → 子树重挂）。

## 命令

在仓库根（`./nsh` 路由器）或本目录里跑：

```bash
nsh run gallery        # = cd apps/gallery && nsh run          开发宿主里打开
nsh check gallery      # = cd apps/gallery && nsh check        类型检查
nsh build gallery      # = cd apps/gallery && nsh build        产出 bundle
nsh test gallery       # = cd apps/gallery && nsh test         无头测试（文字与层级，不做视觉验证）
```

`nsh test` 跑同目录的 `App.test.tsx`（11 项：工作台三栏首屏、图层点本体 → 单组件页、检查器分区（属性·大小·外观已撤）、跨组直达、卡片页三端档、缩放控件、图层筛选、工具切换、帧内活按钮交互、**页面标签**真组件活预览（卡片一览 / 引导已断言挂载）、**架构标签**总览与子系统详情；变体浮层靠 hover 打开，headless 模拟不了，不在此覆盖）。

当前注册 `PallySFSymbol` 的是 **iOS 壳**（`apps/host/Pally/PallyGlassComponents.swift`，
经 `PallyComponents.register`）；桌面壳（`apps/host/src/main.rs`）只注册数据桥
`PallyBridge`，所以 macOS 画廊里所有图标都走 lucide。

## 卡片三端档

卡片帧宽随三端档（`src/card-size.tsx`，2026-11-18 人工指示，替代原小 2×2 / 中 4×2）：

| 档位 | 帧宽 | 卡片形态 |
| --- | --- | --- |
| 移动端 | 402 | 整宽紧凑（手机屏宽口径） |
| 平板 | 567 | 半宽紧凑 |
| 电脑 | 760 | 整宽宽形态（桌面 4 列口径 181×4 + 3×12） |

应用面：六个「卡片 · …」分组里的全部条目，加上同样是消息卡的富卡（Stock / Event /
Calendar / Mail / Parcel / Cart 等）；Mermaid 图表除外——它是按源码画的图，不是内容卡。
默认电脑档。档位是模块级信号（只在 `DEVICE_SIZE_SPEC` 一处定义），翻页回来保持上次选的
那一档；**右栏**只在含卡片帧的页面顶部显示三端 `Tabs`（无设备图标，档名即标签；
2026-11-18 人工指示从底部工具条挪来）。档位只约束**帧宽**并给
卡片映射 `size`（`galleryCardSize`），高度与内部排布由**卡片自己**按 `size` + 测得宽度重排。
检查器不再有帧宽档与规格提示；其余帧宽走固定规则（宽件 680，其余 420，移动形态 `m-*` 帧 402）。

## 交互

| 交互 | 在哪 | 行为 |
| --- | --- | --- |
| 工具切换 | `CanvasToolbar.tsx` + `Canvas.tsx` | 选中 / 抓手两档；选中档空白拖拽=框选、点空=清选，抓手档覆盖层拖拽=平移 |
| 搜索面板 | `TitleBar.tsx` + `SearchPanel.tsx` | 顶栏搜索钮 / ⌘K 开关；按当前标签搜各自范围——组件（全库组件，点选进单组件页）、页面（页面清单，点选切页）、架构（子系统，点选右栏详情）；KitPopover 承载，点外 / ESC / 再按收起 |
| 单组件页 | `LayersPanel.tsx` + `Canvas.tsx` | 图层点组件进、底部「返回画布」或 esc 出；进出自动适配 |
| 切标签 | `TitleBar.tsx` | 组件 / 页面 / 架构三个无关闭钮标签，点击切换；标题栏背景拖动窗口 |
| 跨组直达 | `LayersPanel.tsx` | 搜索全库 → 点组件一步进单组件页；返回画布时分组已自动切换 |
| 变体浮层 | `LayersPanel.tsx` + `VariantFlyout.tsx` | 悬浮组件行从行右侧弹出，按控件分组列形态（当前档带 ✓）；点一条 = 设档 + 单组件页定位；指针离开面板/浮层即收（90ms 延迟防跨界闪没） |
| 三端档 | `Inspector.tsx` + `card-size.tsx` | 卡片页在右栏顶部切移动端 / 平板 / 电脑（kit `Tabs`），卡片帧宽与形态跟着换；翻页保留 |
| 图标总表 | `src/demos-icons.tsx`（「图标」页帧） | 铺开全部 1908 个字形，点一格 `Clipboard.writeText` 复制图标名；`<List>` 原生虚拟化 |
| 组件示例 | `src/demos.tsx` + `shared/components/src/kit/kit-*.tsx` | 未接属性的帧渲染**活示例**（真渲染、可交互），不套背景卡 |
| 浮层 | `shared/components/src/kit/kit.tsx` | 全部自绘浮层（下拉 / 菜单 / 气泡 / 日历 / 取色）由 `KitPopover`（层 1 `Overlay`）承载，渲染在根 surface 顶层 |

## 结构

```
App.tsx                   # 装配：标题栏三标签 + 工作台 / 页面 / 架构 + 变体浮层信号（90ms 防闪没收起）
src/TitleBar.tsx          # 自绘标题栏：三标签（无关闭钮）+ 右端搜索钮 + windowDrag 拖窗区
src/SearchPanel.tsx       # 顶栏搜索面板（KitPopover）：按当前标签搜组件 / 页面 / 子系统，⌘K 开关
src/CanvasToolbar.tsx     # 画布底部浮动工具条：选中/抓手（ToggleButton 组）、缩放、聚焦返回（全 kit 件）
src/canvas-base.ts        # 画布叶子模块：Viewport / zoomAt / zoomPercent / CanvasTool（避免成环）
src/canvas-constants.ts   # 画布常量：选中蓝 / 缩放上下限 / 面板宽（App 转发出口）
src/Architecture.tsx      # 架构标签：同款三栏壳——左栏子系统清单 + Mermaid 总览 + 右栏详情
src/screens.tsx           # 页面标签：shared/ui 真组件活预览（资源经 asset-registry 接缝注入；3 页已接，其余待接并给如实原因）
scripts/gen-ui-assets.mjs # 生成 src/ui-assets.gen.ts（shared/ui 资源 → data: URL；资源变更后重跑）
src/LayersPanel.tsx       # 左栏：可折叠组件树（搜索全库；悬浮行触发变体浮层）
src/VariantFlyout.tsx     # 变体浮层：按控件分组列形态（当前档 ✓），点选设档 + 定位
src/Canvas.tsx            # 画布：viewport 平移缩放 / 点阵背景 / 组件帧 / 选中 / fit（含 frameWidth 规则）
src/Inspector.tsx         # 右栏：卡片三端档 Tabs + 组件名 / 主题颜色 / 背景五色板 / 布局对齐组 / 复制（其余全撤）
src/playground.tsx        # 属性注册表（默认值 + ControlDef + 渲染函数；variantGroups 形态派生）
src/nav.ts                # 套件合并清单（分类 = 画布页面；双形态条目带 mobile 指针）
src/pages.ts              # 组件一句话描述（检查器 / 页面信息用）
src/demos.tsx             # 活示例注册表（未接属性的帧从这里出；套件页从 shared/components/src/kit/ 导入 *Demo）
src/card-size.tsx         # 卡片三端档信号（移动端/平板/电脑）+ 帧宽换算 + isCardPage 口径
src/demos-icons.tsx       # Icons 帧内容：全量字形总表（点一格复制图标名）
src/ActionNode.tsx        # 折进角里的四个操作 + 活示例
src/Carousel.tsx          # 转盘卡片环 / 拖转与惯性
src/ContextMeter.tsx      # 上下文点阵 / 涟漪折叠
src/DynamicIsland.tsx     # 灵动岛胶囊开合 / 四张活活动
src/GrokFaceDemo.tsx      # 「表情」帧：渲染 shared/components 的 GrokFace
src/GrokFacePortraits.ts  # 画廊肖像底图映射（id → src/assets/portraits/*.webp）
src/assets/portraits/     # 肖像底图（用户提供）
src/StockCardDemo.tsx     # 种子数据 + 活示例（行情卡等富卡同批文件）
src/MagneticSelect.tsx    # 选中项把周围圆盘推开
src/OneTimeCode.tsx       # 验证码融成胶囊 / 错码排空
src/StepPlayer.tsx        # 圆点步进长条
src/Sticker.tsx           # 模切贴纸：选一颗飞到气泡角、撕下
src/Markdown.tsx          # `TextView markdown` 的元素总表
App.test.tsx              # 无头测试（11 项）
tsconfig.json             # extends .nsh/tsconfig.json（生成物）
nsh.json                  # app 元数据（id dev.pally.gallery；clipboard / openUrl / network.hosts 供演示帧）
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
- `kit-display.tsx`：Avatar、AvatarGroup、Badge、Card 及五个子件、Chip、Kbd、Table 七件套；
- `kit-navigation.tsx`：Breadcrumbs、Disclosure、Link、Pagination、Tabs、MenuBody（+ `MenuEntry`）；
- `kit-feedback.tsx`：Alert、ProgressCircle、Skeleton、Track（Meter / ProgressBar 的公共条）；
- `kit-overlays.tsx`：AlertDialog、BottomSheet、Modal、ToastRegion（+ `mkToastQueue`）；
- `kit-datetime.tsx`：Calendar（+ `YMD`）；
- `kit-controls.tsx`：Slider、Autocomplete、ScrollShadow；
- `kit-colors.tsx`：ColorArea、ColorSlider、ColorSwatch、`hexToHsv` / `hsvToHex`；
- `kit-interactive.tsx`：Carousel、Flashcard、Celebration；
- 其余富卡（charts / stock / mail / recommendation / boarding / receipt / map / diagram / gradient / grok-face 等）随各自文件导出，完整清单见 [`shared/components/README.md`](../../shared/components/README.md)；
- `tokens.ts`：颜色 / 间距 / 圆角 / 字号 / 布局 / 阴影 / `MONO`。

**演示内组合、没有独立组件**（要复用先提炼）：ListBox、ListGroup、Menu / Dropdown、
Meter / ProgressBar（= `Track` 组合）、Drawer、Dialog / Popover / Tooltip 的 demo 包装、
Accordion、TagGroup、Separator、Surface、Toolbar、Typography、SkeletonGroup、
CheckboxGroup / RadioGroup / TextField / TextArea / Fieldset / Form 等。

## GrokFace 演示素材注记

`shared/components/src/kit/grok-face-data.ts` 的眼廓数据取自 [zhulin025/LaoA-GrokBot](https://github.com/zhulin025/LaoA-GrokBot)
（`original-data.js`，MIT，作者：老A玩AI）；署名与许可写在产品「设置 → 关于」。
`src/assets/portraits/` 的 12 张空白脸肖像是用户提供的本地演示素材。眼廓的旋正、
表情插值等实现细节见 `shared/components/src/kit/grok-face.tsx` 头注。

## 在 Pally 宿主里打开

画廊可以独立跑，也可以由宿主壳打开（bundle 编进二进制）：

- **macOS**：`cd apps/host && cargo build && cargo run`，菜单栏「开发 → 组件画廊…」（⌥⌘G）。
  `build.rs` 会把 `nsh build apps/gallery` 的产物编进二进制——改了画廊 TSX 必须重新 `cargo build`。
- **iOS**：`apps/host` 主界面右上角「组件」（`GalleryViewController`，经 `scripts/sync.sh`
  把 `bundle.js` 放进 `nsh-gallery/`）。

宿主里能顺带验到**原生分流**：iOS 注册了 `PallyComponents`（玻璃组件 + `PallySFSymbol`
探针），所以那里的图标走系统符号；桌面壳不注册，图标走 lucide。跑画廊不需要先起 `pally serve`。

## 边界

- 只做展示与交互，不连 `pally` CLI、零业务逻辑；
- 组件清单来自 `src/nav.ts`（静态目录）；属性编辑只作用于画廊自己的演示状态，
  不回写任何套件文件——要改套件本体去 `shared/components/src/kit/`。
- 并行开发副本见 [`apps/gallery`](README.md)：同一份 TSX 在 NSGo 上运行（ADR-0049）。

## NSGo 运行与同步

```bash
cd apps/gallery
go build ./...                                   # Go 宿主 + TSX bundle 静态检查
go run .                                         # 组件 / 页面 / 架构画廊
PALLY_NSGO_ENTRY=PallyApp.tsx go run .           # 主应用预览（AppView + 开发模拟桥）
```

- `PallyApp.tsx` 挂的是生产同一份 `AppView`；桥接用 `activateUiMockBridge`，不连 CLI、不碰密钥。
- `stubs/nsgo-compat.ts` 补 NSGo v0.4.0 尚无等价物的 `shadersAvailable` / `localeSettings`；
  `GlassSearchField` 的 `Input` 改指向 `nsgo/base`。这些垫片只在本目录，不回流 `shared/`。
- 本目录的 `.tsx/.ts` 从 `apps/gallery` + `shared/` 复制后把 `nsh` 模块名改成 `nsgo`；
  真源改动需手动同步过来，并跑 `go tool nsgo check`（TS 类型差异是已知存量，构建以 `go build` 为准）。
- `PALLY_CAPTURE=/path/x.png` 可尝试窗口截图（依赖本机录屏权限，失败时不影响构建）。
