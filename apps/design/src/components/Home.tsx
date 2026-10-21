import { useEffect, useState, type ReactNode } from "react"
import type { AppId, Bot } from "../data"
import { MUSIC_ART, USER } from "../data"
import { cn } from "../lib"
import Avatar, { AppTile } from "./Avatar"
import {
  Bell,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Heart,
  Mail,
  Minus,
  Moon,
  Next,
  Pause,
  Play,
  Plus,
  Sliders,
  Spinner,
  Tasks as TasksIcon,
} from "./Icons"
import { deriveTasks, type Task } from "./Tasks"
import { GlassButton } from "./ui"

/* -------------------------------------------------------------- helpers */

function Tile({
  title,
  app,
  icon,
  aside,
  bg = "bg-[#F4F4F1]",
  className,
  children,
}: {
  title: string
  bg?: string
  app?: AppId
  icon?: ReactNode
  aside?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section
      className={cn(
        "anim-msg flex min-w-0 flex-col rounded-[24px] p-4 md:p-[18px]",
        bg,
        className,
      )}
    >
      <header className="mb-3 flex h-7 items-center gap-2">
        {app ? <AppTile app={app} size={22} /> : icon}
        <h2 className="min-w-0 flex-1 truncate text-[14px] font-semibold tracking-tight text-black/70">
          {title}
        </h2>
        {aside}
      </header>
      {children}
    </section>
  )
}

function Count({ n, tone = "gray" }: { n: number; tone?: "gray" | "amber" }) {
  return (
    <span
      className={cn(
        "flex h-6 min-w-6 items-center justify-center rounded-full px-2 text-[12.5px] font-semibold tabular-nums",
        tone === "amber"
          ? "bg-[#FBEBDD] text-[#B4520F]"
          : "bg-black/[0.06] text-black/50",
      )}
    >
      {n}
    </span>
  )
}

function TaskRow({ t, onOpen }: { t: Task; onOpen: (id: string) => void }) {
  return (
    <button
      onClick={() => onOpen(t.bot.id)}
      className="group flex w-full items-center gap-3 rounded-[18px] bg-white p-3 text-left shadow-[0_0_0_1px_rgba(0,0,0,.04)] transition hover:shadow-[0_0_0_1px_rgba(0,0,0,.1),0_6px_16px_-10px_rgba(0,0,0,.25)] active:scale-[0.99]"
    >
      <Avatar look={t.bot} members={t.bot.members} size={38} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] font-medium text-black/45">
          {t.bot.name}
        </span>
        <span className="block truncate text-[15px] font-medium tracking-[-0.01em]">
          {t.title}
        </span>
        {t.kind === "working" ? (
          <span className="mt-1.5 flex items-center gap-2">
            <span className="block h-1 flex-1 overflow-hidden rounded-full bg-black/[0.07]">
              <span
                className="block h-full rounded-full bg-[#141414] transition-[width] duration-700"
                style={{ width: `${Math.max(6, (t.progress ?? 0.1) * 100)}%` }}
              />
            </span>
            <span className="max-w-[55%] truncate text-[12px] text-black/45">
              {t.detail}
            </span>
          </span>
        ) : (
          <span className="mt-0.5 block truncate text-[13px] text-black/50">
            {t.detail}
          </span>
        )}
      </span>
      {t.kind === "needs" ? (
        <span className="shrink-0 rounded-full bg-[#141414] px-3.5 py-2 text-[13px] font-medium text-white transition group-hover:bg-black">
          Review
        </span>
      ) : t.kind === "working" ? (
        <Spinner size={17} className="shrink-0 text-[#2F6BEA]" />
      ) : (
        <ChevronRight size={16} className="shrink-0 text-black/25" />
      )}
    </button>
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
    <div className="flex flex-1 flex-col items-start justify-end gap-3">
      <p className="text-[14px] leading-snug text-black/50">{line}</p>
      <button
        onClick={() => onConnect(app)}
        className="glass inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-medium"
      >
        <Plus size={15} />
        Connect
      </button>
    </div>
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

function MailTile() {
  return (
    <Tile
      title="Mail"
      app="gmail"
      aside={<span className="text-[12.5px] text-black/40">41 triaged</span>}
    >
      <div className="flex items-baseline gap-2">
        <span className="text-[34px] font-semibold leading-none tracking-[-0.03em] tabular-nums">
          3
        </span>
        <span className="text-[14px] text-black/50">worth your time</span>
      </div>
      <ul className="mt-3 grid grid-cols-1 gap-1.5 @2xl:grid-cols-3">
        {MAIL.map((m) => (
          <li
            key={m.subject}
            className="rounded-[14px] bg-white px-3 py-2.5 shadow-[0_0_0_1px_rgba(0,0,0,.04)]"
          >
            <div className="flex items-center gap-2 text-[13px]">
              <span className="min-w-0 flex-1 truncate font-semibold">
                {m.from}
              </span>
              <span className="shrink-0 text-black/35">{m.time}</span>
            </div>
            <div className="truncate text-[13.5px] text-black/60">
              {m.subject}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-2.5 flex items-center gap-1.5 text-[12.5px] text-black/40">
        <Mail size={13} />
        Inbox Manager drafted 6 replies
      </p>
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

function CalendarTile() {
  return (
    <Tile
      title="Today"
      app="calendar"
      aside={<span className="text-[12.5px] text-black/40">4 events</span>}
    >
      <ol className="relative grid grid-cols-1 gap-1.5 @2xl:grid-cols-2">
        {EVENTS.map((e) => (
          <li
            key={e.title}
            className={cn(
              "flex items-center gap-3 rounded-[14px] px-3 py-2.5",
              e.now
                ? "bg-white shadow-[0_0_0_1px_rgba(0,0,0,.05),0_6px_16px_-12px_rgba(0,0,0,.3)]"
                : "",
            )}
          >
            <span className="w-11 shrink-0 text-[13px] font-semibold tabular-nums text-black/70">
              {e.time}
            </span>
            <span
              className="h-8 w-[3px] shrink-0 rounded-full"
              style={{ background: e.color }}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14.5px] font-medium tracking-tight">
                {e.title}
              </span>
              <span className="block truncate text-[12.5px] text-black/45">
                {e.end ? `${e.time}–${e.end} · ` : ""}
                {e.where}
              </span>
            </span>
            {e.now && (
              <span className="shrink-0 rounded-full bg-[#E6EEFD] px-2 py-0.5 text-[11.5px] font-semibold text-[#2457C5]">
                In 20 min
              </span>
            )}
          </li>
        ))}
      </ol>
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
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 112 112"
      className="shrink-0 -rotate-90"
      aria-hidden
    >
      {RINGS.map((r, i) => {
        const rad = 50 - i * (stroke + 2)
        const c = 2 * Math.PI * rad
        return (
          <g key={r.label}>
            <circle
              cx="56"
              cy="56"
              r={rad}
              fill="none"
              stroke={r.track}
              strokeWidth={stroke}
            />
            <circle
              cx="56"
              cy="56"
              r={rad}
              fill="none"
              stroke={r.color}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={`${c * r.pct} ${c}`}
              className="transition-[stroke-dasharray] duration-1000"
            />
          </g>
        )
      })}
    </svg>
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
    <Tile
      title="Health"
      app="health"
      bg={on ? "bg-[#141414] text-white [&_h2]:text-white/80" : undefined}
    >
      {on ? (
        <>
          <div className="flex items-center gap-4">
            <Rings />
            <dl className="flex min-w-0 flex-col gap-1.5">
              {RINGS.map((r) => (
                <div key={r.label} className="leading-tight">
                  <dt className="text-[12px] text-white/50">{r.label}</dt>
                  <dd
                    className="text-[17px] font-semibold tabular-nums tracking-tight"
                    style={{ color: r.color }}
                  >
                    {r.value}
                    <span className="text-[12.5px] font-medium text-white/40">
                      {r.goal}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-[14px] bg-white/[0.08] px-3 py-2.5">
              <div className="flex items-center gap-1 text-[12px] text-white/50">
                <Moon size={12} /> Sleep
              </div>
              <div className="text-[17px] font-semibold tabular-nums">
                7h 12m
              </div>
            </div>
            <div className="rounded-[14px] bg-white/[0.08] px-3 py-2.5">
              <div className="flex items-center gap-1 text-[12px] text-white/50">
                <Heart size={12} /> Resting
              </div>
              <div className="text-[17px] font-semibold tabular-nums">
                58{" "}
                <span className="text-[12.5px] font-medium text-white/40">
                  bpm
                </span>
              </div>
            </div>
          </div>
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
  const [playing, setPlaying] = useState(false)
  const [pos, setPos] = useState(72)
  useEffect(() => {
    if (!playing) return
    const t = setInterval(() => setPos((p) => (p + 1) % TRACK.length), 1000)
    return () => clearInterval(t)
  }, [playing])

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
    <section className="anim-msg relative isolate flex min-h-[260px] min-w-0 flex-col overflow-hidden rounded-[24px] p-4 text-white md:p-[18px]">
      <img
        src={MUSIC_ART}
        alt=""
        className="absolute inset-0 -z-10 size-full scale-110 object-cover blur-2xl"
      />
      <div className="absolute inset-0 -z-10 bg-black/45" />
      <header className="flex h-7 items-center gap-2">
        <AppTile app="music" size={22} />
        <h2 className="flex-1 text-[14px] font-semibold tracking-tight text-white/85">
          Music
        </h2>
        <span className="text-[12.5px] text-white/55">Focus</span>
      </header>
      <div className="mt-3 flex items-center gap-3.5">
        <img
          src={MUSIC_ART}
          alt={`${TRACK.album} album art`}
          className="size-[88px] shrink-0 rounded-[14px] object-cover shadow-[0_12px_28px_-10px_rgba(0,0,0,.6)]"
        />
        <div className="min-w-0">
          <div className="truncate text-[17px] font-semibold tracking-tight">
            {TRACK.title}
          </div>
          <div className="truncate text-[14px] text-white/65">
            {TRACK.artist}
          </div>
          <div className="truncate text-[12.5px] text-white/45">
            {TRACK.album}
          </div>
        </div>
      </div>
      <div className="mt-auto pt-4">
        <div className="h-1 overflow-hidden rounded-full bg-white/20">
          <div
            className="h-full rounded-full bg-white transition-[width] duration-1000 ease-linear"
            style={{ width: `${(pos / TRACK.length) * 100}%` }}
          />
        </div>
        <div className="mt-1 flex justify-between text-[11.5px] tabular-nums text-white/55">
          <span>{fmt(pos)}</span>
          <span>-{fmt(TRACK.length - pos)}</span>
        </div>
        <div className="mt-1.5 flex items-center justify-center gap-4">
          <GlassButton
            label={playing ? "Pause" : "Play"}
            dark
            size={48}
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? (
              <Pause size={20} />
            ) : (
              <Play size={20} className="translate-x-px" />
            )}
          </GlassButton>
          <GlassButton
            label="Next track"
            dark
            size={40}
            onClick={() => setPos(0)}
          >
            <Next size={18} />
          </GlassButton>
        </div>
      </div>
    </section>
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
    <Tile
      title="Weekly recap"
      icon={<Clock size={18} className="text-black/45" />}
    >
      <div className="flex items-baseline gap-2">
        <span className="text-[34px] font-semibold leading-none tracking-[-0.03em] tabular-nums">
          {total.toFixed(1)}h
        </span>
        <span className="text-[14px] text-black/50">saved this week</span>
      </div>
      <div className="mt-4 flex h-[92px] items-end gap-2">
        {week.map((w, i) => (
          <div
            key={i}
            className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
          >
            <div
              className={cn(
                "w-full rounded-[6px] transition-[height] duration-700",
                w.today ? "bg-[#141414]" : "bg-black/[0.12]",
              )}
              style={{ height: `${Math.max(6, (w.h / max) * 100)}%` }}
            />
            <span
              className={cn(
                "text-[11.5px]",
                w.today ? "font-semibold text-black" : "text-black/40",
              )}
            >
              {w.d}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[13px] leading-snug text-black/50">
        Best day Thursday: Sales Outbound sent 12 follow-ups while you were in
        meetings.
      </p>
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

const WIDGETS: Record<WidgetId, { name: string; desc: string; icon: ReactNode }> =
  {
    stats: {
      name: "At a glance",
      desc: "Needs, progress, done, time saved",
      icon: <Clock size={18} />,
    },
    needs: {
      name: "Needs you",
      desc: "Approvals and sign-ins waiting on you",
      icon: <Bell size={18} />,
    },
    calendar: {
      name: "Calendar",
      desc: "Today's events",
      icon: <AppTile app="calendar" size={22} />,
    },
    working: {
      name: "At work",
      desc: "Bots running right now",
      icon: <TasksIcon size={18} />,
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
      icon: <Calendar size={18} />,
    },
    done: {
      name: "Done today",
      desc: "Finished work",
      icon: <Check size={18} />,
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

const SPAN: Record<Size, string> = {
  s: "",
  m: "md:col-span-2",
  l: "md:col-span-2 xl:col-span-3",
}

const LAYOUT_KEY = "bots.home.widgets"
function readLayout(): Slot[] {
  try {
    const raw = JSON.parse(
      localStorage.getItem(LAYOUT_KEY) ?? "null",
    ) as unknown
    if (!Array.isArray(raw)) return DEFAULT_LAYOUT
    const seen = new Set<string>()
    return raw.filter(
      (x): x is Slot =>
        !!x &&
        x.id in WIDGETS &&
        ["s", "m", "l"].includes(x.size) &&
        !seen.has(x.id) &&
        !!seen.add(x.id),
    )
  } catch {
    return DEFAULT_LAYOUT
  }
}

/** Edit chrome around a widget: remove, resize, reorder (drag or arrows). */
function Frame({
  slot,
  editing,
  index,
  count,
  dragging,
  onRemove,
  onResize,
  onMove,
  onDragStart,
  onDragEnter,
  onDragEnd,
  children,
}: {
  slot: Slot
  editing: boolean
  index: number
  count: number
  dragging: boolean
  onRemove: () => void
  onResize: (s: Size) => void
  onMove: (delta: number) => void
  onDragStart: () => void
  onDragEnter: () => void
  onDragEnd: () => void
  children: ReactNode
}) {
  const name = WIDGETS[slot.id].name
  return (
    <div
      draggable={editing}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move"
        e.dataTransfer.setData("text/plain", slot.id)
        onDragStart()
      }}
      onDragEnter={editing ? onDragEnter : undefined}
      onDragOver={editing ? (e) => e.preventDefault() : undefined}
      onDragEnd={onDragEnd}
      className={cn(
        "@container relative flex min-w-0 transition-opacity [&>section]:flex-1",
        SPAN[slot.size],
        editing && "cursor-grab active:cursor-grabbing",
        editing &&
          !dragging &&
          (index % 2 ? "anim-jiggle [animation-delay:-0.16s]" : "anim-jiggle"),
        dragging && "opacity-40",
      )}
    >
      {children}
      {editing && (
        <>
          {/* Blocks clicks into the widget while arranging */}
          <div className="absolute inset-0 z-10 rounded-[24px] ring-1 ring-black/[0.08]" />
          <GlassButton
            label={`Remove ${name}`}
            onClick={onRemove}
            size={28}
            className="absolute -left-2 -top-2 z-20"
          >
            <Minus size={16} strokeWidth={2.6} />
          </GlassButton>
          <div className="glass absolute bottom-2.5 left-1/2 z-20 flex h-10 -translate-x-1/2 items-center gap-0.5 rounded-full p-1 hover:[transform:none] active:[transform:none]">
            <button
              onClick={() => onMove(-1)}
              disabled={index === 0}
              aria-label={`Move ${name} earlier`}
              className="flex size-8 items-center justify-center rounded-full text-black/70 transition hover:bg-black/[0.06] disabled:opacity-30"
            >
              <ChevronLeft size={17} className="max-md:rotate-90" />
            </button>
            <div
              className="hidden items-center gap-0.5 md:flex"
              role="radiogroup"
              aria-label={`${name} size`}
            >
              {(["s", "m", "l"] as const).map((sz) => (
                <button
                  key={sz}
                  role="radio"
                  aria-checked={slot.size === sz}
                  onClick={() => onResize(sz)}
                  className={cn(
                    "h-8 w-8 rounded-full text-[12.5px] font-semibold uppercase transition",
                    slot.size === sz
                      ? "bg-[#141414] text-white"
                      : "text-black/55 hover:bg-black/[0.06]",
                  )}
                >
                  {sz}
                </button>
              ))}
            </div>
            <button
              onClick={() => onMove(1)}
              disabled={index === count - 1}
              aria-label={`Move ${name} later`}
              className="flex size-8 items-center justify-center rounded-full text-black/70 transition hover:bg-black/[0.06] disabled:opacity-30"
            >
              <ChevronRight size={17} className="max-md:rotate-90" />
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function StatsWidget({
  stats,
}: {
  stats: { label: string; value: string | number; tone: string }[]
}) {
  return (
    <section className="anim-msg grid min-w-0 grid-cols-2 gap-2 @xl:grid-cols-4 md:gap-3">
      {stats.map((s) => (
        <div key={s.label} className="rounded-[20px] bg-[#F4F4F1] px-4 py-3.5">
          <div className="text-[12.5px] font-medium text-black/45">
            {s.label}
          </div>
          <div
            className={cn(
              "mt-0.5 text-[28px] font-semibold leading-tight tracking-[-0.03em] tabular-nums",
              s.tone,
            )}
          >
            {s.value}
          </div>
        </div>
      ))}
    </section>
  )
}

function TaskListWidget({
  kind,
  tasks,
  onOpen,
}: {
  kind: "needs" | "working"
  tasks: Task[]
  onOpen: (id: string) => void
}) {
  const needs = kind === "needs"
  return (
    <Tile
      title={needs ? "Needs you" : "At work"}
      icon={
        needs ? (
          <span className="anim-ring size-2.5 rounded-full bg-[#D9640F]" />
        ) : (
          <Spinner size={16} className="text-[#2F6BEA]" />
        )
      }
      aside={
        <Count
          n={tasks.length}
          tone={needs && tasks.length ? "amber" : "gray"}
        />
      }
      bg={needs ? "bg-[#FBEFE4]" : undefined}
    >
      {tasks.length ? (
        <div className="grid grid-cols-1 gap-1.5 @3xl:grid-cols-2">
          {tasks.map((t, i) => (
            <TaskRow key={`${t.bot.id}-${i}`} t={t} onOpen={onOpen} />
          ))}
        </div>
      ) : needs ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-[18px] bg-white/70 px-4 py-8 text-center">
          <span className="flex size-9 items-center justify-center rounded-full bg-[#22A355] text-white">
            <Check size={18} strokeWidth={2.6} />
          </span>
          <p className="text-[14px] text-black/50">
            You're all caught up. Bots will ask here when they need an OK.
          </p>
        </div>
      ) : (
        <p className="flex flex-1 items-center text-[14px] text-black/45">
          No Bots running right now.
        </p>
      )}
    </Tile>
  )
}

function DoneWidget({
  tasks,
  onOpen,
}: {
  tasks: Task[]
  onOpen: (id: string) => void
}) {
  return (
    <Tile
      title="Done today"
      icon={<Check size={18} className="text-black/45" />}
      aside={<Count n={tasks.length} />}
    >
      {tasks.length ? (
        <ul className="grid grid-cols-1 gap-1.5 @lg:grid-cols-2 @4xl:grid-cols-3">
          {tasks.map((t, i) => (
            <li key={`${t.bot.id}-${i}`}>
              <button
                onClick={() => onOpen(t.bot.id)}
                className="flex w-full items-center gap-2.5 rounded-[14px] bg-white px-3 py-2.5 text-left shadow-[0_0_0_1px_rgba(0,0,0,.04)] transition hover:shadow-[0_0_0_1px_rgba(0,0,0,.1)]"
              >
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#22A355] text-white">
                  <Check size={11} strokeWidth={3} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium tracking-tight">
                    {t.title}
                  </span>
                  <span className="block truncate text-[12.5px] text-black/45">
                    {t.bot.name} · {t.detail}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[14px] text-black/45">
          Finished work will collect here.
        </p>
      )}
    </Tile>
  )
}

/* ----------------------------------------------------------------- page */

const greet = (h: number) =>
  h < 5
    ? "Good evening"
    : h < 12
      ? "Good morning"
      : h < 18
        ? "Good afternoon"
        : "Good evening"

export default function Home({
  bots,
  typing,
  connections,
  onConnect,
  onOpen,
  onNew,
  className,
}: {
  bots: Bot[]
  typing: Record<string, boolean>
  connections: Record<AppId, boolean>
  onConnect: (app: AppId) => void
  onOpen: (botId: string) => void
  onNew: () => void
  className?: string
}) {
  const [layout, setLayout] = useState<Slot[]>(readLayout)
  const [editing, setEditing] = useState(false)
  const [drag, setDrag] = useState<WidgetId | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout))
    } catch {
      /* storage unavailable: layout lasts for this session */
    }
  }, [layout])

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
      value: needs.length,
      tone: needs.length ? "text-[#D9640F]" : "",
    },
    { label: "In progress", value: working.length, tone: "" },
    { label: "Done today", value: done.length, tone: "" },
    { label: "Time saved", value: `${savedToday.toFixed(1)}h`, tone: "" },
  ]

  const render = (id: WidgetId): ReactNode => {
    switch (id) {
      case "stats":
        return <StatsWidget stats={stats} />
      case "needs":
        return <TaskListWidget kind="needs" tasks={needs} onOpen={onOpen} />
      case "working":
        return <TaskListWidget kind="working" tasks={working} onOpen={onOpen} />
      case "calendar":
        return <CalendarTile />
      case "mail":
        return <MailTile />
      case "health":
        return <HealthTile on={connections.health} onConnect={onConnect} />
      case "music":
        return <MusicTile on={connections.music} onConnect={onConnect} />
      case "recap":
        return <RecapTile today={savedToday} />
      case "done":
        return <DoneWidget tasks={done} onOpen={onOpen} />
    }
  }

  const move = (from: number, to: number) =>
    setLayout((l) => {
      if (to < 0 || to >= l.length || from === to) return l
      const next = [...l]
      next.splice(to, 0, ...next.splice(from, 1))
      return next
    })
  const hidden = (Object.keys(WIDGETS) as WidgetId[]).filter(
    (id) => !layout.some((s) => s.id === id),
  )

  return (
    <main
      className={cn(
        "min-w-0 flex-1 flex-col overflow-y-auto bg-white",
        className,
      )}
    >
      <div className="mx-auto w-full max-w-[1180px] px-4 pb-[calc(env(safe-area-inset-bottom)_+_96px)] md:px-7 md:pb-8">
        <header className="flex items-end justify-between gap-4 pt-[max(env(safe-area-inset-top),18px)] md:pt-7">
          <div className="min-w-0 px-1">
            <p className="text-[13.5px] font-medium text-black/45">{date}</p>
            <h1 className="mt-0.5 text-[30px] font-semibold leading-tight tracking-[-0.02em] md:text-[34px]">
              {editing
                ? "Customize Home"
                : `${greet(now.getHours())}, ${USER.name.split(" ")[0]}`}
            </h1>
          </div>
          <div className="mb-1 flex shrink-0 items-center gap-2">
            {editing ? (
              <GlassButton
                label="Done customizing"
                text="Done"
                dark
                onClick={() => setEditing(false)}
              >
                <Check size={18} strokeWidth={2.4} />
              </GlassButton>
            ) : (
              <>
                <GlassButton
                  label="Customize widgets"
                  text="Customize"
                  onClick={() => setEditing(true)}
                >
                  <Sliders size={18} />
                </GlassButton>
                <GlassButton label="New Bot" text="New Bot" onClick={onNew}>
                  <Plus size={18} />
                </GlassButton>
              </>
            )}
          </div>
        </header>

        {layout.length ? (
          <div className="mt-5 grid grid-cols-1 gap-3 md:grid-flow-dense md:grid-cols-2 xl:grid-cols-3">
            {layout.map((slot, i) => (
              <Frame
                key={slot.id}
                slot={slot}
                editing={editing}
                index={i}
                count={layout.length}
                dragging={drag === slot.id}
                onRemove={() =>
                  setLayout((l) => l.filter((x) => x.id !== slot.id))
                }
                onResize={(size) =>
                  setLayout((l) =>
                    l.map((x) => (x.id === slot.id ? { ...x, size } : x)),
                  )
                }
                onMove={(d) => move(i, i + d)}
                onDragStart={() => setDrag(slot.id)}
                onDragEnter={() => {
                  if (!drag || drag === slot.id) return
                  move(
                    layout.findIndex((x) => x.id === drag),
                    i,
                  )
                }}
                onDragEnd={() => setDrag(null)}
              >
                {render(slot.id)}
              </Frame>
            ))}
          </div>
        ) : (
          <div className="mt-5 flex flex-col items-center gap-3 rounded-[24px] border border-dashed border-black/15 px-6 py-12 text-center">
            <p className="text-[15px] text-black/50">
              Your Home is empty. Add a few widgets to get started.
            </p>
            {!editing && (
              <GlassButton
                label="Add widgets"
                text="Add widgets"
                onClick={() => setEditing(true)}
              >
                <Plus size={18} />
              </GlassButton>
            )}
          </div>
        )}

        {editing && (
          <section className="anim-msg mt-7">
            <div className="mb-2.5 flex items-baseline justify-between gap-3 px-1">
              <h2 className="text-[13px] font-medium text-black/45">
                Add widgets{" "}
                <span className="tabular-nums text-black/30">
                  {hidden.length}
                </span>
              </h2>
              <button
                onClick={() => setLayout(DEFAULT_LAYOUT)}
                className="text-[13.5px] font-medium text-black/50 transition hover:text-black"
              >
                Reset to default
              </button>
            </div>
            {hidden.length ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {hidden.map((id) => (
                  <button
                    key={id}
                    onClick={() =>
                      setLayout((l) => [
                        ...l,
                        {
                          id,
                          size:
                            DEFAULT_LAYOUT.find((d) => d.id === id)?.size ??
                            "s",
                        },
                      ])
                    }
                    className="anim-pop group flex items-center gap-3 rounded-[20px] bg-[#F4F4F1] p-3.5 text-left transition hover:bg-[#EEEEEA] active:scale-[0.99]"
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-white text-black/60 shadow-[0_0_0_1px_rgba(0,0,0,.05)]">
                      {WIDGETS[id].icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium tracking-tight">
                        {WIDGETS[id].name}
                      </span>
                      <span className="block truncate text-[13px] text-black/45">
                        {WIDGETS[id].desc}
                      </span>
                    </span>
                    <span className="glass flex size-8 shrink-0 items-center justify-center rounded-full text-black/70">
                      <Plus size={16} strokeWidth={2.2} />
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="rounded-[20px] bg-[#F4F4F1] px-4 py-5 text-center text-[14px] text-black/45">
                Every widget is on your Home. Remove one to swap it out.
              </p>
            )}
            <p className="mt-3 px-1 text-[12.5px] text-black/40">
              Drag widgets to reorder, or use the arrows. Sizes apply on larger
              screens.
            </p>
          </section>
        )}
      </div>
    </main>
  )
}
