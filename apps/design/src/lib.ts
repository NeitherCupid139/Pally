import { useSyncExternalStore } from "react"

export const cn = (...c: (string | false | null | undefined)[]) =>
  c.filter(Boolean).join(" ")

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export const clock = () => {
  const d = new Date()
  const h = d.getHours() % 12 || 12
  return `${h}:${String(d.getMinutes()).padStart(2, "0")}`
}

let n = 0
export const uid = (p = "m") =>
  `${p}${Date.now().toString(36)}${(n++).toString(36)}`

const mq =
  typeof window !== "undefined" ? window.matchMedia("(min-width: 48rem)") : null
export const useIsDesktop = () =>
  useSyncExternalStore(
    (cb) => {
      mq?.addEventListener("change", cb)
      return () => mq?.removeEventListener("change", cb)
    },
    () => mq?.matches ?? true,
  )
