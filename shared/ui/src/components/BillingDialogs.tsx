// BillingDialogs —— 升级订阅弹窗与额度用量弹窗。
//
// 职责：只做套餐展示 / 选档 / 跳转收银台触发与 CLI 用量展示，所有权益裁决与配额限制
// 均由 apps/cli 与 apps/server 承担（ADR-0016）。

import { Text, View, effect, signal, windowSize } from "nsh"
import { CloseButton } from "../../../components/src/kit/kit-buttons"
import { Badge } from "../../../components/src/kit/kit-display"
import { Track } from "../../../components/src/kit/kit-feedback"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { Tabs } from "../../../components/src/kit/kit-navigation"
import { Modal } from "../../../components/src/kit/kit-overlays"
import { StyledButton, T } from "../../../components/src/kit/kit"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../components/src/kit/motion"
import { Icons } from "../../../components/src/Icons"
import {
  billingResult,
  bridgeOnline,
  openBillingCheckout,
  settingsCall,
  type BillingStatusView,
  type UsageModelSummary,
  type UsageSummaryView,
} from "../bridge"
import { TIERS, type TierId } from "./onboarding/tiers"

export type PaidTierId = "plus" | "pro" | "ultra"

/** 把 CLI `/v1/billing/status` 归一成当前生效的套餐 ID（未激活一律视为 free）。 */
export function effectivePlanFromStatus(status: BillingStatusView | null | undefined): TierId {
  if (!status || status.status !== "active") return "free"
  if (status.plan === "plus" || status.plan === "pro" || status.plan === "ultra") {
    return status.plan
  }
  return "free"
}

export function planTitleFor(planId: string | undefined): string {
  const found = TIERS.find((t) => t.id === planId)
  return found ? found.title : "Free"
}

function formatNumber(n: number): string {
  return Math.max(0, Math.round(n)).toLocaleString("en-US")
}

function formatCostUsd(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return "$0.00"
  if (v < 0.01) return `$${v.toFixed(4)}`
  return `$${v.toFixed(2)}`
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
      selectedTier.set(cur === "pro" || cur === "ultra" ? "ultra" : "pro")
    }
    wasOpen = isOpen
  })

  const selectedConfig = () => TIERS.find((t) => t.id === selectedTier()) ?? TIERS[2]!
  const isBlocked = () => selectedTier() === "free" || selectedTier() === props.currentPlan()
  const activePrice = () =>
    billingInterval() === "monthly" ? selectedConfig().monthlyPrice : selectedConfig().yearlyPrice
  const primaryLabel = () => {
    if (selectedTier() === props.currentPlan()) return "当前方案"
    if (selectedTier() === "free") return "Free 免费档"
    const unit = billingInterval() === "monthly" ? "月" : "年"
    return `前往 DodoPay 付款 · US$${activePrice()}/${unit}`
  }

  const checkout = () => {
    if (isBlocked()) return
    submitted.set(true)
    const plan = selectedTier() as PaidTierId
    if (props.onCheckout) props.onCheckout(plan)
    else openBillingCheckout(plan)
  }

  return (
    <Modal open={props.open} onClose={props.onClose} width={720} padding={0}>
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
              升级订阅计划
            </Text>
            <Text style={{ fontSize: 13, color: T.muted }}>
              选择方案与计费周期，确认后再跳转 DodoPay 托管收银台付款
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Tabs
              size="sm"
              tabs={["每月", "年度 · 省 2 个月"]}
              active={() => (billingInterval() === "monthly" ? 0 : 1)}
              onChange={(index) => billingInterval.set(index === 0 ? "monthly" : "yearly")}
            />
            <CloseButton label="关闭" onPress={props.onClose} />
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
                请先登录 Pally 账户后再升级付费套餐
              </Text>
            </View>
          </If>

          <View
            style={{
              display: "grid",
              gridTemplateColumns: windowSize().width >= 680 ? "repeat(2, 1fr)" : "1fr",
              gap: 12,
            }}
          >
            {TIERS.map((t) => {
              const isCurrent = () => props.currentPlan() === t.id
              const isSelected = () => selectedTier() === t.id
              const monthlyEquivalent = () =>
                billingInterval() === "monthly" ? t.monthlyPrice : t.annualEquivalentMonthlyPrice
              const cardBadge = () => (isCurrent() ? "当前套餐" : t.badge)
              return (
                <View
                  onPress={() => selectedTier.set(t.id)}
                  role="button"
                  accessibilityLabel={`${t.title} 套餐`}
                  style={{
                    borderRadius: 16,
                    backgroundColor: isSelected() ? T.accentSoft : T.surfaceSecondary,
                    borderWidth: isSelected() ? 2 : 1,
                    borderColor: isSelected() ? T.accent : T.border,
                    padding: 16,
                    gap: 8,
                    ...MOTION_FEEDBACK,
                  }}
                  hoverStyle={{ borderColor: isSelected() ? T.accent : T.separatorTertiary }}
                  activeStyle={{ transform: [{ scale: 0.99 }] }}
                  focusStyle={{ boxShadow: FOCUS_RING }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <Text style={{ fontSize: 16, fontWeight: "700", color: T.foreground }}>
                      {t.title}
                    </Text>
                    <If when={!!cardBadge()}>
                      <View
                        style={{
                          paddingHorizontal: 8,
                          paddingVertical: 2,
                          borderRadius: 999,
                          backgroundColor: isCurrent()
                            ? T.successSoft
                            : t.recommended
                              ? T.accent
                              : T.defaultBg,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 10.5,
                            fontWeight: "600",
                            color: isCurrent()
                              ? T.successSoftFg
                              : t.recommended
                                ? T.accentFg
                                : T.muted,
                          }}
                        >
                          {cardBadge() ?? ""}
                        </Text>
                      </View>
                    </If>
                  </View>

                  <View style={{ flexDirection: "row", alignItems: "baseline", gap: 3, flexWrap: "wrap" }}>
                    <Text style={{ fontSize: 13, fontWeight: "600", color: T.foreground }}>US$</Text>
                    <Text style={{ fontSize: 24, fontWeight: "700", letterSpacing: -0.6, color: T.foreground }}>
                      {monthlyEquivalent()}
                    </Text>
                    <Text style={{ fontSize: 12, color: T.muted }}>/月</Text>
                    <If when={billingInterval() === "yearly" && t.yearlyPrice > 0}>
                      <Text style={{ marginLeft: 4, fontSize: 11.5, color: T.muted }}>
                        {`按年计费 · US$${t.yearlyPrice}/年`}
                      </Text>
                    </If>
                  </View>

                  <Text style={{ fontSize: 12.5, lineHeight: 17, color: T.muted }}>
                    {t.subtitle}
                  </Text>

                  <View style={{ gap: 4, marginTop: 2 }}>
                    <Text style={{ fontSize: 11.5, fontWeight: "600", color: T.muted }}>
                      {t.featuresIntro}
                    </Text>
                    {t.features.map((f) => (
                      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
                        <View style={{ marginTop: 2 }}>
                          <Icons name="check" size={12} color={T.accent} strokeWidth={2.4} />
                        </View>
                        <Text style={{ flex: 1, fontSize: 12, lineHeight: 16, color: T.foreground }}>
                          {f}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              )
            })}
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
                      付款将在浏览器中打开 DodoPay 安全收银台完成
                    </Text>
                  }
                >
                  <Text style={{ fontSize: 12, lineHeight: 17, color: T.successSoftFg }}>
                    已在浏览器打开 DodoPay 收银台，完成支付后点击「查看额度」刷新即可生效
                  </Text>
                </If>
              }
            >
              <Text style={{ fontSize: 12, lineHeight: 17, color: T.dangerSoftFg }}>
                {billingResult()?.error ?? "订阅通道不可用"}
              </Text>
            </If>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <StyledButton label="取消" variant={4} size="md" onPress={props.onClose} />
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

/** 额度与用量弹窗：展示当前套餐、24 小时任务配额与近 30 天模型调用统计。 */
export function QuotaDialog(props: {
  open: () => boolean
  onClose: () => void
  onUpgrade: () => void
  onStatusLoaded?: (s: BillingStatusView) => void
}) {
  const status = signal<BillingStatusView | null>(null)
  const usage = signal<UsageSummaryView | null>(null)
  const loading = signal(false)
  const error = signal<string | null>(null)
  let reqSeq = 0
  let wasOpen = false

  const load = async (refresh = false) => {
    const seq = ++reqSeq
    loading.set(true)
    error.set(null)
    try {
      const [billingRes, usageRes] = await Promise.all([
        settingsCall(refresh ? "billing.status.refresh" : "billing.status"),
        settingsCall("usage.summary"),
      ])
      if (seq !== reqSeq) return

      const errs: string[] = []
      if (billingRes.ok && billingRes.data && typeof billingRes.data === "object") {
        const nextStatus = billingRes.data as BillingStatusView
        status.set(nextStatus)
        props.onStatusLoaded?.(nextStatus)
      } else {
        errs.push(billingRes.error || "读取订阅状态失败")
      }

      if (usageRes.ok && usageRes.data && typeof usageRes.data === "object") {
        usage.set(usageRes.data as UsageSummaryView)
      } else {
        errs.push(usageRes.error || "读取用量汇总失败")
      }

      if (errs.length > 0) {
        error.set(errs[0]!)
      }
    } catch {
      if (seq === reqSeq) error.set("读取额度与用量失败")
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
  const tierInfo = () => TIERS.find((t) => t.id === effectivePlan()) ?? TIERS[0]!
  const statusLabel = (): string => {
    const s = status()
    if (!s) return loading() ? "读取中" : "未知"
    if (!s.authenticated) return "本地模式"
    if (s.status === "active" && effectivePlan() !== "free") return "生效中"
    if (s.status === "canceled") return "已取消"
    if (s.status === "offline") return "离线检查"
    return "免费版"
  }
  const statusBadgeColor = () => {
    const s = status()
    if (!s) return "default" as const
    if (!s.authenticated) return "default" as const
    if (s.status === "active" && effectivePlan() !== "free") return "success" as const
    if (s.status === "canceled" || s.status === "offline") return "warning" as const
    return "accent" as const
  }

  const quotaRatio = () => {
    const s = status()
    if (!s || !s.daily_tasks_limit || s.daily_tasks_limit <= 0) return 0
    return Math.min(1, Math.max(0, s.daily_tasks_used / s.daily_tasks_limit))
  }

  const usageModels = (): UsageModelSummary[] => usage()?.models ?? []
  const totalCalls = () => usageModels().reduce((sum, m) => sum + (m.calls || 0), 0)
  const totalTokens = () => usageModels().reduce((sum, m) => sum + (m.total || 0), 0)
  const totalCost = () => usageModels().reduce((sum, m) => sum + (m.cost_usd || 0), 0)

  return (
    <Modal open={props.open} onClose={props.onClose} width={560} padding={0}>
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
              额度与用量
            </Text>
            <Text style={{ fontSize: 13, color: T.muted }}>
              来自本机 pally CLI 的真实任务配额与模型调用记录
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <StyledButton
              label={() => (loading() ? "刷新中…" : "刷新")}
              variant={2}
              size="sm"
              disabled={() => loading()}
              onPress={() => void load(true)}
            />
            <CloseButton label="关闭" onPress={props.onClose} />
          </View>
        </View>

        <ScrollShadow
          maxHeight={Math.max(240, windowSize().height - 190)}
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
                    {`当前套餐：${tierInfo().title}`}
                  </Text>
                  <Badge standalone color={statusBadgeColor()} variant="soft">
                    {statusLabel()}
                  </Badge>
                </View>
                <Text style={{ fontSize: 12.5, color: T.muted }}>
                  {effectivePlan() === "free"
                    ? "免费版 · 登录后每 24 小时最多创建 20 个任务"
                    : `US$${tierInfo().monthlyPrice}/月 · 不限任务数量`}
                </Text>
              </View>
              <StyledButton
                label="升级套餐"
                variant={0}
                size="sm"
                onPress={() => {
                  props.onClose()
                  props.onUpgrade()
                }}
              />
            </View>
          </View>

          {/* 2. 24 小时任务额度 */}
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
                24 小时任务额度
              </Text>
              <Text style={{ fontSize: 13, fontWeight: "600", color: T.foreground, fontVariant: ["tabular-nums"] }}>
                {status()?.daily_tasks_limit != null
                  ? `${status()!.daily_tasks_used} / ${status()!.daily_tasks_limit} 个任务`
                  : `已创建 ${status()?.daily_tasks_used ?? 0} 个任务 · 不限次`}
              </Text>
            </View>
            <If
              when={status()?.daily_tasks_limit != null}
              else={
                <Text style={{ fontSize: 12, color: T.muted }}>
                  {status()?.authenticated
                    ? "当前订阅方案不限制 24 小时内创建的任务总数"
                    : "未登录本机离线模式不设每日任务上限"}
                </Text>
              }
            >
              <Each of={[quotaRatio()]} key={(v) => String(v)}>
                {(v) => (
                  <Track
                    value={v()}
                    height={6}
                    color={v() >= 0.9 ? "warning" : "accent"}
                  />
                )}
              </Each>
            </If>
          </View>

          {/* 3. 近 30 天模型用量 */}
          <View
            style={{
              borderRadius: 16,
              backgroundColor: T.surfaceSecondary,
              borderWidth: 1,
              borderColor: T.border,
              padding: 16,
              gap: 12,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <Text style={{ fontSize: 14, fontWeight: "600", color: T.foreground }}>
                {`近 ${usage()?.days ?? 30} 天模型用量`}
              </Text>
              <Text style={{ fontSize: 12, color: T.muted, fontVariant: ["tabular-nums"] }}>
                {`${formatNumber(totalCalls())} 次调用 · ${formatNumber(totalTokens())} tokens`}
                {totalCost() > 0 ? ` · ${formatCostUsd(totalCost())}` : ""}
              </Text>
            </View>

            <If
              when={usageModels().length > 0}
              else={
                <Text style={{ fontSize: 12.5, color: T.muted, paddingVertical: 6 }}>
                  {loading() ? "正在加载模型用量…" : "近 30 天暂无模型调用记录"}
                </Text>
              }
            >
              <View style={{ gap: 8 }}>
                <Each of={usageModels()} key={(m) => `${m.provider}:${m.model}`}>
                  {(m) => (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 12,
                        borderRadius: 12,
                        backgroundColor: T.surface,
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                      }}
                    >
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text style={{ numberOfLines: 1, fontSize: 13, fontWeight: "600", color: T.foreground }}>
                          {m().model}
                        </Text>
                        <Text style={{ numberOfLines: 1, fontSize: 11.5, color: T.muted }}>
                          {m().provider}
                        </Text>
                      </View>
                      <View style={{ alignItems: "flex-end", gap: 2 }}>
                        <Text style={{ fontSize: 12.5, fontWeight: "600", color: T.foreground, fontVariant: ["tabular-nums"] }}>
                          {`${formatNumber(m().total)} tokens`}
                        </Text>
                        <Text style={{ fontSize: 11.5, color: T.muted, fontVariant: ["tabular-nums"] }}>
                          {`${formatNumber(m().calls)} 次`}
                          {m().cost_usd > 0 ? ` · ${formatCostUsd(m().cost_usd)}` : ""}
                        </Text>
                      </View>
                    </View>
                  )}
                </Each>
              </View>
            </If>
          </View>
        </ScrollShadow>
      </View>
    </Modal>
  )
}
