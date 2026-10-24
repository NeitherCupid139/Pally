// Layer 3 · Card —— 分组容器（白底、细边、大圆角）。

import { View, type JSX } from "nsh"
import { colors, radii, space } from "./tokens"

export interface CardProps {
  style?: import("nsh").ViewStyle
  children: JSX.Element | JSX.Element[]
}

export function Card(props: CardProps) {
  return (
    <View
      style={{
        backgroundColor: colors.background,
        borderRadius: radii.xl,
        borderWidth: 1,
        borderColor: colors.separator,
        padding: space.x4,
        ...props.style,
      }}
    >
      {props.children}
    </View>
  )
}
