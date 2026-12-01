import { WIDGET_SIZE, type WidgetSize } from "../../components/src/kit/kit-widget"

export type MessageSide = "user" | "bot"

export const MESSAGE_COMPACT_WIDTH = 480
/** 用户消息气泡上限：放宽到与底部输入框同宽（780pt），长提问不再过早折行。 */
export const MESSAGE_BUBBLE_MAX_WIDTH = 780
/** 助理（bot）回复气泡上限：宽屏下进一步放宽到 960pt，减少长文/代码块无谓换行。 */
export const MESSAGE_BOT_BUBBLE_MAX_WIDTH = 960
/** 气泡外侧为悬浮操作扇（ActionFan）预留的最小水平安全区（含列表左右留白）。 */
export const MESSAGE_ACTION_RESERVE = 96
export const MESSAGE_ACTION_RESERVE_COMPACT = 72
/** 对话中卡片切到中卡（600×300）所需的最小容器宽度。 */
export const CARD_MEDIUM_MIN_WIDTH = WIDGET_SIZE.medium.width

/** 当前可用宽度是否放得下中卡（600×300）。 */
export function canFitMediumCard(availableWidth: number): boolean {
  return availableWidth >= CARD_MEDIUM_MIN_WIDTH
}

/** 根据用户偏好档位与当前可用宽度，算出对话卡片实际渲染尺寸：
 *  宽度不足（< 600）时自动降为小卡；宽度恢复充足时回到用户偏好档位。 */
export function resolveWidgetCardSize(preferred: WidgetSize, availableWidth: number): WidgetSize {
  return canFitMediumCard(availableWidth) ? preferred : "small"
}

import { t } from "./i18n"

/**
 * 消息流的日期分隔线文案（纯函数）：按本地日历日分组，今天 / 昨天 / 更早给
 * 「M月D日 周X」，跨年再带年份。UI 在渲染时算，模型与存储都不写。
 */
export function dayDividerLabel(at: number, now: number): string {
  const d = new Date(at)
  const n = new Date(now)
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diffDays = Math.round((day(n) - day(d)) / 86400000)
  if (diffDays === 0) return t("date.today")
  if (diffDays === 1) return t("date.yesterday")
  const wdIdx = (d.getDay() + 6) % 7
  const weekday = t(`date.weekday.${wdIdx}` as
    | "date.weekday.0"
    | "date.weekday.1"
    | "date.weekday.2"
    | "date.weekday.3"
    | "date.weekday.4"
    | "date.weekday.5"
    | "date.weekday.6")
  const datePart =
    d.getFullYear() !== n.getFullYear()
      ? t("date.ymd", { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() })
      : t("date.md", { month: d.getMonth() + 1, day: d.getDate() })
  return `${datePart} ${weekday}`
}

/** 两个时间戳是否落在同一个本地日历日（日期分隔线只在不同日之间插一行）。 */
export function sameLocalDay(a: number, b: number): boolean {
  const x = new Date(a)
  const y = new Date(b)
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate()
}

export function messageRowLayout(side: MessageSide, availableWidth: number) {
  const user = side === "user"
  const compact = availableWidth < MESSAGE_COMPACT_WIDTH
  const fanReserve = compact ? MESSAGE_ACTION_RESERVE_COMPACT : MESSAGE_ACTION_RESERVE
  // 响应式宽度：宽屏下用户 780pt / 助理 960pt；窗口缩窄或打开侧边栏/工作面板时，
  // 始终扣除 fanReserve，确保气泡外侧为悬浮操作扇（ActionFan）留出足够展示空间。
  const maxBySpace = Math.max(200, availableWidth - fanReserve)
  const ratio = user ? 0.84 : 0.92
  const cap = user ? MESSAGE_BUBBLE_MAX_WIDTH : MESSAGE_BOT_BUBBLE_MAX_WIDTH
  return {
    bubbleMaxWidth: Math.min(availableWidth * ratio, maxBySpace, cap),
    bubbleMinWidth: 0,
    rowDirection: user ? ("row-reverse" as const) : ("row" as const),
    rowJustify: "flex-start" as const,
    toolsAlign: user ? ("flex-end" as const) : ("flex-start" as const),
    metaAlign: user ? ("end" as const) : ("start" as const),
    compact,
    buttonSize: compact ? 18 : 22,
  }
}
