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

---

## 3. 逐文件状态

| 设计稿 | 交付 | 状态 |
| --- | --- | --- |
| `lib.ts` | `src/lib.ts` | ✅ 已移植 |
| `index.css`（主题 + `.glass`） | `src/theme.ts` | ✅ 已移植（差异见 C-1/C-2） |
| `components/Icons.tsx` | `src/components/Icon.tsx` | ✅ 26 个图标全部逐条照抄（Canvas） |
| `components/Avatar.tsx` | `src/components/Avatar.tsx` | ✅ blob/drop/round/group + AppTile 全移植 |
| `components/ui.tsx` | `src/components/ui.tsx` | ✅ Pill / Card / Btn / Resolved / GlassButton |
| `components/Messages.tsx` | `src/components/Messages.tsx` | ✅ user · system · bot · computer · progress · approval · permission · report；⚠️ hotels · ride · pr · deploy 为占位（在 `GenUI.tsx`，P1） |
| `components/Chat.tsx` | `src/components/Chat.tsx` | ✅ 头部 / 消息流 / Composer / 添加菜单 / 录音条 |
| `components/Tasks.tsx` | `src/components/Tasks.tsx` | ✅ `deriveTasks` + 三段分组 + `TabBar` |
| `components/Sidebar.tsx` | `src/components/Sidebar.tsx` | ✅ 标题栏 / 搜索 / 置顶网格 / 列表行 / 更多菜单 / 用户行（差异见 C-10/C-11） |
| `components/Home.tsx` | 同上（`kind="home"`） | ❌ 待移植（1176 行） |
| `components/Settings.tsx` | 同上（`kind="settings"`） | ❌ 待移植（768 行） |
| `components/Onboarding.tsx` | 同上（`kind="onboarding"`） | ❌ 待移植（686 行） |
| `components/NewBotDialog.tsx` | 同上（`kind="dialog"`） | ❌ 待移植（174 行） |
| `components/ComputerModal.tsx` + `ComputerScreen.tsx` | 同上（`kind="computer"`） | ❌ 待移植（542 行） |
| `components/GenUI.tsx`（hotels / ride / pr / deploy） | `Messages.tsx` 里的 `PendingGenUI` | ❌ 待移植（999 行） |
| `App.tsx` | `App.tsx` | ⚠️ 状态与动作已全量移植；未移植的界面走占位 |

合计：**约 4900 / 6636 行**已移植（含 `data.ts` 907 行原样复用）。
剩余：Home 1176 · Settings 768 · Onboarding 686 · NewBotDialog 174 · ComputerModal+ComputerScreen 542 · GenUI 999。

---

## 4. 边界纪律（移植时必须保持）

1. **本模块不含业务判定**：风险等级、该不该执行、任务状态都由 `pally` CLI 决定
   （`ARCHITECTURE.md` §1.2 铁律 1）。`Messages.tsx` 的审批卡只是展示与收集意图。
2. **高风险界面不进 TSX 沙箱**：`ApprovalCard` 的 R3 二次认证在生产里由
   **宿主原生组件**采集，再调 `approval.decide`（`RPD.md` §3.3）。
3. **类型来自 `apps/cli/src/api/`**：`pally contract` 打印的 TS 声明是唯一真源，
   不得在本模块手写同名类型。
4. **禁止** `react` / `react-dom` / DOM API / `localStorage`。