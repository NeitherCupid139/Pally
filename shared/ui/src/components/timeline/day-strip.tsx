// timeline/day-strip.tsx —— 顶部日期条（-3..+3 天）（自 Timeline.tsx 拆出，纯搬移）。

import { Icons, type IconsName } from "../../../../components/src/Icons"
import type { Bot } from "../../data"
import { getItem, setItem } from "../../store"
import { bridgeCommand } from "../../bridge"
import { CLI_BOT, type Task } from "../Tasks"
import Avatar from "../Avatar"
import ComputerScreen, { type Screen } from "../ComputerScreen"
import { Text, View, signal, type JSX } from "nsh"
import { PANEL, ACCENT, WEEKDAY_LONG, dateOf, dayLabel } from "./model"

/* --------------------------------------------------------------- 日期条 */

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"]

/** 5 天条（今天居中）：选中 = 实心墨色片。选中的是**相对天数**，月历选了
 *  5 天条之外的日期也能对上。
 *
 *  今天那颗小绿点是**常驻占位**（选中时透明），不是条件挂载——条件渲染会
 *  改整条的高度，切日期时下面的列表跟着上下跳。 */
export function DayStrip(props: { now: Date; day: () => number; onSelect: (offset: number) => void }) {
  const days = () => {
    const out: { d: number; w: string; offset: number }[] = []
    for (let i = -2; i <= 2; i++) {
      const t = dateOf(props.now, i)
      out.push({ d: t.getDate(), w: WEEKDAYS[t.getDay()], offset: i })
    }
    return out
  }
  return (
    <View
      style={{
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 12,
        paddingBottom: 8,
        gap: 4,
      }}
    >
      {days().map((d) => {
        const on = props.day() === d.offset
        return (
          <View
            onPress={() => props.onSelect(d.offset)}
            role="button"
            accessibilityLabel={`${d.d} 日 周${d.w}`}
            accessibilityState={{ selected: on }}
            style={{
              flex: 1,
              alignItems: "center",
              gap: 3,
              paddingVertical: 8,
              borderRadius: 14,
              backgroundColor: on ? "#141414" : "transparent",
            }}
          >
            <Text
              style={{
                fontSize: 10.5,
                fontWeight: "500",
                color: on ? "rgba(255,255,255,0.62)" : "rgba(0,0,0,0.34)",
              }}
            >
              {d.w}
            </Text>
            <Text
              style={{
                fontSize: 16,
                fontWeight: on ? "600" : "500",
                color: on ? "#fff" : "rgba(0,0,0,0.82)",
                fontVariant: ["tabular-nums"],
              }}
            >
              {d.d}
            </Text>
            {/* 常驻占位：今天是 accent 点，其余（含选中态）透明，行高恒定。 */}
            <View
              style={{
                width: 4,
                height: 4,
                borderRadius: 999,
                backgroundColor: d.offset === 0 && !on ? ACCENT : "transparent",
              }}
            />
          </View>
        )
      })}
    </View>
  )
}
