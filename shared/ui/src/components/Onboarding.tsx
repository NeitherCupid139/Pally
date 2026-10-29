// Onboarding —— 4 步全新引导与订阅流程（深度复刻 SpaceXSI Accounts 架构与 3D 翻转工牌）。
//
// 步骤设计（4 步）：
// 1. 创建你的 Pally 订阅（概览 + 登录方式选择（Google / Microsoft / GitHub / 邮箱）+ 使用方式 1-2-3）
// 2. 连接你的应用（关联应用数据：邮件、日历、提醒事项、便签、Cursor、Grok 等）
// 3. 选择套餐（Free / Go / Plus [为你推荐] / Max 四大订阅计划，支持每月/年度切换）
// 4. 接入你的模型（选中套餐后再决定：一键导入本机 pi / OpenCode / Codex 的端点与密钥，或直接用内置默认模型）
// 5. 创建您的助理（左栏就地改名称 / 职责 / 主题色，右栏是可 3D 翻转的专属工牌卡片 FlippableBadgeCard、
//    交互式条款勾选与最终确认订阅）

import { Input } from "nsh/base"
import { Text, View, createAnimatedValue, effect, signal, type JSX, type YNode } from "nsh"
import type { AppId, Look } from "../data"
import {
  APP_SCOPES,
  APPS,
  COLORS,
  INITIAL_CONNECTIONS,
  TEMPLATES,
} from "../data"
import {
  applyModelImport,
  bridgeOnline,
  modelImportState,
  modelImports,
  requestModelImportScan,
} from "../bridge"
import { sleep, useIsDesktop } from "../lib"
import { KitPopover, StyledButton, TShadow } from "../../../../apps/gallery/src/kit"
import { ScrollShadow } from "../../../../apps/gallery/src/kit-controls"
import Avatar, { AppTile } from "./Avatar"
import { MailProviderDialog, providerLabel, type MailProviderId } from "./MailProviderDialog"
import { CustomColorPicker } from "./CustomColorPicker"
import { Icons } from "../../../components/src/Icons"

export interface OnboardingResult {
  apps: AppId[]
  bot?: Look & { name: string; desc: string }
}

export const CHOICES: AppId[] = [
  "mail",
  "reminders",
  "calendar",
  "photos",
  "home",
  "health",
  "notes",
  "weather",
  "music",
  "maps",
]

const DEFAULT_APPS = CHOICES.filter((a) => INITIAL_CONNECTIONS[a])
const STEPS = 5

export type TierId = "free" | "go" | "plus" | "max"

export interface SubscriptionTier {
  id: TierId
  title: string
  badge?: string
  recommended?: boolean
  monthlyPrice: number
  yearlyPrice: number
  annualEquivalentMonthlyPrice: number
  subtitle: string
  featuresIntro: string
  features: string[]
}

/** 四档订阅：Free（0）/ Go（US$5）/ Plus（US$15，推荐）/ Max（US$40）。
 *  年付按十个月计价（省两个月），`annualEquivalentMonthlyPrice` 是折回月价的整数。 */
export const TIERS: SubscriptionTier[] = [
  {
    id: "free",
    title: "Free",
    monthlyPrice: 0,
    yearlyPrice: 0,
    annualEquivalentMonthlyPrice: 0,
    subtitle: "上手即用的免费助理：提醒、便签与日常问答",
    featuresIntro: "免费包含：",
    features: [
      "每日有限次数的智能问答",
      "基础提醒与便签整理",
      "本地优先，数据默认不出本机",
      "单设备使用，无需信用卡",
    ],
  },
  {
    id: "go",
    title: "Go",
    monthlyPrice: 5,
    yearlyPrice: 50,
    annualEquivalentMonthlyPrice: 4,
    subtitle: "轻量日常：语音速记、日程规划与待办自动跟进",
    featuresIntro: "Free 中的所有内容，以及：",
    features: [
      "5x 智能体使用量",
      "Grok Chat 与语音速记",
      "基础日历行程与待办事项自动规划",
      "跨设备同步与离线模式",
    ],
  },
  {
    id: "plus",
    title: "Plus",
    badge: "为你推荐",
    recommended: true,
    monthlyPrice: 15,
    yearlyPrice: 150,
    annualEquivalentMonthlyPrice: 12,
    subtitle: "全能型日常与办公管家，深度邮件决策、日程调解与主动汇总",
    featuresIntro: "Go 中的所有内容，以及：",
    features: [
      "4x Go 的智能体使用量",
      "最新高级模型接入（Claude / GPT-4o / Grok）",
      "深度解析未读邮件并智能草稿拟写",
      "智能冲突日程调解与会议出行建议",
      "后台任务静默排队与本地审计跟踪",
    ],
  },
  {
    id: "max",
    title: "Max",
    monthlyPrice: 40,
    yearlyPrice: 400,
    annualEquivalentMonthlyPrice: 33,
    subtitle: "旗舰全能智能体，跨应用调度、多助理编排与全权桌面托管",
    featuresIntro: "Plus 中的所有内容，以及：",
    features: [
      "8x Plus 的智能体使用量",
      "最强大的深度思考与长思维链模型",
      "跨系统应用协同与多助理编排",
      "终端命令安全沙箱执行与全程审计",
      "零保留隐私策略与确定性 Policy Engine",
    ],
  },
]

/** 引导页里那个助理（与订阅档无关）：用户可改名字与外观，默认就是这一套。 */
export const DEFAULT_ASSISTANT = {
  name: "Nova",
  desc: "本地个人智能体 · 日程、邮件与待办都交给它",
  look: { color: "#8B5CF6", shape: "drop", face: "dash" } as Look,
}

type SignInProviderId = "google" | "microsoft" | "github" | "email"

/** 登录方式（第 1 步左栏）：三家第三方与邮箱。
 *  注：本机目前没有 OAuth / 票据链路（CLI 侧无 auth 端点，apps/server 票据未接），
 *  所以点一下先落一份 mock 账户把流程跑通；接上真票据后只换 `email` 的来源。 */
const SIGN_IN_PROVIDERS: {
  id: SignInProviderId
  label: string
  monogram: string
  color: string
  mockEmail: string
}[] = [
  { id: "google", label: "使用 Google 登录", monogram: "G", color: "#4285F4", mockEmail: "creedchung@gmail.com" },
  { id: "microsoft", label: "使用 Microsoft 登录", monogram: "M", color: "#F25022", mockEmail: "creedchung@outlook.com" },
  { id: "github", label: "使用 GitHub 登录", monogram: "", color: "#050505", mockEmail: "creedchung@users.noreply.github.com" },
]

const PROVIDER_NAME: Record<SignInProviderId, string> = {
  google: "Google",
  microsoft: "Microsoft",
  github: "GitHub",
  email: "邮箱",
}

/** 本机 Agent 源的图标：没有品牌标可引，用字母徽标兜底（与登录方式那排同口径）。 */
const IMPORT_SOURCES: Record<string, { mono: string; color: string }> = {
  pi: { mono: "π", color: "#1F6FF2" },
  opencode: { mono: "OC", color: "#111111" },
  codex: { mono: "CX", color: "#8B5CF6" },
}
const importSource = (source: string) =>
  IMPORT_SOURCES[source.toLowerCase()] ?? {
    mono: source.slice(0, 2).toUpperCase(),
    color: "#6B7280",
  }

/** SpaceXSI 风格的 3D 翻转工牌卡片（FlippableBadgeCard）。
 *  正面：深海蓝经典工牌，显示自定义助理 Avatar、姓名、职能、工号与产品矩阵；
 *  反面：白底权益卡，显示具体套餐核心权益清单与已连接应用；
 *  支持点击整卡或底部按钮进行 3D 翻转。 */
function FlippableBadgeCard(props: {
  tier: SubscriptionTier
  email: string
  bot: { name: string; desc: string; color: string; shape: Look["shape"]; face: Look["face"] }
  apps: AppId[]
  desktop: boolean
}) {
  const flipped = signal(false)
  const flipAnim = createAnimatedValue(0)

  const toggle = () => {
    const next = !flipped()
    flipped.set(next)
    void flipAnim.spring(next ? 180 : 0, { stiffness: 90, damping: 14 })
  }

  const rotFront = flipAnim.interpolate({
    inputRange: [0, 180],
    outputRange: ["0deg", "180deg"],
  })
  const rotBack = flipAnim.interpolate({
    inputRange: [0, 180],
    outputRange: ["180deg", "360deg"],
  })

  const cardW = props.desktop ? 380 : 340
  const cardH = 490

  return (
    <View style={{ alignItems: "center", width: "100%", maxWidth: cardW, alignSelf: "center" }}>
      {/* 3D 翻转卡片容器 */}
      <View
        onPress={toggle}
        role="button"
        accessibilityLabel="点击翻转工牌卡片"
        style={{
          width: cardW,
          height: cardH,
          cursor: "pointer",
          position: "relative",
        }}
      >
        {/* 正面：SpaceXSI 经典深海蓝工牌面 */}
        <View
          pointerEvents={flipped() ? "none" : "auto"}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: cardW,
            height: cardH,
            borderRadius: 32,
            overflow: "hidden",
            backgroundColor: "#0b4a8c",
            backgroundImage: "linear-gradient(160deg, #0e5aa7 0%, #0b4a8c 50%, #062b54 100%)",
            backfaceVisibility: "hidden",
            transform: [{ perspective: 1400 }, { rotateY: rotFront }],
            boxShadow:
              "0 24px 48px -12px rgba(11,74,140,0.4), 0 0 0 1px rgba(255,255,255,0.14) inset",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: 28,
            alignItems: "center",
          }}
        >
          {/* 顶栏：方案名 + 账户 */}
          <View style={{ alignItems: "center", gap: 6, width: "100%" }}>
            <Text style={{ fontSize: 32, fontWeight: "700", color: "#fff", letterSpacing: -0.6 }}>
              {props.tier.title}
            </Text>
            <Text style={{ fontSize: 16, color: "rgba(255,255,255,0.7)", letterSpacing: -0.2 }}>
              {props.email}
            </Text>
          </View>

          {/* 中间：助理头像与信息 */}
          <View style={{ alignItems: "center", gap: 10, width: "100%" }}>
            <View style={{ position: "relative", alignItems: "center", justifyContent: "center" }}>
              <View
                style={{
                  position: "absolute",
                  width: 100,
                  height: 100,
                  borderRadius: 999,
                  backgroundColor: props.bot.color,
                  opacity: 0.45,
                  filter: "blur(20px)",
                }}
              />
              <Avatar look={props.bot} size={72} />
            </View>
            <Text style={{ fontSize: 21, fontWeight: "700", color: "#fff", letterSpacing: -0.3 }}>
              {props.bot.name}
            </Text>
            <Text
              numberOfLines={2}
              style={{
                fontSize: 13,
                lineHeight: 18,
                color: "rgba(255,255,255,0.8)",
                textAlign: "center",
                paddingHorizontal: 12,
              }}
            >
              {props.bot.desc}
            </Text>
          </View>

          {/* 底部：终极 AI 订阅 + 图标行 + 工牌标 */}
          <View style={{ width: "100%", gap: 14, alignItems: "center" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, width: "100%" }}>
              <View style={{ height: 1, flex: 1, backgroundColor: "rgba(255,255,255,0.18)" }} />
              <Text style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", fontWeight: "500" }}>
                终极 AI 订阅
              </Text>
              <View style={{ height: 1, flex: 1, backgroundColor: "rgba(255,255,255,0.18)" }} />
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              {[
                { icon: "bot" as const, name: "Grok" },
                { icon: "square-terminal" as const, name: "Cursor" },
                { icon: "sparkle" as const, name: "Pally" },
                { icon: "shield" as const, name: "Sandbox" },
              ].map(({ icon }) => (
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 999,
                    backgroundColor: "rgba(255,255,255,0.12)",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icons name={icon} size={18} color="#fff" />
                </View>
              ))}
            </View>

            <View
              style={{
                paddingHorizontal: 10,
                paddingVertical: 3,
                borderRadius: 999,
                backgroundColor: "rgba(255,255,255,0.1)",
              }}
            >
              <Text style={{ fontSize: 10, fontWeight: "600", color: "rgba(255,255,255,0.6)", letterSpacing: 0.8 }}>
                NO. 0001 · 专属工牌
              </Text>
            </View>
          </View>
        </View>

        {/* 反面：SpaceXSI 经典白底权益面 */}
        <View
          pointerEvents={flipped() ? "auto" : "none"}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: cardW,
            height: cardH,
            borderRadius: 32,
            overflow: "hidden",
            backgroundColor: "#fff",
            backfaceVisibility: "hidden",
            transform: [{ perspective: 1400 }, { rotateY: rotBack }],
            borderWidth: 1,
            borderColor: "rgba(0,0,0,0.1)",
            boxShadow: "0 24px 48px -12px rgba(0,0,0,0.12)",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: 24,
          }}
        >
          {/* 顶栏 */}
          <View style={{ alignItems: "center", gap: 4 }}>
            <Text style={{ fontSize: 22, fontWeight: "700", color: "#050505" }}>
              {props.tier.title} 方案
            </Text>
            <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.5)" }}>
              权益在全部三个平台上通用
            </Text>
          </View>

          {/* 3 张权益卡 */}
          <View style={{ gap: 10 }}>
            <View
              style={{
                borderRadius: 16,
                backgroundColor: "#F8F8F7",
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.04)",
                padding: 12,
                gap: 4,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icons name="circle-check" size={16} color="#0890ff" />
                <Text style={{ fontSize: 13.5, fontWeight: "600", color: "#050505" }}>
                  一个账户畅享 Cursor、Grok 和 Pally
                </Text>
              </View>
              <Text style={{ paddingLeft: 24, fontSize: 12, color: "rgba(0,0,0,0.5)", lineHeight: 16 }}>
                在全部三个平台上使用同一登录方式
              </Text>
            </View>

            <View
              style={{
                borderRadius: 16,
                backgroundColor: "#F8F8F7",
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.04)",
                padding: 12,
                gap: 4,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icons name="lock" size={16} color="#0890ff" />
                <Text style={{ fontSize: 13.5, fontWeight: "600", color: "#050505" }}>
                  您的数据始终归您所有
                </Text>
              </View>
              <Text style={{ paddingLeft: 24, fontSize: 12, color: "rgba(0,0,0,0.5)", lineHeight: 16 }}>
                您的对话、项目和设置都将保留在新账户中。
              </Text>
            </View>

            <View
              style={{
                borderRadius: 16,
                backgroundColor: "#F8F8F7",
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.04)",
                padding: 12,
                gap: 4,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icons name="sparkles" size={16} color="#0890ff" />
                <Text style={{ fontSize: 13.5, fontWeight: "600", color: "#050505" }}>
                  其他 AI 模型单独计费
                </Text>
              </View>
              <Text style={{ paddingLeft: 24, fontSize: 12, color: "rgba(0,0,0,0.5)", lineHeight: 16 }}>
                Opus 和 GPT 等第三方模型可在空间中按用量单独计费。
              </Text>
            </View>
          </View>

          {/* 底部：已连接应用数 */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: 10,
              borderTopWidth: 1,
              borderTopColor: "rgba(0,0,0,0.06)",
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              {props.apps.slice(0, 4).map((a) => (
                <AppTile app={a} size={22} />
              ))}
              <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.5)" }}>
                等 {props.apps.length} 个应用
              </Text>
            </View>
            <Text style={{ fontSize: 12, color: "#22A355", fontWeight: "600" }}>
              ✓ 本地优先
            </Text>
          </View>
        </View>
      </View>

      {/* 翻转提示按钮 */}
      <View style={{ marginTop: 14 }}>
        <StyledButton
          label={flipped() ? "显示工牌正面" : "查看权益明细（翻转卡片）"}
          icon="rotate-ccw"
          variant={3}
          size="sm"
          onPress={toggle}
        />
      </View>
    </View>
  )
}

export default function Onboarding(props: {
  onFinish: (r: OnboardingResult) => void
}) {
  const desktop = useIsDesktop()
  const step = signal(0)
  const apps = signal<AppId[]>(DEFAULT_APPS)
  const selectedTierId = signal<TierId>("plus")
  const billingInterval = signal<"monthly" | "yearly">("monthly")

  // 助理自定义浮层（左栏「自定义」按钮的 popover）
  const customOpen = signal(false)
  const customAnchor = signal<YNode | null>(null)

  // 登录（第 1 步）：一开始没有账户，先选一种登录方式
  const signIn = signal<{ provider: SignInProviderId; email: string } | null>(null)
  const emailMode = signal(false)
  const emailDraft = signal("")
  const accountEmail = () => signIn()?.email ?? "未登录"
  const signInNote = () => {
    const s = signIn()
    if (!s) return ""
    return s.provider === "email" ? "已用邮箱登录" : `已通过 ${PROVIDER_NAME[s.provider]} 登录`
  }
  const signInWith = (id: SignInProviderId) => {
    const p = SIGN_IN_PROVIDERS.find((x) => x.id === id)
    if (!p) return
    signIn.set({ provider: id, email: p.mockEmail })
    emailMode.set(false)
  }
  const signInWithEmail = () => {
    const mail = emailDraft().trim()
    if (!mail.includes("@")) return
    signIn.set({ provider: "email", email: mail })
    emailMode.set(false)
  }
  const signOut = () => {
    signIn.set(null)
    emailDraft.set("")
  }

  // 右栏视口高度（onLayout 实测）——第 1 步的「使用方式」整块在视口里垂直居中，
  // 不再贴顶留一大片空白（走实测像素，不用百分比：Scroll 内容层没有固定高）
  const paneH = signal(0)
  const panePadV = () => (desktop ? 40 : 24)

  // 接入模型：本机扫到的配置只选一份——apply 会把它设成当前使用的模型，多选没有意义
  const pickedImport = signal<string | null>(null)
  const pickedCandidate = () => modelImports().find((c) => c.id === pickedImport()) ?? null
  const importLabel = () => {
    if (modelImportState().busy) return "导入中…"
    const c = pickedCandidate()
    return c ? `导入 ${c.source} 的配置` : "选择一份配置导入"
  }
  // 导入成功后宿主会把该条从待选里摘掉，选中态随之失效
  effect(() => {
    const id = pickedImport()
    if (id && !modelImports().some((c) => c.id === id)) pickedImport.set(null)
  })

  // 助理属性：与订阅档解绑——套餐只决定额度与权益，助理是用户自己的那一个。
  const name = signal(DEFAULT_ASSISTANT.name)
  const desc = signal(DEFAULT_ASSISTANT.desc)
  const lk = signal<Look>(DEFAULT_ASSISTANT.look)

  // 最后一步交互条款勾选（SpaceXSI 经典 3 项）
  const agreeTerms = signal(true)
  const agreeThirdParty = signal(true)
  const agreeUpdates = signal(true)

  // 状态
  const finalizing = signal(false)
  const mailModalOpen = signal(false)
  const selectedMailProvider = signal<MailProviderId>("gmail")

  // 自动扫描本机模型配置
  effect(() => {
    if (bridgeOnline()) {
      void requestModelImportScan()
    }
  })

  const pickTier = (id: TierId) => {
    selectedTierId.set(id)
    // 换套餐不改助理：套餐只影响额度与权益
    void id
  }

  const toggleApp = (id: AppId) => {
    if (apps().includes(id)) {
      apps.update((list) => list.filter((a) => a !== id))
    } else {
      apps.update((list) => [...list, id])
    }
  }

  const bot = () => ({
    name: name().trim() || "Pally 助理",
    desc: desc().trim() || "本地个人智能体",
    ...lk(),
  })

  const handleNext = () => {
    if (step() < STEPS - 1) {
      step.update((s) => s + 1)
    } else {
      handleFinish()
    }
  }

  const handleFinish = async () => {
    if (finalizing()) return
    finalizing.set(true)
    await sleep(350)
    props.onFinish({
      apps: apps(),
      bot: bot(),
    })
  }

  const skip = () => props.onFinish({ apps: apps() })

  const currentTier = () => TIERS.find((t) => t.id === selectedTierId()) ?? TIERS[2]

  const primaryLabel = () => {
    const s = step()
    if (s === 0) return signIn() ? "开始" : "请先登录"
    if (s === 1) return apps().length ? `使用 ${apps().length} 个账户继续` : "跳过，不连应用"
    if (s === 2) return `继续使用 ${currentTier().title}`
    if (s === 3) return modelImportState().appliedId ? "完成导入，继续" : "继续"
    return finalizing() ? "正在启动…" : "开始使用"
  }

  const canProceed = () => {
    if (step() === 0) return signIn() !== null
    if (step() === 4) {
      return agreeTerms() && agreeThirdParty() && !finalizing()
    }
    return true
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      {/* 顶部全局导航栏（SpaceXSI 经典：左「返回」、中「第 X 步，共 5 步」、右「跳过」）
          桌面端左侧预留 82pt 留白，确保返回按钮完全位于 macOS 原生红绿灯（x≈70）右侧 */}
      <View
        desktop={{ windowDrag: true }}
        style={{
          height: desktop ? 56 : 50,
          borderBottomWidth: 1,
          borderBottomColor: "rgba(0,0,0,0.06)",
          backgroundColor: "#fff",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingLeft: desktop ? 82 : 16,
          paddingRight: desktop ? 24 : 16,
          position: "relative",
          zIndex: 20,
        }}
      >
        {/* 左侧：返回按钮（避开红绿灯区域，第 1 步隐藏但保留占位） */}
        <View style={{ width: 88, alignItems: "flex-start", zIndex: 2 }}>
          <If when={step() > 0}>
            <StyledButton
              label="返回"
              icon="chevron-left"
              variant={3}
              size="sm"
              onPress={() => step.update((s) => Math.max(0, s - 1))}
            />
          </If>
        </View>

        {/* 中间：第 X 步，共 5 步 + 药丸指示条（绝对居中于窗口） */}
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
          }}
        >
          <Text
            style={{
              fontSize: 13,
              fontWeight: "500",
              color: "rgba(0,0,0,0.6)",
              fontVariant: ["tabular-nums"],
            }}
          >
            第 {step() + 1} 步，共 {STEPS} 步
          </Text>
          <View style={{ width: 64, height: 4, flexDirection: "row", gap: 4, alignItems: "center" }}>
            {Array.from({ length: STEPS }).map((_, i) => (
              <View
                style={{
                  flex: 1,
                  height: 3,
                  borderRadius: 999,
                  backgroundColor: i <= step() ? "#050505" : "rgba(0,0,0,0.12)",
                }}
              />
            ))}
          </View>
        </View>

        {/* 右侧：跳过按钮（到「接入你的模型」那一步就不再给——继续本身就是「不导入，用内置默认模型」） */}
        <View style={{ width: 88, alignItems: "flex-end", zIndex: 2 }}>
          <If when={step() < 3}>
            <StyledButton label="跳过" variant={4} size="sm" onPress={skip} />
          </If>
        </View>
      </View>

      {/* 主体工作区：桌面端 400px 左侧固定信息栏 + 右侧大画幅交互区 */}
      <View style={{ flex: 1, flexDirection: desktop ? "row" : "column", minHeight: 0 }}>
        {/* ===================== 左侧固定信息操作栏 ===================== */}
        <View
          style={{
            width: desktop ? 400 : "100%",
            flexShrink: 0,
            borderRightWidth: desktop ? 1 : 0,
            borderRightColor: "rgba(0,0,0,0.06)",
            backgroundColor: "#fff",
            flexDirection: "column",
            justifyContent: "space-between",
            paddingHorizontal: desktop ? 36 : 20,
            paddingTop: desktop ? 36 : 20,
            paddingBottom: desktop ? 32 : 16,
            borderBottomWidth: desktop ? 0 : 1,
            borderBottomColor: "rgba(0,0,0,0.06)",
          }}
        >
          {/* 上半段：标题与阶段信息 */}
          <View style={{ gap: 12 }}>
            {step() === 0 && (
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
                  创建你的 Pally 订阅
                </Text>
                <Text style={{ fontSize: 14.5, lineHeight: 22, color: "rgba(0,0,0,0.55)" }}>
                  一个方案，畅享整套产品：本地助理、自动化与安全沙箱。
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
                    {signIn() ? "当前登录账户" : "登录以继续"}
                  </Text>

                  {/* 未登录：选一种登录方式（三家第三方 + 邮箱） */}
                  <If when={!signIn()}>
                    <>
                      <View style={{ gap: 8 }}>
                        {SIGN_IN_PROVIDERS.map((p) => (
                          <View
                            onPress={() => signInWith(p.id)}
                            role="button"
                            accessibilityLabel={p.label}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 10,
                              height: 44,
                              paddingHorizontal: 12,
                              borderRadius: 12,
                              backgroundColor: "#fff",
                              borderWidth: 1,
                              borderColor: "rgba(0,0,0,0.1)",
                            }}
                          >
                            <View
                              style={{
                                width: 22,
                                height: 22,
                                borderRadius: 999,
                                alignItems: "center",
                                justifyContent: "center",
                                backgroundColor: p.id === "github" ? "transparent" : p.color,
                              }}
                            >
                              {p.id === "github" ? (
                                <Icons name="github" size={19} color="#050505" />
                              ) : (
                                <Text style={{ fontSize: 12, fontWeight: "700", color: "#fff" }}>
                                  {p.monogram}
                                </Text>
                              )}
                            </View>
                            <Text style={{ flex: 1, fontSize: 13.5, fontWeight: "600", color: "#050505" }}>
                              {p.label}
                            </Text>
                            <Icons name="chevron-right" size={14} color="rgba(0,0,0,0.3)" />
                          </View>
                        ))}
                      </View>

                      {/* 邮箱登录：展开输入框 */}
                      <If when={!emailMode()}>
                        <StyledButton
                          label="用邮箱登录"
                          icon="mail"
                          variant={4}
                          size="sm"
                          onPress={() => emailMode.set(true)}
                        />
                      </If>
                      <If when={emailMode()}>
                        <View style={{ gap: 8 }}>
                          <Input
                            value={emailDraft()}
                            onChange={emailDraft.set}
                            onSubmit={signInWithEmail}
                            placeholder="you@example.com"
                            style={{
                              height: 40,
                              borderRadius: 10,
                              backgroundColor: "#fff",
                              borderWidth: 1,
                              borderColor: "rgba(0,0,0,0.1)",
                              paddingHorizontal: 12,
                              fontSize: 14,
                              placeholderColor: "rgba(0,0,0,0.35)",
                            }}
                          />
                          <View style={{ flexDirection: "row", gap: 8 }}>
                            <StyledButton
                              label="使用该邮箱登录"
                              variant={0}
                              size="sm"
                              disabled={() => !emailDraft().includes("@")}
                              onPress={signInWithEmail}
                            />
                            <StyledButton
                              label="返回"
                              variant={4}
                              size="sm"
                              onPress={() => {
                                emailMode.set(false)
                                emailDraft.set("")
                              }}
                            />
                          </View>
                        </View>
                      </If>
                    </>
                  </If>

                  {/* 已登录：账户卡 + 切换账户 */}
                  <If when={signIn() !== null}>
                    <>
                      <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>{accountEmail()}</Text>
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                        <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>{signInNote()}</Text>
                        <StyledButton label="切换账户" variant={4} size="sm" onPress={signOut} />
                      </View>
                    </>
                  </If>
                </View>
              </View>
            )}

            {step() === 1 && (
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
                  连接你的应用
                </Text>
                <Text style={{ fontSize: 14.5, lineHeight: 22, color: "rgba(0,0,0,0.55)" }}>
                  授权 Pally 读取这些应用的数据（邮件、日历、提醒事项…），它才能替你办事。不连也能继续，随时可以再连。
                </Text>
                <View
                  style={{
                    marginTop: 14,
                    padding: 14,
                    borderRadius: 14,
                    backgroundColor: "#F7F7F6",
                    borderWidth: 1,
                    borderColor: "rgba(0,0,0,0.05)",
                    gap: 4,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
                    已连接的应用
                  </Text>
                  <Text style={{ fontSize: 20, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
                    {apps().length}{" "}
                    <Text style={{ fontSize: 13, fontWeight: "normal", color: "rgba(0,0,0,0.45)" }}>
                      / {CHOICES.length} 个应用已连接
                    </Text>
                  </Text>
                </View>
              </View>
            )}

            {step() === 2 && (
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
                      <Text numberOfLines={1} style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
                        {currentTier().title} · US${billingInterval() === "monthly" ? currentTier().monthlyPrice : currentTier().annualEquivalentMonthlyPrice}/月
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
            )}

            {step() === 3 && (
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
                  接入你的模型
                </Text>
                <Text style={{ fontSize: 14.5, lineHeight: 22, color: "rgba(0,0,0,0.55)" }}>
                  用你自己的密钥，或直接用内置默认模型。密钥只写入本机钥匙串。
                </Text>
                <View
                  style={{
                    marginTop: 14,
                    padding: 14,
                    borderRadius: 14,
                    backgroundColor: "#F7F7F6",
                    borderWidth: 1,
                    borderColor: "rgba(0,0,0,0.05)",
                    gap: 6,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
                    本机检测到的配置
                  </Text>
                  <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>
                    {modelImports().length ? `${modelImports().length} 份可导入` : "没有，使用内置默认模型"}
                  </Text>
                  <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
                    {modelImportState().appliedId ? "✓ 已导入并立即生效" : "pi · OpenCode · Codex"}
                  </Text>
                </View>
              </View>
            )}

            {step() === 4 && (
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
                  创建您的助理
                </Text>
                <Text style={{ fontSize: 14.5, lineHeight: 22, color: "rgba(0,0,0,0.55)" }}>
                  给它一个名字与样子，确认条款后即完成订阅。
                </Text>
                <View
                  style={{
                    marginTop: 14,
                    padding: 14,
                    borderRadius: 14,
                    backgroundColor: "#F7F7F6",
                    borderWidth: 1,
                    borderColor: "rgba(0,0,0,0.05)",
                    gap: 6,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
                    订阅套餐与主要账户
                  </Text>
                  <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>
                    {currentTier().title} 方案
                  </Text>
                  <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.55)" }}>
                    {accountEmail()}
                  </Text>
                </View>

                {/* 助理：默认给几款预设（TEMPLATES），点「自定义」才弹 popover 编辑名字 / 职责 / 主题色 */}
                <View style={{ marginTop: 10, gap: 8 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
                      助理
                    </Text>
                    <View ref={(node) => customAnchor.set(node)} style={{ flexShrink: 0 }}>
                      <StyledButton
                        label="自定义"
                        icon="pencil"
                        variant={4}
                        size="sm"
                        onPress={() => customOpen.update((v) => !v)}
                      />
                    </View>
                  </View>

                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {TEMPLATES.map((t) => {
                      const active = () => name() === t.name && desc() === t.desc
                      return (
                        <View
                          onPress={() => {
                            name.set(t.name)
                            desc.set(t.desc)
                            lk.set({ color: t.color, shape: t.shape, face: t.face })
                          }}
                          role="button"
                          accessibilityLabel={t.name}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            alignItems: "center",
                            gap: 6,
                            paddingVertical: 10,
                            borderRadius: 12,
                            backgroundColor: "#fff",
                            borderWidth: active() ? 1.5 : 1,
                            borderColor: active() ? "#0890ff" : "rgba(0,0,0,0.08)",
                          }}
                        >
                          <Avatar look={{ color: t.color, shape: t.shape, face: t.face }} size={28} />
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 12, fontWeight: active() ? "600" : "500", color: "#050505" }}
                          >
                            {t.name}
                          </Text>
                        </View>
                      )
                    })}
                  </View>

                  <Text numberOfLines={2} style={{ fontSize: 12, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
                    {desc()}
                  </Text>
                </View>

                {/* 自定义助理：点左栏「自定义」弹出的编辑浮层（名称 / 职责 / 主题色） */}
                <KitPopover
                  open={customOpen}
                  anchor={customAnchor}
                  width={300}
                  placement="bottom"
                  align="end"
                  offset={8}
                  onClose={() => customOpen.set(false)}
                  style={{
                    borderRadius: 18,
                    backgroundColor: "#fff",
                    boxShadow: TShadow.overlay,
                    padding: 16,
                    gap: 12,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <Avatar look={lk()} size={36} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontSize: 14, fontWeight: "600", color: "#050505" }}>
                        {name().trim() || "未命名助理"}
                      </Text>
                      <Text numberOfLines={2} style={{ fontSize: 12, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
                        {desc().trim() || "还没有写职能职责"}
                      </Text>
                    </View>
                  </View>

                  <View style={{ gap: 6 }}>
                    <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>助理名称</Text>
                    <Input
                      value={name()}
                      onChange={name.set}
                      placeholder="例如：Alex"
                      style={{
                        height: 38,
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
                      onChange={desc.set}
                      placeholder="例如：日程与邮件管家 · 梳理待办并主动提醒"
                      style={{
                        height: 62,
                        paddingTop: 9,
                        paddingBottom: 9,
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
                    <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>主题色</Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                      {COLORS.map((c) => (
                        <View
                          onPress={() => lk.update((l) => ({ ...l, color: c }))}
                          role="button"
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 999,
                            backgroundColor: c,
                            borderWidth: c === lk().color ? 2 : 0,
                            borderColor: "#050505",
                          }}
                        />
                      ))}
                      <CustomColorPicker
                        color={() => lk().color}
                        onChange={(c) => lk.update((l) => ({ ...l, color: c }))}
                        size={22}
                        activeShadow="0 0 0 2px #fff, 0 0 0 4px #050505"
                      />
                    </View>
                  </View>

                  <StyledButton label="完成" variant={0} size="sm" stretch onPress={() => customOpen.set(false)} />
                </KitPopover>
              </View>
            )}
          </View>

          {/* 下半段：主操作按钮 + 免责条款（SpaceXSI 标志性底栏） */}
          <View style={{ marginTop: 24, gap: 12 }}>
            <StyledButton
              label={primaryLabel()}
              variant={0}
              size="lg"
              stretch
              disabled={() => !canProceed()}
              onPress={handleNext}
            />

            <Text style={{ fontSize: 12, lineHeight: 17, color: "rgba(0,0,0,0.45)" }}>
              {step() === 0 &&
                "继续即表示您允许 Pally 将您的信息与本地安全沙箱共享，用于识别您的账户。完成流程后，账户关联将永久生效且无法撤销。您可以在结账前审核账户。"}
              {step() === 1 &&
                "为了设置和管理统一计划，智能体在本地安全沙箱中处理必要信息。无需单独设置。账户关联是永久性的，结账后关联的账户无法取消关联或替换。"}
              {step() === 2 &&
                "显示的价格不包含适用的税费。第三方模型使用量按实际调用由提供商单独计费。新的月度和年度订阅将在您取消之前自动续订，可随时在订阅平台管理。"}
              {step() === 3 &&
                "从本机配置导入的密钥只写入 macOS 钥匙串，不落日志、不上传；不导入则使用内置默认模型，随时可在设置里替换。"}
              {step() === 4 &&
                "点「开始使用」即完成订阅并为这份订阅创建好你的助理。你的数据始终归你所有；任何向外部产生副作用的操作都会先请你授权。"}
            </Text>
          </View>
        </View>

        {/* ===================== 右侧大画幅交互区 ===================== */}
        <View
          style={{ flex: 1, minWidth: 0, backgroundColor: "#FAF9F6" }}
          onLayout={(b) => paneH.set(b.size.height)}
        >
          <ScrollShadow
            style={{ flex: 1 }}
            contentStyle={{
              paddingHorizontal: desktop ? 48 : 20,
              paddingVertical: desktop ? 40 : 24,
              maxWidth: 920,
              width: "100%",
              alignSelf: "center",
            }}
          >
            {/* ----------------- 第 1 步：使用方式 1-2-3 ----------------- */}
            {step() === 0 && (
              <View
                style={{
                  // 内容比视口矮时撑满视口并居中；高了就正常往下滚
                  minHeight: paneH() > 0 ? Math.max(0, paneH() - panePadV() * 2) : undefined,
                  justifyContent: "center",
                  gap: 24,
                }}
              >
                <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: "#050505" }}>
                  使用方式
                </Text>

                <View style={{ gap: 14 }}>
                  {/* Step Card 1 */}
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      gap: 16,
                      borderRadius: 18,
                      backgroundColor: "#fff",
                      borderWidth: 1,
                      borderColor: "rgba(0,0,0,0.08)",
                      padding: 20,
                    }}
                  >
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 999,
                        backgroundColor: "#050505",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600" }}>1</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                      <Text style={{ fontSize: 16, fontWeight: "600", color: "#050505" }}>
                        连接你的应用
                      </Text>
                      <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(0,0,0,0.55)" }}>
                        授权 Cursor、Grok、邮件、日历、提醒事项、便签等应用，Pally 才能替你读日程、起草邮件（视你的情况而定）。
                      </Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                        {["Grok", "Cursor", "邮件", "日历", "提醒事项", "便签"].map((t) => (
                          <View
                            style={{
                              paddingHorizontal: 9,
                              paddingVertical: 3,
                              borderRadius: 6,
                              backgroundColor: "#F4F4F1",
                            }}
                          >
                            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.6)" }}>{t}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  </View>

                  {/* Step Card 2 */}
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      gap: 16,
                      borderRadius: 18,
                      backgroundColor: "#fff",
                      borderWidth: 1,
                      borderColor: "rgba(0,0,0,0.08)",
                      padding: 20,
                    }}
                  >
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 999,
                        backgroundColor: "#050505",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600" }}>2</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                      <Text style={{ fontSize: 16, fontWeight: "600", color: "#050505" }}>
                        选择新的价格方案
                      </Text>
                      <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(0,0,0,0.55)" }}>
                        你可以将其与当前方案进行比较，查看更新后的权益，并进一步了解增加的用量。
                      </Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                        {["Free", "Go", "Plus", "Max", "一键导入密钥"].map((t) => (
                          <View
                            style={{
                              paddingHorizontal: 9,
                              paddingVertical: 3,
                              borderRadius: 6,
                              backgroundColor: "#F4F4F1",
                            }}
                          >
                            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.6)" }}>{t}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  </View>

                  {/* Step Card 3 */}
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      gap: 16,
                      borderRadius: 18,
                      backgroundColor: "#fff",
                      borderWidth: 1,
                      borderColor: "rgba(0,0,0,0.08)",
                      padding: 20,
                    }}
                  >
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 999,
                        backgroundColor: "#050505",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600" }}>3</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                      <Text style={{ fontSize: 16, fontWeight: "600", color: "#050505" }}>
                        即刻使用全套产品
                      </Text>
                      <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(0,0,0,0.55)" }}>
                        一个控制台、一个账户，即可使用终极 AI 订阅中的所有产品和功能。
                      </Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                        {["终极 AI 订阅", "安全沙箱", "零越权", "钥匙串硬件密封"].map((t) => (
                          <View
                            style={{
                              paddingHorizontal: 9,
                              paddingVertical: 3,
                              borderRadius: 6,
                              backgroundColor: "#F4F4F1",
                            }}
                          >
                            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.6)" }}>{t}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  </View>
                </View>
              </View>
            )}

            {/* ----------------- 第 2 步：连接你的应用 ----------------- */}
            {step() === 1 && (
              <View style={{ gap: 20 }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
                  <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: "#050505" }}>
                    连接你的应用
                  </Text>
                  <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
                    已连接 {apps().length} 个应用
                  </Text>
                </View>

                {/* 应用卡片清单（SpaceXSI 经典连接账户行布局） */}
                <View style={{ gap: 10 }}>
                  {CHOICES.map((id) => {
                    const isConn = () => apps().includes(id)
                    return (
                      <View
                        onPress={() => toggleApp(id)}
                        role="button"
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 16,
                          borderRadius: 16,
                          backgroundColor: "#fff",
                          borderWidth: 1,
                          borderColor: isConn() ? "rgba(0,0,0,0.18)" : "rgba(0,0,0,0.06)",
                          paddingHorizontal: 18,
                          paddingVertical: 14,
                        }}
                      >
                        <AppTile app={id} size={42} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                            <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>
                              {APPS[id].name}
                            </Text>
                            {id === "mail" && (
                              <View
                                onPress={() => mailModalOpen.set(true)}
                                style={{
                                  paddingHorizontal: 7,
                                  paddingVertical: 2,
                                  borderRadius: 6,
                                  backgroundColor: "#F4F4F1",
                                }}
                              >
                                <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.55)" }}>
                                  {providerLabel(selectedMailProvider())} ▾
                                </Text>
                              </View>
                            )}
                          </View>
                          <Text numberOfLines={1} style={{ marginTop: 2, fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
                            已关联 {accountEmail()} · {APP_SCOPES[id]}
                          </Text>
                        </View>

                        {/* SpaceXSI 胶囊状态药丸 */}
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 5,
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            borderRadius: 999,
                            backgroundColor: isConn() ? "#050505" : "transparent",
                            borderWidth: isConn() ? 0 : 1,
                            borderColor: "rgba(0,0,0,0.12)",
                          }}
                        >
                          {isConn() ? (
                            <>
                              <Icons name="check" size={13} color="#fff" strokeWidth={2.4} />
                              <Text style={{ fontSize: 13, fontWeight: "500", color: "#fff" }}>已连接</Text>
                            </>
                          ) : (
                            <Text style={{ fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>
                              + 连接
                            </Text>
                          )}
                        </View>
                      </View>
                    )
                  })}
                </View>

                {/* 底部钥匙串安全提示 */}
                <View style={{ marginTop: 8, flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                  <Icons name="lock" size={15} color="rgba(0,0,0,0.45)" />
                  <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, color: "rgba(0,0,0,0.45)" }}>
                    为了设置和管理统一计划，智能体在本地安全沙箱中读写必要数据。无需单独设置。账户关联是永久性的。
                  </Text>
                </View>
              </View>
            )}

            {/* ----------------- 第 3 步：选择套餐 ----------------- */}
            {step() === 2 && (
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
                    const price = () =>
                      billingInterval() === "monthly"
                        ? t.monthlyPrice
                        : t.annualEquivalentMonthlyPrice
                    return (
                      <View
                        onPress={() => pickTier(t.id)}
                        role="button"
                        style={{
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
            )}

            {/* ----------------- 第 4 步：接入你的模型（导入本机 Agent 配置） ----------------- */}
            {step() === 3 && (
              <View style={{ gap: 24 }}>
                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: "#050505" }}>
                    接入你的模型
                  </Text>
                  <Text style={{ fontSize: 13.5, lineHeight: 20, color: "rgba(0,0,0,0.55)" }}>
                    已经在用 pi、OpenCode 或 Codex？直接复用它们在本地配置的模型端点与密钥，密钥直入 macOS
                    钥匙串，一个字都不用重敲。不导入就用内置默认模型。
                  </Text>
                </View>

                {/* 一键导入本机模型配置（pi / OpenCode / Codex） */}
                <View
                  style={{
                    borderRadius: 18,
                    backgroundColor: "#fff",
                    borderWidth: 1,
                    borderColor: "rgba(0,0,0,0.08)",
                    padding: 20,
                    gap: 12,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <Icons name="sparkles" size={18} color="#0890ff" />
                    <Text style={{ flex: 1, fontSize: 15, fontWeight: "600", color: "#050505" }}>
                      本机检测到的 Agent 配置
                    </Text>
                    {!bridgeOnline() && (
                      <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)" }}>
                        需连接本机 pally
                      </Text>
                    )}
                  </View>
                  {modelImports().length === 0 ? (
                    <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.4)" }}>
                      {bridgeOnline()
                        ? "未检测到已有的 CLI 模型配置，使用内置默认模型即可。"
                        : "启动本机 pally serve 后即可自动识别已有模型。"}
                    </Text>
                  ) : (
                    <View style={{ gap: 8 }}>
                      {modelImports().map((c) => {
                        const src = importSource(c.source)
                        const picked = () => pickedImport() === c.id
                        return (
                          <View
                            onPress={() => {
                              if (!c.has_key || modelImportState().busy) return
                              pickedImport.set(picked() ? null : c.id)
                            }}
                            role="button"
                            accessibilityLabel={`${c.source} · ${c.provider}`}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 12,
                              borderRadius: 12,
                              backgroundColor: picked() ? "#EFF7FF" : "#F7F7F6",
                              borderWidth: 1.5,
                              borderColor: picked() ? "#0890ff" : "transparent",
                              paddingHorizontal: 12,
                              paddingVertical: 10,
                              opacity: c.has_key ? 1 : 0.55,
                            }}
                          >
                            {/* 源头图标（pi / OpenCode / Codex …） */}
                            <View
                              style={{
                                width: 28,
                                height: 28,
                                borderRadius: 8,
                                backgroundColor: src.color,
                                alignItems: "center",
                                justifyContent: "center",
                                flexShrink: 0,
                              }}
                            >
                              <Text style={{ fontSize: 11, fontWeight: "700", color: "#fff", letterSpacing: -0.2 }}>
                                {src.mono}
                              </Text>
                            </View>
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: "600" }}>
                                {c.source} · {c.provider}
                              </Text>
                              <Text numberOfLines={1} style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
                                {c.model || "默认模型"} · {c.base_url}
                              </Text>
                            </View>
                            {c.has_key ? (
                              <View
                                style={{
                                  width: 20,
                                  height: 20,
                                  borderRadius: 999,
                                  borderWidth: picked() ? 0 : 1.5,
                                  borderColor: "rgba(0,0,0,0.2)",
                                  backgroundColor: picked() ? "#0890ff" : "transparent",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  flexShrink: 0,
                                }}
                              >
                                {picked() && <Icons name="check" size={12} color="#fff" strokeWidth={3} />}
                              </View>
                            ) : (
                              <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>无密钥</Text>
                            )}
                          </View>
                        )
                      })}

                      {/* 只导一份：apply 会把选中的那份设成当前使用的模型 */}
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 }}>
                        <StyledButton
                          label={importLabel()}
                          icon={modelImportState().busy ? "loader-circle" : "check"}
                          variant={0}
                          size="sm"
                          disabled={() => !pickedCandidate() || modelImportState().busy}
                          onPress={() => {
                            const c = pickedCandidate()
                            if (c) applyModelImport(c.id)
                          }}
                        />
                        <Text style={{ flex: 1, fontSize: 12, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
                          选中一份，导入后它就是当前使用的模型
                        </Text>
                      </View>

                      {modelImportState().appliedId && (
                        <Text style={{ fontSize: 13, color: "#22A355" }}>
                          ✓ 模型与密钥已成功导入本机钥匙串，立即生效
                        </Text>
                      )}
                    </View>
                  )}
                </View>
              </View>
            )}

            {/* ----------------- 第 5 步：创建您的助理与 3D 翻转工牌 ----------------- */}
            {step() === 4 && (
              <View style={{ gap: 24 }}>
                <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: "#050505" }}>
                  创建您的助理
                </Text>

                {/* SpaceXSI 原版复刻：可以 3D 翻转的专属工牌卡片（FlippableBadgeCard） */}
                <FlippableBadgeCard
                  tier={currentTier()}
                  email={accountEmail()}
                  bot={bot()}
                  apps={apps()}
                  desktop={desktop}
                />

                {/* SpaceXSI 原版条款 Checkboxes（交互式勾选） */}
                <View
                  style={{
                    borderRadius: 20,
                    backgroundColor: "#fff",
                    borderWidth: 1,
                    borderColor: "rgba(0,0,0,0.08)",
                    padding: 24,
                    gap: 16,
                  }}
                >
                  <View
                    onPress={() => agreeTerms.update((v) => !v)}
                    role="checkbox"
                    style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}
                  >
                    <View
                      style={{
                        marginTop: 2,
                        width: 18,
                        height: 18,
                        borderRadius: 5,
                        backgroundColor: agreeTerms() ? "#050505" : "#fff",
                        borderWidth: agreeTerms() ? 0 : 1.5,
                        borderColor: "rgba(0,0,0,0.25)",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {agreeTerms() && <Icons name="check" size={12} color="#fff" strokeWidth={3} />}
                    </View>
                    <Text style={{ flex: 1, fontSize: 13.5, lineHeight: 20, color: "rgba(0,0,0,0.7)" }}>
                      我同意 订阅条款、Pally 消费者服务条款、隐私政策 和 Cookie 政策，并同意订阅将自动续订，直至您取消。可随时取消。
                    </Text>
                  </View>

                  <View
                    onPress={() => agreeThirdParty.update((v) => !v)}
                    role="checkbox"
                    style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}
                  >
                    <View
                      style={{
                        marginTop: 2,
                        width: 18,
                        height: 18,
                        borderRadius: 5,
                        backgroundColor: agreeThirdParty() ? "#050505" : "#fff",
                        borderWidth: agreeThirdParty() ? 0 : 1.5,
                        borderColor: "rgba(0,0,0,0.25)",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {agreeThirdParty() && <Icons name="check" size={12} color="#fff" strokeWidth={3} />}
                    </View>
                    <Text style={{ flex: 1, fontSize: 13.5, lineHeight: 20, color: "rgba(0,0,0,0.7)" }}>
                      我了解 Cursor 与 Pally 中的第三方模型（例如 Claude、GPT）将按使用量单独计费，不包含在月度或年度价格中。
                    </Text>
                  </View>

                  <View
                    onPress={() => agreeUpdates.update((v) => !v)}
                    role="checkbox"
                    style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}
                  >
                    <View
                      style={{
                        marginTop: 2,
                        width: 18,
                        height: 18,
                        borderRadius: 5,
                        backgroundColor: agreeUpdates() ? "#050505" : "#fff",
                        borderWidth: agreeUpdates() ? 0 : 1.5,
                        borderColor: "rgba(0,0,0,0.25)",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {agreeUpdates() && <Icons name="check" size={12} color="#fff" strokeWidth={3} />}
                    </View>
                    <Text style={{ flex: 1, fontSize: 13.5, lineHeight: 20, color: "rgba(0,0,0,0.7)" }}>
                      接收有关新功能的邮件与系统通知更新。
                    </Text>
                  </View>
                </View>
              </View>
            )}
          </ScrollShadow>
        </View>
      </View>

      {/* 邮件提供商弹窗 */}
      <MailProviderDialog
        open={() => mailModalOpen()}
        onClose={() => mailModalOpen.set(false)}
        currentProvider={() => selectedMailProvider()}
        onSelect={(prov) => {
          selectedMailProvider.set(prov)
          if (!apps().includes("mail")) {
            apps.update((list) => [...list, "mail"])
          }
        }}
      />
    </View>
  )
}
