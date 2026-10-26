# COMPAT —— `shared/ui` 的平台差异与已知取舍

> 本文件记录 `shared/ui`（NSH TSX 模块）当前的**已知差异**与**每一处刻意的实现取舍**，
> 供人工做视觉确认、供编码 agent 判断「这是 bug 还是有意为之」。
>
> 表里的每一条都是**当前状态**：`C-x` 是稳定编号，被 `docs/TESTING.md`、`docs/ROADMAP.md`
> 与源码注释引用，**不要重排或复用**；条目作废时标「已失效」而不是删行。
>
> 交付 UI 只有本目录的 NSH TSX（`nsh` 元素 + signals + Tailwind 类），
> **禁止** `react` / `react-dom` / DOM API（`ARCHITECTURE.md` §1.2 铁律 4）。

---

## 1. 写法约定（NSH 语义，改代码前必读）

这些不是取舍，是**必须遵守**的规则——违反即 bug（对应 C-28）：

| 规则 | 说明 |
| --- | --- |
| 组件体只运行一次 | Solid 式响应式：`function X(props)` 的函数体在挂载时跑一次，之后靠信号重跑派生值 |
| props **不得解构** | 解构会把响应式 getter 变成**快照**（`const { n } = props` 之后 `n` 永不更新）；动态值一律 `props.n` 或包成 accessor `const n = () => props.n` |
| 条件用 `<If when={…} else={…}>` | 不在 JSX 里写 `cond ? a : b`（切挂时间会错）；`when` 里必须**直接读信号**，先算成常量再传入同样只在挂载时求值一次 |
| 列表用 `<Each of={…} key={…}>` | NSH 的 `key` 只属于 `Each`，不是普通 prop |
| 副作用用 `effect(() => { … })` | 返回的函数即 cleanup |
| 按钮是 `View` + `onPress` + `role="button"` | NSH 没有 `button` 元素 |
| 输入是 `Input`（多行用 `multiline`） | 键盘行为由系统给 |
| 图标是 `Canvas` + `Path2D` | SVG path 数据由平台解析；几何数据在 `src/components/Icon.tsx` |
| 响应式断点 | `platform.idiom === "desktop"` + `windowSize()`（响应式访问器），不读 `matchMedia` |
| 存储 | `src/store.ts`（内存）；跨启动持久化归宿主 Adapter，见 C-6 / C-15 |

---

## 2. 已知差异

`约束` 列写的是「为什么不换成另一种做法」——多为 NSH 运行时或平台 API 的硬限制，
不是没做的事。**影响**列供人工确认是否接受。

| 编号 | 位置 | 当前实现 | 约束（为什么不换一种做法） | 影响 |
| --- | --- | --- | --- | --- |
| C-1 | 全局动画 | 自定义曲线一律用内置 `spin` / `ping` / `pulse` / `bounce` 近似 | NSH 只提供内置 keyframe，没有自定义 `@keyframes` 与贝塞尔控制点 | 入场与波形动画手感与自定义曲线不同 |
| C-2 | `ui.tsx` `GlassButton` | 只有按下态（按压缩放） | NSH 无 `:hover` 伪类，桌面悬停态无从表达 | 桌面端没有悬停放大反馈 |
| C-3 | `Chat` 录音波形 | 40 根 `pulse` 柱，按 `(i*97)%900ms` 递增延迟 | 同 C-1：无逐根相位偏移的自定义 keyframe | 波形是均匀脉动，不是呼吸感的错落 |
| C-4 | `Chat` 输入框 | 原生 `multiline` 输入 | 无 `scrollHeight` 可读，高度由系统决定 | 自动增高的时机由系统给，不受控 |
| C-5 | `Chat` 消息区 | 未加顶部淡出 | `mask-image: linear-gradient(...)` 在 NSH 的样式白名单外；`theme.fadeTopMask` 已备好样式但未套用 | 消息滚到顶部时没有渐隐过渡 |
| C-6 | 引导页「已完成」状态 | **限制已解除（2026-10-27 人工拍板）**：`src/store.ts` 改用 `nsh` 0.3 `Storage`（键值上限 5 MB、跨启动保留；实现仍在引擎/宿主侧，`ARCHITECTURE.md` §2.6 边界不变）。Home 的窗口布局（`bots.home.widgets`）同库持久 | **接口是异步的**：读不能在启动时同步拿——引导标记三态回填（读取中不渲染引导页，防闪）；布局先默认后回填。写入唯一拒绝路径是写满 5 MB | 引导页只出现一次，重开应用保留完成状态与首页布局 |
| C-7 | `Messages` `Typing` | `bounce` + 150ms 递增延迟 | 同 C-1 | 三点上下跳动，接近但非同一曲线 |
| C-8 | `Chat` 附件菜单 | 只做菜单本身 | 无全屏 `fixed inset-0` 遮罩层可用于「点击外部关闭」；需再点一次 Add 收起 | 多一次点击才能关闭菜单 |
| C-9 | `desktop` 断点 | `isDesktop() && windowSize().width >= 768` | NSH 无 `md:` 媒体查询；`isDesktop` = `platform.idiom === "desktop"` | 平板横屏等中间形态的分栏判定可能与纯宽度断点不同 |
| C-10 | `Sidebar` 更多菜单 | `onLongPress`（触屏与桌面都可用），菜单**锚定在该行内部** | NSH 无右键 API，也没有指针绝对坐标 | 菜单位置在该行内，不在指针处；功能一致 |
| C-11 | `Sidebar` 行内的 More 按钮 | 桌面端常显 | 无 `group-hover` 语义（同 C-2） | 桌面端多一个常驻按钮 |
| C-12 | `NewBotDialog` / `SettingsDialog` | **桌面端是宿主原生 `NSWindow`**（`apps/desktop/src/dialogs.rs`，内容 = `DialogsSettings.tsx` / `DialogsNewBot.tsx` 编译的 bundle，独立引擎实例）；关闭 = 系统关闭 / Escape（`nsh/keymap`）/ 卡片 ✕；主窗 ↔ 弹窗经 `src/dialoghost.tsx` ↔ `src/dialui.tsx` 同步状态（宿主零业务判定）。移动端仍是主窗内的底部弹层 | 窗口该有的东西（系统标题栏、原生关闭按钮、可拖动、独立聚焦、窗口层级）只有平台能给；Escape 走 `nsh/keymap` 而非 `window` keydown；底部安全区用固定 padding，真实安全区归宿主壳 | 桌面端是独立原生窗口，没有半透明遮罩层；移动端形态不变 |
| C-13 | `Onboarding` 视觉层 | 构图静态（入场动画用内置近似）；`Fit` 用 `onLayout` + signal | 自定义 keyframe 与 ResizeObserver 都不是 NSH 能力（同 C-1） | 首屏少了漂浮/入场手感 |
| C-14 | `Home` 网格 | 断点 768 / 1280pt（`windowSize()`）；容器查询按窗口宽度近似；**排序只有箭头，没有拖拽**；编辑态是静态叠加 | NSH 无 HTML5 拖拽排序、无 `anim-jiggle`、无真容器查询 | 宽窗口下分栏可能与按容器宽度的结果不同；排序只能用箭头 |
| C-15 | `Home` 布局持久化 | `src/store.ts` 内存 | 同 C-6 | 重开应用恢复默认布局 |
| C-16 | `Settings` 分组分隔线 | `Row` 的 `divider` 属性显式声明 | 无 CSS `divide-y` 相邻兄弟选择器 | 视觉一致，写法不同 |
| C-17 | `ComputerModal` | **组件已删除（2026-10-23）** | mock 移除后 `openComputer` 无入口，休眠代码顺手清掉 | 组件不存在；待桌面「电脑画面」有真实入口时按 C-25 的模式重做 |
| C-18 | `ComputerScreen` 壁纸 | Canvas 复刻：颗粒与模糊省略；渐变按路径包围盒换算为用户空间（色标一致） | 无 SVG 滤镜（`feTurbulence` / `feGaussianBlur`）；渐变的 objectBoundingBox 坐标语义需手工换算 | 天空无噪点，山体边缘更锐 |
| C-19 | `GenUI` 地图 | Canvas 逐路径复刻（字距省略）；路线静态；聚焦只高亮不滚动 | 无 SVG `<text>` letter-spacing、无 `animateMotion`、无 `anim-dash`；`ref` 无偏移查询 API | 地图静态；选中钉子不带动横条滚动 |
| C-20 | `GenUI` Directions 按钮 | 静态按钮 | NSH 无外链 API（`<a target="_blank">` 不存在）；宿主壳接入后才能替换为系统打开 | 点击无跳转 |
| C-21 | 等宽字体（`PrCard` / `DeployCard`） | `fontFamily: "monospace"` 泛型族 | 无 Tailwind `font-mono` 的具体字族栈 | 字形取决于平台等宽字体 |
| C-22 | 进度条宽度过渡 | `transitionProperty: "all"` | 运行时的 `transitionProperty` 白名单不含 `width`（`nsh trace` 已确认不再告警） | 宽度变化可能瞬时完成，不插值 |
| C-23 | `Sidebar` 顶行 / `Onboarding` 视觉层 | 不画窗口装饰；窗口装饰一律用系统原生的，顶行只保留 Home/New 按钮 | 自制红黄绿灯与系统原生灯并存会露出两套 | 不再出现自制窗口装饰 |
| C-24 | 桌面窗口装饰 | `Window.setTitleBar("hidden", 52)`：无系统标题栏（标题文字一并隐藏），**原生红绿灯保留**；52pt = AppKit 统一工具栏标题栏高度（`NSToolbar` + `.unified`），灯中心 26pt；窗口必须**同时挂空 unified 工具栏** | 第二个参数不是「随便报一个高度」——nsh 按它**垂直居中红绿灯**，报 60 会让中心落到 30pt、灯明显偏低。不挂空工具栏时 AppKit 按裸标题栏（32pt / 中心 16pt）重排灯，nsh 的 frame 观察者再拉回 26pt，双击缩放时两边来回拉扯 = 红绿灯抖动（人工报告 2026-10-22） | 窗口顶部无标题文字；红绿灯在系统标准位置；双击缩放全程不抖动；窗口移动靠 Sidebar 顶行 / Onboarding 头部拖拽（`windowDrag`） |
| C-25 | Tasks 页「本机任务（pally CLI）」段 | 宿主桥（`src/bridge.tsx` + 宿主原生 `PallyBridge` 组件）推快照后显示真实 CLI 任务；`waiting_approval` 行带「审批」按钮（转发宿主打开**原生**确认）；CLI 未连接时整段不显示 | 该段的数据只可能来自 CLI，无 mock 兜底（见 C-26） | CLI 不在时整段消失，不是空状态卡片 |
| C-26 | 演示数据 | **全部移除**（`data.ts` 907→348 行）：应用从空状态起步，Bot 由用户创建，任务/审批的真实状态来自宿主桥；引导页头像装饰保留为 `ONBOARDING_LOOKS` 素材（纯外观）；`USER` 为中性本机身份；`INITIAL_CONNECTIONS` 默认全未连接 | 放了 mock 就会被当成真实状态（`README.md` 边界 5：不放演示数据，无数据时显示空状态） | 首次启动看到的是空状态；剧情类界面（`Computer*` 等）组件保留但无入口（休眠） |
| C-27 | Onboarding「一键导入模型」独立步骤（P0.13） | 第 3 步（连接应用之后、建 bot 之前）：列出本机 pi / OpenCode / Codex 已配置的模型（来源 · provider · 模型 · 端点），点「导入」经宿主桥应用（密钥直入 Keychain）；桥未连时只显示提示文案、不扫不导；无密钥候选时主按钮显示「Skip — configure later」。第 2 步是纯应用连接；`Visual` 有第 4 幅构图（深色模型卡 + 来源行 + Keychain 提示浮层，示意行 `IMPORT_SOURCES` 为纯素材非数据） | BYOK 口径（ADR-0001）：Key 由用户自带，导入只是搬运，不做业务判定 | 引导页多一步；桥不连时该步不可完成，只能跳过 |
| C-28 | 响应式写法 | 见 §1：组件体只跑一次、props 不得解构、条件用 `<If>`、列表用 `<Each>` | NSH 是 Solid 式响应式，不是 React 的「每次渲染重新调用」 | 曾导致「点创建 bot 无反应」（`if (!onboarded())` 与 `const bot = activeBot()` 只在挂载时求值一次）。**新接动态数据时先查本条** |
| C-29 | 顶栏按钮材质（P0.14 平台分流） | 宿主注册了原生玻璃按钮（macOS 26+，`NSButton` + `NSBezelStyleGlass` 系统液态玻璃 + 锁浅色外观；`apps/desktop/src/glass.rs`）就用原生材质，否则（老系统 / iOS / Android / Web / 未注册组件的宿主）用 `GlassButton`。由 `src/nativeui.tsx` 的 `BarButton` 统一分流，能力探针 `PallyGlassCapability` 收到 `ready` 才切换。**圆角**：bezel 底圆角是系统按内容测量的固定几何，40pt 这类显式方形 frame 会画成圆角方块，所以按钮是 `NSButton` 派生类 `PallyGlassButtonView`，在 `setFrame:` 里把 layer 圆角压到半高（icon-only 正圆、带文字胶囊同一公式）。模块给的显式 `width`/`height` 优先于宿主上报的 `fittingSize` | AppKit 没给玻璃 bezel 留圆角口子（`NSButton` 无公开 cornerRadius），只能压自己的 layer。历史：2026-10-22 曾用 `NSGlassEffectView` + 不透明白 tint 自拼白玻璃，tint 把材质盖死只剩白塑料感（2026-10-23 人工反馈「丑」），改回系统玻璃；深色外观下的黑玻璃由锁浅色外观解决（顶栏只有浅色一套）。深色主操作（Home 的「Done」）没有原生对应物，一律留在 `GlassButton` | macOS 26+ 顶栏按钮是**系统液态玻璃**（浅色外观）的正圆/胶囊；老系统与 `nsh run` 的开发宿主回落 TSX 近似 |
| C-30 | 隐形宿主组件的挂载位置 | `PallyBridgeView` 与 `GlassCapabilityView` 必须挂在 `onboarded()` 分支**外面**（App 根部） | 挂在分支内部的话，首启时界面直接进 Onboarding，组件根本不挂载：桥不轮询 → `bridgeOnline` 恒 false → 引导页「一键导入模型」卡永远只有提示文案、自动扫描不触发；玻璃按钮探针同理收不到 `ready` | 首启引导页也能收到快照与能力事件；主界面挂载后的行为不变。**新加隐形宿主组件时同样挂在根部** |
| C-31 | 界面语言 | 全部用户可见文案为简体中文（引导页、聊天、消息卡、GenUI 卡、设置、侧栏、任务页、Home 组件、`data.ts` 模板与 scope 描述、`theme.ts` 状态标签）；desktop 菜单栏、CLI 表头同步 | 产品面向中文用户（人工指示 2026-10-22）。产品名（pally / pi / OpenCode / Codex / Gmail 等 App 名）与协议值（状态枚举、事件名、图标名）保持原文；`ComputerScreen` 账号表的「扩张中」信号列与样式判断联动；`USER` 姓名为「你」 | 新增文案一律中文；产品名与协议值不译。视觉验收按本条人工过 |
| C-32 | 设置页开关控件（P0.14 平台分流） | **已被人工指示覆盖（2026-10-26）**：UI 全部换组件画廊的 Kit 套件，设置开关改为 Kit Switch（`Settings.tsx`），`BarSwitch` 不再被设置页使用。原定案：macOS 上是系统控件 `NSSwitch`（宿主组件 `PallyNativeSwitch`），形状与自绘版不同是有意的 | 开关本就是每台 Mac 的样子，系统控件自带材质、惯性动画与 VoiceOver 的 AXSwitch 语义 | 原「形状跟系统走」让位于「全应用统一 Kit 视觉」；要回退在此处恢复 |
| C-33 | 发送键 prominent 玻璃（P0.16） | 苹果平台用**系统 prominent 玻璃**（强调色 tint），由 `src/nativeui.tsx` 的 `SendButton` 按玻璃探针分流：iOS 26+ 是 `PallyProminentGlassButton`（`apps/mobile/Pally/ProminentGlassButtonComponent.swift`，`UIButton.Configuration.prominentGlass`，SF Symbols `stop.fill`/`arrow.up`/`mic.fill`）；macOS 26+ 是同名组件（`apps/desktop/src/glass.rs`，`NSGlassEffectView` + `tintColor = controlAccentColor` + 内嵌无边框 `NSButton` 自组）。其它平台是自绘胶囊。三态由 `symbol` prop 传符号名，`disabled`（无内容且未录音）原生侧压暗 | AppKit **没有** prominent 档：`NSGlassEffectViewStyle` 只有 Regular/Clear、`NSBezelStyleGlass` 只有一档。故按《Adopting Liquid Glass》的自定义视图路线自组，语义与 iOS 的 `toolbarItem.style = .prominent` 一致 | 苹果平台发送键是**强调色玻璃**（跟随系统强调色，深浅外观都是系统配的可读色），不是黑胶囊；其它平台不变 |

---

## 3. 边界纪律（改代码时必须保持）

1. **本模块不含业务判定**：风险等级、该不该执行、任务状态都由 `pally` CLI 决定
   （`ARCHITECTURE.md` §1.2 铁律 1）。`Messages.tsx` 的审批卡只是展示与收集意图。
2. **高风险界面不进 TSX 沙箱（P0.11 已落地）**：审批决定与密钥输入由**宿主原生组件**
   采集与发起——desktop 的菜单「审批…」/「密钥设置…」（`apps/desktop/src/panels.rs`），
   iOS 的原生 `ApprovalsViewController` / `SecretsViewController`；
   R3 二次认证也是原生采集（macOS 安全输入 / iOS LocalAuthentication）。
   `ApprovalCard` 的按钮只允许**转发宿主打开原生确认**，不得在模块内直接调 `approval.*`。
3. **`approval.*` / `secret.*` 对模块三重不可达**：
   ① 宿主 `grantCapabilities` 无 loopback 网络（两份 grant 一致）；
   ② CLI IPC 对这些接口要求 `x-pally-native: 1`（缺头返回 `native_only`）；
   ③ 契约层面注释为原生专用（`apps/cli/src/api/`）。
4. **类型来自 `apps/cli/src/api/`**：`pally contract` 打印的 TS 声明是唯一真源，
   不得在本模块手写同名类型。
5. **不放 mock 演示数据**（见 C-26）：真实状态一律经宿主桥来自 CLI，无数据时显示空状态。
6. **禁止** `react` / `react-dom` / DOM API / `localStorage`。

---

## 4. nsh 0.2.0 升级的机械改名（2026-10-24）

仓库从 nsh `0.1.1` 升到 `0.2.0`（见 `docs/TECH_STACK.md` §7 与
`docs/adr/ADR-0003`）。上游在这一版把 React Native 风格的 API 换成了自己的名字，
本模块按官方迁移表逐项改名，**没有视觉变化**：

| 0.1.1 | 0.2.0 | 说明 |
| --- | --- | --- |
| `accessibilityRole=` | `role=` | 无障碍角色 |
| `onLayout={(e) => e.width}` | `onLayout={(bounds) => bounds.size.width}` | 事件载荷变成带 origin/size 的 `Bounds` |
| `onChangeText=` / `onSubmitEditing=` | `onChange=` / `onSubmit=` | `onSubmit` 收到 `{ text }` |
| `secureTextEntry` | `masked` | 密码输入 |
| `editable={false}` | `readonly` | 只读字段 |
| `placeholderTextColor=` | `style.placeholderColor` | 占位符颜色进了 `TextStyle` |
| `contentContainerStyle=` | `contentStyle=`（Scroll） | 列表内容容器 |
| `showsIndicator={false}` | `scrollbar={false}` | 滚动条 |
| `Platform.isDesktop` | `platform.idiom === "desktop"` | `nsh/device` 的 `Platform` 被移除 |
| `Clipboard.setString()` | `Clipboard.writeText()` | 变成异步 |
| `import type { LayoutEvent }` | `import type { Bounds }` | 布局事件类型 |

另外三处非改名，是 0.2.0 的语义变化：

- **`<View>` 里的裸文本被拒**（构建报 `text in <View> is not shown`）。
  `Onboarding.tsx` 里有一处 `</Text>                </View>` 同行尾随空白被当成文本节点，
  断开成两行即修复。
- **`nsh check` 现在会跑 TS 7**，`tsconfig.json` 改成 `extends: "./.nsh/tsconfig.json"`
  （生成物），自己的 `include` 只留源码。
- **`apps/desktop/build.rs` 增加版本闸门**：`nsh --version` 不是 `0.2.0` 就直接
  构建失败。原因：bundle 的字节码与运行时版本绑定，而 build.rs 之前直接调 PATH 上的
  `nsh`——本机 PATH 里还是 Homebrew 的 0.1.1，它会静默把 `shared/ui/.nsh/types`
  重写成 0.1.1 的类型（踩过）。现在用 `NSH=/path/to/nsh` 或 PATH 里的正确版本。

---

## 5. nsh 0.3.0 升级的机械改名（2026-10-26）

仓库从 nsh `0.2.0` 升到 `0.3.0`（CLI、`nsh-engine` / `nsh-platform-macos`、iOS
`NativeShell.xcframework` 三处同版本，锁点见 `docs/TECH_STACK.md` §7）。0.3.0 上游
给每个 API 一个家（官方明说「not a frozen compatibility release」），本仓库涉及的全是
**import 路径搬家，没有行为变化**：

| 0.2.0 | 0.3.0 | 说明 |
| --- | --- | --- |
| `nsh/native`、`nsh/canvas`、`nsh/image`、`nsh/device`、`nsh/keymap`、`nsh/animated`、`nsh/gesture`、`nsh/clipboard` | `nsh` | 子路径模块并入主模块：`nativeComponent` / `Canvas`、`Path2D` / `Image` / `platform`、`windowSize` / `keymap` / `createAnimatedValue`、`Easing` / `PanResponder` / `Clipboard` 全在 `nsh` |
| `import { Input } from "nsh"` | `from "nsh/base"` | `Input` / `InputProps` 归 `nsh/base` |

另两处非改名的 0.3.0 变化：

- **`SafeAreaView` 移除**（0.3 用样式 `env(safe-area-inset-*)` 表达安全区）：画廊
  `apps/components/App.tsx` 的 import 本就未使用，直接删除；`shared/ui` 无使用。
- **`Tooltip` 改收元素**（不再收字符串）：画廊 `KitTooltip` 本就按元素实现
  （`content: JSX.Element`），无需改动。

---

## 6. 变更记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| v0.1.0 | 2026-10-22 | 初版：1:1 移植对照表（C-1…C-24），人工视觉过关 |
| v0.2.0 | 2026-10-24 | 交付增量与平台分流补入（C-25…C-33）；nsh 0.2.0 改名表 |
| v0.3.0 | 2026-10-24 | **改版**：不再以已删除的上游原型为对照轴——表头改为「当前实现 / 约束 / 影响」；§1 换成必须遵守的 NSH 写法约定；§3 加「不放 mock 数据」；§5 逐文件移植台账删除（已无意义）。C 编号全部保留，docs 引用不变。C-29 补记 `PallyGlassButtonView` 的圆角修正 |
| v0.4.0 | 2026-10-26 | NSH 0.3.0 升级：§5 机械改名表（子路径并入 `nsh` 主模块、`Input` 归 `nsh/base`）；C-6 更新（0.3 起导出 `Storage`，尚未采用） | — |
| v0.5.0 | 2026-10-26 | **人工指示：主 app UI 全部换组件画廊的 Kit 套件**——`ui.tsx` 基座改为 Kit 适配层（Btn→StyledButton、Pill→Chip、Card→Kit Card，五个页面 79 处调用点自动切换）；Settings 整页换 Kit（Switch/ToggleButton/Track/Avatar/StyledButton/Badge，C-32 随之覆盖）；NewBotDialog 换 Kit Input/FieldLabel/StyledButton/CloseButton；Sidebar 搜索框换 Kit SearchField；`apps/components` 提炼导出 `Track`。bot 外形选择器与玻璃 chrome 保留自绘（专属语义） | — |
| v0.6.0 | 2026-10-27 | **采用 `nsh` 0.3 `Storage`（人工拍板）**：`store.ts` 内存版 → `Storage` 薄封装（接口变异步）；C-6 限制解除（引导标记、Home 布局跨启动保留），读取点改为异步回填（App 引导标记三态防闪、Home 布局默认+回填） | — |
