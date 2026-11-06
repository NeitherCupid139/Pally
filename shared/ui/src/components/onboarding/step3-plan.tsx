import { Text, View, Image, signal, type JSX } from "nsh"
import { Input } from "nsh/base"
import { StyledButton } from "../../../../components/src/kit/kit"
import { ScrollShadow } from "../../../../components/src/kit/kit-controls"
import Avatar, { AppTile } from "../Avatar"
import { CustomColorPicker } from "../CustomColorPicker"
import { Icons } from "../../../../components/src/Icons"
import type { AppId, Look } from "../../data"
import { APP_SCOPES, APPS, COLORS, TEMPLATES, INITIAL_CONNECTIONS } from "../../data"
import {
  applyModelImport,
  bridgeOnline,
  modelImportState,
  modelImports,
  requestModelImportScan,
} from "../../bridge"
import { TIERS, type TierId, type SubscriptionTier, CHOICES } from "./tiers"
import { FlippableBadgeCard, SIGN_IN_PROVIDERS, PROVIDER_NAME, providerBadge, IMPORT_SOURCES, importSource, type SignInProviderId } from "./badge-card"

// 第 3 步内容（自 Onboarding.tsx 拆出，纯搬移）。

export function StepL3(props: {
  billingInterval: import("nsh").Signal<"monthly" | "yearly">
  currentTier: () => SubscriptionTier
  desktop: boolean
  lk: import("nsh").Signal<Look>
  name: import("nsh").Signal<string>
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
  billingInterval: import("nsh").Signal<"monthly" | "yearly">
  desktop: boolean
  name: import("nsh").Signal<string>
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
      <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: "#050505" }}>
        选择订阅套餐
      </Text>

      {/* SpaceXSI 经典「每月 / 年度」切换药丸 */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: "rgba(0,0,0,0.06)",
          borderRadius: 999,
          padding: 3,
        }}
      >
        <View
          onPress={() => billingInterval.set("monthly")}
          role="button"
          style={{
            paddingHorizontal: 16,
            paddingVertical: 6,
            borderRadius: 999,
            backgroundColor: billingInterval() === "monthly" ? "#fff" : "transparent",
            boxShadow: billingInterval() === "monthly" ? "0 1px 3px rgba(0,0,0,0.1)" : undefined,
          }}
        >
          <Text
            style={{
              fontSize: 13,
              fontWeight: "600",
              color: billingInterval() === "monthly" ? "#050505" : "rgba(0,0,0,0.5)",
            }}
          >
            每月
          </Text>
        </View>
        <View
          onPress={() => billingInterval.set("yearly")}
          role="button"
          style={{
            paddingHorizontal: 16,
            paddingVertical: 6,
            borderRadius: 999,
            backgroundColor: billingInterval() === "yearly" ? "#fff" : "transparent",
            boxShadow: billingInterval() === "yearly" ? "0 1px 3px rgba(0,0,0,0.1)" : undefined,
          }}
        >
          <Text
            style={{
              fontSize: 13,
              fontWeight: "600",
              color: billingInterval() === "yearly" ? "#050505" : "rgba(0,0,0,0.5)",
            }}
          >
            年度
          </Text>
        </View>
      </View>
    </View>

    <If when={!signedIn()}>
      <Text style={{ fontSize: 13, lineHeight: 19, color: "#B42318" }}>
        未登录：只能选择 Free。付费套餐需要登录后选择（点付费卡片会回到第 1 步登录）。
      </Text>
    </If>

    {/* 4 套餐卡片横向网格（SpaceXSI 经典 4 卡结构：Free / Go / Plus / Max） */}
    <View
      style={{
        display: "grid",
        gridTemplateColumns: desktop ? "repeat(2, 1fr)" : "1fr",
        gap: 16,
      }}
    >
      {TIERS.map((t) => {
        const isSel = () => selectedTierId() === t.id
        // 付费档挂账户：未登录只开放 Free（扣费与权益归属都在账户上）
        const locked = () => !signedIn() && t.id !== "free"
        const price = () =>
          billingInterval() === "monthly"
            ? t.monthlyPrice
            : t.annualEquivalentMonthlyPrice
        return (
          <View
            onPress={() => pickTier(t.id)}
            role="button"
            accessibilityLabel={`${t.title} 套餐`}
            style={{
              opacity: locked() ? 0.55 : 1,
              borderRadius: 20,
              backgroundColor: "#fff",
              borderWidth: isSel() ? 2 : 1,
              borderColor: isSel() ? "#0890ff" : "rgba(0,0,0,0.08)",
              padding: 22,
              gap: 14,
              boxShadow: isSel()
                ? "0 4px 16px rgba(8,144,255,0.08)"
                : "0 1px 3px rgba(0,0,0,0.02)",
            }}
          >
            {/* 标题行 + 徽章 */}
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 20, fontWeight: "700", color: "#050505" }}>
                {t.title}
              </Text>
              {t.badge && (
                <View
                  style={{
                    paddingHorizontal: 9,
                    paddingVertical: 3,
                    borderRadius: 999,
                    backgroundColor: t.recommended ? "#0890ff" : "#F4F4F1",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "600",
                      color: t.recommended ? "#fff" : "rgba(0,0,0,0.65)",
                    }}
                  >
                    {t.badge}
                  </Text>
                </View>
              )}
            </View>

            {/* 价格区块 */}
            <View style={{ gap: 2 }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 3 }}>
                <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>US$</Text>
                <Text style={{ fontSize: 32, fontWeight: "700", letterSpacing: -0.8, color: "#050505" }}>
                  {price()}
                </Text>
                <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.5)" }}>/月</Text>
              </View>
              <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
                {t.monthlyPrice === 0
                  ? "永久免费，无需信用卡"
                  : billingInterval() === "yearly"
                    ? `US$${t.yearlyPrice}/年（相当于 US$${t.annualEquivalentMonthlyPrice}/月）`
                    : "随时取消，按月续订"}
              </Text>
            </View>

            <Text style={{ fontSize: 13, lineHeight: 18, color: "rgba(0,0,0,0.55)" }}>
              {t.subtitle}
            </Text>

            <If when={locked()}>
              <Text style={{ fontSize: 12.5, fontWeight: "500", color: "#B42318" }}>
                需要登录
              </Text>
            </If>

            <View style={{ height: 1, backgroundColor: "rgba(0,0,0,0.06)" }} />

            {/* 特性清单 */}
            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 12.5, fontWeight: "600", color: "rgba(0,0,0,0.7)" }}>
                {t.featuresIntro}
              </Text>
              {t.features.map((f) => (
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                  <View style={{ marginTop: 2 }}>
                    <Icons name="check" size={13} color="#0890ff" strokeWidth={2.4} />
                  </View>
                  <Text style={{ flex: 1, fontSize: 12.5, lineHeight: 17, color: "rgba(0,0,0,0.65)" }}>
                    {f}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )
      })}
    </View>
  </View>
    </>
  )
}
