# COMPAT —— HeroUI → NSH 复刻的差异清单

逐条记录 `apps/uikit` 与 [HeroUI v3](https://heroui.com/en/docs/react/components)
长得不一样、或行为不一样的地方，以及为什么可以接受。编号规则：`C-<域><n>`。

**总体原则**：视觉照抄（几何、字号、颜色都取上游 `packages/styles/components/*.css`
的值），行为照搬（谁持有状态、按下/禁用/加载怎么表现），只有**引擎能力差异**
才降级，且每一处降级都写在这里。

---

## C-T 主题与 token

| 编号 | 差异 | 原因 | 影响 / 可接受性 |
| --- | --- | --- | --- |
| C-T1 | HeroUI 的主题是一组 CSS 自定义属性（`:root` / `.dark`），值可以是 `oklch()`、`color-mix()`、`var()` 表达式；NSH 的 theme token 是 `nsh.json` 里**每个 token 一个具体值** | NSH 没有 CSS 变量，也没有 `color-mix()` | 由 `scripts/derive-theme.py` 在上游变量表上离线求值（按 CSS Color 4/5 的预乘 alpha 规则），得到 66 个 token 的明/暗两张表。上游改色后重跑脚本即可，色值一致到 1 个色阶 |
| C-T2 | HeroUI 用 `dark:` 变体与 `.dark` 类切换外观；本 kit 靠 token 自带的两套值 | NSH 的 token 有 light/dark 两个值，`bg-surface` 自动跟随外观 | 组件里几乎不需要写 `dark:`，代码更短。`colorScheme()` 切换时 token 与 `dark:` 类一起变 |
| C-T3 | 阴影（`--surface-shadow` / `--overlay-shadow`）不是 token | NSH 的 theme 只存颜色、长度、字体 | 放在 `src/theme.ts`，按 `colorScheme()` 返回明/暗两组常量；深色下按上游改成 `inset 0 0 1px` |
| C-T4 | HeroUI 的 `--radius-*` 是 `calc(var(--radius) * n)` | NSH 的 token 可以放长度，但 `calc()` 里引用另一个 token 不安全 | `radius` 阶梯在 `src/theme.ts` 里用 TS 算（`RADIUS * n`），与上游同一组系数（0.25/0.5/0.75/1/1.5/2/3/4） |
| C-T5 | HeroUI 的 `--ease-*` 是一组 CSS 变量 | 同上（不是 token） | 在 `src/theme.ts` 里当常量给；只在需要精确曲线的场景（toast 入场、switch 拇指）使用 |

---

## C-B 按钮

| 编号 | 差异 | 原因 | 影响 / 可接受性 |
| --- | --- | --- | --- |
| C-B1 | `md:h-9`（桌面上按钮矮 4pt） | NSH 的 `md:` 变体按**窗口宽度**判，不区分平台 | 触摸屏保持 40/44pt（Apple HIG 的最小点击区），桌面宽窗口也不缩——偏大一点，不算错 |
| C-B2 | `:active { transform: scale(.97) }` 里 sm/lg 各有不同系数 | NSH 的 `activeStyle` 是一个静态样式对象，不能按断点分支 | 统一按尺寸取（sm 0.98 / md 0.97 / lg 0.96），与上游一致；只是没有"桌面端例外" |
| C-B3 | `render` prop 与 render-prop children（React 专有） | 不是 NSH 的概念 | 不复刻；需要自定义渲染时直接组合组件 |
| C-B4 | `isPending` 时 HeroUI 保留内容并叠加 spinner | NSH 里替换成 spinner 更简单也更清楚 | 内容被 spinner 替换（保留了原高度）。需要"内容 + spinner"时可以自己在 children 里组合 |

---

## C-A 展示类

| 编号 | 差异 | 原因 | 影响 / 可接受性 |
| --- | --- | --- | --- |
| C-A1 | `Avatar.Image` 用 `<img>` 加载远程图 | NSH 用 `<Image>`，且域名要进 `capabilities.network.hosts` | 本 kit 不联网，示例一律用首字母 fallback；真要用图时加 hosts 授权即可 |
| C-A2 | `AvatarGroup` 用伪元素做重叠与描边（`margin-inline-start: -0.5rem`） | NSH 没有 `:not(.grid) > .avatar + .avatar` 这种兄弟选择器 | 改成 `<AvatarGroupItem overlap ring>` 显式传参，视觉等价，写法更啰嗦 |
| C-A3 | `Badge` 的 `border: 1px solid var(--background)` 用来"挖"出浮起的效果 | NSH 支持 `borderColor`，不需降级 | 一致 |
| C-A4 | `Skeleton` 的 shimmer 是一条 `translateX` 扫光（自定义 keyframe `animate-skeleton`） | NSH 的内置关键帧只有 spin/ping/pulse/bounce | 用 `pulse` 呼吸代替（C-S1）。观感略不同，但都是"在加载" |
| C-A5 | `ScrollShadow` 用 scroll-driven animation 按滚动位置淡入淡出 | NSH 的 Scroll 没有滚动进度驱动的样式 | 两条**常驻**渐变贴在上下边缘（C-SS1）。静态看一样，滚动时不会淡出 |

---

## C-F 表单

| 编号 | 差异 | 原因 | 影响 / 可接受性 |
| --- | --- | --- | --- |
| C-F1 | `placeholder:text-*` 用类名给占位符上色 | NSH 的占位符颜色是 `placeholderColor` 样式键 | 写进 `style`。`placeholderColor` 只在 `TextStyle` 上，Input 的 `style` 就是 TextStyle，OK |
| C-F2 | `readOnly` / `disabled` / `invalid` 用属性 + `data-*` 表达 | NSH 的 Input 只有 `readonly`（以及外层的 `disabled`） | 只读用 `readonly`；"禁用但能选"与上游语义一致；`invalid` 走外层描边 |
| C-F3 | `Switch` 的拇指位置是 `ms-[calc(100%-1.5rem)]` | NSH 没有 CSS `calc()` 与 `::before` | 用 `marginLeft` 按轨道宽-拇指宽-留白算出（三档尺寸各一组常量） |
| C-F4 | `Checkbox.__control` 里用一个 `::before` 放大（`scale-70 → 100`）做填充动画 | NSH 的 Checkbox 只暴露 `indicator` 插槽 | 直接给指示器上底色（`checkedStyle`），少了那一下缩放动画 |
| C-F5 | `InputOTP` 每个格子是一个真实输入、自动跳焦 | NSH 里要自己做逐格焦点管理 | 用一个隐藏输入驱动显示（C-OTP1），退格/粘贴/校验都对，少了逐格焦点 |
| C-F6 | `Select` / `ComboBox` / `Autocomplete` 的浮层是 React Aria 的 Popover | NSH 的 `Popover` 只在桌面上弹、手机上要自己变 sheet | 示例里手写展开层（跟随字段下方），行为一致；真正的浮层版本见"浮层"页 |
| C-F7 | `NumberField` 的步进按钮是 `role=spinbutton` 的两半 | NSH 没有 spinbutton 的两半结构 | 两个 `role=button` 的上/下按钮，无障碍标签写明"增加/减少" |

---

## C-O 浮层

| 编号 | 差异 | 原因 | 影响 / 可接受性 |
| --- | --- | --- | --- |
| C-O1 | HeroUI 用 React Aria 的 Portal + `data-entering/exiting` 做入场动画 | NSH 的 `Dialog` / `Popover` / `Menu` / `Sheet` 自带平台最优的呈现方式（桌面浮层、手机 sheet） | 直接用 `nsh/base`，入场动画交给平台（对用户来说更像原生） |
| C-O2 | `AlertDialog` 在手机上渲染系统 alert（`UIAlertController`） | 系统 alert 不能套 HeroUI 的样式 | 演示用的是"紧凑 Dialog"（视觉复刻），真正的系统 alert 由 `nsh/base` 的 `AlertDialog` 负责，两者不混用 |
| C-O3 | `Toast` 三条叠放 + 下滑关闭（Sonner 风格） | `nsh/base` 的 Toast 三件套在 0.2.0 里还没有（nsh.dev 文档对应上游 main） | 用 `<Overlay>` + 每条一个入场 effect 实现（C-T1）。同时最多 3 条、4 秒消失、可点叉关闭；没有叠放与滑动手势 |
| C-O4 | `Tooltip` 默认 1500ms 延迟 | NSH 默认 500ms | 本 kit 用 500ms（更好试用），需要时传 `delay` |

---

## C-D 日期

| 编号 | 差异 | 原因 | 影响 / 可接受性 |
| --- | --- | --- | --- |
| C-D1 | React Aria 的日期引擎：按 locale 排月份名、支持多种日历系统、时区与夏令时 | NSH 没有等价的国际化日期引擎 | 用 JS `Date` + 中文月份名做格里高利历（C-D1）。视觉与交互（选日、翻月、区间）都在，缺多日历系统与时区 |
| C-D2 | `DateField` / `TimeField` 的分段输入有逐段跳焦与掩码 | 需要自己做焦点管理 | 三个/两个窄输入框表示分段，不做自动跳焦 |
| C-D3 | `Calendar` 的 `aspect-square` + 7 列网格用 CSS Grid | NSH 支持 grid，但这里的百分比格子更稳 | 用 `width: 100/7 %` + `aspectRatio: 1` 复刻 |

---

## C-C 颜色

| 编号 | 差异 | 原因 | 影响 / 可接受性 |
| --- | --- | --- | --- |
| C-C1 | React Aria 的 `Color` 对象做 RGB/HSL/HSV 互转、广色域（P3）、无障碍值播报 | NSH 没有颜色对象 | 本地实现 sRGB hex ↔ HSV（够实用），不支持 P3 与色彩空间元数据 |
| C-C2 | `ColorArea` 用 CSS 两层渐变叠加 | 换成 `<Canvas>` 画（两层渐变 + 手柄定位），结果一致 | 视觉等价；手柄拖动未实现（示例只展示与随值定位） |
| C-C3 | `ColorSlider` 的轨道两端有"半格"伪元素盖住圆角 | NSH 没有伪元素 | 简化成圆角轨道，拇指含 2pt 外扩。两端视觉略有差别 |
| C-C4 | `ColorSwatch` 的透明棋盘格用 `repeating-conic-gradient` | NSH 的 `backgroundImage` 支持 conic 渐变，但这里用两层 View 更稳 | 视觉一致 |

---

## C-X 引擎/写法差异（跨组件）

| 编号 | 差异 | 原因 | 影响 / 可接受性 |
| --- | --- | --- | --- |
| C-X1 | CSS `:hover` 伪类 | NSH 用 `hoverStyle`（原生悬停态，只在有指针的平台生效） | 等价；触屏上本来就没有 hover |
| C-X2 | CSS `transition-property` 可以是任意属性名 | NSH 只接受 Tailwind 风格的取值（`all` / `colors` / `transform` / `opacity` / `boxShadow` / `borderWidth`…） | 删掉了几个不支持的（`margin`、`width`）——少了那几处过渡，静态观感不变 |
| C-X3 | CSS `data-[state=…]:` 属性选择器 | NSH 的 Tailwind 变体不含 `data-*`（构建时报 `unknown class`） | 状态一律走 props（`checked` / `selected` / `open`），样式在 JS 里算 |
| C-X4 | `status-focused` / `status-disabled` 这类项目内 `@utility` | NSH 没有自定义 utility | focus ring 用 `ring` 类或 `outline*` 样式；disabled 用不透明度 + `disabled` 属性 |
| C-X5 | 裸字符串作为 children（`<Button>保存</Button>`） | NSH 只在 `<Text>` 里画文字 | `Button` / `Chip` / `Badge` 等组件内部把 string children 包一层 `Text`（见 C-T5 的修正说明） |

---

## C-V 预览外壳（不是 HeroUI 的组件）

| 编号 | 说明 |
| --- | --- |
| C-V1 | 顶栏的「移动端 / 平板 / 网页端 / 桌面端 / 自适应」切换是**本 kit 的调试器**，HeroUI 文档站没有。它把示例装进对应宽度的画框，内容按该宽度真实重排（不是缩放）。`frameWidth()` 提供这个宽度，示例的响应式判断都读它 |
| C-V2 | 侧栏分组（按钮 / 展示 / 表单 / 导航 / 浮层 / 日期 / 颜色 / 集合 / 数据）按 HeroUI 文档站的实际顺序归并而成；文档站是平铺 72 项，这里不含排版组（Typography / Link） |
| C-V3 | 每个示例页统一用 `Page` / `Example` / `Row` 版式（`src/gallery/Page.tsx`），没有文档站的 Copy Markdown / Figma / Storybook 外链与代码高亮块 |
| C-V4 | 侧栏（`NavList`）的滚动条是**自绘的常驻细条**，不是系统的滚动指示条 |

C-V4 展开：NSH 的 `<Scroll>` 自带指示条（`scrollbar` 默认 true），但它是 overlay 式的
——macOS 走 `NSScrollView` 的 `autohidesScrollers`，web 端也是滚一下、700ms 后淡出。
文档站的侧栏需要一条**一直在**的条，所以 `NavList` 关掉系统指示条（`scrollbar={false}`），
在 `Scroll` 外叠一个 4pt 宽、按 `onScroll` 的 `offset` / `contentSize` / `size` 算位置的
轨道 + 滑块：内容不溢出时滑块高度为 0（整条隐藏），隐藏时不接按下。代价是这条不能像
系统那样拖动（`pointerEvents="none"`），滚轮 / 触控板 / 手指拖动照旧。

---

## 已知但不打算修的

- **自定义 keyframe**（shimmer 扫光、scroll-driven 淡出）：NSH 的内置动画只有
  spin/ping/pulse/bounce。要用一模一样的要等上游支持自定义 keyframes。
- **颜色选择器的拖动**：`ColorArea` / `ColorSlider` 的把手是展示性的，拖动要接
  `PanResponder`（`nsh/gesture`），属于"再加一层"的活，没做。
- **Calendar 的多日历系统**（伊斯兰历、佛历等）与相对日期解析（"下周五"）。

## 变更记录

| 版本 | 变更 |
| --- | --- |
| v0.1.2 | 去掉排版组（Typography / Link）：侧栏不再列这两项，示例页删除（库里的 `Link` / `Heading` / `Paragraph` 组件保留） |
| v0.1.1 | 侧栏加自绘常驻滚动条（C-V4）；`NavList` 的高度改为 `flex: 1` + `minHeight: 0`，窄窗口抽屉导航同步修正 |
| v0.1.0 | 首次成文：72 个组件复刻完成，记录主题求值链路、5 类降级（toast / 日期引擎 / 颜色对象 / OTP / ScrollShadow）与跨组件写法差异 |
