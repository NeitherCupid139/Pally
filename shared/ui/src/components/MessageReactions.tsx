// MessageReactions —— 消息上的表情回应（回应条 + 选择器）。
//
// 交互沿用画廊 `EmojiReactions` 的核心手感：回应做成可点的胶囊，点一下加一、
// 再点取消；「添加回应」打开同一套 emoji 选择器。业务状态（谁点过、计数）在
// `App` 的消息数据里，随 `pally.bots` 持久化；这里只负责画与回调。

import {
  Text,
  View,
  createMotion,
  effect,
  reduceMotion,
  signal,
  type ViewRef,
  type ViewStyle,
} from "nsh"
import { Button } from "nsh/base"
import type { Reaction } from "../data"
import { Icons } from "../../../components/src/Icons"
import { KitPopover, TShadow } from "../../../components/src/kit/kit"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../components/src/kit/motion"

/** 默认表情组与画廊 `EmojiReactions` 的 Work 组一致。 */
export const REACTION_EMOJIS = [
  { e: "👍", label: "赞" },
  { e: "🎉", label: "庆祝" },
  { e: "👀", label: "围观" },
  { e: "✅", label: "完成" },
  { e: "🚀", label: "发布" },
  { e: "🔥", label: "火" },
] as const

const LABELS: Record<string, string> = Object.fromEntries(
  REACTION_EMOJIS.map((m) => [m.e, m.label]),
)

const EMOJI_SIZE = 34
const PICKER_PAD = 6

/** 选择器卡片的定宽（6 颗 emoji + 两侧内边距）。 */
export const REACTION_PICKER_WIDTH = EMOJI_SIZE * REACTION_EMOJIS.length + PICKER_PAD * 2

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

/** 一颗回应胶囊：显现时弹一下；点击加一 / 取消由调用方决定。 */
function ReactionChip(props: { r: () => Reaction; onToggle: () => void }) {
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
        <Text style={{ fontSize: 14, lineHeight: 18 }}>{props.r().e}</Text>
        <Text
          style={{
            fontSize: 12,
            fontWeight: "500",
            color: mine() ? "#0485f7" : "rgba(0,0,0,0.6)",
            fontVariant: ["tabular-nums"],
          }}
        >
          {props.r().n}
        </Text>
      </Button>
    </View>
  )
}

/** 气泡下方的回应条；没有回应时不占位。 */
export function MessageReactions(props: {
  reactions: () => Reaction[]
  onToggle: (emoji: string) => void
  align: "start" | "end"
}) {
  return (
    <If when={props.reactions().length > 0}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 6,
          maxWidth: "100%",
          alignSelf: props.align === "end" ? "flex-end" : "flex-start",
        }}
      >
        <Each of={props.reactions()} key={(r) => r.e}>
          {(r) => <ReactionChip r={r} onToggle={() => props.onToggle(r().e)} />}
        </Each>
      </View>
    </If>
  )
}

/** emoji 选择器（浮层内容）：指针悬停放大，按下缩回，键盘焦点有环。 */
function ReactionPicker(props: { onPick: (emoji: string) => void }) {
  return (
    <View
      style={{
        width: REACTION_PICKER_WIDTH,
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        padding: PICKER_PAD,
        borderRadius: 16,
        backgroundColor: "#FFFFFF",
        borderWidth: 1,
        borderColor: "rgba(0,0,0,0.06)",
        boxShadow: TShadow.overlay,
      }}
    >
      <Each of={REACTION_EMOJIS} key={(m) => m.e}>
        {(m) => (
          <Button
            accessibilityLabel={m().label}
            onPress={() => props.onPick(m().e)}
            style={{
              width: EMOJI_SIZE,
              height: EMOJI_SIZE,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 10,
              backgroundColor: "transparent",
              transformOrigin: "50% 90%",
              ...MOTION_FEEDBACK,
            }}
            hoverStyle={{ backgroundColor: "rgba(0,0,0,0.06)", scale: 1.12 }}
            activeStyle={{ scale: 0.92 }}
            focusStyle={{ boxShadow: FOCUS_RING }}
          >
            <Text style={{ fontSize: 20, lineHeight: 24 }}>{m().e}</Text>
          </Button>
        )}
      </Each>
    </View>
  )
}

/** 消息元信息条里的「添加回应」：打开/收起选择器。 */
export function ReactionAddButton(props: {
  onReact: (emoji: string) => void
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
          onPick={(emoji) => {
            props.onReact(emoji)
            open.set(false)
          }}
        />
      </KitPopover>
    </View>
  )
}