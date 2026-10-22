// Tasks / TabBar —— 与 apps/design/src/components/Tasks.tsx 一一对应。
//
// 差异（记入 COMPAT.md）：
// - `bots/nav/span` → `View`；`key=` → `<Each>` 的 `key`；
// - `md:hidden` 用 `isWide()` 判断（NSH 无媒体查询类，用响应式 `windowSize()`）。

import { Scroll, Text, View } from "nsh"
import { bridgeCommand, liveApprovals, liveTasks, type LiveTask } from "../bridge"
import type { Bot } from "../data"
import { cn, useIsDesktop } from "../lib"
import Avatar from "./Avatar"
import { Icon, Spinner } from "./Icon"

type Kind = "needs" | "working" | "done"

export interface Task {
  bot: Bot
  kind: Kind
  title: string
  detail: string
  progress?: number
}

export function deriveTasks(
  bots: Bot[],
  typing: Record<string, boolean>,
): Task[] {
  const out: Task[] = []
  for (const bot of bots) {
    for (const m of bot.messages) {
      if (m.kind === "computer" && m.status === "control")
        out.push({
          bot,
          kind: "needs",
          title: "Sign in to Salesforce",
          detail: "Take over its computer to sign in",
        })
      if (m.kind === "approval" && m.status === "pending")
        out.push({
          bot,
          kind: "needs",
          title: m.title,
          detail: "Waiting for your approval",
        })
      if (m.kind === "permission" && m.status === "pending")
        out.push({
          bot,
          kind: "needs",
          title: "Allow access to apps",
          detail: `${m.apps.length} apps requested`,
        })
      if (m.kind === "progress" && !m.done) {
        const d = m.steps.filter((s) => s.state === "done").length
        const cur = m.steps.find((s) => s.state === "running")
        out.push({
          bot,
          kind: "working",
          title: m.title,
          detail: cur ? cur.label : `${d} of ${m.steps.length} steps`,
          progress: d / m.steps.length,
        })
      }
      if (m.kind === "report")
        out.push({
          bot,
          kind: "done",
          title: m.title,
          detail: m.stats.map((s) => `${s.value} ${s.label.toLowerCase()}`).join(" · "),
        })
      if (m.kind === "hotels") {
        const h = m.options.find((o) => o.id === m.picked)
        out.push(
          m.status === "choosing"
            ? {
                bot,
                kind: "needs",
                title: `Pick a hotel in ${m.city}`,
                detail: `${m.options.length} options · ${m.dates}`,
              }
            : {
                bot,
                kind: "done",
                title: `${h?.name ?? "Hotel"} booked`,
                detail: `${m.dates} · ${m.nights} nights`,
              },
        )
      }
      if (m.kind === "ride")
        out.push(
          m.status === "choosing"
            ? {
                bot,
                kind: "needs",
                title: "Confirm your airport pickup",
                detail: `KIX → ${m.to.name}`,
              }
            : { bot, kind: "done", title: "Airport pickup scheduled", detail: m.when },
        )
      if (m.kind === "pr")
        out.push(
          m.status === "open"
            ? { bot, kind: "needs", title: `Merge PR #${m.number}`, detail: m.title }
            : { bot, kind: "done", title: `Merged PR #${m.number}`, detail: m.title },
        )
      if (m.kind === "deploy")
        out.push(
          m.live
            ? {
                bot,
                kind: "done",
                title: `${m.worker} is live`,
                detail: m.metrics?.map((x) => `${x.label} ${x.value}`).join(" · ") ?? "",
              }
            : {
                bot,
                kind: "working",
                title: `Deploying ${m.worker}`,
                detail: `Cloudflare Workers · ${
                  ["Building", "Uploading", "Rolling out", "Going live"][m.stage]
                }`,
                progress: (m.stage + (m.stage === 2 ? m.rollout / 100 : 0.5)) / 4,
              },
        )
    }
    if (typing[bot.id] && !out.some((t) => t.bot.id === bot.id && t.kind === "working"))
      out.push({
        bot,
        kind: "working",
        title: "Working on your request",
        detail: "Thinking…",
      })
  }
  return out
}

function Section({
  title,
  count,
  children,
}: {
  title: string
  count: number
  children: import("nsh").JSX.Element
}) {
  return (
    <View style={{ marginTop: 28 }}>
      <View style={{ marginBottom: 8, flexDirection: "row", alignItems: "baseline", gap: 8, paddingHorizontal: 4 }}>
        <Text style={{ fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
          {title}
        </Text>
        <Text
          style={{
            fontSize: 13,
            color: "rgba(0,0,0,0.3)",
            fontVariant: ["tabular-nums"],
          }}
        >
          {count}
        </Text>
      </View>
      <View style={{ gap: 8 }}>{children}</View>
    </View>
  )
}

export default function TasksPage({
  bots,
  typing,
  onOpen,
}: {
  bots: Bot[]
  typing: Record<string, boolean>
  onOpen: (botId: string) => void
}) {
  const tasks = deriveTasks(bots, typing)
  const by = (k: Kind) => tasks.filter((t) => t.kind === k)
  const needs = by("needs")
  const working = by("working")
  /** 设计稿：已完成的倒序（最近完成的排前面）。 */
  const done = [...by("done")].reverse()
  const wide = useIsDesktop()

  // 设计稿里 Tasks 是「移动端专用」页（`md:hidden`）。
  if (wide) return null

  const card = (t: Task) => (
    <View
      onPress={() => onOpen(t.bot.id)}
      accessibilityRole="button"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderRadius: 20,
        padding: 14,
        backgroundColor:
          t.kind === "needs" ? "#FBEFE4" : t.kind === "done" ? "#EFF5EF" : "#F4F4F1",
      }}
    >
      <Avatar look={t.bot} members={t.bot.members} size={42} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
          {t.bot.name}
        </Text>
        <Text
          numberOfLines={1}
          style={{ marginTop: 1, fontSize: 15.5, fontWeight: "500", letterSpacing: -0.16 }}
        >
          {t.title}
        </Text>
        <Text numberOfLines={1} style={{ marginTop: 2, fontSize: 13.5, color: "rgba(0,0,0,0.5)" }}>
          {t.detail}
        </Text>
        {t.progress !== undefined && (
          <View
            style={{
              marginTop: 8,
              height: 4,
              borderRadius: 999,
              backgroundColor: "rgba(0,0,0,0.07)",
              overflow: "hidden",
            }}
          >
            <View
              style={{
                height: 4,
                borderRadius: 999,
                backgroundColor: "#141414",
                width: `${Math.max(6, t.progress * 100)}%`,
                transitionProperty: "all",
                transitionDuration: "700ms",
              }}
            />
          </View>
        )}
      </View>
      {t.kind === "needs" ? (
        <View
          style={{
            flexShrink: 0,
            borderRadius: 999,
            backgroundColor: "#141414",
            paddingHorizontal: 14,
            paddingVertical: 8,
          }}
        >
          <Text style={{ fontSize: 13.5, fontWeight: "500", color: "#fff" }}>Review</Text>
        </View>
      ) : t.kind === "working" ? (
        <Spinner size={18} color="#2F6BEA" />
      ) : (
        <View
          style={{
            width: 24,
            height: 24,
            flexShrink: 0,
            borderRadius: 999,
            backgroundColor: "#22A355",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="check" size={13} strokeWidth={2.8} color="#fff" />
        </View>
      )}
    </View>
  )

  return (
    <Scroll
      style={{ flex: 1, minWidth: 0, backgroundColor: "#fff" }}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 96 }}
    >
      <Text
        style={{
          paddingHorizontal: 4,
          paddingTop: 18,
          fontSize: 34,
          fontWeight: "600",
          lineHeight: 38,
          letterSpacing: -0.68,
        }}
      >
        Tasks
      </Text>
      <Text style={{ marginTop: 2, paddingHorizontal: 4, fontSize: 14.5, color: "rgba(0,0,0,0.45)" }}>
        {needs.length ? `${needs.length} waiting on you` : "Nothing waiting on you"} ·{" "}
        {working.length} in progress
      </Text>

      {liveTasks().length > 0 && (
        <Section title="本机任务（pally CLI）" count={liveTasks().length}>
          <Each of={liveTasks()} key={(t: LiveTask) => t.id}>
            {(t: import("nsh").Accessor<LiveTask>) => {
              const approval = liveApprovals().find((a) => a.task_id === t().id)
              return (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    borderRadius: 20,
                    padding: 14,
                    backgroundColor:
                      t().state === "waiting_approval"
                        ? "#FBEFE4"
                        : t().state === "succeeded" || t().state === "failed" || t().state === "rejected"
                          ? "#EFF5EF"
                          : "#F4F4F1",
                  }}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
                      {t().state}
                    </Text>
                    <Text numberOfLines={1} style={{ marginTop: 1, fontSize: 15.5, fontWeight: "500", letterSpacing: -0.16 }}>
                      {t().title}
                    </Text>
                  </View>
                  {approval ? (
                    <View
                      onPress={() => bridgeCommand("decideApproval", { id: approval.id })}
                      accessibilityRole="button"
                      style={{
                        flexShrink: 0,
                        borderRadius: 999,
                        backgroundColor: "#141414",
                        paddingHorizontal: 14,
                        paddingVertical: 8,
                      }}
                    >
                      <Text style={{ fontSize: 13.5, fontWeight: "500", color: "#fff" }}>
                        审批 {approval.risk}
                      </Text>
                    </View>
                  ) : t().needs_human ? (
                    <Spinner size={18} color="#2F6BEA" />
                  ) : null}
                </View>
              )
            }}
          </Each>
        </Section>
      )}

      <Section title="Needs you" count={needs.length}>
        {needs.length ? (
          <Each of={needs} key={(t: Task) => `${t.bot.id}-${t.title}`}>
            {(t: import("nsh").Accessor<Task>) => card(t())}
          </Each>
        ) : (
          <View
            style={{
              borderRadius: 20,
              backgroundColor: "#F4F4F1",
              paddingHorizontal: 16,
              paddingVertical: 24,
            }}
          >
            <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.45)", textAlign: "center" }}>
              You're all caught up. Bots will ask here when they need a sign-in or
              an OK.
            </Text>
          </View>
        )}
      </Section>

      {working.length > 0 && (
        <Section title="In progress" count={working.length}>
          <Each of={working} key={(t: Task) => `${t.bot.id}-${t.title}`}>
            {(t: import("nsh").Accessor<Task>) => card(t())}
          </Each>
        </Section>
      )}

      <Section title="Done" count={done.length}>
        <Each of={done} key={(t: Task) => `${t.bot.id}-${t.title}`}>
          {(t: import("nsh").Accessor<Task>) => card(t())}
        </Each>
      </Section>
    </Scroll>
  )
}

export type Tab = "home" | "bots" | "tasks" | "settings"

/** 底部标签栏（移动端的 `TabBar`）。 */
export function TabBar({
  tab,
  onChange,
  unread,
  needs,
}: {
  tab: Tab
  onChange: (t: Tab) => void
  unread: number
  needs: number
}) {
  const wide = useIsDesktop()
  if (wide) return null
  const items: [Tab, string, "home" | "chat" | "tasks" | "settings", number][] = [
    ["home", "Home", "home", 0],
    ["bots", "Bots", "chat", unread],
    ["tasks", "Tasks", "tasks", needs],
    ["settings", "Settings", "settings", 0],
  ]
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 30,
        borderTopWidth: 1,
        borderTopColor: "rgba(0,0,0,0.07)",
        backgroundColor: "rgba(255,255,255,0.85)",
        backdropFilter: "blur(20px) saturate(150%)",
      }}
    >
      <View style={{ height: 58, flexDirection: "row" }}>
        {items.map(([id, label, icon, badge]) => {
          const active = tab === id
          return (
            <View
              onPress={() => onChange(id)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                gap: 3,
              }}
            >
              <View style={{ position: "relative" }}>
                <Icon
                  name={icon}
                  size={25}
                  strokeWidth={active ? 2.1 : 1.8}
                  color={active ? "#141414" : "rgba(0,0,0,0.35)"}
                />
                {badge > 0 && (
                  <View
                    style={{
                      position: "absolute",
                      right: -10,
                      top: -4,
                      height: 18,
                      minWidth: 18,
                      borderRadius: 999,
                      backgroundColor: "#FF3B30",
                      paddingHorizontal: 4,
                      alignItems: "center",
                      justifyContent: "center",
                      borderWidth: 2,
                      borderColor: "#fff",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "600",
                        color: "#fff",
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {badge}
                    </Text>
                  </View>
                )}
              </View>
              <Text
                style={{
                  fontSize: 11,
                  letterSpacing: -0.11,
                  fontWeight: active ? "600" : "500",
                  color: active ? "#141414" : "rgba(0,0,0,0.35)",
                }}
              >
                {label}
              </Text>
            </View>
          )
        })}
      </View>
    </View>
  )
}

export { cn }