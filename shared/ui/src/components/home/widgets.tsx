// home/widgets.tsx —— 主页布局模型：槽位 / 注册表 / 默认布局 / 迁移（自 Home.tsx 拆出，纯搬移）。

import type { JSX } from "nsh"
import { AppTile } from "../Avatar"
import { Icons } from "../../../../components/src/Icons"
import { getItem, setItem } from "../../store"

/* -------------------------------------------------------------- widgets */

export type Size = "s" | "m" | "l"
export type WidgetId =
  | "board"
  | "calendar"
  | "reminders"
  | "weather"
  | "mail"
  | "health"
  | "music"
  | "notes"
  | "photos"

export interface Slot {
  id: WidgetId
  size: Size
}

export const WIDGETS: Record<WidgetId, { name: string; desc: string; icon: JSX.Element }> = {
  board: {
    name: "任务看板",
    desc: "等待处理、进行中与今日完成三列看板",
    icon: <Icons name="list-checks" size={18} />,
  },
  calendar: {
    name: "日历",
    desc: "今天的日程与会议安排",
    icon: <AppTile app="calendar" size={22} />,
  },
  reminders: {
    name: "提醒事项",
    desc: "今日待办清单与定时提醒",
    icon: <AppTile app="reminders" size={22} />,
  },
  weather: {
    name: "天气",
    desc: "气温、天气与空气质量",
    icon: <AppTile app="weather" size={22} />,
  },
  mail: {
    name: "邮件",
    desc: "整理好的重要收件箱",
    icon: <AppTile app="mail" size={22} />,
  },
  health: {
    name: "健康",
    desc: "步数、活动圆环与睡眠",
    icon: <AppTile app="health" size={22} />,
  },
  music: {
    name: "音乐",
    desc: "正在播放与播放控制",
    icon: <AppTile app="music" size={22} />,
  },
  notes: {
    name: "便签",
    desc: "灵感备忘与速记便签",
    icon: <AppTile app="notes" size={22} />,
  },
  photos: {
    name: "回忆",
    desc: "去年今日相册与精选回忆",
    icon: <AppTile app="photos" size={22} />,
  },
}

// 默认布局：顶部三列任务看板（等待处理 / 进行中 / 今日完成）固定高度 290pt，
// 腾出足够高度展示下方各模拟与连接组件（日历 / 提醒事项 / 天气 / 邮件 / 健康 / 音乐 / 便签 / 回忆）。
export const DEFAULT_LAYOUT: Slot[] = [
  { id: "board", size: "l" },
  { id: "calendar", size: "s" },
  { id: "reminders", size: "s" },
  { id: "weather", size: "s" },
  { id: "mail", size: "s" },
  { id: "health", size: "s" },
  { id: "music", size: "s" },
  { id: "notes", size: "s" },
  { id: "photos", size: "s" },
]

export const LAYOUT_KEY = "bots.home.widgets"
/** 存量布局解析：校验过的 Slot 数组；没存过或坏数据回默认布局。 */
export function parseLayout(raw: string | null): Slot[] {
  try {
    const parsed = JSON.parse(raw ?? "null") as unknown
    if (!Array.isArray(parsed)) return DEFAULT_LAYOUT
    // 旧的拆分统计/任务卡片，迁移为新的看板默认布局
    const hasLegacy = parsed.some(
      (x) => x && typeof x === "object" && ["stats", "needs", "working", "done"].includes(x.id),
    )
    if (hasLegacy) return DEFAULT_LAYOUT
    if (parsed.length <= 5 && !parsed.some((x) => x && typeof x === "object" && (x.id === "reminders" || x.id === "weather"))) {
      return DEFAULT_LAYOUT
    }
    const seen = new Set<string>()
    const slots = parsed.filter(
      (x): x is Slot =>
        !!x &&
        typeof x === "object" &&
        (x as Slot).id in WIDGETS &&
        ["s", "m", "l"].includes((x as Slot).size) &&
        !seen.has((x as Slot).id) &&
        !!seen.add((x as Slot).id),
    )
    return slots.length ? slots : DEFAULT_LAYOUT
  } catch {
    return DEFAULT_LAYOUT
  }
}

/** 编辑态的单个组件框：浮层（移除 / 拖拽改宽 / 前后移）。
 *
 *  2026-10-27 修复：不再解构 props——slot / editing / index / count 全部
 *  收 **accessor**，在哪用读哪（C-28：解构即挂载时快照，尺寸与编辑态
 *  变化后画面全部冻结）。
 *
 *  2026-10-28：尺寸不再用 S/M/L 直接切换，改成拖右下角手柄：`PanResponder`
 *  累计 dx 过阈值就吸附到「半行（s）/ 满行（m）」，高度仍靠各卡自身
 *  `minHeight` 统一（C-48），拖拽只动列跨度（`gridColumn`）。 */
