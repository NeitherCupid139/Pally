// Tasks / TabBar —— 任务页（需你 / 进行中 / 已完成三段）+ 底部标签栏。
//
// 平台差异（编号见 COMPAT.md）：
// - 列表用 `<Each>` 的 `key`；
// - 宽屏判断用 `isWide()`（无媒体查询类，靠响应式 `windowSize()`，C-9）。
// - 「本机任务」段的数据只来自宿主桥，CLI 不在时整段不显示（C-25）。

import { computed, Text, View } from "nsh"
import { StyledButton } from "../../../../apps/gallery/src/kit"
import { ScrollShadow } from "../../../../apps/gallery/src/kit-controls"
import { bridgeCommand, liveApprovals, liveTasks, type LiveTask } from "../bridge"
import type { Bot } from "../data"
import { useIsDesktop } from "../lib"
import Avatar from "./Avatar"
import { Icons, type IconsName } from "../../../components/src/Icons"
import { Spinner } from "./Spinner"

type Kind = "needs" | "working" | "done"

export interface Task {
  bot: Bot
  kind: Kind
  title: string
  detail: string
  progress?: number
}

/** 本机 `pally` 任务的展示外观：它们没有对应的 bot 会话，用一个中性身份。 */
export const CLI_BOT: Bot = {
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
export function cliTasks(tasks: { id: string; title: string; state: string; needs_human: boolean }[]): Task[] {
  return tasks.map((t) => {
    const meta = CLI_KIND[t.needs_human ? "waiting_approval" : t.state] ?? {
      kind: "working" as const,
      detail: t.state,
    }
    const cleanTitle = t.title.startsWith("bot:")
      ? t.title.split(":").slice(2).join(":")
      : t.title
    return {
      bot: CLI_BOT,
      kind: meta.kind,
      title: cleanTitle || "(未命名任务)",
      detail: meta.detail,
    }
  })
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
          title: "登录 Salesforce",
          detail: "接管它的电脑完成登录",
        })
      if (m.kind === "approval" && m.status === "pending")
        out.push({
          bot,
          kind: "needs",
          title: m.title,
          detail: "等你的批准",
        })
      if (m.kind === "permission" && m.status === "pending")
        out.push({
          bot,
          kind: "needs",
          title: "允许访问应用",
          detail: `申请了 ${m.apps.length} 个应用`,
        })
      if (m.kind === "progress" && !m.done) {
        const d = m.steps.filter((s) => s.state === "done").length
        const cur = m.steps.find((s) => s.state === "running")
        out.push({
          bot,
          kind: "working",
          title: m.title,
          detail: cur ? cur.label : `${d} / ${m.steps.length} 步`,
          progress: d / m.steps.length,
        })
      }
      if (m.kind === "report")
        out.push({
          bot,
          kind: "done",
          title: m.title,
          detail: m.stats.map((s) => `${s.value} ${s.label}`).join(" · "),
        })
      if (m.kind === "hotels") {
        const h = m.options.find((o) => o.id === m.picked)
        out.push(
          m.status === "choosing"
            ? {
                bot,
                kind: "needs",
                title: `挑一家 ${m.city} 的酒店`,
                detail: `${m.options.length} 个候选 · ${m.dates}`,
              }
            : {
                bot,
                kind: "done",
                title: `已订好 ${h?.name ?? "酒店"}`,
                detail: `${m.dates} · ${m.nights} 晚`,
              },
        )
      }
      if (m.kind === "ride")
        out.push(
          m.status === "choosing"
            ? {
                bot,
                kind: "needs",
                title: "确认机场接机",
                detail: `KIX → ${m.to.name}`,
              }
            : { bot, kind: "done", title: "机场接机已预约", detail: m.when },
        )
      if (m.kind === "pr")
        out.push(
          m.status === "open"
            ? { bot, kind: "needs", title: `合并 PR #${m.number}`, detail: m.title }
            : { bot, kind: "done", title: `已合并 PR #${m.number}`, detail: m.title },
        )
      if (m.kind === "deploy")
        out.push(
          m.live
            ? {
                bot,
                kind: "done",
                title: `${m.worker} 已上线`,
                detail: m.metrics?.map((x) => `${x.label} ${x.value}`).join(" · ") ?? "",
              }
            : {
                bot,
                kind: "working",
                title: `正在部署 ${m.worker}`,
                detail: `Cloudflare Workers · ${
                  ["构建中", "上传中", "灰度中", "即将上线"][m.stage]
                }`,
                progress: (m.stage + (m.stage === 2 ? m.rollout / 100 : 0.5)) / 4,
              },
        )
    }
    if (typing[bot.id] && !out.some((t) => t.bot.id === bot.id && t.kind === "working"))
      out.push({
        bot,
        kind: "working",
        title: "正在处理你的请求",
        detail: "思考中…",
      })
  }
  return out
}

function Section(props: {
  title: string
  count: number
  children: import("nsh").JSX.Element
}) {
  return (
    <View style={{ marginTop: 28 }}>
      <View style={{ marginBottom: 8, flexDirection: "row", alignItems: "baseline", gap: 8, paddingHorizontal: 4 }}>
        <Text style={{ fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
          {props.title}
        </Text>
        <Text
          style={{
            fontSize: 13,
            color: "rgba(0,0,0,0.3)",
            fontVariant: ["tabular-nums"],
          }}
        >
          {props.count}
        </Text>
      </View>
      <View style={{ gap: 8 }}>{props.children}</View>
    </View>
  )
}

export default function TasksPage(props: {
  /** 数据一律走访问器（COMPAT C-28）。 */
  bots: () => Bot[]
  typing: () => Record<string, boolean>
  tasks?: () => Task[]
  onOpen: (botId: string) => void
}) {
  // NSH：props 不能解构（解构即快照），派生值写成 accessor（COMPAT C-28）。
  // 一次遍历分三桶（优先直接使用 App 层已算好的 derivedTasks，C-47）。
  const buckets = computed(() => {
    const needs: Task[] = []
    const working: Task[] = []
    const done: Task[] = []
    const all = props.tasks ? props.tasks() : deriveTasks(props.bots(), props.typing())
    for (const t of all) {
      if (t.kind === "needs") needs.push(t)
      else if (t.kind === "working") working.push(t)
      else done.push(t)
    }
    done.reverse()
    return { needs, working, done }
  })
  const needs = () => buckets().needs
  const working = () => buckets().working
  /** 已完成的倒序（最近完成的排前面）。 */
  const done = () => buckets().done
  const isDesktop = useIsDesktop

  const card = (t: Task) => (
    <View
      onPress={() => props.onOpen(t.bot.id)}
      role="button"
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
          <Text style={{ fontSize: 13.5, fontWeight: "500", color: "#fff" }}>去处理</Text>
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
          <Icons name="check" size={13} strokeWidth={2.8} color="#fff" />
        </View>
      )}
    </View>
  )

  return (
    <If when={() => !isDesktop()}>
      <ScrollShadow
        style={{ flex: 1, minWidth: 0, backgroundColor: "#fff" }}
        contentStyle={{ paddingHorizontal: 16, paddingBottom: 96 }}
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
        任务
      </Text>
      <Text style={{ marginTop: 2, paddingHorizontal: 4, fontSize: 14.5, color: "rgba(0,0,0,0.45)" }}>
        {needs().length ? `${needs().length} 件等你处理` : "没有等你处理的"} ·{" "}
        {working().length} 件进行中
      </Text>

      {liveTasks().length > 0 && (
        <Section title="本机任务（pally CLI）" count={liveTasks().length}>
          <Each of={liveTasks()} key={(t: LiveTask) => t.id}>
            {(t: import("nsh").Accessor<LiveTask>) => {
              // 审批行**当场读**：算进 const 就是挂载快照（COMPAT C-28）。
              const approval = () => liveApprovals().find((a) => a.task_id === t().id)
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
                  <If
                    when={approval()}
                    else={
                      <If when={t().needs_human}>
                        <Spinner size={18} color="#2F6BEA" />
                      </If>
                    }
                  >
                    <StyledButton
                      label={`审批 ${approval()!.risk}`}
                      variant={0}
                      size="sm"
                      onPress={() => bridgeCommand("decideApproval", { id: approval()!.id })}
                    />
                  </If>
                </View>
              )
            }}
          </Each>
        </Section>
      )}

      <Section title="等你处理" count={needs().length}>
        {needs().length ? (
          <Each of={needs()} key={(t: Task) => `${t.bot.id}-${t.title}`}>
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
              一切妥当。bot 需要登录或确认时会在这里找你。
            </Text>
          </View>
        )}
      </Section>

      {working().length > 0 && (
        <Section title="进行中" count={working().length}>
          <Each of={working()} key={(t: Task) => `${t.bot.id}-${t.title}`}>
            {(t: import("nsh").Accessor<Task>) => card(t())}
          </Each>
        </Section>
      )}

      <Section title="已完成" count={done().length}>
        <Each of={done()} key={(t: Task) => `${t.bot.id}-${t.title}`}>
          {(t: import("nsh").Accessor<Task>) => card(t())}
        </Each>
      </Section>
      </ScrollShadow>
    </If>
  )
}

export type Tab = "home" | "bots" | "tasks" | "settings"

/** 底部标签栏（移动端的 `TabBar`）。 */
export function TabBar(props: {
  /** 访问器：按下标签是 tab 信号在变，值传进来会在挂载时定死（COMPAT C-28）。 */
  tab: () => Tab
  onChange: (t: Tab) => void
  unread: () => number
  needs: () => number
}) {
  const isDesktop = useIsDesktop
  const badge = (id: Tab) => (id === "bots" ? props.unread() : id === "tasks" ? props.needs() : 0)
  const items: [Tab, string, IconsName][] = [
    ["home", "主页", "house"],
    ["bots", "助理", "message-circle"],
    ["tasks", "任务", "list-checks"],
    ["settings", "设置", "settings"],
  ]
  return (
    <If when={() => !isDesktop()}>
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
        {items.map(([id, label, icon]) => {
          // 选中态一律**当场读** `props.tab()`（写进 const 就是挂载快照）。
          return (
            <View
              onPress={() => props.onChange(id)}
              role="button"
              accessibilityState={{ selected: props.tab() === id }}
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                gap: 3,
              }}
            >
              <View style={{ position: "relative" }}>
                <Icons
                  name={icon}
                  size={25}
                  strokeWidth={props.tab() === id ? 2.1 : 1.8}
                  color={props.tab() === id ? "#141414" : "rgba(0,0,0,0.35)"}
                />
                {badge(id) > 0 && (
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
                      {badge(id)}
                    </Text>
                  </View>
                )}
              </View>
              <Text
                style={{
                  fontSize: 11,
                  letterSpacing: -0.11,
                  fontWeight: props.tab() === id ? "600" : "500",
                  color: props.tab() === id ? "#141414" : "rgba(0,0,0,0.35)",
                }}
              >
                {label}
              </Text>
            </View>
          )
        })}
      </View>
    </View>
    </If>
  )
}

