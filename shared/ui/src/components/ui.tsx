// ui.tsx —— 与 apps/design/src/components/ui.tsx 一一对应。
//
// 差异（已记入 COMPAT.md）：
// - `<span>`/`<div>` → `View`/`Text`；`hover:` 类 → `active:opacity-*`（NSH 无 hover 伪类）。
// - `.glass`（index.css）→ theme.ts 的内联等价样式。

import { Text, View, type JSX } from "nsh"
import { cn } from "../lib"
import { TONES, glass, glassDark, glassPressed, glassSheen } from "../theme"
import { Icon } from "./Icon"

export type Tone = "amber" | "green" | "gray" | "blue" | "purple"

export function Pill({
  tone,
  pulse,
  children,
}: {
  tone: Tone
  pulse?: boolean
  children: JSX.Element | string
}) {
  const t = TONES[tone]
  return (
    <View
      style={{
        height: 26,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        borderRadius: 999,
        paddingHorizontal: 10,
        backgroundColor: t.bg,
      }}
    >
      <View style={{ width: 6, height: 6, position: "relative" }}>
        {pulse && (
          <View
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              right: 0,
              bottom: 0,
              borderRadius: 999,
              backgroundColor: t.dot,
              opacity: 0.6,
              animationName: "ping",
              animationDuration: "1s",
              animationIterationCount: "infinite",
            }}
          />
        )}
        <View
          style={{ width: 6, height: 6, borderRadius: 999, backgroundColor: t.dot }}
        />
      </View>
      <Text style={{ color: t.fg, fontSize: 13, fontWeight: "500" }}>
        {children}
      </Text>
    </View>
  )
}

export function Card({
  children,
  style,
}: {
  children: JSX.Element | JSX.Element[]
  style?: import("nsh").ViewStyle
}) {
  return (
    <View
      style={{
        width: "100%",
        maxWidth: 600,
        borderRadius: 24,
        backgroundColor: "#F4F4F1",
        padding: 16,
        ...style,
      }}
    >
      {children}
    </View>
  )
}

export function Btn({
  variant = "primary",
  onClick,
  children,
  style,
  disabled,
}: {
  variant?: "primary" | "secondary"
  onClick?: () => void
  children: JSX.Element | string
  style?: import("nsh").ViewStyle
  disabled?: boolean
}) {
  return (
    <View
      onPress={onClick}
      accessibilityRole="button"
      style={{
        height: 40,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        borderRadius: 999,
        paddingHorizontal: 18,
        opacity: disabled ? 0.4 : 1,
        backgroundColor: variant === "primary" ? "#141414" : "#fff",
        boxShadow:
          variant === "secondary" ? "inset 0 0 0 1px rgba(0,0,0,.09)" : undefined,
        ...style,
      }}
    >
      <Text
        style={{
          color: variant === "primary" ? "#fff" : "#141414",
          fontSize: 15,
          fontWeight: "500",
        }}
      >
        {children}
      </Text>
    </View>
  )
}

export function Resolved({
  icon,
  children,
}: {
  icon?: JSX.Element
  children: JSX.Element | string
}) {
  return (
    <View
      style={{
        marginTop: 12,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
      }}
    >
      {icon ?? <Icon name="check" size={15} strokeWidth={2.2} color="#22A355" />}
      <Text style={{ fontSize: 13.5, color: "rgba(0,0,0,0.5)" }}>{children}</Text>
    </View>
  )
}

/**
 * Liquid-glass 控件（设计稿的 `GlassButton`）。
 * 造型来自 theme.ts 的 `glass` 样式（对应 index.css 的 `.glass`）。
 */
export function GlassButton({
  label,
  text,
  onClick,
  size = 40,
  dark,
  badge,
  pressed,
  style,
  children,
}: {
  label: string
  text?: string
  onClick?: () => void
  size?: number
  dark?: boolean
  badge?: boolean
  pressed?: boolean
  style?: import("nsh").ViewStyle
  children: JSX.Element
}) {
  return (
    <View
      onPress={onClick}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        borderRadius: 999,
        ...glass,
        ...(dark ? glassDark : null),
        ...(pressed ? glassPressed : null),
        ...(text ? { height: size, minWidth: size, paddingHorizontal: 14 } : { width: size, height: size }),
        ...style,
      }}
    >
      {/* `.glass::before` 的径向高光 */}
      <View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          borderRadius: 999,
          ...glassSheen,
        }}
      />
      {children}
      {text && (
        <Text
          style={{
            fontSize: 14,
            fontWeight: "500",
            letterSpacing: -0.14,
            color: dark ? "#fff" : "rgba(0,0,0,0.75)",
          }}
        >
          {text}
        </Text>
      )}
      {badge && (
        <View
          style={{
            position: "absolute",
            right: 2,
            top: 2,
            width: 10,
            height: 10,
            borderRadius: 999,
            backgroundColor: "#22A355",
            borderWidth: 2,
            borderColor: "#fff",
          }}
        />
      )}
    </View>
  )
}

export { cn }