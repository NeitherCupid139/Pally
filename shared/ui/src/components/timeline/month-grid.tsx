// timeline/month-grid.tsx —— 月历（含自动化触发点与当天高亮）（自 Timeline.tsx 拆出，纯搬移）。

import { Icons, type IconsName } from "../../../../components/src/Icons"
import type { Bot } from "../../data"
import { getItem, setItem } from "../../store"
import { bridgeCommand } from "../../bridge"
import { CLI_BOT, type Task } from "../Tasks"
import Avatar from "../Avatar"
import ComputerScreen, { type Screen } from "../ComputerScreen"
import { Text, View, computed, signal, type JSX } from "nsh"
import { PANEL, ACCENT, AUTOMATIONS, WEEKDAYS, dateOf, runsOn, type Automation } from "./model"

/* --------------------------------------------------------------- 月历 */

/** 月历：能选 5 天条之外的任何日期。选定日 = 实心墨色片，今天带 accent ring，
 *  有日程的格子下面点 1–3 颗小点（这就是「完整日历」的密度来源）。
 *
 *  视图月是局部信号；点在格子里的占位恒定，翻月/切换不跳高。 */
export function MonthGrid(props: {
  now: Date
  day: () => number
  onSelect: (offset: number) => void
  /** 某天有几件事（点最多画 3 颗）。 */
  dotsOn: (offset: number) => number
}) {
  const thisMonth = { y: props.now.getFullYear(), m: props.now.getMonth() }
  const view = signal(thisMonth)
  const label = () => `${view().y} 年 ${view().m + 1} 月`
  const move = (delta: number) =>
    view.update((v) => {
      const d = new Date(v.y, v.m + delta, 1)
      return { y: d.getFullYear(), m: d.getMonth() }
    })
  const cells = computed(() => {
    const first = new Date(view().y, view().m, 1)
    const lead = first.getDay()
    const daysIn = new Date(view().y, view().m + 1, 0).getDate()
    const out: (number | null)[] = []
    for (let i = 0; i < lead; i++) out.push(null)
    for (let d = 1; d <= daysIn; d++) out.push(d)
    return out
  })
  const isThisMonth = () => view().y === thisMonth.y && view().m === thisMonth.m
  /** 相对今天的天数（格子的日期 → 天数差）。 */
  const offsetOf = (d: number) =>
    Math.round((new Date(view().y, view().m, d).getTime() - new Date(thisMonth.y, thisMonth.m, props.now.getDate()).getTime()) / 86400000)
  // 选中日号（若在当前视图月）。
  const selDay = computed(() => {
    const t = dateOf(props.now, props.day())
    return t.getFullYear() === view().y && t.getMonth() === view().m ? t.getDate() : null
  })
  const backToday = () => {
    view.set(thisMonth)
    props.onSelect(0)
  }
  return (
    <View>
      {/* 月导航 */}
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 10 }}>
        <Text style={{ flex: 1, fontSize: 14, fontWeight: "600", letterSpacing: -0.25 }}>{label()}</Text>
        <If when={props.day() !== 0 || !isThisMonth()}>
          <Text
            onPress={backToday}
            role="button"
            accessibilityLabel="回到今天"
            style={{ fontSize: 12.5, fontWeight: "600", color: ACCENT, paddingHorizontal: 8, paddingVertical: 6 }}
          >
            今天
          </Text>
        </If>
        <View
          onPress={() => move(-1)}
          role="button"
          accessibilityLabel="上个月"
          style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: 999 }}
        >
          <Icons name="chevron-left" size={16} color="rgba(0,0,0,0.45)" />
        </View>
        <View
          onPress={() => move(1)}
          role="button"
          accessibilityLabel="下个月"
          style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: 999 }}
        >
          <Icons name="chevron-right" size={16} color="rgba(0,0,0,0.45)" />
        </View>
      </View>
      {/* 星期表头 */}
      <View style={{ flexDirection: "row", marginBottom: 4 }}>
        {WEEKDAYS.map((w) => (
          <View style={{ flex: 1, alignItems: "center", paddingVertical: 4 }}>
            <Text style={{ fontSize: 10.5, fontWeight: "500", color: "rgba(0,0,0,0.32)" }}>{w}</Text>
          </View>
        ))}
      </View>
      {/* 日期格：固定 6 行，翻月不跳高。 */}
      {[0, 1, 2, 3, 4, 5].map((r) => (
        <View style={{ flexDirection: "row" }}>
          {[0, 1, 2, 3, 4, 5, 6].map((c) => {
            const d = cells()[r * 7 + c] ?? null
            if (d === null) {
              return <View style={{ flex: 1, aspectRatio: 1, alignItems: "center", justifyContent: "center" }} />
            }
            const off = offsetOf(d)
            const on = selDay() === d && isThisMonth()
            const isToday = isThisMonth() && d === props.now.getDate()
            const n = props.dotsOn(off)
            return (
              <View
                onPress={() => props.onSelect(off)}
                role="button"
                accessibilityLabel={`${view().m + 1} 月 ${d} 日`}
                accessibilityState={{ selected: on }}
                style={{ flex: 1, aspectRatio: 1, alignItems: "center", justifyContent: "center" }}
              >
                <View
                  style={{
                    width: 34,
                    height: 34,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 999,
                    backgroundColor: on ? "#141414" : "transparent",
                    borderWidth: isToday && !on ? 1.5 : 0,
                    borderColor: isToday && !on ? "rgba(31,169,122,0.5)" : undefined,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12.5,
                      fontWeight: on || isToday ? "600" : "400",
                      color: on ? "#fff" : isToday ? ACCENT : "rgba(0,0,0,0.74)",
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {d}
                  </Text>
                  {/* 事件点：固定三槽位（缺的透明），格子高度不随事件数变。 */}
                  <View style={{ flexDirection: "row", gap: 2, height: 3, marginTop: 2 }}>
                    {[0, 1, 2].map((i) => (
                      <View
                        style={{
                          width: 3,
                          height: 3,
                          borderRadius: 999,
                          backgroundColor:
                            i < n ? (on ? "rgba(255,255,255,0.85)" : isToday ? ACCENT : "rgba(0,0,0,0.3)") : "transparent",
                        }}
                      />
                    ))}
                  </View>
                </View>
              </View>
            )
          })}
        </View>
      ))}
    </View>
  )
}
