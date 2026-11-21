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
} from "nsh"
import { Alert } from "../../../components/src/kit/kit-feedback"
import { Markdown } from "../../../components/src/kit/kit-markdown"
import { AlertDialog } from "../../../components/src/kit/kit-overlays"
import { StyledButton, T, TShadow } from "../../../components/src/kit/kit"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { EASE_TRAVEL, TDuration } from "../../../components/src/kit/motion"
import {
  cancelTask,
  clearTaskSession,
  liveApprovals,
  requestTaskDetail,
  sessionClearResult,
  taskDetail,
  taskDetailLoading,
  type LiveApproval,
  type LiveTask,
} from "../bridge"
import ThoughtTrace from "./ThoughtTrace"
import ApprovalDialog from "./ApprovalDialog"
import { cardToolRows } from "./trace-rows"
import { planCardReply, type CardPlan } from "../card-directive"
import { cardToText, weatherToText } from "../card-text"
import { msgTime, uid } from "../lib"
import type { Message } from "../data"

/** 任务结果 → 可粘贴文本：正文 + 卡片确定性转写（与会话「导出对话」同一口径）。 */
function resultTranscript(plan: CardPlan): string {
  const parts: string[] = []
  if (plan.text.trim() !== "") parts.push(plan.text)
  for (const m of plan.messages) {
    if (m.kind === "card") parts.push(cardToText(m.card))
    else if (m.kind === "weather" && m.state === "ready" && m.data) parts.push(weatherToText(m.data))
  }
  return parts.join("\n\n")
}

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

/** 任务状态 → 中文标签与色调。 */
const STATE_LABEL: Record<string, { label: string; fg: string; bg: string; dot: string }> = {
  queued: { label: "排队中", fg: "#2F6BEA", bg: "#DEEBFA", dot: "#2F6BEA" },
  running: { label: "运行中", fg: "#2F6BEA", bg: "#DEEBFA", dot: "#2F6BEA" },
  waiting_approval: { label: "等你确认", fg: "#B45309", bg: "#FBEBDD", dot: "#D97706" },
  succeeded: { label: "已完成", fg: "#1F8A47", bg: "#DFF0E4", dot: "#16A34A" },
  failed: { label: "运行失败", fg: "#B91C1C", bg: "#FDE8E8", dot: "#DC2626" },
  cancelled: { label: "已取消", fg: "rgba(0,0,0,0.55)", bg: "rgba(0,0,0,0.06)", dot: "rgba(0,0,0,0.4)" },
  timed_out: { label: "已超时", fg: "#B91C1C", bg: "#FDE8E8", dot: "#DC2626" },
  rejected: { label: "已拒绝", fg: "#B91C1C", bg: "#FDE8E8", dot: "#DC2626" },
  interrupted: { label: "已中断", fg: "rgba(0,0,0,0.55)", bg: "rgba(0,0,0,0.06)", dot: "rgba(0,0,0,0.4)" },
}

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
  const promptText = computed(() => cleanTaskPrompt(task()?.title ?? "") || "未命名任务")
  const stateMeta = () => {
    const s = task()?.state ?? ""
    return (
      STATE_LABEL[s] ?? {
        label: s || "处理中",
        fg: "rgba(0,0,0,0.55)",
        bg: "rgba(0,0,0,0.06)",
        dot: "rgba(0,0,0,0.4)",
      }
    )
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
                label="返回"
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
                任务详情
              </Text>
            </View>
          </If>

          <ScrollShadow
            style={{ flex: 1, minHeight: 0 }}
            edge={props.bg ?? T.background}
            scrollbar={props.scrollbar}
            contentStyle={{ padding: 14, paddingBottom: 28 }}
          >
            <View style={{ gap: 12 }}>
              {/* 1. 用户问的内容 + 状态与操作 */}
              <View
                style={{
                  borderRadius: 16,
                  backgroundColor: T.surface,
                  boxShadow: TShadow.surface,
                  padding: 14,
                  gap: 10,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                      borderRadius: 999,
                      backgroundColor: stateMeta().bg,
                      paddingHorizontal: 9,
                      paddingVertical: 3,
                    }}
                  >
                    <View
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: 999,
                        backgroundColor: stateMeta().dot,
                      }}
                    />
                    <Text style={{ fontSize: 11.5, fontWeight: "600", color: stateMeta().fg }}>
                      {stateMeta().label}
                    </Text>
                  </View>
                  <If when={!!(at(task()?.created_at) || at(task()?.updated_at))}>
                    <Text style={{ fontSize: 11.5, color: T.muted }}>
                      {at(task()?.created_at) || at(task()?.updated_at)}
                    </Text>
                  </If>
                  <View style={{ flex: 1, minWidth: 0 }} />
                  <If when={cancellable()}>
                    <StyledButton
                      label="取消任务"
                      variant={6}
                      size="sm"
                      onPress={() => confirmCancel.set(true)}
                    />
                  </If>
                  <If when={clearable()}>
                    <StyledButton
                      label="清除会话"
                      variant={4}
                      size="sm"
                      onPress={() => clearTaskSession(task()?.id ?? "")}
                    />
                  </If>
                </View>

                <Text
                  style={{
                    fontSize: 15,
                    fontWeight: "600",
                    lineHeight: 22,
                    letterSpacing: -0.2,
                    color: T.foreground,
                  }}
                >
                  {promptText()}
                </Text>

                <If when={!!clearError()}>
                  <Text style={{ fontSize: 12, color: T.dangerSoftFg }}>{clearError()}</Text>
                </If>
              </View>

              {/* 2. 一步一步的执行过程（含工具调用与卡片工具占位，不渲染完整卡片） */}
              <If when={hasTraceSection()}>
                <View
                  style={{
                    borderRadius: 16,
                    backgroundColor: T.surface,
                    boxShadow: TShadow.surface,
                    paddingHorizontal: 14,
                    paddingVertical: 12,
                  }}
                >
                  <ThoughtTrace
                    events={events}
                    extraRows={cardSteps}
                    working={working}
                    doneLabel={() => "执行步骤"}
                    loading={loading}
                  />
                </View>
              </If>

              {/* 3. 待确认审批（停在审批闸门时嵌入流程中） */}
              <If when={!!approval()}>
                <Alert
                  status="warning"
                  title={`等待你确认 · 风险 ${approval()!.risk}`}
                  description={`${approval()!.action} · ${approval()!.resource}`}
                  width="100%"
                  action={
                    <StyledButton
                      label="去审批"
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
                    {`过期 ${at(approval()!.expires_at) || "—"}${approval()!.requires_second_factor ? " · 需二次认证" : ""}`}
                  </Text>
                </Alert>
              </If>

              {/* 4. 失败原因 */}
              <If when={!!task()?.last_error}>
                <Alert
                  status="danger"
                  title="运行失败"
                  description={task()?.last_error ?? ""}
                  width="100%"
                  action={
                    <StyledButton
                      label="复制"
                      variant={4}
                      size="sm"
                      onPress={() =>
                        void Clipboard.writeText(task()?.last_error ?? "").then(() =>
                          announce("已复制失败原因"),
                        )
                      }
                    />
                  }
                />
              </If>

              {/* 5. 最终写出来的正文结果（放在步骤之后，按自然顺序收尾） */}
              <If when={hasResultText()}>
                <View
                  style={{
                    borderRadius: 16,
                    minWidth: 0,
                    overflow: "hidden",
                    backgroundColor: T.surface,
                    boxShadow: TShadow.surface,
                    padding: 14,
                    gap: 10,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: T.muted, flex: 1 }}>
                      最终结果
                    </Text>
                    <StyledButton
                      label="复制"
                      variant={4}
                      size="sm"
                      onPress={() =>
                        void Clipboard.writeText(resultTranscript(resultPlan())).then(() =>
                          announce("已复制结果"),
                        )
                      }
                    />
                  </View>
                  <Markdown
                    markdown={resultPlan().text}
                    selectable
                    links="open"
                    fontSize={13.5}
                    lineHeight={20.5}
                    color={T.foreground}
                  />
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
              const t = props.target()
              if (t) cancelTask(t.id)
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
      heading="取消这个任务？"
      body="任务会立刻停止；已产生的副作用不会回滚。"
      cancel="先留着"
      confirm="取消任务"
      confirmVariant={6}
      status="warning"
      onConfirm={props.onConfirm}
    />
  )
}
