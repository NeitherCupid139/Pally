// Layer 3 · GlassBar —— 悬浮玻璃条（顶部 / 底部 / 浮动动作条）。

import { View, type JSX } from "nsgo"
import { type GlassVariant } from "./glass"
import { GlassSurface } from "./GlassSurface"
import { layout, radii, space } from "./tokens"

export interface GlassBarProps {
  height?: number
  radius?: number
  padding?: number
  gap?: number
  variant?: GlassVariant
  style?: import("nsgo").ViewStyle
  children: JSX.Element | JSX.Element[]
}

export function GlassBar(props: GlassBarProps) {
  const radius = () => props.radius ?? radii.pill
  return (
    <View
      style={{
        position: "relative",
        height: props.height ?? layout.barHeight,
        borderRadius: radius(),
        overflow: "hidden",
        ...props.style,
      }}
    >
      <GlassSurface radius={radius()} variant={props.variant} />
      <View
        style={{
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          gap: props.gap ?? space.x2,
          paddingHorizontal: props.padding ?? space.x2,
        }}
      >
        {props.children}
      </View>
    </View>
  )
}
