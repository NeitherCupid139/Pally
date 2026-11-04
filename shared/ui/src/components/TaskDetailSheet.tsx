// TaskDetailSheet —— 本机任务详情（底部抽屉）。
//
// 数据来自宿主桥的 `taskDetail`（`task.show` 全量 + `audit.list` 审计事件），
// 打开时经 `requestTaskDetail` 拉取；纯展示 + 「取消任务」意图转发
// （`cancelTask` 经宿主桥 POST /v1/task/cancel，业务判定在 CLI）。
//
// 展示内容（全部来自 CLI 契约，无本地推断）：
// - 状态、创建/更新时间、失败原因（last_error）、结果（result）；
// - 审计事件时间线：policy_evaluated（风险与理由）/ tool_started / tool_finished /
//   approval_requested / approval_decided / state_changed；
// - 待审批行：动作 + 资源 + 风险 + 过期时间，并给「去审批」入口
//   （真正的确认仍走宿主原生面板，P0.11）。

import { Text, View, computed, signal, effect, type Accessor } from "nsh"
import { AlertDialog, BottomSheet } from "../../../components/src/kit/kit-overlays"
import { StyledButton } from "../../../components/src/kit/kit"
import { Icons } from "../../../components/src/Icons"
import {
  bridgeCommand,
  cancelTask,
  clearTaskSession,
  liveApprovals,
  requestTaskDetail,
  sessionClearResult,
  taskDetail,
  taskDetailLoading,
  type LiveTask,
} from "../bridge"

/** 审计事件行（`audit.list` 的 EventView）。 */
type AuditEvent = { event_id: string; seq: number; created_at: number; kind: string; payload: unknown }
import { msgTime } from "../lib"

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

/** 审计事件 kind → 一行摘要（结构化载荷不含密钥与正文，见契约）。 */
function eventLine(kind: string, payload: unknown): { title: string; sub?: string } {
  const p = (payload ?? {}) as Record<string, unknown>
  switch (kind) {
    case "task_created":
      return { title: "任务创建" }
    case "state_changed":
      return { title: `状态 ${p.from} → ${p.to}` }
    case "policy_evaluated": {
      const allowed = p.allowed === true
      return {
        title: `策略判定 · 风险 ${p.risk} ${allowed ? "放行" : "需审批"}`,
        sub: typeof p.reason === "string" ? p.reason : undefined,
      }
    }
    case "approval_requested":
      return { title: "发起审批请求" }
    case "approval_decided":
      return {
        title: p.approved ? "审批通过" : "审批拒绝",
        sub: typeof p.reason === "string" && p.reason ? p.reason : undefined,
      }
    case "tool_started":
      return { title: `调用工具 ${p.tool}`, sub: `幂等键 ${p.idempotency_key}` }
    case "tool_finished":
      return { title: `工具完成 ${p.tool}`, sub: p.ok ? "成功" : "失败" }
    case "agent_message":
      return { title: `助理消息（${p.role}）`, sub: typeof p.preview === "string" ? p.preview : undefined }
    case "note":
      return { title: "备注", sub: typeof p.text === "string" ? p.text : undefined }
    default:
      return { title: kind }
  }
}

/** 时间戳（毫秒）→ 摘要时间文案；无效值给空串。 */
const at = (ms?: number) => (ms && ms > 0 ? msgTime(ms) : "")

export default function TaskDetailSheet(props: {
  /** 目标任务；null = 抽屉关闭。 */
  target: () => LiveTask | null
  onClose: () => void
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
  /** 该任务当前的待审批（存在即显示「为什么问你」摘要）。 */
  const approval = computed(() =>
    liveApprovals().find((a) => props.target() !== null && a.task_id === props.target()!.id),
  )
  const cancellable = computed(() => {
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

  return (
    // 浮层**不能**包在 `display: "none"` 里：iOS 上整棵子树被裁掉，
    // 抽屉永远不出现（实测点击任务行后 `detailTarget` 已置位，界面无反应）。
    // 改为按 `open()` 条件挂载（C-28 的口径）。
    <If when={open()}>
      <>
      <BottomSheet
        open={open}
        onOpenChange={() => props.onClose()}
        snapPoints={[520]}
        title="任务详情"
        description={task()?.id}
      >
        <If when={open()}>
          <View style={{ gap: 12, paddingBottom: 8 }}>
            {/* 头：标题 + 状态徽章 */}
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
                  variant={2}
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

            {/* 失败原因 / 结果（CLI 给什么显示什么，不推断） */}
            <If when={!!task()?.last_error}>
              <View
                style={{
                  borderRadius: 12,
                  backgroundColor: "#FDE8E8",
                  padding: 12,
                  gap: 4,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: "#B91C1C" }}>失败原因</Text>
                <Text style={{ fontSize: 12.5, lineHeight: 18, color: "#7F1D1D" }}>
                  {task()?.last_error}
                </Text>
              </View>
            </If>
            <If when={!!task()?.result}>
              <View
                style={{
                  borderRadius: 12,
                  backgroundColor: "rgba(0,0,0,0.04)",
                  padding: 12,
                  gap: 4,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: "rgba(0,0,0,0.5)" }}>
                  结果
                </Text>
                <Text style={{ fontSize: 12.5, lineHeight: 18, color: "rgba(0,0,0,0.8)" }}>
                  {task()?.result}
                </Text>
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
                    onPress={() => bridgeCommand("decideApproval", { id: approval()!.id })}
                  />
                </View>
              </View>
            </If>

            {/* 审计时间线 */}
            <Text style={{ fontSize: 12.5, fontWeight: "600", color: "rgba(0,0,0,0.5)" }}>
              审计记录
            </Text>
            <If
              when={loading()}
              else={
                <If when={events().length > 0} else={
                  <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>
                    暂无审计事件。
                  </Text>
                }>
                  <View style={{ gap: 0 }}>
                    <Each of={events()} key={(e: AuditEvent) => e.event_id}>
                      {(e: Accessor<AuditEvent>) => {
                        const line = eventLine(e().kind, e().payload)
                        return (
                          <View
                            style={{
                              flexDirection: "row",
                              gap: 10,
                              paddingVertical: 7,
                              borderBottomWidth: 1,
                              borderBottomColor: "rgba(0,0,0,0.05)",
                            }}
                          >
                            <Text
                              style={{
                                width: 44,
                                fontSize: 11,
                                color: "rgba(0,0,0,0.35)",
                                fontVariant: ["tabular-nums"],
                              }}
                            >
                              {at(e().created_at) || "—"}
                            </Text>
                            <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                              <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.8)" }}>
                                {line.title}
                              </Text>
                              <If when={!!line.sub}>
                                <Text
                                  style={{
                                    numberOfLines: 2,
                                    fontSize: 11.5,
                                    lineHeight: 16,
                                    color: "rgba(0,0,0,0.45)",
                                  }}
                                >
                                  {line.sub}
                                </Text>
                              </If>
                            </View>
                          </View>
                        )
                      }}
                    </Each>
                  </View>
                </If>
              }
            >
              <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>加载中…</Text>
            </If>
          </View>
        </If>
      </BottomSheet>

      {/* 取消任务二次确认 */}
      <If
        when={confirmCancel()}
        else={<View style={{ display: "none" }} />}
      >
        <CancelConfirm
          onConfirm={() => {
            const t = props.target()
            if (t) cancelTask(t.id)
            confirmCancel.set(false)
            props.onClose()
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
