// MessageReactions —— 消息上的表情回应（回应条 + 选择器）。
//
// 交互与动画跟画廊 `EmojiReactions` 共用同一份（动画件在
// `shared/components/src/kit/reaction-motion.tsx`）：回应胶囊可点加一 / 取消、
// 计数变化滑入；「添加回应」从按钮上方弹出独立选择器（KitPopover），选中后
// emoji 沿弧线飞回胶囊落座、按表情播各自的到达动画（🚀 起飞、👍 点头……）。
// 业务状态（谁点过、计数）在会话的消息数据里，这里只负责画与回调；
// 飞行起点由消息行经 `pick` 传入（见 Messages.tsx 的接线）。

import {
  Text,
  View,
  createMotion,
  effect,
  reduceMotion,
  signal,
  type Signal,
  type ViewRef,
  type ViewStyle,
} from "nsh"
import { Button } from "nsh/base"
import type { Reaction } from "../data"
import { Icons } from "../../../components/src/Icons"
import { KitPopover, TShadow } from "../../../components/src/kit/kit"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../components/src/kit/motion"
import {
  Emo,
  FlyingEmoji,
  SlideCount,
  REACTION_SETS,
  useEntrances,
  type ReactionFlight,
} from "../../../components/src/kit/reaction-motion"

/** 默认表情组与画廊 `EmojiReactions` 的 Work 组一致。 */
const REACTION_EMOJIS = REACTION_SETS.Work

const LABELS: Record<string, string> = Object.fromEntries(
  REACTION_EMOJIS.map((m) => [m.e, m.label]),
)

/** 一颗 emoji 的点击格 / 字号 / 间距 / 卡片内边距与描边。 */
const EMOJI_SIZE = 38
const EMOJI_FONT = 24
const PICKER_GAP = 4
const PICKER_PAD = 8
const PICKER_BORDER = 1

/** 选择器卡片的定宽（border-box：6 格 + 5 个间距 + 左右内边距与描边）。
 *  公式必须和卡片样式共用同一组常量，漏掉 gap / 描边会把末位 emoji 挤出浮层。 */
const REACTION_PICKER_WIDTH =
  EMOJI_SIZE * REACTION_EMOJIS.length +
  PICKER_GAP * (REACTION_EMOJIS.length - 1) +
  (PICKER_PAD + PICKER_BORDER) * 2

/** 选择器里刚点下的一颗：emoji + 页面坐标原点（飞行起点）；`at` 用于丢弃
 * 一直没等到目标胶囊的过期事件（比如点的是自己已点过的表情，语义是取消）。 */
export type ReactionPick = { e: string; x: number; y: number; at: number }

const chipStyle = (mine: boolean): ViewStyle => ({
  flexDirection: "row",
  alignItems: "center",
  gap: 5,
  height: 28,
  paddingHorizontal: 9,
  borderRadius: 999,
  backgroundColor: mine ? "rgba(4,133,247,0.10)" : "#F4F4F1",
  ...(mine ? { borderWidth: 1, borderColor: "rgba(4,133,247,0.35)" } : {}),
  ...MOTION_FEEDBACK,
})

/** 一颗回应胶囊：显现时弹一下；emoji 部分带各自的到达动画，飞行途中藏起、
 * 落座再亮出。点击加一 / 取消由调用方决定。 */
function ReactionChip(props: {
  r: () => Reaction
  onToggle: () => void
  landing: boolean
  landed: boolean
  still: boolean
  nodeRef?: (node: ViewRef) => void
}) {
  const enter = createMotion({ initial: { scale: 0.72, opacity: 0 } })
  effect(() => {
    if (reduceMotion()) return
    void enter.play({
      duration: 240,
      easing: [0.24, 1.34, 0.38, 1],
      keyframes: { scale: [0.72, 1.12, 1], opacity: [0, 1] },
    })
  })
  const mine = () => props.r().mine
  return (
    <View style={enter.style}>
      <Button
        accessibilityLabel={`${LABELS[props.r().e] ?? props.r().e} ${props.r().n}`}
        onPress={props.onToggle}
        style={chipStyle(mine())}
        hoverStyle={{
          backgroundColor: mine() ? "rgba(4,133,247,0.16)" : "rgba(0,0,0,0.06)",
        }}
        activeStyle={{ transform: [{ scale: 0.94 }] }}
        focusStyle={{ boxShadow: FOCUS_RING }}
      >
        <View
          ref={props.nodeRef}
          style={{
            opacity: props.landing ? 0 : 1,
            transitionProperty: "opacity",
            transitionDuration: 160,
          }}
        >
          <Emo e={props.r().e} play={props.landed} still={props.still} size={14} />
        </View>
        <SlideCount
          n={props.r().n}
          ink={mine() ? "#0485f7" : "rgba(0,0,0,0.6)"}
          size={12}
        />
      </Button>
    </View>
  )
}

/** 气泡下方的回应条；没有回应时自然收成零高。飞行体挂在本条上（原点由
 * `pick` 用页面坐标传入，量一次本条的位置换算成相对坐标）。 */
export function MessageReactions(props: {
  reactions: () => Reaction[]
  onToggle: (emoji: string) => void
  align: "start" | "end"
  /** 选择器刚点下的一颗；由消息行接线传入，缺省则没有飞行动画。 */
  pick?: Signal<ReactionPick | null>
}) {
  const still = reduceMotion()
  const root = signal<ViewRef | null>(null)
  const chipE = new Map<string, ViewRef>()
  const flight = signal<ReactionFlight | null>(null)
  const landing = signal<string | null>(null)
  const landed = signal<string | null>(null)
  const pending = { current: null as ReactionPick | null }

  // pick 事件 → 等目标胶囊真的渲染出来 → 量落点 → 起飞。
  effect(() => {
    const p = props.pick?.()
    if (p) pending.current = p
    const list = props.reactions()
    const t = pending.current
    if (!t) return
    if (Date.now() - t.at > 2000) { pending.current = null; return }
    if (still) { pending.current = null; return }
    const node = chipE.get(t.e)
    if (!node) return
    pending.current = null
    void (async () => {
      const b = await root()?.measure()
      const m = await node.measure()
      if (!b || !m) return
      landing.set(t.e)
      flight.set({
        e: t.e,
        fx: t.x - b.pagePosition.x,
        fy: t.y - b.pagePosition.y,
        tx: m.pagePosition.x + m.bounds.size.width / 2 - b.pagePosition.x,
        ty: m.pagePosition.y + m.bounds.size.height / 2 - b.pagePosition.y,
      })
    })()
    void list
  })

  const land = () => {
    const f = flight()
    flight.set(null)
    if (!f) return
    landing.update((x) => (x === f.e ? null : x))
    landed.set(f.e)
    setTimeout(() => landed.update((x) => (x === f.e ? null : x)), 700)
  }

  return (
    <If when={props.reactions().length > 0 || !!flight()}>
      <View
        ref={(node) => root.set(node)}
        style={{
          position: "relative",
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 6,
          maxWidth: "100%",
          alignSelf: props.align === "end" ? "flex-end" : "flex-start",
        }}
      >
        <Each of={props.reactions()} key={(r) => r.e}>
          {(r) => (
            <ReactionChip
              r={r}
              onToggle={() => props.onToggle(r().e)}
              landing={landing() === r().e}
              landed={landed() === r().e}
              still={still}
              nodeRef={(node) => chipE.set(r().e, node)}
            />
          )}
        </Each>
        <If when={!!flight()}>
          <FlyingEmoji f={flight()!} onLand={land} still={still} />
        </If>
      </View>
    </If>
  )
}

/** emoji 选择器（浮层内容）：逐颗错峰入场，指针悬停放大，按下缩回，键盘焦点有环。
 * onPick 带上那颗 emoji 的节点，调用方赶在浮层卸载前量出飞行起点。 */
function ReactionPicker(props: { onPick: (emoji: string, node: ViewRef | null) => void }) {
  const still = reduceMotion()
  const nodes = new Map<string, ViewRef>()
  const entrances = useEntrances(REACTION_EMOJIS.length, () => true, still, 220)
  return (
    <View
      style={{
        width: REACTION_PICKER_WIDTH,
        boxSizing: "border-box",
        flexDirection: "row",
        alignItems: "center",
        gap: PICKER_GAP,
        padding: PICKER_PAD,
        borderRadius: 999,
        backgroundColor: "#FFFFFF",
        borderWidth: PICKER_BORDER,
        borderColor: "rgba(0,0,0,0.06)",
        boxShadow: TShadow.overlay,
      }}
    >
      <Each of={REACTION_EMOJIS} key={(m) => m.e}>
        {(m, index) => (
          <View
            ref={(node) => nodes.set(m().e, node)}
            style={still ? {} : entrances[index()].style}
          >
            <Button
              accessibilityLabel={m().label}
              onPress={() => props.onPick(m().e, nodes.get(m().e) ?? null)}
              style={{
                width: EMOJI_SIZE,
                height: EMOJI_SIZE,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 999,
                backgroundColor: "transparent",
                transformOrigin: "50% 90%",
                ...MOTION_FEEDBACK,
              }}
              hoverStyle={{ backgroundColor: "rgba(0,0,0,0.06)", scale: 1.12 }}
              activeStyle={{ scale: 0.92 }}
              focusStyle={{ boxShadow: FOCUS_RING }}
            >
              <Text style={{ fontSize: EMOJI_FONT, lineHeight: EMOJI_FONT + 4 }}>{m().e}</Text>
            </Button>
          </View>
        )}
      </Each>
    </View>
  )
}

/** 消息元信息条里的「添加回应」：打开/收起选择器；选中时量出那颗 emoji 的
 * 页面坐标（飞行起点）一并交给 `onReact`。 */
export function ReactionAddButton(props: {
  onReact: (emoji: string, origin?: ReactionPick) => void
  align: "start" | "end"
}) {
  const open = signal(false)
  const anchor = signal<ViewRef | null>(null)
  return (
    <View ref={(node) => anchor.set(node)} style={{ flexDirection: "row" }}>
      <Button
        accessibilityLabel="添加回应"
        onPress={() => open.update((v) => !v)}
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
        activeStyle={{ backgroundColor: "rgba(0,0,0,0.1)", transform: [{ scale: 0.92 }] }}
        focusStyle={{ boxShadow: FOCUS_RING }}
      >
        <Icons
          name="face-slightly-smiling-plus"
          size={13}
          weight={2}
          color={open() ? "#0485f7" : "rgba(0,0,0,0.45)"}
        />
      </Button>
      <KitPopover
        open={() => open()}
        anchor={() => anchor()}
        width={REACTION_PICKER_WIDTH}
        placement="top"
        align={props.align}
        offset={8}
        onClose={() => open.set(false)}
      >
        <ReactionPicker
          onPick={(emoji, node) => {
            // 先量后关：浮层一关节点就没了，页面坐标要在卸载前拿到。
            void (node?.measure() ?? Promise.resolve(null)).then((m) => {
              props.onReact(emoji, m
                ? {
                    e: emoji,
                    x: m.pagePosition.x + m.bounds.size.width / 2,
                    y: m.pagePosition.y + m.bounds.size.height / 2,
                    at: Date.now(),
                  }
                : undefined)
              open.set(false)
            })
          }}
        />
      </KitPopover>
    </View>
  )
}
