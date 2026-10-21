import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from "react"
import type { Bot, Message } from "../data"
import { MAX_PINS, USER } from "../data"
import { cn, useIsDesktop } from "../lib"
import Avatar from "./Avatar"
import {
  Dot,
  Home,
  More,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  Trash,
  X,
} from "./Icons"
import { GlassButton } from "./ui"

export function preview(m?: Message): string {
  if (!m) return ""
  switch (m.kind) {
    case "user":
      return `You: ${m.text || m.attachment || ""}`
    case "bot":
    case "system":
      return m.text
    case "computer":
      return m.status === "control" ? "Waiting for you to sign in" : m.task
    case "progress":
      return m.title
    case "approval":
      return m.status === "pending" ? `Needs your OK: ${m.title}` : m.title
    case "permission":
      return m.status === "pending"
        ? "Asking for access to your apps"
        : "Apps connected"
    case "report":
      return m.title
    case "hotels":
      return m.status === "choosing"
        ? `Needs your pick: ${m.options.length} hotels in ${m.city}`
        : `Booked ${m.options.find((o) => o.id === m.picked)?.name ?? "your hotel"}`
    case "ride":
      return m.status === "choosing"
        ? "Needs your OK: airport pickup"
        : `Ride scheduled · ${m.when}`
    case "pr":
      return m.status === "open"
        ? `Needs your OK: merge PR #${m.number}`
        : `Merged #${m.number} ${m.title}`
    case "deploy":
      return m.live
        ? `${m.worker} is live on Cloudflare`
        : `Deploying ${m.worker}…`
  }
}

/** Right-click on desktop, long-press on touch. Returns per-item handlers. */
function useContextPress(open: (id: string, x: number, y: number) => void) {
  const timer = useRef(0)
  const start = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)
  const cancel = () => {
    clearTimeout(timer.current)
    start.current = null
  }
  return (id: string) => ({
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === "mouse") return
      fired.current = false
      const p = { x: e.clientX, y: e.clientY }
      start.current = p
      timer.current = window.setTimeout(() => {
        fired.current = true
        navigator.vibrate?.(8)
        open(id, p.x, p.y)
      }, 450)
    },
    onPointerMove: (e: PointerEvent) => {
      const s = start.current
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 8) cancel()
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault()
      if (!fired.current) open(id, e.clientX, e.clientY)
    },
    onClickCapture: (e: MouseEvent) => {
      if (fired.current) {
        e.preventDefault()
        e.stopPropagation()
        fired.current = false
      }
    },
  })
}

function BotMenu({
  bot,
  x,
  y,
  canPin,
  onClose,
  onPin,
  onUnread,
  onDelete,
}: {
  bot: Bot
  x: number
  y: number
  canPin: boolean
  onClose: () => void
  onPin: () => void
  onUnread: () => void
  onDelete: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", k)
    return () => window.removeEventListener("keydown", k)
  }, [onClose])
  const W = 236
  const left = Math.max(8, Math.min(x, window.innerWidth - W - 8))
  const top = Math.max(8, Math.min(y, window.innerHeight - 220))
  const item =
    "flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left text-[15px] transition hover:bg-black/[0.045] disabled:opacity-40 disabled:hover:bg-transparent"
  return (
    <>
      <div
        className="fixed inset-0 z-40"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault()
          onClose()
        }}
      />
      <div
        role="menu"
        className="anim-pop-up fixed z-50 rounded-[18px] border border-black/[0.06] bg-white/95 p-1.5 shadow-[0_18px_50px_-12px_rgba(0,0,0,.3)] backdrop-blur-xl"
        style={{ left, top, width: W }}
      >
        <div className="flex items-center gap-2 px-3 pb-2 pt-1.5 text-[13px] font-medium text-black/45">
          <Avatar look={bot} members={bot.members} size={20} />
          <span className="truncate">{bot.name}</span>
        </div>
        <button
          role="menuitem"
          className={item}
          disabled={!bot.pinned && !canPin}
          onClick={onPin}
        >
          {bot.pinned ? (
            <PinOff size={18} className="text-black/55" />
          ) : (
            <Pin size={18} className="text-black/55" />
          )}
          {bot.pinned
            ? "Unpin"
            : canPin
              ? "Pin to top"
              : `Pins are full (${MAX_PINS})`}
        </button>
        <button role="menuitem" className={item} onClick={onUnread}>
          <Dot size={18} className="text-black/55" />
          {bot.unread ? "Mark as read" : "Mark as unread"}
        </button>
        <div className="mx-3 my-1 h-px bg-black/[0.06]" />
        <button
          role="menuitem"
          className={cn(
            item,
            "text-[#E5372B]",
            confirm && "bg-[#E5372B]/10 hover:bg-[#E5372B]/15",
          )}
          onClick={() => (confirm ? onDelete() : setConfirm(true))}
        >
          <Trash size={18} />
          {confirm ? "Tap again to delete" : "Delete bot"}
        </button>
      </div>
    </>
  )
}

export default function Sidebar({
  bots,
  activeId,
  typing,
  hidden,
  home,
  onHome,
  onSelect,
  onNew,
  onSettings,
  onTogglePin,
  onToggleUnread,
  onDelete,
}: {
  bots: Bot[]
  activeId: string
  typing: Record<string, boolean>
  hidden: boolean
  home: boolean
  onHome: () => void
  onSelect: (id: string) => void
  onNew: () => void
  onSettings: () => void
  onTogglePin: (id: string) => void
  onToggleUnread: (id: string) => void
  onDelete: (id: string) => void
}) {
  const [q, setQ] = useState("")
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(
    null,
  )
  const desktop = useIsDesktop()
  const press = useContextPress((id, x, y) => setMenu({ id, x, y }))

  const searching = !!q.trim()
  const s = q.trim().toLowerCase()
  const matches = (b: Bot) =>
    b.name.toLowerCase().includes(s) ||
    preview(b.messages.at(-1)).toLowerCase().includes(s)
  const pins = searching ? [] : bots.filter((b) => b.pinned)
  const list = searching ? bots.filter(matches) : bots.filter((b) => !b.pinned)
  const needs = bots.filter((b) => b.status === "needs-you").length
  const working = bots.filter((b) => b.status === "working").length
  const pinCount = bots.filter((b) => b.pinned).length
  const menuBot = menu ? bots.find((b) => b.id === menu.id) : undefined

  const bubbleFor = (b: Bot) => {
    if (typing[b.id]) return "typing"
    if (b.unread || b.status === "needs-you") return preview(b.messages.at(-1))
    return null
  }
  const anyBubble = pins.some((b) => bubbleFor(b))
  const pinSize = desktop ? 54 : 68

  return (
    <aside
      className={cn(
        "w-full shrink-0 flex-col bg-[#FAFAF9] [--ring:#FAFAF9] md:flex md:w-[300px] md:border-r md:border-black/[0.06] lg:w-[340px]",
        hidden ? "hidden" : "flex",
      )}
    >
      {/* Desktop title bar */}
      <div className="hidden h-[60px] shrink-0 items-center justify-between pl-5 pr-3 md:flex">
        <div className="flex gap-2">
          <span className="size-3 rounded-full bg-[#FF5F57] ring-[0.5px] ring-black/10" />
          <span className="size-3 rounded-full bg-[#FEBC2E] ring-[0.5px] ring-black/10" />
          <span className="size-3 rounded-full bg-[#28C840] ring-[0.5px] ring-black/10" />
        </div>
        <div className="flex items-center gap-2">
          <GlassButton label="Home" onClick={onHome} size={36} pressed={home}>
            <Home size={18} strokeWidth={home ? 2.2 : 1.9} />
            {needs > 0 && (
              <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#D9640F] px-1 text-[11px] font-semibold tabular-nums text-white ring-2 ring-[#FAFAF9]">
                {needs}
              </span>
            )}
          </GlassButton>
          <GlassButton label="New bot" onClick={onNew} size={36}>
            <Plus size={19} strokeWidth={2} />
          </GlassButton>
        </div>
      </div>

      {/* Mobile large title */}
      <div className="shrink-0 px-5 pt-[max(env(safe-area-inset-top),18px)] md:hidden">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h1 className="text-[34px] font-semibold leading-tight tracking-[-0.02em]">
              Bots
            </h1>
            <p className="mt-0.5 text-[14.5px] text-black/45">
              {needs
                ? `${needs} need${needs === 1 ? "s" : ""} you`
                : "All caught up"}
              {working ? ` · ${working} working` : ""}
            </p>
          </div>
          <GlassButton
            label="New bot"
            onClick={onNew}
            size={42}
            className="mb-1"
          >
            <Plus size={21} strokeWidth={2} />
          </GlassButton>
        </div>
      </div>

      <div className="shrink-0 px-4 pb-2 pt-3 md:px-3 md:pt-0">
        <label className="flex h-11 items-center gap-2.5 rounded-[14px] bg-black/[0.045] px-3.5 text-black/40 transition focus-within:bg-white focus-within:shadow-[0_0_0_1px_rgba(0,0,0,.1),0_2px_8px_-2px_rgba(0,0,0,.08)]">
          <Search size={18} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search"
            className="min-w-0 flex-1 bg-transparent text-[16px] text-black outline-none placeholder:text-black/40 md:text-[15.5px]"
          />
          {q && (
            <button
              onClick={() => setQ("")}
              className="text-black/40 hover:text-black"
              aria-label="Clear search"
            >
              <X size={16} />
            </button>
          )}
        </label>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-[calc(env(safe-area-inset-bottom)_+_88px)] md:px-3 md:pb-4">
        {pins.length > 0 && (
          <div className="mb-2 grid grid-cols-3 gap-x-1 gap-y-1 px-1 pt-1 md:px-0">
            {pins.map((b) => {
              const bubble = bubbleFor(b)
              const active = b.id === activeId
              return (
                <button
                  key={b.id}
                  {...press(b.id)}
                  onClick={() => onSelect(b.id)}
                  className={cn(
                    "relative flex select-none flex-col items-center rounded-[18px] px-1 pb-2.5 transition [-webkit-touch-callout:none] active:scale-[0.97]",
                    anyBubble ? "pt-9" : "pt-3",
                    active ? "md:bg-black/[0.055]" : "md:hover:bg-black/[0.03]",
                  )}
                >
                  {bubble && (
                    <span className="anim-pop-up absolute left-1/2 top-1.5 z-[1] w-max max-w-[calc(100%+8px)] -translate-x-1/2">
                      <span
                        className={cn(
                          "relative block rounded-[12px] bg-white px-2 py-[5px] text-left text-[11.5px] leading-[1.3] shadow-[0_3px_10px_-3px_rgba(0,0,0,.2),0_0_0_0.5px_rgba(0,0,0,.08)]",
                          b.status === "needs-you" && !b.unread
                            ? "text-[#B4520F]"
                            : "text-black/70",
                        )}
                      >
                        {bubble === "typing" ? (
                          <span className="flex h-[15px] items-center gap-[3px] px-1">
                            {[0, 1, 2].map((i) => (
                              <span
                                key={i}
                                className="anim-typing size-[5px] rounded-full bg-black/40"
                                style={{ animationDelay: `${i * 150}ms` }}
                              />
                            ))}
                          </span>
                        ) : (
                          <span className="line-clamp-2 max-w-[120px] break-words">
                            {bubble}
                          </span>
                        )}
                        <span className="absolute -bottom-[3px] left-1/2 size-2 -translate-x-1/2 rotate-45 bg-white shadow-[1px_1px_0_0_rgba(0,0,0,.05)]" />
                      </span>
                    </span>
                  )}
                  <span className="relative">
                    <Avatar look={b} members={b.members} size={pinSize} />
                    {b.unread && (
                      <span className="absolute -right-0.5 top-0 size-4 rounded-full bg-[#FF3B30] ring-[3px] ring-[#FAFAF9]" />
                    )}
                    {b.status === "needs-you" && !b.unread && (
                      <span className="absolute -right-0.5 top-0 size-4 rounded-full bg-[#D9640F] ring-[3px] ring-[#FAFAF9]" />
                    )}
                  </span>
                  <span
                    className={cn(
                      "mt-2 w-full truncate text-center text-[12.5px] md:text-[12px]",
                      b.unread ? "font-semibold text-black" : "text-black/65",
                    )}
                  >
                    {b.name}
                  </span>
                </button>
              )
            })}
          </div>
        )}

        {pins.length > 0 && list.length > 0 && (
          <div className="mx-3 mb-1 h-px bg-black/[0.05]" />
        )}

        {list.map((b) => {
          const active = b.id === activeId
          const isTyping = typing[b.id]
          return (
            <div key={b.id} className="group relative">
              <button
                {...press(b.id)}
                onClick={() => onSelect(b.id)}
                className={cn(
                  "flex w-full select-none items-center gap-3.5 rounded-[16px] px-3 py-[11px] text-left transition [-webkit-touch-callout:none] active:bg-black/[0.06]",
                  active ? "md:bg-black/[0.055]" : "md:hover:bg-black/[0.03]",
                )}
              >
                <span className="relative">
                  <Avatar look={b} members={b.members} size={46} />
                  {b.unread && (
                    <span className="absolute -right-0.5 -top-0.5 size-3.5 rounded-full bg-[#FF3B30] ring-[2.5px] ring-[#FAFAF9]" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span
                      className={cn(
                        "truncate text-[16px] tracking-[-0.01em]",
                        b.unread ? "font-semibold" : "font-medium",
                      )}
                    >
                      {b.name}
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-black/40 md:group-hover:opacity-0">
                      {b.status === "needs-you" && (
                        <span className="size-[7px] rounded-full bg-[#D9640F]" />
                      )}
                      {b.status === "working" && (
                        <span className="size-[7px] animate-pulse rounded-full bg-[#2F6BEA]" />
                      )}
                      {b.time}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "mt-0.5 block truncate text-[14.5px]",
                      isTyping
                        ? "text-[#2F6BEA]"
                        : b.unread
                          ? "text-black/70"
                          : "text-black/45",
                    )}
                  >
                    {isTyping ? "Working…" : preview(b.messages.at(-1))}
                  </span>
                </span>
              </button>
              <button
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect()
                  setMenu({ id: b.id, x: r.left, y: r.bottom + 6 })
                }}
                className="absolute right-2.5 top-2.5 hidden size-7 items-center justify-center rounded-full bg-white text-black/55 opacity-0 shadow-[0_1px_3px_rgba(0,0,0,.12),0_0_0_0.5px_rgba(0,0,0,.08)] transition hover:text-black group-hover:opacity-100 md:flex"
                aria-label={`More options for ${b.name}`}
              >
                <More size={16} />
              </button>
            </div>
          )
        })}
        {searching && list.length === 0 && (
          <div className="px-4 py-10 text-center text-[14px] text-black/40">
            No bots match "{q}"
          </div>
        )}
        {!searching && (
          <p className="px-4 pb-2 pt-4 text-center text-[12.5px] text-black/30">
            {desktop ? "Right-click" : "Press and hold"} a bot to pin it
          </p>
        )}
      </nav>

      <button
        onClick={onSettings}
        className="hidden shrink-0 items-center gap-3 border-t border-black/[0.05] px-4 py-3 text-left transition hover:bg-black/[0.02] md:flex"
      >
        <span className="flex size-9 items-center justify-center rounded-full bg-black/[0.05] text-[12.5px] font-medium text-black/55">
          {USER.initials}
        </span>
        <span className="flex-1 text-[15px] font-medium">{USER.name}</span>
        <span
          className="flex size-8 items-center justify-center rounded-full text-black/40"
          title="Settings"
        >
          <Settings size={17} />
        </span>
      </button>

      {menu && menuBot && (
        <BotMenu
          bot={menuBot}
          x={menu.x}
          y={menu.y}
          canPin={pinCount < MAX_PINS}
          onClose={() => setMenu(null)}
          onPin={() => {
            onTogglePin(menuBot.id)
            setMenu(null)
          }}
          onUnread={() => {
            onToggleUnread(menuBot.id)
            setMenu(null)
          }}
          onDelete={() => {
            onDelete(menuBot.id)
            setMenu(null)
          }}
        />
      )}
    </aside>
  )
}
