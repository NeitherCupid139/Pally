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

import { Clipboard, Text, View, computed, createAnimatedValue, createMotion, effect, signal, type AnimatedValue, type JSX, type ViewStyle } from "nsh"
import { Button, TextView } from "nsh/base"
import type { Bot, Message } from "../data"
import { isDesktop, msgTime } from "../lib"
import { bridgeCommand, liveApprovals, liveTasks, type LiveApproval } from "../bridge"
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

export interface Actions {
  /** 编辑用户消息：把正文回填进输入框（会话页持有 Composer 状态）。 */
  edit: (msgId: string, text: string) => void
  /** 失败任务重试：按原 prompt 给该助理重发一次任务。 */
  retry?: (botId: string, text: string) => void
  /** 贴纸：给消息贴一张（emoji=null 即撕下）；by 缺省 me，助理贴的传 bot。 */
  stick: (msgId: string, emoji: string | null, by?: "me" | "bot") => void
}

// ---------- 消息底部的时间与操作（复制 / 编辑）----------

/** 消息元信息条上的一颗小按钮（纯图标，透明底，悬停出浅底）。 */
function MetaAction(props: {
  label: string
  icon: "copy" | "check" | "pencil" | "rotate-ccw"
  color?: () => string
  /** 结果反馈（复制成功 / 失败）挂在同一颗按钮的图标上，不换按钮。 */
  iconStyle?: ViewStyle
  onPress: () => void
}) {
  const fg = () => props.color?.() ?? "rgba(0,0,0,0.45)"
  return (
    <Button
      accessibilityLabel={props.label}
      onPress={props.onPress}
      style={{
        width: 22,
        height: 22,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 11,
        backgroundColor: "transparent",
        ...MOTION_FEEDBACK,
      }}
      hoverStyle={{ backgroundColor: "rgba(0,0,0,0.06)" }}
      activeStyle={{ backgroundColor: "rgba(0,0,0,0.1)" }}
      focusStyle={{ boxShadow: FOCUS_RING }}
    >
      <View style={props.iconStyle}>
        <Icons name={props.icon} size={13} color={fg()} />
      </View>
    </Button>
  )
}

/** 复制：成功 / 失败都在同一颗按钮上可见；不伪造成功。 */
function CopyAction(props: { text: () => string }) {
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

/** 气泡下方的一行：时间 + 复制 / 编辑（左→右，整行贴着气泡那一侧对齐）。 */
function MsgMeta(props: {
  at: () => number | undefined
  text: () => string
  opacity: AnimatedValue
  onEdit?: () => void
  /** 贴纸：打开选择器并贴一张；origin = 选中贴纸的页面坐标（飞行起点）。 */
  onStick: (emoji: string, origin?: StickerPick) => void
  /** 选择器贴哪一侧展开（用户消息在右、助手在左）。 */
  align: "start" | "end"
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        paddingHorizontal: 2,
        opacity: props.opacity,
      }}
    >
      <If when={!!msgTime(props.at())}>
        <Text
          style={{
            paddingHorizontal: 4,
            fontSize: 11,
            color: "rgba(0,0,0,0.32)",
            fontVariant: ["tabular-nums"],
          }}
        >
          {msgTime(props.at())}
        </Text>
      </If>
      <StickerAddButton onStick={props.onStick} align={props.align} />
      <CopyAction text={props.text} />
      <If when={!!props.onEdit}>
        <MetaAction label="编辑" icon="pencil" onPress={() => props.onEdit?.()} />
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

/** 消息流尾部的实时状态行：正在执行的具体操作（运行命令…）或「思考中…」。
 *  没有头像与气泡（人工指示：会话两侧不要头像，状态只要一行小字）；左边是
 *  **原来那三颗跳动的点**（人工指示 2026-11-12：别改成转圈）。 */
export function WorkingStatus(props: { label: () => string }) {
  const enter = enterMotion(6, 240)
  return (
    <If when={!!props.label()}>
      <View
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
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          {[0, 1, 2].map((i) => {
            const v = loopValue(i, { from: 0.45, to: 1, duration: 900, delay: i * 140 })
            return (
              <View
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 999,
                  backgroundColor: "rgba(0,0,0,0.35)",
                  opacity: v,
                  transform: [{ scale: v }],
                }}
              />
            )
          })}
        </View>
        <Text style={{ fontSize: 13, lineHeight: 18, color: "rgba(0,0,0,0.45)" }}>
          {props.label()}
        </Text>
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
      return <BotView m={() => m() as Extract<Message, { kind: "bot" }>} a={props.a} />
    case "approval":
      return (
        <BotCardRow>
          <ApprovalMessage m={() => m() as Extract<Message, { kind: "approval" }>} />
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
  // 选择器里刚点下的一颗（飞行起点）：贴贴纸钮与角上贴纸是兄弟节点，经它传递。
  const pickFlight = signal<StickerPick | null>(null)
  return (
    <View
      onMouseEnter={reveal.onMouseEnter}
      onMouseLeave={reveal.onMouseLeave}
      style={{
        width: "100%",
        flexDirection: "row",
        justifyContent: "flex-end",
        alignItems: "flex-start",
      }}
    >
      <View style={{ width: "78%", maxWidth: 620, minWidth: 0, alignItems: "flex-end", gap: 2 }}>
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
            pick={pickFlight}
          />
        </View>
        {/* 时间 + 贴贴纸 / 复制 / 编辑（人工指示：用户消息下方要有这三样；悬停整条消息才淡入） */}
        <MsgMeta
          at={() => props.m().sentAt}
          text={() => props.m().text}
          opacity={reveal.opacity}
          onEdit={() => props.a.edit(props.m().id, props.m().text)}
          onStick={(emoji, origin) => {
            // 再点同一颗 = 撕下：不飞，直接交给 stick(null)。
            if (props.m().sticker?.e === emoji) {
              props.a.stick(props.m().id, null)
              return
            }
            pickFlight.set(origin ?? null)
            props.a.stick(props.m().id, emoji)
          }}
          align="end"
        />
      </View>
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
  a: Actions
}) {
  const reveal = createMetaReveal()
  // 选择器里刚点下的一颗（飞行起点）：贴贴纸钮与角上贴纸是兄弟节点，经它传递。
  const pickFlight = signal<StickerPick | null>(null)
  return (
    <View
      onMouseEnter={reveal.onMouseEnter}
      onMouseLeave={reveal.onMouseLeave}
      style={{
        width: "100%",
        flexDirection: "row",
        justifyContent: "flex-start",
        alignItems: "flex-start",
      }}
    >
      <View style={{ width: "78%", maxWidth: 620, minWidth: 0, alignItems: "flex-start", gap: 2 }}>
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
        {/* 时间 + 贴贴纸 / 复制（人工指示：助手回复也要有这两样；悬停整条消息才淡入） */}
        <MsgMeta
          at={() => props.m().sentAt}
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
          align="start"
        />
      </View>
    </View>
  )
}
