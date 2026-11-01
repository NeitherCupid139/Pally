// Messages —— 会话消息的渲染分发（12 种类型）。
//
// 类型：
//   user · system · bot · computer · progress · approval · permission · report
//   hotels · ride · pr · deploy（GenUI.tsx 的四张流程卡）
//
// 差异：React 的 `useState` → NSH 的 `signal`。

import { Clipboard, Text, View, signal, type JSX } from "nsh"
import { Button, TextView } from "nsh/base"
import type { AppId, Bot, Message } from "../data"
import { APPS, type Draft } from "../data"
import { msgTime } from "../lib"
import Avatar, { AppTile } from "./Avatar"
import { DeployCard, HotelsCard, PrCard, RideCard } from "./GenUI"
import { IntelligentUI } from "../../../../apps/gallery/src/intelligent-ui"
import { Icons } from "../../../components/src/Icons"
import { Btn, Card, Pill, Resolved } from "./ui"

export interface Actions {
  takeOver: (msgId: string) => void
  computerDone: (msgId: string) => void
  openComputer: () => void
  approve: (msgId: string) => void
  decline: (msgId: string) => void
  allow: (msgId: string, apps: AppId[]) => void
  deny: (msgId: string) => void
  pickHotel: (msgId: string, hotelId: string) => void
  pickRide: (msgId: string, optionId: string) => void
  merge: (msgId: string) => void
  /** 编辑用户消息：把正文回填进输入框（会话页持有 Composer 状态）。 */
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

/** 视觉骨架：右上角的「Open computer」预览（ComputerScreen 由宿主原生界面提供）。 */
function ComputerPreview(props: { done: boolean }) {
  return (
    <View
      style={{
        marginTop: 12,
        height: 150,
        borderRadius: 16,
        overflow: "hidden",
        backgroundColor: props.done ? "#F1F5F1" : "#EFEFF3",
        boxShadow: "0 0 0 1px rgba(0,0,0,.05)",
      }}
    >
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icons name="monitor" size={26} color="rgba(0,0,0,0.28)" />
        <Text style={{ marginTop: 8, fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>
          {props.done ? "应用账号" : "登录中"}
        </Text>
      </View>
    </View>
  )
}

function ComputerCard(props: {
  m: () => Extract<Message, { kind: "computer" }>
  bot: Bot
  a: Actions
}) {
  const done = props.m().status === "done"
  return (
    <Card>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <Text style={{ fontSize: 16, fontWeight: "600", letterSpacing: -0.2 }}>
          电脑
        </Text>
        {done ? (
          <Pill tone="green">已登录</Pill>
        ) : (
          <Pill tone="amber" pulse>
            由你把关
          </Pill>
        )}
      </View>
      <Text
        style={{
          marginTop: 4,
          fontSize: 15,
          lineHeight: 22.5,
          color: "rgba(0,0,0,0.85)",
        }}
      >
        {props.m().task}
      </Text>
      <View onPress={props.a.openComputer} role="button">
        <ComputerPreview done={done} />
      </View>
      {done ? (
        <Resolved>
          已交还给 {props.bot.name} · {props.m().doneAt}
        </Resolved>
      ) : (
        <View style={{ marginTop: 12, flexDirection: "row", gap: 8 }}>
          <Btn onClick={() => props.a.takeOver(props.m().id)}>接管</Btn>
          <Btn variant="secondary" onClick={() => props.a.computerDone(props.m().id)}>
            我完成了
          </Btn>
        </View>
      )}
    </Card>
  )
}

function ProgressCard(props: { m: () => Extract<Message, { kind: "progress" }> }) {
  const doneCount = props.m().steps.filter((s) => s.state === "done").length
  return (
    <Card>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <Text style={{ fontSize: 16, fontWeight: "600", letterSpacing: -0.2 }}>
          {props.m().title}
        </Text>
        {props.m().done ? (
          <Pill tone="green">
            已完成{props.m().duration ? `，用时 ${props.m().duration}` : ""}
          </Pill>
        ) : (
          <Pill tone="blue" pulse>
            {doneCount} / {props.m().steps.length}
          </Pill>
        )}
      </View>
      <View
        style={{
          marginTop: 12,
          height: 4,
          borderRadius: 999,
          backgroundColor: "rgba(0,0,0,0.06)",
          overflow: "hidden",
        }}
      >
        <View
          style={{
            height: 4,
            borderRadius: 999,
            backgroundColor: "#141414",
            width: `${(doneCount / Math.max(1, props.m().steps.length)) * 100}%`,
            transitionProperty: "all",
            transitionDuration: "700ms",
            transitionTimingFunction: "cubic-bezier(0.2,0.8,0.2,1)",
          }}
        />
      </View>
      <View style={{ marginTop: 12 }}>
        {props.m().steps.map((s, i) => (
          <View
            style={{
              minHeight: 36,
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              paddingVertical: 4,
            }}
          >
            <View
              style={{
                width: 20,
                height: 20,
                flexShrink: 0,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {s.state === "done" ? (
                <View
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 999,
                    backgroundColor: "#141414",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icons name="check" size={12} strokeWidth={2.8} color="#fff" />
                </View>
              ) : s.state === "running" ? (
                <Spinnerish />
              ) : (
                <View
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 999,
                    borderWidth: 1.5,
                    borderStyle: "dashed",
                    borderColor: "rgba(0,0,0,0.2)",
                  }}
                />
              )}
            </View>
            <Text
              style={{
                flex: 1,
                fontSize: 14.5,
                color: s.state === "pending" ? "rgba(0,0,0,0.4)" : "rgba(0,0,0,0.85)",
              }}
            >
              {s.label}
            </Text>
            {s.state === "done" && s.detail && (
              <Text
                style={{
                  flexShrink: 0,
                  fontSize: 13,
                  color: "rgba(0,0,0,0.45)",
                  fontVariant: ["tabular-nums"],
                }}
              >
                {s.detail}
              </Text>
            )}
          </View>
        ))}
      </View>
    </Card>
  )
}

/** 进度条里的旋转指示器（避免循环依赖，就地实现）。 */
function Spinnerish() {
  return (
    <View
      style={{
        width: 18,
        height: 18,
        borderRadius: 999,
        borderWidth: 2,
        borderColor: "rgba(0,0,0,0.18)",
        borderTopColor: "#141414",
        animationName: "spin",
        animationDuration: "0.9s",
        animationTimingFunction: "linear",
        animationIterationCount: "infinite",
      }}
    />
  )
}

function DraftView(props: {
  d: Draft
  compact?: boolean
}) {
  return (
    <View
      style={{
        borderRadius: 16,
        backgroundColor: "#fff",
        padding: 14,
        boxShadow: "0 0 0 1px rgba(0,0,0,.05)",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <AppTile app={props.d.channel === "email" ? "gmail" : "linkedin"} size={16} />
        <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.5)" }}>
          发给 {props.d.to} · {props.d.company}
        </Text>
      </View>
      {props.d.subject && (
        <Text
          style={{
            marginTop: 8,
            fontSize: 14.5,
            fontWeight: "600",
            letterSpacing: -0.2,
          }}
        >
          {props.d.subject}
        </Text>
      )}
      <Text
        numberOfLines={props.compact ? 3 : undefined}
        style={{
          marginTop: 4,
          fontSize: 14,
          lineHeight: 21,
          color: "rgba(0,0,0,0.7)",
        }}
      >
        {props.d.body}
      </Text>
    </View>
  )
}

function ApprovalCard(props: {
  m: () => Extract<Message, { kind: "approval" }>
  a: Actions
}) {
  const open = signal(false)
  const drafts = () => props.m().drafts ?? []
  // 展开态当场读 `open()`（算进 const 就是挂载快照）。
  const shown = () => (open() ? drafts() : drafts().slice(0, 1))
  return (
    <Card>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <Text style={{ fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
          待你批准
        </Text>
        {props.m().status === "pending" && (
          <Pill tone="amber" pulse>
            等你确认
          </Pill>
        )}
        {props.m().status === "approved" && <Pill tone="green">已批准</Pill>}
        {props.m().status === "declined" && <Pill tone="gray">已搁置</Pill>}
      </View>
      <Text
        style={{
          marginTop: 4,
          fontSize: 17,
          fontWeight: "600",
          letterSpacing: -0.3,
        }}
      >
        {props.m().title}
      </Text>
      <Text
        style={{
          marginTop: 4,
          fontSize: 15,
          lineHeight: 22.5,
          color: "rgba(0,0,0,0.75)",
        }}
      >
        {props.m().body}
      </Text>

      {props.m().details && (
        <View
          style={{
            marginTop: 12,
            borderRadius: 16,
            backgroundColor: "#fff",
            paddingHorizontal: 14,
            boxShadow: "0 0 0 1px rgba(0,0,0,.05)",
          }}
        >
          {props.m().details!.map((d, i) => (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 16,
                paddingVertical: 10,
                borderTopWidth: i === 0 ? 0 : 1,
                borderTopColor: "rgba(0,0,0,0.05)",
              }}
            >
              <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.5)" }}>
                {d.label}
              </Text>
              <Text style={{ fontSize: 14, fontWeight: "500", textAlign: "right" }}>
                {d.value}
              </Text>
            </View>
          ))}
        </View>
      )}

      {drafts.length > 0 && (
        <View style={{ marginTop: 12, gap: 8 }}>
          {shown().map((d, i) => (
            <DraftView d={d} compact={!open()} />
          ))}
          <View
            onPress={() => open.update((o) => !o)}
            role="button"
            style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 4 }}
          >
            <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.55)" }}>
              {open()
                ? "收起"
                : `展开其余 ${drafts.length - 1} 封（共 ${props.m().total ?? drafts.length}）`}
            </Text>
            <View
              style={{
                transform: open() ? [{ rotate: "180deg" }] : undefined,
              }}
            >
              <Icons name="chevron-down" size={15} color="rgba(0,0,0,0.55)" />
            </View>
          </View>
        </View>
      )}

      {props.m().footnote && (
        <View
          style={{ marginTop: 8, flexDirection: "row", alignItems: "center", gap: 6 }}
        >
          <Icons name="shield" size={14} color="rgba(0,0,0,0.45)" />
          <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
            {props.m().footnote}
          </Text>
        </View>
      )}

      {props.m().status === "pending" ? (
        <View style={{ marginTop: 14, flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Btn onClick={() => props.a.approve(props.m().id)}>{props.m().primary}</Btn>
          <Btn variant="secondary" onClick={() => props.a.decline(props.m().id)}>
            先不
          </Btn>
        </View>
      ) : props.m().status === "approved" ? (
        <Resolved>已由你批准</Resolved>
      ) : (
        <Resolved icon={<Icons name="x" size={15} color="rgba(0,0,0,0.4)" />}>
          已按你的意见搁置
        </Resolved>
      )}
    </Card>
  )
}

function PermissionCard(props: {
  m: () => Extract<Message, { kind: "permission" }>
  bot: Bot
  a: Actions
}) {
  const on = signal<Record<string, boolean>>(
    Object.fromEntries(props.m().apps.map((x) => [x.app, true])),
  )
  const count = () => Object.values(on()).filter(Boolean).length
  const pending = () => props.m().status === "pending"
  return (
    <Card>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <Text style={{ fontSize: 16, fontWeight: "600", letterSpacing: -0.2 }}>
          访问权限
        </Text>
        <If
          when={pending}
          else={
            <If
              when={() => props.m().status === "allowed"}
              else={<Pill tone="gray">暂不连接</Pill>}
            >
              <Pill tone="green">已连接</Pill>
            </If>
          }
        >
          <Pill tone="amber" pulse>
            等你确认
          </Pill>
        </If>
      </View>
      <Text
        style={{
          marginTop: 4,
          fontSize: 15,
          lineHeight: 22.5,
          color: "rgba(0,0,0,0.75)",
        }}
      >
        {props.bot.name} 在自己的电脑上干活。选它能用哪些应用，之后随时可改。
      </Text>
      <View
        style={{
          marginTop: 12,
          borderRadius: 16,
          backgroundColor: "#fff",
          boxShadow: "0 0 0 1px rgba(0,0,0,.05)",
        }}
      >
        {props.m().apps.map(({ app, scope }, i) => {
          // 勾选态当场读 `on()`（信号）与 props；算进 const 会冻在首帧。
          const checked = () => (pending() ? !!on()[app] : (props.m().granted ?? []).includes(app))
          return (
            <View
              onPress={
                pending()
                  ? () => on.update((o) => ({ ...o, [app]: !o[app] }))
                  : undefined
              }
              role={pending() ? "checkbox" : undefined}
              accessibilityState={{ checked: checked() }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                paddingHorizontal: 14,
                paddingVertical: 12,
                borderTopWidth: i === 0 ? 0 : 1,
                borderTopColor: "rgba(0,0,0,0.05)",
              }}
            >
              <AppTile app={app} size={30} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontSize: 14.5, fontWeight: "500" }}>
                  {APPS[app].name}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{ fontSize: 13, color: "rgba(0,0,0,0.5)" }}
                >
                  {scope}
                </Text>
              </View>
              <View
                style={{
                  width: 44,
                  height: 26,
                  flexShrink: 0,
                  borderRadius: 999,
                  backgroundColor: checked() ? "#22A355" : "rgba(0,0,0,0.15)",
                  opacity: pending() ? 1 : 0.6,
                }}
              >
                <View
                  style={{
                    position: "absolute",
                    top: 3,
                    left: checked() ? 21 : 3,
                    width: 20,
                    height: 20,
                    borderRadius: 999,
                    backgroundColor: "#fff",
                    boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
                    transitionProperty: "left",
                    transitionDuration: "150ms",
                  }}
                />
              </View>
            </View>
          )
        })}
      </View>
      <If when={pending}>
        <View style={{ marginTop: 14, flexDirection: "row", gap: 8 }}>
          <Btn
            disabled={() => !count()}
            onClick={() =>
              count() > 0 &&
              props.a.allow(
                props.m().id,
                props.m().apps.filter((x) => on()[x.app]).map((x) => x.app),
              )
            }
          >
            允许 {count()} 个
          </Btn>
          <Btn variant="secondary" onClick={() => props.a.deny(props.m().id)}>
            暂不
          </Btn>
        </View>
      </If>
      <If when={() => !pending()}>
        <If
          when={() => props.m().status === "allowed"}
          else={
            <Resolved icon={<Icons name="x" size={15} color="rgba(0,0,0,0.4)" />}>
              暂时跳过
            </Resolved>
          }
        >
          <Resolved>已连接 {props.m().granted?.length} 个应用</Resolved>
        </If>
      </If>
    </Card>
  )
}

function ReportCard(props: { m: () => Extract<Message, { kind: "report" }> }) {
  return (
    <Card style={{ backgroundColor: "#EFF5EF" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: 999,
            backgroundColor: "#22A355",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icons name="check" size={14} strokeWidth={2.8} color="#fff" />
        </View>
        <Text style={{ fontSize: 13, fontWeight: "500", color: "#1F7A3E" }}>完成</Text>
      </View>
      <Text
        style={{
          marginTop: 8,
          fontSize: 19,
          fontWeight: "600",
          letterSpacing: -0.3,
        }}
      >
        {props.m().title}
      </Text>
      <View style={{ marginTop: 12, flexDirection: "row", gap: 8 }}>
        {props.m().stats.map((s) => (
          <View
            style={{
              flex: 1,
              borderRadius: 14,
              backgroundColor: "rgba(255,255,255,0.8)",
              paddingHorizontal: 12,
              paddingVertical: 10,
              boxShadow: "0 0 0 1px rgba(0,0,0,.04)",
            }}
          >
            <Text
              style={{
                fontSize: 22,
                fontWeight: "600",
                letterSpacing: -0.4,
                lineHeight: 26,
                fontVariant: ["tabular-nums"],
              }}
            >
              {s.value}
            </Text>
            <Text style={{ marginTop: 2, fontSize: 12.5, color: "rgba(0,0,0,0.5)" }}>
              {s.label}
            </Text>
          </View>
        ))}
      </View>
      <View
        style={{
          marginTop: 8,
          borderRadius: 16,
          backgroundColor: "rgba(255,255,255,0.8)",
          paddingHorizontal: 14,
          boxShadow: "0 0 0 1px rgba(0,0,0,.04)",
        }}
      >
        {props.m().rows.map((r, i) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
              paddingVertical: 10,
              borderTopWidth: i === 0 ? 0 : 1,
              borderTopColor: "rgba(0,0,0,0.05)",
            }}
          >
            <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, fontWeight: "500" }}>
              {r.title}
            </Text>
            <Text
              style={{
                flexShrink: 0,
                fontSize: 14,
                color: "rgba(0,0,0,0.5)",
                textAlign: "right",
              }}
            >
              {r.meta}
            </Text>
          </View>
        ))}
      </View>
      {props.m().note && (
        <Text
          style={{
            marginTop: 12,
            fontSize: 14,
            lineHeight: 21,
            color: "rgba(0,0,0,0.6)",
          }}
        >
          {props.m().note}
        </Text>
      )}
    </Card>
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
      <Avatar look={props.bot} members={props.bot.members} size={32} />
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
      {props?.bot && <Avatar look={props.bot} members={props.bot.members} size={32} />}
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
  /** 访问器：消息状态（审批通过 / 拒绝、任务进度）随时在变。 */
  m: () => Message
  bot: Bot
  bots: Bot[]
  a: Actions
}): JSX.Element {
  // 消息的 kind 在生成后固定不变（不会从 approval 变成 user；发生变化的是 status/progress，
  // 由各卡片内部通过 m() 访问器响应）。按 kind 直接分发，避免为每条消息挂载 12 个空 If 响应节点。
  const m = props.m
  const kind = m().kind
  switch (kind) {
    case "user":
      return <UserView m={() => m() as Extract<Message, { kind: "user" }>} a={props.a} />
    case "system":
      return <SystemView m={() => m() as Extract<Message, { kind: "system" }>} />
    case "bot":
      return <BotView m={() => m() as Extract<Message, { kind: "bot" }>} bot={props.bot} bots={props.bots} />
    case "computer":
      return (
        <BotCardRow bot={props.bot}>
          <ComputerCard m={() => m() as Extract<Message, { kind: "computer" }>} bot={props.bot} a={props.a} />
        </BotCardRow>
      )
    case "progress":
      return (
        <BotCardRow bot={props.bot}>
          <ProgressCard m={() => m() as Extract<Message, { kind: "progress" }>} />
        </BotCardRow>
      )
    case "approval":
      return (
        <BotCardRow bot={props.bot}>
          <ApprovalCard m={() => m() as Extract<Message, { kind: "approval" }>} a={props.a} />
        </BotCardRow>
      )
    case "permission":
      return (
        <BotCardRow bot={props.bot}>
          <PermissionCard m={() => m() as Extract<Message, { kind: "permission" }>} bot={props.bot} a={props.a} />
        </BotCardRow>
      )
    case "report":
      return (
        <BotCardRow bot={props.bot}>
          <ReportCard m={() => m() as Extract<Message, { kind: "report" }>} />
        </BotCardRow>
      )
    case "hotels":
      return (
        <BotCardRow bot={props.bot}>
          <HotelsCard m={() => m() as Extract<Message, { kind: "hotels" }>} a={props.a} />
        </BotCardRow>
      )
    case "ride":
      return (
        <BotCardRow bot={props.bot}>
          <RideCard m={() => m() as Extract<Message, { kind: "ride" }>} a={props.a} />
        </BotCardRow>
      )
    case "pr":
      return (
        <BotCardRow bot={props.bot}>
          <PrCard m={() => m() as Extract<Message, { kind: "pr" }>} a={props.a} />
        </BotCardRow>
      )
    case "deploy":
      return (
        <BotCardRow bot={props.bot}>
          <DeployCard m={() => m() as Extract<Message, { kind: "deploy" }>} />
        </BotCardRow>
      )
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
        {props.m().attachment && (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              borderRadius: 16,
              backgroundColor: "#F4F4F1",
              paddingHorizontal: 12,
              paddingVertical: 8,
            }}
          >
            <Icons name="file" size={16} color="rgba(0,0,0,0.5)" />
            <Text style={{ fontSize: 14 }}>{props.m().attachment}</Text>
          </View>
        )}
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
  bots: Bot[]
}) {
  const from = props.m().from ? props.bots.find((b) => b.id === props.m().from) : undefined
  const look = from ?? props.bot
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
      <Avatar look={look} members={props.bot.members} size={32} />
      <View style={{ maxWidth: "78%", alignItems: "flex-start", gap: 4 }}>
        {from && (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingLeft: 4,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.5)" }}>
              {from.name}
            </Text>
          </View>
        )}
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
          {props.m().chips && (
            <View
              style={{
                marginTop: 10,
                marginBottom: 2,
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 6,
              }}
            >
              {props.m().chips!.map((c) => (
                <View
                  style={{
                    height: 28,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    borderRadius: 999,
                    backgroundColor: "#fff",
                    paddingLeft: 6,
                    paddingRight: 10,
                    boxShadow: "0 0 0 1px rgba(0,0,0,.06)",
                  }}
                >
                  <AppTile app={c.app} size={17} />
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: "500",
                      color: c.ok ? "#141414" : "rgba(0,0,0,0.45)",
                    }}
                  >
                    {APPS[c.app].name}
                  </Text>
                  {c.ok ? (
                    <Icons name="check" size={13} strokeWidth={2.6} color="#22A355" />
                  ) : (
                    <View
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: 999,
                        backgroundColor: "#D9640F",
                      }}
                    />
                  )}
                </View>
              ))}
            </View>
          )}
        </View>
        {/* 时间 + 复制（人工指示：助手回复也要有这两样） */}
        <MsgMeta at={() => props.m().sentAt} text={() => props.m().text} />
      </View>
    </View>
  )
}

