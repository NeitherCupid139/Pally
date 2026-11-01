// Home —— 主页：9 个 widget + 编辑模式（增删 / 调序 / 调尺寸）。
//
// 平台差异（编号见 COMPAT.md）：
// - 网格断点 768pt 两列 / 1280pt 三列 + dense；容器查询只能用窗口宽度近似（C-14）。
// - 排序只有箭头（无 HTML5 拖拽排序 API）；**改尺寸用 `PanResponder` 拖右下角手柄**
//   （半行 ↔ 满行，桌面端）；编辑态静态叠加（无 `anim-jiggle`，C-14）。
// - 布局持久化在 `src/store.ts`（内存，C-15）。
// - 入场与脉冲动画用内置近似或省略（C-1）。
// - 安全区用固定 padding，真实安全区归宿主壳。

import {
  PanResponder,
  Scroll,
  Text,
  View,
  computed,
  effect,
  openUrl,
  signal,
  windowSize,
  type JSX,
  type TextStyle,
} from "nsh"
import { KitTooltip, StyledButton } from "../../../components/src/kit/kit"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { CloseButton } from "../../../components/src/kit/kit-buttons"
import { Modal } from "../../../components/src/kit/kit-overlays"
import type { AppId } from "../data"
import { useIsDesktop } from "../lib"
import { getItem, setItem } from "../store"
import { glass } from "../theme"
import Avatar, { AppTile } from "./Avatar"
import { Icons, type IconsName } from "../../../components/src/Icons"
import { Spinner } from "./Spinner"
import { CLI_BOT, type Task } from "./Tasks"
import { liveMails, liveMailUnreadCount } from "../bridge"

/* -------------------------------------------------------------- helpers */

/** 首页小部件统一高度（人工指示 2026-10-28：日历 / 提醒事项 / 天气 / 邮件 / 健康 /
 *  音乐 / 便签 / 回忆 必须等高）。网格是 auto 行高，行高由「本行最高的卡」撑出，
 *  所以各卡原本随内容参差不齐——统一高度只能由卡片自己给（`gridAutoRows` 会把
 *  看板行也钉死，而看板移动端是纵排 auto 高度，故不用）。
 *  用 `minHeight` 而非固定 `height`：某卡内容万一超出时宁可把该行撑高（肉眼可见），
 *  也不裁掉内容。天气卡内容最多，已同步收紧以落进这个高度（见 `WeatherTile`）。*/
const TILE_HEIGHT = 260

function Tile(props: {
  title: string
  app?: AppId
  icon?: JSX.Element
  aside?: JSX.Element
  dark?: boolean
  /** 整卡点击（打开会话 / 系统应用）。 */
  onPress?: () => void
  /** 供无障碍读屏说明点开的落点。 */
  openLabel?: string
  /** 卡片底色（各应用的主题浅色）；不传用中性浅灰。 */
  tint?: string
  /** 卡片描边色（跟着主题色走，深色卡不传）。 */
  tintRing?: string
  children: JSX.Element | JSX.Element[]
  style?: import("nsh").ViewStyle
}) {
  return (
    <View
      onPress={props.onPress}
      role={props.onPress ? "button" : undefined}
      accessibilityLabel={props.openLabel}
      style={{
        minWidth: 0,
        flexDirection: "column",
        borderRadius: 24,
        padding: 18,
        minHeight: TILE_HEIGHT,
        backgroundColor: props.tint ?? "#F4F4F1",
        flex: 1,
        ...props.style,
      }}
    >
      <View style={{ marginBottom: 12, height: 28, flexDirection: "row", alignItems: "center", gap: 8 }}>
        {props.app ? <AppTile app={props.app} size={22} /> : props.icon}
        <Text
          numberOfLines={1}
          style={{
            minWidth: 0,
            flex: 1,
            fontSize: 14,
            fontWeight: "600",
            letterSpacing: -0.2,
            color: props.dark ? "rgba(255,255,255,0.8)" : "rgba(0,0,0,0.7)",
          }}
        >
          {props.title}
        </Text>
        {props.aside}
      </View>
      {props.children}
    </View>
  )
}

const COUNT_TONES = {
  gray: { bg: "rgba(0,0,0,0.06)", fg: "rgba(0,0,0,0.5)" },
  amber: { bg: "#FBEBDD", fg: "#B4520F" },
  blue: { bg: "#DEEBFA", fg: "#2F6BEA" },
  green: { bg: "#DFF0E4", fg: "#1F8A47" },
} as const

function Count(props: { n: number; tone?: keyof typeof COUNT_TONES }) {
  const tone = COUNT_TONES[props.tone ?? "gray"]
  return (
    <View
      style={{
        height: 24,
        minWidth: 24,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 999,
        paddingHorizontal: 8,
        backgroundColor: tone.bg,
      }}
    >
      <Text
        style={{
          fontSize: 12.5,
          fontWeight: "600",
          color: tone.fg,
          fontVariant: ["tabular-nums"],
        }}
      >
        {props.n}
      </Text>
    </View>
  )
}

/** 指标行的行首徽章：与 `AppTile` 同尺寸的圆角方块 + 一个 lucide 图标。
 *  顶部摘要里「消费 / 运动 / 心情」不是系统 App，用统一的指标徽章区分。 */
function MetricIcon(props: { name: IconsName; bg: string; fg: string; size: number }) {
  return (
    <View
      style={{
        width: props.size,
        height: props.size,
        flexShrink: 0,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: props.size * 0.28,
        backgroundColor: props.bg,
      }}
    >
      <Icons name={props.name} size={props.size * 0.6} color={props.fg} strokeWidth={2.1} />
    </View>
  )
}

function TaskRow(props: { t: Task; onOpen: (id: string) => void }) {
  return (
    <View
      onPress={() => props.onOpen(props.t.bot.id)}
      role="button"
      style={{
        width: "100%",
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderRadius: 18,
        backgroundColor: "#fff",
        padding: 12,
      }}
    >
      <Avatar look={props.t.bot} members={props.t.bot.members} size={38} />
      <View style={{ minWidth: 0, flex: 1 }}>
        <Text numberOfLines={1} style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
          {props.t.bot.name}
        </Text>
        <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: "500", letterSpacing: -0.15 }}>
          {props.t.title}
        </Text>
        {props.t.kind === "working" ? (
          <View style={{ marginTop: 6, flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ height: 4, flex: 1, overflow: "hidden", borderRadius: 999, backgroundColor: "rgba(0,0,0,0.07)" }}>
              <View
                style={{
                  height: "100%",
                  borderRadius: 999,
                  backgroundColor: "#141414",
                  width: `${Math.max(6, (props.t.progress ?? 0.1) * 100)}%`,
                  transitionProperty: "all",
                  transitionDuration: "700ms",
                }}
              />
            </View>
            <Text numberOfLines={1} style={{ maxWidth: "55%", fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
              {props.t.detail}
            </Text>
          </View>
        ) : (
          <Text numberOfLines={1} style={{ marginTop: 2, fontSize: 13, color: "rgba(0,0,0,0.5)" }}>
            {props.t.detail}
          </Text>
        )}
      </View>
      {props.t.kind === "needs" ? (
        <View
          style={{
            flexShrink: 0,
            borderRadius: 999,
            backgroundColor: "#141414",
            paddingHorizontal: 14,
            paddingVertical: 8,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "500", color: "#fff" }}>去处理</Text>
        </View>
      ) : props.t.kind === "working" ? (
        <Spinner size={17} color="#2F6BEA" />
      ) : (
        <Icons name="chevron-right" size={16} color="rgba(0,0,0,0.25)" />
      )}
    </View>
  )
}

/** 未连接时标题行右侧的小连接钮：数据照常预览，一点即连。 */
function ConnectHint(props: { onPress: () => void }) {
  return (
    <View
      onPress={props.onPress}
      role="button"
      accessibilityLabel="连接应用"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        borderRadius: 999,
        backgroundColor: "#141414",
        paddingHorizontal: 9,
        paddingVertical: 4,
      }}
    >
      <Icons name="plus" size={10} strokeWidth={2.6} color="#fff" />
      <Text style={{ fontSize: 11, fontWeight: "600", color: "#fff" }}>连接</Text>
    </View>
  )
}

/* ---------------------------------------------------------------- tiles */

/** 今日日程（本地 mock；接日历连接器后由 `connector.*` 替换）。顶部摘要与
 *  日历卡共用这一份，避免两处漂移。 */
const CALENDAR_EVENTS = [
  { time: "10:00 - 11:00", title: "产品设计周会", loc: "会议室 402", color: "#007AFF" },
  { time: "14:30 - 15:30", title: "跨部门沟通", loc: "线上腾讯会议", color: "#F7953B" },
  { time: "16:00 - 17:00", title: "架构评审", loc: "会议室 301", color: "#34C759" },
]

/** 收件箱示例（本地 mock，同上）。 */
const MAILS = [
  { sender: "GitHub", title: "Release v0.3.0 is live", time: "08:30", unread: true },
  { sender: "Apple Developer", title: "开发者许可协议更新提醒", time: "07:15", unread: true },
  { sender: "AWS Billing", title: "本月云服务预估账单出具", time: "06:00", unread: false },
]

/** 今日消费示例（本地 mock；接入账单 / 银行后由连接器替换）。顶部摘要用。 */
const SPEND_ITEMS = [
  { time: "12:30", title: "午餐 · 山葵家日料", amount: 42 },
  { time: "15:10", title: "咖啡 · Manner", amount: 26 },
  { time: "18:40", title: "打车回家", amount: 60 },
]

/** 今日运动示例（本地 mock，同上）。`min` / `kcal` 供顶部摘要汇总。 */
const EXERCISE_ITEMS = [
  { name: "晨间跑步", detail: "5.2 公里", min: 32, kcal: 318 },
  { name: "力量训练", detail: "18 组", min: 45, kcal: 256 },
  { name: "通勤步行", detail: "6,820 步", min: 8, kcal: 96 },
]

/** 今日状态示例（本地 mock，同上）。`score` 为 0-10 的主观状态分。 */
const MOOD_ITEMS = [
  { at: "早上", mood: "精神不错", score: 8 },
  { at: "午后", mood: "略困，小憩了一会儿", score: 6 },
  { at: "现在", mood: "平稳、专注", score: 8 },
]

function CalendarTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
  /** 整卡点击：打开对应会话或系统应用。 */
  onPress?: () => void
  /** 当前生效的日历服务（Apple / Google / Outlook）。 */
  app: AppId
  title: string
}) {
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
              3 个日程
            </Text>
          </View>
        </If>
      }
    >
      <View style={{ flex: 1, flexDirection: "column", justifyContent: "space-between", gap: 8 }}>
        {CALENDAR_EVENTS.map((e) => (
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
              <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: "500", color: "#141414" }}>
                {e.title}
              </Text>
              <Text numberOfLines={1} style={{ fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>
                {e.time} · {e.loc}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </Tile>
  )
}

function RemindersTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
  /** 整卡点击：打开对应会话或系统应用。 */
  onPress?: () => void
}) {
  const items = [
    { title: "发送周报与架构总结", done: true, tag: "工作" },
    { title: "确认杭州西湖酒店预订", done: false, tag: "今天 18:00", urgent: true },
    { title: "审阅端到端性能压测报告", done: false, tag: "明天" },
  ]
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
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#007AFF" }}>2 项待办</Text>
          </View>
        </If>
      }
    >
      <View style={{ flex: 1, flexDirection: "column", justifyContent: "space-between", gap: 8 }}>
        {items.map((it) => (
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
                numberOfLines={1}
                style={{
                  fontSize: 13,
                  fontWeight: "500",
                  color: it.done ? "rgba(0,0,0,0.35)" : "#141414",
                  textDecorationLine: it.done ? "line-through" : "none",
                }}
              >
                {it.title}
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 11,
                  color: it.urgent ? "#D9640F" : "rgba(0,0,0,0.45)",
                  fontWeight: it.urgent ? "500" : "400",
                }}
              >
                {it.tag}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </Tile>
  )
}

function WeatherTile(props: {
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

function MailTile(props: {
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
                    <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: "600", color: "rgba(0,0,0,0.6)" }}>
                      {m.sender}
                    </Text>
                    <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.35)" }}>{m.time}</Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 13,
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

function HealthTile(props: {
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

function MusicTile(props: {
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
            <Text numberOfLines={1} style={{ fontSize: 14.5, fontWeight: "600", color: "#141414", letterSpacing: -0.2 }}>
              晴天
            </Text>
            <Text numberOfLines={1} style={{ fontSize: 12, color: "rgba(0,0,0,0.5)", marginTop: 2 }}>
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

function NotesTile(props: {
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
            numberOfLines={3}
            style={{ fontSize: 12, lineHeight: 16.5, color: "rgba(113,63,18,0.85)", marginTop: 5 }}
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

function PhotosTile(props: {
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
      onLayout={(b) => width.set(b.size.width)}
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

function KanbanCard(props: {
  t: Task
  kind: "needs" | "working" | "done"
  onOpen: (id: string) => void
}) {
  const t = props.t
  // 本机 pally 任务没有对应会话，不做成可点（避免点出空会话）。
  const opens = t.bot.id !== CLI_BOT.id
  return (
    <View
      onPress={opens ? () => props.onOpen(t.bot.id) : undefined}
      role={opens ? "button" : undefined}
      style={{
        width: "100%",
        borderRadius: 14,
        backgroundColor: "#fff",
        padding: 10,
        gap: 6,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Avatar look={t.bot} members={t.bot.members} size={20} />
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
          {t.bot.name}
        </Text>
        {props.kind === "needs" ? (
          <View
            style={{
              borderRadius: 999,
              backgroundColor: "#141414",
              paddingHorizontal: 9,
              paddingVertical: 3,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "500", color: "#fff" }}>去处理</Text>
          </View>
        ) : props.kind === "working" ? (
          <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.4)", fontVariant: ["tabular-nums"] }}>
            {Math.round((t.progress ?? 0.1) * 100)}%
          </Text>
        ) : (
          <View
            style={{
              width: 16,
              height: 16,
              borderRadius: 999,
              backgroundColor: "#E8F5E9",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icons name="check" size={10} strokeWidth={2.6} color="#22A355" />
          </View>
        )}
      </View>

      <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: "500", letterSpacing: -0.15, color: "#141414" }}>
        {t.title}
      </Text>

      {props.kind === "working" ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
          <View style={{ height: 3.5, flex: 1, overflow: "hidden", borderRadius: 999, backgroundColor: "rgba(0,0,0,0.07)" }}>
            <View
              style={{
                height: "100%",
                borderRadius: 999,
                backgroundColor: "#2F6BEA",
                width: `${Math.max(6, (t.progress ?? 0.1) * 100)}%`,
              }}
            />
          </View>
          <Text numberOfLines={1} style={{ maxWidth: "55%", fontSize: 11, color: "rgba(0,0,0,0.4)" }}>
            {t.detail}
          </Text>
        </View>
      ) : (
        <Text numberOfLines={1} style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
          {t.detail}
        </Text>
      )}
    </View>
  )
}

/** 三列各自的底色与计数色调：等待处理=琥珀、进行中=蓝、今日完成=绿。 */
const COLUMN_TONES: Record<"needs" | "working" | "done", { bg: string; count: keyof typeof COUNT_TONES }> = {
  needs: { bg: "#FDF5EE", count: "amber" },
  working: { bg: "#EEF4FD", count: "blue" },
  done: { bg: "#EDF6EE", count: "green" },
}

function BoardColumn(props: {
  title: string
  kind: "needs" | "working" | "done"
  icon: JSX.Element
  tasks: Task[]
  emptyText: string
  onOpen: (id: string) => void
  desktop: boolean
}) {
  const tint = COLUMN_TONES[props.kind]
  const cards = () => (
    <Each of={props.tasks} key={(t) => `${t.bot.id}-${t.title}`}>
      {(t) => {
        const item = typeof t === "function" ? (t as () => Task)() : t
        return <KanbanCard t={item} kind={props.kind} onOpen={props.onOpen} />
      }}
    </Each>
  )
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        height: props.desktop ? 290 : "auto",
        maxHeight: props.desktop ? 290 : undefined,
        borderRadius: 22,
        padding: 14,
        backgroundColor: tint.bg,
        flexDirection: "column",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 10,
          flexShrink: 0,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          {props.icon}
          <Text style={{ fontSize: 13.5, fontWeight: "600", color: "rgba(0,0,0,0.75)" }}>
            {props.title}
          </Text>
        </View>
        <Count n={props.tasks.length} tone={props.tasks.length ? tint.count : "gray"} />
      </View>

      {props.tasks.length ? (
        <If
          when={props.desktop}
          else={
            // 移动端同款处理：视口右扩 12、卡片内缩 12。
            <Scroll
              style={{ flex: 1, minHeight: 0, marginRight: -12 }}
              contentStyle={{ gap: 8, paddingRight: 12 }}
            >
              {cards()}
            </Scroll>
          }
        >
          {/* 渐隐滚动。
              **左右缩进必须一致**：列自身 `padding: 14`。若内容再单带 `paddingRight`
              （原先是 12，给原生滚动条留槽），卡片就是左边缩进 14、右边 26，跟上方
              标题行也对不齐（人工报「左右 padding 不一致」）。
              改成「视口向右多出 12pt（`marginRight: -12`），卡片在视口里回缩 12pt」：
              卡片左右都缩进 14，原生滚动条落进卡片与列右边之间那条 12pt 的缝里，
              既不压卡片，也不需要不对称的内边距。 */}
          <ScrollShadow
            edge={tint.bg}
            style={{ flex: 1, minHeight: 0, marginRight: -12 }}
            contentStyle={{ gap: 8, paddingRight: 12 }}
          >
            {cards()}
          </ScrollShadow>
        </If>
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 24, gap: 4 }}>
          <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.38)" }}>{props.emptyText}</Text>
        </View>
      )}
    </View>
  )
}

function BoardWidget(props: {
  needs: Task[]
  working: Task[]
  done: Task[]
  onOpen: (id: string) => void
  desktop: boolean
}) {
  return (
    <View
      style={{
        minWidth: 0,
        flex: 1,
        display: "grid",
        gridTemplateColumns: props.desktop ? "repeat(3, 1fr)" : "1fr",
        gap: props.desktop ? 12 : 8,
      }}
    >
      <BoardColumn
        title="等待处理"
        kind="needs"
        icon={<View style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: "#D9640F" }} />}
        tasks={props.needs}
        emptyText="一切妥当，无需处理"
        onOpen={props.onOpen}
        desktop={props.desktop}
      />
      <BoardColumn
        title="进行中"
        kind="working"
        icon={
          props.working.length ? (
            <Spinner size={13} color="#2F6BEA" />
          ) : (
            <View style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: "#2F6BEA" }} />
          )
        }
        tasks={props.working}
        emptyText="暂无进行中任务"
        onOpen={props.onOpen}
        desktop={props.desktop}
      />
      <BoardColumn
        title="今日完成"
        kind="done"
        icon={<Icons name="check" size={13} strokeWidth={2.6} color="#22A355" />}
        tasks={props.done}
        emptyText="今日暂无完成事项"
        onOpen={props.onOpen}
        desktop={props.desktop}
      />
    </View>
  )
}

/* ------------------------------------------------------------ greeting */

const greet = (h: number) =>
  h < 5 ? "夜深了" : h < 12 ? "早上好" : h < 18 ? "下午好" : h >= 21 ? "夜深了" : "晚上好"

/** 问候旁的「此刻」：一句穿衣建议 + 定位 / 天气 / 温度胶囊。
 *  数据与 `WeatherTile` 同源（本地 mock）。顺序是「建议在左、天气在右」，
 *  整块靠这一行的最右边（人工指示）。 */
function WeatherInline() {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
        <View
          style={{
            width: 3,
            height: 3,
            borderRadius: 999,
            backgroundColor: "rgba(0,0,0,0.25)",
          }}
        />
        <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.5)" }}>建议穿薄外套</Text>
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          borderRadius: 999,
          backgroundColor: "#EDF4FD",
          paddingHorizontal: 10,
          paddingVertical: 5,
        }}
      >
        <Icons name="cloud-sun" size={14} color="#3D7FD9" />
        <Text
          style={{
            fontSize: 13,
            fontWeight: "500",
            color: "#2A5FA8",
            fontVariant: ["tabular-nums"],
          }}
        >
          杭州 · 多云 22°
        </Text>
      </View>
    </View>
  )
}

/** 摘要行气泡里的明细（与原来点按浮层的同一份内容）。`Tooltip` 不接收指针
 *  （`nsh/base` 的既有语义：指针压上去就等于离开），所以气泡底部的去处只作一句
 *  提示文案，真正的动作挂在整行上（见 `SummaryRow`）。气泡是浮层、拿不到触发器
 *  的宽度，宽度给死 264——每行弹出来的大小因此一致。 */
function RowDetails(props: {
  details: { title: string; sub?: string }[]
  /** 气泡底部一句「点这行去哪儿」。 */
  hint: string
}) {
  return (
    <View style={{ width: 264 }}>
      <View style={{ gap: 2 }}>
        {props.details.map((d) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              borderRadius: 10,
              paddingHorizontal: 8,
              paddingVertical: 7,
            }}
          >
            <View
              style={{
                width: 5,
                height: 5,
                flexShrink: 0,
                borderRadius: 999,
                backgroundColor: "rgba(0,0,0,0.2)",
              }}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: "500", color: "#141414" }}>
                {d.title}
              </Text>
              {!!d.sub && (
                <Text numberOfLines={1} style={{ marginTop: 1, fontSize: 11.5, color: "rgba(0,0,0,0.42)" }}>
                  {d.sub}
                </Text>
              )}
            </View>
          </View>
        ))}
      </View>
      <View style={{ height: 1, marginVertical: 6, backgroundColor: "rgba(0,0,0,0.06)" }} />
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 8,
          paddingVertical: 2,
        }}
      >
        <Icons name="chevron-right" size={13} color="rgba(0,0,0,0.35)" />
        <Text numberOfLines={1} style={{ flex: 1, minWidth: 0, fontSize: 12, color: "rgba(0,0,0,0.5)" }}>
          {props.hint}
        </Text>
      </View>
    </View>
  )
}

/** 顶部摘要的一行要点：图标 + 一句带数字的总结。指针停在这句上（桌面端）就贴着
 *  它弹出明细气泡——画廊 `KitTooltip`（挂 `nsh/base` 的 `Tooltip`：指针停上即现、
 *  离开或按下即收，气泡不接收指针）。
 *
 *  2026-10-28 人工报「明细跑到最右边去了，应该在数字附近」：此前是行尾一块 122pt
 *  的堆叠小卡（悬停整行才铺开）+ 点按浮层（`KitPopover` 锚在行尾、`align: end`），
 *  气泡的锚点是行尾而不是数字。现在锚点就是被悬停的这句话，`align: start` 让它从
 *  句子左侧（数字在句子开头）展开。
 *
 *  触发器包壳用 `flex: 1` 撑满整行剩余宽度：`KitTooltip` 默认 `alignSelf: flex-start`
 *  会缩到文字宽，悬停区太小；铺满后指针落在句子任意处都算「悬停这一项」。（`alignSelf`
 *  仍写成 `center`：`stretch` 会让包壳长到整行 44pt，包壳里是纵排，文字会被顶到上边、
 *  不再与图标对齐。）
 *  点按落点也是整行（气泡不接收指针，动作只能挂在这里）。 */
function SummaryRow(props: {
  /** 行首图标（App 瓷片或指标徽章）。 */
  icon: JSX.Element
  /** 行内文案：整句是气泡的触发器，数字自己用 `strong` 加粗。 */
  label: JSX.Element
  /** 气泡里列出的这一行的明细。 */
  details: { title: string; sub?: string }[]
  /** 点这一行的落点。 */
  onOpenAll: () => void
  /** 无障碍读屏标签，也是气泡底部那句「点这行去哪儿」。 */
  openHint: string
  /** 桌面档字号大一档（桌面两列，每列只有半屏宽）。 */
  desktop: boolean
}) {
  return (
    <View
      role="button"
      accessibilityLabel={props.openHint}
      onPress={props.onOpenAll}
      style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
    >
      {props.icon}
      <KitTooltip
        placement="bottom"
        align="start"
        content={<RowDetails details={props.details} hint={props.openHint} />}
        triggerStyle={{ flex: 1, minWidth: 0, alignSelf: "center" }}
      >
        <Text
          numberOfLines={2}
          style={{
            fontSize: props.desktop ? 17 : 15.5,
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
function TodaySummary(props: {
  tasks: () => Task[]
  needs: () => number
  working: () => number
  done: () => number
  desktop: boolean
  /** 行点击的落点：待办 / 日程 / 消费 → 时间线，邮件 / 运动 / 心情 → 对应助理会话。 */
  onTimeline: () => void
  onOpen: (botId: string) => void
}) {
  const size = () => (props.desktop ? 21 : 19)
  const strong = (color?: string): TextStyle => ({
    color: color ?? "rgba(0,0,0,0.8)",
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  })
  const mailUnread = () => liveMailUnreadCount() ?? MAILS.filter((m) => m.unread).length
  const mailDetails = () => {
    const real = liveMails()
    if (real.length > 0) {
      return real.map((m) => {
        const cleanSender = m.sender.split("<")[0]?.trim().replace(/^"|"$/g, "") || m.sender
        const timeStr = m.date && m.date.length >= 16 ? m.date.slice(11, 16) : "最新"
        return {
          title: m.subject,
          sub: `${cleanSender} · ${timeStr}${m.unread ? " · 未读" : ""}`,
        }
      })
    }
    return MAILS.map((m) => ({
      title: m.title,
      sub: `${m.sender} · ${m.time}${m.unread ? " · 未读" : ""}`,
    }))
  }
  const nextTime = () => CALENDAR_EVENTS[0].time.split(" - ")[0]
  const nextTitle = () => CALENDAR_EVENTS[0].title

  /** 待办行：等你确认的那几件（带助理名；computed 避免重复遍历）。 */
  const pendingTasks = computed(() => props.tasks().filter((t) => t.kind === "needs"))

  /** 消费行：今天的三笔与合计。 */
  const spendTotal = () => SPEND_ITEMS.reduce((s, x) => s + x.amount, 0)

  /** 运动行：时长与消耗取自 `EXERCISE_ITEMS`，此处汇总。 */
  const moveMin = () => EXERCISE_ITEMS.reduce((s, x) => s + x.min, 0)
  const moveKcal = () => EXERCISE_ITEMS.reduce((s, x) => s + x.kcal, 0)

  /** 心情行：以最新一条为主。 */
  const moodNow = () => MOOD_ITEMS[MOOD_ITEMS.length - 1]

  return (
    <View
      style={{
        marginTop: 10,
        paddingHorizontal: 4,
        // 桌面：两列并排——左「待办 / 邮件 / 日程」，右「消费 / 运动 / 心情」。
        // 用两个显式 flex 列（不靠 grid-auto-flow: column——taffy 上分组不可靠）：
        // 谁在哪一列、各有几行由 DOM 结构定死；移动端两列纵排 → 仍是阅读顺序的 6 行。
        flexDirection: props.desktop ? "row" : "column",
        gap: props.desktop ? 28 : 6,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, flexDirection: "column", gap: 6 }}>
        <SummaryRow
          icon={<AppTile app="reminders" size={size()} />}
          desktop={props.desktop}
          onOpenAll={props.onTimeline}
          openHint="点这一行，去时间线看待办"
          details={pendingTasks().map((t) => ({ title: t.title, sub: `${t.bot.name} · ${t.detail}` }))}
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
          openHint="点这一行，打开系统邮件应用"
          details={mailDetails()}
          label={
            <>
              {"收件箱 "}
              <Text style={strong("#2F6BEA")}>{mailUnread()}</Text>
              {" 封未读邮件"}
            </>
          }
        />

        <SummaryRow
          icon={<AppTile app="calendar" size={size()} />}
          desktop={props.desktop}
          onOpenAll={props.onTimeline}
          openHint="点这一行，去时间线看日程"
          details={CALENDAR_EVENTS.map((e) => ({ title: e.title, sub: `${e.time} · ${e.loc}` }))}
          label={
            <>
              {"今天 "}
              <Text style={strong()}>{CALENDAR_EVENTS.length}</Text>
              {" 个日程，下一场 "}
              <Text style={strong()}>{nextTime()}</Text>
              {" "}
              {nextTitle()}
            </>
          }
        />
      </View>

      <View style={{ flex: 1, minWidth: 0, flexDirection: "column", gap: 6 }}>
        <SummaryRow
          icon={<MetricIcon name="circle-dollar-sign" bg="#FDEBE4" fg="#E2622C" size={size()} />}
          desktop={props.desktop}
          onOpenAll={props.onTimeline}
          openHint="点这一行，去时间线看今天的花销"
          details={SPEND_ITEMS.map((s) => ({ title: s.title, sub: `¥${s.amount} · ${s.time}` }))}
          label={
            <>
              {"今天花了 "}
              <Text style={strong()}>¥{spendTotal()}</Text>
              {"，共 "}
              <Text style={strong()}>{SPEND_ITEMS.length}</Text>
              {" 笔支出"}
            </>
          }
        />

        <SummaryRow
          icon={<MetricIcon name="dumbbell" bg="#DFF0E4" fg="#1F8A47" size={size()} />}
          desktop={props.desktop}
          onOpenAll={() => props.onOpen("b-health")}
          openHint="点这一行，打开健康顾问"
          details={EXERCISE_ITEMS.map((e) => ({ title: e.name, sub: `${e.detail} · ${e.kcal} 千卡` }))}
          label={
            <>
              {"运动 "}
              <Text style={strong()}>{moveMin()}</Text>
              {" 分钟，消耗 "}
              <Text style={strong()}>{moveKcal()}</Text>
              {" 千卡"}
            </>
          }
        />

        <SummaryRow
          icon={<MetricIcon name="heart" bg="#FCE9EF" fg="#D6336C" size={size()} />}
          desktop={props.desktop}
          onOpenAll={() => props.onOpen("b-health")}
          openHint="点这一行，打开健康顾问"
          details={MOOD_ITEMS.map((m) => ({ title: m.mood, sub: `${m.at} · 状态 ${m.score}/10` }))}
          label={
            <>
              {"此刻心情 "}
              <Text style={strong()}>{moodNow().mood}</Text>
              {"，状态 "}
              <Text style={strong()}>{moodNow().score}</Text>
              {"/10"}
            </>
          }
        />
      </View>
    </View>
  )
}

export default function Home(props: {
  /** 数据一律走访问器：值传进来就冻在挂载那一刻（COMPAT C-28）。
   *  `tasks` 由 App 的 computed 算好（deriveTasks 全仓只跑一次，C-47）。 */
  tasks: () => Task[]
  userName: () => string
  connections: () => Record<AppId, boolean>
  /** 显隐也走访问器；根节点包 `<If>`（不渲染时子树卸载，与原 `return null` 等价——
   *  组件自身的信号活着，子树里的局部状态（草稿 / 搜索词）会重置）。 */
  visible: () => boolean
  onConnect: (app: AppId) => void
  onOpen: (botId: string) => void
  onNew: () => void
  /** 打开右侧时间线面板（App 持有开关）。 */
  onTimeline: () => void
  /** 时间线是否开着——开着时右上角那枚入口钮自行隐藏（人工指示）。 */
  timelineOpen: () => boolean
}) {
  // 布局先以默认值渲染，存量（`nsh` 0.3 `Storage`，异步）读到即替换。
  const layout = signal<Slot[]>(DEFAULT_LAYOUT)
  getItem(LAYOUT_KEY)
    .then((raw) => {
      if (raw !== null) layout.set(parseLayout(raw))
    })
    .catch(() => {})
  const editing = signal(false)
  /** 「添加组件」弹窗开关（编辑态那枚「+」打开）。 */
  const pickerOpen = signal(false)
  const desktop = useIsDesktop()
  effect(() => {
    const snapshot = JSON.stringify(layout())
    void setItem(LAYOUT_KEY, snapshot).catch(() => {
      /* storage unavailable: layout lasts for this session */
    })
  })

  const now = new Date()
  // NSH：props 不能解构（解构即快照），派生值都写成 accessor（COMPAT C-28）。
  // 真实 CLI 任务与演示任务同表：本机任务排前面（它们是真的）。
  // computed：tasks（App 层已算好）不变就不重算；一次遍历分出三桶
  // （原来是 needs/working/done 各自 filter 全表 = 每读一遍扫三遍）。
  const tasks = () => props.tasks()
  const buckets = computed(() => {
    const needs: Task[] = []
    const working: Task[] = []
    const done: Task[] = []
    for (const t of tasks()) {
      if (t.kind === "needs") needs.push(t)
      else if (t.kind === "working") working.push(t)
      else done.push(t)
    }
    done.reverse()
    return { needs, working, done }
  })
  const needs = () => buckets().needs
  const working = () => buckets().working
  const done = () => buckets().done
  const date = now.toLocaleDateString("zh-CN", {
    weekday: "long",
    month: "long",
    day: "numeric",
  })

  const render = (id: WidgetId): JSX.Element => {
    switch (id) {
      case "board":
        return (
          <BoardWidget
            needs={needs()}
            working={working()}
            done={done()}
            onOpen={props.onOpen}
            desktop={desktop}
          />
        )
      case "calendar": {
        const conn = props.connections()
        const provider: AppId = conn.calendar
          ? "calendar"
          : conn.gcal
            ? "gcal"
            : conn["outlook-calendar"]
              ? "outlook-calendar"
              : "calendar"
        const title =
          provider === "gcal"
            ? "Google 日历"
            : provider === "outlook-calendar"
              ? "Outlook 日历"
              : "Apple 日历"
        const url =
          provider === "gcal"
            ? "https://calendar.google.com"
            : provider === "outlook-calendar"
              ? "https://outlook.live.com/calendar/"
              : "ical://"
        return (
          <CalendarTile
            app={provider}
            title={title}
            on={() => props.connections().calendar || props.connections().gcal || props.connections()["outlook-calendar"]}
            onConnect={props.onConnect}
            onPress={() => void openUrl(url)}
          />
        )
      }
      case "reminders":
        return (
          <RemindersTile
            on={() => props.connections().reminders}
            onConnect={props.onConnect}
            onPress={() => void openUrl("x-apple-reminderkit://")}
          />
        )
      case "weather":
        return (
          <WeatherTile
            on={() => props.connections().weather}
            onConnect={props.onConnect}
            onPress={props.onTimeline}
          />
        )
      case "mail":
        return (
          <MailTile
            on={() => props.connections().mail}
            onConnect={props.onConnect}
            onPress={() => void openUrl("message://")}
          />
        )
      case "health":
        return (
          <HealthTile
            on={() => props.connections().health}
            onConnect={props.onConnect}
            onPress={() => props.onOpen("b-health")}
          />
        )
      case "music":
        return (
          <MusicTile
            on={() => props.connections().music}
            onConnect={props.onConnect}
            onPress={() => void openUrl("music://")}
          />
        )
      case "notes":
        return (
          <NotesTile
            on={() => props.connections().notes}
            onConnect={props.onConnect}
            onPress={() => void openUrl("notes://")}
          />
        )
      case "photos":
        return (
          <PhotosTile
            on={() => props.connections().photos}
            onConnect={props.onConnect}
            onPress={() => void openUrl("photos-redirect://")}
          />
        )
    }
  }

  const move = (from: number, to: number) =>
    layout.update((l) => {
      if (to < 0 || to >= l.length || from === to) return l
      const next = [...l]
      next.splice(to, 0, ...next.splice(from, 1))
      return next
    })
  // accessor：布局变化（增删组件）后可加清单要实时跟随（C-28）。
  const hidden = () =>
    (Object.keys(WIDGETS) as WidgetId[]).filter((id) => !layout().some((s) => s.id === id))
  /** 从弹窗添加一个组件：追加到布局末尾，取默认尺寸（弹窗不关，可连着加）。 */
  const addWidget = (id: WidgetId) =>
    layout.update((l) => [
      ...l,
      { id, size: DEFAULT_LAYOUT.find((d) => d.id === id)?.size ?? "s" },
    ])

  return (
    <If when={props.visible()}>
    {/* 顶部常驻行（2026-10-28 人工指示：「打开时间线」应该在整屏右上角，跟对话页
        那个「查看电脑」的位置一样）。与 `Chat.tsx` 同构：整页是「[常驻条][滚动
        内容]」的纵列——56pt 的条不随内容滚动、按钮推在最右、贴住内容区右缘。
        原先这枚钮放在滚动内容里那层 1180 居中列的右上角：窗口一宽就离开屏幕
        右缘（只到居中列的边），内容一滚还跟着走。 */}
    <View style={{ minWidth: 0, flex: 1, flexDirection: "column", backgroundColor: "#fff" }}>
      <View
        style={{
          zIndex: 10,
          flexShrink: 0,
          backgroundColor: "rgba(255,255,255,0.85)",
        }}
      >
        <View
          style={{
            height: 56,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "flex-end",
            paddingHorizontal: 8,
          }}
        >
          {/* 工作面板开着时这枚入口钮收起（人工指示），关闭后才重新出现。Outline 效果（variant 3）。 */}
          <If when={!props.timelineOpen()}>
            <StyledButton
              label="打开右侧面板"
              icon="panel-right"
              iconOnly
              variant={3}
              size="lg"
              onPress={props.onTimeline}
            />
          </If>
        </View>
      </View>
    <ScrollShadow
      style={{ minWidth: 0, flex: 1, backgroundColor: "#fff" }}
      contentStyle={{}}
    >
      <View
        style={{
          alignSelf: "center",
          width: "100%",
          maxWidth: 1180,
          paddingHorizontal: desktop ? 28 : 16,
          paddingBottom: desktop ? 32 : 96,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            paddingTop: desktop ? 8 : 4,
          }}
        >
          <View style={{ flex: 1, minWidth: 0, paddingHorizontal: 4 }}>
            <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
              {date}
            </Text>
            {/* 问候语靠左；「此刻」贴这一行的最右（建议在左、天气在右，人工指示）。
                中间用 flex 撑开；窄屏放不下时整块换到下一行。 */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "flex-end",
                flexWrap: "wrap",
                gap: desktop ? 14 : 8,
              }}
            >
              <Text
                style={{
                  marginTop: 2,
                  fontSize: desktop ? 34 : 30,
                  fontWeight: "600",
                  lineHeight: desktop ? 41 : 37,
                  letterSpacing: -0.68,
                }}
              >
                {editing()
                  ? "自定义主页"
                  : `${greet(now.getHours())}！${props.userName()}`}
              </Text>
              {/* 撑开中间，把「此刻」顶到最右。 */}
              <View style={{ flex: 1, minWidth: 0 }} />
              <If when={!editing()}>
                <View style={{ marginBottom: desktop ? 8 : 6 }}>
                  <WeatherInline />
                </View>
              </If>
            </View>
          </View>
        </View>

        <If when={!editing()}>
          <TodaySummary
            tasks={tasks}
            needs={() => needs().length}
            working={() => working().length}
            done={() => done().length}
            desktop={desktop}
            onTimeline={props.onTimeline}
            onOpen={props.onOpen}
          />
        </If>

        {layout().length ? (
          <View
            style={{
              marginTop: 20,
              display: "grid",
              // 小部件一行两张（人工指示）：桌面 2 列，移动 1 列；容器 maxWidth 1180 不变。
              // `Frame` 的跨列随之只有 span 2 / span 1 两档（C-45）。
              gridTemplateColumns: desktop ? "repeat(2, 1fr)" : "1fr",
              gridAutoFlow: desktop ? "dense" : "row",
              gap: 12,
            }}
          >
            <Each of={layout()} key={(s) => s.id}>
              {(slot, i) => (
                <Frame
                  slot={slot}
                  editing={() => editing()}
                  index={i}
                  count={() => layout().length}
                  desktop={desktop}
                  onRemove={() =>
                    layout.update((l) => l.filter((x) => x.id !== slot().id))
                  }
                  onResize={(size) =>
                    layout.update((l) =>
                      l.map((x) => (x.id === slot().id ? { ...x, size } : x)),
                    )
                  }
                  onMove={(d) => move(i(), i() + d)}
                >
                  {render(slot().id)}
                </Frame>
              )}
            </Each>
          </View>
        ) : (
          <View
            style={{
              marginTop: 20,
              flexDirection: "column",
              alignItems: "center",
              gap: 12,
              borderRadius: 24,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: "rgba(0,0,0,0.15)",
              paddingHorizontal: 24,
              paddingVertical: 48,
            }}
          >
            <Text style={{ fontSize: 15, textAlign: "center", color: "rgba(0,0,0,0.5)" }}>
              主页还是空的，加几个组件开始吧。
            </Text>
            {!editing() && (
              <StyledButton
                label="添加组件"
                icon="plus"
                variant={0}
                size="lg"
                onPress={() => {
                  editing.set(true)
                  pickerOpen.set(true)
                }}
              />
            )}
          </View>
        )}

        {/* 添加组件 / 完成：人工指示「设置按钮应该在这个卡片的最底部」——
            2026-10-28 从页头右上角那块挪到内容最底下，单独一行居中。编辑态在
            「完成」旁加一枚带文案的「添加组件」钮（点开画廊 Modal 选择，可连着加），
            浏览态仍是那枚 glass「自定义主页」。 */}
        <View style={{ marginTop: 28, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8 }}>
          {editing() ? (
            <>
              <StyledButton
                label="添加组件"
                icon="plus"
                variant={1}
                size="lg"
                onPress={() => pickerOpen.set(true)}
              />
              <StyledButton label="完成" icon="check" size="lg" onPress={() => editing.set(false)} />
            </>
          ) : (
            <StyledButton
              label="自定义主页"
              icon="sliders-horizontal"
              iconOnly
              variant={1}
              size="lg"
              onPress={() => editing.set(true)}
            />
          )}
        </View>

        {/* 添加组件弹窗（画廊 Modal 挂在根 surface 顶层）：列出未上主页的组件，
            点一下就追加到布局末尾、弹窗不关，可以连着加多个；底部带「恢复默认」。 */}
        <Modal open={() => pickerOpen()} onClose={() => pickerOpen.set(false)} width={520} padding={0}>
          <View
            style={{
              borderRadius: 24,
              backgroundColor: "#fff",
              width: 520,
              maxWidth: windowSize().width - 32,
              overflow: "hidden",
              flexDirection: "column",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: 20,
                paddingTop: 20,
                paddingBottom: 14,
                borderBottomWidth: 1,
                borderBottomColor: "rgba(0,0,0,0.06)",
              }}
            >
              <View style={{ minWidth: 0, flex: 1, paddingRight: 12 }}>
                <Text style={{ fontSize: 18, fontWeight: "600", letterSpacing: -0.2 }}>添加组件</Text>
                <Text style={{ marginTop: 2, fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
                  点一下加到主页底部，可以连着加；还有 {hidden().length} 个没上主页
                </Text>
              </View>
              <CloseButton label="关闭" onPress={() => pickerOpen.set(false)} />
            </View>
            {/* 列表区给显式高度（`ScrollShadow` 无高度时 `flex: 1`，在自高弹窗里会塔）：
                每行约 72pt，封顶屏高的 0.6。 */}
            <ScrollShadow
              height={Math.min(
                Math.round(windowSize().height * 0.6),
                hidden().length ? hidden().length * 72 + 8 : 120,
              )}
              edge="#fff"
              contentStyle={{ padding: 14 }}
            >
              {hidden().length ? (
                <View style={{ flexDirection: "column", gap: 8 }}>
                  {hidden().map((id) => (
                    <View
                      onPress={() => addWidget(id)}
                      role="button"
                      accessibilityLabel={`添加${WIDGETS[id].name}`}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 12,
                        borderRadius: 16,
                        backgroundColor: "#F4F4F1",
                        padding: 12,
                      }}
                    >
                      <View
                        style={{
                          width: 40,
                          height: 40,
                          flexShrink: 0,
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: 12,
                          backgroundColor: "#fff",
                        }}
                      >
                        {WIDGETS[id].icon}
                      </View>
                      <View style={{ minWidth: 0, flex: 1 }}>
                        <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: "500", letterSpacing: -0.2 }}>
                          {WIDGETS[id].name}
                        </Text>
                        <Text numberOfLines={1} style={{ fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
                          {WIDGETS[id].desc}
                        </Text>
                      </View>
                      {/* 装饰性加号：整行就是热区，这里不再单独挂 onPress（免得加两次）。 */}
                      <View
                        style={{
                          width: 32,
                          height: 32,
                          flexShrink: 0,
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: 999,
                          ...glass,
                        }}
                      >
                        <Icons name="plus" size={16} strokeWidth={2.2} color="rgba(0,0,0,0.7)" />
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <View
                  style={{
                    borderRadius: 20,
                    backgroundColor: "#F4F4F1",
                    paddingHorizontal: 16,
                    paddingVertical: 20,
                  }}
                >
                  <Text style={{ fontSize: 14, textAlign: "center", color: "rgba(0,0,0,0.45)" }}>
                    所有组件都已在主页上。移除一个才能换别的。
                  </Text>
                </View>
              )}
            </ScrollShadow>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                paddingHorizontal: 20,
                paddingVertical: 12,
                borderTopWidth: 1,
                borderTopColor: "rgba(0,0,0,0.06)",
              }}
            >
              <Text style={{ flex: 1, fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>
                箭头调整顺序；拖组件右下角手柄改宽度（仅大屏）
              </Text>
              <StyledButton
                label="恢复默认"
                variant={4}
                size="sm"
                onPress={() => layout.set(DEFAULT_LAYOUT)}
              />
            </View>
          </View>
        </Modal>
      </View>
    </ScrollShadow>
    </View>
    </If>
  )
}

