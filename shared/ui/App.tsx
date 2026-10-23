// Pally —— NSH TSX 模块入口（原设计稿的 1:1 移植；该 React 原型已移除，
// 见 git 历史的 apps/design）。
//
// 数据来源：**无 mock**。Bot 由用户创建；任务与审批的真实状态经宿主桥
// （src/bridge）来自 `pally` CLI。设计稿里的演示剧情（sales/dev/deploy）
// 已随 mock 数据移除，相关组件保留为休眠的设计移植（见 COMPAT.md C-26）。
//
// 边界（docs/ARCHITECTURE.md §2 / ADR-0003）：
// - 本模块只负责「画」与交互；**不含业务判定**（风险等级、该不该执行、任务状态）。
// - 审批/密钥这类高风险界面在生产里由**宿主原生组件**渲染；本模块里的是展示卡，
//   真正的确认走宿主 → `pally` CLI 的 `approval.*`（契约见 apps/cli/src/api/）。
// - 类型来自 apps/cli 导出的 Typed Client API（`src/api.ts`），不得手写。

import { signal, View, Text, type JSX } from "nsh"
import { PallyBridgeView, bridgeCommand } from "./src/bridge"
import Chat from "./src/components/Chat"
import Home from "./src/components/Home"
import type { Actions } from "./src/components/Messages"
import Onboarding, {
  CHOICES,
  type OnboardingResult,
} from "./src/components/Onboarding"
import {
  SettingsPage,
  type SettingsProps,
} from "./src/components/Settings"
import Sidebar from "./src/components/Sidebar"
import TasksPage, { deriveTasks, TabBar, type Tab } from "./src/components/Tasks"
import type { AppId, Bot, Look, Message, Prefs } from "./src/data"
import {
  DEFAULT_PREFS,
  INITIAL_CONNECTIONS,
  MAX_PINS,
} from "./src/data"
import { clock, uid, useIsDesktop } from "./src/lib"
import { GlassCapabilityView } from "./src/nativeui"
import { DialogHostView, openDialog } from "./src/dialoghost"
import { GrabOverlay } from "./src/grab"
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
  // 无 mock：Bot 列表从空开始，由用户创建（原生「新建 bot」窗口 / Onboarding）。
  // 会话与任务的真实状态经宿主桥（PallyBridgeView）来自 `pally` CLI。
  const bots = signal<Bot[]>([])
  const activeId = signal("")
  const mobileView = signal<"list" | "chat">("list")
  const deskHome = signal(true)
  const typing = signal<Record<string, boolean>>({})
  const tab = signal<Tab>("home")
  const prefs = signal<Prefs>(DEFAULT_PREFS)
  const connections = signal(INITIAL_CONNECTIONS)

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

  const setStatus = (id: string, status: "idle" | "working" | "needs-you" | "done") =>
    update(id, (b) => ({ ...b, status }))

  // 展示卡的动作只更新本地镜像状态（真正的高风险决定走宿主原生界面，
  // 见 P0.11；卡片本身只有拿到数据才会渲染——mock 移除后默认没有数据）。
  const actions: Actions = {
    takeOver: () => {},
    computerDone: () => {},
    openComputer: () => {},
    approve: (msgId) => {
      patch(activeId(), msgId, (x) => (x.kind === "approval" ? { ...x, status: "approved" } : x))
    },
    decline: (msgId) => {
      patch(activeId(), msgId, (x) => (x.kind === "approval" ? { ...x, status: "declined" } : x))
    },
    allow: (msgId, apps: AppId[]) => {
      patch(activeId(), msgId, (x) =>
        x.kind === "permission" ? { ...x, status: "allowed", granted: apps } : x,
      )
    },
    deny: (msgId) => {
      patch(activeId(), msgId, (x) => (x.kind === "permission" ? { ...x, status: "declined" } : x))
    },
    pickHotel: (msgId, hotelId) => {
      patch(activeId(), msgId, (x) =>
        x.kind === "hotels" ? { ...x, status: "booked", picked: hotelId } : x,
      )
    },
    pickRide: (msgId, optionId) => {
      patch(activeId(), msgId, (x) =>
        x.kind === "ride" ? { ...x, status: "scheduled", picked: optionId } : x,
      )
    },
    merge: (msgId) => {
      patch(activeId(), msgId, (x) => (x.kind === "pr" ? { ...x, status: "merged" } : x))
    },
  }

  const send = (text: string, attachment?: string) => {
    const id = activeId()
    push(id, { id: uid(), kind: "user", text, attachment })
    // 真实闭环：同一句话建一个 CLI 任务（宿主桥转发；桥未连时 no-op）。
    // 进度与结果在 Tasks 页「本机任务」/终端 `pally task list`；停在审批闸门
    // 时由宿主原生界面确认（P0.11），不在这里演示。
    bridgeCommand("createTask", { prompt: text })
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
      status: "idle",
      time: clock(),
      messages: [
        { id: uid(), kind: "system", text: `你创建了 ${d.name}` },
        ...(d.desc ? [{ id: uid(), kind: "user" as const, text: d.desc }] : []),
      ],
    }
    bots.update((bs) => [nb, ...bs])
    activeId.set(id)
    mobileView.set("chat")
    deskHome.set(false)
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
    if (activeId() === id) {
      activeId.set(rest[0].id)
      mobileView.set("list")
    }
  }

  const replayOnboarding = () => {
    clearOnboarded()
    onboarded.set(false)
  }

  /** 原生设置窗 / 新建 bot 窗的补丁：合并进本模块的 signal（P0.15）。
   *  补丁形状由 shared/ui/Dialogs.tsx 约定；宿主只转发（dialogs.rs 零判定）。 */
  const applyDialogPatch = (patch: Record<string, unknown>) => {
    if (patch.prefs) {
      prefs.update((p) => ({ ...p, ...(patch.prefs as Partial<Prefs>) }))
    }
    if (patch.connections) {
      connections.update((c) => ({ ...c, ...(patch.connections as Record<AppId, boolean>) }))
    }
    if (patch.togglePin && typeof patch.togglePin === "string") {
      togglePin(patch.togglePin as string)
    }
    if (patch.replayOnboarding === true) {
      replayOnboarding()
    }
    if (patch.bot) {
      const d = patch.bot as Look & { name: string; desc: string }
      void create(d)
    }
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

  /** 原生弹窗窗口（设置 / 新建 bot）的状态快照（P0.15）。 */
  const dialogState = () => ({
    bots: bots(),
    prefs: prefs(),
    connections: connections(),
  })

  // NSH 组件体只运行一次（Solid 式）：条件与派生值必须写成 accessor /
  // `<If>`，否则挂载后再改信号不会重渲染（见 COMPAT C-28）。
  const bot = () => activeBot()

  return (
    <View style={{ flex: 1, backgroundColor: CANVAS_BG }}>
      {/* 隐形宿主组件必须挂在**引导页之外**（宿主未注册时是空视图）：
          - PallyBridge：快照轮询 + 模型导入扫描都依赖它挂载；首启时界面
            直接进 Onboarding，挂在分支内部的话引导页的「一键导入模型」
            卡永远收不到数据（C-30）。
          - GlassCapability：Onboarding 的返回键也要走平台分流（C-29）。
          - DialogHost：设置 / 新建 bot 是原生窗口（P0.15）；Onboarding 里
            建首个 bot 仍走本模块的 create，不经窗口。 */}
      <PallyBridgeView />
      <GlassCapabilityView />
      <DialogHostView state={dialogState()} onPatch={applyDialogPatch} />
      {/* 开发辅助：⌘G 选中元素复制源码位置（见 src/grab.tsx；无 clipboard
          能力时复制静默失败，不影响其他功能）。 */}
      <GrabOverlay />
      <If when={onboarded()} else={<Onboarding onFinish={finishOnboarding} />}>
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
          onNew={() => openDialog("new-bot")}
          onSettings={() => openDialog("settings")}
          onTogglePin={togglePin}
          onToggleUnread={toggleUnread}
          onDelete={remove}
        />

        <If when={onList() && tab() === "home" || deskHome() && wide()}>
          <Home
            bots={bots()}
            typing={typing()}
            connections={connections()}
            onConnect={(app) => connections.update((c) => ({ ...c, [app]: true }))}
            onOpen={select}
            onNew={() => openDialog("new-bot")}
            visible={(onList() && tab() === "home") || (deskHome() && wide())}
          />
        </If>

        <If when={onList() && tab() === "tasks"}>
          <TasksPage bots={bots()} typing={typing()} onOpen={select} />
        </If>

        <If when={onList() && tab() === "settings" && !desktop}>
          <SettingsPage {...settingsProps} />
        </If>

        <If when={!!bot()}>
          <Chat
            bot={bot()!}
            bots={bots()}
            typing={!!typing()[bot()!.id]}
            visible={!onList() || wide()}
            deskHidden={deskHome() && !wide()}
            enterToSend={prefs().enterToSend}
            actions={actions}
            onBack={() => mobileView.set("list")}
            onSend={send}
          />
        </If>
      </View>

      <If when={onList()}>
        <TabBar tab={tab()} onChange={tab.set} unread={unreadCount()} needs={needsCount()} />
      </If>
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
if (desktopShell) NshWindow.setTitleBar("hidden", 52)

mount(App)