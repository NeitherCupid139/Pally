// Layer 3 · Toast —— 浮层提示条（信息 / 成功 / 错误）。纯展示，显隐由调用方控制。

import { Text, View, type JSX } from "nsh"
import { colors, font, radii, space } from "./tokens"

export type ToastTone = "info" | "success" | "error"

export interface ToastProps {
  tone?: ToastTone
  children: JSX.Element | string
}

const dotOf: Record<ToastTone, string> = {
  info: colors.accent,
  success: colors.success,
  error: colors.destructive,
}

export function Toast(props: ToastProps) {
  const tone = () => props.tone ?? "info"
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: space.x2,
        borderRadius: radii.lg,
        paddingHorizontal: space.x4,
        paddingVertical: space.x3,
        backgroundColor: "#1C1C1E",
      }}
    >
      <View style={{ width: 8, height: 8, borderRadius: radii.pill, backgroundColor: dotOf[tone()] }} />
      <Text style={{ fontSize: font.callout, color: "#FFFFFF" }}>{props.children}</Text>
    </View>
  )
}
