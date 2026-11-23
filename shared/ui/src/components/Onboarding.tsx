// Onboarding —— 对话式引导流：直接嵌入 Chat 消息流，像聊天一样逐步完成
//
// 步骤设计（6 步，每步以消息流内的交互卡片为主）：
// 0. 对话创建助理（名称 / 职责 / 形象）
// 1. 连接应用（邮件 / 日历 / 提醒事项）
// 2. 登录账户（Google / Microsoft / GitHub，可跳过）
// 3. 选择订阅（Free / Plus / Pro / Ultra；未登录只开放 Free）
// 4. 导入模型（一键导入本机 pi / OpenCode / Codex，或用内置默认）
// 5. 展示几个场景卡片（天气 / 股票 / 待办）+ 快捷开聊

import { Clipboard, List, Scroll, Text, View, computed, createAnimatedValue, effect, platform, reduceMotion, signal, windowSize } from "nsh"
import type { AppCategory, AppId, Look, Sticker } from "../data"
import { APPS, APP_CATEGORIES, APP_CATEGORY, APP_SCOPES, panelApps } from "../data"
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
import { facePortrait } from "../asset-registry"
import { sleep, useIsDesktop } from "../lib"
import { fontScale } from "../theme"
import { StyledButton, T } from "../../../components/src/kit/kit"
import { FACE_SPECS } from "../../../components/src/kit/agent-face-portraits"
import { CreateAssistantCard } from "../../../components/src/kit/kit-create-assistant"
import { FlameBurn } from "../../../components/src/kit/kit-dissolve"
import { Modal } from "../../../components/src/kit/kit-overlays"
import { Tabs } from "../../../components/src/kit/kit-navigation"
import { Input as KitInput } from "../../../components/src/kit/kit-forms"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { ActionFan, ActionFanButton, type ActionFanAct } from "../../../components/src/kit/kit-action-node"
import { BubbleTail, voiceBubbleBg } from "../../../components/src/kit/kit-voice"
import { WeatherCard } from "../../../components/src/kit/kit-weather"
import { StockCard } from "../../../components/src/kit/kit-stock"
import { Icons } from "../../../components/src/Icons"
import { AgentIcon } from "../../../components/src/agent-icon"
import { FOCUS_RING, MOTION_FEEDBACK, bubbleEnterMotion, panelRevealMotion } from "../../../components/src/kit/motion"
import { AppTile } from "./Avatar"
import { TypingBubble } from "./Messages"
import { MessageSticker, StickerAddButton, type StickerPick } from "./MessageSticker"
import NewBotDialog from "./NewBotDialog"
import { ResponsiveWidgetCard } from "./ResponsiveCard"
import {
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
  ONBOARDING_STOCK,
  ONBOARDING_VOICE_STOCK_PROMPT,
  ONBOARDING_WEATHER,
  ONBOARDING_WEATHER_PROMPT,
} from "./onboarding/scenarios"

export interface OnboardingPreview {
  name: string
  desc: string
  look: Look
}

export interface OnboardingComposerHint {
  ghostSuggestion: string | null
  voiceDemoPrompt: string | null
  voiceAutoSend: boolean
  /** 文本输入与发送是否已解锁（教到文字输入后才开放）。 */
  textEnabled: boolean
  /** 语音输入按钮是否已解锁（教到语音输入后才开放）。 */
  voiceEnabled: boolean
  /** 左侧「+」按钮是否已解锁（引导中未教该菜单，保持锁定）。 */
  addEnabled: boolean
  /** 锁定态下输入框内的引导提示文案。 */
  lockedPlaceholder?: string | null
}

type TutorialStage =
  | "weather_prompt"
  | "bubble_actions"
  | "card_resize"
  | "voice_prompt"
  | "welcome"
  | "dissolving"
type RevealStage = "pause" | "thinking" | "text" | "card"
type WeatherPhase = "idle" | "pause" | "thinking" | "text" | "card" | "followup_thinking" | "done"
type BubbleTeachPhase = "idle" | "prompt" | "thinking_next" | "done"
type CardTeachPhase = "idle" | "prompt" | "thinking_next" | "done"
type StockPhase = "idle" | "pause" | "thinking" | "text" | "card" | "welcome_thinking" | "welcome_text" | "done"

/** 每一步的思考阶段队列（模拟真实思考 + 工具/数据准备过程）。 */
const STEP_THINKING_BEATS: Record<number, Array<{ label: string; ms: number }>> = {
  0: [
    { label: "正在唤醒 Pally…", ms: 750 },
    { label: "思考中…", ms: 750 },
  ],
  1: [
    { label: "思考中…", ms: 800 },
    { label: "正在准备应用连接…", ms: 950 },
  ],
  2: [
    { label: "思考中…", ms: 1450 },
  ],
  3: [
    { label: "思考中…", ms: 750 },
    { label: "正在整理订阅方案…", ms: 950 },
  ],
  4: [
    { label: "正在扫描本机模型配置…", ms: 1100 },
    { label: "正在整理可用模型…", ms: 850 },
  ],
  5: [
    { label: "正在初始化助理…", ms: 900 },
    { label: "正在准备互动演示…", ms: 900 },
  ],
}

/** 引导中的卡片 / 按钮入场壳：与 StepCard 同口径，平滑上浮淡入。 */
function CardReveal(props: { children: unknown }) {
  const enter = panelRevealMotion(12)
  return <View style={[{ width: "100%" }, enter.style]}>{props.children as never}</View>
}



/** 引导气泡 ActionFan 内的复制按钮：点击复制后展示绿色勾选反馈再收起扇面。 */
function OnboardingFanCopy(props: {
  text: () => string
  close: () => void
  setPinned?: (pinned: boolean) => void
}) {
  const state = signal<"idle" | "done" | "failed">("idle")
  let closeTimer: ReturnType<typeof setTimeout> | null = null
  const copy = () => {
    props.setPinned?.(true)
    void Clipboard.writeText(props.text())
      .then(() => {
        state.set("done")
        if (closeTimer !== null) clearTimeout(closeTimer)
        closeTimer = setTimeout(() => {
          props.setPinned?.(false)
          props.close()
          closeTimer = null
          setTimeout(() => state.set("idle"), 250)
        }, 850)
      })
      .catch(() => {
        state.set("failed")
        if (closeTimer !== null) clearTimeout(closeTimer)
        closeTimer = setTimeout(() => {
          props.setPinned?.(false)
          props.close()
          closeTimer = null
          setTimeout(() => state.set("idle"), 250)
        }, 1200)
      })
  }
  return (
    <ActionFanButton
      label={() => (state() === "done" ? "已复制" : state() === "failed" ? "重试复制" : "复制")}
      icon={() => (state() === "done" ? "check" : "copy")}
      color={() => (state() === "done" ? "#1F8A47" : state() === "failed" ? "#D14343" : undefined)}
      onPress={copy}
    />
  )
}

/** 引导中的助手气泡：与 Messages.tsx 的 BotView 视觉一致；教到气泡操作后才解锁右上角 ActionFan（贴贴纸 / 复制 / 引用）。 */
function BotBubble(props: {
  text: () => string
  actionsEnabled?: () => boolean
  onActionUsed?: () => void
}) {
  const enter = bubbleEnterMotion("left")
  const sticker = signal<Sticker | undefined>(undefined)
  const pickFlight = signal<StickerPick | null>(null)
  const stickerPickerOpen = signal(false)
  const quoted = signal(false)
  const fanOpen = signal(false)
  const unlocked = () => props.actionsEnabled?.() ?? false

  const acts: ActionFanAct[] = [
    {
      id: "stick",
      label: "贴贴纸",
      pinned: () => stickerPickerOpen(),
      node: (_close, setPinned) => (
        <StickerAddButton
          tone="fan"
          align="start"
          onOpenChange={(isOpen) => {
            stickerPickerOpen.set(isOpen)
            setPinned?.(isOpen)
          }}
          onStick={(emoji, origin) => {
            stickerPickerOpen.set(false)
            setPinned?.(false)
            if (sticker()?.e === emoji) {
              sticker.set(undefined)
              return
            }
            pickFlight.set(origin ?? null)
            sticker.set({ e: emoji, by: "me" })
            props.onActionUsed?.()
          }}
        />
      ),
    },
    {
      id: "copy",
      label: "复制",
      node: (close, setPinned) => (
        <OnboardingFanCopy
          text={props.text}
          close={() => {
            close()
            props.onActionUsed?.()
          }}
          setPinned={setPinned}
        />
      ),
    },
    {
      id: "quote",
      label: "引用",
      node: (close, setPinned) => (
        <ActionFanButton
          label={() => (quoted() ? "已复制引用" : "引用")}
          icon={() => (quoted() ? "check" : "reply")}
          color={() => (quoted() ? "#1F8A47" : undefined)}
          onPress={() => {
            setPinned?.(true)
            void Clipboard.writeText(`> ${props.text()}`).catch(() => {})
            quoted.set(true)
            props.onActionUsed?.()
            setTimeout(() => {
              setPinned?.(false)
              close()
              setTimeout(() => quoted.set(false), 250)
            }, 650)
          }}
        />
      ),
    },
  ]

  const bubbleBody = () => (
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
  )

  return (
    <View
      style={[
        { alignSelf: "flex-start", maxWidth: 560, paddingLeft: 8, zIndex: fanOpen() || !!sticker() ? 20 : undefined },
        enter.style,
      ]}
    >
      <View style={{ position: "relative" }}>
        <If when={unlocked()} else={bubbleBody()}>
          <ActionFan corner="tr" acts={acts} onOpenChange={(o) => fanOpen.set(o)}>
            {bubbleBody()}
          </ActionFan>
        </If>
        <MessageSticker
          sticker={() => sticker()}
          onRemove={() => sticker.set(undefined)}
          pick={pickFlight}
        />
      </View>
    </View>
  )
}

/** 引导中的用户确认气泡：与 Messages.tsx 的 UserView 视觉一致；教到气泡操作后才解锁左上角 ActionFan。 */
function UserBubble(props: {
  text: () => string
  actionsEnabled?: () => boolean
  onActionUsed?: () => void
}) {
  const enter = bubbleEnterMotion("right")
  const fanOpen = signal(false)
  const unlocked = () => props.actionsEnabled?.() ?? false
  const acts: ActionFanAct[] = [
    {
      id: "copy",
      label: "复制",
      node: (close, setPinned) => (
        <OnboardingFanCopy
          text={props.text}
          close={() => {
            close()
            props.onActionUsed?.()
          }}
          setPinned={setPinned}
        />
      ),
    },
  ]

  const bubbleBody = () => (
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
  )

  return (
    <View
      style={[
        { alignSelf: "flex-end", maxWidth: 520, paddingRight: 8, marginTop: 2, zIndex: fanOpen() ? 20 : undefined },
        enter.style,
      ]}
    >
      <View style={{ position: "relative" }}>
        <If when={unlocked()} else={bubbleBody()}>
          <ActionFan corner="tl" acts={acts} onOpenChange={(o) => fanOpen.set(o)}>
            {bubbleBody()}
          </ActionFan>
        </If>
      </View>
    </View>
  )
}

/** 消息流里的交互卡片壳。 */
function StepCard(props: { children: unknown; maxWidth?: number }) {
  const enter = panelRevealMotion(12)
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
  /** 实时同步底栏输入框的引导提示（Tab 补全 / 语音演示）。 */
  onComposerHintChange?: (hint: OnboardingComposerHint) => void
  /** 步骤推进时通知 Chat 滚到底部。 */
  onStepAdvance?: () => void
  /** 欢迎收尾时触发全屏礼花庆祝。 */
  onCelebrate?: () => void
  /** 用户在底部输入框发送文本时的传入（nonce 变化触发消费）。 */
  incomingPrompt?: () => { text: string; nonce: number } | null
  /** 当前回车发送偏好（默认 true），用于在引导教程里提示对应快捷键。 */
  enterToSend?: () => boolean
}) {
  const desktop = () => useIsDesktop()
  const step = signal(0)

  // 0. 创建助理：未创建前以 Pally 身份问候，点「创建助理」卡片弹出与主应用一致的 NewBotDialog 弹窗
  const createdBot = signal<OnboardingPreview | null>(null)
  const createOpen = signal(false)
  const portraits = FACE_SPECS.map((spec) => facePortrait(spec.id))

  // 1. 连接应用（与右侧面板「应用」页同一份完整目录，支持搜索与分类筛选）
  const apps = signal<AppId[]>(DEFAULT_APPS)
  const appQuery = signal("")
  const appCategory = signal<AppCategory | "all">("all")
  const allApps = () => panelApps(platform.os)
  const appCategoryChips: { id: AppCategory | "all"; label: string }[] = [
    { id: "all", label: "全部" },
    ...APP_CATEGORIES,
  ]
  const filteredApps = computed(() => {
    const q = appQuery().trim().toLowerCase()
    const cat = appCategory()
    return allApps().filter((id) => {
      if (cat !== "all" && APP_CATEGORY[id] !== cat) return false
      if (!q) return true
      return (
        APPS[id].name.toLowerCase().includes(q) ||
        APP_SCOPES[id].toLowerCase().includes(q) ||
        id.toLowerCase().includes(q)
      )
    })
  })

  // 2. 登录账户（账户状态来自 CLI `/v1/account/session`）
  const signIn = signal<{ provider: SignInProviderId | null; email: string } | null>(null)
  const awaitingLogin = signal(false)

  // 3. 订阅套餐（未登录只能选 Free）
  const selectedTierId = signal<TierId>("free")
  const billingInterval = signal<"monthly" | "yearly">("monthly")

  // 4. 导入模型
  const applyingId = signal<string | null>(null)
  const finalizing = signal(false)

  const bot = (): OnboardingPreview => createdBot() ?? DEFAULT_ASSISTANT

  // 实时把助理名称 / 形象同步给 Chat 顶栏灵动岛
  effect(() => {
    props.onPreviewChange?.(bot())
  })

  // 当前步骤的真实节奏揭示：用户确认气泡先落地 → 自然阅读停顿 → 多阶段思考加载 → 助理文字气泡 → 阅读停顿 → 交互卡片。
  const revealStage = signal<RevealStage>(reduceMotion() ? "card" : "pause")
  const stepThinkingLabel = signal("思考中…")
  let stepSeqGen = 0

  const runStepReveal = (target: number, withPause: boolean) => {
    const gen = ++stepSeqGen
    if (reduceMotion()) {
      revealStage.set("card")
      props.onStepAdvance?.()
      return
    }
    void (async () => {
      revealStage.set("pause")
      props.onStepAdvance?.()
      await sleep(withPause ? 480 : 320)
      if (gen !== stepSeqGen) return
      const beats = STEP_THINKING_BEATS[target] ?? [{ label: "思考中…", ms: 1400 }]
      revealStage.set("thinking")
      for (const beat of beats) {
        stepThinkingLabel.set(beat.label)
        props.onStepAdvance?.()
        await sleep(beat.ms)
        if (gen !== stepSeqGen) return
      }
      revealStage.set("text")
      props.onStepAdvance?.()
      await sleep(target === 0 ? 850 : 780)
      if (gen !== stepSeqGen) return
      revealStage.set("card")
      props.onStepAdvance?.()
    })()
  }

  // 首屏步骤 0 也走一次真实唤醒思考 → 打招呼 → 创建助理卡片的节奏
  if (!reduceMotion()) {
    runStepReveal(0, false)
  }

  const stepHasText = (n: number) =>
    step() > n || (step() === n && (revealStage() === "text" || revealStage() === "card"))
  const stepHasCard = (n: number) => step() === n && revealStage() === "card"
  const stepIsThinking = (n: number) => step() === n && revealStage() === "thinking"

  const goStep = (n: number) => {
    const prev = step()
    const target = Math.max(0, Math.min(STEPS - 1, n))
    step.set(target)
    if (target <= prev) {
      stepSeqGen += 1
      revealStage.set("card")
      props.onStepAdvance?.()
      return
    }
    runStepReveal(target, true)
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
    if (selectedTierId() === "free") {
      goStep(4)
      return
    }
    // 付费档：下一步直接拉起 Dodo 托管收银台；支付未完成前留在套餐页。
    if (!billingResult()) openBillingCheckout(selectedTierId())
  }

  // 5. 互动式新手教程（渐进解锁）：
  //    Tab 补全查天气 → 解锁并体验气泡悬停操作 → 解锁并体验卡片缩放 → 解锁语音查股票 → 欢迎 + 全屏礼花 → 逐个气泡粒子消散进入正式对话
  const tutorialStage = signal<TutorialStage>("weather_prompt")
  const weatherUserText = signal<string | null>(null)
  const weatherPhase = signal<WeatherPhase>("idle")
  const weatherThinkingLabel = signal("思考中…")
  const bubbleTeachPhase = signal<BubbleTeachPhase>("idle")
  const cardTeachPhase = signal<CardTeachPhase>("idle")
  const stockUserText = signal<string | null>(null)
  const stockPhase = signal<StockPhase>("idle")
  const stockThinkingLabel = signal("思考中…")

  const burning = signal(false)
  const burnProgress = createAnimatedValue(0)
  const contentH = signal(0)
  const burnMinUvY = () => {
    const h = contentH()
    const vh = windowSize().height
    return h > vh && vh > 0 ? Math.max(0, 1 - (vh + 96) / h) : 0
  }
  let disposed = false
  effect(() => () => {
    disposed = true
  })
  const bubbleActionsEnabled = () =>
    step() === 5 &&
    (tutorialStage() === "bubble_actions" ||
      tutorialStage() === "card_resize" ||
      tutorialStage() === "voice_prompt" ||
      tutorialStage() === "welcome")
  const cardResizeEnabled = () =>
    step() === 5 &&
    (tutorialStage() === "card_resize" ||
      tutorialStage() === "voice_prompt" ||
      tutorialStage() === "welcome")

  const handleBubbleActionTried = () => {
    if (tutorialStage() !== "bubble_actions" || bubbleTeachPhase() !== "prompt") return
    if (reduceMotion()) {
      bubbleTeachPhase.set("done")
      cardTeachPhase.set("prompt")
      tutorialStage.set("card_resize")
      props.onStepAdvance?.()
      return
    }
    bubbleTeachPhase.set("thinking_next")
    props.onStepAdvance?.()
    void (async () => {
      await sleep(420)
      props.onStepAdvance?.()
      await sleep(1050)
      bubbleTeachPhase.set("done")
      cardTeachPhase.set("prompt")
      tutorialStage.set("card_resize")
      props.onStepAdvance?.()
    })()
  }

  const handleCardResizeTried = () => {
    if (tutorialStage() !== "card_resize" || cardTeachPhase() !== "prompt") return
    if (reduceMotion()) {
      cardTeachPhase.set("done")
      tutorialStage.set("voice_prompt")
      props.onStepAdvance?.()
      return
    }
    cardTeachPhase.set("thinking_next")
    props.onStepAdvance?.()
    void (async () => {
      await sleep(420)
      props.onStepAdvance?.()
      await sleep(1050)
      cardTeachPhase.set("done")
      tutorialStage.set("voice_prompt")
      props.onStepAdvance?.()
    })()
  }

  // 根据当前引导阶段严格控制底栏渐进解锁（未教到的功能保持锁定）
  effect(() => {
    if (step() !== 5 || revealStage() !== "card") {
      props.onComposerHintChange?.({
        ghostSuggestion: null,
        voiceDemoPrompt: null,
        voiceAutoSend: false,
        textEnabled: false,
        voiceEnabled: false,
        addEnabled: false,
        lockedPlaceholder: "完成上方引导后即可开始对话…",
      })
      return
    }
    const stage = tutorialStage()
    if (stage === "weather_prompt" && !weatherUserText()) {
      props.onComposerHintChange?.({
        ghostSuggestion: ONBOARDING_WEATHER_PROMPT,
        voiceDemoPrompt: null,
        voiceAutoSend: false,
        textEnabled: true,
        voiceEnabled: false,
        addEnabled: false,
        lockedPlaceholder: null,
      })
    } else if (stage === "bubble_actions") {
      props.onComposerHintChange?.({
        ghostSuggestion: null,
        voiceDemoPrompt: null,
        voiceAutoSend: false,
        textEnabled: false,
        voiceEnabled: false,
        addEnabled: false,
        lockedPlaceholder: "悬停在上方回复气泡上，点一个快捷按钮试试…",
      })
    } else if (stage === "card_resize") {
      props.onComposerHintChange?.({
        ghostSuggestion: null,
        voiceDemoPrompt: null,
        voiceAutoSend: false,
        textEnabled: false,
        voiceEnabled: false,
        addEnabled: false,
        lockedPlaceholder: "把鼠标移到天气卡片右上角，切换一下卡片大小…",
      })
    } else if (stage === "voice_prompt" && !stockUserText()) {
      props.onComposerHintChange?.({
        ghostSuggestion: null,
        voiceDemoPrompt: ONBOARDING_VOICE_STOCK_PROMPT,
        voiceAutoSend: true,
        textEnabled: false,
        voiceEnabled: true,
        addEnabled: false,
        lockedPlaceholder: "点击右下角高亮的语音按钮试试语音输入…",
      })
    } else if (stage === "welcome") {
      props.onComposerHintChange?.({
        ghostSuggestion: null,
        voiceDemoPrompt: null,
        voiceAutoSend: false,
        textEnabled: true,
        voiceEnabled: true,
        addEnabled: false,
        lockedPlaceholder: null,
      })
    } else {
      props.onComposerHintChange?.({
        ghostSuggestion: null,
        voiceDemoPrompt: null,
        voiceAutoSend: false,
        textEnabled: false,
        voiceEnabled: false,
        addEnabled: false,
        lockedPlaceholder: "助理正在回复…",
      })
    }
  })

  const handleFinish = async (initialPrompt?: string) => {
    if (finalizing()) return
    finalizing.set(true)
    tutorialStage.set("dissolving")
    props.onComposerHintChange?.({
      ghostSuggestion: null,
      voiceDemoPrompt: null,
      voiceAutoSend: false,
      textEnabled: false,
      voiceEnabled: false,
      addEnabled: false,
      lockedPlaceholder: "正在进入正式对话…",
    })
    const durationMs = reduceMotion() ? 180 : 1250
    burning.set(true)
    try {
      await burnProgress.timing(1, { duration: durationMs, easing: [0.32, 0.04, 0.62, 1] })
    } catch {
      /* 动画异常中断时仍继续完成引导，避免丢失引导完成状态 */
    }
    if (disposed) return
    burning.set(false)
    props.onFinish({
      apps: apps(),
      bot: bot(),
      initialPrompt,
    })
  }

  // 第 5 步消费底栏发送：依次驱动「查天气 → 体验气泡与卡片操作 → 语音查股票 → 欢迎礼花与逐个消散」
  let lastPromptNonce = 0
  effect(() => {
    const incoming = props.incomingPrompt?.()
    if (!incoming || incoming.nonce === lastPromptNonce) return
    lastPromptNonce = incoming.nonce
    const text = incoming.text.trim()
    if (!text || step() !== 5) return
    const stage = tutorialStage()
    if (stage === "weather_prompt" && !weatherUserText()) {
      weatherUserText.set(text)
      if (reduceMotion()) {
        weatherPhase.set("done")
        bubbleTeachPhase.set("prompt")
        tutorialStage.set("bubble_actions")
        props.onStepAdvance?.()
        return
      }
      weatherPhase.set("pause")
      props.onStepAdvance?.()
      void (async () => {
        await sleep(480)
        weatherThinkingLabel.set("思考中…")
        weatherPhase.set("thinking")
        props.onStepAdvance?.()
        await sleep(850)
        weatherThinkingLabel.set("正在查询上海实时天气…")
        props.onStepAdvance?.()
        await sleep(1350)
        weatherPhase.set("text")
        props.onStepAdvance?.()
        await sleep(750)
        weatherPhase.set("card")
        props.onStepAdvance?.()
        await sleep(1250)
        weatherPhase.set("followup_thinking")
        props.onStepAdvance?.()
        await sleep(1050)
        weatherPhase.set("done")
        bubbleTeachPhase.set("prompt")
        tutorialStage.set("bubble_actions")
        props.onStepAdvance?.()
      })()
      return
    }
    if (stage === "voice_prompt" && !stockUserText()) {
      stockUserText.set(text)
      if (reduceMotion()) {
        stockPhase.set("done")
        tutorialStage.set("welcome")
        props.onCelebrate?.()
        props.onStepAdvance?.()
        return
      }
      stockPhase.set("pause")
      props.onStepAdvance?.()
      void (async () => {
        await sleep(480)
        stockThinkingLabel.set("思考中…")
        stockPhase.set("thinking")
        props.onStepAdvance?.()
        await sleep(850)
        stockThinkingLabel.set("正在查询 AAPL 实时行情…")
        props.onStepAdvance?.()
        await sleep(1450)
        stockPhase.set("text")
        props.onStepAdvance?.()
        await sleep(750)
        stockPhase.set("card")
        props.onStepAdvance?.()
        await sleep(1350)
        stockPhase.set("welcome_thinking")
        props.onStepAdvance?.()
        await sleep(1150)
        stockPhase.set("welcome_text")
        tutorialStage.set("welcome")
        props.onCelebrate?.()
        props.onStepAdvance?.()
        await sleep(800)
        stockPhase.set("done")
        props.onStepAdvance?.()
      })()
      return
    }
    if (stage === "welcome") {
      void handleFinish(text)
    }
  })

  const connectedSummary = () =>
    apps().length > 0
      ? `连接 ${apps().map((id) => APPS[id].name).join("、")}`
      : "先跳过应用连接"

  return (
    <>
      {/* 与主应用一致的创建助理弹窗（NewBotDialog），点创建助理卡片打开 */}
      <Modal
        open={() => createOpen()}
        onClose={() => createOpen.set(false)}
        width={480}
        padding={0}
      >
        <NewBotDialog
          onClose={() => createOpen.set(false)}
          onCreate={(b) => {
            createOpen.set(false)
            createdBot.set({
              name: b.name,
              desc: b.desc || "本地个人智能体",
              look: b.look,
            })
            goStep(1)
          }}
        />
      </Modal>

      <FlameBurn active={burning} progress={burnProgress} minUvY={burnMinUvY} style={{ width: "100%" }}>
      <View
        onLayout={({ bounds }) => contentH.set(bounds.size.height)}
        style={{ width: "100%", gap: 10, paddingBottom: 16 }}
      >
      {/* ==================== 步骤 0：Pally 打招呼 + 创建助理卡片 ==================== */}
      <If when={stepIsThinking(0)}>
        <TypingBubble label={() => stepThinkingLabel()} />
      </If>
      <If when={stepHasText(0)}>
        <BotBubble
          text={() => "你好！我是 Pally。先来创建你的第一位专属助理吧，选个喜欢的形象、定好职责就能马上开始协作。"}
          actionsEnabled={bubbleActionsEnabled}
          onActionUsed={handleBubbleActionTried}
        />
      </If>

      <If when={stepHasCard(0)}>
        <CardReveal>
          <ResponsiveWidgetCard
            cornerRadius={28}
            paddingLeft={8}
            paddingTop={4}
            showFan={() => false}
            render={(size) => (
              <CreateAssistantCard
                size={size}
                portraits={portraits}
                onAction={() => createOpen.set(true)}
              />
            )}
          />
        </CardReveal>
      </If>

      <If when={step() > 0}>
        <UserBubble
          text={() => `已创建助理 ${bot().name}`}
          actionsEnabled={bubbleActionsEnabled}
          onActionUsed={handleBubbleActionTried}
        />
      </If>

      {/* ==================== 步骤 1：连接你的应用 ==================== */}
      <If when={step() >= 1}>
        <If when={stepIsThinking(1)}>
          <TypingBubble label={() => stepThinkingLabel()} />
        </If>
        <If when={stepHasText(1)}>
          <BotBubble
            text={() =>
              `你好，我是 ${bot().name}！把常用应用连上后，我就能帮你读邮件、看日程、管待办。不连也能先继续。`
            }
            actionsEnabled={bubbleActionsEnabled}
            onActionUsed={handleBubbleActionTried}
          />
        </If>

        <If when={stepHasCard(1)}>
          <StepCard maxWidth={580}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>
                连接你的应用
              </Text>
              <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
                {`已选 ${apps().length} · 当前显示 ${filteredApps().length} / ${allApps().length} 款`}
              </Text>
            </View>

            <View style={{ gap: 8 }}>
              <KitInput
                value={() => appQuery()}
                onChange={(v: string) => appQuery.set(v)}
                placeholder="搜索应用、MCP 或技能…"
              />
              <Scroll horizontal scrollbar={false} contentStyle={{ flexDirection: "row", gap: 6 }}>
                {appCategoryChips.map((c) => {
                  const active = () => appCategory() === c.id
                  return (
                    <View
                      role="button"
                      accessibilityLabel={c.label}
                      onPress={() => appCategory.set(c.id)}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 999,
                        backgroundColor: active() ? T.foreground : T.defaultBg,
                      }}
                      hoverStyle={{
                        backgroundColor: active() ? T.foreground : T.defaultHover,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 11.5,
                          lineHeight: 15,
                          fontWeight: "500",
                          color: active() ? T.surface : T.foreground,
                        }}
                      >
                        {c.label}
                      </Text>
                    </View>
                  )
                })}
              </Scroll>
            </View>

            <If when={filteredApps().length === 0}>
                <View
                  style={{
                    alignItems: "center",
                    gap: 4,
                    paddingVertical: 28,
                    paddingHorizontal: 12,
                    borderRadius: 14,
                    backgroundColor: "#FAFAF8",
                  }}
                >
                  <Icons name="search" size={18} color="rgba(0,0,0,0.3)" />
                  <Text style={{ fontSize: 13, fontWeight: "600", color: "rgba(0,0,0,0.65)" }}>
                    没有找到匹配的应用
                  </Text>
                  <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
                    试试换个关键词或切换分类
                  </Text>
                </View>
            </If>
            <If when={filteredApps().length > 0}>
            <List
              each={filteredApps()}
              keyExtractor={(id) => id}
              estimatedItemSize={52}
              scrollbar={false}
              style={{ height: Math.min(300, Math.max(180, Math.round(windowSize().height * 0.38))) }}
              contentStyle={{ gap: 8, paddingVertical: 2 }}
            >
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
                        <Text style={{ numberOfLines: 1, fontSize: 14, fontWeight: "600", color: "#050505" }}>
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
            </List>
            </If>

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
          <UserBubble
            text={connectedSummary}
            actionsEnabled={bubbleActionsEnabled}
            onActionUsed={handleBubbleActionTried}
          />
        </If>
      </If>

      {/* ==================== 步骤 2：登录账户 ==================== */}
      <If when={step() >= 2}>
        <If when={stepIsThinking(2)}>
          <TypingBubble label={() => stepThinkingLabel()} />
        </If>
        <If when={stepHasText(2)}>
          <BotBubble
            text={() => "要顺便登录 Pally 账号吗？登录后可以跨设备同步，也能解锁付费套餐。"}
            actionsEnabled={bubbleActionsEnabled}
            onActionUsed={handleBubbleActionTried}
          />
        </If>

        <If when={stepHasCard(2)}>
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
          <UserBubble
            text={() => (signIn() ? `已登录 ${accountEmail()}` : "先跳过登录")}
            actionsEnabled={bubbleActionsEnabled}
            onActionUsed={handleBubbleActionTried}
          />
        </If>
      </If>

      {/* ==================== 步骤 3：选择订阅套餐 ==================== */}
      <If when={step() >= 3}>
        <If when={stepIsThinking(3)}>
          <TypingBubble label={() => stepThinkingLabel()} />
        </If>
        <If when={stepHasText(3)}>
          <BotBubble
            text={() => "挑一个适合你的订阅方案吧，随时可以调整或取消。"}
            actionsEnabled={bubbleActionsEnabled}
            onActionUsed={handleBubbleActionTried}
          />
        </If>

        <If when={stepHasCard(3)}>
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

            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
              <If when={!!billingResult() && !billingResult()!.ok}>
                <Text style={{ flex: 1, fontSize: 12, color: "#B42318" }}>
                  {billingResult()?.error ?? "订阅通道不可用"}
                </Text>
              </If>
              <StyledButton
                label={() => (selectedTierId() === "free" ? "继续使用 Free" : `前往购买 ${currentTier().title}`)}
                variant={0}
                size="md"
                onPress={confirmPlan}
              />
            </View>
          </StepCard>
        </If>

        <If when={step() > 3}>
          <UserBubble
            text={() => `继续使用 ${currentTier().title} 套餐`}
            actionsEnabled={bubbleActionsEnabled}
            onActionUsed={handleBubbleActionTried}
          />
        </If>
      </If>

      {/* ==================== 步骤 4：导入本机模型 ==================== */}
      <If when={step() >= 4}>
        <If when={stepIsThinking(4)}>
          <TypingBubble label={() => stepThinkingLabel()} />
        </If>
        <If when={stepHasText(4)}>
          <BotBubble
            text={() =>
              "如果电脑上已经配置了 pi、OpenCode 或 Codex，可以直接一键导入模型和密钥（只存本机钥匙串）；不导入就用内置默认模型。"
            }
            actionsEnabled={bubbleActionsEnabled}
            onActionUsed={handleBubbleActionTried}
          />
        </If>

        <If when={stepHasCard(4)}>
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
            actionsEnabled={bubbleActionsEnabled}
            onActionUsed={handleBubbleActionTried}
          />
        </If>
      </If>

      {/* ==================== 步骤 5：渐进式互动教程（文字查天气 → 气泡操作 → 卡片缩放 → 语音查股票 → 欢迎全屏礼花 + 火焰焚烧消散） ==================== */}
      <If when={step() >= 5}>
        <If when={stepIsThinking(5)}>
          <TypingBubble label={() => stepThinkingLabel()} />
        </If>
        <If when={stepHasText(5)}>
          <BotBubble
            text={() =>
              "模型已就绪！先来试一下发消息——输入框里已经帮你预置好了问题，按 Tab 补全后直接发送试试看："
            }
            actionsEnabled={bubbleActionsEnabled}
            onActionUsed={handleBubbleActionTried}
          />
        </If>

        {/* 阶段 1：用户发送天气查询 → 思考加载 → 回复文字 → 天气卡片 */}
        <If when={weatherUserText() !== null}>
          <UserBubble
            text={() => weatherUserText() ?? ""}
            actionsEnabled={bubbleActionsEnabled}
            onActionUsed={handleBubbleActionTried}
          />
          <If when={weatherPhase() === "thinking"}>
            <TypingBubble label={() => weatherThinkingLabel()} />
          </If>
          <If
            when={
              weatherPhase() === "text" ||
              weatherPhase() === "card" ||
              weatherPhase() === "followup_thinking" ||
              weatherPhase() === "done"
            }
          >
            <BotBubble
              text={() =>
                "上海今天晴朗，当前 22°C，体感很舒适，下面是最新的天气卡片："
              }
              actionsEnabled={bubbleActionsEnabled}
              onActionUsed={handleBubbleActionTried}
            />
          </If>
          <If
            when={
              weatherPhase() === "card" ||
              weatherPhase() === "followup_thinking" ||
              weatherPhase() === "done"
            }
          >
            <CardReveal>
              <ResponsiveWidgetCard
                paddingLeft={8}
                paddingTop={2}
                paddingBottom={4}
                showFan={cardResizeEnabled}
                onToggleSize={() => handleCardResizeTried()}
                render={(size) => (
                  <WeatherCard
                    place={ONBOARDING_WEATHER.place}
                    days={ONBOARDING_WEATHER.days}
                    current={ONBOARDING_WEATHER.current}
                    size={size}
                    testID="onboarding-weather-card"
                  />
                )}
              />
            </CardReveal>
          </If>
          <If when={weatherPhase() === "followup_thinking"}>
            <TypingBubble label={() => "思考中…"} />
          </If>
        </If>

        {/* 阶段 2：解锁并引导体验气泡悬停操作（贴贴纸 / 复制 / 引用） */}
        <If when={bubbleTeachPhase() !== "idle"}>
          <BotBubble
            text={() =>
              "把鼠标移到上面的回复气泡上试试——悬停后右上角会展开快捷操作，可以贴贴纸表情、复制内容或引用回复。点一个试试看："
            }
            actionsEnabled={bubbleActionsEnabled}
            onActionUsed={handleBubbleActionTried}
          />
          <If when={bubbleTeachPhase() === "prompt"}>
            <View style={{ paddingLeft: 8, alignItems: "flex-start" }}>
              <StyledButton
                label="跳过气泡体验"
                variant={4}
                size="sm"
                onPress={handleBubbleActionTried}
              />
            </View>
          </If>
          <If when={bubbleTeachPhase() === "thinking_next"}>
            <TypingBubble label={() => "思考中…"} />
          </If>
        </If>

        {/* 阶段 3：解锁并引导体验卡片右上角缩放 */}
        <If when={cardTeachPhase() !== "idle"}>
          <BotBubble
            text={() =>
              "很好！再试试卡片交互——把鼠标移到上面天气卡片的右上角，点一下可以切换大 / 小两种尺寸："
            }
            actionsEnabled={bubbleActionsEnabled}
            onActionUsed={handleBubbleActionTried}
          />
          <If when={cardTeachPhase() === "prompt"}>
            <View style={{ paddingLeft: 8, alignItems: "flex-start" }}>
              <StyledButton
                label="跳过卡片缩放体验"
                variant={4}
                size="sm"
                onPress={handleCardResizeTried}
              />
            </View>
          </If>
          <If when={cardTeachPhase() === "thinking_next"}>
            <TypingBubble label={() => "思考中…"} />
          </If>
        </If>

        {/* 阶段 4：解锁语音输入，演示语音查股票 */}
        <If when={cardTeachPhase() === "done"}>
          <BotBubble
            text={() =>
              "气泡和卡片操作都掌握了！再来试一下语音输入吧——点一下右下角高亮的语音按钮，会自动为你演示语音查苹果股票行情。"
            }
            actionsEnabled={bubbleActionsEnabled}
            onActionUsed={handleBubbleActionTried}
          />
        </If>

        <If when={stockUserText() !== null}>
          <UserBubble
            text={() => stockUserText() ?? ""}
            actionsEnabled={bubbleActionsEnabled}
            onActionUsed={handleBubbleActionTried}
          />
          <If when={stockPhase() === "thinking"}>
            <TypingBubble label={() => stockThinkingLabel()} />
          </If>
          <If
            when={
              stockPhase() === "text" ||
              stockPhase() === "card" ||
              stockPhase() === "welcome_thinking" ||
              stockPhase() === "welcome_text" ||
              stockPhase() === "done"
            }
          >
            <BotBubble
              text={() =>
                "苹果（AAPL）当前报 $228.60，今日上涨 2.15%，下面是实时行情卡片："
              }
              actionsEnabled={bubbleActionsEnabled}
              onActionUsed={handleBubbleActionTried}
            />
          </If>
          <If
            when={
              stockPhase() === "card" ||
              stockPhase() === "welcome_thinking" ||
              stockPhase() === "welcome_text" ||
              stockPhase() === "done"
            }
          >
            <CardReveal>
              <ResponsiveWidgetCard
                paddingLeft={8}
                paddingTop={2}
                paddingBottom={4}
                showFan={cardResizeEnabled}
                render={(size) => (
                  <StockCard
                    name={ONBOARDING_STOCK.name}
                    pair={ONBOARDING_STOCK.pair}
                    price={ONBOARDING_STOCK.price}
                    periods={ONBOARDING_STOCK.periods}
                    size={size}
                    testID="onboarding-stock-card"
                  />
                )}
              />
            </CardReveal>
          </If>
          <If when={stockPhase() === "welcome_thinking"}>
            <TypingBubble label={() => "思考中…"} />
          </If>
        </If>

        {/* 阶段 5：完成全部互动后正式欢迎 + 全屏礼花，点「开始使用」后整页火焰焚烧消散 */}
        <If when={tutorialStage() === "welcome" || tutorialStage() === "dissolving"}>
          <BotBubble
            text={() =>
              `新手教程全部完成！欢迎来到 Pally，现在你可以正式开始使用了。小提示：${
                (props.enterToSend?.() ?? true)
                  ? "Enter 发送 · Shift+Enter 换行"
                  : "⌘+Enter 发送 · Enter 换行"
              }，之后也可以在设置里随时切换。`
            }
            actionsEnabled={bubbleActionsEnabled}
            onActionUsed={handleBubbleActionTried}
          />
          <If when={stockPhase() === "done" || tutorialStage() === "dissolving"}>
            <CardReveal>
              <View style={{ paddingLeft: 8, paddingTop: 6, alignItems: "flex-start" }}>
                <StyledButton
                  label={() => (finalizing() ? "正在进入…" : "开始使用")}
                  variant={0}
                  size="lg"
                  onPress={() => void handleFinish()}
                />
              </View>
            </CardReveal>
          </If>
        </If>
      </If>
      </View>
      </FlameBurn>
    </>
  )
}
