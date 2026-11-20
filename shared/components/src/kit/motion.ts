// motion.ts —— 全 app 共用的动效契约（基于 transitions.dev 动效令牌体系，
// Kit 与主 UI 同向依赖，见 COMPAT C-65）。
//
// transitions.dev（_root.css）在 NSH（[nsh.dev](https://nsh.dev/)）上的统一落地：
// - 共享时长刻度 TDuration：40 / 80 / 150 / 250 / 350 / 400 / 500ms。
// - 共享缓动刻度 TEase：smoothOut [0.22, 1, 0.36, 1] 为核心主曲线，
//   bounce / toggle 用于徽章弹出与开关回弹。
// - 反馈必须即时：悬停 / 按下 / 聚焦走宿主状态样式，150ms（--duration-quick）。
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

/* ------------------------------------------------------------------ transitions.dev 动效令牌 */

/** 时长刻度（ms），对应 transitions.dev `--duration-*`。 */
export const TDuration = {
  /** `--duration-stagger`: 40ms — 逐项错峰间隔 */
  stagger: 40,
  /** `--duration-micro`: 80ms — Tooltip 延迟、错误抖动段、大步长错峰 */
  micro: 80,
  /** `--duration-quick`: 150ms — Modal/Dropdown 关闭、文案切换、Tooltip 显现、按钮反馈 */
  quick: 150,
  /** `--duration-fast`: 250ms — 图标切换、Dropdown/Modal 打开、Tabs 滑块、页面平移、折叠展开 */
  fast: 250,
  /** `--duration-medium`: 350ms — Panel 关闭、Toast 打开、Toggle 滑动、Checkbox 勾画 */
  medium: 350,
  /** `--duration-slow`: 400ms — Panel 打开、骨架屏揭示、输入框清空 */
  slow: 400,
  /** `--duration-very-slow`: 500ms — 强调时刻、徽章弹出、文本逐行揭示、成功勾选 */
  verySlow: 500,
} as const

/** 原生动画缓动曲线（NSH `Easing`），对应 transitions.dev `--ease-*`。 */
export const TEase = {
  /** `--ease-smooth-out`: Modal/Dropdown/Panel/Tabs/Page/Resize 主曲线 */
  smoothOut: [0.22, 1, 0.36, 1] as Easing,
  /** `--ease-in-out`: 图标/文案切换、文本揭示、骨架揭示 */
  inOut: "easeInOut" as Easing,
  /** `--ease-out`: Tooltip 显隐 */
  out: "easeOut" as Easing,
  /** `--ease-linear`: Shimmer、骨架脉冲、Spinner */
  linear: "linear" as Easing,
  /** `--ease-bounce`: 通知徽章弹出 */
  bounce: [0.34, 1.36, 0.64, 1] as Easing,
  /** `--ease-bounce-strong`: 头像组悬停回弹 */
  bounceStrong: [0.34, 3.85, 0.64, 1] as Easing,
  /** `--toggle-ease`: 开关拇指轻微过冲回弹 */
  toggle: [0.34, 1.35, 0.64, 1] as Easing,
  /** `--badge-close-ease`: 徽章收起 */
  close: [0.4, 0, 0.2, 1] as Easing,
} as const

/** 宿主 `transitionTimingFunction` 用 CSS 缓动字符串。 */
export const TCssEase = {
  smoothOut: "cubic-bezier(0.22, 1, 0.36, 1)",
  inOut: "ease-in-out",
  out: "ease-out",
  linear: "linear",
  bounce: "cubic-bezier(0.34, 1.36, 0.64, 1)",
} as const

/** 位移距离刻度（pt），对应 transitions.dev `--distance-*`。 */
export const TDistance = {
  micro: 4,
  small: 6,
  base: 8,
  medium: 12,
  large: 30,
} as const

/** 缩放刻度，对应 transitions.dev `--scale-*`。 */
export const TScale = {
  /** Modal 打开/关闭 */
  large: 0.96,
  /** Dropdown / Toast 起始缩放 */
  medium: 0.97,
  /** Tooltip 起始缩放 */
  small: 0.98,
  /** Dropdown 关闭 / 轻按反馈 */
  tiny: 0.99,
} as const

/* ------------------------------------------------------------------ 状态样式契约（兼容旧导出） */

/** 按下 / 悬停 / 聚焦：交互反馈，先于结果发生（--duration-quick 150ms）。 */
export const MOTION_FEEDBACK: ViewStyle = {
  transitionProperty: "colors, transform, opacity, shadow",
  transitionDuration: TDuration.quick,
  transitionTimingFunction: TCssEase.smoothOut,
}

/** 远距离色差：状态徽章 / 选中底色（--duration-quick 150ms）。 */
export const MOTION_COLOR: ViewStyle = {
  transitionProperty: "colors",
  transitionDuration: TDuration.quick,
  transitionTimingFunction: TCssEase.inOut,
}

/** 内容出现：容器先到位，内容再淡入（--duration-fast 250ms）。 */
export const MOTION_REVEAL: ViewStyle = {
  transitionProperty: "opacity, transform",
  transitionDuration: TDuration.fast,
  transitionTimingFunction: TCssEase.smoothOut,
}

/** 焦点环只给真正可聚焦的控件，不做装饰性光圈。 */
export const FOCUS_RING = "0 0 0 2px rgba(4,133,247,0.35)"
export const PRESS_SCALE = TScale.medium
export const REVEAL_OFFSET = TDistance.base

/** 统一主曲线（对齐 transitions.dev `--ease-smooth-out`）。 */
export const EASE_TRAVEL: Easing = TEase.smoothOut
export const EASE_ARRIVAL: Easing = TEase.smoothOut
export const ARRIVAL_MS = TDuration.fast

/** 统一的 spinner 速度，消除两处 0.75s / 0.9s 的不一致。 */
export const SPIN_DURATION = "0.75s"

/* ------------------------------------------------------------------ transitions.dev 动效工厂 */

/** 内容入场：只在「有原因」时挂（新消息、横幅出现、加载完成）。
 *  createMotion 在用户开启「减少动态效果」时直接落到终态。 */
export function enterMotion(distance: number = REVEAL_OFFSET, duration: number = ARRIVAL_MS): Motion {
  return createMotion({
    enter: {
      keyframes: { opacity: [0, 1], translateY: [distance, 0] },
      duration,
      easing: TEase.smoothOut,
    },
  })
}

/** 聊天气泡入场（助理左侧 / 用户右侧）：轻微缩放 + 上浮 + 侧向滑入 + 淡入。
 *  与 transitions.dev 令牌（--duration-medium / --ease-smooth-out）对齐，
 *  开启「减少动态效果」时自动直达终态。 */
export function bubbleEnterMotion(side: "left" | "right"): Motion {
  const fromX = side === "left" ? -TDistance.base : TDistance.base
  const fromY = side === "left" ? 14 : 16
  return createMotion({
    enter: {
      keyframes: {
        opacity: [0, 1],
        translateX: [fromX, 0],
        translateY: [fromY, 0],
        scale: [0.93, 1],
      },
      duration: side === "left" ? TDuration.medium : 320,
      easing: TEase.smoothOut,
    },
  })
}

/** 06-modal：模态框从中心放大入场（scale 0.96 → 1，250ms smooth-out）。 */
export function modalEnterMotion(): Motion {
  return createMotion({
    enter: {
      keyframes: { opacity: [0, 1], scale: [TScale.large, 1] },
      duration: TDuration.fast,
      easing: TEase.smoothOut,
    },
  })
}

/** 模态框背景幕淡入（150ms smooth-out）。 */
export function backdropEnterMotion(): Motion {
  return createMotion({
    enter: {
      keyframes: { opacity: [0, 1] },
      duration: TDuration.quick,
      easing: TEase.smoothOut,
    },
  })
}

/** 05-menu-dropdown：锚定下拉/气泡卡入场（scale 0.97 → 1，250ms smooth-out）。 */
export function dropdownEnterMotion(offsetY: number = -TDistance.micro): Motion {
  return createMotion({
    enter: {
      keyframes: { opacity: [0, 1], scale: [TScale.medium, 1], translateY: [offsetY, 0] },
      duration: TDuration.fast,
      easing: TEase.smoothOut,
    },
  })
}

/** 17-tooltip：悬浮提示显现（scale 0.98 → 1，150ms ease-out）。 */
export function tooltipEnterMotion(): Motion {
  return createMotion({
    enter: {
      keyframes: { opacity: [0, 1], scale: [TScale.small, 1] },
      duration: TDuration.quick,
      easing: TEase.out,
    },
  })
}

/** 22-toast：Toast / 横幅入场（±16pt 上浮/下落 + scale 0.97 → 1，350ms smooth-out）。 */
export function toastEnterMotion(fromTop = false): Motion {
  const offset = fromTop ? -16 : 16
  return createMotion({
    enter: {
      keyframes: { opacity: [0, 1], translateY: [offset, 0], scale: [TScale.medium, 1] },
      duration: TDuration.medium,
      easing: TEase.smoothOut,
    },
  })
}

/** 07-panel-reveal：面板滑入揭示（400ms smooth-out）。 */
export function panelRevealMotion(distance: number = TDistance.medium): Motion {
  return createMotion({
    enter: {
      keyframes: { opacity: [0, 1], translateY: [distance, 0] },
      duration: TDuration.slow,
      easing: TEase.smoothOut,
    },
  })
}

/** 08-page-side-by-side：并排子页切换（±8pt 平移 + 淡入，250ms smooth-out）。 */
export function pageSlideMotion(direction: 1 | -1 = 1): Motion {
  return createMotion({
    enter: {
      keyframes: { opacity: [0, 1], translateX: [direction * TDistance.base, 0] },
      duration: TDuration.fast,
      easing: TEase.smoothOut,
    },
  })
}

/** 03-notification-badge：通知红点弹出（scale 0 → 1，500ms bounce）。 */
export function badgePopMotion(): Motion {
  return createMotion({
    enter: {
      keyframes: { opacity: [0, 1], scale: [0, 1] },
      duration: TDuration.verySlow,
      easing: TEase.bounce,
    },
  })
}

/** 18-texts-reveal：多行文案错峰揭示（12pt 上浮，40ms 间隔，500ms smooth-out）。 */
export function staggerTextMotion(index: number): Motion {
  return createMotion({
    enter: {
      keyframes: { opacity: [0, 1], translateY: [TDistance.medium, 0] },
      duration: TDuration.verySlow,
      easing: TEase.smoothOut,
    },
    delay: index * TDuration.stagger,
  })
}

/** 12-error-state-shake：表单校验错误水平抖动（6px → 4px 衰减，按需 play 触发）。 */
export function errorShakeMotion(): Motion {
  return createMotion()
}

/** 播放一次 12-error-state-shake 抖动。 */
export function playErrorShake(m: Motion): void {
  if (reduceMotion()) return
  void m.play({
    keyframes: {
      translateX: [0, -TDistance.small, TDistance.small, -TDistance.micro, TDistance.micro, 0],
    },
    duration: TDuration.micro * 4,
    easing: TEase.smoothOut,
  })
}

/** 有因的持续循环：录音波形、思考态呼吸等。每根按 index 错开相位，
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
      easing: TEase.inOut,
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
