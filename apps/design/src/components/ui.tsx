import type { ReactNode } from "react"
import { cn } from "../lib"
import { Check } from "./Icons"

type Tone = "amber" | "green" | "gray" | "blue" | "purple"
const TONES: Record<Tone, string> = {
  amber: "bg-[#FBEBDD] text-[#B4520F] [--dot:#D9640F]",
  green: "bg-[#E3F3E7] text-[#1F7A3E] [--dot:#22A355]",
  gray: "bg-black/[0.05] text-black/55 [--dot:rgba(0,0,0,.35)]",
  blue: "bg-[#E6EEFD] text-[#2457C5] [--dot:#2F6BEA]",
  purple: "bg-[#EFE8FD] text-[#6A3FD0] [--dot:#8250DF]",
}

export function Pill({
  tone,
  pulse,
  children,
}: {
  tone: Tone
  pulse?: boolean
  children: ReactNode
}) {
  return (
    <span
      className={cn(
        "inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium",
        TONES[tone],
      )}
    >
      <span className="relative flex size-1.5">
        {pulse && (
          <span className="absolute inset-0 animate-ping rounded-full bg-[var(--dot)] opacity-60" />
        )}
        <span className="relative size-1.5 rounded-full bg-[var(--dot)]" />
      </span>
      {children}
    </span>
  )
}

export function Card({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "w-full max-w-[600px] rounded-[24px] bg-[#F4F4F1] p-4 md:p-[18px]",
        className,
      )}
    >
      {children}
    </div>
  )
}

export function Btn({
  variant = "primary",
  onClick,
  children,
  className,
}: {
  variant?: "primary" | "secondary"
  onClick?: () => void
  children: ReactNode
  className?: string
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-[18px] text-[15px] font-medium transition active:scale-[0.97]",
        variant === "primary"
          ? "bg-[#141414] text-white hover:bg-black"
          : "bg-white text-[#141414] shadow-[inset_0_0_0_1px_rgba(0,0,0,.09)] hover:bg-[#fafafa]",
        className,
      )}
    >
      {children}
    </button>
  )
}

export function Resolved({
  icon,
  children,
}: {
  icon?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="mt-3 flex items-center gap-2 text-[13.5px] text-black/50">
      {icon ?? <Check size={15} strokeWidth={2.2} className="text-[#22A355]" />}
      {children}
    </div>
  )
}

/**
 * Liquid-glass control. Styling lives in `.glass` (index.css).
 * Circular by default; with `text`, it becomes an icon + label capsule from `md` up.
 */
export function GlassButton({
  label,
  text,
  onClick,
  size = 40,
  dark,
  badge,
  pressed,
  className,
  children,
}: {
  label: string
  text?: string
  onClick?: () => void
  size?: number
  dark?: boolean
  badge?: boolean
  pressed?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={cn(
        "glass flex shrink-0 items-center justify-center gap-2 rounded-full",
        dark ? "glass-dark text-white" : "text-black/75 hover:text-black",
        text && "md:pl-3.5 md:pr-4",
        pressed && "glass-pressed text-black",
        className,
      )}
      style={
        text ? { height: size, minWidth: size } : { width: size, height: size }
      }
    >
      {children}
      {text && (
        <span className="hidden text-[14px] font-medium tracking-[-0.01em] md:inline">
          {text}
        </span>
      )}
      {badge && (
        <span className="absolute right-[2px] top-[2px] size-2.5 rounded-full bg-[#22A355] ring-2 ring-white" />
      )}
    </button>
  )
}
