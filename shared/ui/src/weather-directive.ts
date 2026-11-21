// weather-directive.ts —— 任务结果里的天气指令（````weather` JSON 围栏）。
//
// 模型在正文末尾只写**请求形状**的围栏（城市 + 天数）；CLI 在结果落库前用
// Open-Meteo 确定性取数并替换成完整 `WeatherView`（`apps/cli/src/weather.rs`，
// ADR-0021）。这里只做严格解析，不取数：
//
//   ```weather
//   {"place":"舟山","source":"open-meteo",
//    "current":{"temp":18.6,"feels_like":16.1,"humidity":62,"wind_kph":19.5,"code":3,"text":"阴"},
//    "days":[{"day":"11 月 7 日","tab":"今天","icon":"rain","sky":"rain","cond":"小毛毛雨","t":18.6,"hi":19.8,"lo":17.5}]}
//   ```
//
// 解析结果拆成「正文 + 天气视图」：正文照旧走文字气泡，每个合法视图直接生成一条
// `kind:"weather"` 的 **ready** 消息（带 `data`），由首方 `WeatherCard` 渲染。
//
// 严格解析：围栏标记必须是 `weather`、块体 ≤ 8 KiB、JSON 结构合法且字段类型正确。
// 任何一项不满足 → **整段回落正文**（不猜、不半解析：宁可把原文给用户看，也不显示
// 一张错的天气卡）。

import type { Message, WeatherView, WeatherDayView, WeatherIcon, WeatherSky } from "./data"

/** 单块体积上限：异常输出不拖垮解析与消息流。 */
export const MAX_WEATHER_DIRECTIVE = 8 * 1024

/** 围栏：语言标记必须正好是 `weather`（后面只允许空白）。 */
const FENCE = /```weather[ \t]*\r?\n([\s\S]*?)```/g

const ICONS: WeatherIcon[] = ["sun", "cloud", "rain", "bolt"]
const SKIES: WeatherSky[] = ["clear", "cloudy", "rain", "storm"]

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)
const isNumOrNull = (v: unknown): v is number | null => v === null || isNum(v)

function parseDay(v: unknown): WeatherDayView | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null
  const d = v as Record<string, unknown>
  if (
    typeof d.day !== "string" ||
    typeof d.tab !== "string" ||
    typeof d.cond !== "string" ||
    !ICONS.includes(d.icon as WeatherIcon) ||
    !SKIES.includes(d.sky as WeatherSky) ||
    !isNum(d.t) ||
    !isNum(d.hi) ||
    !isNum(d.lo) ||
    (d.precip_prob !== undefined && !isNumOrNull(d.precip_prob)) ||
    (d.precip_mm !== undefined && !isNumOrNull(d.precip_mm))
  ) {
    return null
  }
  return {
    day: d.day,
    tab: d.tab,
    icon: d.icon as WeatherIcon,
    sky: d.sky as WeatherSky,
    cond: d.cond,
    t: d.t,
    hi: d.hi,
    lo: d.lo,
    ...(d.precip_prob !== undefined ? { precip_prob: d.precip_prob as number | null } : {}),
    ...(d.precip_mm !== undefined ? { precip_mm: d.precip_mm as number | null } : {}),
  }
}

/** 一段围栏体 → 天气视图；不合法返回 null。
 *  通用卡片围栏（`card-directive.ts`）复用同一套严格校验。 */
export function parseWeatherView(body: string): WeatherView | null {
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

  const place = rec.place
  if (typeof place !== "string" || place.trim() === "") return null

  const cur = rec.current
  if (typeof cur !== "object" || cur === null || Array.isArray(cur)) return null
  const c = cur as Record<string, unknown>
  if (
    typeof c.text !== "string" ||
    !isNumOrNull(c.temp) ||
    !isNumOrNull(c.feels_like) ||
    !isNumOrNull(c.humidity) ||
    !isNumOrNull(c.wind_kph) ||
    !isNumOrNull(c.code)
  ) {
    return null
  }

  const rawDays = rec.days
  if (!Array.isArray(rawDays) || rawDays.length === 0) return null
  const days: WeatherDayView[] = []
  for (const item of rawDays) {
    const d = parseDay(item)
    if (!d) return null
    days.push(d)
  }

  const requestedDays =
    isNum(rec.requested_days) && rec.requested_days >= 1
      ? Math.min(days.length, Math.max(1, Math.round(rec.requested_days)))
      : undefined

  return {
    place: place.trim(),
    source: typeof rec.source === "string" && rec.source.trim() ? rec.source : "search",
    ...(requestedDays !== undefined ? { requested_days: requestedDays } : {}),
    current: {
      temp: c.temp as number | null,
      feels_like: c.feels_like as number | null,
      humidity: c.humidity as number | null,
      wind_kph: c.wind_kph as number | null,
      code: c.code as number | null,
      text: c.text,
    },
    days,
  }
}

export interface WeatherReply {
  /** 去掉合法天气围栏后的正文（trim）；围栏非法时是原文。 */
  text: string
  /** 解析出的天气视图，按出现顺序。 */
  views: WeatherView[]
}

/**
 * 拆分一条任务结果。
 * - 没有天气围栏 → `text` 是原文、`views` 为空（照常显示文字）。
 * - 有合法围栏 → `text` 是块外正文（可能为空串）、`views` 非空。
 * - 有围栏但不合法（坏 JSON / 体积超限 / 字段不对）→ 整段回落原文。
 */
export function parseWeatherReply(raw: string): WeatherReply {
  const views: WeatherView[] = []
  const spans: { start: number; end: number }[] = []

  FENCE.lastIndex = 0
  for (let m = FENCE.exec(raw); m !== null; m = FENCE.exec(raw)) {
    const view = parseWeatherView(m[1] ?? "")
    if (!view) return { text: raw, views: [] }
    views.push(view)
    spans.push({ start: m.index, end: m.index + m[0].length })
  }

  if (views.length === 0) return { text: raw, views: [] }

  let text = ""
  let cursor = 0
  for (const span of spans) {
    text += raw.slice(cursor, span.start)
    cursor = span.end
  }
  text += raw.slice(cursor)

  return { text: text.trim(), views }
}

export interface WeatherPlan {
  /** 正文气泡（空串 = 不出气泡）。 */
  text: string
  /** 直接可渲染的 weather 消息（ready 态，带 data）。 */
  messages: Message[]
}

/** 任务结果 → 正文 + 天气消息（纯函数；App 负责实际 push）。 */
export function planWeatherReply(raw: string, newId: () => string): WeatherPlan {
  const reply = parseWeatherReply(raw)
  return {
    text: reply.text,
    messages: reply.views.map((view) => ({
      id: newId(),
      kind: "weather",
      city: view.place,
      days: view.requested_days ?? view.days.length,
      state: "ready",
      data: view,
    })),
  }
}
