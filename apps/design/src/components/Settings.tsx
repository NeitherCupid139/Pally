import { useEffect, useState, type ReactNode } from "react"
import type { AppId, Bot, Prefs } from "../data"
import { APP_USAGE, APPS, MAX_PINS, USER } from "../data"
import { cn } from "../lib"
import Avatar, { AppTile } from "./Avatar"
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Pin,
  Plug,
  Shield,
  Sliders,
  Sparkle,
  Spinner,
  X,
} from "./Icons"

export type SectionId = "account" | "general" | "notifications" | "approvals" | "apps" | "bots"

export interface SettingsProps {
  prefs: Prefs
  setPref: <K extends keyof Prefs>(k: K, v: Prefs[K]) => void
  connections: Record<AppId, boolean>
  setConnection: (app: AppId, on: boolean) => void
  bots: Bot[]
  onTogglePin: (id: string) => void
  onReplayOnboarding: () => void
}

const SECTIONS: {
  id: Exclude<SectionId, "account">
  label: string
  tint: string
  Icon: typeof Bell
}[] = [
  { id: "general", label: "General", tint: "#8E8E93", Icon: Sliders },
  { id: "notifications", label: "Notifications", tint: "#FF3B30", Icon: Bell },
  {
    id: "approvals",
    label: "Approvals & safety",
    tint: "#22A355",
    Icon: Shield,
  },
  { id: "apps", label: "Connected apps", tint: "#1F6FF2", Icon: Plug },
  { id: "bots", label: "Bots", tint: "#F7953B", Icon: Sparkle },
]
const label = (id: SectionId) =>
  id === "account" ? "Account" : SECTIONS.find((s) => s.id === id)!.label

/* ---------- primitives ---------- */

function Group({
  title,
  footer,
  children,
}: {
  title?: string
  footer?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="mt-7 first:mt-0">
      {title && (
        <h3 className="mb-2 px-1 text-[13px] font-medium text-black/45">
          {title}
        </h3>
      )}
      <div className="divide-y divide-black/[0.06] overflow-hidden rounded-[18px] bg-[#F4F4F1]">
        {children}
      </div>
      {footer && (
        <p className="mt-2 px-1 text-[12.5px] leading-[1.45] text-black/45">
          {footer}
        </p>
      )}
    </section>
  )
}

function Row({
  icon,
  title,
  sub,
  right,
  onClick,
  below,
}: {
  icon?: ReactNode
  title: ReactNode
  sub?: ReactNode
  right?: ReactNode
  onClick?: () => void
  below?: ReactNode
}) {
  const body = (
    <>
      <div className="flex min-h-[54px] items-center gap-3 px-4 py-2.5">
        {icon}
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15.5px]">{title}</div>
          {sub && (
            <div className="mt-0.5 text-[13px] leading-snug text-black/50">
              {sub}
            </div>
          )}
        </div>
        {right}
      </div>
      {below && <div className="px-4 pb-3.5">{below}</div>}
    </>
  )
  return onClick ? (
    <button
      onClick={onClick}
      className="block w-full text-left transition hover:bg-black/[0.025] active:bg-black/[0.05]"
    >
      {body}
    </button>
  ) : (
    <div>{body}</div>
  )
}

function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-[28px] w-[46px] shrink-0 rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-black/30",
        checked ? "bg-[#22A355]" : "bg-black/15",
      )}
    >
      <span
        className={cn(
          "absolute top-[3px] size-[22px] rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,.18)] transition-[left] duration-200",
          checked ? "left-[21px]" : "left-[3px]",
        )}
      />
    </button>
  )
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: [T, string][]
  onChange: (v: T) => void
}) {
  return (
    <div className="flex rounded-[11px] bg-black/[0.06] p-[3px]">
      {options.map(([v, l]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          className={cn(
            "h-8 flex-1 rounded-[9px] px-2 text-[13.5px] font-medium transition",
            v === value
              ? "bg-white text-black shadow-[0_1px_3px_rgba(0,0,0,.12)]"
              : "text-black/55 hover:text-black",
          )}
        >
          {l}
        </button>
      ))}
    </div>
  )
}

function Tile({ tint, children }: { tint: string; children: ReactNode }) {
  return (
    <span
      className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px] text-white"
      style={{ background: tint }}
    >
      {children}
    </span>
  )
}

function Initials({ size }: { size: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#d9d6cf] to-[#b9b4aa] font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {USER.initials}
    </span>
  )
}

/* ---------- sections ---------- */

function AppRow({
  app,
  on,
  setConnection,
}: {
  app: AppId
  on: boolean
  setConnection: SettingsProps["setConnection"]
}) {
  const [busy, setBusy] = useState(false)
  useEffect(() => setBusy(false), [on])
  return (
    <Row
      icon={<AppTile app={app} size={30} />}
      title={APPS[app].name}
      sub={on ? `Used by ${APP_USAGE[app]}` : "Not connected"}
      right={
        <button
          disabled={busy}
          onClick={() => {
            if (on) return setConnection(app, false)
            setBusy(true)
            setTimeout(() => setConnection(app, true), 900)
          }}
          className={cn(
            "flex h-8 min-w-[92px] shrink-0 items-center justify-center rounded-full px-3.5 text-[13.5px] font-medium transition",
            on
              ? "bg-white text-black/70 shadow-[inset_0_0_0_1px_rgba(0,0,0,.1)] hover:text-[#E5372B]"
              : "bg-[#141414] text-white hover:bg-black",
          )}
        >
          {busy ? <Spinner size={14} /> : on ? "Disconnect" : "Connect"}
        </button>
      }
    />
  )
}

export function SectionBody({ id, p }: { id: SectionId; p: SettingsProps }) {
  const { prefs, setPref } = p
  switch (id) {
    case "account":
      return (
        <>
          <div className="flex flex-col items-center pb-2 pt-2 text-center">
            <Initials size={84} />
            <div className="mt-3 text-[21px] font-semibold tracking-tight">
              {USER.name}
            </div>
            <div className="text-[14.5px] text-black/50">{USER.email}</div>
          </div>
          <Group title="Profile">
            <Row
              title="Name"
              right={
                <span className="text-[15px] text-black/50">{USER.name}</span>
              }
            />
            <Row
              title="Email"
              right={
                <span className="truncate text-[15px] text-black/50">
                  {USER.email}
                </span>
              }
            />
            <Row
              title="Time zone"
              right={
                <span className="text-[15px] text-black/50">Pacific (PT)</span>
              }
            />
          </Group>
          <Group title="Plan" footer="Usage resets on Nov 1.">
            <Row
              title="Pro"
              sub="$40 / month · billed yearly"
              right={
                <span className="rounded-full bg-[#141414] px-2.5 py-1 text-[12px] font-medium text-white">
                  Current
                </span>
              }
            />
            <Row
              title="Bots"
              right={
                <span className="text-[14px] tabular-nums text-black/50">
                  {p.bots.length} of 10
                </span>
              }
              below={<Meter value={p.bots.length / 10} />}
            />
            <Row
              title="Computer hours"
              right={
                <span className="text-[14px] tabular-nums text-black/50">
                  38 of 100
                </span>
              }
              below={<Meter value={0.38} />}
            />
          </Group>
        </>
      )
    case "general":
      return (
        <>
          <Group title="Messages">
            <Row
              title="Send with Enter"
              sub={
                prefs.enterToSend
                  ? "Shift + Enter adds a new line"
                  : "⌘ + Enter sends, Enter adds a new line"
              }
              right={
                <Switch
                  label="Send with Enter"
                  checked={prefs.enterToSend}
                  onChange={(v) => setPref("enterToSend", v)}
                />
              }
            />
            <Row
              title="Sound effects"
              sub="A soft chime when a bot replies"
              right={
                <Switch
                  label="Sound effects"
                  checked={prefs.sounds}
                  onChange={(v) => setPref("sounds", v)}
                />
              }
            />
          </Group>
          <Group title="Language & region">
            <Row
              title="Language"
              right={<span className="text-[15px] text-black/50">English</span>}
            />
            <Row
              title="Bots reply in"
              right={
                <span className="text-[15px] text-black/50">
                  Your writing voice
                </span>
              }
            />
          </Group>
          <Group title="Help">
            <Row
              title="Replay onboarding"
              sub="See the intro and set up a new bot again"
              onClick={p.onReplayOnboarding}
              right={<ChevronRight size={17} className="text-black/30" />}
            />
          </Group>
        </>
      )
    case "notifications":
      return (
        <>
          <Group
            title="Notify me when"
            footer="Bots always wait for you when they need a sign-in or approval. Notifications just make sure you know."
          >
            <Row
              title="A bot needs me"
              sub="Sign-ins, approvals, and questions"
              right={
                <Switch
                  label="A bot needs me"
                  checked={prefs.notifyNeeds}
                  onChange={(v) => setPref("notifyNeeds", v)}
                />
              }
            />
            <Row
              title="A task finishes"
              sub="With a short summary of what happened"
              right={
                <Switch
                  label="A task finishes"
                  checked={prefs.notifyDone}
                  onChange={(v) => setPref("notifyDone", v)}
                />
              }
            />
          </Group>
          <Group title="Daily digest">
            <Row
              title="Everything your bots did, in one message"
              below={
                <Segmented
                  value={prefs.digest}
                  onChange={(v) => setPref("digest", v)}
                  options={[
                    ["off", "Off"],
                    ["8am", "8:00 AM"],
                    ["6pm", "6:00 PM"],
                  ]}
                />
              }
            />
          </Group>
          <Group>
            <Row
              title="Quiet hours"
              sub="10:00 PM – 7:00 AM. Bots keep working, but hold pings."
              right={
                <Switch
                  label="Quiet hours"
                  checked={prefs.quietHours}
                  onChange={(v) => setPref("quietHours", v)}
                />
              }
            />
          </Group>
        </>
      )
    case "approvals":
      return (
        <>
          <Group title="Sending email and messages">
            <Row
              title="Ask before sending"
              below={
                <Segmented
                  value={prefs.approvalEmail}
                  onChange={(v) => setPref("approvalEmail", v)}
                  options={[
                    ["always", "Always"],
                    ["new", "New contacts"],
                    ["never", "Never"],
                  ]}
                />
              }
            />
            <Row
              title="Undo window"
              sub="Time you have to pull a message back after it's approved"
              below={
                <Segmented
                  value={prefs.undoWindow}
                  onChange={(v) => setPref("undoWindow", v)}
                  options={[
                    ["off", "Off"],
                    ["30s", "30 sec"],
                    ["10m", "10 min"],
                  ]}
                />
              }
            />
          </Group>
          <Group
            title="Spending"
            footer="Anything above this limit always waits for your OK."
          >
            <Row
              title="Spend without asking"
              below={
                <Segmented
                  value={prefs.spendLimit}
                  onChange={(v) => setPref("spendLimit", v)}
                  options={[
                    ["0", "Never"],
                    ["100", "Up to $100"],
                    ["500", "Up to $500"],
                  ]}
                />
              }
            />
          </Group>
          <Group
            title="Signing in"
            footer="When off, bots hand you the computer to sign in yourself. They never see what you type."
          >
            <Row
              title="Use saved passwords"
              sub="Let bots sign in to connected apps on their own"
              right={
                <Switch
                  label="Use saved passwords"
                  checked={prefs.autoSignIn}
                  onChange={(v) => setPref("autoSignIn", v)}
                />
              }
            />
          </Group>
        </>
      )
    case "apps": {
      const ids = Object.keys(APPS) as AppId[]
      const on = ids.filter((a) => p.connections[a])
      const off = ids.filter((a) => !p.connections[a])
      return (
        <>
          <Group title={`Connected · ${on.length}`}>
            {on.map((a) => (
              <AppRow key={a} app={a} on setConnection={p.setConnection} />
            ))}
          </Group>
          {off.length > 0 && (
            <Group
              title="Available"
              footer="Connecting opens a sign-in on your bot's computer. Your password never leaves it."
            >
              {off.map((a) => (
                <AppRow
                  key={a}
                  app={a}
                  on={false}
                  setConnection={p.setConnection}
                />
              ))}
            </Group>
          )}
        </>
      )
    }
    case "bots": {
      const pinCount = p.bots.filter((b) => b.pinned).length
      return (
        <Group
          title={`Your bots · ${p.bots.length}`}
          footer={`Pinned bots stay at the top of your list. Up to ${MAX_PINS}.`}
        >
          {p.bots.map((b) => {
            const disabled = !b.pinned && pinCount >= MAX_PINS
            return (
              <Row
                key={b.id}
                icon={<Avatar look={b} members={b.members} size={32} />}
                title={b.name}
                sub={
                  b.members
                    ? b.members.map((m) => m.name).join(", ")
                    : `Last active ${b.time}`
                }
                right={
                  <button
                    disabled={disabled}
                    onClick={() => p.onTogglePin(b.id)}
                    className={cn(
                      "flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-medium transition disabled:opacity-35",
                      b.pinned
                        ? "bg-[#141414] text-white"
                        : "bg-white text-black/65 shadow-[inset_0_0_0_1px_rgba(0,0,0,.1)] hover:text-black",
                    )}
                  >
                    <Pin size={14} />
                    {b.pinned ? "Pinned" : "Pin"}
                  </button>
                }
              />
            )
          })}
        </Group>
      )
    }
  }
}

function Meter({ value }: { value: number }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-black/[0.07]">
      <div
        className="h-full rounded-full bg-[#141414]"
        style={{ width: `${Math.min(100, value * 100)}%` }}
      />
    </div>
  )
}

function summary(id: SectionId, p: SettingsProps) {
  if (id === "apps")
    return `${Object.values(p.connections).filter(Boolean).length} connected`
  if (id === "bots") return `${p.bots.filter((b) => b.pinned).length} pinned`
  if (id === "notifications")
    return p.prefs.notifyNeeds || p.prefs.notifyDone ? "On" : "Off"
  if (id === "approvals")
    return p.prefs.approvalEmail === "always"
      ? "Always ask"
      : p.prefs.approvalEmail === "new"
        ? "New contacts"
        : "Relaxed"
  return ""
}

/* ---------- desktop dialog ---------- */

export function SettingsDialog({
  onClose,
  ...p
}: SettingsProps & { onClose: () => void }) {
  const [sec, setSec] = useState<SectionId>("general")
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", k)
    return () => window.removeEventListener("keydown", k)
  }, [onClose])
  const navItem = (active: boolean) =>
    cn(
      "flex w-full items-center gap-3 rounded-[12px] px-2.5 py-2 text-left text-[14.5px] transition",
      active ? "bg-black/[0.06] font-medium" : "hover:bg-black/[0.03]",
    )
  return (
    <div
      className="fixed inset-0 z-50 hidden items-center justify-center p-8 md:flex"
      role="dialog"
      aria-modal
      aria-label="Settings"
    >
      <div
        className="anim-fade absolute inset-0 bg-black/35 backdrop-blur-[3px]"
        onClick={onClose}
      />
      <div className="anim-sheet relative flex h-[min(660px,100%)] w-full max-w-[880px] overflow-hidden rounded-[26px] bg-white shadow-[0_40px_120px_-20px_rgba(0,0,0,.45)]">
        <nav className="flex w-[240px] shrink-0 flex-col border-r border-black/[0.06] bg-[#FAFAF9] p-3">
          <div className="px-2.5 pb-3 pt-2 text-[13px] font-medium text-black/40">
            Settings
          </div>
          <button
            onClick={() => setSec("account")}
            className={cn(navItem(sec === "account"), "mb-2 py-2.5")}
          >
            <Initials size={34} />
            <span className="min-w-0">
              <span className="block truncate text-[14.5px] font-medium">
                {USER.name}
              </span>
              <span className="block truncate text-[12.5px] font-normal text-black/45">
                Pro plan
              </span>
            </span>
          </button>
          {SECTIONS.map(({ id, label, tint, Icon }) => (
            <button
              key={id}
              onClick={() => setSec(id)}
              className={navItem(sec === id)}
            >
              <Tile tint={tint}>
                <Icon size={16} strokeWidth={2} />
              </Tile>
              {label}
            </button>
          ))}
          <div className="mt-auto px-2.5 pb-1 text-[12px] text-black/30">
            Bots 1.4.0
          </div>
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-[64px] shrink-0 items-center justify-between pl-8 pr-4">
            <h2 className="text-[20px] font-semibold tracking-[-0.015em]">
              {label(sec)}
            </h2>
            <button
              onClick={onClose}
              className="flex size-9 items-center justify-center rounded-full text-black/50 transition hover:bg-black/5 hover:text-black"
              aria-label="Close settings"
            >
              <X size={19} />
            </button>
          </header>
          <div
            key={sec}
            className="anim-fade flex-1 overflow-y-auto px-8 pb-10 pt-1"
          >
            <SectionBody id={sec} p={p} />
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------- mobile page ---------- */

export function SettingsPage(p: SettingsProps) {
  const [sec, setSec] = useState<SectionId | null>(null)
  const pad = "pb-[calc(env(safe-area-inset-bottom)_+_96px)]"

  if (sec) {
    return (
      <div
        key={sec}
        className="anim-slide flex min-w-0 flex-1 flex-col bg-white md:hidden"
      >
        <header className="shrink-0 border-b border-black/[0.06] bg-white/85 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
          <div className="relative flex h-14 items-center px-2">
            <button
              onClick={() => setSec(null)}
              className="z-[1] flex h-10 items-center gap-0.5 rounded-full pl-1 pr-3 text-[16px] text-black/70 active:bg-black/5"
            >
              <ChevronLeft size={24} strokeWidth={2} />
              Settings
            </button>
            <h2 className="absolute inset-x-0 text-center text-[16.5px] font-semibold tracking-tight">
              {label(sec)}
            </h2>
          </div>
        </header>
        <div className={cn("flex-1 overflow-y-auto px-4 pt-5", pad)}>
          <SectionBody id={sec} p={p} />
        </div>
      </div>
    )
  }

  return (
    <div
      className={cn(
        "flex min-w-0 flex-1 flex-col overflow-y-auto bg-white px-4 md:hidden",
        pad,
      )}
    >
      <h1 className="px-1 pt-[max(env(safe-area-inset-top),18px)] text-[34px] font-semibold leading-tight tracking-[-0.02em]">
        Settings
      </h1>
      <button
        onClick={() => setSec("account")}
        className="mt-4 flex items-center gap-3.5 rounded-[20px] bg-[#F4F4F1] p-4 text-left active:bg-black/[0.07]"
      >
        <Initials size={58} />
        <span className="min-w-0 flex-1">
          <span className="block text-[18px] font-semibold tracking-tight">
            {USER.name}
          </span>
          <span className="block truncate text-[14px] text-black/50">
            {USER.email} · Pro
          </span>
        </span>
        <ChevronRight size={18} className="text-black/30" />
      </button>
      <div className="mt-6">
        <Group>
          {SECTIONS.map(({ id, label, tint, Icon }) => (
            <Row
              key={id}
              onClick={() => setSec(id)}
              icon={
                <Tile tint={tint}>
                  <Icon size={16} strokeWidth={2} />
                </Tile>
              }
              title={label}
              right={
                <span className="flex items-center gap-1.5 text-[14.5px] text-black/40">
                  {summary(id, p)}
                  <ChevronRight size={17} className="text-black/30" />
                </span>
              }
            />
          ))}
        </Group>
      </div>
      <p className="mt-8 text-center text-[12.5px] text-black/30">Bots 1.4.0</p>
    </div>
  )
}
