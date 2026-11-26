import { WIDGET_SIZE, type WidgetSize } from "../../components/src/kit/kit-widget"

export type MessageSide = "user" | "bot"

export const MESSAGE_COMPACT_WIDTH = 480
export const MESSAGE_BUBBLE_MAX_WIDTH = 620
/** 助理（bot）回复气泡的独立上限：回复通常更长，放宽以减少无谓换行。 */
export const MESSAGE_BOT_BUBBLE_MAX_WIDTH = 860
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

/**
 * 消息流的日期分隔线文案（纯函数）：按本地日历日分组，今天 / 昨天 / 更早给
 * 「M月D日 周X」，跨年再带年份。UI 在渲染时算，模型与存储都不写。
 */
export function dayDividerLabel(at: number, now: number): string {
  const d = new Date(at)
  const n = new Date(now)
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diffDays = Math.round((day(n) - day(d)) / 86400000)
  const weekday = "周" + "一二三四五六日"[((d.getDay() + 6) % 7)]
  const md = `${d.getMonth() + 1}月${d.getDate()}日`
  if (diffDays === 0) return "今天"
  if (diffDays === 1) return "昨天"
  const withYear = d.getFullYear() !== n.getFullYear() ? `${d.getFullYear()}年` : ""
  return `${withYear}${md} ${weekday}`
}

/** 两个时间戳是否落在同一个本地日历日（日期分隔线只在不同日之间插一行）。 */
export function sameLocalDay(a: number, b: number): boolean {
  const x = new Date(a)
  const y = new Date(b)
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate()
}

export function messageRowLayout(side: MessageSide, viewportWidth: number) {
  const user = side === "user"
  const compact = viewportWidth < MESSAGE_COMPACT_WIDTH
  return {
    // 气泡列按内容收缩（flexShrink 1 + maxWidth）。用户消息沿用 78% 视口与 620pt 双上限；
    // 助理回复通常更长，放宽到 90% 视口与 860pt，让长文少换行、更易读。
    // 短消息时操作列紧贴气泡边缘，不再隔着固定列宽的空白。
    bubbleMaxWidth: user
      ? Math.min(viewportWidth * 0.78, MESSAGE_BUBBLE_MAX_WIDTH)
      : Math.min(viewportWidth * 0.9, MESSAGE_BOT_BUBBLE_MAX_WIDTH),
    bubbleMinWidth: 0,
    rowDirection: user ? ("row-reverse" as const) : ("row" as const),
    rowJustify: "flex-start" as const,
    toolsAlign: user ? ("flex-end" as const) : ("flex-start" as const),
    metaAlign: user ? ("end" as const) : ("start" as const),
    compact,
    buttonSize: compact ? 18 : 22,
  }
}
