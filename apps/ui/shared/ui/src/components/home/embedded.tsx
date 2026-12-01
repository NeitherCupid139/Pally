// home/embedded.tsx —— 嵌入「推荐」浮层中部的 2+4 便当盒小组件区。
//
// 严格沿用原推荐页邮票下方「第一行 2 张宽卡 + 第二行 4 张紧凑卡（窄屏自动 2×2）」的布局比例，
// 将原负一屏的任务看板、日历、提醒事项、邮件等真实小组件收敛为紧凑卡片形态，
// 不额外插标题行，视觉节奏与上方城市邮票及下方「推荐」分组自然衔接。

import { Text, View, computed } from "nsgo"
import { Icons } from "../../../../components/src/Icons"
import { MOTION_FEEDBACK } from "../../../../components/src/kit/motion"
import type { AppId } from "../../data"
import { liveCalendarEvents, liveMails, liveMailUnreadCount, liveReminders, openExternal } from "../../bridge"
import { AppTile } from "../Avatar"
import { Spinner } from "../Spinner"
import { CLI_BOT, type Task } from "../Tasks"

function MiniConnectPill(props: { onPress: () => void }) {
  return (
    <View
      role="button"
      accessibilityLabel="连接"
      onPress={props.onPress}
      style={{
        borderRadius: 999,
        backgroundColor: "#141414",
        paddingHorizontal: 9,
        paddingVertical: 3,
        cursor: "pointer",
        ...MOTION_FEEDBACK,
      }}
      hoverStyle={{ backgroundColor: "#2C2C2C" }}
      activeStyle={{ transform: [{ scale: 0.96 }] }}
    >
      <Text style={{ fontSize: 11, fontWeight: "600", color: "#FFFFFF" }}>连接</Text>
    </View>
  )
}

export function HomeWidgetsSection(props: {
  tasks: () => Task[]
  connections: () => Record<AppId, boolean>
  onConnect: (app: AppId) => void
  onOpenBot: (botId: string) => void
  /** 是否窄屏（第二行 4 张自动折为 2×2）；由外层推荐浮层实测宽度驱动。 */
  compact: () => boolean
}) {
  const buckets = computed(() => {
    const dayStart = new Date()
    dayStart.setHours(0, 0, 0, 0)
    const cutoff = dayStart.getTime()
    const needs: Task[] = []
    const working: Task[] = []
    const done: Task[] = []
    for (const t of props.tasks()) {
      if (t.kind === "needs") needs.push(t)
      else if (t.kind === "working") working.push(t)
      else if (t.updatedAt !== undefined && t.updatedAt >= cutoff) done.push(t)
    }
    done.reverse()
    return { needs, working, done }
  })

  const openTaskBot = (t?: Task) => {
    if (!t || t.bot.id === CLI_BOT.id) return
    props.onOpenBot(t.bot.id)
  }

  /** 任务看板宽卡里展示前 2 条最优先事项（待处理 > 进行中 > 今日完成）。 */
  const topBoardTasks = computed(() => {
    const { needs, working, done } = buckets()
    return [
      ...needs.map((t) => ({ t, kind: "needs" as const })),
      ...working.map((t) => ({ t, kind: "working" as const })),
      ...done.map((t) => ({ t, kind: "done" as const })),
    ].slice(0, 2)
  })

  /** 日历连接器状态与前 2 条日程。 */
  const calProvider = (): AppId => {
    const conn = props.connections()
    return conn.calendar
      ? "calendar"
      : conn.gcal
        ? "gcal"
        : conn["outlook-calendar"]
          ? "outlook-calendar"
          : "calendar"
  }
  const calConnected = () => {
    const conn = props.connections()
    return !!(conn.calendar || conn.gcal || conn["outlook-calendar"])
  }
  const calUrl = () => {
    const p = calProvider()
    return p === "gcal"
      ? "https://calendar.google.com"
      : p === "outlook-calendar"
        ? "https://outlook.live.com/calendar/"
        : "ical://"
  }
  const calEvents = () =>
    liveCalendarEvents()
      .slice(0, 2)
      .map((e) => {
        const fmt = (iso: string) => (iso.length >= 16 ? iso.slice(11, 16) : iso)
        return {
          id: e.id,
          title: e.title,
          time: `${fmt(e.start)} - ${fmt(e.end)}`,
          loc: e.location || e.calendar || "系统日历",
        }
      })

  const reminders = () => liveReminders()
  const firstReminder = () => reminders().find((r) => !r.completed) ?? reminders()[0]

  const mails = () => liveMails()
  const firstMail = () => mails().find((m) => m.unread) ?? mails()[0]
  const mailUnread = () => liveMailUnreadCount() ?? 0

  /** 第一行左宽卡：任务看板 */
  const boardWideCard = (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        height: 146,
        borderRadius: 20,
        backgroundColor: "#EEF4FD",
        borderWidth: 1,
        borderColor: "rgba(47,107,234,0.12)",
        padding: 14,
        justifyContent: "space-between",
        overflow: "hidden",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7, minWidth: 0 }}>
          <View
            style={{
              width: 24,
              height: 24,
              borderRadius: 8,
              backgroundColor: "#FFFFFF",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Icons name="list-checks" size={14} strokeWidth={2.2} color="#2F6BEA" />
          </View>
          <Text style={{ fontSize: 14, fontWeight: "600", color: "#141414", numberOfLines: 1 }}>
            任务看板
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 0 }}>
          <View style={{ borderRadius: 999, backgroundColor: "#FDF5EE", paddingHorizontal: 7, paddingVertical: 2 }}>
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#D9640F" }}>
              待办 {buckets().needs.length}
            </Text>
          </View>
          <View style={{ borderRadius: 999, backgroundColor: "#E4EEFC", paddingHorizontal: 7, paddingVertical: 2 }}>
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#2F6BEA" }}>
              进行 {buckets().working.length}
            </Text>
          </View>
        </View>
      </View>

      <View style={{ gap: 6 }}>
        <If
          when={topBoardTasks().length > 0}
          else={
            <View
              style={{
                borderRadius: 12,
                backgroundColor: "rgba(255,255,255,0.78)",
                paddingHorizontal: 11,
                paddingVertical: 14,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              <Icons name="check" size={13} strokeWidth={2.4} color="#22A355" />
              <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.48)" }}>
                一切妥当，暂无进行中或待处理任务
              </Text>
            </View>
          }
        >
          <Each of={topBoardTasks()} key={(x) => `${x.kind}-${x.t.bot.id}-${x.t.title}`}>
            {(entry) => {
              const item = entry()
              const opens = item.t.bot.id !== CLI_BOT.id
              return (
                <View
                  role={opens ? "button" : undefined}
                  onPress={opens ? () => openTaskBot(item.t) : undefined}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    borderRadius: 12,
                    backgroundColor: "rgba(255,255,255,0.9)",
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    cursor: opens ? "pointer" : undefined,
                    ...MOTION_FEEDBACK,
                  }}
                  hoverStyle={opens ? { backgroundColor: "#FFFFFF" } : undefined}
                >
                  {item.kind === "needs" ? (
                    <View style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: "#D9640F", flexShrink: 0 }} />
                  ) : item.kind === "working" ? (
                    <Spinner size={12} color="#2F6BEA" />
                  ) : (
                    <Icons name="check" size={12} strokeWidth={2.6} color="#22A355" />
                  )}
                  <Text
                    style={{
                      flex: 1,
                      minWidth: 0,
                      numberOfLines: 1,
                      fontSize: 12.5,
                      fontWeight: "500",
                      color: "#141414",
                    }}
                  >
                    {item.t.title}
                  </Text>
                  <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.4)", flexShrink: 0 }}>
                    {item.t.bot.name}
                  </Text>
                </View>
              )
            }}
          </Each>
        </If>
      </View>
    </View>
  )

  /** 第一行右宽卡：日历日程 */
  const calendarWideCard = (
    <View
      role="button"
      accessibilityLabel="打开日历"
      onPress={() => openExternal(calUrl())}
      style={{
        flex: 1,
        minWidth: 0,
        height: 146,
        borderRadius: 20,
        backgroundColor: "#FFF6F4",
        borderWidth: 1,
        borderColor: "rgba(255,59,48,0.12)",
        padding: 14,
        justifyContent: "space-between",
        overflow: "hidden",
        cursor: "pointer",
        ...MOTION_FEEDBACK,
      }}
      hoverStyle={{ backgroundColor: "#FFEFEC" }}
      activeStyle={{ transform: [{ scale: 0.992 }] }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7, minWidth: 0 }}>
          <AppTile app={calProvider()} size={24} />
          <Text style={{ fontSize: 14, fontWeight: "600", color: "#141414", numberOfLines: 1 }}>
            今日日程
          </Text>
        </View>
        <If
          when={calConnected()}
          else={<MiniConnectPill onPress={() => props.onConnect("calendar")} />}
        >
          <View style={{ borderRadius: 999, backgroundColor: "#FFECEA", paddingHorizontal: 8, paddingVertical: 2 }}>
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#C0392B" }}>
              {liveCalendarEvents().length} 个日程
            </Text>
          </View>
        </If>
      </View>

      <View style={{ gap: 6 }}>
        <If
          when={calEvents().length > 0}
          else={
            <View
              style={{
                borderRadius: 12,
                backgroundColor: "rgba(255,255,255,0.78)",
                paddingHorizontal: 11,
                paddingVertical: 14,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              <Icons name="calendar-days" size={13} color="rgba(0,0,0,0.35)" />
              <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>今天没有日程</Text>
            </View>
          }
        >
          <Each of={calEvents()} key={(e) => e.id}>
            {(item) => {
              const e = item()
              return (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    borderRadius: 12,
                    backgroundColor: "rgba(255,255,255,0.9)",
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                  }}
                >
                  <View style={{ width: 3.5, height: 18, borderRadius: 999, backgroundColor: "#007AFF", flexShrink: 0 }} />
                  <Text
                    style={{
                      flex: 1,
                      minWidth: 0,
                      numberOfLines: 1,
                      fontSize: 12.5,
                      fontWeight: "500",
                      color: "#141414",
                    }}
                  >
                    {e.title}
                  </Text>
                  <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.42)", flexShrink: 0 }}>
                    {e.time.split(" - ")[0]}
                  </Text>
                </View>
              )
            }}
          </Each>
        </If>
      </View>
    </View>
  )

  /** 第二行 4 张紧凑小组件卡（与原 4 卡同尺寸比例，窄屏自动折为 2×2） */
  const remindersQuadCard = (
    <View
      role="button"
      accessibilityLabel="打开提醒事项"
      onPress={() => openExternal("x-apple-reminderkit://")}
      style={{
        flex: 1,
        minWidth: 0,
        height: 118,
        borderRadius: 20,
        backgroundColor: "#F2F7FF",
        borderWidth: 1,
        borderColor: "rgba(0,122,255,0.12)",
        padding: 13,
        justifyContent: "space-between",
        overflow: "hidden",
        cursor: "pointer",
        ...MOTION_FEEDBACK,
      }}
      hoverStyle={{ backgroundColor: "#E8F1FF" }}
      activeStyle={{ transform: [{ scale: 0.98 }] }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <AppTile app="reminders" size={26} />
        <If
          when={props.connections().reminders}
          else={<MiniConnectPill onPress={() => props.onConnect("reminders")} />}
        >
          <View style={{ borderRadius: 999, backgroundColor: "#E4EEFC", paddingHorizontal: 7, paddingVertical: 2 }}>
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#007AFF" }}>{reminders().length}</Text>
          </View>
        </If>
      </View>
      <View style={{ gap: 2 }}>
        <Text style={{ fontSize: 13.5, fontWeight: "600", color: "#141414", numberOfLines: 1 }}>
          提醒事项
        </Text>
        <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.48)", numberOfLines: 1 }}>
          {firstReminder() ? firstReminder()!.title : "没有提醒事项"}
        </Text>
      </View>
    </View>
  )

  const mailQuadCard = (
    <View
      role="button"
      accessibilityLabel="打开邮件"
      onPress={() => openExternal("message://")}
      style={{
        flex: 1,
        minWidth: 0,
        height: 118,
        borderRadius: 20,
        backgroundColor: "#F3F5FF",
        borderWidth: 1,
        borderColor: "rgba(25,118,210,0.12)",
        padding: 13,
        justifyContent: "space-between",
        overflow: "hidden",
        cursor: "pointer",
        ...MOTION_FEEDBACK,
      }}
      hoverStyle={{ backgroundColor: "#E9EDFF" }}
      activeStyle={{ transform: [{ scale: 0.98 }] }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <AppTile app="mail" size={26} />
        <If
          when={props.connections().mail}
          else={<MiniConnectPill onPress={() => props.onConnect("mail")} />}
        >
          <View style={{ borderRadius: 999, backgroundColor: "#E4ECFF", paddingHorizontal: 7, paddingVertical: 2 }}>
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#1976D2" }}>{mailUnread()} 未读</Text>
          </View>
        </If>
      </View>
      <View style={{ gap: 2 }}>
        <Text style={{ fontSize: 13.5, fontWeight: "600", color: "#141414", numberOfLines: 1 }}>
          邮件
        </Text>
        <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.48)", numberOfLines: 1 }}>
          {firstMail() ? firstMail()!.subject : "收件箱是空的"}
        </Text>
      </View>
    </View>
  )

  const needsQuadCard = (
    <View
      role={buckets().needs[0] && buckets().needs[0]!.bot.id !== CLI_BOT.id ? "button" : undefined}
      accessibilityLabel="等待处理"
      onPress={() => openTaskBot(buckets().needs[0])}
      style={{
        flex: 1,
        minWidth: 0,
        height: 118,
        borderRadius: 20,
        backgroundColor: "#FDF5EE",
        borderWidth: 1,
        borderColor: "rgba(217,100,15,0.12)",
        padding: 13,
        justifyContent: "space-between",
        overflow: "hidden",
        cursor: buckets().needs[0] && buckets().needs[0]!.bot.id !== CLI_BOT.id ? "pointer" : undefined,
        ...MOTION_FEEDBACK,
      }}
      hoverStyle={buckets().needs[0] ? { backgroundColor: "#FAECDE" } : undefined}
      activeStyle={buckets().needs[0] ? { transform: [{ scale: 0.98 }] } : undefined}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <View
          style={{
            width: 26,
            height: 26,
            borderRadius: 8,
            backgroundColor: "#FFFFFF",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View style={{ width: 9, height: 9, borderRadius: 999, backgroundColor: "#D9640F" }} />
        </View>
        <Text style={{ fontSize: 18, fontWeight: "700", color: "#D9640F", letterSpacing: -0.4 }}>
          {buckets().needs.length}
        </Text>
      </View>
      <View style={{ gap: 2 }}>
        <Text style={{ fontSize: 13.5, fontWeight: "600", color: "#141414", numberOfLines: 1 }}>
          等待处理
        </Text>
        <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.48)", numberOfLines: 1 }}>
          {buckets().needs[0] ? buckets().needs[0]!.title : "一切妥当，无需处理"}
        </Text>
      </View>
    </View>
  )

  const doneQuadCard = (
    <View
      role={buckets().done[0] && buckets().done[0]!.bot.id !== CLI_BOT.id ? "button" : undefined}
      accessibilityLabel="今日完成"
      onPress={() => openTaskBot(buckets().done[0])}
      style={{
        flex: 1,
        minWidth: 0,
        height: 118,
        borderRadius: 20,
        backgroundColor: "#EDF6EE",
        borderWidth: 1,
        borderColor: "rgba(34,163,85,0.12)",
        padding: 13,
        justifyContent: "space-between",
        overflow: "hidden",
        cursor: buckets().done[0] && buckets().done[0]!.bot.id !== CLI_BOT.id ? "pointer" : undefined,
        ...MOTION_FEEDBACK,
      }}
      hoverStyle={buckets().done[0] ? { backgroundColor: "#E2F2E4" } : undefined}
      activeStyle={buckets().done[0] ? { transform: [{ scale: 0.98 }] } : undefined}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <View
          style={{
            width: 26,
            height: 26,
            borderRadius: 8,
            backgroundColor: "#FFFFFF",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icons name="check" size={14} strokeWidth={2.6} color="#22A355" />
        </View>
        <Text style={{ fontSize: 18, fontWeight: "700", color: "#22A355", letterSpacing: -0.4 }}>
          {buckets().done.length}
        </Text>
      </View>
      <View style={{ gap: 2 }}>
        <Text style={{ fontSize: 13.5, fontWeight: "600", color: "#141414", numberOfLines: 1 }}>
          今日完成
        </Text>
        <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.48)", numberOfLines: 1 }}>
          {buckets().done[0] ? buckets().done[0]!.title : "今日暂无完成事项"}
        </Text>
      </View>
    </View>
  )

  return (
    <View style={{ width: "100%", gap: 12 }}>
      {/* 第一行：两张宽幅小组件卡（任务看板 + 今日日程） */}
      <View style={{ flexDirection: props.compact() ? "column" : "row", gap: 12, width: "100%" }}>
        {boardWideCard}
        {calendarWideCard}
      </View>

      {/* 第二行：四张紧凑小组件卡（提醒事项 / 邮件 / 等待处理 / 今日完成；窄屏折为 2×2） */}
      <If
        when={!props.compact()}
        else={
          <View style={{ gap: 12, width: "100%" }}>
            <View style={{ flexDirection: "row", gap: 12, width: "100%" }}>
              {remindersQuadCard}
              {mailQuadCard}
            </View>
            <View style={{ flexDirection: "row", gap: 12, width: "100%" }}>
              {needsQuadCard}
              {doneQuadCard}
            </View>
          </View>
        }
      >
        <View style={{ flexDirection: "row", gap: 12, width: "100%" }}>
          {remindersQuadCard}
          {mailQuadCard}
          {needsQuadCard}
          {doneQuadCard}
        </View>
      </If>
    </View>
  )
}
