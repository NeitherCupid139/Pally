// sticker-directive —— 对话回复里的 ```sticker 围栏（助理给用户的消息贴贴纸）。
//
// 与卡片围栏（card-directive）不同：贴纸不是一条新消息，而是贴到**触发这条回复
// 的那条用户消息**左下角（用户消息在右、助理从左边贴过来），所以这里只把围栏从
// 正文里拆出来、取出 emoji，由 App 落到该助理最近一条用户消息上（`by:"bot"`）。
// 助理不给自己的回复贴贴纸；每条消息最多一张，后贴的覆盖先贴的。
//
// 围栏形状（一行）：
//   ```sticker
//   {"e":"👍"}
//   ```
// 也容忍直接写一颗 emoji。非法 / 超长 → 忽略该块（不回落整段，贴纸只是点缀，
// 不该因为一颗坏贴纸把整条回复变成原文）。正文里的围栏标记一律剥掉。

const FENCE = /```sticker[ \t]*\r?\n([\s\S]*?)```/g

/** 单颗 emoji 的长度上限：异常输出不拖垮解析。 */
const MAX_EMOJI = 16

function parseEmoji(body: string): string | null {
  const raw = body.trim()
  if (raw === "" || raw.length > MAX_EMOJI * 4) return null
  // 优先 JSON {"e":"…"}；否则把整段当作一颗 emoji。
  let e = raw
  if (raw.startsWith("{")) {
    try {
      const v = JSON.parse(raw) as unknown
      if (typeof v === "object" && v !== null && typeof (v as { e?: unknown }).e === "string") {
        e = (v as { e: string }).e
      } else {
        return null
      }
    } catch {
      return null
    }
  }
  e = e.trim()
  if (e === "" || e.length > MAX_EMOJI) return null
  return e
}

export interface StickerReply {
  /** 剥掉贴纸围栏后的正文（trim）。 */
  text: string
  /** 解析出的贴纸 emoji（多块取最后一颗）；没有则 null。 */
  sticker: string | null
}

/** 拆一条回复：取出贴纸 emoji，并把围栏从正文里剥掉。 */
export function parseStickerReply(raw: string): StickerReply {
  let sticker: string | null = null
  const spans: { start: number; end: number }[] = []
  FENCE.lastIndex = 0
  for (let m = FENCE.exec(raw); m !== null; m = FENCE.exec(raw)) {
    const e = parseEmoji(m[1] ?? "")
    if (e) sticker = e
    spans.push({ start: m.index, end: m.index + m[0].length })
  }
  if (spans.length === 0) return { text: raw, sticker: null }
  let text = ""
  let cursor = 0
  for (const span of spans) {
    text += raw.slice(cursor, span.start)
    cursor = span.end
  }
  text += raw.slice(cursor)
  return { text: text.trim(), sticker }
}