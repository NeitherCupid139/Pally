// Pally —— NSH TSX 模块入口。
//
// 数据来源：**无 mock**。Bot 由用户创建；任务与审批的真实状态经宿主桥
// （src/bridge）来自 `pally` CLI。无数据时显示空状态，保留的剧情类组件
// （`Computer*` 等）是休眠代码（见 COMPAT.md C-26）。
//
// 边界（docs/ARCHITECTURE.md §2 / ADR-0003）：
// - 本模块只负责「画」与交互；**不含业务判定**（风险等级、该不该执行、任务状态）。
// - 审批确认由模块内的 Kit 审批弹窗采集（ADR-0035，模块只提交意图）；密钥等其
//   余高风险界面仍由**宿主原生组件**渲染。风险与放行始终在 `pally` CLI。
// - 类型来自 apps/cli 导出的 Typed Client API（`src/api.ts`），不得手写。

import { announce, computed, effect, setColorScheme, signal, untracked, View, type JSX, type Signal } from "nsh"
import { Scrollbar } from "nsh/base"
import { FullscreenCelebration } from "../../components/src/kit/kit-interactive"
import { Modal } from "../../components/src/kit/kit-overlays"
import { ComponentsCapabilityView } from "../../components/src/native"
import {
  PallyBridgeView,
    bridgeCommand,
  browserSessions,
  browserPipClosed,
  sendBrowserPip,
  connectorError,
  bridgeStatus,
  chatFeed,
  chatSendReceipt,
  chatSendError,
  deleteChatMessages,
  liveConnectors,
  liveApprovals,
  liveAsks,
  taskTerminal,
  taskTerminalResync,
  liveTasks,
  liveTaskInbox,
  resumeTask,
  taskResumeResult,
  saveSoul,
  settingsCall,
  liveAccount,
  collaboration,
  collaborationEvent,
  type BillingStatusView,
  type ChatFeedRow,
  type LiveTask,
} from "./bridge"
import { QuotaDialog, UpgradePlanDialog, effectivePlanFromStatus } from "./components/BillingDialogs"
import { refreshImStatus } from "./im-providers"
import Chat, { hydrateDrafts, type QueuedItem } from "./components/Chat"
import BridgeBanner from "./components/BridgeBanner"
import CommandPalette from "./components/CommandPalette"
import CreateGroupDialog from "./components/CreateGroupDialog"
import AssistantGroupsPage, { cancellationIdempotencyKey } from "./components/AssistantGroupsPage"
import NewBotDialog from "./components/NewBotDialog"
import type { Actions } from "./components/Messages"
import Onboarding, { type OnboardingComposerHint, type OnboardingPreview, type OnboardingResult } from "./components/Onboarding"
import { DEFAULT_ASSISTANT } from "./components/onboarding/tiers"
import { SettingsDialog, SettingsPage } from "./components/Settings"
import Sidebar from "./components/Sidebar"
import type { IconsName } from "../../components/src/Icons"
import {
  ACTIVE_SPACE_KEY,
  DEFAULT_SPACES,
  SPACES_KEY,
  botSpaceId,
  parseSpaces,
  resolveSpaceId,
  type SidebarSpace,
} from "./spaces"
import SidePanel from "./components/SidePanel"
import TasksPage, { cliTasks, deriveTasks, parseCliTaskTitle, type Task, type Tab } from "./components/Tasks"
import type { AppId, Bot, Look, Message, Prefs, Sticker } from "./data"
import { DEFAULT_PREFS, INITIAL_CONNECTIONS, MAX_PINS, normalizeLook } from "./data"
import { createGroup, groupState, refreshGroups, sendGroupMessage } from "./groups"
import { createMessageParking } from "./message-parking"
import { clock, previousUserPrompt, quotePrefix, uid, useIsDesktop } from "./lib"
import { planCardReply } from "./card-directive"
import { cardToText, weatherToText } from "./card-text"
import { parseStickerReply } from "./sticker-directive"
import { isRecord } from "./a2ui/protocol"
import { a2uiStore, surfacesForMessage } from "./a2ui/store"
import { upsertStableAssistantMessage } from "./a2ui/chat-row"
import { selectChatRowsToApply } from "./chat-feed"
import { taskResumeRouteCompatible } from "./task-inbox"
import { CANVAS_BG, fontScale, fontScaleFactor } from "./theme"
import { applyLanguagePref, t } from "./i18n"

/** 卡片围栏生成的消息用 sourceMessageId 派生的稳定 id：A2UI 流与快照两条路径
 *  可能都拆到同一条 assistant 消息，按 id 去重，避免同一张卡建两次。 */
const cardMsgId = (sourceId: string, index: number) => `${sourceId}:card:${index}`

/** 把一条正文解析出的卡片消息幂等地并入 bot，返回去掉围栏后的正文。 */
const mergeCardPlan = (
  botId: string,
  sourceId: string,
  rawText: string,
): { text: string; cards: Extract<Message, { kind: "card" | "weather" }>[] } => {
  let i = 0
  const plan = planCardReply(rawText, () => cardMsgId(sourceId, i++))
  return {
    text: plan.text,
    cards: plan.messages.filter(
      (m): m is Extract<Message, { kind: "card" | "weather" }> =>
        m.kind === "card" || m.kind === "weather",
    ),
  }
}

/** 引导完成标记经 `src/store.ts`（`nsh` 0.3 `Storage`）跨启动持久。 */
import { getItem, setItem, removeItem } from "./store"
// 资源注册：文件资源随主应用入包，入口引一次即生效（组件经 asset-registry 读；
// 见 asset-registry.ts 头注——跨目录宿主如组件画廊用 data: URL 注册）。
import "./face-assets"
import "./app-icons"
import "./ui-icons"
import "./fonts"
const OB_KEY = "bots.onboarded"
const writeOnboarded = () => {
  void setItem(OB_KEY, "1").catch(() => {
    /* 存储不可用：下次仍会显示引导 */
  })
}
const clearOnboarded = () => {
  void removeItem(OB_KEY).catch(() => {
    /* ignore */
  })
}

/** 偏好与已连应用也跨启动保留（2026-10-27 前只在内存，重启全回默认）。 */
const PREFS_KEY = "pally.prefs"
const CONN_KEY = "pally.connections"

/** 存量偏好解析：只收**同名同类型**的键，坏数据 / 旧版本缺字段一律落默认值。 */
function parsePrefs(raw: string | null): Prefs {
  const out: Prefs = { ...DEFAULT_PREFS }
  if (!raw) return out
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== "object") return out
    for (const k of Object.keys(DEFAULT_PREFS) as (keyof Prefs)[]) {
      const v = parsed[k]
      if (v !== undefined && typeof v === typeof DEFAULT_PREFS[k]) {
        (out as unknown as Record<string, unknown>)[k] = v
      }
    }
  } catch {
    /* 坏 JSON：落默认值 */
  }
  return out
}

/** 2026-11-04 前的默认连接快照（Mail / Calendar / Reminders 为 true）。
 *  旧版本会把这份默认值写进 Storage；读到时一次性清成「全部未连接」。 */
const LEGACY_DEFAULT_CONNECTIONS: Record<AppId, boolean> = {
  ...INITIAL_CONNECTIONS,
  reminders: true,
  calendar: true,
  mail: true,
}

/** 存量连接解析：只认 `INITIAL_CONNECTIONS` 里已知的应用键。 */
function parseConnections(raw: string | null): Record<AppId, boolean> {
  const out: Record<AppId, boolean> = { ...INITIAL_CONNECTIONS }
  if (!raw) return out
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== "object") return out
    for (const k of Object.keys(INITIAL_CONNECTIONS) as AppId[]) {
      if (typeof parsed[k] === "boolean") out[k] = parsed[k] as boolean
    }
    const legacyKeys = Object.keys(LEGACY_DEFAULT_CONNECTIONS) as AppId[]
    if (legacyKeys.every((k) => out[k] === LEGACY_DEFAULT_CONNECTIONS[k])) {
      return { ...INITIAL_CONNECTIONS }
    }
  } catch {
    /* 坏 JSON：落默认值 */
  }
  return out
}

/** 存量消息迁移：旧的「表情回应」(reactions[]) 收敛成一张贴纸——优先取用户
 *  自己点过的那颗（mine），否则取第一颗，其余丢弃；reactions 字段一并抹掉。
 *  2026-11-12 表情回应改造为贴纸后，历史数据一次性升级（随后由 debounce 写回）。 */
function legacySticker(raw: Message): Message {
  const reactions = (raw as { reactions?: { e: string; mine?: boolean }[] }).reactions
  if (!reactions?.length) return raw
  const pick = reactions.find((r) => r.mine) ?? reactions[0]!
  const next: Message & { reactions?: unknown } = { ...raw, sticker: { e: pick.e, by: "me" } }
  delete next.reactions
  return next
}

// 全局滚动条主题：仅原地淡入淡出（entrance: "fade"），避免滚动条出现时突兀的跨方向弹跳/滑入动画。
Scrollbar.setTheme({
  mode: "scrolling",
  motion: {
    idle: 1000,
    enter: 120,
    exit: 240,
    entrance: "fade",
    thumbHoverEntrance: "fade",
  },
  minThumbLength: 48,
  vertical: {
    style: {
      position: "absolute",
      top: 6,
      bottom: 6,
      right: 2,
      width: 10,
      padding: 2,
    },
    thumbStyle: {
      width: "100%",
      borderRadius: 999,
      backgroundColor: "rgba(0,0,0,0.22)",
    },
  },
  horizontal: {
    style: {
      position: "absolute",
      left: 6,
      right: 6,
      bottom: 2,
      height: 10,
      padding: 2,
    },
    thumbStyle: {
      height: "100%",
      borderRadius: 999,
      backgroundColor: "rgba(0,0,0,0.22)",
    },
  },
})

export function AppView(props: { bots?: Signal<Bot[]>; dev?: boolean } = {}): JSX.Element {

  // Storage 是异步的：null = 存量读取中（三态；读完成前不渲染引导页，
  // 免得已完成的用户每次启动都闪一下引导页）。与 `pally.bots` 合并读取，
  // 避免两者竞态或已有助理时因标记缺失被重新拉回引导页。
  const onboarded = signal<boolean | null>(null)
  // 未发出的会话草稿落盘在 `pally.drafts`，启动时读回（读回前 Composer 先渲染
  // 空框，读到后自动回填；用户在读回前已开始打字则以现场输入为准）。
  void hydrateDrafts()
  // Bot 列表从空开始：第一个助理由引导页（第 5 步）或「新建」创建。
  // 会话与任务亦经宿主桥（PallyBridgeView）与 `pally` CLI 保持联动。
  const bots = props.bots ?? signal<Bot[]>([])
  const activeId = signal("")
  // 非活跃助理只留 20 条摘要（离开时暂存最近 100 条，回来贴回）。
  createMessageParking(bots, activeId)
  const activeGroupId = signal("")
  const mobileView = signal<"list" | "chat">("list")
  /** 类 Arc 浏览器的侧边栏空间（默认「生活 / 工作」；持久化在本地 Storage）。 */
  const spaces = signal<SidebarSpace[]>(DEFAULT_SPACES)
  const activeSpaceId = signal<string>(DEFAULT_SPACES[0]!.id)
  const spacesLoaded = signal(false)
  void Promise.all([
    getItem(SPACES_KEY).catch(() => null),
    getItem(ACTIVE_SPACE_KEY).catch(() => null),
  ]).then(([spacesRaw, activeRaw]) => {
    const parsed = parseSpaces(spacesRaw)
    spaces.set(parsed)
    activeSpaceId.set(resolveSpaceId(parsed, activeRaw))
    spacesLoaded.set(true)
  })
  effect(() => {
    const list = spaces()
    const cur = activeSpaceId()
    if (!spacesLoaded()) return
    void setItem(SPACES_KEY, JSON.stringify(list)).catch(() => {})
    void setItem(ACTIVE_SPACE_KEY, cur).catch(() => {})
  })
  const selectSpace = (spaceId: string) => {
    const resolved = resolveSpaceId(spaces(), spaceId)
    activeSpaceId.set(resolved)
  }
  const createSpace = (input: { name: string; icon: IconsName; color: string }) => {
    const name = input.name.trim()
    if (!name) return
    const next: SidebarSpace = {
      id: uid("sp"),
      name,
      icon: input.icon,
      color: input.color,
    }
    spaces.update((list) => [...list, next])
    activeSpaceId.set(next.id)
  }
  const updateSpace = (id: string, patch: { name: string; icon: IconsName; color: string }) => {
    const name = patch.name.trim()
    if (!name) return
    spaces.update((list) =>
      list.map((s) => (s.id === id ? { ...s, name, icon: patch.icon, color: patch.color } : s)),
    )
  }
  const deleteSpace = (id: string) => {
    const cur = spaces()
    if (cur.length <= 1) return
    const rest = cur.filter((s) => s.id !== id)
    if (rest.length === cur.length) return
    const fallbackId = rest[0]!.id
    spaces.set(rest)
    if (activeSpaceId() === id) activeSpaceId.set(fallbackId)
    bots.update((bs) =>
      bs.map((b) => (b.spaceId === id ? { ...b, spaceId: fallbackId } : b)),
    )
    persistBotsNow()
  }
  const moveBotToSpace = (botId: string, spaceId: string) => {
    const resolved = resolveSpaceId(spaces(), spaceId)
    update(botId, (b) => ({ ...b, spaceId: resolved }))
    persistBotsNow()
  }
  const typing = signal<Record<string, boolean>>({})
  const tab = signal<Tab>("home")
  // 偏好 / 连接 / Bot 列表：先渲染默认值，存量（`Storage`，异步）读到即替换；读到之前
  // 不回写，免得把存量盖成默认值。
  const prefs = signal<Prefs>(DEFAULT_PREFS)
  const connections = signal(INITIAL_CONNECTIONS)
  /** 真实连接器状态来自 CLI；本地 `connections` 只保留给未接入的引导选项。 */
  const realConnections = computed<Record<AppId, boolean>>(() => {
    const live = liveConnectors()
    return {
      ...connections(),
      mail: !!live.mail,
      calendar: !!live.calendar,
      reminders: !!live.reminders,
      gmail: !!live.gmail,
      outlook: !!live.outlook,
      // health 不是 CLI 连接器：iOS 壳把 HealthSync 标记注进快照 connectors 段，
      // 桌面（无该数据源）回落本地偏好（恒为未连接）。
      health: (live as Record<string, boolean | undefined>).health ?? connections().health,
      // location 同理（ADR-0043）：两端壳都把真实开关态注进 connectors 段。
      location: (live as Record<string, boolean | undefined>).location ?? connections().location,
    }
  })
  /** 连接/断开走 CLI 真连接；未接入的应用仍只落本机偏好。 */
  const setConnection = (app: AppId, on: boolean) => {
    connectorError.set(null)
    if (
      app === "mail" ||
      app === "calendar" ||
      app === "reminders" ||
      app === "health" ||
      app === "location"
    ) {
      // health：HealthKit 在 iOS 壳里读（P1.12）；location：系统定位由两端壳读
      // （ADR-0043）——开关与授权都在壳里过，这里只转发意图。
      bridgeCommand(on ? "connectorConnect" : "connectorDisconnect", { id: app })
      return
    }
    if (app === "gmail" || app === "outlook") {
      if (!on) bridgeCommand("connectorDisconnect", { id: app })
      return
    }
    connections.update((c) => ({ ...c, [app]: on }))
  }
  const prefsLoaded = signal(false)
  const connsLoaded = signal(false)
  const botsLoaded = signal(false)
  // 历史版本（2026-11-02 前）的示例助理会随首次建 bot 被写进存储（bots.update
  // 前插 + 整体持久化）。这里按固定 id 清掉，避免假「日程助理」等永久混在用户
  // 数据里；真实 bot 的 id 是 `uid("b")` 随机后缀，不会撞上。
  const SAMPLE_BOT_IDS = ["b-calendar", "b-dev", "b-mail", "b-trip", "b-health"]
  /** Bot 持久化的键：索引（id 顺序）+ 每个助理一份正文。
   *
   * 为什么拆（2026-11-22 人工指示）：此前全部助理的历史消息合成一个 JSON——
   * 任何一条消息变动（回填 feedSeq、贴贴纸、来新消息）都要把**全部会话历史**
   * 整份序列化并写盘，长会话里每个字都在付「O(全部历史)」的税。拆开后一次
   * 写入只序列化变化的那一个助理；索引只在增删助理时改。旧键
   * `pally.bots`（Bot[]）首次启动时一次迁移到新格式，保留不删作兜底。 */
  const BOTS_INDEX_KEY = "pally.bots.index"
  const botKey = (id: string) => `pally.bot.${id}`
  /** 存量单个助理 → 当前形状：删样例、补头像 entity、旧表情回应收敛成贴纸。 */
  const parseStoredBot = (raw: string | null): Bot | null => {
    if (!raw) return null
    try {
      const b = JSON.parse(raw) as Bot
      if (!b || typeof b !== "object" || typeof b.id !== "string") return null
      if (SAMPLE_BOT_IDS.includes(b.id)) return null
      // 头像模型迁移：旧 Look（shape/face）一次性补 entity。
      // 同时把旧的表情回应收敛成一张贴纸（legacySticker）。
      return {
        ...b,
        ...normalizeLook(b),
        messages: (b.messages ?? []).map(legacySticker),
      }
    } catch {
      /* 坏数据：当它不存在 */
      return null
    }
  }
  /** 旧格式（全部助理一个数组）：只用于一次性迁移。 */
  const parseStoredBots = (raw: string | null): Bot[] => {
    if (!raw) return []
    try {
      const parsed = JSON.parse(raw) as Bot[]
      if (!Array.isArray(parsed) || parsed.length === 0) return []
      return parsed
        .filter((b) => b && !SAMPLE_BOT_IDS.includes(b.id))
        .map((b) => ({
          ...b,
          ...normalizeLook(b),
          messages: (b.messages ?? []).map(legacySticker),
        }))
    } catch {
      /* 坏数据：忽略，从空列表开始 */
      return []
    }
  }
  /** 索引（id 列表）；缺键 / 旧格式 / 坏数据 = null（走旧格式迁移）。 */
  const parseBotsIndex = (raw: string | null): string[] | null => {
    if (!raw) return null
    try {
      const parsed = JSON.parse(raw) as unknown
      if (!Array.isArray(parsed)) return null
      return parsed.filter((id): id is string => typeof id === "string" && id !== "")
    } catch {
      return null
    }
  }
  /** 已落盘的每个助理对象（同一引用 = 没变过）与索引（id 顺序）：
   *  只序列化 / 写盘真正变化的那一份（identity 比对，O(助理数) 且零序列化）。 */
  const savedBotRefs = new Map<string, Bot>()
  let savedIndexIds = ""
  void Promise.all([
    getItem(OB_KEY).catch(() => null),
    getItem(BOTS_INDEX_KEY).catch(() => null),
    getItem("pally.bots").catch(() => null),
  ]).then(async ([obRaw, indexRaw, legacyRaw]) => {
    const ids = parseBotsIndex(indexRaw)
    let cleaned: Bot[] = []
    if (ids) {
      const rows = await Promise.all(ids.map((id) => getItem(botKey(id)).catch(() => null)))
      cleaned = rows.map(parseStoredBot).filter((b): b is Bot => b !== null)
      for (const b of cleaned) savedBotRefs.set(b.id, b)
    } else {
      // 旧格式（一个数组）：一次迁移到「索引 + 每助理一份」，之后不再走这里。
      cleaned = parseStoredBots(legacyRaw)
      if (cleaned.length > 0) {
        await Promise.all(
          cleaned.map((b) => {
            savedBotRefs.set(b.id, b)
            return setItem(botKey(b.id), JSON.stringify(b)).catch(() => {})
          }),
        )
      }
    }
    if (cleaned.length > 0) {
      bots.set(cleaned)
      if (!cleaned.some((b) => b.id === activeId())) {
        activeId.set(cleaned[0]?.id ?? "")
      }
    }
    botsLoaded.set(true)
    const done = obRaw === "1" || cleaned.length > 0
    if (cleaned.length > 0 && obRaw !== "1") {
      // 已有用户创建的助理但引导标记缺失时自动补写，避免下次启动再次进入引导。
      writeOnboarded()
    }
    onboarded.set(done)
  })
  getItem(PREFS_KEY)
    .then((raw) => {
      prefs.set(parsePrefs(raw))
      prefsLoaded.set(true)
    })
    .catch(() => prefsLoaded.set(true))
  getItem(CONN_KEY)
    .then((raw) => {
      connections.set(parseConnections(raw))
      connsLoaded.set(true)
    })
    .catch(() => connsLoaded.set(true))
  // 持久化三件套：effect 里只读 signal 注册依赖，序列化与写盘挪进 500ms
  // debounce 回调（COMPAT C-60）。助理按「索引 + 每助理一份」落盘：回调里只
  // 序列化引用变过的那一个，没变的助理连 JSON.stringify 都不跑
  // （2026-11-22：此前每条消息都把全部会话历史整份序列化）。
  let botsTimer: any
  /** 把当前助理列表落盘：索引变化才写索引，引用变化才写该助理，删掉的清键。 */
  const flushBots = () => {
    const list = untracked(bots)
    const ids = list.map((b) => b.id)
    const index = JSON.stringify(ids)
    if (index !== savedIndexIds) {
      savedIndexIds = index
      void setItem(BOTS_INDEX_KEY, index).catch(() => {})
    }
    const live = new Set(ids)
    for (const b of list) {
      if (savedBotRefs.get(b.id) === b) continue
      savedBotRefs.set(b.id, b)
      void setItem(botKey(b.id), JSON.stringify(b)).catch(() => {})
    }
    // 删掉的助理：它的键一并清掉（savedBotRefs 里留下且已不在列表中的）。
    for (const id of Array.from(savedBotRefs.keys())) {
      if (live.has(id)) continue
      savedBotRefs.delete(id)
      void removeItem(botKey(id)).catch(() => {})
    }
  }
  /** 关键变更（新建 / 删除助理）立即落盘，避免 500ms 防抖窗口内重启丢数据。 */
  const persistBotsNow = () => {
    if (botsTimer) {
      clearTimeout(botsTimer)
      botsTimer = undefined
    }
    flushBots()
  }
  effect(() => {
    void bots()
    if (!botsLoaded()) return
    if (botsTimer) clearTimeout(botsTimer)
    botsTimer = setTimeout(() => {
      flushBots()
    }, 500)
    return () => {
      if (botsTimer) clearTimeout(botsTimer)
    }
  })
  let prefsTimer: any
  effect(() => {
    void prefs()
    if (!prefsLoaded()) return
    if (prefsTimer) clearTimeout(prefsTimer)
    prefsTimer = setTimeout(() => {
      void setItem(PREFS_KEY, JSON.stringify(prefs())).catch(() => {
        /* 写满 5 MB 才会失败；prefs 是很小的字符串 */
      })
    }, 500)
    return () => {
      if (prefsTimer) clearTimeout(prefsTimer)
    }
  })
  let connsTimer: any
  effect(() => {
    void connections()
    if (!connsLoaded()) return
    if (connsTimer) clearTimeout(connsTimer)
    connsTimer = setTimeout(() => {
      void setItem(CONN_KEY, JSON.stringify(connections())).catch(() => {})
    }, 500)
    return () => {
      if (connsTimer) clearTimeout(connsTimer)
    }
  })
  // 外观跟随 prefs（改开关当场生效，重启后由上面的回填恢复）。
  // 初始默认值已是 "system"，跳过无意义的首次调用，避免未授 statusBar 能力的最小权限壳在启动时打告警。
  let lastAppearance: Prefs["appearance"] = "system"
  effect(() => {
    const next = prefs().appearance
    if (next === lastAppearance) return
    lastAppearance = next
    try {
      setColorScheme(next)
    } catch {
      /* 未授予 statusBar 能力时静默跳过 */
    }
  })
  // 消息字号档同理：写进 theme 的模块级 signal，气泡与输入框在 JSX 里读。
  effect(() => fontScale.set(fontScaleFactor(prefs().fontScale)))
  // 界面语言跟随 prefs（支持 system / zh-CN / zh-TW / ja / ko / en），切换当场生效。
  effect(() => {
    applyLanguagePref(prefs().language)
  })

  const activeBot = () => bots().find((b) => b.id === activeId()) ?? bots()[0]

  const update = (id: string, fn: (b: Bot) => Bot) =>
    bots.update((bs) => bs.map((b) => (b.id === id ? fn(b) : b)))

  /** 左栏选中群组：与助理会话互斥，主区换成群聊。 */
  const selectGroup = (id: string) => {
    activeGroupId.set(id)
    mobileView.set("chat")
    void refreshGroups()
  }

  const createGroupAndSelect = async (d: { title: string; memberIds: string[]; idempotencyKey: string }) => {
    const id = await createGroup(d)
    selectGroup(id)
  }

  const createGroupAssignment = async (input: {
    groupId: string
    title: string
    recipientAgentId: string
    previewId: string
    idempotencyKey: string
  }) => {
    const result = await collaboration.assignments.create(input)
    void refreshGroups()
    return result
  }

  const cancelGroupAssignment = (groupId: string, assignmentId: string) => {
    void collaboration.assignments
      .cancel({ groupId, assignmentId, idempotencyKey: cancellationIdempotencyKey(assignmentId) })
      .then(() => refreshGroups())
      .catch(() => refreshGroups())
  }

  const push = (id: string, msg: Message, silent = false) => {
    // 新行的入场动画走气泡自己的原生 enterMotion（Messages.tsx）；这里不再配
    // 全局 LayoutAnimation——它会补间整个窗口的布局（消息越长补的行越多），
    // 且把补间窗口内的其他布局变化（composer 高度）卷进同一个 spring，
    // 是长会话掉帧的主要来源（COMPAT C-60）。silent 用于启动补放历史：
    // 只补消息，不刷未读 / 时间（那些副作用只属于新到的回复）。
    update(id, (b) => ({
      ...b,
      messages: [...b.messages, msg.sentAt ? msg : { ...msg, sentAt: Date.now() }],
      ...(silent ? {} : { time: clock(), unread: b.unread || id !== activeId() }),
    }))
  }

  // 卡片消息的 feed 入口：副作用与 push 相同，但带 sentAt 时按时间戳插位而
  // 不是尾部追加——补放旧行时卡片要落回正文行的时间位置（同
  // upsertStableAssistantMessage 的 insertSentAt 口径），尾部追加会排错日次。
  const pushAt = (id: string, msg: Message, silent = false) => {
    update(id, (b) => {
      const full = msg.sentAt ? msg : { ...msg, sentAt: Date.now() }
      const at = b.messages.findIndex((m) => (m.sentAt ?? 0) > (full.sentAt ?? 0))
      return {
        ...b,
        messages: at < 0 ? [...b.messages, full] : [...b.messages.slice(0, at), full, ...b.messages.slice(at)],
        ...(silent ? {} : { time: clock(), unread: b.unread || id !== activeId() }),
      }
    })
  }

  const patch = (id: string, msgId: string, fn: (m: Message) => Message) =>
    update(id, (b) => ({
      ...b,
      messages: b.messages.map((m) => (m.id === msgId ? fn(m) : m)),
    }))

  const upsertStreamMessage = (botId: string, taskId: string | undefined, sourceMessageId: string, text: string, streamId?: string, streamComplete = true, insertSentAt?: number, silent = false) => {
    update(botId, (b) => ({
      ...b,
      messages: upsertStableAssistantMessage(b.messages, { botId, taskId, sourceMessageId }, text, streamId, streamComplete, insertSentAt),
      // silent：启动补放历史只补正文，不把未读 / 侧栏时间刷成本次启动时刻。
      ...(silent ? {} : { time: clock(), unread: b.unread || botId !== activeId() }),
    }))
  }

  // 会话卡只剩一个动作：编辑/回填输入框。
  // 审批确认走应用内 Kit 弹窗（ADR-0035），决定仍由 `pally` CLI 判定。
  // 贴纸：每条消息最多一张，emoji=null 撕下，否则覆盖为新的（by 缺省 me）。
  const withSticker = (m: Message, emoji: string | null, by: "me" | "bot"): Message => {
    const sticker: Sticker | undefined = emoji === null ? undefined : { e: emoji, by }
    return { ...m, sticker }
  }
  const actions: Actions = {
    edit: (msgId, text) => {
      editingMessageId.set(msgId)
      composerDraft.set({ text, nonce: Date.now() })
    },
    // 卡片快捷追问：只回填输入框（不自动发送），用户可改可确认；正在编辑时
    // 顺带退出编辑态——回填的是新消息草稿，不能悄悄变成「原地改那条」。
    compose: (text) => {
      editingMessageId.set(null)
      composerDraft.set({ text, nonce: Date.now() })
    },
    // 引用消息：输入框挂上引用条，发送时把被引内容折成引用头随正文发出。
    // 引用与编辑互斥——挂引用就退出编辑态（同 compose 的理由）。
    // 文字气泡引正文；卡片与 ready 天气引确定性转写（card-text.ts，与悬停复制同源）
    // ——算出来的卡片恰是最想拿回来追问的内容。
    quote: (msgId) => {
      const owner = bots().find((b) => b.messages.some((m) => m.id === msgId))
      const target = owner?.messages.find((m) => m.id === msgId)
      if (!owner || !target) return
      const text =
        target.kind === "user" || target.kind === "bot"
          ? target.text
          : target.kind === "card"
            ? cardToText(target.card)
            : target.kind === "weather" && target.state === "ready" && target.data
              ? weatherToText(target.data)
              : ""
      if (text.trim() === "") return
      editingMessageId.set(null)
      quoting.set({
        botId: owner.id,
        id: target.id,
        who: target.kind === "user" ? "我" : owner.name,
        at: target.sentAt,
        text,
      })
    },
    // 失败任务重试：按原 prompt 给该助理重发一次（走同一条发送 → 建任务链路）。
    retry: (botId, text) => sendTo(botId, text),
    // 重新生成：按这条回复之前最近一条用户原话重跑该回合（走编辑重发同一链路：
    // 以该问题的 feed seq 为锚，其后本地消息收起、回复重来；不标「已编辑」）。
    regenerate: (msgId) => {
      const owner = bots().find((b) => b.messages.some((m) => m.id === msgId))
      const prompt = owner ? previousUserPrompt(owner.messages, msgId) : null
      if (!owner || !prompt || prompt.feedSeq === undefined) {
        announce(t("app.noPromptToRegenerate"))
        return
      }
      editAndResend(prompt.id, prompt.text, false)
    },
    // 贴贴纸：按消息 id 全局找一次（消息只属于一个 bot），改完随 bots 持久化。
    stick: (msgId, emoji, by = "me") => {
      bots.update((bs) =>
        bs.map((b) =>
          b.messages.some((m) => m.id === msgId)
            ? {
                ...b,
                messages: b.messages.map((m) => (m.id === msgId ? withSticker(m, emoji, by) : m)),
              }
            : b,
        ),
      )
    },
  }

  const queuedMessages = signal<QueuedItem[]>([])
  /** 前台回合在跑（「助理正在回复」）：token → 回合；回执前 token 用 requestId、回执后
   *  换成 streamId，收到 complete / error 帧或启动失败即删。`messageId` 是这一回合落字
   *  的那条助手消息（回执里给），三点气泡靠它判断「已经开始吐字了」。纯对话回合不建
   *  任务（owner 是伪任务 `chat:<bot>`），所以气泡不能挂在 `typing`（有 CLI 任务）上。 */
  const replyingTurns = new Map<string, { botId: string; messageId: string | null }>()
  /** 兜底计时：正常回合由 complete / error 帧收尾；终端帧丢了（SSE 断在最后一段、
   *  CLI 中途重启）时不能让回合永远挂在 chatReplying 上——任务早完成、也没新回复，
   *  三点气泡却一直转。每收到一帧就续期，15s 无帧即收。CLI 首字等待上限 8s、
   *  桌面读流超时 10s，正常回合远早于此。 */
  const replyWatchTimers = new Map<string, ReturnType<typeof setTimeout>>()
  const clearReplyWatch = (token: string) => {
    const timer = replyWatchTimers.get(token)
    if (timer) clearTimeout(timer)
    replyWatchTimers.delete(token)
  }
  const armReplyWatch = (token: string) => {
    clearReplyWatch(token)
    replyWatchTimers.set(token, setTimeout(() => {
      replyWatchTimers.delete(token)
      if (!replyingTurns.has(token)) return
      replyingTurns.delete(token)
      syncChatReplying()
    }, 15_000))
  }
  /** 某助理的最后一条活动任务刚翻成终态：这一刻起不该再显示「思考中」。
   *  把该助理还没落字的前台回合立刻收掉，不等 SSE 终端帧——它可能比任务终态
   *  晚到，甚至根本不来（任务完成了、没有新回复，三点气泡却还挂着）。已落字
   *  的回合不碰：正文一出现气泡本就让位，complete 帧随后正式收尾。 */
  const sweepFinishedReplies = (botId: string) => {
    let changed = false
    const allBots = untracked(bots)
    for (const [token, turn] of Array.from(replyingTurns.entries())) {
      if (turn.botId !== botId) continue
      const id = turn.messageId
      const hasText = !!id && allBots.some((b) =>
        b.id === botId &&
        b.messages.some((m) => m.id === id && m.kind === "bot" && m.text.trim() !== ""),
      )
      if (hasText) continue
      replyingTurns.delete(token)
      clearReplyWatch(token)
      changed = true
    }
    if (changed) syncChatReplying()
  }
  /** 回复行落进会话即收气泡（chatSend 无流式回执；看门狗与任务终态兜底）。 */
  const endReplyingForBot = (botId: string) => {
    let changed = false
    for (const token of Array.from(replyingTurns.keys())) {
      if (replyingTurns.get(token)?.botId !== botId) continue
      replyingTurns.delete(token)
      clearReplyWatch(token)
      changed = true
    }
    if (changed) syncChatReplying()
  }
  /** botId → 正在回复 / botId → 该助理各回合落字的助手消息 id（还没吐字 = 空数组）。 */
  const chatReplying = signal<Record<string, boolean>>({})
  const chatReplyingMessages = signal<Record<string, string[]>>({})
  const syncChatReplying = () => {
    const bots: Record<string, boolean> = {}
    const messages: Record<string, string[]> = {}
    for (const turn of replyingTurns.values()) {
      bots[turn.botId] = true
      if (turn.messageId) messages[turn.botId] = [...(messages[turn.botId] ?? []), turn.messageId]
    }
    chatReplying.set(bots)
    chatReplyingMessages.set(messages)
  }
  const beginReplying = (token: string, botId: string, messageId: string | null = null) => {
    replyingTurns.set(token, { botId, messageId })
    armReplyWatch(token)
    syncChatReplying()
  }
  const endReplying = (token: string) => {
    clearReplyWatch(token)
    if (!replyingTurns.delete(token)) return
    syncChatReplying()
  }
  // 掉线后帧不会再来了：把在跑的回合标干净，别让三点气泡挂在屏幕上。
  effect(() => {
    if (bridgeStatus() === "online" || replyingTurns.size === 0) return
    for (const token of Array.from(replyingTurns.keys())) clearReplyWatch(token)
    replyingTurns.clear()
    syncChatReplying()
  })
  /** 桥掉线横幅的手动关闭标记；恢复在线后自动重置（见根部 effect）。 */
  const bannerDismissed = signal(false)
  effect(() => {
    if (bridgeStatus() === "online") bannerDismissed.set(false)
  })
  /** 「编辑消息」的草稿：nonce 变化即触发输入框回填一次（同一文本可重复编辑）。 */
  const composerDraft = signal<{ text: string; nonce: number } | null>(null)
  /** 正在编辑的用户消息 id：发送时原地更新该条并重跑回合，不再追加重复消息。 */
  const editingMessageId = signal<string | null>(null)
  /** 当前引用：被引消息的内容与它所属的会话（发送时只对同会话生效）。 */
  const quoting = signal<{ botId: string; id: string; who: string; at?: number; text: string } | null>(null)
  // 切换助理即退出编辑态：编辑的是原助理的消息，换人后继续编辑容易发错对象。
  // 引用同理（引用头属于被引的那条会话）。
  effect(() => {
    void activeId()
    editingMessageId.set(null)
    quoting.set(null)
  })
  /** 本会话的引用（别的会话挂着的引用不在输入框上显示）。 */
  const activeQuote = () => {
    const q = quoting()
    return q && q.botId === activeId() ? q : null
  }

  /** 发送即双写（双 Agent，ADR-0033）：用户消息落对话 feed + 派发后台任务，
   *  前台 Chat Agent 当场先回一句（≤8s，随 chatMessages 事件回填）；后台每轮
   *  产出经通知泵汇报给前台（{{report}} 原文展开 / 转述 / 静默），忙则排队。
   *  该助理绑定了自己的模型就一并带上（创建时钉扎；缺省 = 全局默认）。 */
  const sendTo = (botId: string, text: string, quote?: { id: string; who: string; at?: number; text: string }) => {
    const msgId = uid()
    push(botId, { id: msgId, kind: "user", text, quote })
    queuedMessages.update((q) => [
      ...q,
      {
        id: msgId,
        botId,
        text,
        status: "queued",
      },
    ])
    const bot = bots().find((b) => b.id === botId)
    const turn = uid()
    beginReplying(turn, botId)
    try {
      bridgeCommand("chatSend", {
        prompt: text,
        botId,
        modelProfile: bot?.model ?? null,
        requestId: turn,
      })
    } catch (error) {
      endReplying(turn)
      queuedMessages.update((items) => items.filter((item) => item.id !== msgId))
      push(botId, {
        id: uid(),
        kind: "system",
        text: t("app.sendFailed", { reason: error instanceof Error ? error.message : t("app.connectionUnavailable") }),
        // 带原始 prompt：消息行的「重试」据此重发一次。
        retry: { text },
      })
    }
  }
  const send = (text: string) => {
    const editingId = editingMessageId()
    editingMessageId.set(null)
    if (editingId) {
      editAndResend(editingId, text)
      return
    }
    // 引用头随正文一起发（拼成 markdown blockquote，CLI 与助理都能看到出处），
    // 同时把被引消息快照存进结构化字段：气泡据此把引用头折叠成可点的引用 chip
    // （点按跳回原消息）。发送即消费——不管成功失败都不再挂着。
    const q = activeQuote()
    quoting.set(null)
    sendTo(
      activeId(),
      q ? `${quotePrefix(q.who, q.at, q.text)}\n\n${text}` : text,
      q ? { id: q.id, who: q.who, at: q.at, text: q.text } : undefined,
    )
  }

  /** 编辑重发：被编辑的消息原地更新为新正文（其后本地消息一并收起，重答从
   *  这里开始——CLI 同口径以该行 seq 为锚重跑回合），不追加重复消息。
   *  没有 feed 游标的消息（升级前的旧会话）退回普通发送。
   *  `stamp` 控制是否记「已编辑」：重新生成只是原样重跑，不该给那条问题盖上
   *  编辑标记。 */
  const editAndResend = (msgId: string, text: string, stamp = true) => {
    const owner = bots().find((b) => b.messages.some((m) => m.id === msgId))
    const target = owner?.messages.find((m) => m.id === msgId)
    if (!owner || !target || target.kind !== "user" || !target.feedSeq) {
      sendTo(activeId(), text)
      return
    }
    const botId = owner.id
    const idx = owner.messages.findIndex((m) => m.id === msgId)
    const truncated = owner.messages.slice(idx + 1)
    const droppedSeqs = new Set<number>()
    for (const m of truncated) {
      if (m.kind === "user" && typeof m.feedSeq === "number" && m.feedSeq > 0) {
        droppedSeqs.add(m.feedSeq)
      } else if (m.kind === "bot" && /^\d+$/.test(m.id)) {
        const seq = Number.parseInt(m.id, 10)
        if (seq > 0) droppedSeqs.add(seq)
      } else if (m.kind === "card" || m.kind === "weather") {
        const match = /^(\d+):card:\d+$/.exec(m.id)
        if (match) {
          const seq = Number.parseInt(match[1]!, 10)
          if (seq > 0) droppedSeqs.add(seq)
        }
      }
    }
    update(botId, (b) => ({
      ...b,
      messages: b.messages
        .slice(0, idx + 1)
        .map((m) => (m.id === msgId && m.kind === "user" ? (stamp ? { ...m, text, editedAt: Date.now() } : m) : m)),
      time: clock(),
    }))
    persistBotsNow()
    if (droppedSeqs.size > 0) {
      for (const seq of droppedSeqs) consumedRowTexts.delete(seq)
      chatFeed.update((rows) => rows.filter((r) => !(r.bot_id === botId && droppedSeqs.has(r.seq))))
    }
    queuedMessages.update((q) => [...q, { id: msgId, botId, text, status: "queued" }])
    const turn = uid()
    beginReplying(turn, botId)
    try {
      bridgeCommand("chatSend", {
        prompt: text,
        botId,
        modelProfile: owner.model ?? null,
        editSeq: target.feedSeq,
        requestId: turn,
      })
    } catch (error) {
      endReplying(turn)
      queuedMessages.update((items) => items.filter((item) => item.id !== msgId))
      push(botId, {
        id: uid(),
        kind: "system",
        text: t("app.sendFailed", { reason: error instanceof Error ? error.message : t("app.connectionUnavailable") }),
        retry: { text },
      })
    }
  }

  // 任务状态联动（发送条目绑定 / 审批卡去重）。任务结果**不再**由这里回填——
  // 双 Agent 模式（ADR-0033）下回复经前台 Chat Agent 的对话 feed 进会话。
  const handledTaskIds = new Set<string>()
  /** 已推进会话的审批卡（按审批 id 去重；同一任务再次停在闸门会有新 id）。 */
  const handledApprovalIds = new Set<string>()
  const handledAskIds = new Set<string>()
  const sessionStartTime = Date.now()

  // ---------- 对话 feed（ADR-0033）：Chat Agent 的回复进会话 ----------
  // 游标持久化（`pally.chatSeq`）；两路到达（即时事件 + 快照 chat 段）靠 seq 去重。
  const CHAT_SEQ_KEY = "pally.chatSeq"
  let chatCursor: number | null = null
  let chatCursorLoaded = false
  let chatBuffered: ChatFeedRow[] = []
  // 已消费行的正文快照：A2UI 流回合的 feed 行是「回合开始即插空行、正文随帧
  // 原地 UPDATE」（seq 不变）——只按 `seq > 游标` 判新，游标越过在逧行后，完成
  // 后的正文永远到不了（2026-11-17 人工报「发了消息，对话里不显示回复」）。
  // 行 seq → 上次应用的正文；正文变了就重放（upsert 按稳定 id 幂等）。
  const consumedRowTexts = new Map<number, string>()
  // 「正文变了就重放」只可能命中轮询/快照窗口内的行（API 上限 200 行，游标只
  // 前进、更老的行不会被重投）；裁到窗口余量，长会话不吃内存。
  const trimConsumedRowTexts = () => {
    if (consumedRowTexts.size <= 240) return
    const keep = new Set([...consumedRowTexts.keys()].sort((a, b) => b - a).slice(0, 200))
    for (const seq of consumedRowTexts.keys()) if (!keep.has(seq)) consumedRowTexts.delete(seq)
  }
  getItem(CHAT_SEQ_KEY)
    .then((raw) => {
      const n = raw ? Number.parseInt(raw, 10) : Number.NaN
      if (Number.isFinite(n)) chatCursor = n
      chatCursorLoaded = true
      if (chatBuffered.length > 0) consumeChatRows(chatBuffered)
      chatBuffered = []
    })
    .catch(() => {
      chatCursorLoaded = true
      if (chatBuffered.length > 0) consumeChatRows(chatBuffered)
      chatBuffered = []
    })

  const persistChatCursor = () => {
    void setItem(CHAT_SEQ_KEY, String(chatCursor ?? 0)).catch(() => {})
  }

  const consumeChatRows = (rows: ChatFeedRow[]) => {
    if (!chatCursorLoaded) {
      chatBuffered = [...chatBuffered, ...rows]
      return
    }
    // 无游标（本版本首启）：旧 feed 全是历史，只推进游标不回放；正文快照记下，
    // 升级后在途回合完成时仍能按「正文变了」重放。
    if (chatCursor === null) {
      chatCursor = rows.reduce((m, r) => Math.max(m, r.seq), 0)
      persistChatCursor()
      for (const row of rows) consumedRowTexts.set(row.seq, row.text)
    }
    const toApply = selectChatRowsToApply(rows, chatCursor as number, consumedRowTexts)
    if (toApply.length === 0) {
      trimConsumedRowTexts()
      return
    }
    const prevCursor = chatCursor as number
    let nextCursor = prevCursor
    for (const row of toApply) if (row.seq > nextCursor) nextCursor = row.seq
    if (nextCursor !== prevCursor) {
      chatCursor = nextCursor
      persistChatCursor()
    }
    for (const row of toApply) {
      // 启动补放判定（要在记快照之前算）：游标内、从未记过正文快照的旧行 =
      // 启动历史补放——内容幂等重放，但副作用不重放（不刷未读 / 时间、不重贴
      // 可能已被用户撕掉的贴纸）。
      const replayed = row.seq <= prevCursor && !consumedRowTexts.has(row.seq)
      const bot = bots().find((b) => b.id === row.bot_id)
      // bots 尚未从存储恢复（快照先到）：先不记正文快照，等本 effect 随 bots()
      // 重跑时重试——记了就等于「已消费」，bots 恢复后 seen 命中、整段历史丢了。
      if (!bot) continue
      consumedRowTexts.set(row.seq, row.text)
      // 助理贴纸围栏（```sticker）：先拆出来，贴到该回复**时间上之前**最近一条
      // 用户消息左下角（by:"bot"，走 PeelSticker 的「贴上」入场；助理不贴自己的
      // 回复）。补放的旧行不能贴到会话尾部当前那条上，按 created_at 找归主。
      // 围栏从正文剥掉后再解析卡片。启动补放不重贴（撕掉的不该复活）。
      const reply = parseStickerReply(row.text)
      if (reply.sticker && !replayed) {
        const lastUser = [...bot.messages].reverse().find((m) => m.kind === "user" && (m.sentAt ?? 0) <= row.created_at)
        if (lastUser) actions.stick(lastUser.id, reply.sticker, "bot")
      }
      // 回复里的结构化围栏（天气 / 地图 / 小票…）直接生成为 ready 态卡片消息。
      const stableId = typeof row.source_message_id === "string" && row.source_message_id.length > 0 ? row.source_message_id : null
      const taskId = typeof row.task_id === "string" && row.task_id.length > 0 ? row.task_id : undefined
      const plan = mergeCardPlan(row.bot_id, stableId ?? String(row.seq), reply.text)
      if (stableId) {
        const existing = bot.messages.find((m) => m.kind === "bot" && m.id === stableId && (!taskId || !m.taskId || m.taskId === taskId))
        const resolvedTaskId = taskId ?? (existing?.kind === "bot" ? existing.taskId : undefined)
        const hasSurface = surfacesForMessage(row.bot_id, stableId, resolvedTaskId).length > 0
        const hasText = plan.text.length > 0
        // 新建行用 feed 行的 created_at 落位（补放旧行时才能插回正确的时间顺序）。
        if (hasText || hasSurface || existing) upsertStreamMessage(row.bot_id, resolvedTaskId, stableId, plan.text, undefined, true, row.created_at, replayed)
      } else if (plan.text && !replayed) push(row.bot_id, { id: uid(), kind: "bot", text: plan.text })
      for (const item of plan.cards) {
        // 卡片与同回合正文共用 created_at：补放时按时间插位，不挂到会话尾部。
        if (!bot.messages.some((m) => m.id === item.id)) pushAt(row.bot_id, { ...item, sentAt: row.created_at }, replayed)
      }
    }
    // 回复已进会话：该 bot 的「正在回复」气泡收掉（chatSend 无流式回执，
    // 收尾 = 内容到达 + 任务终态 + 看门狗三路兜底）。
    if (toApply.length > 0) {
      for (const botId of new Set(toApply.map((r) => r.bot_id))) endReplyingForBot(botId)
    }
    trimConsumedRowTexts()
  }

  let restoredA2UI = false
  effect(() => {
    const botIds = bots().map((item) => item.id)
    if (!botIds.length || restoredA2UI) return
    restoredA2UI = true
    void a2uiStore.loadKnown(botIds)
  })
  // chat.send 响应的 userSeq 回执：回填刚发出那条用户消息的 feedSeq——
  // 编辑重发从此有 CLI feed 锚（与旧流式回执同口径，通道换成 chatSend）。
  effect(() => {
    const receipt = chatSendReceipt()
    if (!receipt) return
    chatSendReceipt.set(null)
    const bot = bots().find((b) => b.id === receipt.botId)
    if (!bot) return
    const pending = [...bot.messages].reverse().find((m) => m.kind === "user" && !m.feedSeq)
    if (pending) {
      patch(receipt.botId, pending.id, (m) =>
        m.kind === "user" && !m.feedSeq ? { ...m, feedSeq: receipt.userSeq } : m,
      )
    }
  })
  effect(() => {
    const err = chatSendError()
    if (!err) return
    chatSendError.set(null)
    endReplyingForBot(err.botId)
    queuedMessages.update((items) => {
      const idx = items.findIndex((item) => item.botId === err.botId && item.text === err.prompt)
      return idx < 0 ? items : [...items.slice(0, idx), ...items.slice(idx + 1)]
    })
    push(err.botId, {
      id: uid(),
      kind: "system",
      text: t("app.sendFailed", { reason: err.error }),
      retry: err.prompt ? { text: err.prompt } : undefined,
    })
  })
  effect(() => {
    void bots()
    consumeChatRows(chatFeed())
  })

  // 引导完成后拉一次群组；之后只有当前群组在屏时才随协作事件刷新，
  // 避免后台每来一条事件就整表 get_group。
  effect(() => {
    if (onboarded() !== true || bridgeStatus() !== "online") return
    void refreshGroups()
  })
  // 桥在线后拉一次 IM 连接 / 绑定状态：灵动岛与侧栏的通道徽标同源
  // （im-providers 共享信号；通讯页连接 / 绑定 / 解绑也会刷新它）。
  effect(() => {
    if (bridgeStatus() !== "online") return
    void refreshImStatus()
  })

  const billingStatus = signal<BillingStatusView | null>(null)
  let billingStatusSeq = 0
  const refreshBillingStatus = (force = false) => {
    const seq = ++billingStatusSeq
    void settingsCall(force ? "billing.status.refresh" : "billing.status").then((res) => {
      if (seq !== billingStatusSeq) return
      if (res.ok && res.data && typeof res.data === "object") {
        billingStatus.set(res.data as BillingStatusView)
      }
    })
  }
  effect(() => {
    if (bridgeStatus() !== "online") return
    refreshBillingStatus(false)
  })
  let groupsRefreshTimer: number | undefined
  effect(() => {
    if (!activeGroupId()) return
    const event = collaborationEvent()
    if (!event) return
    clearTimeout(groupsRefreshTimer)
    groupsRefreshTimer = setTimeout(() => {
      groupsRefreshTimer = undefined
      void refreshGroups()
    }, 150)
  })

  effect(() => {
    const tasks = liveTasks()
    if (!Array.isArray(tasks)) return
    // 审批快照与任务快照可能先后到达：这里一并订阅，审批到达后重新推进会话。
    const approvals = liveApprovals()
    // ask_user 的待答问题：同一次 effect 订阅，问题到达即推进对应会话。
    const asks = liveAsks()

    if (handledTaskIds.size > 500) {
      const arr = Array.from(handledTaskIds)
      handledTaskIds.clear()
      for (const id of arr.slice(arr.length - 200)) {
        handledTaskIds.add(id)
      }
    }
    if (handledApprovalIds.size > 500) {
      const arr = Array.from(handledApprovalIds)
      handledApprovalIds.clear()
      for (const id of arr.slice(arr.length - 200)) {
        handledApprovalIds.add(id)
      }
    }
    if (handledAskIds.size > 500) {
      const arr = Array.from(handledAskIds)
      handledAskIds.clear()
      for (const id of arr.slice(arr.length - 200)) {
        handledAskIds.add(id)
      }
    }

    // 本轮会话开始前就已结束的任务 = 历史，不归本模块回填。
    // **每次快照都重新登记**（且排在裁剪之后）：模块启动时 `liveTasks` 还是
    // 初始空数组（宿主桥的首个快照还没到），一次性播种会把这次空数组当成
    // 「已播种」，等真实快照带着历史任务到达时不再播种 → 每次启动都把旧的
    // succeeded / failed 任务当新任务回填，同一条回答在会话里重复出现
    // （实测一条回复被推了三次）。
    for (const t of tasks) {
      if (
        (t.state === "succeeded" ||
          t.state === "failed" ||
          t.state === "rejected" ||
          t.state === "timed_out") &&
        (!t.created_at || t.created_at < sessionStartTime)
      ) {
        handledTaskIds.add(t.id)
      }
    }

    // ask_user：按 task_id 反查归属助理推提问卡（查不到归属就不推，
    // 问题仍可在任务详情看到）。消失的由卡片 settled 态兜底，不撤消息。
    for (const ask of asks) {
      if (handledAskIds.has(ask.request_id)) continue
      handledAskIds.add(ask.request_id)
      const botId = ask.task_id
        ? parseCliTaskTitle(tasks.find((t) => t.id === ask.task_id)?.title ?? "").botId
        : null
      if (!botId) continue
      push(botId, {
        id: uid(),
        kind: "ask",
        requestId: ask.request_id,
        taskId: ask.task_id ?? undefined,
      })
    }

    let queueItems = queuedMessages()
    let queueChanged = false

    for (const t of tasks) {
      if (t.title && t.title.startsWith("bot:")) {
        const parsed = parseCliTaskTitle(t.title)
        const botId = parsed.botId
        if (!botId) continue
        const promptText = parsed.text

        if (t.state === "running" || t.state === "queued") {
          // 关联发送条目的状态和 taskId（仅在有变化时更新）
          const updated = queueItems.map((item) => {
            if (
              item.botId === botId &&
              (!item.taskId || item.taskId === t.id) &&
              item.text === promptText
            ) {
              if (item.taskId !== t.id || item.status !== t.state) {
                queueChanged = true
                return {
                  ...item,
                  taskId: t.id,
                  status: t.state as "queued" | "running",
                }
              }
            }
            return item
          })
          if (queueChanged) {
            queueItems = updated
          }
        }

        if (t.state === "waiting_approval") {
          const approval = approvals.find((a) => a.task_id === t.id)
          if (approval && !handledApprovalIds.has(approval.id)) {
            handledApprovalIds.add(approval.id)
            // 停在闸门时不再显示为「排队中」：会话里给审批卡。
            const filtered = queueItems.filter((item) => {
              if (item.taskId === t.id) return false
              if (item.botId === botId && item.text === promptText) return false
              return true
            })
            if (filtered.length !== queueItems.length) {
              queueItems = filtered
              queueChanged = true
            }
            push(botId, {
              id: uid(),
              kind: "approval",
              approvalId: approval.id,
              taskId: t.id,
            })
          }
        }

        if (t.state === "succeeded" && !handledTaskIds.has(t.id)) {
          handledTaskIds.add(t.id)
          // 任务完成，从排队列表中移除（回复由对话 feed 进会话，不在这里回填）
          const filtered = queueItems.filter((item) => {
            if (item.taskId === t.id) return false
            if (item.botId === botId && item.text === promptText) return false
            return true
          })
          if (filtered.length !== queueItems.length) {
            queueItems = filtered
            queueChanged = true
          }
        } else if (
          (t.state === "failed" ||
            t.state === "rejected" ||
            t.state === "timed_out" ||
            t.state === "cancelled") &&
          !handledTaskIds.has(t.id)
        ) {
          handledTaskIds.add(t.id)
          // 任务结束，从排队列表中移除（失败说明由 Chat Agent 转达，见 ADR-0033）
          const filtered = queueItems.filter((item) => {
            if (item.taskId === t.id) return false
            if (item.botId === botId && item.text === promptText) return false
            return true
          })
          if (filtered.length !== queueItems.length) {
            queueItems = filtered
            queueChanged = true
          }
        }
      }
    }

    if (queueChanged) {
      queuedMessages.set(queueItems)
    }
  })

  // 「工作中」= 还有 running / queued 的 CLI 任务（回复经对话 feed 进会话；
  // 任务结束到汇报转达之间的一两秒不再伪装「工作中」）。
  effect(() => {
    const tasks = liveTasks()
    if (!Array.isArray(tasks)) return
    const map: Record<string, boolean> = {}
    for (const t of tasks) {
      if (!t.title || !t.title.startsWith("bot:")) continue
      if (t.state !== "running" && t.state !== "queued") continue
      const botId = parseCliTaskTitle(t.title).botId
      if (botId) map[botId] = true
    }
    const prevTyping = typing()
    const keysA = Object.keys(prevTyping)
    const keysB = Object.keys(map)
    let typingChanged = keysA.length !== keysB.length
    if (!typingChanged) {
      for (const k of keysB) {
        if (prevTyping[k] !== map[k]) {
          typingChanged = true
          break
        }
      }
    }
    if (typingChanged) {
      typing.set(map)
      // 任务刚收尾（running / queued → 终态或等审批）的助理：气泡没有理由再挂。
      for (const botId of Object.keys(prevTyping)) {
        if (!map[botId]) sweepFinishedReplies(botId)
      }
    }
  })

  // CLI 在任务终态落库的同一点推来通知：不等下一轮快照，立刻收掉该助理
  // 尚未落字的前台回合（会话尾部「处理中」气泡的唯一残留来源）。
  effect(() => {
    const notice = taskTerminal()
    if (!notice) return
    const task = liveTasks().find((t) => t.id === notice.taskId)
    const botId = parseCliTaskTitle(task?.title ?? "").botId
    if (botId) sweepFinishedReplies(botId)
  })
  effect(() => {
    taskTerminalResync()
    for (const b of bots()) sweepFinishedReplies(b.id)
  })

  const select = (id: string) => {
    activeGroupId.set("")
    activeId.set(id)
    mobileView.set("chat")
    const target = bots().find((b) => b.id === id)
    if (target) {
      activeSpaceId.set(botSpaceId(target, spaces()))
    }
    update(id, (b) => ({ ...b, unread: false }))
  }

  /** NewBotDialog / Onboarding 的收尾：建 Bot（不再替用户发第一条消息）+ 权限卡。 */
  const create = async (d: {
    name: string
    desc: string
    look: Look
    soul?: string
  }): Promise<string> => {
    const id = uid("b")
    const nb: Bot = {
      id,
      name: d.name,
      desc: d.desc,
      ...d.look,
      time: clock(),
      spaceId: activeSpaceId(),
      // 创建即完成：只留一条「你创建了 X」的记录，不替用户把招募描述发成第一条消息。
      // 描述留在 `desc`（侧栏副标题 / 助理卡片），发不发第一条由用户自己决定。
      messages: [{ id: uid(), kind: "system", text: t("app.createdBot", { name: d.name }) }],
      // Soul 底稿（P1.26）：真源在 CLI `souls` 表，这里只存镜像供表单回显。
      soul: d.soul?.trim() || undefined,
    }
    bots.update((bs) => [nb, ...bs])
    activeGroupId.set("")
    activeId.set(id)
    mobileView.set("chat")
    writeOnboarded()
    persistBotsNow()
    // Soul 交给 CLI（空串 = 清空；创建时没填就不发）。
    if (d.soul?.trim()) saveSoul(id, d.soul.trim())
    return id
  }

  const togglePin = (id: string) =>
    bots.update((bs) => {
      const pins = bs.filter((b) => b.pinned).length
      return bs.map((b) =>
        b.id === id && (b.pinned || pins < MAX_PINS) ? { ...b, pinned: !b.pinned } : b,
      )
    })

  const toggleUnread = (id: string) =>
    update(id, (b) => ({ ...b, unread: !b.unread }))

  const rename = (id: string, name: string) =>
    update(id, (b) => ({ ...b, name: name.trim() || b.name }))

  const updateBot = (id: string, patch: { name: string; desc: string; look: Look }) => {
    update(id, (b) => ({
      ...b,
      name: patch.name.trim() || b.name,
      desc: patch.desc.trim(),
      ...patch.look,
    }))
    persistBotsNow()
  }

  /** 删除单个助理的一条或多条消息：立刻更新本地列表并落盘，同时把有 feed seq 的行同步删掉。 */
  const deleteMessages = (botId: string, msgIds: string[]) => {
    if (!botId || msgIds.length === 0) return
    const idSet = new Set(msgIds)
    const owner = bots().find((b) => b.id === botId)
    if (!owner) return
    const removed = owner.messages.filter((m) => idSet.has(m.id))
    if (removed.length === 0) return
    const remaining = owner.messages.filter((m) => !idSet.has(m.id))

    const seqSet = new Set<number>()
    for (const m of removed) {
      if (m.kind === "user" && typeof m.feedSeq === "number" && m.feedSeq > 0) {
        seqSet.add(m.feedSeq)
      } else if (m.kind === "bot" && /^\d+$/.test(m.id)) {
        const seq = Number.parseInt(m.id, 10)
        if (seq > 0) seqSet.add(seq)
      } else if (m.kind === "card" || m.kind === "weather") {
        const match = /^(\d+):card:\d+$/.exec(m.id)
        if (match) {
          const seq = Number.parseInt(match[1]!, 10)
          const prefix = `${seq}:card:`
          const stillUsed = remaining.some((r) => r.id === String(seq) || r.id.startsWith(prefix))
          if (seq > 0 && !stillUsed) seqSet.add(seq)
        }
      }
    }

    update(botId, (b) => ({ ...b, messages: remaining }))
    persistBotsNow()

    const editingId = editingMessageId()
    if (editingId && idSet.has(editingId)) editingMessageId.set(null)
    const q = quoting()
    if (q && q.botId === botId && idSet.has(q.id)) quoting.set(null)

    if (seqSet.size > 0) {
      for (const seq of seqSet) consumedRowTexts.delete(seq)
      chatFeed.update((rows) => rows.filter((r) => !(r.bot_id === botId && seqSet.has(r.seq))))
      void deleteChatMessages(botId, Array.from(seqSet))
    }
  }

  const remove = (id: string) => {
    const rest = bots().filter((b) => b.id !== id)
    if (rest.length === bots().length) return
    bots.set(rest)
    persistBotsNow()
    if (activeId() === id) {
      // 删空也合法（bot 列表本就从空开始）：回列表空态，不留黑屏会话。
      activeId.set(rest[0]?.id ?? "")
      mobileView.set("list")
    }
  }

  /** 弹窗（画廊 Modal）：null = 关闭。设置 / 新建 bot / 升级 / 额度都在本模块内渲染。 */
  const dialog = signal<"settings" | "new-bot" | "upgrade" | "quota" | null>(null)
  const groupDialogOpen = signal(false)
  const openDialog = (kind: "settings" | "new-bot" | "upgrade" | "quota") => {
    dialog.set(kind)
    if (kind === "settings" || kind === "upgrade") {
      refreshBillingStatus(false)
    }
  }
  const closeDialog = () => dialog.set(null)

  /** ⌘K 命令面板搜索浮层 */
  const searchOpen = signal(false)
  const openSearch = () => searchOpen.set(true)
  const closeSearch = () => searchOpen.set(false)
  /** 搜到消息点行后的定位请求：Chat 消费（滚过去并着色）后置回 null（C-136
   *  的跳回基建复用——只跳会话不定位，等于没找到「那一条」。） */
  const pendingJump = signal<string | null>(null)

  /** 右侧工作面板（工作台 + 任务 / 记忆 / 应用 / 通讯）：首页与对话页右上角
   *  共用同一个面板。 */
  const sideOpen = signal(false)
  let sideNavigationSeq = 0
  const sideNavigation = signal<{ seq: number; task?: LiveTask } | null>(null)
  const toggleSidePanel = () => {
    if (sideOpen()) {
      sideOpen.set(false)
    } else {
      sideOpen.set(true)
    }
  }
  const closeSidePanel = () => {
    sideOpen.set(false)
  }
  const navigateSidePanel = (task?: LiveTask) => {
    sideOpen.set(true)
    sideNavigation.set({ seq: ++sideNavigationSeq, task })
  }
  /** 侧栏加号菜单「创建群组」：直接开建群弹窗，群组建好后进左侧会话。 */
  const openCreateGroup = () => {
    groupDialogOpen.set(true)
  }
  const resolveTaskId = (idOrPrefix: string): string | null => {
    const prefix = idOrPrefix.trim()
    if (!prefix) return null
    const matches = liveTasks().filter((item) => item.id === prefix || (prefix.length >= 8 && item.id.startsWith(prefix)))
    return matches.length === 1 ? matches[0].id : null
  }
  const openTask = (idOrPrefix: string) => {
    const fullId = resolveTaskId(idOrPrefix)
    if (!fullId) return
    const task = liveTasks().find((item) => item.id === fullId)
    if (!task) return
    if (task.state === "waiting_user") {
      continueTask(task)
      return
    }
    navigateSidePanel(task)
  }
  const canResumeTaskFromInbox = (idOrPrefix: string): boolean => {
    const fullId = resolveTaskId(idOrPrefix)
    if (!fullId) return false
    const task = liveTasks().find((item) => item.id === fullId)
    if (!task) return false
    return liveTaskInbox().some((item) =>
      resolveTaskId(item.task_id) === fullId && taskResumeRouteCompatible(item, task),
    )
  }
  const resumeTaskFromInbox = (idOrPrefix: string) => {
    const fullId = resolveTaskId(idOrPrefix)
    if (fullId && canResumeTaskFromInbox(fullId)) resumeTask(fullId)
  }
  const continueTask = (task: LiveTask) => {
    const botId = parseCliTaskTitle(task.title).botId
    if (botId && bots().some((item) => item.id === botId)) {
      select(botId)
      if (!desktop()) sideOpen.set(false)
      return
    }
    navigateSidePanel(task)
  }

  // 浏览器画中画（ADR-0027）：会话活跃且屏幕卡不在屏幕上时，把想要的会话
  // 全量发给宿主（面板重新可见 = 发空数组全收起）。三个 effect 分工，避免
  // 「同一 effect 里写自己读的信号」的自我触发循环：
  // ① 关闭事件 → 记「手动关」，本轮可见期内不再自动弹；② 会话消失 → 清账
  // （重现时浮窗再弹）；③ 面板重新可见 → 清账；④ 意图按 key 防重发。
  const pipDismissed = signal<Record<string, boolean>>({})
  let pipKey = ""
  effect(() => {
    const name = browserPipClosed()
    if (!name) return
    pipDismissed.update((m) => ({ ...m, [name]: true }))
  })
  effect(() => {
    const names = new Set(browserSessions().map((s) => s.name))
    pipDismissed.update((m) => {
      const keys = Object.keys(m)
      if (keys.every((k) => names.has(k))) return m
      const next: Record<string, boolean> = {}
      for (const k of keys) if (names.has(k)) next[k] = true
      return next
    })
  })
  effect(() => {
    const visible = sideOpen() && desktop()
    if (visible) pipDismissed.update((m) => (Object.keys(m).length ? {} : m))
  })
  effect(() => {
    const sessions = browserSessions()
    const dismissed = pipDismissed()
    const visible = sideOpen() && desktop()
    const want = visible
      ? []
      : sessions
          .filter((s) => !dismissed[s.name])
          .map((s) => ({ name: s.name, label: "" }))
    const key = `${visible ? "v" : "h"}|${want.map((w) => w.name).join(",")}`
    if (key !== pipKey) {
      pipKey = key
      sendBrowserPip(want)
    }
  })

  /** 「重看引导」：清标记 + **关掉设置卡**。
   *  Modal 挂在宿主壳 `<If when={onboarded() === true}>` 的**兄弟**节点上（隐形
   *  桥组件同理，C-30），所以引导页显出来的同时设置卡不会跟着卸载——不在这里
   *  关掉就会浮在引导页上面（2026-10-27 人工报「重看引导后设置弹窗还在」）。 */
  const replayOnboarding = () => {
    clearOnboarded()
    closeDialog()
    onboarded.set(false)
  }

  /** 「清除本机数据」：把本应用写进 Storage 的所有键清掉（助理 / 偏好 / 连接 /
   *  首页布局 / 会话排队 / 侧栏与右侧面板宽度），回到首次启动的引导。**只动本应用的
   *  存储**——`pally` CLI 侧的数据（任务历史，`~/.pally`）不归这里也清不到。
   *  三个 loaded 信号不动：回填早已完成，随后各持久化 effect 会把默认值
   *  重新写回 Storage（空列表 / 默认偏好），下次启动就是干净态。 */
  const resetAll = () => {
    if (botsTimer) {
      clearTimeout(botsTimer)
      botsTimer = undefined
    }
    // 每个助理各自的键（索引 + 正文）一并清掉；旧格式的合并键保留在清理名单里。
    for (const id of untracked(bots).map((b) => b.id)) {
      void removeItem(botKey(id)).catch(() => {})
    }
    savedBotRefs.clear()
    savedIndexIds = ""
    for (const k of [
      OB_KEY,
      "bots.home.widgets",
      "bots.home.widgets.v2",
      "pally.bots",
      BOTS_INDEX_KEY,
      "pally.connections",
      "pally.prefs",
      "pally.sidebar_width",
      "pally.panel_width",
    ]) {
      void removeItem(k).catch(() => {})
    }
    bots.set([])
    activeId.set("")
    queuedMessages.set([])
    prefs.set({ ...DEFAULT_PREFS })
    connections.set({ ...INITIAL_CONNECTIONS })
    closeDialog()
    closeSearch()
    closeSidePanel()
    spaces.set(DEFAULT_SPACES)
    activeSpaceId.set(DEFAULT_SPACES[0]!.id)
    void removeItem(SPACES_KEY).catch(() => {})
    void removeItem(ACTIVE_SPACE_KEY).catch(() => {})
    mobileView.set("list")
    onboarded.set(false)
  }

  /** 对话式引导的实时预览状态（复用同一个 Chat 页顶栏灵动岛与底栏输入）。 */
  const onboardingPreview = signal<OnboardingPreview>({
    name: DEFAULT_ASSISTANT.name,
    desc: DEFAULT_ASSISTANT.desc,
    look: DEFAULT_ASSISTANT.look,
  })
  const onboardingScrollTick = signal(0)
  const onboardingCelebrateTick = signal(0)
  const onboardingPrompt = signal<{ text: string; nonce: number } | null>(null)
  const onboardingComposerHint = signal<OnboardingComposerHint>({
    ghostSuggestion: null,
    voiceDemoPrompt: null,
    voiceAutoSend: false,
    textEnabled: false,
    voiceEnabled: false,
    addEnabled: false,
    lockedPlaceholder: t("app.onboardingLockedPlaceholder"),
  })
  const onboardingBot = computed<Bot>(() => {
    const p = onboardingPreview()
    return {
      id: "onboarding-preview",
      name: p.name,
      desc: p.desc,
      ...p.look,
      time: "",
      messages: [],
    }
  })

  /** Onboarding 完成：持久化标记，记住连接过的 app，留在同一个对话页（必要时创建首个 Bot 并发送首句）。 */
  const finishOnboarding = (r: OnboardingResult) => {
    writeOnboarded()
    // 引导里勾选的应用与连接器全部生效（本机连接器触发真实授权，目录应用写入已连偏好）。
    for (const k of r.apps) {
      setConnection(k, true)
    }
    tab.set("home")
    onboarded.set(true)
    if (r.bot) {
      void create(r.bot).then((id) => {
        if (r.initialPrompt) sendTo(id, r.initialPrompt)
      })
    } else {
      mobileView.set("list")
    }
  }

  /** 回助理列表（群聊 / 子页的「返回」）。 */
  const openList = () => {
    activeGroupId.set("")
    mobileView.set("list")
  }

  const unreadCount = computed(() => bots().filter((b) => b.unread).length)
  // 派生任务全仓算一次：TabBar 徽标 / 首页看板各自全扫太浪费（C-47）。
  // 本机 CLI 任务（宿主桥快照）与 bot 派生任务同表：本机任务排前面（它们是真的）。
  const derivedTasks = computed<Task[]>(() => [
    ...cliTasks(liveTasks(), (id) => bots().find((b) => b.id === id)),
    ...deriveTasks(bots(), typing()),
  ])
  const needsCount = computed(() => derivedTasks().filter((t) => t.kind === "needs").length)
  const onList = () => mobileView() === "list"
  // 主内容区只放会话 / 群聊 / 面板（主页内容已搬进左栏「负一屏」，C-123）：
  // 桌面恒显会话，移动端由 `mobileView` 管「列表 / 会话」两态。
  const desktop = () => useIsDesktop()

  // NSH 组件体只运行一次（Solid 式）：条件与派生值必须写成 accessor /
  // `<If>`，否则挂载后再改信号不会重渲染（见 COMPAT C-28）。
  const bot = () => activeBot()
  /** 左栏当前选中的群组。 */
  const activeGroup = computed(() => groupState().groups.find((g) => g.id === activeGroupId()))
  return (
    <View style={{ flex: 1, backgroundColor: CANVAS_BG }}>
      {/* 隐形宿主组件必须挂在**引导页之外**（宿主未注册时是空视图）：
          - PallyBridge：快照轮询 + 模型导入扫描都依赖它挂载；首启时界面
            直接进 Onboarding，挂在分支内部的话引导页的「一键导入模型」
            卡永远收不到数据（C-30）。 */}
      {/* 隐形宿主组件**必须挂载**：没有它 `bridgeCommand` 全是空操作、
          快照永不轮询（2026-11-02 实测：iOS 聊天发送后 CLI 无任务）。
          挂在引导页之外，保证首启的「一键导入模型」也能收到数据（C-30）。 */}
      <PallyBridgeView />
      <FullscreenCelebration trigger={() => onboardingCelebrateTick()} />
      {/* 能力探针：宿主注册的原生组件名单（`PallyComponentsCapability`）。
          不挂它 `hasNative(...)` 恒为 false —— 地图卡与 Mermaid 卡会**静默**
          走 TSX 兜底，宿主那两个 WKWebView 组件永远不生效（2026-11-14 修）。
          同样挂在引导页之外：首启也要有名单。宿主没注册（iOS / dev host /
          Web）时是空视图，名单为空，分流照旧回落。 */}
      <ComponentsCapabilityView />
      {/* 桥掉线横幅：挂在根部（与 Modal 同层），任何页面都能看到。 */}
      <BridgeBanner
        visible={() => onboarded() === true && !bannerDismissed()}
        onDismiss={() => bannerDismissed.set(true)}
      />
      {/* 设置 / 新建 bot：画廊 Modal 卡（P0.15 的原生窗口已撤）。props 一律
          内联 accessor 调用，卡内开关改动经 signal 即时回显（C-28）。
          引导态桌面端左栏已常驻（662cfc0），头像菜单里的「设置」随时可点，
          因此设置弹窗不再受 `onboarded() === true` 拦截（`replayOnboarding` /
          `resetAll` 自己会调 `closeDialog()` 收起它）；新建助理仍仅在引导完成后开放。 */}
      <Modal
        open={() => dialog() === "settings"}
        onClose={closeDialog}
        width={880}
        padding={0}
      >
        <SettingsDialog
          prefs={prefs}
          setPref={(k, v) => prefs.update((p) => ({ ...p, [k]: v }))}
          connections={realConnections}
          setConnection={setConnection}
          bots={bots}
          onTogglePin={togglePin}
          onRename={rename}
          onDelete={remove}
          onReplayOnboarding={replayOnboarding}
          onResetAll={resetAll}
          onUpgrade={() => openDialog("upgrade")}
          onQuota={() => openDialog("quota")}
          billingStatus={() => billingStatus()}
          onClose={closeDialog}
        />
      </Modal>
      <UpgradePlanDialog
        open={() => dialog() === "upgrade"}
        onClose={closeDialog}
        currentPlan={() => effectivePlanFromStatus(billingStatus())}
        authenticated={() => liveAccount()?.authenticated ?? billingStatus()?.authenticated ?? false}
      />
      <QuotaDialog
        open={() => dialog() === "quota"}
        onClose={closeDialog}
        onUpgrade={() => openDialog("upgrade")}
        onStatusLoaded={(s) => billingStatus.set(s)}
      />
      <Modal
        open={() => onboarded() === true && dialog() === "new-bot"}
        onClose={closeDialog}
        width={480}
        padding={0}
      >
        <NewBotDialog
          onClose={closeDialog}
          onCreate={(d) => {
            closeDialog()
            void create(d)
          }}
        />
      </Modal>
      <CreateGroupDialog
        open={() => onboarded() === true && groupDialogOpen()}
        onClose={() => groupDialogOpen.set(false)}
        assistants={() => groupState().assistants}
        onCreate={createGroupAndSelect}
      />
      <CommandPalette
        open={() => onboarded() === true && searchOpen()}
        onClose={closeSearch}
        onOpen={openSearch}
        bots={bots}
        tasks={() => liveTasks()}
        inboxItems={() => liveTaskInbox()}
        resolveTaskId={resolveTaskId}
        resumeRouteCompatible={canResumeTaskFromInbox}
        resumeResult={() => taskResumeResult()}
        onSelectBot={select}
        onOpenMessage={(botId, msgId) => {
          // 搜到的消息行：切进会话（群组状态清掉），把定位请求交给 Chat 消费。
          select(botId)
          pendingJump.set(msgId)
        }}
        onOpenInbox={() => navigateSidePanel()}
        onOpenTask={openTask}
        onResumeTask={resumeTaskFromInbox}
        onNewBot={() => openDialog("new-bot")}
        onSettings={() => openDialog("settings")}
        spaces={() => spaces()}
        activeSpaceId={() => activeSpaceId()}
        onSelectSpace={selectSpace}
        appearance={() => prefs().appearance}
        onAppearanceChange={(mode) => prefs.update((p) => ({ ...p, appearance: mode }))}
      />
    <If when={onboarded() !== null}>
      <View
        style={{
          flex: 1,
          minHeight: 0,
          backgroundColor: CANVAS_BG,
          paddingHorizontal: 0,
          paddingVertical: 0,
        }}
      >
    <View
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        flexDirection: "row",
        backgroundColor: "#fff",
        borderRadius: 0,
        overflow: "hidden",
      }}
    >
      <Sidebar
        bots={bots}
        spaces={() => spaces()}
        activeSpaceId={() => activeSpaceId()}
        onSelectSpace={selectSpace}
        onCreateSpace={createSpace}
        onUpdateSpace={updateSpace}
        onDeleteSpace={deleteSpace}
        onMoveBotToSpace={moveBotToSpace}
        groups={() => groupState().groups}
        activeGroupId={() => activeGroupId()}
        onSelectGroup={selectGroup}
        // 群组会话时不保留助理选中态：activeId 只用于行高亮。
        activeId={() => (activeGroupId() ? "" : activeId())}
        typing={typing}
        // 引导态也显左栏（把正在创建的助理作为一行实时列出），但**只在桌面**：
        // 手机是单列，侧栏占满整行会把引导对话盖掉。
        preview={() => (onboarded() === false ? onboardingBot() : null)}
        visible={() => (onboarded() === false ? desktop() : desktop() || (onList() && !sideOpen()))}
        onSearch={openSearch}
        onSelect={select}
        onNew={() => openDialog("new-bot")}
        onCreateGroup={openCreateGroup}
        onSettings={() => openDialog("settings")}
        onUpgrade={() => openDialog("upgrade")}
        billingStatus={billingStatus}
        onTogglePin={togglePin}
        onToggleUnread={toggleUnread}
        onDelete={remove}
        onRename={rename}
        userName={() => prefs().userName}
        appearance={() => prefs().appearance}
        onAppearanceChange={(mode) => prefs.update((p) => ({ ...p, appearance: mode }))}
        background={() => prefs().sidebarBg}
      />

      {/* 移动端右侧面板占满整行：任务页同帧隐藏（与 Chat 同款，C-39）。 */}
      <If when={onboarded() === true && onList() && tab() === "tasks" && !sideOpen()}>
        <TasksPage
          bots={bots}
          typing={typing}
          tasks={derivedTasks}
          onOpen={select}
          onBack={() => tab.set("bots")}
        />
      </If>

      <If when={onboarded() === true && onList() && tab() === "settings" && !desktop()}>
        <SettingsPage
          prefs={prefs}
          setPref={(k, v) => prefs.update((p) => ({ ...p, [k]: v }))}
          connections={realConnections}
          setConnection={setConnection}
          bots={bots}
          onTogglePin={togglePin}
          onRename={rename}
          onDelete={remove}
          onReplayOnboarding={replayOnboarding}
          onResetAll={resetAll}
          onUpgrade={() => openDialog("upgrade")}
          onQuota={() => openDialog("quota")}
          billingStatus={() => billingStatus()}
        />
      </If>

      {/* 引导与正式会话复用同一个 Chat 页：完成后无缝留在当前对话页并展开侧栏。
          没有助理时也要挂：主区要给空态引导卡，而不是整页空白。 */}
      <If when={onboarded() === false || !!bot() || bots().length === 0}>
        <Chat
          bot={() => (onboarded() === false ? onboardingBot() : (bot() ?? onboardingBot()))}
          bots={bots}
          tasks={derivedTasks}
          connections={realConnections}
          onConnect={(app) => setConnection(app, true)}
          onSelectBot={select}
          // 一个助理都没有（跳过引导 / 全删光）：主区给空态引导卡。
          noBots={() => onboarded() === true && bots().length === 0}
          onCreateFirstBot={() => openDialog("new-bot")}
          // 引导态全宽展示；正式态桌面恒显、移动端占满整行时同帧隐藏。
          visible={() => onboarded() === false || (!activeGroup() && (desktop() || (!onList() && !sideOpen())))}
          typing={() => (onboarded() === false || !bot() ? false : !!typing()[bot()!.id])}
          replying={() => (onboarded() === false || !bot() ? false : !!chatReplying()[bot()!.id])}
          replyingMessageIds={() =>
            onboarded() === false || !bot() ? [] : (chatReplyingMessages()[bot()!.id] ?? [])
          }
          desktop={desktop()}
          enterToSend={() => prefs().enterToSend}
          actions={actions}
          onDeleteMessages={(ids) => deleteMessages(activeId(), ids)}
          onUpdateBot={(patch) => {
            const cur = bot()
            if (cur) updateBot(cur.id, patch)
          }}
          onBack={openList}
          onSend={(text) => {
            if (onboarded() === false) {
              onboardingPrompt.set({ text, nonce: Date.now() })
              return
            }
            send(text)
          }}
          onSidePanel={() => toggleSidePanel()}
          sideOpen={() => sideOpen()}
          runningTask={() => {
            if (onboarded() === false) return null
            const list = queuedMessages().filter((q) => !q.botId || q.botId === bot()?.id)
            const first = list[0]
            if (!first || !first.taskId) return null
            return { taskId: first.taskId, text: first.text, state: first.status }
          }}
          onStopTask={(taskId) => bridgeCommand("cancelTask", { taskId })}
          draft={composerDraft}
          editing={() => !!editingMessageId()}
          onCancelEdit={() => editingMessageId.set(null)}
          quote={activeQuote}
          onCancelQuote={() => quoting.set(null)}
          pendingJump={() => pendingJump()}
          onJumpConsumed={() => pendingJump.set(null)}
          onboarding={() => onboarded() === false}
          onboardingScrollTick={() => onboardingScrollTick()}
          ghostSuggestion={() => (onboarded() === false ? onboardingComposerHint().ghostSuggestion : null)}
          voiceDemoPrompt={() => (onboarded() === false ? onboardingComposerHint().voiceDemoPrompt : null)}
          voiceAutoSend={() => onboarded() === false && onboardingComposerHint().voiceAutoSend}
          composerLocks={() =>
            onboarded() === false
              ? {
                  textEnabled: onboardingComposerHint().textEnabled,
                  voiceEnabled: onboardingComposerHint().voiceEnabled,
                  addEnabled: onboardingComposerHint().addEnabled,
                  lockedPlaceholder: onboardingComposerHint().lockedPlaceholder,
                }
              : {
                  textEnabled: true,
                  // `nsh run ui` 的开发宿主 Info.plist 没有语音识别用途描述，
                  // 调原生 Speech 会被 TCC 直接 SIGABRT；正式壳已声明。
                  voiceEnabled: !props.dev,
                  addEnabled: true,
                  lockedPlaceholder: null,
                }
          }
          onboardingContent={() => (
            <Onboarding
              onFinish={finishOnboarding}
              onPreviewChange={(preview) => onboardingPreview.set(preview)}
              onComposerHintChange={(hint) => onboardingComposerHint.set(hint)}
              onStepAdvance={() => onboardingScrollTick.update((n) => n + 1)}
              onCelebrate={() => onboardingCelebrateTick.update((n) => n + 1)}
              incomingPrompt={() => onboardingPrompt()}
              enterToSend={() => prefs().enterToSend}
            />
          )}
        />
      </If>

      {/* 群组会话：与助理会话同列，左栏选中后进入；不再占用右侧工作面板。 */}
      <If when={!!activeGroup()}>
        <AssistantGroupsPage
          visible={() => desktop() || (!onList() && !sideOpen())}
          singleGroup={() => activeGroupId()}
          onBack={openList}
          data={() => groupState()}
          onRefresh={() => { void refreshGroups() }}
          onSendMessage={(groupId, body) => { void sendGroupMessage(groupId, body) }}
          onPreview={collaboration.context.preview}
          onCreateAssignment={createGroupAssignment}
          onCancel={cancelGroupAssignment}
        />
      </If>

      {/* 右侧工作面板（工作台 + 任务 / 记忆 / 应用 / 通讯）：右侧停靠列，
          对话页与负一屏右上角同一个面板。挂在主行末尾，开着时把
          中间列挤窄；移动端占满整行（等同整页，同帧会话隐藏）。 */}
      <If when={onboarded() === true}>
        <SidePanel
          visible={() => sideOpen()}
          onClose={closeSidePanel}
          desktop={desktop}
          bot={() => bot()}
          connections={realConnections}
          setConnection={setConnection}
          navigation={() => sideNavigation()}
          onContinueTask={continueTask}
          onResumeTask={resumeTaskFromInbox}
          resumeResult={() => taskResumeResult()}
          taskBadge={needsCount}
        />
      </If>
    </View>

    </View>
    </If>
    </View>
  )
}

