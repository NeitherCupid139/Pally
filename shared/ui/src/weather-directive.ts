// weather-directive.ts —— 任务结果里的天气指令（````weather` JSON 围栏）。
//
// 模型查完天气后，在正文末尾附一段围栏块：
//
//   ```weather
//   {"city":"上海","days":3}
//   ```
//
// 这里把它拆成「正文 + 天气请求」：正文照旧走文字气泡，每个请求生成一条
// `kind: "weather"` 消息，并向宿主发 `weather` 命令（宿主去 `GET /v1/weather`
// 取真实数据，回 `weatherResult` 后由 App 回填）。
//
// 严格解析：围栏标记必须是 `weather`、块体 ≤ 4 KiB、JSON 结构合法（`city` 是
// 非空字符串，`days` 可选整数 1..7、省略即 1）。任何一项不满足 → **整段回落
// 正文**（不猜、不半解析：宁可把原文给用户看，也不显示一张错的天气卡）。

import type { Message } from "./data"

export interface WeatherRequest {
  /** 城市名（模型原话里给的名字）。 */
  city: string
  /** 预报天数（1..7；省略即 1）。 */
  days: number
}

export interface WeatherReply {
  /** 去掉合法天气围栏后的正文（trim）；围栏非法时是原文。 */
  text: string
  /** 解析出的天气请求，按出现顺序。 */
  requests: WeatherRequest[]
}

/** 单块体积上限：异常输出不拖垮解析与消息流。 */
export const MAX_WEATHER_DIRECTIVE = 4 * 1024

/** 围栏：语言标记必须正好是 `weather`（后面只允许空白）。 */
const FENCE = /```weather[ \t]*\r?\n([\s\S]*?)```/g

/** 一段围栏体 → 天气请求；不合法返回 null。 */
function parseOne(body: string): WeatherRequest | null {
  const raw = body.trim()
  if (raw === "" || raw.length > MAX_WEATHER_DIRECTIVE) return null
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null
  const rec = value as Record<string, unknown>
  const city = rec.city
  if (typeof city !== "string" || city.trim() === "") return null
  let days = 1
  if (rec.days !== undefined) {
    const d = rec.days
    if (typeof d !== "number" || !Number.isInteger(d) || d < 1 || d > 7) return null
    days = d
  }
  return { city: city.trim(), days }
}

/**
 * 拆分一条任务结果。
 * - 没有天气围栏 → `text` 是原文、`requests` 为空（照常显示文字）。
 * - 有合法围栏 → `text` 是块外正文（可能为空串）、`requests` 非空。
 * - 有围栏但不合法（坏 JSON / 体积超限 / 字段不对）→ 整段回落原文。
 */
export function parseWeatherReply(raw: string): WeatherReply {
  const requests: WeatherRequest[] = []
  const spans: { start: number; end: number }[] = []

  FENCE.lastIndex = 0
  for (let m = FENCE.exec(raw); m !== null; m = FENCE.exec(raw)) {
    const req = parseOne(m[1] ?? "")
    if (!req) return { text: raw, requests: [] }
    requests.push(req)
    spans.push({ start: m.index, end: m.index + m[0].length })
  }

  if (requests.length === 0) return { text: raw, requests: [] }

  let text = ""
  let cursor = 0
  for (const span of spans) {
    text += raw.slice(cursor, span.start)
    cursor = span.end
  }
  text += raw.slice(cursor)

  return { text: text.trim(), requests }
}

/** 一条天气请求的落地形状：消息 + 要发的宿主命令。 */
export interface WeatherDispatch {
  /** 消息 id 同时用作桥命令的 `requestId`（宿主回执按它找回消息）。 */
  requestId: string
  /** 推进会话的天气消息（loading 态，等宿主回填）。 */
  message: Message
  /** 发给宿主的桥命令。 */
  command: { name: "weather"; args: { requestId: string; city: string; days: number } }
}

export interface WeatherPlan {
  /** 正文气泡（空串 = 不出气泡）。 */
  text: string
  dispatches: WeatherDispatch[]
}

/** 任务结果 → 正文 + 天气消息/命令（纯函数；App 负责实际 push 与发命令）。 */
export function planWeatherReply(raw: string, newRequestId: () => string): WeatherPlan {
  const reply = parseWeatherReply(raw)
  return {
    text: reply.text,
    dispatches: reply.requests.map((req) => {
      const requestId = newRequestId()
      return {
        requestId,
        message: {
          id: requestId,
          kind: "weather",
          city: req.city,
          days: req.days,
          state: "loading",
        },
        command: { name: "weather", args: { requestId, city: req.city, days: req.days } },
      }
    }),
  }
}