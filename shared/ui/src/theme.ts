// 设计稿的 `src/index.css` 只有一处 `@theme`（字体）与一组 `.glass` 组合类。
// NSH 里没有 CSS 文件：字体走 `nsh.json`，`.glass` 用内联 `style` 复刻。
//
// 每个导出的样式对象都对应 index.css 里的一段声明（注释标注原 CSS）。
import type { ViewStyle } from "nsh"

/** `--font-sans`（index.css `@theme`）。 */
export const FONT_SANS =
  "'SF Pro Text', -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', system-ui, sans-serif"

/** index.css `@layer base` 的页面底色。 */
export const CANVAS_BG = "#ECEBE8"
export const INK = "#141414"

/** index.css `.glass`：半透明染色填充 + 顶部高光 + 柔和投影。 */
export const glass: ViewStyle = {
  backgroundImage:
    "linear-gradient(180deg, rgba(255,255,255,0.82) 0%, rgba(255,255,255,0.38) 100%)",
  backgroundColor: "rgba(118,118,128,0.14)",
  backdropFilter: "blur(14px) saturate(180%)",
  boxShadow:
    "inset 0 1px 0.5px rgba(255,255,255,0.95), inset 0 -1px 1.5px rgba(0,0,0,0.06), inset 0 0 0 0.5px rgba(255,255,255,0.6), 0 0 0 0.5px rgba(0,0,0,0.09), 0 1px 2px rgba(0,0,0,0.06), 0 6px 16px -6px rgba(0,0,0,0.2)",
  transitionProperty: "transform, box-shadow, color",
  transitionDuration: "250ms",
  transitionTimingFunction: "cubic-bezier(0.2,0.9,0.3,1.3)",
}

/** index.css `.glass:hover`（NSH 没有 hover 伪类：由按下/聚焦状态近似）。 */
export const glassPressed: ViewStyle = {
  backgroundImage:
    "linear-gradient(180deg, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0.2) 100%)",
  backgroundColor: "rgba(118,118,128,0.24)",
}

/** index.css `.glass-dark`。 */
export const glassDark: ViewStyle = {
  backgroundImage:
    "linear-gradient(180deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.08) 100%)",
  backgroundColor: "rgba(20,20,20,0.35)",
  boxShadow:
    "inset 0 1px 0.5px rgba(255,255,255,0.45), inset 0 0 0 0.5px rgba(255,255,255,0.18), 0 6px 16px -6px rgba(0,0,0,0.4)",
}

/** `.glass::before` 的径向高光（用绝对定位的子 View 复刻）。 */
export const glassSheen: ViewStyle = {
  backgroundImage:
    "radial-gradient(120% 70% at 30% 0%, rgba(255,255,255,0.9), transparent 60%)",
  opacity: 0.75,
}

/** 设计稿里反复出现的卡片容器阴影。 */
export const cardRing: ViewStyle = {
  boxShadow: "0 0 0 1px rgba(0,0,0,0.05)",
}

/** 消息区顶部的淡出遮罩：`[mask-image:linear-gradient(...)]` 的等价物。 */
export const fadeTopMask: ViewStyle = {
  backgroundImage: "linear-gradient(to bottom, transparent, #000 18px)",
}

/** 底部渐变：`from-transparent to-white`。 */
export const fadeBottom: ViewStyle = {
  backgroundImage: "linear-gradient(to bottom, transparent, #fff)",
}

/** 状态点（Chat 的 STATUS 表）。 */
export const STATUS = {
  idle: { label: "Idle", color: "rgba(0,0,0,0.25)" },
  working: { label: "Working", color: "#2F6BEA" },
  "needs-you": { label: "Needs you", color: "#D9640F" },
  done: { label: "Up to date", color: "#22A355" },
} as const

/** ui.tsx 的 TONES 表（含 `--dot`）。 */
export const TONES = {
  amber: { bg: "#FBEBDD", fg: "#B4520F", dot: "#D9640F" },
  green: { bg: "#E3F3E7", fg: "#1F7A3E", dot: "#22A355" },
  gray: { bg: "rgba(0,0,0,0.05)", fg: "rgba(0,0,0,0.55)", dot: "rgba(0,0,0,0.35)" },
  blue: { bg: "#E6EEFD", fg: "#2457C5", dot: "#2F6BEA" },
  purple: { bg: "#EFE8FD", fg: "#6A3FD0", dot: "#8250DF" },
} as const