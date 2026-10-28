// ui.tsx —— 通用小控件：Pill / Card / Btn / Resolved。
//
// 自 2026-10-26 起全部落在**组件画廊的 Kit 套件**上（`apps/gallery/src/kit-*`，
// 视觉对照 HeroUI v3）：本文件只是主 app 的适配层——页面 API 不变，实现全在 Kit。
// 平台差异编号见 COMPAT.md。

import { Text, View, type JSX } from "nsh"
import { StyledButton } from "../../../../apps/gallery/src/kit"
import { Card as KitCard, Chip } from "../../../../apps/gallery/src/kit-display"
import { Icons } from "../../../components/src/Icons"

export type Tone = "amber" | "green" | "gray" | "blue" | "purple"

/** app 色调 → Kit Chip 色档（Kit 无 purple，并入 accent）。 */
const CHIP_TONE: Record<Tone, "accent" | "success" | "warning" | "danger" | "default"> = {
  amber: "warning",
  green: "success",
  gray: "default",
  blue: "accent",
  purple: "accent",
}

export function Pill(props: {
  tone: Tone
  pulse?: boolean
  children: JSX.Element | string
}) {
  return (
    <Chip color={CHIP_TONE[props.tone]}>
      {typeof props.children === "string" ? props.children : ""}
    </Chip>
  )
}

export function Card(props: {
  children: JSX.Element | JSX.Element[]
  style?: import("nsh").ViewStyle
}) {
  return (
    <KitCard style={{ maxWidth: 600, width: "100%", ...props.style }}>
      {props.children}
    </KitCard>
  )
}

/** JSX children → 纯文本（StyledButton 只收 label 字符串）。 */
function flatText(node: JSX.Element | string | (JSX.Element | string)[]): string {
  if (typeof node === "string") return node
  if (typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(flatText).join("")
  return ""
}

export function Btn(props: {
  variant?: "primary" | "secondary"
  onClick?: () => void
  children: JSX.Element | string
  style?: import("nsh").ViewStyle
  disabled?: boolean
}) {
  const button = (
    <StyledButton
      label={flatText(props.children)}
      variant={props.variant === "secondary" ? 2 : 0}
      size="lg"
      onPress={props.onClick}
      disabled={props.disabled}
    />
  )
  if (props.style) {
    return <View style={props.style}>{button}</View>
  }
  return button
}

export function Resolved(props: {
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
      {props.icon ?? <Icons name="check" size={15} strokeWidth={2.2} color="#22A355" />}
      <Text style={{ fontSize: 13.5, color: "rgba(0,0,0,0.5)" }}>{props.children}</Text>
    </View>
  )
}

