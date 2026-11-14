// Chat —— 单个 bot 的会话页：头部 / 消息流 / Composer（输入 + 附件 + 录音条）。
//
// 平台差异（编号见 COMPAT.md）：
// - 输入用 `<Input multiline>`（NSH 的原生输入，自动换行与键盘行为由系统给，C-4）。
// - 自动增高有原生行为，无 `scrollHeight` 可读（C-4）。
// - 滚到底用 `ref.scrollToEnd()`，不是 `scrollTo({top: scrollHeight})`。
// - 录音波形 40 根按相位错开的原生 keyframes（C-3：呼吸感，不是均匀脉动）。
// - Composer 的「添加」菜单是画廊 KitPopover + MenuBody（C-8 已解除：点外部 / ESC 收起）。

import { Button, Input } from "nsh/base"
import {
  Text,
  View,
  computed,
  createAnimatedValue,
  effect,
  keymap,
  reduceMotion,
  signal,
  windowSize,
  type ViewRef,
} from "nsh"
import { type Bot, type Message } from "../data"
import { KitPopover, StyledButton } from "../../../components/src/kit/kit"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { MenuBody } from "../../../components/src/kit/kit-navigation"
import {
  bridgeCommand,
  bridgeStatus,
  liveTasks,
  requestUsageDaily,
  usageDaily,
  type TaskActivity,
} from "../bridge"
import { voiceResult } from "../bridge"
import { parseCliTaskTitle } from "./Tasks"
import { toolMeta } from "./trace-rows"
import { STATUS } from "../theme"
import { FOCUS_RING, MOTION_FEEDBACK, loopValue } from "../../../components/src/kit/motion"
import Avatar from "./Avatar"
import ApprovalModePicker from "./ApprovalModePicker"
import ContextMeter from "./ContextMeter"
import ModelPicker from "./ModelPicker"
import { Icons } from "../../../components/src/Icons"
import MessageView, { WorkingStatus, type Actions } from "./Messages"

export interface QueuedItem {
  id: string
  taskId?: string
  botId?: string
  text: string
  mode: "queue" | "steer"
  status: "queued" | "running"
}
/** 当前正在执行的 CLI 任务（输入框为空时发送键变成「停止」）。 */
export interface RunningTask {
  taskId: string
  text: string
  state: "queued" | "running"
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

function QueuedMessagesBar(props: {
  items: () => QueuedItem[]
  onSteer: (id: string) => void
  onDelete: (id: string) => void
}) {
  const list = () => props.items()
  return (
    <If when={list().length > 0}>
      <View
        style={{
          width: "100%",
          gap: 6,
          marginBottom: 8,
        }}
      >
        <Each of={list()} key={(item) => item.id}>
          {(item, index) => {
            const isSteer = () => item().mode === "steer"
            return (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: 14,
                  backgroundColor: "rgba(247, 248, 250, 0.95)",
                  borderWidth: 1,
                  borderColor: isSteer() ? "rgba(245, 158, 11, 0.35)" : "rgba(0, 0, 0, 0.08)",
                  boxShadow: "0 1px 3px rgba(0, 0, 0, 0.04)",
                  gap: 8,
                }}
              >
                {/* 左侧：排队状态标识与消息文本 */}
                <View
                  style={{
                    flex: 1,
                    minWidth: 0,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      borderRadius: 6,
                      backgroundColor: isSteer()
                        ? "rgba(245, 158, 11, 0.16)"
                        : "rgba(0, 0, 0, 0.06)",
                    }}
                  >
                    <Icons
                      name={isSteer() ? "zap" : "layers"}
                      size={11}
                      color={isSteer() ? "#B45309" : "rgba(0,0,0,0.6)"}
                    />
                    <Text
                      style={{
                        fontSize: 10.5,
                        fontWeight: "600",
                        color: isSteer() ? "#B45309" : "rgba(0,0,0,0.6)",
                      }}
                    >
                      {isSteer()
                        ? "引导"
                        : `排队 #${index() + 1}`}
                    </Text>
                  </View>
                  <Text
                    style={{ numberOfLines: 1, flex: 1,
                      minWidth: 0,
                      fontSize: 13,
                      lineHeight: 18,
                      color: "rgba(0, 0, 0, 0.8)",
                    }}
                  >
                    {item().text}
                  </Text>
                </View>

                {/* 右侧：steer 按钮 和 删除 按钮 */}
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    flexShrink: 0,
                  }}
                >
                  {/* steer 按钮 */}
                  <Button
                    accessibilityLabel="引导"
                    onPress={() => props.onSteer(item().id)}
                    style={{
                      height: 26,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      paddingHorizontal: 8,
                      borderRadius: 13,
                      backgroundColor: isSteer()
                        ? "rgba(245, 158, 11, 0.2)"
                        : "rgba(0, 0, 0, 0.05)",
                      borderWidth: 1,
                      borderColor: isSteer()
                        ? "rgba(245, 158, 11, 0.4)"
                        : "rgba(0, 0, 0, 0.08)",
                    }}
                    hoverStyle={{
                      backgroundColor: isSteer()
                        ? "rgba(245, 158, 11, 0.28)"
                        : "rgba(245, 158, 11, 0.12)",
                    }}
                    activeStyle={{
                      backgroundColor: isSteer()
                        ? "rgba(245, 158, 11, 0.35)"
                        : "rgba(245, 158, 11, 0.2)",
                    }}
                  >
                    <Icons
                      name="zap"
                      size={11}
                      color={isSteer() ? "#D97706" : "rgba(0,0,0,0.6)"}
                    />
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "600",
                        color: isSteer() ? "#B45309" : "rgba(0,0,0,0.7)",
                      }}
                    >
                      steer
                    </Text>
                  </Button>

                  {/* 删除 按钮 */}
                  <Button
                    accessibilityLabel="删除排队消息"
                    onPress={() => props.onDelete(item().id)}
                    style={{
                      height: 26,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 3,
                      paddingHorizontal: 8,
                      borderRadius: 13,
                      backgroundColor: "rgba(0, 0, 0, 0.04)",
                      borderWidth: 1,
                      borderColor: "rgba(0, 0, 0, 0.08)",
                    }}
                    hoverStyle={{
                      backgroundColor: "rgba(239, 68, 68, 0.12)",
                      borderColor: "rgba(239, 68, 68, 0.3)",
                    }}
                    activeStyle={{
                      backgroundColor: "rgba(239, 68, 68, 0.2)",
                    }}
                  >
                    <Icons name="trash" size={11} color="rgba(0,0,0,0.55)" />
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "500",
                        color: "rgba(0,0,0,0.65)",
                      }}
                    >
                      删除
                    </Text>
                  </Button>
                </View>
              </View>
            )
          }}
        </Each>
      </View>
    </If>
  )
}

function Composer(props: {
  bot: () => Bot
  enterToSend: () => boolean
  onSend: (text: string, mode?: "queue" | "steer") => void
  /** 「编辑消息」的回填草稿：nonce 变化时把正文放进输入框一次。 */
  draft?: () => { text: string; nonce: number } | null
  /** 任务在跑且输入框为空时，发送键变成停止（不再单独占一行）。 */
  runningTask?: () => RunningTask | null
  onStopTask?: (taskId: string) => void
}) {
  const text = signal("")
  const rec = signal(false)
  const secs = signal(0)
  const menu = signal(false)
  /** KitPopover 的锚点（Add 钮的包壳）。 */
  const anchor = signal<ViewRef | null>(null)
  /** 一次性提示（几秒后自动消失）；语音转写未接入时用它说清楚。 */
  const notice = signal("")
  /** 发送键四态共用一颗按钮：录音 / 发送 / 停止任务 / 语音；不换节点。 */
  const mode = computed(() => (rec() ? "stop" : text().trim() ? "send" : props.runningTask?.() ? "cancel" : "mic"))
  const SEND_LABEL = { stop: "停止录音", send: "发送", mic: "语音输入", cancel: "停止任务" } as const
  const SEND_ICON = { stop: "square", send: "arrow-up", mic: "mic", cancel: "square" } as const

  effect(() => {
    if (!rec()) return
    secs.set(0)
    const t = setInterval(() => secs.update((s) => s + 1), 1000)
    return () => clearInterval(t)
  })

  effect(() => {
    if (!notice()) return
    const t = setTimeout(() => notice.set(""), 5000)
    return () => clearTimeout(t)
  })

  // 编辑消息：草稿变了就回填输入框（同一文本重复编辑也能再次触发，靠 nonce）。
  effect(() => {
    const d = props.draft?.()
    if (!d) return
    text.set(d.text)
  })

  // 桥掉线时仍允许发送（消息进本地排队镜像，恢复后可重发意图由任务系统承载），
  // 但要在 composer 里明说「任务建不出去」，不能静默。
  const unconnected = () => bridgeStatus() !== "online"
  const send = () => {
    if (!text().trim()) return
    // 默认就是 queue，自动处理
    props.onSend(text().trim(), "queue")
    text.set("")
  }
  const startRec = () => {
    voiceResult.set(null)
    // 采集在宿主壳（麦克风），传输与转写在 CLI；这里是纯意图。
    bridgeCommand("voiceStart")
    rec.set(true)
  }
  const stopRec = () => {
    rec.set(false)
    bridgeCommand("voiceStop") // 结果走 voiceResult 事件（见下）。
  }

  // 转写结果回填输入框；失败如实提示，不编造文本。
  effect(() => {
    const r = voiceResult()
    if (!r) return
    if (r.phase === "start") {
      if (!r.ok) {
        rec.set(false)
        notice.set(r.error || "无法开始录音")
      }
      return
    }
    if (!r.ok) {
      notice.set(r.error || "转写失败")
      return
    }
    const t = (r.text ?? "").trim()
    if (t) text.update((cur) => (cur ? `${cur} ${t}` : t))
    else notice.set("没有识别到内容，可以直接打字。")
    voiceResult.set(null)
  })
  // 「添加附件」已随假数据清理移除（2026-10-27）：NSH Picker 目前只有
  // 图片档且会话附件没有上传后端（conversation.* 未实现，见 COMPAT）。
  const pick = (k: "app" | "schedule") => {
    menu.set(false)
    if (k === "app") text.set("帮我把 Notion 连上，这样你就能 ")
    if (k === "schedule") text.set("每周一早上 9 点，")
  }

  // 快捷键支持：mod+enter 快捷发送
  keymap.bind(
    "mod+enter",
    () => {
      send()
    },
    { when: "always" },
  )

  return (
    <View
      style={{
        borderRadius: 28,
        borderWidth: 1,
        borderColor: "rgba(0,0,0,0.08)",
        backgroundColor: "#fff",
        padding: 8,
        boxShadow:
          "0 1px 2px rgba(0,0,0,.04), 0 12px 32px -14px rgba(0,0,0,.18)",
      }}
    >
      {/* 一次性提示（语音转写未接入等真实状态） */}
      <If when={unconnected()}>
        <View
          style={{
            marginBottom: 8,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            borderRadius: 12,
            backgroundColor: "#FDF2E3",
            paddingHorizontal: 10,
            paddingVertical: 6,
          }}
        >
          <Icons name="triangle-alert" size={13} color="#B45309" />
          <Text style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 16, color: "#92400E" }}>
            未连接本机 pally：消息会先排队，连接恢复前任务不会执行。
          </Text>
        </View>
      </If>
      <If when={!!notice()}>
        <View
          style={{
            marginBottom: 8,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            borderRadius: 12,
            backgroundColor: "#FEF3C7",
            paddingHorizontal: 10,
            paddingVertical: 6,
          }}
        >
          <Icons name="info" size={13} color="#B45309" />
          <Text style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 16, color: "#8A4B08" }}>
            {notice()}
          </Text>
        </View>
      </If>
      <View
        style={{
          flexDirection: "row",
          alignItems: text().includes("\n") ? "flex-end" : "center",
          gap: 8,
        }}
      >
        <View style={{ position: "relative" }}>
          {/* 人工指示（2026-10-22）：Add 不显示文字，是纯图标圆按钮
              （平台原生按钮没有「图标+文字胶囊」的等价物——
              去掉文字两条路径才同形）。 */}
          <View ref={(node) => anchor.set(node)}>
            <StyledButton
              label="添加"
              icon="plus"
              iconOnly
              variant={3}
              size="lg"
              onPress={() => menu.update((m) => !m)}
            />
          </View>
          <KitPopover
            open={menu}
            anchor={anchor}
            width={224}
            placement="top"
            align="start"
            onClose={() => menu.set(false)}
          >
            <MenuBody
              items={[
                { label: "连接应用", icon: "plug" },
                { label: "定时运行", icon: "calendar" },
              ]}
              picked={() => ""}
              onPick={(label) => pick(label === "连接应用" ? "app" : "schedule")}
            />
          </KitPopover>
        </View>

        {rec() ? (
          <View
            style={{
              height: 40,
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              paddingHorizontal: 4,
            }}
          >
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                backgroundColor: "#FF3B30",
                animationName: "pulse",
                animationDuration: "1s",
                animationIterationCount: "infinite",
              }}
            />
            <Text
              style={{
                fontSize: 14,
                color: "rgba(0,0,0,0.5)",
                fontVariant: ["tabular-nums"],
              }}
            >
              0:{String(secs()).padStart(2, "0")}
            </Text>
            <View
              style={{
                height: 24,
                flex: 1,
                flexDirection: "row",
                alignItems: "center",
                gap: 3,
                overflow: "hidden",
              }}
            >
              {Array.from({ length: 40 }).map((_, i) => {
                const v = loopValue(i, { from: 0.3, to: 1, duration: 900, delay: (i * 97) % 900 })
                return (
                  <View
                    style={{
                      width: 3,
                      height: "100%",
                      flexShrink: 0,
                      borderRadius: 999,
                      backgroundColor: "rgba(0,0,0,0.7)",
                      transform: [{ scaleY: v }],
                    }}
                  />
                )
              })}
            </View>
          </View>
        ) : (
          /* 文字的垂直居中由包壳 justifyContent: "center" 保证，不靠输入框内部空间。
             包壳不再挂 onPress 拦截，让所有点击与光标交互原生直达 Input。 */
          <View
            style={{ flex: 1, minWidth: 0, minHeight: 40, justifyContent: "center" }}
          >
            <Input
              multiline
              submitBehavior={props.enterToSend() ? "submit" : "newline"}
              value={text()}
              onChange={({ value }: { value: string }) => text.set(value)}
              placeholder={`给 ${props.bot().name} 发消息`}
              onSubmit={(e: { text: string }) => {
                void e
                send()
              }}
              style={{
                width: "100%",
                fontSize: 15.5,
                lineHeight: 22,
                textAlignVertical: "center",
                placeholderColor: "rgba(0,0,0,0.35)",
              }}
            />
          </View>
        )}

        {/* 发送键：一颗按钮承载录音 / 发送 / 停止三态（C-33）。 */}
        <StyledButton
          label={() => SEND_LABEL[mode()]}
          icon={() => SEND_ICON[mode()]}
          iconOnly
          size="lg"
          onPress={() => {
            const m = mode()
            if (m === "stop") stopRec()
            else if (m === "send") send()
            else if (m === "cancel") {
              const t = props.runningTask?.()
              if (t) props.onStopTask?.(t.taskId)
            } else startRec()
          }}
        />
      </View>
    </View>
  )
}

export default function Chat(props: {
  /** 数据一律走访问器：值传进来就冻在挂载那一刻（COMPAT C-28）。 */
  bot: () => Bot
  bots: () => Bot[]
  typing: () => boolean
  desktop: boolean
  enterToSend: () => boolean
  /** 显隐也走访问器；根节点包 `<If>`（不渲染时子树卸载，与原 `return null` 等价——
   *  组件自身的信号活着，子树里的局部状态（草稿 / 搜索词）会重置）。 */
  visible: () => boolean
  actions: Actions
  onBack: () => void
  onHome: () => void
  onSend: (text: string, mode?: "queue" | "steer") => void
  /** 打开右侧工作面板（App 持有开关）。 */
  onSidePanel: () => void
  /** 指派当前助理的模型（灵动岛展开态；写本地助理记录，CLI 判定实际生效）。 */
  onSetBotModel?: (botId: string, model: string | null) => void
  /** 右侧面板开着时这枚入口钮自行隐藏（人工指示）。 */
  sideOpen: () => boolean
  /** 排队消息列表（在输入框上方排队）。 */
  queue?: () => QueuedItem[]
  onSteerQueue?: (id: string) => void
  onDeleteQueue?: (id: string) => void
  /** 当前正在执行的 CLI 任务：发送键在输入框为空时变成「停止」。 */
  runningTask?: () => RunningTask | null
  /** 停止该任务（转发 `cancelTask` 意图）。 */
  onStopTask?: (taskId: string) => void
  /** 「编辑消息」的草稿（App 持有，回填到 Composer）。 */
  draft?: () => { text: string; nonce: number } | null
}) {
  const scroller = signal<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null)
  /** 底栏浮层（40pt 渐变 + 白区）实测高度：消息流底部按它留白，滚到底时最后一条正好停在渐变上沿。 */
  const composerH = signal(144) // 首帧兜底，onLayout 量到后替换
  const replyHandoff = signal<Extract<Message, { kind: "bot" }> | null>(null)
  const replySeenForWork = signal(false)

  // NSH：props 不能解构（解构即快照），动态值一律经 `props.` 读（COMPAT C-28）。
  const bot = () => props.bot()

  // 消息流尾部窗口化（默认 ~80 条，切会话重置；防长时间对话 DOM/渲染爆炸）。
  const CHAT_WINDOW_SIZE = 80
  const windowLimit = signal(CHAT_WINDOW_SIZE)
  let lastBotId = ""
  effect(() => {
    const currentId = bot().id
    if (currentId !== lastBotId) {
      lastBotId = currentId
      windowLimit.set(CHAT_WINDOW_SIZE)
    }
  })
  const visibleMessages = () => {
    const all = bot().messages
    const limit = windowLimit()
    const visible = all.length > limit ? all.slice(all.length - limit) : all
    const handoffId = replyHandoff()?.id
    return handoffId ? visible.filter((message) => message.id !== handoffId) : visible
  }
  const hasMore = () => bot().messages.length > windowLimit()
  const remainingCount = () => Math.max(0, bot().messages.length - windowLimit())

  // 新消息、打字状态或底栏高度变化时滚到底（用 `ref.scrollToEnd()`）。
  effect(() => {
    void bot().id
    void bot().messages.length
    void props.typing()
    void replyHandoff()?.id
    void composerH()
    const s = scroller()
    if (!s) return
    const t = setTimeout(() => s.scrollToEnd({ animated: true }), 30)
    return () => clearTimeout(t)
  })

  // 顶部助理区 = 灵动岛：紧凑态显示助理与状态，点开展成模型选择 + 上下文。
  //（任务行在右侧工作台；执行记录在任务详情页里看。）
  const islandOpen = signal(false)
  /** 上下文只认当前助理的回包（切助理后丢弃旧包）。 */
  const islandContext = () => {
    const d = usageDaily()
    return d && d.botId === bot().id ? d.context : null
  }
  // 展开岛时按需拉一次用量：ContextMeter 只用其中的 context 段。
  effect(() => {
    if (!islandOpen()) return
    const id = bot().id
    if (id) requestUsageDaily(id, 15 * 7)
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
  let observedBotId = bot().id
  let activeWorkKey = ""
  let replyIdAtWorkStart: string | null = null
  let handoffTimer: ReturnType<typeof setTimeout> | null = null
  const clearReplyHandoff = () => {
    if (handoffTimer) clearTimeout(handoffTimer)
    handoffTimer = null
    replyHandoff.set(null)
  }
  effect(() => {
    const currentBot = bot()
    const activityLabel = activityWorkLabel()
    const activity = botActivity()
    const workKey = props.runningTask?.()?.taskId ?? activity?.title ?? currentBot.id
    const latest = latestBotReply()
    const taskState = botState()
    if (currentBot.id !== observedBotId) {
      observedBotId = currentBot.id
      activeWorkKey = ""
      replyIdAtWorkStart = null
      replySeenForWork.set(false)
      clearReplyHandoff()
    }
    if (activityLabel && workKey !== activeWorkKey) {
      activeWorkKey = workKey
      replyIdAtWorkStart = latest?.id ?? null
      replySeenForWork.set(false)
      clearReplyHandoff()
    }
    const reply = replyAfterWork(replyIdAtWorkStart, latest, !!activityLabel, taskState)
    if (!reply || !activeWorkKey || replySeenForWork()) return
    replySeenForWork.set(true)
    if (reduceMotion()) return
    clearReplyHandoff()
    replyHandoff.set(reply)
    handoffTimer = setTimeout(() => {
      handoffTimer = null
      if (replyHandoff()?.id === reply.id) replyHandoff.set(null)
    }, 520)
  })
  /** 紧凑态显示的一行：有任务时只说「任务」（具体步骤在消息流尾部），空闲显示名字。 */
  const islandLabel = () =>
    bridgeStatus() === "online" && botActivity() ? "任务" : bot().name

  // 离线优先于 typing：桥掉线后 typing 是冻结的旧值，不可信。
  // 活动任务也算「工作中」：等审批时 typing 已收，但助理并没有停工。
  const st = () =>
    STATUS[
      bridgeStatus() !== "online" ? "offline" : props.typing() || botActivity() ? "working" : "idle"
    ]

  /* 岛的尺寸弹簧：NSH 的原生 spring 绑不了 width / height / borderRadius，
     这里按画廊 DynamicIsland 的口径在 JS 里逐帧积分（同一组系数驱动三个数）。 */
  const still = reduceMotion()
  const ISLAND_COMPACT_H = 36
  const ISLAND_COMPACT_R = 18
  const ISLAND_OPEN_R = 26
  const textW = (s: string) =>
    Array.from(s).reduce((n, ch) => n + (/[\x00-\x7F]/.test(ch) ? 8.5 : 15), 0)
  const compactW = () => Math.min(264, Math.max(164, 92 + textW(islandLabel())))
  const openW = () => Math.min(316, windowSize().width - 24)
  const openH = () => Math.min(400, windowSize().height * 0.72)
  const islandFrame = signal(performance.now())
  const islandShape = {
    w: compactW(),
    h: ISLAND_COMPACT_H,
    r: ISLAND_COMPACT_R,
    vw: 0,
    vh: 0,
    vr: 0,
  }
  let islandRaf = 0
  const islandTarget = () =>
    islandOpen()
      ? { w: openW(), h: openH(), r: ISLAND_OPEN_R }
      : { w: compactW(), h: ISLAND_COMPACT_H, r: ISLAND_COMPACT_R }
  const wakeIsland = () => {
    if (islandRaf) return
    const K = 380 / 0.9
    const C = 34 / 0.9
    let prev = 0
    const tick = (t: number) => {
      const dt = prev ? Math.min(2.5, Math.max(0, (t - prev) / 16.67)) : 1
      prev = t
      const h = dt / 60
      const target = islandTarget()
      let busy = false
      const step = (cur: number, v: number, to: number): [number, number, boolean] => {
        if (still) return [to, 0, false]
        const nv = v + ((to - cur) * K - v * C) * h
        const nc = cur + nv * h
        if (Math.abs(to - nc) < 0.02 && Math.abs(nv) < 0.02) return [to, 0, false]
        return [nc, nv, true]
      }
      const [w, vw, bw] = step(islandShape.w, islandShape.vw, target.w)
      const [hh, vh, bh] = step(islandShape.h, islandShape.vh, target.h)
      const [r, vr, br] = step(islandShape.r, islandShape.vr, target.r)
      islandShape.w = w
      islandShape.vw = vw
      islandShape.h = hh
      islandShape.vh = vh
      islandShape.r = r
      islandShape.vr = vr
      if (bw || bh || br) busy = true
      islandFrame.set(performance.now())
      islandRaf = busy ? requestAnimationFrame(tick) : 0
    }
    islandRaf = requestAnimationFrame(tick)
  }
  effect(() => () => {
    cancelAnimationFrame(islandRaf)
    islandRaf = 0
  })
  effect(() => {
    islandOpen()
    wakeIsland()
  })
  // 名字 ↔ 活动文案切换（任务开始 / 结束、标题更新）时重新对准紧凑态宽度。
  effect(() => {
    void islandLabel()
    wakeIsland()
  })
  /** 内容交叉淡化：紧凑层退、展开层进（两棵树常挂，高度裁掉多余部分）。 */
  const compactFade = createAnimatedValue(1)
  const openFade = createAnimatedValue(0)
  effect(() => {
    const o = islandOpen()
    if (still) {
      compactFade.set(o ? 0 : 1)
      openFade.set(o ? 1 : 0)
      return
    }
    void compactFade.timing(o ? 0 : 1, { duration: 150, easing: "easeOut" })
    void openFade.timing(o ? 1 : 0, { duration: 220, easing: "easeOut" })
  })
  const islandSize = () => {
    void islandFrame()
    return islandShape
  }
  const closeIsland = () => islandOpen.set(false)
  // 换助理时收起，并把紧凑态宽度重新对准新名字。
  effect(() => {
    void bot().id
    islandOpen.set(false)
    wakeIsland()
  })
  /** 紧凑态：头像 + 名字（跑任务时是「任务」）+ 状态灯。 */
  const islandCompact = () => (
    <View
      style={{
        position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
        flexDirection: "row", alignItems: "center", justifyContent: "center",
        gap: 7, paddingHorizontal: 12, pointerEvents: "none",
      }}
    >
      <Avatar look={bot()} size={22} state={botState} />
      <Text
        style={{
          numberOfLines: 1, flexShrink: 1,
          fontSize: 14, fontWeight: "600", letterSpacing: -0.14, color: "#050505",
        }}
      >
        {islandLabel()}
      </Text>
      <View style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: st().color, flexShrink: 0 }} />
    </View>
  )

  /** 展开态：头部（头像 / 名字 / 状态 / 收起）+ 模型选择 + 操作确认 + 上下文。 */
  const islandExpanded = () => (
    <View
      style={{
        position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
        flexDirection: "column", padding: 14, gap: 10,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Avatar look={bot()} size={32} state={botState} />
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text style={{ numberOfLines: 1, fontSize: 15, fontWeight: "600", letterSpacing: -0.15, color: "#050505" }}>
            {bot().name}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: st().color }} />
            <Text style={{ fontSize: 11.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>{st().label}</Text>
          </View>
        </View>
        <StyledButton label="收起" icon="chevron-up" iconOnly variant={2} size="sm" onPress={closeIsland} />
      </View>

      <View style={{ flex: 1, minHeight: 0, gap: 10 }}>
        <ModelPicker
          bot={() => bot()}
          active={() => islandOpen()}
          onSetModel={(model) => props.onSetBotModel?.(bot().id, model)}
        />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>
            操作确认
          </Text>
          <View style={{ flex: 1, minWidth: 0 }}>
            <ApprovalModePicker active={() => islandOpen()} />
          </View>
        </View>
        <View style={{ gap: 6 }}>
          <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>
            上下文
          </Text>
          <ContextMeter context={islandContext} />
        </View>
      </View>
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
        flex: 1,
        flexDirection: "column",
        overflow: "hidden",
        backgroundColor: "#fff",
      }}
    >
      {/* 岛展开时的透明收起层：点在岛外任意处即收回。 */}
      <If when={islandOpen()}>
        <View
          role="button"
          accessibilityLabel="收起助理动态"
          onPress={closeIsland}
          style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 9 }}
        />
      </If>
      <View
        style={{
          zIndex: 10,
          flexShrink: 0,
          backgroundColor: "rgba(255,255,255,0.85)",
        }}
      >
        {/* 顶部导航行：左返回 ｜ 居中助理灵动岛 ｜ 右查看电脑 */}
        <View
          style={{
            height: 56,
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 8,
            position: "relative",
          }}
        >
          {/* 左：返回（Outline 效果，variant 3） */}
          <View style={{ zIndex: 10, position: "relative" }}>
            <StyledButton
              label="返回"
              icon="chevron-left"
              iconOnly
              variant={3}
              size="lg"
              onPress={props.onBack}
            />
          </View>

          {/* 中：助理灵动岛——紧凑态是头像 + 名字 + 状态灯，点开向下展开模型与上下文；
              展开时由全屏透明层负责收起。 */}
          <View
            style={{
              position: "absolute",
              top: 10,
              left: 0,
              right: 0,
              alignItems: "center",
              pointerEvents: "box-none",
            }}
          >
            <View
              role={islandOpen() ? undefined : "button"}
              accessibilityLabel={
                islandOpen()
                  ? `${bot().name} 的动态`
                  : bridgeStatus() === "online" && botActivity()
                    ? `${bot().name}，任务执行中，点击查看模型与上下文`
                    : `${bot().name}，当前状态：${st().label}，点击查看模型与上下文`
              }
              onPress={islandOpen() ? undefined : () => islandOpen.set(true)}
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
              hoverStyle={islandOpen() ? {} : { backgroundColor: "#FCFCFC" }}
              activeStyle={islandOpen() ? {} : { transform: [{ scale: 0.98 }] }}
              focusStyle={islandOpen() ? {} : { boxShadow: FOCUS_RING }}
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
                  pointerEvents: islandOpen() ? "auto" : "none",
                }}
              >
                {islandExpanded()}
              </View>
            </View>
          </View>

          {/* 右：打开右侧工作面板（推到最右）。面板开着时这枚入口钮消失
              （人工指示 2026-11-10），收起走面板自己的「关闭」钮。 */}
          <View style={{ flex: 1 }} />
          <If when={!props.sideOpen()}>
            <View style={{ zIndex: 10 }}>
              <StyledButton
                label="打开右侧面板"
                icon="panel-right"
                iconOnly
                variant={3}
                size="lg"
                onPress={props.onSidePanel}
              />
            </View>
          </If>
        </View>
      </View>

      <ScrollShadow
        scrollerRef={(r) => scroller.set(r as never)}
        style={{ flex: 1 }}
        contentStyle={{
          // 消息流封顶 1200 居中（与底部输入框解耦）：宽屏自动留白、窄屏铺满只留
          // 8pt。不用固定 padding 撑间距——那在不同屏宽下表现不一致（人工指示）。
          maxWidth: 1200,
          width: "100%",
          alignSelf: "center",
          paddingHorizontal: 8,
          paddingBottom: composerH(),
          paddingTop: 24,
          // 行距取小值：每条气泡下面那行时间 / 操作是**预留**的高度（有鼠标的宿主悬停
          // 才淡入，触屏常显），气泡之间的呼吸由它给，行距再给 16 就空了（2026-11-12
          // 人工指示：助手气泡之间太大）。卡片行不吃这套，自带的 paddingBottom 补间距
          // （Messages.tsx 的 BotCardRow）。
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
            <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.55)", fontWeight: "500" }}>
              {`加载更早的消息（还有 ${remainingCount()} 条）`}
            </Text>
          </View>
        </If>
        <Each of={visibleMessages()} key={(m) => m.id}>
          {(m) => <MessageView m={m} bot={bot()} a={props.actions} />}
        </Each>
        {/* 最新一条消息下面的实时状态：思考中 / 正在执行的具体操作。 */}
        <WorkingStatus label={workLabel} reply={() => replyHandoff()} bot={bot()} actions={props.actions} />
      </ScrollShadow>

      {/* 底栏浮层：消息流 contentStyle 的 paddingBottom 与它的实测高度严格相等，
          滚到底时最后一条消息的下沿正好落在渐变上沿（透明端），不多留空白。 */}
      <View
        style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}
        onLayout={({ bounds }) => composerH.set(Math.ceil(bounds.size.height))}
      >
        <View
          style={{ height: 40, backgroundImage: "linear-gradient(to bottom, transparent, #fff)", pointerEvents: "none" }}
        />
        <View style={{ backgroundColor: "#fff", paddingHorizontal: 12, paddingBottom: 12 }}>
          {/* 输入框列宽与消息流解耦：恢复原来的 780pt 上限（人工指示）。 */}
          <View style={{ maxWidth: 780, width: "100%", alignSelf: "center" }}>
            <QueuedMessagesBar
              items={props.queue ?? (() => [])}
              onSteer={props.onSteerQueue ?? (() => {})}
              onDelete={props.onDeleteQueue ?? (() => {})}
            />

            <Composer
              bot={bot}
              enterToSend={props.enterToSend}
              onSend={props.onSend}
              draft={props.draft}
              runningTask={props.runningTask}
              onStopTask={props.onStopTask}
            />
          </View>
        </View>
      </View>
    </View>
    </If>
  )
}
