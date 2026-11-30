// lib.ts —— 通用工具：`cn`（类名拼接）、`sleep`、`clock`、`uid`、`useIsDesktop`。
//
// `useIsDesktop` 用 `windowSize()` 的响应式 + `platform.idiom`（NSH 无 `matchMedia`，C-9）。

import { platform, signal, windowSize } from "nsgo"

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

/** 引用正文的上限：最多 3 行、每行 120 字（更长的部分省略，原文不整段进引用块）。 */
export const QUOTE_MAX_LINES = 3
export const QUOTE_MAX_LINE_CHARS = 120

/**
 * 引用回复的头（纯函数，测试共用）：把被引用的消息折成 markdown blockquote，
 * 新正文另起一段接在后面（调用方拼 `\n\n` + 正文）。没有时间戳 / 空原文时
 * 省略对应段；行数超出给「还有 N 行」——让 CLI 看到出处，又不吞整段上下文。
 */
export function quotePrefix(who: string, at: number | undefined, text: string): string {
  const time = at ? `（${msgTime(at)}）` : ""
  const lines = text.replace(/\r\n?/g, "\n").split("\n").filter((l) => l.trim() !== "")
  if (lines.length === 0) return `> 引用 ${who}${time}：`
  const shown = lines.slice(0, QUOTE_MAX_LINES).map((l) => {
    const clipped = l.length > QUOTE_MAX_LINE_CHARS ? `${l.slice(0, QUOTE_MAX_LINE_CHARS)}…` : l
    return `> ${clipped}`
  })
  const rest = lines.length - QUOTE_MAX_LINES
  if (rest > 0) shown.push(`> …（还有 ${rest} 行）`)
  return [`> 引用 ${who}${time}：`, ...shown].join("\n")
}

/**
 * 从带引用头的正文里掐掉引用段，返回给用户看的正文（气泡显示用）。
 * 引用头由 quotePrefix 生成、发送与掐头走同一个函数，前后必然咬合；
 * 用户手改过的（前缀对不上）原样显示，引用 chip 仍按快照渲染。
 */
export function stripQuotePrefix(text: string, quote: { who: string; at?: number; text: string } | undefined): string {
  if (!quote) return text
  const prefix = `${quotePrefix(quote.who, quote.at, quote.text)}\n\n`
  return text.startsWith(prefix) ? text.slice(prefix.length) : text
}

/**
 * 「重新生成」的锚点（纯函数，测试共用）：找某条助手回复**之前**最近的一条
 * 可重跑的用户原话。只收有正文、带 `feedSeq` 的用户消息——旧消息没有 feed
 * 游标，按 seq 重跑无从定位（与编辑重发的边界一致）。
 */
export function previousUserPrompt<T extends { id: string; kind: string }>(
  messages: readonly T[],
  botMsgId: string,
): { id: string; text: string; feedSeq: number } | null {
  const at = messages.findIndex((m) => m.id === botMsgId)
  if (at <= 0) return null
  for (let i = at - 1; i >= 0; i--) {
    const m = messages[i] as T & { text?: string; feedSeq?: number }
    if (m.kind === "user" && m.feedSeq !== undefined && (m.text ?? "").trim() !== "") {
      return { id: m.id, text: m.text as string, feedSeq: m.feedSeq }
    }
  }
  return null
}

/** 预览宿主覆盖（画廊页面标签切换移动端 / 桌面端用）；null = 走真实平台与窗口宽度。 */
const desktopOverride = signal<boolean | null>(null)

export function setDesktopOverride(value: boolean | null): void {
  desktopOverride.set(value)
}

/** 桌面断点：768pt（见 COMPAT C-9）。 */
export const isWide = () => windowSize().width >= 768

/**
 * 是否按桌面布局渲染：
 * 桌面宿主（macOS / Windows / Linux）始终为桌面；
 * 移动或其它平台下窗口宽度达到 768pt 时亦按桌面布局渲染。
 * 避免桌面端启动首帧 windowSize 为 0 时被误判为移动端。
 */
export const useIsDesktop = () => {
  const override = desktopOverride()
  return override !== null ? override : isDesktop() || isWide()
}

/** 旧 `Platform.isDesktop`：macOS / Windows / Linux，以及带鼠标的宽浏览器视口。 */
export const isDesktop = () => {
  const override = desktopOverride()
  return override !== null ? override : platform.idiom === "desktop" || platform.desktop
}

/** 当前安全区（供自定义 padding 使用；`SafeAreaView` 之外的场景）。 */
export const px = (n: number) => n
