# COMPAT —— `shared/ui`（NSH TSX）与原设计稿（React 原型）的对照表

> 本表对照的**上游设计稿**（`apps/design`，React 19 + Vite 原型）已于
> 2026-10-23 整体移除——它的使命（布局/交互验证、1:1 移植基准）已完成，
> 原文在 git 历史（`apps/design` 路径，~9fe8119 起）。交付 UI 只有
> `shared/ui`：NSH TSX 模块（`nsh` 元素 + signals + Tailwind 类），
> **禁止** `react`/`react-dom`/DOM API（`ARCHITECTURE.md` §1.2 铁律 4）。
> 表中「设计稿」一律指 git 历史里的那份原型。

本文件记录 1:1 移植的**逐项状态**与**每一处刻意的差异**，供人工做视觉过关。

---

## 1. 映射规则（机械部分）

| React / DOM（设计稿） | NSH（交付） | 说明 |
| --- | --- | --- |
| `div` / `section` / `nav` | `View` | Taffy flexbox，`style` 或 Tailwind `class` |
| `span` / `p` / `h1..h4` | `Text` | 嵌套 `Text` 是同一段的 span |
| `button` | `View` + `onPress` + `role="button"` | NSH 没有 button 元素 |
| `textarea` / `input` | `Input`（`multiline`） | 原生输入，键盘行为由系统给 |
| `img` | `Image`（设计稿里用 `<Scaled>` 包 ComputerScreen） | 未移植的界面见 §3 |
| `svg` + `path` | `Canvas` + `Path2D`（SVG path 数据由平台解析） | 几何数据逐条照抄，形状一致 |
| `useState` | `signal(v)` → `v()` / `v.set` / `v.update` | |
| `useEffect` | `effect(() => { … })` | 返回的函数即 cleanup |
| `useMemo` / `useCallback` | 普通函数 / `computed` | 本模块里直接算，够快 |
| `.map()` + `key=` | `<Each of={…} key={…}>` | NSH 的 `key` 只属于 `Each` |
| `useSyncExternalStore` + `matchMedia` | `platform.idiom === "desktop"` + `windowSize()` | `windowSize()` 是响应式访问器 |
| `localStorage` | `src/store.ts`（内存） | 跨启动持久化归宿主 Adapter，见 §2 |
| `@keyframes`（index.css） | 内置 `spin` / `ping` / `pulse` / `bounce` | 自定义曲线未复刻，见 §2 |
| `.glass` / `.glass-dark` / `.glass-pressed` | `src/theme.ts` 的内联等价样式 | 含 `::before` 径向高光（子 View） |

---

## 2. 已知差异（需要人工视觉确认）

| 编号 | 位置 | 设计稿 | 交付实现 | 影响 |
| --- | --- | --- | --- | --- |
| C-1 | 全局 | `index.css` 的 13 个自定义 keyframe（`msg-in`/`pop`/`wave`/`scan`/`botcursor`/`dash`/`caret`/`ring`/`jiggle`…） | 用内置 `spin`/`ping`/`pulse`/`bounce` 近似 | 入场与波形动画手感不同 |
| C-2 | `ui.tsx` `GlassButton` | `:hover` 放大 1.05、`:active` 缩到 0.94 | 只有按下态（NSH 无 hover 伪类） | 桌面悬停反馈缺失 |
| C-3 | `Chat` 录音波形 | 40 根自定义 `wave` 柱，逐根相位偏移 | 40 根 `pulse` 柱，按 `(i*97)%900ms` 延迟 | 波形不是设计稿的呼吸感 |
| C-4 | `Chat` 输入框 | `textarea` + `scrollHeight` 自动增高（上限 160px） | 原生 `multiline` 输入 | 增高时机由系统决定 |
| C-5 | `Chat` 消息区 | `[mask-image:linear-gradient(...)]` 顶部淡出 | 未加遮罩（`theme.fadeTopMask` 已备好样式，未套用） | 顶部渐隐缺失 |
| C-6 | 引导页状态 | `localStorage` 跨启动记住"已完成" | `src/store.ts` 只在本次运行内保留 | 重开应用会再次显示引导 |
| C-7 | `Messages` `Typing` | `.anim-typing` 三点上下位移 | `bounce` + 150ms 递增延迟 | 位移方向为上下跳动，接近但非同一曲线 |
| C-8 | `Chat` 附件菜单遮罩 | 全屏 `fixed inset-0` 点击关闭 | 只做菜单本身（点击外部关闭未实现） | 需点一次 Add 收起 |
| C-9 | `desktop` 断点 | `md:` = `(min-width: 48rem)` | `isDesktop() && windowSize().width >= 768`（`isDesktop` = `platform.idiom === "desktop"`） | 平板横屏可能与设计稿不同 |
| C-10 | `Sidebar` 更多菜单 | 右键（`onContextMenu`）或 450ms 长按，菜单 `fixed` 定位到指针处 | `onLongPress`（触屏与桌面都可用；NSH 无右键 API），菜单**锚定在该行内部** | 菜单位置不同，功能一致 |
| C-11 | `Sidebar` 行内的 More 按钮 | `md:group-hover:opacity-100`（悬停才出现） | 桌面端常显 | 桌面端多一个常驻按钮 |
| C-12 | `NewBotDialog` / `SettingsDialog` | Escape 关闭走 `window` keydown；底部安全区 `env(safe-area-inset-bottom)` | Escape 走 `nsh/keymap`（移动端无键盘自然不触发）；安全区用固定 padding，真实安全区归宿主壳。**桌面端弹窗窗口整体原生化（2026-10-23 人工指示，P0.15）**：设置 / 新建 bot 不再是主窗内的遮罩卡片，而是宿主原生 `NSWindow` + 独立引擎实例（`apps/desktop/src/dialogs.rs`，内容 = `DialogsSettings.tsx` / `DialogsNewBot.tsx` 编译的 bundle）；关闭 = 系统关闭按钮 / Escape（keymap）/ 卡片 ✕（关窗命令）；主窗与 dialog 窗经 `src/dialoghost.tsx` ↔ `src/dialui.tsx` 两个宿主桥同步状态（快照外发 / 补丁回写，宿主零业务判定）。遮罩与居中定位、`zIndex`、阴影都由窗口系统接管，设计稿的弹窗卡片样式不再出现在桌面 | 桌面是独立原生窗口（系统标题栏、可拖动、与主窗独立聚焦）；遮罩半透明层不复存在；移动端仍是主窗内的底部弹层（原样） |
| C-13 | `Onboarding` 视觉层 | `anim-float`（漂浮）/ `anim-msg` / `anim-pop` / `anim-fade` 入场动画；`Fit` 用 ResizeObserver | 自定义 keyframe 未复刻（同 C-1），构图静态；`Fit` 用 `onLayout` + signal | 首屏少了漂浮/入场手感 |
| C-14 | `Home` 网格 | `md:`/`xl:` 断点 + 容器查询（`@xl/@2xl/@3xl/@4xl:grid-cols-*`）；HTML5 拖拽排序；`anim-jiggle` 编辑抖动 | 断点 768/1280pt（`windowSize()`）；容器查询按窗口宽度近似；**拖拽移除，仅剩箭头排序**；编辑态静态 + 遮罩 | 宽窗口下分栏可能与设计稿不同；排序只能用箭头 |
| C-15 | `Home` 布局持久化 | `localStorage` 跨启动保留 | `src/store.ts` 内存（同 C-6，归宿主 Adapter） | 重开应用恢复默认布局 |
| C-16 | `Settings` 分组分隔线 | `divide-y`（首行自动无线） | `Row` 的 `divider` 属性显式声明 | 视觉一致，实现不同 |
| C-17 | `ComputerModal` 鼠标光标 | 控制态隐藏系统光标 + `onPointerMove` 自绘「You」光标 | NSH 无指针移动 API：保留系统光标，自绘光标省略。**组件已删除（2026-10-23）**：mock 移除后 `openComputer` 无入口（C-26 的休眠代码），P0.15 顺手清掉；设计稿原样保留，待桌面「电脑画面」有真实入口时按 C-25 模式重做 | （组件不存在了） |
| C-18 | `ComputerScreen` 壁纸 | SVG `feTurbulence` 颗粒 + `feGaussianBlur` 山体软化；渐变为 objectBoundingBox 坐标 | Canvas 复刻：颗粒与模糊省略；渐变按路径包围盒换算为用户空间（色标一致） | 天空无噪点，山体边缘更锐 |
| C-19 | `GenUI` 地图 | SVG `<text>`（letter-spacing）、`animateMotion` 行驶小车、`anim-dash` 流动虚线、酒店横条聚焦自动滚动 | Canvas 逐路径复刻（字距省略）；小车与虚线流动省略（静态路线）；聚焦只高亮不滚动（`ref` 无偏移查询） | 地图静态；选钉子不带动横条 |
| C-20 | `GenUI` Directions 按钮 | `<a target="_blank">` 打开 Google 地图 | NSH 无外链 API：静态按钮，宿主壳接入后替换为系统打开 | 点击无跳转 |
| C-21 | 等宽字体（`PrCard` / `DeployCard`） | Tailwind `font-mono` | `fontFamily: "monospace"` 泛型族，由平台解析 | 字形取决于平台等宽字体 |
| C-22 | 进度条宽度过渡 | `transition-[width]` | 运行时 `transitionProperty` 白名单不含 `width`，改 `"all"`（是否插值由运行时决定，`nsh trace` 已确认不再告警） | 宽度变化可能瞬时完成 |
| C-23 | `Sidebar` 顶行 / `Onboarding` 视觉层 | 画假 macOS 窗口装饰（红黄绿灯 + 「桌面标题栏」行）模拟浏览器演示环境 | 整体删除：窗口装饰一律用系统原生的，顶行只保留 Home/New 按钮 | 不再出现自制窗口装饰 |
| C-24 | 桌面窗口装饰 | 浏览器原型无窗口概念 | `Window.setTitleBar("hidden", 52)`：无系统标题栏（标题文字一并隐藏），**原生红绿灯保留**。第二个参数不是「随便报一个高度」——nsh 按它**垂直居中红绿灯**，报多少中心就落在窗口顶下方一半处。52pt = AppKit 统一工具栏（`NSToolbar` + `.unified`）的标题栏高度，中心 26pt，与 Finder / 备忘录一致（曾误报 60 → 中心 30pt，红绿灯明显偏低）。**窗口必须同时挂空 unified 工具栏**（宿主 `build_main_window`，2026-10-22）：AppKit 原生就把标题栏撑到 52pt、灯中心 26pt，与 nsh 的居中目标重合；否则双击缩放的动画边界上 AppKit 会按裸标题栏（32pt/中心 16pt）重排红绿灯、nsh 的 frame 观察者再拉回 26pt，两边来回拉扯 = 红绿灯抖动（人工报告 2026-10-22）。Sidebar 顶行同为 52pt，按钮与红绿灯同轴；拖拽区为 Sidebar 顶行与 Onboarding 头部（`windowDrag`） | 窗口顶部无标题文字；红绿灯回到系统标准位置；双击缩放全程红绿灯不动；窗口移动靠顶行/头部拖拽 |
| C-25 | Tasks 页「本机任务（pally CLI）」段（P0.9 联调增量） | 设计稿没有这一段 | 宿主桥（`src/bridge.tsx` + 宿主原生 `PallyBridge` 组件）推快照后显示真实 CLI 任务；`waiting_approval` 行带「审批」按钮（转发宿主打开**原生**确认）；CLI 未连接时整段不显示 | 设计稿之外的新增 UI；其余界面仍是 1:1 |
| C-26 | 演示数据移除（视觉过关后，人工指示） | 设计稿带整套演示剧情（Sales/Engineer/Trip 等 8 个假 Bot、假消息、假审批、假部署日志） | **mock 全部移除**（`data.ts` 907→348 行）：应用从空状态起步，Bot 由用户创建，任务/审批的真实状态来自宿主桥；引导页头像装饰保留为 `ONBOARDING_LOOKS` 素材（纯外观）；`USER` 改为中性本机身份；`INITIAL_CONNECTIONS` 默认全未连接；`TRANSCRIPTS`/`APP_USAGE` 移除并换中性文案。Home 的音乐挂件等静态设计部件保留 | 视觉与设计稿的差异以「无数据时的空状态」为主；剧情类界面（Computer* 等）组件保留但无入口（休眠） |
| C-27 | Onboarding「一键导入模型」独立步骤（P0.13 增量；原第 2 步卡，2026-10-22 人工指示拆出） | 设计稿没有 | 第 3 步（连接应用之后、建 bot 之前）：列出本机 pi / OpenCode / Codex 已配置的模型（来源 · provider · 模型 · 端点），点「导入」经宿主桥应用（密钥直入 Keychain）；桥未连时显示提示文案、不扫不导；无密钥候选时主按钮显示「Skip — configure later」。第 2 步恢复纯应用连接；Visual 新增第 4 幅构图（深色模型卡 + 来源行 + Keychain 提示浮层，示意行 `IMPORT_SOURCES` 为纯素材非数据） | 设计稿之外的新增 UI（自带模型 Key，BYOK 口径，ADR-0001） |
| C-28 | 响应式写法：props 不得解构（NSH 语义差异，2026-10-22） | 设计稿是 React：`function X({ a, b })` 每次渲染重新调用，解构无副作用 | NSH 的组件体**只运行一次**（Solid 式），解构 props 会把响应式 getter 变成**快照**。因此：① 组件签名用 `function X(props)`，动态值一律 `props.x`（或包成 accessor `const x = () => props.x`）；② 顶层条件用 `<If when={…} else={…}>`，列表用 `<Each of={…}>`；③ JSX 里的条件/派生值必须是 accessor（`{cond() && …}`）。**`<If when>` 里必须直接读信号**：`const n = sig()` 先算成常量再传进 `when`，同样只在挂载时求值一次 | 曾导致「点创建 bot 无反应」：`App.tsx` 的 `if (!onboarded())` 与 `const bot = activeBot()` 只在挂载时求值一次。已修 `App.tsx` / `Sidebar` / `Home` / `Chat` / `Tasks` / `nativeui.tsx`；其余组件如接动态数据需按同规则改 |
| C-29 | 顶栏按钮材质（P0.14 平台分流；2026-10-23 人工反馈改系统玻璃） | 设计稿 `.glass` 是 CSS 复刻（半透明渐变 + 内阴影 + `backdrop-filter`），icon-only 是 `size`×`size` 的**正圆** | 顶栏按钮按平台分流：宿主注册了原生玻璃按钮（macOS 26+，`NSButton` + `NSBezelStyleGlass` 系统液态玻璃 + 锁浅色外观——Apple《Adopting Liquid Glass》给按钮的官方路线；`apps/desktop/src/glass.rs`）就用原生材质，否则（老系统 / iOS / Android / Web / 未注册组件的宿主）仍是 `GlassButton`。由 `src/nativeui.tsx` 的 `BarButton` 统一分流，能力探针 `PallyGlassCapability` 收到 `ready` 才切换。**几何交给系统**：玻璃 bezel 的圆角由 AppKit 按内容尺寸画（icon-only 接近正圆、带文字是胶囊），模块给的显式 `width`/`height`（设计稿 `size`）优先于宿主上报的 `fittingSize`。曾按 2026-10-22 指示改 `NSGlassEffectView` + 不透明白 tint 自拼白玻璃——tint 把材质盖死只剩白塑料感（2026-10-23 人工反馈「丑」），改回系统玻璃；深色外观下黑玻璃的问题由锁浅色外观解决（顶栏设计稿只有浅色一套）。深色主操作（Home 的「Done」）没有原生对应物，一律留在 `GlassButton` | macOS 26+ 顶栏按钮是**系统液态玻璃**（浅色外观）的正圆/胶囊；圆角与设计稿的正圆/胶囊一致但精确几何由系统画 |
| C-30 | 隐形宿主组件的挂载位置（2026-10-22） | 设计稿没有宿主组件概念 | `PallyBridgeView` 与 `GlassCapabilityView` 必须挂在 `onboarded()` 分支**外面**（App 根部）：首启时界面直接进 Onboarding，挂在分支内部的话组件根本不挂载——桥不轮询 → `bridgeOnline` 恒 false → 引导页「一键导入模型」卡永远只有提示文案、自动扫描不触发；玻璃按钮探针同理收不到 `ready` | 首启引导页也能收到快照与能力事件；主界面挂载后的行为不变 |
| C-31 | 全量中文化（2026-10-22 人工指示） | 设计稿全部界面文案是英文 | `shared/ui` 全部用户可见文案（引导页、聊天、消息卡、GenUI 卡、设置、侧栏、任务页、Home 组件、data.ts 模板与 scope 描述、theme.ts 状态标签）整体译为简体中文；desktop 菜单栏、CLI 表头同步。产品名（pally / pi / OpenCode / Codex / Gmail 等 App 名）与协议值（状态枚举、事件名、图标名）保持原文；`ComputerScreen` 账号表的「扩张中」信号列与样式判断联动改值；`USER` 姓名改「你」 | 界面与设计稿逐字不同、布局不变；视觉验收按本条人工过 |
| C-32 | 设置页开关控件（P0.14 平台分流，2026-10-22 人工指示） | 设计稿是自绘开关（28×46 胶囊 + 白色圆点，绿色 `#22A355`） | macOS 上是系统控件 `NSSwitch`（宿主组件 `PallyNativeSwitch`，`apps/desktop/src/glass.rs`，macOS 10.15+，不设 26 门槛——开关本就是每台 Mac 的样子）；其它平台仍是自绘开关。由 `src/nativeui.tsx` 的 `BarSwitch` 分流，复用玻璃按钮的 `nativeGlass` 探针。受控组件：`onChange` 回写模块 signal；宿主对外部 setState 做同态抑制（状态相同就不动），不与用户拖动打架 | macOS 的开关是系统材质与交互（含 VoiceOver 的 AXSwitch 语义）；形状与设计稿不同是**有意的**（系统开关的样子） |
| C-33 | 发送键 prominent 玻璃（P0.16，2026-10-23 人工指示：苹果平台发送按钮用强调色 prominent 玻璃，`toolbarItem.style = .prominent` 的语义） | 设计稿是自绘黑胶囊（`#141414` 正圆 + 白图标，三态：录音方块 / 上箭头 / 麦克风） | 苹果平台用**系统 prominent 玻璃**（强调色 tint），由 `src/nativeui.tsx` 的 `SendButton` 按玻璃探针分流：iOS 26+ 是宿主组件 `PallyProminentGlassButton`（`apps/mobile/Pally/ProminentGlassButtonComponent.swift`，`UIButton.Configuration.prominentGlass`，SF Symbols `stop.fill`/`arrow.up`/`mic.fill`）；macOS 26+ 是同名组件（`apps/desktop/src/glass.rs`，AppKit **没有** prominent 档——`NSGlassEffectViewStyle` 只有 Regular/Clear、`NSBezelStyleGlass` 只有一档，故按《Adopting Liquid Glass》自定义视图路线用 `NSGlassEffectView` + `tintColor=controlAccentColor` + 内嵌无边框 `NSButton` 自组，语义与 iOS 一致）。其它平台仍是设计稿的自绘胶囊。三态 `symbol` prop 传符号名，`disabled`（无内容且未录音）原生侧压暗 | 苹果平台发送键是**强调色玻璃**（跟随系统强调色，深浅外观都是系统配的可读色），不再是黑色胶囊；其它平台不变。视觉验收留人工 |

---

## 3. 逐文件状态

| 设计稿 | 交付 | 状态 |
| --- | --- | --- |
| `lib.ts` | `src/lib.ts` | ✅ 已移植 |
| `index.css`（主题 + `.glass`） | `src/theme.ts` | ✅ 已移植（差异见 C-1/C-2） |
| `components/Icons.tsx` | `src/components/Icon.tsx` | ✅ 26 个图标全部逐条照抄（Canvas） |
| `components/Avatar.tsx` | `src/components/Avatar.tsx` | ✅ blob/drop/round/group + AppTile 全移植（AppTile 渐变底色已改走 `backgroundImage`，修复运行时告警） |
| `components/ui.tsx` | `src/components/ui.tsx` | ✅ Pill / Card / Btn / Resolved / GlassButton |
| `components/Messages.tsx` | `src/components/Messages.tsx` | ✅ 全部 12 种消息：user · system · bot · computer · progress · approval · permission · report · hotels · ride · pr · deploy |
| `components/Chat.tsx` | `src/components/Chat.tsx` | ✅ 头部 / 消息流 / Composer / 添加菜单 / 录音条 |
| `components/Tasks.tsx` | `src/components/Tasks.tsx` | ✅ `deriveTasks` + 三段分组 + `TabBar` |
| `components/Sidebar.tsx` | `src/components/Sidebar.tsx` | ✅ 顶行（Home/New，假红绿灯已删）/ 搜索 / 置顶网格 / 列表行 / 更多菜单 / 用户行（差异见 C-10/C-11/C-23） |
| `components/Home.tsx` | `src/components/Home.tsx` | ✅ 9 个 widget + 编辑模式（增删 / 调序 / 调尺寸）（差异见 C-14/C-15） |
| `components/Settings.tsx` | `src/components/Settings.tsx` | ✅ 六个分区；`SettingsPage`（移动）/ `SettingsDialog`（桌面弹窗窗口的内容，P0.15）（差异见 C-12/C-16） |
| `components/Onboarding.tsx` | `src/components/Onboarding.tsx` | ✅ 四步引导 + 四种 Visual 构图 + 导入模型独立第 5 步（差异见 C-13/C-27） |
| `components/NewBotDialog.tsx` | `src/components/NewBotDialog.tsx` | ✅ 颜色 / 形状 / 模板 / 表单；桌面端由原生窗口承载（P0.15，C-12）（差异见 C-12） |
| `components/ComputerModal.tsx` | —（已删除，2026-10-23，见 C-17） | — |
| `components/ComputerScreen.tsx` | `src/components/ComputerScreen.tsx` | ✅ Wallpaper / Scaled / BotCursor / Login / Accounts（差异见 C-18） |
| `components/GenUI.tsx`（hotels / ride / pr / deploy） | `src/components/GenUI.tsx` | ✅ 四卡全移植，由 `Messages.tsx` 分发（差异见 C-19/C-20/C-21） |
| `App.tsx` | `App.tsx` | ✅ 状态、动作与全部界面接线（Onboarding ↔ 主界面、Home、Settings 双形态；桌面弹窗经 `src/dialoghost.tsx` 开原生窗口，P0.15） |
| （设计稿无） | `src/bridge.tsx` | ✅ 交付增量：宿主桥客户端（`snapshot` 订阅 + 4 个命令，见 `ARCHITECTURE.md` §2.4.1） |
| （设计稿无） | `src/dialoghost.tsx` | ✅ 交付增量（P0.15）：主窗侧弹窗宿主桥——开窗命令 / 状态快照外发 / 补丁接收 |
| （设计稿无） | `DialogsSettings.tsx` / `DialogsNewBot.tsx` | ✅ 交付增量（P0.15）：弹窗窗口的模块入口（原生 NSWindow 的内容），数据经 `src/dialui.tsx` 同步 |

设计稿 14 个组件 + `App.tsx` 全部有对应交付；`Placeholders.tsx` 已删除。
交付源码 10122 行（不含 `.nsh` 生成类型）。

**人工视觉过关**：设计稿全部界面已移植，**人工确认过关（2026-10-22）**；
C-1–C-24 是已知且接受的视觉差异，C-25–C-27 是设计稿之外的交付增量，
C-28 是 NSH 语义差异（响应式写法），C-29/C-32 是平台控件分流（顶栏按钮用系统
液态玻璃、设置开关用系统 NSSwitch；C-29 材质按 2026-10-23 人工反馈由白 tint
自拼改回系统玻璃按钮），
C-30 是隐形宿主组件的挂载位置（首启引导页也要收到宿主事件），
C-31 是全量中文化（界面文案与设计稿逐字不同）。
按约定不做自动视觉验证。

---

## 4. 边界纪律（移植时必须保持）

1. **本模块不含业务判定**：风险等级、该不该执行、任务状态都由 `pally` CLI 决定
   （`ARCHITECTURE.md` §1.2 铁律 1）。`Messages.tsx` 的审批卡只是展示与收集意图。
2. **高风险界面不进 TSX 沙箱（P0.11 已落地）**：审批决定与密钥输入由**宿主原生组件**
   采集与发起——desktop 的菜单「审批…」/「密钥设置…」（`apps/desktop/src/panels.rs`），
   iOS 的原生 `ApprovalsViewController` / `SecretsViewController`；
   R3 二次认证也是原生采集（macOS 安全输入 / iOS LocalAuthentication）。
   联调接 IPC 时，`ApprovalCard` 的按钮只允许**转发宿主打开原生确认**，
   不得在模块内直接调 `approval.*`。
3. **`approval.*` / `secret.*` 对模块三重不可达**：
   ① 宿主 `grantCapabilities` 无 loopback 网络（两份 grant 一致）；
   ② CLI IPC 对这些接口要求 `x-pally-native: 1`（缺头返回 `native_only`）；
   ③ 契约层面注释为原生专用（`apps/cli/src/api/`）。
4. **类型来自 `apps/cli/src/api/`**：`pally contract` 打印的 TS 声明是唯一真源，
   不得在本模块手写同名类型。
5. **禁止** `react` / `react-dom` / DOM API / `localStorage`。

---

## 4. nsh 0.2.0 升级的机械改名（2026-10-24）

仓库从 nsh `0.1.1` 升到 `0.2.0`（见 `docs/SPEC-TECH-STACK.md` §7 与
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
