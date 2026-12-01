// Tasks / TabBar —— 任务页（需你 / 进行中 / 已完成三段）+ 底部标签栏。
//
// 平台差异（编号见 COMPAT.md）：
// - 列表用 `<Each>` 的 `key`；
// - 宽屏判断用 `isWide()`（无媒体查询类，靠响应式 `windowSize()`，C-9）。
// - 「本机任务」段的数据只来自宿主桥，CLI 不在时整段不显示（C-25）。

import { computed, effect, reduceMotion, signal, Text, View, windowSize, type JSX, type ViewRef } from "nsgo"
import { StyledButton } from "../../../components/src/kit/kit"
import { Modal } from "../../../components/src/kit/kit-overlays"
import { Input as KitInput } from "../../../components/src/kit/kit-forms"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { taskStateLabel } from "../../../components/src/kit/kit-taskrows"
import { MOTION_COLOR, SPRING_SNAPPY, TDuration, enterMotion } from "../../../components/src/kit/motion"
import {
  bridgeCommand,
  fedShareResult,
  liveApprovals,
  liveFedInbox,
  liveFedPeers,
  liveFedRules,
  liveSuggestions,
  liveTasks,
  requestFedShare,
  suggestionsMergeDigest,
  type LiveApproval,
  type LiveSuggestion,
  type LiveTask,
} from "../bridge"
import type { Bot } from "../data"
import { t } from "../i18n"
import { useIsDesktop } from "../lib"
import Avatar from "./Avatar"
import { Icons } from "../../../components/src/Icons"
import { Spinner } from "./Spinner"
import TaskDetailPage from "./TaskDetailPage"
import ApprovalDialog from "./ApprovalDialog"

type Kind = "needs" | "working" | "done"

/** 联邦共享的白名单字段（与 CLI `federation::FIELD_WHITELIST` 同源：
 *  8 字段、字符串或字符串数组、单字段 4 KiB）。`comma` = 逗号分隔转字符串数组。 */
const FED_FIELD_DEFS: { key: string; label: string; hint: string; comma?: boolean }[] = [
  { key: "title", label: "标题", hint: "如：周六电影《…》" },
  { key: "start", label: "开始时间", hint: "ISO 8601，如 2026-11-08T19:30:00Z" },
  { key: "end", label: "结束时间", hint: "同上，可空" },
  { key: "location", label: "地点", hint: "可空" },
  { key: "notes", label: "备注", hint: "可空" },
  { key: "attendees", label: "参与者", hint: "多个用逗号分隔，可空", comma: true },
  { key: "ticket_code", label: "票号", hint: "可空" },
  { key: "url", label: "链接", hint: "可空" },
]

/** 共享预览卡（P2.4 缺口收口）：逐字段编辑 → **实时预览实际将发送的字段** →
 *  确认后才发 `fedShare`。结果（含对端未授权被跳过的字段）经宿主桥
 *  `fedShareResult` 回填并如实展示——默认不分享，未经授权的字段不会发出
 *  （`ADR-0005`）。表单从空开始，**不放任何示例载荷**。 */
function FedShareSheet(props: { peer: string; onClose: () => void }) {
  const values = signal<Record<string, string>>({})
  const ttlText = signal("600")
  const submitting = signal(false)
  const setField = (key: string, v: string) =>
    values.update((m) => ({ ...m, [key]: v }))

  /** 将要发送的字段：只收非空项；逗号分隔项转字符串数组（CLI 白名单口径）。 */
  const fields = (): Record<string, unknown> => {
    const out: Record<string, unknown> = {}
    for (const d of FED_FIELD_DEFS) {
      const raw = (values()[d.key] ?? "").trim()
      if (!raw) continue
      if (d.comma) {
        const arr = raw.split(/[,，]/).map((s) => s.trim()).filter(Boolean)
        if (arr.length) out[d.key] = arr
      } else {
        out[d.key] = raw
      }
    }
    return out
  }
  const entries = () => Object.entries(fields())
  const ttl = (): number => {
    const n = Number(ttlText())
    if (!Number.isFinite(n) || n <= 0) return 600
    return Math.min(Math.floor(n), 86400)
  }
  const result = () => fedShareResult()
  /** 在途 = 已点确认且结果未回。 */
  const busy = () => submitting() && result() === null
  const confirm = () => {
    if (!entries().length || busy()) return
    submitting.set(true)
    requestFedShare([props.peer], fields(), ttl())
  }

  return (
    <Modal open={() => true} onClose={props.onClose} width={520} padding={0}>
      <View style={{ padding: 20, gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ fontSize: 16.5, fontWeight: "600", letterSpacing: -0.2, flex: 1 }}>
            共享给 {props.peer.slice(0, 12)}
          </Text>
          <StyledButton label="关闭" variant={4} size="sm" onPress={props.onClose} />
        </View>
        <Text style={{ fontSize: 12.5, lineHeight: 18, color: "rgba(0,0,0,0.5)" }}>
          只发下面填了的字段（白名单共 8 项）。对端未授权的字段会被跳过——确认后这里会如实告诉你实际发出了什么。
        </Text>

        <ScrollShadow
          maxHeight={Math.min(340, Math.max(180, windowSize().height - 260))}
          edge="#FFFFFF"
          contentStyle={{ gap: 10, paddingBottom: 4 }}
        >
          {FED_FIELD_DEFS.map((d) => (
            <View style={{ gap: 4 }}>
              <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.55)" }}>
                {d.label}
              </Text>
              <KitInput
                value={() => values()[d.key] ?? ""}
                onChange={(next: string) => setField(d.key, next)}
                placeholder={d.hint}
              />
            </View>
          ))}
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.55)" }}>
              有效期（秒，上限 86400）
            </Text>
            <KitInput
              value={() => ttlText()}
              onChange={(next: string) => ttlText.set(next)}
              placeholder="600"
            />
          </View>
        </ScrollShadow>

        {/* 预览：确认前看到的 == 实际发出的 */}
        <View
          style={{
            borderRadius: 12,
            backgroundColor: "#F6F6F3",
            padding: 10,
            gap: 4,
          }}
        >
          <Text style={{ fontSize: 12, fontWeight: "600", color: "rgba(0,0,0,0.55)" }}>
            将发送 {entries().length} 个字段 · {ttl()} 秒内有效
          </Text>
          {entries().map(([k, v]) => (
            <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.75)" }}>
              {k}: {Array.isArray(v) ? v.join(", ") : String(v)}
            </Text>
          ))}
          {entries().length === 0 && (
            <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>
              还没有填写任何字段
            </Text>
          )}
        </View>

        {/* 结果（如实展示）：失败原因 / 已送达 / 被跳过的字段 */}
        {(() => {
          const r = result()
          if (r && !r.ok)
            return (
              <Text style={{ fontSize: 12.5, color: "#B03030" }}>
                共享失败：{r.error || "未知错误"}
              </Text>
            )
          if (r) {
            const line = (r.results ?? [])
              .map((x) => {
                const skipped = x.skipped_fields.map((s) => `${s.field}（${s.reason}）`).join("、")
                return `${x.peer.slice(0, 12)}：已发 ${x.sent_fields.length} 项${
                  skipped ? `，跳过 ${skipped}` : ""
                }${(r.delivered ?? []).includes(x.peer) ? "，已送达" : "，对端不在线、已排队待投递"}`
              })
              .join("；")
            return <Text style={{ fontSize: 12.5, color: "#1F7A44" }}>{line}</Text>
          }
          return null
        })()}

        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <StyledButton
            label={busy() ? "发送中…" : result() ? "再次共享" : "确认共享"}
            variant={0}
            size="sm"
            disabled={entries().length === 0 || busy()}
            onPress={confirm}
          />
        </View>
      </View>
    </Modal>
  )
}

export interface Task {
  bot: Bot
  kind: Kind
  title: string
  detail: string
  /** 任务最近一次状态变更时刻（毫秒；来自 CLI `updated_at`）。
   *  主页「今日完成」按它过滤当天；会话侧派生任务（typing）没有，缺省即可。 */
  updatedAt?: number
}

/** 本机 `pally` 任务的展示外观：它们没有对应的 bot 会话，用一个中性身份。 */
export const CLI_BOT: Bot = {
  id: "__pally_cli__",
  name: "本机 pally",
  face: "monalisa",
  expression: 0,
  time: "",
  messages: [],
}

/** CLI 任务状态 → 看板三列。终态失败类也放「今日完成」，detail 写清状态。 */
const CLI_KIND: Record<string, { kind: "needs" | "working" | "done"; detailKey: import("../i18n").I18nKey }> = {
  queued: { kind: "working", detailKey: "task.stateQueued" },
  running: { kind: "working", detailKey: "task.stateRunning" },
  waiting_approval: { kind: "needs", detailKey: "task.stateWaiting" },
  succeeded: { kind: "done", detailKey: "task.stateSucceeded" },
  failed: { kind: "done", detailKey: "task.stateFailed" },
  cancelled: { kind: "done", detailKey: "task.stateCancelled" },
  timed_out: { kind: "done", detailKey: "task.stateTimedOut" },
  rejected: { kind: "done", detailKey: "task.stateRejected" },
  interrupted: { kind: "done", detailKey: "task.stateInterrupted" },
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
  tasks: { id: string; title: string; state: string; needs_human: boolean; updated_at?: number }[],
  findBot?: (id: string) => Bot | undefined,
): Task[] {
  return tasks.map((item) => {
    const meta = CLI_KIND[item.needs_human ? "waiting_approval" : item.state]
    const parsed = parseCliTaskTitle(item.title)
    return {
      bot: (parsed.botId && findBot?.(parsed.botId)) || CLI_BOT,
      kind: meta ? meta.kind : ("working" as const),
      title: parsed.text || `(${t("tab.unnamedTask")})`,
      detail: meta ? t(meta.detailKey) : item.state,
      updatedAt: item.updated_at,
    }
  })
}

/** 会话侧派生任务：mock 时代的九种假卡派生已随其删除（它们从来没有创建方），
 *  只剩真实信号——bot 正在跑 CLI 任务（typing）时给一条「working」。 */
export function deriveTasks(
  bots: Bot[],
  typing: Record<string, boolean>,
): Task[] {
  const out: Task[] = []
  for (const bot of bots) {
    if (typing[bot.id])
      out.push({
        bot,
        kind: "working",
        title: t("task.stateProcessing"),
        detail: t("chat.thinking"),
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

/** 行内容入场：新任务卡 / 新建议卡挂载时淡入上浮。 */
function EnterRow(props: { children: JSX.Element }) {
  const enter = enterMotion(6, TDuration.fast)
  return <View style={enter.style}>{props.children}</View>
}

function Section(props: {
  title: string
  /** 访问器而不是数值：组件体只跑一次，传值会冻在挂载那一刻（COMPAT C-28）。
      实测：任务页先于首个快照挂载时，计数一直显示 0。 */
  count: () => number
  children: import("nsgo").JSX.Element
}) {
  const bodyRef = signal<ViewRef | null>(null)
  // 行增删 / 换桶后整段高度变化交给宿主布局动画，剩余卡片滑上去而不是瞬移。
  let lastCount = props.count()
  effect(() => {
    const count = props.count()
    if (count === lastCount) return
    lastCount = count
    if (!reduceMotion()) bodyRef()?.animateLayout!(SPRING_SNAPPY)
  })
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
      <View ref={(node) => bodyRef.set(node)} style={{ gap: 8 }}>{props.children}</View>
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
  /** 点开的本机任务（详情页目标）；null = 详情页关着。 */
  const detailTarget = signal<LiveTask | null>(null)
  /** 正在共享的对端（共享预览卡目标）；null = 卡关着。 */
  const sharePeer = signal<string | null>(null)
  /** 「审批 R?」点的二次确认弹窗目标（应用内 Kit AlertDialog）。 */
  const approvalTarget = signal<LiveApproval | null>(null)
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

  const card = (item: Task) => (
    <View
      onPress={() => props.onOpen(item.bot.id)}
      role="button"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderRadius: 20,
        padding: 14,
        backgroundColor:
          item.kind === "needs" ? "#FBEFE4" : item.kind === "done" ? "#EFF5EF" : "#F4F4F1",
      }}
    >
      <Avatar look={item.bot} size={42} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ numberOfLines: 1, fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
          {item.bot.name}
        </Text>
        <Text
          style={{ numberOfLines: 1, marginTop: 1, fontSize: 15.5, fontWeight: "500", letterSpacing: -0.16 }}
        >
          {item.title}
        </Text>
        <Text style={{ numberOfLines: 1, marginTop: 2, fontSize: 13.5, color: "rgba(0,0,0,0.5)" }}>
          {item.detail}
        </Text>
      </View>
      {item.kind === "needs" ? (
        <View
          style={{
            flexShrink: 0,
            borderRadius: 999,
            backgroundColor: "#141414",
            paddingHorizontal: 14,
            paddingVertical: 8,
          }}
        >
          <Text style={{ fontSize: 13.5, fontWeight: "500", color: "#fff" }}>{t("home.handle")}</Text>
        </View>
      ) : item.kind === "working" ? (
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
        style={{ flex: 1, minWidth: 0, minHeight: 0, backgroundColor: "#fff" }}
        contentStyle={{ paddingHorizontal: 16, paddingBottom: 96 }}
      >
      {/* 返回入口放在标题**外面**：`<View>` 不能塞进 `<Text>`（非法嵌套，
          实测整页不渲染）。 */}
      {props.onBack ? (
        <View
          onPress={() => props.onBack?.()}
          role="button"
          accessibilityLabel={t("task.backHome")}
          style={{
            flexDirection: "row",
            alignItems: "center",
            alignSelf: "flex-start",
            paddingTop: 14,
            paddingHorizontal: 4,
          }}
        >
          <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.55)" }}>{t("task.homeLink")}</Text>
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
        {t("panel.tasks")}
      </Text>
      <Text style={{ marginTop: 2, paddingHorizontal: 4, fontSize: 14.5, color: "rgba(0,0,0,0.45)" }}>
        {needs().length ? t("task.needsSummary", { count: needs().length }) : t("task.noNeedsSummary")} ·{" "}
        {t("task.workingSummary", { count: working().length })}
      </Text>

      <If when={liveTasks().length > 0}>
        <Section title={t("task.localCliSection")} count={() => liveTasks().length}>
          {/* 最近活跃在前：与侧栏任务列表同一口径（SidePanelTabs 按 updated_at 倒序）。 */}
          <Each
            of={[...liveTasks()].sort((a, b) => b.updated_at - a.updated_at)}
            key={(item: LiveTask) => item.id}
          >
            {(item: import("nsgo").Accessor<LiveTask>) => {
              // 审批行**当场读**：算进 const 就是挂载快照（COMPAT C-28）。
              const approval = () => liveApprovals().find((a) => a.task_id === item().id)
              const displayTitle = () => parseCliTaskTitle(item().title).text.trim() || t("tab.unnamedTask")
              return (
                <EnterRow>
                <View
                  onPress={() => detailTarget.set(item())}
                  role="button"
                  accessibilityLabel={`${t("panel.taskDetail")}：${displayTitle()}`}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    borderRadius: 20,
                    padding: 14,
                    backgroundColor:
                      item().state === "waiting_approval"
                        ? "#FBEFE4"
                        : item().state === "succeeded" || item().state === "failed" || item().state === "rejected"
                          ? "#EFF5EF"
                          : "#F4F4F1",
                    ...MOTION_COLOR,
                  }}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ numberOfLines: 1, fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
                      {taskStateLabel(item().state)}
                    </Text>
                    <Text style={{ numberOfLines: 1, marginTop: 1, fontSize: 15.5, fontWeight: "500", letterSpacing: -0.16 }}>
                      {displayTitle()}
                    </Text>
                  </View>
                  <If
                    when={approval()}
                    else={
                      <If when={item().needs_human}>
                        <Spinner size={18} color="#2F6BEA" />
                      </If>
                    }
                  >
                    <StyledButton
                      label={`审批 ${approval()!.risk}`}
                      variant={0}
                      size="sm"
                      onPress={() => {
                        const a = approval()
                        if (a) approvalTarget.set(a)
                      }}
                    />
                  </If>
                </View>
                </EnterRow>
              )
            }}
          </Each>
        </Section>
      
      </If>

      <If when={liveSuggestions().length > 0}>
        <Section
          title={t("task.proactiveSection")}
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
            {(g: import("nsgo").Accessor<LiveSuggestion>) => {
              // 卡片本身不可点（动作在「采纳 / 忽略」上）。**不要**给容器加
              // role/accessibilityLabel：iOS 上它会成为单一可访问元素，把两个
              // 按钮折叠掉，VoiceOver 用户点不到。
              return (
                <EnterRow>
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
                      label={() => t("task.adopt")}
                      variant={0}
                      size="sm"
                      onPress={() =>
                        bridgeCommand("suggestDecide", { id: g().id, decision: "accept" })
                      }
                    />
                    <StyledButton
                      label={() => t("task.ignore")}
                      variant={2}
                      size="sm"
                      onPress={() =>
                        bridgeCommand("suggestDecide", { id: g().id, decision: "dismiss" })
                      }
                    />
                  </View>
                </View>
                </EnterRow>
              )
            }}
          </Each>
        </Section>
      
      </If>

      {/* 只列**未撤销**的对端：`federation/peers` 会连同 `revoked_at` 一起回，
          撤销后仍显示分享按钮会让人以为还能发（CLI 侧必然拒绝）。 */}
      <If when={activeFedPeers().length > 0}>
        <Section title="共享给其他 Bot" count={() => activeFedPeers().length}>
          <Each of={activeFedPeers()} key={(p) => p.device_id}>
            {(p: import("nsgo").Accessor<import("../bridge").LiveFedPeer>) => {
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
                      label="共享…"
                      variant={0}
                      size="sm"
                      onPress={() => sharePeer.set(p().device_id)}
                    />
                  </View>
                </View>
              )
            }}
          </Each>
        </Section>
      
      </If>

      <If when={liveFedInbox().length > 0}>
        <Section title="来自其他 Bot" count={() => liveFedInbox().length}>
          <Each of={liveFedInbox()} key={(f) => f.message_id}>
            {(f: import("nsgo").Accessor<import("../bridge").LiveFedEnvelope>) => {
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

      <Section title={t("task.needsSection")} count={() => needs().length}>
        {needs().length ? (
          <Each of={needs()} key={(item: Task) => `${item.bot.id}-${item.title}`}>
            {(item: import("nsgo").Accessor<Task>) => <EnterRow>{card(item())}</EnterRow>}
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
              {t("task.needsEmpty")}
            </Text>
          </View>
        )}
      </Section>

      <If when={working().length > 0}>
        <Section title={t("task.workingSection")} count={() => working().length}>
          <Each of={working()} key={(item: Task) => `${item.bot.id}-${item.title}`}>
            {(item: import("nsgo").Accessor<Task>) => <EnterRow>{card(item())}</EnterRow>}
          </Each>
        </Section>
      
      </If>

      <Section title={t("task.doneSection")} count={() => done().length}>
        <Each of={done()} key={(item: Task) => `${item.bot.id}-${item.title}`}>
          {(item: import("nsgo").Accessor<Task>) => <EnterRow>{card(item())}</EnterRow>}
        </Each>
      </Section>
      </ScrollShadow>
      {/* 本机任务详情页：铺满本页推入（目标为 null 时不渲染内容）。 */}
      <TaskDetailPage target={() => detailTarget()} onClose={() => detailTarget.set(null)} />
      {/* 审批二次确认：应用内 Kit 弹窗（2026-11-11 人工指示）。 */}
      <If when={approvalTarget()}>
        {(a) => <ApprovalDialog approval={a} onClose={() => approvalTarget.set(null)} />}
      </If>
      {/* 共享预览卡：挂在 If 里，关闭即卸载（表单态不保留，每次从空开始）。 */}
      <If when={sharePeer() !== null}>
        <FedShareSheet peer={sharePeer()!} onClose={() => sharePeer.set(null)} />
      </If>
    </If>
  )
}

export type Tab = "home" | "bots" | "tasks" | "settings"


