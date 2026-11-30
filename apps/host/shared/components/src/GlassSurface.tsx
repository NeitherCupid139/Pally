// Layer 3 · GlassSurface —— 玻璃材质底。
//
// 宿主注册了 `PallyGlassSurface` 时用原生材质（macOS `NSGlassEffectView` /
// iOS `UIGlassEffect`）；否则用 `backdrop-filter` 的 TSX 近似。
// 它是**铺在内容后面的一层**（absolute fill），本身不承载 children。

import { View } from "nsgo"
import { glassStyle, type GlassVariant } from "./glass"
import { NativeGlassSurface, hasNative } from "./native"
import { radii } from "./tokens"

export interface GlassSurfaceProps {
  radius?: number
  variant?: GlassVariant
  style?: import("nsgo").ViewStyle
}

const fill: import("nsgo").ViewStyle = {
  position: "absolute",
  left: 0,
  top: 0,
  right: 0,
  bottom: 0,
}

export function GlassSurface(props: GlassSurfaceProps) {
  const radius = () => props.radius ?? radii.lg
  const variant = () => props.variant ?? "regular"

  const fallback = <View style={{ ...fill, ...glassStyle(variant(), radius()), ...props.style }} />

  return (
    <If when={hasNative("PallyGlassSurface")} else={fallback}>
      <NativeGlassSurface
        radius={radius()}
        variant={variant()}
        style={{ ...fill, ...props.style }}
      />
    </If>
  )
}
