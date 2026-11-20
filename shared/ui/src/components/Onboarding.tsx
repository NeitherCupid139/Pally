// Onboarding —— 对话式引导流：直接嵌入 Chat 消息流，像聊天一样逐步完成
//
// 步骤设计（6 步，每步以消息流内的交互卡片为主）：
// 0. 对话创建助理（名称 / 职责 / 形象）
// 1. 连接应用（邮件 / 日历 / 提醒事项）
// 2. 登录账户（Google / Microsoft / GitHub，可跳过）
// 3. 选择订阅（Free / Go / Plus / Max；未登录只开放 Free）
// 4. 导入模型（一键导入本机 pi / OpenCode / Codex，或用内置默认）
// 5. 展示几个场景卡片（天气 / 股票 / 待办）+ 快捷开聊

import { Text, View, effect, signal } from "nsh"
import { Input } from "nsh/base"
import type { AppId, Look } from "../data"
import { APPS, APP_SCOPES } from "../data"
import {
  accountError,
  accountLogin,
  accountLoginCancel,
  accountLoginPending,
  accountLoginPrompt,
  accountLogout,
  accountReopenLogin,
  applyModelImport,
  billingResult,
  bridgeOnline,
  bridgeReady,
  liveAccount,
  modelImportState,
  modelImports,
  openBillingCheckout,
  requestModelImportScan,
} from "../bridge"
import { sleep, useIsDesktop } from "../lib"
import { fontScale } from "../theme"
import { StyledButton, T } from "../../../components/src/kit/kit"
import { Tabs } from "../../../components/src/kit/kit-navigation"
import { BubbleTail, voiceBubbleBg } from "../../../components/src/kit/kit-voice"
import { WeatherCard } from "../../../components/src/kit/kit-weather"
import { StockCard } from "../../../components/src/kit/kit-stock"
import { TodoCard } from "../../../components/src/kit/kit-todo"
import { Icons } from "../../../components/src/Icons"
import { AgentIcon } from "../../../components/src/agent-icon"
import { FOCUS_RING, MOTION_FEEDBACK, enterMotion } from "../../../components/src/kit/motion"
import Avatar, { AppTile } from "./Avatar"
import FacePicker from "./FacePicker"
import {
  CHOICES,
  DEFAULT_APPS,
  DEFAULT_ASSISTANT,
  STEPS,
  TIERS,
  type OnboardingResult,
  type TierId,
} from "./onboarding/tiers"
export type { OnboardingResult } from "./onboarding/tiers"
import {
  PROVIDER_NAME,
  SIGN_IN_PROVIDERS,
  importSource,
  providerBadge,
  type SignInProviderId,
} from "./onboarding/badge-card"
import {
  ONBOARDING_PROMPTS,
  ONBOARDING_STOCK,
  ONBOARDING_TODO,
  ONBOARDING_WEATHER,
} from "./onboarding/scenarios"

export interface OnboardingPreview {
  name: string
  desc: string
  look: Look
}

/** 引导中的助手气泡：与 Messages.tsx 的 BotView 视觉一致。 */
function BotBubble(props: { text: () => string }) {
  const enter = enterMotion(6, 220)
  return (
    <View style={[{ alignSelf: "flex-start", maxWidth: 560, paddingLeft: 8 }, enter.style]}>
      <View style={{ position: "relative" }}>
        <BubbleTail side="left" color={voiceBubbleBg} />
        <View
          style={{
            borderRadius: 18,
            backgroundColor: voiceBubbleBg(),
            paddingHorizontal: 14,
            paddingVertical: 9,
          }}
        >
          <Text
            style={{
              fontSize: 15 * fontScale(),
              lineHeight: 22 * fontScale(),
              color: T.foreground,
            }}
          >
            {props.text()}
          </Text>
        </View>
      </View>
    </View>
  )
}

/** 引导中的用户确认气泡：与 Messages.tsx 的 UserView 视觉一致。 */
function UserBubble(props: { text: () => string }) {
  const enter = enterMotion(6, 220)
  return (
    <View style={[{ alignSelf: "flex-end", maxWidth: 520, paddingRight: 8, marginTop: 2 }, enter.style]}>
      <View style={{ position: "relative" }}>
        <BubbleTail side="right" color={() => T.accent} />
        <View
          style={{
            borderRadius: 18,
            backgroundColor: T.accent,
            paddingHorizontal: 14,
            paddingVertical: 9,
          }}
        >
          <Text
            style={{
              fontSize: 15 * fontScale(),
              lineHeight: 22 * fontScale(),
              color: T.accentFg,
            }}
          >
            {props.text()}
          </Text>
        </View>
      </View>
    </View>
  )
}

/** 消息流里的交互卡片壳。 */
function StepCard(props: { children: unknown; maxWidth?: number }) {
  const enter = enterMotion(8, 240)
  return (
    <View
      style={[
        {
          alignSelf: "flex-start",
          width: "100%",
          maxWidth: props.maxWidth ?? 540,
          marginLeft: 8,
          marginTop: 4,
          marginBottom: 8,
          borderRadius: 20,
          backgroundColor: "#fff",
          borderWidth: 1,
          borderColor: "rgba(0,0,0,0.08)",
          padding: 18,
          gap: 14,
          boxShadow: "0 6px 24px -10px rgba(0,0,0,0.12), 0 1px 3px rgba(0,0,0,0.04)",
        },
        enter.style,
      ]}
    >
      {props.children as never}
    </View>
  )
}

export default function Onboarding(props: {
  onFinish: (r: OnboardingResult) => void
  /** 实时同步当前正在创建的助理信息给 Chat 顶栏灵动岛。 */
  onPreviewChange?: (preview: OnboardingPreview) => void
  /** 步骤推进时通知 Chat 滚到底部。 */
  onStepAdvance?: () => void
  /** 用户在底部输入框发送文本时的传入（nonce 变化触发消费）。 */
  incomingPrompt?: () => { text: string; nonce: number } | null
}) {
  const desktop = () => useIsDesktop()
  const step = signal(0)

  // 0. 助理属性
  const name = signal(DEFAULT_ASSISTANT.name)
  const desc = signal(DEFAULT_ASSISTANT.desc)
  const lk = signal<Look>(DEFAULT_ASSISTANT.look)
  const descH = signal(54)

  // 1. 连接应用
  const apps = signal<AppId[]>(DEFAULT_APPS)

  // 2. 登录账户（账户状态来自 CLI `/v1/account/session`）
  const signIn = signal<{ provider: SignInProviderId | null; email: string } | null>(null)
  const awaitingLogin = signal(false)

  // 3. 订阅套餐（未登录只能选 Free）
  const selectedTierId = signal<TierId>("free")
  const billingInterval = signal<"monthly" | "yearly">("monthly")

  // 4. 导入模型
  const applyingId = signal<string | null>(null)
  const finalizing = signal(false)

  const bot = (): OnboardingPreview => ({
    name: name().trim() || "Nova",
    desc: desc().trim() || "本地个人智能体",
    look: lk(),
  })

  // 实时把助理名称 / 形象同步给 Chat 顶栏灵动岛
  effect(() => {
    props.onPreviewChange?.(bot())
  })

  const goStep = (n: number) => {
    const target = Math.max(0, Math.min(STEPS - 1, n))
    step.set(target)
    props.onStepAdvance?.()
  }

  const accountEmail = () => signIn()?.email ?? "未登录"
  const signInWith = (id: SignInProviderId) => {
    if (accountLoginPending()) return
    awaitingLogin.set(true)
    accountLogin(id)
  }
  const signOut = () => {
    accountLogout()
    signIn.set(null)
    awaitingLogin.set(false)
  }

  // 登录完成（CLI 后台轮询到批准）→ 更新本地展示；若停在登录步则自动推进
  effect(() => {
    const a = liveAccount()
    if (a?.authenticated && a.email) {
      const wasAwaiting = awaitingLogin()
      signIn.set({ provider: null, email: a.email })
      if (wasAwaiting) {
        awaitingLogin.set(false)
        if (step() === 2) goStep(3)
      }
    } else if (!a?.authenticated && signIn() !== null) {
      signIn.set(null)
    }
  })

  // 未登录只能停在 Free
  effect(() => {
    if (!signIn() && selectedTierId() !== "free") selectedTierId.set("free")
  })

  // 自动扫描本机模型配置
  effect(() => {
    if (bridgeReady() && bridgeOnline()) {
      void requestModelImportScan()
    }
  })

  // 导入结束收起行内 loading
  effect(() => {
    if (applyingId() && !modelImportState().busy) applyingId.set(null)
  })

  const toggleApp = (id: AppId) => {
    if (apps().includes(id)) {
      apps.update((list) => list.filter((a) => a !== id))
    } else {
      apps.update((list) => [...list, id])
    }
  }

  const pickTier = (id: TierId) => {
    // 付费档必须先登录：未登录时回到登录步
    if (id !== "free" && !signIn()) {
      goStep(2)
      return
    }
    selectedTierId.set(id)
  }

  const importModel = (id: string) => {
    applyingId.set(id)
    applyModelImport(id)
  }

  const currentTier = () => TIERS.find((t) => t.id === selectedTierId()) ?? TIERS[0]

  const confirmPlan = () => {
    if (selectedTierId() !== "free" && !billingResult()) openBillingCheckout()
    goStep(4)
  }

  const handleFinish = async (initialPrompt?: string) => {
    if (finalizing()) return
    finalizing.set(true)
    await sleep(160)
    props.onFinish({
      apps: apps(),
      bot: bot(),
      initialPrompt,
    })
  }

  // 支持用户在底部输入框直接打字交互：第 0 步可直接起名，第 5 步直接发第一条消息进入正式对话
  let lastPromptNonce = 0
  effect(() => {
    const incoming = props.incomingPrompt?.()
    if (!incoming || incoming.nonce === lastPromptNonce) return
    lastPromptNonce = incoming.nonce
    const text = incoming.text.trim()
    if (!text) return
    const s = step()
    if (s === 0) {
      name.set(text.slice(0, 24))
      goStep(1)
    } else if (s === 5) {
      void handleFinish(text)
    }
  })

  const connectedSummary = () =>
    apps().length > 0
      ? `连接 ${apps().map((id) => APPS[id].name).join("、")}`
      : "先跳过应用连接"

  return (
    <View style={{ width: "100%", gap: 10, paddingBottom: 16 }}>
      {/* ==================== 步骤 0：对话创建助理 ==================== */}
      <BotBubble text={() => "你好！我是 Pally。先帮我起个名字、挑个形象，我就正式上岗啦。"} />

      <If when={step() === 0}>
        <StepCard>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Avatar look={lk()} size={42} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>
                {name().trim() || "未命名助理"}
              </Text>
              <Text style={{ numberOfLines: 1, fontSize: 12.5, lineHeight: 17, color: "rgba(0,0,0,0.45)" }}>
                {desc().trim() || "本地个人智能体"}
              </Text>
            </View>
            <View
              style={{
                paddingHorizontal: 9,
                paddingVertical: 3,
                borderRadius: 999,
                backgroundColor: "rgba(0,0,0,0.05)",
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.5)" }}>
                1 / 5
              </Text>
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>助理名称</Text>
            <Input
              value={name()}
              onChange={({ value }: { value: string }) => name.set(value)}
              placeholder="例如：Nova"
              style={{
                height: 36,
                borderRadius: 10,
                backgroundColor: "#F7F7F6",
                paddingHorizontal: 12,
                fontSize: 14,
                placeholderColor: "rgba(0,0,0,0.35)",
              }}
            />
          </View>

          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>职能职责</Text>
            <Input
              multiline
              value={desc()}
              onChange={({ value }: { value: string }) => desc.set(value)}
              onContentSizeChange={({ size }) =>
                descH.set(Math.min(104, Math.max(54, size.height + 16)))
              }
              placeholder="例如：日程与邮件管家 · 梳理待办并主动提醒"
              style={{
                height: descH(),
                paddingTop: 8,
                paddingBottom: 8,
                paddingHorizontal: 12,
                borderRadius: 10,
                backgroundColor: "#F7F7F6",
                fontSize: 14,
                lineHeight: 20,
                placeholderColor: "rgba(0,0,0,0.35)",
              }}
            />
          </View>

          <View style={{ gap: 8 }}>
            <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>选择形象</Text>
            <FacePicker
              face={() => lk().face}
              onChange={(next) => lk.update((l) => ({ ...l, face: next }))}
              size={36}
              center
            />
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
            <StyledButton
              label="创建助理"
              variant={0}
              size="md"
              onPress={() => goStep(1)}
            />
          </View>
        </StepCard>
      </If>

      <If when={step() > 0}>
        <UserBubble text={() => `就叫 ${bot().name} 吧`} />
      </If>

      {/* ==================== 步骤 1：连接你的应用 ==================== */}
      <If when={step() >= 1}>
        <BotBubble
          text={() =>
            `你好，我是 ${bot().name}！把常用应用连上后，我就能帮你读邮件、看日程、管待办。不连也能先继续。`
          }
        />

        <If when={step() === 1}>
          <StepCard>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>
                连接你的应用
              </Text>
              <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
                已选 {apps().length} / {CHOICES.length}
              </Text>
            </View>

            <View style={{ gap: 8 }}>
              <Each of={CHOICES} key={(id) => id}>
                {(id) => {
                  const appId = id()
                  const isConn = () => apps().includes(appId)
                  return (
                    <View
                      onPress={() => toggleApp(appId)}
                      role="button"
                      accessibilityLabel={APPS[appId].name}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 12,
                        borderRadius: 14,
                        backgroundColor: isConn() ? "#FAFAF8" : "#fff",
                        borderWidth: 1,
                        borderColor: isConn() ? "rgba(0,0,0,0.18)" : "rgba(0,0,0,0.06)",
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        ...MOTION_FEEDBACK,
                      }}
                      hoverStyle={{ backgroundColor: "#F7F7F6" }}
                      activeStyle={{ transform: [{ scale: 0.99 }] }}
                      focusStyle={{ boxShadow: FOCUS_RING }}
                    >
                      <AppTile app={appId} size={36} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={{ fontSize: 14, fontWeight: "600", color: "#050505" }}>
                          {APPS[appId].name}
                        </Text>
                        <Text style={{ numberOfLines: 1, marginTop: 1, fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
                          {APP_SCOPES[appId]}
                        </Text>
                      </View>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 4,
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 999,
                          backgroundColor: isConn() ? "#050505" : "transparent",
                          borderWidth: isConn() ? 0 : 1,
                          borderColor: "rgba(0,0,0,0.12)",
                        }}
                      >
                        <If
                          when={isConn()}
                          else={
                            <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>
                              + 连接
                            </Text>
                          }
                        >
                          <>
                            <Icons name="check" size={12} color="#fff" strokeWidth={2.4} />
                            <Text style={{ fontSize: 12, fontWeight: "500", color: "#fff" }}>已连接</Text>
                          </>
                        </If>
                      </View>
                    </View>
                  )
                }}
              </Each>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
              <StyledButton
                label="跳过，不连应用"
                variant={4}
                size="sm"
                onPress={() => {
                  apps.set([])
                  goStep(2)
                }}
              />
              <StyledButton
                label={() => (apps().length ? `使用 ${apps().length} 个应用继续` : "继续")}
                variant={0}
                size="md"
                onPress={() => goStep(2)}
              />
            </View>
          </StepCard>
        </If>

        <If when={step() > 1}>
          <UserBubble text={connectedSummary} />
        </If>
      </If>

      {/* ==================== 步骤 2：登录账户 ==================== */}
      <If when={step() >= 2}>
        <BotBubble text={() => "要顺便登录 Pally 账号吗？登录后可以跨设备同步，也能解锁付费套餐。"} />

        <If when={step() === 2}>
          <StepCard maxWidth={440}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>
                登录 Pally 账号
              </Text>
              <If when={signIn() !== null}>
                <Text style={{ fontSize: 12, color: "#1F8A47", fontWeight: "500" }}>
                  已登录
                </Text>
              </If>
            </View>

            <View style={{ gap: 8 }}>
              <Each of={SIGN_IN_PROVIDERS} key={(p) => p.id}>
                {(p) => {
                  const provider = p()
                  const active = () => signIn()?.provider === provider.id
                  return (
                    <If
                      when={accountLoginPending()}
                      else={
                        <StyledButton
                          variant={active() ? 2 : 3}
                          size="md"
                          stretch
                          disabled={() => accountLoginPending()}
                          label={active() ? `${PROVIDER_NAME[provider.id]} · 已登录` : provider.label}
                          contentWidth={180}
                          lead={providerBadge(provider)}
                          onPress={() => signInWith(provider.id)}
                        />
                      }
                    >
                      <StyledButton
                        variant={active() ? 2 : 3}
                        size="md"
                        stretch
                        disabled={() => accountLoginPending()}
                        label="在浏览器中完成登录…"
                        contentWidth={180}
                        lead={providerBadge(provider)}
                        onPress={() => signInWith(provider.id)}
                      />
                    </If>
                  )
                }}
              </Each>
            </View>

            <If when={signIn() !== null}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.55)" }}>
                  {accountEmail()}
                </Text>
                <StyledButton label="切换账户" variant={4} size="sm" onPress={signOut} />
              </View>
            </If>

            <If when={accountLoginPending()}>
              <View style={{ gap: 8 }}>
                <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.5)", textAlign: "center" }}>
                  已在浏览器打开 Pally 登录页；完成授权后自动继续。
                </Text>
                <If when={accountLoginPrompt() !== null}>
                  <View style={{ flexDirection: "row", gap: 8, justifyContent: "center" }}>
                    <StyledButton label="重新打开浏览器" variant={3} size="sm" onPress={accountReopenLogin} />
                    <StyledButton label="取消登录" variant={4} size="sm" onPress={accountLoginCancel} />
                  </View>
                </If>
              </View>
            </If>

            <If when={accountError() !== null}>
              <Text style={{ fontSize: 12.5, color: "#B42318", textAlign: "center" }}>
                {accountError() ?? ""}
              </Text>
            </If>

            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
              <StyledButton
                label={() => (signIn() ? "继续" : "跳过登录，继续")}
                variant={signIn() ? 0 : 3}
                size="md"
                onPress={() => goStep(3)}
              />
            </View>
          </StepCard>
        </If>

        <If when={step() > 2}>
          <UserBubble text={() => (signIn() ? `已登录 ${accountEmail()}` : "先跳过登录")} />
        </If>
      </If>

      {/* ==================== 步骤 3：选择订阅套餐 ==================== */}
      <If when={step() >= 3}>
        <BotBubble text={() => "挑一个适合你的订阅方案吧，随时可以调整或取消。"} />

        <If when={step() === 3}>
          <StepCard maxWidth={620}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 10,
              }}
            >
              <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>
                选择订阅套餐
              </Text>
              <Tabs
                size="sm"
                tabs={["每月", "年度"]}
                active={() => (billingInterval() === "monthly" ? 0 : 1)}
                onChange={(index) => billingInterval.set(index === 0 ? "monthly" : "yearly")}
              />
            </View>

            <If when={!signIn()}>
              <Text style={{ fontSize: 12.5, lineHeight: 18, color: "#B42318" }}>
                未登录：只能选择 Free。付费套餐需要登录后选择（点付费卡片会回到上一步登录）。
              </Text>
            </If>

            <View
              style={{
                display: "grid",
                gridTemplateColumns: desktop() ? "repeat(2, 1fr)" : "1fr",
                gap: 10,
              }}
            >
              {TIERS.map((t) => {
                const isSel = () => selectedTierId() === t.id
                const locked = () => !signIn() && t.id !== "free"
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
                      opacity: locked() ? 0.58 : 1,
                      borderRadius: 16,
                      backgroundColor: isSel() ? "#F8FBFF" : "#FAFAF8",
                      borderWidth: isSel() ? 2 : 1,
                      borderColor: isSel() ? "#0890ff" : "rgba(0,0,0,0.08)",
                      padding: 14,
                      gap: 8,
                      ...MOTION_FEEDBACK,
                    }}
                    hoverStyle={{ borderColor: isSel() ? "#0890ff" : "rgba(0,0,0,0.18)" }}
                    activeStyle={{ transform: [{ scale: 0.99 }] }}
                    focusStyle={{ boxShadow: FOCUS_RING }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                      <Text style={{ fontSize: 16, fontWeight: "700", color: "#050505" }}>
                        {t.title}
                      </Text>
                      {t.badge && (
                        <View
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 2,
                            borderRadius: 999,
                            backgroundColor: t.recommended ? "#0890ff" : "rgba(0,0,0,0.06)",
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 10.5,
                              fontWeight: "600",
                              color: t.recommended ? "#fff" : "rgba(0,0,0,0.65)",
                            }}
                          >
                            {t.badge}
                          </Text>
                        </View>
                      )}
                    </View>

                    <View style={{ flexDirection: "row", alignItems: "baseline", gap: 2 }}>
                      <Text style={{ fontSize: 13, fontWeight: "600", color: "#050505" }}>US$</Text>
                      <Text style={{ fontSize: 24, fontWeight: "700", letterSpacing: -0.6, color: "#050505" }}>
                        {price()}
                      </Text>
                      <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.5)" }}>/月</Text>
                    </View>

                    <Text style={{ fontSize: 12, lineHeight: 17, color: "rgba(0,0,0,0.55)" }}>
                      {t.subtitle}
                    </Text>

                    <If when={locked()}>
                      <Text style={{ fontSize: 11.5, fontWeight: "500", color: "#B42318" }}>
                        需要登录
                      </Text>
                    </If>

                    <View style={{ gap: 4, marginTop: 2 }}>
                      {t.features.slice(0, 3).map((f) => (
                        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
                          <View style={{ marginTop: 2 }}>
                            <Icons name="check" size={12} color="#0890ff" strokeWidth={2.4} />
                          </View>
                          <Text style={{ flex: 1, fontSize: 12, lineHeight: 16, color: "rgba(0,0,0,0.65)" }}>
                            {f}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )
              })}
            </View>

            <If when={selectedTierId() !== "free" && !!signIn()}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <StyledButton
                  label="前往订阅平台完成支付"
                  variant={3}
                  size="sm"
                  onPress={() => openBillingCheckout()}
                />
                <If when={!!billingResult() && !billingResult()!.ok}>
                  <Text style={{ fontSize: 12, color: "#B42318" }}>
                    {billingResult()?.error ?? "订阅通道不可用"}
                  </Text>
                </If>
              </View>
            </If>

            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
              <StyledButton
                label={() => `继续使用 ${currentTier().title}`}
                variant={0}
                size="md"
                onPress={confirmPlan}
              />
            </View>
          </StepCard>
        </If>

        <If when={step() > 3}>
          <UserBubble text={() => `继续使用 ${currentTier().title} 套餐`} />
        </If>
      </If>

      {/* ==================== 步骤 4：导入本机模型 ==================== */}
      <If when={step() >= 4}>
        <BotBubble
          text={() =>
            "如果电脑上已经配置了 pi、OpenCode 或 Codex，可以直接一键导入模型和密钥（只存本机钥匙串）；不导入就用内置默认模型。"
          }
        />

        <If when={step() === 4}>
          <StepCard>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>
                接入你的模型
              </Text>
              <If when={!bridgeOnline()}>
                <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>
                  需连接本机 pally
                </Text>
              </If>
            </View>

            <View style={{ gap: 8 }}>
              <If
                when={modelImports().length > 0}
                else={
                  <View
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      backgroundColor: "#F7F7F6",
                    }}
                  >
                    <Text style={{ fontSize: 13, lineHeight: 19, color: "rgba(0,0,0,0.55)" }}>
                      {bridgeOnline()
                        ? "未检测到已有的 CLI 模型配置，使用内置默认模型即可。"
                        : "启动本机 pally serve 后即可自动识别已有模型，现在可以直接继续。"}
                    </Text>
                  </View>
                }
              >
                <Each of={modelImports()} key={(c) => c.id}>
                  {(cAccessor) => {
                    const c = cAccessor()
                    const src = importSource(c.source)
                    const applying = () => applyingId() === c.id
                    const imported = () => modelImportState().appliedId === c.id
                    return (
                      <View
                        onPress={() => {
                          if (!c.has_key || imported() || modelImportState().busy) return
                          importModel(c.id)
                        }}
                        role="button"
                        accessibilityLabel={`导入 ${c.source} · ${c.provider}`}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 12,
                          borderRadius: 14,
                          backgroundColor: "#FAFAF8",
                          borderWidth: 1,
                          borderColor: imported() ? "#1F8A47" : "rgba(0,0,0,0.06)",
                          paddingHorizontal: 14,
                          paddingVertical: 10,
                          opacity: c.has_key ? 1 : 0.55,
                          ...MOTION_FEEDBACK,
                        }}
                        hoverStyle={c.has_key ? { backgroundColor: "#F4F4F1" } : {}}
                        activeStyle={c.has_key ? { opacity: 0.75 } : {}}
                        focusStyle={c.has_key ? { boxShadow: FOCUS_RING } : {}}
                      >
                        <View
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 10,
                            backgroundColor: "#fff",
                            borderWidth: 1,
                            borderColor: "rgba(0,0,0,0.06)",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          {src.icon ? (
                            <AgentIcon name={src.icon} size={20} color="#050505" />
                          ) : (
                            <Text style={{ fontSize: 12, fontWeight: "700", color: "#050505" }}>
                              {src.mono}
                            </Text>
                          )}
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={{ numberOfLines: 1, fontSize: 14, fontWeight: "600", color: "#050505" }}>
                            {c.source} · {c.provider}
                          </Text>
                          <Text style={{ numberOfLines: 1, marginTop: 1, fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
                            {c.model || "默认模型"} · {c.base_url}
                          </Text>
                        </View>
                        <If
                          when={c.has_key}
                          else={
                            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>无密钥</Text>
                          }
                        >
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 4,
                              paddingHorizontal: 10,
                              paddingVertical: 5,
                              borderRadius: 999,
                              backgroundColor: applying() ? "#050505" : "transparent",
                              borderWidth: applying() ? 0 : 1,
                              borderColor: imported() ? "#1F8A47" : "rgba(0,0,0,0.12)",
                            }}
                          >
                            <If
                              when={applying()}
                              else={
                                <If
                                  when={imported()}
                                  else={
                                    <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.65)" }}>
                                      + 导入
                                    </Text>
                                  }
                                >
                                  <>
                                    <Icons name="check" size={12} color="#1F8A47" strokeWidth={2.5} />
                                    <Text style={{ fontSize: 12, fontWeight: "500", color: "#1F8A47" }}>已导入</Text>
                                  </>
                                </If>
                              }
                            >
                              <>
                                <Icons name="loader-circle" size={12} color="#fff" strokeWidth={2.2} />
                                <Text style={{ fontSize: 12, fontWeight: "500", color: "#fff" }}>导入中…</Text>
                              </>
                            </If>
                          </View>
                        </If>
                      </View>
                    )
                  }}
                </Each>
              </If>

              <If when={!!modelImportState().appliedId}>
                <Text style={{ fontSize: 12.5, color: "#1F8A47" }}>
                  ✓ 模型与密钥已导入本机钥匙串，立即生效
                </Text>
              </If>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
              <StyledButton
                label={() => (modelImportState().appliedId ? "完成导入，继续" : "使用内置默认模型")}
                variant={0}
                size="md"
                onPress={() => goStep(5)}
              />
            </View>
          </StepCard>
        </If>

        <If when={step() > 4}>
          <UserBubble
            text={() =>
              modelImportState().appliedId ? "已导入本机模型配置" : "使用内置默认模型"
            }
          />
        </If>
      </If>

      {/* ==================== 步骤 5：场景卡片展示（天气 / 股票 / 待办） ==================== */}
      <If when={step() >= 5}>
        <BotBubble
          text={() =>
            `全部准备就绪！以后直接在这里和我聊就行，像查天气、看股票行情、理待办这类事，我会直接生成交互卡片给你：`
          }
        />

        {/* 场景卡片直接展示在消息流里，支持直接点击切换预报日 / K线周期 / 勾选待办 */}
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "flex-start",
            gap: 14,
            paddingLeft: 8,
            paddingVertical: 6,
          }}
        >
          <WeatherCard
            place={ONBOARDING_WEATHER.place}
            days={ONBOARDING_WEATHER.days}
            current={ONBOARDING_WEATHER.current}
            size="small"
            testID="onboarding-weather-card"
          />
          <StockCard
            name={ONBOARDING_STOCK.name}
            pair={ONBOARDING_STOCK.pair}
            price={ONBOARDING_STOCK.price}
            periods={ONBOARDING_STOCK.periods}
            size="small"
            testID="onboarding-stock-card"
          />
          <View style={{ width: 300, maxWidth: "100%" }}>
            <TodoCard
              title={ONBOARDING_TODO.title}
              items={ONBOARDING_TODO.items}
              footer={ONBOARDING_TODO.footer}
            />
          </View>
        </View>

        <BotBubble
          text={() => "想先试哪一个？点下面任意一句，或者直接在底部输入你想问的问题就可以开始。"}
        />

        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
            paddingLeft: 8,
            paddingTop: 2,
          }}
        >
          <Each of={ONBOARDING_PROMPTS} key={(p) => p}>
            {(prompt) => (
              <View
                role="button"
                accessibilityLabel={prompt()}
                onPress={() => void handleFinish(prompt())}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: 999,
                  backgroundColor: "rgba(0,0,0,0.05)",
                  ...MOTION_FEEDBACK,
                }}
                hoverStyle={{ backgroundColor: "rgba(0,0,0,0.09)" }}
                activeStyle={{ backgroundColor: "rgba(0,0,0,0.13)", transform: [{ scale: 0.97 }] }}
                focusStyle={{ boxShadow: FOCUS_RING }}
              >
                <Icons name="message-circle" size={12} color="rgba(0,0,0,0.55)" />
                <Text style={{ fontSize: 13, lineHeight: 18, color: "#050505" }}>{prompt()}</Text>
              </View>
            )}
          </Each>
        </View>

        <View style={{ paddingLeft: 8, paddingTop: 6, alignItems: "flex-start" }}>
          <StyledButton
            label={() => (finalizing() ? "正在进入…" : "开始使用")}
            variant={0}
            size="lg"
            onPress={() => void handleFinish()}
          />
        </View>
      </If>
    </View>
  )
}
