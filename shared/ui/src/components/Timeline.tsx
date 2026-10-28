// Timeline —— 右侧时间线面板：日期条 + 竖轴 + 纯排版事件行（去卡片化）。
//
// 事件有两个来源，混排在同一条时间轴上：
// - **你的日程**（会议、吃饭、缴费这类，本地示例数据，真实接日历在 P1）；
// - **助理的活**（等审批 / 进行中 / 已完成，从 `deriveTasks` 派生，带助理头像）。
//
// 交互（2026-10-28 人工指示）：
// - 打开时从右滑入（桌面）/ 上滑（移动），关闭直接收走（只做入场动画）。
// - 右上角「全屏」：带背景幕的 Overlay 满幅展开（**不挤压中间内容**——
//   Overlay 渲染在根 surface 顶层，不是主行里的列），里面多一个月历，
//   可选 5 天条之外的任何日期；minimize-2 收回停靠态。
//
// 平台差异 / 写法约束（编号见 COMPAT.md）：
// - 停靠列（C-39 覆盖 Overlay 定案）：主行最后一列，开着把 Home / Chat 挤窄。
// - 滚动用画廊 `ScrollShadow`（渐隐随滚动显隐）。
// - NSH 组件体只运行一次（C-28）：选中 / 悬停 / 全屏全走信号 + `<If>`；
//   入场动画用 `createAnimatedValue` 驱动 `transform` / `opacity`
//   （style 里的派生值会冻结，动画值是唯一活路）。

import { Overlay, Text, View, computed, createAnimatedValue, signal, windowSize } from "nsh"
import { StyledButton } from "../../../../apps/gallery/src/kit"
import { ScrollShadow } from "../../../../apps/gallery/src/kit-controls"
import type { Bot } from "../data"
import { Icons, type IconsName } from "../../../components/src/Icons"
import Avatar from "./Avatar"
import type { Task } from "./Tasks"

/** 事件归属：自己的日程 / 某个助理的活。 */
type Owner = { kind: "you" } | { kind: "bot"; bot: Bot }

interface Entry {
  /** 助理事件对应的 bot（点了打开它的会话）。 */
  botId?: string
  /** `HH:MM`，排序键。 */
  at: string
  title: string
  sub?: string
  icon: IconsName
  /** 图标底色（浅色调底 + 深色图标）。 */
  tint: string
  fg: string
  owner: Owner
  state: "your" | "needs" | "working" | "done"
}

/** 你的日程（本地示例；真实数据要等日历连接器与 `pally` 的 calendar 工具）。 */
const YOUR_DAY: {
  /** 相对今天的天数：-1 昨天 / 0 今天 / +1 明天。 */
  day: number
  at: string
  title: string
  sub: string
  icon: IconsName
  tint: string
  fg: string
}[] = [
  {
    day: -1,
    at: "15:00",
    title: "供应商报价复盘",
    sub: "昨天 · 会议室 305",
    icon: "calendar-days",
    tint: "#EDE9FE",
    fg: "#6D28D9",
  },
  {
    day: -1,
    at: "19:30",
    title: "健身房 · 上肢训练",
    sub: "昨天 · 1 小时",
    icon: "dumbbell",
    tint: "#FDECEF",
    fg: "#C2352B",
  },
  {
    day: 0,
    at: "09:30",
    title: "晨会前过一遍今日计划",
    sub: "15 分钟 · 自己",
    icon: "coffee",
    tint: "#FDF0E4",
    fg: "#B4520F",
  },
  {
    day: 0,
    at: "10:00",
    title: "产品设计周会",
    sub: "会议室 402 · 5 人",
    icon: "calendar-days",
    tint: "#E8F0FE",
    fg: "#2F6BEA",
  },
  {
    day: 0,
    at: "12:30",
    title: "午饭：楼下新开的面馆",
    sub: "地铁 1 号线 · 步行 6 分钟",
    icon: "coffee",
    tint: "#FDECEF",
    fg: "#C2352B",
  },
  {
    day: 0,
    at: "14:30",
    title: "跨部门沟通",
    sub: "线上腾讯会议",
    icon: "calendar-days",
    tint: "#E8F0FE",
    fg: "#2F6BEA",
  },
  {
    day: 0,
    at: "16:00",
    title: "架构评审",
    sub: "会议室 301 · 重点",
    icon: "calendar-days",
    tint: "#EDE9FE",
    fg: "#6D28D9",
  },
  {
    day: 0,
    at: "20:00",
    title: "付这个月的房租",
    sub: "每月 20 号 · 记得核对水电",
    icon: "receipt",
    tint: "#FEF3C7",
    fg: "#B45309",
  },
  {
    day: 1,
    at: "10:30",
    title: "季度 OKR 对齐",
    sub: "明天 · 线上",
    icon: "calendar-days",
    tint: "#E8F0FE",
    fg: "#2F6BEA",
  },
  {
    day: 1,
    at: "18:00",
    title: "和 Simon 吃饭",
    sub: "明天 · 湖滨银泰",
    icon: "coffee",
    tint: "#FDF0E4",
    fg: "#B4520F",
  },
]

/** 助理任务落在时间轴上的图标与色调（按状态分色）。 */
const TASK_LOOK: Record<Task["kind"], { icon: IconsName; tint: string; fg: string }> = {
  needs: { icon: "bell", tint: "#FBEBDD", fg: "#B4520F" },
  working: { icon: "loader", tint: "#DEEBFA", fg: "#2F6BEA" },
  done: { icon: "check", tint: "#DFF0E4", fg: "#1F8A47" },
}

const TASK_SUB: Record<Task["kind"], string> = {
  needs: "等你确认",
  working: "正在处理",
  done: "已完成",
}

/** 助理任务的时刻：没有真实时间戳，用「当前小时顺延」造一个稳定的占位序。 */
const taskAt = (i: number) => {
  const base = 8 * 60 + 40 + i * 37
  const h = Math.floor(base / 60) % 24
  const m = base % 60
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

function buildEntries(tasks: Task[], day: number): Entry[] {
  const mine: Entry[] = YOUR_DAY.filter((e) => e.day === day).map((e) => ({
    ...e,
    owner: { kind: "you" },
    state: "your",
  }))
  // 助理的活只有今天的（任务没有日期，全部落在当天）。
  const theirs: Entry[] = (day === 0 ? tasks : []).map((t, i) => ({
    at: taskAt(i),
    title: t.title,
    sub: TASK_SUB[t.kind],
    ...TASK_LOOK[t.kind],
    owner: { kind: "bot", bot: t.bot },
    botId: t.bot.id,
    state: t.kind,
  }))
  return [...mine, ...theirs].sort((a, b) => a.at.localeCompare(b.at))
}

/** 相对今天的天数 → 「M月d日 · 今天 / 周X」标签（面板标题的副行）。 */
function dayLabel(now: Date, offset: number): string {
  const t = new Date(now)
  t.setDate(t.getDate() + offset)
  const rel = offset === 0 ? "今天" : offset === -1 ? "昨天" : offset === 1 ? "明天" : undefined
  const md = `${t.getMonth() + 1}月${t.getDate()}日`
  const w = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][t.getDay()]
  return rel ? `${md} · ${rel}` : `${md} · ${w}`
}

/** 当天 `HH:MM`（排序键同款格式）。 */
const nowHHMM = () => {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}

/* --------------------------------------------------------------- 日期条 */

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"]

/** 5 天条（今天居中）：选中 = 实心黑圆片（日历的原生选法，不带 AI 感的
 *  描边圈），今天未选中时数字下点一颗小绿点。选中的是**相对天数**——
 *  月历选了 5 天条之外的日期也能对上。 */
function DayStrip(props: { now: Date; day: () => number; onSelect: (offset: number) => void }) {
  const days = () => {
    const out: { d: number; w: string; offset: number }[] = []
    for (let i = -2; i <= 2; i++) {
      const t = new Date(props.now)
      t.setDate(t.getDate() + i)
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
              gap: 4,
              paddingVertical: 9,
              borderRadius: 14,
              backgroundColor: on ? "#141414" : "transparent",
            }}
          >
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
            <Text
              style={{
                fontSize: 10.5,
                fontWeight: "500",
                color: on ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.34)",
              }}
            >
              {d.w}
            </Text>
            <If when={d.offset === 0 && !on}>
              <View style={{ width: 4, height: 4, borderRadius: 999, backgroundColor: "#1FA97A" }} />
            </If>
          </View>
        )
      })}
    </View>
  )
}

/* --------------------------------------------------------------- 月历 */

/** 全屏态的月历：能选 5 天条之外的任何日期。选定日 = 实心黑圆，今天描边。
 *  视图月是局部信号（全屏层 `<If>` 卸载式挂载，初值即打开那一刻）。 */
function MonthGrid(props: {
  now: Date
  day: () => number
  onSelect: (offset: number) => void
}) {
  const view = signal({ y: props.now.getFullYear(), m: props.now.getMonth() })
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
  const isThisMonth = () =>
    view().y === props.now.getFullYear() && view().m === props.now.getMonth()
  // 选中日号（若在当前视图月）：相对天数 → 该月几号。
  const selDay = computed(() => {
    const t = new Date(props.now)
    t.setDate(t.getDate() + props.day())
    return t.getFullYear() === view().y && t.getMonth() === view().m ? t.getDate() : null
  })
  const monthStart = new Date(
    props.now.getFullYear(),
    props.now.getMonth(),
    props.now.getDate(),
  ).getTime()
  return (
    <View
      style={{
        borderRadius: 18,
        borderWidth: 1,
        borderColor: "rgba(0,0,0,0.06)",
        backgroundColor: "#fff",
        padding: 14,
      }}
    >
      {/* 月导航 */}
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 8 }}>
        <Text style={{ flex: 1, fontSize: 14, fontWeight: "600", letterSpacing: -0.2 }}>{label()}</Text>
        <View
          onPress={() => move(-1)}
          role="button"
          accessibilityLabel="上个月"
          style={{ width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 999 }}
        >
          <Icons name="chevron-left" size={16} color="rgba(0,0,0,0.45)" />
        </View>
        <View
          onPress={() => move(1)}
          role="button"
          accessibilityLabel="下个月"
          style={{ width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 999 }}
        >
          <Icons name="chevron-right" size={16} color="rgba(0,0,0,0.45)" />
        </View>
      </View>
      {/* 星期表头 */}
      <View style={{ flexDirection: "row", marginBottom: 2 }}>
        {WEEKDAYS.map((w) => (
          <View style={{ flex: 1, alignItems: "center", paddingVertical: 4 }}>
            <Text style={{ fontSize: 10.5, fontWeight: "500", color: "rgba(0,0,0,0.34)" }}>{w}</Text>
          </View>
        ))}
      </View>
      {/* 日期格：固定 6 行，翻月不跳高。 */}
      {[0, 1, 2, 3, 4, 5].map((r) => (
        <View style={{ flexDirection: "row" }}>
          {[0, 1, 2, 3, 4, 5, 6].map((c) => {
            const idx = r * 7 + c
            const d = cells()[idx] ?? null
            if (d === null) {
              return <View style={{ flex: 1, aspectRatio: 1, alignItems: "center", justifyContent: "center" }} />
            }
            const on = selDay() === d && isThisMonth()
            const isToday = isThisMonth() && d === props.now.getDate()
            return (
              <View
                onPress={() => {
                  const off = Math.round(
                    (new Date(view().y, view().m, d).getTime() - monthStart) / 86400000,
                  )
                  props.onSelect(off)
                }}
                role="button"
                accessibilityLabel={`${view().m + 1} 月 ${d} 日`}
                style={{ flex: 1, aspectRatio: 1, alignItems: "center", justifyContent: "center" }}
              >
                <View
                  style={{
                    width: 32,
                    height: 32,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 999,
                    backgroundColor: on ? "#141414" : "transparent",
                    borderWidth: isToday && !on ? 1.5 : 0,
                    borderColor: "rgba(0,0,0,0.3)",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12.5,
                      fontWeight: on || isToday ? "600" : "400",
                      color: on ? "#fff" : "rgba(0,0,0,0.74)",
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {d}
                  </Text>
                </View>
              </View>
            )
          })}
        </View>
      ))}
    </View>
  )
}

/* ------------------------------------------------------------------ 行 */

/** 纯排版时间行：时间 + 轴点 + 圆底图标 + 文字。无卡片盒——AI 感主要来自
 *  「一格一卡」；这里视觉密度全靠字重 / 颜色 / 间距，可点的助理行悬停整行
 *  浅底。 */
function TimelineRow(props: { e: Entry; last: boolean; onOpenBot: (id: string) => void }) {
  const e = props.e
  const live = e.state === "needs" || e.state === "working"
  const hover = signal(false)
  return (
    <View
      onHoverIn={e.botId ? () => hover.set(true) : undefined}
      onHoverOut={e.botId ? () => hover.set(false) : undefined}
      style={{
        flexDirection: "row",
        alignItems: "stretch",
        borderRadius: 12,
        backgroundColor: hover() ? "rgba(0,0,0,0.035)" : "transparent",
      }}
    >
      {/* 时间 */}
      <View style={{ width: 46, flexShrink: 0, alignItems: "flex-end", paddingTop: 10 }}>
        <Text
          style={{
            fontSize: 11.5,
            fontWeight: live ? "600" : "500",
            color: live ? "#141414" : "rgba(0,0,0,0.32)",
            fontVariant: ["tabular-nums"],
          }}
        >
          {e.at}
        </Text>
      </View>

      {/* 轴：点 + 顺到下一行的细线。 */}
      <View style={{ width: 30, flexShrink: 0, alignItems: "center", paddingTop: 15 }}>
        <View
          style={{
            width: live ? 9 : 7,
            height: live ? 9 : 7,
            borderRadius: 999,
            backgroundColor: live ? e.fg : "rgba(0,0,0,0.18)",
            boxShadow: live ? `0 0 0 3px ${e.tint}` : undefined,
          }}
        />
        <If when={!props.last}>
          <View style={{ flex: 1, width: 1, marginTop: 5, backgroundColor: "rgba(0,0,0,0.07)" }} />
        </If>
      </View>

      {/* 内容（可点的助理行整行是热区）。 */}
      <View
        onPress={e.botId ? () => props.onOpenBot(e.botId!) : undefined}
        role={e.botId ? "button" : undefined}
        accessibilityLabel={e.botId ? `打开 ${e.title} 所在的会话` : undefined}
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
        <View
          style={{
            width: 30,
            height: 30,
            flexShrink: 0,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 999,
            backgroundColor: e.tint,
          }}
        >
          <Icons name={e.icon} size={15} color={e.fg} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            numberOfLines={1}
            style={{
              fontSize: 13.5,
              fontWeight: live ? "600" : "500",
              letterSpacing: -0.15,
              color: "#141414",
            }}
          >
            {e.title}
          </Text>
          <If when={!!e.sub}>
            <Text numberOfLines={1} style={{ marginTop: 1, fontSize: 11.5, color: "rgba(0,0,0,0.42)" }}>
              {e.sub}
            </Text>
          </If>
        </View>
        {e.owner.kind === "bot" ? (
          <View style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Avatar look={e.owner.bot} members={e.owner.bot.members} size={20} />
            <Text numberOfLines={1} style={{ maxWidth: 58, fontSize: 11, color: "rgba(0,0,0,0.4)" }}>
              {e.owner.bot.name}
            </Text>
          </View>
        ) : (
          <Text style={{ flexShrink: 0, fontSize: 11, color: "rgba(0,0,0,0.28)" }}>我</Text>
        )}
      </View>
    </View>
  )
}

/** 「现在」指示行：红色「现在 HH:MM」+ 红点，排在第一条还没开始的事件前。 */
function NowLine() {
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <View style={{ width: 46, flexShrink: 0 }} />
      <View style={{ width: 30, flexShrink: 0, alignItems: "center" }}>
        <View style={{ width: 6, height: 6, borderRadius: 999, backgroundColor: "#E5484D" }} />
      </View>
      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 7 }}>
        <Text style={{ fontSize: 11, fontWeight: "600", color: "#E5484D", fontVariant: ["tabular-nums"] }}>
          现在 {nowHHMM()}
        </Text>
        <View style={{ flex: 1, height: 1, backgroundColor: "rgba(229,72,77,0.35)" }} />
      </View>
    </View>
  )
}

/* ------------------------------------------------------------------ 面板 */

/** 事件列表（停靠态与全屏态共用）：含「现在」指示行的插入。 */
function EntryList(props: {
  entries: () => Entry[]
  /** 「现在」行落在第几条前；-1 = 不插。 */
  nowIdx: () => number
  onOpenBot: (id: string) => void
}) {
  return (
    <If
      when={props.entries().length > 0}
      else={
        <View style={{ alignItems: "center", paddingVertical: 56, gap: 6 }}>
          <Icons name="calendar-days" size={26} color="rgba(0,0,0,0.18)" />
          <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.4)", textAlign: "center" }}>
            这一天没有安排
          </Text>
        </View>
      }
    >
      {props.entries().map((e, i) => (
        // 无副作用的两行画面组合（列表随 entries() 响应式重跑，不靠 key 复用）。
        <View style={{ flexDirection: "column" }}>
          <If when={props.nowIdx() === i}>
            <NowLine />
          </If>
          <TimelineRow e={e} last={i === props.entries().length - 1} onOpenBot={props.onOpenBot} />
        </View>
      ))}
    </If>
  )
}

/** 右侧时间线面板（主行里的停靠列）。`visible` 为访问器（C-28）。 */
export default function Timeline(props: {
  visible: () => boolean
  onClose: () => void
  tasks: () => Task[]
  /** 点助理事件时打开它的会话（App 传入 select）。 */
  onOpenBot: (id: string) => void
  /** 桌面 = 右侧固定宽停靠列；移动 = 占满整行（整页）。 */
  desktop: boolean
}) {
  // 选中日 = **相对今天的天数**（月历选 5 天条之外的日期也能表达）。
  const day = signal(0)
  const now = new Date()
  // computed：tasks / 选中日不变就不重排。
  const entries = computed(() => buildEntries(props.tasks(), day()))
  // 「现在」行的落点：第一条还没开始的事件下标；全部已开始 / 无事件 = -1。
  const nowIdx = computed(() => {
    if (day() !== 0) return -1
    const t = nowHHMM()
    return entries().findIndex((e) => e.at > t)
  })
  // 全屏遮罩态。
  const expanded = signal(false)

  // 入场动画：挂载时 0 → 1。桌面右滑入 + 淡入，移动端上滑 + 淡入。
  const a = createAnimatedValue(0)
  void a.timing(1, { duration: 240, easing: "easeOut" })
  const slide = a.interpolate({ inputRange: [0, 1], outputRange: [props.desktop ? 28 : 26, 0] })

  return (
    <If when={props.visible()}>
      <View
        style={{
          flexShrink: 0,
          // 移动端不与 Home 各分一半：整行只给时间线（Home 同帧不可见，由 App 控制）。
          width: props.desktop ? 396 : "100%",
          maxWidth: props.desktop ? undefined : "100%",
          flex: props.desktop ? 0 : 1,
          flexDirection: "column",
          backgroundColor: "#F7F7F4",
          borderLeftWidth: props.desktop ? 1 : 0,
          borderLeftColor: "rgba(0,0,0,0.06)",
          overflow: "hidden",
          opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }),
          transform: [{ translateX: props.desktop ? slide : 0 }, { translateY: props.desktop ? 0 : slide }],
        }}
      >
        {/* 头 */}
        <View
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 16,
            paddingTop: 16,
            paddingBottom: 4,
          }}
        >
          <View style={{ minWidth: 0, flexDirection: "row", alignItems: "baseline", gap: 8 }}>
            <Text style={{ fontSize: 17, fontWeight: "600", letterSpacing: -0.35 }}>时间线</Text>
            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)" }}>{dayLabel(now, day())}</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            <StyledButton
              label="全屏时间线"
              icon="maximize-2"
              iconOnly
              variant={1}
              size="md"
              onPress={() => expanded.set(true)}
            />
            <StyledButton label="关闭时间线" icon="x" iconOnly variant={1} size="md" onPress={props.onClose} />
          </View>
        </View>

        <DayStrip now={now} day={() => day()} onSelect={(o) => day.set(o)} />

        <ScrollShadow
          style={{ flex: 1, minHeight: 0 }}
          edge="#F7F7F4"
          contentStyle={{ paddingHorizontal: 10, paddingBottom: 24 }}
        >
          <EntryList entries={entries} nowIdx={() => nowIdx()} onOpenBot={props.onOpenBot} />
        </ScrollShadow>

        {/* 底注 */}
        <View
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            borderTopWidth: 1,
            borderTopColor: "rgba(0,0,0,0.05)",
            paddingHorizontal: 16,
            paddingVertical: 9,
          }}
        >
          <Icons name="info" size={13} color="rgba(0,0,0,0.3)" />
          <Text style={{ flex: 1, fontSize: 11, lineHeight: 14, color: "rgba(0,0,0,0.38)" }}>
            带助理头像的是它在替你办的事，点开进会话。
          </Text>
        </View>

        {/* 全屏遮罩态：根 surface 顶层的 Overlay（渲染位置与主行 flex 无关），
            背景幕盖住中间内容但**不挤压它**；右侧抽屉里月历可选任意日期。 */}
        <If when={expanded()}>
          <Overlay onCancel={() => expanded.set(false)}>
            <View
              style={{
                width: windowSize().width,
                height: windowSize().height,
                flexDirection: "row",
                justifyContent: "flex-end",
                backgroundColor: "rgba(0,0,0,0.32)",
              }}
            >
              <View
                style={{
                  // 窄窗口（移动）占满全宽；桌面固定 620 右侧抽屉。
                  width: Math.min(620, windowSize().width),
                  height: "100%",
                  flexDirection: "column",
                  backgroundColor: "#F7F7F4",
                  boxShadow: "-16px 0 36px rgba(0,0,0,0.16)",
                }}
              >
                {/* 全屏头 */}
                <View
                  style={{
                    flexShrink: 0,
                    flexDirection: "row",
                    alignItems: "center",
                    paddingHorizontal: 18,
                    paddingTop: 16,
                    paddingBottom: 8,
                  }}
                >
                  <View style={{ flex: 1, flexDirection: "row", alignItems: "baseline", gap: 8 }}>
                    <Text style={{ fontSize: 17, fontWeight: "600", letterSpacing: -0.35 }}>时间线</Text>
                    <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)" }}>{dayLabel(now, day())}</Text>
                  </View>
                  <StyledButton
                    label="收起全屏"
                    icon="minimize-2"
                    iconOnly
                    variant={1}
                    size="md"
                    onPress={() => expanded.set(false)}
                  />
                  <StyledButton label="关闭时间线" icon="x" iconOnly variant={1} size="md" onPress={props.onClose} />
                </View>
                {/* 全屏体：窄窗口（移动）月历在上、时间轴在下；宽窗口左右分列。 */}
                <If
                  when={windowSize().width >= 720}
                  else={
                    <ScrollShadow
                      style={{ flex: 1, minHeight: 0 }}
                      edge="#F7F7F4"
                      contentStyle={{ paddingHorizontal: 16, paddingTop: 2, paddingBottom: 24 }}
                    >
                      <MonthGrid now={now} day={() => day()} onSelect={(o) => day.set(o)} />
                      <View style={{ height: 16 }} />
                      <EntryList entries={entries} nowIdx={() => nowIdx()} onOpenBot={props.onOpenBot} />
                    </ScrollShadow>
                  }
                >
                  <View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
                    <ScrollShadow
                      style={{ width: 320, flexShrink: 0, minHeight: 0 }}
                      edge="#F7F7F4"
                      contentStyle={{ paddingHorizontal: 16, paddingTop: 2, paddingBottom: 24 }}
                    >
                      <MonthGrid now={now} day={() => day()} onSelect={(o) => day.set(o)} />
                    </ScrollShadow>
                    <ScrollShadow
                      style={{ flex: 1, minHeight: 0 }}
                      edge="#F7F7F4"
                      contentStyle={{ paddingHorizontal: 10, paddingTop: 2, paddingBottom: 24 }}
                    >
                      <EntryList entries={entries} nowIdx={() => nowIdx()} onOpenBot={props.onOpenBot} />
                    </ScrollShadow>
                  </View>
                </If>
                {/* 全屏底注 */}
                <View
                  style={{
                    flexShrink: 0,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    borderTopWidth: 1,
                    borderTopColor: "rgba(0,0,0,0.05)",
                    paddingHorizontal: 18,
                    paddingVertical: 10,
                  }}
                >
                  <Icons name="info" size={13} color="rgba(0,0,0,0.3)" />
                  <Text style={{ flex: 1, fontSize: 11, lineHeight: 14, color: "rgba(0,0,0,0.38)" }}>
                    月历里可选 5 天条之外的日期；助理的活都落在今天。
                  </Text>
                </View>
              </View>
            </View>
          </Overlay>
        </If>
      </View>
    </If>
  )
}
