// 与原设计稿（git 历史 apps/design）的 src/lib.ts 一一对应；React 专有部分换成 NSH 的等价物。
//
// 差异（已记入 COMPAT.md）：
// - `useIsDesktop`（React 的 useSyncExternalStore + matchMedia）
//   → NSH 的 `windowSize()` reactivity + `platform.idiom`（0.2.0 起，
//     旧的 `Platform.isDesktop` 随 RN 风格 API 一起改名）。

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

/** 设计稿的断点是 `(min-width: 48rem)` = 768pt。 */
export const isWide = () => windowSize().width >= 768

/**
 * 是否按桌面布局渲染。与设计稿的 `useIsDesktop()` 同义，但不需要订阅：
 * `windowSize()` 是 NSH 的响应式访问器，读它的组件会在尺寸变化时重渲。
 */
export const useIsDesktop = () => isDesktop() && isWide()

/** 旧 `Platform.isDesktop`：macOS / Windows / Linux，以及带鼠标的宽浏览器视口。 */
export const isDesktop = () => platform.idiom === "desktop"

/** 当前安全区（供自定义 padding 使用；`SafeAreaView` 之外的场景）。 */
export const px = (n: number) => n