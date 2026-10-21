import type { ReactNode } from "react"

type P = { size?: number; className?: string; strokeWidth?: number }

function I({
  size = 18,
  className,
  strokeWidth = 1.75,
  children,
}: P & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {children}
    </svg>
  )
}

export const Plus = (p: P) => (
  <I {...p}>
    <path d="M12 5v14M5 12h14" />
  </I>
)
export const Search = (p: P) => (
  <I {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </I>
)
export const Monitor = (p: P) => (
  <I {...p}>
    <rect x="3" y="4" width="18" height="12.5" rx="2" />
    <path d="M9 20.5h6M12 16.5v4" />
  </I>
)
export const Mic = (p: P) => (
  <I {...p}>
    <rect x="9" y="3" width="6" height="11.5" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
  </I>
)
export const ArrowUp = (p: P) => (
  <I {...p}>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </I>
)
export const ChevronLeft = (p: P) => (
  <I {...p}>
    <path d="m15 5-7 7 7 7" />
  </I>
)
export const ChevronDown = (p: P) => (
  <I {...p}>
    <path d="m6 9 6 6 6-6" />
  </I>
)
export const Check = (p: P) => (
  <I {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </I>
)
export const X = (p: P) => (
  <I {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </I>
)
export const Minus = (p: P) => (
  <I {...p}>
    <path d="M6 12h12" />
  </I>
)
export const Lock = (p: P) => (
  <I {...p}>
    <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
    <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
  </I>
)
export const Shield = (p: P) => (
  <I {...p}>
    <path d="M12 3 5 6v5.5c0 4.4 3 8.2 7 9.5 4-1.3 7-5.1 7-9.5V6l-7-3Z" />
    <path d="m9 12 2 2 4-4" />
  </I>
)
export const Paperclip = (p: P) => (
  <I {...p}>
    <path d="m20 11.5-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8" />
  </I>
)
export const Plug = (p: P) => (
  <I {...p}>
    <path d="M9 3v4M15 3v4M6.5 7h11v3.5a5.5 5.5 0 0 1-11 0V7ZM12 16v5" />
  </I>
)
export const Clock = (p: P) => (
  <I {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </I>
)
export const File = (p: P) => (
  <I {...p}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
    <path d="M14 3v5h5" />
  </I>
)
export const Settings = (p: P) => (
  <I {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
  </I>
)
export const Expand = (p: P) => (
  <I {...p}>
    <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
  </I>
)
export const Sparkle = (p: P) => (
  <I {...p}>
    <path d="M12 3.5 13.8 9a2 2 0 0 0 1.2 1.2l5.5 1.8-5.5 1.8a2 2 0 0 0-1.2 1.2L12 20.5 10.2 15A2 2 0 0 0 9 13.8L3.5 12 9 10.2A2 2 0 0 0 10.2 9L12 3.5Z" />
  </I>
)
export const Pin = (p: P) => (
  <I {...p}>
    <path d="M9 4h6l-1 5 3.5 3v1.5h-11V12L10 9 9 4ZM12 13.5V20" />
  </I>
)
export const PinOff = (p: P) => (
  <I {...p}>
    <path d="M9 4h6l-1 5 3.5 3v1.5h-11V12L10 9 9 4ZM12 13.5V20M4 4l16 16" />
  </I>
)
export const Bell = (p: P) => (
  <I {...p}>
    <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15L6 16.5ZM10 20.5a2.2 2.2 0 0 0 4 0" />
  </I>
)
export const Sliders = (p: P) => (
  <I {...p}>
    <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="8" cy="17" r="2" />
  </I>
)
export const ChevronRight = (p: P) => (
  <I {...p}>
    <path d="m9 5 7 7-7 7" />
  </I>
)
export const Chat = (p: P) => (
  <I {...p}>
    <path d="M12 4c4.7 0 8.5 3.2 8.5 7.2s-3.8 7.2-8.5 7.2c-1.1 0-2.2-.2-3.2-.5L4.5 20l1.2-3.6C4.3 15 3.5 13.2 3.5 11.2 3.5 7.2 7.3 4 12 4Z" />
  </I>
)
export const Tasks = (p: P) => (
  <I {...p}>
    <path d="m4 7 1.8 1.8L9 5.5M4 16l1.8 1.8L9 14.5M12.5 7.5H20M12.5 16.5H20" />
  </I>
)
export const Trash = (p: P) => (
  <I {...p}>
    <path d="M4.5 7h15M10 7V4.5h4V7M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12" />
  </I>
)
export const Dot = (p: P) => (
  <I {...p}>
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="3" fill="currentColor" />
  </I>
)
export const More = (p: P) => (
  <I {...p}>
    <circle cx="6" cy="12" r="1.2" fill="currentColor" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" />
    <circle cx="18" cy="12" r="1.2" fill="currentColor" />
  </I>
)

export const Home = (p: P) => (
  <I {...p}>
    <path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.5H9v5.5H5.5A1.5 1.5 0 0 1 4 19v-8.5Z" />
  </I>
)
export const MapPin = (p: P) => (
  <I {...p}>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
    <circle cx="12" cy="10" r="2.3" />
  </I>
)
export const Star = (p: P) => (
  <I {...p}>
    <path
      d="m12 3.8 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8L12 3.8Z"
      fill="currentColor"
      stroke="none"
    />
  </I>
)
export const Car = (p: P) => (
  <I {...p}>
    <path d="M5 16.5V12l1.8-4.6A2 2 0 0 1 8.7 6h6.6a2 2 0 0 1 1.9 1.4L19 12v4.5M5 12h14M5 16.5h14M6.5 16.5V19M17.5 16.5V19" />
    <circle cx="8" cy="14.2" r=".6" fill="currentColor" />
    <circle cx="16" cy="14.2" r=".6" fill="currentColor" />
  </I>
)
export const GitMerge = (p: P) => (
  <I {...p}>
    <circle cx="6.5" cy="5.5" r="2" />
    <circle cx="6.5" cy="18.5" r="2" />
    <circle cx="17.5" cy="12" r="2" />
    <path d="M6.5 7.5v9M6.5 7.5c0 3 2.5 4.5 9 4.5" />
  </I>
)
export const GitBranch = (p: P) => (
  <I {...p}>
    <circle cx="6.5" cy="5.5" r="2" />
    <circle cx="6.5" cy="18.5" r="2" />
    <circle cx="17.5" cy="6.5" r="2" />
    <path d="M6.5 7.5v9M17.5 8.5c0 5-11 3.5-11 8" />
  </I>
)
export const Play = (p: P) => (
  <I {...p}>
    <path d="M8 5.5v13l10.5-6.5L8 5.5Z" fill="currentColor" />
  </I>
)
export const Pause = (p: P) => (
  <I {...p}>
    <rect
      x="6.5"
      y="5"
      width="3.6"
      height="14"
      rx="1"
      fill="currentColor"
      stroke="none"
    />
    <rect
      x="13.9"
      y="5"
      width="3.6"
      height="14"
      rx="1"
      fill="currentColor"
      stroke="none"
    />
  </I>
)
export const Next = (p: P) => (
  <I {...p}>
    <path
      d="M5 6v12l7.5-6L5 6ZM12.5 6v12L20 12l-7.5-6Z"
      fill="currentColor"
      stroke="none"
    />
  </I>
)
export const Heart = (p: P) => (
  <I {...p}>
    <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20Z" />
  </I>
)
export const Mail = (p: P) => (
  <I {...p}>
    <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
    <path d="m4.5 7 7.5 6 7.5-6" />
  </I>
)
export const Calendar = (p: P) => (
  <I {...p}>
    <rect x="4" y="5.5" width="16" height="14.5" rx="2.5" />
    <path d="M4 10h16M8.5 3.5v3.5M15.5 3.5v3.5" />
  </I>
)
export const Terminal = (p: P) => (
  <I {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
    <path d="m7.5 10 2.5 2.2-2.5 2.3M12.5 14.5h4" />
  </I>
)
export const Globe = (p: P) => (
  <I {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5S9.6 5.9 12 3.5Z" />
  </I>
)
export const Bolt = (p: P) => (
  <I {...p}>
    <path d="M13 3 5.5 13.5H12L11 21l7.5-10.5H12L13 3Z" />
  </I>
)
export const Navigation = (p: P) => (
  <I {...p}>
    <path d="M20 4 4 10.5l7 2.5 2.5 7L20 4Z" />
  </I>
)
export const Plane = (p: P) => (
  <I {...p}>
    <path d="M21 15.5v-2l-8-5V4a1.5 1.5 0 0 0-3 0v4.5l-8 5v2l8-2.5V18l-2 1.5V21l3.5-1 3.5 1v-1.5L13 18v-5l8 2.5Z" />
  </I>
)
export const Moon = (p: P) => (
  <I {...p}>
    <path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z" />
  </I>
)
export const ArrowRight = (p: P) => (
  <I {...p}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </I>
)
export const Note = (p: P) => (
  <I {...p}>
    <path d="M9 18V6l10-2v12" />
    <circle cx="6.5" cy="18" r="2.5" />
    <circle cx="16.5" cy="16" r="2.5" />
  </I>
)

export function Spinner({
  className,
  size = 16,
}: {
  className?: string
  size?: number
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={`animate-spin ${className ?? ""}`}
      aria-hidden
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeOpacity=".18"
        strokeWidth="2.5"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  )
}
