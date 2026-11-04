// timeline/rows.tsx —— 时间线行 / 「现在」指示 / 议程列表与抬头。

import { Icons, type IconsName } from "../../../../components/src/Icons"
import type { Bot } from "../../data"
import { getItem, setItem } from "../../store"
import { bridgeCommand } from "../../bridge"
import { CLI_BOT, type Task } from "../Tasks"
import Avatar from "../Avatar"
import ComputerScreen, { type Screen } from "../ComputerScreen"
import { Text, View, signal, type JSX } from "nsh"
import { PANEL, ACCENT, LOOK, WEEKDAY_LONG, dateOf, nowHHMM, type Entry } from "./model"

/* ------------------------------------------------------------------ 行 */

/** 纯排版时间行：时间 + 轴点 + 圆角图标 + 文字。无卡片盒、无描边。
 *  可点的助理行悬停整行浅底（热区提示），文字自身不发色。 */
export function TimelineRow(props: {
  e: Entry
  last: boolean
  onOpenBot: (id: string) => void
  /** 点自动化事件时跳到自动化管理；不传则自动化行不可点。 */
  onOpenAuto?: (id: string) => void
}) {
  const e = props.e
  const live = e.state === "needs" || e.state === "working"
  const look = LOOK[e.state]
  /** 助理身份（你自己的日程 / 自动化为 null）——这里收窄一次，模版里就不用断言。 */
  const bot = e.owner.kind === "bot" ? e.owner.bot : null
  const isAuto = e.owner.kind === "auto"
  /** 整行的点击落点：助理 → 会话；自动化 → 管理列表；自己的日程不可点。 */
  const open = e.botId
    ? () => props.onOpenBot(e.botId!)
    : e.automationId && props.onOpenAuto
      ? () => props.onOpenAuto!(e.automationId!)
      : undefined
  const hover = signal(false)
  return (
    <View
      onMouseEnter={open ? () => hover.set(true) : undefined}
      onMouseLeave={open ? () => hover.set(false) : undefined}
      style={{
        flexDirection: "row",
        alignItems: "stretch",
        borderRadius: 12,
        backgroundColor: hover() ? "rgba(0,0,0,0.03)" : "transparent",
      }}
    >
      {/* 时间 */}
      <View style={{ width: 44, flexShrink: 0, alignItems: "flex-end", paddingTop: 10 }}>
        <Text
          style={{
            fontSize: 11.5,
            fontWeight: live ? "600" : "500",
            color: live ? "#141414" : "rgba(0,0,0,0.42)",
            fontVariant: ["tabular-nums"],
          }}
        >
          {e.at}
        </Text>
      </View>

      {/* 轴：点 + 顺到下一行的细线（每行接到行底，整列看上去是一条竖轴）。
          点径**恒定** 7px（进行中/待确认只用外圈光晕区分）——直径随状态变
          会让轴点在任务换状态时跳一下。 */}
      <View style={{ width: 30, flexShrink: 0, alignItems: "center", paddingTop: 14 }}>
        <View
          style={{
            width: 7,
            height: 7,
            borderRadius: 999,
            backgroundColor: look.dot,
            boxShadow: live ? `0 0 0 3px ${look.tint}` : undefined,
          }}
        />
        <If when={!props.last}>
          <View style={{ flex: 1, width: 1, marginTop: 5, backgroundColor: "rgba(0,0,0,0.07)" }} />
        </If>
      </View>

      {/* 内容（可点的助理 / 自动化行整行是热区）。 */}
      <View
        onPress={open}
        role={open ? "button" : undefined}
        accessibilityLabel={
          open ? (isAuto ? `查看自动化 ${e.title}` : `打开 ${e.title} 所在的会话`) : undefined
        }
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingTop: 8,
          paddingBottom: 16,
        }}
      >
        {/* 图标：圆角方块（与头像的圆区分开，一眼能看出「这是事件」）。 */}
        <View
          style={{
            width: 28,
            height: 28,
            flexShrink: 0,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 9,
            backgroundColor: look.tint,
          }}
        >
          <Icons name={e.icon} size={14} color={look.fg} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            style={{ numberOfLines: 1, fontSize: 13.5,
              fontWeight: live ? "600" : "500",
              letterSpacing: -0.15,
              color: live ? "#141414" : "rgba(0,0,0,0.86)",
            }}
          >
            {e.title}
          </Text>
          <If when={!!e.sub}>
            <Text style={{ numberOfLines: 1, marginTop: 1, fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>
              {e.sub}
            </Text>
          </If>
        </View>
        {/* 助理的活挂身份；自动化挂「自动化」标签；你自己的日程不挂。 */}
        {isAuto ? (
          <View
            style={{
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              borderRadius: 999,
              backgroundColor: LOOK.auto.tint,
              paddingHorizontal: 8,
              paddingVertical: 3,
            }}
          >
            <Icons name="rotate-ccw" size={11} color={LOOK.auto.fg} />
            <Text style={{ fontSize: 11, fontWeight: "600", color: LOOK.auto.fg }}>自动化</Text>
          </View>
        ) : bot !== null ? (
          <View style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Avatar look={bot} members={bot.members} size={20} />
            <Text style={{ numberOfLines: 1, maxWidth: 54, fontSize: 11, color: "rgba(0,0,0,0.4)" }}>
              {bot.name}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  )
}

/** 「现在」指示行：accent 绿点 + 细线 + 时刻，排在第一条还没开始的事件前。 */
export function NowLine() {
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <View style={{ width: 44, flexShrink: 0 }} />
      {/* 外层行是 alignItems center，点列不需自加 padding——加了就偏下。 */}
      <View style={{ width: 30, flexShrink: 0, alignItems: "center" }}>
        <View style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: ACCENT }} />
      </View>
      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 7 }}>
        <Text style={{ fontSize: 11, fontWeight: "600", color: ACCENT, fontVariant: ["tabular-nums"] }}>
          现在 {nowHHMM()}
        </Text>
        <View style={{ flex: 1, height: 1, backgroundColor: "rgba(31,169,122,0.28)" }} />
      </View>
    </View>
  )
}

/* ------------------------------------------------------------------ 列表 */

/** 事件列表（停靠态与展开态共用）：含「现在」指示行的插入。 */
export function EntryList(props: {
  entries: () => Entry[]
  /** 「现在」行落在第几条前；-1 = 不插。 */
  nowIdx: () => number
  onOpenBot: (id: string) => void
  onOpenAuto?: (id: string) => void
}) {
  return (
    <If
      when={props.entries().length > 0}
      else={
        <View style={{ alignItems: "center", paddingVertical: 44, gap: 8 }}>
          <Icons name="calendar-days" size={20} color="rgba(0,0,0,0.16)" />
          <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.36)" }}>这一天没有安排</Text>
        </View>
      }
    >
      <Each of={props.entries()} key={(e) => `${e.at}-${e.title}-${e.state}`}>
        {(e, i) => {
          const item = typeof e === "function" ? (e as () => Entry)() : e
          const idx = typeof i === "function" ? (i as () => number)() : (i ?? 0)
          return (
            <View style={{ flexDirection: "column" }}>
              <If when={props.nowIdx() === idx}>
                <NowLine />
              </If>
              <TimelineRow
                e={item}
                last={idx === props.entries().length - 1}
                onOpenBot={props.onOpenBot}
                onOpenAuto={props.onOpenAuto}
              />
            </View>
          )
        }}
      </Each>
    </If>
  )
}

/** 展开态的当天抬头：日期大字 + 星期 / 相对日 + 件数。 */
export function AgendaHead(props: { now?: Date; day?: number | (() => number); count?: number | (() => number) }) {
  const now = props.now ?? new Date()
  const day = typeof props.day === "function" ? props.day() : (props.day ?? 0)
  const count = typeof props.count === "function" ? props.count() : (props.count ?? 0)
  const d = dateOf(now, day)
  const rel = day === 0 ? "今天" : day === -1 ? "昨天" : day === 1 ? "明天" : null
  return (
    <View
      style={{
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "flex-end",
        justifyContent: "space-between",
        gap: 12,
        paddingBottom: 8,
      }}
    >
      <View style={{ minWidth: 0 }}>
        <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)" }}>
          {WEEKDAY_LONG[d.getDay()]}
          {rel ? ` · ${rel}` : ""}
        </Text>
        <Text style={{ marginTop: 1, fontSize: 22, fontWeight: "600", letterSpacing: -0.6 }}>
          {d.getMonth() + 1} 月 {d.getDate()} 日
        </Text>
      </View>
      <Text style={{ flexShrink: 0, fontSize: 12, color: "rgba(0,0,0,0.4)", paddingBottom: 3 }}>
        {count} 项安排
      </Text>
    </View>
  )
}
