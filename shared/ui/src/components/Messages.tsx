// Messages —— 会话消息的渲染分发。
//
// 类型（全部有真实来源）：user · system · bot（CLI 任务回填）·
// weather（任务结果里的 ```weather 指令 → 宿主取回的真实天气）。
// mock 时代的九种剧情卡（computer / progress / approval / permission /
// report / hotels / ride / pr / deploy）没有任何创建方，2026-11-05 整体删除。
//
// 差异：React 的 `useState` → NSH 的 `signal`。

import { Clipboard, Text, View, createAnimatedValue, createMotion, effect, signal, type AnimatedValue, type JSX, type ViewStyle } from "nsh"
import { Button, TextView } from "nsh/base"
import type { Bot, Message } from "../data"
import { isDesktop, msgTime } from "../lib"
import Avatar from "./Avatar"
import { WeatherCard } from "../../../components/src/kit/kit-weather"
import { Icons } from "../../../components/src/Icons"
import { EASE_ARRIVAL, FOCUS_RING, MOTION_FEEDBACK, enterMotion, loopValue } from "../../../components/src/kit/motion"

export interface Actions {
  /** 编辑用户消息：把正文回填进输入框（会话页持有 Composer 状态）。 */
  edit: (msgId: string, text: string) => void
  /** 失败任务重试：按原 prompt 给该助理重发一次任务。 */
  retry?: (botId: string, text: string) => void
}

// ---------- 消息底部的时间与操作（复制 / 编辑）----------

/** 消息元信息条上的一颗小按钮（纯图标，透明底，悬停出浅底）。 */
function MetaAction(props: {
  label: string
  icon: "copy" | "check" | "pencil" | "rotate-ccw"
  color?: () => string
  /** 结果反馈（复制成功 / 失败）挂在同一颗按钮的图标上，不换按钮。 */
  iconStyle?: ViewStyle
  onPress: () => void
}) {
  const fg = () => props.color?.() ?? "rgba(0,0,0,0.45)"
  return (
    <Button
      accessibilityLabel={props.label}
      onPress={props.onPress}
      style={{
        width: 22,
        height: 22,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 11,
        backgroundColor: "transparent",
        ...MOTION_FEEDBACK,
      }}
      hoverStyle={{ backgroundColor: "rgba(0,0,0,0.06)" }}
      activeStyle={{ backgroundColor: "rgba(0,0,0,0.1)" }}
      focusStyle={{ boxShadow: FOCUS_RING }}
    >
      <View style={props.iconStyle}>
        <Icons name={props.icon} size={13} color={fg()} />
      </View>
    </Button>
  )
}

/** 复制：成功 / 失败都在同一颗按钮上可见；不伪造成功。 */
function CopyAction(props: { text: () => string }) {
  const state = signal<"idle" | "done" | "failed">("idle")
  const feedback = createMotion()
  effect(() => {
    if (state() === "idle") return
    void feedback.play("pulse", { duration: 260, easing: EASE_ARRIVAL })
    const t = setTimeout(() => state.set("idle"), 1400)
    return () => clearTimeout(t)
  })
  const copy = () => {
    void Clipboard.writeText(props.text())
      .then(() => state.set("done"))
      .catch(() => state.set("failed"))
  }
  return (
    <MetaAction
      label={state() === "done" ? "已复制" : state() === "failed" ? "重试复制" : "复制"}
      icon={state() === "done" ? "check" : "copy"}
      color={() => (state() === "done" ? "#1F8A47" : state() === "failed" ? "#D14343" : "rgba(0,0,0,0.45)")}
      iconStyle={feedback.style}
      onPress={copy}
    />
  )
}

/** 时间 + 操作的显隐：有鼠标的宿主平时隐藏、悬停整条消息时淡入；触屏没有悬停，常显。
 *  只动透明度不卸载，悬停时消息列表不跳动。 */
function createMetaReveal() {
  const hoverable = isDesktop()
  const opacity = createAnimatedValue(hoverable ? 0 : 1)
  const fade = (to: number) => () => {
    if (hoverable) void opacity.timing(to, { duration: 160, easing: "ease" })
  }
  return { opacity, onMouseEnter: fade(1), onMouseLeave: fade(0) }
}

/** 气泡下方的一行：时间 + 复制 / 编辑（左→右，整行贴着气泡那一侧对齐）。 */
function MsgMeta(props: {
  at: () => number | undefined
  text: () => string
  opacity: AnimatedValue
  onEdit?: () => void
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        marginTop: 2,
        paddingHorizontal: 2,
        opacity: props.opacity,
      }}
    >
      <If when={!!msgTime(props.at())}>
        <Text
          style={{
            paddingHorizontal: 4,
            fontSize: 11,
            color: "rgba(0,0,0,0.32)",
            fontVariant: ["tabular-nums"],
          }}
        >
          {msgTime(props.at())}
        </Text>
      </If>
      <CopyAction text={props.text} />
      <If when={!!props.onEdit}>
        <MetaAction label="编辑" icon="pencil" onPress={() => props.onEdit?.()} />
      </If>
    </View>
  )
}

function BotCardRow(props: { bot: Bot; children: JSX.Element }) {
  return (
    <View
      style={{
        width: "100%",
        flexDirection: "row",
        justifyContent: "flex-start",
        alignItems: "flex-start",
        gap: 10,
      }}
    >
      <Avatar look={props.bot} size={32} />
      <View style={{ flex: 1, maxWidth: 620, minWidth: 0 }}>
        {props.children}
      </View>
    </View>
  )
}

/** 「正在输入」三点：逐根错开相位的呼吸（同起同止，不会在可见处回卷）。 */
export function Typing(props?: { bot?: Bot }) {
  const enter = enterMotion(6, 240)
  return (
    <View
      style={[{ width: "100%" }, enter.style]}
    >
      <View
        style={{
          flexDirection: "row",
          justifyContent: "flex-start",
          alignItems: "flex-end",
          gap: 10,
        }}
      >
        {props?.bot && <Avatar look={props.bot} size={32} />}
        <View
          style={{
            alignSelf: "flex-start",
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            borderRadius: 20,
            borderTopLeftRadius: 6,
            backgroundColor: "#F4F4F1",
            paddingHorizontal: 16,
            paddingVertical: 14,
          }}
        >
          {[0, 1, 2].map((i) => {
            const v = loopValue(i, { from: 0.45, to: 1, duration: 900, delay: i * 140 })
            return (
              <View
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 999,
                  backgroundColor: "rgba(0,0,0,0.35)",
                  opacity: v,
                  transform: [{ scale: v }],
                }}
              />
            )
          })}
        </View>
      </View>
    </View>
  )
}

// 天气卡 —— 任务结果里的 ```weather 围栏（模型搜索后产出的结构化数据）。
// loading / error 如实显示（不拿示例数据顶替）；ready 才渲染套件 WeatherCard。
function WeatherMessage(props: { m: () => Extract<Message, { kind: "weather" }> }) {
  const m = props.m
  const bubble: ViewStyle = {
    alignSelf: "flex-start",
    borderRadius: 20,
    borderTopLeftRadius: 6,
    backgroundColor: "#F4F4F1",
    paddingHorizontal: 16,
    paddingVertical: 10,
  }
  return (
    <View style={{ width: "100%", gap: 10 }}>
      <If when={m().state === "loading"}>
        <View style={bubble}>
          <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(0,0,0,0.6)" }}>
            {`正在获取${m().city}的天气…`}
          </Text>
        </View>
      </If>
      <If when={m().state === "error"}>
        <View style={bubble}>
          <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(0,0,0,0.75)" }}>
            {`天气获取失败：${m().error ?? "原因未知"}`}
          </Text>
        </View>
      </If>
      <If when={m().state === "ready" && (m().data?.days.length ?? 0) === 0}>
        <View style={bubble}>
          <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(0,0,0,0.6)" }}>
            天气数据不可用
          </Text>
        </View>
      </If>
      <If when={(m().data?.days.length ?? 0) > 0 ? m().data : undefined}>
        {(d) => <WeatherCard place={d().place} days={d().days} />}
      </If>
    </View>
  )
}

export default function MessageView(props: {
  /** 访问器：消息状态随时在变（由各卡片内部通过 m() 访问器响应）。 */
  m: () => Message
  bot: Bot
  a: Actions
}): JSX.Element {
  // 消息的 kind 在生成后固定不变。按 kind 直接分发，避免为每条消息挂载多余的 If 响应节点。
  const m = props.m
  const kind = m().kind
  switch (kind) {
    case "user":
      return <UserView m={() => m() as Extract<Message, { kind: "user" }>} a={props.a} />
    case "system":
      return <SystemView m={() => m() as Extract<Message, { kind: "system" }>} bot={props.bot} a={props.a} />
    case "bot":
      return <BotView m={() => m() as Extract<Message, { kind: "bot" }>} bot={props.bot} />
    case "weather":
      return (
        <BotCardRow bot={props.bot}>
          <WeatherMessage m={() => m() as Extract<Message, { kind: "weather" }>} />
        </BotCardRow>
      )
  }
}

function UserView(props: {
  m: () => Extract<Message, { kind: "user" }>
  a: Actions
}) {
  const reveal = createMetaReveal()
  return (
    <View
      onMouseEnter={reveal.onMouseEnter}
      onMouseLeave={reveal.onMouseLeave}
      style={{
        width: "100%",
        flexDirection: "row",
        justifyContent: "flex-end",
        alignItems: "flex-start",
        gap: 10,
      }}
    >
      <View style={{ maxWidth: "78%", alignItems: "flex-end", gap: 6 }}>
        {props.m().text && (
          <View
            style={{
              borderRadius: 20,
              borderTopRightRadius: 6,
              backgroundColor: "#141414",
              paddingHorizontal: 16,
              paddingVertical: 10,
            }}
          >
            <If when={props.m().mode === "steer"}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  marginBottom: 4,
                }}
              >
                <Icons name="zap" size={11} color="#F59E0B" />
                <Text style={{ fontSize: 11, fontWeight: "700", color: "#F59E0B", letterSpacing: 0.5 }}>
                  引导
                </Text>
              </View>
            </If>
            <Text style={{ fontSize: 15, lineHeight: 22.5, color: "#fff" }}>
              {props.m().text}
            </Text>
          </View>
        )}
        {/* 时间 + 复制 / 编辑（人工指示：用户消息下方要有这三样；悬停整条消息才淡入） */}
        <MsgMeta
          at={() => props.m().sentAt}
          text={() => props.m().text}
          opacity={reveal.opacity}
          onEdit={() => props.a.edit(props.m().id, props.m().text)}
        />
      </View>
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 999,
          backgroundColor: "#E5E5EA",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#141414" }}>
          你
        </Text>
      </View>
    </View>
  )
}

function SystemView(props: {
  m: () => Extract<Message, { kind: "system" }>
  bot: Bot
  a: Actions
}) {
  return (
    <View
      style={{
        width: "100%",
        paddingVertical: 8,
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
      }}
    >
      <View
        style={{
          borderRadius: 999,
          backgroundColor: "rgba(0,0,0,0.04)",
          paddingHorizontal: 12,
          paddingVertical: 4,
        }}
      >
        <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
          {props.m().text}
        </Text>
      </View>
      <If when={!!props.m().retry}>
        <MetaAction
          label="重试"
          icon="rotate-ccw"
          color={() => "#2F6BEA"}
          onPress={() => {
            const r = props.m().retry
            if (r) props.a.retry?.(props.bot.id, r.text)
          }}
        />
      </If>
    </View>
  )
}

function BotView(props: {
  m: () => Extract<Message, { kind: "bot" }>
  bot: Bot
}) {
  const reveal = createMetaReveal()
  return (
    <View
      onMouseEnter={reveal.onMouseEnter}
      onMouseLeave={reveal.onMouseLeave}
      style={{
        width: "100%",
        flexDirection: "row",
        justifyContent: "flex-start",
        alignItems: "flex-start",
        gap: 10,
      }}
    >
      <Avatar look={props.bot} size={32} />
      <View style={{ maxWidth: "78%", alignItems: "flex-start", gap: 4 }}>
        <View
          style={{
            borderRadius: 20,
            borderTopLeftRadius: 6,
            backgroundColor: "#F4F4F1",
            paddingHorizontal: 16,
            paddingVertical: 10,
          }}
        >
          <TextView
            markdown={props.m().text}
            selectable
            links="open"
            styles={{
              root: {
                fontSize: 15,
                lineHeight: 22.5,
                color: "rgba(0,0,0,0.9)",
              },
            }}
          />
        </View>
        {/* 时间 + 复制（人工指示：助手回复也要有这两样；悬停整条消息才淡入） */}
        <MsgMeta at={() => props.m().sentAt} text={() => props.m().text} opacity={reveal.opacity} />
      </View>
    </View>
  )
}
