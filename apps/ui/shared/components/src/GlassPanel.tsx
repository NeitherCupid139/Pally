// Layer 3 · GlassPanel —— 玻璃容器（面板 / 卡片 / 浮层内容）。
// 原生材质由 GlassSurface 负责，内容按普通 TSX 布局叠在上面。

import { View, type JSX } from "nsgo"
import { type GlassVariant } from "./glass"
import { GlassSurface } from "./GlassSurface"
import { radii, space } from "./tokens"

export interface GlassPanelProps {
  radius?: number
  variant?: GlassVariant
  padding?: number
  gap?: number
  style?: import("nsgo").ViewStyle
  children: JSX.Element | JSX.Element[]
}

export function GlassPanel(props: GlassPanelProps) {
  const radius = () => props.radius ?? radii.xl
  return (
    <View style={{ position: "relative", borderRadius: radius(), overflow: "hidden", ...props.style }}>
      <GlassSurface radius={radius()} variant={props.variant} />
      <View style={{ padding: props.padding ?? space.x4, gap: props.gap ?? space.x3 }}>
        {props.children}
      </View>
    </View>
  )
}
