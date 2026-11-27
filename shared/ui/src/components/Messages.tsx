// Messages —— 会话消息的渲染分发。
//
// 类型（全部有真实来源）：user · system · bot（CLI 任务回填）·
// approval（任务停在审批闸门时的会话卡）· weather（任务结果里的
// ```weather 指令 → 宿主取回的真实天气）。
// mock 时代的九种剧情卡（computer / progress / approval / permission /
// report / hotels / ride / pr / deploy）没有任何创建方，2026-11-05 整体删除；
// 其中的 approval 于 2026-11-10 按真实审批快照重建（C-95）。
//
// 差异：React 的 `useState` → NSH 的 `signal`。

import { Clipboard, Text, View, announce, computed, createAnimatedValue, createMotion, effect, reduceMotion, signal, windowSize, type AnimatedValue, type JSX, type ViewRef, type ViewStyle } from "nsh"
import { Button, ContextMenu, MenuItem, MenuSeparator } from "nsh/base"
import { mergedCardFence, type Bot, type Message } from "../data"
import { t } from "../i18n"
import { isDesktop, msgTime, stripQuotePrefix } from "../lib"
import { approvalIntent } from "./trace-rows"
import { answerAsk, approvalDecision, bridgeReady, decideApproval, liveApprovals, liveAsks, liveTasks, openExternal, sendA2UIRendererEvent, type LiveAsk, type LiveApproval } from "../bridge"
import { A2UISurfacesForMessage } from "../a2ui/renderer"
import { KitPopover, T, TShadow } from "../../../components/src/kit/kit"
import { createPopup } from "../../../uisdk/src"
import { MenuBody, type MenuEntry } from "../../../components/src/kit/kit-navigation"
import { Markdown } from "../../../components/src/kit/kit-markdown"
import {
  ChoiceCard,
  type ChoiceRecommendation,
} from "../../../components/src/kit/kit-choice-card"
import { WeatherCard } from "../../../components/src/kit/kit-weather"
import { MapView } from "../../../components/src/kit/kit-map"
import { MermaidDiagram } from "../../../components/src/kit/kit-diagram"
import { StockCard } from "../../../components/src/kit/kit-stock"
import { EventCard } from "../../../components/src/kit/kit-event"
import { CalendarDayCard } from "../../../components/src/kit/kit-calendar-day"
import { BoardingPass } from "../../../components/src/kit/kit-boarding"
import { JapaneseReceipt } from "../../../components/src/kit/kit-receipt"
import { MailCard } from "../../../components/src/kit/kit-mail"
import { HeartRateCard } from "../../../components/src/kit/kit-heart"
import { FocusTimeCard } from "../../../components/src/kit/kit-focus"
import { ParcelCard } from "../../../components/src/kit/kit-parcel"
import { CartCard } from "../../../components/src/kit/kit-cart"
import { TodoCard } from "../../../components/src/kit/kit-todo"
import { CountdownCard } from "../../../components/src/kit/kit-countdown"
import { TranslateCard } from "../../../components/src/kit/kit-translate"
import { RecipeCard } from "../../../components/src/kit/kit-recipe"
import { MusicCard } from "../../../components/src/kit/kit-music"
import { FxCard } from "../../../components/src/kit/kit-fx"
import { WordCard } from "../../../components/src/kit/kit-word"
import { CompareCard } from "../../../components/src/kit/kit-compare"
import { TripCard } from "../../../components/src/kit/kit-trip"
import { PaletteCard } from "../../../components/src/kit/kit-palette"
import { TimelineCard } from "../../../components/src/kit/kit-timeline"
import { HabitCard } from "../../../components/src/kit/kit-habit"
import { SnippetCard } from "../../../components/src/kit/kit-snippet"
import { SplitCard } from "../../../components/src/kit/kit-split"
import { ChartCard } from "../../../components/src/kit/kit-chart"
import { ExpenseCard } from "../../../components/src/kit/kit-expense"
import { GoalCard } from "../../../components/src/kit/kit-goal"
import { ConvertCard } from "../../../components/src/kit/kit-convert"
import { LinksCard } from "../../../components/src/kit/kit-links"
import { LoanCard } from "../../../components/src/kit/kit-loan"
import { BmiCard } from "../../../components/src/kit/kit-bmi"
import { ShortcutCard } from "../../../components/src/kit/kit-shortcut"
import { GitDiffCard } from "../../../components/src/kit/kit-gitdiff"
import { DecisionCard } from "../../../components/src/kit/kit-decision"
import { WorldClockCard } from "../../../components/src/kit/kit-worldclock"
import { PasswordCard } from "../../../components/src/kit/kit-password"
import { CronCard } from "../../../components/src/kit/kit-cron"
import { QuoteCard } from "../../../components/src/kit/kit-quote"
import { MonthCard } from "../../../components/src/kit/kit-month"
import { BudgetCard } from "../../../components/src/kit/kit-budget"
import { PickCard } from "../../../components/src/kit/kit-pick"
import { QuizCard } from "../../../components/src/kit/kit-quiz"
import { WorkoutCard } from "../../../components/src/kit/kit-workout"
import { ScorecardCard } from "../../../components/src/kit/kit-scorecard"
import { QrCard } from "../../../components/src/kit/kit-qrcode"
import { SavingsCard } from "../../../components/src/kit/kit-savings"
import { RegexCard } from "../../../components/src/kit/kit-regex"
import { TextStatsCard } from "../../../components/src/kit/kit-textstats"
import { SleepCard } from "../../../components/src/kit/kit-sleep"
import { SunCard } from "../../../components/src/kit/kit-sun"
import { TdeeCard } from "../../../components/src/kit/kit-tdee"
import { ElementCard } from "../../../components/src/kit/kit-element"
import { EpochCard } from "../../../components/src/kit/kit-epoch"
import { AqiCard } from "../../../components/src/kit/kit-aqi"
import { Base64Card } from "../../../components/src/kit/kit-base64"
import { UnitPriceCard } from "../../../components/src/kit/kit-unitprice"
import { BurnCard } from "../../../components/src/kit/kit-burn"
import { PaceCard } from "../../../components/src/kit/kit-pace"
import { DateDiffCard } from "../../../components/src/kit/kit-datediff"
import { FuelCard } from "../../../components/src/kit/kit-fuel"
import { PercentCard } from "../../../components/src/kit/kit-percent"
import { RadixCard } from "../../../components/src/kit/kit-radix"
import { CaffeineCard } from "../../../components/src/kit/kit-caffeine"
import { AgeCard } from "../../../components/src/kit/kit-age"
import { SalaryCard } from "../../../components/src/kit/kit-salary"
import { WaterCard } from "../../../components/src/kit/kit-water"
import { DownloadCard } from "../../../components/src/kit/kit-download"
import { GradeCard } from "../../../components/src/kit/kit-grade"
import { RatioCard } from "../../../components/src/kit/kit-ratio"
import { CalcCard } from "../../../components/src/kit/kit-calc"
import { DiscountCard } from "../../../components/src/kit/kit-discount"
import { PlaybackCard } from "../../../components/src/kit/kit-playback"
import { EtaCard } from "../../../components/src/kit/kit-eta"
import { DistanceCard } from "../../../components/src/kit/kit-distance"
import { NumCnCard } from "../../../components/src/kit/kit-numcn"
import { InstallmentCard } from "../../../components/src/kit/kit-installment"
import { PregnancyCard } from "../../../components/src/kit/kit-pregnancy"
import { IdCardCard } from "../../../components/src/kit/kit-idcard"
import { WeekNumCard } from "../../../components/src/kit/kit-weeknum"
import { TipCard } from "../../../components/src/kit/kit-tip"
import { VatCard } from "../../../components/src/kit/kit-vat"
import { TargetCard } from "../../../components/src/kit/kit-target"
import { StepsCard } from "../../../components/src/kit/kit-steps"
import { InflateCard } from "../../../components/src/kit/kit-inflate"
import { HourlyCard } from "../../../components/src/kit/kit-hourly"
import { OvertimeCard } from "../../../components/src/kit/kit-overtime"
import { PaintCard } from "../../../components/src/kit/kit-paint"
import { DeficitCard } from "../../../components/src/kit/kit-deficit"
import { PowerCard } from "../../../components/src/kit/kit-power"
import { ParkingCard } from "../../../components/src/kit/kit-parking"
import { TileCard } from "../../../components/src/kit/kit-tile"
import { BodyFatCard } from "../../../components/src/kit/kit-bodyfat"
import { SubscriptionCard } from "../../../components/src/kit/kit-subscription"
import { ContrastCard } from "../../../components/src/kit/kit-contrast"
import { OneRepMaxCard } from "../../../components/src/kit/kit-onerepmax"
import { MacrosCard } from "../../../components/src/kit/kit-macros"
import { SubnetCard } from "../../../components/src/kit/kit-subnet"
import { RoiCard } from "../../../components/src/kit/kit-roi"
import { DocCard } from "../../../components/src/kit/kit-doc"
import { cardToText, weatherToText } from "../card-text"
import { Icons, type IconsName } from "../../../components/src/Icons"
import { EASE_ARRIVAL, FOCUS_RING, MOTION_FEEDBACK, TCssEase, TDuration, TEase, bubbleEnterMotion, enterMotion, loopValue, overlayExitSpec } from "../../../components/src/kit/motion"
import { MessageSticker, StickerAddButton, type StickerPick } from "./MessageSticker"
import ApprovalDialog from "./ApprovalDialog"
import { messageRowLayout } from "../message-layout"
import { ResponsiveWidgetCard } from "./ResponsiveCard"
import type { WidgetSize } from "../../../components/src/kit/kit-widget"
import { ActionFan, ActionFanButton, type ActionFanAct, type ActionFanScrollSource, type ActionFanViewport } from "../../../components/src/kit/kit-action-node"
import { DUST_DELETE_DURATION_MS, DustDissolve } from "../../../components/src/kit/kit-dust-delete"
import { BubbleTail, FloatingBubbleRow, voiceBubbleBg } from "../../../components/src/kit/kit-voice"
import { INK_BODY, INK_MUTED, fontScale } from "../theme"

export interface Actions {
  /** 编辑用户消息：把正文回填进输入框（会话页持有 Composer 状态）。 */
  edit: (msgId: string, text: string) => void
  /** 失败任务重试：按原 prompt 给该助理重发一次任务。 */
  retry?: (botId: string, text: string) => void
  /** 贴纸：给消息贴一张（emoji=null 即撕下）；by 缺省 me，助理贴的传 bot。 */
  stick: (msgId: string, emoji: string | null, by?: "me" | "bot") => void
  /** 卡片追问回填：把预设文案放进输入框（不自动发送）；任务详情页没有 Composer，缺省不渲染追问 chips。 */
  compose?: (text: string) => void
  /** 引用消息：输入框挂上引用头，随下一条消息发给助理（缺省不给入口）。 */
  quote?: (msgId: string) => void
  /** 重新生成：按这条回复之前最近一条用户原话重跑该回合（缺省不给入口）。 */
  regenerate?: (msgId: string) => void
  /** 删除单条消息（缺省不给入口）。 */
  remove?: (msgId: string) => void
  /** 进入多选模式并预选该条消息（缺省不给入口）。 */
  startSelect?: (msgId: string) => void
}

/** 菜单「复制」的口径与悬停复制一致：文字用正文，卡片 / ready 天气用确定性转写。 */
function messageCopyText(m: Message): string | null {
  if (m.kind === "user" || m.kind === "bot" || m.kind === "system") return m.text
  if (m.kind === "card") return cardToText(m.card)
  if (m.kind === "weather") return m.data ? weatherToText(m.data) : null
  return null
}

/** 消息菜单项：整条消息右键（触屏长按）与助理气泡「更多」扇钮共用同一份动作表。 */
export interface MessageMenuAction {
  id: string
  label: string
  icon: IconsName
  danger?: boolean
  onSelect: () => void
  /** 这一项前画一条分隔线（删除等危险动作与其余动作分开）。 */
  separated?: boolean
}

/** 消息菜单。ContextMenu 的 `open` 受控：右键 / 长按由它自己处理，扇钮按下时
 *  由外层置 true；两种入口渲染同一组 MenuItem，不会长出第二套菜单。 */
export function MessageActionMenu(props: {
  open: () => boolean
  onOpenChange: (open: boolean) => void
  trigger: JSX.Element
  actions: () => MessageMenuAction[]
  /** 抬层由外层行决定；ContextMenu 自己的宿主节点也要跟着抬，否则仍被相邻行盖住。 */
  style?: ViewStyle
}): JSX.Element {
  // 没有可用动作时（任务详情里的审批 / 提问卡）不挂空菜单，右键不抢系统菜单。
  const actions = props.actions()
  if (actions.length === 0) return props.trigger
  return (
    <ContextMenu
      open={props.open()}
      onOpenChange={(e) => props.onOpenChange(e.open)}
      trigger={props.trigger}
      style={props.style}
      popupStyle={{
        minWidth: 168,
        padding: 4,
        borderRadius: 16,
        backgroundColor: T.surface,
        boxShadow: TShadow.overlay,
      }}
    >
      {actions.flatMap((a) => [
        ...(a.separated
          ? [
              <MenuSeparator
                style={{ height: 1, marginHorizontal: 8, marginVertical: 4, backgroundColor: T.surfaceSeparator }}
              />,
            ]
          : []),
        <MenuItem
          onSelect={a.onSelect}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            minHeight: 34,
            paddingHorizontal: 10,
            borderRadius: 12,
          }}
          hoverStyle={{ backgroundColor: T.defaultBg }}
        >
          <Icons name={a.icon} size={15} color={a.danger ? T.danger : T.muted} />
          <Text style={{ fontSize: 13, color: a.danger ? T.danger : T.foreground }}>{a.label}</Text>
        </MenuItem>,
      ])}
    </ContextMenu>
  )
}

// ---------- 消息行内的操作工具区与气泡下方时间 ----------

/** 扇形复制钮（ActionNode 扇内那颗）：成功 / 失败在同一颗上换图标与提示，
 *  给用户展示完动画反馈后再收起扇面。 */
function FanCopy(props: {
  text: () => string
  close: () => void
  setPinned?: (pinned: boolean) => void
}) {
  const state = signal<"idle" | "done" | "failed">("idle")
  let closeTimer: number | null = null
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
      label={() => (state() === "done" ? t("msg.copied") : state() === "failed" ? t("msg.retryCopy") : t("msg.copy"))}
      icon={() => (state() === "done" ? "check" : "copy")}
      color={() => (state() === "done" ? "#1F8A47" : state() === "failed" ? "#D14343" : undefined)}
      onPress={copy}
    />
  )
}

/** 旧 meta 档小钮（22pt 透明底）：系统行「重试」仍在用它——气泡旁的操作
 *  已整体换成 ActionNode 扇（2026-11-15），这颗只是系统行的遗留入口。 */
function MetaAction(props: {
  label: string
  icon: "copy" | "check" | "pencil" | "rotate-ccw"
  color?: () => string
  onPress: () => void
}) {
  return (
    <Button
      accessibilityLabel={props.label}
      onPress={props.onPress}
      style={{
        width: 22,
        height: 22,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 11,
        backgroundColor: "transparent",
        ...MOTION_FEEDBACK,
      }}
      hoverStyle={{ backgroundColor: "rgba(0,0,0,0.06)" }}
      activeStyle={{ backgroundColor: "rgba(0,0,0,0.1)" }}
      focusStyle={{ boxShadow: FOCUS_RING }}
    >
      <Icons name={props.icon} size={13} color={props.color?.() ?? "rgba(0,0,0,0.45)"} />
    </Button>
  )
}

/** 时间 + 操作的显隐：有鼠标的宿主平时隐藏、悬停整条消息时淡入；触屏没有悬停，常显。
 *  只动透明度不卸载，悬停时消息列表不跳动。 */
function createMetaReveal() {
  const hoverable = isDesktop()
  const opacity = createAnimatedValue(hoverable ? 0 : 1)
  const fade = (to: number) => () => {
    if (hoverable) void opacity.timing(to, { duration: 160, easing: "ease" })
  }
  return { opacity, onMouseEnter: fade(1), onMouseLeave: fade(0) }
}

/** 时间留在气泡列下方，避免占用窄屏侧栏的操作空间。 */
function MsgTime(props: {
  at: () => number | undefined
  opacity: AnimatedValue
  align: "start" | "end"
  inline?: boolean
}) {
  const time = () => msgTime(props.at())
  return (
    <If when={!!time()}>
      <View
        style={{
          alignSelf: props.inline ? "center" : props.align === "end" ? "flex-end" : "flex-start",
          flexShrink: 0,
          opacity: props.opacity,
        }}
      >
        <Text
          style={{
            paddingHorizontal: 4,
            fontSize: 11,
            color: "rgba(0,0,0,0.32)",
            fontVariant: ["tabular-nums"],
          }}
        >
          {time()}
        </Text>
      </View>
    </If>
  )
}

/** 聚光灯聚焦：其余消息柔和压暗退隐，只照亮目标气泡 / 卡片本身（不涂整行底色）。 */
const SPOTLIGHT_DIM_OPACITY = 0.28
const SPOTLIGHT_USER_SHADOW =
  "0 0 0 3px rgba(4,133,247,0.22), 0 10px 28px -4px rgba(4,133,247,0.34), 0 0 38px 4px rgba(4,133,247,0.16)"
const SPOTLIGHT_CARD_SHADOW =
  "0 0 0 2px rgba(4,133,247,0.20), 0 12px 30px -6px rgba(0,0,0,0.14), 0 0 34px 4px rgba(4,133,247,0.16)"

/** 聚光灯落点时的轻盈微浮脉冲（尊重系统「减少动态效果」）。 */
function createSpotlightPulse(active?: () => boolean): AnimatedValue {
  const scale = createAnimatedValue(1)
  let wasActive = false
  effect(() => {
    const on = !!active?.()
    if (on && !wasActive && !reduceMotion()) {
      void scale.keyframes([1, 1.024, 1], { duration: 480, easing: EASE_ARRIVAL })
    }
    wasActive = on
  })
  return scale
}

/** 卡片行的外壳：卡片自带边框与影，靠底部这 8pt 与下一行拉开距离——消息流的行距
 *  为文本气泡收紧到 6（Chat.tsx），卡片不吃那套，否则两张卡会贴在一起。 */
function BotCardRow(props: { children: JSX.Element; spotlight?: () => boolean }) {
  const spotlightScale = createSpotlightPulse(props.spotlight)
  return (
    <View style={{ width: "100%", maxWidth: 620, minWidth: 0, paddingBottom: 8 }}>
      <View
        style={{
          width: "100%",
          minWidth: 0,
          borderRadius: 20,
          transform: [{ scale: spotlightScale }],
          boxShadow: props.spotlight?.() ? SPOTLIGHT_CARD_SHADOW : undefined,
          transitionProperty: "shadow",
          transitionDuration: TDuration.medium,
          transitionTimingFunction: TCssEase.smoothOut,
        }}
      >
        {props.children}
      </View>
    </View>
  )
}

/** 依次弹跳的三点：纯原生动画值驱动，不再叠实时 blur/contrast 滤镜。 */
function GooDots() {
  const dots = [0, 1, 2].map((i) => {
    const y = createAnimatedValue(0)
    const scale = createAnimatedValue(1)
    if (!reduceMotion()) {
      const motion = { duration: 760, delay: i * 145, iterations: "infinite" as const, easing: EASE_ARRIVAL }
      void y.keyframes([0, -8, 0], motion)
      void scale.keyframes([1, 1.18, 1], motion)
    }
    return { i, y, scale }
  })
  return (
    <View style={{ width: 42, height: 24, position: "relative" }}>
      {dots.map((dot) => (
        <View
          style={{
            position: "absolute",
            left: 4 + dot.i * 12,
            top: 8,
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: "rgba(0,0,0,0.42)",
            transform: [{ translateY: dot.y }, { scale: dot.scale }],
          }}
        />
      ))}
    </View>
  )
}

/** 助理正在处理：灰底气泡里的三点 + 一句「这一步在干什么」。
 *  `label` 是 CLI 任务的活动步（运行命令 / 获取当前位置 / 排队中 / 思考中…）；
 *  纯对话回合可能为空——那就只显示三点，不冒充有具体动作。
 *  回复一落字，本气泡让位给真实正文（过渡由 WorkingStatus 的 reply 交接动画承担）。 */
export function TypingBubble(props: { label?: () => string; exiting?: () => boolean }) {
  const enter = enterMotion(6, 240)
  // 真实回复落字时原地淡出（150ms），不再一帧消失（2026-11-22 人工指示）。
  let wasExiting = false
  effect(() => {
    if (props.exiting?.()) {
      wasExiting = true
      void enter.play(overlayExitSpec())
    } else if (wasExiting) {
      wasExiting = false
      void enter.play({
        keyframes: { opacity: [0, 1], translateY: [6, 0] },
        duration: 200,
        easing: TEase.smoothOut,
      })
    }
  })
  const label = () => (props.label?.() ?? "").trim()
  return (
    <FloatingBubbleRow floating style={{ alignSelf: "flex-start", paddingLeft: 8 }}>
      <View style={[{ position: "relative" }, enter.style]}>
        <BubbleTail side="left" color={voiceBubbleBg} />
        <View
          accessible
          role="text"
          accessibilityLabel={label() ? label() : t("msg.botReplying")}
          style={{
            alignSelf: "flex-start",
            borderRadius: 18,
            backgroundColor: voiceBubbleBg(),
            paddingHorizontal: 14,
            paddingVertical: 9,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          <GooDots />
          <If when={!!label()}>
            <Text style={{ fontSize: 13, lineHeight: 18, color: T.muted }}>
              {label()}
            </Text>
          </If>
        </View>
      </View>
    </FloatingBubbleRow>
  )
}

/** 实时状态；收到真实回复后先合成一滴，再展开成同一条消息气泡。 */
export function WorkingStatus(props: {
  label: () => string
  reply: () => Extract<Message, { kind: "bot" }> | null
  bot: Bot | (() => Bot)
  actions: Actions
  viewport?: () => ActionFanViewport | null
  scrollSource?: ActionFanScrollSource
}) {
  const enter = enterMotion(6, 240)
  const dropScale = createAnimatedValue(0.45)
  const dropOpacity = createAnimatedValue(1)
  const bubbleScale = createAnimatedValue(0.08)
  const bubbleOpacity = createAnimatedValue(0)
  let animatedReplyId = ""
  let announcedLabel = ""
  effect(() => {
    const label = props.label()
    if (!label) {
      announcedLabel = ""
      return
    }
    if (label === announcedLabel) return
    announcedLabel = label
    announce(label)
  })
  effect(() => {
    const reply = props.reply()
    if (!reply || reply.id === animatedReplyId) return
    animatedReplyId = reply.id
    if (reduceMotion()) return
    // 交接动画整体收到 ~200ms（与 Chat 里 replyHandoff 的 200ms 对齐）：
    // 此前 520ms 的合成滴 + 展开，落字后要等半拍才换成真实气泡。
    void dropScale.keyframes([0.45, 1.2, 0], { duration: 160, easing: EASE_ARRIVAL })
    void dropOpacity.keyframes([1, 0], { duration: 120, delay: 20, easing: EASE_ARRIVAL })
    void bubbleScale.keyframes([0.08, 1.04, 1], { duration: 240, delay: 40, easing: EASE_ARRIVAL })
    void bubbleOpacity.keyframes([0, 1], { duration: 150, delay: 60, easing: EASE_ARRIVAL })
  })
  const isThinking = () => props.label() === t("chat.thinking")
  return (
    <If when={!!props.label() || !!props.reply()}>
      <View style={{ width: "100%" }}>
        <If when={!!props.label() && !props.reply()}>
          <View
            accessible
            role="text"
            accessibilityLabel={props.label()}
            style={[
              isThinking()
                ? {
                    alignSelf: "flex-start",
                    borderRadius: 20,
                    backgroundColor: "#F4F4F1",
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                  }
                : {
                    width: "100%",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    paddingHorizontal: 4,
                    paddingVertical: 6,
                  },
              enter.style,
            ]}
          >
            <GooDots />
            <If when={!isThinking()}>
              <Text style={{ fontSize: 13, lineHeight: 18, color: "rgba(0,0,0,0.45)" }}>
                {props.label()}
              </Text>
            </If>
          </View>
        </If>
        <If when={!!props.reply()}>
          <View style={{ width: "100%", position: "relative" }}>
            <View
              style={{
                position: "absolute",
                left: 20,
                top: 12,
                width: 10,
                height: 10,
                borderRadius: 999,
                backgroundColor: "rgba(0,0,0,0.42)",
                opacity: dropOpacity,
                transform: [{ scale: dropScale }],
              }}
            />
            <View style={{ width: "100%", opacity: bubbleOpacity, transform: [{ scale: bubbleScale }] }}>
              <MessageView
                m={() => props.reply()!}
                bot={props.bot}
                a={props.actions}
                viewport={props.viewport}
                scrollSource={props.scrollSource}
              />
            </View>
          </View>
        </If>
      </View>
    </If>
  )
}

/** 审批 / 提问卡落定：结态卡轻微淡入 + 缩放，替代整卡硬切。 */
function SettleIn(props: { children: JSX.Element }) {
  const enter = createMotion({
    enter: {
      keyframes: { opacity: [0.55, 1], scale: [0.985, 1] },
      duration: 180,
      easing: TEase.smoothOut,
    },
  })
  return <View style={enter.style}>{props.children}</View>
}

/** 审批卡 —— 任务停在审批闸门时由 App 推入。卡片用推荐卡的语言只展示 CLI
 *  给出的事实，并提供「拒绝」与「批准」双动作：
 *  - 「拒绝」直接转发给 CLI（无需二次认证）；
 *  - 「批准」在无需二次认证时直接提交，R3 需要二次认证时打开应用内 Kit
 *    审批弹窗（`ApprovalDialog`）采集凭据。风险等级与放行仍由 CLI 独断。 */
function ApprovalMessage(props: { m: () => Extract<Message, { kind: "approval" }> }) {
  const approval = computed(() =>
    liveApprovals().find((a) => a.id === props.m().approvalId),
  )
  const task = computed(() => liveTasks().find((t) => t.id === props.m().taskId))
  /** R3 需要二次认证时钉住的那一条（弹窗关闭即置空）。 */
  const target = signal<LiveApproval | null>(null)
  const busy = signal<"approve" | "reject" | null>(null)
  const localError = signal<string | null>(null)
  let seenId = props.m().id
  effect(() => {
    const id = props.m().id
    if (id === seenId) return
    seenId = id
    target.set(null)
    busy.set(null)
    localError.set(null)
  })
  // 宿主回执：失败解除 busy 并显示真实原因；成功等待快照结算翻成结态卡。
  effect(() => {
    const r = approvalDecision()
    if (!r || r.id !== props.m().approvalId) return
    if (!r.ok) busy.set(null)
  })
  // 审批从快照消失（已决定 / 过期）时复位在途状态。
  effect(() => {
    if (!approval()) {
      busy.set(null)
      localError.set(null)
    }
  })

  const remoteError = () => {
    const r = approvalDecision()
    return r && r.id === props.m().approvalId && !r.ok ? (r.error ?? t("approval.failed")) : null
  }
  const error = () => localError() ?? remoteError()

  const decide = (approved: boolean) => {
    const a = approval()
    if (!a || busy() !== null) return
    localError.set(null)
    if (approved && a.requires_second_factor) {
      target.set(a)
      return
    }
    if (!bridgeReady()) {
      localError.set(t("approval.bridgeOffline"))
      return
    }
    busy.set(approved ? "approve" : "reject")
    decideApproval(a.id, approved)
  }

  const optionOf = (a: LiveApproval): ChoiceRecommendation => {
    const detail = approvalIntent(a.action, a.resource)
    return {
      key: a.id,
      body: (
        <Text style={{ fontSize: 13, lineHeight: 21, color: T.foreground, opacity: 0.78 }}>
          {detail}
        </Text>
      ),
      short: detail,
      cta: busy() === "approve" ? t("msg.approving") : a.requires_second_factor ? t("msg.goApprove") : t("approval.approve"),
    }
  }

  const settledOf = () => {
    const s = task()?.state
    if (s === "rejected") return { title: t("msg.statusRejected"), note: t("msg.statusRejectedNote") }
    if (s === "cancelled") return { title: t("msg.statusCancelled"), note: t("msg.statusCancelledNote") }
    if (s === "waiting_approval") return { title: t("msg.statusApproved"), note: t("msg.statusApprovedWait") }
    if (s === "succeeded") return { title: t("msg.statusApproved"), note: t("msg.statusApprovedDone") }
    if (s === "failed") return { title: t("msg.statusApproved"), note: t("msg.statusApprovedFailed") }
    if (s === "timed_out") return { title: t("msg.statusApproved"), note: t("msg.statusApprovedTimeout") }
    if (s === "interrupted") return { title: t("msg.statusApproved"), note: t("msg.statusApprovedInterrupted") }
    if (s === "running" || s === "queued") return { title: t("msg.statusApproved"), note: t("msg.statusApprovedRunning") }
    return { title: t("msg.statusApproved"), note: t("msg.statusApprovedUnknown") }
  }

  return (
    <View style={{ width: "100%" }}>
      <If
        when={!!approval()}
        else={
          <SettleIn>
            <ChoiceCard title={settledOf().title} note={settledOf().note} testID="approval-card" />
          </SettleIn>
        }
      >
        <ChoiceCard
          title={t("msg.needsConfirm")}
          options={[optionOf(approval()!)]}
          onAccept={() => decide(true)}
          ctaDisabled={() => busy() !== null}
          secondaryAction={{
            label: () => (busy() === "reject" ? t("msg.rejecting") : t("approval.reject")),
            variant: 5,
            disabled: () => busy() !== null,
            onPress: () => decide(false),
          }}
          error={error}
          markAccepted={false}
          testID="approval-card"
        />
      </If>
      {/* 二次确认：应用内 Kit AlertDialog（R3 在窗内采集二次认证）。 */}
      <If when={target()}>{(a) => <ApprovalDialog approval={a} onClose={() => target.set(null)} />}</If>
    </View>
  )
}

/** 提问卡 —— ask_user（Pally Kit，ADR-0047）弹到会话里的问题（App 读宿主快照推入）。
 *  给 choices 渲染选项行（多选可勾多项），否则渲染自由文本框；应答经
 *  `askAnswer` 命令写回 CLI。问题从快照消失（已答 / 取消 / 重启丢失）后
 *  卡片翻到「已处理」态，与审批卡的 settled 同型。 */
function AskMessage(props: { m: () => Extract<Message, { kind: "ask" }> }) {
  const ask = computed(() => liveAsks().find((a) => a.request_id === props.m().requestId))
  const answered = signal(false)
  let seenId = props.m().id
  effect(() => {
    const id = props.m().id
    if (id === seenId) return
    seenId = id
    answered.set(false)
  })

  const uiOf = (): LiveAsk["ui"] => ask()?.ui ?? {}
  const questionText = () => String(uiOf().question ?? t("msg.askDefault"))
  const choices = () => uiOf().choices ?? []
  const isInput = () => choices().length === 0

  return (
    <View style={{ width: "100%" }}>
      <If
        when={!!ask() && !answered()}
        else={
          <SettleIn>
            <ChoiceCard
              title={answered() ? t("msg.answered") : t("msg.handled")}
              note={answered() ? t("msg.answeredNote") : t("msg.handledNote")}
              testID="ask-card"
            />
          </SettleIn>
        }
      >
        <ChoiceCard
          questions={[
            {
              q: questionText(),
              type: isInput() ? "text" : uiOf().allow_multiple ? "check" : "radio",
              options: choices(),
              allowCustom: false,
              placeholder: t("msg.answerPlaceholder"),
            },
          ]}
          labels={{ send: isInput() ? t("msg.sendAnswer") : t("msg.confirmChoice") }}
          skippable={false}
          resettable={false}
          onSubmitted={(answers, custom) => {
            const text = custom[0]?.trim()
            if (isInput()) {
              if (text) {
                answerAsk(props.m().requestId, undefined, text)
                answered.set(true)
              }
              return
            }
            const values = (answers[0] ?? [])
              .map((idx) => choices()[idx])
              .filter((v): v is string => typeof v === "string")
            if (values.length > 0) {
              answerAsk(props.m().requestId, values)
              answered.set(true)
            }
          }}
          testID="ask-card"
        />
      </If>
    </View>
  )
}

// 天气卡 —— 任务结果里的 ```weather 围栏（模型搜索后产出的结构化数据）。
// loading / error 如实显示（不拿示例数据顶替）；ready 才渲染套件 WeatherCard。
function WeatherMessage(props: { m: () => Extract<Message, { kind: "weather" }>; size?: WidgetSize }) {
  const m = props.m
  const bubble: ViewStyle = {
    alignSelf: "flex-start",
    maxWidth: "100%",
    flexShrink: 1,
    borderRadius: 18,
    backgroundColor: voiceBubbleBg(),
    paddingHorizontal: 14,
    paddingVertical: 9,
  }
  return (
    <View style={{ alignSelf: "flex-start", maxWidth: "100%", gap: 10 }}>
      <If when={m().state === "loading"}>
        <View style={bubble}>
          <Text style={{ fontSize: 14, lineHeight: 21, color: INK_MUTED }}>
            {t("msg.weatherLoading", { city: m().city })}
          </Text>
        </View>
      </If>
      <If when={m().state === "error"}>
        <View style={bubble}>
          <Text style={{ fontSize: 14, lineHeight: 21, color: INK_BODY }}>
            {t("msg.weatherError", { reason: m().error ?? t("msg.reasonUnknown") })}
          </Text>
        </View>
      </If>
      <If when={m().state === "ready" && (m().data?.days.length ?? 0) === 0}>
        <View style={bubble}>
          <Text style={{ fontSize: 14, lineHeight: 21, color: INK_MUTED }}>
            {t("msg.weatherUnavailable")}
          </Text>
        </View>
      </If>
      <If when={(m().data?.days.length ?? 0) > 0 ? m().data : undefined}>
        {(d) => (
          <WeatherCard
            place={d().place}
            days={d().days}
            compactDays={d().requested_days ?? m().days}
            current={d().current}
            size={props.size}
          />
        )}
      </If>
    </View>
  )
}

/** 富卡片 —— 任务结果里的 ```map / stock / event / calendar / boarding /
 *  receipt / heart / focus / parcel / cart / todo / countdown / translate /
 *  recipe / music / fx / word / compare / trip / palette / timeline / habit /
 *  snippet / split / chart / expense / goal / convert / links /
 *  loan / bmi / shortcut / gitdiff / decision / worldclock / password / cron /
 *  quote / month / budget / pick / quiz / workout / scorecard / qrcode /
 *  savings / regex / textstats / sleep 围栏；
 *  数据已在 `card-directive` 严格校验。 */
const NON_WIDGET_CARD_TYPES = new Set(["map", "mermaid", "receipt", "focus"])

/** 该卡片消息是否支持 small / medium 响应式与手动展开切换。 */
export function isResizableCardMessage(m: Extract<Message, { kind: "card" | "weather" }>): boolean {
  if (m.kind === "weather") return !!(m.state === "ready" && m.data && m.data.days.length > 0)
  return !NON_WIDGET_CARD_TYPES.has(m.card.type)
}

function CardMessage(props: { m: () => Extract<Message, { kind: "card" }>; size?: WidgetSize }) {
  const c = props.m().card
  const shell = { alignSelf: "flex-start", maxWidth: "100%" } as const
  /** Mermaid 宿主渲染失败时的报错（此前只透传给没人接的 onError，
   *  用户只看到一个空框）。 */
  const diagramError = signal<string | null>(null)
  // 注意：`countdown` / `loan` / `split` 这类旧围栏名的 case 不是死代码——新解析
  // 已把它们 remap 成合并卡型，但升级前持久化的 bot 消息仍是旧 type，必须保留
  // 渲染分支，否则旧会话的卡会渲染不出来。
  const renderCard = (cardSize: WidgetSize) => {
  switch (c.type) {
    case "map":
      return (
        <View style={shell}>
          <MapView
            markers={c.data.markers}
            center={c.data.center}
            zoom={c.data.zoom}
            showRoute={c.data.route}
            title={c.data.title}
          />
        </View>
      )
    case "stock":
      return (
        <View style={shell}>
          <StockCard size={cardSize}
            name={c.data.name}
            pair={c.data.pair}
            price={c.data.price}
            periods={c.data.periods}
            initial={c.data.initial}
          />
        </View>
      )
    case "event":
      return (
        <View style={shell}>
          <EventCard size={cardSize}
            day={c.data.day}
            date={c.data.date}
            title={c.data.title}
            time={c.data.time}
            place={c.data.place}
            attendees={c.data.attendees ?? []}
          />
        </View>
      )
    case "calendar":
      return (
        <View style={shell}>
          <CalendarDayCard size={cardSize} days={c.data.days} defaultIndex={c.data.defaultIndex} />
        </View>
      )
    case "boarding":
      return (
        <View style={shell}>
          <BoardingPass size={cardSize} data={c.data} />
        </View>
      )
    case "receipt":
      return (
        <View style={shell}>
          <JapaneseReceipt data={c.data} />
        </View>
      )
    case "heart":
      return (
        <View style={shell}>
          <HeartRateCard size={cardSize} initialMode={c.data.mode} defaultBpm={c.data.bpm} />
        </View>
      )
    case "focus":
      return (
        <View style={shell}>
          <FocusTimeCard min={c.data.min} max={c.data.max} defaultValue={c.data.minutes} />
        </View>
      )
    case "parcel":
      return (
        <View style={shell}>
          <ParcelCard size={cardSize}
            carrier={c.data.carrier}
            tracking={c.data.tracking}
            status={c.data.status}
            events={c.data.events}
            eta={c.data.eta}
            from={c.data.from}
            to={c.data.to}
          />
        </View>
      )
    case "cart":
      return (
        <View style={shell}>
          <CartCard size={cardSize}
            merchant={c.data.merchant}
            currency={c.data.currency}
            items={c.data.items}
            subtotal={c.data.subtotal}
            shipping={c.data.shipping}
            discount={c.data.discount}
            total={c.data.total}
          />
        </View>
      )
    case "todo":
      return (
        <View style={shell}>
          <TodoCard size={cardSize} title={c.data.title} items={c.data.items} footer={c.data.footer} />
        </View>
      )
    case "date": {
      // 合并卡：倒数日 / 日期间隔 / 周数都是「日期 → 读数」。
      const d = c.data
      const card =
        d.variant === "countdown" ? (
          <CountdownCard size={cardSize} title={d.data.title} date={d.data.date} time={d.data.time} tag={d.data.tag} />
        ) : d.variant === "datediff" ? (
          <DateDiffCard size={cardSize} title={d.data.title} from={d.data.from} to={d.data.to} note={d.data.note} />
        ) : (
          <WeekNumCard size={cardSize} date={d.data.date} note={d.data.note} />
        )
      return <View style={shell}>{card}</View>
    }
    case "countdown":
      return (
        <View style={shell}>
          <CountdownCard size={cardSize} title={c.data.title} date={c.data.date} time={c.data.time} tag={c.data.tag} />
        </View>
      )
    case "translate":
      return (
        <View style={shell}>
          <TranslateCard size={cardSize}
            source={c.data.source}
            translated={c.data.translated}
            from={c.data.from}
            to={c.data.to}
          />
        </View>
      )
    case "recipe":
      return (
        <View style={shell}>
          <RecipeCard size={cardSize}
            name={c.data.name}
            meta={c.data.meta}
            ingredients={c.data.ingredients}
            steps={c.data.steps}
          />
        </View>
      )
    case "music":
      return (
        <View style={shell}>
          <MusicCard size={cardSize}
            name={c.data.name}
            artist={c.data.artist}
            album={c.data.album}
            state={c.data.state}
            durationSec={c.data.durationSec}
            positionSec={c.data.positionSec}
          />
        </View>
      )
    case "fx":
      return (
        <View style={shell}>
          <FxCard size={cardSize}
            from={c.data.from}
            to={c.data.to}
            amount={c.data.amount}
            converted={c.data.converted}
            rate={c.data.rate}
            date={c.data.date}
          />
        </View>
      )
    case "word":
      return (
        <View style={shell}>
          <WordCard size={cardSize}
            word={c.data.word}
            phonetic={c.data.phonetic}
            lang={c.data.lang}
            meanings={c.data.meanings}
            examples={c.data.examples}
            note={c.data.note}
          />
        </View>
      )
    case "compare":
      return (
        <View style={shell}>
          <CompareCard size={cardSize}
            title={c.data.title}
            options={c.data.options}
            verdict={c.data.verdict}
          />
        </View>
      )
    case "trip":
      return (
        <View style={shell}>
          <TripCard size={cardSize}
            title={c.data.title}
            meta={c.data.meta}
            days={c.data.days}
            tips={c.data.tips}
          />
        </View>
      )
    case "palette":
      return (
        <View style={shell}>
          <PaletteCard size={cardSize} name={c.data.name} theme={c.data.theme} colors={c.data.colors} />
        </View>
      )
    case "timeline":
      return (
        <View style={shell}>
          <TimelineCard size={cardSize} title={c.data.title} items={c.data.items} note={c.data.note} />
        </View>
      )
    case "habit":
      return (
        <View style={shell}>
          <HabitCard size={cardSize} name={c.data.name} days={c.data.days} note={c.data.note} />
        </View>
      )
    case "snippet":
      return (
        <View style={shell}>
          <SnippetCard size={cardSize} title={c.data.title} lang={c.data.lang} code={c.data.code} note={c.data.note} />
        </View>
      )
    case "bill": {
      // 合并卡：分账与小费分摊都是「账单 + 人数 → 每人多少」。
      const d = c.data
      return (
        <View style={shell}>
          {d.variant === "split" ? (
            <SplitCard size={cardSize}
              title={d.data.title}
              currency={d.data.currency}
              people={d.data.people}
              expenses={d.data.expenses}
            />
          ) : (
            <TipCard size={cardSize}
              title={d.data.title}
              bill={d.data.bill}
              tipRate={d.data.tipRate}
              people={d.data.people}
              currency={d.data.currency}
              note={d.data.note}
            />
          )}
        </View>
      )
    }
    case "split":
      return (
        <View style={shell}>
          <SplitCard size={cardSize}
            title={c.data.title}
            currency={c.data.currency}
            people={c.data.people}
            expenses={c.data.expenses}
          />
        </View>
      )
    case "chart":
      return (
        <View style={shell}>
          <ChartCard size={cardSize} title={c.data.title} unit={c.data.unit} items={c.data.items} note={c.data.note} />
        </View>
      )
    case "expense":
      return (
        <View style={shell}>
          <ExpenseCard size={cardSize} title={c.data.title} currency={c.data.currency} items={c.data.items} note={c.data.note} />
        </View>
      )
    case "goal":
      return (
        <View style={shell}>
          <GoalCard size={cardSize}
            title={c.data.title}
            unit={c.data.unit}
            target={c.data.target}
            done={c.data.done}
            deadline={c.data.deadline}
            milestones={c.data.milestones}
            note={c.data.note}
          />
        </View>
      )
    case "rep": {
      // 合并卡：单位换算 / Base64 / 进制 / 中文数字 / 时间戳都是「一个值 → 多种表示」。
      const d = c.data
      const card =
        d.variant === "convert" ? (
          <ConvertCard size={cardSize} value={d.data.value} unit={d.data.unit} items={d.data.items} note={d.data.note} />
        ) : d.variant === "base64" ? (
          <Base64Card size={cardSize} title={d.data.title} text={d.data.text} mode={d.data.mode} note={d.data.note} />
        ) : d.variant === "radix" ? (
          <RadixCard size={cardSize} value={d.data.value} base={d.data.base} note={d.data.note} />
        ) : d.variant === "numcn" ? (
          <NumCnCard size={cardSize} value={d.data.value} currency={d.data.currency} note={d.data.note} />
        ) : (
          <EpochCard size={cardSize} ts={d.data.ts} unit={d.data.unit} label={d.data.label} note={d.data.note} />
        )
      return <View style={shell}>{card}</View>
    }
    case "convert":
      return (
        <View style={shell}>
          <ConvertCard size={cardSize} value={c.data.value} unit={c.data.unit} items={c.data.items} note={c.data.note} />
        </View>
      )
    case "links":
      return (
        <View style={shell}>
          <LinksCard size={cardSize} title={c.data.title} items={c.data.items} note={c.data.note} onOpen={openExternal} />
        </View>
      )
    case "debt": {
      // 合并卡：房贷与分期都是「本金 + 期限 + 利率/费率 → 每期多少」。
      const d = c.data
      return (
        <View style={shell}>
          {d.variant === "loan" ? (
            <LoanCard size={cardSize}
              title={d.data.title}
              principal={d.data.principal}
              rate={d.data.rate}
              years={d.data.years}
              method={d.data.method}
              note={d.data.note}
            />
          ) : (
            <InstallmentCard size={cardSize}
              title={d.data.title}
              principal={d.data.principal}
              months={d.data.months}
              feeRate={d.data.feeRate}
              currency={d.data.currency}
              note={d.data.note}
            />
          )}
        </View>
      )
    }
    case "loan":
      return (
        <View style={shell}>
          <LoanCard size={cardSize}
            title={c.data.title}
            principal={c.data.principal}
            rate={c.data.rate}
            years={c.data.years}
            method={c.data.method}
            note={c.data.note}
          />
        </View>
      )
    case "bmi":
      return (
        <View style={shell}>
          <BmiCard size={cardSize} title={c.data.title} height={c.data.height} weight={c.data.weight} age={c.data.age} note={c.data.note} />
        </View>
      )
    case "shortcut":
      return (
        <View style={shell}>
          <ShortcutCard size={cardSize} title={c.data.title} items={c.data.items} note={c.data.note} />
        </View>
      )
    case "gitdiff":
      return (
        <View style={shell}>
          <GitDiffCard size={cardSize} title={c.data.title} lang={c.data.lang} lines={c.data.lines} note={c.data.note} />
        </View>
      )
    case "rank": {
      // 合并卡：对比 / 决策 / 评分同一个意思的三档读数（旧围栏名走同一张卡）。
      const d = c.data
      return (
        <View style={shell}>
          {d.variant === "compare" ? (
            <CompareCard size={cardSize} title={d.data.title} options={d.data.options} verdict={d.data.verdict} />
          ) : d.variant === "decision" ? (
            <DecisionCard size={cardSize}
              title={d.data.title}
              options={d.data.options}
              chosen={d.data.chosen}
              reason={d.data.reason}
              note={d.data.note}
            />
          ) : (
            <ScorecardCard size={cardSize} title={d.data.title} items={d.data.items} verdict={d.data.verdict} note={d.data.note} />
          )}
        </View>
      )
    }
    case "decision":
      return (
        <View style={shell}>
          <DecisionCard size={cardSize}
            title={c.data.title}
            options={c.data.options}
            chosen={c.data.chosen}
            reason={c.data.reason}
            note={c.data.note}
          />
        </View>
      )
    case "worldclock":
      return (
        <View style={shell}>
          <WorldClockCard size={cardSize} title={c.data.title} me={c.data.me} items={c.data.items} note={c.data.note} />
        </View>
      )
    case "password":
      return (
        <View style={shell}>
          <PasswordCard size={cardSize} title={c.data.title} length={c.data.length} sets={c.data.sets} exclude={c.data.exclude} note={c.data.note} />
        </View>
      )
    case "cron":
      return (
        <View style={shell}>
          <CronCard size={cardSize} expr={c.data.expr} desc={c.data.desc} note={c.data.note} />
        </View>
      )
    case "quote":
      return (
        <View style={shell}>
          <QuoteCard size={cardSize} text={c.data.text} author={c.data.author} source={c.data.source} translated={c.data.translated} note={c.data.note} />
        </View>
      )
    case "month":
      return (
        <View style={shell}>
          <MonthCard size={cardSize} month={c.data.month} title={c.data.title} marks={c.data.marks} note={c.data.note} />
        </View>
      )
    case "budget":
      return (
        <View style={shell}>
          <BudgetCard size={cardSize} title={c.data.title} currency={c.data.currency} items={c.data.items} note={c.data.note} />
        </View>
      )
    case "pick":
      // seedKey = 消息 id 派生的稳定 id：同一条卡跨重挂载不换抽中结果。
      return (
        <View style={shell}>
          <PickCard size={cardSize} title={c.data.title} options={c.data.options} note={c.data.note} seedKey={props.m().id} />
        </View>
      )
    case "quiz":
      return (
        <View style={shell}>
          <QuizCard size={cardSize} title={c.data.title} items={c.data.items} note={c.data.note} />
        </View>
      )
    case "workout":
      return (
        <View style={shell}>
          <WorkoutCard size={cardSize} title={c.data.title} meta={c.data.meta} items={c.data.items} note={c.data.note} />
        </View>
      )
    case "scorecard":
      return (
        <View style={shell}>
          <ScorecardCard size={cardSize} title={c.data.title} items={c.data.items} verdict={c.data.verdict} note={c.data.note} />
        </View>
      )
    case "qrcode":
      return (
        <View style={shell}>
          <QrCard size={cardSize} text={c.data.text} label={c.data.label} note={c.data.note} />
        </View>
      )
    case "savings":
      return (
        <View style={shell}>
          <SavingsCard size={cardSize}
            title={c.data.title}
            principal={c.data.principal}
            monthly={c.data.monthly}
            rate={c.data.rate}
            years={c.data.years}
            currency={c.data.currency}
            note={c.data.note}
          />
        </View>
      )
    case "regex":
      return (
        <View style={shell}>
          <RegexCard size={cardSize} pattern={c.data.pattern} flags={c.data.flags} samples={c.data.samples} note={c.data.note} />
        </View>
      )
    case "textstats":
      return (
        <View style={shell}>
          <TextStatsCard size={cardSize} title={c.data.title} text={c.data.text} note={c.data.note} />
        </View>
      )
    case "sleep":
      return (
        <View style={shell}>
          <SleepCard size={cardSize} mode={c.data.mode} time={c.data.time} note={c.data.note} />
        </View>
      )
    case "sun":
      return (
        <View style={shell}>
          <SunCard size={cardSize} place={c.data.place} lat={c.data.lat} lon={c.data.lon} tz={c.data.tz} date={c.data.date} note={c.data.note} />
        </View>
      )
    case "tdee":
      return (
        <View style={shell}>
          <TdeeCard size={cardSize} sex={c.data.sex} age={c.data.age} height={c.data.height} weight={c.data.weight} activity={c.data.activity} note={c.data.note} />
        </View>
      )
    case "element":
      return (
        <View style={shell}>
          <ElementCard size={cardSize} z={c.data.z} note={c.data.note} />
        </View>
      )
    case "epoch":
      return (
        <View style={shell}>
          <EpochCard size={cardSize} ts={c.data.ts} unit={c.data.unit} label={c.data.label} note={c.data.note} />
        </View>
      )
    case "aqi":
      return (
        <View style={shell}>
          <AqiCard size={cardSize} place={c.data.place} aqi={c.data.aqi} pm25={c.data.pm25} pm10={c.data.pm10} o3={c.data.o3} no2={c.data.no2} so2={c.data.so2} co={c.data.co} note={c.data.note} />
        </View>
      )
    case "base64":
      return (
        <View style={shell}>
          <Base64Card size={cardSize} title={c.data.title} text={c.data.text} mode={c.data.mode} note={c.data.note} />
        </View>
      )
    case "unitprice":
      return (
        <View style={shell}>
          <UnitPriceCard size={cardSize} title={c.data.title} currency={c.data.currency} items={c.data.items} note={c.data.note} />
        </View>
      )
    case "burn":
      return (
        <View style={shell}>
          <BurnCard size={cardSize} title={c.data.title} activity={c.data.activity} minutes={c.data.minutes} weightKg={c.data.weightKg} note={c.data.note} />
        </View>
      )
    case "pace":
      return (
        <View style={shell}>
          <PaceCard size={cardSize} title={c.data.title} distanceKm={c.data.distanceKm} durationSec={c.data.durationSec} note={c.data.note} />
        </View>
      )
    case "datediff":
      return (
        <View style={shell}>
          <DateDiffCard size={cardSize} title={c.data.title} from={c.data.from} to={c.data.to} note={c.data.note} />
        </View>
      )
    case "fuel":
      return (
        <View style={shell}>
          <FuelCard size={cardSize} title={c.data.title} distanceKm={c.data.distanceKm} consumption={c.data.consumption} price={c.data.price} currency={c.data.currency} note={c.data.note} />
        </View>
      )
    case "percent":
      return (
        <View style={shell}>
          <PercentCard size={cardSize} title={c.data.title} part={c.data.part} whole={c.data.whole} note={c.data.note} />
        </View>
      )
    case "radix":
      return (
        <View style={shell}>
          <RadixCard size={cardSize} value={c.data.value} base={c.data.base} note={c.data.note} />
        </View>
      )
    case "caffeine":
      return (
        <View style={shell}>
          <CaffeineCard size={cardSize} title={c.data.title} items={c.data.items} bedtime={c.data.bedtime} note={c.data.note} />
        </View>
      )
    case "age":
      return (
        <View style={shell}>
          <AgeCard size={cardSize} date={c.data.date} title={c.data.title} note={c.data.note} />
        </View>
      )
    case "pay": {
      // 合并卡：税后工资 / 时薪 / 加班费共用「月薪 + 21.75 天」口径。
      const d = c.data
      const card =
        d.variant === "salary" ? (
          <SalaryCard size={cardSize}
            title={d.data.title}
            gross={d.data.gross}
            social={d.data.social}
            special={d.data.special}
            currency={d.data.currency}
            note={d.data.note}
          />
        ) : d.variant === "hourly" ? (
          <HourlyCard size={cardSize}
            title={d.data.title}
            monthly={d.data.monthly}
            hoursPerDay={d.data.hoursPerDay}
            daysPerMonth={d.data.daysPerMonth}
            currency={d.data.currency}
            note={d.data.note}
          />
        ) : (
          <OvertimeCard size={cardSize}
            title={d.data.title}
            monthly={d.data.monthly}
            hourly={d.data.hourly}
            hours={d.data.hours}
            kind={d.data.kind}
            currency={d.data.currency}
            note={d.data.note}
          />
        )
      return <View style={shell}>{card}</View>
    }
    case "salary":
      return (
        <View style={shell}>
          <SalaryCard size={cardSize} title={c.data.title} gross={c.data.gross} social={c.data.social} special={c.data.special} currency={c.data.currency} note={c.data.note} />
        </View>
      )
    case "water":
      return (
        <View style={shell}>
          <WaterCard size={cardSize} title={c.data.title} weightKg={c.data.weightKg} cups={c.data.cups} note={c.data.note} />
        </View>
      )
    case "download":
      return (
        <View style={shell}>
          <DownloadCard cardSize={cardSize} title={c.data.title} size={c.data.size} sizeUnit={c.data.sizeUnit} speed={c.data.speed} speedUnit={c.data.speedUnit} note={c.data.note} />
        </View>
      )
    case "grade":
      return (
        <View style={shell}>
          <GradeCard size={cardSize} title={c.data.title} items={c.data.items} note={c.data.note} />
        </View>
      )
    case "ratio":
      return (
        <View style={shell}>
          <RatioCard size={cardSize} title={c.data.title} baseName={c.data.baseName} baseAmount={c.data.baseAmount} items={c.data.items} unit={c.data.unit} note={c.data.note} />
        </View>
      )
    case "calc":
      return (
        <View style={shell}>
          <CalcCard size={cardSize} title={c.data.title} expr={c.data.expr} unit={c.data.unit} note={c.data.note} />
        </View>
      )
    case "discount":
      return (
        <View style={shell}>
          <DiscountCard size={cardSize} title={c.data.title} original={c.data.original} discount={c.data.discount} tiers={c.data.tiers} currency={c.data.currency} note={c.data.note} />
        </View>
      )
    case "playback":
      return (
        <View style={shell}>
          <PlaybackCard size={cardSize} title={c.data.title} durationSec={c.data.durationSec} speed={c.data.speed} note={c.data.note} />
        </View>
      )
    case "eta":
      return (
        <View style={shell}>
          <EtaCard size={cardSize} title={c.data.title} depart={c.data.depart} legs={c.data.legs} note={c.data.note} />
        </View>
      )
    case "distance":
      return (
        <View style={shell}>
          <DistanceCard size={cardSize} title={c.data.title} from={c.data.from} to={c.data.to} note={c.data.note} />
        </View>
      )
    case "numcn":
      return (
        <View style={shell}>
          <NumCnCard size={cardSize} value={c.data.value} currency={c.data.currency} note={c.data.note} />
        </View>
      )
    case "installment":
      return (
        <View style={shell}>
          <InstallmentCard size={cardSize} title={c.data.title} principal={c.data.principal} months={c.data.months} feeRate={c.data.feeRate} currency={c.data.currency} note={c.data.note} />
        </View>
      )
    case "pregnancy":
      return (
        <View style={shell}>
          <PregnancyCard size={cardSize} lmp={c.data.lmp} title={c.data.title} note={c.data.note} />
        </View>
      )
    case "idcard":
      return (
        <View style={shell}>
          <IdCardCard size={cardSize} id={c.data.id} title={c.data.title} note={c.data.note} />
        </View>
      )
    case "weeknum":
      return (
        <View style={shell}>
          <WeekNumCard size={cardSize} date={c.data.date} note={c.data.note} />
        </View>
      )
    case "tip":
      return (
        <View style={shell}>
          <TipCard size={cardSize} title={c.data.title} bill={c.data.bill} tipRate={c.data.tipRate} people={c.data.people} currency={c.data.currency} note={c.data.note} />
        </View>
      )
    case "vat":
      return (
        <View style={shell}>
          <VatCard size={cardSize} title={c.data.title} amount={c.data.amount} rate={c.data.rate} mode={c.data.mode} currency={c.data.currency} note={c.data.note} />
        </View>
      )
    case "target":
      return (
        <View style={shell}>
          <TargetCard size={cardSize} title={c.data.title} target={c.data.target} items={c.data.items} remainingWeight={c.data.remainingWeight} remainingName={c.data.remainingName} max={c.data.max} note={c.data.note} />
        </View>
      )
    case "steps":
      return (
        <View style={shell}>
          <StepsCard size={cardSize} title={c.data.title} steps={c.data.steps} heightCm={c.data.heightCm} weightKg={c.data.weightKg} note={c.data.note} />
        </View>
      )
    case "inflate":
      return (
        <View style={shell}>
          <InflateCard size={cardSize} title={c.data.title} amount={c.data.amount} rate={c.data.rate} years={c.data.years} mode={c.data.mode} currency={c.data.currency} note={c.data.note} />
        </View>
      )
    case "hourly":
      return (
        <View style={shell}>
          <HourlyCard size={cardSize} title={c.data.title} monthly={c.data.monthly} hoursPerDay={c.data.hoursPerDay} daysPerMonth={c.data.daysPerMonth} currency={c.data.currency} note={c.data.note} />
        </View>
      )
    case "overtime":
      return (
        <View style={shell}>
          <OvertimeCard size={cardSize} title={c.data.title} monthly={c.data.monthly} hourly={c.data.hourly} hours={c.data.hours} kind={c.data.kind} currency={c.data.currency} note={c.data.note} />
        </View>
      )
    case "material": {
      // 合并卡：涂料与瓷砖都是「面积 → 用量 + 向上取整到整桶/整箱」。
      const d = c.data
      const card =
        d.variant === "paint" ? (
          <PaintCard size={cardSize}
            title={d.data.title}
            lengthM={d.data.lengthM}
            widthM={d.data.widthM}
            heightM={d.data.heightM}
            openingsM2={d.data.openingsM2}
            coveragePerL={d.data.coveragePerL}
            coats={d.data.coats}
            note={d.data.note}
          />
        ) : (
          <TileCard size={cardSize}
            title={d.data.title}
            areaM2={d.data.areaM2}
            tileLengthCm={d.data.tileLengthCm}
            tileWidthCm={d.data.tileWidthCm}
            wastePct={d.data.wastePct}
            perBox={d.data.perBox}
            note={d.data.note}
          />
        )
      return <View style={shell}>{card}</View>
    }
    case "paint":
      return (
        <View style={shell}>
          <PaintCard size={cardSize} title={c.data.title} lengthM={c.data.lengthM} widthM={c.data.widthM} heightM={c.data.heightM} openingsM2={c.data.openingsM2} coveragePerL={c.data.coveragePerL} coats={c.data.coats} note={c.data.note} />
        </View>
      )
    case "deficit":
      return (
        <View style={shell}>
          <DeficitCard size={cardSize} title={c.data.title} nowKg={c.data.nowKg} goalKg={c.data.goalKg} loseKg={c.data.loseKg} dailyDeficit={c.data.dailyDeficit} note={c.data.note} />
        </View>
      )
    case "power":
      return (
        <View style={shell}>
          <PowerCard size={cardSize} title={c.data.title} watts={c.data.watts} hoursPerDay={c.data.hoursPerDay} pricePerKwh={c.data.pricePerKwh} count={c.data.count} note={c.data.note} />
        </View>
      )
    case "parking":
      return (
        <View style={shell}>
          <ParkingCard size={cardSize} title={c.data.title} enter={c.data.enter} exit={c.data.exit} ratePerHour={c.data.ratePerHour} freeMinutes={c.data.freeMinutes} cap={c.data.cap} note={c.data.note} />
        </View>
      )
    case "tile":
      return (
        <View style={shell}>
          <TileCard size={cardSize} title={c.data.title} areaM2={c.data.areaM2} tileLengthCm={c.data.tileLengthCm} tileWidthCm={c.data.tileWidthCm} wastePct={c.data.wastePct} perBox={c.data.perBox} note={c.data.note} />
        </View>
      )
    case "bodyfat":
      return (
        <View style={shell}>
          <BodyFatCard size={cardSize} title={c.data.title} sex={c.data.sex} heightCm={c.data.heightCm} waistCm={c.data.waistCm} neckCm={c.data.neckCm} hipCm={c.data.hipCm} weightKg={c.data.weightKg} note={c.data.note} />
        </View>
      )
    case "subscription":
      return (
        <View style={shell}>
          <SubscriptionCard size={cardSize} title={c.data.title} items={c.data.items} currency={c.data.currency} note={c.data.note} />
        </View>
      )
    case "contrast":
      return (
        <View style={shell}>
          <ContrastCard size={cardSize} title={c.data.title} fg={c.data.fg} bg={c.data.bg} note={c.data.note} />
        </View>
      )
    case "onerepmax":
      return (
        <View style={shell}>
          <OneRepMaxCard size={cardSize} title={c.data.title} weightKg={c.data.weightKg} reps={c.data.reps} note={c.data.note} />
        </View>
      )
    case "macros":
      return (
        <View style={shell}>
          <MacrosCard size={cardSize} title={c.data.title} kcal={c.data.kcal} weightKg={c.data.weightKg} goal={c.data.goal} note={c.data.note} />
        </View>
      )
    case "subnet":
      return (
        <View style={shell}>
          <SubnetCard size={cardSize} title={c.data.title} ip={c.data.ip} prefix={c.data.prefix} note={c.data.note} />
        </View>
      )
    case "roi":
      return (
        <View style={shell}>
          <RoiCard size={cardSize} title={c.data.title} invest={c.data.invest} monthlyProfit={c.data.monthlyProfit} currency={c.data.currency} note={c.data.note} />
        </View>
      )
    case "doc":
      return (
        <View style={shell}>
          <DocCard size={cardSize}
            title={c.data.title}
            workspace={c.data.workspace}
            emoji={c.data.emoji}
            url={c.data.url}
            source={c.data.source}
            excerpt={c.data.excerpt}
            updated={c.data.updated}
            note={c.data.note}
            onOpen={openExternal}
          />
        </View>
      )
    case "mail":
      return (
        <View style={shell}>
          <MailCard size={cardSize} items={() => c.data.items} title={c.data.title} />
        </View>
      )
    case "mermaid":
      return (
        <View style={shell}>
          <MermaidDiagram
            code={c.data.code}
            height={360}
            title={t("msg.diagramTitle")}
            onError={(message: string) => diagramError.set(message)}
          />
          <If when={diagramError()}>
            <View style={{ marginTop: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: "rgba(255,56,60,0.10)", flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icons name="triangle-alert" size={13} color="#B43635" />
              <Text style={{ fontSize: 12, lineHeight: 17, color: "#B43635", flex: 1, minWidth: 0 }}>
                {t("msg.diagramError", { error: diagramError() ?? "" })}
              </Text>
            </View>
          </If>
        </View>
      )
  }
  }
  return renderCard(NON_WIDGET_CARD_TYPES.has(c.type) ? "small" : (props.size ?? "small"))
}
/** 卡片快捷追问：预设文案回填输入框（不自动发送）。任务详情页没有
 *  Composer（compose 缺省），不渲染——避免一排点了没反应的按钮。 */
const FOLLOW_UPS: Partial<Record<string, string[]>> = {
  weather: ["明天需要带伞吗？", "周末天气怎么样？", "穿什么合适？"],
  map: ["第一条路线要多久？", "附近有什么吃的？"],
  stock: ["再看看周线", "同行业还有哪些？"],
  event: ["提前 30 分钟提醒我", "那天还有什么安排？"],
  calendar: ["帮我找两个会的空档", "下周有几天没会？"],
  boarding: ["目的地天气怎么样？", "起飞前 3 小时提醒我"],
  receipt: ["按类目记一笔支出", "这个月花了多少？"],
  mail: ["未读的有哪些？", "把第一封读给我"],
  heart: ["和上周比怎么样？", "静息心率正常吗？"],
  focus: ["再来一个 25 分钟", "今天专注了多久？"],
  parcel: ["到了提醒我", "现在到哪了？"],
  cart: ["帮我记一笔支出", "合计怎么算的？"],
  todo: ["加一条「买菜」", "哪些快到期了？"],
  countdown: ["提前 3 天提醒我", "那天天气怎么样？"],
  translate: ["换一种更口语的说法", "再翻译成日语"],
  recipe: ["有没有更快的做法？", "买这些食材大概多少钱？"],
  music: ["这是什么专辑？", "现在还在放吗？"],
  fx: ["换成 EUR 呢？", "最近走势怎么样？"],
  word: ["用这个词造三个句子", "有没有近义词辨析？"],
  compare: ["再加一个备选对比", "如果预算减半呢？"],
  trip: ["第二天下雨怎么调整？", "帮我算算大概花销"],
  palette: ["换成亮色版本", "给主色配一个对比色"],
  timeline: ["第二项提前两天", "加一个验收节点"],
  habit: ["这周哪几天没打卡？", "帮我算算这个月的完成率"],
  snippet: ["加个 TypeScript 类型签名", "换成递归写法"],
  split: ["再加一笔 88 的奶茶", "改成三人均摊"],
  chart: ["按数值从大到小排序", "再加一项对比"],
  expense: ["这个月总共花了多少？", "按类目汇总一下"],
  goal: ["按这个进度什么时候能完成？", "把目标调到下个月底"],
  convert: ["再换算成英制单位", "反向换算一下"],
  links: ["再找几个类似的资源", "把第一条存成待办"],
  loan: ["提前还 10 万能省多少利息？", "等额本金和等额本息差多少？"],
  bmi: ["我的健康体重区间是多少？", "帮我定一个减重计划"],
  shortcut: ["再来一组终端里常用的", "有没有更冷门但好用的？"],
  gitdiff: ["这样改有什么风险？", "给出重构后的完整代码"],
  decision: ["为什么选这个？", "换个角度再帮我决定一次"],
  worldclock: ["排会时有没有大家都在的时间？", "现在旧金山几点？"],
  password: ["换成 32 位", "只要数字，去易混字符"],
  cron: ["最近三次什么时候触发？", "换成每周一早上 8 点"],
  quote: ["再来一句", "这句话是什么背景？"],
  month: ["下个月有什么重要日子？", "把答辩那天标出来"],
  budget: ["这个月还能花多少？", "餐饮超支了怎么调？"],
  pick: ["再抽一次", "换成抽两个人"],
  quiz: ["再来三道题", "第 2 题再讲讲"],
  workout: ["换成 15 分钟的版本", "没有器械怎么练？"],
  scorecard: ["为什么这项给 3 分？", "按 10 分制重新打"],
  qrcode: ["再加一个链接的二维码", "把这个码用在邀请函里"],
  savings: ["每月多存 500 会怎样？", "改成 20 年再算一次"],
  regex: ["帮我解释这个正则", "加一条匹配邮箱的示例"],
  textstats: ["帮我把这段压到 100 字以内", "换个更正式的语气改写"],
  sleep: ["明天想 6 点起，帮我倒推", "睡 6 个小时够吗？"],
  sun: ["查一下明天的日出", "东京的黄金时刻是几点？"],
  tdee: ["按每周运动 3 次重新算", "减重要吃多少？"],
  element: ["查一下铁元素", "碳的同位素有哪些？"],
  epoch: ["1779000000 是哪天？", "换算成毫秒是多少？"],
  aqi: ["AQI 多少需要戴口罩？", "再看看明天的预报"],
  base64: ["再解一次看看对不对", "这个 Base64 是怎么来的？"],
  unitprice: ["换成每公斤算还谁便宜？", "再加上另一件一起比"],
  burn: ["慢跑 40 分钟呢？", "一周练三次能消耗多少？"],
  pace: ["换成半马的成绩预测", "这个配速能跑进 10 公里吗？"],
  datediff: ["到那天是星期几？", "换个结束日期再算"],
  fuel: ["加满一箱能跑多远？", "换成高速油耗再算"],
  percent: ["超出的部分怎么省回来？", "再帮我算一个占比"],
  radix: ["换成八进制看看", "这个数的位宽是多少？"],
  caffeine: ["下午还能再喝一杯吗？", "换成 24 点睡再算"],
  age: ["属什么的来着？", "下个生日是星期几？"],
  salary: ["多缴一千公积金到手变多少？", "年终奖另算还是并进月薪？"],
  water: ["我还差多少达标？", "换成运动后再算一次"],
  download: ["换成 200M 宽带要多久？", "换成 4K 片源再算"],
  grade: ["绩点怎么换算？", "重修一门 85 换掉 70 会怎样？"],
  ratio: ["米加到 500g 各要多少？", "消毒液按 1:100 配呢？"],
  calc: ["把 (128-38)÷3 再算一遍", "支持乘方和括号吗？"],
  discount: ["再叠一张 9 折会怎样？", "满减换成每满 200 减 30 呢？"],
  playback: ["1.5 倍速能省多久？", "换成一门 3 小时的课呢？"],
  eta: ["中间多留 20 分钟吃饭呢？", "换个 9 点出发的时刻呢？"],
  distance: ["从上海到广州呢？", "公路里程怎么估？"],
  numcn: ["1234567.89 的大写是什么？", "发票上的 ¥0.5 怎么写？"],
  installment: ["换成 24 期每期 0.55% 呢？", "为什么实际年化比名义高？"],
  pregnancy: ["现在该做哪些产检？", "预产期前后出生都正常吗？"],
  idcard: ["校验位是怎么算的？", "330102 开头是哪里？"],
  weeknum: ["明年元旦是第几周？", "2027-01-01 呢？"],
  tip: ["按 18% 小费再算呢？", "多来一个人怎么分？"],
  vat: ["反过来按不含税价算呢？", "税率换成 6% 呢？"],
  target: ["只剩期末一周怎么办？", "目标降到 85 呢？"],
  steps: ["一万步是多少？", "换成跑 5 公里的消耗呢？"],
  inflate: ["按 5% 通胀再算呢？", "十年前的 100 块值多少？"],
  hourly: ["时薪 50 是什么水平？", "加班费怎么算？"],
  overtime: ["法定节假日加班呢？", "按我的时薪直接算呢？"],
  paint: ["门窗要扣 6 平方米", "刷三遍要多少？"],
  deficit: ["每天缺口 800 再算呢？", "两个月减 5 公斤要多少缺口？"],
  power: ["开一晚上要多少电？", "电价涨到 1 块呢？"],
  parking: ["停一整天多少钱？", "免费时长改成 30 分钟呢？"],
  tile: ["换成 80×80 的砖呢？", "损耗按 10% 再算"],
  bodyfat: ["减到 15% 要减多少斤？", "换成女性公式呢？"],
  subscription: ["哪些可以取消？", "年付比月付省多少？"],
  contrast: ["换深一点的灰还能过 AA 吗？", "大字要多少对比度？"],
  onerepmax: ["按 90% 练四组怎么排？", "次数换成 8 次呢？"],
  macros: ["蛋白再高一点怎么分？", "训练日要加多少碳水？"],
  subnet: ["切成四个等长子网呢？", "可用 IP 够 50 台吗？"],
  roi: ["算上每年 5% 增长呢？", "月净赚翻倍多久回本？"],
  doc: ["总结这篇文档的重点", "帮我找同空间下的相关文档"],
  mermaid: ["改成时序图", "把这段图存成文件"],
}

/** 预设追问文案：按卡型名查；合并卡回落到源围栏名（`debt`+`loan` → `loan`），
 * 否则合并后统一卡型（`date` / `debt`…）在表里没有条目，chips 就全消失了。 */
export function followUpsFor(kind: string, alias?: string): string[] | undefined {
  return FOLLOW_UPS[kind] ?? (alias ? FOLLOW_UPS[alias] : undefined)
}

function FollowUpChips(props: {
  /** 卡片类型（weather 卡也算一种）；没有预设文案就不渲染。 */
  kind: string
  /** 合并卡的源围栏名（`mergedCardFence`）：`debt`+`loan` → 按 `loan` 查预设。 */
  alias?: string
  compose?: (text: string) => void
}) {
  const chips = followUpsFor(props.kind, props.alias)
  if (!chips || !props.compose) return null
  return (
    <View
      role="group"
      accessibilityLabel="快捷追问"
      style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingTop: 4 }}
    >
      <Each of={chips} key={(text) => text}>
        {(text) => (
          <View
            role="button"
            accessibilityLabel={`追问：${text()}`}
            onPress={() => props.compose?.(text())}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 999,
              backgroundColor: "rgba(0,0,0,0.045)",
              ...MOTION_FEEDBACK,
            }}
            hoverStyle={{ backgroundColor: "rgba(0,0,0,0.08)" }}
            activeStyle={{ backgroundColor: "rgba(0,0,0,0.12)", transform: [{ scale: 0.97 }] }}
            focusStyle={{ boxShadow: FOCUS_RING }}
          >
            <Icons name="message-circle" size={11} color={INK_MUTED} />
            <Text style={{ fontSize: 12, lineHeight: 17, color: INK_MUTED }}>{text()}</Text>
          </View>
        )}
      </Each>
    </View>
  )
}

/** ready 态的卡片 / 天气消息渲染（任务详情也复用，不依赖 bot / actions）。
 *  悬停有操作扇（复制摘要 + 引用，card-text 转写；同文本消息的交互对齐）；天气
 *  loading / error 态没有可复制的真数据，不出扇。行下时间与文本气泡同口径
 *  （悬停淡入 / 触屏常显）——卡片是回复的一部分，生产时间不该只有文本气泡能看到。 */
export function CardMessageView(props: {
  m: () => Extract<Message, { kind: "card" | "weather" }>
  /** 追问回填（会话页传入；任务详情页没有 Composer，缺省不渲染追问 chips）。 */
  compose?: (text: string) => void
  /** 引用（会话页传入）：把卡片 / ready 天气的确定性转写挂成引用条。 */
  quote?: (msgId: string) => void
  /** 删除该卡片消息（会话页传入）。 */
  onDelete?: (msgId: string) => void
  /** 进入多选模式并预选该条消息（会话页传入）。 */
  onStartSelect?: (msgId: string) => void
  /** 聚光灯聚焦态（历史跳回 / 引用跳回落点）。 */
  spotlight?: () => boolean
  /** 扇面展开态回传，外层行据此抬 zIndex。 */
  onFanOpenChange?: (open: boolean) => void
  /** 会话可视区纵坐标区间（供 ActionFan 按视角决定落上角 / 落下角 / 隐藏）。 */
  viewport?: () => ActionFanViewport | null
  /** 会话滚动通知订阅（供 ActionFan 悬停时响应滚动重测）。 */
  scrollSource?: ActionFanScrollSource
  /** 会话列实际宽度（扣除侧栏 / 右侧工作面板后），用于气泡响应式限宽与悬浮按钮留白。 */
  paneWidth?: () => number
}): JSX.Element {
  const m = props.m
  const reveal = createMetaReveal()
  // 扇展开时整行抬层：扇钮沿右上角弧线会落到上一行的气泡上，不抬层就被它盖住 / 点不到
  // （与 Onboarding 的 fanOpen 同款做法）。
  const fanOpen = signal(false)
  let seenId = m().id
  effect(() => {
    const id = m().id
    if (id === seenId) return
    seenId = id
    fanOpen.set(false)
    props.onFanOpenChange?.(false)
  })
  const copyText = () =>
    m().kind === "weather"
      ? weatherToText((m() as Extract<Message, { kind: "weather" }>).data!)
      : cardToText((m() as Extract<Message, { kind: "card" }>).card)
  const weatherReady = () => m().kind === "weather" && !!(m() as Extract<Message, { kind: "weather" }>).data
  const copyAct: ActionFanAct = {
    id: "copy",
    label: t("msg.copy"),
    node: (close: () => void, setPinned?: (pinned: boolean) => void) => (
      <FanCopy text={copyText} close={close} setPinned={setPinned} />
    ),
  }
  // 引用：卡片 / ready 天气有确定性转写，可像文字气泡一样引回追问。
  const quoteAct: ActionFanAct = {
    id: "quote",
    label: t("msg.quote"),
    node: (close: () => void) => (
      <ActionFanButton
        label={() => t("msg.quote")}
        icon="reply"
        onPress={() => {
          props.quote?.(m().id)
          setTimeout(close, 200)
        }}
      />
    ),
  }
  const selectAct: ActionFanAct = {
    id: "select",
    label: t("msg.multiSelect"),
    node: (close: () => void) => (
      <ActionFanButton
        label={() => t("msg.multiSelect")}
        icon="list-checks"
        onPress={() => {
          props.onStartSelect?.(m().id)
          setTimeout(close, 120)
        }}
      />
    ),
  }
  const deleteAct: ActionFanAct = {
    id: "delete",
    label: t("common.delete"),
    node: (close: () => void) => (
      <ActionFanButton
        label={() => t("common.delete")}
        icon="trash"
        color={() => "#D14343"}
        onPress={() => {
          props.onDelete?.(m().id)
          setTimeout(close, 120)
        }}
      />
    ),
  }
  const extraActs = () => {
    const acts: ActionFanAct[] = [copyAct]
    if (props.quote) acts.push(quoteAct)
    if (props.onStartSelect) acts.push(selectAct)
    if (props.onDelete) acts.push(deleteAct)
    return acts
  }
  return (
    <View
      onMouseEnter={reveal.onMouseEnter}
      onMouseLeave={reveal.onMouseLeave}
      style={{ width: "100%", minWidth: 0, zIndex: fanOpen() ? 20 : undefined }}
    >
      {/* 同类卡片 cell 复用时按 id 重挂载，确保 CardMessage 与 resizable 随新消息重算。 */}
      <Each of={[m().id]} key={(id) => id}>
        {() => {
          const item = m()
          const resizable = item.kind === "weather" ? true : isResizableCardMessage(item)
          return (
            <If
              when={item.kind === "weather"}
              else={
                <BotCardRow spotlight={props.spotlight}>
                  <ResponsiveWidgetCard
                    resizable={resizable}
                    extraActs={extraActs}
                    viewport={props.viewport}
                    scrollSource={props.scrollSource}
                    onFanOpenChange={(open) => {
                      fanOpen.set(open)
                      props.onFanOpenChange?.(open)
                    }}
                    render={(size) => (
                      <CardMessage m={() => m() as Extract<Message, { kind: "card" }>} size={size} />
                    )}
                  />
                </BotCardRow>
              }
            >
              <BotCardRow spotlight={props.spotlight}>
                <ResponsiveWidgetCard
                  resizable={resizable}
                  showFan={weatherReady}
                  extraActs={extraActs}
                  viewport={props.viewport}
                  scrollSource={props.scrollSource}
                  onFanOpenChange={(open) => {
                    fanOpen.set(open)
                    props.onFanOpenChange?.(open)
                  }}
                  render={(size) => (
                    <WeatherMessage m={() => m() as Extract<Message, { kind: "weather" }>} size={size} />
                  )}
                />
              </BotCardRow>
            </If>
          )
        }}
      </Each>
      <MsgTime at={() => m().sentAt} opacity={reveal.opacity} align="start" />
    </View>
  )
}

export default function MessageView(props: {
  /** 访问器：消息状态随时在变（由各卡片内部通过 m() 访问器响应）。 */
  m: () => Message
  bot: Bot | (() => Bot)
  a: Actions
  /** 行节点登记（供「引用跳回」定位滚动；卸载时 node 传 null 注销）。 */
  registerRow?: (id: string, node: unknown) => void
  /** 聚光灯聚焦中的消息 id（历史 / 引用 / ⌘K 跳回落点）。 */
  flash?: () => string | null
  /** 点引用 chip 跳回被引消息。 */
  onJumpQuote?: (id: string) => void
  /** 多选删除模式：开启时整行可点选，左侧出现勾选圆圈。 */
  selecting?: () => boolean
  /** 当前消息是否已被勾选。 */
  selected?: () => boolean
  /** 切换当前消息的勾选态。 */
  onToggleSelect?: (id: string) => void
  /** 会话可视区纵坐标区间（供 ActionFan 按视角决定落上角 / 落下角 / 隐藏）。 */
  viewport?: () => ActionFanViewport | null
  /** 会话滚动通知订阅（供 ActionFan 悬停时响应滚动重测）。 */
  scrollSource?: ActionFanScrollSource
  /** 会话列实际宽度（扣除侧栏 / 右侧工作面板后），用于气泡响应式限宽与悬浮按钮留白。 */
  paneWidth?: () => number
  /** 正在执行尘埃消散删除动画（由 Chat.tsx 在真正移除前驱动）。 */
  deleting?: () => boolean
}): JSX.Element {
  // List 虚拟化会复用同一个 cell 并更新 m()；必须按 m().kind 响应式切换分支，
  // 绝不能在挂载时用 const kind = m().kind 静态 switch（会导致用户消息复用成助理气泡）。
  const m = props.m
  const getBot = () => (typeof props.bot === "function" ? props.bot() : props.bot)
  const activeFlash = () => props.flash?.() ?? null
  const focused = () => activeFlash() === m().id
  const dimmed = () => activeFlash() !== null && !focused()
  const selecting = () => !!props.selecting?.()
  const selected = () => !!props.selected?.()
  const deleting = () => !!props.deleting?.()
  const dustProgress = createAnimatedValue(0)
  const menuOpen = signal(false)
  // 扇展开时抬整行 zIndex：行本身有显式 zIndex（形成层叠上下文），只抬气泡内层没用，
  // 扇钮落到上一行气泡上还是会被盖住 / 点不到。
  const fanOpen = signal(false)
  let rowNode: unknown = null
  let registeredId: string | null = null
  effect(() => {
    const id = m().id
    if (registeredId !== null && registeredId !== id) {
      props.registerRow?.(registeredId, null)
      menuOpen.set(false)
      fanOpen.set(false)
    }
    registeredId = id
    if (rowNode !== null) props.registerRow?.(id, rowNode)
  })
  let dustStartedForId: string | null = null
  effect(() => {
    const id = m().id
    const isDeleting = deleting()
    if (isDeleting) {
      if (dustStartedForId !== id) {
        dustStartedForId = id
        menuOpen.set(false)
        fanOpen.set(false)
        dustProgress.set(0)
        void dustProgress.timing(1, {
          duration: reduceMotion() ? 220 : DUST_DELETE_DURATION_MS,
          easing: "linear",
        })
      }
    } else if (dustStartedForId !== null) {
      dustStartedForId = null
      dustProgress.set(0)
    }
  })
  effect(() => () => {
    if (registeredId !== null) {
      props.registerRow?.(registeredId, null)
      registeredId = null
    }
  })
  /** 右键 / 长按与「更多」扇钮共用：只收扇上放不下的动作（编辑 / 重新生成 /
   *  多选 / 删除），贴纸、复制、引用仍是气泡上的常驻扇钮。 */
  const menuActions = (): MessageMenuAction[] => {
    const acts: MessageMenuAction[] = []
    const text = messageCopyText(m())
    if (text !== null) {
      acts.push({
        id: "copy",
        label: t("msg.copy"),
        icon: "copy",
        onSelect: () => {
          void Clipboard.writeText(text).then(() => announce(t("msg.copied")))
        },
      })
    }
    if (m().kind === "user" && props.a.edit) {
      acts.push({
        id: "edit",
        label: t("common.edit"),
        icon: "pencil",
        onSelect: () => props.a.edit(m().id, (m() as Extract<Message, { kind: "user" }>).text),
      })
    }
    if (props.a.regenerate) {
      acts.push({
        id: "regenerate",
        label: t("msg.regenerate"),
        icon: "rotate-ccw",
        onSelect: () => props.a.regenerate?.(m().id),
      })
    }
    if (props.a.startSelect) {
      acts.push({
        id: "select",
        label: t("msg.multiSelect"),
        icon: "list-checks",
        onSelect: () => props.a.startSelect?.(m().id),
      })
    }
    if (props.a.remove) {
      acts.push({
        id: "delete",
        label: t("common.delete"),
        icon: "trash",
        danger: true,
        separated: true,
        onSelect: () => props.a.remove?.(m().id),
      })
    }
    return acts
  }
  const body = (
    <>
      <If when={m().kind === "user"}>
        <UserView
          m={() => m() as Extract<Message, { kind: "user" }>}
          a={props.a}
          onJumpQuote={props.onJumpQuote}
          spotlight={focused}
          onFanOpenChange={(open) => fanOpen.set(open)}
          viewport={props.viewport}
          scrollSource={props.scrollSource}
          paneWidth={props.paneWidth}
        />
      </If>
      <If when={m().kind === "system"}>
        <SystemView m={() => m() as Extract<Message, { kind: "system" }>} bot={getBot} a={props.a} spotlight={focused} />
      </If>
      <If when={m().kind === "bot"}>
        <BotView
          m={() => m() as Extract<Message, { kind: "bot" }>}
          bot={getBot}
          a={props.a}
          spotlight={focused}
          onFanOpenChange={(open) => fanOpen.set(open)}
          menuActions={menuActions}
          viewport={props.viewport}
          scrollSource={props.scrollSource}
          paneWidth={props.paneWidth}
        />
      </If>
      <If when={m().kind === "approval"}>
        <BotCardRow spotlight={focused}>
          <ApprovalMessage m={() => m() as Extract<Message, { kind: "approval" }>} />
        </BotCardRow>
      </If>
      <If when={m().kind === "ask"}>
        <BotCardRow spotlight={focused}>
          <AskMessage m={() => m() as Extract<Message, { kind: "ask" }>} />
        </BotCardRow>
      </If>
      <If when={m().kind === "weather"}>
        <CardMessageView
          m={() => m() as Extract<Message, { kind: "card" | "weather" }>}
          compose={props.a.compose}
          quote={props.a.quote}
          onDelete={props.a.remove}
          onStartSelect={props.a.startSelect}
          spotlight={focused}
          onFanOpenChange={(open) => fanOpen.set(open)}
          viewport={props.viewport}
          scrollSource={props.scrollSource}
        />
      </If>
      <If when={m().kind === "card"}>
        <CardMessageView
          m={() => m() as Extract<Message, { kind: "card" | "weather" }>}
          compose={props.a.compose}
          quote={props.a.quote}
          onDelete={props.a.remove}
          onStartSelect={props.a.startSelect}
          spotlight={focused}
          onFanOpenChange={(open) => fanOpen.set(open)}
          viewport={props.viewport}
          scrollSource={props.scrollSource}
        />
      </If>
    </>
  )
  // 聚光灯聚焦：不给整行涂底色，而是让其余行柔和压暗退隐，只照亮目标气泡 / 卡片本身。
  // 整行包在 ContextMenu 里：桌面右键 / 触屏长按出的就是「更多」扇钮那份菜单。
  return (
    <MessageActionMenu
      open={() => menuOpen()}
      onOpenChange={(open) => menuOpen.set(open)}
      actions={menuActions}
      style={{ zIndex: fanOpen() ? 40 : !!m().sticker ? 20 : undefined }}
      trigger={
        <View
          ref={(node) => {
            rowNode = node
            props.registerRow?.(m().id, node)
          }}
          role={selecting() ? "button" : undefined}
          accessibilityLabel={selecting() ? (selected() ? t("msg.deselectA11y") : t("msg.selectA11y")) : undefined}
          onPress={selecting() ? () => props.onToggleSelect?.(m().id) : undefined}
          style={{
            width: "100%",
            minWidth: 0,
            position: "relative",
            zIndex: fanOpen() ? 40 : !!m().sticker ? 20 : focused() ? 2 : 0,
            opacity: dimmed() ? SPOTLIGHT_DIM_OPACITY : 1,
            flexDirection: "row",
            alignItems: "center",
            gap: selecting() ? 10 : 0,
            borderRadius: selecting() ? 14 : 0,
            paddingHorizontal: selecting() ? 6 : 0,
            paddingVertical: selecting() ? 2 : 0,
            backgroundColor: selecting() && selected() ? "rgba(4,133,247,0.08)" : "transparent",
            transitionProperty: "opacity",
            transitionDuration: TDuration.medium,
            transitionTimingFunction: TCssEase.smoothOut,
          }}
        >
          <If when={selecting()}>
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                flexShrink: 0,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: selected() ? T.accent : "#FFFFFF",
                borderWidth: selected() ? 0 : 1.5,
                borderColor: "rgba(0,0,0,0.22)",
              }}
            >
              <If when={selected()}>
                <Icons name="check" size={13} strokeWidth={2.5} color={T.accentFg} />
              </If>
            </View>
          </If>
          <DustDissolve
            active={deleting}
            progress={dustProgress}
            maxSampleOffset={120}
            style={{ flex: 1, minWidth: 0, pointerEvents: selecting() || deleting() ? "none" : "auto" }}
          >
            {body}
          </DustDissolve>
        </View>
      }
    />
  )
}

/** 全会话共享的行布局计算：把 N 条消息 × 5 次 `windowSize()` 订阅收敛成 2 个共享 computed。 */
const sharedUserRowLayout = computed(() => messageRowLayout("user", windowSize().width))
const sharedBotRowLayout = computed(() => messageRowLayout("bot", windowSize().width))

function UserView(props: {
  m: () => Extract<Message, { kind: "user" }>
  a: Actions
  /** 点引用 chip 跳回被引消息（会话页提供；预览等调用点没有）。 */
  onJumpQuote?: (id: string) => void
  /** 聚光灯聚焦态（历史跳回 / 引用跳回落点）。 */
  spotlight?: () => boolean
  /** 扇面展开态回传，外层行据此抬 zIndex。 */
  onFanOpenChange?: (open: boolean) => void
  viewport?: () => ActionFanViewport | null
  scrollSource?: ActionFanScrollSource
  paneWidth?: () => number
}) {
  const reveal = createMetaReveal()
  const fanOpen = signal(false)
  const layout = props.paneWidth
    ? computed(() => messageRowLayout("user", props.paneWidth!()))
    : sharedUserRowLayout
  const sentAt = props.m().sentAt
  const isFresh = sentAt === undefined || Date.now() - sentAt < 4000
  const enter = isFresh ? bubbleEnterMotion("right") : null
  // 编辑换文的脉冲：正文原地替换时整颗气泡轻沉一下再回弹（新内容随淡入出现）。
  let seenId = props.m().id
  let seenEditedAt = props.m().editedAt ?? 0
  const editSwapOpacity = createAnimatedValue(1)
  const editSwapScale = createAnimatedValue(1)
  const spotlightScale = createSpotlightPulse(props.spotlight)
  effect(() => {
    const id = props.m().id
    const at = props.m().editedAt ?? 0
    if (id !== seenId) {
      seenId = id
      seenEditedAt = at
      fanOpen.set(false)
      props.onFanOpenChange?.(false)
      return
    }
    if (!at || at === seenEditedAt) return
    seenEditedAt = at
    if (reduceMotion()) return
    void editSwapOpacity.keyframes([1, 0.25, 1], { duration: 380, easing: EASE_ARRIVAL })
    void editSwapScale.keyframes([1, 0.965, 1], { duration: 380, easing: EASE_ARRIVAL })
  })
  return (
    // 外层列挂悬停（悬停范围含行下时间）；操作列与气泡垂直居中——时间移到
    // 行外之后，行的交叉轴高度就是气泡本身，按钮不再贴顶（2026-11-15 人工报）。
    <View
      onMouseEnter={reveal.onMouseEnter}
      onMouseLeave={reveal.onMouseLeave}
      style={[{ width: "100%", gap: 2, zIndex: fanOpen() || !!props.m().sticker ? 20 : undefined }, enter?.style ?? {}]}
    >
      <View
        style={{
          width: "100%",
          flexDirection: layout().rowDirection,
          justifyContent: layout().rowJustify,
          alignItems: "center",
        }}
      >
        <View style={{ maxWidth: layout().bubbleMaxWidth, minWidth: layout().bubbleMinWidth, flexShrink: 1, alignItems: "flex-end", paddingRight: 8 }}>
          {/* 相对包壳：iMessage 弧尾与贴纸是气泡的兄弟节点，不被气泡 overflow 裁切。
              操作钮 = ActionNode 扇（2026-11-15 人工指示）：悬停沿左上角弧线展开
              （触屏常开），不再有常驻操作侧栏。 */}
          <View style={{ position: "relative", maxWidth: "100%", minWidth: 0, flexShrink: 1 }}>
            <ActionFan
              corner="tl"
              layout="fan"
              viewport={props.viewport}
              scrollSource={props.scrollSource}
              onOpenChange={(open) => {
                fanOpen.set(open)
                props.onFanOpenChange?.(open)
              }}
              acts={[
                {
                  id: "copy",
                  label: t("msg.copy"),
                  node: (close, setPinned) => (
                    <FanCopy text={() => props.m().text} close={close} setPinned={setPinned} />
                  ),
                },
                {
                  id: "edit",
                  label: t("common.edit"),
                  node: (close) => (
                    <ActionFanButton
                      label={() => t("common.edit")}
                      icon="pencil"
                      onPress={() => {
                        props.a.edit(props.m().id, props.m().text)
                        setTimeout(close, 200)
                      }}
                    />
                  ),
                },
                {
                  id: "quote",
                  label: t("msg.quote"),
                  node: (close) => (
                    <ActionFanButton
                      label={() => t("msg.quote")}
                      icon="reply"
                      onPress={() => {
                        props.a.quote?.(props.m().id)
                        setTimeout(close, 200)
                      }}
                    />
                  ),
                },
                ...(props.a.startSelect
                  ? [
                      {
                        id: "select",
                        label: t("msg.multiSelect"),
                        node: (close: () => void) => (
                          <ActionFanButton
                            label={() => t("msg.multiSelect")}
                            icon="list-checks"
                            onPress={() => {
                              props.a.startSelect?.(props.m().id)
                              setTimeout(close, 120)
                            }}
                          />
                        ),
                      },
                    ]
                  : []),
                ...(props.a.remove
                  ? [
                      {
                        id: "delete",
                        label: t("common.delete"),
                        node: (close: () => void) => (
                          <ActionFanButton
                            label={() => t("common.delete")}
                            icon="trash"
                            color={() => "#D14343"}
                            onPress={() => {
                              props.a.remove?.(props.m().id)
                              setTimeout(close, 120)
                            }}
                          />
                        ),
                      },
                    ]
                  : []),
              ]}
            >
            <If when={!!props.m().text}>
              <View
                style={{
                  position: "relative",
                  maxWidth: "100%",
                  minWidth: 0,
                  flexShrink: 1,
                  opacity: editSwapOpacity,
                  transform: [{ scale: editSwapScale }, { scale: spotlightScale }],
                }}
              >
                <BubbleTail side="right" color={() => T.accent} />
                <View
                  style={{
                    maxWidth: "100%",
                    minWidth: 0,
                    flexShrink: 1,
                    overflow: "hidden",
                    borderRadius: 18,
                    // 用户气泡 = 套件 accent 蓝（映射自 --stage-accent）。
                    backgroundColor: T.accent,
                    paddingHorizontal: 14,
                    paddingVertical: 9,
                    boxShadow: props.spotlight?.() ? SPOTLIGHT_USER_SHADOW : undefined,
                    transitionProperty: "shadow",
                    transitionDuration: TDuration.medium,
                    transitionTimingFunction: TCssEase.smoothOut,
                  }}
                >
                  {/* 引用 chip：发送时正文带同一份 blockquote（给 CLI 看出处），气泡里
                      把它掐掉换成可点的引用条——点按跳回被引消息。掐头与拼头走同一个
                      quotePrefix，前后必然咬合；手改过正文的（对不上）原样显示。 */}
                  <If when={props.m().quote}>
                    <View
                      role="button"
                      accessibilityLabel={t("msg.quoteJumpA11y", { who: props.m().quote!.who })}
                      onPress={() => props.onJumpQuote?.(props.m().quote!.id)}
                      style={{
                        alignSelf: "stretch",
                        borderRadius: 12,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        marginBottom: 7,
                        backgroundColor: "rgba(255,255,255,0.22)",
                        cursor: "pointer",
                      }}
                      hoverStyle={{ backgroundColor: "rgba(255,255,255,0.32)" }}
                      activeStyle={{ transform: [{ scale: 0.98 }] }}
                    >
                      <Text style={{ fontSize: 12, lineHeight: 16, fontWeight: "600", color: "rgba(255,255,255,0.92)" }}>
                        {t("msg.quoteWho", { who: props.m().quote!.who })}
                      </Text>
                      <Text style={{ fontSize: 12, lineHeight: 16, numberOfLines: 1, color: "rgba(255,255,255,0.75)" }}>
                        {props.m().quote!.text.split("\n").find((l) => l.trim() !== "") ?? ""}
                      </Text>
                    </View>
                  </If>
                  <Text
                    style={{
                      fontSize: 15 * fontScale(),
                      lineHeight: 22 * fontScale(),
                      color: T.accentFg,
                      maxWidth: "100%",
                      minWidth: 0,
                      flexShrink: 1,
                    }}
                  >
                    {stripQuotePrefix(props.m().text, props.m().quote)}
                  </Text>
                </View>
                <MessageSticker
                  sticker={() => props.m().sticker}
                  onRemove={() => props.a.stick(props.m().id, null)}
                />
              </View>
            </If>
            </ActionFan>
          </View>
        </View>
      </View>
      <MsgTime at={() => props.m().sentAt} opacity={reveal.opacity} align={layout().metaAlign} />
    </View>
  )
}

function SystemView(props: {
  m: () => Extract<Message, { kind: "system" }>
  bot: () => Bot
  a: Actions
  spotlight?: () => boolean
}) {
  const spotlightScale = createSpotlightPulse(props.spotlight)
  return (
    <View
      style={{
        width: "100%",
        paddingVertical: 8,
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
      }}
    >
      <View
        style={{
          maxWidth: "100%",
          borderRadius: 999,
          backgroundColor: "rgba(0,0,0,0.04)",
          paddingHorizontal: 12,
          paddingVertical: 4,
          transform: [{ scale: spotlightScale }],
          boxShadow: props.spotlight?.() ? SPOTLIGHT_CARD_SHADOW : undefined,
          transitionProperty: "shadow",
          transitionDuration: TDuration.medium,
          transitionTimingFunction: TCssEase.smoothOut,
        }}
      >
        <Text
          style={{
            fontSize: 12.5 * fontScale(),
            color: "rgba(0,0,0,0.45)",
            maxWidth: "100%",
            textAlign: "center",
          }}
        >
          {props.m().text}
        </Text>
      </View>
      <If when={!!props.m().retry}>
        <MetaAction
          label={() => t("common.retry")}
          icon="rotate-ccw"
          color={() => "#2F6BEA"}
          onPress={() => {
            const r = props.m().retry
            if (r) props.a.retry?.(props.bot().id, r.text)
          }}
        />
      </If>
    </View>
  )
}

/** 气泡「更多」扇钮：用 KitPopover 锚定在按钮自身位置弹出菜单（不再借整行 ContextMenu，避免弹窗飘到行首）。 */
function MoreMenuButton(props: {
  actions: () => MessageMenuAction[]
  onOpenChange?: (open: boolean) => void
}) {
  /** 菜单开合走 uisdk 的 popup 行为。 */
  const popup = createPopup({ onOpenChange: (next) => props.onOpenChange?.(next) })
  const anchor = signal<ViewRef | null>(null)
  const entries = (): MenuEntry[] =>
    props.actions().flatMap((a) => [
      ...(a.separated ? [{ label: "", separator: true } as MenuEntry] : []),
      { label: a.label, icon: a.icon, danger: a.danger },
    ])
  return (
    <View ref={(node) => anchor.set(node)} style={{ flexDirection: "row" }}>
      <ActionFanButton
        label={() => t("msg.more")}
        icon="ellipsis"
        onPress={popup.toggle}
      />
      <KitPopover
        open={popup.open}
        anchor={() => anchor()}
        width={176}
        placement="bottom"
        align="end"
        offset={6}
        onClose={() => popup.setOpen(false)}
      >
        <MenuBody
          width={176}
          items={entries()}
          picked={() => ""}
          onPick={(label) => {
            const act = props.actions().find((a) => a.label === label)
            popup.setOpen(false)
            act?.onSelect()
          }}
        />
      </KitPopover>
    </View>
  )
}

function BotView(props: {
  m: () => Extract<Message, { kind: "bot" }>
  bot: () => Bot
  a: Actions
  spotlight?: () => boolean
  /** 「更多」扇钮菜单项（与右键 ContextMenu 共用同一份动作表）。 */
  menuActions?: () => MessageMenuAction[]
  /** 扇面展开态回传，外层行据此抬 zIndex。 */
  onFanOpenChange?: (open: boolean) => void
  viewport?: () => ActionFanViewport | null
  scrollSource?: ActionFanScrollSource
  paneWidth?: () => number
}) {
  const reveal = createMetaReveal()
  const layout = props.paneWidth
    ? computed(() => messageRowLayout("bot", props.paneWidth!()))
    : sharedBotRowLayout
  const sentAt = props.m().sentAt
  const isFresh = sentAt === undefined || Date.now() - sentAt < 4000
  const enter = isFresh ? bubbleEnterMotion("left") : null
  const spotlightScale = createSpotlightPulse(props.spotlight)
  const fanOpen = signal(false)
  // 选择器里刚点下的一颗（飞行起点）：贴贴纸钮与角上贴纸是兄弟节点，经它传递。
  const pickFlight = signal<StickerPick | null>(null)
  const stickerPickerOpen = signal(false)
  const moreMenuOpen = signal(false)
  let seenId = props.m().id
  effect(() => {
    const id = props.m().id
    if (id === seenId) return
    seenId = id
    fanOpen.set(false)
    stickerPickerOpen.set(false)
    moreMenuOpen.set(false)
    pickFlight.set(null)
    props.onFanOpenChange?.(false)
  })
  /** 扇上的操作：贴纸 / 复制 / 引用 / 更多；重新生成、多选、删除都收进「更多」
   *  菜单（右键整行同一份）。弧上颗数在挂载时固定（ActionFan 按 acts.length 排弧）。 */
  const botFanActs = (): ActionFanAct[] => {
    const acts: ActionFanAct[] = [
      {
        id: "stick",
        label: t("msg.sticker"),
        pinned: () => stickerPickerOpen(),
        node: (close, setPinned) => (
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
              close()
              // 再点同一颗 = 撕下：不飞，直接交给 stick(null)。
              if (props.m().sticker?.e === emoji) {
                props.a.stick(props.m().id, null)
                return
              }
              pickFlight.set(origin ?? null)
              props.a.stick(props.m().id, emoji)
            }}
          />
        ),
      },
      {
        id: "copy",
        label: t("msg.copy"),
        node: (close, setPinned) => (
          <FanCopy text={() => props.m().text} close={close} setPinned={setPinned} />
        ),
      },
      {
        id: "quote",
        label: t("msg.quote"),
        node: (close) => (
          <ActionFanButton
            label={() => t("msg.quote")}
            icon="reply"
            onPress={() => {
              props.a.quote?.(props.m().id)
              setTimeout(close, 200)
            }}
          />
        ),
      },
    ]
    // 扇上不再直接放重新生成 / 多选 / 删除：一颗「更多」锚定自身弹出菜单。
    if (props.menuActions && props.menuActions().length > 0) {
      acts.push({
        id: "more",
        label: t("msg.more"),
        pinned: () => moreMenuOpen(),
        node: (_close, setPinned) => (
          <MoreMenuButton
            actions={props.menuActions!}
            onOpenChange={(isOpen) => {
              moreMenuOpen.set(isOpen)
              setPinned?.(isOpen)
            }}
          />
        ),
      })
    }
    return acts
  }

  return (
    // 有贴纸的行抬高：贴纸探出气泡下缘 34%，不抬就被下一行盖住——下半截点不到、看着像被裁掉。
    <View style={[{ width: "100%", minWidth: 0, alignItems: "flex-start", gap: 6, zIndex: fanOpen() || !!props.m().sticker ? 20 : undefined }, enter?.style ?? {}]}>
    {/* 悬停挂在外层列（范围含行下时间）；操作列与气泡垂直居中——时间移到
        行外之后，行的交叉轴高度就是气泡本身，按钮不再贴顶（2026-11-15 人工报）。 */}
    <View
      onMouseEnter={reveal.onMouseEnter}
      onMouseLeave={reveal.onMouseLeave}
      style={{ width: "100%", gap: 2 }}
    >
      <View
        style={{
          width: "100%",
          flexDirection: layout().rowDirection,
          justifyContent: layout().rowJustify,
          alignItems: "center",
        }}
      >
        <View style={{ maxWidth: layout().bubbleMaxWidth, minWidth: layout().bubbleMinWidth, flexShrink: 1, alignItems: "flex-start", paddingLeft: 8 }}>
          {/* 相对包壳：iMessage 弧尾与贴纸是气泡的兄弟节点，不被气泡 overflow 裁切 */}
          <View style={{ position: "relative", width: "100%", maxWidth: "100%", minWidth: 0, flexShrink: 1 }}>
          {/* 操作钮 = ActionFan 圆角弧线展开（fan 布局）；贴贴纸的选择器仍锚在按钮上。 */}
          <ActionFan
            corner="tr"
            layout="fan"
            acts={botFanActs()}
            viewport={props.viewport}
            scrollSource={props.scrollSource}
            onOpenChange={(open) => {
              fanOpen.set(open)
              props.onFanOpenChange?.(open)
            }}
          >
          <View
            style={{
              position: "relative",
              width: "100%",
              maxWidth: "100%",
              minWidth: 0,
              flexShrink: 1,
              transform: [{ scale: spotlightScale }],
            }}
          >
            <BubbleTail side="left" color={voiceBubbleBg} />
            <View
              style={{
                // 宽度必须由父列给定：Markdown TextView 没有固有宽度，只给
                // maxWidth / minWidth 会让「气泡按内容、内容按气泡」互相等待，
                // 长回复被压成极窄一条（2026-11-10 人工报）。父列已有 78% / 620
                // 封顶，这里占满即可；CoreText 也只有在确定宽度下才硬断长 URL。
                width: "100%",
                maxWidth: "100%",
                minWidth: 0,
                flexShrink: 1,
                overflow: "hidden",
                borderRadius: 18,
                backgroundColor: voiceBubbleBg(),
                paddingHorizontal: 14,
                paddingVertical: 9,
                boxShadow: props.spotlight?.() ? SPOTLIGHT_CARD_SHADOW : undefined,
                transitionProperty: "shadow",
                transitionDuration: TDuration.medium,
                transitionTimingFunction: TCssEase.smoothOut,
              }}
            >
              <Markdown
                markdown={props.m().text}
                selectable
                links="open"
                fontSize={15 * fontScale()}
                lineHeight={22 * fontScale()}
                color={T.foreground}
                style={{ maxWidth: "100%", minWidth: 0, flexShrink: 1 }}
              />
            </View>
            <MessageSticker
              sticker={() => props.m().sticker}
              onRemove={() => props.a.stick(props.m().id, null)}
              pick={pickFlight}
            />
          </View>
          </ActionFan>
          </View>
        </View>
      </View>
      <MsgTime at={() => props.m().sentAt} opacity={reveal.opacity} align={layout().metaAlign} />
    </View>
    <A2UISurfacesForMessage
      botId={() => props.bot().id}
      sourceMessageId={() => props.m().id}
      taskId={() => props.m().taskId}
      onRendererEvent={sendA2UIRendererEvent}
      onOpenExternal={openExternal}
    />
    </View>
  )
}
