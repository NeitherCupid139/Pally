# shared/components —— Layer 3 组件库（液态玻璃外壳 + Kit 套件）

Pally 的**第三层**：苹果风格的**外壳组件（chrome）**——工具栏、玻璃条、玻璃按钮、面板、
侧栏、浮层，以及 Pally 自有的 **Kit 组件套件**（`src/kit/`）。**平台原生优先**。
被 `apps/gallery`（画廊）与 `shared/ui`（主 app）共用。

> 基础控件（开关、输入框、复选框…）不在这一层重写：行为取 `nsh/base`，外观用本库的
> `tokens.ts` / `kit/`。

## 三层模型

| 层                    | 来源       | 负责什么                                                                 | 不负责什么                   |
| --------------------- | ---------- | ------------------------------------------------------------------------ | ---------------------------- |
| 1 · primitives        | `nsh`      | 布局与绘制（`View` / `Text` / `Scroll` / `Input` / `Canvas`…）           | 行为、无障碍、外观主题       |
| 2 · unstyled base     | `nsh/base` | 交互行为与无障碍（`Popover` / `Menu` / `Sheet` / `Tabs` / `Input`…），**没有外观** | 颜色、圆角、材质             |
| 3 · component library | 本目录     | 液态玻璃外壳、Kit 套件、布局与变体、原生分流                              | 自己重写按压/键盘/无障碍逻辑 |

`src/catalog.ts` 把同一套模型做成数据（`sources` / `hostComponents` / `primitives` /
`baseComponents` / `layer3`），并由 `index.ts` 导出；画廊当前未消费它。

## 目录

```
gen-icons.mjs               # 图标数据生成器（见下节）

src/
  tokens.ts                 # 颜色/圆角/间距/玻璃数值（原生侧照同一组数值）
  glass.ts                  # 玻璃材质的 TSX 兜底样式
  native.tsx                # 原生适配层：能力探针 + 原生组件绑定 + hasNative()
  icons-data.ts             # 图标数据（生成物：lucide 1.62.0 全量 1908 个字形）
  icons-used.ts             # 图标子集（生成物：两个 app 源码里出现过的 140 个名字）
  icons-brand.ts            # 实心品牌标（GitHub 等，手写）
  sf-symbols.ts             # lucide 名 → SF Symbol 名白名单（手写，只写真实符号）
  icon-base.tsx             # 画法 + createIcons(table) 工厂（Canvas/Path2D、SF 分流、实心/描边）
  Icons.tsx                 # `createIcons(icons-used)` 的实例：画廊与主 app 共用的 `<Icons>`
  catalog.ts                # 三来源模型（nsh / nsh/base / host）与 layer3 清单
  GlassSurface.tsx          # 玻璃材质底（铺在内容后面）
  GlassPanel.tsx            # 玻璃容器
  GlassBar.tsx              # 悬浮玻璃条
  Toolbar.tsx               # 工具栏 / 标题栏 + 红绿灯留白
  GlassButton.tsx           # 系统液态玻璃按钮
  GlassSegmentedControl.tsx # 玻璃分段控件
  GlassSearchField.tsx      # 玻璃搜索框
  GlassSidebar.tsx          # 侧栏
  GlassSwitch.tsx           # 开关（macOS 走 `PallyNativeSwitch`，其它端用 `nsh/base` 的 `Switch`）
  GlassPopover.tsx          # 玻璃浮层
  GlassMenu.tsx             # 玻璃菜单
  GlassSheet.tsx            # 玻璃底部面板
  index.ts                  # 统一出口

  kit/                      # Pally Kit 组件套件
    kit.tsx                 # 底座：主题令牌 T / TShadow / BUTTON_VARIANTS / BUTTON_SIZES、
                            #   StyledButton、Spinner、DemoBlock、KitPopover、KitTooltip
    kit-buttons.tsx         # ButtonGroup / CloseButton / ToggleButton(-Group)
    kit-forms.tsx           # Input / SearchField / NumberField / InputGroup / InputOTP /
                            #   Checkbox / Radio / Select / Switch / FieldLabel /
                            #   FieldDescription / FieldErrorText
    kit-display.tsx         # Avatar(-Group) / Badge / Card 五件套 / Chip / Kbd / Table 七件套
    kit-feedback.tsx        # Alert / ProgressCircle / Skeleton / Track
    kit-overlays.tsx        # AlertDialog / BottomSheet / Modal / ToastRegion + mkToastQueue
    kit-navigation.tsx      # Breadcrumbs / Disclosure / Link / Pagination / Tabs / MenuBody
    kit-datetime.tsx        # Calendar
    kit-colors.tsx          # ColorArea / ColorSlider / ColorSwatch（单个 / 成组）/ hexToHsv / hsvToHex
    kit-controls.tsx        # Slider / Autocomplete / ScrollShadow
    kit-interactive.tsx     # Carousel / Flashcard / Celebration
    kit-focus.tsx           # FocusTimeCard / FocusCountdownCard（分钟刻度 + 数字弹入 + 文案换字）
    kit-heart.tsx           # HeartRateCard（Canvas 心电扫掠 + bpm 弹入 + 区间菜单）
    kit-event.tsx           # EventCard（地图头 + 日期牌 + 参会者手风琴 + 加入 / 拒绝）
    kit-calendar-day.tsx    # CalendarDayCard（周条药丸 + 日程滑入 + 会议块头像悬停）
    kit-mail.tsx            # MailCard（收件箱列表；窄版行内展开，宽版列表 + 阅读双栏；时间轴 + 同发件人合流）
    kit-recommendation.tsx  # RecommendationCard（一条推荐 + 备选抽屉 + 主动作）
    kit-ask-card.tsx        # AskCard（逐题问答 + 里程表题号 + 滑动高亮 + 单选自动前进）
    kit-thinking.tsx        # ThinkingTrace（思考轨迹：表头状态 + 可折叠步骤流，四档行 + 工具调用紧凑行与文件差异 chips）
    kit-taskrows.tsx        # TaskRows（任务行：状态圆环 / 徽标 + 结果胶囊 + 可展开明细）
    kit-agent-screen.tsx    # AgentScreen（带框画面 + 全屏查看器 + 录制计时）
    kit-charts.tsx          # ChartFrame / CartesianChart / RadarChart / RadialChart /
                            #   ShadcnPieChart（画廊每种图一款）
    kit-charts-data.ts      # 图表基础数据集
    kit-map.tsx             # MapView
    kit-diagram.tsx         # MermaidDiagram（```mermaid 卡片；常见图型 kit-mermaid + Canvas 原生绘制，未覆盖图型交给宿主 Pele，无宿主回源码）
    kit-lanyard.tsx         # LanyardBadge
    kit-gradient.tsx        # GradientBackground（粉彩虹光 / 柔光渐变 / 薄荷暖橙三档）
    grok-face-data.ts       # GrokBot 20 套保留眼廓几何（署名与许可见产品「设置 → 关于」）
    grok-face-portraits.ts  # 12 张空白脸肖像的归一化脸框（底图由各 app 提供）
    grok-face.tsx           # GrokFace：肖像 + 眼廓 Canvas 渲染，表情 / 肖像 / 滚转药丸
    agent-face-eyes.tsx     # 助理的脸（独立组件）：open-bot-avatar 原版眼睛 1:1（状态 / 心情 → 眼型、视线、眨眼；可单独平铺）
    agent-head-3d.tsx       # 头像：官方造型在 Canvas 上平铺（填轮廓 + 画那张脸）；体积切片管线保留给非平铺造型
    agent-head-characters.ts # open-bot-avatar 官方 7 款造型（单色平涂 + 主色 + 旧 id 回退）
    oba/                    # open-bot-avatar（MIT，vendored）：examples（官方 7 款定义）/ eyes / volume / projection / validate
    tokens.ts               # 套件设计令牌（与 HeroUI v3 light 主题同值）
```

## 图标（`Icons`）

画廊与主 app 共用**同一份**图标数据与组件，不手抄几何：

- `src/icons-data.ts` 是 **生成物**，含 lucide 1.62.0 的全部 1908 个字形，编码为
  `名字 → "d1|d2|…"`（24×24 视框，`|` 分隔子图形，前置 `*` 的子图形描边+填充）。
  重跑：`node shared/components/gen-icons.mjs`（默认联网取钉住的版本，可 `--src` 喂本地
  `icon-nodes.json`）。**不要手改这个文件。**
- `src/icons-used.ts` 也是 **生成物**：加 `--used` 重跑（`--used <dirs>` 可换扫描目录，
  默认 `shared/ui/src,apps/gallery/src,shared/components/src`），脚本扫这三个目录里出现过的
  图标名，从全量里摘出这一份 245 个（`Icons` 吃的就是它，主 app 的包里因此不驮全量表；
  全量表只有画廊的 Icons 页自己 `createIcons(ICONS)` 造实例）。**Kit 的卡片也在这份子集里**
  —— 只扫 app 源码会漏掉只在 `kit-*.tsx` 里用的名字。
- 校验规则（当前）：名字用 lucide 原名（kebab，如 `chevron-down`），`IconsName` 是
  `icons-used.ts` 的键的联合类型，**拼错在 `nsh check` 阶段就报错**；新用一个图标直接写
  名字再重跑 `--used`。`sf-symbols.ts` 用 `satisfies Partial<Record<IconName, string>>`
  约束键，写不存在的 lucide 名同样在类型检查阶段失败。
- 苹果平台：宿主注册了 `PallySFSymbol` 且该名在 `sf-symbols.ts` 白名单里 → 走系统符号；
  其余（含绝大多数没映射的）→ `<Canvas>` + `Path2D` 画 lucide，绝不空白。
- 品牌实心标（`github` 等）在 `icons-brand.ts`，各平台都画路径。

## 用法

```tsx
import {
	Toolbar,
	GlassBar,
	GlassButton,
	GlassPanel,
} from "../../shared/components/src";

<Toolbar title="Pally" trailing={<GlassButton symbol="plus" label="新建" />}>
	<GlassButton symbol="slider.horizontal.3" label="设置" />
</Toolbar>;
```

> 目前是**源码直引**（相对路径）。`nsh check` / `nsh build` 支持跨目录引用，不需要先打包。

## 原生优先：契约

1. 宿主注册原生组件时，同时注册探针 `PallyComponentsCapability`；
2. 探针 emit `ready`，负载是已注册组件名：`{ "names": ["PallyGlassSurface", …] }`（对象或 JSON 字符串都可）；
3. 模块用 `hasNative(name)` 判断，**只有宿主真能画时才分流到原生**，否则走 TSX 玻璃近似。

`src/native.tsx` 里绑定的原生组件（名字与宿主注册名必须一致）：

| 模块侧                  | 原生注册名            | props                                                | events             |
| ----------------------- | --------------------- | ---------------------------------------------------- | ------------------ |
| `GlassSurface`          | `PallyGlassSurface`   | `radius` / `variant`                                 | —                  |
| `GlassButton`           | `PallyGlassButton`    | `symbol` / `text` / `label` / `variant` / `disabled` | `press`            |
| `GlassSegmentedControl` | `PallyGlassSegmented` | `labels` / `selected` / `label`                      | `change`（索引）   |
| `GlassSearchField`      | `PallySearchField`    | `value` / `placeholder` / `label`                    | `change` / `submit` |
| `GlassSidebar`          | `PallySidebar`        | `width`                                              | —                  |
| `Icons`（`icon-base.tsx`） | `PallySFSymbol`    | `name` / `color` / `pointSize` / `weight`            | —                  |

`GlassSwitch` 走平台判断（`platform.os === "macos"`）而不是探针：`PallyNativeSwitch`
**不在探针名单里**，无法用 `hasNative` 探测。

**当前注册情况**：

- **iOS**：`apps/mobile/Pally/PallyGlassComponents.swift` 经 `PallyComponents.register`
  注册上表全部组件与探针（UIKit：`UIVisualEffectView` / `UIButton.Configuration` /
  `UISegmentedControl` / `UISearchTextField` / SF Symbol）；主窗口另有
  `PallyProminentGlassButton`（`ProminentGlassButtonComponent.swift`，模块侧当前无引用）。
  iOS 没有侧栏，`PallySidebar` 不注册，`GlassSidebar` 自动走 TSX。
- **macOS 桌面壳**：`apps/desktop/src/main.rs` 的 `native_components()` 只注册数据桥
  `PallyBridge`，玻璃 / 开关 / 搜索框 / SF Symbol 都不注册——本文档里模块侧的玻璃组件在
  桌面端一律走 TSX 近似。仓库里已没有 `src/chrome.rs` / `src/glass.rs`。
- **其它端**：`backdrop-filter` + 渐变 + 内阴影的静态近似。

原生优先是**契约**：想恢复某个平台的原生路径，在壳里实现同名组件并注册即可，模块侧
不用改。

## 新增一个外壳组件

1. 行为能在 `nsh/base` 找到 → 直接包它；找不到再用层 1 的 primitives 拼；
2. 外观只读 `tokens.ts` / `glass.ts`（套件组件读 `kit/tokens.ts`），不要散落魔法数；
3. 需要原生时：在 `native.tsx` 加绑定、在 `catalog.ts` 登记原生侧信息、在宿主实现同名组件；
   **容器类组件**（要装 TSX children 的）只能用「原生材质底 + TSX 内容」的方式，不能整体原生化；
4. 演示与断言：套件组件的 `*Demo` 与其实现同文件（`kit-*.tsx`），在
   `apps/gallery/src/demos.tsx` 的 `DEMOS` 登记；在 `apps/gallery/App.test.tsx` 加断言。

## 边界

- **零业务逻辑**：不做任务状态判断、不碰 `pally` CLI 的契约（见 `docs/ARCHITECTURE.md` §1.2）。
- 层 3 不得绕过层 2 自己实现键盘 / 无障碍；那会让原生与 TSX 两条路行为漂移。
- 系统级窗口 chrome（`NSToolbar` 等）仍由宿主壳持有；本库只画内容区里的玻璃。