# COMPAT —— `shared/ui`（NSH TSX）与 `apps/design`（React 原型）的对照表

> `apps/design` 是设计稿与交互原型，**不是交付物**（`ARCHITECTURE.md` §1.2 铁律 4）。
> 交付 UI 在 `shared/ui`：NSH TSX 模块（`nsh` 元素 + signals + Tailwind 类），
> **禁止** `react`/`react-dom`/DOM API。

本文件记录 1:1 移植的**逐项状态**与**每一处刻意的差异**，供人工做视觉过关。

---

## 1. 映射规则（机械部分）

| React / DOM（设计稿） | NSH（交付） | 说明 |
| --- | --- | --- |
| `div` / `section` / `nav` | `View` | Taffy flexbox，`style` 或 Tailwind `class` |
| `span` / `p` / `h1..h4` | `Text` | 嵌套 `Text` 是同一段的 span |
| `button` | `View` + `onPress` + `accessibilityRole="button"` | NSH 没有 button 元素 |
| `textarea` / `input` | `Input`（`multiline`） | 原生输入，键盘行为由系统给 |
| `img` | `Image`（设计稿里用 `<Scaled>` 包 ComputerScreen） | 未移植的界面见 §3 |
| `svg` + `path` | `Canvas` + `Path2D`（SVG path 数据由平台解析） | 几何数据逐条照抄，形状一致 |
| `useState` | `signal(v)` → `v()` / `v.set` / `v.update` | |
| `useEffect` | `effect(() => { … })` | 返回的函数即 cleanup |
| `useMemo` / `useCallback` | 普通函数 / `computed` | 本模块里直接算，够快 |
| `.map()` + `key=` | `<Each of={…} key={…}>` | NSH 的 `key` 只属于 `Each` |
| `useSyncExternalStore` + `matchMedia` | `Platform.isDesktop` + `windowSize()` | `windowSize()` 是响应式访问器 |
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
| C-9 | `desktop` 断点 | `md:` = `(min-width: 48rem)` | `Platform.isDesktop && windowSize().width >= 768` | 平板横屏可能与设计稿不同 |
| C-10 | `Sidebar` 更多菜单 | 右键（`onContextMenu`）或 450ms 长按，菜单 `fixed` 定位到指针处 | `onLongPress`（触屏与桌面都可用；NSH 无右键 API），菜单**锚定在该行内部** | 菜单位置不同，功能一致 |
| C-11 | `Sidebar` 行内的 More 按钮 | `md:group-hover:opacity-100`（悬停才出现） | 桌面端常显 | 桌面端多一个常驻按钮 |
| C-12 | `NewBotDialog` / `SettingsDialog` | Escape 关闭走 `window` keydown；底部安全区 `env(safe-area-inset-bottom)` | Escape 走 `nsh/keymap`（移动端无键盘自然不触发）；安全区用固定 padding，真实安全区归宿主壳 | 行为一致；移动端底部留白可能与真机不同 |
| C-13 | `Onboarding` 视觉层 | `anim-float`（漂浮）/ `anim-msg` / `anim-pop` / `anim-fade` 入场动画；`Fit` 用 ResizeObserver | 自定义 keyframe 未复刻（同 C-1），构图静态；`Fit` 用 `onLayout` + signal | 首屏少了漂浮/入场手感 |
| C-14 | `Home` 网格 | `md:`/`xl:` 断点 + 容器查询（`@xl/@2xl/@3xl/@4xl:grid-cols-*`）；HTML5 拖拽排序；`anim-jiggle` 编辑抖动 | 断点 768/1280pt（`windowSize()`）；容器查询按窗口宽度近似；**拖拽移除，仅剩箭头排序**；编辑态静态 + 遮罩 | 宽窗口下分栏可能与设计稿不同；排序只能用箭头 |
| C-15 | `Home` 布局持久化 | `localStorage` 跨启动保留 | `src/store.ts` 内存（同 C-6，归宿主 Adapter） | 重开应用恢复默认布局 |
| C-16 | `Settings` 分组分隔线 | `divide-y`（首行自动无线） | `Row` 的 `divider` 属性显式声明 | 视觉一致，实现不同 |
| C-17 | `ComputerModal` 鼠标光标 | 控制态隐藏系统光标 + `onPointerMove` 自绘「You」光标 | NSH 无指针移动 API：保留系统光标，自绘光标省略 | 桌面控制态看到的是系统光标 |
| C-18 | `ComputerScreen` 壁纸 | SVG `feTurbulence` 颗粒 + `feGaussianBlur` 山体软化；渐变为 objectBoundingBox 坐标 | Canvas 复刻：颗粒与模糊省略；渐变按路径包围盒换算为用户空间（色标一致） | 天空无噪点，山体边缘更锐 |
| C-19 | `GenUI` 地图 | SVG `<text>`（letter-spacing）、`animateMotion` 行驶小车、`anim-dash` 流动虚线、酒店横条聚焦自动滚动 | Canvas 逐路径复刻（字距省略）；小车与虚线流动省略（静态路线）；聚焦只高亮不滚动（`ref` 无偏移查询） | 地图静态；选钉子不带动横条 |
| C-20 | `GenUI` Directions 按钮 | `<a target="_blank">` 打开 Google 地图 | NSH 无外链 API：静态按钮，宿主壳接入后替换为系统打开 | 点击无跳转 |
| C-21 | 等宽字体（`PrCard` / `DeployCard`） | Tailwind `font-mono` | `fontFamily: "monospace"` 泛型族，由平台解析 | 字形取决于平台等宽字体 |
| C-22 | 进度条宽度过渡 | `transition-[width]` | 运行时 `transitionProperty` 白名单不含 `width`，改 `"all"`（是否插值由运行时决定，`nsh trace` 已确认不再告警） | 宽度变化可能瞬时完成 |
| C-23 | `Sidebar` 顶行 / `Onboarding` 视觉层 | 画假 macOS 窗口装饰（红黄绿灯 + 「桌面标题栏」行）模拟浏览器演示环境 | 整体删除：窗口装饰一律用系统原生的，顶行只保留 Home/New 按钮 | 不再出现自制窗口装饰 |
| C-24 | 桌面窗口装饰 | 浏览器原型无窗口概念 | `Window.setTitleBar("hidden", 60)`：无系统标题栏（标题文字一并隐藏），**原生红绿灯保留**、居中在 Sidebar 顶行 60pt 里；拖拽区为 Sidebar 顶行与 Onboarding 头部（`windowDrag`） | 窗口顶部无标题文字；窗口移动靠顶行/头部拖拽 |
| C-25 | Tasks 页「本机任务（pally CLI）」段（P0.9 联调增量） | 设计稿没有这一段 | 宿主桥（`src/bridge.tsx` + 宿主原生 `PallyBridge` 组件）推快照后显示真实 CLI 任务；`waiting_approval` 行带「审批」按钮（转发宿主打开**原生**确认）；CLI 未连接时整段不显示 | 设计稿之外的新增 UI；其余界面仍是 1:1 |
| C-26 | 演示数据移除（视觉过关后，人工指示） | 设计稿带整套演示剧情（Sales/Engineer/Trip 等 8 个假 Bot、假消息、假审批、假部署日志） | **mock 全部移除**（`data.ts` 907→348 行）：应用从空状态起步，Bot 由用户创建，任务/审批的真实状态来自宿主桥；引导页头像装饰保留为 `ONBOARDING_LOOKS` 素材（纯外观）；`USER` 改为中性本机身份；`INITIAL_CONNECTIONS` 默认全未连接；`TRANSCRIPTS`/`APP_USAGE` 移除并换中性文案。Home 的音乐挂件等静态设计部件保留 | 视觉与设计稿的差异以「无数据时的空状态」为主；剧情类界面（Computer* 等）组件保留但无入口（休眠） |
| C-27 | Onboarding 第 2 步「一键导入模型」卡（P0.13 增量） | 设计稿没有 | 列出本机 pi / OpenCode / Codex 已配置的模型（来源 · provider · 模型 · 端点），点「导入」经宿主桥应用（密钥直入 Keychain）；桥未连时显示提示文案、不扫不导 | 设计稿之外的新增 UI（自带模型 Key，BYOK 口径，ADR-0001） |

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
| `components/Settings.tsx` | `src/components/Settings.tsx` | ✅ 六个分区；`SettingsPage`（移动）/ `SettingsDialog`（桌面）双形态（差异见 C-12/C-16） |
| `components/Onboarding.tsx` | `src/components/Onboarding.tsx` | ✅ 四步引导 + 四种 Visual 构图（差异见 C-13） |
| `components/NewBotDialog.tsx` | `src/components/NewBotDialog.tsx` | ✅ 颜色 / 形状 / 模板 / 表单（差异见 C-12） |
| `components/ComputerModal.tsx` | `src/components/ComputerModal.tsx` | ✅ watch / control 双模式 + 登录表单交接（差异见 C-12/C-17） |
| `components/ComputerScreen.tsx` | `src/components/ComputerScreen.tsx` | ✅ Wallpaper / Scaled / BotCursor / Login / Accounts（差异见 C-18） |
| `components/GenUI.tsx`（hotels / ride / pr / deploy） | `src/components/GenUI.tsx` | ✅ 四卡全移植，由 `Messages.tsx` 分发（差异见 C-19/C-20/C-21） |
| `App.tsx` | `App.tsx` | ✅ 状态、动作与全部界面接线（Onboarding ↔ 主界面、Home、Settings 双形态、NewBotDialog、ComputerModal） |
| （设计稿无） | `src/bridge.tsx` | ✅ 交付增量：宿主桥客户端（`snapshot` 订阅 + 4 个命令，见 `ARCHITECTURE.md` §2.4.1） |

设计稿 14 个组件 + `App.tsx` 全部有对应交付；`Placeholders.tsx` 已删除。
交付源码 10122 行（不含 `.nsh` 生成类型）。

**人工视觉过关**：设计稿全部界面已移植，**人工确认过关（2026-10-22）**；
C-1–C-24 是已知且接受的视觉差异，C-25–C-27 是设计稿之外的交付增量。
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
