// motion.ts —— 全 app 共用的动效契约（Kit 与主 UI 同向依赖，见 COMPAT C-65）。
//
// stageshow 的规则在 NSH（[nsh.dev](https://nsh.dev/)）0.3.1 上的落地：
// - 反馈必须即时：悬停 / 按下 / 聚焦走宿主状态样式，140ms 一档。
// - 到达有因果：内容出现用原生 createMotion（淡入 + 8pt 上浮），不是整棵子树硬挂。
// - 只有两条曲线：travel 用于位移，arrival 用于从无到有；循环有因、终点即起点。
// - 尊重系统「减少动态效果」：createMotion 自己落地到终态，loopValue 直接静止。
//
// 状态样式的三层仍由调用方给全：style 里放 MOTION_*（属性组 + 时长），
// hoverStyle / activeStyle / focusStyle 给末值（COMPAT C-2）。

import {
  createAnimatedValue,
  createMotion,
  reduceMotion,
  type AnimatedValue,
  type Easing,
  type Motion,
  type ViewStyle,
} from "nsh"

/** 按下 / 悬停 / 聚焦：交互反馈，先于结果发生。 */
export const MOTION_FEEDBACK: ViewStyle = {
  transitionProperty: "colors, transform, opacity, shadow",
  transitionDuration: 140,
  transitionTimingFunction: "ease-out",
}

/** 远距离色差：状态徽章 / 选中底色，颜色要穿过中间色。 */
export const MOTION_COLOR: ViewStyle = {
  transitionProperty: "colors",
  transitionDuration: 200,
  transitionTimingFunction: "ease",
}

/** 内容出现：容器先到位，内容再淡入；退出用同一档。 */
export const MOTION_REVEAL: ViewStyle = {
  transitionProperty: "opacity, transform",
  transitionDuration: 200,
  transitionTimingFunction: "ease",
}

/** 焦点环只给真正可聚焦的控件，不做装饰性光圈。 */
export const FOCUS_RING = "0 0 0 2px rgba(4,133,247,0.35)"
export const PRESS_SCALE = 0.97
export const REVEAL_OFFSET = 8

/** stageshow 的两条曲线（原生动画用，NSH 的 Easing 收 [x1,y1,x2,y2]）。 */
export const EASE_TRAVEL: Easing = [0.45, 0, 0.1, 1]
export const EASE_ARRIVAL: Easing = [0.25, 0.8, 0.25, 1]
export const ARRIVAL_MS = 320

/** 统一的 spinner 速度，消除两处 0.75s / 0.9s 的不一致。 */
export const SPIN_DURATION = "0.75s"

/** 内容入场：只在「有原因」时挂（新消息、横幅出现、加载完成）。
 *  createMotion 在用户开启「减少动态效果」时直接落到终态。 */
export function enterMotion(distance = REVEAL_OFFSET, duration = ARRIVAL_MS): Motion {
  return createMotion({
    enter: {
      keyframes: { opacity: [0, 1], translateY: [distance, 0] },
      duration,
      easing: EASE_ARRIVAL,
    },
  })
}

/** 有因的持续循环：Typing 三点、录音波形。每根按 index 错开相位，
 *  起点 = 终点（不会在可见处回卷）；reduceMotion 下保持静止的终态。 */
export function loopValue(
  index: number,
  opts: { from?: number; to?: number; duration?: number; delay?: number } = {},
): AnimatedValue {
  const from = opts.from ?? 0.4
  const to = opts.to ?? 1
  const still = reduceMotion()
  const v = createAnimatedValue(still ? to : from)
  if (!still) {
    void v.keyframes([from, to, from], {
      duration: opts.duration ?? 900,
      delay: opts.delay ?? index * 140,
      iterations: "infinite",
      easing: EASE_ARRIVAL,
    })
  }
  return v
}

/** 内容槽的隐藏 / 显示末值，配合 MOTION_REVEAL 使用。 */
export const REVEAL_HIDDEN: ViewStyle = {
  opacity: 0,
  transform: [{ translateY: REVEAL_OFFSET }],
}
export const REVEAL_SHOWN: ViewStyle = {
  opacity: 1,
  transform: [{ translateY: 0 }],
}
