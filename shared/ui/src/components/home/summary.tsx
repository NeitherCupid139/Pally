// home/summary.tsx —— 主页顶部今日摘要（三行要点：待办 / 邮件 / 日程 + 悬浮明细）。
// 2026-11-02 按人工指示收口示例数据：消费 / 运动 / 心情三行没有任何数据源，整行删除；
// 邮件 / 日程只显示真数据（`liveMails` / `liveCalendarEvents`），空了如实说，不再回落本地示例。

import { Text, View, computed, openUrl, type JSX, type TextStyle } from "nsh"
import { KitTooltip } from "../../../../components/src/kit/kit"
import { glass } from "../../theme"
import { AppTile } from "../Avatar"
import { Icons } from "../../../../components/src/Icons"
import { liveCalendarEvents, liveMails, liveMailUnreadCount } from "../../bridge"
import type { Task } from "../Tasks"

export const greet = (h: number) =>
  h < 5 ? "夜深了" : h < 12 ? "早上好" : h < 18 ? "下午好" : h >= 21 ? "夜深了" : "晚上好"

/** 待办悬浮卡片：复刻 RemindersTile 圆圈选择框与紧迫标签。 */
export function TasksTooltipCard(props: {
  tasks: Task[]
  needs: number
  working: number
  done: number
}) {
  const displayTasks = () => props.tasks.slice(0, 3)

  return (
    <View style={{ width: 280, gap: 5 }}>
        <If when={() => displayTasks().length === 0}>
          <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)", paddingVertical: 6 }}>
            今天没有待办。
          </Text>
        </If>
        {displayTasks().map((t) => {
          const isDone = t.kind === "done"
          const isNeeds = t.kind === "needs"
          return (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                backgroundColor: "rgba(255,255,255,0.92)",
                borderRadius: 12,
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.05)",
                paddingHorizontal: 11,
                paddingVertical: 9,
                boxShadow: "0 4 14 rgba(0,0,0,0.06)",
              }}
            >
              <View
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: 999,
                  borderWidth: isDone ? 0 : 1.5,
                  borderColor: isNeeds ? "#D9640F" : "rgba(0,0,0,0.2)",
                  backgroundColor: isDone ? "#007AFF" : isNeeds ? "#FFF0E6" : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {isDone && <Icons name="check" size={10} strokeWidth={3} color="#fff" />}
                {isNeeds && <View style={{ width: 4, height: 4, borderRadius: 999, backgroundColor: "#D9640F" }} />}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={{
                    numberOfLines: 1,
                    fontSize: 12.5,
                    fontWeight: "500",
                    color: isDone ? "rgba(0,0,0,0.35)" : "#141414",
                    textDecorationLine: isDone ? "line-through" : "none",
                  }}
                >
                  {t.title}
                </Text>
                <Text style={{ numberOfLines: 1, fontSize: 10.5, color: isNeeds ? "#D9640F" : "rgba(0,0,0,0.42)", marginTop: 1 }}>
                  {"detail" in t && typeof t.detail === "string" ? t.detail : "bot" in t && t.bot ? t.bot.name : "助理"}
                </Text>
              </View>
            </View>
          )
        })}
    </View>
  )
}

/** 邮件悬浮卡片：复刻 MailTile 未读蓝点、发件人与时间排版。 */
export function MailTooltipCard(props: { unread: number }) {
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
    <View style={{ width: 280, gap: 5 }}>
        <If when={() => mailList().length === 0}>
          <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)", paddingVertical: 6 }}>
            收件箱是空的。
          </Text>
        </If>
        {mailList().map((m) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              backgroundColor: "rgba(255,255,255,0.92)",
              borderRadius: 12,
              borderWidth: 1,
              borderColor: "rgba(0,0,0,0.05)",
              paddingHorizontal: 11,
              paddingVertical: 9,
              boxShadow: "0 4 14 rgba(0,0,0,0.06)",
            }}
          >
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 999,
                backgroundColor: m.unread ? "#007AFF" : "transparent",
                flexShrink: 0,
              }}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ numberOfLines: 1, fontSize: 11.5, fontWeight: "600", color: "rgba(0,0,0,0.7)" }}>
                  {m.sender}
                </Text>
                <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.35)", fontVariant: ["tabular-nums"] }}>
                  {m.time}
                </Text>
              </View>
              <Text
                style={{
                  numberOfLines: 1,
                  fontSize: 12,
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
  )
}

/** 日程悬浮卡片：复刻 CalendarTile 竖彩色指示条。 */
export function CalendarTooltipCard() {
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
    <View style={{ width: 280, gap: 5 }}>
      <If when={() => events().length === 0}>
        <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)", paddingVertical: 6 }}>
          今天没有日程。
        </Text>
      </If>
      {events().map((e) => (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            backgroundColor: "rgba(255,255,255,0.92)",
            borderRadius: 12,
            borderWidth: 1,
            borderColor: "rgba(0,0,0,0.05)",
            paddingHorizontal: 11,
            paddingVertical: 9,
            boxShadow: "0 4 14 rgba(0,0,0,0.06)",
          }}
        >
          <View style={{ width: 3.5, height: 26, borderRadius: 999, backgroundColor: e.color, flexShrink: 0 }} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ numberOfLines: 1, fontSize: 12.5, fontWeight: "500", color: "#141414" }}>
              {e.title}
            </Text>
            <Text style={{ numberOfLines: 1, fontSize: 11, color: "rgba(0,0,0,0.45)", marginTop: 1 }}>
              {e.time} · {e.loc}
            </Text>
          </View>
        </View>
      ))}
    </View>
  )
}

/** 顶部摘要的一行要点：图标 + 一句带数字的总结。指针停在这句上就弹出对应的专属卡片。
 *  气泡壳体（TOOLTIP_BUBBLE 的白底 + 内边距 + 阴影）整体置透明零内边距：悬浮时
 *  **只看见内容卡片本身**，不做双层包裹。 */
export function SummaryRow(props: {
  /** 行首图标（App 瓷片或指标徽章）。 */
  icon: JSX.Element
  /** 行内文案：整句是气泡的触发器，数字自己用 `strong` 加粗。 */
  label: JSX.Element
  /** 专属悬浮明细卡片。 */
  tooltip: JSX.Element
  /** 点这一行的落点；不给则整行只承载悬停明细，不是按钮。 */
  onOpenAll?: () => void
  /** 桌面档字号大一档（桌面两列，每列只有半屏宽）。 */
  desktop: boolean
}) {
  return (
    <View
      role={props.onOpenAll ? "button" : undefined}
      onPress={props.onOpenAll}
      style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
    >
      {props.icon}
      <KitTooltip
        placement="bottom"
        align="start"
        content={props.tooltip}
        style={{
          padding: 0,
          borderRadius: 24,
          backgroundColor: "transparent",
          boxShadow: "none",
          overflow: "hidden",
        }}
        triggerStyle={{ flex: 1, minWidth: 0, alignSelf: "center" }}
      >
        <Text
          style={{ numberOfLines: 2, fontSize: props.desktop ? 17 : 15.5,
            lineHeight: props.desktop ? 25 : 23,
            letterSpacing: -0.15,
            color: "rgba(0,0,0,0.42)",
          }}
        >
          {props.label}
        </Text>
      </KitTooltip>
    </View>
  )
}

/** 顶部六行要点：待办 / 邮件 / 日程 / 消费 / 运动 / 心情。
 *  桌面两列（左三条「外面的事」：待办 / 邮件 / 日程；右三条「自己的状态」：
 *  消费 / 运动 / 心情），移动一列六行（2026-10-28 人工指示「左边三条右边三条」）。
 *  每行的明细靠悬停这句话弹气泡（见 `SummaryRow`），不再占行尾。 */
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
    fontWeight: "600",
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
        // 单列三行（2026-11-02 起只保留有真实数据源的待办 / 邮件 / 日程）。
        flexDirection: "column",
        gap: 6,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, flexDirection: "column", gap: 6 }}>
        <SummaryRow
          icon={<AppTile app="reminders" size={size()} />}
          desktop={props.desktop}
          onOpenAll={props.onTasks}
          tooltip={
            <TasksTooltipCard
              tasks={pendingTasks()}
              needs={props.needs()}
              working={props.working()}
              done={props.done()}
            />
          }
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
          onOpenAll={() => void openUrl("message://")}
          tooltip={
            <MailTooltipCard unread={mailUnread()} />
          }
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
          tooltip={
            <CalendarTooltipCard />
          }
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
