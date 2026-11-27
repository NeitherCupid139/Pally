// SidePanel —— 右侧停靠工作面板（工作台 + 任务 / 记忆 / 应用 / 通讯）。
//
// 2026-11-12 人工指示：去掉「本机 / 资源」标签页，两页内容合成一条工作台；
// 面板底部放入口（工作台 + 任务 / 记忆 / 应用 / 通讯），点进去像导航栈一样换页。

import {
  Image,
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
import { createResize } from "../../../uisdk/src"
import { Tabs } from "../../../components/src/kit/kit-navigation"
import { Modal } from "../../../components/src/kit/kit-overlays"
import {
  FOCUS_RING,
  MOTION_FEEDBACK,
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
import { memoryBookBack, memoryBookOpen, memoryBookTitle } from "./MemoryManager"
import { t, type I18nKey } from "../i18n"

export type SidePanelPage = "tasks" | "memory" | "apps" | "comms"

const PAGES: { id: SidePanelPage; labelKey: I18nKey; icon: IconsName }[] = [
  { id: "tasks", labelKey: "panel.tasks", icon: "list-checks" },
  { id: "memory", labelKey: "panel.memory", icon: "book" },
  { id: "apps", labelKey: "panel.apps", icon: "plug" },
  { id: "comms", labelKey: "panel.comms", icon: "message-circle" },
]

/** 底部入口：工作台（page = null）+ 四页。 */
const TABS: { id: SidePanelPage | "home"; labelKey: I18nKey; icon: IconsName }[] = [
  { id: "home", labelKey: "panel.workbench", icon: "house" },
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

/** 右侧工作面板。`visible` 为访问器（C-28）：桌面 = 停靠列（可拖宽，默认 450），移动 = 占满整行。 */
export default function SidePanel(props: {
  visible: () => boolean
  onClose: () => void
  /** 桌面 = 停靠列；移动 = 占满整行（整页）。 */
  desktop: boolean | (() => boolean)
  /** 当前助理（工作台的屏幕与当前任务作用对象；通讯页绑定的落点）。 */
  bot?: () => Bot | undefined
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

  const MIN_PANEL_WIDTH = 450
  const MAX_PANEL_WIDTH = 720
  const DEFAULT_PANEL_WIDTH = 450
  const maxPanelWidth = () => {
    const winW = windowSize().width
    if (!Number.isFinite(winW) || winW <= 0) return MAX_PANEL_WIDTH
    return Math.min(MAX_PANEL_WIDTH, Math.max(MIN_PANEL_WIDTH, Math.floor(winW * 0.6)))
  }
  const clampWidth = (n: number) => Math.round(Math.min(maxPanelWidth(), Math.max(MIN_PANEL_WIDTH, n)))

  /** 桌面停靠列宽度（移动端整行，不参与）。 */
  const width = signal(DEFAULT_PANEL_WIDTH)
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

  /** 拖拽改宽走 uisdk 的 resize 行为：区间夹取、逐帧跟手、松手才落盘。 */
  const resize = createResize({
    value: width,
    min: MIN_PANEL_WIDTH,
    max: maxPanelWidth,
    onChange: (next) => {
      width.set(next)
      void setItem("pally.panel_width", String(next)).catch(() => {})
    },
  })
  effect(() => {
    if (resize.dragging()) width.set(resize.value())
  })
  const isDragging = resize.dragging
  // 面板贴窗口右缘：向左拖（dx 为负）变宽。
  const resizePan = PanResponder.create({
    onStartShouldSetPanResponder: () => isDesk() && !presence.exiting(),
    onMoveShouldSetPanResponder: () => isDesk() && !presence.exiting(),
    onPanResponderGrant: () => resize.begin(),
    onPanResponderMove: (_e, gs) => resize.drag(-gs.dx),
    onPanResponderRelease: () => resize.commit(),
    onPanResponderTerminate: () => resize.commit(),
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
  /** 全屏弹窗态：保留右侧边栏在底层，由宽幅弹窗承载同一套工作区内容。 */
  const expanded = signal(false)
  const modalDetailBack: { current: (() => void) | null } = { current: null }
  const isSecondary = () => detail() != null || (page() === "memory" && memoryBookOpen())
  const modalWidth = () => Math.min(960, Math.max(520, windowSize().width - 64))
  const modalHeight = () => Math.min(700, Math.max(460, windowSize().height - 72))
  const selectTab = (index: number) => {
    const item = TABS[index]
    if (!item) return
    if (index > lastTabIndex) slideDir.set(1)
    else if (index < lastTabIndex) slideDir.set(-1)
    lastTabIndex = index
    detail.set(null)
    page.set(item.id === "home" ? null : item.id)
  }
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
  const title = () => (page() === null ? t("panel.workbench") : pageMeta() ? t(pageMeta()!.labelKey) : t("panel.workbench"))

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
          // 停靠 = 桌面可拖宽的列（默认 450，`pally.panel_width` 持久化）/ 移动整行。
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
            <If when={detail() != null}>
              <StyledButton
                label={t("common.back")}
                icon="chevron-left"
                iconOnly
                variant={4}
                size="sm"
                onPress={() => detailBack.current?.()}
              />
            </If>
            <If when={detail() == null && page() === "memory" && memoryBookOpen()}>
              <StyledButton
                label={t("common.back")}
                icon="chevron-left"
                iconOnly
                variant={4}
                size="sm"
                onPress={() => memoryBookBack.current?.()}
              />
            </If>
            <If when={!isSecondary()}>
              <StyledButton
                label={t("panel.fullscreen")}
                icon="maximize-2"
                iconOnly
                variant={4}
                size="sm"
                onPress={() => expanded.set(true)}
              />
            </If>
            {!isSecondary() && pageMeta() && (
              <Icons name={pageMeta()!.icon} size={15} color="rgba(0,0,0,0.5)" />
            )}
            <Text style={{ numberOfLines: 1, fontSize: 13.5, fontWeight: "600", color: "#111" }}>
              {detail() != null
                ? t("panel.taskDetail")
                : page() === "memory" && memoryBookOpen()
                  ? memoryBookTitle()
                  : title()}
            </Text>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <StyledButton label={t("common.close")} icon="x" iconOnly variant={2} size="sm" onPress={props.onClose} />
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
                bot={props.bot}
                onOpen={(t) => detail.set(t)}
                onContinue={props.onContinueTask}
                onResume={props.onResumeTask}
                resumeResult={props.resumeResult}
              />
            </PanelPage>
          </If>
          <If when={!!visited().memory && !expanded()}>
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
              <CommsPage bot={props.bot} />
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
            tabs={TABS.map((item) => t(item.labelKey))}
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
            onChange={selectTab}
            width="100%"
            label={t("panel.a11y")}
          />
        </View>
        </View>

        {/* 全屏工作区弹窗：右侧边栏保留在底层被遮住，弹窗以左导航 + 右内容宽屏形态展示同一套页面。 */}
        <Modal
          open={() => expanded()}
          onClose={() => expanded.set(false)}
          width={modalWidth()}
          padding={0}
        >
          <View
            style={{
              width: "100%",
              height: modalHeight(),
              flexDirection: "row",
              borderRadius: 24,
              backgroundColor: PANEL,
              overflow: "hidden",
            }}
          >
            {/* 左侧导航栏 */}
            <View
              style={{
                width: 184,
                flexShrink: 0,
                backgroundColor: T.surface,
                borderRightWidth: 1,
                borderRightColor: "rgba(0,0,0,0.06)",
                padding: 12,
                gap: 4,
              }}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "600",
                  color: T.muted,
                  paddingHorizontal: 10,
                  paddingTop: 4,
                  paddingBottom: 8,
                  numberOfLines: 1,
                }}
              >
                {props.bot?.()?.name ?? t("panel.workspaceFallback")}
              </Text>
              {TABS.map((item, idx) => {
                const active = () => (item.id === "home" ? page() === null : page() === item.id)
                const imgIcon = () => tabImageIcons()[idx]
                const showBadge = () => item.id === "tasks" && (props.taskBadge?.() ?? 0) > 0
                return (
                  <View
                    role="button"
                    accessibilityLabel={t(item.labelKey)}
                    onPress={() => selectTab(idx)}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                      paddingHorizontal: 10,
                      paddingVertical: 9,
                      borderRadius: 12,
                      backgroundColor: active() ? "rgba(0,0,0,0.06)" : "transparent",
                      ...MOTION_FEEDBACK,
                    }}
                    hoverStyle={{ backgroundColor: active() ? "rgba(0,0,0,0.085)" : "rgba(0,0,0,0.035)" }}
                    activeStyle={{ backgroundColor: "rgba(0,0,0,0.1)", transform: [{ scale: 0.985 }] }}
                    focusStyle={{ boxShadow: FOCUS_RING }}
                  >
                    <View style={{ position: "relative", width: 20, height: 20, alignItems: "center", justifyContent: "center" }}>
                      <If
                        when={!!imgIcon()}
                        else={
                          <Icons
                            name={item.icon}
                            size={16}
                            color={active() ? T.foreground : T.muted}
                          />
                        }
                      >
                        <Image src={imgIcon()!} style={{ width: 20, height: 20, borderRadius: 5 }} />
                      </If>
                      <If when={showBadge()}>
                        <View
                          style={{
                            position: "absolute",
                            top: -2,
                            right: -2,
                            width: 7,
                            height: 7,
                            borderRadius: 999,
                            backgroundColor: "#FF3B30",
                          }}
                        />
                      </If>
                    </View>
                    <Text
                      style={{
                        flex: 1,
                        fontSize: 13.5,
                        fontWeight: active() ? "600" : "500",
                        color: active() ? T.foreground : "rgba(0,0,0,0.68)",
                      }}
                    >
                      {t(item.labelKey)}
                    </Text>
                  </View>
                )
              })}
            </View>

            {/* 右侧主内容区 */}
            <View style={{ flex: 1, minWidth: 0, minHeight: 0, flexDirection: "column", backgroundColor: PANEL }}>
              <View
                style={{
                  flexShrink: 0,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingHorizontal: 16,
                  paddingTop: 12,
                  paddingBottom: 10,
                  gap: 8,
                }}
              >
                <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <If when={detail() != null}>
                    <StyledButton
                      label={t("common.back")}
                      icon="chevron-left"
                      iconOnly
                      variant={4}
                      size="sm"
                      onPress={() => modalDetailBack.current?.()}
                    />
                  </If>
                  <If when={detail() == null && page() === "memory" && memoryBookOpen()}>
                    <StyledButton
                      label={t("common.back")}
                      icon="chevron-left"
                      iconOnly
                      variant={4}
                      size="sm"
                      onPress={() => memoryBookBack.current?.()}
                    />
                  </If>
                  {!isSecondary() && pageMeta() && (
                    <Icons name={pageMeta()!.icon} size={15} color="rgba(0,0,0,0.5)" />
                  )}
                  <Text style={{ numberOfLines: 1, fontSize: 14, fontWeight: "600", color: "#111" }}>
                    {detail() != null
                      ? t("panel.taskDetail")
                      : page() === "memory" && memoryBookOpen()
                        ? memoryBookTitle()
                        : title()}
                  </Text>
                </View>
                <StyledButton
                  label={t("panel.exitFullscreen")}
                  icon="minimize-2"
                  iconOnly
                  variant={2}
                  size="sm"
                  onPress={() => expanded.set(false)}
                />
              </View>

              <View style={{ flex: 1, minHeight: 0, position: "relative", overflow: "hidden" }}>
                <If when={!!visited().home}>
                  <PanelPage id="home" page={page} dir={slideDir}>
                    <Overview bot={props.bot} />
                  </PanelPage>
                </If>
                <If when={!!visited().tasks}>
                  <PanelPage id="tasks" page={page} dir={slideDir}>
                    <TasksPage
                      bot={props.bot}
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
                    <CommsPage bot={props.bot} />
                  </PanelPage>
                </If>

                <TaskDetailPage
                  target={() => detail()}
                  onClose={() => detail.set(null)}
                  scrollbar={false}
                  bg={PANEL}
                  bare
                  backRef={modalDetailBack}
                />
              </View>
            </View>
          </View>
        </Modal>

        {/* 桌面端左边缘拖拽调宽手柄：与左栏同款（10pt 热区 + 3pt 竖条），
            完整落在面板 bounds 内（left: 0, width: 10），避免 macOS AppKit
            hitTest 裁掉负坐标区域；用 <If> 保证响应式挂载。 */}
        <If when={isDesk()}>
          <View
            {...resizePan.panHandlers}
            onMouseEnter={() => isHoveringHandle.set(true)}
            onMouseLeave={() => isHoveringHandle.set(false)}
            accessibilityLabel={t("panel.resizeA11y")}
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
              ...MOTION_FEEDBACK,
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
                ...MOTION_FEEDBACK,
              }}
            />
          </View>
        </If>
      </View>
    </If>
  )
}
