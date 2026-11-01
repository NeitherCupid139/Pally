// lib.ts —— 通用工具：`cn`（类名拼接）、`sleep`、`clock`、`uid`、`useIsDesktop`。
//
// `useIsDesktop` 用 `windowSize()` 的响应式 + `platform.idiom`（NSH 无 `matchMedia`，C-9）。

import { platform, windowSize } from "nsh"

export const cn = (...c: (string | false | null | undefined)[]) =>
  c.filter(Boolean).join(" ")

export const sleep = (ms: number) =>
  new Promise<void>((r) => setTimeout(r, ms))

export const clock = () => {
  const d = new Date()
  const h = d.getHours() % 12 || 12
  return `${h}:${String(d.getMinutes()).padStart(2, "0")}`
}

/** 消息时间：当天只给 `14:32`，跨天补 `8/12 14:32`；没有时间戳就给空串。 */
export const msgTime = (at?: number) => {
  if (!at) return ""
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return ""
  const h = d.getHours() % 12 || 12
  const mm = String(d.getMinutes()).padStart(2, "0")
  const now = new Date()
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  return sameDay ? `${h}:${mm}` : `${d.getMonth() + 1}/${d.getDate()} ${h}:${mm}`
}

let n = 0
export const uid = (p = "m") =>
  `${p}${Date.now().toString(36)}${(n++).toString(36)}`

/** 桌面断点：768pt（见 COMPAT C-9）。 */
export const isWide = () => windowSize().width >= 768

/**
 * 是否按桌面布局渲染：
 * 桌面宿主（macOS / Windows / Linux）始终为桌面；
 * 移动或其它平台下窗口宽度达到 768pt 时亦按桌面布局渲染。
 * 避免桌面端启动首帧 windowSize 为 0 时被误判为移动端。
 */
export const useIsDesktop = () => isDesktop() || isWide()

/** 旧 `Platform.isDesktop`：macOS / Windows / Linux，以及带鼠标的宽浏览器视口。 */
export const isDesktop = () => platform.idiom === "desktop" || platform.desktop

/** 当前安全区（供自定义 padding 使用；`SafeAreaView` 之外的场景）。 */
export const px = (n: number) => n
