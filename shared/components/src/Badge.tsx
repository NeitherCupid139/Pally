// Layer 3 · Badge —— 小标签（状态、计数、分类）。纯展示。

import { Text, View, type JSX } from "nsh"
import { colors, font, radii, space } from "./tokens"

export type BadgeTone = "accent" | "success" | "neutral" | "destructive"

export interface BadgeProps {
  tone?: BadgeTone
  children: JSX.Element | string
}

const backgroundOf: Record<BadgeTone, string> = {
  accent: "rgba(10,132,255,0.12)",
  success: "rgba(52,199,89,0.14)",
  neutral: colors.fill,
  destructive: "rgba(255,59,48,0.12)",
}

const foregroundOf: Record<BadgeTone, string> = {
  accent: colors.accent,
  success: colors.success,
  neutral: colors.secondaryLabel,
  destructive: colors.destructive,
}

export function Badge(props: BadgeProps) {
  const tone = () => props.tone ?? "accent"
  return (
    <View
      style={{
        height: 24,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        borderRadius: radii.pill,
        paddingHorizontal: space.x2,
        backgroundColor: backgroundOf[tone()],
      }}
    >
      <Text style={{ fontSize: font.caption, fontWeight: "600", color: foregroundOf[tone()] }}>
        {props.children}
      </Text>
    </View>
  )
}
