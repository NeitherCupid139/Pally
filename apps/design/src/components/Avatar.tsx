import { useId } from "react"
import type { Look } from "../data"
import { APPS, type AppId } from "../data"

const PATHS = {
  round: "M20 2a18 18 0 1 1 0 36a18 18 0 1 1 0-36z",
  blob: "M21.5 3C30.8 3 37 9.6 37 18.5S30.6 35 21.3 35c-3 0-5.6-.6-7.9-1.7l-8.2 3.5c-1.1.5-2.2-.6-1.7-1.7l3-7.2C5 25.5 4 22.6 4 19.5 4 10.2 12.2 3 21.5 3z",
  drop: "M23 3.5c8.2 0 14 5.8 14 14.6C37 28.6 29.2 36 19.3 36 10 36 3 30.3 3 22.4 3 11.6 12.4 3.5 23 3.5z",
}

function Single({ color, shape, face, size }: Look & { size: number }) {
  const gid = useId().replace(/:/g, "")
  const d = PATHS[shape === "group" ? "round" : shape]
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      className="shrink-0"
      aria-hidden
    >
      <defs>
        <radialGradient id={gid} cx="30%" cy="22%" r="80%">
          <stop offset="0" stopColor="#fff" stopOpacity=".32" />
          <stop offset=".55" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".08" />
        </radialGradient>
      </defs>
      <path d={d} fill={color} />
      <path d={d} fill={`url(#${gid})`} />
      {face === "dash" ? (
        <g fill="#fff">
          <rect
            x="22.2"
            y="8.6"
            width="3"
            height="7.4"
            rx="1.5"
            transform="rotate(-28 23.7 12.3)"
          />
          <rect
            x="28.2"
            y="10.4"
            width="3"
            height="7.4"
            rx="1.5"
            transform="rotate(-28 29.7 14.1)"
          />
        </g>
      ) : (
        <g fill="#fff">
          <ellipse cx="21.5" cy="18" rx="2.4" ry="3.6" />
          <ellipse cx="29" cy="17" rx="2.4" ry="3.6" />
        </g>
      )}
    </svg>
  )
}

export default function Avatar({
  look,
  members,
  size = 40,
}: {
  look: Look
  members?: Look[]
  size?: number
}) {
  if (look.shape === "group" && members?.length) {
    const s = Math.round(size * 0.56)
    return (
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <div className="absolute left-1/2 top-0 -translate-x-1/2">
          <Single {...members[0]} size={s} />
        </div>
        <div className="absolute bottom-0 left-0 rounded-full ring-2 ring-[var(--ring,#fafaf9)]">
          <Single {...members[1]} size={s} />
        </div>
        <div className="absolute bottom-0 right-0 rounded-full ring-2 ring-[var(--ring,#fafaf9)]">
          <Single {...members[2]} size={s} />
        </div>
      </div>
    )
  }
  return <Single {...look} size={size} />
}

export function AppTile({ app, size = 18 }: { app: AppId; size?: number }) {
  const a = APPS[app]
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center font-semibold tracking-tight"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        background: a.bg,
        color: a.fg,
        fontSize: size * (a.glyph.length > 1 ? 0.44 : 0.56),
        boxShadow: "inset 0 0 0 0.5px rgba(0,0,0,.12)",
      }}
      aria-hidden
    >
      {a.icon === "heart" ? (
        <svg
          width={size * 0.62}
          height={size * 0.62}
          viewBox="0 0 24 24"
          fill="currentColor"
        >
          <path d="M12 20.5s-8-4.9-8-10.9A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.6c0 6-8 10.9-8 10.9Z" />
        </svg>
      ) : a.icon === "note" ? (
        <svg
          width={size * 0.56}
          height={size * 0.56}
          viewBox="0 0 24 24"
          fill="currentColor"
        >
          <path d="M9 17.2V6.3l10-2.1v10.9a2.9 2.9 0 1 1-1.8-2.7V7.9l-6.4 1.4v7.9a2.9 2.9 0 1 1-1.8-2.7V17.2Z" />
        </svg>
      ) : (
        a.glyph
      )}
    </span>
  )
}
