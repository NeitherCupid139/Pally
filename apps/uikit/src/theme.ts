// HeroUI 的设计 token → NSH theme token 的映射说明。
//
// 为什么这么做：HeroUI v3 的组件样式（packages/styles/components/*.css）全部
// 走 CSS 自定义属性，例如 `.button--primary { --button-bg: var(--accent) }`。
// NSH 没有 CSS 变量，但有 theme token：`nsh.json` 的 `theme.cssVars` 里每个
// 名字都是一个 token，Tailwind 类按名字取（`bg-accent`、`text-muted`），也能
// 用 `token("accent")` 在 Canvas 里取色。
//
// 因此本 kit 的做法是：把 HeroUI 的 `:root` / `.dark` 变量表（oklch + color-mix）
// **离线求值**成具体色值写进 `nsh.json`，再用 Tailwind 类逐一复刻组件的 CSS。
// 求值脚本见 `scripts/derive-theme.py`（上游改色时重跑即可）。
//
// 差异（逐条记入 COMPAT.md）：
// - 明暗两套各是一张表（HeroUI 在 CSS 里切变量）。NSH 的 token 自带 light/dark
//   两值，`bg-surface` 在两个外观下自动取各自的值，不用写 `dark:`。
// - HeroUI 用 `color-mix(in oklab, …)` 现算的派生色已在生成时算成静态色值。
// - 变量名与 token 名一致（去掉 `--`）；`--field-background` 直接命名成 `field`。
// - 阴影不是 token（NSH 的 theme 只放颜色/长度/字体），本文件按外观给两组常量。
//
// 本文件只放 TS 侧要用的**非 token**常量：HeroUI 里写死在 CSS 里的几何值与缓动。

import { colorScheme } from "nsh/device"

/** HeroUI `--radius` = 0.5rem = 8pt（对应 nsh.json 的 `radius`）。 */
export const RADIUS = 8

/**
 * HeroUI 的圆角阶梯全部由 `--radius` 派生（themes/shared/theme.css）：
 * `-sm = radius*0.5`、`-md = *0.75`、`-lg = *1`、`-xl = *1.5`、`-2xl = *2`、
 * `-3xl = *3`、`-4xl = *4`（单位 rem×16 = pt）。
 */
export const radius = {
  xs: RADIUS * 0.25,
  sm: RADIUS * 0.5,
  md: RADIUS * 0.75,
  lg: RADIUS * 1,
  xl: RADIUS * 1.5,
  "2xl": RADIUS * 2,
  "3xl": RADIUS * 3,
  "4xl": RADIUS * 4,
  /** `--field-radius = calc(var(--radius) * 1.5)`。 */
  field: RADIUS * 1.5,
} as const

/** HeroUI `--ease-*`（themes/shared/theme.css）。 */
export const ease = {
  smooth: "ease",
  out: "cubic-bezier(0.215,0.61,0.355,1)",
  "out-quart": "cubic-bezier(0.165,0.84,0.44,1)",
  "out-fluid": "cubic-bezier(0.32,0.72,0,1)",
  "in-out-quad": "cubic-bezier(0.455,0.03,0.515,0.955)",
} as const

/** `--disabled-opacity`。 */
export const DISABLED_OPACITY = 0.5

const LIGHT_SHADOW = {
  /** `--surface-shadow`：卡片与字段的默认投影。 */
  surface:
    "0 2px 4px 0 rgba(0,0,0,0.04), 0 1px 2px 0 rgba(0,0,0,0.06), 0 0 1px 0 rgba(0,0,0,0.06)",
  /** `--overlay-shadow`：浮层（菜单、弹层、工具栏）。 */
  overlay:
    "0 2px 8px 0 rgba(0,0,0,0.06), 0 -6px 12px 0 rgba(0,0,0,0.03), 0 14px 28px 0 rgba(0,0,0,0.08)",
} as const

const DARK_SHADOW = {
  /** 深色下 HeroUI 不要外投影，改成 1px 内描边。 */
  surface: "inset 0 0 0 0 transparent",
  overlay: "inset 0 0 1px 0 rgba(255,255,255,0.3)",
} as const

/** 当前外观下的一组阴影（响应系统明暗切换）。 */
export const shadow = () =>
  colorScheme() === "dark" ? DARK_SHADOW : LIGHT_SHADOW

/** 深色下是否用内描边代替投影（`--surface-shadow` / `--field-shadow`）。 */
export const isDark = () => colorScheme() === "dark"
