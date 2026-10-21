import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { Lock, Spinner } from "./Icons"
import { cn } from "../lib"

export type Screen = "login" | "loading" | "accounts" | "desktop"

export function Wallpaper() {
  const id = useId().replace(/:/g, "")
  const u = (k: string) => `url(#${id}${k})`
  return (
    <svg
      className="absolute inset-0 h-full w-full"
      viewBox="0 0 1600 1000"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
    >
      <defs>
        <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1f5b8c" />
          <stop offset=".3" stopColor="#4a7ea8" />
          <stop offset=".56" stopColor="#c99aa8" />
          <stop offset=".74" stopColor="#f1a690" />
          <stop offset="1" stopColor="#f6b67e" />
        </linearGradient>
        <radialGradient id={`${id}glow`} cx=".58" cy=".62" r=".55">
          <stop offset="0" stopColor="#ffd4ab" stopOpacity=".6" />
          <stop offset="1" stopColor="#ffd4ab" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}m1`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8a3a2c" />
          <stop offset=".45" stopColor="#3d2420" />
          <stop offset="1" stopColor="#1b2a17" />
        </linearGradient>
        <linearGradient id={`${id}m2`} x1=".2" y1="0" x2=".9" y2="1">
          <stop offset="0" stopColor="#f9a83c" />
          <stop offset=".4" stopColor="#f0631f" />
          <stop offset=".8" stopColor="#c02a17" />
          <stop offset="1" stopColor="#5d1712" />
        </linearGradient>
        <linearGradient id={`${id}m3`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4a6328" />
          <stop offset="1" stopColor="#142010" />
        </linearGradient>
        <filter id={`${id}grain`} x="0" y="0" width="100%" height="100%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".9"
            numOctaves="2"
            stitchTiles="stitch"
          />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <filter id={`${id}soft`}>
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
      </defs>
      <rect width="1600" height="1000" fill={u("sky")} />
      <rect width="1600" height="1000" fill={u("glow")} />
      <g filter={u("soft")}>
        <path
          d="M0 770C140 730 250 650 370 600c50-20 90-46 140-8 80 60 130 130 220 210v198H0Z"
          fill={u("m1")}
        />
        <path
          d="M540 1000c150-140 300-240 430-370 80-80 130-140 185-165 50-22 95 30 140 70 100 86 200 150 305 190v275Z"
          fill={u("m2")}
        />
        <path
          d="M0 880c200-40 380-20 560 20 200 40 340 20 540 50 200 30 350 10 500-10v60H0Z"
          fill={u("m3")}
        />
      </g>
      <rect
        width="1600"
        height="1000"
        filter={u("grain")}
        opacity=".2"
        style={{ mixBlendMode: "overlay" }}
      />
    </svg>
  )
}

function BrowserWindow({
  url,
  className,
  children,
}: {
  url: string
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-[10px] bg-white shadow-[0_24px_60px_-12px_rgba(20,10,0,.5),0_0_0_0.5px_rgba(0,0,0,.2)]",
        className,
      )}
    >
      <div className="flex h-8 items-center gap-1.5 border-b border-black/[0.06] bg-[#f6f6f5] px-3">
        <span className="size-[7px] rounded-full bg-black/15" />
        <span className="size-[7px] rounded-full bg-black/15" />
        <span className="size-[7px] rounded-full bg-black/15" />
        <div className="mx-auto flex h-5 w-[58%] items-center justify-center gap-1 rounded-md bg-black/[0.05] text-[10.5px] text-black/45">
          <Lock size={9} strokeWidth={2.2} />
          {url}
        </div>
        <span className="w-[29px]" />
      </div>
      {children}
    </div>
  )
}

function SalesforceLogo() {
  return (
    <svg width="56" height="40" viewBox="0 0 56 40" aria-hidden>
      <path
        d="M23 8.5a9.5 9.5 0 0 1 15.2 1.7 11 11 0 1 1 3.8 21.2 8 8 0 0 1-11 3.6A9.8 9.8 0 0 1 13 33a8.8 8.8 0 0 1-3-17.2A10 10 0 0 1 23 8.5Z"
        fill="#00A1E0"
      />
    </svg>
  )
}

function Login({
  interactive,
  loading,
  onSubmit,
}: {
  interactive: boolean
  loading: boolean
  onSubmit?: () => void
}) {
  const [email, setEmail] = useState("")
  const [pw, setPw] = useState("")
  const ready = email.trim() && pw.trim()
  const field =
    "h-10 w-full rounded-lg border border-black/10 bg-[#fafafa] px-3 text-[13px] text-black outline-none transition placeholder:text-black/35 focus:border-[#0b5cab] focus:bg-white focus:ring-3 focus:ring-[#0b5cab]/15"
  return (
    <BrowserWindow url="login.salesforce.com" className="w-[min(400px,100%)]">
      <form
        className="flex flex-col items-center px-9 pb-8 pt-7"
        onSubmit={(e) => {
          e.preventDefault()
          if (interactive && ready && !loading) onSubmit?.()
        }}
      >
        <SalesforceLogo />
        <h3 className="mt-3 text-[17px] font-semibold tracking-tight text-black">
          Log in to Salesforce
        </h3>
        <p className="mt-1 text-[12px] text-black/45">
          northbeam.my.salesforce.com
        </p>
        <div className="mt-6 flex w-full flex-col gap-2.5">
          <input
            className={field}
            placeholder="Email"
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            readOnly={!interactive}
            tabIndex={interactive ? 0 : -1}
            autoFocus={interactive}
          />
          <input
            className={field}
            placeholder="Password"
            type="password"
            autoComplete="off"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            readOnly={!interactive}
            tabIndex={interactive ? 0 : -1}
          />
        </div>
        <button
          type="submit"
          tabIndex={interactive ? 0 : -1}
          className={cn(
            "mt-4 flex h-10 w-full items-center justify-center rounded-lg bg-[#2f2f2f] text-[13px] font-medium text-white transition",
            interactive && !ready && "opacity-50",
            interactive && ready && "hover:bg-black",
          )}
        >
          {loading ? <Spinner size={15} /> : "Log in"}
        </button>
        <span className="mt-4 text-[11.5px] text-[#0b5cab]">
          Forgot your password?
        </span>
      </form>
    </BrowserWindow>
  )
}

const ACCOUNTS = [
  ["Northwind Traders", "$184k", "Expanding"],
  ["Globex", "$126k", "Stable"],
  ["Initech", "$98k", "Expanding"],
  ["Umbrella Health", "$240k", "Renewal"],
  ["Soylent", "$62k", "Expanding"],
  ["Hooli", "$310k", "Stable"],
  ["Stark Logistics", "$77k", "Expanding"],
  ["Wayne Biotech", "$143k", "At risk"],
]

function Accounts({ scanning }: { scanning: boolean }) {
  return (
    <BrowserWindow
      url="northbeam.lightning.force.com"
      className="w-[min(620px,100%)]"
    >
      <div className="px-5 pb-4 pt-4">
        <div className="flex items-end justify-between">
          <div>
            <div className="text-[10.5px] font-medium uppercase tracking-wider text-black/40">
              Accounts
            </div>
            <div className="text-[16px] font-semibold tracking-tight text-black">
              My Accounts
            </div>
          </div>
          <div className="text-[11px] text-black/45">
            38 items · Owner: Armand Segall
          </div>
        </div>
        <div className="mt-3 grid grid-cols-[1.6fr_.8fr_.8fr] border-b border-black/[0.08] pb-1.5 text-[10.5px] font-medium text-black/45">
          <span>Account name</span>
          <span>ARR</span>
          <span>Signal</span>
        </div>
        <div className="relative">
          {scanning && (
            <div className="anim-scan pointer-events-none absolute inset-x-0 top-0 h-[34px] rounded-md bg-[#F7953B]/12 ring-1 ring-[#F7953B]/40" />
          )}
          {ACCOUNTS.map(([n, arr, sig]) => (
            <div
              key={n}
              className="relative grid h-[34px] grid-cols-[1.6fr_.8fr_.8fr] items-center border-b border-black/[0.05] text-[12px] text-black/80"
            >
              <span className="font-medium text-[#0b5cab]">{n}</span>
              <span className="tabular-nums">{arr}</span>
              <span
                className={cn(
                  "w-fit rounded px-1.5 py-px text-[10.5px]",
                  sig === "Expanding"
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-black/[0.04] text-black/55",
                )}
              >
                {sig}
              </span>
            </div>
          ))}
        </div>
      </div>
    </BrowserWindow>
  )
}

export function BotCursor({ name, color }: { name: string; color: string }) {
  return (
    <div
      className="anim-botcursor pointer-events-none absolute z-10"
      style={{ left: "40%", top: "40%" }}
    >
      <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
        <path
          d="M3 2l13 6.5-5.6 1.6L8 16 3 2Z"
          fill={color}
          stroke="#fff"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
      <span
        className="ml-3 -mt-0.5 block w-max rounded-full px-2 py-0.5 text-[11px] font-medium text-white shadow-sm"
        style={{ background: color }}
      >
        {name}
      </span>
    </div>
  )
}

export default function ComputerScreen({
  screen,
  interactive = false,
  onSubmit,
  bot,
}: {
  screen: Screen
  interactive?: boolean
  onSubmit?: () => void
  bot: { name: string; color: string }
}) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-[#1f5b8c]">
      <Wallpaper />
      <div className="absolute inset-0 flex items-center justify-center p-4">
        {(screen === "login" || screen === "loading") && (
          <Login
            interactive={interactive}
            loading={screen === "loading"}
            onSubmit={onSubmit}
          />
        )}
        {screen === "accounts" && <Accounts scanning={!interactive} />}
        {screen === "desktop" && (
          <div className="rounded-full bg-white/20 px-4 py-2 text-[13px] font-medium text-white shadow-sm ring-1 ring-white/30 backdrop-blur-md">
            Nothing running right now
          </div>
        )}
      </div>
      {screen === "accounts" && !interactive && (
        <BotCursor name={bot.name} color={bot.color} />
      )}
    </div>
  )
}

/** Renders children at a fixed design size and scales them to fit the container width. */
export function Scaled({
  w,
  h,
  children,
}: {
  w: number
  h: number
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [s, setS] = useState(0.7)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setS(el.clientWidth / w))
    ro.observe(el)
    setS(el.clientWidth / w)
    return () => ro.disconnect()
  }, [w])
  return (
    <div
      ref={ref}
      className="relative w-full overflow-hidden"
      style={{ aspectRatio: `${w} / ${h}` }}
    >
      <div
        className="absolute left-0 top-0"
        style={{
          width: w,
          height: h,
          transform: `scale(${s})`,
          transformOrigin: "0 0",
        }}
      >
        {children}
      </div>
    </div>
  )
}
