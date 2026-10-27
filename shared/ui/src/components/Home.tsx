// Home —— 主页：9 个 widget + 编辑模式（增删 / 调序 / 调尺寸）。
//
// 平台差异（编号见 COMPAT.md）：
// - 网格断点 768pt 两列 / 1280pt 三列 + dense；容器查询只能用窗口宽度近似（C-14）。
// - 排序只有箭头（无 HTML5 拖拽排序 API）；编辑态静态叠加（无 `anim-jiggle`，C-14）。
// - 布局持久化在 `src/store.ts`（内存，C-15）。
// - 入场与脉冲动画用内置近似或省略（C-1）。
// - 安全区用固定 padding，真实安全区归宿主壳。

import { Image, Scroll, Text, View, effect, signal, type JSX } from "nsh"
import { Canvas } from "nsh"
import { platform, windowSize } from "nsh"
import { StyledButton } from "../../../../apps/gallery/src/kit"
import { ToggleButton } from "../../../../apps/gallery/src/kit-buttons"
import type { AppId, Bot } from "../data"
import { cn, useIsDesktop } from "../lib"
import { getItem, setItem } from "../store"
import { glass } from "../theme"
import Avatar, { AppTile } from "./Avatar"
import { Icons } from "../../../components/src/Icons"
import { Spinner } from "./Spinner"
import { deriveTasks, type Task } from "./Tasks"

/* -------------------------------------------------------------- helpers */

function Tile(props: {
  title: string
  app?: AppId
  icon?: JSX.Element
  aside?: JSX.Element
  dark?: boolean
  children: JSX.Element | JSX.Element[]
  style?: import("nsh").ViewStyle
}) {
  return (
    <View
      style={{
        minWidth: 0,
        flexDirection: "column",
        borderRadius: 24,
        padding: 18,
        backgroundColor: "#F4F4F1",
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

function Count(props: { n: number; tone?: "gray" | "amber" }) {
  const tone = () => props.tone ?? "gray"
  return (
    <View
      style={{
        height: 24,
        minWidth: 24,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 999,
        paddingHorizontal: 8,
        backgroundColor: tone() === "amber" ? "#FBEBDD" : "rgba(0,0,0,0.06)",
      }}
    >
      <Text
        style={{
          fontSize: 12.5,
          fontWeight: "600",
          color: tone() === "amber" ? "#B4520F" : "rgba(0,0,0,0.5)",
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

function Connect(props: {
  app: AppId
  line: string
  onConnect: (a: AppId) => void
}) {
  return (
    <View style={{ flex: 1, flexDirection: "column", alignItems: "flex-start", justifyContent: "flex-end", gap: 12 }}>
      <Text style={{ fontSize: 14, lineHeight: 17.5, color: "rgba(0,0,0,0.5)" }}>{props.line}</Text>
      <StyledButton
        label="连接"
        icon="plus"
        variant={1}
        size="md"
        onPress={() => props.onConnect(props.app)}
      />
    </View>
  )
}

/* ---------------------------------------------------------------- tiles */


function CalendarTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
}) {
  const events = [
    { time: "10:00 - 11:00", title: "产品设计周会", loc: "会议室 402", color: "#007AFF" },
    { time: "14:30 - 15:30", title: "跨部门沟通", loc: "线上腾讯会议", color: "#F7953B" },
    { time: "16:00 - 17:00", title: "架构评审", loc: "会议室 301", color: "#34C759" },
  ]
  return (
    <Tile
      title="日历"
      app="calendar"
      aside={
        <If when={props.on()}>
          <View
            style={{
              borderRadius: 999,
              backgroundColor: "rgba(0,0,0,0.05)",
              paddingHorizontal: 8,
              paddingVertical: 2,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.5)" }}>
              3 个日程
            </Text>
          </View>
        </If>
      }
    >
      <If
        when={props.on()}
        else={
          <Connect
            app="calendar"
            line="连接日历后，今天的安排会显示在这里，助理会提醒你要出门的那一场。"
            onConnect={props.onConnect}
          />
        }
      >
        <View style={{ flex: 1, flexDirection: "column", justifyContent: "space-between", gap: 8 }}>
          {events.map((e) => (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                backgroundColor: "#fff",
                borderRadius: 14,
                paddingHorizontal: 12,
                paddingVertical: 9,
                boxShadow: "0 0 0 1px rgba(0,0,0,.04)",
              }}
            >
              <View style={{ width: 3, height: 26, borderRadius: 999, backgroundColor: e.color }} />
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
      </If>
    </Tile>
  )
}

function RemindersTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
}) {
  const items = [
    { title: "发送周报与架构总结", done: true, tag: "工作" },
    { title: "确认杭州西湖酒店预订", done: false, tag: "今天 18:00", urgent: true },
    { title: "审阅端到端性能压测报告", done: false, tag: "明天" },
  ]
  return (
    <Tile
      title="提醒事项"
      app="reminders"
      aside={
        <If when={props.on()}>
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
      <If
        when={props.on()}
        else={
          <Connect
            app="reminders"
            line="管理今天需要处理的待办事项与位置提醒。"
            onConnect={props.onConnect}
          />
        }
      >
        <View style={{ flex: 1, flexDirection: "column", justifyContent: "space-between", gap: 8 }}>
          {items.map((it) => (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                backgroundColor: "#fff",
                borderRadius: 14,
                paddingHorizontal: 12,
                paddingVertical: 9,
                boxShadow: "0 0 0 1px rgba(0,0,0,.04)",
              }}
            >
              <View
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 999,
                  borderWidth: it.done ? 0 : 1.5,
                  borderColor: "rgba(0,0,0,0.25)",
                  backgroundColor: it.done ? "#007AFF" : "transparent",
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
      </If>
    </Tile>
  )
}

function WeatherTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
}) {
  return (
    <Tile
      title="天气"
      app="weather"
      aside={
        <If when={props.on()}>
          <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.5)" }}>杭州</Text>
        </If>
      }
    >
      <If
        when={props.on()}
        else={
          <Connect
            app="weather"
            line="显示所在城市的实时天气、逐小时预报与预警。"
            onConnect={props.onConnect}
          />
        }
      >
        <View style={{ flex: 1, flexDirection: "column", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
              <Text
                style={{
                  fontSize: 34,
                  fontWeight: "700",
                  letterSpacing: -1,
                  color: "#141414",
                  fontVariant: ["tabular-nums"],
                }}
              >
                22°
              </Text>
              <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>多云</Text>
            </View>
            <View style={{ borderRadius: 999, backgroundColor: "#E6F4EA", paddingHorizontal: 8, paddingVertical: 3 }}>
              <Text style={{ fontSize: 11, fontWeight: "600", color: "#137333" }}>空气 28 优</Text>
            </View>
          </View>
          <View
            style={{
              marginTop: 10,
              backgroundColor: "#fff",
              borderRadius: 14,
              padding: 10,
              flexDirection: "row",
              justifyContent: "space-around",
              boxShadow: "0 0 0 1px rgba(0,0,0,.04)",
            }}
          >
            <View style={{ alignItems: "center" }}>
              <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.4)" }}>最高 / 最低</Text>
              <Text style={{ fontSize: 12, fontWeight: "600", color: "#141414", marginTop: 2 }}>25° / 16°</Text>
            </View>
            <View style={{ width: 1, backgroundColor: "rgba(0,0,0,0.06)" }} />
            <View style={{ alignItems: "center" }}>
              <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.4)" }}>风向风力</Text>
              <Text style={{ fontSize: 12, fontWeight: "600", color: "#141414", marginTop: 2 }}>偏东风 2 级</Text>
            </View>
            <View style={{ width: 1, backgroundColor: "rgba(0,0,0,0.06)" }} />
            <View style={{ alignItems: "center" }}>
              <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.4)" }}>相对湿度</Text>
              <Text style={{ fontSize: 12, fontWeight: "600", color: "#141414", marginTop: 2 }}>58%</Text>
            </View>
          </View>
        </View>
      </If>
    </Tile>
  )
}

function MailTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
}) {
  const mails = [
    { sender: "GitHub", title: "Release v0.3.0 is live", time: "08:30", unread: true },
    { sender: "Apple Developer", title: "开发者许可协议更新提醒", time: "07:15", unread: true },
    { sender: "AWS Billing", title: "本月云服务预估账单出具", time: "06:00", unread: false },
  ]
  return (
    <Tile
      title="邮件"
      app="mail"
      aside={
        <If when={props.on()}>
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
      <If
        when={props.on()}
        else={
          <Connect
            app="mail"
            line="连接邮箱后，助理帮你整理好的重要收件箱会显示在这里。"
            onConnect={props.onConnect}
          />
        }
      >
        <View style={{ flex: 1, flexDirection: "column", justifyContent: "space-between", gap: 8 }}>
          {mails.map((m) => (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                backgroundColor: "#fff",
                borderRadius: 14,
                paddingHorizontal: 12,
                paddingVertical: 9,
                boxShadow: "0 0 0 1px rgba(0,0,0,.04)",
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
      </If>
    </Tile>
  )
}

function HealthTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
}) {
  return (
    <Tile
      title="健康"
      app="health"
      dark={props.on()}
      style={props.on() ? { backgroundColor: "#141414" } : undefined}
      aside={
        <If when={props.on()}>
          <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.45)" }}>已达标 78%</Text>
        </If>
      }
    >
      <If
        when={props.on()}
        else={
          <Connect
            app="health"
            line="在日程旁边看到圆环、睡眠与恢复情况。"
            onConnect={props.onConnect}
          />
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
      </If>
    </Tile>
  )
}

function MusicTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
}) {
  return (
    <Tile
      title="音乐"
      app="music"
      aside={
        <If when={props.on()}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <View style={{ width: 6, height: 6, borderRadius: 999, backgroundColor: "#FA233B" }} />
            <Text style={{ fontSize: 11.5, fontWeight: "500", color: "#FA233B" }}>正在播放</Text>
          </View>
        </If>
      }
    >
      <If
        when={props.on()}
        else={
          <Connect
            app="music"
            line="专注歌单一键就来。"
            onConnect={props.onConnect}
          />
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

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 18, marginTop: 2 }}>
            <Icons name="chevron-left" size={18} color="rgba(0,0,0,0.5)" />
            <View
              style={{
                width: 30,
                height: 30,
                borderRadius: 999,
                backgroundColor: "#141414",
                alignItems: "center",
                justifyContent: "center",
                flexDirection: "row",
                gap: 3,
              }}
            >
              <View style={{ width: 2.5, height: 11, backgroundColor: "#fff", borderRadius: 1 }} />
              <View style={{ width: 2.5, height: 11, backgroundColor: "#fff", borderRadius: 1 }} />
            </View>
            <Icons name="chevron-right" size={18} color="rgba(0,0,0,0.5)" />
          </View>
        </View>
      </If>
    </Tile>
  )
}

function NotesTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
}) {
  return (
    <Tile
      title="便签"
      app="notes"
      aside={
        <If when={props.on()}>
          <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>刚刚编辑</Text>
        </If>
      }
    >
      <If
        when={props.on()}
        else={
          <Connect
            app="notes"
            line="随时记录灵感、草稿与速记备忘。"
            onConnect={props.onConnect}
          />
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
      </If>
    </Tile>
  )
}

function PhotosTile(props: {
  on: () => boolean
  onConnect: (a: AppId) => void
}) {
  return (
    <Tile
      title="回忆"
      app="photos"
      aside={
        <If when={props.on()}>
          <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>精选相册</Text>
        </If>
      }
    >
      <If
        when={props.on()}
        else={
          <Connect
            app="photos"
            line="回顾回忆相册与精彩瞬间。"
            onConnect={props.onConnect}
          />
        }
      >
        <View
          style={{
            flex: 1,
            borderRadius: 16,
            overflow: "hidden",
            position: "relative",
            minHeight: 120,
            justifyContent: "flex-end",
            padding: 12,
            backgroundColor: "#2B2633",
          }}
        >
          <Image
            src="https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=720&q=80"
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              right: 0,
              bottom: 0,
            }}
          />
          <View
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              right: 0,
              bottom: 0,
              backgroundImage: "linear-gradient(180deg, rgba(0,0,0,0.05) 0%, rgba(0,0,0,0.7) 100%)",
            }}
          />
          <Text style={{ fontSize: 13.5, fontWeight: "600", color: "#fff", textShadow: "0 1px 2px rgba(0,0,0,0.6)" }}>
            秋日西湖漫步
          </Text>
          <Text style={{ fontSize: 11, color: "rgba(255,255,255,0.85)", marginTop: 2, textShadow: "0 1px 2px rgba(0,0,0,0.6)" }}>
            去年今日 · 12 张照片
          </Text>
        </View>
      </If>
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
        gridColumn:
          slot().size === "l" && props.desktop
            ? "span 3"
            : slot().size !== "s" && props.desktop
              ? "span 2"
              : undefined,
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
  return (
    <View
      onPress={() => props.onOpen(t.bot.id)}
      role="button"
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

function BoardColumn(props: {
  title: string
  kind: "needs" | "working" | "done"
  icon: JSX.Element
  tasks: Task[]
  emptyText: string
  tone?: "gray" | "amber"
  tintBg?: boolean
  onOpen: (id: string) => void
  desktop: boolean
}) {
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        height: props.desktop ? 290 : "auto",
        maxHeight: props.desktop ? 290 : undefined,
        borderRadius: 22,
        padding: 14,
        backgroundColor: props.tintBg ? "#FDF5EE" : "#F4F4F1",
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
        <Count n={props.tasks.length} tone={props.tone} />
      </View>

      {props.tasks.length ? (
        <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ gap: 8 }}>
          {props.tasks.map((t) => (
            <KanbanCard t={t} kind={props.kind} onOpen={props.onOpen} />
          ))}
        </Scroll>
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
        tone={props.needs.length ? "amber" : "gray"}
        tintBg={props.needs.length > 0}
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
        tone="gray"
        onOpen={props.onOpen}
        desktop={props.desktop}
      />
      <BoardColumn
        title="今日完成"
        kind="done"
        icon={<Icons name="check" size={13} strokeWidth={2.6} color="#22A355" />}
        tasks={props.done}
        emptyText="今日暂无完成事项"
        tone="gray"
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
      aside={<Count n={props.tasks.length} tone={needs && props.tasks.length ? "amber" : "gray"} />}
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
      aside={<Count n={props.tasks.length} />}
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

/* ----------------------------------------------------------------- page */

const greet = (h: number) =>
  h < 5 ? "夜深了" : h < 12 ? "早上好" : h < 18 ? "下午好" : h >= 21 ? "夜深了" : "晚上好"

function HeaderBriefing(props: {
  now: Date
  userName: () => string
  connections: () => Record<AppId, boolean>
  needsCount: () => number
  onOpen: (id: string) => void
}) {
  const exerciseLevel = signal<"good" | "low" | "high">("good")
  const h = props.now.getHours()
  const isLate = () => h >= 21 || h < 5
  const hasMail = () => !!props.connections().mail
  const hasHealth = () => !!props.connections().health
  const hasCalendar = () => !!props.connections().calendar
  const hasWeather = () => !!props.connections().weather
  const hasReminders = () => !!props.connections().reminders

  const cycleExercise = () => {
    exerciseLevel.update((c) => (c === "good" ? "low" : c === "low" ? "high" : "good"))
  }

  const exerciseInfo = () => {
    switch (exerciseLevel()) {
      case "low":
        return {
          steps: 3200,
          rate: 32,
          label: "运动量偏少",
          color: "#B45309",
          bg: "#FEF3C7",
          text: "今天仅活动 3,200 步（达标 32%），运动量不够，注意休息的同时建议多站起来走走。",
        }
      case "high":
        return {
          steps: 13500,
          rate: 135,
          label: "运动量充沛",
          color: "#1D4ED8",
          bg: "#EFF6FF",
          text: "今天步数达 13,500 步（达标 135%），运动量偏多很充沛，晚间注意腿部拉伸与充分休息。",
        }
      case "good":
      default:
        return {
          steps: 7842,
          rate: 78,
          label: "运动适度",
          color: "#137333",
          bg: "#E6F4EA",
          text: "今天锻炼了 7,842 步（达标 78%），运动量刚刚好，体征平稳。",
        }
    }
  }

  const timeCare = () => {
    if (isLate()) {
      return "现在时间比较晚了，少看屏幕注意用眼，忙完早点休息睡个好觉。"
    }
    if (h >= 5 && h < 9) {
      return "新的一天开始了，为你备好了今日日程与待办重点。"
    }
    if (h >= 9 && h < 12) {
      return "上午好，保持专注的同时别忘了喝杯温水，适当放松眼睛。"
    }
    if (h >= 12 && h < 14) {
      return "中午好，记得吃份营养午餐，小憩 20 分钟蓄满午后精力。"
    }
    if (h >= 14 && h < 18) {
      return "下午工作辛苦了，久坐间隙站起来活动一下肩颈与腰部。"
    }
    return "傍晚好，今天充实而忙碌，放首喜欢的音乐犒劳一下自己。"
  }

  const mailBrief = () =>
    hasMail() ? "收件箱收到 12 封新邮件，其中 2 封重点关注未读（GitHub / Apple）。" : ""

  const healthBrief = () =>
    hasHealth() ? `${exerciseInfo().text} 昨晚深睡 2.2 小时（睡眠 7h 45m · 恢复优质）。` : ""

  const calendarBrief = () => (hasCalendar() ? "今天有 3 场日程待参加。" : "")

  const approvalBrief = () =>
    props.needsCount() > 0 ? `有 ${props.needsCount()} 个助理事项等待你的确认。` : ""

  const fullNarrative = () =>
    [timeCare(), mailBrief(), healthBrief(), calendarBrief(), approvalBrief()]
      .filter(Boolean)
      .join(" ")

  return (
    <View
      style={{
        marginTop: 14,
        borderRadius: 20,
        backgroundColor: "#F7F7F4",
        borderWidth: 1,
        borderColor: "rgba(0,0,0,0.05)",
        padding: 16,
        flexDirection: "column",
        gap: 12,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          <View
            style={{
              width: 22,
              height: 22,
              borderRadius: 7,
              backgroundColor: isLate() ? "#EDE9FE" : "#FBEBDD",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icons
              name={isLate() ? "moon" : "sparkles"}
              size={13}
              color={isLate() ? "#7C3AED" : "#D9640F"}
            />
          </View>
          <Text style={{ fontSize: 13, fontWeight: "600", color: "rgba(0,0,0,0.7)" }}>
            {isLate() ? "晚间生活关怀" : "今日概览与健康关怀"}
          </Text>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View
            style={{
              width: 6,
              height: 6,
              borderRadius: 999,
              backgroundColor: isLate() ? "#8B5CF6" : "#22A355",
            }}
          />
          <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>
            {isLate() ? "建议早睡" : "状态良好"}
          </Text>
        </View>
      </View>

      <Text
        style={{
          fontSize: 13.5,
          lineHeight: 20,
          color: "rgba(0,0,0,0.75)",
          letterSpacing: -0.1,
        }}
      >
        {fullNarrative()}
      </Text>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <If when={isLate()}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              borderRadius: 999,
              backgroundColor: "#EDE9FE",
              paddingHorizontal: 11,
              paddingVertical: 5.5,
            }}
          >
            <Icons name="moon" size={12} color="#6D28D9" />
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#6D28D9" }}>
              夜深了 · 早点睡
            </Text>
          </View>
        </If>

        <If when={hasMail()}>
          <View
            role="button"
            onPress={() => props.onOpen("b-mail")}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              borderRadius: 999,
              backgroundColor: "#EBF3FF",
              paddingHorizontal: 11,
              paddingVertical: 5.5,
            }}
          >
            <Icons name="mail" size={12} color="#007AFF" />
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#007AFF" }}>
              2 封重点未读 · 共 12 封
            </Text>
          </View>
        </If>

        <If when={hasHealth()}>
          <View
            role="button"
            onPress={cycleExercise}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              borderRadius: 999,
              backgroundColor: exerciseInfo().bg,
              paddingHorizontal: 11,
              paddingVertical: 5.5,
            }}
          >
            <Icons name="sparkles" size={12} color={exerciseInfo().color} />
            <Text style={{ fontSize: 12, fontWeight: "600", color: exerciseInfo().color }}>
              {exerciseInfo().steps.toLocaleString()} 步 · {exerciseInfo().label} (点击切换)
            </Text>
          </View>
        </If>

        <If when={hasHealth()}>
          <View
            role="button"
            onPress={() => props.onOpen("b-health")}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              borderRadius: 999,
              backgroundColor: "#F3E8FF",
              paddingHorizontal: 11,
              paddingVertical: 5.5,
            }}
          >
            <Icons name="moon" size={12} color="#7C3AED" />
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#7C3AED" }}>
              昨晚睡眠 7h 45m · 恢复优质
            </Text>
          </View>
        </If>

        <If when={hasCalendar()}>
          <View
            role="button"
            onPress={() => props.onOpen("b-calendar")}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              borderRadius: 999,
              backgroundColor: "#FDF5EE",
              paddingHorizontal: 11,
              paddingVertical: 5.5,
            }}
          >
            <Icons name="calendar" size={12} color="#D9640F" />
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#D9640F" }}>
              今日 3 个日程 · 下一场 10:00
            </Text>
          </View>
        </If>

        <If when={hasWeather()}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              borderRadius: 999,
              backgroundColor: "#E0F2FE",
              paddingHorizontal: 11,
              paddingVertical: 5.5,
            }}
          >
            <Icons name="sun" size={12} color="#0284C7" />
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#0284C7" }}>
              杭州 22° 多云 · 空气优
            </Text>
          </View>
        </If>

        <If when={hasReminders()}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              borderRadius: 999,
              backgroundColor: "#FEF3C7",
              paddingHorizontal: 11,
              paddingVertical: 5.5,
            }}
          >
            <Icons name="list-checks" size={12} color="#B45309" />
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#B45309" }}>
              2 项待办未完 · 1 项加急
            </Text>
          </View>
        </If>

        <If when={props.needsCount() > 0}>
          <View
            role="button"
            onPress={() => props.onOpen("b-calendar")}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              borderRadius: 999,
              backgroundColor: "#FBEBDD",
              paddingHorizontal: 11,
              paddingVertical: 5.5,
            }}
          >
            <Icons name="bell" size={12} color="#D9640F" />
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#D9640F" }}>
              {props.needsCount()} 项待处理
            </Text>
          </View>
        </If>
      </View>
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
  const wide = platform.idiom === "desktop" && windowSize().width >= 1280

  effect(() => {
    const snapshot = JSON.stringify(layout())
    void setItem(LAYOUT_KEY, snapshot).catch(() => {
      /* storage unavailable: layout lasts for this session */
    })
  })

  const now = new Date()
  // NSH：props 不能解构（解构即快照），派生值都写成 accessor（COMPAT C-28）。
  const tasks = () => deriveTasks(props.bots(), props.typing())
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
    { label: "进行中", value: working().length as string | number, color: undefined },
    { label: "今日完成", value: done().length as string | number, color: undefined },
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
        return <CalendarTile on={() => props.connections().calendar} onConnect={props.onConnect} />
      case "reminders":
        return <RemindersTile on={() => props.connections().reminders} onConnect={props.onConnect} />
      case "weather":
        return <WeatherTile on={() => props.connections().weather} onConnect={props.onConnect} />
      case "mail":
        return <MailTile on={() => props.connections().mail} onConnect={props.onConnect} />
      case "health":
        return <HealthTile on={() => props.connections().health} onConnect={props.onConnect} />
      case "music":
        return <MusicTile on={() => props.connections().music} onConnect={props.onConnect} />
      case "notes":
        return <NotesTile on={() => props.connections().notes} onConnect={props.onConnect} />
      case "photos":
        return <PhotosTile on={() => props.connections().photos} onConnect={props.onConnect} />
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
    <Scroll style={{ minWidth: 0, flex: 1, backgroundColor: "#fff" }}>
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
                : `${greet(now.getHours())}，${props.userName()}`}
            </Text>
          </View>
          <View style={{ marginBottom: 4, flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
            {editing() ? (
              <StyledButton
                label="完成"
                icon="check"
                size="lg"
                onPress={() => editing.set(false)}
              />
            ) : (
              <StyledButton
                label="自定义"
                icon="sliders-horizontal"
                variant={1}
                size="lg"
                onPress={() => editing.set(true)}
              />
            )}
          </View>
        </View>

        <If when={!editing()}>
          <HeaderBriefing
            now={now}
            userName={props.userName}
            connections={props.connections}
            needsCount={() => needs().length}
            onOpen={props.onOpen}
          />
        </If>

        {layout().length ? (
          <View
            style={{
              marginTop: 20,
              display: "grid",
              gridTemplateColumns: wide
                ? "repeat(3, 1fr)"
                : desktop
                  ? "repeat(2, 1fr)"
                  : "1fr",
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
                  gridTemplateColumns: wide
                    ? "repeat(3, 1fr)"
                    : desktop
                      ? "repeat(2, 1fr)"
                      : "1fr",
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
    </Scroll>
    </If>
  )
}

export { cn }
