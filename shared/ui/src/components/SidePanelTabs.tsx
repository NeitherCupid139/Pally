// SidePanelTabs.tsx —— 右侧工作面板的页面：工作台 / 任务 / 记忆 / 应用 / 通讯。
//
// 工作台把原「本机 / 资源」两页合成一条滚动流（2026-11-12 人工指示：不再要
// 标签页）。底部五枚图标（工作台 + 任务 / 记忆 / 应用 / 通讯）是栈式入口：
// 点进去在面板列里换页，返回头回到工作台。

import { Icons, type IconsName } from "../../../components/src/Icons"
import {
  bridgeCommand,
  bridgeOnline,
  browserSessions,
  connectorError,
  connectorPending,
  connectConnectorViaBrowser,
  liveDeliverables,
  liveDevServers,
  liveTasks,
  liveTaskInbox,
  settingsCall,
  startTeaching,
  stopTeaching,
  teachResult,
  type BrowserSessionView,
  type LiveTask,
  type LiveTaskInboxItem,
  type TaskResumeResult,
} from "../bridge"
import { parseCliTaskTitle } from "./Tasks"
import {
  isLegacyInboxTask,
  runInboxStatus,
  runInboxTitle,
  taskShortTitle,
  taskResumeRouteCompatible,
  taskStatus,
} from "../task-inbox"
import { Text, View, computed, effect, platform, signal } from "nsh"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { StyledButton } from "../../../components/src/kit/kit"
import { Modal } from "../../../components/src/kit/kit-overlays"
import { QrArrivalCanvas } from "../../../components/src/kit/kit-qr-arrival"
import { Input as KitInput } from "../../../components/src/kit/kit-forms"
import { AgentScreen } from "../../../components/src/kit/kit-agent-screen"
import { Card as KitCard } from "../../../components/src/kit/kit-display"
import { APP_SCOPES, APPS, connectorApps, type AppId, type Bot } from "../data"
import { AppTile } from "./Avatar"
import TaskList from "./TaskList"
import { msgTime } from "../lib"
import MemoryManager from "./MemoryManager"

/** 右侧面板底色。`ScrollShadow` 的渐隐层只吃单色，面板与工作区同源。 */
export const PANEL = "#FAFAF9"

/** 画中画要展示的会话：browser + desktop 两个观察面合成一个列表，CLI 侧已按
 *  最近活跃降序——直接取第一条（谁在动显示谁）。 */
export function preferredBrowserSession(): BrowserSessionView | null {
  return browserSessions()[0] ?? null
}

/* ------------------------------------------------------------------ 工作台 */

/** 工作台：当前助理的屏幕，下方接交付文件与开发预览。
 *  原「本机」「资源」两页的全部内容都在这里，共用一条滚动流。
 *  「当前任务」不在这里——2026-11-12 人工指示：会话页灵动岛已经显示当前任务，
 *  面板里再来一份是重复。模型选择同理，归对话页灵动岛（`ModelPicker.tsx`）。 */
export function Overview(props: {
  bot?: () => Bot | undefined
}) {
  const bot = () => props.bot?.()
  // 屏幕卡吃 CLI 观察面的实时帧：有活跃会话就是真画面，没有回落 FauxWindow
  // 假窗（kit 组件自己的空态）。每帧新文件名 → `<Image>` 换名即换图。
  const liveFrame = () => preferredBrowserSession()?.frame_path
  return (
    <ScrollShadow
      style={{ flex: 1, minHeight: 0 }}
      edge={PANEL}
      scrollbar={false}
      contentStyle={{ paddingHorizontal: 16, paddingBottom: 26, gap: 10 }}
    >
      <If
        when={!!bot()}
        else={
          <InlineEmpty
            icon="computer"
            title="还没有打开的助理"
            body="选一个助理后，在这里查看它的屏幕。"
          />
        }
      >
        <View style={{ alignItems: "center" }}>
          <AgentScreen
            agentName={() => bot()!.name}
            testID="panel-agent-screen"
            src={liveFrame()}
            onStartRecording={() => startTeaching()}
            onStopRecording={() => stopTeaching()}
          />
        </View>
        <TeachDraft />
      </If>
      <ResourcesSection />
    </ScrollShadow>
  )
}

/** 录制回包：展示技能草稿，用户确认后才经 skills.save 落盘。 */
function TeachDraft() {
  const saving = signal(false)
  const saved = signal(false)
  const r = () => teachResult()
  const draft = () => (r()?.ok ? r()?.draft ?? "" : "")
  effect(() => {
    if (r()) saved.set(false)
  })
  const save = async () => {
    if (saving() || !draft()) return
    saving.set(true)
    const res = await settingsCall("skills.save", {
      name: `演示任务（${r()?.steps ?? 0} 步）`,
      instructions: draft(),
      enabled: true,
    })
    saving.set(false)
    if (res.ok) {
      saved.set(true)
      teachResult.set(null)
    }
  }
  return (
    <If when={!!r() || saved()}>
      <KitCard style={{ width: "100%", gap: 8, padding: 14, borderRadius: 12 }}>
        <Text style={{ fontSize: 13, lineHeight: 18, color: "#111" }}>
          {saved()
            ? "已保存为技能"
            : r()?.ok
              ? draft()
                ? `录到 ${r()?.steps ?? 0} 步工具调用，可存成技能`
                : "这段时间没有可录制的执行步骤"
              : r()?.error ?? "录制失败"}
        </Text>
        <If when={!!draft() && !saved()}>
          <StyledButton
            label={saving() ? "保存中…" : "保存为技能"}
            variant={0}
            size="sm"
            disabled={() => saving()}
            onPress={() => void save()}
          />
        </If>
      </KitCard>
    </If>
  )
}


/* ------------------------------------------------------------------ 任务 */

/** Run 收件箱只读 task.inbox v3；旧 task/list 仅以安全短标签作为兼容展示。 */
export function TasksPage(props: {
  onOpen: (t: LiveTask) => void
  onContinue: (t: LiveTask) => void
  onResume: (id: string) => void
  resumeResult: () => TaskResumeResult | null
}) {
  const tasks = computed(() =>
    [...liveTasks()].sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0))
  )
  const taskById = computed(() => new Map(tasks().map((task) => [task.id, task] as const)))
  const inbox = computed<InboxRow[]>(() => {
    const runItems = liveTaskInbox()
    const rows: InboxRow[] = runItems.map((item) => ({
      key: `run:${item.run_id}:${item.step_id ?? ""}`,
      taskId: item.task_id,
      title: runInboxTitle(item),
      status: runInboxStatus(item),
      statusCode: item.status,
      resumeItem: item,
    }))
    const runTaskIds = new Set(runItems.map((item) => item.task_id))
    const legacyRows = tasks().filter((task) =>
      isLegacyInboxTask(task) &&
      !runTaskIds.has(task.id) &&
      !runItems.some((item) => task.id.startsWith(item.task_id)),
    ).map((task) => ({
      key: `task:${task.id}`,
      taskId: task.id,
      title: taskShortTitle(task),
      status: taskStatus(task),
      statusCode: task.state,
      resumeItem: null,
    }))
    return [...rows, ...legacyRows]
  })
  const resolveTask = (idOrPrefix: string) => {
    const prefix = idOrPrefix.trim()
    if (!prefix) return null
    const exact = taskById().get(prefix)
    if (exact) return exact
    if (prefix.length < 8) return null
    const matches = tasks().filter((task) => task.id.startsWith(prefix))
    return matches.length === 1 ? matches[0] : null
  }
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <If
        when={tasks().length > 0 || liveTaskInbox().length > 0}
        else={
          <EmptyBlock
            icon="list-checks"
            title="还没有任务"
            body={
              bridgeOnline()
                ? "助理开始执行任务后，会按最近更新出现在这里。"
                : "连接 pally 后，任务会出现在这里。"
            }
          />
        }
      >
        <ScrollShadow
          style={{ flex: 1, minHeight: 0 }}
          edge={PANEL}
          scrollbar={false}
          contentStyle={{ paddingHorizontal: 16, paddingBottom: 26, gap: 10 }}
        >
          <Text style={{ fontSize: 11.5, fontWeight: "600", color: "rgba(0,0,0,0.45)", paddingTop: 2 }}>
            待办收件箱 · {inbox().length}
          </Text>
          <If when={inbox().length === 0}>
            <Text style={{ paddingVertical: 8, fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>
              当前没有待处理项
            </Text>
          </If>
          <Each of={inbox()} key={(item) => item.key}>
            {(item) => (
              <InboxRowView
                row={item}
                resolveTask={resolveTask}
                onOpen={props.onOpen}
                onContinue={props.onContinue}
                onResume={props.onResume}
                resumeResult={props.resumeResult}
              />
            )}
          </Each>
          <Text style={{ fontSize: 11.5, fontWeight: "600", color: "rgba(0,0,0,0.45)", paddingTop: 2 }}>
            全部任务 · {tasks().length}
          </Text>
          <TaskList
            tasks={tasks}
            title={taskShortTitle}
            onOpen={props.onOpen}
          />
        </ScrollShadow>
      </If>
    </View>
  )
}

type InboxRow = {
  key: string
  taskId: string
  title: string
  status: string
  statusCode: string
  resumeItem: LiveTaskInboxItem | null
}

function InboxRowView(props: {
  row: () => InboxRow
  resolveTask: (idOrPrefix: string) => LiveTask | null
  onOpen: (task: LiveTask) => void
  onContinue: (task: LiveTask) => void
  onResume: (id: string) => void
  resumeResult: () => TaskResumeResult | null
}) {
  const row = () => props.row()
  const task = () => props.resolveTask(row().taskId)
  const pending = () => {
    const current = task()
    const result = props.resumeResult()
    return !!current && result?.id === current.id && result.pending === true
  }
  const canResume = () => {
    const current = task()
    const item = row().resumeItem
    return !!item && !!current && taskResumeRouteCompatible(item, current)
  }
  const resumeBlocked = () => !!row().resumeItem?.can_resume && !canResume()
  const resumeFailed = () => {
    const current = task()
    const result = props.resumeResult()
    return !!current && result?.id === current.id && result.pending === false && result.ok === false
  }
  const open = () => {
    const current = task()
    if (current) props.onOpen(current)
  }
  const continueTask = () => {
    const current = task()
    if (current) props.onContinue(current)
  }
  const resume = () => {
    const current = task()
    if (current) props.onResume(current.id)
  }

  return (
    <View style={{ gap: 8, padding: 12, borderRadius: 12, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "rgba(0,0,0,0.06)" }}>
      <View
        onPress={open}
        role="button"
        accessibilityLabel={`${row().title} · ${row().status}`}
        style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={{ numberOfLines: 1, fontSize: 13.5, fontWeight: "500", color: "#111" }}>
            {row().title}
          </Text>
          <Text style={{ numberOfLines: 1, fontSize: 12, color: "rgba(0,0,0,0.48)" }}>
            {row().status}
          </Text>
        </View>
        <Icons name="chevron-right" size={15} color="rgba(0,0,0,0.4)" />
      </View>
      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
        <If when={row().statusCode === "waiting_approval" && !!task()}>
          <StyledButton label="去审批" variant={0} size="sm" onPress={open} />
        </If>
        <If when={row().statusCode === "waiting_user" && !!task()}>
          <StyledButton label="继续对话" variant={0} size="sm" onPress={continueTask} />
        </If>
        <If when={canResume()}>
          <If when={pending()} else={<StyledButton label="继续" variant={0} size="sm" onPress={resume} />}>
            <StyledButton label="继续中…" variant={0} size="sm" disabled={() => true} onPress={resume} />
          </If>
        </If>
        <If when={resumeBlocked()}>
          <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.48)" }}>
            {task() ? "当前恢复接口仅支持已中断任务。" : "本机任务信息尚未同步，暂不能继续。"}
          </Text>
        </If>
        <If when={row().statusCode === "timed_out" && !!task()}>
          <StyledButton label="核实结果" variant={0} size="sm" onPress={open} />
        </If>
      </View>
      <If when={resumeFailed()}>
        <Text style={{ fontSize: 11.5, color: "#B03030" }}>
          继续未完成，请打开详情核实任务状态。
        </Text>
      </If>
    </View>
  )
}

/* ------------------------------------------------------------------ 记忆 */

/** 长期记忆按当前助理管理；历史共享记录由后端明确标记。 */
export function MemoryPage(props: { bot?: () => Bot | undefined }) {
  return <MemoryManager bot={props.bot} edge={PANEL} />
}

/* ------------------------------------------------------------------ 应用 */

/** 连接器：与设置 → 连接器同一份真源（`connections` / `setConnection`）。 */
export function AppsPage(props: {
  connections: () => Record<AppId, boolean>
  setConnection: (app: AppId, on: boolean) => void
}) {
  const remote = (a: AppId) => a === "gmail" || a === "outlook"
  const pending = (a: AppId) => connectorPending() === a
  // 与设置 → 连接器同一份名单：iOS 追加 Apple 健康，桌面不显示。
  const apps = () => connectorApps(platform.os)
  return (
    <ScrollShadow
      style={{ flex: 1, minHeight: 0 }}
      edge={PANEL}
      scrollbar={false}
      contentStyle={{ paddingHorizontal: 16, paddingBottom: 26, gap: 10 }}
    >
      <If when={!!connectorError()}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            borderRadius: 12,
            backgroundColor: "#FDF2E3",
            paddingHorizontal: 10,
            paddingVertical: 8,
          }}
        >
          <Icons name="triangle-alert" size={13} color="#B45309" />
          <Text style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 16, color: "#92400E" }}>
            {connectorError()}
          </Text>
        </View>
      </If>
      <Each of={apps()} key={(a) => a}>
        {(a) => {
          const on = () => !!props.connections()[a()]
          return (
            <KitCard
              style={{
                width: "100%",
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                padding: 12,
                borderRadius: 12,
              }}
            >
              <AppTile app={a()} size={30} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={{ numberOfLines: 1, fontSize: 13.5, fontWeight: "600" }}>
                  {APPS[a()].name}
                </Text>
                <Text
                  style={{
                    numberOfLines: 2,
                    fontSize: 11.5,
                    lineHeight: 16,
                    color: "rgba(0,0,0,0.45)",
                  }}
                >
                  {on() ? `已连接 · ${APP_SCOPES[a()]}` : APP_SCOPES[a()]}
                </Text>
              </View>
              <StyledButton
                label={on() ? "断开" : pending(a()) ? "授权中…" : "连接"}
                variant={on() ? 2 : 0}
                size="sm"
                disabled={() => pending(a())}
                onPress={() => {
                  if (on()) props.setConnection(a(), false)
                  else if (remote(a())) connectConnectorViaBrowser(a())
                  else props.setConnection(a(), true)
                }}
              />
            </KitCard>
          )
        }}
      </Each>
    </ScrollShadow>
  )
}

/* ------------------------------------------------------------------ 通讯 */

/** 飞书 / Lark 连接状态（`GET /v1/im/status` 的 `data`；无 secret）。 */
interface ImStatus {
  provider: string
  connected: boolean
  account?: {
    app_id: string
    domain: "feishu" | "lark"
    added_at: number
  } | null
}

interface ImChat {
  chat_id: string
  name: string
  description: string
  chat_mode: string
  chat_type: string
  external: boolean
}

interface ImMessage {
  message_id: string
  chat_id: string
  sender: string
  sender_type: string
  outgoing: boolean
  msg_type: string
  text: string
  created_at: number
}

/** 扫码会话快照（CLI `/v1/im/scan/poll` 的 `data`；phase 是 UI 状态机唯一依据）。 */
interface ImScanPhase {
  phase: "starting" | "qr_ready" | "connected" | "failed"
  qr_url?: string
  expire_in_secs?: number
  message?: string
}

/** 通讯：飞书 / Lark 的真实连接器。
 *  凭据只发一次给本机 CLI（进 Keychain）；列表 / 消息 / 发送都走 CLI，
 *  模块不直连飞书、也拿不到 App Secret。 */
export function CommsPage() {
  const status = signal<ImStatus | null>(null)
  const statusError = signal("")
  const chats = signal<ImChat[]>([])
  const active = signal<string | null>(null)
  const messages = signal<ImMessage[]>([])
  const loading = signal(false)
  const sending = signal(false)
  const error = signal("")
  const appId = signal("")
  const appSecret = signal("")
  const domain = signal<"feishu" | "lark">("feishu")
  const draft = signal("")
  let loadedOnce = false

  // 扫码一键创建（RFC 8628）：注册轮询在 CLI 后台任务里，UI 每 2s 读一次快照。
  const scanOpen = signal(false)
  const scanPhase = signal<ImScanPhase | null>(null)
  const manualOpen = signal(false)

  const openScan = () => {
    scanPhase.set(null)
    scanOpen.set(true)
    void settingsCall("im.scan.start")
  }
  const closeScan = () => {
    scanOpen.set(false)
    scanPhase.set(null)
    void settingsCall("im.scan.cancel")
  }
  const regenerateScan = () => {
    scanPhase.set(null)
    void settingsCall("im.scan.start")
  }

  effect(() => {
    if (!scanOpen()) return
    let stopped = false
    const pollOnce = () => {
      void settingsCall("im.scan.poll").then((r) => {
        if (stopped || !scanOpen() || !r.ok) return
        const next = r.data as ImScanPhase
        scanPhase.set(next)
        if (next.phase === "connected") {
          // 凭据已在 CLI 落库：收弹窗、按 connected 口径重刷状态与会话列表。
          scanOpen.set(false)
          scanPhase.set(null)
          refreshStatus()
        }
      })
    }
    pollOnce()
    const timer = setInterval(pollOnce, 2000)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  })

  const activeChat = () => chats().find((c) => c.chat_id === active()) ?? null

  const loadChats = () => {
    loading.set(true)
    error.set("")
    void settingsCall("im.chats", {}).then((r) => {
      loading.set(false)
      if (!r.ok) {
        error.set(r.error || "读取飞书会话失败")
        return
      }
      const rows = (r.data as { chats?: ImChat[] } | undefined)?.chats
      chats.set(Array.isArray(rows) ? rows : [])
    })
  }

  const refreshStatus = () => {
    statusError.set("")
    void settingsCall("im.status").then((r) => {
      if (!r.ok) {
        statusError.set(r.error || "读取飞书连接状态失败")
        status.set({ provider: "feishu", connected: false, account: null })
        return
      }
      const next = r.data as ImStatus
      status.set(next)
      if (next?.connected) loadChats()
    })
  }

  effect(() => {
    if (!bridgeOnline()) {
      loadedOnce = false
      return
    }
    if (loadedOnce) return
    loadedOnce = true
    refreshStatus()
  })

  const connect = () => {
    if (!appId().trim() || !appSecret().trim()) {
      error.set("请填写 App ID 和 App Secret")
      return
    }
    loading.set(true)
    error.set("")
    void settingsCall("im.connect", {
      app_id: appId().trim(),
      app_secret: appSecret().trim(),
      domain: domain(),
    }).then((r) => {
      loading.set(false)
      if (!r.ok) {
        error.set(r.error || "连接飞书失败")
        return
      }
      appSecret.set("")
      status.set(r.data as ImStatus)
      loadChats()
    })
  }

  const disconnect = () => {
    loading.set(true)
    error.set("")
    void settingsCall("im.disconnect", {}).then((r) => {
      loading.set(false)
      if (!r.ok) {
        error.set(r.error || "断开飞书失败")
        return
      }
      status.set({ provider: "feishu", connected: false, account: null })
      chats.set([])
      active.set(null)
      messages.set([])
    })
  }

  const openChat = (chat: ImChat) => {
    active.set(chat.chat_id)
    messages.set([])
    error.set("")
    loading.set(true)
    void settingsCall("im.messages", { chat_id: chat.chat_id }).then((r) => {
      loading.set(false)
      if (!r.ok) {
        error.set(r.error || "读取消息失败")
        return
      }
      const rows = (r.data as { messages?: ImMessage[] } | undefined)?.messages
      messages.set(Array.isArray(rows) ? rows : [])
    })
  }

  const refreshMessages = () => {
    const chat = activeChat()
    if (chat) openChat(chat)
  }

  const send = () => {
    const chat = activeChat()
    const text = draft().trim()
    if (!chat || !text || sending()) return
    sending.set(true)
    error.set("")
    void settingsCall("im.send", { chat_id: chat.chat_id, text }).then((r) => {
      sending.set(false)
      if (!r.ok) {
        error.set(r.error || "发送失败")
        return
      }
      draft.set("")
      refreshMessages()
    })
  }

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <If when={!bridgeOnline()}>
        <ScrollShadow
          style={{ flex: 1, minHeight: 0 }}
          edge={PANEL}
          scrollbar={false}
          contentStyle={{ paddingHorizontal: 16, paddingBottom: 26, gap: 10 }}
        >
          <View
            style={{
              width: "100%",
              gap: 8,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: "rgba(0,0,0,0.06)",
              backgroundColor: "#fff",
              padding: 14,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 9,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "#E6EEFD",
                }}
              >
                <Icons name="message-circle" size={16} color="#2457C5" />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={{ fontSize: 13.5, fontWeight: "600" }}>飞书 / Lark</Text>
                <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
                  连接 pally 后，用企业自建应用的 App ID / Secret 接入真实会话。
                </Text>
              </View>
            </View>
            <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.4)" }}>
              钉钉、微信、WhatsApp、Slack 尚未接入；这里不会用假按钮冒充。
            </Text>
          </View>
        </ScrollShadow>
      </If>

      <If when={bridgeOnline() && status() == null}>
        <EmptyBlock
          icon="message-circle"
          title="正在读取通讯状态…"
          body="从本机 pally 读取飞书连接状态。"
        />
      </If>

      <If when={bridgeOnline() && status() != null && status()?.connected !== true}>
        <ScrollShadow
          style={{ flex: 1, minHeight: 0 }}
          edge={PANEL}
          scrollbar={false}
          contentStyle={{ paddingHorizontal: 16, paddingBottom: 26, gap: 10 }}
        >
          <View style={{ width: "100%", gap: 2, paddingTop: 2 }}>
            <Text style={{ fontSize: 15, fontWeight: "600" }}>连接飞书</Text>
            <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
              用手机飞书扫码并确认，会自动创建机器人应用、回填凭据，全程不用手填。
            </Text>
          </View>
          <StyledButton label="扫码连接飞书" variant={0} size="md" stretch onPress={openScan} />
          <StyledButton
            label={manualOpen() ? "收起手动填写" : "手动填写凭据"}
            variant={3}
            size="sm"
            stretch
            onPress={() => manualOpen.update((v) => !v)}
          />
          <If when={manualOpen()}>
            <View style={{ width: "100%", gap: 10 }}>
              <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
                手动路径：在飞书开放平台创建企业自建应用，启用机器人，并开通消息与会话权限。国际版
                Lark 或想复用已有应用时用这里。
              </Text>
              <View style={{ width: "100%", gap: 4 }}>
                <Text style={{ fontSize: 11.5, fontWeight: "600", color: "rgba(0,0,0,0.55)" }}>App ID</Text>
                <KitInput
                  value={() => appId()}
                  onChange={(v) => appId.set(v)}
                  placeholder="cli_xxxxxxxxxxxxxxxx"
                />
              </View>
              <View style={{ width: "100%", gap: 4 }}>
                <Text style={{ fontSize: 11.5, fontWeight: "600", color: "rgba(0,0,0,0.55)" }}>App Secret</Text>
                <KitInput
                  value={() => appSecret()}
                  onChange={(v) => appSecret.set(v)}
                  placeholder="只保存到本机 Keychain，保存后不再回显"
                />
              </View>
              <View style={{ flexDirection: "row", gap: 6 }}>
                <StyledButton
                  label="飞书"
                  variant={domain() === "feishu" ? 0 : 3}
                  size="sm"
                  onPress={() => domain.set("feishu")}
                />
                <StyledButton
                  label="Lark"
                  variant={domain() === "lark" ? 0 : 3}
                  size="sm"
                  onPress={() => domain.set("lark")}
                />
              </View>
              <StyledButton
                label={loading() ? "验证凭据中…" : "连接飞书"}
                variant={0}
                size="md"
                stretch
                disabled={() => loading()}
                onPress={connect}
              />
            </View>
          </If>
          <If when={statusError() !== "" || error() !== ""}>
            <View
              style={{
                width: "100%",
                borderRadius: 12,
                backgroundColor: "#FDF2E3",
                paddingHorizontal: 10,
                paddingVertical: 8,
              }}
            >
              <Text style={{ fontSize: 12, lineHeight: 16, color: "#92400E" }}>
                {statusError() || error()}
              </Text>
            </View>
          </If>
          <Text style={{ fontSize: 11.5, lineHeight: 17, color: "rgba(0,0,0,0.4)" }}>
            凭据只写入本机 OS Keychain；不会进日志、不会回显。
          </Text>
        </ScrollShadow>
      </If>

      <If when={bridgeOnline() && status()?.connected === true && active() == null}>
        <ScrollShadow
          style={{ flex: 1, minHeight: 0 }}
          edge={PANEL}
          scrollbar={false}
          contentStyle={{ paddingHorizontal: 16, paddingBottom: 26, gap: 10 }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 2 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={{ fontSize: 15, fontWeight: "600" }}>飞书</Text>
              <Text style={{ numberOfLines: 1, fontSize: 11, color: "rgba(0,0,0,0.4)" }}>
                {status()?.account?.app_id ?? ""}
              </Text>
            </View>
            <StyledButton label="刷新" variant={3} size="sm" disabled={() => loading()} onPress={loadChats} />
          </View>
          <If when={error() !== ""}>
            <View
              style={{
                width: "100%",
                borderRadius: 12,
                backgroundColor: "#FDF2E3",
                paddingHorizontal: 10,
                paddingVertical: 8,
              }}
            >
              <Text style={{ fontSize: 12, lineHeight: 16, color: "#92400E" }}>{error()}</Text>
            </View>
          </If>
          <If when={loading() && chats().length === 0}>
            <InlineEmpty icon="message-circle" title="正在读取会话…" body="从飞书拉取机器人所在的会话。" />
          </If>
          <If when={!loading() && chats().length === 0}>
            <InlineEmpty
              icon="message-circle"
              title="还没有会话"
              body="把机器人拉进一个群，或在飞书里给它发消息，然后点刷新。"
            />
          </If>
          <Each of={chats()} key={(c) => c.chat_id}>
            {(c) => (
              <View onPress={() => openChat(c())} role="button" accessibilityLabel={`打开会话 ${c().name}`}>
                <KitCard
                  style={{
                    width: "100%",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    padding: 12,
                    borderRadius: 12,
                  }}
                >
                  <View
                    style={{
                      width: 32,
                      height: 32,
                      flexShrink: 0,
                      borderRadius: 10,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: "#E6EEFD",
                    }}
                  >
                    <Icons name="users" size={16} color="#2457C5" />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ numberOfLines: 1, fontSize: 13.5, fontWeight: "600" }}>
                      {c().name}
                    </Text>
                    <Text
                      style={{ numberOfLines: 1, fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}
                    >
                      {c().description || (c().external ? "外部群" : c().chat_mode === "p2p" ? "单聊" : "群聊")}
                    </Text>
                  </View>
                  <Icons name="chevron-right" size={15} color="rgba(0,0,0,0.3)" />
                </KitCard>
              </View>
            )}
          </Each>
          <StyledButton
            label="断开飞书"
            variant={6}
            size="sm"
            disabled={() => loading()}
            onPress={disconnect}
          />
        </ScrollShadow>
      </If>

      <If when={bridgeOnline() && status()?.connected === true && active() != null}>
        <View style={{ flex: 1, minHeight: 0 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderBottomWidth: 1,
              borderBottomColor: "rgba(0,0,0,0.06)",
            }}
          >
            <StyledButton
              label="返回"
              icon="chevron-left"
              variant={4}
              size="sm"
              onPress={() => {
                active.set(null)
                messages.set([])
                error.set("")
              }}
            />
            <Text style={{ flex: 1, minWidth: 0, numberOfLines: 1, fontSize: 13.5, fontWeight: "600" }}>
              {activeChat()?.name ?? "会话"}
            </Text>
            <StyledButton label="刷新" variant={4} size="sm" disabled={() => loading()} onPress={refreshMessages} />
          </View>
          <ScrollShadow
            style={{ flex: 1, minHeight: 0 }}
            edge={PANEL}
            scrollbar={false}
            contentStyle={{ paddingHorizontal: 14, paddingVertical: 12, gap: 8 }}
          >
            <If when={loading() && messages().length === 0}>
              <InlineEmpty icon="message-circle" title="正在读取消息…" body="从飞书拉取这个会话的历史消息。" />
            </If>
            <If when={error() !== ""}>
              <View
                style={{
                  width: "100%",
                  borderRadius: 12,
                  backgroundColor: "#FDF2E3",
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                }}
              >
                <Text style={{ fontSize: 12, lineHeight: 16, color: "#92400E" }}>{error()}</Text>
              </View>
            </If>
            <If when={!loading() && error() === "" && messages().length === 0}>
              <InlineEmpty icon="message-circle" title="还没有消息" body="在飞书里发一条消息，或从这里发送第一条。" />
            </If>
            <Each of={messages()} key={(m) => m.message_id}>
              {(m) => (
                <View
                  style={{
                    width: "100%",
                    alignItems: m().outgoing ? "flex-end" : "flex-start",
                  }}
                >
                  <View
                    style={{
                      maxWidth: "88%",
                      gap: 3,
                      borderRadius: 12,
                      backgroundColor: m().outgoing ? "#E6EEFD" : "#FFFFFF",
                      borderWidth: 1,
                      borderColor: m().outgoing ? "rgba(36,87,197,0.14)" : "rgba(0,0,0,0.06)",
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                    }}
                  >
                    <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.4)" }}>
                      {`${m().sender} · ${msgTime(m().created_at)}`}
                    </Text>
                    <Text style={{ fontSize: 13, lineHeight: 19, color: "#111" }}>{m().text}</Text>
                  </View>
                </View>
              )}
            </Each>
          </ScrollShadow>
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-end",
              gap: 8,
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderTopWidth: 1,
              borderTopColor: "rgba(0,0,0,0.06)",
              backgroundColor: PANEL,
            }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <KitInput
                value={() => draft()}
                onChange={(v) => draft.set(v)}
                placeholder={`发送到 ${activeChat()?.name ?? "会话"}`}
                multiline
              />
            </View>
            <StyledButton
              label={sending() ? "发送中…" : "发送"}
              icon="send"
              variant={0}
              size="sm"
              disabled={() => sending() || draft().trim() === ""}
              onPress={send}
            />
          </View>
        </View>
      </If>

      {/* 扫码一键创建弹窗：协议轮询全在 CLI，UI 只画二维码与读快照。 */}
      <Modal open={() => scanOpen()} onClose={closeScan} width={340} padding={20}>
        <View style={{ width: "100%", alignItems: "center", gap: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: "600" }}>扫码连接飞书</Text>
          <Text
            style={{
              fontSize: 11.5,
              lineHeight: 16,
              color: "rgba(0,0,0,0.45)",
              textAlign: "center",
            }}
          >
            用手机飞书扫码，在飞书里确认创建机器人应用；完成后这里会自动进入已连接。
          </Text>
          <If when={scanPhase()?.phase === "failed"}>
            <View
              style={{
                width: "100%",
                borderRadius: 12,
                backgroundColor: "#FDECEA",
                paddingHorizontal: 10,
                paddingVertical: 8,
              }}
            >
              <Text style={{ fontSize: 12, lineHeight: 16, color: "#A12D24" }}>
                {scanPhase()?.message ?? ""}
              </Text>
            </View>
          </If>
          <If when={scanPhase()?.phase !== "failed" && scanPhase()?.phase !== "qr_ready"}>
            <Text style={{ paddingVertical: 18, fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
              正在准备二维码…
            </Text>
          </If>
          <If when={!!scanPhase()?.qr_url}>
            <QrArrivalCanvas
              value={() => scanPhase()?.qr_url ?? ""}
              open={() => scanOpen()}
              variant="beam"
              cell={4}
            />
          </If>
          <If when={scanPhase()?.phase === "failed"}>
            <StyledButton label="重新发起" variant={0} size="sm" onPress={regenerateScan} />
          </If>
          <StyledButton label="关闭" variant={4} size="sm" onPress={closeScan} />
        </View>
      </Modal>
    </View>
  )
}

/* ------------------------------------------------------------------ 资源 */

/** 交付文件 / 开发预览的卡片：与群组任务卡同一套白卡结构（标题 + 右侧状态、
 *  一行元信息、底部动作），不放大图标块。 */
function ResourceCard(props: {
  icon: IconsName
  title: string
  status: string
  meta: string
  action: string
  label?: string
  onPress?: () => void
}) {
  return (
    <View
      onPress={props.onPress}
      role={props.onPress ? "button" : undefined}
      accessibilityLabel={props.label}
      style={{ width: "100%" }}
    >
      <View
        style={{
          width: "100%",
          padding: 11,
          borderRadius: 11,
          backgroundColor: "#FFFFFF",
          borderWidth: 1,
          borderColor: "rgba(0,0,0,0.06)",
          gap: 6,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ flex: 1, minWidth: 0, numberOfLines: 1, fontSize: 12.5, fontWeight: "600", color: "#171717" }}>
            {props.title}
          </Text>
          <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.5)" }}>{props.status}</Text>
        </View>
        <Text style={{ numberOfLines: 1, fontSize: 10.5, color: "rgba(0,0,0,0.45)" }}>{props.meta}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Icons name={props.icon} size={12} color={props.onPress ? "#2457C5" : "rgba(0,0,0,0.35)"} />
          <Text style={{ fontSize: 10.5, color: props.onPress ? "#2457C5" : "rgba(0,0,0,0.45)" }}>
            {props.action}
          </Text>
        </View>
      </View>
    </View>
  )
}

/** 资源区块：最近任务**交付的文件** + 任务起的**本机预览服务**（dev server）。
 *  数据来自桥的 `deliverables` 段（`GET /v1/deliverables`）。两种行都能点开：
 *  宿主原生预览，统一走 `previewArtifact` 命令（文件传 `path`，dev server
 *  传 `url`；校验都在宿主侧）。 */
function ResourcesSection() {
  const size = (n: number) => {
    if (n < 1024) return `${n} B`
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
    return `${(n / 1024 / 1024).toFixed(1)} MB`
  }
  const count = () => (liveDeliverables()?.length ?? 0) + (liveDevServers()?.length ?? 0)
  return (
    <View style={{ width: "100%", gap: 8, paddingTop: 4 }}>
      <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>交付文件</Text>
      <If when={liveDeliverables() == null}>
        <InlineEmpty
          icon="plug"
          title="交付文件不可用"
          body="`pally serve` 未连接或还没有返回数据。连接恢复后自动显示。"
        />
      </If>
      <If when={liveDeliverables() != null && count() === 0}>
        <InlineEmpty
          icon="file"
          title="还没有交付文件"
          body="任务完成且最终回复引用了文件、或在任务里起了开发预览服务时，会出现在这里。"
        />
      </If>
      <If when={count() > 0}>
        <Each of={liveDeliverables() ?? []} key={(f) => f.path}>
          {(f) => {
            // 只有 .html / .htm 能点开：宿主原生 WKWebView 预览（校验在宿主侧）。
            const open = /\\.html?$/i.test(f().path)
            return (
              <ResourceCard
                icon="file"
                title={f().name}
                status={size(f().bytes)}
                meta={`${f().dir ? `${f().dir}/` : ""} · ${
                  parseCliTaskTitle(f().task_title).text || f().task_title
                }`}
                action={open ? "点击预览" : "交付文件"}
                label={open ? `预览 ${f().name}` : undefined}
                onPress={open ? () => bridgeCommand("previewArtifact", { path: f().path }) : undefined}
              />
            )
          }}
        </Each>
        <If when={(liveDevServers()?.length ?? 0) > 0}>
          <View style={{ gap: 8, paddingTop: 2 }}>
            <Text style={{ fontSize: 11.5, fontWeight: "600", color: "rgba(0,0,0,0.55)" }}>
              开发预览
            </Text>
            <Each of={liveDevServers() ?? []} key={(d) => `${d.task_id}:${d.url}`}>
              {(d) => (
                <ResourceCard
                  icon="globe"
                  title={d().url}
                  status="本机"
                  meta={parseCliTaskTitle(d().task_title).text || d().task_title}
                  action="点击在宿主预览"
                  label={`预览 ${d().url}`}
                  onPress={() => bridgeCommand("previewArtifact", { url: d().url })}
                />
              )}
            </Each>
          </View>
        </If>
        <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.4)" }}>
          只列任务最终回复里引用到的文件；脚本与中间产物属于过程文件，不在这里。HTML 页面与开发预览地址点一下即可在宿主里预览。
        </Text>
      </If>
    </View>
  )
}

/* ------------------------------------------------------------------ 空态 */

/** 整页空态：在可用高度里垂直居中。 */
function EmptyBlock(props: { icon: IconsName; title: string; body: string }) {
  return (
    <View style={{ flex: 1, minHeight: 0, alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 36 }}>
      <Icons name={props.icon} size={22} color="rgba(0,0,0,0.35)" />
      <Text style={{ fontSize: 13, fontWeight: "600" }}>{props.title}</Text>
      <Text
        style={{
          textAlign: "center",
          fontSize: 11.5,
          lineHeight: 16,
          color: "rgba(0,0,0,0.45)",
          paddingHorizontal: 12,
        }}
      >
        {props.body}
      </Text>
    </View>
  )
}

/** 滚动流里的内联空态（不抢整页高度）。 */
function InlineEmpty(props: { icon: IconsName; title: string; body: string }) {
  return (
    <View
      style={{
        width: "100%",
        alignItems: "center",
        gap: 5,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: "rgba(0,0,0,0.06)",
        backgroundColor: "#fff",
        paddingVertical: 22,
        paddingHorizontal: 14,
      }}
    >
      <Icons name={props.icon} size={20} color="rgba(0,0,0,0.35)" />
      <Text style={{ fontSize: 12.5, fontWeight: "600" }}>{props.title}</Text>
      <Text style={{ textAlign: "center", fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
        {props.body}
      </Text>
    </View>
  )
}
