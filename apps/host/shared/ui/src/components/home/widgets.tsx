// home/widgets.tsx —— 主页布局模型：槽位 / 注册表 / 默认布局 / 迁移（自 Home.tsx 拆出，纯搬移）。

import type { JSX } from "nsgo"
import { AppTile } from "../Avatar"
import { Icons } from "../../../../components/src/Icons"
import { getItem, setItem } from "../../store"

/* -------------------------------------------------------------- widgets */

export type Size = "s" | "m" | "l"
export type WidgetId = "board" | "calendar" | "reminders" | "mail"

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
  mail: {
    name: "邮件",
    desc: "整理好的重要收件箱",
    icon: <AppTile app="mail" size={22} />,
  },
}

// 推荐页小组件区默认布局：任务看板占满一行，下方并排日历与提醒事项；
// 邮件等其余组件可经「自定义 → 添加组件」自由增删与拖拽调整宽度。
export const DEFAULT_LAYOUT: Slot[] = [
  { id: "board", size: "m" },
  { id: "calendar", size: "s" },
  { id: "reminders", size: "s" },
]

export const LAYOUT_KEY = "bots.recommend.widgets.v1"
/** 存量布局解析：校验过的 Slot 数组（空数组合法——主页可以清空）；
 *  没存过或坏数据回默认布局（= 空）。v1 键的存量被旧迁移逻辑（短布局一律
 *  弹回默认）污染成看板 + 三卡，弃用不再读。 */
export function parseLayout(raw: string | null): Slot[] {
  try {
    const parsed = JSON.parse(raw ?? "null") as unknown
    if (!Array.isArray(parsed)) return DEFAULT_LAYOUT
    const seen = new Set<string>()
    return parsed.filter(
      (x): x is Slot =>
        !!x &&
        typeof x === "object" &&
        (x as Slot).id in WIDGETS &&
        ["s", "m", "l"].includes((x as Slot).size) &&
        !seen.has((x as Slot).id) &&
        !!seen.add((x as Slot).id),
    )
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
