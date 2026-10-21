import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Chat from "./components/Chat"
import ComputerModal from "./components/ComputerModal"
import Home from "./components/Home"
import type { Actions } from "./components/Messages"
import NewBotDialog from "./components/NewBotDialog"
import Onboarding, {
  CHOICES,
  type OnboardingResult,
} from "./components/Onboarding"
import {
  SettingsDialog,
  SettingsPage,
  type SettingsProps,
} from "./components/Settings"
import Sidebar from "./components/Sidebar"
import TasksPage, { deriveTasks, TabBar, type Tab } from "./components/Tasks"
import type { AppId, Bot, BotStatus, Message, Prefs } from "./data"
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
} from "./data"
import { cn, clock, sleep, uid } from "./lib"

const OB_KEY = "bots.onboarded"
const readOnboarded = () => {
  try {
    return localStorage.getItem(OB_KEY) === "1"
  } catch {
    return false
  }
}

export default function App() {
  const [onboarded, setOnboarded] = useState(readOnboarded)
  const [bots, setBots] = useState<Bot[]>(INITIAL_BOTS)
  const [activeId, setActiveId] = useState("sales")
  const [mobileView, setMobileView] = useState<"list" | "chat">("list")
  const [deskHome, setDeskHome] = useState(true)
  const [typing, setTyping] = useState<Record<string, boolean>>({})
  const [computer, setComputer] = useState<{
    botId: string
    mode: "control" | "watch"
    cardId?: string
  } | null>(null)
  const [creating, setCreating] = useState(false)
  const [tab, setTab] = useState<Tab>("home")
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS)
  const [connections, setConnections] = useState(INITIAL_CONNECTIONS)
  const activeRef = useRef(activeId)
  activeRef.current = activeId
  const botsRef = useRef(bots)
  botsRef.current = bots
  const started = useRef(new Set<string>())

  const bot = bots.find((b) => b.id === activeId) ?? bots[0]

  const update = useCallback((id: string, fn: (b: Bot) => Bot) => {
    setBots((bs) => bs.map((b) => (b.id === id ? fn(b) : b)))
  }, [])
  const push = useCallback(
    (id: string, msg: Message) =>
      update(id, (b) => ({
        ...b,
        messages: [...b.messages, msg],
        time: clock(),
        unread: b.unread || id !== activeRef.current,
      })),
    [update],
  )
  const patch = useCallback(
    (id: string, msgId: string, fn: (m: Message) => Message) =>
      update(id, (b) => ({
        ...b,
        messages: b.messages.map((m) => (m.id === msgId ? fn(m) : m)),
      })),
    [update],
  )
  const setStatus = useCallback(
    (id: string, status: BotStatus) => update(id, (b) => ({ ...b, status })),
    [update],
  )
  const say = useCallback(
    async (id: string, text: string, ms = 900) => {
      setTyping((t) => ({ ...t, [id]: true }))
      await sleep(ms)
      setTyping((t) => ({ ...t, [id]: false }))
      push(id, { id: uid(), kind: "bot", text })
    },
    [push],
  )

  /** Ticks a progress card forward one step at a time, starting at step `from`. */
  const runSteps = useCallback(
    async (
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
    },
    [patch],
  )

  /** After Salesforce sign-in: run the outbound job, then ask for approval. */
  const runSales = useCallback(
    async (botId: string, cardId: string) => {
      if (started.current.has(cardId)) return
      started.current.add(cardId)
      patch(botId, cardId, (m) =>
        m.kind === "computer" ? { ...m, status: "done", doneAt: clock() } : m,
      )
      setConnections((c) => ({ ...c, salesforce: true }))
      setStatus(botId, "working")
      await say(
        botId,
        "Thanks, Salesforce is connected. Pulling the accounts you own now.",
        1000,
      )

      const pid = uid()
      const steps = SALES_STEPS.map((s, i) => ({
        ...s,
        state: i === 0 ? "running" as const : "pending" as const,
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
    },
    [patch, push, runSteps, say, setStatus],
  )

  /** Engineer is mid-fix when you arrive: finish the job, then open a PR for review. */
  const runDev = useCallback(async () => {
    if (started.current.has("dev")) return
    started.current.add("dev")
    await runSteps("dev", "d3", DEV_STEPS.length, 1, "1m 52s", 3200)
    await say(
      "dev",
      "Found it. Checkout was reading the catalog from KV one item at a time, so big carts made 14 round trips. I batched the reads and added a 60s edge cache. CI is green and the preview is fast.",
      1400,
    )
    push("dev", { id: uid(), ...DEV_PR })
    setStatus("dev", "needs-you")
  }, [push, runSteps, say, setStatus])

  useEffect(() => {
    if (onboarded) runDev()
  }, [onboarded, runDev])

  /** Merge → Cloudflare Workers deploy with gradual rollout, streamed into a live card. */
  const runDeploy = useCallback(
    async (id: string) => {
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
              logs: [
                ...m.logs,
                `Rollout ${pct}% · errors 0.00% · p95 ${404 + pct / 10}ms`,
              ],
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
    },
    [patch, push, say, setStatus],
  )

  const actions: Actions = useMemo(
    () => ({
      takeOver: (cardId) =>
        setComputer({ botId: activeId, mode: "control", cardId }),
      computerDone: (cardId) => runSales(activeId, cardId),
      openComputer: () => setComputer({ botId: activeId, mode: "watch" }),
      approve: async (msgId) => {
        const id = activeId
        const m = bots
          .find((b) => b.id === id)
          ?.messages.find((x) => x.id === msgId)
        patch(id, msgId, (x) =>
          x.kind === "approval" ? { ...x, status: "approved" } : x,
        )
        if (m?.kind !== "approval" || m.flow !== "sales") return
        setStatus(id, "working")
        setTyping((t) => ({ ...t, [id]: true }))
        await sleep(1500)
        setTyping((t) => ({ ...t, [id]: false }))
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
        await say(
          id,
          "all scheduled. i'll ping you here when anyone replies, warm ones first.",
          900,
        )
        setStatus(id, "done")
      },
      decline: async (msgId) => {
        const id = activeId
        patch(id, msgId, (x) =>
          x.kind === "approval" ? { ...x, status: "declined" } : x,
        )
        setStatus(id, "idle")
        await say(
          id,
          "Holding everything. Tell me what to change and I'll redo the drafts.",
        )
      },
      allow: async (msgId, apps: AppId[]) => {
        const id = activeId
        patch(id, msgId, (x) =>
          x.kind === "permission"
            ? { ...x, status: "allowed", granted: apps }
            : x,
        )
        await say(
          id,
          "All set. I'll work on my own computer and check in here whenever I need you: to sign in, approve a send, or make a call.",
        )
        await say(id, "What should I start with?", 700)
        setStatus(id, "idle")
      },
      deny: async (msgId) => {
        const id = activeId
        patch(id, msgId, (x) =>
          x.kind === "permission" ? { ...x, status: "declined" } : x,
        )
        await say(
          id,
          "No problem. I'll ask again when a task actually needs one of them.",
        )
        setStatus(id, "idle")
      },
      pickHotel: async (msgId, hotelId) => {
        const id = activeId
        const m = botsRef.current
          .find((b) => b.id === id)
          ?.messages.find((x) => x.id === msgId)
        if (m?.kind !== "hotels" || m.status !== "choosing") return
        const h = m.options.find((o) => o.id === hotelId) ?? m.options[0]
        patch(id, msgId, (x) =>
          x.kind === "hotels"
            ? { ...x, status: "booked", picked: h.id, confirmation: "KY-48213" }
            : x,
        )
        setStatus(id, "working")
        await say(
          id,
          `Booked ${h.name}. The confirmation is in your inbox and the stay is on your calendar.`,
          1100,
        )
        await say(
          id,
          "You land at KIX at 3:40 PM on JL 7. It's about 75 minutes to the hotel. Want a car waiting?",
          900,
        )
        push(id, {
          id: uid(),
          kind: "ride",
          from: {
            name: "Kansai Intl Airport (KIX)",
            sub: "Terminal 1 arrivals · lands 3:40 PM",
          },
          to: { name: h.name, sub: h.address },
          when: "Fri, Nov 14 · 4:10 PM",
          distance: "98 km · 75 min",
          options: RIDE_OPTIONS,
          status: "choosing",
        })
        setStatus(id, "needs-you")
      },
      pickRide: async (msgId, optionId) => {
        const id = activeId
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
        setStatus(id, "working")
        await say(
          id,
          "Done. I'm tracking JL 7, so if you land late the pickup moves with it. Have a great summit.",
          1000,
        )
        setStatus(id, "done")
      },
      merge: async (msgId) => {
        const id = activeId
        const m = botsRef.current
          .find((b) => b.id === id)
          ?.messages.find((x) => x.id === msgId)
        if (m?.kind !== "pr" || m.status !== "open") return
        patch(id, msgId, (x) =>
          x.kind === "pr" ? { ...x, status: "merged", mergedAt: clock() } : x,
        )
        runDeploy(id)
      },
    }),
    [activeId, bots, patch, push, runDeploy, runSales, say, setStatus],
  )

  const send = async (text: string, attachment?: string) => {
    const id = activeId
    push(id, { id: uid(), kind: "user", text, attachment })
    const b = bots.find((x) => x.id === id)
    const waitingSignIn = b?.messages.some(
      (m) => m.kind === "computer" && m.status === "control",
    )
    const waitingApproval = b?.messages.some(
      (m) => m.kind === "approval" && m.status === "pending",
    )
    if (waitingSignIn) {
      await say(
        id,
        "Noted, I'll fold that in. I still need you to sign in to Salesforce before I can see your accounts. Tap Take over when you're ready.",
      )
    } else if (waitingApproval) {
      await say(
        id,
        "Got it. I'll update the drafts with that before anything is scheduled.",
      )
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
  }

  const select = (id: string) => {
    setActiveId(id)
    setMobileView("chat")
    setDeskHome(false)
    update(id, (b) => ({ ...b, unread: false }))
  }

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
    setBots((bs) => [nb, ...bs])
    setActiveId(id)
    activeRef.current = id
    setMobileView("chat")
    setDeskHome(false)
    setCreating(false)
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
    setBots((bs) => {
      const pins = bs.filter((b) => b.pinned).length
      return bs.map((b) =>
        b.id === id && (b.pinned || pins < MAX_PINS)
          ? { ...b, pinned: !b.pinned }
          : b,
      )
    })
  const toggleUnread = (id: string) =>
    update(id, (b) => ({ ...b, unread: !b.unread }))
  const remove = (id: string) => {
    const rest = bots.filter((b) => b.id !== id)
    if (!rest.length) return
    setBots(rest)
    if (computer?.botId === id) setComputer(null)
    if (activeId === id) {
      setActiveId(rest[0].id)
      setMobileView("list")
    }
  }

  const finishOnboarding = (r: OnboardingResult) => {
    try {
      localStorage.setItem(OB_KEY, "1")
    } catch {
      /* storage unavailable: onboarding will show again next visit */
    }
    setConnections((c) => {
      const next = { ...c }
      for (const k of CHOICES) next[k] = r.apps.includes(k)
      return next
    })
    setTab("home")
    setOnboarded(true)
    if (r.bot) create(r.bot)
    else {
      setActiveId("sales")
      setMobileView("list")
      setDeskHome(true)
    }
  }
  const replayOnboarding = () => {
    try {
      localStorage.removeItem(OB_KEY)
    } catch {
      /* ignore */
    }
    setSettingsOpen(false)
    setComputer(null)
    setOnboarded(false)
  }

  const settingsProps: SettingsProps = {
    prefs,
    setPref: (k, v) => setPrefs((p) => ({ ...p, [k]: v })),
    connections,
    setConnection: (app, on) => setConnections((c) => ({ ...c, [app]: on })),
    bots,
    onTogglePin: togglePin,
    onReplayOnboarding: replayOnboarding,
  }
  const unreadCount = bots.filter((b) => b.unread).length
  const needsCount = deriveTasks(bots, typing).filter(
    (t) => t.kind === "needs",
  ).length
  const onList = mobileView === "list"

  const cBot = computer ? bots.find((b) => b.id === computer.botId) : undefined
  const pendingCard = cBot?.messages.find(
    (m) => m.kind === "computer" && m.status === "control",
  )
  const hasComputer = cBot?.messages.some((m) => m.kind === "computer")

  if (!onboarded) return <Onboarding onFinish={finishOnboarding} />

  return (
    <div className="flex h-dvh w-full bg-[#ECEBE8] text-[#141414] md:p-3 lg:p-5">
      <div className="flex w-full overflow-hidden bg-white md:rounded-[22px] md:shadow-[0_0_0_0.5px_rgba(0,0,0,.12),0_24px_70px_-24px_rgba(0,0,0,.25)]">
        <Sidebar
          bots={bots}
          activeId={deskHome ? "" : activeId}
          typing={typing}
          hidden={!onList || tab !== "bots"}
          home={deskHome}
          onHome={() => setDeskHome(true)}
          onSelect={select}
          onNew={() => setCreating(true)}
          onSettings={() => setSettingsOpen(true)}
          onTogglePin={togglePin}
          onToggleUnread={toggleUnread}
          onDelete={remove}
        />
        <Home
          bots={bots}
          typing={typing}
          connections={connections}
          onConnect={(app) => setConnections((c) => ({ ...c, [app]: true }))}
          onOpen={select}
          onNew={() => setCreating(true)}
          className={cn(
            onList && tab === "home" ? "flex" : "hidden",
            deskHome ? "md:flex" : "md:hidden",
          )}
        />
        {onList && tab === "tasks" && (
          <TasksPage bots={bots} typing={typing} onOpen={select} />
        )}
        {onList && tab === "settings" && <SettingsPage {...settingsProps} />}
        <Chat
          bot={bot}
          bots={bots}
          typing={!!typing[bot.id]}
          hidden={onList}
          deskHidden={deskHome}
          enterToSend={prefs.enterToSend}
          actions={actions}
          onBack={() => setMobileView("list")}
          onSend={send}
        />
      </div>

      {onList && (
        <TabBar
          tab={tab}
          onChange={setTab}
          unread={unreadCount}
          needs={needsCount}
        />
      )}
      {settingsOpen && (
        <SettingsDialog
          {...settingsProps}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {computer && cBot && (
        <ComputerModal
          bot={cBot}
          mode={computer.mode}
          initialScreen={
            !hasComputer ? "desktop" : pendingCard ? "login" : "accounts"
          }
          canTakeOver={!!pendingCard}
          onClose={() => setComputer(null)}
          onTakeOver={() =>
            pendingCard &&
            setComputer({
              ...computer,
              mode: "control",
              cardId: pendingCard.id,
            })
          }
          onHandBack={() => {
            const card = computer.cardId ?? pendingCard?.id
            setComputer(null)
            if (card) runSales(computer.botId, card)
          }}
        />
      )}
      {creating && (
        <NewBotDialog onClose={() => setCreating(false)} onCreate={create} />
      )}
    </div>
  )
}
