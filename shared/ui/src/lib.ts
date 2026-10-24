// lib.ts —— 通用工具：`cn`（类名拼接）、`sleep`、`clock`、`uid`、`useIsDesktop`。
//
// `useIsDesktop` 用 `windowSize()` 的响应式 + `platform.idiom`（NSH 无 `matchMedia`，C-9）。

import { platform, windowSize } from "nsh/device"

export const cn = (...c: (string | false | null | undefined)[]) =>
  c.filter(Boolean).join(" ")

export const sleep = (ms: number) =>
  new Promise<void>((r) => setTimeout(r, ms))

export const clock = () => {
  const d = new Date()
  const h = d.getHours() % 12 || 12
  return `${h}:${String(d.getMinutes()).padStart(2, "0")}`
}

let n = 0
export const uid = (p = "m") =>
  `${p}${Date.now().toString(36)}${(n++).toString(36)}`

/** 桌面断点：768pt（见 COMPAT C-9）。 */
export const isWide = () => windowSize().width >= 768

/**
 * 是否按桌面布局渲染（`windowSize()` 响应式 + `platform.idiom`，不需订阅）：
 * `windowSize()` 是 NSH 的响应式访问器，读它的组件会在尺寸变化时重渲。
 */
export const useIsDesktop = () => isDesktop() && isWide()

/** 旧 `Platform.isDesktop`：macOS / Windows / Linux，以及带鼠标的宽浏览器视口。 */
export const isDesktop = () => platform.idiom === "desktop"

/** 当前安全区（供自定义 padding 使用；`SafeAreaView` 之外的场景）。 */
export const px = (n: number) => n