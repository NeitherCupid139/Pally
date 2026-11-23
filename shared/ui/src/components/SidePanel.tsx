// SidePanel —— 右侧停靠工作面板（工作台 + 任务 / 记忆 / 应用 / 通讯）。
//
// 2026-11-12 人工指示：去掉「本机 / 资源」标签页，两页内容合成一条工作台；
// 面板底部放入口（工作台 + 任务 / 记忆 / 应用 / 通讯），点进去像导航栈一样换页。

import {
  PanResponder,
  effect,
  reduceMotion,
  signal,
  Text,
  View,
  windowSize,
  type JSX,
  type ViewRef,
  createAnimatedValue,
  createMotion,
} from "nsh"
import { StyledButton, T } from "../../../components/src/kit/kit"
import { Tabs } from "../../../components/src/kit/kit-navigation"
import {
  SPRING_PANEL,
  TDuration,
  TEase,
  createExitPresence,
  pageSlideSpec,
} from "../../../components/src/kit/motion"
import { Icons, type IconsName } from "../../../components/src/Icons"
import { uiIcon } from "../asset-registry"
import type { AppId, Bot } from "../data"
import type { LiveTask, TaskResumeResult } from "../bridge"
import { getItem, setItem } from "../store"
import {
  PANEL,
  Overview,
  TasksPage,
  MemoryPage,
  AppsPage,
  CommsPage,
} from "./SidePanelTabs"
import TaskDetailPage from "./TaskDetailPage"

export type SidePanelPage = "tasks" | "memory" | "apps" | "comms"

const PAGES: { id: SidePanelPage; label: string; icon: IconsName }[] = [
  { id: "tasks", label: "任务", icon: "list-checks" },
  { id: "memory", label: "记忆", icon: "book" },
  { id: "apps", label: "应用", icon: "plug" },
  { id: "comms", label: "通讯", icon: "message-circle" },
]

/** 底部入口：工作台（page = null）+ 四页。 */
const TABS: { id: SidePanelPage | "home"; label: string; icon: IconsName }[] = [
  { id: "home", label: "工作台", icon: "house" },
  ...PAGES,
]

/**
 * 面板子页：**懒挂载 + 保活隐藏**（2026-11-22 人工指示）。
 *
 * 为什么：此前每页都包在 `<If>` 里，离开即卸载——切到「通讯」再切回来，
 * 整个子树重建（`CommsPage` 重置 `loadedOnce` 重新拉 `im.status` / `im.chats`，
 * `AppsPage` 重建整张列表），既掉帧又丢滚动位置与筛选状态。
 * 首次进入才挂载（不预先请求）；挂载后切走只 `display: none` 隐藏。
 *
 * 每次「成为当前页」按切换方向播一次 ±8pt 平移淡入（与底部胶囊同向）：
 * 方向由 `dir()` 给出，首次挂载也走一次入场。
 */
function PanelPage(props: {
  id: SidePanelPage | "home"
  page: () => SidePanelPage | null
  dir: () => 1 | -1
  children: JSX.Element
}) {
  // 挂载即按当时的方向播一次入场；之后的每次激活由下面的 effect 重播。
  const enter = createMotion({ enter: pageSlideSpec(props.dir()) })
  let first = true
  effect(() => {
    const active = (props.page() ?? "home") === props.id
    if (!active) return
    if (first) {
      // 首次挂载的那次入场已由 createMotion 播过（减少动态效果时它直接落到
      // 终态），不重播、也不 reset（避免把通道拨回未定义的初值）。
      first = false
      return
    }
    if (reduceMotion()) return
    void enter.play(pageSlideSpec(props.dir()))
  })
  const active = () => (props.page() ?? "home") === props.id
  return (
    <View
      style={[
        { flex: 1, minHeight: 0 },
        enter.style,
        { display: active() ? "flex" : "none" },
      ]}
    >
      {props.children}
    </View>
  )
}

/* ------------------------------------------------------------------ 面板 */

/** 右侧工作面板。`visible` 为访问器（C-28）：桌面 = 停靠列（可拖宽，默认 396），移动 = 占满整行。 */
export default function SidePanel(props: {
  visible: () => boolean
  onClose: () => void
  /** 桌面 = 停靠列；移动 = 占满整行（整页）。 */
  desktop: boolean | (() => boolean)
  /** 当前助理（工作台的屏幕与当前任务作用对象；通讯页绑定的落点）。 */
  bot?: () => Bot | undefined
  /** 全量助理列表（通讯页平台卡上解析绑定归属的名字）。 */
  bots?: () => Bot[]
  /** 与设置 → 连接器同一份真源。 */
  connections: () => Record<AppId, boolean>
  setConnection: (app: AppId, on: boolean) => void
  navigation?: () => { seq: number; task?: LiveTask } | null
  onContinueTask: (task: LiveTask) => void
  onResumeTask: (id: string) => void
  resumeResult: () => TaskResumeResult | null
  /** 需要用户处理的任务数（底部任务入口的红点）。 */
  taskBadge?: () => number
}) {
  const isDesk = () => (typeof props.desktop === "function" ? (props.desktop as () => boolean)() : !!props.desktop)
  /** 面板根节点：桌面收起 / 展开时用它调一次 `animateLayout`。 */
  const root = signal<ViewRef | null>(null)

  /** 离场存在性：关掉后桌面先播收窄（中间会话列随原生布局补间被推宽），
   *  播完才卸载；移动端面板占满整行，立即让位给会话列（同帧，C-39）。 */
  const presence = createExitPresence(() => props.visible(), { duration: isDesk() ? 300 : 0 })
  /** 内容滑入：桌面轻滑 24pt；移动端从右缘整幅推入（同任务详情页）。 */
  const slide = createAnimatedValue(0)
  const contentFade = createAnimatedValue(1)
  effect(() => {
    if (!props.visible()) return
    if (reduceMotion()) {
      slide.set(0)
      contentFade.set(1)
      return
    }
    const from = isDesk() ? 24 : Math.max(320, windowSize().width)
    slide.set(from)
    contentFade.set(isDesk() ? 0.7 : 1)
    void slide.timing(0, { duration: TDuration.fast, easing: TEase.smoothOut })
    void contentFade.timing(1, { duration: TDuration.fast, easing: TEase.smoothOut })
  })
  // 桌面开 / 关时让原生补间吃掉这一拍的布局变化：面板的宽度目标与
  // animateLayout 在同一拍提交，中间的会话列随之被推宽 / 收窄，而不是瞬移。
  let lastVisible = props.visible()
  effect(() => {
    const open = props.visible()
    if (open === lastVisible) return
    lastVisible = open
    if (!isDesk()) return
    root()?.animateLayout(SPRING_PANEL)
  })

  const MIN_PANEL_WIDTH = 300
  const MAX_PANEL_WIDTH = 720
  const DEFAULT_PANEL_WIDTH = 396
  const maxPanelWidth = () => {
    const winW = windowSize().width
    if (!Number.isFinite(winW) || winW <= 0) return MAX_PANEL_WIDTH
    return Math.min(MAX_PANEL_WIDTH, Math.max(MIN_PANEL_WIDTH, Math.floor(winW * 0.6)))
  }
  const clampWidth = (n: number) => Math.round(Math.min(maxPanelWidth(), Math.max(MIN_PANEL_WIDTH, n)))

  /** 桌面停靠列宽度（移动端整行，不参与）。 */
  const width = signal(DEFAULT_PANEL_WIDTH)
  const isDragging = signal(false)
  const isHoveringHandle = signal(false)

  // 跨启动持久化面板宽度（与左侧栏的 `pally.sidebar_width` 同款）。
  effect(() => {
    void getItem("pally.panel_width")
      .then((v) => {
        if (v) {
          const n = Number(v)
          if (Number.isFinite(n) && n >= MIN_PANEL_WIDTH && n <= MAX_PANEL_WIDTH) {
            width.set(clampWidth(n))
          }
        }
      })
      .catch(() => {})
  })

  let startWidth = DEFAULT_PANEL_WIDTH
  // 拖拽只移动一根参考线（translateX 走合成层，不触发 Yoga），松手才一次性
  // 提交宽度——此前每帧改 width() 会让中间的会话列连同长 Markdown / 富卡片
  // 逐帧全量重排，长对话拖宽有明显粘滞（2026-11-22 人工指示）。
  const dragGuide = signal(0)
  let dragFrame = 0
  let dragTarget = DEFAULT_PANEL_WIDTH
  const commitDragGuide = () => {
    dragFrame = 0
    dragGuide.set(startWidth - dragTarget)
  }
  const cancelDragFrame = () => {
    if (dragFrame) {
      cancelAnimationFrame(dragFrame)
      dragFrame = 0
    }
  }
  const commitDrag = () => {
    cancelDragFrame()
    width.set(dragTarget)
    dragGuide.set(0)
    isDragging.set(false)
    void setItem("pally.panel_width", String(width())).catch(() => {})
  }
  // 面板贴窗口右缘：向左拖（dx 为负）变宽。
  const resizePan = PanResponder.create({
    onStartShouldSetPanResponder: () => isDesk() && !presence.exiting(),
    onMoveShouldSetPanResponder: () => isDesk() && !presence.exiting(),
    onPanResponderGrant: () => {
      isDragging.set(true)
      startWidth = width()
      dragTarget = startWidth
      dragGuide.set(0)
    },
    onPanResponderMove: (_e, gs) => {
      dragTarget = clampWidth(startWidth - gs.dx)
      if (!dragFrame) dragFrame = requestAnimationFrame(commitDragGuide)
    },
    onPanResponderRelease: commitDrag,
    onPanResponderTerminate: commitDrag,
  })
  /** null = 工作台；其余 = 栈里推入的一页。 */
  const page = signal<SidePanelPage | null>(null)
  /** 进入过的子页（懒挂载）：首次进入才挂载，之后切走只隐藏不卸载。 */
  const visited = signal<Record<string, boolean>>({ home: true })
  effect(() => {
    const current = page() ?? "home"
    if (visited()[current]) return
    visited.update((v) => ({ ...v, [current]: true }))
  })
  /** 切页方向：与底部胶囊同向（往右切 = 新页从右侧进，往左切 = 从左侧进）。 */
  const slideDir = signal<1 | -1>(1)
  let lastTabIndex = 0
  /** 任务详情：在任意页上再推一层（铺满内容区，返回由本面板顶栏承担）。 */
  const detail = signal<LiveTask | null>(null)
  /** 顶栏返回钮的触发器：TaskDetailPage 挂载时递出带退场动画的 back。 */
  const detailBack: { current: (() => void) | null } = { current: null }
  let handledNavigation = 0
  effect(() => {
    const request = props.navigation?.()
    if (!request || request.seq <= handledNavigation) return
    handledNavigation = request.seq
    if (page() !== "tasks") slideDir.set(1)
    lastTabIndex = 1
    page.set("tasks")
    detail.set(request.task ?? null)
  })
  const pageMeta = () => PAGES.find((p) => p.id === page())
  const title = () => (page() === null ? "工作台" : pageMeta()?.label ?? "工作台")

  /** 位图 tab 图标（贴纸风格）：五个入口全用真图。
   *  资源注册在宿主入口（`ui-icons`），渲染期读才拿得到；未注册则回落图标字体。 */
  const tabImageIcons = () => [
    uiIcon("tab-home") ?? null,
    uiIcon("tab-tasks") ?? null,
    uiIcon("tab-memory") ?? null,
    uiIcon("tab-apps") ?? null,
    uiIcon("tab-comms") ?? null,
  ]

  return (
    <If when={presence.mounted()}>
      <View
        ref={(node) => root.set(node)}
        style={{
          // 停靠 = 桌面可拖宽的列（默认 396，`pally.panel_width` 持久化）/ 移动整行。
          // 注意不可用 `flex: 0` 简写：Yoga 会把 `flexBasis` 置 0 并覆盖 `width`。
          position: "relative",
          flexGrow: isDesk() ? 0 : 1,
          flexShrink: 0,
          minHeight: 0,
          // 收起时宽度落到 0（同一拍触发 animateLayout，中间的会话列被原生补间推宽）。
          width: isDesk() ? (presence.exiting() ? 0 : clampWidth(width())) : "100%",
          minWidth: isDesk() && !presence.exiting() ? MIN_PANEL_WIDTH : undefined,
          flexDirection: "column",
          backgroundColor: PANEL,
          borderLeftWidth: isDesk() && !presence.exiting() ? 1 : 0,
          borderLeftColor: "rgba(0,0,0,0.06)",
          overflow: "hidden",
        }}
      >
        {/* 内容层：打开面板 / 移动端整页推入时滑入淡入；离场中不再吃触摸。 */}
        <View
          style={{
            flex: 1,
            minHeight: 0,
            flexDirection: "column",
            opacity: contentFade,
            transform: [{ translateX: slide }],
            pointerEvents: presence.exiting() ? "none" : "auto",
          }}
        >
        {/* 头：标题 + 关闭（子页与工作台同层级，回工作台走底部入口；条底不画分隔线）。
            任务详情开着时换成 返回 + 「任务详情」——返回按钮在顶栏（2026-11-15
            人工指示），退场动画仍在详情页里。 */}
        <View
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 12,
            paddingTop: 12,
            paddingBottom: 10,
            gap: 8,
          }}
        >
          <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
            {detail() == null && pageMeta() && (
              <Icons name={pageMeta()!.icon} size={15} color="rgba(0,0,0,0.5)" />
            )}
            <If when={detail() != null}>
              <StyledButton
                label="返回"
                icon="chevron-left"
                iconOnly
                variant={4}
                size="sm"
                onPress={() => detailBack.current?.()}
              />
            </If>
            <Text style={{ numberOfLines: 1, fontSize: 13.5, fontWeight: "600", color: "#111" }}>
              {detail() != null ? "任务详情" : title()}
            </Text>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <StyledButton label="关闭" icon="x" iconOnly variant={2} size="sm" onPress={props.onClose} />
          </View>
        </View>

        {/* 页面栈：懒挂载 + 保活隐藏——首次进入才挂载，切走不卸载（不重置
            通讯页的 loadedOnce / 应用页的列表与滚动位置），切入按切换方向
            播 8pt 平移淡入。 */}
        <View style={{ flex: 1, minHeight: 0, position: "relative", overflow: "hidden" }}>
          <If when={!!visited().home}>
            <PanelPage id="home" page={page} dir={slideDir}>
              <Overview bot={props.bot} />
            </PanelPage>
          </If>
          <If when={!!visited().tasks}>
            <PanelPage id="tasks" page={page} dir={slideDir}>
              <TasksPage
                onOpen={(t) => detail.set(t)}
                onContinue={props.onContinueTask}
                onResume={props.onResumeTask}
                resumeResult={props.resumeResult}
              />
            </PanelPage>
          </If>
          <If when={!!visited().memory}>
            <PanelPage id="memory" page={page} dir={slideDir}>
              <MemoryPage bot={props.bot} />
            </PanelPage>
          </If>
          <If when={!!visited().apps}>
            <PanelPage id="apps" page={page} dir={slideDir}>
              <AppsPage connections={props.connections} setConnection={props.setConnection} />
            </PanelPage>
          </If>
          <If when={!!visited().comms}>
            <PanelPage id="comms" page={page} dir={slideDir}>
              <CommsPage bot={props.bot} bots={props.bots} />
            </PanelPage>
          </If>

          {/* 任务详情：铺满内容区的一层页面（bare：返回在顶栏；底色与面板同源，
              不再自带白底）。 */}
          <TaskDetailPage
            target={() => detail()}
            onClose={() => detail.set(null)}
            scrollbar={false}
            bg={PANEL}
            bare
            backRef={detailBack}
          />
        </View>

        {/* 底部入口：套件 Tabs 的纯图标档；轨道白底、选中段灰胶囊（2026-11-22
            人工指示：与原配色互换），任务需要处理时带红点。 */}
        <View style={{ flexShrink: 0, paddingHorizontal: 10, paddingTop: 4, paddingBottom: 8, backgroundColor: PANEL }}>
          <Tabs
            tabs={TABS.map((item) => item.label)}
            icons={TABS.map((item) => item.icon)}
            imageIcons={tabImageIcons()}
            barColor="#FFFFFF"
            pillColor={T.defaultBg}
            badges={[false, () => (props.taskBadge?.() ?? 0) > 0, false, false, false]}
            active={() => {
              const index = TABS.findIndex((item) =>
                item.id === "home" ? page() === null : page() === item.id,
              )
              return index < 0 ? 0 : index
            }}
            onChange={(index) => {
              const item = TABS[index]
              if (!item) return
              // 记录切换方向：页面滑动与底部胶囊严格同向。
              if (index > lastTabIndex) slideDir.set(1)
              else if (index < lastTabIndex) slideDir.set(-1)
              lastTabIndex = index
              detail.set(null)
              page.set(item.id === "home" ? null : item.id)
            }}
            width="100%"
            label="右侧工作面板"
          />
        </View>
        </View>

        {/* 拖拽参考线：拖拽中只移动这根线（transform 走合成层，不重排中间列），
            松手才提交最终宽度。 */}
        <If when={isDesk() && isDragging()}>
          <View
            style={{
              pointerEvents: "none",
              position: "absolute",
              top: 0,
              bottom: 0,
              left: 0,
              width: 2,
              zIndex: 100,
              backgroundColor: "rgba(0,0,0,0.38)",
              transform: [{ translateX: dragGuide() }],
            }}
          />
        </If>

        {/* 桌面端左边缘拖拽调宽手柄：完整落在面板 bounds 内（left: 0, width: 10），
            避免 macOS AppKit hitTest 裁掉负坐标区域；用 <If> 保证响应式挂载。 */}
        <If when={isDesk()}>
          <View
            {...resizePan.panHandlers}
            onMouseEnter={() => isHoveringHandle.set(true)}
            onMouseLeave={() => isHoveringHandle.set(false)}
            accessibilityLabel="拖拽调整右侧边栏宽度"
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: 0,
              width: 10,
              zIndex: 99,
              cursor: "col-resize",
              alignItems: "flex-start",
              justifyContent: "center",
              backgroundColor: isDragging()
                ? "rgba(0,0,0,0.08)"
                : isHoveringHandle()
                  ? "rgba(0,0,0,0.04)"
                  : "transparent",
            }}
          >
            <View
              style={{
                width: 3,
                height: isDragging() ? 48 : 32,
                marginLeft: 1,
                borderRadius: 999,
                backgroundColor: isDragging()
                  ? "rgba(0,0,0,0.38)"
                  : isHoveringHandle()
                    ? "rgba(0,0,0,0.24)"
                    : "rgba(0,0,0,0.12)",
              }}
            />
          </View>
        </If>
      </View>
    </If>
  )
}
