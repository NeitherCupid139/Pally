// TaskDetailPage —— 本机任务详情（会话区 / 任务页里推入的一层页面）。
//
// 数据来自宿主桥的 `taskDetail`（`task.show` 全量 + `audit.list` 审计事件），
// 打开时经 `requestTaskDetail` 拉取；纯展示 + 「取消任务」意图转发
// （`cancelTask` 经宿主桥 POST /v1/task/cancel，业务判定在 CLI）。
//
// 形态：铺满父容器的一层页面（不是底部抽屉）——进场 / 退场沿 `EASE_TRAVEL`
// 从右侧平移，用户按下返回时位移量才读一次（窗口缩放不重放）。返回头两种宿主：
// 移动任务页自带（默认）；右侧面板内嵌不画（`bare`），返回由面板顶栏承担并经
// `backRef` 调这里的退场动画（2026-11-15 人工指示：返回按钮在顶栏、页面不带
// 自己的底色）。
//
// 展示内容（全部来自 CLI 契约，无本地推断）：
// - 状态、创建/更新时间、失败原因（last_error）、结果（result）；
// - 执行记录：助理中途说过什么、调用了哪些工具（含 MCP）、哪一步在等确认
//   （`ThoughtTrace` 的思考轨迹，用户视角；状态流转 / 策略判定等审计细节不在其中）；
// - 待审批行：动作 + 资源 + 风险 + 过期时间，并给「去审批」入口
//   （决定由应用内 Kit 审批弹窗采集，2026-11-11）。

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
import { TextView } from "nsh/base"
import { markdownTableStyles } from "../../../components/src/kit/kit-display"
import { AlertDialog } from "../../../components/src/kit/kit-overlays"
import { StyledButton } from "../../../components/src/kit/kit"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { Icons } from "../../../components/src/Icons"
import { EASE_TRAVEL, TDuration } from "../../../components/src/kit/motion"
import {
  bridgeCommand,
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
import { CardMessageView } from "./Messages"
import ThoughtTrace from "./ThoughtTrace"
import ApprovalDialog from "./ApprovalDialog"
import { planCardReply, type CardPlan } from "../card-directive"
import { cardToText, weatherToText } from "../card-text"
import { msgTime, uid } from "../lib"
import type { Message } from "../data"

/** 任务结果 → 可粘贴文本：正文 + 卡片确定性转写（与会话「导出对话」同一口径），
 *  审批 / 提问卡没有可转写内容，跳过。 */
function resultTranscript(plan: CardPlan): string {
  const parts: string[] = []
  if (plan.text.trim() !== "") parts.push(plan.text)
  for (const m of plan.messages) {
    if (m.kind === "card") parts.push(cardToText(m.card))
    else if (m.kind === "weather" && m.state === "ready" && m.data) parts.push(weatherToText(m.data))
  }
  return parts.join("\n\n")
}

/** 结果 → 卡片计划的内容缓存：同一段结果正文只拆一次。
 *
 *  `resultPlan` 是 computed，任务详情每次刷新（轮询回包、重开详情）都会重算；
 *  而 `planCardReply` 每次都调 `newId()` 生成新 id。抽签卡的抽中结果按
 *  `seedKey = 消息 id` 缓存（kit-pick 的 PICKED），id 一变就等于**重新抽一次**
 *  ——重开详情会看到另一个结果，这是错的。按结果正文缓存后，同一段结果拿到的
 *  消息 id 恒定，抽签 / 密码这类「本机生成」的卡在重挂载后保持不变。 */
const PLAN_CACHE = new Map<string, CardPlan>()
const PLAN_CACHE_MAX = 8

function planForResult(raw: string): CardPlan {
  const hit = PLAN_CACHE.get(raw)
  if (hit) return hit
  const plan = planCardReply(raw, () => uid("detail-card"))
  // 只留最近几条：详情页一次只看一个任务，缓存只为跨重算稳定，不必长大。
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

/** 任务状态 → 中文标签与色调（与 Tasks 页 `CLI_KIND` 同口径）。 */
const STATE_LABEL: Record<string, { label: string; fg: string; bg: string }> = {
  queued: { label: "排队中", fg: "#2F6BEA", bg: "#DEEBFA" },
  running: { label: "运行中", fg: "#2F6BEA", bg: "#DEEBFA" },
  waiting_approval: { label: "等你确认", fg: "#B45309", bg: "#FBEBDD" },
  succeeded: { label: "已完成", fg: "#1F8A47", bg: "#DFF0E4" },
  failed: { label: "运行失败", fg: "#B91C1C", bg: "#FDE8E8" },
  cancelled: { label: "已取消", fg: "rgba(0,0,0,0.5)", bg: "rgba(0,0,0,0.06)" },
  timed_out: { label: "已超时", fg: "#B91C1C", bg: "#FDE8E8" },
  rejected: { label: "被拒绝", fg: "#B91C1C", bg: "#FDE8E8" },
  interrupted: { label: "被中断", fg: "rgba(0,0,0,0.5)", bg: "rgba(0,0,0,0.06)" },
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
  // 打开时拉一次详情；关闭时清掉旧数据，防上一次内容闪现。
  effect(() => {
    const t = props.target()
    if (t) requestTaskDetail(t.id)
    else taskDetail.set(null)
  })
  const open = () => props.target() !== null
  const detail = () => taskDetail()
  const loading = () => taskDetailLoading()
  const task = () => detail()?.task ?? props.target()
  const stateMeta = () => {
    const s = task()?.state ?? ""
    return (
      STATE_LABEL[s] ?? { label: s, fg: "rgba(0,0,0,0.5)", bg: "rgba(0,0,0,0.06)" }
    )
  }
  const events = computed(() => detail()?.events ?? [])
  /** 结果正文里的卡片围栏拆成 ready 卡片消息（与会话页同口径，见 C-79）；
   *  稳定 id 按结果正文缓存，重算不换 id（否则抽签卡会重抽，见 planForResult）。 */
  const resultPlan = computed(() => planForResult(task()?.result ?? ""))
  /** 该任务当前的待审批（存在即显示「为什么问你」摘要）。 */
  const approval = computed(() =>
    liveApprovals().find((a) => props.target() !== null && a.task_id === props.target()!.id),
  )
  const cancellable = computed(() => {
    const s = task()?.state
    return s === "queued" || s === "running" || s === "waiting_approval"
  })
  /** 轨迹表头：任务仍在推进 → 流式「思考中」，否则定格成状态名。 */
  const working = computed(() => {
    const s = task()?.state
    return s === "queued" || s === "running" || s === "waiting_approval"
  })
  /** 只有终态任务可清会话（CLI 侧同样拒绝非终态，双保险）。 */
  const clearable = computed(() => {
    const s = task()?.state
    return !!s && !["queued", "running", "waiting_approval", "interrupted"].includes(s)
  })
  const clearError = computed(() => {
    const r = sessionClearResult()
    return r && r.taskId === task()?.id && !r.ok ? r.error : null
  })
  // 取消是二次确认（AlertDialog 承担，与侧栏删除同一套交互）。
  const confirmCancel = signal(false)
  /** 「去审批」的二次确认目标（应用内 Kit 审批弹窗）。 */
  const approvalTarget = signal<LiveApproval | null>(null)

  /** 推入位移：起点在容器右侧之外。按窗口宽取整——宽于容器只会多滑一截，
   *  不会露出半页；只在动作发生的那一刻读（`untracked`），窗口变宽不重放。 */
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
  /** 返回：先退场，再让父级清掉目标（父级清空即卸载本页）。 */
  const back = async () => {
    if (still) {
      props.onClose()
      return
    }
    await slide.timing(travel(), { duration: PUSH_OUT_MS, easing: EASE_TRAVEL })
    props.onClose()
  }
  // 面板内嵌：顶栏返回钮经 backRef 调本页的 back——退场动画在这里，顶栏不管。
  // 组件体只跑一次（C-28），`back` 闭包全靠访问器读状态，跨开关周期都有效。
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
            backgroundColor: props.bg ?? "#fff",
            transform: [{ translateX: slide }],
          }}
        >
          {/* 返回头：移动任务页形态（与对话页顶栏同高 56）。面板内嵌 `bare`
              不画——返回在面板顶栏，页面直接从内容开始。 */}
          <If when={!props.bare}>
            <View
              style={{
                flexShrink: 0,
                height: 56,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingHorizontal: 8,
                borderBottomWidth: 1,
                borderBottomColor: "rgba(0,0,0,0.06)",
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
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={{
                    numberOfLines: 1,
                    fontSize: 16,
                    fontWeight: "600",
                    letterSpacing: -0.2,
                    color: "#050505",
                  }}
                >
                  任务详情
                </Text>
                <Text style={{ numberOfLines: 1, fontSize: 11, color: "rgba(0,0,0,0.4)" }}>
                  {task()?.id}
                </Text>
              </View>
            </View>
          </If>

          <ScrollShadow
            style={{ flex: 1, minHeight: 0 }}
            edge={props.bg ?? "#fff"}
            scrollbar={props.scrollbar}
            contentStyle={{ padding: 16, paddingBottom: 28 }}
          >
            <View style={{ gap: 12 }}>
              {/* 头：状态徽章 + 可用动作 */}
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View
                  style={{
                    borderRadius: 999,
                    backgroundColor: stateMeta().bg,
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: stateMeta().fg }}>
                    {stateMeta().label}
                  </Text>
                </View>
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
                    variant={6}
                    size="sm"
                    onPress={() => clearTaskSession(task()?.id ?? "")}
                  />
                </If>
              </View>
              <If when={!!clearError()}>
                <Text style={{ fontSize: 12, color: "#B42318" }}>{clearError()}</Text>
              </If>
              <Text style={{ fontSize: 16, fontWeight: "600", letterSpacing: -0.2, lineHeight: 22 }}>
                {task()?.title || "…"}
              </Text>

              {/* 元信息行 */}
              <View style={{ flexDirection: "row", gap: 14, flexWrap: "wrap" }}>
                <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
                  创建 {at(task()?.created_at) || "—"}
                </Text>
                <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
                  更新 {at(task()?.updated_at) || "—"}
                </Text>
              </View>

              {/* 失败原因 / 结果（CLI 给什么显示什么，不推断）；两块都可一键复制
                  （会话页气泡有复制扇、详情页正文也应能拿走，行为对称）。 */}
              <If when={!!task()?.last_error}>
                <View
                  style={{
                    borderRadius: 12,
                    backgroundColor: "#FDE8E8",
                    padding: 12,
                    gap: 4,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: "#B91C1C", flex: 1 }}>失败原因</Text>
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
                  </View>
                  <Text style={{ fontSize: 12.5, lineHeight: 18, color: "#7F1D1D" }}>
                    {task()?.last_error}
                  </Text>
                </View>
              </If>
              <If when={!!task()?.result}>
                <View
                  style={{
                    borderRadius: 12,
                    minWidth: 0,
                    overflow: "hidden",
                    backgroundColor: "rgba(0,0,0,0.04)",
                    padding: 12,
                    gap: 4,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: "rgba(0,0,0,0.5)", flex: 1 }}>
                      结果
                    </Text>
                    <StyledButton
                      label="复制"
                      variant={4}
                      size="sm"
                      onPress={() =>
                        void Clipboard.writeText(resultTranscript(resultPlan())).then(() =>
                          announce("已复制结果（卡片已转写成文本）"),
                        )
                      }
                    />
                  </View>
                  {/* 结果正文与会话同源（CLI 的任务结果）：所有卡片围栏（天气 /
                      地图 / 小票 / 股市 / Mermaid…）都拆成 ready 卡片，不再当
                      Markdown 代码块露出原始 JSON；其余正文按 Markdown 渲染。 */}
                  <TextView
                    markdown={resultPlan().text}
                    selectable
                    links="open"
                    style={{ maxWidth: "100%", minWidth: 0 }}
                    styles={{
                      ...markdownTableStyles(),
                      root: {
                        fontSize: 12.5,
                        lineHeight: 18,
                        color: "rgba(0,0,0,0.8)",
                        maxWidth: "100%",
                        minWidth: 0,
                      },
                      codeBlock: { maxWidth: "100%", minWidth: 0 },
                      codeBlockScroll: { maxWidth: "100%", minWidth: 0 },
                    }}
                  />
                  <Each of={resultPlan().messages} key={(m) => m.id}>
                    {(m) => (
                      <CardMessageView
                        m={() => m() as Extract<Message, { kind: "card" | "weather" }>}
                      />
                    )}
                  </Each>
                </View>
              </If>

              {/* 待审批摘要：为什么问你 */}
              <If when={!!approval()}>
                <View
                  style={{
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: "rgba(180, 83, 9, 0.3)",
                    backgroundColor: "#FDF2E3",
                    padding: 12,
                    gap: 6,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Icons name="triangle-alert" size={13} color="#B45309" />
                    <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#92400E" }}>
                      为什么问你 · 风险 {approval()!.risk}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 12.5, lineHeight: 18, color: "#92400E" }}>
                    {approval()!.action} · {approval()!.resource}
                  </Text>
                  <Text style={{ fontSize: 11.5, color: "rgba(146, 64, 14, 0.75)" }}>
                    过期 {at(approval()!.expires_at) || "—"}
                    {approval()!.requires_second_factor ? " · 需二次认证" : ""}
                  </Text>
                  <View style={{ alignSelf: "flex-start" }}>
                    <StyledButton
                      label="去审批"
                      variant={0}
                      size="sm"
                      onPress={() => {
                        const a = approval()
                        if (a) approvalTarget.set(a)
                      }}
                    />
                  </View>
                </View>
              </If>

              {/* 执行记录：思考轨迹自带状态表头（思考中 / 已完成），不再另加标题。 */}
              <ThoughtTrace
                events={events}
                working={working}
                doneLabel={() => stateMeta().label}
                loading={loading}
              />
            </View>
          </ScrollShadow>
        </View>

        {/* 审批二次确认：应用内 Kit 弹窗（2026-11-11 人工指示）。 */}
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
