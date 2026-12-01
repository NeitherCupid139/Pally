// ApprovalDialog —— 审批决定的二次确认（应用内 Kit AlertDialog）。
//
// 2026-11-11 人工指示：审批不再弹宿主原生 `NSAlert`，改用应用内弹窗组件。
// 分工不变的部分：风险等级、放行、哈希复核与状态转移全部在 CLI（Policy
// Engine / Approval Service）；这里只把用户的选择（批准 / 拒绝 + R3 二次
// 认证）作为意图经宿主桥转发给 `POST /v1/approval/decide`。
//
// 结果经宿主 `approvalDecision` 事件回填：成功关窗；失败留在窗内显示真实
// 原因，不静默吞掉。审批在别处被决定 / 过期时（快照里消失）也随之关窗。

import { Text, View, effect, signal } from "nsgo"
import { Input } from "nsgo/base"
import { AlertDialog } from "../../../components/src/kit/kit-overlays"
import { StyledButton } from "../../../components/src/kit/kit"
import { approvalIntent } from "./trace-rows"
import {
  approvalDecision,
  bridgeReady,
  decideApproval,
  liveApprovals,
  type LiveApproval,
} from "../bridge"
import { msgTime } from "../lib"
import { t } from "../i18n"

export default function ApprovalDialog(props: {
  /** 打开时钉住的那一条审批（快照对象在窗内不变）。 */
  approval: () => LiveApproval
  onClose: () => void
}) {
  const factor = signal("")
  const busy = signal(false)
  const localError = signal<string | null>(null)
  const needFactor = () => props.approval().requires_second_factor

  // 审批已不在快照里（过期 / 在别处被决定）：关窗。
  effect(() => {
    const id = props.approval().id
    if (!liveApprovals().some((a) => a.id === id)) props.onClose()
  })

  // 宿主回执：成功关窗，失败解除 busy 并显示原因。
  effect(() => {
    const r = approvalDecision()
    if (!r || r.id !== props.approval().id) return
    if (r.ok) props.onClose()
    else busy.set(false)
  })

  const remoteError = () => {
    const r = approvalDecision()
    return r && r.id === props.approval().id && !r.ok ? (r.error ?? t("approval.failed")) : null
  }
  const error = () => localError() ?? remoteError()

  const send = (approved: boolean) => {
    localError.set(null)
    if (!bridgeReady()) {
      localError.set(t("approval.bridgeOffline"))
      return
    }
    busy.set(true)
    decideApproval(props.approval().id, approved, approved ? factor() || undefined : undefined)
  }

  const heading = () => t("approval.heading")
  const body = () => {
    const a = props.approval()
    return `${approvalIntent(a.action, a.resource)}\n${t("approval.expires", { time: msgTime(a.expires_at) || "—" })}${a.requires_second_factor ? t("approval.secondFactorBadge") : ""}`
  }

  return (
    <AlertDialog
      open={() => true}
      onOpenChange={(open) => {
        if (!open && !busy()) props.onClose()
      }}
      heading={heading()}
      body={body()}
      status={props.approval().risk === "R3" ? "danger" : "warning"}
      actions={
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 8,
          }}
        >
          <StyledButton
            label={t("common.cancel")}
            variant={2}
            disabled={() => busy()}
            onPress={() => props.onClose()}
          />
          <StyledButton
            label={t("approval.reject")}
            variant={5}
            disabled={() => busy()}
            onPress={() => send(false)}
          />
          <StyledButton
            label={busy() ? t("approval.submitting") : t("approval.approve")}
            variant={0}
            disabled={() => busy() || (needFactor() && !factor())}
            onPress={() => send(true)}
          />
        </View>
      }
    >
      <If when={needFactor()}>
        <View style={{ marginTop: 12, gap: 6 }}>
          <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.8)" }}>
            {t("approval.secondFactorTitle")}
          </Text>
          <Input
            masked
            placeholder={t("approval.secondFactorPlaceholder")}
            onChange={({ value }) => factor.set(value)}
          />
          <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.5)" }}>
            {t("approval.secondFactorHint")}
          </Text>
        </View>
      </If>
      <If when={!!error()}>
        <Text style={{ marginTop: 10, fontSize: 12.5, lineHeight: 18, color: "#B91C1C" }}>
          {error()}
        </Text>
      </If>
    </AlertDialog>
  )
}
