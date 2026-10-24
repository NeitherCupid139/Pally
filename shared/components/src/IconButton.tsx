// Layer 3 · IconButton —— 圆形/方形的图标按钮。行为在 `nsh/base` 的 Button。
// 目前只有 TSX 路径（图标由调用方给 JSX；原生侧留待 SF Symbol 映射）。

import { type JSX } from "nsh"
import { Button as BaseButton } from "nsh/base"
import { colors, radii } from "./tokens"

export interface IconButtonProps {
  /** 无障碍标签（图标按钮必须有）。 */
  label: string
  onPress?: () => void
  disabled?: boolean
  size?: number
  variant?: "plain" | "filled"
  style?: import("nsh").ViewStyle
  children: JSX.Element
}

export function IconButton(props: IconButtonProps) {
  return (
    <BaseButton
      disabled={props.disabled}
      onPress={props.onPress}
      accessibilityLabel={props.label}
      style={{
        width: props.size ?? 40,
        height: props.size ?? 40,
        borderRadius: radii.pill,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: props.variant === "filled" ? colors.fill : "transparent",
        opacity: props.disabled ? 0.4 : 1,
        ...props.style,
      }}
    >
      {props.children}
    </BaseButton>
  )
}
