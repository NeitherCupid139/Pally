// Layer 3 的统一外观来源：Apple 风格的取色 / 圆角 / 间距 / 字号。
//
// 只放「数值与颜色」，不放组件逻辑。原生侧（iOS / macOS 的 SwiftUI）按同一
// 组数值实现，保证「原生画出来的」和「TSX 兜底画出来的」看起来是同一套皮肤。
// 深色外观暂未开（Pally 目前锁浅色），预留 `dark` 出口。

export const colors = {
  label: "#141414",
  secondaryLabel: "rgba(0,0,0,0.55)",
  tertiaryLabel: "rgba(0,0,0,0.35)",
  separator: "rgba(0,0,0,0.10)",
  background: "#FFFFFF",
  secondaryBackground: "#F4F4F1",
  fill: "rgba(120,120,128,0.12)",
  fillStrong: "rgba(120,120,128,0.20)",
  accent: "#0A84FF",
  destructive: "#FF3B30",
  success: "#22A355",
  onAccent: "#FFFFFF",
} as const

export const radii = {
  sm: 8,
  md: 10,
  lg: 14,
  xl: 20,
  pill: 999,
} as const

export const space = {
  x1: 4,
  x2: 8,
  x3: 12,
  x4: 16,
  x5: 20,
  x6: 24,
  x8: 32,
} as const

export const font = {
  caption: 12,
  callout: 14,
  body: 15,
  headline: 17,
  title: 22,
} as const
