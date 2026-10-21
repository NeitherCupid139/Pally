import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import type { AppId, Look } from "../data"
import {
  APP_SCOPES,
  APPS,
  COLORS,
  INITIAL_BOTS,
  INITIAL_CONNECTIONS,
  TEMPLATES,
} from "../data"
import { cn, sleep } from "../lib"
import Avatar, { AppTile } from "./Avatar"
import ComputerScreen, { Scaled, Wallpaper } from "./ComputerScreen"
import {
  Chat,
  Check,
  ChevronLeft,
  Lock,
  Monitor,
  Plus,
  Shield,
  Spinner,
} from "./Icons"

export interface OnboardingResult {
  apps: AppId[]
  bot?: Look & { name: string; desc: string }
}

// Salesforce is left out so the Sales Outbound demo can still ask you to sign in.
export const CHOICES: AppId[] = [
  "gmail",
  "calendar",
  "slack",
  "linkedin",
  "hex",
  "notion",
  "ramp",
]
const DEFAULT_APPS = CHOICES.filter((a) => INITIAL_CONNECTIONS[a])
const look = (id: string) => INITIAL_BOTS.find((b) => b.id === id)!
const STEPS = 4

/** Scales a fixed-size composition to fit (contain) its container. */
function Fit({ w, h, children }: { w: number; h: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [s, setS] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const f = () =>
      setS(
        Math.max(
          0,
          Math.min((el.clientWidth - 24) / w, (el.clientHeight - 24) / h, 1.35),
        ),
      )
    f()
    const ro = new ResizeObserver(f)
    ro.observe(el)
    return () => ro.disconnect()
  }, [w, h])
  return (
    <div
      ref={ref}
      className="absolute inset-0 flex items-center justify-center"
    >
      <div
        className="relative shrink-0"
        style={{ width: w, height: h, transform: `scale(${s})` }}
      >
        {children}
      </div>
    </div>
  )
}

function Float({
  x,
  y,
  d = 0,
  children,
}: {
  x: number
  y: number
  d?: number
  children: ReactNode
}) {
  return (
    <div className="absolute" style={{ left: x, top: y }}>
      <div
        className="anim-float"
        style={{
          animationDelay: `${d}ms`,
          animationDuration: `${4600 + (d % 1400)}ms`,
        }}
      >
        {children}
      </div>
    </div>
  )
}

function Glass({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        "rounded-[18px] bg-white/90 shadow-[0_20px_50px_-18px_rgba(40,10,0,.55),0_0_0_0.5px_rgba(0,0,0,.08)] backdrop-blur-xl",
        className,
      )}
    >
      {children}
    </div>
  )
}

function Visual({
  step,
  apps,
  bot,
}: {
  step: number
  apps: AppId[]
  bot: Look & { name: string; desc: string }
}) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-[#1f5b8c]">
      <Wallpaper />
      <div key={step} className="anim-fade absolute inset-0">
        {step === 0 && (
          <Fit w={440} h={460}>
            <Float x={40} y={50} d={0}>
              <Avatar look={look("sales")} size={104} />
            </Float>
            <Float x={300} y={20} d={700}>
              <Avatar look={look("chief")} size={78} />
            </Float>
            <Float x={196} y={150} d={1300}>
              <Avatar look={look("talent")} size={58} />
            </Float>
            <Float x={290} y={200} d={400}>
              <Avatar look={look("inbox")} size={96} />
            </Float>
            <Float x={56} y={250} d={1000}>
              <Avatar look={look("account")} size={76} />
            </Float>
            <Float x={330} y={340} d={1700}>
              <Avatar look={look("expense")} size={62} />
            </Float>
            <Float x={150} y={62} d={250}>
              <Glass className="flex items-center gap-2 px-3 py-2 text-[13px] font-medium">
                <span className="flex size-4 items-center justify-center rounded-full bg-[#22A355] text-white">
                  <Check size={10} strokeWidth={3} />
                </span>
                11 sequences drafted
              </Glass>
            </Float>
            <Float x={40} y={370} d={900}>
              <Glass className="max-w-[240px] px-3.5 py-2.5 text-[13px] leading-snug text-black/75">
                inbox at zero. 5 drafts parked for you.
              </Glass>
            </Float>
          </Fit>
        )}

        {step === 1 && (
          <Fit w={440} h={470}>
            <div className="anim-msg absolute right-4 top-2 w-[290px] rounded-[20px] bg-[#141414] px-4 py-3 text-[14px] leading-[1.45] text-white shadow-[0_20px_50px_-18px_rgba(0,0,0,.6)]">
              Find accounts showing expansion signals. Draft outreach in my
              voice.
            </div>
            <div
              className="anim-msg absolute left-2 top-[104px] w-[320px]"
              style={{ animationDelay: "120ms" }}
            >
              <Glass className="p-3">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[14px] font-semibold">Computer</span>
                  <span className="flex items-center gap-1.5 rounded-full bg-[#FBEBDD] px-2 py-0.5 text-[11.5px] font-medium text-[#B4520F]">
                    <span className="size-1.5 rounded-full bg-[#D9640F]" />
                    You're in control
                  </span>
                </div>
                <div className="mt-2 overflow-hidden rounded-[12px]">
                  <Scaled w={800} h={500}>
                    <div className="pointer-events-none absolute inset-0">
                      <ComputerScreen screen="login" bot={look("sales")} />
                    </div>
                  </Scaled>
                </div>
              </Glass>
            </div>
            <div
              className="anim-msg absolute bottom-2 right-3 w-[270px]"
              style={{ animationDelay: "240ms" }}
            >
              <Glass className="p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-black/45">
                    Approval
                  </span>
                  <span className="flex items-center gap-1.5 rounded-full bg-[#FBEBDD] px-2 py-0.5 text-[11.5px] font-medium text-[#B4520F]">
                    <span className="size-1.5 rounded-full bg-[#D9640F]" />
                    Needs your OK
                  </span>
                </div>
                <div className="mt-1 text-[15px] font-semibold tracking-tight">
                  11 sequences ready
                </div>
                <div className="mt-2.5 flex gap-1.5">
                  <span className="rounded-full bg-[#141414] px-3 py-1.5 text-[12.5px] font-medium text-white">
                    Approve
                  </span>
                  <span className="rounded-full bg-white px-3 py-1.5 text-[12.5px] font-medium shadow-[inset_0_0_0_1px_rgba(0,0,0,.1)]">
                    Not yet
                  </span>
                </div>
              </Glass>
            </div>
          </Fit>
        )}

        {step === 2 && (
          <Fit w={440} h={440}>
            <svg
              className="absolute inset-0"
              width="440"
              height="440"
              aria-hidden
            >
              {CHOICES.map((a, i) => {
                const t = (i / CHOICES.length) * Math.PI * 2 - Math.PI / 2
                const on = apps.includes(a)
                return (
                  <line
                    key={a}
                    x1="220"
                    y1="220"
                    x2={220 + Math.cos(t) * 158}
                    y2={220 + Math.sin(t) * 158}
                    stroke="white"
                    strokeOpacity={on ? 0.85 : 0.2}
                    strokeWidth={on ? 2 : 1.5}
                    strokeDasharray={on ? "0" : "4 6"}
                    className="transition-all duration-300"
                  />
                )
              })}
            </svg>
            <div className="absolute left-1/2 top-1/2 flex size-[120px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow-[0_20px_50px_-18px_rgba(40,10,0,.6)] backdrop-blur-xl">
              <Avatar look={look("sales")} size={70} />
            </div>
            {CHOICES.map((a, i) => {
              const t = (i / CHOICES.length) * Math.PI * 2 - Math.PI / 2
              const on = apps.includes(a)
              return (
                <div
                  key={a}
                  className={cn(
                    "absolute flex size-[64px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[20px] bg-white shadow-[0_14px_30px_-12px_rgba(40,10,0,.55)] transition duration-300",
                    on ? "scale-100 opacity-100" : "scale-90 opacity-50",
                  )}
                  style={{
                    left: 220 + Math.cos(t) * 158,
                    top: 220 + Math.sin(t) * 158,
                  }}
                >
                  <AppTile app={a} size={40} />
                  {on && (
                    <span className="anim-pop absolute -right-1.5 -top-1.5 flex size-[22px] items-center justify-center rounded-full bg-[#22A355] text-white ring-[3px] ring-white">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  )}
                </div>
              )
            })}
          </Fit>
        )}

        {step === 3 && (
          <Fit w={420} h={420}>
            <div className="absolute left-1/2 top-[40px] -translate-x-1/2">
              <div className="absolute inset-0 scale-150 rounded-full bg-white/40 blur-3xl" />
              <div className="anim-float relative">
                <Avatar look={bot} size={148} />
              </div>
            </div>
            <div className="absolute left-1/2 top-[214px] -translate-x-1/2">
              <Glass className="whitespace-nowrap rounded-full px-4 py-1.5 text-[16px] font-semibold tracking-tight">
                {bot.name || "Your bot"}
              </Glass>
            </div>
            <div className="absolute left-1/2 top-[278px] w-[330px] -translate-x-1/2">
              <Glass className="rounded-[22px] px-4 py-3 text-[14.5px] leading-[1.45] text-black/80">
                Hi, I'm {bot.name || "your new bot"}.{" "}
                {bot.desc
                  ? "I'll take care of that and check in when I need you."
                  : "What should I take off your plate?"}
              </Glass>
            </div>
          </Fit>
        )}
      </div>
    </div>
  )
}

const HOW = [
  {
    Icon: Chat,
    title: "Tell it what to do",
    body: "Describe the job in plain words, like you would to a teammate.",
  },
  {
    Icon: Monitor,
    title: "It works on its own computer",
    body: "It signs in to your apps, researches, and drafts. Watch live or take over anytime.",
  },
  {
    Icon: Shield,
    title: "Nothing ships without your OK",
    body: "Sends, payments, and sign-ins wait for you. Then you get a clear report.",
  },
]

export default function Onboarding({
  onFinish,
}: {
  onFinish: (r: OnboardingResult) => void
}) {
  const [step, setStep] = useState(0)
  const [apps, setApps] = useState<AppId[]>(DEFAULT_APPS)
  const [connecting, setConnecting] = useState(false)
  const [tpl, setTpl] = useState<number>(0)
  const [name, setName] = useState(TEMPLATES[0].name)
  const [desc, setDesc] = useState(TEMPLATES[0].desc)
  const [lk, setLk] = useState<Look>({
    color: TEMPLATES[0].color,
    shape: TEMPLATES[0].shape,
    face: TEMPLATES[0].face,
  })

  const bot = { ...lk, name: name.trim(), desc: desc.trim() }
  const toggle = (a: AppId) =>
    setApps((x) => (x.includes(a) ? x.filter((y) => y !== a) : [...x, a]))

  const next = async () => {
    if (connecting) return
    if (step === 2) {
      setConnecting(true)
      await sleep(apps.length ? 1000 : 0)
      setConnecting(false)
    }
    if (step === STEPS - 1) {
      if (!bot.name) return
      onFinish({ apps, bot })
      return
    }
    setStep((s) => s + 1)
  }
  const skip = () => onFinish({ apps: step >= 2 ? apps : DEFAULT_APPS })

  const pickTemplate = (i: number) => {
    setTpl(i)
    if (i < TEMPLATES.length) {
      const t = TEMPLATES[i]
      setName(t.name)
      setDesc(t.desc)
      setLk({ color: t.color, shape: t.shape, face: t.face })
    } else {
      setName("")
      setDesc("")
      setLk({ color: "#E8467C", shape: "round", face: "dots" })
    }
  }

  const primary =
    step === 0
      ? "Get started"
      : step === 1
        ? "Continue"
        : step === 2
          ? connecting
            ? "Connecting…"
            : apps.length
              ? `Connect ${apps.length} app${apps.length > 1 ? "s" : ""}`
              : "Continue without apps"
          : bot.name
            ? `Create ${bot.name}`
            : "Name your bot"

  return (
    <div className="flex h-dvh w-full bg-[#ECEBE8] text-[#141414] md:p-3 lg:p-5">
      <div className="flex w-full overflow-hidden bg-white md:rounded-[22px] md:shadow-[0_0_0_0.5px_rgba(0,0,0,.12),0_24px_70px_-24px_rgba(0,0,0,.25)]">
        {/* Desktop visual */}
        <div className="relative hidden w-[46%] max-w-[680px] shrink-0 md:block">
          <Visual step={step} apps={apps} bot={bot} />
          <div className="absolute left-5 top-5 flex gap-2">
            <span className="size-3 rounded-full bg-[#FF5F57] ring-[0.5px] ring-black/20" />
            <span className="size-3 rounded-full bg-[#FEBC2E] ring-[0.5px] ring-black/20" />
            <span className="size-3 rounded-full bg-[#28C840] ring-[0.5px] ring-black/20" />
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="shrink-0 pt-[env(safe-area-inset-top)]">
            <div className="mx-auto flex h-14 w-full max-w-[520px] items-center gap-3 px-3 md:h-[68px] md:px-6">
              <button
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className={cn(
                  "flex size-10 items-center justify-center rounded-full text-black/60 transition hover:bg-black/5 hover:text-black",
                  step === 0 && "invisible",
                )}
                aria-label="Back"
              >
                <ChevronLeft size={24} strokeWidth={2} />
              </button>
              <div
                className="mx-auto flex w-full max-w-[180px] gap-1.5"
                aria-label={`Step ${step + 1} of ${STEPS}`}
              >
                {Array.from({ length: STEPS }).map((_, i) => (
                  <span
                    key={i}
                    className="h-1 flex-1 overflow-hidden rounded-full bg-black/10"
                  >
                    <span
                      className="block h-full rounded-full bg-[#141414] transition-[width] duration-500 ease-out"
                      style={{ width: i <= step ? "100%" : "0%" }}
                    />
                  </span>
                ))}
              </div>
              <button
                onClick={skip}
                className={cn(
                  "h-10 rounded-full px-3 text-[15px] font-medium text-black/45 transition hover:text-black",
                  step === STEPS - 1 && "invisible",
                )}
              >
                Skip
              </button>
            </div>
          </header>

          <div className="flex-1 overflow-y-auto">
            {step < 2 && (
              <div className="relative mx-4 mt-1 h-[40dvh] min-h-[250px] overflow-hidden rounded-[28px] md:hidden">
                <Visual step={step} apps={apps} bot={bot} />
              </div>
            )}
            <div
              key={step}
              className="anim-msg mx-auto flex min-h-full w-full max-w-[460px] flex-col px-6 pb-6 pt-7 md:min-h-[calc(100%-8px)] md:justify-center md:px-6 md:py-10"
            >
              {step === 0 && (
                <>
                  <div className="text-[12.5px] font-semibold uppercase tracking-[0.16em] text-black/35">
                    Welcome to Bots
                  </div>
                  <h1 className="mt-3 text-[36px] font-semibold leading-[1.04] tracking-[-0.035em] md:text-[48px]">
                    Hand off the work.
                    <br />
                    <span className="text-black/30">Keep the say.</span>
                  </h1>
                  <p className="mt-4 text-[16.5px] leading-[1.55] text-black/60">
                    Create bots that sign in to your apps, do the busywork on
                    their own computer, and check with you before anything
                    important happens.
                  </p>
                </>
              )}

              {step === 1 && (
                <>
                  <h1 className="text-[30px] font-semibold leading-[1.1] tracking-[-0.03em] md:text-[36px]">
                    How it works
                  </h1>
                  <ol className="mt-6 flex flex-col gap-5">
                    {HOW.map(({ Icon, title, body }, i) => (
                      <li
                        key={title}
                        className="anim-msg flex gap-4"
                        style={{ animationDelay: `${i * 90}ms` }}
                      >
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-[#F4F4F1]">
                          <Icon size={21} />
                        </span>
                        <span>
                          <span className="block text-[16.5px] font-semibold tracking-[-0.01em]">
                            {title}
                          </span>
                          <span className="mt-0.5 block text-[15px] leading-[1.5] text-black/55">
                            {body}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ol>
                </>
              )}

              {step === 2 && (
                <>
                  <h1 className="text-[30px] font-semibold leading-[1.1] tracking-[-0.03em] md:text-[36px]">
                    Connect your apps
                  </h1>
                  <p className="mt-2 text-[15.5px] leading-[1.5] text-black/55">
                    Pick what your bots can use. You can change this anytime in
                    Settings.
                  </p>
                  <div className="mt-5 grid grid-cols-2 gap-2">
                    {CHOICES.map((a) => {
                      const on = apps.includes(a)
                      return (
                        <button
                          key={a}
                          onClick={() => toggle(a)}
                          aria-pressed={on}
                          className={cn(
                            "relative flex flex-col items-start gap-2.5 rounded-[18px] p-3.5 text-left transition active:scale-[0.98]",
                            on
                              ? "bg-[#F4F4F1] shadow-[inset_0_0_0_1.5px_#141414]"
                              : "bg-white shadow-[inset_0_0_0_1px_rgba(0,0,0,.09)] hover:bg-[#fafafa]",
                          )}
                        >
                          <AppTile app={a} size={32} />
                          <span className="min-w-0">
                            <span className="block text-[15px] font-medium">
                              {APPS[a].name}
                            </span>
                            <span className="mt-0.5 block text-[12.5px] leading-snug text-black/45">
                              {APP_SCOPES[a]}
                            </span>
                          </span>
                          <span
                            className={cn(
                              "absolute right-3 top-3 flex size-[22px] items-center justify-center rounded-full transition",
                              on
                                ? "bg-[#141414] text-white"
                                : "shadow-[inset_0_0_0_1.5px_rgba(0,0,0,.18)]",
                            )}
                          >
                            {on && <Check size={12} strokeWidth={3} />}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                  <div className="mt-4 flex items-start gap-2 text-[13px] leading-snug text-black/45">
                    <Lock size={15} className="mt-px shrink-0" />
                    Bots sign in on their own computer. Your passwords never
                    leave it.
                  </div>
                </>
              )}

              {step === 3 && (
                <>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h1 className="text-[30px] font-semibold leading-[1.1] tracking-[-0.03em] md:text-[36px]">
                        Create your first bot
                      </h1>
                      <p className="mt-2 text-[15.5px] leading-[1.5] text-black/55">
                        Start from a template or make your own.
                      </p>
                    </div>
                    <span className="md:hidden">
                      <Avatar look={lk} size={56} />
                    </span>
                  </div>
                  <div className="mt-5 flex flex-col gap-2" role="radiogroup">
                    {[...TEMPLATES, null].map((t, i) => {
                      const on = tpl === i
                      return (
                        <button
                          key={t?.name ?? "custom"}
                          role="radio"
                          aria-checked={on}
                          onClick={() => pickTemplate(i)}
                          className={cn(
                            "flex items-center gap-3 rounded-[18px] p-3 text-left transition",
                            on
                              ? "bg-[#F4F4F1] shadow-[inset_0_0_0_1.5px_#141414]"
                              : "shadow-[inset_0_0_0_1px_rgba(0,0,0,.09)] hover:bg-[#fafafa]",
                          )}
                        >
                          {t ? (
                            <Avatar look={t} size={38} />
                          ) : (
                            <span className="flex size-[38px] items-center justify-center rounded-full border-[1.5px] border-dashed border-black/25 text-black/45">
                              <Plus size={18} />
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block text-[15px] font-medium">
                              {t?.name ?? "Start from scratch"}
                            </span>
                            <span className="block truncate text-[13px] text-black/50">
                              {t?.desc ??
                                "Name it and describe the job yourself"}
                            </span>
                          </span>
                        </button>
                      )
                    })}
                  </div>

                  <label className="mt-5 block">
                    <span className="text-[13.5px] font-medium text-black/55">
                      Name
                    </span>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Research Assistant"
                      className="mt-1.5 h-12 w-full rounded-[14px] bg-black/[0.045] px-4 text-[16px] outline-none transition placeholder:text-black/35 focus:bg-white focus:shadow-[0_0_0_1.5px_#141414]"
                    />
                  </label>
                  {tpl === TEMPLATES.length && (
                    <label className="anim-msg mt-3 block">
                      <span className="text-[13.5px] font-medium text-black/55">
                        What should it do?
                      </span>
                      <textarea
                        value={desc}
                        onChange={(e) => setDesc(e.target.value)}
                        rows={2}
                        placeholder="Describe the job in a sentence"
                        className="mt-1.5 w-full resize-none rounded-[14px] bg-black/[0.045] px-4 py-3 text-[16px] leading-[1.45] outline-none transition placeholder:text-black/35 focus:bg-white focus:shadow-[0_0_0_1.5px_#141414]"
                      />
                    </label>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {COLORS.map((c) => (
                      <button
                        key={c}
                        onClick={() => setLk((l) => ({ ...l, color: c }))}
                        className={cn(
                          "size-7 rounded-full transition",
                          c === lk.color
                            ? "ring-2 ring-black ring-offset-2"
                            : "hover:scale-110",
                        )}
                        style={{ background: c }}
                        aria-label={`Color ${c}`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          <footer className="shrink-0 border-t border-black/[0.05] bg-white px-6 pb-[max(env(safe-area-inset-bottom),16px)] pt-3 md:border-0 md:pb-8">
            <div className="mx-auto flex max-w-[460px] flex-col items-center gap-1">
              <button
                onClick={next}
                disabled={step === STEPS - 1 && !bot.name}
                className="flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-[#141414] text-[16px] font-medium text-white transition hover:bg-black active:scale-[0.99] disabled:opacity-30"
              >
                {connecting && <Spinner size={16} />}
                {primary}
              </button>
              {step === STEPS - 1 && (
                <button
                  onClick={() => onFinish({ apps })}
                  className="h-10 px-4 text-[14.5px] font-medium text-black/45 transition hover:text-black"
                >
                  Skip for now
                </button>
              )}
            </div>
          </footer>
        </div>
      </div>
    </div>
  )
}
