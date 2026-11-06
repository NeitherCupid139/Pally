# COMPAT —— `shared/ui` 的平台差异与已知取舍

> 本文件记录 `shared/ui`（NSH TSX 模块）当前的**已知差异**与**每一处刻意的实现取舍**，
> 供人工做视觉确认、供编码 agent 判断「这是 bug 还是有意为之」。
>
> 表里的每一条都是**当前状态**：`C-x` 是稳定编号，被 `docs/TESTING.md`、`docs/ROADMAP.md`
> 与源码注释引用，**不重排、不复用**；条目对应的差异消失时整行删除，编号留空。
>
> 交付 UI 只有本目录的 NSH TSX（`nsh` 元素 + signals），**禁止** `react` / `react-dom` /
> DOM API / `localStorage`（`ARCHITECTURE.md` §1.2 铁律 6）。NSH 见 <https://nsh.dev/>。

---

## 1. 写法约定（NSH 语义，改代码前必读）

这些不是取舍，是**必须遵守**的规则——违反即 bug（对应 C-28）：

| 规则 | 说明 |
| --- | --- |
| 组件体只运行一次 | Solid 式响应式：`function X(props)` 的函数体在挂载时跑一次，之后靠信号重跑派生值 |
| props **不得解构** | 解构会把访问器 / getter 变成**挂载时的快照**（`const { n } = props` 之后 `n` 永不更新）；动态值一律 `props.n` 或包成访问器 `const n = () => props.n`。传进来的 **Signal 对象**解构无碍（引用稳定） |
| 条件用 `<If when={…} else={…}>` | `when` 传**直接求值的表达式**：编译器会自动包一层 `() => …`，手写箭头函数会让条件恒真；不在 JSX 里写 `cond ? a : b`（切挂时间会错） |
| 列表用 `<Each of={…} key={…}>` | NSH 的 `key` 只属于 `Each`，不是普通 prop |
| 副作用用 `effect(() => { … })` | 返回的函数即 cleanup |
| 按钮用 `nsh/base` 的 `Button` | 没有 `button` 元素；自绘按钮用 `View` + `onPress` + `role="button"` |
| 输入是 `nsh/base` 的 `Input`（多行加 `multiline`） | 键盘行为由系统给；`onChange` 收 `{ value }`，`onSubmit` 收 `{ text }` |
| 图标是 `Canvas` + `Path2D` | SVG path 数据由平台解析；几何与组件在 `shared/components/src/Icons.tsx`（吃子集表 `icons-used.ts`，全量表 `icons-data.ts` 只有画廊的 Icons 页用），名字是 lucide 原名 |
| 事件与属性口径 | 悬停用 `onMouseEnter` / `onMouseLeave`；`numberOfLines` 与 `pointerEvents` 写在 `style` 里；占位色 `style.placeholderColor`；滚动条 `scrollbar={false}`；列表内容容器 `contentStyle`；密码 `masked`；只读 `readonly`；布局事件 `onLayout={({ bounds }) => …}` |
| 模块与导入 | 原语和行为在 `nsh`，交互组件与 `Input` 在 `nsh/base`，桌面窗口 API 在 `nsh/desktop`；`SafeAreaView` 不在 0.3.1（安全区用样式 `env(safe-area-inset-*)`）；`Tooltip` 收元素而非字符串 |
| 响应式断点 | `platform.idiom === "desktop"` / `platform.desktop` + `windowSize()`（响应式访问器）与 `isWide()`（≥768pt），不读 `matchMedia` |
| 存储 | `src/store.ts` 包 `nsh` 的 `Storage`（异步、键值上限 5 MB、跨启动保留）；读取一律「先渲染默认值 → 异步回填 → 读到前不回写」 |
| 动态 props 传**访问器** | `disabled={() => !ok()}`、`checked={() => …}`、`value={() => text()}`、`hovered={() => …}`；`StyledButton` / `CloseButton` 的 `disabled` 同时收布尔与访问器 |

---

## 2. 已知差异

`约束` 列写的是「为什么不换成另一种做法」——多为 NSH 运行时或平台 API 的硬限制，
不是没做的事。**影响**列供人工确认是否接受。

| 编号 | 位置 | 当前实现 | 约束（为什么不换一种做法） | 影响 |
| --- | --- | --- | --- | --- |
| C-1 | 全局动画 | 自定义曲线一律用内置 `spin` / `ping` / `pulse` / `bounce` 近似 | NSH 只提供内置 keyframe，没有自定义 `@keyframes` 与贝塞尔控制点 | 入场与波形动画手感与自定义曲线不同 |
| C-2 | 桌面悬停 / 按下 / 聚焦态 | 状态样式由宿主状态样式给：任何元素都收 `hoverStyle` / `activeStyle` / `focusStyle`（不跑 JS）；要做过渡必须三层给全——`style` 里写 `transitionProperty`（可插值属性组：`colors` / `opacity` / `transform` / `shadow` / `border-radius`·`border-width`）+ `transitionDuration`，再给末值 | NSH 没有 CSS 伪类（`:hover`），只有状态样式；只给 `hoverStyle` 不写 `transitionProperty` 是直切 | 设置入口与设置左栏有悬停淡底、按下微缩（140ms ease-out） |
| C-3 | `Chat` 录音波形 | 40 根 `pulse` 柱，按 `(i*97)%900ms` 递增延迟 | 同 C-1：没有逐根相位偏移的自定义 keyframe | 波形是均匀脉动，不是呼吸感的错落 |
| C-4 | `Chat` 输入框 | 原生 `multiline` 输入 | 无 `scrollHeight` 可读，高度由系统决定 | 自动增高的时机由系统给，不受控 |
| C-5 | `Chat` 消息区 | 未加顶部淡出；`theme.ts` 的 `fadeTopMask` 是 `mask-image: linear-gradient(...)` 的等价样式，未套用 | `mask-image` 在 NSH 的样式白名单外 | 消息滚到顶部时没有渐隐过渡 |
| C-6 | 引导页完成标记与本地持久化 | `src/store.ts` 是 `nsh` `Storage` 的薄封装（键值上限 5 MB、跨启动保留；实现仍在引擎 / 宿主侧）。同库持久：引导标记（`bots.onboarded`）、Bot 列表（`pally.bots`）、偏好（`pally.prefs`）、已连应用（`pally.connections`）、Home 布局（`bots.home.widgets`）、自动化（`pally.automations`） | **接口是异步的**：读不能在启动时同步拿到——引导标记三态回填（读取中不渲染引导页，防闪），布局先默认后回填；写入唯一拒绝路径是写满 5 MB | 引导页只出现一次，重开应用保留完成状态、首页布局与偏好 |
| C-7 | `Messages` `Typing` | `bounce` + 150ms 递增延迟 | 同 C-1 | 三点上下跳动，接近但非同一曲线 |
| C-8 | `Chat` 附件菜单 | 挂在画廊 `KitPopover` + `MenuBody`（层 1 `Overlay`）：点外部 / ESC / 再按 Add 都收起；菜单项只剩两条真实模板预填（连接应用 / 定时） | NSH 无全屏 `fixed inset-0` 遮罩层；`Overlay` 原语自带根 surface 顶层与 `onPressOutside` / `onCancel`，不需要自建遮罩 | 一次点按即可关闭；附件上传没有后端，菜单不给假入口 |
| C-9 | `desktop` 断点 | `isWide()` = `windowSize().width >= 768`；`useIsDesktop()` = `isDesktop() \|\| isWide()`（`isDesktop()` = `platform.idiom === "desktop" \|\| platform.desktop`） | NSH 无 `md:` 媒体查询，也没有 `matchMedia` | 平板横屏等中间形态的分栏判定可能与纯宽度断点不同 |
| C-10 | `Sidebar` 更多菜单 | 菜单是画廊 `KitPopover` + `MenuBody`，**锚在行节点上**（`ref` → signal）；桌面端由悬停出现的 ⋯ 钮打开，触屏走 `onLongPress`；删除的二次确认由画廊 `AlertDialog` 承担 | NSH 没有给 app 的右键菜单 API（`onContextMenu` 交宿主 `Menu.popup`），也没有指针绝对坐标 | 菜单跟着行走，不在指针处；桌面端删除是「对话框内确认」 |
| C-11 | `Sidebar` 行内的 More 按钮 | 桌面端 `⋯` 钮只在悬停该行（或该行菜单开着）时出现：`View` 的 `onMouseEnter` / `onMouseLeave` + signal + `<If>`；钮本身是画廊 `StyledButton`（iconOnly Tertiary） | 没有 CSS `group-hover` 伪类，悬停进出改用事件 | 与列表行、置顶格子同一套交互；触屏无悬停，长按仍可用 |
| C-12 | `NewBotDialog` / `SettingsDialog` | 设置与新建 bot 都是**主模块内的画廊 `Modal`**（`kit-overlays` 的 `Modal`，`Overlay` 原语：背景幕满幅列居中 + 卡）；ESC 走 `onCancel`，关闭另走卡内 Kit `CloseButton` / 提交；App 里以 `dialog` signal 切换、props 用内联访问器即时回显 | Modal 给统一 Kit 视觉与更简单的数据流（同引擎同 signal，无需快照桥）；Modal 不做背景幕按压关闭（嵌套按压行为未验证，宁缺勿误关） | 桌面端是居中模态卡（无系统标题栏）；移动端新建 bot 与桌面同一张卡；设置移动端仍是 Tab 页 |
| C-13 | `Onboarding` 视觉层 | 构图静态（入场动画用内置近似）；视口高度用 `onLayout` + signal 实测（`paneH`） | 自定义 keyframe 与 ResizeObserver 都不是 NSH 能力（同 C-1） | 首屏少了漂浮 / 入场手感 |
| C-14 | `Home` 网格 | 桌面 2 列 / 移动 1 列（`repeat(2, 1fr)` / `1fr`），容器 `maxWidth: 1180`；排序只有箭头（`chevron-left` / `chevron-right`）；编辑态是静态叠加层 | NSH 无 HTML5 拖拽排序、无 `anim-jiggle`、无真容器查询 | 宽窗口下分栏与按容器宽度的结果可能不同；排序只能用箭头 |
| C-16 | `Settings` 分组分隔线 | `Row` 的 `divider` 属性显式声明（`borderTopWidth: divider() ? 1 : 0`） | 无 CSS `divide-y` 相邻兄弟选择器 | 视觉一致，写法不同 |
| C-18 | `ComputerScreen` 壁纸 | Canvas 复刻：颗粒与模糊省略；渐变按路径包围盒换算为用户空间（色标一致） | 无 SVG 滤镜（`feTurbulence` / `feGaussianBlur`）；渐变的 objectBoundingBox 坐标语义需手工换算 | 天空无噪点，山体边缘更锐 |
| C-19 | `GenUI` 地图 | Canvas 逐路径复刻（字距省略）；路线静态；聚焦只高亮不滚动 | 无 SVG `<text>` letter-spacing、无 `animateMotion`、无 `anim-dash`；`ref` 无偏移查询 API | 地图静态；选中钉子不带动横条滚动 |
| C-20 | `GenUI` 外链按钮 | 「导航」经 `openUrl` 打开 Apple Maps 搜索、「部署地址」经 `openUrl` 打开浏览器；按钮是画廊 `StyledButton`（Secondary 档） | `openUrl` 要同时被 `nsh.json` **声明**与被宿主 **grant** 放行（引擎语义是「声明 ∩ 授予」）；宿主 grant 当前缺 `openUrl`（见 C-49） | 点击不跳转——缺口在宿主 grant，不在模块 |
| C-21 | 等宽字体（`PrCard` / `DeployCard`） | `fontFamily: "monospace"` 泛型族（`shared/components/src/kit/tokens.ts` 的 `MONO`） | 无 Tailwind `font-mono` 的具体字族栈 | 字形取决于平台等宽字体 |
| C-22 | 进度条宽度过渡 | `transitionProperty: "all"` | 运行时 `transitionProperty` 白名单不含 `width` | 宽度变化可能瞬时完成，不插值 |
| C-23 | `Sidebar` 顶行 / `Onboarding` 头部 | 不画窗口装饰；窗口装饰一律用系统原生的 | 自制红黄绿灯与系统原生灯并存会露出两套 | 不出现自制窗口装饰 |
| C-24 | 桌面窗口装饰 | `Window.setTitleBar({ style: "hidden", height: 52 })`：无系统标题栏（标题文字一并隐藏），**原生红绿灯保留**；52pt = AppKit 统一工具栏标题栏高度，灯中心 26pt；窗口同时挂空 unified 工具栏（`apps/desktop/src/main.rs`） | `height` 不是「随便报一个高度」——nsh 按它垂直居中红绿灯；不挂空工具栏时 AppKit 按裸标题栏（32pt / 中心 16pt）重排灯，nsh 的 frame 观察者再拉回 26pt，双击缩放时两边来回拉扯 = 红绿灯抖动 | 窗口顶部无标题文字；红绿灯在系统标准位置；双击缩放全程不抖动；窗口移动靠 Sidebar 顶行 / Onboarding 头部拖拽（`windowDrag`） |
| C-25 | Tasks 页「本机任务（pally CLI）」段 | 只在 `liveTasks` 非空时显示；数据只来自宿主桥快照（`/v1/task/list`，见 C-41），行可点开 `TaskDetailSheet`（`/v1/task/show` + `/v1/audit/list`） | 该段的数据只可能来自 CLI，无 mock 兜底（见 C-26） | CLI 未运行时看不到这一段；审批行带入口转宿主原生 NSAlert |
| C-26 | 演示数据 | `data.ts` 只含中性静态素材（`APPS` / `USER` / `COLORS` / `TEMPLATES` / `CONNECTOR_APPS` / `DEFAULT_PREFS` / `INITIAL_CONNECTIONS` / `APP_SCOPES` / `MAX_PINS`）；应用从空状态起步，Bot 由用户创建，任务与审批的真实状态来自宿主桥；`USER` 为中性本机身份，`INITIAL_CONNECTIONS` 默认全未连接。连接器名单只列有真实后端的 provider（Apple 三项 + Gmail / Outlook） | 放了 mock 就会被当成真实状态（§3 边界 5：不放演示数据，无数据时显示空状态）；未接后端的日历服务不伪装成可连接 | 首次启动看到的是空状态；剧情类界面（`Computer*`、`GenUI`）已于 2026-11-05 整体删除（见 C-37） |
| C-27 | 引导页「接入你的模型」（第 4 步） | 列出本机 pi / OpenCode / Codex 已配置的模型（来源 · provider · 模型 · 端点）；单选后「导入」经宿主桥 `model.import.apply` 落到 CLI（密钥直入 Keychain）；桥未连时只显示提示文案、不扫不导；无密钥候选时主按钮显示「Skip」 | BYOK 口径（ADR-0001）：Key 由用户自带，导入只是搬运，不做业务判定；一次只能选一份——CLI 把选中的那份设成当前使用的模型 | 桥不连时该步不可完成，只能跳过 |
| C-28 | 响应式写法 | 见 §1 | NSH 是 Solid 式响应式，不是 React 的「每次渲染重新调用」 | 症状是「点了没反应」：`if (!onboarded())`、`const bot = activeBot()` 这类写法只在挂载时求值一次。**新接动态数据时先查本条**；当前 `onboarding/step*.tsx` 的步骤块仍解构 props（10 处），其中 `accountEmail` / `apps` 是普通值——属挂载时快照，动态数据必须改成访问器 |
| C-29 | 顶栏按钮 | 主 app 顶栏全部是 Kit 组件：`StyledButton`（Secondary 档胶囊 / 圆形）与 `ToggleButton`（侧栏主页选中态）；宿主侧不注册任何原生控件（`native_components()` 只注册数据桥，见 C-41） | 全应用统一 Kit 视觉；AppKit 没给玻璃 bezel 留圆角口子（`NSButton` 无公开 `cornerRadius`），系统玻璃路线不再走 | 顶栏按钮是画廊 Kit 的胶囊 / 正圆（Secondary 中性底、主页 ToggleButton 选中 accent-soft 底） |
| C-30 | 隐形宿主组件的挂载位置 | `PallyBridgeView` 必须挂在 `onboarded()` 分支**外面**（App 根部）；新加的隐形宿主组件同样挂根部 | 挂在分支内部的话，首启时界面直接进 Onboarding，组件根本不挂载：桥不轮询 → `bridgeOnline` 恒 false → 引导页「一键导入模型」卡永远只有提示文案、自动扫描不触发 | 首启引导页也能收到快照与能力事件；主界面挂载后的行为不变 |
| C-31 | 界面语言 | 全部用户可见文案为简体中文（引导页、聊天、消息卡、GenUI 卡、设置、侧栏、任务页、Home 组件、`data.ts` 模板与 scope 描述、`theme.ts` 状态标签）；desktop 菜单栏、CLI 表头同步 | 产品面向中文用户 | 产品名（pally / pi / OpenCode / Codex / Gmail 等 App 名）与协议值（状态枚举、事件名、图标名）保持原文；新增文案一律中文 |
| C-32 | 设置页开关控件 | 设置开关统一用 Kit `Switch`（`Settings.tsx`）；宿主侧不注册原生开关组件 | 全应用统一 Kit 视觉 | 开关外观在所有平台一致，不跟 macOS 系统控件形状走 |
| C-33 | 发送键 | composer 发送键是 Kit `StyledButton`（Primary 档 = 强调色底，icon-only 正圆），四态（停止录音 / 发送 / 停止任务 / 语音输入）用同一实例的 `label` / `icon` 访问器切换 | Kit 没有「单按钮换图标」语义，文案与图标只能走访问器；AppKit 也没有 prominent 档（`NSGlassEffectViewStyle` 只有 Regular / Clear） | 发送键是强调色正圆；有任务在跑且输入框为空时按钮变「停止任务」（转发 `cancelTask`），不再在输入框上方单独占一行 |
| C-34 | 会话与回复 | Chat 发送由宿主桥建真任务（`POST /v1/task/run`），任务运行期间驱动该 bot 的 Typing 动画；完成时把 CLI 产出的结果（`TaskView.result`）解析后回填进 `bot.messages`；失败记系统通知行。`task_run` 事件观察者与 SQLite `task_events`（ToolStarted / ToolFinished / AgentMessage）已打通 | — | 对话与真实 CLI 模型 / 工具闭环跑通；结果里夹带的 ````ui 程序块转成智能 UI 卡（见 C-61） |
| C-35 | 附件与语音录入 | 文件附件没有入口（NSH `Picker` 只有图片档，且会话附件没有上传后端；2026-11-05 起 `Message` 已不含 `attachment` 字段，入口后建时再加回）；语音录入的计时与波形是真的，停止后**不伪造转写文案**，改为一条 5 秒自动消失的提示（已录 N 秒 / 转写未接入） | 「添加」菜单只剩两条真实模板预填（连接应用 / 定时）；不编造转写结果 | 附件等 `conversation.*` 后端；转写等宿主听写能力 |
| C-36 | 首页小部件的数据口径 | 四张小部件（看板 / 日历 / 提醒事项 / 邮件）只认宿主桥的真数据：日历与提醒来自 `liveCalendarEvents` / `liveReminders`，邮件来自 `liveMails`；未连接时标题行右侧是 `ConnectHint`，点击走 `connectorConnect` 真授权（失败原因在设置里可见）；无数据时如实说（「今天没有日程」「收件箱是空的」） | 没有连接器就没有数据源，不许用本地示例冒充（见 C-70）；`connections` 只从 `GET /v1/connectors` 与真实授权结果派生 | 连接前是无数据的诚实状态；连接后显示真实内容 |
| C-37 | `GenUI` / 电脑消息类（已删除） | 2026-11-05 按人工指示整体删除：`GenUI.tsx` / `ComputerScreen.tsx` 两个文件、九种无创建方的消息 kind（`computer` / `progress` / `approval` / `permission` / `report` / `hotels` / `ride` / `pr` / `deploy`）、`Actions` 里九个空动作、`deriveTasks` 的假卡派生，连带假字段 `Bot.status` / `Bot.members` / 消息 `attachment` / `chips` / `from` 与 `Task.progress`。会话只剩 `user` / `system` / `bot` / `intelligent` 四种（全部有真实来源） | 删除前它们就不可达（没有任何创建方），留着只会让「看起来支持」误导人 | P1 电脑使用 / 会话后端落地时按当时需求重建，不复用本编号 |
| C-39 | 右侧工作面板（停靠列） | 主行里的最后一列（**停靠列，不是浮层**）：桌面 396pt、移动端占满整行，开着时把 Home / Chat / 任务页挤窄；面板可展开占满主内容区（`sideFull`）；显隐与 Home / Chat / 任务页三方互斥。面板内是标签页（见 C-62），**不含时间线** | 停靠列是普通布局节点，不需要 fixed 定位原语，也不盖遮罩 | 打开面板不遮内容；入口是首页与对话页顶栏的同一枚 `panel-right` 钮；时间线只从对话页顶部助理弹层进入 |
| C-40 | 滚动统一走渐隐（`ScrollShadow`） | 首页 / 任务页 / 设置三处 / 侧栏 / 命令面板 / 引导页表单 / 时间线弹层 / 对话流的滚动区一律用画廊 `ScrollShadow`（四向渐隐随滚动显隐）；`edge` / `edgeTop` / `edgeBottom` 指定渐隐层颜色（看板列与右侧面板底色不是 surface 白）；看板列滚动内容右侧留 12pt 槽，原生滚动条不压住卡片 | 渐隐层是纯色渐变近似（NSH 无 mask 模糊）；`edge` 必须与宿主底色一致，否则边缘出现色差 | 横向滚动区（GenUI 选项条）仍用普通 `Scroll` |
| C-41 | 宿主数据桥 | 桌面壳与 iOS 壳都注册 `PallyBridge`（0×0 隐形视图，只转发 CLI 快照与意图）；desktop 的 `native_components()` 只注册这一个；玻璃 / 开关 / 搜索框 / SF Symbol 等用户可见的原生控件不注册。桥轮询 `/v1/task/list` 等端点，CLI 未运行时按 2s→10s 退避。高风险面板（审批 / 密钥）另走宿主原生 UI | 桥是隐形视图、不是控件；把 CLI 通道交给壳而不是模块，业务判定仍在 CLI | 对话发送、任务与审批快照、模型导入都靠它；CLI 不在时这些数据为空 |
| C-42 | 无动作入口的处置 | 逐个接到真实落点：GenUI「导航」→ `openUrl` 打开 Apple Maps、「部署地址」→ 浏览器；首页顶部摘要的待办行 → 任务页、邮件行 → 系统邮件；日程行只保留悬停明细（时间线只从对话页顶部助理弹层进入）；小部件整卡 → 对应助理会话或系统应用（`ical://` / `x-apple-reminderkit://` / `message://`）；时间线日期条按日筛选、助理事件点开进它的会话 | `openUrl` 是 `nsh` 的能力，但要同时被声明与 grant 放行（见 C-49）；唤不起的 scheme 返回 `false`（静默） | 应用内跳转正常；外链类动作当前被 grant 拦下（已知缺口） |
| C-43 | 首页视觉与图片资源 | 三张小部件卡按应用上色（日历 `#FFF6F4`、提醒事项 `#F2F7FF`、邮件 `#F3F5FF`，各配同系 1px 内描边），内部列表白卡 `rgba(255,255,255,0.9)`；顶部三行摘要悬停出微卡（C-69）。远程图一律不用：素材走样式或 `import` 的本地资源（`shared/ui/src/assets/`） | 网络图必须先在 `nsh.json` 的 `capabilities.network.hosts` 按 host 授权，否则静默丢弃；`shared/ui/nsh.json` 与宿主 grant 里仍列着 `images.unsplash.com`，但代码已不引用远程图 | 接真实相册（P1 connector）后再换真图；临时素材一律用样式或本地资源 |
| C-44 | 侧栏背景主题 | 侧栏底色按偏好取档（`theme.ts` 的 `SIDEBAR_BGS`：花瓣 / 薄雾 / 草地 / 黄昏 / 纯色）：四张渐变（`linear-gradient(160deg, …)` 浅色低饱和）+ 一张纯色。偏好项 `prefs.sidebarBg`（默认 `solid`），设置 → 通用 → 外观 里选；缩略图选择器在 `SidebarBgPicker.tsx`，选中态用 `<If>` 双实例 + 蓝色对勾徽标。**只作用于左侧栏** | 渐变档的渐隐层只吃单色，故画廊 `ScrollShadow` 有 `edgeTop` / `edgeBottom`（缺省 = `edge`）；圆点描边取档位的 `base` 实色 | 渐变档的底色是**近似值**（三色取自渐变的上 / 中 / 下），不是逐像素采样；NSH 无 `mask-image`，渐隐层是纯色近似，滚到边缘时可能与渐变有色差 |
| C-45 | 首页小部件两列网格 | 桌面固定 2 列、移动 1 列；容器 `maxWidth: 1180` 不变，两列各约 577pt。`Frame` 的跨列只有两档：`m` / `l` 占满一行（span 2）、`s` 占一格——**不能写 span 3**：taffy 对超出显式列数的 span 会撑出隐式第三列，把 2 列网格顶破；「添加组件」清单与主网格同列数 | 网格是显式 2 列，跨列由 `gridColumn` 给 | 卡片在 2 列下比 3 列宽约 65%，列表类内容行高不变；要回 3 列须同时改主网格、`Frame` 与添加清单三处 |
| C-46 | 看板三列卡片缩进 | 看板三列（等待处理 / 进行中 / 今日完成）卡片左右缩进一致：列自身 `padding: 14`；滚动内容「视口 `marginRight: -12` 向右外扩 + 卡片 `paddingRight: 12` 回缩」，卡片左右都缩进 14，原生滚动条落进卡片与列右边之间那条 12pt 的缝里 | 负 margin 在本布局引擎（taffy）可用，视口外扩不会溢出列的圆角裁切 | 移动端分支（普通 `Scroll`）同款处理，桌面与移动对称 |
| C-47 | 派生任务与遍历 | `deriveTasks` 在 App 层 `computed` 算一次（并上宿主桥的 `cliTasks`）传下去；Home / TasksPage / 对话页时间线弹层的 needs / working / done 三桶一次遍历分好；Sidebar 的 `anyBubble` 与 Chat 时间线弹层的 `entries` 提成 `computed` | `computed` 是 `nsh` 的派生原语（依赖不变不重算）；每处各自 filter 全表会省掉这份工作但放大开销 | 任务桶顺序与原实现一致（done 仍是倒序）；行为无变化 |
| C-48 | 首页小部件统一高度 | `Tile` 根节点用 `minHeight: TILE_HEIGHT`（`home/common.tsx` 常量 260）：日历 / 提醒事项 / 邮件三张卡等高，行与行也等高。看板三列不在此列（桌面 290pt，自己给） | 网格是 auto 行高，行高 = 本行最高卡的自然内容高度，统一只能由卡片自己给——`gridAutoRows` 会把看板行也钉死，固定 `height` 会裁内容 | 内容少的卡靠 `space-between` 摊开，留白略多；要调高度只改常量一处 |
| C-49 | 外链能力（`nsh.json` / 宿主 grant） | 模块声明 `shared/ui/nsh.json` 的 `capabilities.openUrl.schemes`：`https` / `message` / `music` / `ical` / `x-apple-reminderkit` / `notes` / `photos-redirect`；宿主 grant（`shared/host-capabilities.json`，macOS 与 iOS 共用）当前只有 `clipboard` 与 `network.hosts`，**不含 `openUrl`**，`apps/desktop/src/main.rs` 的 `grant_tests` 还把 `openUrl` 列进「必须缺席」清单（`webview` / `statusBar` / `openUrl` / `keychain` / `fs` / `process`） | 引擎语义是「声明 ∩ 授予」两者都放行（`Access::each`）；scheme 未获授权时 `openUrl` 走 `access_denied`（`openUrl: … are not granted`） | **当前 `shared/ui` 的外链动作一律被拒（已知缺口）**；修复在宿主侧——把用到的 scheme 加进 `shared/host-capabilities.json`，并同步改掉 `grant_tests` 的「必须缺席」断言，否则本地门禁会失败（宿主策略决定，模块自解不了）。链到未安装的系统 app 时返回 `false`（静默） |
| C-50 | 卡片描边（Home） | 首页卡片描边用真 `borderWidth` / `borderColor`（摘要微卡、空态虚线框），编辑态浮层用 `inset` 阴影环；`Tile` 本体只留底色 + 圆角。`boxShadow: "0 0 0 1px …"` 的 spread 环写法仍在其它模块共 28 处（`GenUI` 15 / `Messages` 7 / `Onboarding` 2 / `NewBotDialog` 1 / `CommandPalette` 1 / `home/edit` 1 为 `inset`） | 阴影不是边框：1px spread 环在圆角处不与 `borderRadius` 对齐，四角会露方角或断口；真 border 与卡片走同一份 `rounded_rect` 轮廓 | 首页卡片四角描边与圆角一致；其它模块的环写法未统一 |
| C-51 | 时间线的唯一入口 | 时间线只在对话页顶部助理按钮的弹层：分段「时间线 / 详情」，时间线页是 5 天条 + 当日议程 + 已存在的自动化条目；右侧面板不再承载时间线或自动化管理。`AUTOMATIONS` 仍从 `pally.automations` 读取以展示历史条目 | 同一份界面不重复出现在两个面板；自动化管理入口撤下后，新建 / 运行等仍等 `pally` 的 schedule 能力 | 右侧面板只做本机电脑 / 资源；时间线从对话页顶部查看 |
| C-52 | 顶部摘要 | 单列三行要点（待办 / 邮件 / 日程）；每行的明细用画廊 `KitTooltip`，指针停在那一句总结上即弹出，`placement: "bottom"` + `align: "start"` 让气泡从句子左侧展开；有落点的行整行可点（待办 → 任务页、邮件 → 系统邮件），日程行只保留悬停明细 | 气泡**不接收指针**（`nsh/base` 的 Tooltip 语义：指针压上去就等于离开），动作必须另挂；气泡是浮层、拿不到触发器宽度，宽度给定值；触发器包壳用 `flex: 1` 铺满整行剩余宽，`alignSelf` 保持 `center` | 气泡出现在被悬停句子下方左侧；触屏无悬停，明细只在桌面端可见；气泡无箭头（箭头画在横轴中点，`align: "start"` 时对不上触发器） |
| C-53 | 首页「自定义主页」/「完成」钮的位置 | 内容列最下方单独一行、水平居中（`marginTop: 28` + `justifyContent: "center"`）；浏览与编辑两种模式共用同一槽位。外观：「自定义主页」是 `variant 1` + `iconOnly` + `lg` 玻璃钮，「完成」带文案 + `lg` | 它仍是内容里的一行（跟着滚动到底），不是 `position: absolute` 的常驻悬浮钮：宿主在滚动容器里没有 fixed 定位的对应语义，且常驻悬浮会压在最后一行小部件上 | 要滑到底才看得见，不再是常驻入口；编辑态同一位置换成「完成」 |
| C-54 | 首页顶栏 | 首页整页是「56pt 常驻条 + 滚动内容」纵列（`minWidth: 0` + `flex: 1`）；条内只有右对齐的 `panel-right` 图标钮（`justifyContent: "flex-end"` + `paddingHorizontal: 8`），打开 / 收起右侧工作面板，不随内容滚动、贴住内容区右缘；条底不画分隔线 | 位置只能由布局层级给：宿主在滚动容器里没有 `position: fixed` 的对应语义；1180 是内容列的封顶宽、与视口无关，所以钮必须移出居中列 | 钮钉在内容区右上角常驻；首页顶部多出一条 56pt 的条（对话页同构，但那条里另有返回钮与 bot 信息） |
| C-55 | composer 输入与发送 | 输入框是 `nsh/base` 的 `Input multiline`：`submitBehavior={enterToSend() ? "submit" : "newline"}` + `onSubmit` 打通回车发送（Shift+Enter 换行）；包壳不挂 `onPress`，点击 / 光标定位 / 文本选中直达输入框；遮罩淡出层 `pointerEvents: "none"`；`mod+enter`（⌘Enter）快捷发送；默认 QUEUE 排队，队列里的每条可单独切 STEER 引导 | `Input multiline` 默认 `submitBehavior` 是 `newline`，不显式给就不会回车提交；包壳挂 `onPress` 会抢占原生文本手势 | 输入框可点击输入、回车发送、⌘Enter 快捷发送；排队消息可逐条改为中途引导 |
| C-56 | 引导流程（5 步） | 桌面端 400px 左栏 + 右侧交互区，移动端单列。第 1 步「你好！我是Pally」（概览 + 登录方式 + 使用方式 1-2-3）、第 2 步「连接你的应用」、第 3 步「选择套餐」（Free / Go / Plus [推荐] / Max，月付 / 年付）、第 4 步「接入你的模型」、第 5 步「创建您的助理」（3D 翻转工牌 + 模板 / 自定义 popover + 三条条款勾选，主按钮「开始使用」）；顶栏「第 X 步，共 5 步」 | 登录目前是本地 mock（没有 OAuth / 票据链路）；套餐与订阅是本地选择，不产生真实账单 | 第 1 步主按钮要求已登录；第 4 步可整步跳过；结束回 `OnboardingResult`（`apps` + 可选 `bot`），`CHOICES` 导出保持 |
| C-57 | 设置分段 Tab 首次打开时的选中胶囊位置 | `Tabs` 用 `null` 表示段位尚未测量，等所有段的 `onLayout` 完成后才按真实坐标初始化指示器；用户点击前若布局尚未就绪，不使用占位坐标启动动画 | 未测量的段若以 `0` 作坐标，默认选中项不是第一段时，部分段先完成测量就会被误判为初始化完成，指示器留在左侧 | 默认选中非首项的分段控件首次显示时，胶囊与所选文字对齐，不再左挤 / 错位 |
| C-58 | 消息气泡底部的时间与操作（`Messages.tsx`） | 用户消息与助手回复的气泡下方各有一行元信息：**时间**（`MsgMeta`，12 小时制 `HH:MM`，跨天补 `M/D`，取自消息的 `sentAt`）+ **复制**（纯图标，写系统剪贴板，1.2 秒对勾反馈）+ **编辑**（纯图标，仅用户消息；把正文回填进底部输入框）。`sentAt` 由 `App.push()` 在消息入列时统一补齐；没有该字段则不显示时间，按钮照常可用 | 「编辑」不发明语义：NSH 侧没有可改写的消息后端，回填输入框是唯一诚实的实现；剪贴板是宿主能力（`clipboard` 已在 grant 里） | 每条消息可一键复制整段原文；用户消息可回填再改；时间只在有 `sentAt` 时出现 |
| C-59 | 设置下拉面板水平居中 | 画廊 `Select` 的 `align` 默认值是 `center`：面板左右中心对准触发器中心，面板比触发器宽时两侧同时外扩、两边留白相等；需要右缘对齐的调用方显式传 `align="end"` | 内容列两侧有 32pt 内边距，居中后两侧留白均匀，面板不压在触发器边缘 | 下拉菜单不再向右溢出 |
| C-60 | 桌面端性能 | ① 桌面壳加载 `bundle.nshc` 预编译 QuickJS 字节码（`Bundle::bytecode`），跳过启动时 JS 源码的词法 / 语法解析与编译；② workspace 根 `Cargo.toml` 配 `[profile.dev.package."*"] opt-level = 3`，依赖按优化档跑；③ `icon-base.tsx` 缓存 Path2D 路径实例，非原生 SF Symbol 快速通道直返 `Canvas`；`Avatar` / `Spinner` 预实例化静态 Path2D；④ `ScrollShadow` 对渐隐动画值做阈值阻尼（>0.005），满值时不再向宿主提交冗余更新；⑤ `MessageView` 按 `m().kind` 静态 switch 分发，代替每条消息挂 12 个空 `<If>`；⑥ `bridge.rs` 轮询用 `take()` 取用 JSON 数组，消除深拷贝 | 符合 NSH 响应式与跨平台渲染架构，各组件状态与访问器保留 | 冷启动与滚动帧率改善；界面行为不变 |
| C-61 | 智能 UI 接进真实回答 | CLI 系统提示词（`apps/cli/src/runtime/mod.rs` 的 `UI_PROGRAM`）要求模型对结构化回答在末尾输出 ````ui 程序块；`shared/ui/src/ui-program.ts::parseReply` 用 `parseUI` 校验（能解析 + 有 `root` + ≤ 32KB），`App.tsx` 把 `task.result` 拆成 `kind:"bot"` 正文气泡 + 每个合法程序的 `kind:"intelligent"` 卡片；校验失败**整段回落文字气泡**（不渲染解析错误框） | 语言层支持成员访问 `rec.field`（`@Each` 能取对象字段）；`task.result` 仍是字符串，`TaskView` 契约不变 | 邮件 / 日程 / 清单这类结构化回答能出可交互卡片；模型不配合或程序写坏时退化为原文 |
| C-62 | 右侧工作面板的标签页 | 停靠列是两标签面板（`SidePanel.tsx` 的 `SIDE_PANEL_TABS`）：本机 / 资源。对话页与首页顶栏的 `panel-right` 钮打开面板并预设到「本机」；「本机」页显示桥连接状态与 `GET /v1/resources` 的模型 / 插件 / 受控工具 / 存储事实，「资源」页显示**交付文件**（`GET /v1/deliverables`：任务最终回复里引用、且工作区里确实产出的文件；生成脚本与中间产物不列）。时间线不在面板里，见 C-51 | 标签互斥挂载各自独立的 `ScrollShadow`，不纵向挤压在同列；「资源」页不再渲染模型 / 工具清单 | 会话中可随时查看本机状态与交付文件；过程文件不进列表 |
| C-63 | 全息棱镜着色器背景（`PrismaticBackground`） | 纯 WGSL GPU 着色器（`shared/components/src/PrismaticBackground.tsx`），对齐 NSH `<Shader>` 原语（`fn shade(uv: vec2f) -> vec4f`）：粉紫底色 + 纵向棱镜光谱带 + 双频丝绸微浪 + 整数散列微颗粒；`speed` / `intensity` 走 uniforms，`paused` 停时钟；子节点叠在着色器层之上。画廊 Layout 分组的 `kit-prismatic-background` 展示真实渲染与流速 / 光强 / 暂停控制 | 组件只在运行时导出 `<Shader>` 时才能画（`nsh` 0.3.1 的类型里有该原语）；没有时回退成空 `View` | 不支持 `<Shader>` 的运行时上，该页是空框 + `shaderSupported` 的警告条 |
| C-64 | 消息流尾部窗口化 | `Chat.tsx` 默认只渲染尾部 80 条（`windowLimit` + `visibleMessages`），更早的用「加载更早的消息（还有 N 条）」按钮按 80 条 / 次扩大窗口；切会话时重置为默认值 | 长对话全量 `.map` 会让节点数与每次 diff 成本线性增长（每条新消息触发全列表 reconcile） | 长会话顶部出现「加载更早的消息」钮；滚动定位手感待人工验收 |
| C-65 | Kit 套件的位置 | 套件本体在 `shared/components/src/kit/`（`kit.tsx` 底座 + `kit-buttons` / `kit-forms` / `kit-display` / `kit-feedback` / `kit-overlays` / `kit-navigation` / `kit-datetime` / `kit-colors` / `kit-controls` / `kit-charts` / `kit-interactive` / `kit-lanyard` / `kit-map` / `kit-weather` 与 `tokens.ts`）；`shared/ui` 与 `apps/gallery` 都从这里深层导入，依赖方向 `shared/ui` → `shared/components` | 展示层不依赖开发型 app（画廊只是套件的文档与展示壳） | 套件一处改动，主 app 与画廊同时生效 |
| C-66 | 快照失效波与持久化去抖 | ① `App.tsx` 快照 effect 只在值与上次不同时 `set`（`typing`、`queuedMessages`）；② `bridge.tsx` 的 mail 通道补 diff；③ `bots` / `prefs` / `connections` 的 Storage 写入改 500ms 尾沿去抖；④ `handledTaskIds` 无界 `Set` 加 500 上限的截断清理 | `set` 新对象必然失效全部读者（C-28 的信号语义），2s 轮询快照每次都触发全模块重算 | 行为不变；去抖窗口内退出应用最多丢 500ms 内的变更 |
| C-67 | 巨型页面拆分 | `Home.tsx` → `home/`（common / tiles / widgets / edit / board / summary + index）；`Onboarding.tsx` → `onboarding/`（tiers / badge-card + 五步各自 step 文件）；原 `Timeline.tsx` 的右侧面板改名 `SidePanel.tsx`，时间线组件抽到 `timeline/`（model / day-strip / rows / tabs） | 单文件超 2000 行后导航与并行编辑都困难；拆分不改逻辑（组件按原片段搬移，props 走访问器） | 各页行为不变 |
| C-68 | 右侧面板的标签切换与折叠 | 两个视图（本机 / 资源）互斥挂载各自独立的 `ScrollShadow`；`Tabs` 紧凑档（sm）内边距 `space.x1_5`（6）+ `numberOfLines: 1`，顶栏 `Tabs` 宽 200 / 260，按钮 32×32 sm；顶栏只留一枚 `panel-right` 钮做展开 / 折叠（工作指示灯叠于其上） | 面板要能折叠、切换要生效，条件必须传**直接求值的表达式**（手写箭头函数会让 `<If when>` 恒真，见 §1） | 4 字中文标题不挤压折行；面板可自由展开与折叠 |
| C-69 | 顶部摘要的悬浮微卡 | 摘要每行的明细气泡**没有外层大卡片**：`KitTooltip` 的气泡壳透明、零内边距，每条明细本身是一张独立微卡（白底 92% 透明度、圆角 12、1px 浅描边、柔和投影、竖排 `gap 5`），内容形态按条目各异——待办的圆圈勾选行、邮件的未读蓝点行、日程的彩色竖条行；无标题行、无计数药丸、无引导文案 | 气泡不接收指针，微卡只展示，动作挂整行 | 悬浮时只见若干张带背景色的独立小卡片，无外层容器与多余文字 |
| C-70 | 首页与时间线的数据收口 | ① bots 从空开始：`App.tsx` 以 `[]` 起步，首个助理由引导页创建；② 首页摘要三行只认真数据（`liveMails` / `liveCalendarEvents` / `liveReminders`），空了如实说，无数据源的行不存在；③ 小部件目录是看板 / 日历 / 提醒事项 / 邮件四件（存量布局经 `parseLayout` 白名单校验自动清洗）；④ 对话页时间线「你的日程」用 `liveCalendarEvents`（`buildEntries` 收 `events` 参数），右侧面板「本机」页接 `GET /v1/resources`、「资源」页接 `GET /v1/deliverables`；⑤ `AUTOMATIONS` 默认 `[]`，历史条目只读展示，运行 / 管理入口已随右侧面板的时间线撤下 | 示例数据会让「桥离线」不可见，也会让假助理混进持久化数据（违反 §3 边界 5）；没有数据源就不展示 | 空状态是预期行为；天气 / 健康 / 音乐 / 便签 / 相册 / 消费 / 心情要真数据 = 新连接器（`ROADMAP.md` P1.12） |
| C-71 | 连接器授权与真实连接 | macOS Apple Mail / Calendar / Reminders（AppleScript）+ Gmail / Outlook（OAuth 2.0 浏览器授权：CLI 打开官方页，点一次「允许」即完成，不填邮箱、不抄授权码；也可用 IMAP 账号密码）。设置里的「连接」经宿主桥 `POST /v1/connector/connect`，CLI 真跑一次读取 / 登录成功才写 `<data_dir>/connectors.json`；凭据只进 OS Keychain；「断开」立即让列表端点、首页数据与 Agent 邮件工具失效。Google / Microsoft 日历未列入名单 | 连接必须是可验证的真实读取，不能只改 UI 布尔；OAuth 客户端 id 由用户在 `config.toml` 提供（public client 不保密），没有就返回明确错误而不是假装可连 | 设置里五项连接器（三项系统 + Gmail / Outlook）；授权失败时显示系统错误；旧版本写下的假默认连接状态会被迁移为未连接 |
| C-72 | 任务身份与对话 session | 桥任务标题 `bot:<id>:<text>` 由 `cliTasks(tasks, findBot)` 安全解析（只切前两刀，摘要里的冒号不截断 botId），按前缀回查真实助理的名字/头像；查不到才落中性 `CLI_BOT`。任务详情对终态任务给「清除会话」按钮（`clearSession` → `POST /v1/task/session/clear`，结果经 `sessionCleared` 回模块，失败显示系统错误）。CLI 侧 `POST /v1/task/chat` 判定消息并入已有任务还是新建，首轮成功后生成摘要名并保留 `bot:<id>:` 前缀 | 任务归属是业务事实：模块只按 host 快照展示，不自行判断「新任务 / 延续」；清除会话同样由 CLI 校验任务状态。只有 `queued` / `running` 任务可并入（终态不可回 `running`，审批 / 中断任务不能绕过闸门） | 看板/任务卡显示真实助理名；任务仍在排队/运行时，同一助理的后续消息留在同一任务；终态任务可清空对话记录 |
| C-73 | 任务卡片点击 | `home/board.tsx` 的 `opens = t.bot.id !== CLI_BOT.id`：能解析出真实助理的任务卡可点进会话；无前缀的本机任务保持不可点 | 点进一个不存在的会话会得到空白页，不如不可点 | 与本机 CLI 无关的任务仍是中性卡片 |

| C-74 | WeatherCard 的原生动效 | `shared/components/src/kit/kit-weather.tsx` 是 transitions.dev "Weather Day Switcher" 的 NSH 复刻：`@keyframes` → `createAnimatedValue().keyframes()`（drift 16s / rain 800ms / flash 7s / spin 30s / float 4s / drop 1100ms），`transition` → `timing()` 与状态样式；时长与贝塞尔控制点逐条保留（`WX_MOTION` / `WX_EASE`）。`--stage-*` 映射到 `T.*`（`WX_STAGE`），半透明层由映射后的令牌派生；天空渐变保留天气自身颜色。`prefers-reduced-motion` 由 `reduceMotion()` 驱动：循环停终态、雨/闪电不渲染、雨滴常显、切换直切、按下不缩放 | NSH 的 `filter` 不参与原生过渡（`transition_properties` 里 0 位），blur 用「清晰层 + 模糊层交叉淡入」实现；`width` 不能绑定动画节点，日名重排交给宿主 `LayoutAnimation`（240ms，具名 `easeInEaseOut`）；`Icons.color` 是静态字符串，标签图标用两枚字形交叉淡入代替颜色过渡 | 视觉与原组件一致；差异只在 blur 由 JS 交叉淡入、日名重排的曲线是宿面具名档 |
| C-78 | JapaneseReceipt 的纸面复刻 | `shared/components/src/kit/kit-receipt.tsx` 复刻日式小票：米白纸面（线性渐变 + 柔光叠加）、上下锯齿撕边、虚线分隔、点线引导的价格行、含税小计 / 合计 / 找零、星级分隔与条码；整张纸 `rotate: -1.2deg` + `drop-shadow`。原页面字体 DotGothic16 是 Google Fonts 网点字，仓库不引入外部字体，票面改用系统日文字族 `Hiragino Sans`，字号 / 字距 / 字重保留 | CSS 的 `repeating-linear-gradient` 锯齿与条码在 NSH 没有等价背景图，改用 `<Canvas>` 一次性画三角齿与竖条（不跑时钟）；纸面是「纸」的内容色（米白 / 墨色），不是 `--stage-*` 舞台变量；点线 / 虚线用原始 `borderStyle` 的 `dotted` / `dashed` | 视觉结构一致；差异只在网点字体换成系统日文字体、纸面颗粒由渐变近似 |
| C-77 | BoardingPass 的原生动效 | `shared/components/src/kit/kit-boarding.tsx` 是 transitions.dev "Boarding Pass Check-in" 的 NSH 复刻：门票式票面（300px，大号 SFO / JFK，虚线航线，撕口半圆）；徽标 150ms ease-in-out 上下 4px 换字、颜色 250ms；三处时间按 500ms `cubic-bezier(.34,1.45,.64,1)`、8px、2px blur 只重排变化的位（末两位 70ms stagger）；CTA 标签 180ms / 宽度 240ms 只交叉变化段，图标槽 300ms 撑开，spinner 800ms 线性无限，done 时 250ms ease-in-out 换 check（起始 scale .25）；按压 150ms scale .99；`prefers-reduced-motion` 下全部不补间、不缩放，spinner 放慢到 1600ms（与 CSS 同条） | `filter` 不参与原生过渡：morph / 图标交换的 blur 用双层交叉淡入近似，数字只用透明度 + 位移（2px blur 记名义值）；`width` 不能绑动画节点，CTA 图标槽与标签宽度交给宿主 `LayoutAnimation`（原样式 300ms / 240ms 两段，同一 tick 只能配一次，这里统一 300ms `easeInEaseOut`）；纸张颗粒是 SVG turbulence 背景，NSH 没有等价背景图（保留纯白 surface + 1px 描边 + 投影）；票面 status 用 success / warning soft 档代替原 `--tk-ok-*` / `--tk-late-*` 常量 | 视觉、时序与曲线一致；差异只在 blur 叠层、CTA 重排的统一曲线、颗粒纹理的省略 |
| C-76 | SnapshotToolbar 的原生动效 | `shared/components/src/kit/kit-snapshot.tsx` 是 transitions.dev "Snapshot Toolbar" 的 NSH 复刻：模式胶囊 250ms smooth-out 只补间 `translateX`（三个 tab 等宽 40）、菜单开 250ms / 关 150ms（scale .97→1 / .99）、字母变形 180ms + 35ms stagger + rise 3px + blur 2px、resize 240ms（`LayoutAnimation`，缩窄带 60ms 延迟）、图标交换 250ms ease-in-out（起始 scale .25）+ blur 2px、工具提示 in 150ms 延迟 80ms / out 50ms / 位移 160ms、按压 150ms（close / mode .95、opt / cap .97）；`prefers-reduced-motion` 由 `reduceMotion()` 驱动：不补间、不缩放、提示直显。`--stage-*` → `T.*`（`SN_STAGE`），深色 chrome 常量由同一批令牌派生（`SN`） | `filter` 不参与原生过渡，blur 用「清晰层 + 模糊层交叉淡入」；`width` 不能绑定动画节点，文字宽度交给宿主 `LayoutAnimation`（`--text-morph-ease` 换成宿面具名 `easeInEaseOut`，`shrink lag` 用 `update.delay`）；`Icons.color` 是静态字符串，模式选中 / 悬停用两枚色层交叉淡入；工具提示宽度变化用 160ms `LayoutAnimation`，水平位移仍走 160ms smooth-out | 视觉与全部时长 / 曲线一致；差异只在模糊的叠层画法与宽度补间的宿具名曲线；黑色 backdrop 落成局部深色舞台；图标取已钉住的 140 个里最接近的 monitor / square / focus / maximize-2 / pointer（重跑图标生成器需联网） |
| C-75 | CryptoChart 的原生动效 | `shared/components/src/kit/kit-crypto.tsx` 是 transitions.dev "Crypto Candle Chart" 的 NSH 复刻：蜡烛 `top` / `height` 过渡在 NSH 落不了地（`height` 不接受动画节点，`top` 只对 sticky 生效），图表改成 `<Canvas>` 逐帧自绘，wick / body 几何与颜色按 400ms smooth-out 的进度插值；`prefers-reduced-motion` 下几何直落、颜色保留原样式的 400ms 线性。`--stage-*` → `T.*`（`CC_STAGE`），深色 `--cc-*` 盘由同一批令牌派生；周期胶囊只补间 `translateX`（四个 tab `flex: 1` 等宽） | blur 不参与原生过渡，`t-text-soft` 用「清晰字 + 模糊光晕 + 旧字」三层叠出交叉模糊；容器宽度重排交给宿主 `LayoutAnimation`（240ms，具名 `easeInEaseOut`，非 `--text-soft-resize-ease`）；快速连点周期时下一段从上一段的目标几何接上，不采样动画中间值 | 视觉与动效时长 / 曲线一致；差异只在模糊的叠层画法与宽度补间的宿面具名曲线 |

---

## 3. 边界纪律（改代码时必须保持）

1. **本模块不含业务判定**：风险等级、该不该执行、任务状态都由 `pally` CLI 决定
   （`ARCHITECTURE.md` §1.2 铁律 1）。`Messages.tsx` 的审批卡只是展示与收集意图。
2. **高风险界面不进 TSX 沙箱**：审批决定与密钥输入由**宿主原生组件**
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