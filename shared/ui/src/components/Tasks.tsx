// Tasks / TabBar —— 任务页（需你 / 进行中 / 已完成三段）+ 底部标签栏。
//
// 平台差异（编号见 COMPAT.md）：
// - 列表用 `<Each>` 的 `key`；
// - 宽屏判断用 `isWide()`（无媒体查询类，靠响应式 `windowSize()`，C-9）。
// - 「本机任务」段的数据只来自宿主桥，CLI 不在时整段不显示（C-25）。

import { computed, signal, Text, View } from "nsh"
import { StyledButton } from "../../../components/src/kit/kit"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import {
  bridgeCommand,
  liveApprovals,
  liveFedInbox,
  liveFedPeers,
  liveFedRules,
  liveSuggestions,
  liveTasks,
  suggestionsMergeDigest,
  type LiveSuggestion,
  type LiveTask,
} from "../bridge"
import type { Bot } from "../data"
import { useIsDesktop } from "../lib"
import Avatar from "./Avatar"
import { Icons } from "../../../components/src/Icons"
import { Spinner } from "./Spinner"
import TaskDetailSheet from "./TaskDetailSheet"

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

/** 桥任务标题前缀 `bot:<id>:<text>` 的安全解析：只切前两刀，
 *  后续 prompt / 摘要里出现冒号不会把 botId 截断。
 *  `[steer]` 是 UI 排队条的旧标记，保留识别。 */
export function parseCliTaskTitle(title: string): { botId: string | null; steer: boolean; text: string } {
  if (!title.startsWith("bot:")) return { botId: null, steer: false, text: title }
  const rest = title.slice(4)
  const i = rest.indexOf(":")
  if (i < 0) return { botId: rest || null, steer: false, text: "" }
  const botId = rest.slice(0, i)
  let text = rest.slice(i + 1)
  let steer = false
  if (text.startsWith("[steer]:")) {
    steer = true
    text = text.slice(8)
  } else if (text === "[steer]") {
    steer = true
    text = ""
  }
  return { botId: botId || null, steer, text }
}

/** 本机任务 → 看板行（`liveTasks` 是宿主推来的真实快照）。
 *  `findBot` 按 `bot:<id>` 前缀回查真实助理：任务卡显示助理名而不是
 *  统一的中性身份「本机 pally」，看板卡也能点进对应会话。 */
export function cliTasks(
  tasks: { id: string; title: string; state: string; needs_human: boolean }[],
  findBot?: (id: string) => Bot | undefined,
): Task[] {
  return tasks.map((t) => {
    const meta = CLI_KIND[t.needs_human ? "waiting_approval" : t.state] ?? {
      kind: "working" as const,
      detail: t.state,
    }
    const parsed = parseCliTaskTitle(t.title)
    return {
      bot: (parsed.botId && findBot?.(parsed.botId)) || CLI_BOT,
      kind: meta.kind,
      title: parsed.text || "(未命名任务)",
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

/**
 * 摘要合并（P1.5 `merge_digest`）：同 source 只保留最新一条建议，
 * detail 前缀其余条数（"另有 N 条…"）。展示层合并——数据与语义不变。
 */
const digestSuggestions = computed<LiveSuggestion[]>(() => {
  const all = liveSuggestions()
  const bySource = new Map<string, LiveSuggestion>()
  for (const g of all) {
    const prev = bySource.get(g.source)
    bySource.set(g.source, !prev || g.created_at > prev.created_at ? g : prev)
  }
  return [...bySource.values()].map((g) => {
    const count = all.filter((x) => x.source === g.source).length
    return count > 1 ? { ...g, detail: `（${count - 1} 条同类未处理）${g.detail}` } : g
  })
})

function Section(props: {
  title: string
  /** 访问器而不是数值：组件体只跑一次，传值会冻在挂载那一刻（COMPAT C-28）。
      实测：任务页先于首个快照挂载时，计数一直显示 0。 */
  count: () => number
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
          {props.count()}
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
  /** 返回主页（两端的 `tab` 里没有原生返回按钮可用）。 */
  onBack?: () => void
}) {
  /** 未撤销的对端（分享段与计数都用它）。 */
  const activeFedPeers = () => liveFedPeers().filter((p) => !p.revoked_at)
  /** 点开的本机任务（详情抽屉目标）；null = 抽屉关着。 */
  const detailTarget = signal<LiveTask | null>(null)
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
        <Text style={{ numberOfLines: 1, fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
          {t.bot.name}
        </Text>
        <Text
          style={{ numberOfLines: 1, marginTop: 1, fontSize: 15.5, fontWeight: "500", letterSpacing: -0.16 }}
        >
          {t.title}
        </Text>
        <Text style={{ numberOfLines: 1, marginTop: 2, fontSize: 13.5, color: "rgba(0,0,0,0.5)" }}>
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
    <If when={!isDesktop()}>
      <ScrollShadow
        style={{ flex: 1, minWidth: 0, backgroundColor: "#fff" }}
        contentStyle={{ paddingHorizontal: 16, paddingBottom: 96 }}
      >
      {/* 返回入口放在标题**外面**：`<View>` 不能塞进 `<Text>`（非法嵌套，
          实测整页不渲染）。 */}
      {props.onBack ? (
        <View
          onPress={() => props.onBack?.()}
          role="button"
          accessibilityLabel="返回主页"
          style={{
            flexDirection: "row",
            alignItems: "center",
            alignSelf: "flex-start",
            paddingTop: 14,
            paddingHorizontal: 4,
          }}
        >
          <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.55)" }}>‹ 主页</Text>
        </View>
      ) : null}
      <Text
        style={{
          paddingHorizontal: 4,
          paddingTop: props.onBack ? 6 : 18,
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

      <If when={() => liveTasks().length > 0}>
        <Section title="本机任务（pally CLI）" count={() => liveTasks().length}>
          <Each of={liveTasks()} key={(t: LiveTask) => t.id}>
            {(t: import("nsh").Accessor<LiveTask>) => {
              // 审批行**当场读**：算进 const 就是挂载快照（COMPAT C-28）。
              const approval = () => liveApprovals().find((a) => a.task_id === t().id)
              return (
                <View
                  onPress={() => detailTarget.set(t())}
                  role="button"
                  accessibilityLabel={`查看任务详情：${t().title}`}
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
                    <Text style={{ numberOfLines: 1, fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
                      {t().state}
                    </Text>
                    <Text style={{ numberOfLines: 1, marginTop: 1, fontSize: 15.5, fontWeight: "500", letterSpacing: -0.16 }}>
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
      
      </If>

      <If when={() => liveSuggestions().length > 0}>
        <Section
          title="主动建议"
          count={() =>
            suggestionsMergeDigest()
              ? new Set(liveSuggestions().map((g) => g.source)).size
              : liveSuggestions().length
          }
        >
          <Each
            of={suggestionsMergeDigest() ? digestSuggestions() : liveSuggestions()}
            key={(g: LiveSuggestion) => (suggestionsMergeDigest() ? `src-${g.source}` : g.id)}
          >
            {(g: import("nsh").Accessor<LiveSuggestion>) => {
              // 卡片本身不可点（动作在「采纳 / 忽略」上）。**不要**给容器加
              // role/accessibilityLabel：iOS 上它会成为单一可访问元素，把两个
              // 按钮折叠掉，VoiceOver 用户点不到。
              return (
                <View
                  style={{
                    gap: 6,
                    borderRadius: 20,
                    padding: 14,
                    backgroundColor: "#EEF3FB",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12.5,
                      fontWeight: "500",
                      color: "rgba(0,0,0,0.45)",
                    }}
                  >
                    {g().source} · {g().risk}
                  </Text>
                  <Text
                    style={{
                      fontSize: 15.5,
                      fontWeight: "500",
                      letterSpacing: -0.16,
                    }}
                  >
                    {g().title}
                  </Text>
                  <Text style={{ fontSize: 13.5, color: "rgba(0,0,0,0.45)" }}>
                    {g().detail}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
                    <StyledButton
                      label="采纳"
                      variant={0}
                      size="sm"
                      onPress={() =>
                        bridgeCommand("suggestDecide", { id: g().id, decision: "accept" })
                      }
                    />
                    <StyledButton
                      label="忽略"
                      variant={2}
                      size="sm"
                      onPress={() =>
                        bridgeCommand("suggestDecide", { id: g().id, decision: "dismiss" })
                      }
                    />
                  </View>
                </View>
              )
            }}
          </Each>
        </Section>
      
      </If>

      {/* 只列**未撤销**的对端：`federation/peers` 会连同 `revoked_at` 一起回，
          撤销后仍显示分享按钮会让人以为还能发（CLI 侧必然拒绝）。 */}
      <If when={() => activeFedPeers().length > 0}>
        <Section title="共享给其他 Bot" count={() => activeFedPeers().length}>
          <Each of={activeFedPeers()} key={(p) => p.device_id}>
            {(p: import("nsh").Accessor<import("../bridge").LiveFedPeer>) => {
              // 不要给容器加 accessibilityLabel：iOS 上它会把容器变成单一可访问
              // 元素，里面的「共享电影票」按钮随之不可达。
              const rules = () =>
                liveFedRules().filter((r) => r.peer === p().device_id && !r.revoked_at)
              return (
                <View
                  style={{
                    gap: 6,
                    borderRadius: 20,
                    padding: 14,
                    backgroundColor: "#F0EEFA",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12.5,
                      fontWeight: "500",
                      color: "rgba(0,0,0,0.45)",
                    }}
                  >
                    {p().device_id}
                    {p().enc_key_b64 ? " · 端到端加密可用" : " · 未登记加密公钥"}
                  </Text>
                  {rules().length > 0 && (
                    <Text style={{ fontSize: 13.5, color: "rgba(0,0,0,0.45)" }}>
                      {rules()
                        .map((r) => `规则 ${r.id.slice(0, 8)}`)
                        .join("　·　")}
                    </Text>
                  )}
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
                    <StyledButton
                      label="共享电影票"
                      variant={0}
                      size="sm"
                      onPress={() =>
                        bridgeCommand("fedShare", {
                          peers: [p().device_id],
                          fields: { title: "电影票", start: "2026-11-03T19:30:00Z" },
                        })
                      }
                    />
                  </View>
                </View>
              )
            }}
          </Each>
        </Section>
      
      </If>

      <If when={() => liveFedInbox().length > 0}>
        <Section title="来自其他 Bot" count={() => liveFedInbox().length}>
          <Each of={liveFedInbox()} key={(f) => f.message_id}>
            {(f: import("nsh").Accessor<import("../bridge").LiveFedEnvelope>) => {
              const fields = () =>
                Object.entries(f().fields ?? {})
                  .map(([k, v]) => `${k}: ${String(v)}`)
                  .join("　·　")
              return (
                <View
                  style={{
                    gap: 6,
                    borderRadius: 20,
                    padding: 14,
                    backgroundColor: "#F0EEFA",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12.5,
                      fontWeight: "500",
                      color: "rgba(0,0,0,0.45)",
                    }}
                  >
                    来自 {f().sender}
                  </Text>
                  {f().fields.title != null && (
                    <Text
                      style={{
                        fontSize: 15.5,
                        fontWeight: "500",
                        letterSpacing: -0.16,
                      }}
                    >
                      {String(f().fields.title)}
                    </Text>
                  )}
                  <Text style={{ fontSize: 13.5, color: "rgba(0,0,0,0.45)" }}>
                    {fields()}
                  </Text>
                  <StyledButton
                    label="已读"
                    variant={2}
                    size="sm"
                    onPress={() => bridgeCommand("fedMarkRead", { id: f().message_id })}
                  />
                </View>
              )
            }}
          </Each>
        </Section>
      
      </If>

      <Section title="等你处理" count={() => needs().length}>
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

      <If when={() => working().length > 0}>
        <Section title="进行中" count={() => working().length}>
          <Each of={working()} key={(t: Task) => `${t.bot.id}-${t.title}`}>
            {(t: import("nsh").Accessor<Task>) => card(t())}
          </Each>
        </Section>
      
      </If>

      <Section title="已完成" count={() => done().length}>
        <Each of={done()} key={(t: Task) => `${t.bot.id}-${t.title}`}>
          {(t: import("nsh").Accessor<Task>) => card(t())}
        </Each>
      </Section>
      </ScrollShadow>
      {/* 本机任务详情抽屉（目标为 null 时不渲染内容）。 */}
      <TaskDetailSheet target={() => detailTarget()} onClose={() => detailTarget.set(null)} />
    </If>
  )
}

export type Tab = "home" | "bots" | "tasks" | "settings"


