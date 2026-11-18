# apps/gallery —— 组件工作台（Figma 式，三标签）

回答四个问题：**有哪些组件？长什么样、交互手感如何？属性改一改是什么效果？整体架构长什么样？**

自绘标题栏挂着三个**无关闭钮**的标签页，点击切换：

- **组件** —— Figma 式工作台：左「页面 + 图层」面板、中间无限画布、右属性检查器；
  画布按分类分页（页面 = `CATEGORY_NAV` 的分组），一页的全部组件帧铺开，帧内是
  **活组件**（真渲染、可交互），选中帧即可在检查器里改属性、画布实时重渲染。
- **页面** —— 每组件一页的文档视图（面包屑 / 描述 / 复制 / 活示例 / 链接卡片）回归，
  导航复用左栏。
- **架构** —— 一张覆盖全部功能的 **Mermaid 流程图**（宿主壳 / 业务 UI / 套件 /
  Agent 运行时各环节），右栏点选子系统看「负责什么 / 不负责什么 / 关键文件」。

标题栏本身走 NSH 的隐藏档：App 挂载时 `currentWindow().set({ titleBar: { style: "hidden", height: 40 } })`
（`nsh.json` 需要 `windows` 能力），系统窗控钮由引擎画进自绘栏，栏背景
`desktop={{ windowDrag: true }}` 拖动窗口、栏内按钮照常可点；隐藏不生效时
（dev host 不支持 / 能力未授予）退化为普通页头条，标签照常工作。

> 画廊本身**不是套件**：套件本体在 [`shared/components/src/kit/`](../../shared/components/src/kit/)，
> 这里是它的展示与试验壳。视觉令牌一律来自
> [`shared/components/src/kit/tokens.ts`](../../shared/components/src/kit/tokens.ts)。

## 组件标签：工具栏 / 面板 / 工具

| 区域 | 宽度 | 内容 |
| --- | --- | --- |
| 标题栏 `src/TitleBar.tsx` | 40 | 三标签（组件 / 页面 / 架构，无关闭钮）+ `windowDrag` 拖窗区 |
| 工具栏 `src/Toolbar.tsx` | 48 | **选中 / 抓手**两档工具、页面切换（Select）、⌘K 搜索、卡片规格档（只有卡片页显示）、缩放 −/百分比/+/适配 |
| 左栏 `src/LayersPanel.tsx` | 240 | 页面列表（分类组）+ 当前页图层清单（组件条目，可搜索过滤；接了属性编辑的条目带滑杆标记） |
| 画布 `src/Canvas.tsx` | 自适应 | 点阵背景 + 无限平移/缩放的 surface；组件帧 = 标签（名 + mono id）+ 活示例 + 选中蓝框 + **四角手柄** |
| 右栏 `src/Inspector.tsx` | 280 | 无选中：页面信息；单选：组件名 / 实测尺寸 / 属性编辑器 / 帧宽档；多选：计数与清单 |

画布工具（Figma 的 V / H 两档，暂未接字母快捷键——避免和输入框打字冲突）：

- **选中**：点帧单选、空白拖出**虚线框选**（松手选中相交帧，可多选）、原地点空清空选中；
- **抓手**：整块覆盖层接管拖拽做平移（帧不响应点击），光标 `grab` / 拖动中 `grabbing`。

通用：滚轮平移、ctrl / ⌘+滚轮以光标为锚缩放（0.25–3）；打开与「适配」按整页内容
自动缩放（fit 允许比滚轮下限更小，长页也能整页塞进来）。图层 / ⌘K 选中组件会连页面
一起切、并让画布居中该帧（`ViewRef.measure()` 返回未应用 transform 的 surface 坐标，
正好反算 viewport）。多选来自框选；检查器只对单选给属性编辑器。

## 属性编辑（playground 注册表）

登记处在 [`src/playground.tsx`](src/playground.tsx)：每个可编辑组件登记
**默认值 + ControlDef 清单 + 渲染函数**，渲染函数直接挂 kit 组件、在 JSX 表达式里读
属性信号（模块级单例 store，翻页 / 重排不丢已改的值）。检查器按 ControlDef 类型分发
编辑器：text→Input、number→NumberField、boolean→Switch、select→分段钮 / Select、
color→ColorSwatch；改动写信号、帧内实时重渲染。

- v1 已接 ~30 个：按钮（变体 / 尺寸 / 文案 / 禁用）、表单（Input / SearchField /
  NumberField / Checkbox / RadioGroup / Select / Switch）、控件（Slider）、
  数据展示（Badge / Chip / Avatar / Kbd）、反馈（Alert / Track / ProgressCircle /
  Spinner）、导航（Tabs）、颜色（ColorSwatch）、卡片（todo / countdown / habit / fx /
  expense / budget 的标量属性与设计档 1–3）。
- **没登记的组件帧照常渲染** `src/demos.tsx` 的活示例（全交互，只是暂无专属属性）。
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

`nsh test` 跑同目录的 `App.test.tsx`（13 项：工作台三栏首屏、图层点选 → 检查器属性区、检查器改文案 → 帧内实时更新、数字步进 → 滑杆读数同步、页面切换清空选中、卡片页规格档与帧宽提示、缩放控件、⌘K 跳转、图层筛选、帧内活按钮交互与属性联动、**页面标签**文档视图、**架构标签**总览与子系统详情、**工具切换**选中/抓手）。

当前注册 `PallySFSymbol` 的是 **iOS 壳**（`apps/mobile/Pally/PallyGlassComponents.swift`，
经 `PallyComponents.register`）；桌面壳（`apps/desktop/src/main.rs`）只注册数据桥
`PallyBridge`，所以 macOS 画廊里所有图标都走 lucide。

## 卡片规格

卡片帧宽随规格档（`src/card-size.tsx`，2026-11-17 人工指示；4×4 已按同批指示去掉）：

| 档位 | 网格 | 说明 |
| --- | --- | --- |
| 小 | 2×2 | 最常见，适合显示单一信息 |
| 中 | 4×2 | 横向长方形，适合显示更多内容 |

应用面：六个「卡片 · …」分组里的全部条目，加上同样是消息卡的富卡（Stock / Event /
Calendar / Mail / Parcel / Cart 等）；Mermaid 图表除外——它是按源码画的图，不是内容卡。
默认中档。档位是模块级信号（只在 `CARD_SIZE_SPEC` 一处定义），翻页回来保持上次选的
那一档；工具栏只在含卡片帧的页面显示档位切换。规格只约束**帧宽**（格子宽 181 的口径
换算：小 = 2 格 + 1 缝、中 = 4 格 + 3 缝），高度与内部排布由**卡片自己**按 `size` 重排。
卡片帧的检查器不给帧宽档（宽度由规格档控制，只给提示）；其余帧可在检查器选宽档
（窄 280 / 标准 420 / 宽 680，宽件默认 680，移动形态 `m-*` 帧 402）。

## 交互

| 交互 | 在哪 | 行为 |
| --- | --- | --- |
| 工具切换 | `Toolbar.tsx` + `Canvas.tsx` | 选中 / 抓手两档；选中档空白拖拽=框选、点空=清选，抓手档覆盖层拖拽=平移 |
| 切标签 | `TitleBar.tsx` | 组件 / 页面 / 架构三个无关闭钮标签，点击切换；标题栏背景拖动窗口 |
| 切页 | `App.tsx` | 左栏页面列表、⌘K 都走同一个入口；换页清空选中（Figma 惯例） |
| ⌘K 搜索 | `overlays.tsx` | `Dialog` 模态层，输入过滤（整份清单），↑↓ 选择、↵ 打开（= 切页 + 选中 + 画布居中）、esc 关闭 |
| 图层选中 | `LayersPanel.tsx` | 点行 = 选中 + 画布居中该帧；与画布点选双向同步高亮 |
| 图标总表 | `src/demos-icons.tsx`（「图标」页帧） | 铺开全部 1908 个字形，点一格 `Clipboard.writeText` 复制图标名；`<List>` 原生虚拟化 |
| 属性编辑 | `src/playground.tsx` + `Inspector.tsx` | 见上文「属性编辑」节；检查器与帧内控件写同一份信号，双向即时 |
| 组件示例 | `src/demos.tsx` + `shared/components/src/kit/kit-*.tsx` | 未接属性的帧渲染**活示例**（真渲染、可交互），不套背景卡 |
| 浮层 | `shared/components/src/kit/kit.tsx` | 全部自绘浮层（下拉 / 菜单 / 气泡 / 日历 / 取色）由 `KitPopover`（层 1 `Overlay`）承载，渲染在根 surface 顶层 |

## 结构

```
App.tsx                   # 装配：标题栏三标签 + 工作台 / 文档页 / 架构 + 快捷键（⌘K / ↑↓ / ↵ / esc）
src/TitleBar.tsx          # 自绘标题栏：三标签（无关闭钮）+ windowDrag 拖窗区
src/Toolbar.tsx           # 组件标签顶栏：选中/抓手工具、页面切换 / ⌘K / 卡片规格档 / 缩放
src/Architecture.tsx      # 架构标签：Mermaid 总览（ARCH_MERMAID）+ 子系统详情（ARCH_GROUPS）
src/LayersPanel.tsx       # 左栏：页面列表 + 图层清单（搜索过滤）
src/Canvas.tsx            # 画布：viewport 平移缩放 / 点阵背景 / 组件帧 / 选中 / fit（含 frameWidth 规则）
src/Inspector.tsx         # 右栏：属性编辑器（按 ControlDef 分发）+ 帧宽档 + 页面信息
src/playground.tsx        # 属性编辑注册表（默认值 + ControlDef + 渲染函数；Live 重建壳）
src/ui.tsx                # 按钮 / 卡片 / kbd / 分隔线 / 徽章
src/nav.ts                # 套件合并清单（分类 = 画布页面；双形态条目带 mobile 指针）
src/pages.ts              # 组件一句话描述（检查器 / 页面信息用）
src/demos.tsx             # 活示例注册表（未接属性的帧从这里出；套件页从 shared/components/src/kit/ 导入 *Demo）
src/card-size.tsx         # 卡片两档规格信号（2×2 / 4×2）+ 帧宽换算 + isCardPage 口径
src/demos-icons.tsx       # Icons 帧内容：全量字形总表（点一格复制图标名）
src/PagePanel.tsx         # 页面标签：每组件一页的文档视图（面包屑 / 复制 / 活示例 / 链接卡）
src/overlays.tsx          # ⌘K 面板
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
App.test.tsx              # 无头测试（13 项）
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

- **macOS**：`cd apps/desktop && cargo build && cargo run`，菜单栏「开发 → 组件画廊…」（⌥⌘G）。
  `build.rs` 会把 `nsh build apps/gallery` 的产物编进二进制——改了画廊 TSX 必须重新 `cargo build`。
- **iOS**：`apps/mobile` 主界面右上角「组件」（`GalleryViewController`，经 `scripts/sync.sh`
  把 `bundle.js` 放进 `nsh-gallery/`）。

宿主里能顺带验到**原生分流**：iOS 注册了 `PallyComponents`（玻璃组件 + `PallySFSymbol`
探针），所以那里的图标走系统符号；桌面壳不注册，图标走 lucide。跑画廊不需要先起 `pally serve`。

## 边界

- 只做展示与交互，不连 `pally` CLI、零业务逻辑；
- 组件清单来自 `src/nav.ts`（静态目录）；属性编辑只作用于画廊自己的演示状态，
  不回写任何套件文件——要改套件本体去 `shared/components/src/kit/`。
