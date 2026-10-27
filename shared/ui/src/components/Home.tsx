// Home —— 主页：9 个 widget + 编辑模式（增删 / 调序 / 调尺寸）。
//
// 平台差异（编号见 COMPAT.md）：
// - 网格断点 768pt 两列 / 1280pt 三列 + dense；容器查询只能用窗口宽度近似（C-14）。
// - 排序只有箭头（无 HTML5 拖拽排序 API）；编辑态静态叠加（无 `anim-jiggle`，C-14）。
// - 布局持久化在 `src/store.ts`（内存，C-15）。
// - 入场与脉冲动画用内置近似或省略（C-1）。
// - 安全区用固定 padding，真实安全区归宿主壳。

import { Scroll, Text, View, effect, signal, type JSX } from "nsh"
import { Canvas } from "nsh"
import { platform, windowSize } from "nsh"
import { StyledButton } from "../../../../apps/components/src/kit"
import { ToggleButton } from "../../../../apps/components/src/kit-buttons"
import type { AppId, Bot } from "../data"
import { USER } from "../data"
import { cn, useIsDesktop } from "../lib"
import { getItem, setItem } from "../store"
import { glass } from "../theme"
import Avatar, { AppTile } from "./Avatar"
import { Icon, Spinner } from "./Icon"
import { deriveTasks, type Task } from "./Tasks"
import { GlassButton } from "./ui"

/* -------------------------------------------------------------- helpers */

function Tile({
  title,
  app,
  icon,
  aside,
  dark,
  children,
  style,
}: {
  title: string
  app?: AppId
  icon?: JSX.Element
  aside?: JSX.Element
  dark?: boolean
  children: JSX.Element | JSX.Element[]
  style?: import("nsh").ViewStyle
}) {
  return (
    <View
      style={{
        minWidth: 0,
        flexDirection: "column",
        borderRadius: 24,
        padding: 18,
        backgroundColor: "#F4F4F1",
        flex: 1,
        ...style,
      }}
    >
      <View style={{ marginBottom: 12, height: 28, flexDirection: "row", alignItems: "center", gap: 8 }}>
        {app ? <AppTile app={app} size={22} /> : icon}
        <Text
          numberOfLines={1}
          style={{
            minWidth: 0,
            flex: 1,
            fontSize: 14,
            fontWeight: "600",
            letterSpacing: -0.2,
            color: dark ? "rgba(255,255,255,0.8)" : "rgba(0,0,0,0.7)",
          }}
        >
          {title}
        </Text>
        {aside}
      </View>
      {children}
    </View>
  )
}

function Count({ n, tone = "gray" }: { n: number; tone?: "gray" | "amber" }) {
  return (
    <View
      style={{
        height: 24,
        minWidth: 24,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 999,
        paddingHorizontal: 8,
        backgroundColor: tone === "amber" ? "#FBEBDD" : "rgba(0,0,0,0.06)",
      }}
    >
      <Text
        style={{
          fontSize: 12.5,
          fontWeight: "600",
          color: tone === "amber" ? "#B4520F" : "rgba(0,0,0,0.5)",
          fontVariant: ["tabular-nums"],
        }}
      >
        {n}
      </Text>
    </View>
  )
}

function TaskRow({ t, onOpen }: { t: Task; onOpen: (id: string) => void }) {
  return (
    <View
      onPress={() => onOpen(t.bot.id)}
      role="button"
      style={{
        width: "100%",
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderRadius: 18,
        backgroundColor: "#fff",
        padding: 12,
        boxShadow: "0 0 0 1px rgba(0,0,0,.04)",
      }}
    >
      <Avatar look={t.bot} members={t.bot.members} size={38} />
      <View style={{ minWidth: 0, flex: 1 }}>
        <Text numberOfLines={1} style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
          {t.bot.name}
        </Text>
        <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: "500", letterSpacing: -0.15 }}>
          {t.title}
        </Text>
        {t.kind === "working" ? (
          <View style={{ marginTop: 6, flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ height: 4, flex: 1, overflow: "hidden", borderRadius: 999, backgroundColor: "rgba(0,0,0,0.07)" }}>
              <View
                style={{
                  height: "100%",
                  borderRadius: 999,
                  backgroundColor: "#141414",
                  width: `${Math.max(6, (t.progress ?? 0.1) * 100)}%`,
                  transitionProperty: "all",
                  transitionDuration: "700ms",
                }}
              />
            </View>
            <Text numberOfLines={1} style={{ maxWidth: "55%", fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
              {t.detail}
            </Text>
          </View>
        ) : (
          <Text numberOfLines={1} style={{ marginTop: 2, fontSize: 13, color: "rgba(0,0,0,0.5)" }}>
            {t.detail}
          </Text>
        )}
      </View>
      {t.kind === "needs" ? (
        <View
          style={{
            flexShrink: 0,
            borderRadius: 999,
            backgroundColor: "#141414",
            paddingHorizontal: 14,
            paddingVertical: 8,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "500", color: "#fff" }}>去处理</Text>
        </View>
      ) : t.kind === "working" ? (
        <Spinner size={17} color="#2F6BEA" />
      ) : (
        <Icon name="chevronRight" size={16} color="rgba(0,0,0,0.25)" />
      )}
    </View>
  )
}

function Connect({
  app,
  line,
  onConnect,
}: {
  app: AppId
  line: string
  onConnect: (a: AppId) => void
}) {
  return (
    <View style={{ flex: 1, flexDirection: "column", alignItems: "flex-start", justifyContent: "flex-end", gap: 12 }}>
      <Text style={{ fontSize: 14, lineHeight: 17.5, color: "rgba(0,0,0,0.5)" }}>{line}</Text>
      <View
        onPress={() => onConnect(app)}
        role="button"
        style={{
          height: 36,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          borderRadius: 999,
          paddingHorizontal: 14,
          backgroundColor: "rgba(118,118,128,0.14)",
          backgroundImage:
            "linear-gradient(180deg, rgba(255,255,255,0.82) 0%, rgba(255,255,255,0.38) 100%)",
          boxShadow:
            "inset 0 1px 0.5px rgba(255,255,255,0.95), inset 0 -1px 1.5px rgba(0,0,0,0.06), inset 0 0 0 0.5px rgba(255,255,255,0.6), 0 0 0 0.5px rgba(0,0,0,0.09), 0 1px 2px rgba(0,0,0,0.06), 0 6px 16px -6px rgba(0,0,0,0.2)",
        }}
      >
        <Icon name="plus" size={15} color="rgba(0,0,0,0.75)" />
        <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.75)" }}>
          连接
        </Text>
      </View>
    </View>
  )
}

/* ---------------------------------------------------------------- tiles */


function MailTile() {
  return (
    <Tile title="邮件" app="gmail">
      <Text style={{ fontSize: 14, lineHeight: 19, color: "rgba(0,0,0,0.5)" }}>
        连接 Gmail 后，bot 帮你整理好的收件箱会显示在这里。
      </Text>
    </Tile>
  )
}

function CalendarTile() {
  return (
    <Tile title="今天" app="calendar">
      <Text style={{ fontSize: 14, lineHeight: 19, color: "rgba(0,0,0,0.5)" }}>
        连接日历后，今天的安排会显示在这里，bot 会提醒你要出门的那一场。
      </Text>
    </Tile>
  )
}

function HealthTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
}) {
  return (
    <Tile
      title="健康"
      app="health"
      dark={props.on()}
      style={props.on() ? { backgroundColor: "#141414" } : undefined}
    >
      <If when={props.on()} else={
        <Connect
          app="health"
          line="在日程旁边看到圆环、睡眠与恢复情况。"
          onConnect={props.onConnect}
        />
      }>
        <Text style={{ fontSize: 14, lineHeight: 19, color: "rgba(255,255,255,0.6)" }}>
          已连接。健康数据接进来后，圆环、睡眠与恢复情况会显示在这里。
        </Text>
      </If>
    </Tile>
  )
}

function MusicTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
}) {
  return (
    <Tile title="音乐" app="music">
      <If when={props.on()} else={
        <Connect
          app="music"
          line="专注歌单一键就来。"
          onConnect={props.onConnect}
        />
      }>
        <Text style={{ fontSize: 14, lineHeight: 19, color: "rgba(0,0,0,0.5)" }}>
          已连接。正在播放的内容会显示在这里。
        </Text>
      </If>
    </Tile>
  )
}

/* -------------------------------------------------------------- widgets */

type Size = "s" | "m" | "l"
type WidgetId = "stats" | "needs" | "calendar" | "working" | "mail" | "health" | "music" | "done"
interface Slot {
  id: WidgetId
  size: Size
}

const WIDGETS: Record<WidgetId, { name: string; desc: string; icon: JSX.Element }> = {
  stats: {
    name: "一览",
    desc: "待办、进度、已完成与省下的时间",
    icon: <Icon name="clock" size={18} />,
  },
  needs: {
    name: "等你处理",
    desc: "等你批准的审批与登录",
    icon: <Icon name="bell" size={18} />,
  },
  calendar: {
    name: "日历",
    desc: "今天的日程",
    icon: <AppTile app="calendar" size={22} />,
  },
  working: {
    name: "干活中",
    desc: "此刻在跑的 bot",
    icon: <Icon name="tasks" size={18} />,
  },
  mail: {
    name: "邮件",
    desc: "值得你花时间的",
    icon: <AppTile app="gmail" size={22} />,
  },
  health: {
    name: "健康",
    desc: "圆环、睡眠、心率",
    icon: <AppTile app="health" size={22} />,
  },
  music: {
    name: "音乐",
    desc: "正在播放",
    icon: <AppTile app="music" size={22} />,
  },
  done: {
    name: "今日完成",
    desc: "做完的活",
    icon: <Icon name="check" size={18} />,
  },
}

// 默认布局只放有真实数据来源的卡（mail / calendar 等连接类组件在编辑态
// 手动添加，空态文案见各自组件——2026-10-27 假数据清理）。
const DEFAULT_LAYOUT: Slot[] = [
  { id: "stats", size: "l" },
  { id: "needs", size: "m" },
  { id: "working", size: "s" },
  { id: "health", size: "s" },
  { id: "music", size: "s" },
  { id: "done", size: "s" },
]

const LAYOUT_KEY = "bots.home.widgets"
/** 存量布局解析：校验过的 Slot 数组；没存过或坏数据回默认布局。 */
function parseLayout(raw: string | null): Slot[] {
  try {
    const parsed = JSON.parse(raw ?? "null") as unknown
    if (!Array.isArray(parsed)) return DEFAULT_LAYOUT
    const seen = new Set<string>()
    return parsed.filter(
      (x): x is Slot =>
        !!x &&
        typeof x === "object" &&
        (x as Slot).id in WIDGETS &&
        ["s", "m", "l"].includes((x as Slot).size) &&
        !seen.has((x as Slot).id) &&
        !!seen.add((x as Slot).id),
    )
  } catch {
    return DEFAULT_LAYOUT
  }
}

/** Edit chrome around a widget: remove, resize, reorder（拖拽未实现，NSH 无拖拽 API，见 COMPAT C-14）. */
/** 编辑态的单个组件框：浮层（移除 / S-M-L / 前后移）。
 *  2026-10-27 修复：不再解构 props——slot / editing / index / count 全部
 *  收 **accessor**，在哪用读哪（C-28：解构即挂载时快照，尺寸与编辑态
 *  变化后画面全部冻结，这就是「比例调整没反应」的根源）；S/M-L 改用
 *  画廊 Kit ToggleButton（`<If>` 内部双实例，选中态可靠）。 */
function Frame(props: {
  slot: () => Slot
  editing: () => boolean
  index: () => number
  count: () => number
  desktop: boolean
  onRemove: () => void
  onResize: (s: Size) => void
  onMove: (delta: number) => void
  children: JSX.Element
}) {
  const slot = () => props.slot()
  const name = WIDGETS[slot().id].name
  return (
    <View
      style={{
        position: "relative",
        minWidth: 0,
        gridColumn:
          slot().size === "l" && props.desktop
            ? "span 3"
            : slot().size !== "s" && props.desktop
              ? "span 2"
              : undefined,
      }}
    >
      {props.children}
      <If when={props.editing()}>
        {/* Blocks clicks into the widget while arranging */}
        <View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
            zIndex: 10,
            borderRadius: 24,
            boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.08)",
          }}
        />
        <View style={{ position: "absolute", left: -8, top: -8, zIndex: 20 }}>
          <GlassButton label={`移除${name}`} onClick={props.onRemove} size={28}>
            <Icon name="minus" size={16} strokeWidth={2.6} color="#141414" />
          </GlassButton>
        </View>
        <View
          style={{
            position: "absolute",
            bottom: 10,
            left: 0,
            right: 0,
            alignSelf: "center",
            zIndex: 20,
            flexDirection: "row",
            alignItems: "center",
            gap: 2,
            borderRadius: 999,
            padding: 4,
            ...glass,
          }}
        >
          <View
            onPress={props.index() === 0 ? undefined : () => props.onMove(-1)}
            role="button"
            accessibilityLabel={`把${name}前移`}
            style={{
              width: 32,
              height: 32,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 999,
              opacity: props.index() === 0 ? 0.3 : 1,
            }}
          >
            <Icon name="chevronLeft" size={17} color="rgba(0,0,0,0.7)" />
          </View>
          {props.desktop && (
            <View
              accessibilityLabel={`${name}的尺寸`}
              style={{ flexDirection: "row", alignItems: "center", gap: 2 }}
            >
              {(["s", "m", "l"] as const).map((sz, i) => (
                <ToggleButton
                  label={sz.toUpperCase()}
                  size="sm"
                  inGroup
                  first={i === 0}
                  last={i === 2}
                  selected={() => slot().size === sz}
                  onToggle={() => props.onResize(sz)}
                />
              ))}
            </View>
          )}
          <View
            onPress={
              props.index() === props.count() - 1 ? undefined : () => props.onMove(1)
            }
            role="button"
            accessibilityLabel={`把${name}后移`}
            style={{
              width: 32,
              height: 32,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 999,
              opacity: props.index() === props.count() - 1 ? 0.3 : 1,
            }}
          >
            <Icon name="chevronRight" size={17} color="rgba(0,0,0,0.7)" />
          </View>
        </View>
      </If>
    </View>
  )
}

function StatsWidget({
  stats,
  desktop,
}: {
  stats: { label: string; value: string | number; color?: string }[]
  desktop: boolean
}) {
  return (
    <View
      style={{
        minWidth: 0,
        flex: 1,
        display: "grid",
        gridTemplateColumns: desktop ? "repeat(3, 1fr)" : "repeat(2, 1fr)",
        gap: desktop ? 12 : 8,
      }}
    >
      {stats.map((s) => (
        <View style={{ borderRadius: 20, backgroundColor: "#F4F4F1", paddingHorizontal: 16, paddingVertical: 14 }}>
          <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
            {s.label}
          </Text>
          <Text
            style={{
              marginTop: 2,
              fontSize: 28,
              fontWeight: "600",
              lineHeight: 34,
              letterSpacing: -0.84,
              color: s.color ?? "#141414",
              fontVariant: ["tabular-nums"],
            }}
          >
            {s.value}
          </Text>
        </View>
      ))}
    </View>
  )
}

function TaskListWidget({
  kind,
  tasks,
  onOpen,
  wide,
}: {
  kind: "needs" | "working"
  tasks: Task[]
  onOpen: (id: string) => void
  wide: boolean
}) {
  const needs = kind === "needs"
  return (
    <Tile
      title={needs ? "等你处理" : "干活中"}
      icon={
        needs ? (
          <View
            style={{
              width: 10,
              height: 10,
              borderRadius: 999,
              backgroundColor: "#D9640F",
              animationName: "pulse",
              animationDuration: "1.6s",
              animationIterationCount: "infinite",
            }}
          />
        ) : (
          <Spinner size={16} color="#2F6BEA" />
        )
      }
      aside={<Count n={tasks.length} tone={needs && tasks.length ? "amber" : "gray"} />}
      style={needs ? { backgroundColor: "#FBEFE4" } : undefined}
    >
      {tasks.length ? (
        <View
          style={{
            display: "grid",
            gridTemplateColumns: wide ? "repeat(2, 1fr)" : "1fr",
            gap: 6,
          }}
        >
          {tasks.map((t, i) => (
            <TaskRow t={t} onOpen={onOpen} />
          ))}
        </View>
      ) : needs ? (
        <View
          style={{
            flex: 1,
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            borderRadius: 18,
            backgroundColor: "rgba(255,255,255,0.7)",
            paddingHorizontal: 16,
            paddingVertical: 32,
          }}
        >
          <View
            style={{
              width: 36,
              height: 36,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 999,
              backgroundColor: "#22A355",
            }}
          >
            <Icon name="check" size={18} strokeWidth={2.6} color="#fff" />
          </View>
          <Text style={{ fontSize: 14, lineHeight: 17.5, textAlign: "center", color: "rgba(0,0,0,0.5)" }}>
            一切妥当。bot 需要你确认时会在这里找你。
          </Text>
        </View>
      ) : (
        <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.45)" }}>
          现在没有 bot 在干活。
        </Text>
      )}
    </Tile>
  )
}

function DoneWidget({
  tasks,
  onOpen,
  desktop,
  wide,
}: {
  tasks: Task[]
  onOpen: (id: string) => void
  desktop: boolean
  wide: boolean
}) {
  const cols = wide ? 3 : desktop ? 2 : 1
  return (
    <Tile
      title="今日完成"
      icon={<Icon name="check" size={18} color="rgba(0,0,0,0.45)" />}
      aside={<Count n={tasks.length} />}
    >
      {tasks.length ? (
        <View style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 6 }}>
          {tasks.map((t, i) => (
            <View>
              <View
                onPress={() => onOpen(t.bot.id)}
                role="button"
                style={{
                  width: "100%",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  borderRadius: 14,
                  backgroundColor: "#fff",
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  boxShadow: "0 0 0 1px rgba(0,0,0,.04)",
                }}
              >
                <View
                  style={{
                    width: 20,
                    height: 20,
                    flexShrink: 0,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 999,
                    backgroundColor: "#22A355",
                  }}
                >
                  <Icon name="check" size={11} strokeWidth={3} color="#fff" />
                </View>
                <View style={{ minWidth: 0, flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: "500", letterSpacing: -0.2 }}>
                    {t.title}
                  </Text>
                  <Text numberOfLines={1} style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
                    {t.bot.name} · {t.detail}
                  </Text>
                </View>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.45)" }}>
          做完的活会汇总在这里。
        </Text>
      )}
    </Tile>
  )
}

/* ----------------------------------------------------------------- page */

const greet = (h: number) =>
  h < 5 ? "夜深了" : h < 12 ? "早上好" : h < 18 ? "下午好" : "晚上好"

export default function Home(props: {
  bots: Bot[]
  typing: Record<string, boolean>
  connections: Record<AppId, boolean>
  onConnect: (app: AppId) => void
  onOpen: (botId: string) => void
  onNew: () => void
  visible: boolean
}) {
  // 布局先以默认值渲染，存量（`nsh` 0.3 `Storage`，异步）读到即替换。
  const layout = signal<Slot[]>(DEFAULT_LAYOUT)
  getItem(LAYOUT_KEY)
    .then((raw) => {
      if (raw !== null) layout.set(parseLayout(raw))
    })
    .catch(() => {})
  const editing = signal(false)
  const desktop = useIsDesktop()
  const wide = platform.idiom === "desktop" && windowSize().width >= 1280

  effect(() => {
    const snapshot = JSON.stringify(layout())
    void setItem(LAYOUT_KEY, snapshot).catch(() => {
      /* storage unavailable: layout lasts for this session */
    })
  })

  const now = new Date()
  // NSH：props 不能解构（解构即快照），派生值都写成 accessor（COMPAT C-28）。
  const tasks = () => deriveTasks(props.bots, props.typing)
  const needs = () => tasks().filter((t) => t.kind === "needs")
  const working = () => tasks().filter((t) => t.kind === "working")
  const done = () => tasks().filter((t) => t.kind === "done").reverse()
  const date = now.toLocaleDateString("zh-CN", {
    weekday: "long",
    month: "long",
    day: "numeric",
  })

  const stats = () => [
    {
      label: "等你处理",
      value: needs().length as string | number,
      color: needs().length ? "#D9640F" : undefined,
    },
    { label: "进行中", value: working().length as string | number, color: undefined },
    { label: "今日完成", value: done().length as string | number, color: undefined },
  ]

  const render = (id: WidgetId): JSX.Element => {
    switch (id) {
      case "stats":
        return <StatsWidget stats={stats()} desktop={desktop} />
      case "needs":
        return <TaskListWidget kind="needs" tasks={needs()} onOpen={props.onOpen} wide={wide} />
      case "working":
        return <TaskListWidget kind="working" tasks={working()} onOpen={props.onOpen} wide={wide} />
      case "calendar":
        return <CalendarTile />
      case "mail":
        return <MailTile />
      case "health":
        return <HealthTile on={() => props.connections.health} onConnect={props.onConnect} />
      case "music":
        return <MusicTile on={() => props.connections.music} onConnect={props.onConnect} />
      case "done":
        return <DoneWidget tasks={done()} onOpen={props.onOpen} desktop={desktop} wide={wide} />
    }
  }

  const move = (from: number, to: number) =>
    layout.update((l) => {
      if (to < 0 || to >= l.length || from === to) return l
      const next = [...l]
      next.splice(to, 0, ...next.splice(from, 1))
      return next
    })
  // accessor：布局变化（增删组件）后可加清单要实时跟随（C-28）。
  const hidden = () =>
    (Object.keys(WIDGETS) as WidgetId[]).filter(
      (id) => !layout().some((s) => s.id === id),
    )

  if (!props.visible) return null

  return (
    <Scroll style={{ minWidth: 0, flex: 1, backgroundColor: "#fff" }}>
      <View
        style={{
          alignSelf: "center",
          width: "100%",
          maxWidth: 1180,
          paddingHorizontal: desktop ? 28 : 16,
          paddingBottom: desktop ? 32 : 96,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 16,
            paddingTop: desktop ? 28 : 18,
          }}
        >
          <View style={{ minWidth: 0, paddingHorizontal: 4 }}>
            <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
              {date}
            </Text>
            <Text
              style={{
                marginTop: 2,
                fontSize: desktop ? 34 : 30,
                fontWeight: "600",
                lineHeight: desktop ? 41 : 37,
                letterSpacing: -0.68,
              }}
            >
              {editing()
                ? "自定义主页"
                : `${greet(now.getHours())}，${USER.name}`}
            </Text>
          </View>
          <View style={{ marginBottom: 4, flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
            {editing() ? (
              <StyledButton
                label="完成"
                icon="check"
                size="lg"
                onPress={() => editing.set(false)}
              />
            ) : (
              <>
                <StyledButton
                  label="自定义"
                  icon="sliders-horizontal"
                  variant={1}
                  size="lg"
                  onPress={() => editing.set(true)}
                />
                <StyledButton
                  label="新建 Bot"
                  icon="plus"
                  variant={1}
                  size="lg"
                  onPress={props.onNew}
                />
              </>
            )}
          </View>
        </View>

        {layout().length ? (
          <View
            style={{
              marginTop: 20,
              display: "grid",
              gridTemplateColumns: wide
                ? "repeat(3, 1fr)"
                : desktop
                  ? "repeat(2, 1fr)"
                  : "1fr",
              gridAutoFlow: desktop ? "dense" : "row",
              gap: 12,
            }}
          >
            <Each of={layout()} key={(s) => s.id}>
              {(slot, i) => (
                <Frame
                  slot={slot}
                  editing={() => editing()}
                  index={i}
                  count={() => layout().length}
                  desktop={desktop}
                  onRemove={() =>
                    layout.update((l) => l.filter((x) => x.id !== slot().id))
                  }
                  onResize={(size) =>
                    layout.update((l) =>
                      l.map((x) => (x.id === slot().id ? { ...x, size } : x)),
                    )
                  }
                  onMove={(d) => move(i(), i() + d)}
                >
                  {render(slot().id)}
                </Frame>
              )}
            </Each>
          </View>
        ) : (
          <View
            style={{
              marginTop: 20,
              flexDirection: "column",
              alignItems: "center",
              gap: 12,
              borderRadius: 24,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: "rgba(0,0,0,0.15)",
              paddingHorizontal: 24,
              paddingVertical: 48,
            }}
          >
            <Text style={{ fontSize: 15, textAlign: "center", color: "rgba(0,0,0,0.5)" }}>
              主页还是空的，加几个组件开始吧。
            </Text>
            {!editing() && (
              <GlassButton
                label="添加组件"
                text="添加组件"
                onClick={() => editing.set(true)}
              >
                <Icon name="plus" size={18} color="#141414" />
              </GlassButton>
            )}
          </View>
        )}

        {editing() && (
          <View style={{ marginTop: 28 }}>
            <View style={{ marginBottom: 10, flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12, paddingHorizontal: 4 }}>
              <Text style={{ fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
                添加组件{" "}
                <Text style={{ color: "rgba(0,0,0,0.3)", fontVariant: ["tabular-nums"] }}>
                  {hidden().length}
                </Text>
              </Text>
              <View
                onPress={() => layout.set(DEFAULT_LAYOUT)}
                role="button"
              >
                <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.5)" }}>
                  恢复默认
                </Text>
              </View>
            </View>
            {hidden().length ? (
              <View
                style={{
                  display: "grid",
                  gridTemplateColumns: wide
                    ? "repeat(3, 1fr)"
                    : desktop
                      ? "repeat(2, 1fr)"
                      : "1fr",
                  gap: 8,
                }}
              >
                {hidden().map((id) => (
                  <View
                    onPress={() =>
                      layout.update((l) => [
                        ...l,
                        {
                          id,
                          size:
                            DEFAULT_LAYOUT.find((d) => d.id === id)?.size ?? "s",
                        },
                      ])
                    }
                    role="button"
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                      borderRadius: 20,
                      backgroundColor: "#F4F4F1",
                      padding: 14,
                    }}
                  >
                    <View
                      style={{
                        width: 40,
                        height: 40,
                        flexShrink: 0,
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: 12,
                        backgroundColor: "#fff",
                        boxShadow: "0 0 0 1px rgba(0,0,0,.05)",
                      }}
                    >
                      {WIDGETS[id].icon}
                    </View>
                    <View style={{ minWidth: 0, flex: 1 }}>
                      <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: "500", letterSpacing: -0.2 }}>
                        {WIDGETS[id].name}
                      </Text>
                      <Text numberOfLines={1} style={{ fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
                        {WIDGETS[id].desc}
                      </Text>
                    </View>
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        flexShrink: 0,
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: 999,
                        ...glass,
                      }}
                    >
                      <Icon name="plus" size={16} strokeWidth={2.2} color="rgba(0,0,0,0.7)" />
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <View
                style={{
                  borderRadius: 20,
                  backgroundColor: "#F4F4F1",
                  paddingHorizontal: 16,
                  paddingVertical: 20,
                }}
              >
                <Text style={{ fontSize: 14, textAlign: "center", color: "rgba(0,0,0,0.45)" }}>
                  所有组件都已在主页上。移除一个才能换别的。
                </Text>
              </View>
            )}
            <Text style={{ marginTop: 12, paddingHorizontal: 4, fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>
              用箭头调整顺序。尺寸只在大屏上生效。
            </Text>
          </View>
        )}
      </View>
    </Scroll>
  )
}

export { cn }
