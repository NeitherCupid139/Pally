// Home —— 主页：9 个 widget + 编辑模式（增删 / 调序 / 调尺寸）。
//
// 平台差异（编号见 COMPAT.md）：
// - 网格断点 768pt 两列 / 1280pt 三列 + dense；容器查询只能用窗口宽度近似（C-14）。
// - 排序只有箭头（无 HTML5 拖拽排序 API）；编辑态静态叠加（无 `anim-jiggle`，C-14）。
// - 布局持久化在 `src/store.ts`（内存，C-15）。
// - 入场与脉冲动画用内置近似或省略（C-1）。
// - 安全区用固定 padding，真实安全区归宿主壳。

import {
  Scroll,
  Text,
  View,
  createAnimatedValue,
  effect,
  openUrl,
  signal,
  type JSX,
  type TextStyle,
  type YNode,
} from "nsh"
import { Canvas } from "nsh"
import { platform, windowSize } from "nsh"
import { KitPopover, StyledButton } from "../../../../apps/gallery/src/kit"
import { ScrollShadow } from "../../../../apps/gallery/src/kit-controls"
import { ToggleButton } from "../../../../apps/gallery/src/kit-buttons"
import type { AppId, Bot } from "../data"
import { cn, useIsDesktop } from "../lib"
import { liveTasks } from "../bridge"
import { getItem, setItem } from "../store"
import { glass } from "../theme"
import Avatar, { AppTile } from "./Avatar"
import { Icons } from "../../../components/src/Icons"
import { Spinner } from "./Spinner"
import { deriveTasks, type Task } from "./Tasks"

/* -------------------------------------------------------------- helpers */

/** 本机 `pally` 任务的展示外观：它们没有对应的 bot 会话，用一个中性身份。 */
const CLI_BOT: Bot = {
  id: "__pally_cli__",
  name: "本机 pally",
  color: "#141414",
  shape: "round",
  face: "dots",
  status: "idle",
  time: "",
  messages: [],
}

/** CLI 任务状态 → 看板三列。终态失败类也放「今日完成」，detail 写清状态。 */
const CLI_KIND: Record<string, { kind: "needs" | "working" | "done"; detail: string }> = {
  queued: { kind: "working", detail: "排队中" },
  running: { kind: "working", detail: "运行中" },
  waiting_approval: { kind: "needs", detail: "等你确认" },
  succeeded: { kind: "done", detail: "已完成" },
  failed: { kind: "done", detail: "运行失败" },
  cancelled: { kind: "done", detail: "已取消" },
  timed_out: { kind: "done", detail: "已超时" },
  rejected: { kind: "done", detail: "被拒绝" },
  interrupted: { kind: "done", detail: "被中断" },
}

/** 本机任务 → 看板行（`liveTasks` 是宿主推来的真实快照）。 */
function cliTasks(tasks: { id: string; title: string; state: string; needs_human: boolean }[]): Task[] {
  return tasks.map((t) => {
    const meta = CLI_KIND[t.needs_human ? "waiting_approval" : t.state] ?? {
      kind: "working" as const,
      detail: t.state,
    }
    return {
      bot: CLI_BOT,
      kind: meta.kind,
      title: t.title || "(未命名任务)",
      detail: meta.detail,
    }
  })
}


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
        backgroundColor: props.tint ?? "#F4F4F1",
        boxShadow: props.tintRing ? `inset 0 0 0 1px ${props.tintRing}` : undefined,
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
        boxShadow: "0 0 0 1px rgba(0,0,0,.04)",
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

function CalendarTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
  /** 整卡点击：打开对应会话或系统应用。 */
  onPress?: () => void
}) {
  return (
    <Tile
      title="日历"
      tint="#FFF6F4"
      tintRing="rgba(255,59,48,0.12)"
      openLabel="打开日历"
      onPress={props.onPress}
      app="calendar"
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
              boxShadow: "0 0 0 1px rgba(0,0,0,.045), 0 1px 2px rgba(0,0,0,.03)",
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
              boxShadow: "0 0 0 1px rgba(0,0,0,.045), 0 1px 2px rgba(0,0,0,.03)",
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
      <View style={{ flex: 1, flexDirection: "column", justifyContent: "space-between", gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Text
              style={{
                fontSize: 46,
                fontWeight: "500",
                letterSpacing: -1.5,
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
            paddingVertical: 9,
            flexDirection: "row",
            justifyContent: "space-around",
          }}
        >
          {hours.map((h) => (
            <View style={{ alignItems: "center", gap: 5 }}>
              <Text style={{ fontSize: 10.5, color: "rgba(255,255,255,0.75)" }}>{h.t}</Text>
              <Icons name={h.icon} size={14} color="rgba(255,255,255,0.95)" />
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
            paddingVertical: 9,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-around",
          }}
        >
          <View style={{ alignItems: "center" }}>
            <Text style={{ fontSize: 10.5, color: "rgba(255,255,255,0.7)" }}>风</Text>
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#fff", marginTop: 1 }}>
              偏东 2 级
            </Text>
          </View>
          <View style={{ width: 1, height: 22, backgroundColor: "rgba(255,255,255,0.2)" }} />
          <View style={{ alignItems: "center" }}>
            <Text style={{ fontSize: 10.5, color: "rgba(255,255,255,0.7)" }}>湿度</Text>
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#fff", marginTop: 1 }}>58%</Text>
          </View>
          <View style={{ width: 1, height: 22, backgroundColor: "rgba(255,255,255,0.2)" }} />
          <View style={{ alignItems: "center" }}>
            <Text style={{ fontSize: 10.5, color: "rgba(255,255,255,0.7)" }}>体感</Text>
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#fff", marginTop: 1 }}>23°</Text>
          </View>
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
  return (
    <Tile
      title="邮件"
      tint="#F3F5FF"
      tintRing="rgba(25,118,210,0.12)"
      openLabel="打开邮件助理"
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
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#007AFF" }}>2 封未读</Text>
          </View>
        </If>
      }
    >
      <View style={{ flex: 1, flexDirection: "column", justifyContent: "space-between", gap: 8 }}>
        {MAILS.map((m) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              backgroundColor: "rgba(255,255,255,0.9)",
              borderRadius: 14,
              paddingHorizontal: 12,
              paddingVertical: 9,
              boxShadow: "0 0 0 1px rgba(0,0,0,.045), 0 1px 2px rgba(0,0,0,.03)",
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
        ))}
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
          boxShadow: "0 0 0 1px rgba(234,179,8,0.2)",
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
          boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.12)",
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
  | "stats"
  | "needs"
  | "working"
  | "done"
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
  stats: {
    name: "任务看板",
    desc: "等待处理、进行中与今日完成",
    icon: <Icons name="list-checks" size={18} />,
  },
  needs: {
    name: "等待处理",
    desc: "等你批准的审批与登录",
    icon: <Icons name="bell" size={18} />,
  },
  working: {
    name: "进行中",
    desc: "此刻在干活的助理",
    icon: <Icons name="list-checks" size={18} />,
  },
  done: {
    name: "今日完成",
    desc: "做完的活",
    icon: <Icons name="check" size={18} />,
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

/** Edit chrome around a widget: remove, resize, reorder（拖拽未实现，NSH 无拖拽 API，见 COMPAT C-14）. */
/** 编辑态的单个组件框：浮层（移除 / S-M-L / 前后移）。
 *  2026-10-27 修复：不再解构 props——slot / editing / index / count 全部
 *  收 **accessor**，在哪用读哪（C-28：解构即挂载时快照，尺寸与编辑态
 *  变化后画面全部冻结，这就是「比例调整没反应」的根源）；S/M-L 改用
 *  画廊 Kit ToggleButton（`<If>` 内部双实例，选中态可靠）。 */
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
  return (
    <View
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
          {props.desktop && (
            <View
              accessibilityLabel={`${name}的尺寸`}
              style={{ flexDirection: "row", alignItems: "center", gap: 2 }}
            >
              {(["s", "m", "l"] as const).map((sz, i) => (
                <ToggleButton
                  label={sz.toUpperCase()}
                  size="sm"
                  inGroup
                  first={i === 0}
                  last={i === 2}
                  selected={() => slot().size === sz}
                  onToggle={() => props.onResize(sz)}
                />
              ))}
            </View>
          )}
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
        boxShadow: "0 0 0 1px rgba(0,0,0,.04), 0 1px 2px rgba(0,0,0,.02)",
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
  const cards = () =>
    props.tasks.map((t) => <KanbanCard t={t} kind={props.kind} onOpen={props.onOpen} />)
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

function StatsWidget(props: {
  stats: { label: string; value: string | number; color?: string }[]
  desktop: boolean
}) {
  return (
    <View
      style={{
        minWidth: 0,
        flex: 1,
        display: "grid",
        gridTemplateColumns: props.desktop ? "repeat(3, 1fr)" : "repeat(2, 1fr)",
        gap: props.desktop ? 12 : 8,
      }}
    >
      {props.stats.map((s) => (
        <View style={{ borderRadius: 20, backgroundColor: "#F4F4F1", paddingHorizontal: 16, paddingVertical: 14 }}>
          <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
            {s.label}
          </Text>
          <Text
            style={{
              marginTop: 2,
              fontSize: 28,
              fontWeight: "600",
              lineHeight: 34,
              letterSpacing: -0.84,
              color: s.color ?? "#141414",
              fontVariant: ["tabular-nums"],
            }}
          >
            {s.value}
          </Text>
        </View>
      ))}
    </View>
  )
}

function TaskListWidget(props: {
  kind: "needs" | "working"
  tasks: Task[]
  onOpen: (id: string) => void
  wide: boolean
}) {
  const needs = props.kind === "needs"
  return (
    <Tile
      title={needs ? "等你处理" : "干活中"}
      icon={
        needs ? (
          <View
            style={{
              width: 10,
              height: 10,
              borderRadius: 999,
              backgroundColor: "#D9640F",
              animationName: "pulse",
              animationDuration: "1.6s",
              animationIterationCount: "infinite",
            }}
          />
        ) : (
          <Spinner size={16} color="#2F6BEA" />
        )
      }
      aside={
        <Count
          n={props.tasks.length}
          tone={props.tasks.length ? (needs ? "amber" : "blue") : "gray"}
        />
      }
      style={needs ? { backgroundColor: "#FBEFE4" } : undefined}
    >
      {props.tasks.length ? (
        <View
          style={{
            display: "grid",
            gridTemplateColumns: props.wide ? "repeat(2, 1fr)" : "1fr",
            gap: 6,
          }}
        >
          {props.tasks.map((t, i) => (
            <TaskRow t={t} onOpen={props.onOpen} />
          ))}
        </View>
      ) : needs ? (
        <View
          style={{
            flex: 1,
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            borderRadius: 18,
            backgroundColor: "rgba(255,255,255,0.7)",
            paddingHorizontal: 16,
            paddingVertical: 32,
          }}
        >
          <View
            style={{
              width: 36,
              height: 36,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 999,
              backgroundColor: "#22A355",
            }}
          >
            <Icons name="check" size={18} strokeWidth={2.6} color="#fff" />
          </View>
          <Text style={{ fontSize: 14, lineHeight: 17.5, textAlign: "center", color: "rgba(0,0,0,0.5)" }}>
            一切妥当。bot 需要你确认时会在这里找你。
          </Text>
        </View>
      ) : (
        <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.45)" }}>
          现在没有 bot 在干活。
        </Text>
      )}
    </Tile>
  )
}

function DoneWidget(props: {
  tasks: Task[]
  onOpen: (id: string) => void
  desktop: boolean
  wide: boolean
}) {
  const cols = props.wide ? 3 : props.desktop ? 2 : 1
  return (
    <Tile
      title="今日完成"
      icon={<Icons name="check" size={18} color="rgba(0,0,0,0.45)" />}
      aside={<Count n={props.tasks.length} tone={props.tasks.length ? "green" : "gray"} />}
    >
      {props.tasks.length ? (
        <View style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 6 }}>
          {props.tasks.map((t, i) => (
            <View>
              <View
                onPress={() => props.onOpen(t.bot.id)}
                role="button"
                style={{
                  width: "100%",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  borderRadius: 14,
                  backgroundColor: "#fff",
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  boxShadow: "0 0 0 1px rgba(0,0,0,.04)",
                }}
              >
                <View
                  style={{
                    width: 20,
                    height: 20,
                    flexShrink: 0,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 999,
                    backgroundColor: "#22A355",
                  }}
                >
                  <Icons name="check" size={11} strokeWidth={3} color="#fff" />
                </View>
                <View style={{ minWidth: 0, flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: "500", letterSpacing: -0.2 }}>
                    {t.title}
                  </Text>
                  <Text numberOfLines={1} style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
                    {t.bot.name} · {t.detail}
                  </Text>
                </View>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.45)" }}>
          做完的活会汇总在这里。
        </Text>
      )}
    </Tile>
  )
}

/* ------------------------------------------------------------ greeting */

const greet = (h: number) =>
  h < 5 ? "夜深了" : h < 12 ? "早上好" : h < 18 ? "下午好" : h >= 21 ? "夜深了" : "晚上好"

/** 问候下面的一句式概览：只报真实计数，行内着色，不做卡片、不写关怀长文。 */
/** 右侧堆叠预览：三张迷你卡纵向错开，悬停展开成一眼能读的列表。
 *
 *  展开/收起用动画值驱动 transform（`style` 里的派生值会冻结，C-28）；
 *  卡片内容本身是静态文案，跟着数据走。 */
function MiniStack(props: {
  items: { lead: string; text: string; tint: string; fg: string }[]
  onOpen: () => void
}) {
  const open = createAnimatedValue(0)
  const enter = () => void open.timing(1, { duration: 170, easing: "easeOut" })
  const leave = () => void open.timing(0, { duration: 170, easing: "easeOut" })
  const cards = props.items.slice(0, 3)
  return (
    <View
      onHoverIn={enter}
      onHoverOut={leave}
      onPress={props.onOpen}
      role="button"
      accessibilityLabel="查看这一项的明细"
      style={{ width: 122, height: 58, flexShrink: 0, position: "relative" }}
    >
      {cards.map((c, i) => (
        <View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: 122,
            height: 30,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 8,
            borderRadius: 9,
            backgroundColor: "#fff",
            boxShadow: "0 1px 3px rgba(0,0,0,.07), 0 0 0 1px rgba(0,0,0,.05)",
            zIndex: 10 - i,
            transform: [
              {
                translateY: open.interpolate({
                  inputRange: [0, 1],
                  outputRange: [9 + i * 5, i * 14],
                }),
              },
              {
                translateX: open.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-i * 4, 0],
                }),
              },
              {
                scale: open.interpolate({
                  inputRange: [0, 1],
                  outputRange: [1 - i * 0.045, 1],
                }),
              },
            ],
          }}
        >
          <View
            style={{
              width: 22,
              height: 22,
              flexShrink: 0,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 7,
              backgroundColor: c.tint,
            }}
          >
            <Text style={{ fontSize: 10.5, fontWeight: "700", color: c.fg }}>{c.lead}</Text>
          </View>
          <Text numberOfLines={1} style={{ flex: 1, minWidth: 0, fontSize: 11.5, color: "rgba(0,0,0,0.62)" }}>
            {c.text}
          </Text>
        </View>
      ))}
    </View>
  )
}

/** 顶部的一行要点：图标 + 文案 + 右侧堆叠；点开是这一项的明细浮层。 */
function SummaryRow(props: {
  app: AppId
  iconSize: number
  label: JSX.Element
  details: { title: string; sub?: string }[]
  stack: { lead: string; text: string; tint: string; fg: string }[]
  /** 浮层底部「全部查看」的落点。 */
  onOpenAll: () => void
  openAllLabel: string
}) {
  const anchor = signal<YNode | null>(null)
  const open = signal(false)
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 58,
      }}
    >
      <AppTile app={props.app} size={props.iconSize} />
      <View
        role="button"
        accessibilityLabel="查看明细"
        onPress={() => open.set(true)}
        style={{ flex: 1, minWidth: 0 }}
      >
        <Text numberOfLines={1} style={{ fontSize: props.iconSize > 20 ? 17 : 15.5, lineHeight: props.iconSize > 20 ? 25 : 23, letterSpacing: -0.15, color: "rgba(0,0,0,0.42)" }}>
          {props.label}
        </Text>
      </View>

      <View ref={(node) => anchor.set(node)}>
        <MiniStack items={props.stack} onOpen={() => open.set(true)} />
      </View>

      <KitPopover
        open={open}
        anchor={anchor}
        width={300}
        placement="bottom"
        align="end"
        onClose={() => open.set(false)}
      >
        <View style={{ padding: 6, gap: 2 }}>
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
          <View style={{ height: 1, marginVertical: 4, backgroundColor: "rgba(0,0,0,0.06)" }} />
          <View
            role="button"
            onPress={() => {
              open.set(false)
              props.onOpenAll()
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              borderRadius: 10,
              paddingHorizontal: 8,
              paddingVertical: 8,
            }}
          >
            <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>
              {props.openAllLabel}
            </Text>
            <Icons name="chevron-right" size={14} color="rgba(0,0,0,0.35)" />
          </View>
        </View>
      </KitPopover>
    </View>
  )
}

/** 顶部三行要点：待办 / 邮件 / 日程。
 *  左边一句总结，右边三张堆叠的小卡——鼠标移上去铺开就能看清是哪几件。 */
function TodaySummary(props: {
  tasks: () => Task[]
  needs: () => number
  working: () => number
  done: () => number
  desktop: boolean
  /** 行点击的落点：待办/日程 → 时间线，邮件 → 邮件助理会话。 */
  onTimeline: () => void
  onOpen: (botId: string) => void
}) {
  const size = () => (props.desktop ? 21 : 19)
  const strong = (color?: string): TextStyle => ({
    color: color ?? "rgba(0,0,0,0.8)",
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  })
  const unread = () => MAILS.filter((m) => m.unread).length
  const nextTime = () => CALENDAR_EVENTS[0].time.split(" - ")[0]
  const nextTitle = () => CALENDAR_EVENTS[0].title

  /** 待办行：等你确认的那几件（带助理名）。 */
  const pendingTasks = () => props.tasks().filter((t) => t.kind === "needs")
  const taskStack = () =>
    pendingTasks()
      .slice(0, 3)
      .map((t) => ({
        lead: "待",
        text: t.title,
        tint: "#FBEBDD",
        fg: "#B4520F",
      }))

  const mailStack = () =>
    MAILS.slice(0, 3).map((m) => ({
      lead: m.sender.slice(0, 1),
      text: m.title,
      tint: m.unread ? "#EBF3FF" : "#F1F1EF",
      fg: m.unread ? "#2F6BEA" : "rgba(0,0,0,0.45)",
    }))

  const calStack = () =>
    CALENDAR_EVENTS.slice(0, 3).map((e) => ({
      lead: e.time.slice(0, 2),
      text: e.title,
      tint: "#E8F0FE",
      fg: "#2F6BEA",
    }))

  return (
    <View style={{ marginTop: 10, paddingHorizontal: 4, flexDirection: "column", gap: 6 }}>
      <SummaryRow
        app="reminders"
        iconSize={size()}
        onOpenAll={props.onTimeline}
        openAllLabel="在时间线里看待办"
        details={pendingTasks().map((t) => ({ title: t.title, sub: `${t.bot.name} · ${t.detail}` }))}
        stack={taskStack()}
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
        app="mail"
        iconSize={size()}
        onOpenAll={() => props.onOpen("b-mail")}
        openAllLabel="打开邮件助理"
        details={MAILS.map((m) => ({
          title: m.title,
          sub: `${m.sender} · ${m.time}${m.unread ? " · 未读" : ""}`,
        }))}
        stack={mailStack()}
        label={
          <>
            {"收件箱 "}
            <Text style={strong()}>{MAILS.length}</Text>
            {" 封新邮件，其中 "}
            <Text style={strong("#2F6BEA")}>{unread()}</Text>
            {" 封重点未读"}
          </>
        }
      />

      <SummaryRow
        app="calendar"
        iconSize={size()}
        onOpenAll={props.onTimeline}
        openAllLabel="在时间线里看日程"
        details={CALENDAR_EVENTS.map((e) => ({ title: e.title, sub: `${e.time} · ${e.loc}` }))}
        stack={calStack()}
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
  )
}

export default function Home(props: {
  /** 数据一律走访问器：值传进来就冻在挂载那一刻（COMPAT C-28）。 */
  bots: () => Bot[]
  typing: () => Record<string, boolean>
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
}) {
  // 布局先以默认值渲染，存量（`nsh` 0.3 `Storage`，异步）读到即替换。
  const layout = signal<Slot[]>(DEFAULT_LAYOUT)
  getItem(LAYOUT_KEY)
    .then((raw) => {
      if (raw !== null) layout.set(parseLayout(raw))
    })
    .catch(() => {})
  const editing = signal(false)
  const desktop = useIsDesktop()
  // 旧布局槽位（stats/needs/working/done）的内部列数；parseLayout 会把含它们的存量
  // 布局迁移到默认布局，这些分支实际不可达，保留只为编译完整。
  const wide = platform.idiom === "desktop" && windowSize().width >= 1280

  effect(() => {
    const snapshot = JSON.stringify(layout())
    void setItem(LAYOUT_KEY, snapshot).catch(() => {
      /* storage unavailable: layout lasts for this session */
    })
  })

  const now = new Date()
  // NSH：props 不能解构（解构即快照），派生值都写成 accessor（COMPAT C-28）。
  // 真实 CLI 任务与演示任务同表：本机任务排前面（它们是真的）。
  const tasks = () => [...cliTasks(liveTasks()), ...deriveTasks(props.bots(), props.typing())]
  const needs = () => tasks().filter((t) => t.kind === "needs")
  const working = () => tasks().filter((t) => t.kind === "working")
  const done = () => tasks().filter((t) => t.kind === "done").reverse()
  const date = now.toLocaleDateString("zh-CN", {
    weekday: "long",
    month: "long",
    day: "numeric",
  })

  const stats = () => [
    {
      label: "等你处理",
      value: needs().length as string | number,
      color: needs().length ? "#D9640F" : undefined,
    },
    {
      label: "进行中",
      value: working().length as string | number,
      color: working().length ? "#2F6BEA" : undefined,
    },
    {
      label: "今日完成",
      value: done().length as string | number,
      color: done().length ? "#1F8A47" : undefined,
    },
  ]

  const render = (id: WidgetId): JSX.Element => {
    switch (id) {
      case "board":
      case "stats":
        return (
          <BoardWidget
            needs={needs()}
            working={working()}
            done={done()}
            onOpen={props.onOpen}
            desktop={desktop}
          />
        )
      case "needs":
        return <TaskListWidget kind="needs" tasks={needs()} onOpen={props.onOpen} wide={wide} />
      case "working":
        return <TaskListWidget kind="working" tasks={working()} onOpen={props.onOpen} wide={wide} />
      case "calendar":
        return (
          <CalendarTile
            on={() => props.connections().calendar}
            onConnect={props.onConnect}
            onPress={() => void openUrl("ical://")}
          />
        )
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
            onPress={() => props.onOpen("b-mail")}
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
      case "done":
        return <DoneWidget tasks={done()} onOpen={props.onOpen} desktop={desktop} wide={wide} />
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
    (Object.keys(WIDGETS) as WidgetId[]).filter(
      (id) => !["stats", "needs", "working", "done"].includes(id) && !layout().some((s) => s.id === id),
    )

  return (
    <If when={props.visible()}>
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
            justifyContent: "space-between",
            gap: 16,
            paddingTop: desktop ? 28 : 18,
          }}
        >
          <View style={{ minWidth: 0, paddingHorizontal: 4 }}>
            <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
              {date}
            </Text>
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
          </View>
          <View style={{ marginBottom: 4, flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
            {/* 时间线钮常驻右上角（人工指示：与对话页「查看电脑」同位同规格）：
                同为 variant 1 + lg + iconOnly 的玻璃钮，编辑模式下也在。 */}
            <StyledButton
              label="打开时间线"
              icon="calendar-clock"
              iconOnly
              variant={1}
              size="lg"
              onPress={props.onTimeline}
            />
            {editing() ? (
              <StyledButton
                label="完成"
                icon="check"
                size="lg"
                onPress={() => editing.set(false)}
              />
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
                onPress={() => editing.set(true)}
              />
            )}
          </View>
        )}

        {editing() && (
          <View style={{ marginTop: 28 }}>
            <View style={{ marginBottom: 10, flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12, paddingHorizontal: 4 }}>
              <Text style={{ fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
                添加组件{" "}
                <Text style={{ color: "rgba(0,0,0,0.3)", fontVariant: ["tabular-nums"] }}>
                  {hidden().length}
                </Text>
              </Text>
              <StyledButton
                label="恢复默认"
                variant={4}
                size="sm"
                onPress={() => layout.set(DEFAULT_LAYOUT)}
              />
            </View>
            {hidden().length ? (
              <View
                style={{
                  display: "grid",
                  // 添加清单与主网格同列数（桌面 2 列，C-45）。
                  gridTemplateColumns: desktop ? "repeat(2, 1fr)" : "1fr",
                  gap: 8,
                }}
              >
                {hidden().map((id) => (
                  <View
                    onPress={() =>
                      layout.update((l) => [
                        ...l,
                        {
                          id,
                          size:
                            DEFAULT_LAYOUT.find((d) => d.id === id)?.size ?? "s",
                        },
                      ])
                    }
                    role="button"
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                      borderRadius: 20,
                      backgroundColor: "#F4F4F1",
                      padding: 14,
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
                        boxShadow: "0 0 0 1px rgba(0,0,0,.05)",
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
            <Text style={{ marginTop: 12, paddingHorizontal: 4, fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>
              用箭头调整顺序。尺寸只在大屏上生效。
            </Text>
          </View>
        )}
      </View>
    </ScrollShadow>
    </If>
  )
}

export { cn }
