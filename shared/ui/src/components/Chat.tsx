// Chat —— 单个 bot 的会话页：头部 / 消息流 / Composer（输入 + 附件 + 录音条）。
//
// 平台差异（编号见 COMPAT.md）：
// - 输入用 `<Input multiline>`（NSH 的原生输入，自动换行与键盘行为由系统给，C-4）。
// - 自动增高有原生行为，无 `scrollHeight` 可读（C-4）。
// - 滚到底用 `ref.scrollToEnd()`，不是 `scrollTo({top: scrollHeight})`。
// - 录音波形 40 根按相位错开的原生 keyframes（C-3：呼吸感，不是均匀脉动）。
// - Composer 的「添加」菜单是画廊 KitPopover 等宽能力面板（C-8 已解除：点外部 / ESC 收起）。

import { Input } from "nsh/base"
import {
  Image,
  List,
  Text,
  View,
  colorScheme,
  announce,
  computed,
  createAnimatedValue,
  createMotion,
  effect,
  keymap,
  reduceMotion,
  signal,
  windowSize,
  type InputRef,
  type JSX,
  type ListRef,
  type ViewRef,
} from "nsh"
import { mergedCardFence, type Bot, type Message } from "../data"
import { surfacesForMessage } from "../a2ui/store"
import { KitPopover, StyledButton, T } from "../../../components/src/kit/kit"
import { createPopup } from "../../../uisdk/src"
import { Alert } from "../../../components/src/kit/kit-feedback"
import { AlertDialog } from "../../../components/src/kit/kit-overlays"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import {
  bridgeStatus,
  compactChatContext,
  liveApprovalMode,
  liveApprovals,
  liveTasks,
  refreshApprovalMode,
  requestUsageDaily,
  setApprovalMode,
  usageDaily,
  type TaskActivity,
} from "../bridge"
import { parseCliTaskTitle } from "./Tasks"
import ContextMeter from "./ContextMeter"
import { toolMeta } from "./trace-rows"
import { dayDividerLabel, sameLocalDay } from "../message-layout"
import { STATUS, fontScale } from "../theme"
import {
  FOCUS_RING,
  MOTION_FEEDBACK,
  SPRING_SNAPPY,
  TCssEase,
  TDuration,
  TEase,
  createExitPresence,
} from "../../../components/src/kit/motion"
import { BubbleTail, FloatingBubbleRow, StreamWord, VoiceBeam, VoiceMicButton, createVoiceController, voiceBubbleBg } from "../../../components/src/kit/kit-voice"
import { Icons, type IconsName } from "../../../components/src/Icons"
import Avatar from "./Avatar"
import WorkspacePicker, {
  clearWorkspaceError,
  pickWorkspace,
  refreshWorkspace,
  setWorkspace,
  workspaceErrorOf,
  workspaceFolderColor,
  workspaceFolderName,
  workspaceOf,
} from "./WorkspacePicker"
import { Spinner } from "./Spinner"
import MessageView, { TypingBubble, WorkingStatus, type Actions } from "./Messages"
import { appIcon } from "../asset-registry"
import { IM_PROVIDERS, imProvidersForBot } from "../im-providers"
import { getItem, setItem } from "../store"

export interface QueuedItem {
  id: string
  taskId?: string
  botId?: string
  text: string
  status: "queued" | "running"
}
/** 当前正在执行的 CLI 任务（输入框为空时发送键变成「停止」）。 */
export interface RunningTask {
  taskId: string
  text: string
  state: "queued" | "running"
}

/** 会话草稿：按助理保留输入框文字（2026-11-17）。Composer 在切会话 / 切页时
 *  整个子树卸载，局部 text 信号会没——写入这份 Map，切回来时回填。
 *  键是 bot id（含群组外的所有助理），值是最后一次输入的内容；发送即清。
 *
 *  这份 Map 还会**落盘**（`pally.drafts`）：关掉应用再打开，没发出去的半句话
 *  还在原处。写入走 `store` 的异步 API，改动按 400ms 防抖合并——每敲一个字都
 *  落一次盘既慢又没必要。启动时 `hydrateDrafts()` 读回存量，读到之前先渲染
 *  空框（同 App 的 onboarded 口径），读到后若输入框仍是空且没被用户动过才回填。 */
const COMPOSER_DRAFTS = new Map<string, string>()
const DRAFTS_KEY = "pally.drafts"
const DRAFT_PERSIST_MS = 400

/** 草稿落盘的防抖句柄与「用户是否已在本会话动过输入框」标记。 */
let draftTimer: ReturnType<typeof setTimeout> | null = null
let draftsTouched = false
/** 存量是否已读回（读回前不落盘，免得用空 Map 覆盖掉磁盘上的草稿）。 */
let draftsHydrated = false
/** 读回完成的次数：Composer 靠它知道「存量到了、可以回填」。 */
const draftsHydratedAt = signal(0)

/** 草稿 Map → 落盘字符串（纯函数）：空草稿不落，省一条无用记录。 */
export function draftsToPayload(drafts: Map<string, string>): string {
  const obj: Record<string, string> = {}
  for (const [id, text] of drafts) if (text !== "") obj[id] = text
  const payload = JSON.stringify(obj)
  return payload === "{}" ? "" : payload
}

/** 落盘字符串 → 草稿条目（纯函数）：坏数据 / 非字符串值一律丢弃，不抛。
 *  只返回合法条目，合并不清理孤儿条目（助理删了，草稿只是查不到而已）。 */
export function parseDraftsPayload(raw: string | null): [string, string][] {
  if (!raw) return []
  let obj: unknown
  try {
    obj = JSON.parse(raw)
  } catch {
    return []
  }
  if (typeof obj !== "object" || obj === null || Array.isArray(obj)) return []
  const out: [string, string][] = []
  for (const [id, text] of Object.entries(obj as Record<string, unknown>)) {
    if (typeof text === "string" && text !== "") out.push([id, text])
  }
  return out
}

/** 把当前 Map 序列化落盘。 */
function flushDrafts() {
  draftTimer = null
  if (!draftsHydrated) return
  void setItem(DRAFTS_KEY, draftsToPayload(COMPOSER_DRAFTS)).catch(() => {})
}

/** 合并写：改动后 400ms 落一次盘。 */
function scheduleDraftPersist() {
  draftsTouched = true
  if (draftTimer !== null) clearTimeout(draftTimer)
  draftTimer = setTimeout(flushDrafts, DRAFT_PERSIST_MS)
}

/**
 * 启动时读回存量草稿（App 挂载时调一次，幂等）。
 * 读回的是**上次退出时没发出去的文字**；合并时以现场输入为准（读回前已打字的
 * 助理不被覆盖），坏数据静默忽略。
 */
export async function hydrateDrafts(): Promise<void> {
  if (draftsHydrated) return
  let raw: string | null = null
  try {
    raw = await getItem(DRAFTS_KEY)
  } catch {
    raw = null
  }
  draftsHydrated = true
  for (const [id, text] of parseDraftsPayload(raw)) {
    // 用户在读回完成前已经开始打字 → 现场输入优先，不覆盖。
    if (!COMPOSER_DRAFTS.has(id)) COMPOSER_DRAFTS.set(id, text)
  }
  // 通知已挂载的 Composer 回填（读回晚于首帧时靠这一步）。
  draftsHydratedAt.set(draftsHydratedAt() + 1)
}

/** 发送历史：按助理保留已发出的正文，↑ 调出上一条（2026-11-17）。
 *  键是 bot id，值是**从旧到新**的正文队列（封顶 20 条：再多就没用了，
 *  而历史窗口不该无限长）。相邻重复只留一条——连按两次发送同一句话
 *  不该在上翻时看到两遍。 */
const SEND_HISTORY = new Map<string, string[]>()
const SEND_HISTORY_REV = signal(0)
const MAX_HISTORY = 20

/** 记一条发送历史（相邻重复不记）。 */
export function pushSendHistory(botId: string, value: string) {
  const trimmed = value.trim()
  if (trimmed === "") return
  const list = SEND_HISTORY.get(botId) ?? []
  if (list[list.length - 1] === trimmed) return
  list.push(trimmed)
  if (list.length > MAX_HISTORY) list.splice(0, list.length - MAX_HISTORY)
  SEND_HISTORY.set(botId, list)
  SEND_HISTORY_REV.update((n) => n + 1)
}

/** 取某个助理的发送历史（复制一份，调用方不能改到内部队列）。 */
export function sendHistory(botId: string): string[] {
  void SEND_HISTORY_REV()
  return [...(SEND_HISTORY.get(botId) ?? [])]
}

const ACTIVE_TASK_STATES = ["queued", "running", "waiting_approval"]

/**
 * 当前助理的头像状态：活动任务优先，否则最近一次任务，都没有 = idle。
 *
 * 一次遍历同时找「最新活动任务」与「最新任务」，不分配过滤数组、不排序。
 * `Chat` 里由 `computed` 缓存；这个函数保持纯函数，便于行为测试与微基准。
 */
export function botStateFromTasks(
  tasks: { title: string; state: string; updated_at?: number }[],
  botId: string,
): string {
  let latest: { title: string; state: string; updated_at?: number } | null = null
  let active: { title: string; state: string; updated_at?: number } | null = null
  for (const task of tasks) {
    if (parseCliTaskTitle(task.title).botId !== botId) continue
    const at = task.updated_at || 0
    if (!latest || at > (latest.updated_at || 0)) latest = task
    if (ACTIVE_TASK_STATES.includes(task.state) && (!active || at > (active.updated_at || 0))) {
      active = task
    }
  }
  return active?.state ?? latest?.state ?? "idle"
}

/** 当前助理正在跑的任务：紧凑态把它显示在名字的位置。 */
export interface BotActivity {
  state: string
  /** 任务标题（已去掉 `bot:<id>:` 前缀）；没有标题时是空串。 */
  title: string
  /** 最近一步活动（CLI `task/list` 的 `activity`）；没有 = null。 */
  step: TaskActivity | null
}

/**
 * 当前助理的活动任务（排队 / 运行 / 等你确认）：最近更新的一条；没有 = null。
 * 与 `botStateFromTasks` 同一归属口径（`bot:<id>:` 前缀），一次遍历不分配数组。
 */
export function botActivityFromTasks(
  tasks: { title: string; state: string; updated_at?: number; activity?: TaskActivity | null }[],
  botId: string,
): BotActivity | null {
  let active: { state: string; title: string; step: TaskActivity | null; updated_at?: number } | null =
    null
  for (const task of tasks) {
    if (!ACTIVE_TASK_STATES.includes(task.state)) continue
    const parsed = parseCliTaskTitle(task.title)
    if (parsed.botId !== botId) continue
    const at = task.updated_at || 0
    if (!active || at > (active.updated_at || 0)) {
      active = {
        state: task.state,
        title: parsed.text,
        step: task.activity ?? null,
        updated_at: task.updated_at,
      }
    }
  }
  return active ? { state: active.state, title: active.title, step: active.step } : null
}

/**
 * 会话里的卡片索引（纯函数）：把消息流里的富卡片与 ready 天气收成一份可跳转
 * 的清单，最新的在前。
 *
 * 为什么需要它：一次长对话会攒下几十张算过的账（房贷、分期、税后工资…），
 * 想回看某一张只能一路往上翻。索引给出一行一条的入口，点行就跳到那张卡
 * （复用引用跳回的 `jumpToMessage`）。
 *
 * 只收 `card` 与 ready 天气——loading / error 天气没有可看的内容；摘要取
 * `preview()`（与侧栏一行摘要同一口径），因此卡片与天气的文案不会两处漂移。
 */
export interface CardIndexEntry {
  /** 消息 id（跳转与去重都用它）。 */
  id: string
  /** 序号（从最新往回数，1 起）：`#12`。 */
  seq: number
  /** 卡片类型（`loan` / `weather` …），给图标与分类用。 */
  kind: string
  /** 合并卡的源围栏名（`debt`+`loan` → `loan`）：搜索按它保持旧围栏名可命中。 */
  alias?: string
  /** 一行摘要（侧栏 preview 同源）。 */
  summary: string
}

export function cardIndex(
  messages: Message[] | undefined,
  previewOf: (m: Message) => string,
): CardIndexEntry[] {
  if (!messages || messages.length === 0) return []
  const out: CardIndexEntry[] = []
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (!m) continue
    if (m.kind === "card") {
      out.push({ id: m.id, seq: out.length + 1, kind: m.card.type, alias: mergedCardFence(m.card), summary: previewOf(m) })
    } else if (m.kind === "weather" && m.state === "ready" && m.data) {
      out.push({ id: m.id, seq: out.length + 1, kind: "weather", summary: previewOf(m) })
    }
  }
  return out
}

/**
 * 消息流尾部的实时状态行：正在执行的具体操作（运行命令…），或「思考中…」。
 * 工具调用结束后模型在思考下一步，所以 `tool_finished` 不给「完成」——直接
 * 进入下一阶段；工具名 → 文案复用执行记录的表（`trace-rows.ts` 的 `toolMeta`），
 * MCP 外部工具归一为「MCP 调用 · server · tool」。等确认时审批卡已在会话里，
 * 状态行让位（返回空串 = 不渲染）。
 */
export function workingStatusLabel(a: BotActivity | null): string {
  if (!a) return ""
  if (a.state === "waiting_approval") return ""
  if (a.state === "queued") return "排队中…"
  const step = a.step
  if (step?.kind === "tool_started" && step.tool) {
    const meta = toolMeta(step.tool)
    const label = meta.sub ? `${meta.title} · ${meta.sub}` : meta.title
    return `${label}…`
  }
  return "思考中…"
}

export function replyAfterWork(
  previousReplyId: string | null,
  latest: Extract<Message, { kind: "bot" }> | null,
  active: boolean,
  taskState: string,
): Extract<Message, { kind: "bot" }> | null {
  if (!latest || latest.id === previousReplyId || (!active && taskState !== "succeeded")) return null
  return latest
}

/** 输入框上方的提示条（编辑 / 引用 / 语音异常）：进入轻微上浮淡入，退出
 *  150ms 淡出略收后再卸载——此前 `<If>` 直接切换，一帧闪没。 */
function BannerSlot(props: { open: () => boolean; children: JSX.Element }) {
  // 离场用临界阻尼弹簧：连点开关被打断时速度连续，不出现「瞬移再重启」。
  const presence = createExitPresence(() => props.open(), { duration: 260 })
  const enter = createMotion({
    enter: {
      keyframes: { opacity: [0, 1], translateY: [4, 0] },
      duration: TDuration.fast,
      easing: TEase.smoothOut,
    },
  })
  let wasExiting = false
  effect(() => {
    if (presence.exiting()) {
      wasExiting = true
      void enter.play({
        keyframes: { opacity: [1, 0], translateY: [0, -2] },
        spring: SPRING_SNAPPY,
      })
    } else if (wasExiting) {
      wasExiting = false
      void enter.play({
        keyframes: { opacity: [0, 1], translateY: [4, 0] },
        duration: TDuration.fast,
        easing: TEase.smoothOut,
      })
    }
  })
  return (
    <If when={presence.mounted()}>
      <View style={[{ alignSelf: "stretch" }, enter.style]}>{props.children}</View>
    </If>
  )
}

/** 输入框与「+」浮层共用同一道阴影，避免菜单像另一套卡片。 */
const COMPOSER_PANEL_SHADOW =
  "0 1px 2px rgba(0,0,0,.04), 0 12px 32px -14px rgba(0,0,0,.18)"

type ComposerCapabilityId =
  | "web-search"
  | "plan"
  | "schedule"
  | "mail"
  | "calendar"
  | "health"
  | "location"
  | "connector"

interface ComposerCapability {
  id: ComposerCapabilityId
  label: string
  desc: string
  icon: IconsName
  color: string
  promptPrefix: string
}

/** 「+」能力菜单条目：严格对齐 Pally 真实可用能力（不放未实现的文件上传/绘图入口）。 */
const COMPOSER_CAPABILITIES: ComposerCapability[] = [
  {
    id: "web-search",
    label: "网页搜索",
    desc: "查找实时新闻与网页信息",
    icon: "globe",
    color: "#0EA5E9",
    promptPrefix: "[使用网页搜索]",
  },
  {
    id: "plan",
    label: "先制定计划",
    desc: "拆解步骤并在确认后执行",
    icon: "list-checks",
    color: "#8B5CF6",
    promptPrefix: "[先制定计划并确认后再执行]",
  },
  {
    id: "schedule",
    label: "定时运行",
    desc: "安排按周期自动执行的任务",
    icon: "clock",
    color: "#F59E0B",
    promptPrefix: "[创建定时运行任务]",
  },
  {
    id: "mail",
    label: "查看邮件",
    desc: "查询、总结或整理收件箱邮件",
    icon: "mail",
    color: "#3B82F6",
    promptPrefix: "[结合邮件处理]",
  },
  {
    id: "calendar",
    label: "日程与提醒",
    desc: "查看日程安排或创建提醒事项",
    icon: "calendar",
    color: "#F97316",
    promptPrefix: "[结合日程与提醒事项处理]",
  },
  {
    id: "health",
    label: "健康",
    desc: "关联并探索你的健康数据",
    icon: "heart",
    color: "#EF4444",
    promptPrefix: "[结合健康数据分析]",
  },
  {
    id: "location",
    label: "当前位置",
    desc: "结合所在城市与周边信息作答",
    icon: "map-pin",
    color: "#10B981",
    promptPrefix: "[结合当前位置信息]",
  },
  {
    id: "connector",
    label: "连接应用",
    desc: "接入本机或外部服务与工具",
    icon: "plug",
    color: "#6366F1",
    promptPrefix: "[连接或使用外部应用]",
  },
]

const COMPOSER_CAPABILITY_MAP: Record<ComposerCapabilityId, ComposerCapability> = Object.fromEntries(
  COMPOSER_CAPABILITIES.map((item) => [item.id, item]),
) as Record<ComposerCapabilityId, ComposerCapability>

/** `#RRGGBB` → rgba 字符串（芯片浅底用）。 */
function chipRgb(hex: string): { r: number; g: number; b: number } {
  const n = parseInt(hex.slice(1), 16)
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}

/** 深色外观下把芯片主色往亮里调一档（与 kit 深色 soft 色的口径一致）。 */
function chipColorForDark(hex: string): string {
  const { r, g, b } = chipRgb(hex)
  const lift = (v: number) => Math.round(v + (255 - v) * 0.32)
  return `rgb(${lift(r)}, ${lift(g)}, ${lift(b)})`
}

function Composer(props: {
  bot: () => Bot
  enterToSend: () => boolean
  /** 发送即直发；任务在跑时由 CLI 评估插入时机（2026-11-15 人工指示：
   *  不再有队列 / 引导模式 UI）。 */
  onSend: (text: string) => void
  /** 「编辑消息」的回填草稿：nonce 变化时把正文放进输入框一次。 */
  draft?: () => { text: string; nonce: number } | null
  /** 正在编辑已发送消息：提示条常驻，发送 = 原地更新该条（App 决定）。 */
  editing?: () => boolean
  /** 取消编辑（✕）：只退编辑态，输入框文字保留。 */
  onCancelEdit?: () => void
  /** 「引用消息」的头（App 持有）：非空时输入框上方挂引用条，发送时随正文发给助理。 */
  quote?: () => { who: string; at?: number; text: string } | null
  /** 取消引用（✕）。 */
  onCancelQuote?: () => void
  /** 任务在跑且输入框为空时，发送键变成停止（不再单独占一行）。 */
  runningTask?: () => RunningTask | null
  onStopTask?: (taskId: string) => void
  /** 灰色幽灵补全提示（输入框为空时显示，按 Tab 或点提示胶囊补全进输入框）。 */
  ghostSuggestion?: () => string | null
  /** 语音体验预设文本（非空时高亮语音按钮，点开自动生成该语音转写）。 */
  voiceDemoPrompt?: () => string | null
  /** 语音转写完成后直接发送（新手引导语音体验用）。 */
  voiceAutoSend?: () => boolean
  /** 引导渐进解锁控制：未教到的功能锁定不可操作（正常会话缺省全部开放）。 */
  composerLocks?: () => {
    textEnabled: boolean
    voiceEnabled: boolean
    addEnabled: boolean
    lockedPlaceholder?: string | null
  }
  /** 顶栏「发送历史」回填草稿（nonce 变化时回填并聚焦输入框）。 */
  historyPick?: () => { text: string; nonce: number } | null
}) {
  const textEnabled = () => props.composerLocks?.().textEnabled ?? true
  const voiceEnabled = () => props.composerLocks?.().voiceEnabled ?? true
  const addEnabled = () => props.composerLocks?.().addEnabled ?? true
  const lockedPlaceholder = () => props.composerLocks?.().lockedPlaceholder ?? null
  const text = signal(COMPOSER_DRAFTS.get(props.bot().id) ?? "")
  const inputRef = signal<InputRef | null>(null)
  /** 输入区内容高度（由原生 Input 的 onContentSizeChange 给出）。
   *  超过两行半时 Composer 由「按钮夹文字」的单行胶囊换成「文字在上、按钮在下」：
   *  添加键沉到左下、发送键沉到右下（2026-11-23 人工指示）。0 = 未量到，按单行。 */
  const inputContentH = signal(0)
  const lineH = () => 22 * fontScale()
  /** 文字区最多长到这么多行，再多就在框内滚动（不把输入框顶出屏幕）。 */
  const MAX_INPUT_LINES = 8
  /** 输入框高度跟内容走（原生 Input 不会自己长高，C-4）：至少一行，最多 MAX_INPUT_LINES 行。 */
  const inputH = () => {
    const h = inputContentH()
    if (h <= 0) return undefined
    return Math.min(Math.max(h, lineH()), lineH() * MAX_INPUT_LINES)
  }
  /** 文字已折成多行（芯片据此对齐首行）。 */
  const inputWrapped = () => inputContentH() > lineH() * 1.5
  /** 布局切换带回差（2026-11-24 修复「超过两行就打不了字」）：
   *  窄布局里内容超过两行半才切到整宽；切过去之后文字变宽、行数变少，
   *  若仍用同一个阈值就会在两种布局间来回跳，Input 反复换位、丢焦点、吞字。
   *  所以整宽布局只在清空、或整宽下回到一行以内时才退回单行胶囊。 */
  const wideLayout = signal(false)
  let wideNow = false
  effect(() => {
    const t = text()
    const h = inputContentH()
    const lh = lineH()
    const next =
      t === "" ? false : t.includes("\n") ? true : wideNow ? h > lh * 1.5 : h > lh * 2.5
    if (next !== wideNow) {
      wideNow = next
      wideLayout.set(next)
    }
  })
  const multiline = () => wideLayout()
  /** 添加菜单开合走 uisdk 的 popup 行为。 */
  const menu = createPopup()
  /** KitPopover 的锚点与实测宽：锚在整个输入框容器上，使浮层与输入框等宽对齐。 */
  const composerAnchor = signal<ViewRef | null>(null)
  const composerW = signal(0)
  /** 已选中的能力小标签（挂在输入框内，发送时拼入指令并清空）。 */
  const activeTags = signal<ComposerCapabilityId[]>([])
  const hasTag = (id: ComposerCapabilityId) => activeTags().includes(id)
  const toggleTag = (id: ComposerCapabilityId) => {
    activeTags.update((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]))
    menu.setOpen(false)
    inputRef()?.focus()
  }
  const removeTag = (id: ComposerCapabilityId) => {
    activeTags.update((list) => list.filter((x) => x !== id))
  }
  const hasComposerTags = () => !!workspaceOf(props.bot().id)?.is_custom || activeTags().length > 0
  /** 项目芯片的颜色：目录名稳定取色，深色外观下提亮以保对比（只影响展示）。 */
  const workspaceChipColor = () => {
    const name = workspaceFolderName(workspaceOf(props.bot().id))
    const raw = workspaceFolderColor(name)
    return colorScheme() === "dark" ? chipColorForDark(raw) : raw
  }
  const workspaceChipBg = () => {
    const c = workspaceChipColor()
    const { r, g, b } = chipRgb(c)
    return colorScheme() === "dark"
      ? `rgba(${r}, ${g}, ${b}, 0.16)`
      : `rgba(${r}, ${g}, ${b}, 0.10)`
  }
  const workspaceChipHoverBg = () => {
    const c = workspaceChipColor()
    const { r, g, b } = chipRgb(c)
    return colorScheme() === "dark"
      ? `rgba(${r}, ${g}, ${b}, 0.26)`
      : `rgba(${r}, ${g}, ${b}, 0.18)`
  }
  /** 输入框文字的唯一写入口：同步进按助理的草稿（空串清除）。
   *  编辑回填 / 快捷短语 / 手打都走这里，切走再回来不丢；改动合并落盘。 */
  const setText = (v: string) => {
    text.set(v)
    const id = props.bot().id
    if (v === "") COMPOSER_DRAFTS.delete(id)
    else COMPOSER_DRAFTS.set(id, v)
    scheduleDraftPersist()
  }

  /** 内联语音控制器：光晕（VoiceBeam）、逐字流式字幕（StreamWord）与声波按钮全部直接在输入框内完成。 */
  const voice = createVoiceController({
    demoText: props.voiceDemoPrompt,
    onComplete: (spoken) => {
      if (props.voiceAutoSend?.()) {
        props.onSend(spoken)
        return
      }
      setText(text() ? `${text()}${spoken}` : spoken)
      inputRef()?.focus()
    },
  })
  effect(() => () => voice.dispose())
  const recording = voice.active

  /** 发送键三态：发送 / 停止任务 / 语音输入（录音中固定显示声波按钮）。 */
  const mode = computed(() => (recording() ? "mic" : text().trim() ? "send" : props.runningTask?.() ? "cancel" : "mic"))
  const SEND_LABEL = { send: "发送", mic: "语音输入", cancel: "停止任务" } as const
  const SEND_ICON = { send: "arrow-up", mic: "mic", cancel: "square" } as const

  // 编辑消息：草稿变了就回填输入框（同一文本重复编辑也能再次触发，靠 nonce）。
  effect(() => {
    const d = props.draft?.()
    if (!d) return
    voice.cancel()
    setText(d.text)
  })

  // 顶栏发送历史选中：回填输入框并聚焦。
  let lastHistoryNonce = 0
  effect(() => {
    const h = props.historyPick?.()
    if (!h || h.nonce === lastHistoryNonce) return
    lastHistoryNonce = h.nonce
    voice.cancel()
    setText(h.text)
    inputRef()?.focus()
  })

  // 切助理：换回那个助理留下的草稿（没有就是空框），清空未发的能力标签并收起菜单。
  effect(() => {
    const id = props.bot().id
    voice.cancel()
    menu.setOpen(false)
    activeTags.set([])
    text.set(COMPOSER_DRAFTS.get(id) ?? "")
  })

  // 落盘草稿读回晚于首帧时回填：只在输入框还空、且用户没动过时填，
  // 免得把已经在打的字冲掉（切助理的 effect 已先跑过一次，这里再补一次）。
  effect(() => {
    const n = draftsHydratedAt()
    if (n === 0 || draftsTouched) return
    const id = props.bot().id
    if (text() !== "") return
    const saved = COMPOSER_DRAFTS.get(id)
    if (saved) text.set(saved)
  })

  const send = () => {
    if (!textEnabled()) return
    if (!text().trim()) return
    const value = text().trim()
    const tags = activeTags()
    const prefix = tags.map((id) => COMPOSER_CAPABILITY_MAP[id].promptPrefix).join(" ")
    props.onSend(prefix ? `${prefix}\n${value}` : value)
    // 记进发送历史：点「历史」能把它调回输入框（发错一句不用手打）。
    pushSendHistory(props.bot().id, value)
    setText("")
    if (tags.length > 0) activeTags.set([])
  }
  const onPressVoice = () => {
    if (!voiceEnabled() && !recording()) return
    menu.setOpen(false)
    voice.tapMic()
  }

  // 幽灵补全：输入框为空、文本输入已解锁且存在预设建议时生效，按 Tab 补全并聚焦输入框。
  const activeGhost = () =>
    textEnabled() && text() === "" && !recording()
      ? (props.ghostSuggestion?.()?.trim() || null)
      : null
  const acceptGhost = () => {
    const suggestion = activeGhost()
    if (!suggestion) return false
    setText(suggestion)
    inputRef()?.focus()
    return true
  }
  effect(() => {
    if (!activeGhost()) return
    return keymap.bind(
      "tab",
      () => {
        acceptGhost()
      },
      { when: "always" },
    )
  })

  // 快捷键：mod+enter 发送。**只在输入框有焦点时生效**——此前用的是
  // `when: "always"`，于是焦点在别处的输入框（提问卡的回答框、侧栏重命名、
  // 卡片一览的搜索框）按 ⌘+Enter 也会把聊天草稿发出去（2026-11-17 修）。
  const focused = signal(false)
  effect(() =>
    keymap.bind(
      "mod+enter",
      () => {
        if (!focused()) return
        send()
      },
      { when: "always" },
    ),
  )

  /** 引用摘要（提示条用）：超 60 字截断。只在 JSX 表达式里调用。 */
  const quoteExcerpt = () => {
    const q = props.quote?.()
    if (!q) return ""
    return q.text.length > 60 ? `${q.text.slice(0, 60)}…` : q.text
  }

  /** 左侧按钮：常态「添加」（展开与输入框等宽的能力浮层），录音中原地切换为「取消语音」。 */
  const addButton = (
    <If
      when={recording()}
      else={
        <StyledButton
          label="添加"
          icon="plus"
          iconOnly
          variant={3}
          size="lg"
          disabled={() => !addEnabled()}
          onPress={() => {
            if (!addEnabled()) return
            menu.toggle()
          }}
        />
      }
    >
      <StyledButton
        label="取消语音输入"
        icon="x"
        iconOnly
        variant={3}
        size="lg"
        onPress={() => voice.cancel()}
      />
    </If>
  )

  /** 已选项目文件夹与能力小标签：和文字排在同一条流里（2026-11-24 人工指示：
   *  不再单独占输入框顶部一行），像行首的词一样挂在文字前面，放不下才折到下一行。
   *  项目芯片不带「项目：」前缀、颜色随目录名稳定取色；随时点 × 移除。 */
  const composerChips = (
    <If when={hasComposerTags()}>
      <>
          <If when={!!workspaceOf(props.bot().id)?.is_custom}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              paddingLeft: 8,
              paddingRight: 4,
              paddingVertical: 4,
              // 与首行文字居中对齐：单行时输入区 40 高、文字居中；折行后首行贴顶。
              marginTop: inputWrapped() ? 0 : 8,
              flexShrink: 0,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: workspaceChipColor(),
              backgroundColor: workspaceChipBg(),
              maxWidth: "100%",
            }}
          >
            <View
              role="button"
              accessibilityLabel={`项目文件夹：${workspaceFolderName(workspaceOf(props.bot().id))}，点击切换`}
              onPress={() => void pickWorkspace(props.bot().id)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                minWidth: 0,
                flexShrink: 1,
                cursor: "pointer",
              }}
            >
              <Icons name="folder-open" size={12} color={workspaceChipColor()} />
              <Text style={{ fontSize: 12, fontWeight: "500", color: workspaceChipColor(), numberOfLines: 1 }}>
                {workspaceFolderName(workspaceOf(props.bot().id))}
              </Text>
            </View>
            <View
              role="button"
              accessibilityLabel="恢复默认工作区"
              onPress={() => void setWorkspace(props.bot().id, null)}
              style={{ padding: 2, borderRadius: 999, cursor: "pointer", ...MOTION_FEEDBACK }}
              hoverStyle={{ backgroundColor: workspaceChipHoverBg() }}
            >
              <Icons name="x" size={11} color={workspaceChipColor()} />
            </View>
          </View>
        </If>
        <Each of={activeTags()} key={(id) => id}>
          {(id) => (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingLeft: 9,
                paddingRight: 5,
                paddingVertical: 4,
                marginTop: inputWrapped() ? 0 : 8,
                flexShrink: 0,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: T.border,
                backgroundColor: T.surfaceSecondary,
              }}
            >
              <Icons
                name={COMPOSER_CAPABILITY_MAP[id()].icon}
                size={12}
                color={COMPOSER_CAPABILITY_MAP[id()].color}
              />
              <Text style={{ fontSize: 12, fontWeight: "500", color: T.foreground }}>
                {COMPOSER_CAPABILITY_MAP[id()].label}
              </Text>
              <View
                role="button"
                accessibilityLabel={`移除 ${COMPOSER_CAPABILITY_MAP[id()].label}`}
                onPress={() => removeTag(id())}
                style={{ padding: 2, borderRadius: 999, cursor: "pointer", ...MOTION_FEEDBACK }}
                hoverStyle={{ backgroundColor: T.defaultHover }}
              >
                <Icons name="x" size={11} color={T.muted} />
              </View>
            </View>
          )}
        </Each>
      </>
    </If>
  )

  /** 中间输入区：项目 / 能力芯片 + 原生 Input（含 Tab 幽灵补全）/ 录音逐字字幕，同一条可折行的流；
   *  多铺一行时吃满整宽。 */
  const inputArea = (
    <View
      style={{
        flex: multiline() ? "none" : 1,
        width: multiline() ? "100%" : undefined,
        minWidth: 0,
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "flex-start",
        columnGap: 6,
        rowGap: 4,
      }}
    >
      {composerChips}
    <View
      style={{
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: 0,
        minWidth: hasComposerTags() ? 140 : 0,
        minHeight: 40,
        justifyContent: "center",
        position: "relative",
      }}
    >
      <If
        when={recording()}
        else={
          <If
            when={textEnabled()}
            else={
              <View style={{ paddingHorizontal: 4, justifyContent: "center", minHeight: 40 }}>
                <Text
                  style={{
                    numberOfLines: 1,
                    fontSize: 14.5 * fontScale(),
                    lineHeight: 22 * fontScale(),
                    color: "rgba(0,0,0,0.34)",
                  }}
                >
                  {lockedPlaceholder() ?? "完成上方引导后即可开始对话…"}
                </Text>
              </View>
            }
          >
          <>
            <Input
              ref={(node) => inputRef.set(node)}
              multiline
              submitBehavior={props.enterToSend() ? "submit" : "newline"}
              value={text()}
              onChange={({ value }: { value: string }) => setText(value)}
              onFocus={() => focused.set(true)}
              onBlur={() => focused.set(false)}
              onContentSizeChange={({ size }) => inputContentH.set(size.height)}
              placeholder={
                activeGhost()
                  ? ""
                  : props.voiceDemoPrompt?.()
                    ? "点击右侧语音按钮试试语音输入…"
                    : `给 ${props.bot().name} 发消息`
              }
              onSubmit={(e: { text: string }) => {
                void e
                send()
              }}
              style={{
                width: "100%",
                height: inputH(),
                backgroundColor: T.surface,
                fontSize: 15.5 * fontScale(),
                lineHeight: 22 * fontScale(),
                textAlignVertical: "center",
                placeholderColor: "rgba(0,0,0,0.35)",
              }}
            />
            {/* 灰色幽灵补全提示：按 Tab 或点击「Tab 补全」即可填入并直接发送 */}
            <If when={!!activeGhost()}>
              <View
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: 0,
                  bottom: 0,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  pointerEvents: "box-none",
                }}
              >
                <Text
                  style={{
                    flexShrink: 1,
                    numberOfLines: 1,
                    fontSize: 15.5 * fontScale(),
                    lineHeight: 22 * fontScale(),
                    color: "rgba(0,0,0,0.34)",
                    pointerEvents: "none",
                  }}
                >
                  {activeGhost() ?? ""}
                </Text>
                <View
                  role="button"
                  accessibilityLabel="按 Tab 补全建议内容"
                  onPress={() => { acceptGhost() }}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: "rgba(0,0,0,0.12)",
                    backgroundColor: "rgba(0,0,0,0.04)",
                    flexShrink: 0,
                  }}
                  hoverStyle={{ backgroundColor: "rgba(0,0,0,0.08)" }}
                  activeStyle={{ transform: [{ scale: 0.96 }] }}
                >
                  <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.52)" }}>
                    {"Tab 补全"}
                  </Text>
                </View>
              </View>
            </If>
          </>
          </If>
        }
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 4,
            paddingVertical: 4,
          }}
        >
          <If when={voice.tokens().length > 0}>
            <View style={{ flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap", alignItems: "center" }}>
              <Each of={voice.tokens()} key={(w, i) => `${i}:${w}`}>
                {(w, i) => (
                  <StreamWord
                    text={/^[一-鿿]$/.test(w()) ? w() : `${w()} `}
                    visible={() => i() < voice.revealedCount()}
                    style={{
                      fontSize: 15.5 * fontScale(),
                      lineHeight: 22 * fontScale(),
                      color: T.foreground,
                    }}
                  />
                )}
              </Each>
            </View>
          </If>
        </View>
      </If>
    </View>
    </View>
  )

  /** 发送键：有字发送 / 跑任务停止 / 空输入或录音中显示 5 根声波条语音按钮。 */
  const sendButton = (
    <If
      when={mode() === "mic"}
      else={
        <StyledButton
          label={() => SEND_LABEL[mode()]}
          icon={() => SEND_ICON[mode()]}
          variant={0}
          iconOnly
          size="lg"
          onPress={() => {
            const m = mode()
            if (m === "send") send()
            else if (m === "cancel") {
              const t = props.runningTask?.()
              if (t) props.onStopTask?.(t.taskId)
            }
          }}
        />
      }
    >
      <View
        style={
          !voiceEnabled() && !recording()
            ? {
                opacity: 0.35,
                pointerEvents: "none",
              }
            : !recording() && props.voiceDemoPrompt?.()
              ? {
                  borderRadius: 999,
                  boxShadow: "0 0 0 2px #0890ff",
                }
              : undefined
        }
      >
        <VoiceMicButton
          live={() => voice.live() || (voiceEnabled() && !recording() && !!props.voiceDemoPrompt?.())}
          loading={() => voice.phase() === "thinking"}
          label={() =>
            voice.phase() === "thinking"
              ? "正在识别"
              : voice.live()
                ? "停止录音"
                : props.voiceDemoPrompt?.()
                  ? "点击体验语音输入"
                  : "语音输入"
          }
          onPress={onPressVoice}
          size={40}
        />
      </View>
    </If>
  )

  return (
    /* 输入框上方的提示栈：与掉线提示同一套 Kit Alert，一律在卡片**外面**
       （2026-11-15 人工指示：提示不挤在输入框里）。 */
    <View style={{ alignSelf: "stretch", gap: 8 }}>
      {/* 编辑态提示：发送会原地更新那条消息而不是新发一条；行尾 ✕ 退出编辑。 */}
      <BannerSlot open={() => !!props.editing?.()}>
        <Alert
          status="accent"
          indicator="pencil"
          title="正在编辑已发送的消息"
          description="发送后原地更新，之后的回复会重新生成"
          width="100%"
          closable
          onClose={() => props.onCancelEdit?.()}
        />
      </BannerSlot>
      {/* 引用态提示：被引消息折成引用头，随下一条消息发给助理；行尾 ✕ 取消引用。 */}
      <BannerSlot open={() => !!props.quote?.()}>
        <Alert
          status="accent"
          indicator="reply"
          title={`引用 ${props.quote?.()?.who ?? ""} 的消息`}
          description={quoteExcerpt()}
          width="100%"
          closable
          onClose={() => props.onCancelQuote?.()}
        />
      </BannerSlot>
      {/* 语音识别异常提示（如系统未授权麦克风或语音识别）：简洁展示、可关闭，不再静默回落模拟文本。 */}
      <BannerSlot open={() => !!voice.error()}>
        <Alert
          status="warning"
          title={voice.error() ?? ""}
          width="100%"
          closable
          onClose={() => voice.clearError()}
        />
      </BannerSlot>
      {/* 切换项目文件夹出错时就地提示，不静默吞掉 CLI 路径安全校验拒绝原因。 */}
      <BannerSlot open={() => workspaceErrorOf(props.bot().id) !== ""}>
        <Alert
          status="warning"
          title="无法切换项目文件夹"
          description={workspaceErrorOf(props.bot().id)}
          width="100%"
          closable
          onClose={() => clearWorkspaceError(props.bot().id)}
        />
      </BannerSlot>
      {/* 统一输入框：锚定与输入框等宽的「+」能力浮层；选中的项目文件夹与能力以小标签挂在输入框顶部。 */}
      <View
        ref={(node) => composerAnchor.set(node)}
        onLayout={({ bounds }) => composerW.set(Math.round(bounds.size.width))}
        style={{ width: "100%" }}
      >
        <VoiceBeam
          level={voice.level}
          processing={voice.processing}
          active={voice.beamOpacity}
          paused={() => !recording()}
          radius={28}
          style={{
            borderWidth: 1,
            borderColor: recording() ? "rgba(4,133,247,0.22)" : "rgba(0,0,0,0.08)",
            backgroundColor: T.surface,
            padding: 8,
            boxShadow: COMPOSER_PANEL_SHADOW,
          }}
        >
          {/* 文字 ≥3 行：整宽输入在上，按钮行在下（添加左下、发送右下）。
              短文本：保持原单行胶囊（添加 | 输入 | 发送）。两分支只挂其中一个，
              Input / 语音态不重建，切换布局不丢焦点。 */}
          <If
            when={multiline()}
            else={
              <View
                style={{
                  flexDirection: "row",
                  alignItems: text().includes("\n") ? "flex-end" : "center",
                  gap: 8,
                }}
              >
                {addButton}
                {inputArea}
                {sendButton}
              </View>
            }
          >
            <View style={{ flexDirection: "column", gap: 8 }}>
              {inputArea}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingHorizontal: 8,
                }}
              >
                {addButton}
                {sendButton}
              </View>
            </View>
          </If>
        </VoiceBeam>
      </View>
      <KitPopover
        open={menu.open}
        anchor={composerAnchor}
        width={() => (composerW() > 0 ? composerW() : undefined)}
        placement="top"
        align="start"
        offset={8}
        onClose={() => menu.setOpen(false)}
      >
        <View
          style={{
            width: "100%",
            borderRadius: 20,
            borderWidth: 1,
            borderColor: T.border,
            backgroundColor: T.surface,
            padding: 6,
            gap: 2,
            boxShadow: COMPOSER_PANEL_SHADOW,
          }}
        >
          {/* 项目文件夹：直接唤起本机目录选择器，选中后以小标签挂入输入框。 */}
          <View
            role="button"
            accessibilityLabel="选择项目文件夹"
            onPress={() => {
              menu.setOpen(false)
              void pickWorkspace(props.bot().id)
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: 12,
              cursor: "pointer",
              ...MOTION_FEEDBACK,
            }}
            hoverStyle={{ backgroundColor: T.surfaceSecondary }}
            activeStyle={{ backgroundColor: T.defaultBg, transform: [{ scale: 0.995 }] }}
            focusStyle={{ boxShadow: FOCUS_RING }}
          >
            <View style={{ width: 20, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <Icons
                name={workspaceOf(props.bot().id)?.is_custom ? "folder-open" : "folder"}
                size={17}
                color={T.foreground}
              />
            </View>
            <Text style={{ fontSize: 14, fontWeight: "500", color: T.foreground, flexShrink: 0 }}>
              {"选择项目文件夹"}
            </Text>
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: 13.5,
                color: T.muted,
                numberOfLines: 1,
              }}
            >
              {workspaceOf(props.bot().id)?.is_custom
                ? `当前：${workspaceFolderName(workspaceOf(props.bot().id))} · 点击切换目录`
                : "绑定本地目录，在项目中开始工作"}
            </Text>
            <If when={!!workspaceOf(props.bot().id)?.is_custom}>
              <Icons name="check" size={14} color={T.accent} />
            </If>
          </View>
          <Each of={COMPOSER_CAPABILITIES} key={(item) => item.id}>
            {(item) => (
              <View
                role="button"
                accessibilityLabel={`${item().label} ${item().desc}`}
                onPress={() => toggleTag(item().id)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderRadius: 12,
                  cursor: "pointer",
                  ...MOTION_FEEDBACK,
                }}
                hoverStyle={{ backgroundColor: T.surfaceSecondary }}
                activeStyle={{ backgroundColor: T.defaultBg, transform: [{ scale: 0.995 }] }}
                focusStyle={{ boxShadow: FOCUS_RING }}
              >
                <View style={{ width: 20, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <Icons name={item().icon} size={17} color={item().color} />
                </View>
                <Text style={{ fontSize: 14, fontWeight: "500", color: T.foreground, flexShrink: 0 }}>
                  {item().label}
                </Text>
                <Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 13.5,
                    color: T.muted,
                    numberOfLines: 1,
                  }}
                >
                  {item().desc}
                </Text>
                <If when={hasTag(item().id)}>
                  <Icons name="check" size={14} color={item().color} />
                </If>
              </View>
            )}
          </Each>
        </View>
      </KitPopover>
    </View>
  )
}

/** 历史对话条目：合并当前会话里的用户消息（可跳回定位）与本轮发送历史（可回填）。 */
interface HistoryEntry {
  key: string
  text: string
  msgId?: string
  sentAt?: number
}

function historyTimeLabel(sentAt: number | undefined): string {
  if (!sentAt) return ""
  const d = new Date(sentAt)
  const hh = String(d.getHours()).padStart(2, "0")
  const mm = String(d.getMinutes()).padStart(2, "0")
  return `${dayDividerLabel(sentAt, Date.now())} ${hh}:${mm}`
}

/** 历史对话浮层里的单行条目：轻浮于薄雾遮罩之上，错峰渐显。 */
function HistoryVeilRow(props: {
  entry: HistoryEntry
  index: number
  onJump: (msgId: string) => void
  onFill: (text: string) => void
}) {
  const enter = createMotion({
    enter: {
      keyframes: { opacity: [0, 1], translateX: [-8, 0] },
      duration: TDuration.medium,
      easing: TEase.smoothOut,
    },
    delay: Math.min(props.index, 10) * 28,
  })
  const stamp = historyTimeLabel(props.entry.sentAt)
  return (
    <View style={enter.style}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 6,
          paddingHorizontal: 10,
          paddingVertical: 8,
          borderRadius: 14,
          backgroundColor: "transparent",
          ...MOTION_FEEDBACK,
        }}
        hoverStyle={{
          backgroundColor: "rgba(255,255,255,0.72)",
          boxShadow: "0 2px 10px -4px rgba(0,0,0,0.08)",
        }}
      >
        <View
          role="button"
          accessibilityLabel={props.entry.msgId ? `跳到历史对话：${props.entry.text}` : `回填历史消息：${props.entry.text}`}
          onPress={() => {
            if (props.entry.msgId) props.onJump(props.entry.msgId)
            else props.onFill(props.entry.text)
          }}
          style={{
            flex: 1,
            minWidth: 0,
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 10,
            paddingVertical: 2,
            borderRadius: 10,
            ...MOTION_FEEDBACK,
          }}
          activeStyle={{ transform: [{ scale: 0.99 }] }}
          focusStyle={{ boxShadow: FOCUS_RING }}
        >
          <View
            style={{
              width: 5,
              height: 5,
              borderRadius: 999,
              marginTop: 7,
              backgroundColor: "rgba(0,0,0,0.2)",
              flexShrink: 0,
            }}
          />
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <Text
              style={{
                fontSize: 13.5 * fontScale(),
                lineHeight: 19 * fontScale(),
                color: "rgba(0,0,0,0.76)",
                numberOfLines: 2,
              }}
            >
              {props.entry.text}
            </Text>
            <If when={stamp !== ""}>
              <Text style={{ fontSize: 11, lineHeight: 15, color: "rgba(0,0,0,0.34)" }}>
                {stamp}
              </Text>
            </If>
          </View>
        </View>
        <View
          role="button"
          accessibilityLabel="回填到输入框"
          onPress={() => props.onFill(props.entry.text)}
          style={{
            width: 26,
            height: 26,
            borderRadius: 999,
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            ...MOTION_FEEDBACK,
          }}
          hoverStyle={{ backgroundColor: "rgba(0,0,0,0.06)" }}
          activeStyle={{ backgroundColor: "rgba(0,0,0,0.1)", transform: [{ scale: 0.94 }] }}
          focusStyle={{ boxShadow: FOCUS_RING }}
        >
          <Icons name="reply" size={13} color="rgba(0,0,0,0.42)" />
        </View>
      </View>
    </View>
  )
}

/** 若有若无的薄雾历史对话浮层：从侧栏右侧边缘漫出，无硬边框与实底卡片，
 *  点击右侧渐隐区域或按 ESC 轻盈收起；`exiting` 时先播 150ms 淡出与左移再卸载。 */
function HistoryVeil(props: {
  entries: () => HistoryEntry[]
  onClose: () => void
  onJump: (msgId: string) => void
  onFill: (text: string) => void
  /** 离场中：整层随薄雾一起散去，播完由 Chat 卸载。 */
  exiting?: () => boolean
}) {
  const scrimMotion = createMotion({
    enter: {
      keyframes: { opacity: [0, 1] },
      duration: TDuration.slow,
      easing: TEase.smoothOut,
    },
  })
  const columnMotion = createMotion({
    enter: {
      keyframes: { opacity: [0, 1], translateX: [-14, 0] },
      duration: TDuration.slow,
      easing: TEase.smoothOut,
    },
  })
  let wasExiting = false
  effect(() => {
    const exiting = props.exiting?.() ?? false
    if (exiting) {
      wasExiting = true
      void scrimMotion.play({
        keyframes: { opacity: [1, 0] },
        duration: TDuration.quick,
        easing: TEase.smoothOut,
      })
      void columnMotion.play({
        keyframes: { opacity: [1, 0], translateX: [0, -10] },
        duration: TDuration.quick,
        easing: TEase.smoothOut,
      })
    } else if (wasExiting) {
      // 离场途中又被打开：从当前值补播入场，不留在半透明状态。
      wasExiting = false
      void scrimMotion.play({
        keyframes: { opacity: [0, 1] },
        duration: TDuration.slow,
        easing: TEase.smoothOut,
      })
      void columnMotion.play({
        keyframes: { opacity: [0, 1], translateX: [-14, 0] },
        duration: TDuration.slow,
        easing: TEase.smoothOut,
      })
    }
  })

  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 15,
        overflow: "hidden",
      }}
    >
      {/* 渐隐薄雾遮罩：左侧柔和半透明毛玻璃，向右自然消散至全透明；点击即收起。 */}
      <View
        role="button"
        accessibilityLabel="收起历史对话"
        onPress={props.onClose}
        style={[
          {
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            // 渐隐层本身已经遮住历史内容，不再叠全屏 backdrop blur。
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0.78) 220px, rgba(255,255,255,0.34) 400px, rgba(255,255,255,0.06) 620px, rgba(255,255,255,0) 100%)",
          },
          scrimMotion.style,
        ]}
      />

      {/* 轻浮在左侧薄雾之上的历史对话列：无边框、无卡片底，自然浮现。 */}
      <View
        style={[
          {
            position: "absolute",
            top: 56,
            bottom: 0,
            left: 0,
            width: 320,
            maxWidth: "86%",
            flexDirection: "column",
            pointerEvents: "box-none",
          },
          columnMotion.style,
        ]}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 18,
            paddingTop: 8,
            paddingBottom: 10,
          }}
        >
          <Icons name="clock" size={13} color="rgba(0,0,0,0.38)" />
          <Text
            style={{
              fontSize: 12,
              fontWeight: "600",
              letterSpacing: 0.3,
              color: "rgba(0,0,0,0.44)",
            }}
          >
            {props.entries().length > 0 ? `历史对话 · ${props.entries().length}` : "历史对话"}
          </Text>
        </View>

        <If
          when={props.entries().length > 0}
          else={
            <View style={{ paddingHorizontal: 18, paddingTop: 28, gap: 6 }}>
              <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.48)" }}>
                {"暂无历史对话"}
              </Text>
              <Text style={{ fontSize: 12, lineHeight: 18, color: "rgba(0,0,0,0.34)" }}>
                {"发出的消息会浮现在这里，随时定位回看或回填输入框"}
              </Text>
            </View>
          }
        >
          <ScrollShadow
            scrollbar={false}
            style={{ flex: 1, minHeight: 0 }}
            contentStyle={{ paddingHorizontal: 8, paddingBottom: 32, gap: 2 }}
          >
            <Each of={props.entries()} key={(entry) => entry.key}>
              {(entry, index) => (
                <HistoryVeilRow
                  entry={entry()}
                  index={index()}
                  onJump={props.onJump}
                  onFill={props.onFill}
                />
              )}
            </Each>
          </ScrollShadow>
        </If>
      </View>
    </View>
  )
}

/** 消息流的日期分隔行：今天 / 昨天 / M月D日（样式同系统消息胶囊，居中、不抢视觉）。 */
function DayDivider(props: { label: () => string; dimmed?: () => boolean }) {
  return (
    <View
      style={{
        width: "100%",
        paddingVertical: 6,
        alignItems: "center",
        opacity: props.dimmed?.() ? 0.28 : 1,
        transitionProperty: "opacity",
        transitionDuration: TDuration.medium,
        transitionTimingFunction: TCssEase.smoothOut,
      }}
    >
      <View
        style={{
          borderRadius: 999,
          backgroundColor: "rgba(0,0,0,0.04)",
          paddingHorizontal: 12,
          paddingVertical: 4,
        }}
      >
        <Text
          style={{
            fontSize: 12 * fontScale(),
            lineHeight: 17 * fontScale(),
            color: "rgba(0,0,0,0.45)",
          }}
        >
          {props.label()}
        </Text>
      </View>
    </View>
  )
}

/** 「回到底部」浮钮：进场轻微上浮淡入，离场 150ms 缩回淡出——此前 `<If>` 直接
 *  卸载，一帧闪没（2026-11-22 人工指示统一离场口径）。 */
function BackToBottom(props: { bottom: () => number; exiting: () => boolean; onPress: () => void }) {
  const enter = createMotion({
    enter: {
      keyframes: { opacity: [0, 1], translateY: [6, 0], scale: [0.94, 1] },
      duration: TDuration.fast,
      easing: TEase.smoothOut,
    },
  })
  let wasExiting = false
  effect(() => {
    if (props.exiting()) {
      wasExiting = true
      // 连点上滚 / 回到底时用临界阻尼弹簧，中途被打断也不会瞬移。
      void enter.play({
        keyframes: { opacity: [1, 0], translateY: [0, 4], scale: [1, 0.97] },
        spring: SPRING_SNAPPY,
      })
    } else if (wasExiting) {
      // 离场途中又需要它（用户再次上滚）：从当前值补播入场。
      wasExiting = false
      void enter.play({
        keyframes: { opacity: [0, 1], translateY: [6, 0], scale: [0.94, 1] },
        duration: TDuration.fast,
        easing: TEase.smoothOut,
      })
    }
  })
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: props.bottom(),
        paddingHorizontal: 12,
        zIndex: 12,
        pointerEvents: "box-none",
      }}
    >
      <View
        style={{
          maxWidth: 780,
          width: "100%",
          alignSelf: "center",
          alignItems: "center",
          pointerEvents: "box-none",
        }}
      >
        <View
          role="button"
          accessibilityLabel="回到底部"
          onPress={props.onPress}
          style={[
            {
              width: 36,
              height: 36,
              borderRadius: 18,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "#fff",
              boxShadow: "0 4px 14px -4px rgba(0,0,0,0.28), 0 0 0 0.5px rgba(0,0,0,0.08)",
              ...MOTION_FEEDBACK,
            },
            enter.style,
          ]}
          hoverStyle={{ boxShadow: "0 6px 18px -4px rgba(0,0,0,0.34), 0 0 0 0.5px rgba(0,0,0,0.1)" }}
          activeStyle={{ transform: [{ scale: 0.92 }] }}
          focusStyle={{ boxShadow: FOCUS_RING }}
        >
          <Icons name="chevron-down" size={17} color="rgba(0,0,0,0.6)" />
        </View>
      </View>
    </View>
  )
}

export default function Chat(props: {
  /** 数据一律走访问器：值传进来就冻在挂载那一刻（COMPAT C-28）。 */
  bot: () => Bot
  bots: () => Bot[]
  typing: () => boolean
  /** 前台回合在跑（等助理回复）：**纯对话也算**，驱动消息流尾部的三点气泡
   *  （与 `typing` 不同——那个是「有 CLI 任务在跑」，见 App.tsx 的 chatReplying）。 */
  replying?: () => boolean
  /** 本轮回复落字的那些助手消息 id（回执没到 / 没有 = 空数组）。 */
  replyingMessageIds?: () => string[]
  desktop: boolean
  enterToSend: () => boolean
  /** 显隐也走访问器；根节点包 `<If>`（不渲染时子树卸载，与原 `return null` 等价——
   *  组件自身的信号活着，子树里的局部状态（草稿 / 搜索词）会重置）。 */
  visible: () => boolean
  actions: Actions
  /** 移动端左上角返回助理列表（桌面端左栏常驻，不显示此钮）。 */
  onBack?: () => void
  onSend: (text: string) => void
  /** 打开右侧工作面板（App 持有开关）。 */
  onSidePanel: () => void
  /** 右侧面板开着时这枚入口钮自行隐藏（人工指示）。 */
  sideOpen: () => boolean
  /** 当前正在执行的 CLI 任务：发送键在输入框为空时变成「停止」。 */
  runningTask?: () => RunningTask | null
  /** 停止该任务（转发 `cancelTask` 意图）。 */
  onStopTask?: (taskId: string) => void
  /** 「编辑消息」的草稿（App 持有，回填到 Composer）。 */
  draft?: () => { text: string; nonce: number } | null
  /** 正在编辑已发送消息（发送将原地更新而非新增）。 */
  editing?: () => boolean
  /** 取消编辑（输入框文字保留，下次发送走普通新消息）。 */
  onCancelEdit?: () => void
  /** 当前引用（App 决定发送时如何拼接，Composer 只负责展示与取消）。 */
  quote?: () => { who: string; at?: number; text: string } | null
  /** 取消引用。 */
  onCancelQuote?: () => void
  /** 待跳转的消息 id（⌘K 搜到消息点行后由 App 设置）：命中当前会话就定位过去
   *  并短暂着色，消费后 App 清掉；不命中（消息属于别的助理）不动。 */
  pendingJump?: () => string | null
  /** 跳转请求已消费（App 清 pendingJump 用）。 */
  onJumpConsumed?: () => void
  /** 对话式引导模式：复用同一个对话页，顶栏收起导航按钮，消息流内嵌引导卡片。 */
  onboarding?: () => boolean
  /** 引导流内容（直接渲染在消息流内部）。 */
  onboardingContent?: () => JSX.Element
  /** 引导步骤推进计数器：变化时自动滚到底部。 */
  onboardingScrollTick?: () => number
  /** 灰色幽灵补全提示（按 Tab 补全，引导互动教程用）。 */
  ghostSuggestion?: () => string | null
  /** 语音体验预设文本（引导语音教程用）。 */
  voiceDemoPrompt?: () => string | null
  /** 语音转写完成后直接发送（引导语音教程用）。 */
  voiceAutoSend?: () => boolean
  /** 引导渐进解锁控制：未教到的底栏能力锁定不可操作。 */
  composerLocks?: () => {
    textEnabled: boolean
    voiceEnabled: boolean
    addEnabled: boolean
    lockedPlaceholder?: string | null
  }
  /** 一个助理都没有（跳过引导 / 全删光）：主区给空态引导卡，不显示问候气泡。 */
  noBots?: () => boolean
  /** 空态卡上的「创建第一个助理」。 */
  onCreateFirstBot?: () => void
  /** 删除一条或多条消息（本地移除 + 持久化 + 通知 CLI）。 */
  onDeleteMessages?: (ids: string[]) => void
}) {
  const scroller = signal<ListRef | null>(null)
  /** 底栏浮层（40pt 渐变 + 白区）实测高度：消息流底部按它留白，滚到底时最后一条正好停在渐变上沿。 */
  const composerH = signal(144) // 首帧兜底，onLayout 量到后替换
  /** 是否滚在离底部 NEAR_BOTTOM_PX 内（List 的 onScroll 汇报）：离底才弹「回到底部」。 */
  const nearBottom = signal(true)
  /** 浮钮的离场存在性：贴回底部时先播 150ms 缩回再卸载。 */
  const backToBottom = createExitPresence(() => !nearBottom(), { duration: 260 })
  /** List 最近一次汇报的原生内容高 / 视口高（onScroll）：离底判定不再按行高估算。 */
  const NEAR_BOTTOM_PX = 160
  let lastContentH = 0
  let lastViewH = 0
  const updateNearBottom = (y: number) => {
    if (lastContentH <= 0 || lastViewH <= 0) {
      if (!nearBottom()) nearBottom.set(true)
      return
    }
    const max = Math.max(0, lastContentH - lastViewH)
    const near = max - y <= NEAR_BOTTOM_PX
    if (near !== nearBottom()) nearBottom.set(near)
  }
  const flashId = signal<string | null>(null)
  let flashTimer: ReturnType<typeof setTimeout> | null = null
  const clearFlash = () => {
    if (flashTimer !== null) clearTimeout(flashTimer)
    flashTimer = null
    flashId.set(null)
  }
  effect(() => clearFlash)
  const jumpToMessage = (id: string) => {
    const s = scroller()
    if (!s) return
    // 原生 List 虚拟化后行节点可能未挂载；按数据索引滚动，落点比逐行测量更稳。
    const index = streamRows().findIndex((r) => r.kind === "msg" && r.m.id === id)
    if (index < 0) return
    s.scrollToIndex({ index, animated: true, viewPosition: 0.25 })
    if (flashTimer !== null) clearTimeout(flashTimer)
    flashId.set(id)
    flashTimer = setTimeout(() => {
      flashTimer = null
      if (flashId() === id) flashId.set(null)
    }, 1900)
  }
  const replyHandoff = signal<Extract<Message, { kind: "bot" }> | null>(null)
  const replySeenForWork = signal(false)

  // ⌘K 搜到消息后的定位：App 把消息 id 放进 pendingJump，这里命中当前会话就
  // 跳过去（jumpToMessage 里「行不在登记表就返回」正好兜住目标行还没渲染的
  // 情况），消费完通知 App 清掉。窗口化滚出会话的行（未加载更早）不定位——
  // 与引用跳回同一边界（C-136）。
  effect(() => {
    const id = props.pendingJump?.()
    if (!id) return
    if (!bot().messages.some((m) => m.id === id)) return
    void jumpToMessage(id)
    props.onJumpConsumed?.()
  })

  // NSH：props 不能解构（解构即快照），动态值一律经 `props.` 读（COMPAT C-28）。
  const bot = () => props.bot()

  // 消息流尾部窗口化（默认 ~80 条，切会话重置；防长时间对话 DOM/渲染爆炸）。
  const CHAT_WINDOW_SIZE = 80
  const windowLimit = signal(CHAT_WINDOW_SIZE)
  /** 顶栏左侧「历史对话」薄雾浮层状态与回填草稿；开合归 uisdk 的 popup。 */
  const history = createPopup()
  /** 离场存在性：收起时先播 150ms 淡出再卸载（不再一帧闪没）。 */
  const historyPresence = createExitPresence(() => history.open())
  const historyPick = signal<{ text: string; nonce: number } | null>(null)
  /** 多选删除模式状态与待确认删除的消息 id 列表。 */
  const selectMode = signal(false)
  const selectedIds = signal<Set<string>>(new Set())
  const confirmDeleteIds = signal<string[] | null>(null)
  const exitSelectMode = () => {
    selectMode.set(false)
    selectedIds.set(new Set())
  }
  const enterSelectMode = (initialId?: string) => {
    history.setOpen(false)
    island.setOpen(false)
    clearFlash()
    selectMode.set(true)
    selectedIds.set(initialId ? new Set([initialId]) : new Set())
  }
  const toggleSelect = (id: string) => {
    selectedIds.update((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  const selectedCount = () => selectedIds().size
  const allVisibleSelected = () => {
    const all = visibleMessages()
    return all.length > 0 && all.every((m) => selectedIds().has(m.id))
  }
  const toggleSelectAllVisible = () => {
    const all = visibleMessages().map((m) => m.id)
    if (all.length === 0) return
    if (allVisibleSelected()) selectedIds.set(new Set())
    else selectedIds.set(new Set(all))
  }
  const requestDelete = (ids: string[]) => {
    if (ids.length === 0) return
    confirmDeleteIds.set(ids)
  }
  const confirmDelete = () => {
    const ids = confirmDeleteIds()
    confirmDeleteIds.set(null)
    if (!ids || ids.length === 0) return
    props.onDeleteMessages?.(ids)
    if (selectMode()) exitSelectMode()
    announce(ids.length === 1 ? "已删除消息" : `已删除 ${ids.length} 条消息`)
  }
  const chatActions: Actions = {
    edit: (id, text) => props.actions.edit(id, text),
    retry: props.actions.retry ? (botId, text) => props.actions.retry?.(botId, text) : undefined,
    stick: (id, emoji, by) => props.actions.stick(id, emoji, by),
    compose: props.actions.compose ? (text) => props.actions.compose?.(text) : undefined,
    quote: props.actions.quote ? (id) => props.actions.quote?.(id) : undefined,
    regenerate: props.actions.regenerate ? (id) => props.actions.regenerate?.(id) : undefined,
    remove: props.onDeleteMessages ? (id) => requestDelete([id]) : undefined,
    startSelect: props.onDeleteMessages ? (id) => enterSelectMode(id) : undefined,
  }
  effect(() => {
    if (!history.open()) return
    return keymap.bind("escape", () => history.setOpen(false), { when: "always" })
  })
  effect(() => {
    if (!selectMode()) return
    return keymap.bind("escape", () => exitSelectMode(), { when: "always" })
  })
  const historyEntries = computed<HistoryEntry[]>(() => {
    const out: HistoryEntry[] = []
    const seen = new Set<string>()
    const messages = bot().messages
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]
      if (!m || m.kind !== "user") continue
      const t = m.text.trim()
      if (!t) continue
      out.push({ key: `msg:${m.id}`, text: t, msgId: m.id, sentAt: m.sentAt })
      seen.add(t)
    }
    const sent = sendHistory(bot().id)
    for (let i = sent.length - 1; i >= 0; i--) {
      const t = sent[i]!.trim()
      if (!t || seen.has(t)) continue
      seen.add(t)
      out.push({ key: `hist:${i}:${t.slice(0, 16)}`, text: t })
    }
    return out
  })
  const jumpToHistoryMessage = async (id: string) => {
    history.setOpen(false)
    const all = bot().messages
    const at = all.findIndex((m) => m.id === id)
    if (at >= 0 && all.length - at > windowLimit()) windowLimit.set(all.length)
    setTimeout(() => void jumpToMessage(id), 40)
  }
  let lastBotId = ""
  effect(() => {
    const currentId = bot().id
    if (currentId !== lastBotId) {
      lastBotId = currentId
      windowLimit.set(CHAT_WINDOW_SIZE)
      history.setOpen(false)
      exitSelectMode()
      confirmDeleteIds.set(null)
      clearFlash()
    }
  })
  const visibleMessages = () => {
    const all = bot().messages
    const limit = windowLimit()
    const visible = all.length > limit ? all.slice(all.length - limit) : all
    const handoffId = replyHandoff()?.id
    return visible.filter((message) => {
      if (handoffId && message.id === handoffId) return false
      if (message.kind !== "bot" || message.text.trim() !== "") return true
      // 正文为空的助理行不画空泡泡：无论流式占位还是已完成但正文被拆成卡片/贴纸
      // 的回合，都不再多留一枚空白气泡；仅保留挂着 A2UI 表面的行。
      return surfacesForMessage(bot().id, message.id, message.taskId).length > 0
    })
  }
  const hasMore = () => bot().messages.length > windowLimit()
  const remainingCount = () => Math.max(0, bot().messages.length - windowLimit())

  /** 消息流渲染行：消息之间按本地日历日插一行日期分隔（今天 / 昨天 / M月D日）。
   *  computed 缓存——只在可见消息 / 交接消息变化时重算，不随每次渲染重建。 */
  type StreamRow =
    | { kind: "msg"; m: Message }
    | { kind: "day"; key: string; label: string }
  const streamRows = computed<StreamRow[]>(() => {
    const rows: StreamRow[] = []
    let prev: number | null = null
    for (const m of visibleMessages()) {
      const at = m.sentAt
      // 没有时间戳的旧行不插分隔线，避免落到 1970。
      if (at !== undefined && (prev === null || !sameLocalDay(prev, at))) {
        rows.push({ kind: "day", key: `day:${at}`, label: dayDividerLabel(at, Date.now()) })
        prev = at
      }
      rows.push({ kind: "msg", m })
    }
    return rows
  })

  // 贴底交给 `List` 的原生 `maintainVisibleContentPosition`（淡入中的回复、底栏
  // 高度变化都由它在原生侧保持可见内容贴底）。这里只补两件事：
  //  1. 切助理 / 首次挂载：直接落到最新一条（不跟原生贴底打架，也不用动画）。
  //  2. 自己刚发出新消息：跟到底——用户刚发言就是要看回复（离底时也跟）。
  // 此前每次消息数 / typing / replying / 底栏高度变化都强制 `scrollToEnd`，
  // 与原生贴底两套叠加，长会话里会互相回弹（2026-11-22 人工指示）。
  let lastBotScrollId = ""
  effect(() => {
    const id = bot().id
    if (props.onboarding?.()) return
    const s = scroller()
    if (!s || !id || id === lastBotScrollId) return
    lastBotScrollId = id
    const t = setTimeout(() => s.scrollToEnd({ animated: false }), 0)
    return () => clearTimeout(t)
  })
  let lastUserScrollId = ""
  effect(() => {
    if (props.onboarding?.()) return
    const messages = bot().messages
    const last = messages[messages.length - 1]
    const id = last && last.kind === "user" ? last.id : ""
    if (!id || id === lastUserScrollId) return
    lastUserScrollId = id
    const s = scroller()
    if (!s) return
    const t = setTimeout(() => s.scrollToEnd({ animated: true }), 30)
    return () => clearTimeout(t)
  })

  // 引导步骤推进 / 互动演示新消息出现时滚到底（ScrollShadow 已在未溢出时锁止，不会误拉滚动条）。
  effect(() => {
    if (!props.onboarding?.()) return
    const tick = props.onboardingScrollTick?.() ?? 0
    if (tick <= 0) return
    const s = scroller()
    if (!s) return
    const t = setTimeout(() => s.scrollToEnd({ animated: true }), 40)
    return () => clearTimeout(t)
  })

  // 顶部助理区 = 灵动岛：紧凑态显示助理与状态，点开展成项目文件夹与上下文入口之外的其余设置。
  //（任务行在右侧工作台；执行记录在任务详情页里看。）
  /** 灵动岛展开归 uisdk 的 popup（窄屏 / 切助理会收起）。 */
  const island = createPopup()
  /** 上下文只认当前助理的回包（切助理后丢弃旧包）。 */
  const islandContext = () => {
    const d = usageDaily()
    return d && d.botId === bot().id ? d.context : null
  }
  // 展开态 ContextMeter 按当前助理拉用量，提前热身一次。
  effect(() => {
    const id = bot().id
    if (id && bridgeStatus() === "online") requestUsageDaily(id, 15 * 7)
  })
  /** 头像表情的驱动状态：正在跑的任务优先，否则最近一次任务（完成 / 失败会停在对应表情），都没有 = 空闲。
   *  `computed` 缓存：此前每条消息的 `<Avatar>` 都会重新 filter+sort 全部任务。 */
  const botState = computed(() => botStateFromTasks(liveTasks(), bot().id))
  /** 当前助理正在跑的任务：紧凑态把名字换成这一行（用户不用展开就知道它在做什么）。 */
  const botActivity = computed(() => botActivityFromTasks(liveTasks(), bot().id))
  /** 消息流尾部的状态行：具体操作 / 思考中 / 排队中（等确认时不占一行）。
   *  桥掉线时活动数据是冻结的旧值，不拿它冒充「还在干活」。 */
  const activityWorkLabel = () =>
    bridgeStatus() === "online" ? workingStatusLabel(botActivity()) : ""
  const workLabel = () => replySeenForWork() ? "" : activityWorkLabel()
  const latestBotReply = (): Extract<Message, { kind: "bot" }> | null => {
    const messages = bot().messages
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i]
      if (message?.kind === "bot") return message
    }
    return null
  }
  /** 最近一条已落地的助理产出（文字气泡、ready 天气卡或富卡片）：纯卡片回复也算已回复。 */
  const latestAssistantOutputId = (): string | null => {
    const messages = bot().messages
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i]
      if (!message) continue
      if (message.kind === "bot" && message.text.trim() !== "") return message.id
      if (message.kind === "weather" && message.state === "ready") return message.id
      if (message.kind === "card") return message.id
    }
    return null
  }
  // 本轮工作状态的记账：必须声明在读取它们的 replyTextVisible / typingBubble / feedRows 之前，
  // 避免 computed 首次求值命中 TDZ。
  let observedBotId = bot().id
  let activeWorkKey = ""
  let replyIdAtWorkStart: string | null = null
  let outputIdAtWorkStart: string | null | undefined = undefined
  let handoffTimer: ReturnType<typeof setTimeout> | null = null
  const clearReplyHandoff = () => {
    if (handoffTimer) clearTimeout(handoffTimer)
    handoffTimer = null
    replyHandoff.set(null)
  }
  /** 最近一条用户消息之后是否已经落出真实回答（正文 / 卡片 / 天气 / 审批 / 提问）：
   *  双 Agent 模式下前台已经回答完、后台任务还没收尾或晚到快照时，不再把「思考中…」
   *  加载气泡挂在已完成的回答旁边；仅在后台正执行具体工具调用（tool_started）时才显示。 */
  const hasReplyAfterLastUser = () => {
    const messages = bot().messages
    let lastUserIdx = -1
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i]?.kind === "user") {
        lastUserIdx = i
        break
      }
    }
    if (lastUserIdx < 0) return false
    for (let i = messages.length - 1; i > lastUserIdx; i--) {
      const m = messages[i]
      if (!m) continue
      if (m.kind === "bot" && m.text.trim() !== "") return true
      if (m.kind === "card" || m.kind === "approval" || m.kind === "ask") return true
      if (m.kind === "weather" && m.state === "ready") return true
    }
    return false
  }
  /** 本轮回复已经开始落字或落地卡片：三点气泡让位——不再叠着画两个。 */
  const replyTextVisible = () => {
    const ids = props.replyingMessageIds?.() ?? []
    for (const id of ids) {
      const message = bot().messages.find((m) => m.id === id)
      if (message && message.kind === "bot" && message.text.trim() !== "") return true
    }
    if (outputIdAtWorkStart !== undefined) {
      const latestOut = latestAssistantOutputId()
      if (latestOut && latestOut !== outputIdAtWorkStart) {
        return true
      }
    }
    return false
  }
  /** 三点气泡：消息流尾部唯一的「当前在干什么」表达——灰底气泡里三点 + 当前动作
   *  （运行命令 / 获取当前位置 / 排队中 / 思考中…）。有工作动作、前台回合在跑、
   *  或有 CLI 任务在跑时挂；落字 / 卡片落地 / 回复交接后让位给真实内容。 */
  const typingBubble = () => {
    if (bridgeStatus() !== "online") return false
    if (replyTextVisible() || replyHandoff() || replySeenForWork()) return false
    const activity = botActivity()
    const toolRunning = activity?.state === "running" && activity?.step?.kind === "tool_started"
    if (hasReplyAfterLastUser() && !toolRunning) return false
    return !!props.replying?.() || !!props.typing() || !!workLabel()
  }
  /** 三点气泡的离场存在性：真实回复落字时原地淡出再卸载。 */
  const typingPresence = createExitPresence(() => typingBubble())

  effect(() => {
    const currentBot = bot()
    const activityLabel = activityWorkLabel()
    const activity = botActivity()
    const workKey = props.runningTask?.()?.taskId ?? activity?.title ?? currentBot.id
    const latest = latestBotReply()
    const latestOut = latestAssistantOutputId()
    const taskState = botState()
    if (currentBot.id !== observedBotId) {
      observedBotId = currentBot.id
      activeWorkKey = ""
      replyIdAtWorkStart = null
      outputIdAtWorkStart = undefined
      replySeenForWork.set(false)
      clearReplyHandoff()
    }
    if (activityLabel && workKey !== activeWorkKey) {
      activeWorkKey = workKey
      replyIdAtWorkStart = latest?.id ?? null
      outputIdAtWorkStart = latestOut
      replySeenForWork.set(false)
      clearReplyHandoff()
    }
    const reply = replyAfterWork(replyIdAtWorkStart, latest, !!activityLabel, taskState)
    const cardArrived =
      outputIdAtWorkStart !== undefined &&
      latestOut !== null &&
      latestOut !== outputIdAtWorkStart
    if ((!reply && !cardArrived) || !activeWorkKey || replySeenForWork()) return
    replySeenForWork.set(true)
    if (!reply || reply.text.trim() === "" || reduceMotion()) return
    clearReplyHandoff()
    replyHandoff.set(reply)
    handoffTimer = setTimeout(() => {
      handoffTimer = null
      if (replyHandoff()?.id === reply.id) replyHandoff.set(null)
      // 交接只需盖住气泡的入场动画（约 200ms）：此前固定 520ms，落字后要
      // 等半拍才换成真实气泡旁边的列表行，连续对话里有明显的卡顿感
      // （2026-11-22 人工指示收紧到 180–220ms）。
    }, 200)
  })
  /** 紧凑态显示的一行：有任务时只说「任务」（具体步骤在消息流尾部），空闲显示名字。 */
  const islandLabel = () =>
    bridgeStatus() === "online" && botActivity() ? "任务" : bot().name

  /** 当前助理的待确认数（审批卡与任务行也读同一份桥快照）。 */
  const islandPending = computed(() => {
    const ids = new Set(
      liveTasks()
        .filter((task) => task.state === "waiting_approval")
        .map((task) => task.id),
    )
    return liveApprovals().filter((a) => ids.size === 0 || ids.has(a.task_id)).length
  })
  /** 紧凑态的第二行摘要：仅在离线 / 待确认 / 进行中时展示；空闲态靠状态灯表达，不占文案。 */
  const islandPulse = () => {
    if (bridgeStatus() === "offline") return "离线"
    if (islandPending() > 0) return `${islandPending()} 项待确认`
    const active = botActivity()
    if (active) {
      const label = workingStatusLabel(active)
      return label || "等待确认"
    }
    return ""
  }

  // 离线优先于 typing：桥掉线后 typing 是冻结的旧值，不可信。
  // 活动任务也算「工作中」：等审批时 typing 已收，但助理并没有停工。
  const st = () =>
    STATUS[
      bridgeStatus() === "offline"
        ? "offline"
        : props.typing() || botActivity()
          ? "working"
          : "idle"
    ]

  /* 岛的尺寸弹簧：NSH 的原生 spring 绑不了 width / height / borderRadius，
     这里按画廊 DynamicIsland 的口径在 JS 里逐帧积分（同一组系数驱动三个数）。 */
  const still = reduceMotion()
  const ISLAND_COMPACT_H = 42
  const ISLAND_COMPACT_R = 21
  const ISLAND_OPEN_R = 26
  const textW = (s: string) =>
    Array.from(s).reduce((n, ch) => n + (/[\x00-\x7F]/.test(ch) ? 8.5 : 15), 0)
  /** 该助理绑定的 IM 通道（微信 / 飞书 / 钉钉徽标，im-providers 共享信号）。 */
  const imBadges = () => imProvidersForBot(bot().id)
  /** 安全锁模式：关闭（`allow_all`）相当于全权放行，开启（`ask`）对高风险操作需要审批。 */
  const safeMode = () => liveApprovalMode() === "ask"
  const safeModePending = signal(false)
  const toggleSafeMode = async () => {
    if (safeModePending()) return
    const next = safeMode() ? "allow_all" : "ask"
    if (bridgeStatus() !== "online") {
      liveApprovalMode.set(next)
      return
    }
    safeModePending.set(true)
    try {
      const ok = await setApprovalMode(next)
      if (ok) {
        announce(next === "ask" ? "已开启安全模式，高风险操作需要审批" : "已关闭安全模式")
      }
    } finally {
      safeModePending.set(false)
    }
  }
  /** 紧凑态状态胶囊算进岛宽，避免「N 项待确认」这类长文案被裁。 */
  const compactW = () =>
    Math.min(
      312,
      Math.max(
        176,
        102 +
          textW(islandLabel()) +
          textW(islandPulse()) * 0.62 +
          imBadges().length * 23 +
          (safeMode() ? 20 : 0),
      ),
    )
  const openW = () => Math.min(380, windowSize().width - 24)
  const openH = () => Math.min(500, windowSize().height * 0.78)
  /** 岛的三个尺寸用信号表达：状态一变就重绘一次（宽度/高度/圆角）。
   *  尺寸过渡交给宿主原生布局动画（animateLayout），UI 线程插值，
   *  不再逐帧从 JS 写这三个数。 */
  const islandW = signal(compactW())
  const islandH = signal(ISLAND_COMPACT_H)
  const islandR = signal(ISLAND_COMPACT_R)
  const islandRef = signal<ViewRef | null>(null)
  const islandTarget = () =>
    island.open()
      ? { w: openW(), h: openH(), r: ISLAND_OPEN_R }
      : { w: compactW(), h: ISLAND_COMPACT_H, r: ISLAND_COMPACT_R }
  // 单个 effect 统一计算目标尺寸，且仅在 w/h/r 真正变化时才触发一次原生
  // 补间——此前拆成「开关 / 名字 / IM 徽标」三个 effect，切助理或任务状态
  // 变化时常在同一拍里连调多次 animateLayout（2026-11-22 人工指示）。
  let lastIslandSize = { w: islandW(), h: islandH(), r: islandR() }
  effect(() => {
    const target = islandTarget()
    if (
      target.w === lastIslandSize.w &&
      target.h === lastIslandSize.h &&
      target.r === lastIslandSize.r
    ) {
      return
    }
    lastIslandSize = target
    islandW.set(target.w)
    islandH.set(target.h)
    islandR.set(target.r)
    islandRef()?.animateLayout(SPRING_SNAPPY)
  })
  /** 内容交叉淡化：紧凑层退、展开层进（两棵树常挂，高度裁掉多余部分）。 */
  const compactFade = createAnimatedValue(1)
  const openFade = createAnimatedValue(0)
  effect(() => {
    const o = island.open()
    if (still) {
      compactFade.set(o ? 0 : 1)
      openFade.set(o ? 1 : 0)
      return
    }
    void compactFade.timing(o ? 0 : 1, { duration: 150, easing: "easeOut" })
    void openFade.timing(o ? 1 : 0, { duration: 220, easing: "easeOut" })
  })
  const islandSize = () => ({ w: islandW(), h: islandH(), r: islandR() })
  const closeIsland = () => island.setOpen(false)
  // 换助理时收起，并把紧凑态宽度重新对准新名字。
  effect(() => {
    bot().id
    island.setOpen(false)
  })
  // 桥在线时同步一次当前助理的项目文件夹与全局安全审批模式（单独 effect，避免状态变化误触发收起灵动岛）。
  effect(() => {
    const id = bot().id
    if (bridgeStatus() === "online" && !props.onboarding?.() && !props.noBots?.()) {
      void refreshWorkspace(id)
      void refreshApprovalMode()
    }
  })
  /** 紧凑态：头像 + 名字（跑任务时是「任务」，非空闲时附第二行状态）+ IM 徽标 + 状态灯。 */
  const islandCompact = () => (
    <View
      style={{
        position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
        flexDirection: "row", alignItems: "center", justifyContent: "center",
        gap: 6, paddingHorizontal: 12, pointerEvents: "none",
      }}
    >
      <Avatar look={bot()} size={30} state={botState} animated />
      <View style={{ minWidth: 0, flexShrink: 1 }}>
        <Text
          style={{
            numberOfLines: 1,
            flexShrink: 1,
            fontSize: 13.5,
            fontWeight: "600",
            letterSpacing: -0.14,
            color: "#050505",
          }}
        >
          {islandLabel()}
        </Text>
        <If when={!!islandPulse()}>
          <Text
            style={{
              numberOfLines: 1,
              flexShrink: 1,
              fontSize: 9.5,
              fontWeight: "500",
              color: "rgba(0,0,0,0.46)",
            }}
          >
            {islandPulse()}
          </Text>
        </If>
      </View>
      {/* 绑定的 IM 通道徽标（优先真实品牌图标；未绑定不画，胶囊宽度已计入）。 */}
      <Each of={imBadges()} key={(p) => p}>
        {(p) => (
          <If
            when={!!appIcon(p())}
            else={
              <View
                style={{
                  width: 16, height: 16, borderRadius: 5, flexShrink: 0,
                  alignItems: "center", justifyContent: "center",
                  backgroundColor: IM_PROVIDERS[p()].brand,
                }}
              >
                <Text style={{ fontSize: 8.5, fontWeight: "700", color: "#fff" }}>
                  {IM_PROVIDERS[p()].glyph}
                </Text>
              </View>
            }
          >
            <Image src={appIcon(p())!} style={{ width: 16, height: 16, borderRadius: 4, flexShrink: 0 }} />
          </If>
        )}
      </Each>
      <If when={safeMode()}>
        <Icons name="lock" size={12} color={T.accent} strokeWidth={2.2} />
      </If>
      <If
        when={bridgeStatus() === "none"}
        else={<View style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: st().color, flexShrink: 0 }} />}
      >
        <Spinner size={10} color="#2F6BEA" />
      </If>
    </View>
  )

  /** 展开态：头部（头像 / 名字 / 状态 / 安全锁 / 收起）+ 上下文点阵组件（ContextMeter）+ 当前工作项目文件夹。 */
  const islandExpanded = () => (
    <View
      style={{
        position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
        flexDirection: "column", padding: 14, gap: 12,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Avatar look={bot()} size={42} state={botState} animated />
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text style={{ numberOfLines: 1, fontSize: 15, fontWeight: "600", letterSpacing: -0.15, color: "#050505" }}>
            {bot().name}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <If
              when={bridgeStatus() === "none"}
              else={<View style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: st().color }} />}
            >
              <Spinner size={10} color="#2F6BEA" />
            </If>
            <Text style={{ fontSize: 11.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>
              {bridgeStatus() === "none" ? "正在连接…" : st().label}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <StyledButton
            label={() =>
              safeMode()
                ? "安全模式已开启：高风险操作需要审批（点击关闭）"
                : "安全模式已关闭：全部权限放行（点击开启）"
            }
            icon={() => (safeMode() ? "lock" : "lock-open")}
            iconOnly
            variant={safeMode() ? 0 : 2}
            size="sm"
            disabled={() => safeModePending()}
            onPress={() => void toggleSafeMode()}
          />
          <StyledButton label="收起" icon="chevron-up" iconOnly variant={2} size="sm" onPress={closeIsland} />
        </View>
      </View>

      <ScrollShadow
        style={{ flex: 1, minHeight: 0 }}
        edge="#FFFFFF"
        scrollbar={false}
        contentStyle={{ gap: 12, paddingBottom: 4 }}
      >
        <View
          style={{
            paddingHorizontal: 12,
            paddingVertical: 12,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: "rgba(0,0,0,0.06)",
            backgroundColor: "rgba(0,0,0,0.02)",
          }}
        >
          <ContextMeter
            context={islandContext}
            onCompact={() => compactChatContext(bot().id)}
          />
        </View>
        <View style={{ gap: 6 }}>
          <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>
            项目文件夹
          </Text>
          <WorkspacePicker botId={() => bot().id} active={() => island.open()} />
        </View>
      </ScrollShadow>
    </View>
  )

  return (
    <If when={props.visible()}>
    {/* `position: relative` + `overflow: hidden` 是任务详情页的落点：详情页铺满
        本列（不越到侧栏 / 右侧面板），进场滑动由本列裁切。 */}
    <View
      style={{
        position: "relative",
        minWidth: 0,
        minHeight: 0,
        flex: 1,
        flexDirection: "column",
        overflow: "hidden",
        backgroundColor: "#fff",
      }}
    >
      {/* 岛展开时的透明收起层：点在岛外任意处即收回。 */}
      <If when={island.open()}>
        <View
          role="button"
          accessibilityLabel="收起助理动态"
          onPress={closeIsland}
          style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 9 }}
        />
      </If>
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 20,
          pointerEvents: "box-none",
        }}
      >
        {/* 顶部导航行：左历史对话（移动端含返回） ｜ 居中助理灵动岛 ｜ 右查看电脑 */}
        <View
          style={{
            height: 52,
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 8,
            position: "relative",
            pointerEvents: "box-none",
          }}
        >
          {/* 左：历史对话（引导态隐藏，留出简洁顶栏；移动端保留返回列表钮）。 */}
          <If when={!props.onboarding?.()}>
            <View style={{ zIndex: 10, position: "relative", flexDirection: "row", alignItems: "center", gap: 4 }}>
              <If when={!props.desktop && !!props.onBack}>
                <StyledButton
                  label="返回"
                  icon="chevron-left"
                  iconOnly
                  variant={2}
                  size="md"
                  onPress={() => props.onBack?.()}
                />
              </If>
              <StyledButton
                label="发送历史"
                icon="clock"
                iconOnly
                variant={history.open() ? 1 : 2}
                size="md"
                onPress={() => {
                  const next = !history.open()
                  if (next) {
                    island.setOpen(false)
                    exitSelectMode()
                    clearFlash()
                  }
                  history.setOpen(next)
                }}
              />
            </View>
          </If>

          {/* 中：助理灵动岛——紧凑态是头像 + 名字 + 状态灯，点开向下展开上下文占用与项目文件夹等设置；
              展开时由全屏透明层负责收起。 */}
          <View
            style={{
              position: "absolute",
              top: 5,
              left: 0,
              right: 0,
              alignItems: "center",
              pointerEvents: "box-none",
            }}
          >
            <View
              ref={(node) => islandRef.set(node)}
              role={island.open() || props.onboarding?.() ? undefined : "button"}
              accessibilityLabel={
                island.open()
                  ? `${bot().name} 的动态`
                  : bridgeStatus() === "online" && botActivity()
                    ? `${bot().name}，任务执行中，点击查看项目文件夹等设置`
                    : `${bot().name}，当前状态：${st().label}，点击查看项目文件夹等设置`
              }
              onPress={
                island.open() || props.onboarding?.()
                  ? undefined
                  : () => {
                      const id = bot().id
                      if (id && bridgeStatus() === "online") {
                        requestUsageDaily(id, 15 * 7)
                        void refreshApprovalMode()
                      }
                      island.setOpen(true)
                    }
              }
              style={{
                width: islandSize().w,
                height: islandSize().h,
                borderRadius: islandSize().r,
                backgroundColor: "#FFFFFF",
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.07)",
                boxShadow: "0 10px 34px -12px rgba(0,0,0,0.22), 0 2px 8px rgba(0,0,0,0.05)",
                overflow: "hidden",
                position: "relative",
                ...MOTION_FEEDBACK,
              }}
              hoverStyle={island.open() || props.onboarding?.() ? {} : { backgroundColor: "#FCFCFC" }}
              activeStyle={island.open() || props.onboarding?.() ? {} : { transform: [{ scale: 0.98 }] }}
              focusStyle={island.open() || props.onboarding?.() ? {} : { boxShadow: FOCUS_RING }}
            >
              <View
                style={{
                  position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
                  opacity: compactFade,
                }}
              >
                {islandCompact()}
              </View>
              <View
                style={{
                  position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
                  opacity: openFade,
                  pointerEvents: island.open() ? "auto" : "none",
                }}
              >
                {islandExpanded()}
              </View>
            </View>
          </View>

          {/* 右：正式会话给打开右侧工作面板；引导态不显示跳过钮。 */}
          <View style={{ flex: 1, pointerEvents: "none" }} />
          <If when={!props.onboarding?.()}>
            <If when={!props.sideOpen()}>
              <View style={{ zIndex: 10 }}>
                <StyledButton
                  label="打开右侧面板"
                  icon="panel-right"
                  iconOnly
                  variant={2}
                  size="md"
                  onPress={props.onSidePanel}
                />
              </View>
            </If>
          </If>
        </View>
      </View>

      {/* 顶部渐隐层：滚动区通顶延伸到顶栏按钮与灵动岛背后，由顶向下柔和淡出。 */}
      <If when={!history.open()}>
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 68,
            zIndex: 10,
            backgroundImage: "linear-gradient(to bottom, #fff 0%, rgba(255,255,255,0.88) 48%, transparent 100%)",
            pointerEvents: "none",
          }}
        />
      </If>

      {/* 引导流是固定短序列，保留 ScrollShadow 的完整挂载，保证交互脚本与
          逐步揭示的卡片都能命中；正式会话才走原生 List 虚拟化。
          滚动区上下通顶通底，用 contentStyle 的 paddingTop/paddingBottom 留出
          顶部浮栏与底部输入框的呼吸空间，滚到底时空白垫在输入框背后、最新消息与
          交互按钮始终落在输入框上方可点。 */}
      <If when={!!props.onboarding?.()}>
        <ScrollShadow
          scrollerRef={(r) => scroller.set(r as unknown as ListRef)}
          onNearBottomChange={(near) => nearBottom.set(near)}
          scrollbar={false}
          style={{ flex: 1, minHeight: 0 }}
          contentStyle={{
            width: "100%",
            paddingHorizontal: 12,
            paddingBottom: props.noBots?.() ? 24 : composerH() + 12,
            paddingTop: 64,
            gap: 6,
          }}
        >
          <If when={hasMore()}>
            <View
              role="button"
              onPress={() => windowLimit.update((n) => n + CHAT_WINDOW_SIZE)}
              style={{
                alignSelf: "center",
                paddingVertical: 6,
                paddingHorizontal: 14,
                borderRadius: 14,
                backgroundColor: "rgba(0,0,0,0.05)",
                cursor: "pointer",
                ...MOTION_FEEDBACK,
              }}
              hoverStyle={{ backgroundColor: "rgba(0,0,0,0.09)" }}
              activeStyle={{ backgroundColor: "rgba(0,0,0,0.12)", transform: [{ scale: 0.97 }] }}
              focusStyle={{ boxShadow: FOCUS_RING }}
            >
              <Text style={{ fontSize: 12.5, color: T.muted }}>
                {`加载更早的消息（还有 ${remainingCount()} 条）`}
              </Text>
            </View>
          </If>
          {props.onboardingContent?.()}
          <Each of={streamRows()} key={(r) => (r.kind === "msg" ? r.m.id : r.key)}>
            {(r) =>
              r().kind === "msg" ? (
                <MessageView
                  m={() => (r() as { m: Message }).m}
                  bot={() => bot()}
                  a={props.actions}
                  flash={() => flashId()}
                  onJumpQuote={jumpToMessage}
                />
              ) : (
                <DayDivider label={() => (r() as { label: string }).label} dimmed={() => flashId() !== null} />
              )
            }
          </Each>
          <If when={typingPresence.mounted()}>
            <TypingBubble label={workLabel} exiting={typingPresence.exiting} />
          </If>
          <WorkingStatus label={() => ""} reply={() => replyHandoff()} bot={() => bot()} actions={props.actions} />
        </ScrollShadow>
      </If>
      <If when={!props.onboarding?.()}>
      <List
        ref={(r) => scroller.set(r as ListRef | null)}
        each={streamRows()}
        keyExtractor={(r) => (r.kind === "msg" ? r.m.id : r.key)}
        estimatedItemSize={88}
        maintainVisibleContentPosition={{ autoscrollToBottomThreshold: 120 }}
        scrollbar={!props.onboarding?.()}
        style={{
          flex: 1,
          minHeight: 0,
          width: "100%",
        }}
        contentStyle={{
          paddingHorizontal: 12,
          paddingBottom: props.noBots?.() ? 24 : composerH() + 12,
          paddingTop: 64,
          gap: 6,
        }}
        onScroll={({ offset, contentSize, size }) => {
          // 离底判定用原生的真实内容高与视口高（此前按「行数 × 88pt」估算总高，
          // 长文本 / 富卡片时误差极大，「回到底部」会误闪）。只在状态翻转时
          // 写信号，滚动本身不触发重渲染。
          lastContentH = contentSize.height
          lastViewH = size.height
          updateNearBottom(offset.y)
        }}
        onScrollEnd={({ offset }) => updateNearBottom(offset.y)}
        header={() => (
          <If when={hasMore()}>
            <View
              role="button"
              onPress={() => windowLimit.update((n) => n + CHAT_WINDOW_SIZE)}
              style={{
                alignSelf: "center",
                paddingVertical: 6,
                paddingHorizontal: 14,
                borderRadius: 14,
                backgroundColor: "rgba(0,0,0,0.04)",
              }}
            >
              <Text style={{ fontSize: 12, color: T.muted }}>
                {`加载更早的消息（还有 ${remainingCount()} 条）`}
              </Text>
            </View>
          </If>
        )}
        empty={() => (
          <If when={!!props.noBots?.()}>
            <View style={{ paddingLeft: 8, paddingTop: 4 }}>
              <View
                style={{
                  width: 340,
                  gap: 10,
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: "rgba(0,0,0,0.06)",
                  backgroundColor: "#fff",
                  padding: 22,
                }}
              >
                <Text style={{ fontSize: 16, fontWeight: "600", color: "#050505" }}>还没有助理</Text>
                <Text style={{ fontSize: 13.5, lineHeight: 19, color: "rgba(0,0,0,0.5)" }}>
                  先创建一个，然后开始。
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", paddingTop: 2 }}>
                  <StyledButton
                    label="创建第一个助理"
                    variant={0}
                    size="lg"
                    onPress={() => props.onCreateFirstBot?.()}
                  />
                </View>
              </View>
            </View>
          </If>
        )}
        footer={() => (
          <View style={{ width: "100%", gap: 6 }}>
            <If when={typingPresence.mounted()}>
              <TypingBubble label={workLabel} exiting={typingPresence.exiting} />
            </If>
            <WorkingStatus label={() => ""} reply={() => replyHandoff()} bot={() => bot()} actions={props.actions} />
          </View>
        )}
      >
        {(r) => (
          <If
            when={r().kind === "day"}
            else={
              <MessageView
                m={() => (r() as { kind: "msg"; m: Message }).m}
                bot={() => bot()}
                a={chatActions}
                flash={() => flashId()}
                onJumpQuote={jumpToMessage}
                selecting={() => selectMode()}
                selected={() => selectedIds().has((r() as { kind: "msg"; m: Message }).m.id)}
                onToggleSelect={toggleSelect}
              />
            }
          >
            <DayDivider label={() => (r() as { kind: "day"; label: string }).label} dimmed={() => flashId() !== null} />
          </If>
        )}
      </List>
      </If>

      {/* 历史对话薄雾浮层：在侧栏右侧的主对话区上方轻浮出一层半透明渐隐遮罩，
          历史上浮于左侧薄雾中，点击右侧或按 ESC 收起。 */}
      <If when={historyPresence.mounted()}>
        <HistoryVeil
          entries={historyEntries}
          exiting={historyPresence.exiting}
          onClose={() => history.setOpen(false)}
          onJump={(id) => void jumpToHistoryMessage(id)}
          onFill={(text) => {
            history.setOpen(false)
            historyPick.set({ text, nonce: Date.now() })
          }}
        />
      </If>

      {/* 回到底部：离底超过一段缓冲才弹（List 汇报），点了回到最新。
          与输入框同列对齐（maxWidth: 780 居中），紧贴输入框上缘渐隐区内；贴回底部时缩回淡出后卸载。 */}
      <If when={backToBottom.mounted()}>
        <BackToBottom
          bottom={() => Math.max(12, composerH() - 26)}
          exiting={backToBottom.exiting}
          onPress={() => scroller()?.scrollToEnd({ animated: true })}
        />
      </If>

      {/* 底栏浮层：底部保留柔和渐隐而非实心白块，滚动区通底延伸到输入框背后；
          消息流 contentStyle 用 paddingBottom 垫出空白，滚到底时空白正好被输入框盖住，
          最新消息完整停在输入框上方。一个助理都没有时不挂。 */}
      <If when={!props.noBots?.()}>
      <View
        style={{ position: "absolute", left: 0, right: 0, bottom: 0, pointerEvents: "box-none" }}
        onLayout={({ bounds }) => composerH.set(Math.ceil(bounds.size.height))}
      >
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
            backgroundImage: "linear-gradient(to top, rgba(255,255,255,0.96) 0%, rgba(255,255,255,0.78) 55%, transparent 100%)",
            pointerEvents: "none",
          }}
        />
        <View style={{ paddingTop: 36, paddingHorizontal: 12, paddingBottom: 12, pointerEvents: "box-none" }}>
          {/* 输入框列宽与消息流解耦：恢复原来的 780pt 上限（人工指示）。 */}
          <View style={{ maxWidth: 780, width: "100%", alignSelf: "center" }}>
            {/* 掉线提示：画廊 Kit Alert，放在输入框上方而不是卡片里；引导中不打断，恢复在线即消失。 */}
            <If when={!props.onboarding?.() && bridgeStatus() !== "online"}>
              <View style={{ marginBottom: 8 }}>
                <Alert
                  status="warning"
                  title="未连接本机 pally"
                  description="消息会先排队，连接恢复前任务不会执行。"
                  width="100%"
                />
              </View>
            </If>

            <If
              when={selectMode()}
              else={
                <Composer
                  bot={bot}
                  enterToSend={props.enterToSend}
                  onSend={props.onSend}
                  draft={props.draft}
                  editing={props.editing}
                  onCancelEdit={props.onCancelEdit}
                  quote={props.quote}
                  onCancelQuote={props.onCancelQuote}
                  runningTask={props.runningTask}
                  onStopTask={props.onStopTask}
                  ghostSuggestion={props.ghostSuggestion}
                  voiceDemoPrompt={props.voiceDemoPrompt}
                  voiceAutoSend={props.voiceAutoSend}
                  composerLocks={props.composerLocks}
                  historyPick={() => historyPick()}
                />
              }
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  borderRadius: 24,
                  borderWidth: 1,
                  borderColor: "rgba(0,0,0,0.08)",
                  backgroundColor: T.surface,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  boxShadow:
                    "0 1px 2px rgba(0,0,0,.04), 0 12px 32px -14px rgba(0,0,0,.18)",
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minWidth: 0, flexShrink: 1 }}>
                  <StyledButton
                    label={() => (allVisibleSelected() ? "取消全选" : "全选")}
                    variant={2}
                    size="sm"
                    onPress={toggleSelectAllVisible}
                  />
                  <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.65)", numberOfLines: 1 }}>
                    {`已选 ${selectedCount()} 条消息`}
                  </Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 }}>
                  <StyledButton
                    label="取消"
                    variant={4}
                    size="sm"
                    onPress={exitSelectMode}
                  />
                  <StyledButton
                    label={() => (selectedCount() > 0 ? `删除 (${selectedCount()})` : "删除")}
                    icon="trash"
                    variant={5}
                    size="sm"
                    disabled={() => selectedCount() === 0}
                    onPress={() => requestDelete(Array.from(selectedIds()))}
                  />
                </View>
              </View>
            </If>
          </View>
        </View>
      </View>
      </If>

      <If when={confirmDeleteIds()}>
        {(ids) => (
          <AlertDialog
            open={() => confirmDeleteIds() !== null}
            onOpenChange={(open) => {
              if (!open) confirmDeleteIds.set(null)
            }}
            heading={ids().length > 1 ? `删除选中的 ${ids().length} 条消息？` : "删除这条消息？"}
            body="删除后将从当前对话与本机历史中移除，无法恢复。"
            cancel="取消"
            confirm="删除"
            confirmVariant={5}
            status="danger"
            onConfirm={confirmDelete}
          />
        )}
      </If>
    </View>
    </If>
  )
}
