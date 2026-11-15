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

import { Clipboard, Text, View, announce, computed, createAnimatedValue, createMotion, effect, reduceMotion, signal, windowSize, type AnimatedValue, type JSX, type ViewStyle } from "nsh"
import { Button, TextView } from "nsh/base"
import { Btn } from "./ui"
import type { Bot, Message } from "../data"
import { isDesktop, msgTime } from "../lib"
import { answerAsk, bridgeCommand, liveApprovals, liveAsks, liveTasks, openExternal, sendA2UIRendererEvent, type LiveAsk, type LiveApproval } from "../bridge"
import { Input } from "nsh/base"
import { A2UISurfacesForMessage } from "../a2ui/renderer"
import { T } from "../../../components/src/kit/kit"
import { markdownTableStyles } from "../../../components/src/kit/kit-display"
import {
  RecommendationCard,
  type RecommendationOption,
} from "../../../components/src/kit/kit-recommendation"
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
import { Icons } from "../../../components/src/Icons"
import { EASE_ARRIVAL, FOCUS_RING, MOTION_FEEDBACK, enterMotion, loopValue } from "../../../components/src/kit/motion"
import { MessageSticker, StickerAddButton, type StickerPick } from "./MessageSticker"
import ApprovalDialog from "./ApprovalDialog"
import { messageRowLayout } from "../message-layout"

export interface Actions {
  /** 编辑用户消息：把正文回填进输入框（会话页持有 Composer 状态）。 */
  edit: (msgId: string, text: string) => void
  /** 失败任务重试：按原 prompt 给该助理重发一次任务。 */
  retry?: (botId: string, text: string) => void
  /** 贴纸：给消息贴一张（emoji=null 即撕下）；by 缺省 me，助理贴的传 bot。 */
  stick: (msgId: string, emoji: string | null, by?: "me" | "bot") => void
}

// ---------- 消息行内的操作工具区与气泡下方时间 ----------

/** 消息工具区上的一颗小按钮（纯图标，透明底，悬停出浅底）。 */
function MetaAction(props: {
  label: string
  icon: "copy" | "check" | "pencil" | "rotate-ccw"
  color?: () => string
  /** 结果反馈（复制成功 / 失败）挂在同一颗按钮的图标上，不换按钮。 */
  iconStyle?: ViewStyle
  size?: () => number
  onPress: () => void
}) {
  const fg = () => props.color?.() ?? "rgba(0,0,0,0.45)"
  const size = () => props.size?.() ?? 22
  return (
    <Button
      accessibilityLabel={props.label}
      onPress={props.onPress}
      style={{
        width: size(),
        height: size(),
        alignItems: "center",
        justifyContent: "center",
        borderRadius: size() / 2,
        backgroundColor: "transparent",
        ...MOTION_FEEDBACK,
      }}
      hoverStyle={{ backgroundColor: "rgba(0,0,0,0.06)" }}
      activeStyle={{ backgroundColor: "rgba(0,0,0,0.1)" }}
      focusStyle={{ boxShadow: FOCUS_RING }}
    >
      <View style={props.iconStyle}>
        <Icons name={props.icon} size={size() < 20 ? 11 : 13} color={fg()} />
      </View>
    </Button>
  )
}

/** 复制：成功 / 失败都在同一颗按钮上可见；不伪造成功。 */
function CopyAction(props: { text: () => string; size?: () => number }) {
  const state = signal<"idle" | "done" | "failed">("idle")
  const feedback = createMotion()
  effect(() => {
    if (state() === "idle") return
    void feedback.play("pulse", { duration: 260, easing: EASE_ARRIVAL })
    const t = setTimeout(() => state.set("idle"), 1400)
    return () => clearTimeout(t)
  })
  const copy = () => {
    void Clipboard.writeText(props.text())
      .then(() => state.set("done"))
      .catch(() => state.set("failed"))
  }
  return (
    <MetaAction
      label={state() === "done" ? "已复制" : state() === "failed" ? "重试复制" : "复制"}
      icon={state() === "done" ? "check" : "copy"}
      color={() => (state() === "done" ? "#1F8A47" : state() === "failed" ? "#D14343" : "rgba(0,0,0,0.45)")}
      iconStyle={feedback.style}
      size={props.size}
      onPress={copy}
    />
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
}) {
  const time = () => msgTime(props.at())
  return (
    <If when={!!time()}>
      <View style={{ alignSelf: props.align === "end" ? "flex-end" : "flex-start", opacity: props.opacity }}>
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

/** 气泡旁的独立操作侧栏；窄屏缩小按钮并收进紧凑工具区，不覆盖正文。 */
function MsgMeta(props: {
  text: () => string
  opacity: AnimatedValue
  onEdit?: () => void
  /** 贴纸：打开选择器并贴一张；origin = 选中贴纸的页面坐标（飞行起点）。
   *  缺省 = 不显示「贴贴纸」钮（用户自己的消息不给贴）。 */
  onStick?: (emoji: string, origin?: StickerPick) => void
  /** 选择器贴哪一侧展开（用户消息在右、助手在左）。 */
  align: "start" | "end"
  compact?: () => boolean
  size?: () => number
}) {
  const compact = () => props.compact?.() ?? false
  const size = () => props.size?.() ?? (compact() ? 18 : 22)
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: props.align === "end" ? "flex-end" : "flex-start",
        alignSelf: props.align === "end" ? "flex-end" : "flex-start",
        maxWidth: "100%",
        minWidth: 0,
        gap: compact() ? 0 : 2,
        padding: compact() ? 1 : 0,
        borderRadius: 10,
        backgroundColor: compact() ? "rgba(0,0,0,0.045)" : "transparent",
        opacity: props.opacity,
      }}
    >
      <If when={!!props.onStick}>
        <StickerAddButton
          onStick={(emoji, origin) => props.onStick?.(emoji, origin)}
          align={props.align}
          size={size}
        />
      </If>
      <CopyAction text={props.text} size={size} />
      <If when={!!props.onEdit}>
        <MetaAction label="编辑" icon="pencil" size={size} onPress={() => props.onEdit?.()} />
      </If>
    </View>
  )
}

/** 卡片行的外壳：卡片自带边框与影，靠底部这 8pt 与下一行拉开距离——消息流的行距
 *  为文本气泡收紧到 6（Chat.tsx），卡片不吃那套，否则两张卡会贴在一起。 */
function BotCardRow(props: { children: JSX.Element }) {
  return (
    <View style={{ width: "100%", maxWidth: 620, minWidth: 0, paddingBottom: 8 }}>
      {props.children}
    </View>
  )
}

/** 依次弹跳的三点；模糊副层让相邻点在靠近时产生黏连感。 */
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
  const layer = (soft: boolean) => (
    <View
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: 42,
        height: 24,
        ...(soft ? { filter: "blur(2px) contrast(12)", opacity: 0.55 } : {}),
      }}
    >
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
  return (
    <View style={{ width: 42, height: 24, position: "relative" }}>
      {layer(true)}
      {layer(false)}
    </View>
  )
}

/** 实时状态；收到真实回复后先合成一滴，再展开成同一条消息气泡。 */
export function WorkingStatus(props: {
  label: () => string
  reply: () => Extract<Message, { kind: "bot" }> | null
  bot: Bot
  actions: Actions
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
    void dropScale.keyframes([0.45, 1.2, 0], { duration: 280, easing: EASE_ARRIVAL })
    void dropOpacity.keyframes([1, 0], { duration: 180, delay: 70, easing: EASE_ARRIVAL })
    void bubbleScale.keyframes([0.08, 1.04, 1], { duration: 420, delay: 120, easing: EASE_ARRIVAL })
    void bubbleOpacity.keyframes([0, 1], { duration: 190, delay: 180, easing: EASE_ARRIVAL })
  })
  return (
    <If when={!!props.label() || !!props.reply()}>
      <View style={{ width: "100%" }}>
        <If when={!!props.label() && !props.reply()}>
          <View
            accessible
            role="text"
            accessibilityLabel={props.label()}
            style={[
              {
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
            <Text style={{ fontSize: 13, lineHeight: 18, color: "rgba(0,0,0,0.45)" }}>
              {props.label()}
            </Text>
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
              <MessageView m={() => props.reply()!} bot={props.bot} a={props.actions} />
            </View>
          </View>
        </If>
      </View>
    </If>
  )
}

/** 审批卡 —— 任务停在审批闸门时由 App 推入。卡片用推荐卡的语言只展示 CLI
 *  给出的事实；「去审批」打开应用内 Kit 审批弹窗（`ApprovalDialog`，2026-11-11
 *  人工指示，不再弹宿主原生面板）。审批没有候选方案，所以卡上不出备选抽屉；
 *  风险等级写在标题里。 */
function ApprovalMessage(props: { m: () => Extract<Message, { kind: "approval" }> }) {
  const approval = computed(() =>
    liveApprovals().find((a) => a.id === props.m().approvalId),
  )
  const task = computed(() => liveTasks().find((t) => t.id === props.m().taskId))
  /** 「去审批」钉住的那一条（弹窗关闭即置空）。 */
  const target = signal<LiveApproval | null>(null)

  const optionOf = (a: LiveApproval): RecommendationOption => {
    const detail = `${a.action} · ${a.resource}`
    return {
      key: a.id,
      body: (
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 13, lineHeight: 21, color: T.foreground, opacity: 0.75 }}>
            {detail}
          </Text>
          <Text style={{ fontSize: 12, lineHeight: 17, color: T.foreground, opacity: 0.55 }}>
            {`过期 ${msgTime(a.expires_at) || "—"}`}
            {a.requires_second_factor ? " · 需二次认证" : ""}
          </Text>
        </View>
      ),
      short: detail,
      cta: "去审批",
    }
  }

  const settledOf = () => {
    const s = task()?.state
    if (s === "rejected") return { title: "已拒绝", note: "这次操作没有执行。" }
    if (s === "cancelled") return { title: "已取消", note: "任务已取消。" }
    if (s === "waiting_approval") return { title: "已批准", note: "等待下一次审批后继续。" }
    if (s === "succeeded") return { title: "已批准", note: "任务已完成，结果见任务详情。" }
    if (s === "failed") return { title: "已批准", note: "后续执行失败，详情见任务。" }
    if (s === "timed_out") return { title: "已批准", note: "后续执行超时。" }
    if (s === "interrupted") return { title: "已批准", note: "任务已中断，需要恢复。" }
    if (s === "running" || s === "queued") return { title: "已批准", note: "任务继续执行中。" }
    return { title: "已批准", note: "任务状态未知，详情见任务。" }
  }

  return (
    <View style={{ width: "100%" }}>
      <If
        when={!!approval()}
        else={<RecommendationCard title={settledOf().title} note={settledOf().note} testID="approval-card" />}
      >
        <RecommendationCard
          title={`需要你确认 · 风险 ${approval()!.risk}`}
          options={[optionOf(approval()!)]}
          onAccept={() => {
            const a = approval()
            if (a) target.set(a)
          }}
          markAccepted={false}
          testID="approval-card"
        />
      </If>
      {/* 二次确认：应用内 Kit AlertDialog（R3 在窗内采集二次认证）。 */}
      <If when={target()}>{(a) => <ApprovalDialog approval={a} onClose={() => target.set(null)} />}</If>
    </View>
  )
}

/** 提问卡 —— 插件 ask_user 弹到会话里的问题（App 读宿主快照推入）。
 *  selector / confirm 渲染选项行（多选可勾多项），input 渲染自由文本框；
 *  应答经 `askAnswer` 命令写回 CLI，插件邮箱 25ms 内取走。问题从快照消失
 *  （已答 / 超时 / 取消）后卡片翻到「已处理」态，与审批卡的 settled 同型。 */
function AskMessage(props: { m: () => Extract<Message, { kind: "ask" }> }) {
  const ask = computed(() => liveAsks().find((a) => a.request_id === props.m().requestId))
  /** 选项行选中集合（多选可多选；单选选一次即提交）。 */
  const picked = signal<string[]>([])
  const draft = signal("")
  const answered = signal(false)

  const submit = (values?: string[], text?: string) => {
    answerAsk(props.m().requestId, values, text)
    answered.set(true)
    picked.set([])
    draft.set("")
  }

  const uiOf = (): LiveAsk["ui"] => ask()?.ui ?? {}
  const questionText = () => String(uiOf().question ?? uiOf().header ?? "需要你确认")
  const options = () => uiOf().options ?? []
  const isInput = () => options().length === 0

  return (
    <View style={{ width: "100%" }}>
      <If
        when={!!ask() && !answered()}
        else={
          <RecommendationCard
            title={answered() ? "已回答" : "已处理"}
            note={answered() ? "回答已转给助理。" : "这个问题已超时或取消。"}
            testID="ask-card"
          />
        }
      >
        <View style={{ gap: 10 }}>
          <Text style={{ fontSize: 14, lineHeight: 20, color: T.foreground }}>
            {questionText()}
          </Text>
          <If when={!isInput()}>
            <View style={{ gap: 6 }}>
              <Each of={options()} key={(o: { title?: string } | undefined) => String(o?.title ?? "")}>
                {(o) => {
                  const title = String(o()?.title ?? "")
                  const selected = () => picked().includes(title)
                  return (
                    <Btn
                      variant={selected() ? "primary" : "secondary"}
                      onClick={() => {
                        if (uiOf().allowMultiple) {
                          picked.set(
                            selected()
                              ? picked().filter((v) => v !== title)
                              : [...picked(), title],
                          )
                        } else {
                          submit([title])
                        }
                      }}
                    >
                      {title}
                    </Btn>
                  )
                }}
              </Each>
              <If when={!!uiOf().allowMultiple}>
                <View style={{ alignItems: "flex-end" }}>
                  <Btn
                    variant="primary"
                    onClick={() => {
                      if (picked().length > 0) submit(picked())
                    }}
                  >
                    确定选择
                  </Btn>
                </View>
              </If>
            </View>
          </If>
          <If when={isInput()}>
            <View style={{ gap: 8 }}>
              <Input
                placeholder="输入你的回答…"
                onChange={({ value }) => draft.set(value)}
                onSubmit={() => {
                  if (draft().trim()) submit(undefined, draft().trim())
                }}
              />
              <View style={{ alignItems: "flex-end" }}>
                <Btn
                  variant="primary"
                  onClick={() => {
                    if (draft().trim()) submit(undefined, draft().trim())
                  }}
                >
                  发送回答
                </Btn>
              </View>
            </View>
          </If>
        </View>
      </If>
    </View>
  )
}

// 天气卡 —— 任务结果里的 ```weather 围栏（模型搜索后产出的结构化数据）。
// loading / error 如实显示（不拿示例数据顶替）；ready 才渲染套件 WeatherCard。
function WeatherMessage(props: { m: () => Extract<Message, { kind: "weather" }> }) {
  const m = props.m
  const bubble: ViewStyle = {
    alignSelf: "flex-start",
    maxWidth: "100%",
    flexShrink: 1,
    borderRadius: 20,
    borderTopLeftRadius: 6,
    backgroundColor: "#F4F4F1",
    paddingHorizontal: 16,
    paddingVertical: 10,
  }
  return (
    <View style={{ width: "100%", gap: 10 }}>
      <If when={m().state === "loading"}>
        <View style={bubble}>
          <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(0,0,0,0.6)" }}>
            {`正在获取${m().city}的天气…`}
          </Text>
        </View>
      </If>
      <If when={m().state === "error"}>
        <View style={bubble}>
          <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(0,0,0,0.75)" }}>
            {`天气获取失败：${m().error ?? "原因未知"}`}
          </Text>
        </View>
      </If>
      <If when={m().state === "ready" && (m().data?.days.length ?? 0) === 0}>
        <View style={bubble}>
          <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(0,0,0,0.6)" }}>
            天气数据不可用
          </Text>
        </View>
      </If>
      <If when={(m().data?.days.length ?? 0) > 0 ? m().data : undefined}>
        {(d) => <WeatherCard place={d().place} days={d().days} />}
      </If>
    </View>
  )
}

/** 富卡片 —— 任务结果里的 ```map / stock / event / calendar / boarding /
 *  receipt / heart / focus 围栏；数据已在 `card-directive` 严格校验。 */
function CardMessage(props: { m: () => Extract<Message, { kind: "card" }> }) {
  const c = props.m().card
  const shell = { alignSelf: "flex-start", maxWidth: "100%" } as const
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
          <StockCard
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
          <EventCard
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
          <CalendarDayCard days={c.data.days} defaultIndex={c.data.defaultIndex} />
        </View>
      )
    case "boarding":
      return (
        <View style={shell}>
          <BoardingPass data={c.data} />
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
          <HeartRateCard initialMode={c.data.mode} defaultBpm={c.data.bpm} />
        </View>
      )
    case "focus":
      return (
        <View style={shell}>
          <FocusTimeCard min={c.data.min} max={c.data.max} defaultValue={c.data.minutes} />
        </View>
      )
    case "mail":
      // 占满一列（宽到 620 时卡片自己切列表 + 阅读双栏），不用套卡片的紧凑外壳。
      return (
        <View style={{ width: "100%", maxWidth: 620 }}>
          <MailCard items={() => c.data.items} title={c.data.title} width="100%" />
        </View>
      )
    case "mermaid":
      return (
        <View style={shell}>
          <MermaidDiagram code={c.data.code} height={360} title="图表" />
        </View>
      )
  }
}

export default function MessageView(props: {
  /** 访问器：消息状态随时在变（由各卡片内部通过 m() 访问器响应）。 */
  m: () => Message
  bot: Bot
  a: Actions
}): JSX.Element {
  // 消息的 kind 在生成后固定不变。按 kind 直接分发，避免为每条消息挂载多余的 If 响应节点。
  const m = props.m
  const kind = m().kind
  switch (kind) {
    case "user":
      return <UserView m={() => m() as Extract<Message, { kind: "user" }>} a={props.a} />
    case "system":
      return <SystemView m={() => m() as Extract<Message, { kind: "system" }>} bot={props.bot} a={props.a} />
    case "bot":
      return <BotView m={() => m() as Extract<Message, { kind: "bot" }>} bot={props.bot} a={props.a} />
    case "approval":
      return (
        <BotCardRow>
          <ApprovalMessage m={() => m() as Extract<Message, { kind: "approval" }>} />
        </BotCardRow>
      )
    case "ask":
      return (
        <BotCardRow>
          <AskMessage m={() => m() as Extract<Message, { kind: "ask" }>} />
        </BotCardRow>
      )
    case "weather":
      return (
        <BotCardRow>
          <WeatherMessage m={() => m() as Extract<Message, { kind: "weather" }>} />
        </BotCardRow>
      )
    case "card":
      return (
        <BotCardRow>
          <CardMessage m={() => m() as Extract<Message, { kind: "card" }>} />
        </BotCardRow>
      )
  }
}

function UserView(props: {
  m: () => Extract<Message, { kind: "user" }>
  a: Actions
}) {
  const reveal = createMetaReveal()
  const layout = () => messageRowLayout("user", windowSize().width)
  // 编辑换文的脉冲：正文原地替换时整颗气泡轻沉一下再回弹（新内容随淡入出现）。
  let seenEditedAt = props.m().editedAt ?? 0
  const editSwapOpacity = createAnimatedValue(1)
  const editSwapScale = createAnimatedValue(1)
  effect(() => {
    const at = props.m().editedAt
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
        <View style={{ maxWidth: layout().bubbleMaxWidth, minWidth: layout().bubbleMinWidth, flexShrink: 1, alignItems: "flex-end" }}>
          {/* 相对包壳：贴纸骑在气泡右下角，是气泡的兄弟节点，不被气泡 overflow 裁切 */}
          <View style={{ position: "relative", maxWidth: "100%", minWidth: 0, flexShrink: 1 }}>
            {props.m().text && (
              <View
                style={{
                  maxWidth: "100%",
                  minWidth: 0,
                  flexShrink: 1,
                  overflow: "hidden",
                  borderRadius: 20,
                  borderTopRightRadius: 6,
                  backgroundColor: "#141414",
                  paddingHorizontal: 16,
                  paddingVertical: 10,
                  opacity: editSwapOpacity,
                  transform: [{ scale: editSwapScale }],
                }}
              >
                <If when={props.m().mode === "steer"}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      marginBottom: 4,
                    }}
                  >
                    <Icons name="zap" size={11} color="#F59E0B" />
                    <Text style={{ fontSize: 11, fontWeight: "700", color: "#F59E0B", letterSpacing: 0.5 }}>
                      引导
                    </Text>
                  </View>
                </If>
                <Text
                  style={{
                    fontSize: 15,
                    lineHeight: 22.5,
                    color: "#fff",
                    maxWidth: "100%",
                    minWidth: 0,
                    flexShrink: 1,
                  }}
                >
                  {props.m().text}
                </Text>
              </View>
            )}
            <MessageSticker
              sticker={() => props.m().sticker}
              onRemove={() => props.a.stick(props.m().id, null)}
            />
          </View>
        </View>
        <View style={{ flexShrink: 0, alignItems: layout().toolsAlign, paddingRight: 4 }}>
          <MsgMeta
            text={() => props.m().text}
            opacity={reveal.opacity}
            onEdit={() => props.a.edit(props.m().id, props.m().text)}
            align={layout().metaAlign}
            compact={() => layout().compact}
            size={() => layout().buttonSize}
          />
        </View>
      </View>
      {/* 助理贴上的贴纸仍可点 / 拖撕下；时间留在整行下方（不参与按钮的垂直居中配重）。 */}
      <MsgTime
        at={() => props.m().sentAt}
        opacity={reveal.opacity}
        align={layout().metaAlign}
      />
    </View>
  )
}

function SystemView(props: {
  m: () => Extract<Message, { kind: "system" }>
  bot: Bot
  a: Actions
}) {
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
        }}
      >
        <Text
          style={{
            fontSize: 12.5,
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
          label="重试"
          icon="rotate-ccw"
          color={() => "#2F6BEA"}
          onPress={() => {
            const r = props.m().retry
            if (r) props.a.retry?.(props.bot.id, r.text)
          }}
        />
      </If>
    </View>
  )
}

function BotView(props: {
  m: () => Extract<Message, { kind: "bot" }>
  bot: Bot
  a: Actions
}) {
  const reveal = createMetaReveal()
  const layout = () => messageRowLayout("bot", windowSize().width)
  // 选择器里刚点下的一颗（飞行起点）：贴贴纸钮与角上贴纸是兄弟节点，经它传递。
  const pickFlight = signal<StickerPick | null>(null)
  return (
    <View style={{ width: "100%", minWidth: 0, alignItems: "flex-start", gap: 6 }}>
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
        <View style={{ maxWidth: layout().bubbleMaxWidth, minWidth: layout().bubbleMinWidth, flexShrink: 1, alignItems: "flex-start" }}>
          {/* 相对包壳：贴纸骑在气泡右下角，是气泡的兄弟节点，不被气泡 overflow 裁切 */}
          <View style={{ position: "relative", width: "100%", maxWidth: "100%", minWidth: 0, flexShrink: 1 }}>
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
              borderRadius: 20,
              borderTopLeftRadius: 6,
              backgroundColor: "#F4F4F1",
              paddingHorizontal: 16,
              paddingVertical: 10,
            }}
          >
            <TextView
              markdown={props.m().text}
              selectable
              links="open"
              style={{ maxWidth: "100%", minWidth: 0, flexShrink: 1 }}
              styles={{
                ...markdownTableStyles(),
                root: {
                  fontSize: 15,
                  lineHeight: 22.5,
                  color: "rgba(0,0,0,0.9)",
                  maxWidth: "100%",
                  minWidth: 0,
                },
                // 宽块在各自的气泡内滚动：minWidth 0 压掉内容固有宽度，
                // 否则宽表格 / 长代码行会把气泡撑到栏宽之外（表格键见共享函数）。
                codeBlock: { maxWidth: "100%", minWidth: 0 },
                codeBlockScroll: { maxWidth: "100%", minWidth: 0 },
              }}
            />
          </View>
          <MessageSticker
            sticker={() => props.m().sticker}
            onRemove={() => props.a.stick(props.m().id, null)}
            pick={pickFlight}
          />
        </View>
      </View>
        <View style={{ flexShrink: 0, alignItems: layout().toolsAlign, paddingLeft: 4 }}>
          {/* 贴纸与复制放在独立侧栏；用户消息的操作方向与此处镜像。 */}
          <MsgMeta
            text={() => props.m().text}
            opacity={reveal.opacity}
            onStick={(emoji, origin) => {
              // 再点同一颗 = 撕下：不飞，直接交给 stick(null)。
              if (props.m().sticker?.e === emoji) {
                props.a.stick(props.m().id, null)
                return
              }
              pickFlight.set(origin ?? null)
              props.a.stick(props.m().id, emoji)
            }}
            align={layout().metaAlign}
            compact={() => layout().compact}
            size={() => layout().buttonSize}
          />
        </View>
      </View>
      <MsgTime
        at={() => props.m().sentAt}
        opacity={reveal.opacity}
        align={layout().metaAlign}
      />
    </View>
    <A2UISurfacesForMessage
      botId={props.bot.id}
      sourceMessageId={props.m().id}
      taskId={props.m().taskId}
      onRendererEvent={sendA2UIRendererEvent}
      onOpenExternal={openExternal}
    />
    </View>
  )
}
