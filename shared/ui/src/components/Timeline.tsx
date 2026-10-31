// Timeline —— 右侧时间线面板：日期条 + 竖轴 + 纯排版事件行；可展开成完整日历。
//
// 事件有三个来源，混排在同一条时间轴上：
// - **你的日程**（会议、吃饭、缴费这类，本地示例数据，真实接日历在 P1）；
// - **助理的活**（等审批 / 进行中 / 已完成，从 `deriveTasks` 派生，带助理头像）；
// - **自动化 / 定时任务**（每天 / 每周 / 每月触发，本地示例；点开跳到管理页）。
//
// 两种形态（2026-10-28 人工指示）：
// - **停靠**：主行最后一列（桌面 396 / 移动整行），开着把 Home / Chat 挤窄；
// - **展开**：**还是布局里的一列**（`flex: 1`），占满整个主内容区——从侧栏右边
//   一直到窗口右缘，把 Home / Chat 整个挤出去。**不是浮层、没有背景幕**；
//   里面是完整日历：左栏月历（带事件点），右栏在「日程 / 自动化」两页间分段切换
//   （右栏顶部 `ToggleButton` 对）。自动化页可开关 / 立即运行 / 编辑 / 删除。
//
// 配色：中性墨色为主，另有三档状态色：
// - 中性（`rgba(0,0,0,…)`）：你自己的日程、轴点、分隔线——日程本身不该抢色；
// - 琥珀 = 等你确认、蓝 = 正在处理：助理在办的两档状态；
// - 淡紫 = 自动化：机器替你定时干的事，另占一档（见 `LOOK.auto`）；
// - 已完成的助理行降级成中性灰（办完的事不必继续发绿光）；
// - accent 绿 `#1FA97A` 只留给「今天 / 现在」，全册只此一个「当下」语义。
//
// 写法约束（编号见 COMPAT.md）：
// - 滚动用画廊 `ScrollShadow`（渐隐随滚动显隐；`edge` 必须与面板底色一致）。
// - NSH 组件体只运行一次（C-28）：选中 / 悬停 / 展开全走信号 + `<If>`；
//   动画用 `createAnimatedValue` 驱动 `transform` / `opacity`（由 `effect` 重播）。
// - **可变元素一律预留占位**（日期条的今天点、月历格子的点）：条件渲染会改高度，
//   切换时下面的内容跟着跳（2026-10-28 人工报「抖动」）。

import { Text, View, computed, createAnimatedValue, effect, signal, windowSize } from "nsh"
import { StyledButton, Spinner } from "../../../../apps/gallery/src/kit"
import { ScrollShadow } from "../../../../apps/gallery/src/kit-controls"
import { Input as KitInput, Select, selectFlat, Switch } from "../../../../apps/gallery/src/kit-forms"
import { AlertDialog, Modal } from "../../../../apps/gallery/src/kit-overlays"
import { ToggleButton } from "../../../../apps/gallery/src/kit-buttons"
import {
  SAMPLE_DELIVERABLES,
  SAMPLE_RESOURCES,
  type Bot,
  type DeliverableFile,
  type RuntimeResource,
} from "../data"
import { Icons, type IconsName } from "../../../components/src/Icons"
import Avatar from "./Avatar"
import ComputerScreen, { type Screen } from "./ComputerScreen"
import { CLI_BOT, type Task } from "./Tasks"
import { getItem, setItem } from "../store"
import { bridgeCommand } from "../bridge"

/** 面板底色。`ScrollShadow` 的渐隐层只吃单色，三处（停靠 / 展开 / 月历）同源。 */
const PANEL = "#FAFAF9"
/** 全册唯一的「当下」色（今天 / 现在）。 */
const ACCENT = "#1FA97A"

/** 事件归属：自己的日程 / 某个助理的活 / 一条自动化。 */
type Owner = { kind: "you" } | { kind: "bot"; bot: Bot } | { kind: "auto" }

interface Entry {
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
const LOOK: Record<Entry["state"], { tint: string; fg: string; dot: string }> = {
  your: { tint: "rgba(0,0,0,0.055)", fg: "rgba(0,0,0,0.5)", dot: "rgba(0,0,0,0.16)" },
  needs: { tint: "#FBEBDD", fg: "#B4520F", dot: "#D9640F" },
  working: { tint: "#E6EEFD", fg: "#2457C5", dot: "#2F6BEA" },
  done: { tint: "rgba(0,0,0,0.05)", fg: "rgba(0,0,0,0.42)", dot: "rgba(0,0,0,0.2)" },
  auto: { tint: "#ECEBF9", fg: "#5B54C4", dot: "#7A72D6" },
}

/** 助理任务的状态图标（颜色由 `LOOK` 给，这里只管字形）。 */
const TASK_ICON: Record<Task["kind"], IconsName> = {
  needs: "bell",
  working: "loader",
  done: "check",
}

/** 你的日程（本地示例；真实数据要等日历连接器与 `pally` 的 calendar 工具）。
 *  只带字形——颜色不再逐条定制。 */
const YOUR_DAY: {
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

const TASK_SUB: Record<Task["kind"], string> = {
  needs: "等你确认",
  working: "正在处理",
  done: "已完成",
}

/* ---------------------------------------------------------- 自动化 / 定时任务 */

/** 自动化 / 定时任务（本地示例；真实执行要等 `pally` 的 schedule 能力，见 PRD「后续自动化」）。
 *  `cadence` 是机器可读的触发周期，日程流与月历格子的点都由它派生。 */
type Cadence =
  | { kind: "daily"; at: string }
  | { kind: "weekly"; weekday: number; at: string }
  | { kind: "monthly"; dom: number; at: string }

interface Automation {
  id: string
  name: string
  /** 干什么（一行说明）。 */
  detail: string
  icon: IconsName
  /** 开关：停用的不触发、不进日程流与月历，但仍留在管理列表里。 */
  on: boolean
  cadence: Cadence
}

const AUTOMATIONS: Automation[] = [
  { id: "a-brief", name: "早安简报", detail: "汇总今日日程、天气与未读邮件", icon: "sun", on: true, cadence: { kind: "daily", at: "08:00" } },
  { id: "a-photos", name: "备份照片", detail: "把本周新照片备份到云端", icon: "image", on: true, cadence: { kind: "weekly", weekday: 0, at: "22:00" } },
  { id: "a-rent", name: "房租提醒", detail: "核对水电，并提醒付房租", icon: "receipt", on: true, cadence: { kind: "monthly", dom: 20, at: "09:00" } },
  { id: "a-mail", name: "晚间邮件摘要", detail: "把未读邮件整理成一份摘要", icon: "inbox", on: false, cadence: { kind: "daily", at: "18:30" } },
]

const CADENCE_KIND: Record<Cadence["kind"], string> = {
  daily: "每天",
  weekly: "每周",
  monthly: "每月",
}

/** 周期 → 人读描述（「每天 08:00」「每周日 22:00」「每月 20 号 09:00」）。 */
function cadenceText(c: Cadence): string {
  if (c.kind === "daily") return `每天 ${c.at}`
  if (c.kind === "weekly") return `每${WEEKDAY_LONG[c.weekday]} ${c.at}`
  return `每月 ${c.dom} 号 ${c.at}`
}

/** 某条自动化是否落在相对今天 `offset` 天那一天。 */
function runsOn(c: Cadence, now: Date, offset: number): boolean {
  const d = dateOf(now, offset)
  if (c.kind === "daily") return true
  if (c.kind === "weekly") return d.getDay() === c.weekday
  return d.getDate() === c.dom
}

/** 下次触发：从今天（含）起找第一个「周期命中且时刻还没过」的日子，最多看 40 天。 */
function nextRun(c: Cadence, now: Date): { offset: number; at: string } | null {
  const t = nowHHMM()
  for (let i = 0; i <= 40; i++) {
    if (!runsOn(c, now, i)) continue
    if (i === 0 && c.at <= t) continue
    return { offset: i, at: c.at }
  }
  return null
}

/** 「下次」的人读标签：今天 / 明天 / M 月 d 日 + 时刻；找不到显示「—」。 */
function nextLabel(c: Cadence, now: Date): string {
  const n = nextRun(c, now)
  if (!n) return "—"
  if (n.offset === 0) return `今天 ${n.at}`
  if (n.offset === 1) return `明天 ${n.at}`
  const d = dateOf(now, n.offset)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${n.at}`
}

/** `HH:MM` 校验（编辑器保存时用）。 */
const isTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s)

/** 助理任务的落轴时刻：任务本身没有时间戳，按**稳定键排好序**再按序派生
 *  （08:20 起每 37 分钟一格）。按序而非按入参顺序，是为了让同一批任务每次都
 *  落在同一格——原来按下标直接取，宿主快照换个顺序或增删一条，整列都会重排。 */
const taskAt = (i: number) => {
  const base = 8 * 60 + 20 + i * 37
  const h = Math.floor(base / 60) % 24
  const m = base % 60
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

function buildEntries(tasks: Task[], autos: Automation[], day: number, now: Date): Entry[] {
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
function dateOf(now: Date, offset: number): Date {
  const t = new Date(now)
  t.setDate(t.getDate() + offset)
  return t
}

const WEEKDAY_LONG = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]

/** 相对今天的天数 → 「M月d日 · 今天 / 周X」（面板标题的副行）。 */
function dayLabel(now: Date, offset: number): string {
  const t = dateOf(now, offset)
  const rel = offset === 0 ? "今天" : offset === -1 ? "昨天" : offset === 1 ? "明天" : undefined
  const md = `${t.getMonth() + 1}月${t.getDate()}日`
  return rel ? `${md} · ${rel}` : `${md} · ${WEEKDAY_LONG[t.getDay()]}`
}

/** 当天 `HH:MM`（与排序键同款格式）。 */
const nowHHMM = () => {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}

/* --------------------------------------------------------------- 日期条 */

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"]

/** 5 天条（今天居中）：选中 = 实心墨色片。选中的是**相对天数**，月历选了
 *  5 天条之外的日期也能对上。
 *
 *  今天那颗小绿点是**常驻占位**（选中时透明），不是条件挂载——条件渲染会
 *  改整条的高度，切日期时下面的列表跟着上下跳。 */
function DayStrip(props: { now: Date; day: () => number; onSelect: (offset: number) => void }) {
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

/* --------------------------------------------------------------- 月历 */

/** 月历：能选 5 天条之外的任何日期。选定日 = 实心墨色片，今天带 accent ring，
 *  有日程的格子下面点 1–3 颗小点（这就是「完整日历」的密度来源）。
 *
 *  视图月是局部信号；点在格子里的占位恒定，翻月/切换不跳高。 */
function MonthGrid(props: {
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

/* ------------------------------------------------------------------ 行 */

/** 纯排版时间行：时间 + 轴点 + 圆角图标 + 文字。无卡片盒、无描边。
 *  可点的助理行悬停整行浅底（热区提示），文字自身不发色。 */
function TimelineRow(props: {
  e: Entry
  last: boolean
  onOpenBot: (id: string) => void
  /** 点自动化事件时跳到自动化管理。 */
  onOpenAuto: (id: string) => void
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
    : e.automationId
      ? () => props.onOpenAuto(e.automationId!)
      : undefined
  const hover = signal(false)
  return (
    <View
      onHoverIn={open ? () => hover.set(true) : undefined}
      onHoverOut={open ? () => hover.set(false) : undefined}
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
            numberOfLines={1}
            style={{
              fontSize: 13.5,
              fontWeight: live ? "600" : "500",
              letterSpacing: -0.15,
              color: live ? "#141414" : "rgba(0,0,0,0.86)",
            }}
          >
            {e.title}
          </Text>
          <If when={!!e.sub}>
            <Text numberOfLines={1} style={{ marginTop: 1, fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>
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
            <Text numberOfLines={1} style={{ maxWidth: 54, fontSize: 11, color: "rgba(0,0,0,0.4)" }}>
              {bot.name}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  )
}

/** 「现在」指示行：accent 绿点 + 细线 + 时刻，排在第一条还没开始的事件前。 */
function NowLine() {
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
function EntryList(props: {
  entries: () => Entry[]
  /** 「现在」行落在第几条前；-1 = 不插。 */
  nowIdx: () => number
  onOpenBot: (id: string) => void
  onOpenAuto: (id: string) => void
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
      {props.entries().map((e, i) => (
        <View style={{ flexDirection: "column" }}>
          <If when={props.nowIdx() === i}>
            <NowLine />
          </If>
          <TimelineRow
            e={e}
            last={i === props.entries().length - 1}
            onOpenBot={props.onOpenBot}
            onOpenAuto={props.onOpenAuto}
          />
        </View>
      ))}
    </If>
  )
}

/** 展开态的当天抬头：日期大字 + 星期 / 相对日 + 件数。 */
function AgendaHead(props: { now: Date; day: number; count: number }) {
  const d = dateOf(props.now, props.day)
  const rel = props.day === 0 ? "今天" : props.day === -1 ? "昨天" : props.day === 1 ? "明天" : null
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
        {props.count} 项安排
      </Text>
    </View>
  )
}

/* ------------------------------------------------------------ 自动化管理 */

/** 自动化卡片：开关 + 下次运行 + 运行 / 编辑 / 删除。 */
function AutomationCard(props: {
  /** 条目收访问器：列表用 `Each` 键控（行不重挂），`a()` 每次读最新的一条；
   *  派生值（开关 / 高亮 / 运行中）同样收访问器，否则 `Each` 的行不会跟上。 */
  a: () => Automation
  now: Date
  running: () => boolean
  justRan: () => boolean
  focused: () => boolean
  onToggle: (on: boolean) => void
  onRun: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const a = () => props.a()
  const on = () => a().on
  return (
    <View
      style={{
        borderRadius: 16,
        borderWidth: 1,
        borderColor: props.focused() ? "rgba(91,84,196,0.6)" : "rgba(0,0,0,0.07)",
        backgroundColor: "#fff",
        padding: 12,
        opacity: on() ? 1 : 0.6,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View
          style={{
            width: 28,
            height: 28,
            flexShrink: 0,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 9,
            backgroundColor: LOOK.auto.tint,
          }}
        >
          <Icons name={a().icon} size={14} color={LOOK.auto.fg} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: "600", letterSpacing: -0.15, color: "#141414" }}>
            {a().name}
          </Text>
          <Text numberOfLines={1} style={{ marginTop: 1, fontSize: 11.5, color: "rgba(0,0,0,0.42)" }}>
            {cadenceText(a().cadence)} · {a().detail}
          </Text>
        </View>
        {/* `checked` 读信号：`Each` 的行不重挂，`Switch` 的滑动动画才留得住。 */}
        <Switch checked={on} onChange={props.onToggle} />
      </View>
      <View
        style={{
          marginTop: 10,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Icons name="clock" size={12} color="rgba(0,0,0,0.35)" />
          <Text numberOfLines={1} style={{ fontSize: 11.5, color: "rgba(0,0,0,0.42)" }}>
            {props.running()
              ? "正在运行…"
              : props.justRan()
                ? "刚刚运行完成"
                : on()
                  ? `下次 ${nextLabel(a().cadence, props.now)}`
                  : "已暂停，不会触发"}
          </Text>
        </View>
        <View style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 2 }}>
          {props.running() ? (
            <View style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center" }}>
              <Spinner size={14} />
            </View>
          ) : (
            <StyledButton
              label={`立即运行${a().name}`}
              icon="play"
              iconOnly
              variant={4}
              size="sm"
              disabled={() => !on()}
              onPress={props.onRun}
            />
          )}
          <StyledButton
            label={`编辑${a().name}`}
            icon="pencil"
            iconOnly
            variant={4}
            size="sm"
            onPress={props.onEdit}
          />
          <StyledButton
            label={`删除${a().name}`}
            icon="trash"
            iconOnly
            variant={6}
            size="sm"
            onPress={props.onDelete}
          />
        </View>
      </View>
    </View>
  )
}

/** 自动化管理列表（展开态的「自动化」页）：总览 + 卡片流。 */
function AutomationList(props: {
  automations: () => Automation[]
  now: Date
  running: () => string | null
  justRan: () => string | null
  focus: () => string | null
  onToggle: (id: string, on: boolean) => void
  onRun: (id: string) => void
  onEdit: (id: string) => void
  onDelete: (id: string) => void
}) {
  const onCount = () => props.automations().filter((a) => a.on).length
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
      <View
        style={{
          flexShrink: 0,
          flexDirection: "row",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 12,
          paddingBottom: 10,
        }}
      >
        <Text style={{ fontSize: 15, fontWeight: "600", letterSpacing: -0.3 }}>自动化</Text>
        <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)" }}>
          共 {props.automations().length} 条 · {onCount()} 条开着
        </Text>
      </View>
      <ScrollShadow
        style={{ flex: 1, minHeight: 0 }}
        edge={PANEL}
        contentStyle={{ paddingBottom: 32, paddingRight: 4 }}
      >
        <View style={{ flexDirection: "column", gap: 8 }}>
          {/* 键控列表（`Each`）：行按 `id` 保留，开关 / 运行态只换 `item()`，
              不重挂——`Switch` 的滑动动画因此留得住（`.map` 会整段重建）。 */}
          <Each of={props.automations()} key={(a) => a.id}>
            {(a) => (
              <AutomationCard
                a={a}
                now={props.now}
                running={() => props.running() === a().id}
                justRan={() => props.justRan() === a().id}
                focused={() => props.focus() === a().id}
                onToggle={(on) => props.onToggle(a().id, on)}
                onRun={() => props.onRun(a().id)}
                onEdit={() => props.onEdit(a().id)}
                onDelete={() => props.onDelete(a().id)}
              />
            )}
          </Each>
        </View>
      </ScrollShadow>
    </View>
  )
}

/** 编辑弹窗：名称 / 重复周期 / 时刻。改动只落本地 signal（mock）。 */
function AutomationEditor(props: {
  open: () => boolean
  automation: () => Automation | null
  onClose: () => void
  onSave: (a: Automation) => void
}) {
  const draft = signal<Automation | null>(null)
  // 打开瞬间把源条目拷进草稿（编辑过程中数据变化不影响草稿）。
  effect(() => {
    const src = props.open() ? props.automation() : null
    draft.set(src ? { ...src, cadence: { ...src.cadence } } : null)
  })
  const cur = () => draft()
  const weeklyDay = () => {
    const c = cur()?.cadence
    return c && c.kind === "weekly" ? c.weekday : 1
  }
  const monthlyDom = () => {
    const c = cur()?.cadence
    return c && c.kind === "monthly" ? c.dom : 1
  }
  const setCadence = (c: Cadence) => draft.update((v) => (v ? { ...v, cadence: c } : v))
  const setAt = (next: string) => {
    const c = cur()?.cadence
    if (!c) return
    setCadence(
      c.kind === "daily"
        ? { kind: "daily", at: next }
        : c.kind === "weekly"
          ? { kind: "weekly", weekday: c.weekday, at: next }
          : { kind: "monthly", dom: c.dom, at: next },
    )
  }
  const valid = () => {
    const v = cur()
    return !!v && v.name.trim().length > 0 && isTime(v.cadence.at)
  }
  return (
    <Modal open={props.open} onClose={props.onClose} width={420} padding={0}>
      <View
        style={{
          borderRadius: 24,
          backgroundColor: "#fff",
          width: 420,
          maxWidth: windowSize().width - 32,
          padding: 20,
          flexDirection: "column",
          gap: 14,
        }}
      >
        <Text style={{ fontSize: 18, fontWeight: "600", letterSpacing: -0.2 }}>编辑自动化</Text>
        <If when={!!cur()}>
          <>
            <View style={{ flexDirection: "column", gap: 6 }}>
              <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>名称</Text>
              <KitInput
                value={() => cur()?.name ?? ""}
                onChange={(next) => draft.update((v) => (v ? { ...v, name: next } : v))}
                placeholder="自动化名称"
              />
            </View>
            <View style={{ flexDirection: "column", gap: 6 }}>
              <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>重复</Text>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                {(["daily", "weekly", "monthly"] as const).map((k, i) => (
                  <View style={{ flexDirection: "row", alignItems: "center" }}>
                    <ToggleButton
                      label={CADENCE_KIND[k]}
                      size="sm"
                      inGroup
                      first={i === 0}
                      last={i === 2}
                      selected={() => cur()?.cadence.kind === k}
                      onToggle={() => {
                        const c = cur()?.cadence
                        if (!c) return
                        setCadence(
                          k === "daily"
                            ? { kind: "daily", at: c.at }
                            : k === "weekly"
                              ? { kind: "weekly", weekday: weeklyDay(), at: c.at }
                              : { kind: "monthly", dom: monthlyDom(), at: c.at },
                        )
                      }}
                    />
                    <If when={i < 2}>
                      <View style={{ width: 1, height: "50%", backgroundColor: "rgba(24,24,27,0.15)" }} />
                    </If>
                  </View>
                ))}
              </View>
              <If when={cur()?.cadence.kind === "weekly"}>
                <Select
                  width={120}
                  panelWidth={150}
                  sections={selectFlat(WEEKDAY_LONG.map((w, i) => ({ id: String(i), label: w })))}
                  selected={() => new Set([String(weeklyDay())])}
                  onToggle={(id) => {
                    const c = cur()?.cadence
                    if (c) setCadence({ kind: "weekly", weekday: Number(id), at: c.at })
                  }}
                />
              </If>
              <If when={cur()?.cadence.kind === "monthly"}>
                <KitInput
                  width={120}
                  value={() => String(monthlyDom())}
                  onChange={(next) => {
                    const c = cur()?.cadence
                    if (!c) return
                    const n = Math.min(31, Math.max(1, Number(next.replace(/\D/g, "")) || 1))
                    setCadence({ kind: "monthly", dom: n, at: c.at })
                  }}
                  placeholder="几号"
                />
              </If>
            </View>
            <View style={{ flexDirection: "column", gap: 6 }}>
              <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>时刻</Text>
              <KitInput value={() => cur()?.cadence.at ?? ""} onChange={setAt} placeholder="HH:MM" />
              <If when={!!cur() && !isTime(cur()!.cadence.at)}>
                <Text style={{ fontSize: 12, color: "#C0392B" }}>请填 24 小时制的 HH:MM，例如 08:30</Text>
              </If>
            </View>
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
              <StyledButton label="取消" variant={4} size="md" onPress={props.onClose} />
              <StyledButton
                label="保存"
                size="md"
                disabled={!valid()}
                onPress={() => {
                  const v = cur()
                  if (v) {
                    props.onSave(v)
                    props.onClose()
                  }
                }}
              />
            </View>
          </>
        </If>
      </View>
    </Modal>
  )
}

/* ----------------------- 侧栏多标签：当前电脑 / 资源 / 交付文件 / 时间线 */

/** 右侧面板的四页（2026-10-30 人工指示：对话页的电脑按钮与时间线按钮共用同一
 *  面板，时间线成为第四页）。`App` 持有选中页，两个入口只是预设的标签不同。 */
export type SidePanelTab = "computer" | "resources" | "deliverables" | "timeline"

export const SIDE_PANEL_TABS: { id: SidePanelTab; label: string }[] = [
  { id: "computer", label: "当前电脑" },
  { id: "resources", label: "资源" },
  { id: "deliverables", label: "交付文件" },
  { id: "timeline", label: "时间线" },
]

/** 当前电脑：复刻 `ComputerScreen` 的沙箱桌面（真实画面帧属 P1，见 COMPAT C-62），
 *  上方是身份与连接状态，下方是可切的一屏与「接管操作」开关。 */
function ComputerTab(props: { bot: () => Bot; full: () => boolean; desktop: boolean }) {
  const screen = signal<Screen>("accounts")
  const controlled = signal(false)
  const copied = signal(false)
  const copySnapshot = () => {
    copied.set(true)
    setTimeout(() => copied.set(false), 1600)
  }
  const SCREENS: { id: Screen; label: string }[] = [
    { id: "desktop", label: "桌面" },
    { id: "accounts", label: "账户" },
    { id: "login", label: "登录" },
  ]
  const INFO: [string, string][] = [
    ["运行环境", "macOS 沙箱 · ARM64"],
    ["虚拟分辨率", "1440 × 900"],
    ["密钥与输入", "只留在本机，不出沙箱"],
  ]
  return (
    <ScrollShadow
      style={{ flex: 1, minHeight: 0 }}
      edge={PANEL}
      contentStyle={{ paddingHorizontal: 16, paddingBottom: 28, gap: 12 }}
    >
      {/* 身份与连接状态 */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 4 }}>
        <Avatar look={props.bot()} members={props.bot().members} size={34} />
        <View style={{ minWidth: 0, flex: 1 }}>
          <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: "600" }}>
            {props.bot().name} 的电脑
          </Text>
          <Text numberOfLines={1} style={{ fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>
            隔离沙箱 · 画面不在本机品行
          </Text>
        </View>
        <View
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            paddingHorizontal: 9,
            paddingVertical: 4,
            borderRadius: 999,
            backgroundColor: "#E6EEFD",
          }}
        >
          <View style={{ width: 6, height: 6, borderRadius: 999, backgroundColor: "#2F6BEA" }} />
          <Text style={{ fontSize: 11, fontWeight: "600", color: "#2457C5" }}>已连接</Text>
        </View>
      </View>

      {/* 画面：`ComputerScreen` 自己是绝对定位，给定高容器才铺得满。 */}
      <View
        style={{
          position: "relative",
          width: "100%",
          height: props.full() ? 520 : props.desktop ? 340 : 300,
          borderRadius: 16,
          overflow: "hidden",
          backgroundColor: "#1f5b8c",
        }}
      >
        <ComputerScreen
          screen={screen()}
          interactive={controlled()}
          bot={{ name: props.bot().name, color: props.bot().color }}
        />
      </View>

      {/* 画面切换 + 接管开关 */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {SCREENS.map((s) => (
            <StyledButton
              label={s.label}
              size="sm"
              variant={screen() === s.id ? 2 : 4}
              onPress={() => screen.set(s.id)}
            />
          ))}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.55)" }}>接管操作</Text>
          <Switch checked={controlled} onChange={controlled.set} size="sm" />
        </View>
      </View>
      <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
        {controlled()
          ? "已接管：现在的键鼠输入直接送到这台电脑，助理暂停操作。"
          : "关闭时由助理自行操作；需要自己输（验证码、密码）时打开接管。"}
      </Text>

      {/* 系统信息卡 */}
      <View
        style={{
          padding: 12,
          borderRadius: 12,
          backgroundColor: "#fff",
          borderWidth: 1,
          borderColor: "rgba(0,0,0,0.06)",
          gap: 8,
        }}
      >
        {INFO.map(([k, v]) => (
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>{k}</Text>
            <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: "500" }}>
              {v}
            </Text>
          </View>
        ))}
      </View>

      <View style={{ flexDirection: "row", gap: 8 }}>
        <StyledButton
          label={copied() ? "已复制" : "复制画面快照"}
          icon={copied() ? "check" : "copy"}
          variant={4}
          size="sm"
          onPress={copySnapshot}
        />
        <StyledButton
          label="重置会话"
          icon="rotate-ccw"
          variant={4}
          size="sm"
          onPress={() => {
            screen.set("desktop")
            controlled.set(false)
          }}
        />
      </View>
    </ScrollShadow>
  )
}

/** 资源：这台电脑可用的引擎 / 存储 / 授权应用 / 任务执行能力。
 *  数据先用 `SAMPLE_RESOURCES`（本地示例），接上真值只换来源。 */
function ResourcesTab(props: { full: () => boolean }) {
  const CAT: Record<RuntimeResource["category"], { icon: IconsName; tint: string; fg: string }> = {
    model: { icon: "sparkles", tint: "#E6EEFD", fg: "#2457C5" },
    storage: { icon: "hard-drive", tint: "rgba(0,0,0,0.06)", fg: "rgba(0,0,0,0.55)" },
    app: { icon: "plug", tint: "#E4F3EA", fg: "#1F8A47" },
    compute: { icon: "square-terminal", tint: "#ECEBF9", fg: "#5B54C4" },
  }
  const STATS: [string, string][] = [
    ["已启用", `${SAMPLE_RESOURCES.filter((r) => r.highlight).length} / ${SAMPLE_RESOURCES.length}`],
    ["已授权应用", "6 个"],
    ["本地占用", "142 MB"],
  ]
  return (
    <ScrollShadow
      style={{ flex: 1, minHeight: 0 }}
      edge={PANEL}
      contentStyle={{ paddingHorizontal: 16, paddingBottom: 28, gap: 10 }}
    >
      <View style={{ flexDirection: "row", gap: 8, paddingTop: 4 }}>
        {STATS.map(([k, v]) => (
          <View
            style={{
              flex: 1,
              minWidth: 0,
              padding: 12,
              borderRadius: 12,
              backgroundColor: "#fff",
              borderWidth: 1,
              borderColor: "rgba(0,0,0,0.06)",
              gap: 2,
            }}
          >
            <Text numberOfLines={1} style={{ fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>
              {k}
            </Text>
            <Text style={{ fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{v}</Text>
          </View>
        ))}
      </View>

      {SAMPLE_RESOURCES.map((r) => {
        const c = CAT[r.category]
        return (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              padding: 12,
              borderRadius: 12,
              backgroundColor: "#fff",
              borderWidth: 1,
              borderColor: "rgba(0,0,0,0.06)",
            }}
          >
            <View
              style={{
                width: 32,
                height: 32,
                flexShrink: 0,
                borderRadius: 10,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: c.tint,
              }}
            >
              <Icons name={c.icon} size={16} color={c.fg} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: "600" }}>
                {r.title}
              </Text>
              <Text
                numberOfLines={props.full() ? 2 : 1}
                style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}
              >
                {r.sub}
              </Text>
            </View>
            <Text style={{ flexShrink: 0, fontSize: 11.5, fontWeight: "600", color: "#22A355" }}>
              {r.status}
            </Text>
          </View>
        )
      })}

      <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.4)" }}>
        这里列出助理这台电脑能碰到的资源；额度与网关属服务端策略，本机只做只读展示。
      </Text>
    </ScrollShadow>
  )
}

/** 交付文件：助理真的交出来的成品（示例数据；真实文件落盘后再接）。 */
function DeliverablesTab(props: { full: () => boolean }) {
  const EXT: Record<DeliverableFile["ext"], { tint: string; fg: string }> = {
    pdf: { tint: "#FBE9E7", fg: "#C0392B" },
    docx: { tint: "#E6EEFD", fg: "#2457C5" },
    xlsx: { tint: "#E4F3EA", fg: "#1F8A47" },
    json: { tint: "#ECEBF9", fg: "#5B54C4" },
    zip: { tint: "rgba(0,0,0,0.06)", fg: "rgba(0,0,0,0.55)" },
  }
  const copied = signal<string | null>(null)
  const copy = (id: string) => {
    copied.set(id)
    setTimeout(() => copied.set(null), 1600)
  }
  return (
    <ScrollShadow
      style={{ flex: 1, minHeight: 0 }}
      edge={PANEL}
      contentStyle={{ paddingHorizontal: 16, paddingBottom: 28, gap: 10 }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 8,
          paddingTop: 4,
        }}
      >
        <Text style={{ fontSize: 13, fontWeight: "600" }}>最近交付</Text>
        <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>
          共 {SAMPLE_DELIVERABLES.length} 份 · 保留 30 天
        </Text>
      </View>

      {SAMPLE_DELIVERABLES.map((d) => {
        const c = EXT[d.ext]
        return (
          <View
            style={{
              padding: 12,
              borderRadius: 12,
              backgroundColor: "#fff",
              borderWidth: 1,
              borderColor: "rgba(0,0,0,0.06)",
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
              <View
                style={{
                  width: 34,
                  height: 34,
                  flexShrink: 0,
                  borderRadius: 10,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: c.tint,
                }}
              >
                <Text style={{ fontSize: 10, fontWeight: "700", color: c.fg, letterSpacing: 0.2 }}>
                  {d.ext.toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Text numberOfLines={2} style={{ fontSize: 13, fontWeight: "600", lineHeight: 17 }}>
                  {d.name}
                </Text>
                <Text
                  numberOfLines={props.full() ? 2 : 1}
                  style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}
                >
                  {d.desc}
                </Text>
              </View>
            </View>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0, flex: 1 }}>
                <View style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: d.botColor }} />
                <Text numberOfLines={1} style={{ fontSize: 11.5, color: "rgba(0,0,0,0.5)" }}>
                  {d.botName} · {d.time} · {d.size}
                </Text>
              </View>
              <StyledButton
                label={copied() === d.id ? "已复制路径" : "复制路径"}
                icon={copied() === d.id ? "check" : "copy"}
                variant={4}
                size="sm"
                onPress={() => copy(d.id)}
              />
            </View>
          </View>
        )
      })}
    </ScrollShadow>
  )
}

/* ------------------------------------------------------------------ 面板 */

/** 右侧时间线面板。`visible` / `full` 均为访问器（C-28）。
 *
 *  `full` = 展开态：**仍是主行里的一列**（`flex: 1`），把 Home / Chat 挤出去、
 *  占满主内容区，而不是浮在当前内容上的遮罩层。 */
export default function Timeline(props: {
  visible: () => boolean
  /** 展开：占满整个主内容区（App 负责同帧隐藏 Home / Chat）。 */
  full: () => boolean
  onFull: (v: boolean) => void
  onClose: () => void
  tasks: () => Task[]
  /** 点助理事件时打开它的会话（App 传入 select）。 */
  onOpenBot: (id: string) => void
  /** 桌面 = 停靠列 / 展开占满主内容区；移动 = 占满整行（整页）。 */
  desktop: boolean
  /** 侧栏多标签选中页：当前电脑 / 资源 / 交付文件 / 时间线。 */
  tab?: () => SidePanelTab
  onTabChange?: (t: SidePanelTab) => void
  /** 当前处于对话模式时的 Bot 身份（用于展示当前电脑壁纸与光标）。 */
  bot?: () => Bot | null
  connections?: () => Record<string, boolean>
}) {
  const internalTab = signal<SidePanelTab>("timeline")
  const curTab = () => (props.tab ? props.tab() : internalTab())
  const setTab = (t: SidePanelTab) => {
    if (props.onTabChange) props.onTabChange(t)
    internalTab.set(t)
  }
  const currentBot = () => (props.bot ? props.bot() : null) ?? CLI_BOT
  // 选中日 = **相对今天的天数**（月历选 5 天条之外的日期也能表达）。
  const day = signal(0)
  const now = new Date()
  // 展开态右栏的两页：日程 / 自动化管理。
  const view = signal<"agenda" | "auto">("agenda")
  // 自动化：先以默认值渲染，存量（Storage 异步）读到即替换，改动即回写。
  const automations = signal<Automation[]>(AUTOMATIONS)
  getItem("pally.automations")
    .then((raw) => {
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as Automation[]
          if (Array.isArray(parsed) && parsed.length > 0) {
            automations.set(parsed)
          }
        } catch {}
      }
    })
    .catch(() => {})

  effect(() => {
    const list = automations()
    void setItem("pally.automations", JSON.stringify(list)).catch(() => {})
  })

  const editingId = signal<string | null>(null)
  const deletingId = signal<string | null>(null)
  const runningId = signal<string | null>(null)
  const ranId = signal<string | null>(null)
  const focusId = signal<string | null>(null)
  // computed：tasks / 选中日 / 自动化不变就不重排。
  const entries = computed(() => buildEntries(props.tasks(), automations(), day(), now))
  // 「现在」行的落点：第一条还没开始的事件下标；全部已开始 / 无事件 = -1。
  const nowIdx = computed(() => {
    if (day() !== 0) return -1
    const t = nowHHMM()
    return entries().findIndex((e) => e.at > t)
  })
  /** 某天有几件事（月历格子的点）：日程 + 今天的助理任务 + 当天触发的自动化。 */
  const dotsOn = (offset: number) =>
    YOUR_DAY.filter((e) => e.day === offset).length +
    (offset === 0 ? props.tasks().length : 0) +
    automations().filter((a) => a.on && runsOn(a.cadence, now, offset)).length

  /* 自动化管理动作：改动即落盘，运行派发真任务给 CLI。 */
  const toggleAuto = (id: string, on: boolean) =>
    automations.update((l) => l.map((a) => (a.id === id ? { ...a, on } : a)))
  const saveAuto = (next: Automation) =>
    automations.update((l) => l.map((a) => (a.id === next.id ? next : a)))
  const deleteAuto = (id: string) => {
    automations.update((l) => l.filter((a) => a.id !== id))
    if (focusId() === id) focusId.set(null)
  }
  const runAuto = (id: string) => {
    if (runningId()) return
    const a = automations().find((item) => item.id === id)
    runningId.set(id)
    if (a) {
      bridgeCommand("createTask", { prompt: `${a.name}：${a.detail}` })
    }
    setTimeout(() => {
      runningId.set(null)
      ranId.set(id)
      setTimeout(() => {
        if (ranId() === id) ranId.set(null)
      }, 2400)
    }, 1400)
  }
  /** 从议程点自动化：必要时先展开，再切到自动化页并高亮那条。 */
  const openAuto = (id: string) => {
    if (!props.full()) props.onFull(true)
    view.set("auto")
    focusId.set(id)
    setTimeout(() => {
      if (focusId() === id) focusId.set(null)
    }, 2600)
  }
  const editingAuto = () => automations().find((a) => a.id === editingId()) ?? null
  const deletingAuto = () => automations().find((a) => a.id === deletingId()) ?? null

  /** 展开态宽屏判据：够宽才分左右两栏（月历 / 议程）。 */
  const wideFull = () => windowSize().width >= 900

  // 入场动画：0 → 1。桌面右滑 + 淡入，移动端上滑 + 淡入。
  // 组件体只跑一次，所以每次打开都得由 `effect` 重播（否则只有 App 启动那一下
  // 有效——打开面板时根本没有动画）。隐藏时归零，下一次打开才从头播、
  // 不会先闪一下终态再回弹。
  // `settled`：动画收敛后**撤掉** transform / 动画 opacity——静止的面板上
  // 长期挂着 transform 会留一个合成层，内部滚动容易发涩。
  const a = createAnimatedValue(0)
  const settled = signal(false)
  effect(() => {
    if (!props.visible()) {
      a.set(0)
      settled.set(false)
      return
    }
    a.set(0)
    settled.set(false)
    void a.timing(1, { duration: 220, easing: "easeOut" }).then(() => settled.set(true))
  })
  const slide = a.interpolate({ inputRange: [0, 1], outputRange: [props.desktop ? 24 : 22, 0] })

  return (
    <If when={props.visible()}>
      <View
        style={{
          // 展开 = flex 1 占满主内容区；停靠 = 桌面 396 / 移动整行。
          flexShrink: props.full() ? 1 : 0,
          width: props.full() ? "100%" : props.desktop ? 396 : "100%",
          maxWidth: props.full() ? undefined : props.desktop ? undefined : "100%",
          flex: props.full() ? 1 : props.desktop ? 0 : 1,
          minWidth: props.full() ? 0 : undefined,
          flexDirection: "column",
          backgroundColor: PANEL,
          borderLeftWidth: props.desktop ? 1 : 0,
          borderLeftColor: "rgba(0,0,0,0.06)",
          overflow: "hidden",
          opacity: settled() ? 1 : a.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }),
          transform: settled()
            ? undefined
            : [{ translateX: props.desktop ? slide : 0 }, { translateY: props.desktop ? 0 : slide }],
        }}
      >
        {/* 头：4 个 Tab 切换 + 全屏/收起 + 关闭 */}
        <View
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: props.full() ? 22 : 12,
            paddingTop: 14,
            paddingBottom: props.full() ? 12 : 8,
            borderBottomWidth: 1,
            borderBottomColor: "rgba(0,0,0,0.06)",
            gap: 8,
          }}
        >
          {/* 四标签分段切换 */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: "rgba(0,0,0,0.06)",
              borderRadius: 10,
              padding: 2,
              flexShrink: 1,
              minWidth: 0,
            }}
          >
            {SIDE_PANEL_TABS.map((t) => {
              const active = () => curTab() === t.id
              return (
                <View
                  onPress={() => setTab(t.id)}
                  role="button"
                  accessibilityLabel={t.label}
                  style={{
                    paddingHorizontal: props.full() ? 12 : 7,
                    paddingVertical: 5,
                    borderRadius: 8,
                    backgroundColor: active() ? "#fff" : "transparent",
                    boxShadow: active() ? "0 1px 3px rgba(0,0,0,0.08)" : undefined,
                    cursor: "pointer",
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 12,
                      fontWeight: active() ? "600" : "500",
                      color: active() ? "#050505" : "rgba(0,0,0,0.55)",
                    }}
                  >
                    {t.label}
                  </Text>
                </View>
              )
            })}
          </View>

          {/* 展开态右栏可在「日程 / 自动化」两页间切换（仅在时间线且全屏时） */}
          <If when={props.full() && curTab() === "timeline"}>
            <View style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", marginRight: 6 }}>
              <ToggleButton
                label="日程"
                size="sm"
                inGroup
                first
                selected={() => view() === "agenda"}
                onToggle={() => view.set("agenda")}
              />
              <View style={{ width: 1, height: "50%", backgroundColor: "rgba(24,24,27,0.15)" }} />
              <ToggleButton
                label="自动化"
                size="sm"
                inGroup
                last
                selected={() => view() === "auto"}
                onToggle={() => view.set("auto")}
              />
            </View>
          </If>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            {/* 展开态给「收起」；停靠态桌面给「全屏」；移动端停靠本来就是整页，不给。
                两枚均用 Tertiary 效果（variant 2，微灰底 + 前景色）。 */}
            {props.full() ? (
              <StyledButton
                label="收起全屏"
                icon="minimize-2"
                iconOnly
                variant={2}
                size="md"
                onPress={() => props.onFull(false)}
              />
            ) : props.desktop ? (
              <StyledButton
                label="全屏"
                icon="maximize-2"
                iconOnly
                variant={2}
                size="md"
                onPress={() => props.onFull(true)}
              />
            ) : null}
            <StyledButton label="关闭" icon="x" iconOnly variant={2} size="md" onPress={props.onClose} />
          </View>
        </View>

        {/* Tab 1: 当前电脑 */}
        <If when={curTab() === "computer"}>
          <ComputerTab bot={currentBot} full={() => props.full()} desktop={props.desktop} />
        </If>

        {/* Tab 2: 资源 */}
        <If when={curTab() === "resources"}>
          <ResourcesTab full={() => props.full()} />
        </If>

        {/* Tab 3: 交付文件 */}
        <If when={curTab() === "deliverables"}>
          <DeliverablesTab full={() => props.full()} />
        </If>

        {/* Tab 4: 时间线 */}
        <If when={curTab() === "timeline"}>

        {/* 展开态：完整日历（月历 + 议程 / 自动化两页），占满主内容区、无遮罩。 */}
        <If when={props.full()}>
          <If
            when={wideFull()}
            else={
              <If
                when={view() === "auto"}
                else={
                  <ScrollShadow
                    style={{ flex: 1, minHeight: 0 }}
                    edge={PANEL}
                    contentStyle={{ paddingHorizontal: 18, paddingBottom: 28 }}
                  >
                    <MonthGrid now={now} day={() => day()} onSelect={(o) => day.set(o)} dotsOn={dotsOn} />
                    <View style={{ height: 20 }} />
                    <AgendaHead now={now} day={day()} count={entries().length} />
                    <EntryList
                      entries={entries}
                      nowIdx={() => nowIdx()}
                      onOpenBot={props.onOpenBot}
                      onOpenAuto={openAuto}
                    />
                  </ScrollShadow>
                }
              >
                <View style={{ flex: 1, minHeight: 0, paddingHorizontal: 18, paddingTop: 4 }}>
                  <AutomationList
                    automations={automations}
                    now={now}
                    running={runningId}
                    justRan={ranId}
                    focus={focusId}
                    onToggle={toggleAuto}
                    onRun={runAuto}
                    onEdit={editingId.set}
                    onDelete={deletingId.set}
                  />
                </View>
              </If>
            }
          >
            <View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
              <View style={{ width: 356, flexShrink: 0, paddingHorizontal: 22, paddingTop: 2 }}>
                <MonthGrid now={now} day={() => day()} onSelect={(o) => day.set(o)} dotsOn={dotsOn} />
              </View>
              <View style={{ width: 1, backgroundColor: "rgba(0,0,0,0.06)", flexShrink: 0 }} />
              <View style={{ flex: 1, minWidth: 0, flexDirection: "column", paddingHorizontal: 22, paddingTop: 2 }}>
                <If
                  when={view() === "auto"}
                  else={
                    <>
                      <AgendaHead now={now} day={day()} count={entries().length} />
                      <ScrollShadow
                        style={{ flex: 1, minHeight: 0 }}
                        edge={PANEL}
                        contentStyle={{ paddingBottom: 32, paddingRight: 4 }}
                      >
                        <EntryList
                          entries={entries}
                          nowIdx={() => nowIdx()}
                          onOpenBot={props.onOpenBot}
                          onOpenAuto={openAuto}
                        />
                      </ScrollShadow>
                    </>
                  }
                >
                  <AutomationList
                    automations={automations}
                    now={now}
                    running={runningId}
                    justRan={ranId}
                    focus={focusId}
                    onToggle={toggleAuto}
                    onRun={runAuto}
                    onEdit={editingId.set}
                    onDelete={deletingId.set}
                  />
                </If>
              </View>
            </View>
          </If>
        </If>

        {/* 停靠态：5 天条 + 事件流（自动化点开先展开再跳到管理页）。 */}
        <If when={!props.full()}>
          <DayStrip now={now} day={() => day()} onSelect={(o) => day.set(o)} />
          <ScrollShadow
            style={{ flex: 1, minHeight: 0 }}
            edge={PANEL}
            contentStyle={{ paddingHorizontal: 12, paddingTop: 4, paddingBottom: 28 }}
          >
            <EntryList
              entries={entries}
              nowIdx={() => nowIdx()}
              onOpenBot={props.onOpenBot}
              onOpenAuto={openAuto}
            />
          </ScrollShadow>
        </If>
        </If>

        {/* 编辑自动化：本地 signal 驱动，保存即写回列表。 */}
        <AutomationEditor
          open={() => editingId() !== null}
          automation={editingAuto}
          onClose={() => editingId.set(null)}
          onSave={saveAuto}
        />

        {/* 删除二次确认，防误删。 */}
        <AlertDialog
          open={() => deletingId() !== null}
          onOpenChange={(open) => {
            if (!open) deletingId.set(null)
          }}
          heading={`删除「${deletingAuto()?.name ?? ""}」？`}
          body="删除后这条自动化不再触发，也无法恢复。"
          cancel="取消"
          confirm="删除"
          confirmVariant={5}
          status="warning"
          onConfirm={() => {
            const id = deletingId()
            if (id) deleteAuto(id)
            deletingId.set(null)
          }}
        />
      </View>
    </If>
  )
}