// Pally —— NSH TSX 模块入口。
//
// 数据来源：**无 mock**。Bot 由用户创建；任务与审批的真实状态经宿主桥
// （src/bridge）来自 `pally` CLI。无数据时显示空状态，保留的剧情类组件
// （`Computer*` 等）是休眠代码（见 COMPAT.md C-26）。
//
// 边界（docs/ARCHITECTURE.md §2 / ADR-0003）：
// - 本模块只负责「画」与交互；**不含业务判定**（风险等级、该不该执行、任务状态）。
// - 审批/密钥这类高风险界面在生产里由**宿主原生组件**渲染；本模块里的是展示卡，
//   真正的确认走宿主 → `pally` CLI 的 `approval.*`（契约见 apps/cli/src/api/）。
// - 类型来自 apps/cli 导出的 Typed Client API（`src/api.ts`），不得手写。

import { computed, effect, setColorScheme, signal, View, type JSX } from "nsh"
import { Modal } from "../components/src/kit/kit-overlays"
import {
  PallyBridgeView,
  bridgeCommand,
  browserSessions,
  browserPipClosed,
  sendBrowserPip,
  connectorError,
  bridgeStatus,
  liveConnectors,
  liveApprovals,
  liveTasks,
  requestTaskDetail,
  taskDetail,
  saveSoul,
} from "./src/bridge"
import Chat, { type QueuedItem } from "./src/components/Chat"
import BridgeBanner from "./src/components/BridgeBanner"
import CommandPalette from "./src/components/CommandPalette"
import Home from "./src/components/Home"
import NewBotDialog from "./src/components/NewBotDialog"
import type { Actions } from "./src/components/Messages"
import Onboarding, { type OnboardingResult } from "./src/components/Onboarding"
import { CHOICES } from "./src/components/onboarding/tiers"
import { SettingsDialog, SettingsPage } from "./src/components/Settings"
import Sidebar from "./src/components/Sidebar"
import SidePanel, { type SidePanelTab } from "./src/components/SidePanel"
import TasksPage, { cliTasks, deriveTasks, parseCliTaskTitle, type Task, type Tab } from "./src/components/Tasks"
import type { AppId, Bot, Look, Message, Prefs, Reaction } from "./src/data"
import { DEFAULT_PREFS, INITIAL_CONNECTIONS, MAX_PINS, normalizeLook } from "./src/data"
import { clock, uid, useIsDesktop } from "./src/lib"
import { planCardReply } from "./src/card-directive"
import { CANVAS_BG } from "./src/theme"

/** 引导完成标记经 `src/store.ts`（`nsh` 0.3 `Storage`）跨启动持久。 */
import { getItem, setItem, removeItem } from "./src/store"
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

export function App(): JSX.Element {
  // Storage 是异步的：null = 存量读取中（三态；读完成前不渲染引导页，
  // 免得已完成的用户每次启动都闪一下引导页）。
  const onboarded = signal<boolean | null>(null)
  getItem(OB_KEY)
    .then((v) => onboarded.set(v === "1"))
    .catch(() => onboarded.set(false))
  // Bot 列表从空开始：第一个助理由引导页（第 5 步）或「新建」创建。
  // 会话与任务亦经宿主桥（PallyBridgeView）与 `pally` CLI 保持联动。
  const bots = signal<Bot[]>([])
  const activeId = signal("")
  const mobileView = signal<"list" | "chat">("list")
  const deskHome = signal(true)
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
    }
  })
  /** 连接/断开走 CLI 真连接；未接入的应用仍只落本机偏好。 */
  const setConnection = (app: AppId, on: boolean) => {
    connectorError.set(null)
    if (app === "mail" || app === "calendar" || app === "reminders" || app === "health") {
      // health：HealthKit 在 iOS 壳里读（P1.12），桌面壳对 health 无操作。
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
  getItem("pally.bots")
    .then((raw) => {
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as Bot[]
          if (Array.isArray(parsed) && parsed.length > 0) {
            const cleaned = parsed
              .filter((b) => !SAMPLE_BOT_IDS.includes(b.id))
              // 头像模型迁移：旧 Look（shape/face）一次性补 entity，随后由
              // 下面的 debounce effect 自然写回存储（颜色原样保留为氛围色）。
              .map((b) => ({ ...b, ...normalizeLook(b) }))
            if (cleaned.length > 0) {
              bots.set(cleaned)
              if (!cleaned.some((b) => b.id === activeId())) {
                activeId.set(cleaned[0]?.id ?? "")
              }
            }
          }
        } catch {
          /* 坏数据：忽略，从空列表开始 */
        }
      }
      botsLoaded.set(true)
    })
    .catch(() => botsLoaded.set(true))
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
  // 持久化三件套：effect 里只读 signal 注册依赖，JSON.stringify 挪进 500ms
  // debounce 回调——长会话里每条消息都会变 bots，全量序列化若在 effect 内同步
  // 跑，就是「每条消息 O(全部历史)」的固定税；挪进回调后中间态完全不再付费，
  // 落盘的也总是最后一次变化的最新状态（COMPAT C-60）。
  let botsTimer: any
  effect(() => {
    void bots()
    if (!botsLoaded()) return
    if (botsTimer) clearTimeout(botsTimer)
    botsTimer = setTimeout(() => {
      void setItem("pally.bots", JSON.stringify(bots())).catch(() => {})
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
  effect(() => setColorScheme(prefs().appearance))

  const activeBot = () => bots().find((b) => b.id === activeId()) ?? bots()[0]

  const update = (id: string, fn: (b: Bot) => Bot) =>
    bots.update((bs) => bs.map((b) => (b.id === id ? fn(b) : b)))

  const push = (id: string, msg: Message) => {
    // 新行的入场动画走气泡自己的原生 enterMotion（Messages.tsx）；这里不再配
    // 全局 LayoutAnimation——它会补间整个窗口的布局（消息越长补的行越多），
    // 且把补间窗口内的其他布局变化（composer 高度 / 排队条）卷进同一个 spring，
    // 是长会话掉帧的主要来源（COMPAT C-60）。
    update(id, (b) => ({
      ...b,
      messages: [...b.messages, msg.sentAt ? msg : { ...msg, sentAt: Date.now() }],
      time: clock(),
      unread: b.unread || id !== activeId(),
    }))
  }

  const patch = (id: string, msgId: string, fn: (m: Message) => Message) =>
    update(id, (b) => ({
      ...b,
      messages: b.messages.map((m) => (m.id === msgId ? fn(m) : m)),
    }))

  // 会话卡只剩一个动作：编辑/回填输入框。
  // 高风险决定（审批/授权）走宿主原生界面 → `pally` CLI，不在会话卡里。
  const withReaction = (m: Message, emoji: string): Message => {
    const list = m.reactions ?? []
    const had = list.find((r) => r.e === emoji)
    let next: Reaction[]
    if (!had) {
      next = [...list, { e: emoji, n: 1, mine: true }]
    } else if (had.mine) {
      next = list
        .map((r) => (r.e === emoji ? { ...r, n: r.n - 1, mine: false } : r))
        .filter((r) => r.n > 0)
    } else {
      next = list.map((r) => (r.e === emoji ? { ...r, n: r.n + 1, mine: true } : r))
    }
    return { ...m, reactions: next }
  }
  const actions: Actions = {
    edit: (_msgId, text) => {
      composerDraft.set({ text, nonce: Date.now() })
    },
    // 失败任务重试：按原 prompt 给该助理重发一次（走同一条发送 → 建任务链路）。
    retry: (botId, text) => sendTo(botId, text, "queue"),
    // 表情回应：按消息 id 全局找一次（消息只属于一个 bot），改完随 bots 持久化。
    react: (msgId, emoji) => {
      bots.update((bs) =>
        bs.map((b) =>
          b.messages.some((m) => m.id === msgId)
            ? {
                ...b,
                messages: b.messages.map((m) => (m.id === msgId ? withReaction(m, emoji) : m)),
              }
            : b,
        ),
      )
    },
  }

  const queuedMessages = signal<QueuedItem[]>([])
  /** 桥掉线横幅的手动关闭标记；恢复在线后自动重置（见根部 effect）。 */
  const bannerDismissed = signal(false)
  effect(() => {
    if (bridgeStatus() === "online") bannerDismissed.set(false)
  })
  /** 「编辑消息」的草稿：nonce 变化即触发输入框回填一次（同一文本可重复编辑）。 */
  const composerDraft = signal<{ text: string; nonce: number } | null>(null)

  const sendTo = (botId: string, text: string, mode: "queue" | "steer" = "queue") => {
    const msgId = uid()
    push(botId, { id: msgId, kind: "user", text, mode })
    // 排队消息呈现在输入框上方
    queuedMessages.update((q) => [
      ...q,
      {
        id: msgId,
        botId,
        text,
        mode,
        status: "queued",
      },
    ])
    // 真实闭环：同一句话建一个 CLI 任务并附带 botId（宿主桥转发；桥未连时 no-op）。
    // 进度与结果在 Tasks 页「本机任务」/终端 `pally task list`；完成时由桥回填到会话。
    // 该助理绑定了自己的模型就一并带上（创建时钉扎；缺省 = 全局默认）。
    const bot = bots().find((b) => b.id === botId)
    bridgeCommand("createTask", {
      prompt: text,
      botId,
      mode,
      modelProfile: bot?.model ?? null,
    })
  }
  const send = (text: string, mode: "queue" | "steer" = "queue") => sendTo(activeId(), text, mode)

  const steerQueueItem = (id: string) => {
    let targetTaskId: string | undefined
    queuedMessages.update((q) =>
      q.map((item) => {
        if (item.id === id) {
          targetTaskId = item.taskId
          return { ...item, mode: "steer" as const }
        }
        return item
      }),
    )
    patch(activeId(), id, (m) => (m.kind === "user" ? { ...m, mode: "steer" } : m))
    if (targetTaskId) {
      bridgeCommand("steerTask", { taskId: targetTaskId })
    }
  }

  const deleteQueueItem = (id: string) => {
    let targetTaskId: string | undefined
    let targetText = ""
    queuedMessages.update((q) =>
      q.filter((item) => {
        if (item.id === id) {
          targetTaskId = item.taskId
          targetText = item.text
          return false
        }
        return true
      }),
    )
    update(activeId(), (b) => ({
      ...b,
      messages: b.messages.filter((m) => m.id !== id),
    }))
    if (!targetTaskId) {
      const match = liveTasks().find(
        (t) =>
          t.title.includes(targetText) &&
          (t.state === "queued" || t.state === "running"),
      )
      if (match) targetTaskId = match.id
    }
    if (targetTaskId) {
      bridgeCommand("cancelTask", { taskId: targetTaskId })
    }
  }

  // 真实闭环：监听 liveTasks()，当带有 bot:<id>: 标记的 CLI 任务完成时，将结果回填到对应 bot 的会话中
  const handledTaskIds = new Set<string>()
  /** 已推进会话的审批卡（按审批 id 去重；同一任务再次停在闸门会有新 id）。 */
  const handledApprovalIds = new Set<string>()
  /** 完成但**结果被 brief 截断**的 bot 任务：等 `taskDetail` 拿全文再回填。
   *  `task/list?brief=1` 的 `result` 截到 160 字（桌面桥用它省流量），
   *  直接拿它渲染会把回答截断、并可能丢掉末尾的 ```ui 程序块。 */
  const pendingBotResults = new Map<string, { botId: string; promptText: string }>()
  /** 回复还没推进会话的助理：任务状态已结束，但详情仍在路上（卡片尚未出现）。
   *  这些助理继续按「工作中」展示，否则会出现「先空闲、卡片后到」的错位。 */
  const replyingBots = signal<Record<string, boolean>>({})
  const pendingTimers = new Map<string, any>()
  const sessionStartTime = Date.now()

  const syncReplying = () => {
    const map: Record<string, boolean> = {}
    for (const v of pendingBotResults.values()) map[v.botId] = true
    replyingBots.set(map)
  }
  const clearPending = (taskId: string) => {
    const timer = pendingTimers.get(taskId)
    if (timer) {
      clearTimeout(timer)
      pendingTimers.delete(taskId)
    }
    pendingBotResults.delete(taskId)
  }

  // 任务详情的全文结果 → 回填到会话（见 pendingBotResults）。
  effect(() => {
    const d = taskDetail()
    if (!d || !d.task) return
    const id = d.task.id
    const pending = pendingBotResults.get(id)
    if (!pending) return
    clearPending(id)
    const result = (d.task.result ?? "").trim()
    if (result) {
      // 任务结果里的结构化围栏（天气 / 地图 / 股市 / 日程 / 活动 / 登机牌 /
      // 小票 / 心率 / 专注）直接生成为 ready 态卡片消息，不再向宿主发命令。
      const plan = planCardReply(result, () => uid("c"))
      if (plan.text) push(pending.botId, { id: uid(), kind: "bot", text: plan.text })
      for (const item of plan.messages) push(pending.botId, item)
    } else {
      push(pending.botId, {
        id: uid(),
        kind: "system",
        text: "任务已完成，但未返回文本回复。",
      })
    }
    // 回复已入会话才收掉「工作中」，与卡片出现的时刻对齐。
    syncReplying()
  })

  effect(() => {
    const tasks = liveTasks()
    if (!Array.isArray(tasks)) return
    // 审批快照与任务快照可能先后到达：这里一并订阅，审批到达后重新推进会话。
    const approvals = liveApprovals()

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

    let queueItems = queuedMessages()
    let queueChanged = false

    for (const t of tasks) {
      if (t.title && t.title.startsWith("bot:")) {
        const parsed = parseCliTaskTitle(t.title)
        const botId = parsed.botId
        if (!botId) continue
        const isSteer = parsed.steer
        const promptText = parsed.text

        if (t.state === "running" || t.state === "queued") {
          // 关联排队项的状态和 taskId（仅在有变化时更新）
          const updated = queueItems.map((item) => {
            if (
              item.botId === botId &&
              (!item.taskId || item.taskId === t.id) &&
              item.text === promptText
            ) {
              const newMode = isSteer ? "steer" : item.mode
              if (item.taskId !== t.id || item.status !== t.state || item.mode !== newMode) {
                queueChanged = true
                return {
                  ...item,
                  taskId: t.id,
                  status: t.state as "queued" | "running",
                  mode: newMode,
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
          // 任务完成，从排队列表中移除
          const filtered = queueItems.filter((item) => {
            if (item.taskId === t.id) return false
            if (item.botId === botId && item.text === promptText) return false
            return true
          })
          if (filtered.length !== queueItems.length) {
            queueItems = filtered
            queueChanged = true
          }
          // 拉全量详情再回填（`brief` 的 result 只有 160 字）。
          // 详情回来之前该助理仍算「工作中」：卡片/正文还没进会话。
          pendingBotResults.set(t.id, { botId, promptText })
          syncReplying()
          pendingTimers.set(
            t.id,
            setTimeout(() => {
              if (!pendingBotResults.has(t.id)) return
              clearPending(t.id)
              push(botId, {
                id: uid(),
                kind: "system",
                text: "任务已完成，但拉取回复超时。",
              })
              syncReplying()
            }, 10000),
          )
          requestTaskDetail(t.id)
        } else if (
          (t.state === "failed" ||
            t.state === "rejected" ||
            t.state === "timed_out" ||
            t.state === "cancelled") &&
          !handledTaskIds.has(t.id)
        ) {
          handledTaskIds.add(t.id)
          // 任务结束，从排队列表中移除
          const filtered = queueItems.filter((item) => {
            if (item.taskId === t.id) return false
            if (item.botId === botId && item.text === promptText) return false
            return true
          })
          if (filtered.length !== queueItems.length) {
            queueItems = filtered
            queueChanged = true
          }
          if (t.state !== "cancelled") {
            push(botId, {
              id: uid(),
              kind: "system",
              text: `任务失败：${t.last_error || "执行出错"}`,
              ...(promptText ? { retry: { text: promptText } } : {}),
            })
          }
        }
      }
    }

    if (queueChanged) {
      queuedMessages.set(queueItems)
    }
  })

  // 「工作中」= 还有 running / queued 的 CLI 任务，或任务已结束但回复尚未进会话。
  effect(() => {
    const tasks = liveTasks()
    if (!Array.isArray(tasks)) return
    const map: Record<string, boolean> = {}
    const replying = replyingBots()
    for (const botId of Object.keys(replying)) {
      if (replying[botId]) map[botId] = true
    }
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
    }
  })

  const select = (id: string) => {
    activeId.set(id)
    mobileView.set("chat")
    deskHome.set(false)
    update(id, (b) => ({ ...b, unread: false }))
  }

  /** NewBotDialog / Onboarding 的收尾：建 Bot（不再替用户发第一条消息）+ 权限卡。 */
  const create = async (d: {
    name: string
    desc: string
    look: Look
    soul?: string
  }) => {
    const id = uid("b")
    const nb: Bot = {
      id,
      name: d.name,
      desc: d.desc,
      ...d.look,
      time: clock(),
      // 创建即完成：只留一条「你创建了 X」的记录，不替用户把招募描述发成第一条消息。
      // 描述留在 `desc`（侧栏副标题 / 助理卡片），发不发第一条由用户自己决定。
      messages: [{ id: uid(), kind: "system", text: `你创建了 ${d.name}` }],
      // Soul 底稿（P1.26）：真源在 CLI `souls` 表，这里只存镜像供表单回显。
      soul: d.soul?.trim() || undefined,
    }
    bots.update((bs) => [nb, ...bs])
    activeId.set(id)
    mobileView.set("chat")
    deskHome.set(false)
    // Soul 交给 CLI（空串 = 清空；创建时没填就不发）。
    if (d.soul?.trim()) saveSoul(id, d.soul.trim())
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

  const remove = (id: string) => {
    const rest = bots().filter((b) => b.id !== id)
    if (rest.length === bots().length) return
    bots.set(rest)
    if (activeId() === id) {
      // 删空也合法（bot 列表本就从空开始）：回列表/首页空态，不留黑屏会话。
      activeId.set(rest[0]?.id ?? "")
      mobileView.set("list")
      if (!rest.length) deskHome.set(true)
    }
  }

  /** 弹窗（画廊 Modal）：null = 关闭。设置 / 新建 bot 都在本模块内渲染。 */
  const dialog = signal<"settings" | "new-bot" | null>(null)
  const openDialog = (kind: "settings" | "new-bot") => dialog.set(kind)
  const closeDialog = () => dialog.set(null)

  /** ⌘K 命令面板搜索浮层 */
  const searchOpen = signal(false)
  const openSearch = () => searchOpen.set(true)
  const closeSearch = () => searchOpen.set(false)

  /** 右侧多标签工作面板（本机 / 资源）：首页与对话页右上角共用同一个面板。
   *  `sideFull`：展开态——占满整个主内容区（Home / Chat 同帧隐藏）。 */
  const sideOpen = signal(false)
  const sideFull = signal(false)
  const sideTab = signal<SidePanelTab>("computer")
  const toggleSidePanel = (t: SidePanelTab = "computer") => {
    if (sideOpen()) {
      sideOpen.set(false)
      sideFull.set(false)
    } else {
      sideTab.set(t)
      sideOpen.set(true)
    }
  }
  const closeSidePanel = () => {
    sideOpen.set(false)
    sideFull.set(false)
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
    const visible = sideOpen() && (!sideFull() || sideTab() === "computer") && desktop()
    if (visible) pipDismissed.update((m) => (Object.keys(m).length ? {} : m))
  })
  effect(() => {
    const sessions = browserSessions()
    const dismissed = pipDismissed()
    const visible = sideOpen() && (!sideFull() || sideTab() === "computer") && desktop()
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
   *  首页布局 / 会话排队 / 侧栏宽度），回到首次启动的引导。**只动本应用的
   *  存储**——`pally` CLI 侧的数据（任务历史，`~/.pally`）不归这里也清不到。
   *  三个 loaded 信号不动：回填早已完成，随后各持久化 effect 会把默认值
   *  重新写回 Storage（空列表 / 默认偏好），下次启动就是干净态。 */
  const resetAll = () => {
    for (const k of [
      OB_KEY,
      "bots.home.widgets",
      "pally.bots",
      "pally.connections",
      "pally.prefs",
      "pally.sidebar_width",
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
    deskHome.set(true)
    mobileView.set("list")
    onboarded.set(false)
  }

  /** Onboarding 完成：记住连接过的 app，回到 Home，必要时创建首个 Bot。 */
  const finishOnboarding = (r: OnboardingResult) => {
    // 引导里勾选的连接器直接走真实授权（会触发系统权限弹窗）；没勾的不动。
    for (const k of CHOICES) {
      if (r.apps.includes(k)) setConnection(k, true)
    }
    tab.set("home")
    onboarded.set(true)
    if (r.bot) void create(r.bot)
    else {
      mobileView.set("list")
      deskHome.set(true)
    }
  }

  /** 回到首页：桌面端切换至 Home 看板，移动端切回列表与 home 标签页。 */
  const goHome = () => {
    deskHome.set(true)
    mobileView.set("list")
    tab.set("home")
  }

  const unreadCount = () => bots().filter((b) => b.unread).length
  // 派生任务全仓算一次：TabBar 徽标 / 首页看板各自全扫太浪费（C-47）。
  // 本机 CLI 任务（宿主桥快照）与 bot 派生任务同表：本机任务排前面（它们是真的）。
  const derivedTasks = computed<Task[]>(() => [
    ...cliTasks(liveTasks(), (id) => bots().find((b) => b.id === id)),
    ...deriveTasks(bots(), typing()),
  ])
  const needsCount = () => derivedTasks().filter((t) => t.kind === "needs").length
  const onList = () => mobileView() === "list"
  // 2026-10-27 修复：原 `wide = () => true` 让 Chat/Sidebar 的可见性判断
  // 永真——主页与会话同屏、侧栏主页按钮看起来「没反应」。现在桌面由
  // deskHome 互斥掌管 Home/Chat，移动由 mobileView。
  const desktop = () => useIsDesktop()

  // NSH 组件体只运行一次（Solid 式）：条件与派生值必须写成 accessor /
  // `<If>`，否则挂载后再改信号不会重渲染（见 COMPAT C-28）。
  const bot = () => activeBot()
  /** 给助理绑定/解绑模型（null = 跟随全局默认）；对话页与右侧「本机」共用。 */
  const setBotModel = (botId: string, model: string | null) =>
    update(botId, (b) => ({ ...b, model: model ?? undefined }))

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
      {/* 桥掉线横幅：挂在根部（与 Modal 同层），任何页面都能看到。 */}
      <BridgeBanner
        visible={() => onboarded() === true && !bannerDismissed()}
        onDismiss={() => bannerDismissed.set(true)}
      />
      {/* 设置 / 新建 bot：画廊 Modal 卡（P0.15 的原生窗口已撤）。props 一律
          内联 accessor 调用，卡内开关改动经 signal 即时回显（C-28）。
          `open` 都再判一次 `onboarded()`：引导页在时这两张卡一律不许出现
          （它们挂在壳外，不参与引导页的卸载）。 */}
      <Modal
        open={() => onboarded() === true && dialog() === "settings"}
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
          onClose={closeDialog}
        />
      </Modal>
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
      <CommandPalette
        open={() => onboarded() === true && searchOpen()}
        onClose={closeSearch}
        onOpen={openSearch}
        bots={bots}
        onSelectBot={select}
        onNewBot={() => openDialog("new-bot")}
        onSettings={() => openDialog("settings")}
        onHome={goHome}
        appearance={() => prefs().appearance}
        onAppearanceChange={(mode) => prefs.update((p) => ({ ...p, appearance: mode }))}
      />
    <If
      when={onboarded() === true}
      else={
        <If when={onboarded() === false}>
          <Onboarding onFinish={finishOnboarding} />
        </If>
      }
    >
      <View
        style={{
          flex: 1,
          backgroundColor: CANVAS_BG,
          paddingHorizontal: 0,
          paddingVertical: 0,
        }}
      >
    <View
      style={{
        flex: 1,
        flexDirection: "row",
        backgroundColor: "#fff",
        borderRadius: 0,
        overflow: "hidden",
      }}
    >
      <Sidebar
        bots={bots}
        // 回到主页时不保留助理选中态：Sidebar 的 activeId 只用于行高亮，
        // 传空串即可（Chat 当前助理仍读上面的 activeId，不受影响）。
        activeId={() => (desktop() && deskHome() ? "" : activeId())}
        typing={typing}
        visible={() => desktop() || (onList() && tab() === "bots")}
        onSearch={openSearch}
        onSelect={select}
        onNew={() => openDialog("new-bot")}
        onSettings={() => openDialog("settings")}
        onTogglePin={togglePin}
        onToggleUnread={toggleUnread}
        onDelete={remove}
        userName={() => prefs().userName}
        appearance={() => prefs().appearance}
        onAppearanceChange={(mode) => prefs.update((p) => ({ ...p, appearance: mode }))}
        background={() => prefs().sidebarBg}
      />

      <Home
        tasks={derivedTasks}
        userName={() => prefs().userName}
        connections={realConnections}
        visible={() =>
          (desktop() ? deskHome() : onList() && tab() === "home") &&
          // 桌面：右侧面板开着**不藏** Home——Home 作为 flex 列留在中间被挤窄，
          // 面板（固定 396）才能被顶到内容区右边、贴住窗口右缘。**展开态另说**：
          // 面板要占满整个主内容区，Home 必须让位。移动端面板占满整行，同帧隐藏。
          (desktop() ? !sideFull() : !sideOpen())
        }
        onConnect={(app) => setConnection(app, true)}
        onOpen={select}
        onSidePanel={() => toggleSidePanel("computer")}
        sideOpen={() => sideOpen()}
        onTasks={() => tab.set("tasks")}
      />

      {/* 移动端右侧面板占满整行：任务页同帧隐藏（与 Home / Chat 同款，C-39）。 */}
      <If when={onList() && tab() === "tasks" && !sideOpen() && !sideFull()}>
        <TasksPage
          bots={bots}
          typing={typing}
          tasks={derivedTasks}
          onOpen={select}
          onBack={() => tab.set("home")}
        />
      </If>

      <If when={onList() && tab() === "settings" && !desktop()}>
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
        />
      </If>

      <If when={!!bot()}>
        <Chat
          bot={() => bot()!}
          // 同 Home：桌面被右侧面板挤窄不卸载；面板展开占满主内容区、或
          // 移动端占满整行时同帧隐藏。
          visible={() =>
            (desktop() ? !deskHome() : !onList()) && (desktop() ? !sideFull() : !sideOpen())
          }
          bots={bots}
          typing={() => !!typing()[bot()!.id]}
          desktop={desktop()}
          enterToSend={() => prefs().enterToSend}
          actions={actions}
          onBack={goHome}
          onHome={goHome}
          onSend={send}
          onSidePanel={() => toggleSidePanel("computer")}
          sideOpen={() => sideOpen()}
          queue={() => {
            const list = queuedMessages().filter((q) => !q.botId || q.botId === bot()?.id)
            // 第一条消息是当前正在执行的消息，不在队列栏中展示；
            // 只有排在后面的消息（第 2 条及以后）才属于真正「排队中的消息」
            return list.slice(1)
          }}
          onSteerQueue={steerQueueItem}
          onDeleteQueue={deleteQueueItem}
          runningTask={() => {
            const list = queuedMessages().filter((q) => !q.botId || q.botId === bot()?.id)
            const first = list[0]
            if (!first || !first.taskId) return null
            return { taskId: first.taskId, text: first.text, state: first.status }
          }}
          onStopTask={(taskId) => bridgeCommand("cancelTask", { taskId })}
          draft={composerDraft}
        />
      </If>

      {/* 右侧工作面板（本机 / 资源）：右侧停靠列，
          首页与对话页右上角同一个面板。挂在主行末尾，开着时把
          Home / Chat 挤窄；移动端占满整行（等同整页，同帧 Home / Chat 隐藏）。 */}
      <If when={onboarded() === true}>
        <SidePanel
          visible={() => sideOpen()}
          full={() => sideFull()}
          onFull={(v) => sideFull.set(v)}
          onClose={closeSidePanel}
          desktop={desktop}
          tab={() => sideTab()}
          onTabChange={(t) => sideTab.set(t)}
          bot={() => bot()}
          onSetBotModel={setBotModel}
        />
      </If>
    </View>

    </View>
    </If>
    </View>
  )
}

import { mount } from "nsh"
import { isAvailable as desktopShell, Window as NshWindow } from "nsh/desktop"

// 桌面：隐藏系统标题栏，但保留原生红绿灯。第二个参数是 nsh 用来
// **垂直居中红绿灯**的标题栏高度，不是「随便报一个高度」——报多少，
// 红绿灯中心就落在距窗口顶部多少的一半处。
//
// 52pt 是 AppKit 统一工具栏（`NSToolbar` + `toolbarStyle = .unified`）
// 的标题栏高度，红绿灯中心因此落在 26pt：与 Finder / 备忘录这类
// 原生应用一致。之前报 60 让中心掉到 30pt，比系统位置低 4pt，看起来
// 就是「红绿灯往下掉了」。Sidebar 顶行同高（52pt），按钮才对得上。
// 移动端为空操作。
if (desktopShell) NshWindow.setTitleBar({ style: "hidden", height: 52 })

mount(App)
