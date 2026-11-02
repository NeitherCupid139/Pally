// home/tiles.tsx —— 主页 8 张小部件卡（自 Home.tsx 拆出，纯搬移）。

import { PanResponder, Scroll, Text, View, openUrl, signal, type JSX } from "nsh"
import type { AppId } from "../../data"
import { glass } from "../../theme"
import Avatar, { AppTile } from "../Avatar"
import { Icons, type IconsName } from "../../../../components/src/Icons"
import { liveCalendarEvents, liveMails, liveMailUnreadCount, liveReminders } from "../../bridge"
import { StyledButton } from "../../../../components/src/kit/kit"
import { TILE_HEIGHT, Tile, Count, MetricIcon, TaskRow, ConnectHint } from "./common"

/* ---------------------------------------------------------------- tiles */

export function CalendarTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
  /** 整卡点击：打开对应会话或系统应用。 */
  onPress?: () => void
  /** 当前生效的日历服务（Apple / Google / Outlook）。 */
  app: AppId
  title: string
}) {
  const events = () =>
    liveCalendarEvents()
      .slice(0, 3)
      .map((e) => {
        const formatTime = (iso: string) => (iso.length >= 16 ? iso.slice(11, 16) : iso)
        const timeStr = `${formatTime(e.start)} - ${formatTime(e.end)}`
        return {
          id: e.id,
          title: e.title,
          time: timeStr,
          loc: e.location || e.calendar || "系统日历",
          color: "#007AFF",
        }
      })
  const countText = () => `${liveCalendarEvents().length} 个日程`

  return (
    <Tile
      title={props.title}
      tint="#FFF6F4"
      tintRing="rgba(255,59,48,0.12)"
      openLabel="打开日历"
      onPress={props.onPress}
      app={props.app}
      aside={
        <If when={props.on()} else={<ConnectHint onPress={() => props.onConnect("calendar")} />}>
          <View
            style={{
              borderRadius: 999,
              backgroundColor: "#FFECEA",
              paddingHorizontal: 8,
              paddingVertical: 2,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#C0392B" }}>
              {countText()}
            </Text>
          </View>
        </If>
      }
    >
      <View style={{ flex: 1, flexDirection: "column", justifyContent: "space-between", gap: 8 }}>
        <If when={() => events().length > 0}>
          <Each of={events()} key={(e) => e.id}>
            {(item) => {
              const e = item()
              return (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    backgroundColor: "rgba(255,255,255,0.9)",
                    borderRadius: 14,
                    paddingHorizontal: 12,
                    paddingVertical: 9,
                  }}
                >
                  <View style={{ width: 4, height: 28, borderRadius: 999, backgroundColor: e.color }} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ numberOfLines: 1, fontSize: 13.5, fontWeight: "500", color: "#141414" }}>
                      {e.title}
                    </Text>
                    <Text style={{ numberOfLines: 1, fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>
                      {e.time} · {e.loc}
                    </Text>
                  </View>
                </View>
              )
            }}
          </Each>
        </If>
        <If when={() => events().length === 0}>
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 4 }}>
            <Icons name="calendar-days" size={16} color="rgba(0,0,0,0.3)" />
            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)" }}>今天没有日程</Text>
          </View>
        </If>
      </View>
    </Tile>
  )
}

export function RemindersTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
  /** 整卡点击：打开对应会话或系统应用。 */
  onPress?: () => void
}) {
  const reminderItems = () =>
    liveReminders()
      .slice(0, 3)
      .map((r) => {
        let tag = r.list
        if (r.due && r.due.length >= 16) {
          tag = `今天 ${r.due.slice(11, 16)}`
        }
        return {
          id: r.id,
          title: r.title,
          done: r.completed,
          tag,
          urgent: r.priority > 0,
        }
      })
  const countText = () => `${liveReminders().length} 项待办`

  return (
    <Tile
      title="提醒事项"
      tint="#F2F7FF"
      tintRing="rgba(0,122,255,0.12)"
      openLabel="打开提醒事项"
      onPress={props.onPress}
      app="reminders"
      aside={
        <If when={props.on()} else={<ConnectHint onPress={() => props.onConnect("reminders")} />}>
          <View
            style={{
              borderRadius: 999,
              backgroundColor: "#EBF3FF",
              paddingHorizontal: 8,
              paddingVertical: 2,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#007AFF" }}>{countText()}</Text>
          </View>
        </If>
      }
    >
      <View style={{ flex: 1, flexDirection: "column", justifyContent: "space-between", gap: 8 }}>
        <If when={() => reminderItems().length === 0}>
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 4 }}>
            <Icons name="list-checks" size={16} color="rgba(0,0,0,0.3)" />
            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)" }}>没有提醒事项</Text>
          </View>
        </If>
        <If when={() => reminderItems().length > 0}>
        <Each of={reminderItems()} key={(it) => it.id}>
          {(item) => {
            const it = item()
            return (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  backgroundColor: "rgba(255,255,255,0.9)",
                  borderRadius: 14,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                }}
              >
                <View
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 999,
                    borderWidth: it.done ? 0 : 1.5,
                    borderColor: "rgba(0,0,0,0.18)",
                    backgroundColor: it.done ? "#007AFF" : "rgba(255,255,255,0.9)",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  {it.done && <Icons name="check" size={11} strokeWidth={3} color="#fff" />}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    style={{
                      numberOfLines: 1,
                      fontSize: 13,
                      fontWeight: "500",
                      color: it.done ? "rgba(0,0,0,0.35)" : "#141414",
                      textDecorationLine: it.done ? "line-through" : "none",
                    }}
                  >
                    {it.title}
                  </Text>
                  <Text
                    style={{
                      numberOfLines: 1,
                      fontSize: 11,
                      color: it.urgent ? "#D9640F" : "rgba(0,0,0,0.45)",
                      fontWeight: it.urgent ? "500" : "400",
                    }}
                  >
                    {it.tag}
                  </Text>
                </View>
              </View>
            )
          }}
        </Each>
        </If>
      </View>
    </Tile>
  )
}

export function MailTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
  /** 整卡点击：打开对应会话或系统应用。 */
  onPress?: () => void
}) {
  const unreadCount = () => `${liveMailUnreadCount() ?? 0} 封未读`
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
    <Tile
      title="邮件"
      tint="#F3F5FF"
      tintRing="rgba(25,118,210,0.12)"
      openLabel="打开邮件应用"
      onPress={props.onPress}
      app="mail"
      aside={
        <If when={props.on()} else={<ConnectHint onPress={() => props.onConnect("mail")} />}>
          <View
            style={{
              borderRadius: 999,
              backgroundColor: "#EBF3FF",
              paddingHorizontal: 8,
              paddingVertical: 2,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#007AFF" }}>{unreadCount()}</Text>
          </View>
        </If>
      }
    >
      <View style={{ flex: 1, flexDirection: "column", justifyContent: "space-between", gap: 8 }}>
        <If when={() => mailList().length === 0}>
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 4 }}>
            <Icons name="inbox" size={16} color="rgba(0,0,0,0.3)" />
            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)" }}>收件箱是空的</Text>
          </View>
        </If>
        <If when={() => mailList().length > 0}>
        <Each of={mailList()} key={(m) => m.id}>
          {(item) => {
            const m = item()
            return (
              <View
                onPress={() => void openUrl("message://")}
                role="button"
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  backgroundColor: "rgba(255,255,255,0.9)",
                  borderRadius: 14,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                }}
              >
                <View
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 999,
                    backgroundColor: m.unread ? "#007AFF" : "transparent",
                    flexShrink: 0,
                  }}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Text style={{ numberOfLines: 1, fontSize: 12, fontWeight: "600", color: "rgba(0,0,0,0.6)" }}>
                      {m.sender}
                    </Text>
                    <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.35)" }}>{m.time}</Text>
                  </View>
                  <Text
                    style={{ numberOfLines: 1, fontSize: 13,
                      fontWeight: m.unread ? "600" : "400",
                      color: "#141414",
                      marginTop: 2,
                    }}
                  >
                    {m.title}
                  </Text>
                </View>
              </View>
            )
          }}
        </Each>
        </If>
      </View>
    </Tile>
  )
}
