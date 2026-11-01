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

/** 今日日程（本地 mock；接日历连接器后由 `connector.*` 替换）。顶部摘要与
 *  日历卡共用这一份，避免两处漂移。 */
export const CALENDAR_EVENTS = [
  { time: "10:00 - 11:00", title: "产品设计周会", loc: "会议室 402", color: "#007AFF" },
  { time: "14:30 - 15:30", title: "跨部门沟通", loc: "线上腾讯会议", color: "#F7953B" },
  { time: "16:00 - 17:00", title: "架构评审", loc: "会议室 301", color: "#34C759" },
]

/** 收件箱示例（本地 mock，同上）。 */
export const MAILS = [
  { sender: "GitHub", title: "Release v0.3.0 is live", time: "08:30", unread: true },
  { sender: "Apple Developer", title: "开发者许可协议更新提醒", time: "07:15", unread: true },
  { sender: "AWS Billing", title: "本月云服务预估账单出具", time: "06:00", unread: false },
]

/** 今日消费示例（本地 mock；接入账单 / 银行后由连接器替换）。顶部摘要用。 */
export const SPEND_ITEMS = [
  { time: "12:30", title: "午餐 · 山葵家日料", amount: 42 },
  { time: "15:10", title: "咖啡 · Manner", amount: 26 },
  { time: "18:40", title: "打车回家", amount: 60 },
]

/** 今日运动示例（本地 mock，同上）。`min` / `kcal` 供顶部摘要汇总。 */
export const EXERCISE_ITEMS = [
  { name: "晨间跑步", detail: "5.2 公里", min: 32, kcal: 318 },
  { name: "力量训练", detail: "18 组", min: 45, kcal: 256 },
  { name: "通勤步行", detail: "6,820 步", min: 8, kcal: 96 },
]

/** 今日状态示例（本地 mock，同上）。`score` 为 0-10 的主观状态分。 */
export const MOOD_ITEMS = [
  { at: "早上", mood: "精神不错", score: 8 },
  { at: "午后", mood: "略困，小憩了一会儿", score: 6 },
  { at: "现在", mood: "平稳、专注", score: 8 },
]

export function CalendarTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
  /** 整卡点击：打开对应会话或系统应用。 */
  onPress?: () => void
  /** 当前生效的日历服务（Apple / Google / Outlook）。 */
  app: AppId
  title: string
}) {
  const events = () => {
    const live = liveCalendarEvents()
    if (live.length > 0) {
      return live.slice(0, 3).map((e) => {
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
    }
    return CALENDAR_EVENTS.map((e, i) => ({ ...e, id: `mock-${i}` }))
  }
  const countText = () => {
    const live = liveCalendarEvents()
    return live.length > 0 ? `${live.length} 个日程` : "3 个日程"
  }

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
  const reminderItems = () => {
    const live = liveReminders()
    if (live.length > 0) {
      return live.slice(0, 3).map((r) => {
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
    }
    return [
      { id: "mock-1", title: "发送周报与架构总结", done: true, tag: "工作", urgent: false },
      { id: "mock-2", title: "确认杭州西湖酒店预订", done: false, tag: "今天 18:00", urgent: true },
      { id: "mock-3", title: "审阅端到端性能压测报告", done: false, tag: "明天", urgent: false },
    ]
  }
  const countText = () => {
    const live = liveReminders()
    return live.length > 0 ? `${live.length} 项待办` : "2 项待办"
  }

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
      </View>
    </Tile>
  )
}

export function WeatherTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
  /** 整卡点击：打开对应会话或系统应用。 */
  onPress?: () => void
}) {
  const hours = [
    { t: "现在", icon: "cloud-sun" as const, v: "22°" },
    { t: "14 时", icon: "sun" as const, v: "23°" },
    { t: "15 时", icon: "sun" as const, v: "24°" },
    { t: "16 时", icon: "cloud-sun" as const, v: "23°" },
    { t: "17 时", icon: "cloud" as const, v: "20°" },
  ]
  return (
    <Tile
      title="天气"
      openLabel="打开时间线"
      onPress={props.onPress}
      icon={
        <View style={{ width: 22, height: 22, alignItems: "center", justifyContent: "center" }}>
          <Icons name="cloud-sun" size={19} color="#fff" />
        </View>
      }
      dark
      style={{ backgroundImage: "linear-gradient(165deg, #3D7FD9 0%, #5EA6EC 55%, #82C2F5 100%)" }}
      aside={
        <If when={props.on()} else={<ConnectHint onPress={() => props.onConnect("weather")} />}>
          <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(255,255,255,0.85)" }}>
            杭州
          </Text>
        </If>
      }
    >
      <View style={{ flex: 1, flexDirection: "column", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Text
              style={{
                fontSize: 38,
                fontWeight: "500",
                letterSpacing: -1.2,
                color: "#fff",
                fontVariant: ["tabular-nums"],
              }}
            >
              22°
            </Text>
            <View style={{ flexDirection: "column", gap: 2 }}>
              <Text style={{ fontSize: 14, fontWeight: "600", color: "rgba(255,255,255,0.95)" }}>
                多云
              </Text>
              <Text
                style={{
                  fontSize: 11.5,
                  color: "rgba(255,255,255,0.72)",
                  fontVariant: ["tabular-nums"],
                }}
              >
                最高 25° · 最低 16°
              </Text>
            </View>
          </View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              borderRadius: 999,
              backgroundColor: "rgba(255,255,255,0.18)",
              paddingHorizontal: 8,
              paddingVertical: 3,
            }}
          >
            <View style={{ width: 6, height: 6, borderRadius: 999, backgroundColor: "#9BF0B0" }} />
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#fff" }}>空气 优</Text>
          </View>
        </View>

        <View
          style={{
            borderRadius: 14,
            backgroundColor: "rgba(255,255,255,0.15)",
            paddingVertical: 8,
            flexDirection: "row",
            justifyContent: "space-around",
          }}
        >
          {hours.map((h) => (
            <View style={{ alignItems: "center", gap: 4 }}>
              <Text style={{ fontSize: 10.5, color: "rgba(255,255,255,0.75)" }}>{h.t}</Text>
              <Icons name={h.icon} size={13} color="rgba(255,255,255,0.95)" />
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "600",
                  color: "#fff",
                  fontVariant: ["tabular-nums"],
                }}
              >
                {h.v}
              </Text>
            </View>
          ))}
        </View>

        <View
          style={{
            borderRadius: 14,
            backgroundColor: "rgba(255,255,255,0.15)",
            paddingHorizontal: 12,
            paddingVertical: 8,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-around",
          }}
        >
          <Text style={{ fontSize: 11, color: "rgba(255,255,255,0.8)" }}>风 偏东 2 级</Text>
          <Text style={{ fontSize: 11, color: "rgba(255,255,255,0.8)" }}>湿度 58%</Text>
          <Text style={{ fontSize: 11, color: "rgba(255,255,255,0.8)" }}>体感 23°</Text>
        </View>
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
  const unreadCount = () => {
    const live = liveMailUnreadCount()
    return live !== null ? `${live} 封未读` : "2 封未读"
  }
  const mailList = () => {
    const real = liveMails()
    if (real.length > 0) {
      return real.slice(0, 3).map((m) => {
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
    }
    return MAILS.map((m, i) => ({ ...m, id: `mock-${i}` }))
  }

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
      </View>
    </Tile>
  )
}

export function HealthTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
  /** 整卡点击：打开对应会话或系统应用。 */
  onPress?: () => void
}) {
  return (
    <Tile
      title="健康"
      openLabel="打开健康助理"
      onPress={props.onPress}
      app="health"
      dark
      style={{ backgroundColor: "#141414" }}
      aside={
        <If when={props.on()} else={<ConnectHint onPress={() => props.onConnect("health")} />}>
          <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.45)" }}>已达标 78%</Text>
        </If>
      }
    >
      <View style={{ flex: 1, flexDirection: "column", justifyContent: "space-between" }}>
          <View>
            <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 5 }}>
                <Text
                  style={{
                    fontSize: 28,
                    fontWeight: "700",
                    color: "#fff",
                    letterSpacing: -0.6,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  7,842
                </Text>
                <Text style={{ fontSize: 13, color: "rgba(255,255,255,0.5)" }}>步 · 5.2 km</Text>
              </View>
              <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.4)" }}>目标 10,000</Text>
            </View>
            <View
              style={{
                marginTop: 6,
                height: 5,
                borderRadius: 999,
                backgroundColor: "rgba(255,255,255,0.12)",
                overflow: "hidden",
              }}
            >
              <View style={{ height: "100%", width: "78%", borderRadius: 999, backgroundColor: "#FF2D55" }} />
            </View>
          </View>

          <View
            style={{
              marginTop: 10,
              flexDirection: "row",
              justifyContent: "space-between",
              borderRadius: 14,
              backgroundColor: "rgba(255,255,255,0.06)",
              padding: 10,
            }}
          >
            <View style={{ alignItems: "center" }}>
              <Text style={{ fontSize: 11, color: "rgba(255,255,255,0.45)" }}>活动能量</Text>
              <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#FF9500", marginTop: 2 }}>520 kcal</Text>
            </View>
            <View style={{ width: 1, backgroundColor: "rgba(255,255,255,0.08)" }} />
            <View style={{ alignItems: "center" }}>
              <Text style={{ fontSize: 11, color: "rgba(255,255,255,0.45)" }}>昨晚睡眠</Text>
              <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#5856D6", marginTop: 2 }}>7h 45m</Text>
            </View>
            <View style={{ width: 1, backgroundColor: "rgba(255,255,255,0.08)" }} />
            <View style={{ alignItems: "center" }}>
              <Text style={{ fontSize: 11, color: "rgba(255,255,255,0.45)" }}>静息心率</Text>
              <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#34C759", marginTop: 2 }}>62 bpm</Text>
            </View>
          </View>
        </View>
    </Tile>
  )
}

export function MusicTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
  /** 整卡点击：打开对应会话或系统应用。 */
  onPress?: () => void
}) {
  return (
    <Tile
      title="音乐"
      tint="#FFF4F6"
      tintRing="rgba(250,35,59,0.12)"
      openLabel="打开音乐"
      onPress={props.onPress}
      app="music"
      aside={
        <If when={props.on()} else={<ConnectHint onPress={() => props.onConnect("music")} />}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <View style={{ width: 6, height: 6, borderRadius: 999, backgroundColor: "#FA233B" }} />
            <Text style={{ fontSize: 11.5, fontWeight: "500", color: "#FA233B" }}>正在播放</Text>
          </View>
        </If>
      }
    >
      <View style={{ flex: 1, flexDirection: "column", justifyContent: "space-between" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              backgroundImage: "linear-gradient(135deg, #FC5C7D, #FA233B)",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 4px 10px rgba(250,35,59,0.25)",
              flexShrink: 0,
            }}
          >
            <Icons name="sparkles" size={20} color="#fff" />
          </View>
          <View style={{ minWidth: 0, flex: 1 }}>
            <Text style={{ numberOfLines: 1, fontSize: 14.5, fontWeight: "600", color: "#141414", letterSpacing: -0.2 }}>
              晴天
            </Text>
            <Text style={{ numberOfLines: 1, fontSize: 12, color: "rgba(0,0,0,0.5)", marginTop: 2 }}>
              周杰伦 · 叶惠美
            </Text>
          </View>
        </View>

        <View style={{ marginTop: 10 }}>
          <View
            style={{
              height: 4,
              borderRadius: 999,
              backgroundColor: "rgba(0,0,0,0.06)",
              overflow: "hidden",
            }}
          >
            <View style={{ height: "100%", width: "52%", borderRadius: 999, backgroundColor: "#FA233B" }} />
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4 }}>
            <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.35)", fontVariant: ["tabular-nums"] }}>2:15</Text>
            <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.35)", fontVariant: ["tabular-nums"] }}>4:29</Text>
          </View>
        </View>

        {/* 播放控件：没有播放器 API，三个都交给系统音乐播放（`music://`）。 */}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 18, marginTop: 2 }}>
          <View
            role="button"
            accessibilityLabel="上一首（打开音乐）"
            onPress={() => void openUrl("music://")}
            style={{ width: 30, height: 30, alignItems: "center", justifyContent: "center" }}
          >
            <Icons name="chevron-left" size={18} color="rgba(0,0,0,0.5)" />
          </View>
          <View
            role="button"
            accessibilityLabel="播放（打开音乐）"
            onPress={() => void openUrl("music://")}
            style={{
              width: 34,
              height: 34,
              borderRadius: 999,
              backgroundColor: "#FA233B",
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "row",
              gap: 4,
              boxShadow: "0 4px 12px rgba(250,35,59,0.35)",
            }}
          >
            <View style={{ width: 3, height: 13, backgroundColor: "#fff", borderRadius: 1 }} />
            <View style={{ width: 3, height: 13, backgroundColor: "#fff", borderRadius: 1 }} />
          </View>
          <View
            role="button"
            accessibilityLabel="下一首（打开音乐）"
            onPress={() => void openUrl("music://")}
            style={{ width: 30, height: 30, alignItems: "center", justifyContent: "center" }}
          >
            <Icons name="chevron-right" size={18} color="rgba(0,0,0,0.5)" />
          </View>
        </View>
      </View>
    </Tile>
  )
}

export function NotesTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
  /** 整卡点击：打开对应会话或系统应用。 */
  onPress?: () => void
}) {
  return (
    <Tile
      title="便签"
      openLabel="打开便签"
      onPress={props.onPress}
      app="notes"
      aside={
        <If when={props.on()} else={<ConnectHint onPress={() => props.onConnect("notes")} />}>
          <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>刚刚编辑</Text>
        </If>
      }
    >
      <View
        style={{
          flex: 1,
          borderRadius: 16,
          backgroundColor: "#FEF9C3",
          padding: 13,
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <View>
          <Text style={{ fontSize: 13.5, fontWeight: "600", color: "#713F12" }}>
            💡 Pally 架构思考
          </Text>
          <Text
            style={{ numberOfLines: 3, fontSize: 12, lineHeight: 16.5, color: "rgba(113,63,18,0.85)", marginTop: 5 }}
          >
            CLI 作为唯一真理，UI 纯展示。状态与模型解耦，策略确定性先行。
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 }}>
          <View style={{ borderRadius: 6, backgroundColor: "rgba(113,63,18,0.1)", paddingHorizontal: 6, paddingVertical: 2 }}>
            <Text style={{ fontSize: 10.5, fontWeight: "500", color: "#713F12" }}>#架构</Text>
          </View>
          <View style={{ borderRadius: 6, backgroundColor: "rgba(113,63,18,0.1)", paddingHorizontal: 6, paddingVertical: 2 }}>
            <Text style={{ fontSize: 10.5, fontWeight: "500", color: "#713F12" }}>#设计哲学</Text>
          </View>
        </View>
      </View>
    </Tile>
  )
}

export function PhotosTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
  /** 整卡点击：打开对应会话或系统应用。 */
  onPress?: () => void
}) {
  return (
    <Tile
      title="回忆"
      openLabel="打开照片"
      onPress={props.onPress}
      app="photos"
      aside={
        <If when={props.on()} else={<ConnectHint onPress={() => props.onConnect("photos")} />}>
          <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>精选相册</Text>
        </If>
      }
    >
      <View
        style={{
          flex: 1,
          borderRadius: 16,
          overflow: "hidden",
          position: "relative",
          minHeight: 132,
          justifyContent: "flex-end",
          padding: 12,
          // 不依赖网络图（应用只有 clipboard 能力，没授 network，热链会被静默
          // 丢掉）：渐变底 + 三张纯样式相片拼贴，样式即内容。
          backgroundImage:
            "linear-gradient(150deg, #3A2E48 0%, #6D4A5C 52%, #C4876A 100%)",
        }}
      >
        <View
          style={{
            position: "absolute",
            left: 16,
            top: 16,
            width: 62,
            height: 62,
            borderRadius: 12,
            backgroundImage: "linear-gradient(160deg, #F3D2AE, #E39B6E)",
            transform: [{ rotate: "-7deg" }],
            boxShadow: "0 8px 16px rgba(0,0,0,.3), 0 0 0 3px rgba(255,255,255,.92)",
          }}
        />
        <View
          style={{
            position: "absolute",
            left: 68,
            top: 26,
            width: 58,
            height: 58,
            borderRadius: 12,
            backgroundImage: "linear-gradient(160deg, #9FC6D8, #5E8CA8)",
            transform: [{ rotate: "4deg" }],
            boxShadow: "0 8px 16px rgba(0,0,0,.3), 0 0 0 3px rgba(255,255,255,.92)",
          }}
        />
        <View
          style={{
            position: "absolute",
            left: 118,
            top: 14,
            width: 52,
            height: 52,
            borderRadius: 12,
            backgroundImage: "linear-gradient(160deg, #D8C7A0, #A8906B)",
            transform: [{ rotate: "9deg" }],
            boxShadow: "0 8px 16px rgba(0,0,0,.3), 0 0 0 3px rgba(255,255,255,.92)",
          }}
        />
        <View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
            backgroundImage:
              "linear-gradient(180deg, rgba(0,0,0,0) 40%, rgba(0,0,0,0.55) 100%)",
          }}
        />
        <Text style={{ fontSize: 13.5, fontWeight: "600", color: "#fff" }}>
          秋日西湖漫步
        </Text>
        <Text style={{ fontSize: 11, color: "rgba(255,255,255,0.85)", marginTop: 2 }}>
          去年今日 · 12 张照片
        </Text>
      </View>
    </Tile>
  )
}

/* -------------------------------------------------------------- widgets */

type Size = "s" | "m" | "l"
type WidgetId =
  | "board"
  | "calendar"
  | "reminders"
  | "weather"
  | "mail"
  | "health"
  | "music"
  | "notes"
  | "photos"

interface Slot {
  id: WidgetId
  size: Size
}

const WIDGETS: Record<WidgetId, { name: string; desc: string; icon: JSX.Element }> = {
  board: {
    name: "任务看板",
    desc: "等待处理、进行中与今日完成三列看板",
    icon: <Icons name="list-checks" size={18} />,
  },
  calendar: {
    name: "日历",
    desc: "今天的日程与会议安排",
    icon: <AppTile app="calendar" size={22} />,
  },
  reminders: {
    name: "提醒事项",
    desc: "今日待办清单与定时提醒",
    icon: <AppTile app="reminders" size={22} />,
  },
  weather: {
    name: "天气",
    desc: "气温、天气与空气质量",
    icon: <AppTile app="weather" size={22} />,
  },
  mail: {
    name: "邮件",
    desc: "整理好的重要收件箱",
    icon: <AppTile app="mail" size={22} />,
  },
  health: {
    name: "健康",
    desc: "步数、活动圆环与睡眠",
    icon: <AppTile app="health" size={22} />,
  },
  music: {
    name: "音乐",
    desc: "正在播放与播放控制",
    icon: <AppTile app="music" size={22} />,
  },
  notes: {
    name: "便签",
    desc: "灵感备忘与速记便签",
    icon: <AppTile app="notes" size={22} />,
  },
  photos: {
    name: "回忆",
    desc: "去年今日相册与精选回忆",
    icon: <AppTile app="photos" size={22} />,
  },
}

// 默认布局：顶部三列任务看板（等待处理 / 进行中 / 今日完成）固定高度 290pt，
// 腾出足够高度展示下方各模拟与连接组件（日历 / 提醒事项 / 天气 / 邮件 / 健康 / 音乐 / 便签 / 回忆）。
const DEFAULT_LAYOUT: Slot[] = [
  { id: "board", size: "l" },
  { id: "calendar", size: "s" },
  { id: "reminders", size: "s" },
  { id: "weather", size: "s" },
  { id: "mail", size: "s" },
  { id: "health", size: "s" },
  { id: "music", size: "s" },
  { id: "notes", size: "s" },
  { id: "photos", size: "s" },
]

const LAYOUT_KEY = "bots.home.widgets"
/** 存量布局解析：校验过的 Slot 数组；没存过或坏数据回默认布局。 */
function parseLayout(raw: string | null): Slot[] {
  try {
    const parsed = JSON.parse(raw ?? "null") as unknown
    if (!Array.isArray(parsed)) return DEFAULT_LAYOUT
    // 旧的拆分统计/任务卡片，迁移为新的看板默认布局
    const hasLegacy = parsed.some(
      (x) => x && typeof x === "object" && ["stats", "needs", "working", "done"].includes(x.id),
    )
    if (hasLegacy) return DEFAULT_LAYOUT
    if (parsed.length <= 5 && !parsed.some((x) => x && typeof x === "object" && (x.id === "reminders" || x.id === "weather"))) {
      return DEFAULT_LAYOUT
    }
    const seen = new Set<string>()
    const slots = parsed.filter(
      (x): x is Slot =>
        !!x &&
        typeof x === "object" &&
        (x as Slot).id in WIDGETS &&
        ["s", "m", "l"].includes((x as Slot).size) &&
        !seen.has((x as Slot).id) &&
        !!seen.add((x as Slot).id),
    )
    return slots.length ? slots : DEFAULT_LAYOUT
  } catch {
    return DEFAULT_LAYOUT
  }
}

/** 编辑态的单个组件框：浮层（移除 / 拖拽改宽 / 前后移）。
 *
 *  2026-10-27 修复：不再解构 props——slot / editing / index / count 全部
 *  收 **accessor**，在哪用读哪（C-28：解构即挂载时快照，尺寸与编辑态
 *  变化后画面全部冻结）。
 *
 *  2026-10-28：尺寸不再用 S/M/L 直接切换，改成拖右下角手柄：`PanResponder`
 *  累计 dx 过阈值就吸附到「半行（s）/ 满行（m）」，高度仍靠各卡自身
 *  `minHeight` 统一（C-48），拖拽只动列跨度（`gridColumn`）。 */
function FrameResizeHandle(props: {
  desktop: boolean
  width: () => number
  name: string
  onResize: (s: Size) => void
}) {
  const dragging = signal(false)
  let baseWidth = 0
  const pan = PanResponder.create({
    onStartShouldSetPanResponder: () => props.desktop,
    onMoveShouldSetPanResponder: () => props.desktop,
    onPanResponderGrant: () => {
      dragging.set(true)
      baseWidth = props.width()
    },
    onPanResponderMove: (_e, gs) => {
      if (baseWidth <= 0) return
      // 往右拖过 1/4 卡宽 → 满行（m）；往左拖过 1/4 → 半行（s）。
      if (gs.dx > baseWidth * 0.25) props.onResize("m")
      else if (gs.dx < -baseWidth * 0.25) props.onResize("s")
    },
    onPanResponderRelease: () => dragging.set(false),
    onPanResponderTerminate: () => dragging.set(false),
  })

  return (
    <View
      {...pan.panHandlers}
      role="button"
      accessibilityLabel={`拖动调整${props.name}的宽度`}
      style={{
        position: "absolute",
        right: 8,
        bottom: 8,
        zIndex: 21,
        width: 32,
        height: 32,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 999,
        cursor: "ew-resize",
        ...glass,
        transform: dragging() ? [{ scale: 1.08 }] : undefined,
      }}
    >
      <Icons name="scaling" size={15} strokeWidth={2.2} color="rgba(0,0,0,0.7)" />
    </View>
  )
}

function Frame(props: {
  slot: () => Slot
  editing: () => boolean
  index: () => number
  count: () => number
  desktop: boolean
  onRemove: () => void
  onResize: (s: Size) => void
  onMove: (delta: number) => void
  children: JSX.Element
}) {
  const slot = () => props.slot()
  const name = WIDGETS[slot().id].name
  /** 本卡实测宽（`onLayout`），拖拽吸附的阈值按它的 1/4 算。 */
  const width = signal(0)
  return (
    <View
      onLayout={({ bounds }) => width.set(bounds.size.width)}
      style={{
        position: "relative",
        minWidth: 0,
        // 网格是 2 列（桌面）：l / m 占满一行（span 2），s 占一格。
        // 不能写 span 3 —— taffy 对超出显式列数的 span 会撑出隐式第三列。
        gridColumn: props.desktop && slot().size !== "s" ? "span 2" : undefined,
      }}
    >
      {props.children}
      <If when={props.editing()}>
        {/* Blocks clicks into the widget while arranging */}
        <View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
            zIndex: 10,
            borderRadius: 24,
            boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.08)",
          }}
        />
        <View style={{ position: "absolute", left: -8, top: -8, zIndex: 20 }}>
          {/* 移除组件：画廊 Danger Soft 图标钮（原自绘玻璃小圆）。 */}
          <StyledButton
            label={`移除${name}`}
            icon="minus"
            iconOnly
            variant={6}
            size="sm"
            onPress={props.onRemove}
          />
        </View>
        <View
          style={{
            position: "absolute",
            bottom: 10,
            left: 0,
            right: 0,
            alignSelf: "center",
            zIndex: 20,
            flexDirection: "row",
            alignItems: "center",
            gap: 2,
            borderRadius: 999,
            padding: 4,
            ...glass,
          }}
        >
          {/* 排序箭头：画廊 Ghost 图标钮，到头就 `disabled`（访问器，不挂载时定死）。 */}
          <StyledButton
            label={`把${name}前移`}
            icon="chevron-left"
            iconOnly
            variant={4}
            size="sm"
            disabled={() => props.index() === 0}
            onPress={() => props.onMove(-1)}
          />
          <StyledButton
            label={`把${name}后移`}
            icon="chevron-right"
            iconOnly
            variant={4}
            size="sm"
            disabled={() => props.index() === props.count() - 1}
            onPress={() => props.onMove(1)}
          />
        </View>
        {/* 拖拽改宽手柄：桌面端才生效（移动端单列，尺寸无意义）。
            抓右下角左右拖，过阈值吸附到半行 / 满行；指示手势用 `cursor`。 */}
        <If when={props.desktop}>
          <FrameResizeHandle
            desktop={props.desktop}
            width={width}
            name={name}
            onResize={props.onResize}
          />
        </If>
      </If>
    </View>
  )
}
