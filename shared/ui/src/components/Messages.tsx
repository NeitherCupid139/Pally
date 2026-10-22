// Messages —— 与 apps/design/src/components/Messages.tsx 一一对应。
//
// 已 1:1 移植的消息类型（P0.9 范围）：
//   user · system · bot · computer · progress · approval · permission · report
//
// 未移植（P1 的旅行/研发流程，在 GenUI.tsx 里，见 COMPAT.md）：
//   hotels · ride · pr · deploy —— 当前渲染占位卡，待 GenUI 移植后替换。
//
// 差异：React 的 `useState` → NSH 的 `signal`。

import { Text, View, signal, type JSX } from "nsh"
import type { AppId, Bot, Message } from "../data"
import { APPS, SALES_DRAFTS } from "../data"
import { cn } from "../lib"
import Avatar, { AppTile } from "./Avatar"
import { Icon } from "./Icon"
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
}

/** 视觉骨架：右上角的「Open computer」预览（ComputerScreen 由宿主原生界面提供）。 */
function ComputerPreview({ done }: { done: boolean }) {
  return (
    <View
      style={{
        marginTop: 12,
        height: 150,
        borderRadius: 16,
        overflow: "hidden",
        backgroundColor: done ? "#F1F5F1" : "#EFEFF3",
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
        <Icon name="monitor" size={26} color="rgba(0,0,0,0.28)" />
        <Text style={{ marginTop: 8, fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>
          {done ? "accounts" : "login"}
        </Text>
      </View>
    </View>
  )
}

function ComputerCard({
  m,
  bot,
  a,
}: {
  m: Extract<Message, { kind: "computer" }>
  bot: Bot
  a: Actions
}) {
  const done = m.status === "done"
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
          Computer
        </Text>
        {done ? (
          <Pill tone="green">Signed in</Pill>
        ) : (
          <Pill tone="amber" pulse>
            You're in control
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
        {m.task}
      </Text>
      <View onPress={a.openComputer} accessibilityRole="button">
        <ComputerPreview done={done} />
      </View>
      {done ? (
        <Resolved>
          Handed back to {bot.name} · {m.doneAt}
        </Resolved>
      ) : (
        <View style={{ marginTop: 12, flexDirection: "row", gap: 8 }}>
          <Btn onClick={() => a.takeOver(m.id)}>Take over</Btn>
          <Btn variant="secondary" onClick={() => a.computerDone(m.id)}>
            I'm done
          </Btn>
        </View>
      )}
    </Card>
  )
}

function ProgressCard({ m }: { m: Extract<Message, { kind: "progress" }> }) {
  const doneCount = m.steps.filter((s) => s.state === "done").length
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
          {m.title}
        </Text>
        {m.done ? (
          <Pill tone="green">
            Finished{m.duration ? ` in ${m.duration}` : ""}
          </Pill>
        ) : (
          <Pill tone="blue" pulse>
            {doneCount} of {m.steps.length}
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
            width: `${(doneCount / Math.max(1, m.steps.length)) * 100}%`,
            transitionProperty: "width",
            transitionDuration: "700ms",
            transitionTimingFunction: "cubic-bezier(0.2,0.8,0.2,1)",
          }}
        />
      </View>
      <View style={{ marginTop: 12 }}>
        {m.steps.map((s, i) => (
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
                  <Icon name="check" size={12} strokeWidth={2.8} color="#fff" />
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

/** 进度条里的旋转指示器（设计稿是 `Spinner`，这里避免循环依赖就地实现）。 */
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

function DraftView({
  d,
  compact,
}: {
  d: (typeof SALES_DRAFTS)[number]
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
        <AppTile app={d.channel === "email" ? "gmail" : "linkedin"} size={16} />
        <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.5)" }}>
          To {d.to} · {d.company}
        </Text>
      </View>
      {d.subject && (
        <Text
          style={{
            marginTop: 8,
            fontSize: 14.5,
            fontWeight: "600",
            letterSpacing: -0.2,
          }}
        >
          {d.subject}
        </Text>
      )}
      <Text
        numberOfLines={compact ? 3 : undefined}
        style={{
          marginTop: 4,
          fontSize: 14,
          lineHeight: 21,
          color: "rgba(0,0,0,0.7)",
        }}
      >
        {d.body}
      </Text>
    </View>
  )
}

function ApprovalCard({
  m,
  a,
}: {
  m: Extract<Message, { kind: "approval" }>
  a: Actions
}) {
  const open = signal(false)
  const drafts = m.drafts ?? []
  const shown = open() ? drafts : drafts.slice(0, 1)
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
          Approval
        </Text>
        {m.status === "pending" && (
          <Pill tone="amber" pulse>
            Needs your OK
          </Pill>
        )}
        {m.status === "approved" && <Pill tone="green">Approved</Pill>}
        {m.status === "declined" && <Pill tone="gray">On hold</Pill>}
      </View>
      <Text
        style={{
          marginTop: 4,
          fontSize: 17,
          fontWeight: "600",
          letterSpacing: -0.3,
        }}
      >
        {m.title}
      </Text>
      <Text
        style={{
          marginTop: 4,
          fontSize: 15,
          lineHeight: 22.5,
          color: "rgba(0,0,0,0.75)",
        }}
      >
        {m.body}
      </Text>

      {m.details && (
        <View
          style={{
            marginTop: 12,
            borderRadius: 16,
            backgroundColor: "#fff",
            paddingHorizontal: 14,
            boxShadow: "0 0 0 1px rgba(0,0,0,.05)",
          }}
        >
          {m.details.map((d, i) => (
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
          {shown.map((d, i) => (
            <DraftView d={d} compact={!open()} />
          ))}
          <View
            onPress={() => open.update((o) => !o)}
            accessibilityRole="button"
            style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 4 }}
          >
            <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.55)" }}>
              {open()
                ? "Show less"
                : `Show ${drafts.length - 1} more of ${m.total ?? drafts.length}`}
            </Text>
            <View
              style={{
                transform: open() ? [{ rotate: "180deg" }] : undefined,
              }}
            >
              <Icon name="chevronDown" size={15} color="rgba(0,0,0,0.55)" />
            </View>
          </View>
        </View>
      )}

      {m.footnote && (
        <View
          style={{ marginTop: 8, flexDirection: "row", alignItems: "center", gap: 6 }}
        >
          <Icon name="shield" size={14} color="rgba(0,0,0,0.45)" />
          <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
            {m.footnote}
          </Text>
        </View>
      )}

      {m.status === "pending" ? (
        <View style={{ marginTop: 14, flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Btn onClick={() => a.approve(m.id)}>{m.primary}</Btn>
          <Btn variant="secondary" onClick={() => a.decline(m.id)}>
            Not yet
          </Btn>
        </View>
      ) : m.status === "approved" ? (
        <Resolved>Approved by you</Resolved>
      ) : (
        <Resolved icon={<Icon name="x" size={15} color="rgba(0,0,0,0.4)" />}>
          Held for changes
        </Resolved>
      )}
    </Card>
  )
}

function PermissionCard({
  m,
  bot,
  a,
}: {
  m: Extract<Message, { kind: "permission" }>
  bot: Bot
  a: Actions
}) {
  const on = signal<Record<string, boolean>>(
    Object.fromEntries(m.apps.map((x) => [x.app, true])),
  )
  const count = Object.values(on()).filter(Boolean).length
  const pending = m.status === "pending"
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
          Access
        </Text>
        {pending ? (
          <Pill tone="amber" pulse>
            Needs your OK
          </Pill>
        ) : m.status === "allowed" ? (
          <Pill tone="green">Connected</Pill>
        ) : (
          <Pill tone="gray">Not now</Pill>
        )}
      </View>
      <Text
        style={{
          marginTop: 4,
          fontSize: 15,
          lineHeight: 22.5,
          color: "rgba(0,0,0,0.75)",
        }}
      >
        {bot.name} works on its own computer. Choose what it can use. You can
        change this anytime.
      </Text>
      <View
        style={{
          marginTop: 12,
          borderRadius: 16,
          backgroundColor: "#fff",
          boxShadow: "0 0 0 1px rgba(0,0,0,.05)",
        }}
      >
        {m.apps.map(({ app, scope }, i) => {
          const checked = pending ? !!on()[app] : (m.granted ?? []).includes(app)
          return (
            <View
              onPress={
                pending
                  ? () => on.update((o) => ({ ...o, [app]: !o[app] }))
                  : undefined
              }
              accessibilityRole={pending ? "checkbox" : undefined}
              accessibilityState={{ checked }}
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
                  backgroundColor: checked ? "#22A355" : "rgba(0,0,0,0.15)",
                  opacity: pending ? 1 : 0.6,
                }}
              >
                <View
                  style={{
                    position: "absolute",
                    top: 3,
                    left: checked ? 21 : 3,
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
      {pending ? (
        <View style={{ marginTop: 14, flexDirection: "row", gap: 8 }}>
          <Btn
            disabled={!count}
            onClick={() =>
              count > 0 &&
              a.allow(
                m.id,
                m.apps.filter((x) => on()[x.app]).map((x) => x.app),
              )
            }
          >
            Allow {count}
          </Btn>
          <Btn variant="secondary" onClick={() => a.deny(m.id)}>
            Not now
          </Btn>
        </View>
      ) : m.status === "allowed" ? (
        <Resolved>{m.granted?.length} apps connected</Resolved>
      ) : (
        <Resolved icon={<Icon name="x" size={15} color="rgba(0,0,0,0.4)" />}>
          Skipped for now
        </Resolved>
      )}
    </Card>
  )
}

function ReportCard({ m }: { m: Extract<Message, { kind: "report" }> }) {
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
          <Icon name="check" size={14} strokeWidth={2.8} color="#fff" />
        </View>
        <Text style={{ fontSize: 13, fontWeight: "500", color: "#1F7A3E" }}>Done</Text>
      </View>
      <Text
        style={{
          marginTop: 8,
          fontSize: 19,
          fontWeight: "600",
          letterSpacing: -0.3,
        }}
      >
        {m.title}
      </Text>
      <View style={{ marginTop: 12, flexDirection: "row", gap: 8 }}>
        {m.stats.map((s) => (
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
        {m.rows.map((r, i) => (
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
      {m.note && (
        <Text
          style={{
            marginTop: 12,
            fontSize: 14,
            lineHeight: 21,
            color: "rgba(0,0,0,0.6)",
          }}
        >
          {m.note}
        </Text>
      )}
    </Card>
  )
}

/** P1 流程卡（hotels/ride/pr/deploy）的占位：GenUI 移植后替换。 */
function PendingGenUI({ kind }: { kind: string }) {
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon name="sparkle" size={16} color="rgba(0,0,0,0.45)" />
        <Text style={{ fontSize: 13.5, color: "rgba(0,0,0,0.5)" }}>
          {kind} 卡片待移植（GenUI.tsx · P1 范围）
        </Text>
      </View>
    </Card>
  )
}

/** 「正在输入」三点（设计稿的 `.anim-typing`）。 */
export function Typing() {
  return (
    <View
      style={{
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        borderRadius: 22,
        backgroundColor: "#F4F4F1",
        paddingHorizontal: 16,
        paddingVertical: 15,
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
  )
}

export default function MessageView({
  m,
  bot,
  bots,
  a,
}: {
  m: Message
  bot: Bot
  bots: Bot[]
  a: Actions
}): JSX.Element {
  switch (m.kind) {
    case "user":
      return (
        <View style={{ alignItems: "flex-end", gap: 6 }}>
          {m.attachment && (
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
              <Icon name="file" size={16} color="rgba(0,0,0,0.5)" />
              <Text style={{ fontSize: 14 }}>{m.attachment}</Text>
            </View>
          )}
          {m.text && (
            <View
              style={{
                maxWidth: 520,
                borderRadius: 22,
                backgroundColor: "#141414",
                paddingHorizontal: 16,
                paddingVertical: 10,
              }}
            >
              <Text style={{ fontSize: 15, lineHeight: 22.5, color: "#fff" }}>
                {m.text}
              </Text>
            </View>
          )}
        </View>
      )
    case "system":
      return (
        <View style={{ paddingVertical: 12, alignItems: "center" }}>
          <Text style={{ fontSize: 13.5, color: "rgba(0,0,0,0.45)" }}>{m.text}</Text>
        </View>
      )
    case "bot": {
      const from = m.from ? bots.find((b) => b.id === m.from) : undefined
      return (
        <View style={{ alignItems: "flex-start", gap: 6 }}>
          {from && (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingLeft: 4,
              }}
            >
              <Avatar look={from} size={16} />
              <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.5)" }}>
                {from.name}
              </Text>
            </View>
          )}
          <View
            style={{
              maxWidth: 560,
              borderRadius: 22,
              backgroundColor: "#F4F4F1",
              paddingHorizontal: 16,
              paddingVertical: 10,
            }}
          >
            <Text style={{ fontSize: 15, lineHeight: 22.5, color: "rgba(0,0,0,0.9)" }}>
              {m.text}
            </Text>
            {m.chips && (
              <View
                style={{
                  marginTop: 10,
                  marginBottom: 2,
                  flexDirection: "row",
                  flexWrap: "wrap",
                  gap: 6,
                }}
              >
                {m.chips.map((c) => (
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
                      <Icon name="check" size={13} strokeWidth={2.6} color="#22A355" />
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
        </View>
      )
    }
    case "computer":
      return <ComputerCard m={m} bot={bot} a={a} />
    case "progress":
      return <ProgressCard m={m} />
    case "approval":
      return <ApprovalCard m={m} a={a} />
    case "permission":
      return <PermissionCard m={m} bot={bot} a={a} />
    case "report":
      return <ReportCard m={m} />
    case "hotels":
    case "ride":
    case "pr":
    case "deploy":
      return <PendingGenUI kind={m.kind} />
  }
}

export { cn }