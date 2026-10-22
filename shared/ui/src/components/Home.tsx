// Home —— 与 apps/design/src/components/Home.tsx 一一对应。
//
// 差异（记入 COMPAT.md）：
// - 网格：设计稿 `md:grid-cols-2 xl:grid-cols-3` + `md:grid-flow-dense` →
//   NSH grid（768pt 两列、1280pt 三列 + dense）。
// - 容器查询（`@xl/@2xl/@3xl/@4xl:grid-cols-*`）→ 按窗口宽度断点近似。
// - HTML5 拖拽排序（draggable/onDragEnter）：NSH 无对应 API，**只用箭头排序**；
//   `anim-jiggle`（编辑态抖动）未复刻，编辑态静态 + 遮罩。
// - 布局持久化 localStorage → `src/store.ts`（本次运行内保留，同 C-6）。
// - `anim-msg` / `anim-pop` / `anim-ring` 入场与脉冲：内置动画近似或省略。
// - 安全区 env() 用固定 padding 近似，真实安全区归宿主壳。

import { Scroll, Text, View, effect, signal, type JSX } from "nsh"
import { Canvas } from "nsh/canvas"
import { Platform, windowSize } from "nsh/device"
import { Image } from "nsh/image"
import type { AppId, Bot } from "../data"
import { MUSIC_ART, USER } from "../data"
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
      accessibilityRole="button"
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
          <Text style={{ fontSize: 13, fontWeight: "500", color: "#fff" }}>Review</Text>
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
        accessibilityRole="button"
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
          Connect
        </Text>
      </View>
    </View>
  )
}

/* ---------------------------------------------------------------- tiles */

const MAIL = [
  {
    from: "Vicky Chen",
    org: "Globex",
    subject: "Re: QBR next Thursday",
    time: "7:12 AM",
    by: "Account Manager",
  },
  {
    from: "Ramp",
    org: "",
    subject: "3 receipts matched to Boston trip",
    time: "6:40 AM",
    by: "Expense Manager",
  },
  {
    from: "Kinmora Ryokan",
    org: "",
    subject: "Your reservation is confirmed",
    time: "Yesterday",
    by: "Trip Planner",
  },
]

function MailTile({ wide }: { wide: boolean }) {
  return (
    <Tile title="Mail" app="gmail" aside={
      <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>41 triaged</Text>
    }>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
        <Text
          style={{
            fontSize: 34,
            fontWeight: "600",
            lineHeight: 34,
            letterSpacing: -1.02,
            fontVariant: ["tabular-nums"],
          }}
        >
          3
        </Text>
        <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.5)" }}>worth your time</Text>
      </View>
      <View
        style={{
          marginTop: 12,
          display: "grid",
          gridTemplateColumns: wide ? "repeat(3, 1fr)" : "1fr",
          gap: 6,
        }}
      >
        {MAIL.map((m) => (
          <View
            style={{
              borderRadius: 14,
              backgroundColor: "#fff",
              paddingHorizontal: 12,
              paddingVertical: 10,
              boxShadow: "0 0 0 1px rgba(0,0,0,.04)",
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text numberOfLines={1} style={{ minWidth: 0, flex: 1, fontSize: 13, fontWeight: "600" }}>
                {m.from}
              </Text>
              <Text style={{ flexShrink: 0, fontSize: 13, color: "rgba(0,0,0,0.35)" }}>
                {m.time}
              </Text>
            </View>
            <Text numberOfLines={1} style={{ fontSize: 13.5, color: "rgba(0,0,0,0.6)" }}>
              {m.subject}
            </Text>
          </View>
        ))}
      </View>
      <View style={{ marginTop: 10, flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Icon name="mail" size={13} color="rgba(0,0,0,0.4)" />
        <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>
          Inbox Manager drafted 6 replies
        </Text>
      </View>
    </Tile>
  )
}

const EVENTS = [
  {
    time: "10:00",
    end: "10:30",
    title: "Design sync",
    where: "Zoom",
    color: "#2F6BEA",
    now: true,
  },
  {
    time: "12:30",
    end: "13:30",
    title: "Lunch with Priya",
    where: "Tartine",
    color: "#22A355",
  },
  {
    time: "15:00",
    end: "15:45",
    title: "Globex QBR prep",
    where: "Notes ready",
    color: "#8B5CF6",
  },
  {
    time: "18:10",
    end: "",
    title: "Flight JL 7 to Osaka",
    where: "SFO Terminal I",
    color: "#F7953B",
  },
]

function CalendarTile({ desktop }: { desktop: boolean }) {
  return (
    <Tile title="Today" app="calendar" aside={
      <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>4 events</Text>
    }>
      <View
        style={{
          display: "grid",
          gridTemplateColumns: desktop ? "repeat(2, 1fr)" : "1fr",
          gap: 6,
        }}
      >
        {EVENTS.map((e) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              borderRadius: 14,
              paddingHorizontal: 12,
              paddingVertical: 10,
              ...(e.now
                ? {
                    backgroundColor: "#fff",
                    boxShadow:
                      "0 0 0 1px rgba(0,0,0,.05), 0 6px 16px -12px rgba(0,0,0,.3)",
                  }
                : {}),
            }}
          >
            <Text
              style={{
                width: 44,
                flexShrink: 0,
                fontSize: 13,
                fontWeight: "600",
                color: "rgba(0,0,0,0.7)",
                fontVariant: ["tabular-nums"],
              }}
            >
              {e.time}
            </Text>
            <View style={{ height: 32, width: 3, flexShrink: 0, borderRadius: 999, backgroundColor: e.color }} />
            <View style={{ minWidth: 0, flex: 1 }}>
              <Text numberOfLines={1} style={{ fontSize: 14.5, fontWeight: "500", letterSpacing: -0.2 }}>
                {e.title}
              </Text>
              <Text numberOfLines={1} style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
                {e.end ? `${e.time}–${e.end} · ` : ""}
                {e.where}
              </Text>
            </View>
            {e.now && (
              <View
                style={{
                  flexShrink: 0,
                  borderRadius: 999,
                  backgroundColor: "#E6EEFD",
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                }}
              >
                <Text style={{ fontSize: 11.5, fontWeight: "600", color: "#2457C5" }}>
                  In 20 min
                </Text>
              </View>
            )}
          </View>
        ))}
      </View>
    </Tile>
  )
}

const RINGS = [
  {
    label: "Move",
    value: "412",
    goal: "/600 cal",
    pct: 0.69,
    color: "#FA114F",
    track: "rgba(250,17,79,.16)",
  },
  {
    label: "Exercise",
    value: "24",
    goal: "/30 min",
    pct: 0.8,
    color: "#92E82A",
    track: "rgba(146,232,42,.2)",
  },
  {
    label: "Stand",
    value: "7",
    goal: "/12 hr",
    pct: 0.58,
    color: "#1EEAEF",
    track: "rgba(30,234,239,.2)",
  },
]

function Rings({ size = 112 }: { size?: number }) {
  const stroke = 11
  const k = size / 112
  return (
    <Canvas
      style={{ width: size, height: size, flexShrink: 0 }}
      draw={(ctx) => {
        ctx.save()
        ctx.scale(k, k)
        ctx.lineCap = "round"
        for (let i = 0; i < RINGS.length; i++) {
          const r = RINGS[i]
          const rad = 50 - i * (stroke + 2)
          const c = 2 * Math.PI * rad
          ctx.lineWidth = stroke
          ctx.beginPath()
          ctx.arc(56, 56, rad, 0, Math.PI * 2)
          ctx.strokeStyle = r.track
          ctx.stroke()
          ctx.beginPath()
          ctx.arc(56, 56, rad, -Math.PI / 2, -Math.PI / 2 + c * r.pct)
          ctx.strokeStyle = r.color
          ctx.stroke()
        }
        ctx.restore()
      }}
    />
  )
}

function HealthTile({
  on,
  onConnect,
}: {
  on: boolean
  onConnect: (a: AppId) => void
}) {
  return (
    <Tile title="Health" app="health" dark={on} style={on ? { backgroundColor: "#141414" } : undefined}>
      {on ? (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <Rings />
            <View style={{ minWidth: 0, gap: 6 }}>
              {RINGS.map((r) => (
                <View>
                  <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.5)" }}>{r.label}</Text>
                  <Text
                    style={{
                      fontSize: 17,
                      fontWeight: "600",
                      letterSpacing: -0.2,
                      color: r.color,
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {r.value}
                    <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(255,255,255,0.4)" }}>
                      {r.goal}
                    </Text>
                  </Text>
                </View>
              ))}
            </View>
          </View>
          <View style={{ marginTop: 16, display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 }}>
            <View style={{ borderRadius: 14, backgroundColor: "rgba(255,255,255,0.08)", paddingHorizontal: 12, paddingVertical: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Icon name="moon" size={12} color="rgba(255,255,255,0.5)" />
                <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.5)" }}>Sleep</Text>
              </View>
              <Text style={{ fontSize: 17, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
                7h 12m
              </Text>
            </View>
            <View style={{ borderRadius: 14, backgroundColor: "rgba(255,255,255,0.08)", paddingHorizontal: 12, paddingVertical: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Icon name="heart" size={12} color="rgba(255,255,255,0.5)" />
                <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.5)" }}>Resting</Text>
              </View>
              <Text style={{ fontSize: 17, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
                58{" "}
                <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(255,255,255,0.4)" }}>
                  bpm
                </Text>
              </Text>
            </View>
          </View>
        </>
      ) : (
        <Connect
          app="health"
          line="See rings, sleep, and recovery next to your day."
          onConnect={onConnect}
        />
      )}
    </Tile>
  )
}

const TRACK = {
  title: "Lumen Drift",
  artist: "Kaito Mori",
  album: "Night Ferry",
  length: 214,
}
const fmt = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`

function MusicTile({
  on,
  onConnect,
}: {
  on: boolean
  onConnect: (a: AppId) => void
}) {
  const playing = signal(false)
  const pos = signal(72)
  effect(() => {
    if (!playing()) return
    const t = setInterval(() => pos.update((p) => (p + 1) % TRACK.length), 1000)
    return () => clearInterval(t)
  })

  if (!on)
    return (
      <Tile title="Music" app="music">
        <Connect
          app="music"
          line="Keep focus playlists one tap away."
          onConnect={onConnect}
        />
      </Tile>
    )

  return (
    <View
      style={{
        position: "relative",
        minHeight: 260,
        minWidth: 0,
        flexDirection: "column",
        overflow: "hidden",
        borderRadius: 24,
        padding: 18,
        flex: 1,
      }}
    >
      <Image
        src={MUSIC_ART}
        resizeMode="cover"
        style={{
          position: "absolute",
          left: "-5%",
          top: "-5%",
          right: "-5%",
          bottom: "-5%",
          filter: "blur(40px)",
        }}
      />
      <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.45)" }} />
      <View style={{ height: 28, flexDirection: "row", alignItems: "center", gap: 8 }}>
        <AppTile app="music" size={22} />
        <Text style={{ flex: 1, fontSize: 14, fontWeight: "600", letterSpacing: -0.2, color: "rgba(255,255,255,0.85)" }}>
          Music
        </Text>
        <Text style={{ fontSize: 12.5, color: "rgba(255,255,255,0.55)" }}>Focus</Text>
      </View>
      <View style={{ marginTop: 12, flexDirection: "row", alignItems: "center", gap: 14 }}>
        <Image
          src={MUSIC_ART}
          resizeMode="cover"
          style={{
            width: 88,
            height: 88,
            flexShrink: 0,
            borderRadius: 14,
            boxShadow: "0 12px 28px -10px rgba(0,0,0,.6)",
          }}
        />
        <View style={{ minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontSize: 17, fontWeight: "600", letterSpacing: -0.2 }}>
            {TRACK.title}
          </Text>
          <Text numberOfLines={1} style={{ fontSize: 14, color: "rgba(255,255,255,0.65)" }}>
            {TRACK.artist}
          </Text>
          <Text numberOfLines={1} style={{ fontSize: 12.5, color: "rgba(255,255,255,0.45)" }}>
            {TRACK.album}
          </Text>
        </View>
      </View>
      <View style={{ marginTop: "auto", paddingTop: 16 }}>
        <View style={{ height: 4, overflow: "hidden", borderRadius: 999, backgroundColor: "rgba(255,255,255,0.2)" }}>
          <View
            style={{
              height: "100%",
              borderRadius: 999,
              backgroundColor: "#fff",
              width: `${(pos() / TRACK.length) * 100}%`,
              transitionProperty: "width",
              transitionDuration: "1000ms",
              transitionTimingFunction: "linear",
            }}
          />
        </View>
        <View style={{ marginTop: 4, flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 11.5, color: "rgba(255,255,255,0.55)", fontVariant: ["tabular-nums"] }}>
            {fmt(pos())}
          </Text>
          <Text style={{ fontSize: 11.5, color: "rgba(255,255,255,0.55)", fontVariant: ["tabular-nums"] }}>
            -{fmt(TRACK.length - pos())}
          </Text>
        </View>
        <View style={{ marginTop: 6, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 16 }}>
          <GlassButton
            label={playing() ? "Pause" : "Play"}
            dark
            size={48}
            onClick={() => playing.update((p) => !p)}
          >
            <Icon name={playing() ? "pause" : "play"} size={20} color="#fff" />
          </GlassButton>
          <GlassButton label="Next track" dark size={40} onClick={() => pos.set(0)}>
            <Icon name="next" size={18} color="#fff" />
          </GlassButton>
        </View>
      </View>
    </View>
  )
}

const WEEK = [
  { d: "M", h: 1.8 },
  { d: "T", h: 2.6 },
  { d: "W", h: 1.2 },
  { d: "T", h: 3.4 },
  { d: "F", h: 2.1 },
  { d: "S", h: 0.6 },
  { d: "S", h: 0, today: true },
]

function RecapTile({ today }: { today: number }) {
  const week = WEEK.map((w) => (w.today ? { ...w, h: today } : w))
  const max = Math.max(...week.map((w) => w.h), 1)
  const total = week.reduce((s, w) => s + w.h, 0)
  return (
    <Tile title="Weekly recap" icon={<Icon name="clock" size={18} color="rgba(0,0,0,0.45)" />}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
        <Text
          style={{
            fontSize: 34,
            fontWeight: "600",
            lineHeight: 34,
            letterSpacing: -1.02,
            fontVariant: ["tabular-nums"],
          }}
        >
          {total.toFixed(1)}h
        </Text>
        <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.5)" }}>saved this week</Text>
      </View>
      <View style={{ marginTop: 16, height: 92, flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
        {week.map((w, i) => (
          <View
            style={{
              height: "100%",
              flex: 1,
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: 6,
            }}
          >
            <View
              style={{
                width: "100%",
                borderRadius: 6,
                backgroundColor: w.today ? "#141414" : "rgba(0,0,0,0.12)",
                height: `${Math.max(6, (w.h / max) * 100)}%`,
                transitionProperty: "height",
                transitionDuration: "700ms",
              }}
            />
            <Text
              style={{
                fontSize: 11.5,
                fontWeight: w.today ? "600" : "400",
                color: w.today ? "#000" : "rgba(0,0,0,0.4)",
              }}
            >
              {w.d}
            </Text>
          </View>
        ))}
      </View>
      <Text style={{ marginTop: 12, fontSize: 13, lineHeight: 16.3, color: "rgba(0,0,0,0.5)" }}>
        Best day Thursday: Sales Outbound sent 12 follow-ups while you were in
        meetings.
      </Text>
    </Tile>
  )
}

/* -------------------------------------------------------------- widgets */

type Size = "s" | "m" | "l"
type WidgetId = "stats" | "needs" | "calendar" | "working" | "mail" | "health" | "music" | "recap" | "done"
interface Slot {
  id: WidgetId
  size: Size
}

const WIDGETS: Record<WidgetId, { name: string; desc: string; icon: JSX.Element }> = {
  stats: {
    name: "At a glance",
    desc: "Needs, progress, done, time saved",
    icon: <Icon name="clock" size={18} />,
  },
  needs: {
    name: "Needs you",
    desc: "Approvals and sign-ins waiting on you",
    icon: <Icon name="bell" size={18} />,
  },
  calendar: {
    name: "Calendar",
    desc: "Today's events",
    icon: <AppTile app="calendar" size={22} />,
  },
  working: {
    name: "At work",
    desc: "Bots running right now",
    icon: <Icon name="tasks" size={18} />,
  },
  mail: {
    name: "Mail",
    desc: "What's worth your time",
    icon: <AppTile app="gmail" size={22} />,
  },
  health: {
    name: "Health",
    desc: "Rings, sleep, heart rate",
    icon: <AppTile app="health" size={22} />,
  },
  music: {
    name: "Music",
    desc: "Now playing",
    icon: <AppTile app="music" size={22} />,
  },
  recap: {
    name: "Weekly recap",
    desc: "Hours saved this week",
    icon: <Icon name="calendar" size={18} />,
  },
  done: {
    name: "Done today",
    desc: "Finished work",
    icon: <Icon name="check" size={18} />,
  },
}

const DEFAULT_LAYOUT: Slot[] = [
  { id: "stats", size: "l" },
  { id: "needs", size: "m" },
  { id: "calendar", size: "s" },
  { id: "working", size: "s" },
  { id: "mail", size: "s" },
  { id: "health", size: "s" },
  { id: "music", size: "s" },
  { id: "recap", size: "s" },
  { id: "done", size: "s" },
]

const LAYOUT_KEY = "bots.home.widgets"
function readLayout(): Slot[] {
  try {
    const raw = JSON.parse(getItem(LAYOUT_KEY) ?? "null") as unknown
    if (!Array.isArray(raw)) return DEFAULT_LAYOUT
    const seen = new Set<string>()
    return raw.filter(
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

/** Edit chrome around a widget: remove, resize, reorder（设计稿另有拖拽，NSH 无拖拽 API）. */
function Frame({
  slot,
  editing,
  index,
  count,
  desktop,
  onRemove,
  onResize,
  onMove,
  children,
}: {
  slot: Slot
  editing: boolean
  index: number
  count: number
  desktop: boolean
  onRemove: () => void
  onResize: (s: Size) => void
  onMove: (delta: number) => void
  children: JSX.Element
}) {
  const name = WIDGETS[slot.id].name
  return (
    <View
      style={{
        position: "relative",
        minWidth: 0,
        gridColumn:
          slot.size === "l" && desktop
            ? "span 3"
            : slot.size !== "s" && desktop
              ? "span 2"
              : undefined,
      }}
    >
      {children}
      {editing && (
        <>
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
            <GlassButton label={`Remove ${name}`} onClick={onRemove} size={28}>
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
              onPress={index === 0 ? undefined : () => onMove(-1)}
              accessibilityRole="button"
              accessibilityLabel={`Move ${name} earlier`}
              style={{
                width: 32,
                height: 32,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 999,
                opacity: index === 0 ? 0.3 : 1,
              }}
            >
              <Icon name="chevronLeft" size={17} color="rgba(0,0,0,0.7)" />
            </View>
            {desktop && (
              <View
                accessibilityLabel={`${name} size`}
                style={{ flexDirection: "row", alignItems: "center", gap: 2 }}
              >
                {(["s", "m", "l"] as const).map((sz) => (
                  <View
                    onPress={() => onResize(sz)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: slot.size === sz }}
                    style={{
                      height: 32,
                      width: 32,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 999,
                      backgroundColor: slot.size === sz ? "#141414" : "transparent",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12.5,
                        fontWeight: "600",
                        textTransform: "uppercase",
                        color: slot.size === sz ? "#fff" : "rgba(0,0,0,0.55)",
                      }}
                    >
                      {sz}
                    </Text>
                  </View>
                ))}
              </View>
            )}
            <View
              onPress={index === count - 1 ? undefined : () => onMove(1)}
              accessibilityRole="button"
              accessibilityLabel={`Move ${name} later`}
              style={{
                width: 32,
                height: 32,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 999,
                opacity: index === count - 1 ? 0.3 : 1,
              }}
            >
              <Icon name="chevronRight" size={17} color="rgba(0,0,0,0.7)" />
            </View>
          </View>
        </>
      )}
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
        gridTemplateColumns: desktop ? "repeat(4, 1fr)" : "repeat(2, 1fr)",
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
      title={needs ? "Needs you" : "At work"}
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
            You're all caught up. Bots will ask here when they need an OK.
          </Text>
        </View>
      ) : (
        <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.45)" }}>
          No Bots running right now.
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
      title="Done today"
      icon={<Icon name="check" size={18} color="rgba(0,0,0,0.45)" />}
      aside={<Count n={tasks.length} />}
    >
      {tasks.length ? (
        <View style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 6 }}>
          {tasks.map((t, i) => (
            <View>
              <View
                onPress={() => onOpen(t.bot.id)}
                accessibilityRole="button"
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
          Finished work will collect here.
        </Text>
      )}
    </Tile>
  )
}

/* ----------------------------------------------------------------- page */

const greet = (h: number) =>
  h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"

export default function Home({
  bots,
  typing,
  connections,
  onConnect,
  onOpen,
  onNew,
  visible,
}: {
  bots: Bot[]
  typing: Record<string, boolean>
  connections: Record<AppId, boolean>
  onConnect: (app: AppId) => void
  onOpen: (botId: string) => void
  onNew: () => void
  visible: boolean
}) {
  const layout = signal<Slot[]>(readLayout())
  const editing = signal(false)
  const desktop = useIsDesktop()
  const wide = Platform.isDesktop && windowSize().width >= 1280

  effect(() => {
    try {
      setItem(LAYOUT_KEY, JSON.stringify(layout()))
    } catch {
      /* storage unavailable: layout lasts for this session */
    }
  })

  const now = new Date()
  const tasks = deriveTasks(bots, typing)
  const needs = tasks.filter((t) => t.kind === "needs")
  const working = tasks.filter((t) => t.kind === "working")
  const done = tasks.filter((t) => t.kind === "done").reverse()
  const savedToday = 0.8 + done.length * 0.35
  const date = now.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  })

  const stats = [
    {
      label: "Needs you",
      value: needs.length as string | number,
      color: needs.length ? "#D9640F" : undefined,
    },
    { label: "In progress", value: working.length as string | number, color: undefined },
    { label: "Done today", value: done.length as string | number, color: undefined },
    { label: "Time saved", value: `${savedToday.toFixed(1)}h`, color: undefined },
  ]

  const render = (id: WidgetId): JSX.Element => {
    switch (id) {
      case "stats":
        return <StatsWidget stats={stats} desktop={desktop} />
      case "needs":
        return <TaskListWidget kind="needs" tasks={needs} onOpen={onOpen} wide={wide} />
      case "working":
        return <TaskListWidget kind="working" tasks={working} onOpen={onOpen} wide={wide} />
      case "calendar":
        return <CalendarTile desktop={desktop} />
      case "mail":
        return <MailTile wide={wide} />
      case "health":
        return <HealthTile on={connections.health} onConnect={onConnect} />
      case "music":
        return <MusicTile on={connections.music} onConnect={onConnect} />
      case "recap":
        return <RecapTile today={savedToday} />
      case "done":
        return <DoneWidget tasks={done} onOpen={onOpen} desktop={desktop} wide={wide} />
    }
  }

  const move = (from: number, to: number) =>
    layout.update((l) => {
      if (to < 0 || to >= l.length || from === to) return l
      const next = [...l]
      next.splice(to, 0, ...next.splice(from, 1))
      return next
    })
  const hidden = (Object.keys(WIDGETS) as WidgetId[]).filter(
    (id) => !layout().some((s) => s.id === id),
  )

  if (!visible) return null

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
                ? "Customize Home"
                : `${greet(now.getHours())}, ${USER.name.split(" ")[0]}`}
            </Text>
          </View>
          <View style={{ marginBottom: 4, flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
            {editing() ? (
              <GlassButton
                label="Done customizing"
                text="Done"
                dark
                onClick={() => editing.set(false)}
              >
                <Icon name="check" size={18} strokeWidth={2.4} color="#fff" />
              </GlassButton>
            ) : (
              <>
                <GlassButton
                  label="Customize widgets"
                  text="Customize"
                  onClick={() => editing.set(true)}
                >
                  <Icon name="sliders" size={18} color="#141414" />
                </GlassButton>
                <GlassButton label="New Bot" text="New Bot" onClick={onNew}>
                  <Icon name="plus" size={18} color="#141414" />
                </GlassButton>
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
                  slot={slot()}
                  editing={editing()}
                  index={i()}
                  count={layout().length}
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
              Your Home is empty. Add a few widgets to get started.
            </Text>
            {!editing() && (
              <GlassButton
                label="Add widgets"
                text="Add widgets"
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
                Add widgets{" "}
                <Text style={{ color: "rgba(0,0,0,0.3)", fontVariant: ["tabular-nums"] }}>
                  {hidden.length}
                </Text>
              </Text>
              <View
                onPress={() => layout.set(DEFAULT_LAYOUT)}
                accessibilityRole="button"
              >
                <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.5)" }}>
                  Reset to default
                </Text>
              </View>
            </View>
            {hidden.length ? (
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
                {hidden.map((id) => (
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
                    accessibilityRole="button"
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
                  Every widget is on your Home. Remove one to swap it out.
                </Text>
              </View>
            )}
            <Text style={{ marginTop: 12, paddingHorizontal: 4, fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>
              Use the arrows to reorder. Sizes apply on larger screens.
            </Text>
          </View>
        )}
      </View>
    </Scroll>
  )
}

export { cn }
