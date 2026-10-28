// theme.ts —— 设计令牌的 NSH 表达：字体、颜色、玻璃材质的内联样式。
// NSH 没有 CSS 文件：字体走 `nsh.json`，玻璃用 `style` 对象表达。
//
// `.glass` 系列的 TSX 等价物（`glass` / `glassDark` / `glassPressed` / `glassSheen`）。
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

/** 卡片容器阴影。 */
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
  idle: { label: "空闲", color: "rgba(0,0,0,0.25)" },
  working: { label: "工作中", color: "#2F6BEA" },
  "needs-you": { label: "需要你", color: "#D9640F" },
  done: { label: "已是最新", color: "#22A355" },
} as const

/* ---------- 侧栏背景主题 ---------- */

/** 侧栏背景档位：四张渐变 + 一张纯色。 */
export type SidebarBgId = "petal" | "haze" | "meadow" | "dusk" | "solid"

export interface SidebarBg {
  id: SidebarBgId
  /** 设置页里显示的名字。 */
  label: string
  /** 渐变（纯色档没有此字段）。 */
  gradient?: string
  /** 底色：渐变档是「渐变没画出来时的兜底色」，纯色档就是它本身。 */
  color: string
  /** 渐变顶端色：滚动区顶部渐隐层与置顶区圆点描边用。 */
  top: string
  /** 渐变底端色：滚动区底部渐隐层用。 */
  bottom: string
  /** 代表色（渐变中部）：列表区圆点描边等「需要一块实色」的地方用。 */
  base: string
}

/**
 * 侧栏背景五档。
 *
 * 渐变档是**浅色低饱和**的斜向渐变（160deg）：侧栏是常驻区域，颜色必须
 * 让上面的正文与状态点仍然可读，因此只做淡彩，不做浓彩。
 * `top` / `bottom` / `base` 三色是给「需要一块实色」的地方用的近似值：
 * `ScrollShadow` 的渐隐层只吃单色（C-40），圆点描边要「抠」掉侧栏底色。
 */
export const SIDEBAR_BGS: Record<SidebarBgId, SidebarBg> = {
  petal: {
    id: "petal",
    label: "花瓣",
    gradient: "linear-gradient(160deg, #F8CFE4 0%, #FADCD3 48%, #FDEBC2 100%)",
    color: "#FADCD3",
    top: "#F8CFE4",
    bottom: "#FDEBC2",
    base: "#FADCD3",
  },
  haze: {
    id: "haze",
    label: "薄雾",
    gradient: "linear-gradient(160deg, #DCE6F6 0%, #E4E8F1 52%, #EAEBED 100%)",
    color: "#E4E8F1",
    top: "#DCE6F6",
    bottom: "#EAEBED",
    base: "#E4E8F1",
  },
  meadow: {
    id: "meadow",
    label: "草地",
    gradient: "linear-gradient(160deg, #D8E9D2 0%, #E3ECD9 48%, #F1EFD3 100%)",
    color: "#E3ECD9",
    top: "#D8E9D2",
    bottom: "#F1EFD3",
    base: "#E3ECD9",
  },
  dusk: {
    id: "dusk",
    label: "黄昏",
    gradient: "linear-gradient(160deg, #E1D4F1 0%, #EDD9E6 48%, #FBD6AC 100%)",
    color: "#EDD9E6",
    top: "#E1D4F1",
    bottom: "#FBD6AC",
    base: "#EDD9E6",
  },
  solid: {
    id: "solid",
    label: "纯色",
    color: "#FAFAF9",
    top: "#FAFAF9",
    bottom: "#FAFAF9",
    base: "#FAFAF9",
  },
}

/** 侧栏背景档位的有序列表（设置页按这个顺序排）。 */
export const SIDEBAR_BG_ORDER: SidebarBgId[] = ["petal", "haze", "meadow", "dusk", "solid"]

/** 按 id 取档位；未知 id（存量偏好被手改等）落纯色档。 */
export function sidebarBg(id: string | undefined): SidebarBg {
  return SIDEBAR_BGS[(id as SidebarBgId) ?? "solid"] ?? SIDEBAR_BGS.solid
}

/** ui.tsx 的 TONES 表（含 `--dot`）。 */
export const TONES = {
  amber: { bg: "#FBEBDD", fg: "#B4520F", dot: "#D9640F" },
  green: { bg: "#E3F3E7", fg: "#1F7A3E", dot: "#22A355" },
  gray: { bg: "rgba(0,0,0,0.05)", fg: "rgba(0,0,0,0.55)", dot: "rgba(0,0,0,0.35)" },
  blue: { bg: "#E6EEFD", fg: "#2457C5", dot: "#2F6BEA" },
  purple: { bg: "#EFE8FD", fg: "#6A3FD0", dot: "#8250DF" },
} as const