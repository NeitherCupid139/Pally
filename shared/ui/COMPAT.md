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
| 图标是 `Canvas` + `Path2D` | SVG path 数据由平台解析；几何与组件在 `shared/components/src/Icons.tsx`（吃子集表 `icons-used.ts`，全量表 `icons-data.ts` 只有画廊的 Icons 页用），名字是 lucide 原名 |
| 响应式断点 | `platform.idiom === "desktop"` + `windowSize()`（响应式访问器），不读 `matchMedia` |
| 存储 | `src/store.ts`（内存）；跨启动持久化归宿主 Adapter，见 C-6 / C-15 |
| 画廊组件的动态 props 传**访问器** | `disabled={() => !ok()}`、`checked={() => …}`、`value={() => text()}` | 组件体只跑一次：`disabled={!ok()}` 进组件后就是挂载时的快照（2026-10-27 人工报「新建 bot 输了名字，创建钮还是灰的」）。`StyledButton` / `CloseButton` 的 `disabled` 已同时收布尔与访问器 |

---

## 2. 已知差异

`约束` 列写的是「为什么不换成另一种做法」——多为 NSH 运行时或平台 API 的硬限制，
不是没做的事。**影响**列供人工确认是否接受。

| 编号 | 位置 | 当前实现 | 约束（为什么不换一种做法） | 影响 |
| --- | --- | --- | --- | --- |
| C-1 | 全局动画 | 自定义曲线一律用内置 `spin` / `ping` / `pulse` / `bounce` 近似 | NSH 只提供内置 keyframe，没有自定义 `@keyframes` 与贝塞尔控制点 | 入场与波形动画手感与自定义曲线不同 |
| C-2 | 桌面悬停 / 按下态（侧栏用户行、设置左栏；`ui.tsx` `GlassButton` 仍只有按压缩放） | **约束已解除（2026-10-27）**：任何元素都收 `hoverStyle` / `activeStyle` / `focusStyle`（宿主原生状态样式，不跑 JS）与 `class` 的 `hover:` / `active:` 变体 | 旧结论「NSH 无 `:hover`，悬停态无从表达」是错判：没有 CSS 伪类，但有状态样式。**只给 `hoverStyle` 不写 `transitionProperty` 是直切**，要做动画必须三层给全：`style` 里写 `transitionProperty`（可插值属性组：`colors` / `opacity` / `transform` / `shadow` / `border-radius`·`border-width`，白名单外如 `width` 不插值）+ `transitionDuration`，再给 `hoverStyle` / `activeStyle` 末值 | 设置入口与设置左栏有悬停淡底、按下微缩（140ms ease-out） |
| C-3 | `Chat` 录音波形 | 40 根 `pulse` 柱，按 `(i*97)%900ms` 递增延迟 | 同 C-1：无逐根相位偏移的自定义 keyframe | 波形是均匀脉动，不是呼吸感的错落 |
| C-4 | `Chat` 输入框 | 原生 `multiline` 输入 | 无 `scrollHeight` 可读，高度由系统决定 | 自动增高的时机由系统给，不受控 |
| C-5 | `Chat` 消息区 | 未加顶部淡出 | `mask-image: linear-gradient(...)` 在 NSH 的样式白名单外；`theme.fadeTopMask` 已备好样式但未套用 | 消息滚到顶部时没有渐隐过渡 |
| C-6 | 引导页「已完成」状态 | **限制已解除（2026-10-27 人工拍板）**：`src/store.ts` 改用 `nsh` 0.3 `Storage`（键值上限 5 MB、跨启动保留；实现仍在引擎/宿主侧，`ARCHITECTURE.md` §2.6 边界不变）。同库持久：Home 窗口布局（`bots.home.widgets`）、设置偏好（`pally.prefs`，含外观 / 免打扰起止 / 显示名）、已连应用（`pally.connections`）；读取一律「先渲染默认值 → 异步回填 → 读到前不回写」，避免把存量盖成默认值 | **接口是异步的**：读不能在启动时同步拿——引导标记三态回填（读取中不渲染引导页，防闪）；布局先默认后回填。写入唯一拒绝路径是写满 5 MB | 引导页只出现一次，重开应用保留完成状态与首页布局 |
| C-7 | `Messages` `Typing` | `bounce` + 150ms 递增延迟 | 同 C-1 | 三点上下跳动，接近但非同一曲线 |
| C-8 | `Chat` 附件菜单 | **已解除（2026-10-27）**：改挂在画廊 `KitPopover` + `MenuBody`（层 1 `Overlay`），点外部 / ESC / 再按 Add 都收起 | 约束是「无全屏 `fixed inset-0` 遮罩层」；`Overlay` 原语自带根 surface 顶层与 `onPressOutside` / `onCancel`，不需要自建遮罩 | 不必再点一次 Add 才能关 |
| C-9 | `desktop` 断点 | `isDesktop() && windowSize().width >= 768` | NSH 无 `md:` 媒体查询；`isDesktop` = `platform.idiom === "desktop"` | 平板横屏等中间形态的分栏判定可能与纯宽度断点不同 |
| C-10 | `Sidebar` 更多菜单 | **已更新（2026-10-27）**：菜单是画廊 `KitPopover` + `MenuBody`，**锚在行节点上**（`ref` → signal）；桌面端由悬停出现的 ⋯ 钮打开，触屏仍走 `onLongPress`；删除的二次确认改由画廊 `AlertDialog` 承担（菜单里的「再点一次确认」已删） | NSH 没有给 app 的右键菜单 API（`onContextMenu` 交宿主 `Menu.popup`，不属画廊 Kit），也没有指针绝对坐标 | 菜单跟着行走，不在指针处；桌面端删除从「菜单内两步」变为「对话框内确认」 |
| C-11 | `Sidebar` 行内的 More 按钮 | **已解除（2026-10-27）**：桌面端 `⋯` 钮只在**悬停该行**（或该行菜单开着）时出现——`View` 的 `onHoverIn` / `onHoverOut` + 信号 + `<If>` 就是 group-hover；钮本身是画廊 `StyledButton`（iconOnly Tertiary） | 原约束「无 `group-hover` 语义」不成立：悬停进出有事件，只是没有 CSS 伪类 | 与列表行、置顶格子同一套交互；触屏无悬停，长按仍可用 |
| C-12 | `NewBotDialog` / `SettingsDialog` | **已被人工指示覆盖（2026-10-27）**：设置 / 新建 bot 都改为**主模块内的画廊 Modal**（`kit-overlays` 的 `Modal`，Overlay 原语：背景幕满幅列居中 + OverlayCard；ESC 走 `onCancel`，关闭另走卡内 Kit `CloseButton` / 提交），App 里以 `dialog` 信号切换、props 内联 accessor 调用即时回显；P0.15 的原生窗口路径整体删除（`apps/desktop/src/dialogs.rs`、`shared/ui/Dialogs*.tsx`、`src/dialoghost.tsx` / `src/dialui.tsx`、build.rs 的 dialog 包）。原定案：桌面端是宿主原生 `NSWindow` + 独立引擎实例，主窗 ↔ 弹窗经宿主桥同步快照与补丁 | 原生窗口给系统标题栏 / 独立聚焦 / 窗口层级；Modal 给统一 Kit 视觉与更简单的数据流（同引擎同 signal，无需快照桥）。Modal 不做背景幕按压关闭（嵌套按压行为未验证，宁缺勿误关），关闭靠 ESC / 卡内钮 | 桌面端从独立窗口变为居中模态卡（无系统标题栏）；移动端新建 bot 从「无入口」变为同一张 Modal 卡；设置移动端仍是 Tab 页 |
| C-13 | `Onboarding` 视觉层 | 构图静态（入场动画用内置近似）；`Fit` 用 `onLayout` + signal | 自定义 keyframe 与 ResizeObserver 都不是 NSH 能力（同 C-1） | 首屏少了漂浮/入场手感 |
| C-14 | `Home` 网格 | 断点 768 / 1280pt（`windowSize()`）；容器查询按窗口宽度近似；**排序只有箭头，没有拖拽**；编辑态是静态叠加 | NSH 无 HTML5 拖拽排序、无 `anim-jiggle`、无真容器查询 | 宽窗口下分栏可能与按容器宽度的结果不同；排序只能用箭头 |
| C-15 | `Home` 布局持久化 | `src/store.ts` 内存 | 同 C-6 | 重开应用恢复默认布局 |
| C-16 | `Settings` 分组分隔线 | `Row` 的 `divider` 属性显式声明 | 无 CSS `divide-y` 相邻兄弟选择器 | 视觉一致，写法不同 |
| C-17 | `ComputerModal` | **组件已删除（2026-10-23）** | mock 移除后 `openComputer` 无入口，休眠代码顺手清掉 | 组件不存在；待桌面「电脑画面」有真实入口时按 C-25 的模式重做 |
| C-18 | `ComputerScreen` 壁纸 | Canvas 复刻：颗粒与模糊省略；渐变按路径包围盒换算为用户空间（色标一致） | 无 SVG 滤镜（`feTurbulence` / `feGaussianBlur`）；渐变的 objectBoundingBox 坐标语义需手工换算 | 天空无噪点，山体边缘更锐 |
| C-19 | `GenUI` 地图 | Canvas 逐路径复刻（字距省略）；路线静态；聚焦只高亮不滚动 | 无 SVG `<text>` letter-spacing、无 `animateMotion`、无 `anim-dash`；`ref` 无偏移查询 API | 地图静态；选中钉子不带动横条滚动 |
| C-20 | `GenUI` Directions 按钮 | 静态按钮（2026-10-27 起是画廊 `StyledButton` Secondary 档，仍无 `onPress`） | NSH 无外链 API（`<a target="_blank">` 不存在）；宿主壳接入 `openUrl` 后才能接上 | 点击无跳转 |
| C-21 | 等宽字体（`PrCard` / `DeployCard`） | `fontFamily: "monospace"` 泛型族 | 无 Tailwind `font-mono` 的具体字族栈 | 字形取决于平台等宽字体 |
| C-22 | 进度条宽度过渡 | `transitionProperty: "all"` | 运行时的 `transitionProperty` 白名单不含 `width`（`nsh trace` 已确认不再告警） | 宽度变化可能瞬时完成，不插值 |
| C-23 | `Sidebar` 顶行 / `Onboarding` 视觉层 | 不画窗口装饰；窗口装饰一律用系统原生的，顶行只保留 Home/New 按钮 | 自制红黄绿灯与系统原生灯并存会露出两套 | 不再出现自制窗口装饰 |
| C-24 | 桌面窗口装饰 | `Window.setTitleBar("hidden", 52)`：无系统标题栏（标题文字一并隐藏），**原生红绿灯保留**；52pt = AppKit 统一工具栏标题栏高度（`NSToolbar` + `.unified`），灯中心 26pt；窗口必须**同时挂空 unified 工具栏** | 第二个参数不是「随便报一个高度」——nsh 按它**垂直居中红绿灯**，报 60 会让中心落到 30pt、灯明显偏低。不挂空工具栏时 AppKit 按裸标题栏（32pt / 中心 16pt）重排灯，nsh 的 frame 观察者再拉回 26pt，双击缩放时两边来回拉扯 = 红绿灯抖动（人工报告 2026-10-22） | 窗口顶部无标题文字；红绿灯在系统标准位置；双击缩放全程不抖动；窗口移动靠 Sidebar 顶行 / Onboarding 头部拖拽（`windowDrag`） |
| C-25 | Tasks 页「本机任务（pally CLI）」段 | **宿主实现已撤（2026-10-27 人工指示）**：宿主不再注册 `PallyBridge`，模块侧 `src/bridge.tsx` 仍按契约挂着（未注册元素 = 空视图，命令 no-op），所以整段**恒定不显示**；契约与重接步骤见 `docs/API_SPEC.md` §9。原实现：宿主 2s 轮询 IPC 推 `snapshot`，`waiting_approval` 行带「审批」按钮转原生确认 | 该段的数据只可能来自 CLI，无 mock 兜底（见 C-26） | 现在就看不到「本机任务」段与模型导入卡；CLI 数据要等宿主桥重接 |
| C-26 | 演示数据 | **全部移除**（`data.ts` 907→348 行）：应用从空状态起步，Bot 由用户创建，任务/审批的真实状态来自宿主桥；引导页头像装饰保留为 `ONBOARDING_LOOKS` 素材（纯外观）；`USER` 为中性本机身份；`INITIAL_CONNECTIONS` 默认全未连接 | 放了 mock 就会被当成真实状态（`README.md` 边界 5：不放演示数据，无数据时显示空状态） | 首次启动看到的是空状态；剧情类界面（`Computer*` 等）组件保留但无入口（休眠） |
| C-27 | Onboarding「一键导入模型」独立步骤（P0.13） | 第 3 步（连接应用之后、建 bot 之前）：列出本机 pi / OpenCode / Codex 已配置的模型（来源 · provider · 模型 · 端点），点「导入」经宿主桥应用（密钥直入 Keychain）；桥未连时只显示提示文案、不扫不导；无密钥候选时主按钮显示「Skip — configure later」。第 2 步是纯应用连接；`Visual` 有第 4 幅构图（深色模型卡 + 来源行 + Keychain 提示浮层，示意行 `IMPORT_SOURCES` 为纯素材非数据） | BYOK 口径（ADR-0001）：Key 由用户自带，导入只是搬运，不做业务判定 | 引导页多一步；桥不连时该步不可完成，只能跳过 |
| C-28 | 响应式写法 | 见 §1：组件体只跑一次、props 不得解构、条件用 `<If>`、列表用 `<Each>`、动态值传**访问器** | NSH 是 Solid 式响应式，不是 React 的「每次渲染重新调用」 | 曾导致「点创建 bot 无反应」（`if (!onboarded())` 与 `const bot = activeBot()` 只在挂载时求值一次）。**新接动态数据时先查本条**。2026-10-27：`nsh build` 会就每个解构 props 的组件报一条诊断（`takes its props apart ... does not follow changes`）——当时 57 条，现已全部改为 `props.x` 读法；其中 `Settings.SectionBody`（`switch (id)`）、`Messages.MessageView`（`switch (m.kind)`）、`Tasks.TabBar`（`const active = props.tab === id`）三处是**真 bug**（切分组 / 审批状态 / 标签高亮都不跟手），分别改成 `<If>` 分派 + 子组件、以及当场读访问器 |
| C-29 | 顶栏按钮材质（P0.14 平台分流） | **已被人工指示覆盖（2026-10-27）**：主 app 全部换组件画廊的 Kit 套件，顶栏按钮改为 Kit `StyledButton`（Secondary 档胶囊/圆形）与 `ToggleButton`（侧栏主页选中态），`src/nativeui.tsx`（`BarButton` 平台分流 + `PallyGlassCapability` 探针）整体删除；宿主侧 `apps/desktop/src/glass.rs` 的组件注册**已于 2026-10-27 整文件删除**（连同 `chrome.rs` / `bridge.rs`）。原定案：macOS 26+ 顶栏用 `NSButton` + `NSBezelStyleGlass` 系统液态玻璃（`PallyGlassButtonView` 把 layer 圆角压到半高），其余平台回落 `GlassButton` 自绘 | AppKit 没给玻璃 bezel 留圆角口子（`NSButton` 无公开 cornerRadius）。历史：2026-10-22 曾用 `NSGlassEffectView` + 不透明白 tint 自拼白玻璃，2026-10-23 人工反馈「丑」改回系统玻璃；两条线现在都让位于「全应用统一 Kit 视觉」 | 顶栏按钮是画廊 Kit 的胶囊/正圆（Secondary 中性底、主页 ToggleButton 选中 accent-soft 底）；系统玻璃材质与 `GlassButton` 自绘在该层退场，要回退看 git 历史与 `glass.rs` |
| C-30 | 隐形宿主组件的挂载位置 | `PallyBridgeView` 必须挂在 `onboarded()` 分支**外面**（App 根部；`GlassCapabilityView` 已随 C-29 覆盖删除）。2026-10-27 起宿主不再注册该组件，挂载位置**保持原位**——重接桥时首启引导页才能收到快照（否则又要踩一遍这个坑） | 挂在分支内部的话，首启时界面直接进 Onboarding，组件根本不挂载：桥不轮询 → `bridgeOnline` 恒 false → 引导页「一键导入模型」卡永远只有提示文案、自动扫描不触发 | 首启引导页也能收到快照与能力事件；主界面挂载后的行为不变。**新加隐形宿主组件时同样挂在根部** |
| C-31 | 界面语言 | 全部用户可见文案为简体中文（引导页、聊天、消息卡、GenUI 卡、设置、侧栏、任务页、Home 组件、`data.ts` 模板与 scope 描述、`theme.ts` 状态标签）；desktop 菜单栏、CLI 表头同步 | 产品面向中文用户（人工指示 2026-10-22）。产品名（pally / pi / OpenCode / Codex / Gmail 等 App 名）与协议值（状态枚举、事件名、图标名）保持原文；`ComputerScreen` 账号表的「扩张中」信号列与样式判断联动；`USER` 姓名为「你」 | 新增文案一律中文；产品名与协议值不译。视觉验收按本条人工过 |
| C-32 | 设置页开关控件（P0.14 平台分流） | **已被人工指示覆盖（2026-10-26）**：UI 全部换组件画廊的 Kit 套件，设置开关改为 Kit Switch（`Settings.tsx`）；`BarSwitch` 已随 `nativeui.tsx` 整体删除（2026-10-27），宿主侧 `PallyNativeSwitch` 同天随 `glass.rs` 删除。原定案：macOS 上是系统控件 `NSSwitch`（宿主组件 `PallyNativeSwitch`），形状与自绘版不同是有意的 | 开关本就是每台 Mac 的样子，系统控件自带材质、惯性动画与 VoiceOver 的 AXSwitch 语义 | 原「形状跟系统走」让位于「全应用统一 Kit 视觉」；要回退在此处恢复 |
| C-33 | 发送键 prominent 玻璃（P0.16） | **已被人工指示覆盖（2026-10-27）**：发送键改为画廊 Kit `StyledButton`（Primary 档 = 强调色底，icon-only 正圆），三态（停止录音/发送/语音输入）用静态三实例 + `<If>` 切换（Kit 无单按钮换图标语义）；`nativeui.tsx` 的 `SendButton` 平台分流随之删除，宿主侧 `PallyProminentGlassButton`（`apps/desktop/src/glass.rs`）已于 2026-10-27 随整文件删除；iOS 侧 `apps/mobile/Pally/ProminentGlassButtonComponent.swift` 仍在但无模块引用。原定案：iOS 26+ `UIButton.Configuration.prominentGlass`，macOS 26+ `NSGlassEffectView` + `controlAccentColor` 自组 | AppKit **没有** prominent 档：`NSGlassEffectViewStyle` 只有 Regular/Clear、`NSBezelStyleGlass` 只有一档，当年才走自定义视图路线 | 发送键是**强调色胶囊/正圆**（Kit Primary），强调色语义保留、系统玻璃材质退场；lucide 图标表为此补了 `arrow-up` / `square` 两枚（含 SF Symbols 映射） |

| C-34 | 会话与回复 | **已闭环（2026-10-28 真实实现）**：Chat 发送附带 botId 由宿主桥建真任务（`POST /v1/task/run`），任务运行期间驱动该 bot 的 Typing 动画；完成时提取 CLI 产出的助手最终回复（`TaskView.result`）自动回填进 `bot.messages`；失败记录系统通知行。`task_run` 事件观察者与 SQLite `task_events`（ToolStarted / ToolFinished / AgentMessage）已打通 | — | 对话与真实 CLI 模型/工具闭环跑通 |
| C-35 | 附件与语音录入 | **部分占位**：文件附件已随假数据清理移除（NSH `Picker` 目前仅图片档、且附件没有上传后端）；语音录入的计时与波形是真的，**停止后不再伪造转写文案**，改为一条 5 秒自动消失的提示（已录 N 秒 / 转写未接入），2026-10-28 修正 | 「+」菜单只剩两条真实模板预填（应用 / 定时）；不再编造「已完成，发我总结」这类假回复 | 附件等 `conversation.*`；转写等宿主听写能力 |
| C-36 | 首页 widget 的真实化（2026-10-27） | mail / calendar / music / health 四卡连接后是**诚实空态**（`connector.*` 未实现——没有假邮件、假日程、假播放器、假圆环）；`RecapTile`（编造的周柱状图与「省下的时间」系数）与 StatsWidget 的「省下时间」整体移除；假 900ms 连接延时移除（本机乐观开关）；默认布局只含有真实数据来源的卡 | health/music 的连接态走 accessor 链（`on: () => boolean` + `<If>`），点「连接」即翻转 | 各卡在真 connector（P1）落地后填充真实内容 |
| C-37 | GenUI / 电脑消息类 | **预留（不可达）**（对话页「查看电脑」自 2026-10-28 起点了给真实说明，见 C-41）：`hotels` / `ride` / `pr` / `computer` 消息类与 `takeOver` / `computerDone` / `openComputer` 动作在真实流程里没有任何创建来源（会话后端未建），动作函数为空但**不展示任何假数据**；ComputerScreen / GenUI 渲染路径保留 | 不可达 = 用户看不到；一旦会话后端产出这些消息类，UI 即可用 | P1 电脑使用/GenUI 后端落地时接线 |
| C-38 | 首页小部件示例数据（2026-10-27 人工指示） | **覆盖 C-36 的「诚实空态」**：邮件 / 日历 / 提醒事项 / 天气 / 音乐 / 便签 / 回忆 / 健康一律显示本地示例数据，连接与否都渲染；未连接时标题行右侧出现小号「连接」钮（一点即连，数据照常显示）。示例数据集中在 `Home.tsx` 的 `CALENDAR_EVENTS` / `MAILS` 与各 Tile 顶部常量里（顶部三点摘要与卡片共用同一份，避免漂移），接真实 `connector.*` 时逐卡替换 | 人工要求「数据尽量都给 mock，别人都有为什么这个没有」——演示态优先于空态；示例只出现在首页小部件，不写进会话与任务 | P1 connector 落地后按卡替换数据源，`连接`钮随真实授权流程重做 |
| C-41 | 宿主数据桥（2026-10-28 恢复） | **已恢复**：`apps/desktop/src/bridge.rs` 的 `PallyBridge` 在 6732d73 随「撤掉原生控件」一起被删，导致模块与 `pally` CLI 的通道整个断开（`createTask`、任务/审批快照、模型导入全部空转）——这是误伤，桥是 0×0 隐形视图、不是控件。现在 `native_components()` 只注册这一个，`panels::decide_item` 一并恢复；玻璃 / 开关 / 搜索框 / SF Symbol 仍不注册 | 恢复后真实闭环：对话发送 → `/v1/task/run`、任务页「本机任务」→ `/v1/task/list`、审批 → 原生 NSAlert → `/v1/approval/decide`、模型导入 → `/v1/model/import/*`。CLI 未跑时轮询按 2s→10s 退避 | 会话回复（`conversation.*`）仍未实现；电脑画面等 P1 运行时 |
| C-42 | 无动作入口的处置（2026-10-28） | 逐个接到真实落点：GenUI「导航」→ `openUrl` 打开 Apple Maps、「部署地址」→ 浏览器；首页顶部三行摘要 → 时间线 / 邮件助理；首页各小部件整卡 → 对应助理会话或系统应用（`ical://` / `x-apple-reminderkit://` / `music://` / `notes://` / `photos-redirect://`，无对应 app 时静默）；时间线日期条按日筛选、助理事件点开进它的会话；对话页「查看电脑」→ 说明弹窗（画面属 P1） | `openUrl` 是 `nsh` 的能力（C-20 的「无外链 API」已过时，2026-10-28 更正）；唤不起的 scheme 返回 false，不抛 | 时间线的事件仍是本地示例（等日历连接器）；系统应用的跳转依赖本机装了对应 app |
| C-43 | 首页视觉与图片资源 | 小部件按应用上色（日历暖红 `#FFF6F4`、提醒 `#F2F7FF`、邮件 `#F3F5FF`、音乐 `#FFF4F6`，各配同系 1px 内描边），内部列表白卡改 `rgba(255,255,255,0.9)` + 双层阴影让底色透出；顶部三行摘要右侧是三张堆叠小卡（悬停铺开，`createAnimatedValue` 驱动 translate/scale），点行或点卡片弹出明细浮层。**回忆卡原先热链 Unsplash——应用只授了 `clipboard`、没有 `network` 能力，图从未加载过**（用户看到的就是一块深色底），已改成渐变底 + 三张纯样式相片拼贴 | 网络图必须先在 `nsh.json` 的 `capabilities.network` 里按 host 授权，否则静默丢弃（`COMPAT` 之外详见 `nsh` 图片资源约定）；本地图走 `import` 得到 ImageAsset | 接真实相册（P1 connector）后再换真图；临时素材一律用样式或本地资源 |
| C-44 | 侧栏背景主题 | 侧栏底色不再是写死的 `#FAFAF9`，改为按偏好取档位（`theme.ts` 的 `SIDEBAR_BGS`：花瓣 / 薄雾 / 草地 / 黄昏 / 纯色）：四张渐变（`linear-gradient(160deg, …)` 浅色低饱和）+ 一张纯色。偏好项 `prefs.sidebarBg`（默认 `solid` = 原样），设置 → 通用 → 外观 里选；缩略图选择器在 `SidebarBgPicker.tsx`，选中态用 `<If>` 双实例 + 蓝色对勾徽标（C-28）。**只作用于左侧栏**，主内容区与画布不变 | 渐变档的渐隐层（`ScrollShadow`）只吃单色，故画廊 `ScrollShadow` 补 `edgeTop` / `edgeBottom` 两个参数（缺省 = `edge`）；圆点描边取档位的 `base` 实色 | 渐变档的底色是**近似值**（三色取自渐变的上 / 中 / 下），不是逐像素采样；NSH 无 `mask-image`，渐隐层是纯色渐变近似，滚到边缘时仍可能与渐变有色差 |
| C-45 | 首页小部件两列网格 | 首页下方小部件网格桌面固定 **2 列**（人工指示「一行 2 张」，2026-10-28），移动 1 列；容器 `maxWidth: 1180` 不变，两列各约 577pt。`Frame` 的跨列随之只剩两档：`m` / `l` 占满一行（span 2）、`s` 占一格——**不能写 span 3**：taffy 对超出显式列数的 span 会撑出隐式第三列，把 2 列网格顶破；「添加组件」清单与主网格同列数 | 旧布局槽位（stats / needs / working / done）的内部列数仍由 `wide` 驱动，但 `parseLayout` 会把含它们的存量布局迁移到默认布局，这些分支实际不可达 | 卡片在 2 列下比 3 列宽约 65%，列表类内容（日历 / 提醒事项）的行高不变、可读性不变；若后续要回 3 列，同时改主网格、`Frame` 与添加清单三处 |
| C-46 | 看板三列卡片缩进 | 看板三列（等待处理 / 进行中 / 今日完成）的卡片左右缩进必须一致：列自身 `padding: 14`，原先滚动内容再单带 `paddingRight: 12`（给原生滚动条留槽）导致卡片左缩进 14、右 26，跟上方标题行也对不齐（人工报「左右 padding 不一致」）。改成「视口 `marginRight: -12` 向右外扩 + 卡片 `paddingRight: 12` 回缩」：卡片左右都缩进 14，原生滚动条落进卡片与列右边之间那条 12pt 的缝里 | 负 margin 在本布局引擎可用（taffy；仓库内已有先例），视口外扩不会溢出列的圆角裁切 | 移动端分支（普通 `Scroll`）同款处理，否则桌面修好后移动端反而不对称 |
| C-47 | 派生任务收敛与无用代码清场（2026-10-28 性能清理） | **性能**：`deriveTasks` 原本在 4 处调用者（TabBar 徽标 / 时间线 / 首页 / 任务页）各自全扫所有 bot 的所有消息——现在 App 层 `computed` 算一次（并上宿主桥的 `cliTasks`）传下去；Home / TasksPage / Timeline 的 needs / working / done 三桶改为**一次遍历**分好（原来每次读各自 filter 全表）；Sidebar 的 `anyBubble` 与 Timeline 的 `entries` 同样提成 `computed`。**清场**：旧布局渲染器（`StatsWidget` / `TaskListWidget` / `DoneWidget` + `WIDGETS` 的 4 个不可达条目 + `wide`）——`parseLayout` 会把含它们的存量布局迁移到默认布局、`hidden()` 也过滤它们，render 分支不可达；`ui.tsx` 的 `GlassButton`（C-29 后无调用者）；9 个组件文件的 `export { cn }` re-export 与未用 `cn` import（无人从组件文件导 `cn`）；散落的未用 import（`Canvas` / `Scroll` / `Text` / `Look` 等） | `computed` 是 `nsh` 的派生原语（依赖不变不重算）；`cn` 仍留在 `src/lib.ts`，删的只是各组件的转发 | 净减 ~420 行；行为无变化（`nsh check` 过，任务桶顺序与原实现一致——done 仍是倒序） |
| C-48 | 首页小部件统一高度 | 首页 8 张卡（日历 / 提醒事项 / 天气 / 邮件 / 健康 / 音乐 / 便签 / 回忆）统一高度：`Tile` 根节点加 `minHeight: TILE_HEIGHT`（`Home.tsx` 常量 260）。**用 `minHeight` 而不是固定 `height`**——某卡内容万一超出时宁可把该行撑高（肉眼可见），也不裁掉内容；网格行高因此从「本行最高的卡」变为统一值，同行 / 跨行都等高。天气卡内容最多，同步收紧（温度 46→38、逐小时条内边距 9→8 与间距 5→4、风 / 湿度 / 体感由两行堆叠改单行，逐条信息不删）以落进统一高度。看板三列不在此列，桌面仍是自己的 290pt | 网格是 auto 行高，行高 = 本行最高卡的自然内容高度，所以日历 / 提醒事项凑巧等高、其余各随内容；统一只能由卡片自己给——`gridAutoRows` 会把看板行也钉死，而看板移动端是纵排 auto 高度，故没用；固定 `height` 会裁内容，故用 `minHeight` | 8 张小部件两两等高、行与行也等高；内容少的卡（健康 / 音乐）靠 `space-between` 摊开，留白略多；常量在 `Home.tsx`，要调高度只改一处 |
| C-49 | 外链能力（`nsh.json`） | `shared/ui/nsh.json` 的 `capabilities` 从只有 `clipboard` 补上 `openUrl.schemes`：`https` / `music` / `ical` / `x-apple-reminderkit` / `notes` / `photos-redirect`（即 C-42 里所有会 `openUrl` 的 scheme）。此前 `openUrl("notes://")` 直接抛 `TypeError`（人工报错），音乐 / 日历 / 提醒 / 回忆同理 | `openUrl` 不是「唤不起就返回 false」——scheme 未授权时**抛异常**（`openUrl: ... are not granted`）；capability 是白名单：要么 `"openUrl": true` 放开全部 scheme，要么列出 `schemes`（此处按最小授权列全部用到的） | 六类外链都能打开；新增 scheme 时必须同步这张表，否则运行时抛错。链到系统 app 未安装时仍返回 `false`（静默，C-42） |
| C-50 | 卡片发丝描边（Home） | 首页卡片原先用 `boxShadow: "0 0 0 1px <color>"`（shadow spread 环）当 1px 描边：内部列表白卡（日历 / 提醒 / 邮件）、看板卡（`KanbanCard`）、`TaskRow`、便签黄卡、回忆渐变卡、顶部摘要堆叠小卡、「添加组件」图标底、编辑态浮层、以及 `Tile` 的外圈应用色描边。人工报「四个圆角像被裁掉」，全部改成真 `borderWidth: 1` + `borderColor`（有投影的仍保留投影，只把环换掉） | 阴影不是边框：1px spread 环在圆角处不与 `borderRadius` 对齐（CSS 规范要求阴影圆角按 spread 调整，缺了这一步 / 有舍入，四角就会露方角或断口）。真 border 与卡片自身走同一份 `rounded_rect` 轮廓，圆角必然一致；`borderWidth` 影响布局但 `boxSizing` 默认 `border-box`（taffy），固定尺寸卡（堆叠小卡 122×30 等）不受影响。画廊 Kit 的卡片本来就用真 border（`kit-display` / `kit-buttons`），Home 偏离了它 | 卡片四角描边与圆角一致。**同类写法在 `shared/ui` 还有 27 处**（`GenUI` 15 / `Messages` 7 / `Onboarding` 3 / `NewBotDialog` 1 / `CommandPalette` 1），本次只改了首页，其余未动。**人工复查：改成真 border 后圆角仍「断开发黑」，说明根因不在描边的画法；v0.28.3 起把首页卡片的 1px 描边与阴影全部撤掉做二分**（只留底色 + 圆角），等人工确认黑角是否消失再定最终修法 |
| C-51 | 时间线自动化管理 | 展开态右栏分「日程 / 自动化」两页（头部 `ToggleButton` 对；停靠态无此切换）：日程页仍是月历 + 当天议程，自动化页是管理列表（每条：开关 / 下次运行 / 立即运行 / 编辑 / 删除）。自动化有本地 mock 模型（`AUTOMATIONS` + `Cadence`：每天 / 每周 / 每月），到点混排进当天议程（淡紫一档 `LOOK.auto`、「自动化」标签、点开跳到管理页），月历格子的点也计入当天触发的自动化；**停用的不触发**，不进日程与点。编辑走 `Modal`（名称 / 重复 / 时刻，`HH:MM` 校验），删除走 `AlertDialog` 二次确认，「立即运行」是 1.4s 的模拟反馈 | 真实执行要等 `pally` 的 schedule 能力（PRD「后续自动化」），本次只做 UI：状态存组件内 `signal`，本会话有效、不落盘；`Cadence` 是机器可读描述，日程流与月历点都由它派生（不是两处硬编码） | 自动化条数 / 触发时刻目前是示例；跨月「每月 31 号」在不含该日的月份不触发；重启应用后开关与编辑回默认 |
| C-39 | 右侧时间线面板 | **右侧停靠列，不是浮层**（2026-10-28 人工指示，覆盖原 Overlay 定案）：`Timeline.tsx` 是主行里的最后一列（像左侧栏一样，非模态），开着时把 Home / Chat 挤窄，不盖遮罩；桌面固定宽 396、移动端占满整行（同帧 Home / Chat 隐藏，`visible` 三方互斥）。首页与对话页右上角同一个入口。事件 = 你的本地示例日程 + `deriveTasks` 派生的助理任务（等审批 / 进行中 / 已完成），按 `HH:MM` 混排；助理事件带头像与状态色。日期条选中态用 `<If>` 双实例（style 派生值会冻结，C-28）。关闭走右上角 ✕（非模态无 ESC） | 停靠列是普通布局节点，不需要 fixed 定位原语；原来的背景幕 + 圆角面板是浮层形态的产物，随 Overlay 一起撤 | 真实按日筛选与跨日数据等日历连接器；事件时刻目前是稳定的占位序 |
| C-40 | 滚动统一走渐隐（ScrollShadow） | 首页 / 任务页 / 设置三处 / 侧栏 / 命令面板 / 引导页表单 / 时间线 / 对话流的滚动区一律用画廊 `ScrollShadow`（四向渐隐随滚动显隐）；新增 `edge` 参数指定渐隐层颜色（看板列与时间线面板底色不是 surface 白）。看板列的滚动内容右侧留 12pt 槽，原生滚动条不再压住卡片 | 渐隐层是纯色渐变近似（NSH 无 mask 模糊）；`edge` 必须与宿主底色一致，否则边缘会出现色差 | 横向滚动区（GenUI 选项条）仍用普通 `Scroll` |
| C-52 | 顶部摘要两列 + 明细改悬浮气泡（Home） | 六条要点桌面排成**两列**（两个显式 flex 列：左列「待办 / 邮件 / 日程」、右列「消费 / 运动 / 心情」，各三行；原本用网格 `gridTemplateColumns: repeat(2, 1fr)` + `gridAutoFlow: "column"` 竖排填充，但 taffy 上分组不可靠、六条会按行穿插错位，2026-10-28 人工报「待办 / 邮件 / 日历 应该在左边三行」后改成显式列），移动端两列纵排成六行。每行的明细改用画廊 `KitTooltip`（挂 `nsh/base` 的 `Tooltip`）：指针停在那一句总结上即弹出，`placement: "bottom"` + `align: "start"` 让气泡从句子左侧（数字在句首）展开；行尾那~122pt 的堆叠小卡、以及点按才出的 `KitPopover`（`align: "end"`、锚在行尾）一并撤掉。点按落点从「行尾小卡 / 浮层底部那一行」改成整行（`role="button"` + `onPress`）。实现在 `Home.tsx` 的 `SummaryRow` / `RowDetails` | 不是「换一种做法」的问题，是原来就**锚错了**：2026-10-28 人工报「悬浮那个具体的数据，应该在那个数据旁边出现，怎么跑到最右边了」——原 `KitPopover` 的 `anchor` 是行尾小卡包壳、`align: "end"`，气泡永远钉在行尾。换 `Tooltip` 后的两条硬约束：① 气泡**不接收指针**（`nsh/base` 语义：指针压上去就等于离开），所以气泡底部那句去处只能是文案，动作必须另挂（挂整行）；② 气泡是浮层、拿不到触发器宽度，宽度给定值 264 保证各行弹出大小一致。触发器包壳用 `flex: 1` 铺满整行剩余宽（`KitTooltip` 默认 `alignSelf: flex-start` 会缩到文字宽、悬停区太小），但 `alignSelf` 保持 `center`：`stretch` 会让包壳长到 44pt 行高、文字被顶到上边跟图标错位 | 气泡出现在被悬停句子下方左侧，不再跑到行尾；桌面每列约 548pt，六条各自单行放得下（窄窗口 / 移动端才折行，`numberOfLines: 2`）；触屏无悬停，明细只在桌面端可见（点整行照常去时间线 / 助理）；气泡**无箭头**——`KitTooltip` 的箭头画在气泡横轴中点，`align: "start"` 时对不上触发器，故没传 `arrow` |
| C-53 | 首页「自定义主页」钮的位置（Home） | 页头右上角原来并排两枚玻璃钮（「打开时间线」+「自定义主页」/「完成」）；2026-10-28 人工指示「设置按钮应该在这个卡片的最底部」后，「自定义主页」/「完成」挪到**内容列最下方单独一行、水平居中**（`marginTop: 28` + `justifyContent: "center"`），页头右上角只剩「打开时间线」。浏览 / 编辑两种模式**共用同一个槽位**（进去、出来按钮不跳）；外观沿用页头那两枚：「自定义主页」仍是 `variant 1` + `iconOnly` + `lg` 玻璃钮，「完成」仍是带文案的 `lg` | 它仍是内容里的一行（跟着滚动到底），**不是带 `position: absolute` 的常驻悬浮钮**：宿主在滚动容器里没有 fixed 定位的对应语义（停靠列同理，C-39），且常驻悬浮会压在最后一行小部件上。位置的高度由内容列自己的 `paddingBottom`（桌面 32 / 移动 96，后者给底部标签栏让位）兜底，没再单独加间距 | 「自定义主页」在最底部是内容的一部分——要滑到底才看得见，不再是常驻入口（时间线钮仍在右上角常驻）；编辑态同一位置换成「完成」；若想让底部这枚也带文案，把它的 `iconOnly` 去掉、与「完成」对齐即可 |
| C-54 | 「打开时间线」钮位置（Home） | 首页整页改为 `Chat.tsx` 同构的纵列：**56pt 常驻条 + 滚动内容**（`minWidth: 0` + `flex: 1` + 纵排）。条本身是 `zIndex: 10` + `flexShrink: 0` + `borderBottomWidth: 1` + `rgba(255,255,255,0.85)`，条内只有右对齐的「打开时间线」玻璃钮（`variant 1` + `iconOnly` + `lg`，`justifyContent: "flex-end"` + `paddingHorizontal: 8`）——规格与边距跟对话页那枚「查看电脑」完全一致；条不随内容滚动，钮贴住内容区（窗口）右缘。原先这枚钮在滚动内容里那层 `maxWidth: 1180` 居中列的表头行里：窗口比 1180 宽时它只到居中列的右缘（离开屏幕右缘），内容一滚还跟着走 | 2026-10-28 人工指示「应该放在整个屏幕的右上角，跟对话页那个电脑按钮位置保持一样」。位置只能由**布局层级**给：宿主在滚动容器里没有 `position: fixed` 的对应语义；而 1180 是内容列的封顶宽、与视口无关，所以钮必须移出居中列、放进一条通栏的常驻条（`Chat.tsx` 就是这么做的）。表头行里原先那个按钮包壳连同 `justifyContent: space-between` / `gap: 16` 一并撤掉（单子元素时是空转） | 钮现在钉在内容区右上角常驻，不再随滚动消失；代价是首页顶部多出一条 56pt 的条与一条发丝分隔线——对话页也有这条，但那边左 / 中还有返回钮与 bot 信息卡，首页这条左 / 中是空的；移动端同样多了这条（与 Chat 移动端一致） |
| C-55 | `Chat` Composer 输入框可用性、按键快速发送与 QUEUE / STEER 模式 | **包壳与按键全链路修复**：① 移除输入框外层包壳的 `onPress` 拦截，让鼠标点击、光标定位与文本选中直达原生 `<Input>`；② `<Input>` 补齐 `submitBehavior={enterToSend() ? "submit" : "newline"}` 与 `onSubmit`，打通回车发送（Shift+Enter 换行）；③ 遮罩淡出层补 `pointerEvents="none"` 避免阻挡顶部点击；④ 支持 **QUEUE (对列，默认)** 与 **STEER (引导)** 两种模式，输入框内置模式切换胶囊（`layers` / `zap` 图标）及 `alt+m` 一键切换快捷键；⑤ 快捷键快速发送：`mod+enter` (⌘Enter) 快速发送（回车发送开启时快捷作为 STEER 发送；未开启时作为默认发送），气泡带 STEER 引导角标 | 此前输入框不能用的根因：包壳挂了 `onPress` 抢占了原生文本手势，且 `<Input multiline>` 默认 `submitBehavior` 为 `newline` 导致回车永远不触发提交；且缺少快捷键与 QUEUE / STEER 调度分流 | 底部输入框立即可点击输入、支持 Enter 极速发送与 ⌘Enter 引导发送，默认进入队列排队处理（QUEUE），亦可随时切换为中途干预引导（STEER） |
| C-56 | Onboarding 四步流程与 SpaceXSI Accounts 架构复刻 | **4 步全新设计**（参考 SpaceXSI Accounts 交互与视觉架构）：第 1 步「创建 Pally 空间」（概览 + 本地环境状态 + 1-2-3 使用方式卡片）、第 2 步「登录你的账户」（系统应用连接清单 + 胶囊状态药丸「已连接/+ 连接」+ 钥匙串硬件加密说明）、第 3 步「选择套餐」（Free / Go / Plus [推荐] / Max 四档订阅卡片（US$0 / 5 / 15 / 40 每月） + 一键导入本机 pi/OpenCode/Codex 模型密钥 + 自定义细节抽屉）、第 4 步「查看您的新计划」（深色空间就绪卡片 + 核心安全与免越权承诺 + 交互协议勾选与最终确认）。桌面端固定 400px 左侧信息操作栏 + 右侧大画幅交互区，移动端单列自适应 | 原 5 步引导（欢迎 / How / 应用 / 模型 / 建 bot）逻辑较为松散且缺少商业级订阅流的高级质感。本次将欢迎与使用方式并入 Step 1，模型导入与助理方案并入 Step 3，并引入明确的方案对比与就绪确认，使整体流程目标聚焦、信息层级清晰 | 结构完全对齐 SpaceXSI Accounts 设计语言；保持原有 `OnboardingResult` 接口与 `CHOICES` 导出，无缝兼容 `App.tsx` |
| C-57 | 设置分段 Tab 首次打开时的选中胶囊位置 | `Tabs` 用 `null` 表示段位尚未测量，等待所有段的 `onLayout` 完成后，才按真实坐标初始化指示器；用户点击前若布局尚未就绪，不使用占位坐标启动动画 | 首次渲染时未测量的段原以 `0` 作为坐标；若默认选中项不是第一段，部分段先完成测量就会被误判为初始化完成，指示器留在左侧，点击后才校正 | 设置内默认选中非首项的分段控件首次显示时，胶囊与所选文字对齐，不再出现左侧挤压 / 错位 |
| C-58 | 消息气泡底部的时间与操作（`Messages.tsx`） | 用户消息与助手回复的气泡下方各有一行元信息：**时间**（`MsgMeta`，`12 小时制 HH:MM`，跨天补 `M/D`，取自消息的 `sentAt` 时间戳）+ **复制**（纯图标，写系统剪贴板，1.2 秒内显示对勾反馈）+ **编辑**（纯图标，仅用户消息；把正文回填进底部输入框，由用户改完再发，不做静默改写原消息）。按钮无可见文字，仅保留图标（22×22 紧凑圆钮），无障碍标签（`accessibilityLabel`）保留。时间戳由 `App.push()` 在消息入列时统一补齐（`sentAt`）；存量消息没有该字段则不显示时间，按钮照常可用。宿主 grant 同步放开 `clipboard`（`apps/desktop/src/main.rs` 的 `GRANTED` 与 `apps/mobile/Pally/HomeViewController.swift` 两处一致） | 「编辑」不发明语义：NSH 侧没有可改写的消息后端，回填输入框是唯一诚实的实现；`TextView` 的 `selectable` 已覆盖长按选词，复制按钮负责整段 markdown 原文。剪贴板是宿主能力，未授予时 `writeText` 会拒绝，按钮静默不报假成功 | 每条消息都能一键复制整段原文；用户消息可回填再改；时间只在有 `sentAt` 时出现 |
| C-59 | 设置下拉面板水平居中 | 画廊 `Select` 的 `align` 默认值从 `start` 改为 `center`：面板左右中心对准触发器中心，面板比触发器宽时两侧同时外扩、两边留白相等；设置里「界面语言 / 时区」两处显式 `align="end"` 撤销 | 内容列两侧有 32pt 内边距，居中后两侧留白均匀，面板不压在触发器边缘 | 消除下拉菜单向右溢出的视觉不协调 |
| C-60 | 桌面端多层级性能优化（2026-10-30） | ① **字节码直载**：桌面壳 `main.rs` 与 `gallery.rs` 嵌入并加载 `bundle.nshc` 预编译 QuickJS 字节码（`Bundle::bytecode`），跳过启动时百 KB JS 源码的词法/语法解析与编译；② **Cargo 依赖全速优化**：`apps/desktop/Cargo.toml` 配置 `[profile.dev.package."*"] opt-level = 3`，根除 debug 模式未优化运行引起的 10x-50x 界面渲染与 QuickJS 脚本执行卡顿；③ **SVG/Path2D 零分配缓存**：`icon-base.tsx` 缓存 Path2D 路径实例，避开每次重绘/悬停/滚动的字符串分割与 SVG 路径重复解析；非原生 SFSymbol 快速通道直返 Canvas；`Avatar.tsx` 与 `Spinner.tsx` 静态 Path2D 预实例化；④ **滚动阻尼去抖**：`ScrollShadow` 对 `startFade`/`endFade` 动画值做阈值阻尼（`>0.005`），滚动中段满值时彻底停止向宿主提交冗余动画更新批次；⑤ **会话卡片分发优化**：`MessageView` 按固定的 `m().kind` 静态 switch 分发代替 12 个空 `<If>` 节点，极大精简响应式图；⑥ **轮询零拷贝**：`bridge.rs` 轮询改用 `take()` 取用 JSON 数组，消除轮询周期内的数据深拷贝 | 符合 NSH 响应式与跨平台渲染架构；各组件状态与动态访问器完全保留 | 消除启动白屏与冷启动延迟，大幅提升滚动帧率与界面交互流畅度，CPU/内存开销明显降低 |
| C-61 | 智能 UI 接进真实回答（2026-10-30） | 系统提示词（`apps/cli/src/runtime/mod.rs` 的 `UI_PROGRAM`）要求模型对结构化回答在末尾输出 ```` ```ui ```` 程序块；`shared/ui/src/ui-program.ts::parseReply` 用 `parseUI` 校验（能解析 + 有 `root` + ≤ 32KB），`App.tsx` 把 `task.result` 拆成 `kind:"bot"` 正文气泡 + 每个合法程序的 `kind:"intelligent"` 卡片；校验失败**整段回落文字气泡**（不渲染解析错误框）。`intelligent-ui-lang.ts` 补成员访问 `rec.field`：此前 `@Each(rows, "r", Text(r.subject))` 在解析层直接报错，模型无法把对象列表铺成列表 / 表格 | 此前 `kind:"intelligent"` 只有 `data.ts` 里一条写死的西湖行程；真实任务结果在 `App.tsx` 一律 `push(..., kind: "bot", text: t.result)`，所谓「智能 UI」从未接进链路（人工报「我让他读邮件，还是用文本回复」） | 邮件 / 日程 / 清单这类结构化回答能出可交互卡片；模型不配合或程序写坏时退化为原文，不出现红框 |
| C-62 | 右侧多标签工作面板整合与时间线迁移（2026-10-30） | 右侧停靠列升级为四标签工作面板（`Timeline.tsx`），支持在「当前电脑」「资源」「交付文件」「时间线」之间快速切换。对话页右上角「查看电脑」按钮直接打开该面板并预设至「当前电脑」（复用 `ComputerScreen`，带有接管控制开关与沙箱状态）；首页与对话页「打开时间线」按钮共用该面板并预设至「时间线」；新增「资源」与「交付文件」面板视图，满足会话过程中对远程环境、授权配额及生成交付物的快速查阅需求 | 2026-10-30 人工指示「对话模式点击电脑按钮，打开跟时间线一样的；里面有 tab 分别切换：当前电脑、资源、交付文件、时间线，把时间线迁进去」。将原先独立的查看电脑占位弹窗与时间线停靠列融合，消除死入口与信息碎片化 | 顶栏入口统一联动，面板支持展开全屏与停靠列；时间线原有日程与自动化功能完好保留 |
| C-63 | 全息棱镜着色器背景（`PrismaticBackground`） | 纯 **WGSL GPU 着色器实现**（`shared/components/src/PrismaticBackground.tsx`），对齐 NSH `<Shader>` 原语规范（`fn shade(uv: vec2f) -> vec4f`）：高调淡雅粉紫底色（莫兰迪基调）+ 纵向细棱镜光谱带（左侧红/绿/蓝色散、青绿柔光、中间透白、暖桃橙晕光、薰衣草紫幕、右下深天蓝耀斑）+ 双频丝绸微浪微动 + 整数散列消除断层的胶片微颗粒；参数 `speed` / `intensity` 通过 uniforms 传递，支持 `paused` 控制时钟；子节点叠在着色器层之上 | 按照 NSH 原生着色器规范（PR #517 契约），平台由 wgpu（Metal/Vulkan/D3D12）或 WebGL 2 在 GPU 逐像素执行计算；组件本身只写 WGSL 与 uniforms，不垫纯色底、不设前景卡片（前景由调用方的 children 决定） | 画廊 Layout 分组上线 `PrismaticBackground`（`kit-prismatic-background`），展示真实 WGSL GPU 着色器效果与流速、光强、暂停调节控制。**运行时前提**：`<Shader>` 元素在 NSH PR #517（2026-10-27 合入 `main`）才有，v0.3.0 发布版（2026-10-26 打标）的运行时里没有——`(Nsh as any).Shader` 为 `undefined` 时组件回退成空 `View`（画廊页面会用 `shaderSupported` 先出警告条）。要看到真实渲染，须 `curl -fsSL https://nsh.dev/install.sh \| sh -s -- --source` 从 `main` 构建运行时（本机已按此装好，`nsh run apps/gallery` 即用新宿主） |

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
  `apps/gallery/App.tsx` 的 import 本就未使用，直接删除；`shared/ui` 无使用。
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
| v0.7.0 | 2026-10-27 | **占位盘点与假数据清理（人工指示「找出只是占位没有真正实现的」）**：新增 C-34…C-37 台账；首页四张假数据卡（邮件 41 封 / 假日程 / 假播放器 / 健康圆环）改诚实空态，RecapTile 与「省下时间」假指标下线，默认布局只留真实数据卡；Composer 假附件移除；设置假 900ms 延时移除；首页 Frame/hidden 响应式修复（accessor 化 + Kit ToggleButton）、App 视图互斥修复（wide()=true 永真导致主页/会话同屏）、Chat 头部新增主页按钮 | — |
| v0.8.0 | 2026-10-27 | **顶栏原生控件清场（人工指示「桌面端不要宿主原生组件、全用画廊 Kit」）**：删除 `src/nativeui.tsx`（`BarButton`/`SendButton`/`BarSwitch` 平台分流 + `PallyGlassCapability` 探针），App 根部探针挂载移除；顶栏/返回/主页/查看电脑按钮换 Kit `StyledButton`（Secondary 档）、侧栏主页换 `ToggleButton`（选中态）、发送键换 Primary 三态实例；C-29/C-30/C-32/C-33 随之补记覆盖。宿主侧 `glass.rs` / `ProminentGlassButtonComponent.swift` 注册保留但已无模块引用；lucide 表补 `arrow-up`/`square` | — |
| v0.9.0 | 2026-10-27 | **弹窗换画廊 Modal（人工指示「设置和添加的 dialog 也用画廊 Modal」）**：画廊 `kit-overlays` 自 ModalDemo 提炼可复用 `Modal` 并导出；设置 / 新建 bot 改为主模块内 Modal 卡（`dialog` 信号切换、props 内联 accessor），P0.15 原生窗口路径整体删除（壳 `dialogs.rs` + build.rs dialog 包 + 模块 `Dialogs*.tsx` / `dialoghost.tsx` / `dialui.tsx`）；C-12 补记覆盖。壳侧剩余原生面只有高风险面板（panels.rs）与玻璃注册（闲置） | — |
| v0.10.0 | 2026-10-27 | **设置弹窗关闭钮换画廊 Kit（人工报「设置页面弹窗里没有用画廊的关闭按钮」）**：`SettingsDialog` 右上角自绘 36×36 ✕（`<View>` + lucide `x`）换成 Kit `CloseButton`（24×24、`bg-default` 底、muted 图标、按下 scale 0.93），与新建 bot 卡同一枚；无障碍标签保留「关闭设置」。C-12 补记 | — |
| v0.11.0 | 2026-10-27 | **画廊组件补齐（人工报「很多地方没用画廊组件或使用错了」）**：① 画廊 `StyledButton` / `CloseButton` 的 `disabled` 收访问器并在 JSX 里现读（修「新建 bot 输入了名字、创建钮还是灰的」这一挂载快照 bug）；② `kit-navigation` 导出可复用 `MenuBody`（`MenuEntry` 加 `disabled` / `checked`），`KitPopover` 成为 app 菜单的唯一挂法；③ Sidebar 的 ⋯ 钮改为悬停出现（`onHoverIn/Out` + `<If>`）+ 画廊 `StyledButton`，手写 BotMenu 卡删除、菜单换 `KitPopover` + `MenuBody`、删除确认换画廊 `AlertDialog`（C-10 / C-11 解除）；④ Chat「添加」菜单同换 `KitPopover`（C-8 解除）；⑤ Sidebar 移动端「新建 bot」从自绘 `GlassButton` 换画廊 `StyledButton`（C-29 口径统一） | — |
| v0.12.0 | 2026-10-27 | **剩余自绘按钮清场（人工选定「首页 + 任务页 + GenUI」+ 引导页主按钮换 Kit Primary）**：Home 的移除组件钮（→ Danger Soft iconOnly）、布局排序箭头（→ Ghost iconOnly，`disabled` 走访问器，到头 0.5 不透明度）、空态「添加组件」（→ Primary lg）、「恢复默认」（→ Ghost sm），`GlassButton` 在 Home 退场；Tasks 的「审批 <risk>」（→ Primary sm）；GenUI 的「导航」（→ Secondary，C-20 更新）、「预订」（→ `<If>` 双实例：选中 Primary「已选」/ 未选 Secondary，「`on` 在 `.map()` 里是快照」这一坑同时绕开）、「合并并部署」（→ Primary lg）；Onboarding 主按钮（→ Primary lg + `disabled` 访问器 + `loader-circle` 忙碌档）、「跳过」「暂时跳过」（→ Ghost）、模型导入「导入」（→ Primary sm）。画廊 lucide 表补 `git-merge` / `navigation` | — |
| v0.13.0 | 2026-10-27 | **设置页补齐（人工报「不够完善、很多功能缺失」）**：① 偏好与已连应用经 `Storage` 跨启动保留（`pally.prefs` / `pally.connections`，读到前不回写；C-6 补记）；② 去假数据——删掉「电脑时长 38 / 100」「11 月 1 日重置」「Bot n / 10」与写死的「时区 CST」「Bot 回复口吻」，换成真实数量 + 诚实页脚；③ 外观（跟随系统 / 浅色 / 深色）走 `nsh` `setColorScheme` 并持久（深色尚未逐控件适配，页脚写明）；④ 账户名字可改（写进 `prefs.userName`，侧栏与主页问候当场更新），邮箱只读并说明 `device.*` 未接；⑤ 免打扰起止时段可调、每日汇总加 12:00 档；⑥ Bot 可改名 / 删除（画廊 `AlertDialog` 确认），断开应用加二次确认；⑦ 新增「关于」段（版本与 `nsh.json` 单一来源 `APP_VERSION`、许可致谢、本机存储说明；检查更新占「待接入」）；`Icon` 表补 `help` 字形 | — |
| v0.14.0 | 2026-10-27 | **宿主原生组件整批撤销（人工指示「我不需要这个了」）**：桌面壳删除 `src/bridge.rs`（`PallyBridge` 数据桥）、`src/glass.rs`（`PallyGlassButton` / `PallyProminentGlassButton` / `PallyNativeSwitch` / 能力探针）、`src/chrome.rs`（玻璃外壳四件 + `PallySFSymbol`），`panels::decide_item` 随之删除，`Cargo.toml` 去掉仅供这些组件用的 objc2-app-kit features；`ipc.rs` 保留（`panels.rs` 的审批 / 密钥原生面板仍在用）。后果：图标一律 `<Canvas>` 画 lucide、玻璃走 TSX 自绘、CLI 数据通道暂空（C-25 / C-30 补记）；`docs/ARCHITECTURE.md` §2.4.1 与 `docs/API_SPEC.md` §9 的桥契约保留并标注「暂无实现」 | — |
| v0.15.0 | 2026-10-27 | **props 解构清场（`nsh build` 诊断 57 条 → 0）**：`shared/ui` 里所有组件由 `({ a, b })` 改成 `props: {...}` + 读 `props.a`（Avatar / Icon / Messages / GenUI / Home / Onboarding / ComputerScreen / Tasks / Chat / Settings / Sidebar / NewBotDialog / ui 共 13 个文件），默认值改用访问器（`const size = () => props.size ?? 40`）。顺带修三处**由快照造成的真 bug**：`Settings.SectionBody` 的 `switch (id)` 改成分节组件 + `<If>` 分派（设置左栏切分组此前不换内容）、`Messages.MessageView` 的 `switch (m.kind)` 同样改 `<If>` 分派 + 收窄类型的子组件（审批 / 任务卡状态此前不更新）、`Tasks.TabBar` 的选中态与徽标改为访问器 + 当场读（`App.tsx` 相应改传 `tab` / `unreadCount` / `needsCount`）。设置相关的 props 契约同时改成访问器（`prefs: () => Prefs`、`bots: () => Bot[]`、`connections: () => Record<AppId, boolean>`） | — |
| v0.16.0 | 2026-10-27 | **派生值当场读（C-28 的第二类）**：把「算进 const 再喂样式 / 属性」的选中态改成当场读信号，涉及 `GenUI` 的酒店钉子与卡片描边（`focus()`）、车型单选（`sel()`）、`Onboarding` 的应用选择格与模板单选（`apps()` / `tpl()`）、`Messages` 的草稿展开（`open()`）与权限勾选（`on()`）、`Tasks` 「本机任务」的审批行（`liveApprovals()`）、`Sidebar` 每行的选中与打字态（`activeId` / `typing` 改访问器）、`Settings` 已连 / 可用两组名单（`connections()`）。这些此前点下去高亮、勾选、展开都不动 | — |
| v0.17.0 | 2026-10-27 | **数据 props 全部改访问器（C-28 收口）**：`App.tsx` 传给 `Sidebar` / `Home` / `Chat` / `TasksPage` / `Settings` 的 `bots`、`typing`、`connections`、`bot`、`enterToSend`、`userName`、`prefs` 一律由值改成 `() => T`，组件内部当场读——新建 bot、切换会话、连接应用才立刻反映到界面。显隐不再用 `if (!props.visible) return null`，而是组件根节点包 `<If when={props.visible()}>`（`visible` 也收访问器）——不渲染时子树卸载（与原 `return null` 等价，子树里的草稿 / 搜索词会重置；组件自身的信号仍活着）。消息卡片的 `m` 同样改成访问器（`m: () => Extract<Message, { kind }>`），审批通过 / 拒绝、任务进度才会当场换卡；`MessageView` 的分派与卡片收窄类型同步调整，可空字段在读时用 `!`（`props.m()` 每次返回新对象，TS 无法跨调用收窄） | — |
| v0.18.0 | 2026-10-27 | **首页示例数据与时间线（人工指示）**：C-38 覆盖 C-36——首页各小部件一律显示示例数据，未连接改为标题行小「连接」钮；天气卡重绘为渐变深色卡（逐小时 + 风/湿度/体感）；三列看板各自配色（等处理琥珀 / 进行中蓝 / 今日完成绿）且滚动内容右留 12pt 槽；「自定义」改为右上角圆形图标钮；首页顶部摘要改为三行要点（待办 / 邮件 / 日程，每行挂真实应用图标而非 emoji），新增 C-39 右侧时间线面板（首页与对话页右上角入口）；C-40 滚动统一 `ScrollShadow`（新增 `edge` 色参数）；引导页左右交换（表单在左、画面在右），连接步改为顺时针缓转的应用图标环（`nsh` `createAnimatedValue` + `keyframes` 无限循环 + 反向自转保持图标正立） | — |
| v0.19.0 | 2026-10-28 | **空壳排查与真实化（人工指示「空壳的都帮我真实实现」）**：C-41 恢复被误删的宿主数据桥（`bridge.rs` + `panels::decide_item` + `native_components()` 注册），对话发送 / 任务与审批快照 / 模型导入重新闭环；C-42 把无动作入口逐个接到真实落点（导航与部署地址走 `openUrl`、顶部摘要与各小部件可点、时间线按日筛选且事件点开进会话、查看电脑给说明）；C-35 停止伪造语音转写结果 | — |
| v0.20.0 | 2026-10-28 | **首页视觉打磨（人工指示「音乐/邮件/日历/提醒的底色没变，顶部右边空间浪费」）**：小部件按应用上色并换微透明白卡（C-43）；顶部三行摘要右侧加堆叠预览（悬停铺开）与明细浮层，点开列出具体哪几件、可跳时间线或邮件助理；回忆卡改用渐变 + 纯样式相片拼贴（原 Unsplash 图因无 `network` 能力从未加载）；音乐卡控件改为可点 | — |
| v0.21.0 | 2026-10-28 | **侧栏背景主题（人工指示）**：侧栏底色从写死的 `#FAFAF9` 改为五档可选（花瓣 / 薄雾 / 草地 / 黄昏 / 纯色），偏好 `prefs.sidebarBg` 跨启动保留，设置 → 通用 → 外观 里用缩略图选择器切换（`SidebarBgPicker.tsx`）；画廊 `ScrollShadow` 补 `edgeTop` / `edgeBottom`（渐变底色的上下渐隐层需要不同色）。**只改左侧栏**，主内容区不变（C-44） | — |
| v0.22.0 | 2026-10-28 | **看板三列卡片左右缩进修正（人工指示「这几张卡片里面的左右 padding 不对，不一致」）**：滚动内容原先单带 `paddingRight: 12`（滚动条槽）导致卡片左 14 / 右 26，改成视口 `marginRight: -12` 外扩 + 卡片回缩，左右都缩进 14，滚动条落进卡片与列边之间的缝里（C-46） | — |
| v0.23.0 | 2026-10-28 | **首页小部件两列网格（人工指示「下面的卡片应该一行 2 张」）**：网格桌面从 3 列改为 2 列（容器 1180 不变），`Frame` 跨列改为 span 2 / span 1 两档（span 3 会撑出隐式第三列），添加清单同列数（C-45） | — |
| v0.24.0 | 2026-10-28 | **时间线改右侧停靠列（人工指示「不要 overlay 遮住，右边再出现，像右边的侧边栏」）**：C-39 覆盖——`Timeline` 从 Overlay 浮层（满幅背景幕 + 圆角面板）改为主行里的最后一列，开着时把 Home / Chat 挤窄，不盖遮罩；桌面宽 396、移动端占满整行（同帧 Home / Chat 隐藏）；非模态 → 无 ESC，关闭走右上角 ✕；显隐可见性改为 Home / Chat / Timeline 三方互斥；首页时间线钮改为常驻右上角（与对话页「查看电脑」同位同规格） | — |
| v0.25.0 | 2026-10-28 | **性能与清场（人工指示「优化性能和代码，移除没有用的」）**：`deriveTasks` 收敛为 App 层一次 `computed`（并 `cliTasks`），Home / TasksPage 一次遍历分三桶，Sidebar `anyBubble` / Timeline `entries` 提 `computed`（C-47）；删旧布局渲染器四件套、`ui.tsx` 的 `GlassButton`、9 处 `export { cn }` 转发与散落未用 import，净减约 420 行 | — |
| v0.26.0 | 2026-10-28 | **时间线停靠位置修复（人工报「时间线出现的位置不对，是在中间内容区域的右边」）**：v0.24.0 实现里打开时间线时把 Home / Chat 整个卸载（`visible &&= !timelineOpen()`），主行只剩 [侧栏][时间线] 从左排——时间线悬在中间、右侧留白，与 C-39「挤窄」定案不符。改为：桌面端 Home / Chat 在时间线开着时**保持可见被挤窄**，时间线自然贴住窗口右缘；移动端维持占满整行、Home / 任务页 / Chat 同帧隐藏（任务页此前漏藏，一并补上）；移动端时间线显隐改为只由开关决定（原还要求 `onList()`，会话内打开会空屏） | — |
| v0.27.0 | 2026-10-28 | **时间线去 AI 感重绘 + 弹出动画 + 全屏遮罩态（人工指示「美化一下…AI 感有点大…需要动画…点击变成类似全屏，不挤压中间内容，上面是遮罩，全屏可选更多时间」）**：① 事件行去卡片化——无圆角盒底，纯排版（时间 + 轴点 + 圆底图标 + 文字），悬停整行浅底仅助理行可点；日期条从描边圈选中改实心黑圆片，今天小绿点；新增「现在 HH:MM」红指示线（第一条未开始的事件前插入）。② 打开入场动画：桌面右滑 + 淡入（240ms easeOut），移动端上滑；`createAnimatedValue` 驱动 `transform` / `opacity`（C-28）。③ 全屏态：右上 `maximize-2` 展开为根 surface 顶层 Overlay（背景幕 rgba(0,0,0,0.32)，**不挤压中间内容**——不是主行列），右侧抽屉内月历可选 5 天条之外的任意日期（选中日改存相对天数，月历与 5 天条共用一份信号）；窄窗口（<720）抽屉内纵排（月历在上），宽 620 或占满全宽；`minimize-2` 收回停靠态；ESC 关全屏（Overlay onCancel）。选中态在停靠与全屏间共享，双向一致 | — |
| v0.28.0 | 2026-10-28 | **时间线配色收敛与「抖动」修复（人工报「还是很丑、都还有抖动、颜色搭配不好、AI slop 太重」）**：① **配色四档**——原来每条日程各配一份粉彩底（紫/粉/蓝/橙/黄）加助理三色，七八种色乱撞；现在只有中性（你自己的日程 / 轴点）、琥珀（等你确认）、蓝（正在处理）、accent 绿（今日 / 现在）；已完成的助理行降级回中性灰，轴点直径 **恒定 7px**（进行中只用外圈光晕区分，原来 9px↔7px 会随状态跳）。② **抖动真因**——`DayStrip` 里「今天」的小绿点原来是条件挂载，切日期时该点连 `gap` 一起增减约 8px，**整条日期条变高、下方列表跟着上下跳**；改成常驻占位（选中时透明）。助理任务的落轴时刻原来是按下标直接派生（`taskAt(i)`），宿主快照换个顺序或增删一条就整列重排；改成先按稳定键（`kind:botId:title`）排序再按序落格。③ **动画真正生效**——动画值原建在组件体里（组件只挂载一次），实际只有 App 启动那一下会播放；改由 `effect` 监听开关每次打开重播，并在动画收敛后撤掉 `transform` / 动画 `opacity`（静止面板长期挂合成层会让内部滚动发涩）。④ 底注说明句（「带助理头像的是它在替你办的事…」「月历里可选 5 天条之外的日期…」）与右侧「我」字删除——旁白式文案也是 AI 感的大头；面板底色统一 `#FAFAF9`，`ScrollShadow` 的 `edge` 随之同步 | — |
| v0.29.0 | 2026-10-28 | **时间线展开态改为占满主内容区 + 补全日历（人工指示「展开后相当于一直会到侧边栏那边、把整个主内容区域都占了；跟我完整的日历功能一样；不需要遮罩，还是当前这样，只不过相对把中间整个内容区挤掉了」）**：① 展开态**不再是 Overlay + 背景幕**，回到布局里的一列——`flex: 1`、宽 100%，占满从侧栏右边到窗口右缘的整个主内容区；`App` 新增 `timelineFull` 信号并与 Home / Chat / 任务页显隐联动（展开时它们同帧让位），关闭时间线一并复位。② 展开态补全为完整日历：月历格子下带事件点（**固定三槽位**、缺的透明，格子高度不随事件数变）、跨月导航 + 「今天」回跳；右侧当天议程抬头（日期大字 + 星期 / 今天 + 「N 项安排」）；宽 ≥900 分左右两栏，窄窗口纵排。③ 展开按钮只在桌面停靠态出现，展开态换成「收起全屏」（移动端停靠本来就是整页，不出现展开钮）；点助理事件仍走「关掉时间线 → 进会话」 | — |
| v0.28.0 | 2026-10-28 | **首页小部件统一高度（人工指示「日历和提醒事项高度一样，为什么天气 / 邮件 / 健康 / 音乐 / 便签 / 回忆不一样」）**：`Tile` 加 `minHeight` 常量（260），8 张卡等高、行与行也等高（C-48）；天气卡收紧（温度字号、逐小时条内边距与间距、风 / 湿度 / 体感改单行）以落进统一高度 | — |
| v0.28.1 | 2026-10-28 | **首页小部件外链授权修复（人工报 `openUrl: notes: URLs are not granted`）**：`shared/ui/nsh.json` 补 `capabilities.openUrl.schemes`（https / music / ical / x-apple-reminderkit / notes / photos-redirect）。此前点便签 / 音乐 / 日历 / 提醒 / 回忆卡会因 scheme 未授权抛 `TypeError`，现能正常唤出系统 app（C-49） | — |
| v0.28.2 | 2026-10-28 | **首页卡片圆角描边修复（人工报「四个圆角有点问题，边框像被裁切了」）**：把 Home 卡片的 1px 描边从 `boxShadow: 0 0 0 1px` 换回真 `borderWidth: 1`（内部列表白卡 / 看板卡 / `TaskRow` / 便签 / 回忆 / 顶部小卡 / 添加清单图标底 / 编辑态浮层 / `Tile` 外圈），圆角处不再露方角（C-50）。同类写法在 `GenUI` / `Messages` / `Onboarding` 等还有 27 处，未处理 | — |
| v0.28.3 | 2026-10-28 | **首页卡片圆角黑边二分（人工复报「四个角还是黑的，像裁切失败」）**：把 v0.28.2 改成的真 `borderWidth` 连同卡片阴影全部撤掉（日历 / 提醒 / 邮件内部白卡、看板卡、`TaskRow`、便签、回忆、顶部小卡、添加清单图标底、`Tile` 外圈），只留底色 + 圆角，用于判断黑角来自「1px 线条 / 阴影」还是「圆角裁切本身」；编辑态浮层退回原 `inset` 阴影环。**临时态，等人工看图后再定案** | — |
| v0.30.0 | 2026-10-28 | **时间线补自动化 / 定时任务的查看与管理（人工指示「全屏的时候…这里会出现一些自动化、定时任务…可以去查看和管理自动化任务」）**：展开态右栏加「日程 / 自动化」分段（`ToggleButton` 对，停靠态不变），自动化页列出每条定时任务（开关 / 下次运行 / 立即运行 / 编辑 / 删除；删除二次确认，编辑是名称 + 每天 / 每周 / 每月 + `HH:MM` 的 `Modal`）；自动化按触发时刻混排进当天议程与 5 天条（淡紫一档 + 「自动化」标签，点开先展开再跳管理页并高亮），月历格子的点计入当天触发的自动化。数据是本地 mock（`AUTOMATIONS` / `Cadence`，C-51），执行本身待 `pally` 的 schedule 能力 | — |
| v0.31.0 | 2026-10-28 | **首页顶部摘要改两列 + 明细气泡贴数字（人工指示「左边三条右边三条；悬浮具体的数据时在那个数据旁边出现，不要跑到最右边」）**：六条要点桌面两列（左待办 / 邮件 / 日程、右消费 / 运动 / 心情，网格竖排填充）、移动一列六行；每行明细从「行尾堆叠小卡（悬停铺开）+ 点按 `KitPopover`（锚在行尾）」换成画廊 `KitTooltip` 挂在那一句总结上，指针停上即贴着数字弹出；行尾小卡与点按浮层撤掉，点按落点改为整行（C-52） | — |
| v0.31.1 | 2026-10-28 | **首页「自定义主页」钮挪到内容最底部（人工指示「设置按钮应该在这个卡片的最底部」）**：页头右上角原先并排的「打开时间线」+「自定义主页」/「完成」只留时间线钮；「自定义主页」/「完成」改到内容列最下方单独一行、水平居中，两模式共用同一槽位（C-53） | — |
| v0.31.2 | 2026-10-28 | **首页「打开时间线」钮改到内容区右上角常驻条（人工指示「应该放在整个屏幕的右上角，跟对话页那个电脑按钮位置保持一样」）**：首页整页改成与 `Chat.tsx` 同构的「56pt 常驻条 + 滚动内容」纵列，条内只有右对齐的那枚玻璃钮（规格 / 边距与「查看电脑」一致，不随内容滚动、贴住内容区右缘）；原先它在滚动内容里那层 1180 居中列的表头行里，宽窗口下离开屏幕右缘、内容一滚就跟着走（C-54） | — |
| v0.32.0 | 2026-10-28 | **首页顶部摘要改回显式两列（人工报「待办 / 邮件 / 日历 应该在左边三行、右边也是三行」）**：C-52 原本用网格 `gridTemplateColumns: repeat(2, 1fr)` + `gridAutoFlow: "column"` 竖排填充，但 taffy 上 `column` 分组不可靠，六条按行穿插（左列变成 待办 / 日程 / 运动）。改成两个显式 flex 列：左列 待办 / 邮件 / 日程、右列 消费 / 运动 / 心情（各三行），移动端两列纵排仍是六行 | — |
| v0.32.1 | 2026-10-28 | **对话页输入框文字垂直居中（人工报「区域确实是垂直居中，但文字没有」）**：`Composer` 的输入框不再自己撑 `minHeight: 40` + `paddingVertical: 8`（期望 8 + 22 + 8 填满 40，但 `lineHeight` 只是行盒上限、平台算出的行更矮，差额落在内容下方 → 文字偏上），改由 `minHeight: 40` + `justifyContent: "center"` 的包壳居中，文字中线与左右两枚 40pt 圆钮齐平；包壳收点击并 `focus()` 输入框，命中区不缩水（C-55） | — |
| v0.33.0 | 2026-10-28 | **Onboarding 全新 4 步流程与 SpaceXSI Accounts 架构复刻（人工提供 SpaceXSI 4 步参考页面）**：将原 5 步引导重构为 4 步现代订阅流（Step 1 创建空间与使用方式、Step 2 登录连接账户与应用、Step 3 挑选四大助理方案与一键导入模型密钥、Step 4 查看新计划与就绪条款确认）；桌面端采用 400px 左侧固定信息操作栏 + 右侧大画幅交互区，移动端单列自适应（C-56） | — |
| v0.34.0 | 2026-10-28 | **真机闭环修复（消除空壳/占位）**：① CLI `TaskView` 增加 `result` 字段，模型运行完成保存最终文本并在 `task.list`/`task.show` 返回；② 宿主桥与 App.tsx 打通任务回填与 Typing 联动，对话页发送后真正获得模型回复（C-34 闭环）；③ `server.rs` 修复 `approval_decide` 批准后遗漏执行 pending_exec 的空壳问题，真正异步调用 `execute_approved`；④ 补充 `task_run` 的事件观察者落库，审计日志完整可查；⑤ 时间线自动化配置由 Storage 真正持久化，立即运行下发真任务给 CLI | — |
| v0.34.1 | 2026-10-28 | **Onboarding 第四步升级为 3D 翻转工牌卡片（人工指示「移除原挂绳工牌，换成参考网页里复刻的旋转/可翻转卡片作为工牌，显示自定义助理」）**：移除 `LanyardBadge` 挂绳，替换为 `FlippableBadgeCard`（正面深海蓝经典工牌，显示自定义助理 Avatar / 姓名 / 职责 / 主题色与 NO.0001 工牌号；反面白底权益明细与已连接应用；支持点击卡片或按钮在 3D 空间平滑翻转） | — |
| v0.34.2 | 2026-10-28 | **Onboarding 顶栏返回按钮避让 macOS 原生红绿灯（人工指示「至少要在红绿灯右边」）**：桌面端顶栏 `paddingLeft` 从 24 改为 82pt，保证「返回」按钮起点完全处于 macOS 原生红绿灯（结束于 x≈70）右侧；中间「第 X 步」指示器改为全窗口绝对居中 | — |
| v0.34.3 | 2026-10-28 | **对话页底部输入框修复、按键快速发送与 QUEUE / STEER 模式支持（人工报「底部输入框不能用，按键快速发送，支持 QUEUE 和 STEER 模式，默认是对列」）**：① 移除包壳 `onPress` 手势拦截，修护输入框光标/点击不可用；② `<Input multiline>` 接入 `submitBehavior` 与 `onSubmit`，打通回车发送；③ 补齐 `pointerEvents="none"` 渐变层；④ 新增 QUEUE (队列模式，默认) 与 STEER (引导插话模式)，配备模式切换胶囊与 `alt+m` 快捷键；⑤ 全面支持快捷键发送（Enter 发送、Shift+Enter 换行、⌘Enter 快速引导发送）（C-55） | — |
| v0.35.0 | 2026-10-29 | **设置 Tab 首次显示错位修复**：画廊 `Tabs` 不再把尚未布局的坐标 `0` 当成真实坐标；等待全部分段完成 `onLayout` 后，再初始化选中胶囊，避免默认选中项不是首段时首次打开挤到左侧（C-57） | — |
| v0.35.1 | 2026-10-29 | **消息气泡补时间与操作（人工指示「用户发的消息下面要有时间、复制、编辑按钮；回复也要复制和时间」）**：`Messages.tsx` 新增 `MsgMeta`，用户气泡下为「时间 + 复制 + 编辑」、助手气泡下为「时间 + 复制」；`Message` 增加公共字段 `sentAt`（`App.push` 统一补齐）；「编辑」把正文回填底部输入框；宿主与移动端 grant 放开 `clipboard`（C-58） | — |
| v0.35.2 | 2026-10-29 | **助理自定义从套餐那屏挪到「查看您的新计划」的工牌旁（人工指示「自定义助理名称与外观不在套餐这屏，去我那个查看新计划那边设置，因为那里有个卡片，可以翻转的」）**：第 3 步底栏的「自定义助理名称与外观」按钮与右栏的自定义表单整块移除，第 3 步回到纯套餐选择（卡片 + 一键导入模型密钥）；第 4 步在可翻转工牌下方新增同一枚入口按钮（`pencil` / 收起时 `chevron-up`），展开后是收窄到 560 的名称 / 职责 / 主题色编辑卡，改完工牌正面即时反映。`customMode` 信号随之只在第 4 步使用 | — |
| v0.35.3 | 2026-10-29 | **「带上你自己的密钥」从套餐页拆成独立一步（人工指示「带上你的密钥不需要在套餐下面显示，选完套餐点继续后新增一个流程，那里导入 agent 里的配置」）**：引导从 4 步变 5 步——第 3 步只留四档套餐卡 + 每月/年度切换，第 4 步新增「接入你的模型」（左栏标题 + 本机检测到的配置数摘要，右栏为本机 pi / OpenCode / Codex 配置列表与「一键导入」，无配置时提示用内置默认模型，可整步跳过），第 5 步才是「查看您的新计划」（工牌 + 助理自定义 + 条款）。顶栏「第 X 步，共 5 步」与五段指示条、主按钮文案（导入后变「完成导入，继续」）、每步免责说明同步（C-56） | — |
| v0.35.4 | 2026-10-29 | **引导第一步「使用方式」整块在右栏垂直居中（人工指示「这几个应该要垂直居中」）**：右栏容器 `onLayout` 实测视口高（`paneH`），第 1 步内容层 `minHeight = paneH - 2×paddingVertical` + `justifyContent: "center"`，标题与 1-2-3 三张卡作为一块居中；内容高于视口时仍正常向下滚。用实测像素而非 `minHeight: "100%"`——`Scroll` 的内容层没有固定高，百分比不可靠（C-56） | — |
| v0.35.5 | 2026-10-29 | **引导第一步改为先登录再开始（人工指示「一开始是没有登录账户的，这里应该让用户选择用什么登录：谷歌 / 微软 / GitHub，下方还有用邮箱登录，用邮箱会出来一个输入框」）**：左栏「当前登录账户」那张写死邮箱的卡换成登录选择——三家第三方各一行（Google / Microsoft 用字母徽标兜底、无品牌标可用，GitHub 用 `icons-brand` 的 `github`）+「用邮箱登录」展开 `Input`（`includes("@")` 才算有效，回车或按钮提交）；登录后回到账户卡（邮箱 + 「已通过 X 登录」+「切换账户」）。主按钮在未登录时禁用并显示「请先登录」，`canProceed` 第 1 步要求已登录；后续三步里写死的 `creedchung@gmail.com` 全部换成 `accountEmail()`（含工牌正面与「主要登录方式」卡）。**登录目前是 mock**（本机无 OAuth / 票据链路），接真账户只换 `SIGN_IN_PROVIDERS` 里 email 的来源（C-56） | — |
| v0.35.6 | 2026-10-29 | **引导第二步改名「连接你的应用」（人工指示「登录你的账户 应该改名成连接你的应用，因为这也是连你那些应用的数据」）**：左栏标题「登录你的账户」→「连接你的应用」，副标题改成「授权 Pally 读取这些应用的数据（邮件、日历、提醒事项…），它才能替你办事。不连也能继续，随时可以再连。」；左栏摘要卡标签「已关联账户与应用」→「已连接的应用」；右栏标题「登录以连接账户」→「连接你的应用」，计数改为「已连接 N 个应用」；应用行底注「已登录为 …」→「已关联 …」；第 1 步使用方式卡片 1 同步改名。登录本身已在第 1 步完成，这一步只管应用授权（C-56） | — |
| v0.35.7 | 2026-10-29 | **下拉面板改回水平居中于触发器（人工指示「打开的那个菜单应该跟这个选项对齐，相当于垂直居中，左右两边的位置是刚刚好的」）**：画廊 `Select` 的 `align` 默认值从 `start` 改为 `center`——面板左右中心对准触发器中心，面板比触发器宽时两侧同时外扩、两边留白相等；设置里「界面语言 / 时区」两处显式 `align="end"`（v0.35.0 之前那次右缘对齐修溢出）随之撤掉。垂直方向不变：仍开在触发器下方、间距 6px。内容列两侧有 32pt 内边距，居中后右溢出 15/20pt 不会顶出窗口（C-59） | — |
| v0.35.8 | 2026-10-29 | **助理自定义从工牌下方挪到左栏（人工指示「助理跟你的这些信息需要放到左边这边去调整，不要在它底部挤压」）**：第 5 步右栏只留工牌 + 主要账户卡 + 条款，原先工牌下方那枚「自定义助理名称与外观」按钮与折叠表单整块移除（`customMode` 信号随之删掉）；左栏在「订阅套餐与主要账户」卡下面接一条紧凑编辑区——标题 + 32pt 头像与名称输入（同一行）+ 单行职责输入 + 8 个主题色圆点与自定义取色器（22pt，窄窗口自动换行），改完工牌正面即时反映。原来是 24pt 圆点 + 多行职责 + 折叠按钮，收缩以装进 400pt 左栏（C-56） | — |
| v0.35.9 | 2026-10-29 | **删掉第 5 步的英文隐私声明段落（人工指示「Your privacy settings after unifying … 这个可以移除」）**：条款勾选卡下面那块「Your privacy settings after unifying / Pally keeps honoring Legacy (no storage)…Zero Data Retention keys apply natively.」整块移除，右栏到此只剩工牌、主要账户卡与三条条款勾选（C-56） | — |
| v0.36.0 | 2026-10-29 | **删掉第 5 步的「主要账户展示卡」（人工指示「 creedchung@gmail.com 这将成为你的主要登录方式 这个也是可以移除」）**：工牌下面那块黑圆头像 + 邮箱 + 「这将成为你的主要登录方式」整张卡移除，右栏只剩工牌 + 三条条款勾选；账户信息仍由第 1 步的登录卡与工牌正面承载（C-56） | — |
| v0.36.1 | 2026-10-29 | **第 5 步改名「创建您的助理」（人工指示「查看您的新计划 这个改成创建您的助理」）**：左右两栏的标题都改为「创建您的助理」，左栏副标题同步从「同意以下条款以完成订阅并即刻统一您的智能体空间。」改为「给它一个名字与样子，确认条款后即完成订阅。」；文件头注释与步骤注释同步（C-56） | — |
| v0.36.2 | 2026-10-29 | **接入模型的列表补源图标与「选中再导入」（人工指示「这个下方应该是各种比如 codex、open code 等等这些图标，还有他们的，你可以去选择，给它导入进去」）**：每行左侧加 28pt 源徽标（`IMPORT_SOURCES`：pi「π」蓝 / OpenCode「OC」黑 / Codex「CX」紫，未知源取前两个字母 + 灰），行改为可点选（选中 = 浅蓝底 + 1.5pt 蓝框 + 右侧实心勾），无密钥的行降透明度不可选；行内「一键导入」按钮收成卡片底部一枚 `导入 {source} 的配置`（未选时禁用、文案为「选择一份配置导入」）。只允许单选——CLI 的 `model.import.apply` 会把选中的那份设成当前使用的模型，多选没有意义；导入成功后宿主把该条从待选里摘掉，选中态由 `effect` 自动清空（C-56） | — |
| v0.36.3 | 2026-10-29 | **助理改成「预设可选 + 自定义 popover」（人工指示「他们直接出现在下方进行编辑这个处理；是那个按钮，我点击自定义的时候才会弹出一个 popover 在里面编辑；默认左侧显示默认的几个助理」）**：左栏第 5 步不再常驻名称 / 职责 / 主题色输入，改为 `TEMPLATES` 三款默认助理（Alex / Nova / Leo，头像 + 名字，选中态蓝框）横排可选，点一下即套用名字 / 职责 / 外观；标题右侧一枚「自定义」按钮，点开 `KitPopover`（300 宽、`align="end"`、锚在按钮上）才出现完整编辑表单（头像预览 + 名称 + 多行职责 + 主题色圆点与取色器 + 「完成」），点外部 / ESC / 完成收起。原来那套常驻输入撤掉，工牌正面仍随两者即时变（C-56） | — |
| v0.36.4 | 2026-10-29 | **最后一步主按钮改名「开始使用」（人工指示「确认并统一账户 改名成开始使用，那的文案也要对应修改」）**：`primaryLabel` 第 5 步从「确认并统一账户」改为「开始使用」，进行中文案从「正在统一账户…」改为「正在启动…」；该步免责说明从「点击确认即统一您的账户…保留在新账户中…」改为「点「开始使用」即完成订阅并为这份订阅创建好你的助理。你的数据始终归你所有；任何向外部产生副作用的操作都会先请你授权。」（与「创建您的助理」这一步的语义对齐）（C-56） | — |
| v0.37.0 | 2026-10-30 | **桌面端多层级性能优化（人工报「目前感觉桌面端性能有点不太好」）**：① **字节码直载**：桌面壳 `main.rs` 与 `gallery.rs` 由 `Bundle::source` 解析 JS 源码改为 `Bundle::bytecode(bundle.nshc)` 直接加载预编译 QuickJS 字节码，消除冷启动与画廊窗口的源码解析编译耗时；② **依赖全速优化**：`apps/desktop/Cargo.toml` 补 `[profile.dev.package."*"] opt-level = 3`，解决 debug 运行下 AppKit/QuickJS/Yoga 未优化造成的 10x-50x 界面卡顿；③ **矢量绘图零分配**：`icon-base.tsx` 增加 `Path2D` 实例缓存与非原生 SFSymbol 快速通道，彻底消除每次重绘/悬停/滚动时的字符串分割与 SVG Path2D 解析；`Avatar.tsx` 与 `Spinner.tsx` 预实例化静态 Path2D；④ **滚动阻尼去重**：`kit-controls.tsx` 的 `ScrollShadow` 增加动画透明度变化阈值阻尼与像素级去抖，避免滚动中向宿主持续提交冗余的满值透明度动画批次；⑤ **会话卡片分发优化**：`Messages.tsx` 的 `MessageView` 从每条消息挂载 12 个空 `<If>` 响应节点改为由固定的 `m().kind` 静态 switch 分发，会话视图内响应式节点数量减少一个数量级；⑥ **快照内存零拷贝**：`bridge.rs` 轮询改用 `take()` 转移 JSON 数据，消除轮询深拷贝（C-60） | — |
| v0.38.0 | 2026-10-30 | **智能 UI 接进真实模型回答（人工报「我让他读邮件，还是用文本形式回复我」）**：CLI 系统提示词拆成 `AGENT_RULES` + `UI_PROGRAM`（OpenUI Lang 语法 / 组件清单 / 内置函数 / 动作 / 一个读收件箱示例），结构化回答在末尾出 ```` ```ui ```` 程序块；新增 `shared/ui/src/ui-program.ts`（围栏提取 + `parseUI` 校验 + 32KB 上限），`App.tsx` 把结果拆成文字气泡 + `kind:"intelligent"` 卡片，校验失败回退原文；语言层补成员访问 `rec.field`（`@Each` 现在能取对象字段）。`task.result` 仍是字符串，`TaskView` 契约不变（C-61） | — |
| v0.38.1 | 2026-10-30 | **删掉第 5 步左栏的「订阅套餐与主要账户」摘要卡（人工指示「订阅套餐与主要账户 / Free 方案 / creedchung@users.noreply.github.com 这张卡片的内容可以删掉」）**：左栏该卡整块移除，第 5 步左栏直接是标题 + 副标题 + 助理预设区；套餐与账户信息仍由第 3 步的套餐卡、第 1 步的登录卡与工牌正面承载（C-56） | — |
| v0.38.2 | 2026-10-30 | **删掉第 5 步工牌下方的「查看权益明细（翻转卡片）」按钮（人工指示「查看权益明细（翻转卡片） 这个可以删除」）**：工牌底部的 StyledButton 移除，右栏更加聚焦工牌本体；工牌卡片整卡的点击翻转交互（`onPress={toggle}`）与反面权益明细保持保留（C-56） | — |
| v0.38.3 | 2026-10-30 | **移除主页顶栏分割线并将内容上移（人工指示「这个主页的这个上方的分割线也是不需要的。不需要，所以说你下面内容可以往上移」）**：主页顶部 56pt 常驻条（「打开时间线」所在行）底部的 1px 细线（`borderBottomWidth: 1`）移除，与 `Chat.tsx` 顶栏同构无缝融合；滚动内容顶部内边距 `paddingTop` 从 28/18pt 收紧至 8/4pt，日期、问候语与下方小部件看板整体向上平移 20pt 靠拢（C-54） | — |
| v0.38.4 | 2026-10-30 | **对话页顶栏助理按钮接入详情 Popover（人工指示「你在对话的时候，上面不是有这个助理的这个按钮吗？你点击它，它会打开一个 popover。这里面会有他具体的这些信息。嗯，这个 popover 的宽度要稍微宽一点」）**：顶栏中间的助理胶囊按钮（头像 + 姓名 + 状态灯）支持点击展开宽度 360 的画廊 `KitPopover`，居中对齐；卡片内展示大头像、助理名称、实时状态与协同关系、职能职责卡片（`bot.desc` / 预设职责兜底）、组成员清单（群组时）及消息统计与本地沙箱运行状态；左右按钮提升至 `zIndex: 2` 保证交互互不干扰 | — |
| v0.38.5 | 2026-10-30 | **右侧工作面板整合四标签并迁移时间线（人工指示「对话模式点击电脑按钮，打开跟时间线一样的；里面有 tab 分别切换：当前电脑、资源、交付文件、时间线，把时间线迁进去」）**：① 右侧停靠列升级为多标签面板（`Timeline.tsx`），顶栏配备「当前电脑」「资源」「交付文件」「时间线」4 个分段切换 Tab；② 对话页右上角「查看电脑」按钮移除占位 AlertDialog，改为直接呼出面板并预设至「当前电脑」（复刻 `ComputerScreen` 沙箱画面与接管控制开关）；③ 首页与对话页右上角「打开时间线」按钮共用该面板，呼出并预设至「时间线」页（保留原有 5 天条、事件流与完整日历展开功能）；④ 新增「资源」页（本地模型、工作区存储、应用授权与计算限制）与「交付文件」页（助理生成的 PDF/DOCX/JSON/ZIP 成果文件列表及复制路径动作）（C-62） | — |
