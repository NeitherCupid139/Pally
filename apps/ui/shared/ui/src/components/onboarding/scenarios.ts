// onboarding/scenarios.ts —— 引导尾声在消息流里展示的交互场景示例（天气 / 股票 / 待办）。
// 仅用于首次引导的场景预览，不进入真实会话工具链路。

import type { WeatherCurrent, WeatherDay } from "../../../../components/src/kit/kit-weather"
import type { StockCandle, StockPeriod } from "../../../../components/src/kit/kit-stock"
import type { TodoItem } from "../../../../components/src/kit/kit-todo"

export const ONBOARDING_WEATHER: {
  place: string
  current: WeatherCurrent
  days: WeatherDay[]
} = {
  place: "上海",
  current: {
    temp: 22,
    feels_like: 21,
    humidity: 58,
    wind_kph: 11,
    code: 0,
    text: "晴朗",
  },
  days: [
    { day: "今天", tab: "今天", icon: "sun", sky: "clear", cond: "晴朗", t: 22, hi: 25, lo: 15, precip_prob: 0, precip_mm: 0 },
    { day: "明天", tab: "明天", icon: "cloud", sky: "cloudy", cond: "多云", t: 20, hi: 23, lo: 14, precip_prob: 15, precip_mm: 0 },
    { day: "周六", tab: "周六", icon: "rain", sky: "rain", cond: "小雨", t: 17, hi: 19, lo: 13, precip_prob: 70, precip_mm: 4.2 },
    { day: "周日", tab: "周日", icon: "sun", sky: "clear", cond: "晴转多云", t: 23, hi: 26, lo: 16, precip_prob: 5, precip_mm: 0 },
    { day: "周一", tab: "周一", icon: "sun", sky: "clear", cond: "晴", t: 24, hi: 26, lo: 16, precip_prob: 0, precip_mm: 0 },
    { day: "周二", tab: "周二", icon: "cloud", sky: "cloudy", cond: "多云", t: 21, hi: 24, lo: 15, precip_prob: 20, precip_mm: 0 },
    { day: "周三", tab: "周三", icon: "sun", sky: "clear", cond: "晴朗", t: 22, hi: 25, lo: 15, precip_prob: 0, precip_mm: 0 },
  ],
}

const STOCK_END = 228.6
const STOCK_N = 24
const MONTHS = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"]
const DAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]
const STOCK_END_DATE = new Date(2026, 10, 19, 15, 0)

const STOCK_SPECS: Record<
  string,
  { chg: number; vol: number; span: number; caption: string; label: string; seed: number }
> = {
  "1H": { chg: 0.0048, vol: 0.0014, span: 36e5, caption: "过去一小时", label: "1时", seed: 5 },
  "1D": { chg: 0.0215, vol: 0.0055, span: 864e5, caption: "过去一天", label: "1日", seed: 13 },
  "1W": { chg: -0.018, vol: 0.012, span: 6048e5, caption: "过去一周", label: "1周", seed: 23 },
  "1M": { chg: 0.084, vol: 0.024, span: 2592e6, caption: "过去一个月", label: "1月", seed: 37 },
}

function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function genCandles(spec: (typeof STOCK_SPECS)[string]): StockCandle[] {
  const rand = mulberry32(spec.seed)
  const start = STOCK_END / (1 + spec.chg)
  const out: StockCandle[] = []
  let prev = start
  for (let i = 0; i < STOCK_N; i++) {
    const base = start * (1 + (spec.chg * (i + 1)) / STOCK_N)
    const c = i === STOCK_N - 1 ? STOCK_END : base + (rand() - 0.5) * 2 * spec.vol * start
    const o = prev
    const h = Math.max(o, c) + rand() * spec.vol * start * 0.6
    const l = Math.min(o, c) - rand() * spec.vol * start * 0.6
    out.push({ o, c, h, l })
    prev = c
  }
  return out
}

const pad2 = (n: number): string => (n < 10 ? `0${n}` : `${n}`)

function stockTimeLabel(key: string, i: number): string {
  const span = STOCK_SPECS[key].span
  const d = new Date(STOCK_END_DATE.getTime() - ((STOCK_N - 1 - i) * span) / STOCK_N)
  const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
  if (key === "1H" || key === "1D") return hm
  if (key === "1W") return `${DAYS[d.getDay()]} ${hm}`
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`
}

const STOCK_PERIODS: StockPeriod[] = Object.keys(STOCK_SPECS).map((key) => {
  const spec = STOCK_SPECS[key]
  const candles = genCandles(spec)
  return {
    key,
    label: spec.label,
    caption: spec.caption,
    change: spec.chg,
    candles,
    labels: candles.map((_, i) => stockTimeLabel(key, i)),
  }
})

export const ONBOARDING_STOCK = {
  name: "Apple",
  pair: "AAPL / USD",
  price: STOCK_END,
  periods: STOCK_PERIODS,
}

export const ONBOARDING_TODO: {
  title: string
  items: TodoItem[]
  footer: string
} = {
  title: "今天的待办",
  items: [
    { text: "回复产品评审邮件", note: "16:00 前", done: false },
    { text: "确认下周出差航班与酒店", note: "明早", done: false },
    { text: "整理本周会议纪要", done: true },
  ],
  footer: "示例卡片 · 可直接勾选体验",
}

export const ONBOARDING_WEATHER_PROMPT = "今天上海天气怎么样？"
export const ONBOARDING_VOICE_STOCK_PROMPT = "帮我看看苹果今天的股票行情"

export const ONBOARDING_PROMPTS = [
  "查一下今天天气",
  "看看苹果最近股价走势",
  "帮我整理今天的待办清单",
  "100 美元现在换多少人民币？",
]
