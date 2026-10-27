// Timeline —— 右侧滑出的时间线面板：日期条 + 竖轴 + 事件卡。
//
// 事件有两个来源，混排在同一条时间轴上：
// - **你的日程**（会议、吃饭、缴费这类，本地 mock，真实接日历在 P1）；
// - **助理的活**（等审批 / 进行中 / 已完成，从 `deriveTasks` 派生，带助理头像）。
//
// 平台差异（编号见 COMPAT.md）：
// - 面板用层 1 `Overlay` 原语（根 surface 的 fixed 盒）右侧停靠，背景幕不吃按压
//   （Modal 同款取舍：不确定卡内按压会不会连带触发背景幕，关闭走 ESC + 关闭钮）。
// - 滚动用画廊 `ScrollShadow`（渐隐随滚动显隐）。
// - 选中日期用 `<If>` 双实例切换（style 派生值会冻结，C-28）。

import { Overlay, Text, View, signal, windowSize } from "nsh"
import { StyledButton } from "../../../../apps/gallery/src/kit"
import { ScrollShadow } from "../../../../apps/gallery/src/kit-controls"
import type { Bot } from "../data"
import { Icons, type IconsName } from "../../../components/src/Icons"
import Avatar from "./Avatar"
import type { Task } from "./Tasks"

/** 事件归属：自己的日程 / 某个助理的活。 */
type Owner = { kind: "you" } | { kind: "bot"; bot: Bot }

interface Entry {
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

/** 你的日程（本地 mock；真实数据要等日历连接器与 `pally` 的 calendar 工具）。 */
const YOUR_DAY: { at: string; title: string; sub: string; icon: IconsName; tint: string; fg: string }[] = [
  {
    at: "09:30",
    title: "晨会前过一遍今日计划",
    sub: "15 分钟 · 自己",
    icon: "coffee",
    tint: "#FDF0E4",
    fg: "#B4520F",
  },
  {
    at: "10:00",
    title: "产品设计周会",
    sub: "会议室 402 · 5 人",
    icon: "calendar-days",
    tint: "#E8F0FE",
    fg: "#2F6BEA",
  },
  {
    at: "12:30",
    title: "午饭：楼下新开的面馆",
    sub: "地铁 1 号线 · 步行 6 分钟",
    icon: "coffee",
    tint: "#FDECEF",
    fg: "#C2352B",
  },
  {
    at: "14:30",
    title: "跨部门沟通",
    sub: "线上腾讯会议",
    icon: "calendar-days",
    tint: "#E8F0FE",
    fg: "#2F6BEA",
  },
  {
    at: "16:00",
    title: "架构评审",
    sub: "会议室 301 · 重点",
    icon: "calendar-days",
    tint: "#EDE9FE",
    fg: "#6D28D9",
  },
  {
    at: "20:00",
    title: "付这个月的房租",
    sub: "每月 20 号 · 记得核对水电",
    icon: "receipt",
    tint: "#FEF3C7",
    fg: "#B45309",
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

function buildEntries(tasks: Task[]): Entry[] {
  const mine: Entry[] = YOUR_DAY.map((e) => ({ ...e, owner: { kind: "you" }, state: "your" }))
  const theirs: Entry[] = tasks.map((t, i) => ({
    at: taskAt(i),
    title: t.title,
    sub: TASK_SUB[t.kind],
    ...TASK_LOOK[t.kind],
    owner: { kind: "bot", bot: t.bot },
    state: t.kind,
  }))
  return [...mine, ...theirs].sort((a, b) => a.at.localeCompare(b.at))
}

/* --------------------------------------------------------------- 日期条 */

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"]

/** 本周日期条：今天用 accent 圆环圈住（对照参考图）。 */
function DayStrip(props: { now: Date; selected: () => number; onSelect: (i: number) => void }) {
  // 以今天为中心取前后两天，共 5 天。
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
        justifyContent: "space-between",
        paddingHorizontal: 18,
        paddingTop: 4,
        paddingBottom: 14,
        gap: 6,
      }}
    >
      {days().map((d, i) => (
        <View
          onPress={() => props.onSelect(i)}
          role="button"
          accessibilityLabel={`${d.d} 日 周${d.w}`}
          accessibilityState={{ selected: props.selected() === i }}
          style={{ flex: 1, alignItems: "center", gap: 2 }}
        >
          <If
            when={props.selected() === i}
            else={
              <View
                style={{
                  width: 46,
                  height: 62,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 2,
                  borderRadius: 999,
                }}
              >
                <Text style={{ fontSize: 15, fontWeight: "600", color: "rgba(0,0,0,0.35)" }}>
                  {d.d}
                </Text>
                <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.3)" }}>{d.w}</Text>
              </View>
            }
          >
            <View
              style={{
                width: 46,
                height: 62,
                alignItems: "center",
                justifyContent: "center",
                gap: 1,
                borderRadius: 999,
                borderWidth: 1.5,
                borderColor: "#1FA97A",
              }}
            >
              <Text
                style={{
                  fontSize: 19,
                  fontWeight: "600",
                  color: "#141414",
                  fontVariant: ["tabular-nums"],
                }}
              >
                {d.d}
              </Text>
              <Text style={{ fontSize: 11, fontWeight: "500", color: "rgba(0,0,0,0.55)" }}>
                {d.w}
              </Text>
            </View>
          </If>
        </View>
      ))}
    </View>
  )
}

/* ------------------------------------------------------------------ 行 */

function TimelineRow(props: { e: Entry; last: boolean }) {
  const e = props.e
  const live = e.state === "needs" || e.state === "working"
  return (
    <View style={{ flexDirection: "row", alignItems: "stretch", minHeight: 62 }}>
      {/* 时间 */}
      <View style={{ width: 48, flexShrink: 0, alignItems: "flex-end", paddingTop: 12 }}>
        <Text
          style={{
            fontSize: 11.5,
            fontWeight: live ? "600" : "500",
            color: live ? "#141414" : "rgba(0,0,0,0.3)",
            fontVariant: ["tabular-nums"],
          }}
        >
          {e.at}
        </Text>
      </View>

      {/* 轴：点 + 延伸到下一行的虚线 */}
      <View style={{ width: 26, flexShrink: 0, alignItems: "center", paddingTop: 16 }}>
        <View
          style={{
            width: live ? 9 : 7,
            height: live ? 9 : 7,
            borderRadius: 999,
            backgroundColor: live ? e.fg : "rgba(0,0,0,0.16)",
            boxShadow: live ? `0 0 0 3px ${e.tint}` : undefined,
          }}
        />
        <If when={!props.last}>
          <View style={{ flex: 1, width: 1, marginTop: 4, backgroundColor: "rgba(0,0,0,0.1)" }} />
        </If>
      </View>

      {/* 卡 */}
      <View style={{ flex: 1, minWidth: 0, paddingBottom: 10 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            borderRadius: 16,
            backgroundColor: live ? "#FAFCFB" : "#fff",
            paddingLeft: 10,
            paddingRight: 12,
            paddingVertical: 11,
            boxShadow: live
              ? `0 0 0 1px ${e.tint}, 0 1px 2px rgba(0,0,0,.03)`
              : "0 0 0 1px rgba(0,0,0,.05), 0 1px 2px rgba(0,0,0,.02)",
          }}
        >
          <View
            style={{
              width: 28,
              height: 28,
              flexShrink: 0,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 9,
              backgroundColor: e.tint,
            }}
          >
            <Icons name={e.icon} size={15} color={e.fg} />
          </View>

          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              numberOfLines={1}
              style={{
                fontSize: 14,
                fontWeight: "500",
                letterSpacing: -0.15,
                color: "#141414",
              }}
            >
              {e.title}
            </Text>
            <Text numberOfLines={1} style={{ marginTop: 1, fontSize: 11.5, color: "rgba(0,0,0,0.42)" }}>
              {e.sub}
            </Text>
          </View>

          {e.owner.kind === "bot" ? (
            <View style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 5 }}>
              <Avatar
                look={e.owner.bot}
                members={e.owner.bot.members}
                size={20}
              />
              <Text numberOfLines={1} style={{ maxWidth: 62, fontSize: 11, color: "rgba(0,0,0,0.45)" }}>
                {e.owner.bot.name}
              </Text>
            </View>
          ) : (
            <Text style={{ flexShrink: 0, fontSize: 11, color: "rgba(0,0,0,0.3)" }}>我</Text>
          )}
        </View>
      </View>
    </View>
  )
}

/* ------------------------------------------------------------------ 面板 */

/** 右侧时间线面板。`open` 为访问器（C-28）。 */
export default function Timeline(props: {
  open: () => boolean
  onClose: () => void
  tasks: () => Task[]
  width?: number
}) {
  // 今天在 5 天里的中间位；点别的日期仍显示同一条轴（真实按日筛选等日历连接器）。
  const selected = signal(2)
  return (
    <If when={props.open()}>
      <Overlay onCancel={props.onClose}>
        <View
          style={{
            width: windowSize().width,
            height: windowSize().height,
            flexDirection: "row",
            justifyContent: "flex-end",
            backgroundColor: "rgba(0,0,0,0.18)",
          }}
        >
          <View
            style={{
              width: props.width ?? 396,
              maxWidth: "92%",
              height: "100%",
              flexDirection: "column",
              backgroundColor: "#F7F7F4",
              borderTopLeftRadius: 24,
              borderBottomLeftRadius: 24,
              boxShadow: "-24px 0 60px -24px rgba(0,0,0,.35)",
              overflow: "hidden",
            }}
          >
            {/* 头 */}
            <View
              style={{
                flexShrink: 0,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: 18,
                paddingTop: 16,
                paddingBottom: 10,
              }}
            >
              <View style={{ minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icons name="calendar-clock" size={17} color="rgba(0,0,0,0.7)" />
                <Text style={{ fontSize: 16, fontWeight: "600", letterSpacing: -0.3 }}>
                  时间线
                </Text>
              </View>
              <StyledButton
                label="关闭时间线"
                icon="x"
                iconOnly
                variant={1}
                size="md"
                onPress={props.onClose}
              />
            </View>

            <DayStrip
              now={new Date()}
              selected={() => selected()}
              onSelect={(i) => selected.set(i)}
            />

            <ScrollShadow
              style={{ flex: 1, minHeight: 0 }}
              edge="#F7F7F4"
              contentStyle={{ paddingHorizontal: 12, paddingBottom: 28 }}
            >
              {buildEntries(props.tasks()).map((e, i, all) => (
                <TimelineRow e={e} last={i === all.length - 1} />
              ))}
            </ScrollShadow>

            <View
              style={{
                flexShrink: 0,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                borderTopWidth: 1,
                borderTopColor: "rgba(0,0,0,0.06)",
                paddingHorizontal: 18,
                paddingVertical: 10,
              }}
            >
              <Icons name="info" size={13} color="rgba(0,0,0,0.35)" />
              <Text style={{ flex: 1, fontSize: 11.5, lineHeight: 15, color: "rgba(0,0,0,0.4)" }}>
                你的日程与助理的活排在同一条轴上；带助理头像的是它在替你办。
              </Text>
            </View>
          </View>
        </View>
      </Overlay>
    </If>
  )
}
