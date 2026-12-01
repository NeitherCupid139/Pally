// 玻璃材质的 TSX 兜底样式。
//
// 真玻璃只在苹果平台有（macOS `NSGlassEffectView` / iOS `UIGlassEffect`）；
// 这里用 NSH 支持的 `backdrop-filter` + 渐变 + 内阴影做静态近似，
// 不作为「原生材质」的替代承诺。

import type { ViewStyle } from "nsgo"
import { glassTokens, radii } from "./tokens"

export type GlassVariant = "regular" | "clear" | "dark"

export function glassStyle(variant: GlassVariant = "regular", radius: number = radii.lg): ViewStyle {
  const base: ViewStyle = {
    borderRadius: radius,
    backdropFilter: glassTokens.blur,
    boxShadow: `${glassTokens.inset}, ${glassTokens.ring}`,
  }

  switch (variant) {
    case "clear":
      return {
        ...base,
        backgroundImage: glassTokens.clearGradient,
        backgroundColor: "rgba(118,118,128,0.08)",
      }
    case "dark":
      return {
        ...base,
        backgroundImage: glassTokens.darkGradient,
        backgroundColor: "rgba(20,20,20,0.35)",
        boxShadow:
          "inset 0 1px 0.5px rgba(255,255,255,0.45), inset 0 0 0 0.5px rgba(255,255,255,0.18), 0 6px 16px -6px rgba(0,0,0,0.4)",
      }
    default:
      return {
        ...base,
        backgroundImage: glassTokens.gradient,
        backgroundColor: glassTokens.fill,
      }
  }
}
