import { useEffect, useLayoutEffect, useRef, useState } from "react"
import type { Bot } from "../data"
import { TRANSCRIPTS } from "../data"
import { cn } from "../lib"
import Avatar from "./Avatar"
import {
  ArrowUp,
  ChevronLeft,
  Clock,
  File,
  Mic,
  Monitor,
  Paperclip,
  Plug,
  Plus,
  X,
} from "./Icons"
import MessageView, { Typing, type Actions } from "./Messages"
import { GlassButton } from "./ui"

const STATUS = {
  idle: { label: "Idle", dot: "bg-black/25" },
  working: { label: "Working", dot: "bg-[#2F6BEA] animate-pulse" },
  "needs-you": { label: "Needs you", dot: "bg-[#D9640F]" },
  done: { label: "Up to date", dot: "bg-[#22A355]" },
} as const

function Composer({
  bot,
  enterToSend,
  onSend,
}: {
  bot: Bot
  enterToSend: boolean
  onSend: (text: string, attachment?: string) => void
}) {
  const [text, setText] = useState("")
  const [att, setAtt] = useState<string | null>(null)
  const [rec, setRec] = useState(false)
  const [secs, setSecs] = useState(0)
  const [menu, setMenu] = useState(false)
  const ta = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const el = ta.current
    if (!el) return
    el.style.height = "0px"
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [text, rec])

  useEffect(() => {
    if (!rec) return
    setSecs(0)
    const t = setInterval(() => setSecs((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [rec])

  const canSend = !!text.trim() || !!att
  const send = () => {
    if (!canSend) return
    onSend(text.trim(), att ?? undefined)
    setText("")
    setAtt(null)
  }
  const stopRec = () => {
    setRec(false)
    const t =
      TRANSCRIPTS[bot.id] ?? "Send me a quick summary here when you are done."
    setText((p) => (p ? `${p} ${t}` : t))
    requestAnimationFrame(() => ta.current?.focus())
  }
  const pick = (k: "file" | "app" | "schedule") => {
    setMenu(false)
    if (k === "file") setAtt("q4-pipeline.csv")
    if (k === "app") setText("Connect my Notion so you can ")
    if (k === "schedule") setText("Every Monday at 9am, ")
    requestAnimationFrame(() => ta.current?.focus())
  }

  return (
    <div className="relative rounded-[28px] border border-black/[0.08] bg-white p-2 shadow-[0_1px_2px_rgba(0,0,0,.04),0_12px_32px_-14px_rgba(0,0,0,.18)] transition focus-within:border-black/15">
      {att && (
        <div className="mb-1 ml-1 mt-1 flex w-fit items-center gap-2 rounded-[14px] bg-[#F4F4F1] py-1.5 pl-2.5 pr-1.5 text-[13.5px]">
          <File size={15} className="text-black/50" />
          {att}
          <button
            onClick={() => setAtt(null)}
            className="flex size-5 items-center justify-center rounded-full text-black/40 hover:bg-black/5 hover:text-black"
            aria-label="Remove attachment"
          >
            <X size={13} />
          </button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <div className="relative">
          <GlassButton
            label="Add"
            text="Add"
            pressed={menu}
            onClick={() => setMenu((m) => !m)}
          >
            <Plus size={20} className={cn("transition", menu && "rotate-45")} />
          </GlassButton>
          {menu && (
            <>
              <div
                className="fixed inset-0 z-10"
                onClick={() => setMenu(false)}
              />
              <div className="anim-pop-up absolute bottom-full left-0 z-20 mb-2 w-60 rounded-[18px] border border-black/[0.06] bg-white p-1.5 shadow-[0_16px_40px_-12px_rgba(0,0,0,.25)]">
                {([
                  ["file", Paperclip, "Attach a file"],
                  ["app", Plug, "Connect an app"],
                  ["schedule", Clock, "Run on a schedule"],
                ] as const).map(([k, Ico, label]) => (
                  <button
                    key={k}
                    onClick={() => pick(k)}
                    className="flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left text-[14.5px] hover:bg-black/[0.04]"
                  >
                    <Ico size={17} className="text-black/50" />
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {rec ? (
          <div className="flex h-10 flex-1 items-center gap-3 px-1">
            <span className="size-2 animate-pulse rounded-full bg-[#FF3B30]" />
            <span className="text-[14px] tabular-nums text-black/50">
              0:{String(secs).padStart(2, "0")}
            </span>
            <div className="flex h-6 flex-1 items-center gap-[3px] overflow-hidden">
              {Array.from({ length: 40 }).map((_, i) => (
                <span
                  key={i}
                  className="anim-wave w-[3px] shrink-0 rounded-full bg-black/70"
                  style={{
                    animationDelay: `${(i * 97) % 900}ms`,
                    height: "100%",
                  }}
                />
              ))}
            </div>
          </div>
        ) : (
          <textarea
            ref={ta}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              const mod = e.metaKey || e.ctrlKey
              if (
                e.key === "Enter" &&
                !e.nativeEvent.isComposing &&
                (enterToSend ? !e.shiftKey : mod)
              ) {
                e.preventDefault()
                send()
              }
            }}
            placeholder={`Message ${bot.name}`}
            className="min-h-10 flex-1 resize-none bg-transparent py-[9px] text-[16px] leading-[1.4] outline-none placeholder:text-black/35 md:text-[15.5px]"
          />
        )}

        <button
          onClick={() => (rec ? stopRec() : canSend ? send() : setRec(true))}
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#141414] text-white transition hover:bg-black active:scale-95"
          aria-label={rec ? "Stop recording" : canSend ? "Send" : "Dictate"}
        >
          {rec ? (
            <span className="size-3 rounded-[3px] bg-white" />
          ) : canSend ? (
            <ArrowUp size={19} strokeWidth={2.2} />
          ) : (
            <Mic size={18} />
          )}
        </button>
      </div>
    </div>
  )
}

export default function Chat({
  bot,
  bots,
  typing,
  hidden,
  deskHidden,
  enterToSend,
  actions,
  onBack,
  onSend,
}: {
  bot: Bot
  bots: Bot[]
  typing: boolean
  hidden: boolean
  deskHidden?: boolean
  enterToSend: boolean
  actions: Actions
  onBack: () => void
  onSend: (text: string, attachment?: string) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const last = useRef(bot.id)

  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const switched = last.current !== bot.id
    last.current = bot.id
    el.scrollTo({
      top: el.scrollHeight,
      behavior: switched ? "auto" : "smooth",
    })
  }, [bot.id, bot.messages, typing, hidden])

  const st = STATUS[typing ? "working" : bot.status]
  const sub = bot.members ? `${bot.members.length} bots` : null

  return (
    <main
      className={cn(
        "anim-slide relative min-w-0 flex-1 flex-col bg-white md:animate-none",
        hidden ? "hidden" : "flex",
        deskHidden ? "md:hidden" : "md:flex",
      )}
    >
      <header className="z-10 shrink-0 border-b border-black/[0.06] bg-white/85 pt-[env(safe-area-inset-top)] backdrop-blur-xl md:bg-white">
        <div className="flex h-14 items-center gap-2 px-2 md:h-[60px] md:gap-3 md:px-5">
          <GlassButton
            label="Back"
            onClick={onBack}
            size={40}
            className="md:hidden"
          >
            <ChevronLeft size={22} strokeWidth={2.2} />
          </GlassButton>
          <Avatar look={bot} members={bot.members} size={30} />
          <div className="min-w-0 flex-1 leading-tight md:flex md:items-baseline md:gap-2.5">
            <div className="truncate text-[16px] font-semibold tracking-[-0.01em] md:text-[16.5px] md:font-medium">
              {bot.name}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-black/45 md:mt-0 md:text-[13px]">
              <span className={cn("size-1.5 rounded-full", st.dot)} />
              {sub ?? st.label}
            </div>
          </div>
          <GlassButton
            label={`${bot.name}'s computer`}
            text="View computer"
            onClick={actions.openComputer}
            size={40}
            badge={typing || bot.status === "working"}
          >
            <Monitor size={19} />
          </GlassButton>
        </div>
      </header>

      <div
        ref={scroller}
        className="flex-1 overflow-y-auto overscroll-contain [mask-image:linear-gradient(to_bottom,transparent,#000_18px)]"
      >
        <div className="mx-auto flex max-w-[780px] flex-col gap-2.5 px-3.5 pb-36 pt-6 md:px-8 md:pt-8">
          {bot.messages.map((m) => (
            <div key={m.id} className="anim-msg">
              <MessageView m={m} bot={bot} bots={bots} a={actions} />
            </div>
          ))}
          {typing && <Typing />}
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0">
        <div className="h-10 bg-gradient-to-b from-transparent to-white" />
        <div className="pointer-events-auto bg-white px-3 pb-[max(env(safe-area-inset-bottom),12px)] md:px-8 md:pb-6">
          <div className="mx-auto max-w-[780px]">
            <Composer
              key={bot.id}
              bot={bot}
              enterToSend={enterToSend}
              onSend={onSend}
            />
          </div>
        </div>
      </div>
    </main>
  )
}
