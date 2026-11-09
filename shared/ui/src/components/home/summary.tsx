// home/summary.tsx —— 主页顶部今日摘要（三行要点：待办 / 邮件 / 日程）。
// 每行 = 图标 + 一句带数字的总结 + 右侧行内缩小的明细卡（不悬浮、无 hover 效果，
// 卡片直接排在同一行右边）；没有数据时明细卡不渲染，句子本身如实说空。
// 明细卡只在桌面档渲染：移动端没有悬浮，此前也看不到这份明细，句子即全部。
// 三行都只消费真实数据源（CLI 任务 / liveMails / liveCalendarEvents），无本地示例。

import { Text, View, computed, type JSX, type TextStyle, type ViewStyle } from "nsh"
import { AppTile } from "../Avatar"
import { Icons } from "../../../../components/src/Icons"
import { liveCalendarEvents, liveMails, liveMailUnreadCount, openExternal } from "../../bridge"
import type { Task } from "../Tasks"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../../components/src/kit/motion"

export const greet = (h: number) =>
  h < 5 ? "夜深了" : h < 12 ? "早上好" : h < 18 ? "下午好" : h >= 21 ? "夜深了" : "晚上好"

/** 行内明细卡（缩小档）：固定 200pt 宽，排在摘要句子的右边。 */
const ASIDE_WIDTH = 200

/** 明细里的一张微卡：不透明表面 + 一条真描边（无半透明叠层、无双重阴影）。 */
const MICRO_CARD: ViewStyle = {
  flexDirection: "row",
  alignItems: "center",
  gap: 6,
  backgroundColor: "#FFFFFF",
  borderRadius: 10,
  borderWidth: 1,
  borderColor: "rgba(0,0,0,0.06)",
  paddingHorizontal: 9,
  paddingVertical: 6,
}

/** 待办明细卡：复刻 RemindersTile 圆圈选择框与紧迫标签（缩小档）。 */
export function TasksAsideCard(props: { tasks: Task[] }) {
  const displayTasks = () => props.tasks.slice(0, 3)
  return (
    <If when={displayTasks().length > 0}>
      <View style={{ width: ASIDE_WIDTH, gap: 4, flexShrink: 0 }}>
        {displayTasks().map((t) => {
          const isDone = t.kind === "done"
          const isNeeds = t.kind === "needs"
          return (
            <View style={MICRO_CARD}>
              <View
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 999,
                  borderWidth: isDone ? 0 : 1.5,
                  borderColor: isNeeds ? "#D9640F" : "rgba(0,0,0,0.2)",
                  backgroundColor: isDone ? "#007AFF" : isNeeds ? "#FFF0E6" : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {isDone && <Icons name="check" size={9} strokeWidth={3} color="#fff" />}
                {isNeeds && <View style={{ width: 4, height: 4, borderRadius: 999, backgroundColor: "#D9640F" }} />}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={{
                    numberOfLines: 1,
                    fontSize: 11.5,
                    fontWeight: "500",
                    color: isDone ? "rgba(0,0,0,0.35)" : "#141414",
                    textDecorationLine: isDone ? "line-through" : "none",
                  }}
                >
                  {t.title}
                </Text>
                <Text style={{ numberOfLines: 1, fontSize: 10.5, lineHeight: 14, color: isNeeds ? "#D9640F" : "rgba(0,0,0,0.55)", marginTop: 1 }}>
                  {"detail" in t && typeof t.detail === "string" ? t.detail : "bot" in t && t.bot ? t.bot.name : "助理"}
                </Text>
              </View>
            </View>
          )
        })}
      </View>
    </If>
  )
}

/** 邮件明细卡：复刻 MailTile 未读蓝点、发件人与时间排版（缩小档）。 */
export function MailAsideCard() {
  const mailList = () =>
    liveMails()
      .slice(0, 3)
      .map((m) => {
        const cleanSender = m.sender.split("<")[0]?.trim().replace(/^"|"$/g, "") || m.sender
        const timeStr = m.date && m.date.length >= 16 ? m.date.slice(11, 16) : "最新"
        return {
          id: m.id,
          sender: cleanSender,
          time: timeStr,
          title: m.subject,
          unread: m.unread,
        }
      })

  return (
    <If when={mailList().length > 0}>
      <View style={{ width: ASIDE_WIDTH, gap: 4, flexShrink: 0 }}>
        {mailList().map((m) => (
          <View style={MICRO_CARD}>
            <View
              style={{
                width: 5,
                height: 5,
                borderRadius: 999,
                backgroundColor: m.unread ? "#007AFF" : "transparent",
                flexShrink: 0,
              }}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ numberOfLines: 1, fontSize: 11, lineHeight: 14, fontWeight: "600", color: "rgba(0,0,0,0.7)" }}>
                  {m.sender}
                </Text>
                <Text style={{ fontSize: 10.5, lineHeight: 14, color: "rgba(0,0,0,0.45)", fontVariant: ["tabular-nums"] }}>
                  {m.time}
                </Text>
              </View>
              <Text
                style={{
                  numberOfLines: 1,
                  fontSize: 11,
                  fontWeight: m.unread ? "600" : "400",
                  color: "#141414",
                  marginTop: 1,
                }}
              >
                {m.title}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </If>
  )
}

/** 日程明细卡：复刻 CalendarTile 竖彩色指示条（缩小档）。 */
export function CalendarAsideCard() {
  const events = () =>
    liveCalendarEvents()
      .slice(0, 3)
      .map((e) => {
        const timeStr = e.start && e.start.length >= 16 ? e.start.slice(11, 16) : "全天"
        return {
          id: e.id,
          title: e.title,
          time: timeStr,
          loc: e.location || e.calendar || "系统日历",
          color: "#007AFF",
        }
      })

  return (
    <If when={events().length > 0}>
      <View style={{ width: ASIDE_WIDTH, gap: 4, flexShrink: 0 }}>
        {events().map((e) => (
          <View style={MICRO_CARD}>
            <View style={{ width: 3, height: 22, borderRadius: 999, backgroundColor: e.color, flexShrink: 0 }} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ numberOfLines: 1, fontSize: 11.5, fontWeight: "500", color: "#141414" }}>
                {e.title}
              </Text>
              <Text style={{ numberOfLines: 1, fontSize: 10.5, lineHeight: 14, color: "rgba(0,0,0,0.55)", marginTop: 1 }}>
                {e.time} · {e.loc}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </If>
  )
}

/** 顶部摘要的一行要点：图标 + 一句带数字的总结 + 右侧行内明细卡。
 *  明细卡不悬浮：直接排在同一行右边（缩小档），空数据时不渲染。
 *  整行可点时保留按压 / 焦点反馈，不做 hover 效果（人工指示）。 */
export function SummaryRow(props: {
  /** 行首图标（App 瓷片或指标徽章）。 */
  icon: JSX.Element
  /** 行内文案：一句带数字的总结，数字自己用 `strong` 加粗。 */
  label: JSX.Element
  /** 右侧行内明细卡（缩小档）；空数据时组件自身不渲染。 */
  aside: JSX.Element
  /** 点这一行的落点；不给则整行只是展示，不是按钮。 */
  onOpenAll?: () => void
  /** 桌面档字号大一档，且渲染右侧明细卡（移动端没有悬浮，此前也看不到明细）。 */
  desktop: boolean
}) {
  const clickable = () => !!props.onOpenAll
  return (
    <View
      role={props.onOpenAll ? "button" : undefined}
      onPress={props.onOpenAll}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 48,
        borderRadius: 14,
        marginHorizontal: -8,
        paddingHorizontal: 8,
        ...MOTION_FEEDBACK,
      }}
      activeStyle={clickable() ? { backgroundColor: "rgba(0,0,0,0.06)", transform: [{ scale: 0.995 }] } : {}}
      focusStyle={clickable() ? { boxShadow: FOCUS_RING } : {}}
    >
      {props.icon}
      <Text
        style={{
          flex: 1,
          minWidth: 0,
          numberOfLines: 2,
          fontSize: props.desktop ? 17 : 15.5,
          lineHeight: props.desktop ? 28 : 26,
          letterSpacing: -0.15,
          color: "rgba(0,0,0,0.58)",
        }}
      >
        {props.label}
      </Text>
      <If when={props.desktop}>{props.aside}</If>
    </View>
  )
}

/** 顶部三行要点：待办 / 邮件 / 日程（单列，只保留有真实数据源的行，C-70）。
 *  数字是一眼里唯一的大字，其余是句子；明细卡缩小排在句子右边，不悬浮。 */
export function TodaySummary(props: {
  tasks: () => Task[]
  needs: () => number
  working: () => number
  done: () => number
  desktop: boolean
  onTasks?: () => void
}) {
  const size = () => (props.desktop ? 21 : 19)
  const strong = (color?: string): TextStyle => ({
    color: color ?? "rgba(0,0,0,0.8)",
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  })
  const mailUnread = () => liveMailUnreadCount() ?? 0
  const calendarCount = () => liveCalendarEvents().length
  const nextTime = () => {
    const live = liveCalendarEvents()
    return live.length > 0 && live[0].start && live[0].start.length >= 16
      ? live[0].start.slice(11, 16)
      : "—"
  }
  const nextTitle = () => liveCalendarEvents()[0]?.title ?? ""

  /** 待办行：等你确认的那几件（带助理名；computed 避免重复遍历）。 */
  const pendingTasks = computed(() => props.tasks().filter((t) => t.kind === "needs"))

  return (
    <View
      style={{
        marginTop: 10,
        paddingHorizontal: 4,
        // 单列三行（只保留有真实数据源的待办 / 邮件 / 日程）。
        flexDirection: "column",
        gap: 8,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, flexDirection: "column", gap: 8 }}>
        <SummaryRow
          icon={<AppTile app="reminders" size={size()} />}
          desktop={props.desktop}
          onOpenAll={props.onTasks}
          aside={<TasksAsideCard tasks={pendingTasks()} />}
          label={
            <If
              when={props.needs() > 0}
              else={
                <If when={props.done() + props.working() > 0} else={<>今天没有待办，一切妥当</>}>
                  <>
                    <Text style={strong("#1F8A47")}>{props.done()}</Text>
                    {" 件办完了，等你处理的都清了"}
                    <If when={props.working() > 0}>
                      <>
                        {"，另有 "}
                        <Text style={strong("#2F6BEA")}>{props.working()}</Text>
                        {" 件在进行"}
                      </>
                    </If>
                  </>
                </If>
              }
            >
              <>
                <Text style={strong("#D9640F")}>{props.needs()}</Text>
                {" 件等你确认"}
                <If when={props.working() > 0}>
                  <>
                    {"，还有 "}
                    <Text style={strong("#2F6BEA")}>{props.working()}</Text>
                    {" 件在进行"}
                  </>
                </If>
              </>
            </If>
          }
        />

        <SummaryRow
          icon={<AppTile app="mail" size={size()} />}
          desktop={props.desktop}
          onOpenAll={() => openExternal("message://")}
          aside={<MailAsideCard />}
          label={
            <If
              when={mailUnread() > 0}
              else={<>收件箱没有未读邮件</>}
            >
              <>
                {"收件箱 "}
                <Text style={strong("#2F6BEA")}>{mailUnread()}</Text>
                {" 封未读邮件"}
              </>
            </If>
          }
        />

        <SummaryRow
          icon={<AppTile app="calendar" size={size()} />}
          desktop={props.desktop}
          aside={<CalendarAsideCard />}
          label={
            <If
              when={calendarCount() > 0}
              else={<>今天没有日程，安排好的会显示在这里</>}
            >
              <>
                {"今天 "}
                <Text style={strong()}>{calendarCount()}</Text>
                {" 个日程，下一场 "}
                <Text style={strong()}>{nextTime()}</Text>
                {" "}
                {nextTitle()}
              </>
            </If>
          }
        />
      </View>
    </View>
  )
}