// TaskDetailPage —— 本机任务详情（右侧边栏 / 任务页里推入的一层页面）。
//
// 按自然时间顺序展示一次任务的完整脉络：
// 1. 用户问的内容（剥离内部 `bot:<id>:` 前缀，不暴露原始任务编码）+ 状态与操作；
// 2. 一步一步的执行过程（含工具调用与卡片工具占位，不在此展开完整富卡片）；
// 3. 待确认审批（若有，嵌入流程中）与最终写出来的文本结果（Markdown + 一键复制）。

import {
  Clipboard,
  Text,
  View,
  announce,
  computed,
  createAnimatedValue,
  effect,
  reduceMotion,
  signal,
  untracked,
  windowSize,
} from "nsgo"
import { Alert } from "../../../components/src/kit/kit-feedback"
import { Chip } from "../../../components/src/kit/kit-display"
import { Markdown } from "../../../components/src/kit/kit-markdown"
import { AlertDialog } from "../../../components/src/kit/kit-overlays"
import { StyledButton, T } from "../../../components/src/kit/kit"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { EASE_TRAVEL, TDuration } from "../../../components/src/kit/motion"
import {
  bridgeCommand,
  cancelTask,
  clearTaskSession,
  liveApprovals,
  liveDeliverables,
  requestTaskDetail,
  sessionClearResult,
  taskDetail,
  taskDetailLoading,
  type LiveApproval,
  type LiveTask,
} from "../bridge"
import { Icons } from "../../../components/src/Icons"
import ThoughtTrace from "./ThoughtTrace"
import ApprovalDialog from "./ApprovalDialog"
import { approvalIntent, cardToolRows, formatDurationMs, summarizeTrace } from "./trace-rows"
import { planCardReply, type CardPlan } from "../card-directive"
import { msgTime, uid } from "../lib"
import type { Message } from "../data"
import { t, type I18nKey } from "../i18n"

/** 结果 → 卡片计划的内容缓存：同一段结果正文只拆一次。 */
const PLAN_CACHE = new Map<string, CardPlan>()
const PLAN_CACHE_MAX = 8

function planForResult(raw: string): CardPlan {
  const hit = PLAN_CACHE.get(raw)
  if (hit) return hit
  const plan = planCardReply(raw, () => uid("detail-card"))
  if (PLAN_CACHE.size >= PLAN_CACHE_MAX) {
    const oldest = PLAN_CACHE.keys().next()
    if (!oldest.done) PLAN_CACHE.delete(oldest.value)
  }
  PLAN_CACHE.set(raw, plan)
  return plan
}

/** 进场 / 退场时长（对齐 transitions.dev 08-page-side-by-side：进 250ms / 退 150ms smooth-out）。 */
const PUSH_IN_MS = TDuration.fast
const PUSH_OUT_MS = TDuration.quick

/** 任务状态 → 中文标签与套件 Chip 色调。 */
type StateChipColor = "accent" | "success" | "warning" | "danger" | "default"
const STATE_LABEL: Record<string, { labelKey: I18nKey; color: StateChipColor }> = {
  queued: { labelKey: "task.stateQueued", color: "accent" },
  running: { labelKey: "task.stateRunning", color: "accent" },
  waiting_approval: { labelKey: "task.stateWaiting", color: "warning" },
  succeeded: { labelKey: "task.stateSucceeded", color: "success" },
  failed: { labelKey: "task.stateFailed", color: "danger" },
  cancelled: { labelKey: "task.stateCancelled", color: "default" },
  timed_out: { labelKey: "task.stateTimedOut", color: "danger" },
  rejected: { labelKey: "task.stateRejected", color: "danger" },
  interrupted: { labelKey: "task.stateInterrupted", color: "default" },
}

const DETAIL_CARD_STYLE = {
  borderRadius: 18,
  backgroundColor: T.surface,
  borderWidth: 1,
  borderColor: "rgba(0,0,0,0.05)",
  boxShadow: "0 2px 10px -6px rgba(0,0,0,0.07)",
} as const

/** 去掉桥任务标题的内部前缀 `bot:<id>:` / `[steer]:`，只保留用户真正问的内容。 */
function cleanTaskPrompt(title: string): string {
  let text = title
  if (text.startsWith("bot:")) {
    const rest = text.slice(4)
    const i = rest.indexOf(":")
    text = i >= 0 ? rest.slice(i + 1) : ""
  }
  if (text.startsWith("[steer]:")) text = text.slice(8)
  else if (text === "[steer]") text = ""
  return text.trim()
}

/** 时间戳（毫秒）→ 摘要时间文案；无效值给空串。 */
const at = (ms?: number) => (ms && ms > 0 ? msgTime(ms) : "")

export default function TaskDetailPage(props: {
  /** 目标任务；null = 页面关闭（不渲染）。 */
  target: () => LiveTask | null
  onClose: () => void
  scrollbar?: boolean
  /** 页面底色（默认白 = 移动任务页同底；面板内嵌传 `PANEL` 与面板同源）。 */
  bg?: string
  /** 不画自带的返回头：返回由宿主顶栏承担（右侧面板内嵌形态）。 */
  bare?: boolean
  /** 宿主顶栏的返回触发器：挂载时递出带退场动画的 `back`，顶栏直接调。 */
  backRef?: { current: (() => void) | null }
}) {
  effect(() => {
    const t = props.target()
    if (t) requestTaskDetail(t.id)
    else taskDetail.set(null)
  })
  const open = () => props.target() !== null
  const detail = () => taskDetail()
  const loading = () => taskDetailLoading()
  const task = () => detail()?.task ?? props.target()
  const promptText = computed(() => cleanTaskPrompt(task()?.title ?? "") || t("tab.unnamedTask"))
  const stateMeta = () => {
    const s = task()?.state ?? ""
    if (task()?.needs_human && s !== "succeeded" && s !== "failed" && s !== "cancelled" && s !== "rejected") {
      const m = STATE_LABEL.waiting_approval!
      return { label: t(m.labelKey), color: m.color }
    }
    const m = STATE_LABEL[s]
    return m ? { label: t(m.labelKey), color: m.color } : { label: s || t("task.stateProcessing"), color: "default" as StateChipColor }
  }
  const events = computed(() => detail()?.events ?? [])
  const resultPlan = computed(() => planForResult(task()?.result ?? ""))
  const cardMessages = computed(
    () =>
      resultPlan().messages.filter(
        (m): m is Extract<Message, { kind: "card" | "weather" }> =>
          m.kind === "card" || m.kind === "weather",
      ),
  )
  const cardSteps = computed(() => cardToolRows(cardMessages()))
  const approval = computed(() =>
    liveApprovals().find((a) => props.target() !== null && a.task_id === props.target()!.id),
  )
  const cancellable = computed(() => {
    const s = task()?.state
    return s === "queued" || s === "running" || s === "waiting_approval"
  })
  const working = computed(() => {
    const s = task()?.state
    return s === "queued" || s === "running" || s === "waiting_approval"
  })
  const clearable = computed(() => {
    const s = task()?.state
    return !!s && !["queued", "running", "waiting_approval", "interrupted"].includes(s)
  })
  const clearError = computed(() => {
    const r = sessionClearResult()
    return r && r.taskId === task()?.id && !r.ok ? r.error : null
  })
  const traceSummary = computed(() => summarizeTrace(events(), cardSteps().length))
  const durationText = computed(() => {
    const t = task()
    if (!t?.created_at || !t?.updated_at || t.updated_at <= t.created_at) return null
    return formatDurationMs(t.updated_at - t.created_at)
  })
  const traceDoneLabel = computed(() => {
    const s = traceSummary()
    const parts: string[] = []
    if (s.thinkingCount > 0) parts.push(t("task.traceThinking", { count: s.thinkingCount }))
    if (s.toolCount > 0) parts.push(t("task.traceTools", { count: s.toolCount }))
    if (parts.length === 0) return t("task.traceSteps", { count: s.totalSteps })
    return t("task.traceSummary", { parts: parts.join(" · ") })
  })
  const relatedDeliverables = computed(() => {
    const id = task()?.id
    if (!id) return []
    return (liveDeliverables() ?? []).filter((d) => d.task_id === id)
  })
  const hasTraceSection = computed(
    () => loading() || events().length > 0 || cardSteps().length > 0,
  )
  const hasResultText = computed(() => resultPlan().text.trim() !== "")
  const confirmCancel = signal(false)
  const approvalTarget = signal<LiveApproval | null>(null)

  const travel = () => untracked(() => Math.max(360, windowSize().width))
  const still = reduceMotion()
  const slide = createAnimatedValue(0)
  effect(() => {
    if (!open()) return
    if (still) {
      slide.set(0)
      return
    }
    slide.set(travel())
    void slide.timing(0, { duration: PUSH_IN_MS, easing: EASE_TRAVEL })
  })
  const back = async () => {
    if (still) {
      props.onClose()
      return
    }
    await slide.timing(travel(), { duration: PUSH_OUT_MS, easing: EASE_TRAVEL })
    props.onClose()
  }
  if (props.backRef) props.backRef.current = () => void back()

  return (
    <If when={open()}>
      <>
        <View
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            zIndex: 20,
            flexDirection: "column",
            backgroundColor: props.bg ?? T.background,
            transform: [{ translateX: slide }],
          }}
        >
          {/* 移动端自带返回头；面板内嵌 `bare` 不画（返回在面板顶栏）。 */}
          <If when={!props.bare}>
            <View
              style={{
                flexShrink: 0,
                height: 52,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingHorizontal: 8,
                borderBottomWidth: 1,
                borderBottomColor: T.surfaceSeparator,
              }}
            >
              <StyledButton
                label={t("common.back")}
                icon="chevron-left"
                iconOnly
                variant={3}
                size="lg"
                onPress={() => {
                  void back()
                }}
              />
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  numberOfLines: 1,
                  fontSize: 15.5,
                  fontWeight: "600",
                  letterSpacing: -0.2,
                  color: T.foreground,
                }}
              >
                {t("panel.taskDetail")}
              </Text>
            </View>
          </If>

          <ScrollShadow
            style={{ flex: 1, minHeight: 0 }}
            edge={props.bg ?? T.background}
            scrollbar={props.scrollbar}
            contentStyle={{ paddingHorizontal: 14, paddingTop: 4, paddingBottom: 32 }}
          >
            <View style={{ gap: 14 }}>
              {/* 1. 任务概览卡：状态标签 + 时间 + 轻量化操作 + 任务标题 + 执行指标 */}
              <View style={{ ...DETAIL_CARD_STYLE, padding: 16, gap: 12 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Chip color={stateMeta().color} soft>
                    {stateMeta().label}
                  </Chip>
                  <If when={!!(at(task()?.created_at) || at(task()?.updated_at))}>
                    <Text style={{ fontSize: 12, color: T.muted, fontVariant: ["tabular-nums"] }}>
                      {at(task()?.created_at) || at(task()?.updated_at)}
                    </Text>
                  </If>
                  <View style={{ flex: 1, minWidth: 0 }} />
                  <If when={cancellable()}>
                    <StyledButton
                      label={t("common.cancel")}
                      variant={6}
                      size="sm"
                      onPress={() => confirmCancel.set(true)}
                    />
                  </If>
                  <If when={clearable()}>
                    <StyledButton
                      label={t("task.clearSession")}
                      icon="trash"
                      iconOnly
                      variant={4}
                      size="sm"
                      onPress={() => clearTaskSession(task()?.id ?? "")}
                    />
                  </If>
                </View>

                <Text
                  style={{
                    fontSize: 15.5,
                    fontWeight: "600",
                    lineHeight: 22.5,
                    letterSpacing: -0.22,
                    color: T.foreground,
                  }}
                >
                  {promptText()}
                </Text>

                {/* 执行追踪概览：分隔线 + 紧凑指标条 + 套件工具标签 */}
                <If when={traceSummary().totalSteps > 0 || !!durationText()}>
                  <View
                    style={{
                      gap: 10,
                      paddingTop: 10,
                      borderTopWidth: 1,
                      borderTopColor: T.surfaceSeparator,
                    }}
                  >
                    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
                      <If when={traceSummary().thinkingCount > 0}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                          <Icons name="sparkles" size={12} color={T.muted} />
                          <Text style={{ fontSize: 12, color: T.muted, fontVariant: ["tabular-nums"] }}>
                            {t("task.traceThinking", { count: traceSummary().thinkingCount })}
                          </Text>
                        </View>
                      </If>
                      <If when={traceSummary().toolCount > 0}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                          <Icons name="wrench" size={12} color={T.muted} />
                          <Text style={{ fontSize: 12, color: T.muted, fontVariant: ["tabular-nums"] }}>
                            {t("task.toolCount", { count: traceSummary().toolCount })}
                          </Text>
                        </View>
                      </If>
                      <If when={!!durationText()}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                          <Icons name="clock" size={12} color={T.muted} />
                          <Text style={{ fontSize: 12, color: T.muted, fontVariant: ["tabular-nums"] }}>
                            {t("task.duration", { time: durationText()! })}
                          </Text>
                        </View>
                      </If>
                    </View>
                    <If when={traceSummary().tools.length > 0}>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                        <Each of={traceSummary().tools} key={(item) => item.name}>
                          {(tool) => (
                            <Chip size="sm" color="default" soft icon={tool().icon}>
                              {tool().name}
                            </Chip>
                          )}
                        </Each>
                      </View>
                    </If>
                  </View>
                </If>

                <If when={!!clearError()}>
                  <Text style={{ fontSize: 12, color: T.dangerSoftFg }}>{clearError()}</Text>
                </If>
              </View>

              {/* 2. 待确认审批（优先置顶展示，避免被长轨迹挤到下方） */}
              <If when={!!approval()}>
                <Alert
                  status="warning"
                  title={t("msg.needsConfirm")}
                  description={approvalIntent(approval()!.action, approval()!.resource)}
                  width="100%"
                  action={
                    <StyledButton
                      label={t("task.goApprove")}
                      variant={0}
                      size="sm"
                      onPress={() => {
                        const a = approval()
                        if (a) approvalTarget.set(a)
                      }}
                    />
                  }
                >
                  <Text style={{ fontSize: 11.5, lineHeight: 17, color: T.muted, marginTop: 4 }}>
                    {`${t("approval.expires", { time: at(approval()!.expires_at) || "—" })}${approval()!.requires_second_factor ? t("approval.secondFactorBadge") : ""}`}
                  </Text>
                </Alert>
              </If>

              {/* 3. 失败原因 */}
              <If when={!!task()?.last_error}>
                <Alert
                  status="danger"
                  title={t("task.stateFailed")}
                  description={task()?.last_error ?? ""}
                  width="100%"
                  action={
                    <StyledButton
                      label={t("msg.copy")}
                      variant={4}
                      size="sm"
                      onPress={() =>
                        void Clipboard.writeText(task()?.last_error ?? "").then(() =>
                          announce(t("task.copiedFailure")),
                        )
                      }
                    />
                  }
                />
              </If>

              {/* 4. 执行过程轨迹 */}
              <If when={hasTraceSection()}>
                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 11.5, fontWeight: "600", color: T.muted, paddingHorizontal: 4 }}>
                    {t("task.traceHeading")}
                  </Text>
                  <View style={{ ...DETAIL_CARD_STYLE, paddingHorizontal: 14, paddingVertical: 12 }}>
                    <ThoughtTrace
                      events={events}
                      extraRows={cardSteps}
                      working={working}
                      doneLabel={traceDoneLabel}
                      loading={loading}
                    />
                  </View>
                </View>
              </If>

              {/* 5. 关联产出文件 */}
              <If when={relatedDeliverables().length > 0}>
                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 11.5, fontWeight: "600", color: T.muted, paddingHorizontal: 4 }}>
                    {t("task.deliverablesCount", { count: relatedDeliverables().length })}
                  </Text>
                  <View style={{ ...DETAIL_CARD_STYLE, padding: 10, gap: 6 }}>
                    <Each of={relatedDeliverables()} key={(d) => d.path}>
                      {(d) => (
                        <View
                          role="button"
                          onPress={() => bridgeCommand("previewArtifact", { path: d().path })}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 10,
                            borderRadius: 12,
                            backgroundColor: T.defaultSoft,
                            paddingHorizontal: 10,
                            paddingVertical: 9,
                          }}
                        >
                          <View
                            style={{
                              width: 30,
                              height: 30,
                              borderRadius: 9,
                              backgroundColor: T.accentSoft,
                              alignItems: "center",
                              justifyContent: "center",
                              flexShrink: 0,
                            }}
                          >
                            <Icons name="file" size={14} color={T.accentSoftFg} />
                          </View>
                          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                            <Text style={{ fontSize: 13, fontWeight: "500", color: T.foreground, numberOfLines: 1 }}>
                              {d().name}
                            </Text>
                            <Text style={{ fontSize: 11, color: T.muted, numberOfLines: 1 }}>
                              {d().path}
                            </Text>
                          </View>
                          <Text style={{ fontSize: 11, color: T.muted, fontVariant: ["tabular-nums"] }}>
                            {`${Math.max(1, Math.round(d().bytes / 1024))} KB`}
                          </Text>
                          <Icons name="chevron-right" size={14} color={T.muted} />
                        </View>
                      )}
                    </Each>
                  </View>
                </View>
              </If>

              {/* 6. 最终正文结果 */}
              <If when={hasResultText()}>
                <View style={{ gap: 6 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      paddingHorizontal: 4,
                    }}
                  >
                    <Text style={{ fontSize: 11.5, fontWeight: "600", color: T.muted }}>
                      {t("task.resultHeading")}
                    </Text>
                    <StyledButton
                      label={t("task.copyResult")}
                      icon="copy"
                      iconOnly
                      variant={4}
                      size="sm"
                      onPress={() =>
                        void Clipboard.writeText(resultPlan().text).then(() =>
                          announce(t("task.copiedResult")),
                        )
                      }
                    />
                  </View>
                  <View
                    style={{
                      ...DETAIL_CARD_STYLE,
                      minWidth: 0,
                      overflow: "hidden",
                      padding: 16,
                    }}
                  >
                    <Markdown
                      markdown={resultPlan().text}
                      selectable
                      links="open"
                      fontSize={13.5}
                      lineHeight={21}
                      color={T.foreground}
                    />
                  </View>
                </View>
              </If>
            </View>
          </ScrollShadow>
        </View>

        {/* 审批二次确认：应用内 Kit 弹窗 */}
        <If when={approvalTarget()}>
          {(a) => <ApprovalDialog approval={a} onClose={() => approvalTarget.set(null)} />}
        </If>

        {/* 取消任务二次确认 */}
        <If when={confirmCancel()} else={<View style={{ display: "none" }} />}>
          <CancelConfirm
            onConfirm={() => {
              const target = props.target()
              if (target) cancelTask(target.id)
              confirmCancel.set(false)
              void back()
            }}
            onCancel={() => confirmCancel.set(false)}
          />
        </If>
      </>
    </If>
  )
}

/** 取消确认卡（AlertDialog 只能包在 If 里，抽成一个小组件保持外层可读）。 */
function CancelConfirm(props: { onConfirm: () => void; onCancel: () => void }) {
  return (
    <AlertDialog
      open={() => true}
      onOpenChange={(o) => {
        if (!o) props.onCancel()
      }}
      heading={t("task.cancelHeading")}
      body={t("task.cancelBody")}
      cancel={t("task.keepTask")}
      confirm={t("task.cancelTask")}
      confirmVariant={6}
      status="warning"
      onConfirm={props.onConfirm}
    />
  )
}
