// BillingDialogs —— 升级订阅弹窗与额度用量弹窗。
//
// 职责：只做套餐展示 / 选档 / 跳转收银台触发与 CLI 用量展示，所有权益裁决与配额限制
// 均由 apps/cli 与 apps/server 承担（ADR-0016）。

import { Text, View, effect, signal, windowSize } from "nsgo"
import { CloseButton } from "../../../components/src/kit/kit-buttons"
import { Badge } from "../../../components/src/kit/kit-display"
import { Track } from "../../../components/src/kit/kit-feedback"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { Tabs } from "../../../components/src/kit/kit-navigation"
import { Modal } from "../../../components/src/kit/kit-overlays"
import { StyledButton, T } from "../../../components/src/kit/kit"
import { Icons } from "../../../components/src/Icons"
import {
  billingResult,
  bridgeOnline,
  openBillingCheckout,
  settingsCall,
  type BillingStatusView,
} from "../bridge"
import { TIERS, type TierId } from "./onboarding/tiers"
import { PlanStampCard } from "./PlanStampCard"
import { t } from "../i18n"

export type PaidTierId = "plus" | "pro"

/** 把 CLI `/v1/billing/status` 归一成当前生效的套餐 ID（未激活一律视为 free，历史 ultra 归并至 pro）。 */
export function effectivePlanFromStatus(status: BillingStatusView | null | undefined): TierId {
  if (!status || status.status !== "active") return "free"
  if (status.plan === "plus") return "plus"
  if (status.plan === "pro" || status.plan === "ultra") return "pro"
  return "free"
}

export function planTitleFor(planId: string | undefined): string {
  const found = TIERS.find((t) => t.id === planId)
  return found ? found.title : "Free"
}

function formatResetDate(tsMs: number | null | undefined): string {
  if (typeof tsMs !== "number" || !Number.isFinite(tsMs) || tsMs <= 0) return t("billing.resetMonday")
  const d = new Date(tsMs)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return t("billing.resetDate", { date: `${y}/${m}/${day}` })
}

/** 升级订阅计划弹窗：先展示各档权益与金额，选定后再点「前往 DodoPay 付款」跳转。 */
export function UpgradePlanDialog(props: {
  open: () => boolean
  onClose: () => void
  currentPlan: () => TierId
  authenticated: () => boolean
  onCheckout?: (plan: PaidTierId) => void
}) {
  const billingInterval = signal<"monthly" | "yearly">("monthly")
  const selectedTier = signal<TierId>("pro")
  const submitted = signal(false)
  let wasOpen = false

  effect(() => {
    const isOpen = props.open()
    if (isOpen && !wasOpen) {
      submitted.set(false)
      billingResult.set(null)
      const cur = props.currentPlan()
      selectedTier.set(cur === "pro" ? "pro" : cur === "plus" ? "pro" : "pro")
    }
    wasOpen = isOpen
  })

  const selectedConfig = () => TIERS.find((t) => t.id === selectedTier()) ?? TIERS[2]!
  const isBlocked = () => selectedTier() === "free" || selectedTier() === props.currentPlan()
  const activePrice = () =>
    billingInterval() === "monthly" ? selectedConfig().monthlyPrice : selectedConfig().yearlyPrice
  const primaryLabel = () => {
    if (selectedTier() === props.currentPlan()) return t("billing.currentPlanBtn")
    if (selectedTier() === "free") return t("billing.freeTierBtn")
    const unit = billingInterval() === "monthly" ? t("billing.unitMonth") : t("billing.unitYear")
    return t("billing.payBtn", { price: activePrice(), unit })
  }

  const checkout = () => {
    if (isBlocked()) return
    submitted.set(true)
    const plan = selectedTier() as PaidTierId
    if (props.onCheckout) props.onCheckout(plan)
    else openBillingCheckout(plan)
  }

  return (
    <Modal open={props.open} onClose={props.onClose} width={760} padding={0}>
      <View style={{ width: "100%", flexDirection: "column" }}>
        {/* 顶栏：标题 + 月/年切换 + 关闭 */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
            paddingHorizontal: 24,
            paddingTop: 20,
            paddingBottom: 14,
            borderBottomWidth: 1,
            borderBottomColor: T.surfaceSeparator,
          }}
        >
          <View style={{ flex: 1, minWidth: 200, gap: 2 }}>
            <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: T.foreground }}>
              {t("billing.upgradeTitle")}
            </Text>
            <Text style={{ fontSize: 13, color: T.muted }}>
              {t("billing.upgradeSubtitle")}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Tabs
              size="sm"
              tabs={[t("billing.monthly"), t("billing.yearlySave")]}
              active={() => (billingInterval() === "monthly" ? 0 : 1)}
              onChange={(index) => billingInterval.set(index === 0 ? "monthly" : "yearly")}
            />
            <CloseButton label={t("common.close")} onPress={props.onClose} />
          </View>
        </View>

        <ScrollShadow
          maxHeight={Math.max(240, windowSize().height - 230)}
          contentStyle={{ paddingHorizontal: 24, paddingVertical: 18, gap: 12 }}
        >
          <If when={bridgeOnline() && !props.authenticated()}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                borderRadius: 12,
                backgroundColor: T.warningSoft,
                paddingHorizontal: 12,
                paddingVertical: 10,
              }}
            >
              <Icons name="triangle-alert" size={15} color={T.warningSoftFg} />
              <Text style={{ flex: 1, fontSize: 12.5, lineHeight: 18, color: T.warningSoftFg }}>
                {t("billing.signInRequired")}
              </Text>
            </View>
          </If>

          <View
            style={{
              display: "grid",
              gridTemplateColumns: windowSize().width >= 680 ? "repeat(3, 1fr)" : "1fr",
              gap: 14,
            }}
          >
            {TIERS.map((t) => (
              <PlanStampCard
                tier={t}
                billingInterval={billingInterval}
                selected={() => selectedTier() === t.id}
                current={() => props.currentPlan() === t.id}
                onPress={() => selectedTier.set(t.id)}
              />
            ))}
          </View>
        </ScrollShadow>

        {/* 底栏：支付反馈与确认付款钮 */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
            paddingHorizontal: 24,
            paddingVertical: 16,
            borderTopWidth: 1,
            borderTopColor: T.surfaceSeparator,
          }}
        >
          <View style={{ flex: 1, minWidth: 180 }}>
            <If
              when={!!billingResult() && !billingResult()!.ok}
              else={
                <If
                  when={submitted() && !!billingResult()?.ok}
                  else={
                    <Text style={{ fontSize: 12, color: T.muted }}>
                      {t("billing.checkoutHint")}
                    </Text>
                  }
                >
                  <Text style={{ fontSize: 12, lineHeight: 17, color: T.successSoftFg }}>
                    {t("billing.checkoutOpened")}
                  </Text>
                </If>
              }
            >
              <Text style={{ fontSize: 12, lineHeight: 17, color: T.dangerSoftFg }}>
                {billingResult()?.error ?? t("billing.unavailable")}
              </Text>
            </If>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <StyledButton label={t("common.cancel")} variant={4} size="md" onPress={props.onClose} />
            <StyledButton
              label={primaryLabel}
              variant={0}
              size="md"
              disabled={isBlocked}
              onPress={checkout}
            />
          </View>
        </View>
      </View>
    </Modal>
  )
}

/** 额度与用量弹窗：展示当前套餐与本周剩余额度（底层由 CLI 隐藏 token pool 计算，不暴露池容量与原始耗量）。 */
export function QuotaDialog(props: {
  open: () => boolean
  onClose: () => void
  onUpgrade: () => void
  onStatusLoaded?: (s: BillingStatusView) => void
}) {
  const status = signal<BillingStatusView | null>(null)
  const loading = signal(false)
  const error = signal<string | null>(null)
  let reqSeq = 0
  let wasOpen = false

  const load = async (refresh = false) => {
    const seq = ++reqSeq
    loading.set(true)
    error.set(null)
    try {
      const billingRes = await settingsCall(refresh ? "billing.status.refresh" : "billing.status")
      if (seq !== reqSeq) return

      if (billingRes.ok && billingRes.data && typeof billingRes.data === "object") {
        const nextStatus = billingRes.data as BillingStatusView
        status.set(nextStatus)
        props.onStatusLoaded?.(nextStatus)
      } else {
        error.set(billingRes.error || t("billing.quotaLoadFailed"))
      }
    } catch {
      if (seq === reqSeq) error.set(t("billing.quotaFetchFailed"))
    } finally {
      if (seq === reqSeq) loading.set(false)
    }
  }

  effect(() => {
    const isOpen = props.open()
    if (isOpen && !wasOpen) {
      void load(false)
    }
    wasOpen = isOpen
  })

  const effectivePlan = () => effectivePlanFromStatus(status())
  const tierInfo = () => TIERS.find((item) => item.id === effectivePlan()) ?? TIERS[0]!
  const statusLabel = (): string => {
    const s = status()
    if (!s) return loading() ? t("common.loading") : t("common.unknown")
    if (!s.authenticated) return t("billing.statusLocal")
    if (s.status === "active" && effectivePlan() !== "free") return t("common.active")
    if (s.status === "canceled") return t("common.canceled")
    if (s.status === "offline") return t("billing.statusOffline")
    return t("billing.statusFree")
  }
  const statusBadgeColor = () => {
    const s = status()
    if (!s) return "default" as const
    if (!s.authenticated) return "default" as const
    if (s.status === "active" && effectivePlan() !== "free") return "success" as const
    if (s.status === "canceled" || s.status === "offline") return "warning" as const
    return "accent" as const
  }

  const weeklyRemaining = (): number | null => {
    const pct = status()?.weekly_remaining_percent
    return typeof pct === "number" ? Math.min(100, Math.max(0, Math.round(pct))) : null
  }
  const remainingRatio = () => {
    const pct = weeklyRemaining()
    return pct == null ? 0 : pct / 100
  }

  return (
    <Modal open={props.open} onClose={props.onClose} width={520} padding={0}>
      <View style={{ width: "100%", flexDirection: "column" }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            paddingHorizontal: 24,
            paddingTop: 20,
            paddingBottom: 14,
            borderBottomWidth: 1,
            borderBottomColor: T.surfaceSeparator,
          }}
        >
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: T.foreground }}>
              {t("billing.quotaTitle")}
            </Text>
            <Text style={{ fontSize: 13, color: T.muted }}>
              {t("billing.quotaSubtitle")}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <StyledButton
              label={() => (loading() ? t("common.refreshing") : t("common.refresh"))}
              variant={2}
              size="sm"
              disabled={() => loading()}
              onPress={() => void load(true)}
            />
            <CloseButton label={t("common.close")} onPress={props.onClose} />
          </View>
        </View>

        <ScrollShadow
          maxHeight={Math.max(220, windowSize().height - 190)}
          contentStyle={{ padding: 24, gap: 16 }}
        >
          <If when={!!error()}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                borderRadius: 12,
                backgroundColor: T.dangerSoft,
                paddingHorizontal: 12,
                paddingVertical: 10,
              }}
            >
              <Icons name="triangle-alert" size={15} color={T.dangerSoftFg} />
              <Text style={{ flex: 1, fontSize: 12.5, lineHeight: 18, color: T.dangerSoftFg }}>
                {error() ?? ""}
              </Text>
            </View>
          </If>

          {/* 1. 当前套餐 */}
          <View
            style={{
              borderRadius: 16,
              backgroundColor: T.surfaceSecondary,
              borderWidth: 1,
              borderColor: T.border,
              padding: 16,
              gap: 10,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Text style={{ fontSize: 16, fontWeight: "700", color: T.foreground }}>
                    {t("billing.currentPlanHeading", { plan: tierInfo().title })}
                  </Text>
                  <Badge standalone color={statusBadgeColor()} variant="soft">
                    {statusLabel()}
                  </Badge>
                </View>
                <Text style={{ fontSize: 12.5, color: T.muted }}>
                  {effectivePlan() === "free"
                    ? t("billing.freeDesc")
                    : t("billing.paidDesc", { price: tierInfo().monthlyPrice })}
                </Text>
              </View>
              <StyledButton
                label={t("billing.upgradeBtn")}
                variant={0}
                size="sm"
                onPress={() => {
                  props.onClose()
                  props.onUpgrade()
                }}
              />
            </View>
          </View>

          {/* 2. 本周剩余额度 */}
          <View
            style={{
              borderRadius: 16,
              backgroundColor: T.surfaceSecondary,
              borderWidth: 1,
              borderColor: T.border,
              padding: 16,
              gap: 10,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <Text style={{ fontSize: 14, fontWeight: "600", color: T.foreground }}>
                {t("billing.weeklyRemaining")}
              </Text>
              <Text style={{ fontSize: 14, fontWeight: "700", color: T.foreground, fontVariant: ["tabular-nums"] }}>
                {weeklyRemaining() != null
                  ? weeklyRemaining()! <= 0
                    ? t("billing.exhausted")
                    : t("billing.remainingPct", { pct: weeklyRemaining()! })
                  : status() && !status()!.authenticated
                    ? t("billing.unlimited")
                    : loading()
                      ? t("common.loadingDots")
                      : "—"}
              </Text>
            </View>
            <If
              when={weeklyRemaining() != null}
              else={
                <Text style={{ fontSize: 12, color: T.muted }}>
                  {status() && !status()!.authenticated
                    ? t("billing.offlineUnlimitedHint")
                    : t("billing.fetchingQuota")}
                </Text>
              }
            >
              <Each of={[remainingRatio()]} key={(v) => String(v)}>
                {(v) => (
                  <Track
                    value={v()}
                    height={6}
                    color={v() <= 0.15 ? "warning" : "accent"}
                  />
                )}
              </Each>
              <Text style={{ fontSize: 12, color: T.muted }}>
                {formatResetDate(status()?.weekly_resets_at)}
              </Text>
            </If>
          </View>
        </ScrollShadow>
      </View>
    </Modal>
  )
}
