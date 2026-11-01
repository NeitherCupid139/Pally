// timeline/model.ts —— 时间线的数据模型：事件条目 / 自动化 / 排序与文案工具（自 Timeline.tsx 拆出，纯搬移）。

import { Icons, type IconsName } from "../../../../components/src/Icons"
import type { Bot } from "../../data"
import { getItem, setItem } from "../../store"
import { bridgeCommand } from "../../bridge"
import { CLI_BOT, type Task } from "../Tasks"

/** 面板底色。`ScrollShadow` 的渐隐层只吃单色，三处（停靠 / 展开 / 月历）同源。 */
export const PANEL = "#FAFAF9"
/** 全册唯一的「当下」色（今天 / 现在）。 */
export const ACCENT = "#1FA97A"

/** 事件归属：自己的日程 / 某个助理的活 / 一条自动化。 */
export type Owner = { kind: "you" } | { kind: "bot"; bot: Bot } | { kind: "auto" }

export interface Entry {
  /** 助理事件对应的 bot（点了打开它的会话）。 */
  botId?: string
  /** 自动化事件对应的条目（点了跳到自动化管理）。 */
  automationId?: string
  /** `HH:MM`，排序键。 */
  at: string
  title: string
  sub?: string
  icon: IconsName
  owner: Owner
  state: "your" | "needs" | "working" | "done" | "auto"
}

/** 状态 → 图标底色 / 图标色 / 轴点色。中性档给「你自己的日程」与「已完成」。
 *  自动化单独占一档淡紫——它是「机器替你定时干的事」，与日程、助理任务都不同。 */
export const LOOK: Record<Entry["state"], { tint: string; fg: string; dot: string }> = {
  your: { tint: "rgba(0,0,0,0.055)", fg: "rgba(0,0,0,0.5)", dot: "rgba(0,0,0,0.16)" },
  needs: { tint: "#FBEBDD", fg: "#B4520F", dot: "#D9640F" },
  working: { tint: "#E6EEFD", fg: "#2457C5", dot: "#2F6BEA" },
  done: { tint: "rgba(0,0,0,0.05)", fg: "rgba(0,0,0,0.42)", dot: "rgba(0,0,0,0.2)" },
  auto: { tint: "#ECEBF9", fg: "#5B54C4", dot: "#7A72D6" },
}

/** 助理任务的状态图标（颜色由 `LOOK` 给，这里只管字形）。 */
export const TASK_ICON: Record<Task["kind"], IconsName> = {
  needs: "bell",
  working: "loader",
  done: "check",
}

/** 你的日程（本地示例；真实数据要等日历连接器与 `pally` 的 calendar 工具）。
 *  只带字形——颜色不再逐条定制。 */
export const YOUR_DAY: {
  /** 相对今天的天数：-1 昨天 / 0 今天 / +1 明天。 */
  day: number
  at: string
  title: string
  sub: string
  icon: IconsName
}[] = [
  { day: -1, at: "15:00", title: "供应商报价复盘", sub: "昨天 · 会议室 305", icon: "calendar-days" },
  { day: -1, at: "19:30", title: "健身房 · 上肢训练", sub: "昨天 · 1 小时", icon: "dumbbell" },
  { day: 0, at: "09:30", title: "晨会前过一遍今日计划", sub: "15 分钟 · 自己", icon: "coffee" },
  { day: 0, at: "10:00", title: "产品设计周会", sub: "会议室 402 · 5 人", icon: "calendar-days" },
  { day: 0, at: "12:30", title: "午饭：楼下新开的面馆", sub: "地铁 1 号线 · 步行 6 分钟", icon: "coffee" },
  { day: 0, at: "14:30", title: "跨部门沟通", sub: "线上腾讯会议", icon: "calendar-days" },
  { day: 0, at: "16:00", title: "架构评审", sub: "会议室 301 · 重点", icon: "calendar-days" },
  { day: 0, at: "20:00", title: "付这个月的房租", sub: "每月 20 号 · 记得核对水电", icon: "receipt" },
  { day: 1, at: "10:30", title: "季度 OKR 对齐", sub: "明天 · 线上", icon: "calendar-days" },
  { day: 1, at: "18:00", title: "和 Simon 吃饭", sub: "明天 · 湖滨银泰", icon: "coffee" },
]

export const TASK_SUB: Record<Task["kind"], string> = {
  needs: "等你确认",
  working: "正在处理",
  done: "已完成",
}

/* ---------------------------------------------------------- 自动化 / 定时任务 */

/** 自动化 / 定时任务（本地示例；真实执行要等 `pally` 的 schedule 能力，见 PRD「后续自动化」）。
 *  `cadence` 是机器可读的触发周期，日程流与月历格子的点都由它派生。 */
export type Cadence =
  | { kind: "daily"; at: string }
  | { kind: "weekly"; weekday: number; at: string }
  | { kind: "monthly"; dom: number; at: string }

export interface Automation {
  id: string
  name: string
  /** 干什么（一行说明）。 */
  detail: string
  icon: IconsName
  /** 开关：停用的不触发、不进日程流与月历，但仍留在管理列表里。 */
  on: boolean
  cadence: Cadence
}

export const AUTOMATIONS: Automation[] = [
  { id: "a-brief", name: "早安简报", detail: "汇总今日日程、天气与未读邮件", icon: "sun", on: true, cadence: { kind: "daily", at: "08:00" } },
  { id: "a-photos", name: "备份照片", detail: "把本周新照片备份到云端", icon: "image", on: true, cadence: { kind: "weekly", weekday: 0, at: "22:00" } },
  { id: "a-rent", name: "房租提醒", detail: "核对水电，并提醒付房租", icon: "receipt", on: true, cadence: { kind: "monthly", dom: 20, at: "09:00" } },
  { id: "a-mail", name: "晚间邮件摘要", detail: "把未读邮件整理成一份摘要", icon: "inbox", on: false, cadence: { kind: "daily", at: "18:30" } },
]

export const CADENCE_KIND: Record<Cadence["kind"], string> = {
  daily: "每天",
  weekly: "每周",
  monthly: "每月",
}

/** 周期 → 人读描述（「每天 08:00」「每周日 22:00」「每月 20 号 09:00」）。 */
export function cadenceText(c: Cadence): string {
  if (c.kind === "daily") return `每天 ${c.at}`
  if (c.kind === "weekly") return `每${WEEKDAY_LONG[c.weekday]} ${c.at}`
  return `每月 ${c.dom} 号 ${c.at}`
}

/** 某条自动化是否落在相对今天 `offset` 天那一天。 */
export function runsOn(c: Cadence, now: Date, offset: number): boolean {
  const d = dateOf(now, offset)
  if (c.kind === "daily") return true
  if (c.kind === "weekly") return d.getDay() === c.weekday
  return d.getDate() === c.dom
}

/** 下次触发：从今天（含）起找第一个「周期命中且时刻还没过」的日子，最多看 40 天。 */
export function nextRun(c: Cadence, now: Date): { offset: number; at: string } | null {
  const t = nowHHMM()
  for (let i = 0; i <= 40; i++) {
    if (!runsOn(c, now, i)) continue
    if (i === 0 && c.at <= t) continue
    return { offset: i, at: c.at }
  }
  return null
}

/** 「下次」的人读标签：今天 / 明天 / M 月 d 日 + 时刻；找不到显示「—」。 */
export function nextLabel(c: Cadence, now: Date): string {
  const n = nextRun(c, now)
  if (!n) return "—"
  if (n.offset === 0) return `今天 ${n.at}`
  if (n.offset === 1) return `明天 ${n.at}`
  const d = dateOf(now, n.offset)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${n.at}`
}

/** `HH:MM` 校验（编辑器保存时用）。 */
export const isTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s)

/** 助理任务的落轴时刻：任务本身没有时间戳，按**稳定键排好序**再按序派生
 *  （08:20 起每 37 分钟一格）。按序而非按入参顺序，是为了让同一批任务每次都
 *  落在同一格——原来按下标直接取，宿主快照换个顺序或增删一条，整列都会重排。 */
export const taskAt = (i: number) => {
  const base = 8 * 60 + 20 + i * 37
  const h = Math.floor(base / 60) % 24
  const m = base % 60
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

export function buildEntries(tasks: Task[], autos: Automation[], day: number, now: Date): Entry[] {
  const mine: Entry[] = YOUR_DAY.filter((e) => e.day === day).map((e) => ({
    at: e.at,
    title: e.title,
    sub: e.sub,
    icon: e.icon,
    owner: { kind: "you" },
    state: "your",
  }))
  // 助理的活只有今天的（任务没有日期，全部落在当天）。
  const theirs: Entry[] =
    day === 0
      ? tasks
          .map((t) => ({ t, key: `${t.kind}:${t.bot.id}:${t.title}` }))
          .sort((a, b) => a.key.localeCompare(b.key))
          .map(({ t }, i) => ({
            at: taskAt(i),
            title: t.title,
            sub: TASK_SUB[t.kind],
            icon: TASK_ICON[t.kind],
            owner: { kind: "bot", bot: t.bot } as Owner,
            botId: t.bot.id,
            state: t.kind,
          }))
      : []
  // 自动化按各自的触发时刻落在当天（可跨日：每天 / 每周 / 每月）；停用的不出现。
  const runs: Entry[] = autos
    .filter((a) => a.on && runsOn(a.cadence, now, day))
    .map((a) => ({
      at: a.cadence.at,
      title: a.name,
      sub: a.detail,
      icon: a.icon,
      owner: { kind: "auto" } as Owner,
      automationId: a.id,
      state: "auto",
    }))
  return [...mine, ...theirs, ...runs].sort((a, b) => a.at.localeCompare(b.at))
}

/** 相对今天的天数 → Date（当天零点）。 */
export function dateOf(now: Date, offset: number): Date {
  const t = new Date(now)
  t.setDate(t.getDate() + offset)
  return t
}

export const WEEKDAY_LONG = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]

export const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"]

/** 相对今天的天数 → 「M月d日 · 今天 / 周X」（面板标题的副行）。 */
export function dayLabel(now: Date, offset: number): string {
  const t = dateOf(now, offset)
  const rel = offset === 0 ? "今天" : offset === -1 ? "昨天" : offset === 1 ? "明天" : undefined
  const md = `${t.getMonth() + 1}月${t.getDate()}日`
  return rel ? `${md} · ${rel}` : `${md} · ${WEEKDAY_LONG[t.getDay()]}`
}

/** 当天 `HH:MM`（与排序键同款格式）。 */
export const nowHHMM = () => {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}
