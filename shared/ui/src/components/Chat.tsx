// Chat —— 单个 bot 的会话页：头部 / 消息流 / Composer（输入 + 附件 + 录音条）。
//
// 平台差异（编号见 COMPAT.md）：
// - 输入用 `<Input multiline>`（NSH 的原生输入，自动换行与键盘行为由系统给，C-4）。
// - 自动增高有原生行为，无 `scrollHeight` 可读（C-4）。
// - 滚到底用 `ref.scrollToEnd()`，不是 `scrollTo({top: scrollHeight})`。
// - 录音波形 40 根按相位错开的原生 keyframes（C-3：呼吸感，不是均匀脉动）。
// - Composer 的「添加」菜单是画廊 KitPopover + MenuBody（C-8 已解除：点外部 / ESC 收起）。

import { Button, Input } from "nsh/base"
import { Text, View, computed, effect, keymap, signal, type ViewRef } from "nsh"
import { TEMPLATES, type Bot } from "../data"
import { KitPopover, StyledButton, TShadow } from "../../../components/src/kit/kit"
import { CloseButton } from "../../../components/src/kit/kit-buttons"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { MenuBody } from "../../../components/src/kit/kit-navigation"
import { AlertDialog, Modal } from "../../../components/src/kit/kit-overlays"
import { bridgeStatus, liveTasks, type LiveTask } from "../bridge"
import {
  applyModelImport,
  modelImportState,
  modelImports,
  modelProfiles,
  requestModelImportScan,
  requestModelProfiles,
} from "../bridge"
import { importSource } from "./onboarding/badge-card"
import { parseCliTaskTitle } from "./Tasks"
import TaskDetailSheet from "./TaskDetailSheet"
import { STATUS } from "../theme"
import { FOCUS_RING, MOTION_FEEDBACK, loopValue } from "../../../components/src/kit/motion"
import Avatar from "./Avatar"
import { Icons } from "../../../components/src/Icons"
import MessageView, { Typing, type Actions } from "./Messages"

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

/** 任务状态 → 中文标签与色调（与任务页 / TaskDetailSheet 同口径）。 */
const TASK_STATE_META: Record<string, { label: string; fg: string; bg: string }> = {
  queued: { label: "排队中", fg: "#2F6BEA", bg: "#DEEBFA" },
  running: { label: "运行中", fg: "#2F6BEA", bg: "#DEEBFA" },
  waiting_approval: { label: "等你确认", fg: "#B45309", bg: "#FBEBDD" },
  succeeded: { label: "已完成", fg: "#1F8A47", bg: "#DFF0E4" },
  failed: { label: "运行失败", fg: "#B91C1C", bg: "#FDE8E8" },
  cancelled: { label: "已取消", fg: "rgba(0,0,0,0.5)", bg: "rgba(0,0,0,0.06)" },
  timed_out: { label: "已超时", fg: "#B91C1C", bg: "#FDE8E8" },
  rejected: { label: "被拒绝", fg: "#B91C1C", bg: "#FDE8E8" },
  interrupted: { label: "被中断", fg: "rgba(0,0,0,0.5)", bg: "rgba(0,0,0,0.06)" },
}

const ACTIVE_TASK_STATES = ["queued", "running", "waiting_approval"]

/** 助理弹层里的一条任务：状态点 + 标题 + 状态胶囊 + chevron，整行可点进详情。 */
function TaskRow(props: { t: LiveTask; onOpen: (t: LiveTask) => void }) {
  const meta = TASK_STATE_META[props.t.state] ?? {
    label: props.t.state,
    fg: "rgba(0,0,0,0.5)",
    bg: "rgba(0,0,0,0.06)",
  }
  const title = parseCliTaskTitle(props.t.title).text || "(未命名任务)"
  return (
    <View
      role="button"
      accessibilityLabel={`查看任务 ${title}`}
      onPress={() => props.onOpen(props.t)}
      hoverStyle={{ backgroundColor: "rgba(0,0,0,0.04)" }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: 10,
        backgroundColor: "#FFFFFF",
        borderWidth: 1,
        borderColor: "rgba(0,0,0,0.06)",
        cursor: "pointer",
      }}
    >
      <View style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: meta.fg, flexShrink: 0 }} />
      <Text style={{ flex: 1, minWidth: 0, numberOfLines: 1, fontSize: 12.5, fontWeight: "500" }}>
        {title}
      </Text>
      <View
        style={{
          flexShrink: 0,
          borderRadius: 999,
          backgroundColor: meta.bg,
          paddingHorizontal: 7,
          paddingVertical: 2,
        }}
      >
        <Text style={{ fontSize: 10.5, fontWeight: "600", color: meta.fg }}>{meta.label}</Text>
      </View>
      <Icons name="chevron-right" size={13} color="rgba(0,0,0,0.3)" />
    </View>
  )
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
  const stopRec = () => {
    rec.set(false)
    // 语音转写要宿主听写能力（nsh 无录音/ASR API，P0 也没有）。这里**不编造
    // 转写结果**，只说明真实状态——录音时长本身是真的。
    notice.set(`已录制 ${secs()} 秒，但语音转写尚未接入，可以直接打字。`)
  }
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
            } else rec.set(true)
          }}
        />
      </View>
    </View>
  )
}

/** 助理卡片「详情」里的模型区块：查看当前模型、指派给该助理的模型、
 *  从本机已有配置导入新模型（只对这个助理生效，不动全局默认）。 */
function ModelSection(props: {
  bot: () => Bot
  onSetModel: (model: string | null) => void
}) {
  const open = signal(false)
  // 挂载即拉取（本块只在详情 tab 打开时挂载）：已导入的模型 + 本机可导入配置。
  effect(() => {
    requestModelProfiles()
    requestModelImportScan()
  })
  // 本块发起的导入成功后，自动把新模型指派给当前助理。
  const pendingImport = signal<string | null>(null)
  effect(() => {
    const st = modelImportState()
    const wanted = pendingImport()
    if (!wanted || st.busy) return
    if (st.appliedId === wanted) {
      pendingImport.set(null)
      props.onSetModel(wanted)
    }
  })
  const current = () => props.bot().model ?? null
  const profiles = () => modelProfiles()?.profiles ?? []
  const defaultSel = () => modelProfiles()?.default ?? null
  const defaultLabel = () => {
    const d = defaultSel()
    return d ? d.id : ""
  }
  const labelOf = (p: { label: string | null; provider: string; model: string }) =>
    p.label && p.label.length > 0 ? p.label : p.model
  const importState = () => modelImportState()
  const candidates = () => modelImports().filter((c) => c.has_key)
  const pickImport = (id: string) => {
    if (importState().busy) return
    pendingImport.set(id)
    applyModelImport(id, false)
  }
  const rowStyle = (picked: boolean) => ({
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    borderRadius: 10,
    backgroundColor: picked ? "#EFF7FF" : "#FFFFFF",
    borderWidth: 1.5,
    borderColor: picked ? "#0890ff" : "rgba(0,0,0,0.06)",
    paddingHorizontal: 10,
    paddingVertical: 8,
    cursor: "pointer" as const,
  })
  const CheckMark = (p: { picked: boolean }) => (
    <View
      style={{
        width: 20,
        height: 20,
        borderRadius: 999,
        borderWidth: p.picked ? 0 : 1.5,
        borderColor: "rgba(0,0,0,0.2)",
        backgroundColor: p.picked ? "#0890ff" : "transparent",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <If when={p.picked}>
        <Icons name="check" size={12} color="#fff" strokeWidth={3} />
      </If>
    </View>
  )

  return (
    <View
      style={{
        padding: 10,
        borderRadius: 12,
        backgroundColor: "#F7F7F6",
        borderWidth: 1,
        borderColor: "rgba(0,0,0,0.05)",
        gap: 8,
      }}
    >
      {/* 收起态行：当前模型 + 展开开关 */}
      <View
        role="button"
        onPress={() => open.update((v) => !v)}
        accessibilityLabel={`当前模型，点击${open() ? "收起" : "展开"}模型列表`}
        style={{ flexDirection: "row", alignItems: "center", gap: 8, cursor: "pointer" }}
      >
        <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>模型</Text>
        <Text style={{ numberOfLines: 1, fontSize: 12.5, fontWeight: "600", color: "#050505", flex: 1 }}>
          {current()
            ? labelOf(
                profiles().find((p) => p.id === current()) ?? {
                  label: null,
                  provider: "",
                  model: current()!,
                },
              )
            : defaultLabel() || "跟随全局默认"}
        </Text>
        <Icons name={open() ? "chevron-up" : "chevron-down"} size={14} color="rgba(0,0,0,0.4)" />
      </View>

      <If when={open()}>
        <View style={{ gap: 6 }}>
          {/* 跟随全局默认 */}
          <View
            role="button"
            onPress={() => props.onSetModel(null)}
            accessibilityLabel="跟随全局默认模型"
            style={rowStyle(current() === null)}
          >
            <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
              <Text style={{ numberOfLines: 1, fontSize: 13, fontWeight: "600" }}>
                跟随全局默认
              </Text>
              <If when={defaultLabel() !== ""}>
                <Text style={{ numberOfLines: 1, fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>
                  {defaultLabel()}
                </Text>
              </If>
            </View>
            <CheckMark picked={current() === null} />
          </View>

          {/* 已导入的模型 */}
          <Each of={profiles()} key={(p) => p.id}>
            {(p) => (
              <View
                role="button"
                onPress={() => props.onSetModel(p().id)}
                accessibilityLabel={`模型 ${labelOf(p())}`}
                style={rowStyle(current() === p().id)}
              >
                <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                  <Text style={{ numberOfLines: 1, fontSize: 13, fontWeight: "600" }}>
                    {labelOf(p())}
                  </Text>
                </View>
                <CheckMark picked={current() === p().id} />
              </View>
            )}
          </Each>

          {/* 本机检测到的可导入配置：导入后即指派给这个助理（不动全局默认） */}
          <If when={candidates().length > 0}>
            <View style={{ gap: 6, paddingTop: 2 }}>
              <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>
                本机检测到的其他模型
              </Text>
              <Each of={candidates()} key={(c) => c.id}>
                {(c) => {
                  const src = importSource(c().source)
                  const busy = () => importState().busy && pendingImport() === c().id
                  return (
                    <View
                      role="button"
                      onPress={() => pickImport(c().id)}
                      accessibilityLabel={`导入 ${c().source} 的模型`}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                        borderRadius: 10,
                        backgroundColor: "#FFFFFF",
                        borderWidth: 1,
                        borderColor: "rgba(0,0,0,0.06)",
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        cursor: "pointer",
                        opacity: importState().busy && pendingImport() !== c().id ? 0.55 : 1,
                      }}
                    >
                      <View
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 7,
                          backgroundColor: src.color,
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <Text style={{ fontSize: 10, fontWeight: "700", color: "#fff", letterSpacing: -0.2 }}>
                          {src.mono}
                        </Text>
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                        <Text style={{ numberOfLines: 1, fontSize: 13, fontWeight: "600" }}>
                          {c().model || c().source || "默认模型"}
                        </Text>
                      </View>
                      <If when={busy()}>
                        <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>导入中…</Text>
                      </If>
                    </View>
                  )
                }}
              </Each>
            </View>
          </If>

          {/* 导入失败原因（行内展示，不打断） */}
          <If when={!!importState().error}>
            <Text style={{ fontSize: 11.5, color: "#D14343" }}>{importState().error ?? ""}</Text>
          </If>

          <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.45)" }}>
            切换对这里之后的对话生效，进行中的任务不受影响
          </Text>
        </View>
      </If>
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
  /** 给某个助理绑定/解绑模型（null = 跟随全局默认；持久化由 App 负责）。 */
  onSetBotModel?: (botId: string, model: string | null) => void
}) {
  const scroller = signal<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null)
  /** 底栏实测高度：排队消息 / 提示变高时，消息流要让出同样的空间。 */
  const composerH = signal(144)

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
    return all.length > limit ? all.slice(all.length - limit) : all
  }
  const hasMore = () => bot().messages.length > windowLimit()
  const remainingCount = () => Math.max(0, bot().messages.length - windowLimit())

  // 新消息、打字状态或底栏高度变化时滚到底（用 `ref.scrollToEnd()`）。
  effect(() => {
    void bot().id
    void bot().messages.length
    void props.typing()
    void composerH()
    const s = scroller()
    if (!s) return
    const t = setTimeout(() => s.scrollToEnd({ animated: true }), 30)
    return () => clearTimeout(t)
  })

  const st = () => STATUS[props.typing() ? "working" : "idle"]

  // 助理详情 Popover：点击顶栏中间助理按钮打开；「全屏」切到满幅 Modal（同一份内容）
  const botInfoOpen = signal(false)
  const botInfoFull = signal(false)
  const closeBotInfo = () => {
    botInfoOpen.set(false)
    botInfoFull.set(false)
  }
  const botAnchor = signal<ViewRef | null>(null)
  /** 点击任务行打开的任务详情（null = 关闭）。 */
  const detailTarget = signal<LiveTask | null>(null)
  /** 该助理名下的 CLI 任务（按标题 `bot:<id>:` 前缀归属），最近更新的在前。 */
  const botTasks = () => {
    const bid = bot().id
    return liveTasks()
      .filter((t) => parseCliTaskTitle(t.title).botId === bid)
      .sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0))
  }
  const activeTask = () => botTasks().find((t) => ACTIVE_TASK_STATES.includes(t.state)) ?? null
  const activeTasks = () => {
    const a = activeTask()
    return a ? [a] : []
  }
  const historyTasks = () => botTasks().filter((t) => t.id !== activeTask()?.id)
  /** 打开任务详情：先收起弹层——弹层 Overlay 常驻根 surface 顶层，不收起会盖住详情抽屉。
   *  收起后返回即回到对话历史。 */
  const openTaskDetail = (t: LiveTask) => {
    botInfoOpen.set(false)
    botInfoFull.set(false)
    detailTarget.set(t)
  }
  const botDesc = () => {
    const b = bot()
    if (b.desc) return b.desc
    const t = TEMPLATES.find((x) => x.name === b.name)
    if (t?.desc) return t.desc
    return "智能体本地助理 · 协助处理日常任务与自动化协同"
  }

  // 助理信息面板：popover 与满幅 Modal 共用；每处调用各建一棵树（JSX 子树不能跨位复用）
  const botInfoBody = (full: boolean) => (
    <>
      {/* 顶栏：头像 + 名字 + 状态与角色 + 右侧「全屏」与「关闭」按钮 */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
          <Avatar look={bot()} size={40} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ numberOfLines: 1, fontSize: 16, fontWeight: "600", color: "#050505" }}>
              {bot().name}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: st().color }} />
              <Text style={{ fontSize: 11.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>
                {st().label}
              </Text>
            </View>
          </View>
        </View>

        {/* 右上角操作按钮：全屏 / 退出全屏 + 关闭（都用 Kit CloseButton 的圆钮，成对一致） */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {full ? (
            <CloseButton
              label="退出全屏"
              icon="minimize-2"
              onPress={() => {
                botInfoFull.set(false)
                botInfoOpen.set(true)
              }}
            />
          ) : (
            <CloseButton
              label="全屏"
              icon="maximize-2"
              onPress={() => {
                botInfoOpen.set(false)
                botInfoFull.set(true)
              }}
            />
          )}
          <CloseButton label="关闭" onPress={closeBotInfo} />
        </View>
      </View>

      {/* 详情：任务 / 模型 / 职责；弹层里限高滚动，保证头部（含关闭钮）始终可见 */}
      <ScrollShadow
        style={full ? { flex: 1, minHeight: 0 } : { maxHeight: 380 }}
        edge="#fff"
        contentStyle={{ gap: 10, paddingRight: 2 }}
      >
          {/* 模型：查看与指派（每个助理可各用各的模型） */}
          <ModelSection
            bot={() => bot()}
            onSetModel={(model) => props.onSetBotModel?.(bot().id, model)}
          />

          {/* 职能职责 */}
          <View
            style={{
              padding: 10,
              borderRadius: 12,
              backgroundColor: "#F7F7F6",
              borderWidth: 1,
              borderColor: "rgba(0,0,0,0.05)",
              gap: 3,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>
              职能职责
            </Text>
            <Text style={{ fontSize: 12.5, lineHeight: 17, color: "rgba(0,0,0,0.7)" }}>
              {botDesc()}
            </Text>
          </View>

          {/* 任务：当前 + 历史，点击进任务详情 */}
          <View
            style={{
              padding: 10,
              borderRadius: 12,
              backgroundColor: "#F7F7F6",
              borderWidth: 1,
              borderColor: "rgba(0,0,0,0.05)",
              gap: 8,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>任务</Text>
            <If
              when={botTasks().length === 0}
              else={
                <View style={{ gap: 8 }}>
                  <If when={activeTasks().length > 0}>
                    <View style={{ gap: 4 }}>
                      <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.4)" }}>当前任务</Text>
                      <Each of={activeTasks()} key={(t) => `active:${t.id}`}>
                        {(t) => <TaskRow t={t()} onOpen={openTaskDetail} />}
                      </Each>
                    </View>
                  </If>
                  <If when={historyTasks().length > 0}>
                    <View style={{ gap: 4 }}>
                      <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.4)" }}>历史任务</Text>
                      <Each of={historyTasks()} key={(t) => `hist:${t.id}`}>
                        {(t) => <TaskRow t={t()} onOpen={openTaskDetail} />}
                      </Each>
                    </View>
                  </If>
                </View>
              }
            >
              <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)" }}>还没有任务</Text>
            </If>
          </View>
        </ScrollShadow>
    </>
  )

  return (
    <If when={props.visible()}>
    <View style={{ minWidth: 0, flex: 1, flexDirection: "column", backgroundColor: "#fff" }}>
      <View
        style={{
          zIndex: 10,
          flexShrink: 0,
          backgroundColor: "rgba(255,255,255,0.85)",
        }}
      >
        {/* 顶部导航行：左返回 ｜ 居中 bot 信息卡 ｜ 右查看电脑 */}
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

          {/* 中：头像 + 名称 + 状态指示灯，绝对居中，圆角卡片。
              点击展开助理信息 Popover（宽度 360，宽敞容纳职责与运行信息）。 */}
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              bottom: 0,
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "box-none",
            }}
          >
            <View ref={(node) => botAnchor.set(node)}>
              <Button
                onPress={() => botInfoOpen.update((v) => !v)}
                accessibilityLabel={`${bot().name}，当前状态：${st().label}，点击查看助理信息`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  backgroundColor: "rgba(0,0,0,0.05)",
                  borderRadius: 20,
                  paddingVertical: 6,
                  paddingHorizontal: 12,
                  cursor: "pointer",
                  ...MOTION_FEEDBACK,
                }}
                hoverStyle={{ backgroundColor: "rgba(0,0,0,0.08)" }}
                activeStyle={{ backgroundColor: "rgba(0,0,0,0.11)" }}
                focusStyle={{ boxShadow: FOCUS_RING }}
              >
                <Avatar look={bot()} size={26} />
                <Text
                  style={{ numberOfLines: 1, fontSize: 15, fontWeight: "600", letterSpacing: -0.15, color: "#050505" }}
                >
                  {bot().name}
                </Text>
                {/* 仅保留状态指示灯，不显示文字 */}
                <View
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 999,
                    backgroundColor: st().color,
                  }}
                />
              </Button>
            </View>
          </View>

          {/* 右：打开/收起右侧工作面板（推到最右） */}
          <View style={{ flex: 1 }} />
          <View style={{ position: "relative", zIndex: 10 }}>
            <StyledButton
              label={props.sideOpen() ? "收起右侧面板" : "打开右侧面板"}
              icon="panel-right"
              iconOnly
              variant={props.sideOpen() ? 2 : 3}
              size="lg"
              onPress={props.onSidePanel}
            />
            {/* 工作指示灯：Kit 按钮没有 badge 槽位，叠在右上角。 */}
            <If when={props.typing()}>
              <View
                style={{
                  position: "absolute",
                  right: 2,
                  top: 2,
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  backgroundColor: "#0890ff",
                }}
              />
            </If>
          </View>
        </View>

        {/* 助理详情 Popover（宽度设为 420，容纳助理完整信息） */}
        <KitPopover
          open={botInfoOpen}
          anchor={botAnchor}
          width={420}
          placement="bottom"
          align="center"
          offset={8}
          onClose={() => botInfoOpen.set(false)}
          style={{
            borderRadius: 20,
            backgroundColor: "#fff",
            boxShadow: TShadow.overlay,
            padding: 16,
            gap: 12,
          }}
        >
          {botInfoBody(false)}
        </KitPopover>
        <Modal open={() => botInfoFull()} onClose={() => botInfoFull.set(false)} cover>
          <View style={{ flex: 1, minHeight: 0, gap: 12 }}>{botInfoBody(true)}</View>
        </Modal>
      </View>

      <ScrollShadow
        scrollerRef={(r) => scroller.set(r as never)}
        style={{ flex: 1 }}
        contentStyle={{
          // 消息流封顶 1200 居中（与底部输入框解耦）：宽屏自动留白、窄屏铺满只留
          // 16pt。不用固定 padding 撑间距——那在不同屏宽下表现不一致（人工指示）。
          maxWidth: 1200,
          width: "100%",
          alignSelf: "center",
          paddingHorizontal: 16,
          paddingBottom: composerH(),
          paddingTop: 24,
          gap: 16,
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
        <If when={props.typing()}>
          <Typing bot={bot()} />
        </If>
      </ScrollShadow>

      <View
        style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}
        onLayout={({ bounds }) => composerH.set(Math.max(144, bounds.size.height + 24))}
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

      {/* 任务详情抽屉：点击弹层里的任务行打开 */}
      <TaskDetailSheet target={() => detailTarget()} onClose={() => detailTarget.set(null)} />
    </View>
    </If>
  )
}

