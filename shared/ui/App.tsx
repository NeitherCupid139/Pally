// Pally —— NSH TSX 模块入口（设计稿 apps/design 的 1:1 移植）。
//
// 边界（docs/ARCHITECTURE.md §2 / ADR-0003）：
// - 本模块只负责「画」与交互；**不含业务判定**（风险等级、该不该执行、任务状态）。
// - 审批/密钥这类高风险界面在生产里由**宿主原生组件**渲染；本模块里的是展示卡，
//   真正的确认走宿主 → `pally` CLI 的 `approval.*`（契约见 apps/cli/src/api/）。
// - 类型来自 apps/cli 导出的 Typed Client API（`src/api.ts`），不得手写。

import { signal, effect, View, Text, type JSX } from "nsh"
import { PallyBridgeView, bridgeCommand } from "./src/bridge"
import Chat from "./src/components/Chat"
import ComputerModal from "./src/components/ComputerModal"
import type { Screen } from "./src/components/ComputerScreen"
import Home from "./src/components/Home"
import type { Actions } from "./src/components/Messages"
import NewBotDialog from "./src/components/NewBotDialog"
import Onboarding, {
  CHOICES,
  type OnboardingResult,
} from "./src/components/Onboarding"
import {
  SettingsDialog,
  SettingsPage,
  type SettingsProps,
} from "./src/components/Settings"
import Sidebar from "./src/components/Sidebar"
import TasksPage, { deriveTasks, TabBar, type Tab } from "./src/components/Tasks"
import type { AppId, Bot, BotStatus, Message, Prefs } from "./src/data"
import {
  DEFAULT_PREFS,
  DEPLOY_LOGS,
  DEV_PR,
  DEV_STEPS,
  INITIAL_BOTS,
  INITIAL_CONNECTIONS,
  MAX_PINS,
  RIDE_OPTIONS,
  SALES_DRAFTS,
  SALES_STEPS,
} from "./src/data"
import { clock, sleep, uid, useIsDesktop } from "./src/lib"
import { CANVAS_BG } from "./src/theme"

/** 设计稿里用 localStorage 记住引导是否完成；NSH 侧见 `src/store.ts` 的说明。 */
import { getItem, setItem, removeItem } from "./src/store"
const OB_KEY = "bots.onboarded"
const readOnboarded = () => {
  try {
    return getItem(OB_KEY) === "1"
  } catch {
    return false
  }
}
const writeOnboarded = () => {
  try {
    setItem(OB_KEY, "1")
  } catch {
    /* 存储不可用：下次仍会显示引导 */
  }
}
const clearOnboarded = () => {
  try {
    removeItem(OB_KEY)
  } catch {
    /* ignore */
  }
}

export function App(): JSX.Element {
  const onboarded = signal(readOnboarded())
  const bots = signal<Bot[]>(INITIAL_BOTS)
  const activeId = signal("sales")
  const mobileView = signal<"list" | "chat">("list")
  const deskHome = signal(true)
  const typing = signal<Record<string, boolean>>({})
  const computer = signal<{
    botId: string
    mode: "control" | "watch"
    cardId?: string
  } | null>(null)
  const creating = signal(false)
  const tab = signal<Tab>("home")
  const settingsOpen = signal(false)
  const prefs = signal<Prefs>(DEFAULT_PREFS)
  const connections = signal(INITIAL_CONNECTIONS)
  const started = signal<Set<string>>(new Set<string>())

  const activeBot = () => bots().find((b) => b.id === activeId()) ?? bots()[0]

  const update = (id: string, fn: (b: Bot) => Bot) =>
    bots.update((bs) => bs.map((b) => (b.id === id ? fn(b) : b)))

  const push = (id: string, msg: Message) =>
    update(id, (b) => ({
      ...b,
      messages: [...b.messages, msg],
      time: clock(),
      unread: b.unread || id !== activeId(),
    }))

  const patch = (id: string, msgId: string, fn: (m: Message) => Message) =>
    update(id, (b) => ({
      ...b,
      messages: b.messages.map((m) => (m.id === msgId ? fn(m) : m)),
    }))

  const setStatus = (id: string, status: BotStatus) => update(id, (b) => ({ ...b, status }))

  const say = async (id: string, text: string, ms = 900) => {
    typing.update((t) => ({ ...t, [id]: true }))
    await sleep(ms)
    typing.update((t) => ({ ...t, [id]: false }))
    push(id, { id: uid(), kind: "bot", text })
  }

  /** 进度卡逐格推进（设计稿的 `runSteps`）。 */
  const runSteps = async (
    botId: string,
    pid: string,
    count: number,
    from: number,
    duration: string,
    pace = 1300,
  ) => {
    for (let i = from; i < count; i++) {
      await sleep(pace + (i % 2) * 400)
      patch(botId, pid, (m) =>
        m.kind === "progress"
          ? {
              ...m,
              done: i === count - 1,
              duration,
              steps: m.steps.map((s, j) => ({
                ...s,
                state: j <= i ? "done" : j === i + 1 ? "running" : "pending",
              })),
            }
          : m,
      )
    }
  }

  /** Salesforce 登录后：跑外部任务，然后请求审批（设计稿的 `runSales`）。 */
  const runSales = async (botId: string, cardId: string) => {
    if (started().has(cardId)) return
    started.update((s) => new Set(s).add(cardId))
    patch(botId, cardId, (m) =>
      m.kind === "computer" ? { ...m, status: "done", doneAt: clock() } : m,
    )
    connections.update((c) => ({ ...c, salesforce: true }))
    setStatus(botId, "working")
    await say(botId, "Thanks, Salesforce is connected. Pulling the accounts you own now.", 1000)

    const pid = uid()
    const steps = SALES_STEPS.map((s, i) => ({
      ...s,
      state: (i === 0 ? "running" : "pending") as "running" | "pending",
    }))
    push(botId, {
      id: pid,
      kind: "progress",
      title: "Building your outbound",
      steps,
      done: false,
    })
    await runSteps(botId, pid, steps.length, 0, "2m 14s")

    await say(
      botId,
      "11 of your 38 accounts are expanding in Hex. I found a champion at each one and drafted sequences that sound like you. Nothing goes out until you say so.",
      1200,
    )
    push(botId, {
      id: uid(),
      kind: "approval",
      flow: "sales",
      title: "11 sequences ready to schedule",
      body: "Each is 3 emails plus a LinkedIn note. First touches go out tomorrow at 9:00 AM in each contact's timezone.",
      drafts: SALES_DRAFTS,
      total: 11,
      footnote: "Sends from armand@northbeam.io · Undo within 10 min",
      primary: "Approve & schedule",
      status: "pending",
    })
    setStatus(botId, "needs-you")
  }

  /** 工程师 Bot：接手时正在修 bug，收尾后开 PR 等评审（设计稿的 `runDev`）。 */
  const runDev = async () => {
    if (started().has("dev")) return
    started.update((s) => new Set(s).add("dev"))
    await runSteps("dev", "d3", DEV_STEPS.length, 1, "1m 52s", 3200)
    await say(
      "dev",
      "Found it. Checkout was reading the catalog from KV one item at a time, so big carts made 14 round trips. I batched the reads and added a 60s edge cache. CI is green and the preview is fast.",
      1400,
    )
    push("dev", { id: uid(), ...DEV_PR })
    setStatus("dev", "needs-you")
  }

  effect(() => {
    if (onboarded()) void runDev()
  })

  /** Merge → Cloudflare Workers 灰度发布，日志流进卡片（设计稿的 `runDeploy`）。 */
  const runDeploy = async (id: string) => {
    setStatus(id, "working")
    await say(
      id,
      "Merged into main. Shipping to Cloudflare Workers with a gradual rollout so we'd catch anything at 10%.",
      900,
    )
    const did = uid()
    push(id, {
      id: did,
      kind: "deploy",
      worker: "storefront-api",
      env: "production",
      url: "api.northbeam.io",
      stage: 0,
      live: false,
      rollout: 0,
      logs: [],
    })
    type Deploy = Extract<Message, { kind: "deploy" }>
    const dp = (fn: (m: Deploy) => Deploy) =>
      patch(id, did, (m) => (m.kind === "deploy" ? fn(m) : m))
    for (const s of [0, 1, 2, 3] as const) {
      dp((m) => ({ ...m, stage: s }))
      for (const line of DEPLOY_LOGS[s]) {
        await sleep(650)
        dp((m) => ({ ...m, logs: [...m.logs, line] }))
      }
      if (s === 2)
        for (const pct of [10, 50, 100]) {
          await sleep(1100)
          dp((m) => ({
            ...m,
            rollout: pct,
            logs: [...m.logs, `Rollout ${pct}% · errors 0.00% · p95 ${404 + pct / 10}ms`],
          }))
        }
    }
    await sleep(500)
    dp((m) => ({
      ...m,
      live: true,
      at: clock(),
      version: "7f3c9a1",
      metrics: [
        { label: "p95 latency", before: "9.8s", value: "412ms" },
        { label: "Error rate", before: "2.1%", value: "0.02%" },
        { label: "Requests", value: "1.2k/min" },
      ],
    }))
    await say(
      id,
      "Live everywhere. Checkout p95 is down from 9.8s to 412ms and errors are back to baseline. I'll watch it for the next hour and roll back on my own if anything spikes.",
      1100,
    )
    setStatus(id, "done")
  }

  const actions: Actions = {
    takeOver: (cardId) =>
      computer.set({ botId: activeId(), mode: "control", cardId }),
    computerDone: (cardId) => void runSales(activeId(), cardId),
    openComputer: () => computer.set({ botId: activeId(), mode: "watch" }),
    approve: (msgId) => {
      const id = activeId()
      const m = bots().find((b) => b.id === id)?.messages.find((x) => x.id === msgId)
      patch(id, msgId, (x) => (x.kind === "approval" ? { ...x, status: "approved" } : x))
      if (m?.kind !== "approval" || m.flow !== "sales") return
      void (async () => {
        setStatus(id, "working")
        await sleep(1500)
        push(id, {
          id: uid(),
          kind: "report",
          title: "Outbound is live",
          stats: [
            { label: "Accounts", value: "11" },
            { label: "Emails", value: "33" },
            { label: "LinkedIn notes", value: "11" },
          ],
          rows: [
            { title: "Northwind Traders", meta: "Tomorrow 9:00 ET" },
            { title: "Globex", meta: "Tomorrow 9:00 CT" },
            { title: "Initech", meta: "Tomorrow 9:00 PT" },
            { title: "8 more accounts", meta: "Tue – Thu" },
          ],
          note: "Replies route straight to you. I pause a sequence the moment someone answers.",
        })
        await say(id, "all scheduled. i'll ping you here when anyone replies, warm ones first.", 900)
        setStatus(id, "done")
      })()
    },
    decline: (msgId) => {
      const id = activeId()
      patch(id, msgId, (x) => (x.kind === "approval" ? { ...x, status: "declined" } : x))
      setStatus(id, "idle")
      void say(id, "Holding everything. Tell me what to change and I'll redo the drafts.")
    },
    allow: (msgId, apps: AppId[]) => {
      const id = activeId()
      patch(id, msgId, (x) =>
        x.kind === "permission" ? { ...x, status: "allowed", granted: apps } : x,
      )
      void (async () => {
        await say(
          id,
          "All set. I'll work on my own computer and check in here whenever I need you: to sign in, approve a send, or make a call.",
        )
        await say(id, "What should I start with?", 700)
        setStatus(id, "idle")
      })()
    },
    deny: (msgId) => {
      const id = activeId()
      patch(id, msgId, (x) => (x.kind === "permission" ? { ...x, status: "declined" } : x))
      void (async () => {
        await say(id, "No problem. I'll ask again when a task actually needs one of them.")
        setStatus(id, "idle")
      })()
    },
    pickHotel: (msgId, hotelId) => {
      const id = activeId()
      const m = bots().find((b) => b.id === id)?.messages.find((x) => x.id === msgId)
      if (m?.kind !== "hotels" || m.status !== "choosing") return
      const h = m.options.find((o) => o.id === hotelId) ?? m.options[0]
      patch(id, msgId, (x) =>
        x.kind === "hotels"
          ? { ...x, status: "booked", picked: h.id, confirmation: "KY-48213" }
          : x,
      )
      void (async () => {
        setStatus(id, "working")
        await say(
          id,
          `Booked ${h.name}. The confirmation is in your inbox and the stay is on your calendar.`,
          1100,
        )
        await say(id, "You land at KIX at 3:40 PM on JL 7. It's about 75 minutes to the hotel. Want a car waiting?", 900)
        push(id, {
          id: uid(),
          kind: "ride",
          from: { name: "Kansai Intl Airport (KIX)", sub: "Terminal 1 arrivals · lands 3:40 PM" },
          to: { name: h.name, sub: h.address },
          when: "Fri, Nov 14 · 4:10 PM",
          distance: "98 km · 75 min",
          options: RIDE_OPTIONS,
          status: "choosing",
        })
        setStatus(id, "needs-you")
      })()
    },
    pickRide: (msgId, optionId) => {
      const id = activeId()
      patch(id, msgId, (x) =>
        x.kind === "ride"
          ? {
              ...x,
              status: "scheduled",
              picked: optionId,
              driver: {
                name: "Kenji T.",
                initials: "KT",
                rating: "4.97",
                car:
                  optionId === "taxi"
                    ? "Toyota JPN Taxi"
                    : optionId === "van"
                      ? "Toyota Alphard"
                      : "Lexus ES",
                plate: "京都 300 あ 12-34",
                note: "Kenji meets you at Arrivals Gate B with a name sign",
              },
            }
          : x,
      )
      void (async () => {
        setStatus(id, "working")
        await say(
          id,
          "Done. I'm tracking JL 7, so if you land late the pickup moves with it. Have a great summit.",
          1000,
        )
        setStatus(id, "done")
      })()
    },
    merge: (msgId) => {
      const id = activeId()
      const m = bots().find((b) => b.id === id)?.messages.find((x) => x.id === msgId)
      if (m?.kind !== "pr" || m.status !== "open") return
      patch(id, msgId, (x) =>
        x.kind === "pr" ? { ...x, status: "merged", mergedAt: clock() } : x,
      )
      void runDeploy(id)
    },
  }

  const send = (text: string, attachment?: string) => {
    const id = activeId()
    push(id, { id: uid(), kind: "user", text, attachment })
    // P0.9 联调：同一句话同时建一个**真实** CLI 任务（宿主桥转发；
    // 桥未连时 no-op）。任务状态见 Tasks 页「本机任务」/终端 `pally task list`。
    bridgeCommand("createTask", { prompt: text })
    const b = bots().find((x) => x.id === id)
    const waitingSignIn = b?.messages.some(
      (m) => m.kind === "computer" && m.status === "control",
    )
    const waitingApproval = b?.messages.some(
      (m) => m.kind === "approval" && m.status === "pending",
    )
    void (async () => {
      if (waitingSignIn) {
        await say(
          id,
          "Noted, I'll fold that in. I still need you to sign in to Salesforce before I can see your accounts. Tap Take over when you're ready.",
        )
      } else if (waitingApproval) {
        await say(id, "Got it. I'll update the drafts with that before anything is scheduled.")
      } else {
        setStatus(id, "working")
        await say(
          id,
          attachment
            ? `Got ${attachment}. Reading it now and I'll report back here.`
            : "On it. I'll report back here when it's done.",
          1100,
        )
        setStatus(id, "idle")
      }
    })()
  }

  const select = (id: string) => {
    activeId.set(id)
    mobileView.set("chat")
    deskHome.set(false)
    update(id, (b) => ({ ...b, unread: false }))
  }

  /** NewBotDialog / Onboarding 的收尾：建 Bot 并发第一条消息 + 权限卡。 */
  const create = async (d: {
    name: string
    desc: string
    color: string
    shape: Bot["shape"]
    face: Bot["face"]
  }) => {
    const id = uid("b")
    const nb: Bot = {
      id,
      name: d.name,
      color: d.color,
      shape: d.shape,
      face: d.face,
      status: "needs-you",
      time: clock(),
      messages: [
        { id: uid(), kind: "system", text: `You created ${d.name}` },
        ...(d.desc ? [{ id: uid(), kind: "user" as const, text: d.desc }] : []),
      ],
    }
    bots.update((bs) => [nb, ...bs])
    activeId.set(id)
    mobileView.set("chat")
    deskHome.set(false)
    creating.set(false)
    await say(
      id,
      d.desc
        ? `Hi, I'm ${d.name}. I can take that on. First I need access to a few apps.`
        : `Hi, I'm ${d.name}. Tell me what to take off your plate. First I need access to a few apps.`,
      1000,
    )
    push(id, {
      id: uid(),
      kind: "permission",
      status: "pending",
      apps: [
        { app: "gmail", scope: "Read mail, draft replies" },
        { app: "calendar", scope: "See availability, create events" },
        { app: "slack", scope: "Read channels you pick, post updates" },
      ],
    })
  }

  const togglePin = (id: string) =>
    bots.update((bs) => {
      const pins = bs.filter((b) => b.pinned).length
      return bs.map((b) =>
        b.id === id && (b.pinned || pins < MAX_PINS) ? { ...b, pinned: !b.pinned } : b,
      )
    })

  const toggleUnread = (id: string) => update(id, (b) => ({ ...b, unread: !b.unread }))

  const remove = (id: string) => {
    const rest = bots().filter((b) => b.id !== id)
    if (!rest.length) return
    bots.set(rest)
    if (computer()?.botId === id) computer.set(null)
    if (activeId() === id) {
      activeId.set(rest[0].id)
      mobileView.set("list")
    }
  }

  const replayOnboarding = () => {
    clearOnboarded()
    settingsOpen.set(false)
    computer.set(null)
    onboarded.set(false)
  }

  /** Onboarding 完成：记住连接过的 app，回到 Home，必要时创建首个 Bot。 */
  const finishOnboarding = (r: OnboardingResult) => {
    writeOnboarded()
    connections.update((c) => {
      const next = { ...c }
      for (const k of CHOICES) next[k] = r.apps.includes(k)
      return next
    })
    tab.set("home")
    onboarded.set(true)
    if (r.bot) void create(r.bot)
    else {
      activeId.set("sales")
      mobileView.set("list")
      deskHome.set(true)
    }
  }

  const unreadCount = () => bots().filter((b) => b.unread).length
  const needsCount = () => deriveTasks(bots(), typing()).filter((t) => t.kind === "needs").length
  const onList = () => mobileView() === "list"
  const wide = () => true
  const desktop = useIsDesktop()

  const settingsProps: SettingsProps = {
    prefs: prefs(),
    setPref: (k, v) => prefs.update((p) => ({ ...p, [k]: v })),
    connections: connections(),
    setConnection: (app, on) => connections.update((c) => ({ ...c, [app]: on })),
    bots: bots(),
    onTogglePin: togglePin,
    onReplayOnboarding: replayOnboarding,
  }

  const bot = activeBot()

  if (!onboarded()) {
    return <Onboarding onFinish={finishOnboarding} />
  }

  return (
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
          bots={bots()}
          activeId={activeId()}
          typing={typing()}
          visible={onList() || wide()}
          home={deskHome()}
          onHome={() => deskHome.set(true)}
          onSelect={select}
          onNew={() => creating.set(true)}
          onSettings={() => settingsOpen.set(true)}
          onTogglePin={togglePin}
          onToggleUnread={toggleUnread}
          onDelete={remove}
        />

        {(onList() && tab() === "home") || (deskHome() && wide()) ? (
          <Home
            bots={bots()}
            typing={typing()}
            connections={connections()}
            onConnect={(app) => connections.update((c) => ({ ...c, [app]: true }))}
            onOpen={select}
            onNew={() => creating.set(true)}
            visible={(onList() && tab() === "home") || (deskHome() && wide())}
          />
        ) : null}

        {onList() && tab() === "tasks" && (
          <TasksPage bots={bots()} typing={typing()} onOpen={select} />
        )}

        {/* P0.9 联调：隐形宿主桥（宿主未注册时是空视图）。 */}
        <PallyBridgeView />

        {onList() && tab() === "settings" && !desktop && (
          <SettingsPage {...settingsProps} />
        )}

        <Chat
          bot={bot}
          bots={bots()}
          typing={!!typing()[bot.id]}
          visible={!onList() || wide()}
          deskHidden={deskHome() && !wide()}
          enterToSend={prefs().enterToSend}
          actions={actions}
          onBack={() => mobileView.set("list")}
          onSend={send}
        />
      </View>

      {onList() && <TabBar tab={tab()} onChange={tab.set} unread={unreadCount()} needs={needsCount()} />}
      {settingsOpen() && desktop && (
        <SettingsDialog {...settingsProps} onClose={() => settingsOpen.set(false)} />
      )}
      {creating() && (
        <NewBotDialog onClose={() => creating.set(false)} onCreate={(b) => void create(b)} />
      )}
      {computer() &&
        (() => {
          const cBot = bots().find((b) => b.id === computer()!.botId)
          if (!cBot) return null
          const pendingCard = cBot.messages.find(
            (m) => m.kind === "computer" && m.status === "control",
          )
          const hasComputer = cBot.messages.some((m) => m.kind === "computer")
          const initialScreen: Screen = !hasComputer
            ? "desktop"
            : pendingCard
              ? "login"
              : "accounts"
          return (
            <ComputerModal
              bot={cBot}
              mode={computer()!.mode}
              initialScreen={initialScreen}
              canTakeOver={!!pendingCard}
              onClose={() => computer.set(null)}
              onTakeOver={() =>
                pendingCard &&
                computer.update((c) =>
                  c ? { ...c, mode: "control", cardId: pendingCard.id } : c,
                )
              }
              onHandBack={() => {
                const card = computer()?.cardId ?? pendingCard?.id
                const botId = computer()?.botId
                computer.set(null)
                if (card && botId) void runSales(botId, card)
              }}
            />
          )
        })()}
    </View>
  )
}

import { mount } from "nsh"
import { isAvailable as desktopShell, Window as NshWindow } from "nsh/desktop"

// 桌面：隐藏系统标题栏，但保留原生红绿灯——它们居中在 Sidebar 顶行
// （60pt，windowDrag 拖拽区）里。移动端为空操作。
if (desktopShell) NshWindow.setTitleBar("hidden", 60)

mount(App)