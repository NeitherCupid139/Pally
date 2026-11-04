// Messages —— 会话消息的渲染分发。
//
// 类型（全部有真实来源）：user · system · bot（CLI 任务回填）·
// intelligent（模型输出的 OpenUI 程序块，经 parseReply 校验后进来）。
// mock 时代的九种剧情卡（computer / progress / approval / permission /
// report / hotels / ride / pr / deploy）没有任何创建方，2026-11-05 整体删除。
//
// 差异：React 的 `useState` → NSH 的 `signal`。

import { Clipboard, Text, View, signal, type JSX } from "nsh"
import { Button, TextView } from "nsh/base"
import type { Bot, Message } from "../data"
import { msgTime } from "../lib"
import Avatar from "./Avatar"
import { IntelligentUI } from "../../../components/src/intelligent-ui"
import { Icons } from "../../../components/src/Icons"

export interface Actions {
  /** 编辑用户消息：把正文回填进输入框（会话页持有 Composer 状态）。
   *  intelligent 卡的 @ToAssistant 也走这里。 */
  edit: (msgId: string, text: string) => void
}

// ---------- 消息底部的时间与操作（复制 / 编辑）----------

/** 消息元信息条上的一颗小按钮（纯图标，透明底，悬停出浅底）。 */
function MetaAction(props: {
  label: string
  icon: "copy" | "check" | "pencil"
  color?: () => string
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
      }}
      hoverStyle={{ backgroundColor: "rgba(0,0,0,0.06)" }}
      activeStyle={{ backgroundColor: "rgba(0,0,0,0.1)" }}
    >
      <Icons name={props.icon} size={13} color={fg()} />
    </Button>
  )
}

/** 复制：写入系统剪贴板，1.2 秒内显示「已复制」。 */
function CopyAction(props: { text: () => string }) {
  const done = signal(false)
  const copy = () => {
    void Clipboard.writeText(props.text())
      .then(() => {
        done.set(true)
        setTimeout(() => done.set(false), 1200)
      })
      .catch(() => {
        /* 宿主未授 clipboard 时静默（不编造成功） */
      })
  }
  return (
    <MetaAction
      label={done() ? "已复制" : "复制"}
      icon={done() ? "check" : "copy"}
      color={() => (done() ? "#1F8A47" : "rgba(0,0,0,0.45)")}
      onPress={copy}
    />
  )
}

/** 气泡下方的一行：时间 + 复制 / 编辑（左→右，整行贴着气泡那一侧对齐）。 */
function MsgMeta(props: {
  at: () => number | undefined
  text: () => string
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

/** 「正在输入」三点。 */
export function Typing(props?: { bot?: Bot }) {
  return (
    <View
      style={{
        width: "100%",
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
        {[0, 1, 2].map((i) => (
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 999,
              backgroundColor: "rgba(0,0,0,0.35)",
              animationName: "bounce",
              animationDuration: "1.1s",
              animationIterationCount: "infinite",
              animationDelay: `${i * 150}ms`,
            }}
          />
        ))}
      </View>
    </View>
  )
}

// Intelligent UI —— 模型输出的声明式程序（OpenUI Lang）直接渲染成可交互界面。
// 交互产生的 @ToAssistant 走 assistant 动作（回填输入框由 Chat 决定）；
// @OpenUrl / @CopyToClipboard 就地执行。
function IntelligentCard(props: {
  m: () => Extract<Message, { kind: "intelligent" }>
  a: Actions
}) {
  return (
    <View
      style={{
        width: "100%",
        borderRadius: 20,
        backgroundColor: "#FCFCFD",
        borderWidth: 1,
        borderColor: "rgba(0,0,0,0.06)",
        padding: 14,
        boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
        gap: 10,
      }}
    >
      <If when={Boolean(props.m().title || props.m().note)}>
        <View style={{ gap: 2 }}>
          <If when={Boolean(props.m().title)}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: "rgba(0,0,0,0.88)" }}>
              {props.m().title ?? ""}
            </Text>
          </If>
          <If when={Boolean(props.m().note)}>
            <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.45)" }}>
              {props.m().note ?? ""}
            </Text>
          </If>
        </View>
      </If>
      <IntelligentUI
        program={props.m().program}
        onAction={(action) => {
          if (action.type === "assistant") {
            props.a.edit(props.m().id, action.message)
          }
        }}
      />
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
      return <SystemView m={() => m() as Extract<Message, { kind: "system" }>} />
    case "bot":
      return <BotView m={() => m() as Extract<Message, { kind: "bot" }>} bot={props.bot} />
    case "intelligent":
      return (
        <BotCardRow bot={props.bot}>
          <IntelligentCard m={() => m() as Extract<Message, { kind: "intelligent" }>} a={props.a} />
        </BotCardRow>
      )
  }
}

function UserView(props: {
  m: () => Extract<Message, { kind: "user" }>
  a: Actions
}) {
  return (
    <View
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
                  STEER 引导
                </Text>
              </View>
            </If>
            <Text style={{ fontSize: 15, lineHeight: 22.5, color: "#fff" }}>
              {props.m().text}
            </Text>
          </View>
        )}
        {/* 时间 + 复制 / 编辑（人工指示：用户消息下方要有这三样） */}
        <MsgMeta
          at={() => props.m().sentAt}
          text={() => props.m().text}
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

function SystemView(props: { m: () => Extract<Message, { kind: "system" }> }) {
  return (
    <View
      style={{
        width: "100%",
        paddingVertical: 8,
        alignItems: "center",
        justifyContent: "center",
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
    </View>
  )
}

function BotView(props: {
  m: () => Extract<Message, { kind: "bot" }>
  bot: Bot
}) {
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
        {/* 时间 + 复制（人工指示：助手回复也要有这两样） */}
        <MsgMeta at={() => props.m().sentAt} text={() => props.m().text} />
      </View>
    </View>
  )
}
