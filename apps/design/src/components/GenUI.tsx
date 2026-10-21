import { useId, useRef, useState, type ReactNode } from "react"
import type { Hotel, Message } from "../data"
import { cn } from "../lib"
import { AppTile } from "./Avatar"
import {
  ArrowRight,
  Bolt,
  Car,
  Check,
  GitBranch,
  GitMerge,
  Globe,
  MapPin,
  Navigation,
  Plane,
  Shield,
  Spinner,
  Star,
  Terminal,
} from "./Icons"
import type { Actions } from "./Messages"
import { Btn, Card, Pill, Resolved } from "./ui"

/* ------------------------------------------------------------------ maps */

/** Places an overlay (anchored bottom-center) at a coordinate on the 400×200 map canvas. */
function At({
  x,
  y,
  children,
  className,
}: {
  x: number
  y: number
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn("absolute -translate-x-1/2 -translate-y-full", className)}
      style={{ left: `${x / 4}%`, top: `${y / 2}%` }}
    >
      {children}
    </div>
  )
}

const label =
  "fill-black/30 text-[7px] font-semibold uppercase tracking-[0.14em]"

function CityMap() {
  return (
    <svg
      viewBox="0 0 400 200"
      preserveAspectRatio="xMidYMid slice"
      className="absolute inset-0 size-full"
      aria-hidden
    >
      <rect width="400" height="200" fill="#F1EFE9" />
      <g fill="#E9E6DE">
        {[
          [14, 40, 38, 48],
          [70, 40, 42, 48],
          [128, 40, 26, 48],
          [14, 106, 38, 56],
          [70, 106, 42, 56],
          [128, 106, 26, 56],
          [206, 40, 22, 48],
          [262, 106, 22, 56],
          [300, 136, 44, 26],
        ].map(([x, y, w, h], i) => (
          <rect key={i} x={x} y={y} width={w} height={h} rx="3" />
        ))}
      </g>
      <rect x="298" y="38" width="88" height="48" rx="10" fill="#DCEACB" />
      <rect x="12" y="178" width="120" height="30" rx="8" fill="#DCEACB" />
      <path
        d="M244 -10C236 40 252 80 241 120S232 175 240 210"
        stroke="#B9D6EE"
        strokeWidth="12"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M-10 96H410M-10 170H410M-10 30H410M196 -10V210M352 -10V210"
        stroke="#E0DCD1"
        strokeWidth="9"
        fill="none"
      />
      <path
        d="M-10 96H410M-10 170H410M-10 30H410M196 -10V210M352 -10V210"
        stroke="#fff"
        strokeWidth="6.5"
        fill="none"
      />
      <path
        d="M62 -10V210M120 -10V210M162 -10V210M292 -10V210M318 96V210M-10 62H240M-10 132H410M262 62H400"
        stroke="#fff"
        strokeWidth="2.6"
        fill="none"
      />
      <text x="16" y="92" className={label}>
        Shijo-dori
      </text>
      <text x="16" y="166" className={label}>
        Gojo-dori
      </text>
      <text x="256" y="24" className={label} transform="rotate(90 256 24)">
        Kamo river
      </text>
      <text x="312" y="66" className={label}>
        Maruyama
      </text>
      <text
        x="262"
        y="124"
        className="fill-black/45 text-[9px] font-semibold uppercase tracking-[0.2em]"
      >
        Gion
      </text>
    </svg>
  )
}

const ROUTE = "M58 168C100 152 118 132 152 120S228 94 262 72S330 42 356 34"

function RegionMap({ moving }: { moving?: boolean }) {
  const id = useId().replace(/:/g, "")
  return (
    <svg
      viewBox="0 0 400 200"
      className="absolute inset-0 size-full"
      aria-hidden
    >
      <rect width="400" height="200" fill="#F1EFE9" />
      <path
        d="M-10 92C30 104 62 130 84 160S110 210 120 210H-10Z"
        fill="#CFE2F2"
      />
      <rect
        x="34"
        y="166"
        width="36"
        height="14"
        rx="4"
        fill="#E3DFD5"
        transform="rotate(-14 52 173)"
      />
      <ellipse cx="160" cy="118" rx="48" ry="30" fill="#E9E6DE" />
      <ellipse cx="350" cy="40" rx="36" ry="22" fill="#E9E6DE" />
      <rect x="250" y="120" width="120" height="60" rx="16" fill="#DCEACB" />
      <path
        d="M120 -10C140 60 150 110 170 210M210 -10 230 210M-10 60C80 70 160 50 410 90M260 210C280 140 320 100 410 70"
        stroke="#fff"
        strokeWidth="2.6"
        fill="none"
      />
      <path
        id={id}
        d={ROUTE}
        stroke="#141414"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d={ROUTE}
        stroke="#fff"
        strokeWidth="1.4"
        fill="none"
        strokeLinecap="round"
        strokeDasharray="2 10"
        className="anim-dash"
      />
      <circle
        cx="58"
        cy="168"
        r="5.5"
        fill="#fff"
        stroke="#141414"
        strokeWidth="3"
      />
      <text x="140" y="148" className={label}>
        Osaka
      </text>
      <text x="326" y="70" className={label}>
        Kyoto
      </text>
      <text x="10" y="116" className={label}>
        Osaka bay
      </text>
      {moving && (
        <g>
          <animateMotion dur="10s" repeatCount="indefinite" rotate="auto">
            <mpath href={`#${id}`} />
          </animateMotion>
          <rect
            x="-8"
            y="-4.5"
            width="16"
            height="9"
            rx="3"
            fill="#2F6BEA"
            stroke="#fff"
            strokeWidth="1.5"
          />
        </g>
      )}
    </svg>
  )
}

function MapFrame({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "relative aspect-[2/1] w-full overflow-hidden rounded-[16px] ring-1 ring-black/[0.06]",
        className,
      )}
    >
      {children}
    </div>
  )
}

function Marker() {
  return (
    <span className="flex flex-col items-center">
      <span className="flex size-8 items-center justify-center rounded-full bg-[#141414] text-white shadow-lg ring-[3px] ring-white">
        <MapPin size={16} />
      </span>
      <span className="-mt-1 size-2 rotate-45 bg-[#141414]" />
    </span>
  )
}

/* ---------------------------------------------------------------- hotels */

const usd = (n: number) => `$${n.toLocaleString("en-US")}`

function Rating({ h, light }: { h: Hotel; light?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 text-[13px] font-medium",
        light ? "text-white" : "text-black/80",
      )}
    >
      <Star size={13} className={light ? "text-white" : "text-[#F5A623]"} />
      {h.rating}
      <span className={light ? "text-white/70" : "text-black/40"}>
        ({h.reviews})
      </span>
    </span>
  )
}

export function HotelsCard({
  m,
  a,
}: {
  m: Extract<Message, { kind: "hotels" }>
  a: Actions
}) {
  const [focus, setFocus] = useState(
    m.options.find((o) => o.pick)?.id ?? m.options[0].id,
  )
  const strip = useRef<HTMLDivElement>(null)
  const focusOn = (id: string) => {
    setFocus(id)
    const el = strip.current?.querySelector<HTMLElement>(`[data-h="${id}"]`)
    if (el && strip.current)
      strip.current.scrollTo({ left: el.offsetLeft - 16, behavior: "smooth" })
  }

  if (m.status === "booked") {
    const h = m.options.find((o) => o.id === m.picked) ?? m.options[0]
    const [roomName, roomSub] = h.room.split(" · ")
    return (
      <Card className="overflow-hidden p-0 md:p-0">
        <div className="relative h-52">
          <img
            src={h.image}
            alt={`${h.name} room`}
            className="absolute inset-0 size-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-black/10" />
          <span className="glass glass-dark absolute left-3 top-3 inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium text-white">
            <Check size={13} strokeWidth={2.6} />
            Booked · {m.confirmation}
          </span>
          <div className="absolute inset-x-4 bottom-3.5 text-white">
            <div className="text-[21px] font-semibold tracking-tight">
              {h.name}
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-[13.5px] text-white/80">
              <Rating h={h} light />
              <span>·</span>
              {h.area}, {m.city}
            </div>
          </div>
        </div>
        <div className="p-4 md:p-[18px]">
          <dl className="grid grid-cols-2 gap-2">
            {[
              ["Check-in", "Fri, Nov 14", "from 3:00 PM"],
              ["Check-out", "Mon, Nov 17", "by 11:00 AM"],
              ["Room", roomName, roomSub ?? ""],
              [
                "Total",
                usd(h.price * m.nights),
                `${m.nights} nights · Ramp ••4417`,
              ],
            ].map(([k, v, s]) => (
              <div
                key={k}
                className="min-w-0 rounded-[14px] bg-white px-3 py-2.5 shadow-[0_0_0_1px_rgba(0,0,0,.05)]"
              >
                <dt className="text-[12px] text-black/45">{k}</dt>
                <dd className="mt-0.5 truncate text-[14.5px] font-semibold tracking-tight">
                  {v}
                </dd>
                <dd className="truncate text-[12.5px] text-black/45">{s}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-2 overflow-hidden rounded-[16px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,.05)]">
            <div className="relative h-[124px]">
              <CityMap />
              <At x={h.pin[0]} y={h.pin[1] + 14}>
                <Marker />
              </At>
            </div>
            <div className="flex items-center gap-3 px-3.5 py-3">
              <MapPin size={18} className="shrink-0 text-black/45" />
              <span className="min-w-0 flex-1 text-[13.5px] leading-snug text-black/70">
                {h.address}
              </span>
              <a
                href={`https://maps.google.com/?q=${encodeURIComponent(h.address)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#141414] px-3.5 text-[13.5px] font-medium text-white transition active:scale-95"
              >
                <Navigation size={14} />
                Directions
              </a>
            </div>
          </div>
          <Resolved>
            Added to your calendar · confirmation sent to Gmail
          </Resolved>
        </div>
      </Card>
    )
  }

  return (
    <Card className="max-w-[640px]">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <AppTile app="booking" size={28} />
          <div className="min-w-0 leading-tight">
            <h4 className="truncate text-[16px] font-semibold tracking-tight">
              {m.city} · {m.dates}
            </h4>
            <div className="truncate text-[13px] text-black/45">
              {m.nights} nights · {m.guests} · under $400/night
            </div>
          </div>
        </div>
        <Pill tone="amber" pulse>
          Pick one
        </Pill>
      </div>

      <MapFrame className="mt-3">
        <CityMap />
        {m.options.map((h) => {
          const on = focus === h.id
          return (
            <At
              key={h.id}
              x={h.pin[0]}
              y={h.pin[1]}
              className={on ? "z-10" : ""}
            >
              <button
                onClick={() => focusOn(h.id)}
                className={cn(
                  "flex flex-col items-center transition",
                  on ? "scale-110" : "hover:scale-105",
                )}
                aria-label={`${h.name}, ${usd(h.price)} a night`}
              >
                <span
                  className={cn(
                    "rounded-full px-2 py-1 text-[12px] font-semibold tabular-nums shadow-[0_3px_10px_-2px_rgba(0,0,0,.3)]",
                    on ? "bg-[#141414] text-white" : "bg-white text-black",
                  )}
                >
                  {usd(h.price)}
                </span>
                <span
                  className={cn(
                    "-mt-1 size-2 rotate-45",
                    on ? "bg-[#141414]" : "bg-white",
                  )}
                />
              </button>
            </At>
          )
        })}
      </MapFrame>

      <div
        ref={strip}
        className="no-scrollbar relative -mx-4 mt-3 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1 pt-0.5 md:-mx-[18px] md:px-[18px]"
      >
        {m.options.map((h) => {
          const on = focus === h.id
          return (
            <div
              key={h.id}
              data-h={h.id}
              onClick={() => setFocus(h.id)}
              className={cn(
                "w-[244px] shrink-0 snap-start overflow-hidden rounded-[18px] bg-white transition",
                on
                  ? "shadow-[0_0_0_2px_#141414,0_10px_24px_-12px_rgba(0,0,0,.35)]"
                  : "shadow-[0_0_0_1px_rgba(0,0,0,.06)]",
              )}
            >
              <div className="relative h-[132px]">
                <img
                  src={h.image}
                  alt={h.name}
                  loading="lazy"
                  className="absolute inset-0 size-full object-cover"
                />
                {h.pick && (
                  <span className="glass absolute left-2 top-2 inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11.5px] font-semibold text-black/80">
                    <Star size={11} className="text-[#F5A623]" />
                    Bot's pick
                  </span>
                )}
              </div>
              <div className="p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-semibold tracking-tight">
                      {h.name}
                    </div>
                    <div className="truncate text-[12.5px] text-black/45">
                      {h.area} · {h.note}
                    </div>
                  </div>
                  <Rating h={h} />
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {h.tags.map((t) => (
                    <span
                      key={t}
                      className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[11.5px] text-black/60"
                    >
                      {t}
                    </span>
                  ))}
                </div>
                <div className="mt-3 flex items-end justify-between gap-2">
                  <div className="leading-tight">
                    <span className="text-[17px] font-semibold tabular-nums tracking-tight">
                      {usd(h.price)}
                    </span>
                    <span className="text-[12.5px] text-black/45"> /night</span>
                    <div className="text-[12px] text-black/40">
                      {usd(h.price * m.nights)} total
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      a.pickHotel(m.id, h.id)
                    }}
                    className={cn(
                      "h-9 rounded-full px-3.5 text-[13.5px] font-medium transition active:scale-95",
                      on
                        ? "bg-[#141414] text-white"
                        : "bg-black/[0.06] text-black hover:bg-black/10",
                    )}
                  >
                    Reserve
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
      <div className="mt-2 flex items-center gap-1.5 text-[12.5px] text-black/45">
        <Shield size={14} />
        Free cancellation until Nov 11 · Pays with Ramp ••4417
      </div>
    </Card>
  )
}

/* ------------------------------------------------------------------ ride */

export function RideCard({
  m,
  a,
}: {
  m: Extract<Message, { kind: "ride" }>
  a: Actions
}) {
  const [sel, setSel] = useState(m.picked ?? m.options[0].id)
  const scheduled = m.status === "scheduled"
  const opt =
    m.options.find((o) => o.id === (scheduled ? m.picked : sel)) ?? m.options[0]
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <AppTile app="uber" size={28} />
          <div className="min-w-0 leading-tight">
            <h4 className="text-[16px] font-semibold tracking-tight">
              Airport pickup
            </h4>
            <div className="truncate text-[13px] text-black/45">{m.when}</div>
          </div>
        </div>
        {scheduled ? (
          <Pill tone="green">Scheduled</Pill>
        ) : (
          <Pill tone="amber" pulse>
            Needs your OK
          </Pill>
        )}
      </div>

      <MapFrame className="mt-3">
        <RegionMap moving={scheduled} />
        <At x={58} y={158}>
          <span className="glass inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold">
            <Plane size={13} />
            KIX
          </span>
        </At>
        <At x={340} y={30}>
          <span className="flex flex-col items-center">
            <span className="inline-flex h-7 max-w-[150px] items-center gap-1.5 rounded-full bg-[#141414] px-2.5 text-[12px] font-semibold text-white shadow-lg">
              <MapPin size={13} className="shrink-0" />
              <span className="truncate">{m.to.name}</span>
            </span>
            <span className="-mt-1 size-2 rotate-45 bg-[#141414]" />
          </span>
        </At>
        <span className="glass absolute bottom-2.5 right-2.5 inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold tabular-nums">
          <Car size={14} />
          {m.distance}
        </span>
      </MapFrame>

      <div className="mt-2 rounded-[16px] bg-white px-3.5 pt-3 shadow-[0_0_0_1px_rgba(0,0,0,.05)]">
        {[m.from, m.to].map((p, i) => (
          <div key={p.name} className="flex gap-3">
            <span className="relative flex w-3 shrink-0 justify-center pt-1.5">
              <span
                className={cn(
                  "relative z-[1] size-2.5 rounded-full",
                  i
                    ? "bg-[#141414]"
                    : "border-[2.5px] border-[#141414] bg-white",
                )}
              />
              {i === 0 && (
                <span className="absolute bottom-0 left-1/2 top-4 w-px -translate-x-1/2 bg-black/15" />
              )}
            </span>
            <span className="min-w-0 pb-3">
              <span className="block truncate text-[14.5px] font-medium">
                {p.name}
              </span>
              <span className="block truncate text-[12.5px] text-black/45">
                {p.sub}
              </span>
            </span>
          </div>
        ))}
      </div>

      {scheduled && m.driver ? (
        <>
          <div className="anim-msg mt-2 flex items-center gap-3 rounded-[16px] bg-white px-3.5 py-3 shadow-[0_0_0_1px_rgba(0,0,0,.05)]">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#141414] text-[14px] font-semibold text-white">
              {m.driver.initials}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-[15px] font-semibold tracking-tight">
                {m.driver.name}
                <span className="inline-flex items-center gap-0.5 text-[12.5px] font-medium text-black/50">
                  <Star size={11} className="text-[#F5A623]" />
                  {m.driver.rating}
                </span>
              </span>
              <span className="block truncate text-[13px] text-black/50">
                {opt.name} · {m.driver.car}
              </span>
            </span>
            <span className="shrink-0 rounded-[8px] border border-black/15 bg-[#FAFAF7] px-2 py-1 text-[12px] font-semibold tracking-wide">
              {m.driver.plate}
            </span>
          </div>
          <Resolved>{m.driver.note}</Resolved>
        </>
      ) : (
        <>
          <div
            className="mt-2 flex flex-col gap-1.5"
            role="radiogroup"
            aria-label="Ride type"
          >
            {m.options.map((o) => {
              const on = sel === o.id
              return (
                <button
                  key={o.id}
                  role="radio"
                  aria-checked={on}
                  onClick={() => setSel(o.id)}
                  className={cn(
                    "flex items-center gap-3 rounded-[16px] bg-white px-3.5 py-2.5 text-left transition",
                    on
                      ? "shadow-[0_0_0_2px_#141414]"
                      : "shadow-[0_0_0_1px_rgba(0,0,0,.05)] hover:shadow-[0_0_0_1px_rgba(0,0,0,.15)]",
                  )}
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-[#F4F4F1]">
                    <Car size={22} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] font-semibold tracking-tight">
                      {o.name}{" "}
                      <span className="font-normal text-black/40">
                        · {o.seats} seats
                      </span>
                    </span>
                    <span className="block truncate text-[12.5px] text-black/45">
                      {o.desc}
                    </span>
                  </span>
                  <span className="shrink-0 text-[14.5px] font-semibold tabular-nums">
                    {o.price}
                  </span>
                </button>
              )
            })}
          </div>
          <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-2">
            <Btn onClick={() => a.pickRide(m.id, sel)}>Schedule {opt.name}</Btn>
            <span className="text-[12.5px] text-black/45">
              Tracks JL 7 and adjusts if you land late
            </span>
          </div>
        </>
      )}
    </Card>
  )
}

/* -------------------------------------------------------------------- PR */

const LINE: Record<"hunk" | "ctx" | "add" | "del", string> = {
  hunk: "bg-[#EEF3FC] text-[#4E6BA6]",
  ctx: "text-black/70",
  add: "bg-[#E7F6EA] text-[#145C2C]",
  del: "bg-[#FCEBEA] text-[#8E2620]",
}

export function PrCard({
  m,
  a,
}: {
  m: Extract<Message, { kind: "pr" }>
  a: Actions
}) {
  const [file, setFile] = useState(0)
  const merged = m.status === "merged"
  const add = m.files.reduce((s, f) => s + f.add, 0)
  const del = m.files.reduce((s, f) => s + f.del, 0)
  const f = m.files[file]
  return (
    <Card className="max-w-[640px]">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <AppTile app="github" size={28} />
          <span className="truncate text-[13.5px] text-black/50">
            {m.repo} <span className="text-black/35">#{m.number}</span>
          </span>
        </div>
        {merged ? (
          <Pill tone="purple">Merged</Pill>
        ) : (
          <Pill tone="amber" pulse>
            Ready to merge
          </Pill>
        )}
      </div>
      <h4 className="mt-2 text-[17px] font-semibold tracking-tight">
        {m.title}
      </h4>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px]">
        <span className="inline-flex h-6 min-w-0 items-center gap-1 rounded-[8px] bg-white px-2 font-mono text-black/70 shadow-[0_0_0_1px_rgba(0,0,0,.06)]">
          <GitBranch size={13} className="shrink-0" />
          <span className="truncate">{m.branch}</span>
        </span>
        <ArrowRight size={13} className="text-black/35" />
        <span className="inline-flex h-6 items-center rounded-[8px] bg-white px-2 font-mono text-black/70 shadow-[0_0_0_1px_rgba(0,0,0,.06)]">
          {m.base}
        </span>
        <span className="ml-1 font-mono font-semibold text-[#1F7A3E]">
          +{add}
        </span>
        <span className="font-mono font-semibold text-[#C2352B]">−{del}</span>
        <span className="text-black/40">· {m.files.length} files</span>
      </div>

      <div className="mt-3 overflow-hidden rounded-[16px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,.06)]">
        <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-black/[0.06] p-1.5">
          {m.files.map((x, i) => (
            <button
              key={x.path}
              onClick={() => setFile(i)}
              className={cn(
                "flex h-8 shrink-0 items-center gap-2 rounded-[10px] px-2.5 font-mono text-[12px] transition",
                i === file
                  ? "bg-black/[0.06] text-black"
                  : "text-black/50 hover:text-black",
              )}
            >
              {x.path.split("/").at(-1)}
              <span className="text-[#1F7A3E]">+{x.add}</span>
              {x.del > 0 && <span className="text-[#C2352B]">−{x.del}</span>}
            </button>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse font-mono text-[12px] leading-[1.7]">
            <tbody>
              {f.lines.map((l, i) => (
                <tr key={`${file}-${i}`} className={LINE[l.t]}>
                  <td className="w-9 select-none pl-3 pr-1 text-right align-top text-black/25">
                    {l.n ?? ""}
                  </td>
                  <td className="w-4 select-none text-center align-top opacity-60">
                    {l.t === "add" ? "+" : l.t === "del" ? "−" : ""}
                  </td>
                  <td className="whitespace-pre pr-4">{l.s || " "}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ul className="mt-2 divide-y divide-black/[0.05] rounded-[16px] bg-white px-3.5 shadow-[0_0_0_1px_rgba(0,0,0,.05)]">
        {m.checks.map((c) => (
          <li
            key={c.name}
            className="flex items-center gap-2.5 py-2.5 text-[14px]"
          >
            <span className="flex size-[18px] shrink-0 items-center justify-center rounded-full bg-[#22A355] text-white">
              <Check size={11} strokeWidth={3} />
            </span>
            <span className="shrink-0 font-medium">{c.name}</span>
            <span className="ml-auto min-w-0 truncate text-right text-[13px] text-black/45">
              {c.detail}
            </span>
          </li>
        ))}
      </ul>

      {merged ? (
        <Resolved icon={<GitMerge size={15} className="text-[#8250DF]" />}>
          Merged by you into {m.base} · {m.mergedAt}
        </Resolved>
      ) : (
        <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-2">
          <Btn onClick={() => a.merge(m.id)}>
            <GitMerge size={16} />
            Merge & deploy
          </Btn>
          <span className="text-[12.5px] text-black/45">
            Squash merge, then ships to Cloudflare
          </span>
        </div>
      )}
    </Card>
  )
}

/* ---------------------------------------------------------------- deploy */

const STAGES = ["Build", "Upload", "Rollout", "Live"]

function Sparkline() {
  const id = useId().replace(/:/g, "")
  const pts = [92, 88, 95, 90, 93, 89, 94, 60, 22, 14, 12, 13, 11, 12]
  const d = pts
    .map((v, i) => `${i ? "L" : "M"}${(i / (pts.length - 1)) * 300} ${100 - v}`)
    .join("")
  return (
    <svg
      viewBox="0 0 300 100"
      preserveAspectRatio="none"
      className="mt-1 h-14 w-full"
      aria-hidden
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#F38020" stopOpacity=".25" />
          <stop offset="1" stopColor="#F38020" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d}L300 100L0 100Z`} fill={`url(#${id})`} />
      <path
        d={d}
        fill="none"
        stroke="#F38020"
        strokeWidth="2.5"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
      <line
        x1="150"
        x2="150"
        y1="0"
        y2="100"
        stroke="rgba(0,0,0,.2)"
        strokeDasharray="3 3"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

export function DeployCard({ m }: { m: Extract<Message, { kind: "deploy" }> }) {
  const logs = m.logs.slice(-7)
  const offset = m.logs.length - logs.length
  return (
    <Card className="max-w-[640px]">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <AppTile app="cloudflare" size={28} />
          <div className="min-w-0 leading-tight">
            <h4 className="truncate font-mono text-[15px] font-semibold tracking-tight">
              {m.worker}
            </h4>
            <div className="text-[13px] text-black/45">
              Cloudflare Workers · {m.env}
            </div>
          </div>
        </div>
        {m.live ? (
          <Pill tone="green">Live</Pill>
        ) : (
          <Pill tone="blue" pulse>
            Deploying
          </Pill>
        )}
      </div>

      <ol className="mt-3 grid grid-cols-4 gap-1.5">
        {STAGES.map((s, i) => {
          const done = i < m.stage || m.live
          const cur = i === m.stage && !m.live
          return (
            <li key={s} className="min-w-0">
              <div className="h-1 overflow-hidden rounded-full bg-black/[0.07]">
                <div
                  className="h-full rounded-full bg-[#F38020] transition-[width] duration-700"
                  style={{
                    width: done
                      ? "100%"
                      : cur
                        ? i === 2
                          ? `${Math.max(8, m.rollout)}%`
                          : "55%"
                        : "0%",
                  }}
                />
              </div>
              <div
                className={cn(
                  "mt-1.5 flex items-center gap-1 text-[12px]",
                  done || cur ? "text-black/75" : "text-black/35",
                )}
              >
                {cur && <Spinner size={11} className="text-[#F38020]" />}
                {done && (
                  <Check
                    size={12}
                    strokeWidth={2.6}
                    className="text-[#F38020]"
                  />
                )}
                {s}
                {i === 2 && cur && (
                  <span className="tabular-nums text-black/40">
                    {m.rollout}%
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ol>

      <div className="mt-3 rounded-[16px] bg-[#16171A] p-3.5 font-mono text-[12px] leading-[1.75] text-white/70 shadow-[inset_0_0_0_1px_rgba(255,255,255,.06)]">
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] text-white/35">
          <Terminal size={13} />
          engineer@workers ~/storefront
        </div>
        {logs.map((l, i) => (
          <div
            key={offset + i}
            className={cn(
              "anim-fade truncate",
              l.startsWith("$") && "text-white",
              l.startsWith("  https") && "text-[#7CC4FF]",
              /^(Rollout|Deployed|Current)/.test(l) && "text-[#9BE39F]",
            )}
          >
            {l}
          </div>
        ))}
        {!m.live && (
          <span className="anim-caret inline-block h-[13px] w-[7px] translate-y-[2px] bg-white/70" />
        )}
      </div>

      {m.live && m.metrics && (
        <div className="anim-msg">
          <div className="mt-2 grid grid-cols-3 gap-2">
            {m.metrics.map((x) => (
              <div
                key={x.label}
                className="min-w-0 rounded-[14px] bg-white px-3 py-2.5 shadow-[0_0_0_1px_rgba(0,0,0,.05)]"
              >
                <div className="truncate text-[12px] text-black/45">
                  {x.label}
                </div>
                <div className="mt-0.5 text-[19px] font-semibold leading-tight tracking-tight tabular-nums">
                  {x.value}
                </div>
                <div className="text-[12px] tabular-nums text-black/35">
                  {x.before ? (
                    <span className="line-through">{x.before}</span>
                  ) : (
                    "steady"
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 rounded-[16px] bg-white px-3.5 pb-2 pt-3 shadow-[0_0_0_1px_rgba(0,0,0,.05)]">
            <div className="flex items-center justify-between text-[12.5px] text-black/45">
              <span>Checkout p95 · last 30 min</span>
              <span className="inline-flex items-center gap-1">
                <Bolt size={12} className="text-[#F38020]" />
                Deployed
              </span>
            </div>
            <Sparkline />
          </div>
          <div className="mt-2 flex items-center gap-3 rounded-[16px] bg-white px-3.5 py-3 shadow-[0_0_0_1px_rgba(0,0,0,.05)]">
            <Globe size={18} className="shrink-0 text-black/45" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-mono text-[13.5px] font-medium">
                {m.url}
              </span>
              <span className="block truncate text-[12.5px] text-black/45">
                Version {m.version} · serving from 330+ cities
              </span>
            </span>
          </div>
          <Resolved>Live at {m.at} · auto-rollback armed for 60 min</Resolved>
        </div>
      )}
    </Card>
  )
}
