import { Text, View, Image, signal, type JSX } from "nsgo"
import { Input } from "nsgo/base"
import { StyledButton } from "../../../../components/src/kit/kit"
import { ScrollShadow } from "../../../../components/src/kit/kit-controls"
import { Tabs } from "../../../../components/src/kit/kit-navigation"
import Avatar, { AppTile } from "../Avatar"
import { Icons } from "../../../../components/src/Icons"
import type { AppId, Look } from "../../data"
import {
  applyModelImport,
  billingResult,
  openBillingCheckout,
  bridgeOnline,
  modelImportState,
  modelImports,
  requestModelImportScan,
} from "../../bridge"
import { TIERS, type TierId, type SubscriptionTier, CHOICES } from "./tiers"
import { PlanStampCard } from "../PlanStampCard"
import { FlippableBadgeCard, SIGN_IN_PROVIDERS, PROVIDER_NAME, providerBadge, IMPORT_SOURCES, importSource, type SignInProviderId } from "./badge-card"

// 第 3 步内容（自 Onboarding.tsx 拆出，纯搬移）。

export function StepL3(props: {
  billingInterval: import("nsgo").Signal<"monthly" | "yearly">
  currentTier: () => SubscriptionTier
  desktop: boolean
  lk: import("nsgo").Signal<Look>
  name: import("nsgo").Signal<string>
}) {
  // 纯展示块：块内不建信号，读 props 访问器保持响应式（C-28）
  const { billingInterval, desktop, lk, name } = props
  return (
    <>
  <View style={{ gap: 8 }}>
    <Text
      style={{
        fontSize: desktop ? 30 : 24,
        fontWeight: "600",
        lineHeight: desktop ? 36 : 30,
        letterSpacing: -0.8,
        color: "#050505",
      }}
    >
      选择套餐
    </Text>
    <Text style={{ fontSize: 14.5, lineHeight: 22, color: "rgba(0,0,0,0.55)" }}>
      选择新套餐将替换您当前的套餐。随时可根据需要调整或取消。
    </Text>
    <View
      style={{
        marginTop: 14,
        padding: 14,
        borderRadius: 14,
        backgroundColor: "#F7F7F6",
        borderWidth: 1,
        borderColor: "rgba(0,0,0,0.05)",
        gap: 10,
      }}
    >
      <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
        当前计划
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Avatar look={lk()} size={36} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 14, fontWeight: "600" }}>{name()}</Text>
          <Text style={{ numberOfLines: 1, fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
            {props.currentTier().title} · US${billingInterval() === "monthly" ? props.currentTier().monthlyPrice : props.currentTier().annualEquivalentMonthlyPrice}/月
          </Text>
        </View>
      </View>
    </View>
  </View>
    </>
  )
}

export function StepR3(props: {
  billingInterval: import("nsgo").Signal<"monthly" | "yearly">
  desktop: boolean
  name: import("nsgo").Signal<string>
  pickTier: (id: TierId) => void
  selectedTierId: () => TierId
  signedIn: () => boolean
}) {
  // 纯展示块：块内不建信号，读 props 访问器保持响应式（C-28）
  const { billingInterval, desktop, name, pickTier, selectedTierId, signedIn } = props
  return (
    <>
  <View style={{ gap: 24 }}>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
      <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: "#fff" }}>
        选择订阅套餐
      </Text>

      {/* Kit Tabs：滑动白胶囊 + 文字色过渡（同 Settings 分段） */}
      <Tabs
        size="sm"
        tabs={["每月", "年度"]}
        active={() => (billingInterval() === "monthly" ? 0 : 1)}
        onChange={(index) => billingInterval.set(index === 0 ? "monthly" : "yearly")}
      />
    </View>

    <If when={!signedIn()}>
      <Text style={{ fontSize: 13, lineHeight: 19, color: "#B42318" }}>
        未登录：只能选择 Free。付费套餐需要登录后选择（点付费卡片会回到第 1 步登录）。
      </Text>
    </If>

    {/* 4 套餐邮票卡片横向网格（Free / Plus / Pro / Ultra） */}
    <View
      style={{
        display: "grid",
        gridTemplateColumns: desktop ? "repeat(2, 1fr)" : "1fr",
        gap: 16,
      }}
    >
      {TIERS.map((t) => (
        <PlanStampCard
          tier={t}
          billingInterval={billingInterval}
          selected={() => selectedTierId() === t.id}
          locked={() => !signedIn() && t.id !== "free"}
          forceLight
          onPress={() => pickTier(t.id)}
        />
      ))}
    </View>
    <If when={selectedTierId() !== "free" && signedIn()}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 16 }}>
        <StyledButton
          label="前往订阅平台完成支付"
          variant={0}
          size="sm"
          onPress={() => openBillingCheckout(selectedTierId())}
        />
        <If when={!!billingResult() && !billingResult()!.ok}>
          <Text style={{ fontSize: 12, color: "#B42318" }}>
            {billingResult()?.error ?? "订阅通道不可用"}
          </Text>
        </If>
      </View>
    </If>
  </View>
    </>
  )
}
