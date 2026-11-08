// reaction-motion —— 表情回应的动画件（画廊 EmojiReactions 与聊天页
// MessageReactions 共用这一份，改动画只改这里）：
//   · `Emo`          一颗 emoji 的「到达」动画：不同表情各有小动作（🚀 起飞、
//                    ❤️ 心跳、👍 点头……），🚀 带尾烟、🎉 带彩屑；
//   · `FlyingEmoji`  从选择器沿弧线飞向回应胶囊的那一颗；
//   · `SlideCount`   计数变化时新值滑入（保留「数字是滚上来的」手感）；
//   · `useEntrances` 选择器里 emoji 逐颗错峰入场；
//   · `REACTION_SETS` 三组预设表情（聊天页用 Work 组）。

import {
  Text,
  View,
  createMotion,
  effect,
  type Easing,
  type MotionFrame,
  type MotionSpec,
  type ViewStyle,
} from "nsh"
import { color } from "./tokens"
import { EASE_ARRIVAL } from "./motion"

export type ReactionEmoji = { e: string; label: string }

export const REACTION_SETS: Record<string, ReactionEmoji[]> = {
  Work: [
    { e: "👍", label: "赞" }, { e: "🎉", label: "庆祝" }, { e: "👀", label: "围观" },
    { e: "✅", label: "完成" }, { e: "🚀", label: "发布" }, { e: "🔥", label: "火" },
  ],
  Classic: [
    { e: "👍", label: "赞" }, { e: "❤️", label: "爱心" }, { e: "😂", label: "哈哈" },
    { e: "😮", label: "哇" }, { e: "😢", label: "难过" }, { e: "🙏", label: "谢谢" },
  ],
  Hearts: [
    { e: "❤️", label: "红色" }, { e: "🧡", label: "橙色" }, { e: "💛", label: "黄色" },
    { e: "💚", label: "绿色" }, { e: "💙", label: "蓝色" }, { e: "💜", label: "紫色" },
  ],
}

/** 组的键同时是查找键与展示名；渲染处自行翻译。 */
export const REACTION_SET_LABELS: Record<string, string> = { Work: "工作", Classic: "经典", Hearts: "爱心" }

/** 每种 emoji 对应的到达动画名；未收录的表情回落到 nod。 */
export const REACTION_KIND: Record<string, string> = {
  "🚀": "launch", "🔥": "flicker", "🎉": "confetti", "👀": "glance", "✅": "tick",
  "👍": "nod", "😂": "laugh", "😮": "wow", "😢": "droop", "🙏": "bow",
  "❤️": "beat", "🧡": "beat", "💛": "beat", "💚": "beat", "💙": "beat", "💜": "beat",
}

const BEZ_POP: Easing = [0.3, 1.2, 0.4, 1]
const BEZ_HARD: Easing = [0.3, 1.6, 0.4, 1]
const BEZ_NOD: Easing = [0.3, 1.4, 0.4, 1]
const BEZ_WOW: Easing = [0.3, 1.5, 0.4, 1]
const BEZ_BIT: Easing = [0.2, 0.8, 0.3, 1]

const LAUNCH: MotionSpec = {
  duration: 640, easing: BEZ_POP,
  keyframes: [
    { offset: 0, translateX: 0, translateY: 0, rotate: 0 },
    { offset: 0.3, translateX: 2, translateY: -7, rotate: -12 },
    { offset: 0.6, translateX: -1, translateY: 1, rotate: 4 },
    { offset: 1, translateX: 0, translateY: 0, rotate: 0 },
  ] satisfies MotionFrame[],
}

const PUFF: MotionSpec = {
  duration: 520, easing: "easeOut",
  keyframes: [
    { offset: 0, opacity: 0, scale: 0.4 },
    { offset: 0.25, opacity: 1 },
    { offset: 1, opacity: 0, translateX: -5, translateY: 6, scale: 1.6 },
  ] satisfies MotionFrame[],
}

const FLICKER: MotionSpec = {
  duration: 620, easing: "easeOut",
  keyframes: [
    { offset: 0, scaleX: 1, scaleY: 1 },
    { offset: 0.15, scaleX: 1.18, scaleY: 1.1 },
    { offset: 0.3, scaleX: 0.94, scaleY: 1.08 },
    { offset: 0.48, scaleX: 1.1, scaleY: 0.96 },
    { offset: 0.66, scaleX: 0.98, scaleY: 1.04 },
    { offset: 1, scaleX: 1, scaleY: 1 },
  ] satisfies MotionFrame[],
}

const POP: MotionSpec = {
  duration: 420, easing: BEZ_HARD,
  keyframes: [
    { offset: 0, scale: 0.7, rotate: -12 },
    { offset: 0.5, scale: 1.18, rotate: 6 },
    { offset: 1, scale: 1, rotate: 0 },
  ] satisfies MotionFrame[],
}

const BIT: MotionSpec = {
  duration: 560, easing: BEZ_BIT,
  keyframes: [
    { offset: 0, translateY: 0, scale: 1, opacity: 1 },
    { offset: 1, translateY: -16, scale: 0.6, opacity: 0 },
  ] satisfies MotionFrame[],
}

const GLANCE: MotionSpec = {
  duration: 700, easing: "easeInOut",
  keyframes: [
    { offset: 0, translateX: 0 }, { offset: 0.25, translateX: -2.5 },
    { offset: 0.6, translateX: 2.5 }, { offset: 1, translateX: 0 },
  ] satisfies MotionFrame[],
}

const TICK: MotionSpec = {
  duration: 460, easing: BEZ_HARD,
  keyframes: [
    { offset: 0, scale: 0.6, rotate: -14 },
    { offset: 0.55, scale: 1.2, rotate: 4 },
    { offset: 1, scale: 1, rotate: 0 },
  ] satisfies MotionFrame[],
}

const BEAT: MotionSpec = {
  duration: 620, easing: "easeInOut",
  keyframes: [
    { offset: 0, scale: 1 }, { offset: 0.15, scale: 1.26 }, { offset: 0.3, scale: 1 },
    { offset: 0.45, scale: 1.18 }, { offset: 0.6, scale: 1 }, { offset: 1, scale: 1 },
  ] satisfies MotionFrame[],
}

const NOD: MotionSpec = {
  duration: 520, easing: BEZ_NOD,
  keyframes: [
    { offset: 0, rotate: 0, translateY: 0 },
    { offset: 0.35, rotate: -16, translateY: -2 },
    { offset: 1, rotate: 0, translateY: 0 },
  ] satisfies MotionFrame[],
}

const LAUGH: MotionSpec = {
  duration: 560, easing: "easeInOut",
  keyframes: [
    { offset: 0, rotate: 0 }, { offset: 0.2, rotate: -10 }, { offset: 0.4, rotate: 9 },
    { offset: 0.6, rotate: -7 }, { offset: 0.8, rotate: 4 }, { offset: 1, rotate: 0 },
  ] satisfies MotionFrame[],
}

const WOW: MotionSpec = {
  duration: 520, easing: BEZ_WOW,
  keyframes: [
    { offset: 0, scaleX: 1, scaleY: 1 },
    { offset: 0.35, scaleX: 0.92, scaleY: 1.22 },
    { offset: 1, scaleX: 1, scaleY: 1 },
  ] satisfies MotionFrame[],
}

const DROOP: MotionSpec = {
  duration: 700, easing: "easeInOut",
  keyframes: [
    { offset: 0, translateY: 0, rotate: 0, scale: 1 },
    { offset: 0.4, translateY: 2, rotate: -8, scale: 0.96 },
    { offset: 1, translateY: 0, rotate: 0, scale: 1 },
  ] satisfies MotionFrame[],
}

const BOW: MotionSpec = {
  duration: 620, easing: "easeInOut",
  keyframes: [
    { offset: 0, translateY: 0, scaleY: 1 },
    { offset: 0.4, translateY: 2, scaleY: 0.9 },
    { offset: 0.6, translateY: 1, scaleY: 0.95 },
    { offset: 1, translateY: 0, scaleY: 1 },
  ] satisfies MotionFrame[],
}

const ARRIVALS: Record<string, MotionSpec> = {
  launch: LAUNCH, flicker: FLICKER, confetti: POP, glance: GLANCE, tick: TICK,
  beat: BEAT, nod: NOD, laugh: LAUGH, wow: WOW, droop: DROOP, bow: BOW,
}

/** nod / wow / droop / bow 的形变原点在脚下，不在中心。 */
const ORIGIN: Record<string, string> = { nod: "50% 90%", wow: "50% 100%", droop: "50% 100%", bow: "50% 100%" }

const EMO_PUFF_STYLE: ViewStyle = {
  position: "absolute", left: "20%", top: "70%", width: 7, height: 7,
  borderRadius: 999,
}

const CONFETTI_COLORS = ["#f5a524", "#e5484d", "#2f6bff", "#12a150", "#a855f7", "#f5a524"]

/** 一颗 emoji：`play` 为真时播一次它自己的到达动画（🚀 另带尾烟、🎉 另带彩屑）。
 * `still`（减弱动效）时不播、不挂动画样式；`size` 缺省 20（画廊档），聊天页
 * 的回应胶囊传 14。 */
export function Emo(props: { e: string; play: boolean; still: boolean; size?: number }) {
  const size = props.size ?? 20
  const k = REACTION_KIND[props.e] ?? "nod"
  const m = createMotion()
  const puff = createMotion()
  const bits = createMotion()
  effect(() => {
    if (props.play && !props.still) {
      void m.play(ARRIVALS[k] ?? NOD)
      if (k === "launch") void puff.play(PUFF)
      if (k === "confetti") void bits.play(BIT)
    } else {
      m.reset(); puff.reset(); bits.reset()
    }
  })
  // 尾烟用前景墨色垫到 0.2 透明度（color-mix(..., transparent) 的 rgba 落法）。
  const hex = color.cardForeground
  const inkRgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")
  return (
    <View style={{ position: "relative" }}>
      <Text style={[{ fontSize: size, lineHeight: size, letterSpacing: -0.4, transformOrigin: ORIGIN[k] ?? "50% 50%" }, m.style]}>
        {props.e}
      </Text>
      {props.play && k === "launch" && (
        <View style={[EMO_PUFF_STYLE, { backgroundColor: `rgba(${inkRgb}, 0.2)` }, puff.style]} />
      )}
      {props.play && k === "confetti" && (
        <View style={{ position: "absolute", left: "50%", top: "50%", pointerEvents: "none" }}>
          {[0, 60, 120, 180, 240, 300].map((a, i) => (
            <View
              style={[
                {
                  position: "absolute", width: 3, height: 3, margin: -1.5, borderRadius: 1,
                  backgroundColor: CONFETTI_COLORS[i],
                  opacity: bits.opacity,
                },
                { transform: [{ rotate: `${a + 15}deg` }, ...bits.transform] },
              ]}
            />
          ))}
        </View>
      )}
    </View>
  )
}

/** 一次飞行：从选择器里的落点 (fx, fy) 沿弧线飞到回应胶囊 (tx, ty)，
 * 坐标是宿主容器的相对坐标（调用方用 pagePosition 差值算）。 */
export type ReactionFlight = { e: string; fx: number; fy: number; tx: number; ty: number }

export function FlyingEmoji(props: { f: ReactionFlight; onLand: () => void; still: boolean }) {
  const f = props.f
  const m = createMotion({ initial: { translateX: f.fx, translateY: f.fy, scale: 1.4, rotate: 0 } })
  effect(() => {
    if (props.still) { props.onLand(); return }
    void m.play({
      duration: 600, easing: [0.35, 0, 0.3, 1],
      keyframes: [
        { offset: 0, translateX: f.fx, translateY: f.fy, scale: 1.4, rotate: 0 },
        { offset: 0.45, translateX: (f.fx + f.tx) / 2, translateY: Math.min(f.fy, f.ty) - 46, scale: 1.25, rotate: -14 },
        { offset: 1, translateX: f.tx, translateY: f.ty, scale: 1, rotate: 0 },
      ] satisfies MotionFrame[],
    }).then(() => props.onLand())
  })
  return (
    <View
      accessibilityElementsHidden
      style={[
        {
          position: "absolute", zIndex: 6, left: 0, top: 0, width: 24, height: 24,
          marginTop: -12, marginLeft: -12, alignItems: "center", justifyContent: "center",
          pointerEvents: "none",
        },
        m.style,
      ]}
    >
      <Text style={{ fontSize: 20, lineHeight: 20, letterSpacing: -0.16 }}>{f.e}</Text>
    </View>
  )
}

/** 计数：值变化时新数字向上滑入（NSH 的 overflow hidden 裁的是未变换边框，
 * 裁切 + translate 数字条的旧落法整条不可见，故用滑入保住同一手感）。
 * `size` 缺省 14（画廊档），聊天页的回应胶囊传 12。 */
export function SlideCount(props: { n: number; ink?: string; size?: number }) {
  const size = props.size ?? 14
  const m = createMotion()
  let prev = Math.max(0, props.n)
  effect(() => {
    const now = Math.max(0, props.n)
    if (now === prev) return
    prev = now
    void m.play({
      duration: 220, easing: [0.24, 1.34, 0.38, 1],
      keyframes: { translateY: [8, 0], opacity: [0, 1] },
    })
  })
  return (
    <View style={{ flexDirection: "row" }} accessibilityLabel={String(Math.max(0, props.n))}>
      <Text style={[{ fontSize: size, lineHeight: size * 1.4, fontWeight: "500", fontVariant: ["tabular-nums"], color: props.ink }, m.style]}>
        {String(Math.max(0, props.n))}
      </Text>
    </View>
  )
}

/** 选择器里每颗 emoji 的错峰入场（0.02 + i*0.018s）：返回一组 motion，
 * 调用方把 `motions[i].style` 挂到各自的包壳上。减弱动效时不挂（否则 reset
 * 会停在 initial 的 opacity 0，选择器看起来是空的）。`open` 由真转假时复位，
 * 下次打开重播。 */
export function useEntrances(count: number, open: () => boolean, still: boolean, ms: number) {
  const motions = Array.from({ length: count }, () => createMotion({ initial: { opacity: 0, translateY: 8, scale: 0.5 } }))
  effect(() => {
    if (still) return
    if (open()) {
      motions.forEach((m, i) => void m.play({
        duration: ms, easing: EASE_ARRIVAL, delay: (0.02 + i * 0.018) * 1000,
        keyframes: { opacity: [0, 1], translateY: [8, 0], scale: [0.5, 1] },
      }))
    } else {
      motions.forEach((m) => m.reset())
    }
  })
  return motions
}
