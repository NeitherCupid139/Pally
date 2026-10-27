# shared/components —— Layer 3 组件库（液态玻璃外壳）

Pally 的**第三层**：苹果风格的**外壳组件（chrome）**——工具栏、玻璃条、玻璃按钮、
面板、侧栏、浮层。**平台原生优先**。被 `apps/gallery`（画廊）与 `shared/ui`（主 app）共用。

> 基础控件（开关、输入框、复选框…）**不在本库**：它们用 `nsh/base` 或宿主原生控件直接做，
> 不值得再包一层。

## 三层模型

| 层                    | 来源       | 负责什么                                                                 | 不负责什么                   |
| --------------------- | ---------- | ------------------------------------------------------------------------ | ---------------------------- |
| 1 · primitives        | `nsh`      | 布局与绘制（`View` / `Text` / `Scroll` / `Input` / `Canvas`…）           | 行为、无障碍、外观主题       |
| 2 · unstyled base     | `nsh/base` | 交互行为与无障碍（`Popover` / `Menu` / `Sheet` / `Tabs`…），**没有外观** | 颜色、圆角、材质             |
| 3 · component library | 本目录     | 液态玻璃外壳、布局与变体、原生分流                                       | 自己重写按压/键盘/无障碍逻辑 |

## 目录

```
src/
  tokens.ts                 # 颜色/圆角/间距/玻璃数值（原生侧照同一组数值）
  glass.ts                  # 玻璃材质的 TSX 兜底样式
  native.tsx                # 原生适配层：能力探针 + 原生组件绑定 + hasNative()
  icons-data.ts             # 图标数据（生成物：lucide 1.62.0 全量 1908 个字形，只有画廊 Icons 页用）
  icons-used.ts             # 图标子集（生成物：两个 app 源码里真的出现过的名字，`Icons` 吃它）
  icons-brand.ts            # 实心品牌标（GitHub 等，手写）
  sf-symbols.ts             # lucide 名 → SF Symbol 名白名单（手写，只写真实符号）
  icon-base.tsx             # 画法 + createIcons(table) 工厂（Canvas/Path2D、SF 分流、实心/描边）
  Icons.tsx                 # `createIcons(icons-used)` 的实例：画廊与主 app 共用的 `<Icons>`
  manifest.ts               # 组件清单（画廊据它渲染）
  GlassSurface.tsx          # 玻璃材质底（铺在内容后面）
  GlassPanel.tsx            # 玻璃容器
  GlassBar.tsx              # 悬浮玻璃条
  Toolbar.tsx               # 工具栏 / 标题栏 + 红绿灯留白
  GlassButton.tsx           # 系统液态玻璃按钮
  GlassSegmentedControl.tsx # 玻璃分段控件
  GlassSearchField.tsx      # 玻璃搜索框
  GlassSidebar.tsx          # 侧栏
  GlassPopover.tsx          # 玻璃浮层
  GlassMenu.tsx             # 玻璃菜单
  GlassSheet.tsx            # 玻璃底部面板
  index.ts                  # 统一出口
```

## 图标（`Icons`）

画廊与主 app 共用**同一份**图标数据与组件，不手抄几何：

- `src/icons-data.ts` 是 **生成物**，含 lucide 1.62.0 的全部 1908 个字形，
  编码为 `名字 → "d1|d2|…"`（24×24 视框，`|` 分隔子图形，前置 `*` 的子图形描边+填充）。
  重跑：`node shared/components/gen-icons.mjs`（默认联网取钉住的版本，可 `--src` 喂本地
  `icon-nodes.json`）。**不要手改这个文件。**
- `src/icons-used.ts` 也是 **生成物**：加 `--used` 重跑，脚本扫 `shared/ui/src` 与
  `apps/gallery/src` 里出现过的图标名，从全量里摘出这一份（`Icons` 吃的就是它，
  主 app 的包里因此不驮 320KB 全量表；全量表只有画廊的 Icons 页自己 `createIcons`
  造实例）。新用一个图标直接写名字再重跑——扫不到会在 `nsh check` 报错，因为
  `IconsName` 就是这份表的键。
- 名字用 lucide 原名（kebab，如 `chevron-down`），`IconName` 是这些名字的联合类型，
  拼错在 `nsh check` 阶段就报错（历史上拼错名字会在运行时抛 `Symbol.iterator`）。
- 苹果平台：宿主注册了 `PallySFSymbol` 且该名在 `sf-symbols.ts` 白名单里 → 走系统符号；
  其余（含绝大多数没映射的）→ `<Canvas>` + `Path2D` 画 lucide，绝不空白。
- 品牌实心标（`github` 等）在 `icons-brand.ts`，两个平台都画路径。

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

当前约定的原生组件：

| 模块侧                  | 原生注册名            | props                                                | events             |
| ----------------------- | --------------------- | ---------------------------------------------------- | ------------------ |
| `GlassSurface`          | `PallyGlassSurface`   | `radius` / `variant`                                 | —                  |
| `GlassButton`           | `PallyGlassButton`    | `symbol` / `text` / `label` / `variant` / `disabled` | `press`            |
| `GlassSegmentedControl` | `PallyGlassSegmented` | `labels` / `selected` / `label`                      | `change`（索引）   |
| `GlassSearchField`      | `PallySearchField`    | `value` / `placeholder` / `label`                    | `change`（字符串） |
| `GlassSidebar`          | `PallySidebar`        | `width`                                              | —                  |

**平台实现**

- **macOS**：AppKit。材质用 `NSGlassEffectView`（macOS 26+）或 `NSVisualEffectView`；
  按钮用 `NSBezelStyleGlass`；分段用 `NSSegmentedControl`；搜索用 `NSSearchField`；
  侧栏用 `NSVisualEffectView` 的 `.sidebar` 材质。
- **iOS**：UIKit。材质用 `UIVisualEffectView`；按钮用 `UIButton.Configuration`
  （iOS 26+ 的 `prominentGlass()`）；分段用 `UISegmentedControl`；搜索用 `UISearchTextField`。
  **没有侧栏**，`PallySidebar` 不注册，`GlassSidebar` 自动走 TSX。
- **其它端**：`backdrop-filter` + 渐变 + 内阴影的静态近似（真玻璃只有苹果平台有）。

## 新增一个外壳组件

1. 行为能在 `nsh/base` 找到 → 直接包它；找不到再用层 1 的 primitives 拼；
2. 外观只读 `tokens.ts` / `glass.ts`，不要散落魔法数；
3. 需要原生时：在 `native.tsx` 加绑定、在 `manifest.ts` 登记 `nativeName`、在宿主实现同名组件；
   **容器类组件**（要装 TSX children 的）只能用「原生材质底 + TSX 内容」的方式，不能整体原生化；
4. 在 `apps/gallery/App.tsx` 加演示，并在 `App.test.tsx` 加断言。

## 边界

- **零业务逻辑**：不做任务状态判断、不碰 `pally` CLI 的契约（见 `docs/ARCHITECTURE.md` §1.2）。
- 层 3 不得绕过层 2 自己实现键盘/无障碍；那会让原生与 TSX 两条路行为漂移。
- 系统级窗口 chrome（`NSToolbar` 等）仍由宿主壳持有；本库只画内容区里的玻璃。
