import { useEffect, useRef, useState } from "react"
import type { Bot } from "../data"
import { cn } from "../lib"
import Avatar from "./Avatar"
import ComputerScreen, { type Screen } from "./ComputerScreen"
import { Check, Lock, X } from "./Icons"
import { Pill } from "./ui"

export default function ComputerModal({
  bot,
  mode,
  initialScreen,
  canTakeOver,
  onClose,
  onTakeOver,
  onHandBack,
}: {
  bot: Bot
  mode: "control" | "watch"
  initialScreen: Screen
  canTakeOver: boolean
  onClose: () => void
  onTakeOver: () => void
  onHandBack: () => void
}) {
  const [screen, setScreen] = useState<Screen>(initialScreen)
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const timer = useRef<number>(0)
  const control = mode === "control"
  const signedIn = control && screen === "accounts"

  useEffect(() => setScreen(initialScreen), [initialScreen, mode])
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const submit = () => {
    setScreen("loading")
    timer.current = window.setTimeout(() => setScreen("accounts"), 1100)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-8"
      role="dialog"
      aria-modal
    >
      <div
        className="anim-fade absolute inset-0 bg-black/35 backdrop-blur-[3px]"
        onClick={onClose}
      />
      <div className="anim-sheet relative flex h-full w-full flex-col overflow-hidden bg-white md:h-auto md:max-w-[1040px] md:rounded-[26px] md:shadow-[0_40px_120px_-20px_rgba(0,0,0,.45)]">
        <header className="flex shrink-0 items-center gap-3 px-4 pb-3 pt-[max(env(safe-area-inset-top),12px)] md:px-5 md:pt-3">
          <Avatar look={bot} members={bot.members} size={28} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15.5px] font-semibold tracking-tight">
              {bot.name}'s computer
            </div>
          </div>
          {control ? (
            signedIn ? (
              <Pill tone="green">Signed in</Pill>
            ) : (
              <Pill tone="amber" pulse>
                You're in control
              </Pill>
            )
          ) : screen === "accounts" ? (
            <Pill tone="blue" pulse>
              {bot.name.split(" ")[0]} is working
            </Pill>
          ) : screen === "login" ? (
            <Pill tone="amber">Waiting for you</Pill>
          ) : (
            <Pill tone="gray">Idle</Pill>
          )}
          <button
            onClick={onClose}
            className="flex size-9 items-center justify-center rounded-full text-black/50 transition hover:bg-black/5 hover:text-black"
            aria-label="Close"
          >
            <X size={19} />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col md:flex-none md:px-5">
          <div
            className={cn(
              "relative min-h-[360px] flex-1 overflow-hidden bg-black md:aspect-[16/10] md:min-h-0 md:flex-none md:rounded-[18px]",
              control && "md:cursor-none md:[&_*]:cursor-none",
            )}
            onPointerMove={(e) => {
              if (!control || e.pointerType !== "mouse") return
              const r = e.currentTarget.getBoundingClientRect()
              setCursor({ x: e.clientX - r.left, y: e.clientY - r.top })
            }}
            onPointerLeave={() => setCursor(null)}
          >
            <ComputerScreen
              screen={screen}
              interactive={control && !signedIn}
              onSubmit={submit}
              bot={bot}
            />
            {signedIn && (
              <div className="anim-pop-up absolute inset-x-3 bottom-3 flex items-center gap-3 rounded-[18px] bg-white/90 p-2.5 pl-3.5 shadow-lg ring-1 ring-black/5 backdrop-blur-xl md:inset-x-auto md:left-1/2 md:w-[440px] md:-translate-x-1/2">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#22A355] text-white">
                  <Check size={15} strokeWidth={2.8} />
                </span>
                <span className="min-w-0 flex-1 text-[14px] leading-snug">
                  <span className="block font-medium">You're signed in</span>
                  <span className="block truncate text-black/50">
                    Hand the computer back to keep going.
                  </span>
                </span>
                <button
                  onClick={onHandBack}
                  className="h-9 shrink-0 rounded-full bg-[#141414] px-4 text-[14px] font-medium text-white hover:bg-black"
                >
                  Hand back
                </button>
              </div>
            )}
            {cursor && (
              <div
                className="pointer-events-none absolute z-20"
                style={{ left: cursor.x - 2, top: cursor.y - 2 }}
              >
                <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
                  <path
                    d="M3 2l13 6.5-5.6 1.6L8 16 3 2Z"
                    fill="#fff"
                    stroke="#141414"
                    strokeWidth="1.4"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="ml-4 -mt-1 block w-max rounded-full bg-[#5c5c5c] px-2 py-0.5 text-[11.5px] font-medium text-white shadow">
                  You
                </span>
              </div>
            )}
          </div>
        </div>

        <footer className="flex shrink-0 flex-col gap-3 px-4 pb-[max(env(safe-area-inset-bottom),14px)] pt-3.5 md:flex-row md:items-center md:px-5 md:pb-4">
          <div className="flex flex-1 items-center gap-2 text-[13px] leading-snug text-black/50">
            <Lock size={15} className="shrink-0" />
            {control
              ? `${bot.name} can't see what you type. Your session stays on its computer.`
              : `You're watching live. ${bot.name} pauses whenever you take over.`}
          </div>
          <div className="flex gap-2">
            {control ? (
              !signedIn && (
                <button
                  onClick={onHandBack}
                  className="h-10 flex-1 rounded-full bg-white px-[18px] text-[15px] font-medium shadow-[inset_0_0_0_1px_rgba(0,0,0,.1)] hover:bg-[#fafafa] md:flex-none"
                >
                  I'm done
                </button>
              )
            ) : canTakeOver ? (
              <button
                onClick={onTakeOver}
                className="h-10 flex-1 rounded-full bg-[#141414] px-[18px] text-[15px] font-medium text-white hover:bg-black md:flex-none"
              >
                Take over
              </button>
            ) : null}
          </div>
        </footer>
      </div>
    </div>
  )
}
