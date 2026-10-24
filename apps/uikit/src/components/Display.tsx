// 展示类组件：Surface / Card / Alert / Chip / Badge / Avatar(+Group) /
// Separator / Kbd / Skeleton / Spinner / Link / Typography / ScrollShadow。
//
// 全部按 HeroUI v3 的组件 CSS 逐条复刻（packages/styles/components/*.css），
// 类名注释指向源文件里的选择器，便于对照。

import { Scroll, Text, View, type JSX } from "nsh"
import { token } from "nsh"
import type { StyleProp, ViewStyle } from "nsh"
import { Icon, SpinnerRing, type IconName } from "./Icon"
import { radius, shadow } from "../theme"
import { cn } from "../lib"

/* ── Surface ───────────────────────────────────────────────────────────────
 * surface.css：`.surface` 只是前景色；变体给底色与前景色成对。
 */
export type SurfaceVariant = "transparent" | "default" | "secondary" | "tertiary"

const SURFACE: Record<SurfaceVariant, { bg: string; fg: string }> = {
  transparent: { bg: "transparent", fg: "foreground" },
  default: { bg: "surface", fg: "surface-foreground" },
  secondary: { bg: "surface-secondary", fg: "surface-secondary-foreground" },
  tertiary: { bg: "surface-tertiary", fg: "surface-tertiary-foreground" },
}

export function Surface(props: {
  variant?: SurfaceVariant
  style?: StyleProp<ViewStyle>
  children?: JSX.Element
}) {
  const v = () => SURFACE[props.variant ?? "default"]
  const t = (n: string) => token(n as never)
  return (
    <View
      style={[
        {
          position: "relative",
          backgroundColor: v().bg === "transparent" ? "transparent" : t(v().bg),
        },
        props.style,
      ]}
    >
      {props.children}
    </View>
  )
}

/* ── Card ──────────────────────────────────────────────────────────────────
 * card.css：
 *   .card            relative flex flex-col gap-3 p-4 shadow-surface
 *                    border-radius: min(32px, var(--radius-3xl))
 *   .card__header    flex-col
 *   .card__title     text-sm leading-6 font-medium text-foreground
 *   .card__description text-sm leading-5 text-muted
 *   .card__content   flex-1 flex-col gap-1
 *   .card__footer    flex-row items-center
 *   .card--default   bg-surface / --secondary bg-surface-secondary / --tertiary …
 */
export type CardVariant = "transparent" | "default" | "secondary" | "tertiary"

const CARD_BG: Record<CardVariant, string> = {
  transparent: "transparent",
  default: "surface",
  secondary: "surface-secondary",
  tertiary: "surface-tertiary",
}

export function Card(props: {
  variant?: CardVariant
  /** 可点的时候给（HeroUI 里是把 Card 换成 `<a>` / 按钮）。 */
  onPress?: () => void
  style?: StyleProp<ViewStyle>
  children?: JSX.Element
}) {
  const t = (n: string) => token(n as never)
  const variant = () => props.variant ?? "default"
  return (
    <View
      onPress={props.onPress}
      role={props.onPress ? "button" : undefined}
      activeStyle={props.onPress ? { opacity: 0.9 } : undefined}
      style={[
        {
          position: "relative",
          flexDirection: "column",
          gap: 12,
          padding: 16,
          overflow: "visible",
          borderRadius: Math.min(32, radius["3xl"]),
          backgroundColor:
            variant() === "transparent" ? "transparent" : t(CARD_BG[variant()]),
          boxShadow: variant() === "transparent" ? undefined : shadow().surface,
        },
        props.style,
      ]}
    >
      {props.children}
    </View>
  )
}

export function CardHeader(props: { style?: StyleProp<ViewStyle>; children?: JSX.Element }) {
  return (
    <View style={[{ flexDirection: "column" }, props.style]}>{props.children}</View>
  )
}

export function CardTitle(props: { style?: StyleProp<ViewStyle>; children?: JSX.Element }) {
  return (
    <Text
      style={[
        {
          fontSize: 14,
          lineHeight: 24,
          fontWeight: "500",
          color: token("foreground"),
        },
        props.style,
      ]}
    >
      {props.children}
    </Text>
  )
}

export function CardDescription(props: { style?: StyleProp<ViewStyle>; children?: JSX.Element }) {
  return (
    <Text style={[{ fontSize: 14, lineHeight: 20, color: token("muted") }, props.style]}>
      {props.children}
    </Text>
  )
}

export function CardContent(props: { style?: StyleProp<ViewStyle>; children?: JSX.Element }) {
  return (
    <View style={[{ flex: 1, flexDirection: "column", gap: 4 }, props.style]}>
      {props.children}
    </View>
  )
}

export function CardFooter(props: { style?: StyleProp<ViewStyle>; children?: JSX.Element }) {
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: 8 }, props.style]}>
      {props.children}
    </View>
  )
}

/* ── Alert ─────────────────────────────────────────────────────────────────
 * alert.css：`flex w-full flex-row items-start gap-4 bg-surface px-4 py-3
 * shadow-surface`，圆角同上；变体只改图标与标题的颜色（`*-soft-foreground`）。
 */
export type AlertColor = "default" | "accent" | "success" | "warning" | "danger"

const ALERT_FG: Record<AlertColor, string> = {
  default: "foreground",
  accent: "accent-soft-foreground",
  success: "success-soft-foreground",
  warning: "warning-soft-foreground",
  danger: "danger-soft-foreground",
}

export function Alert(props: {
  color?: AlertColor
  /** 不给图标时按 color 选一个默认图标（HeroUI 的 `alert-default-icon`）。 */
  icon?: IconName
  title?: string
  description?: string
  /** 右上角或底部的操作（HeroUI 用组合子节点实现）。 */
  actions?: JSX.Element
  style?: StyleProp<ViewStyle>
}) {
  const t = (n: string) => token(n as never)
  const color = () => props.color ?? "default"
  const fg = () => t(ALERT_FG[color()])
  const glyph = (): IconName =>
    props.icon ??
    (color() === "success"
      ? "check-circle"
      : color() === "warning"
        ? "alert"
        : color() === "danger"
          ? "alert-circle"
          : color() === "accent"
            ? "info"
            : "info")
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 16,
          width: "100%",
          paddingHorizontal: 16,
          paddingVertical: 12,
          borderRadius: Math.min(32, radius["3xl"]),
          backgroundColor: t("surface"),
          boxShadow: shadow().surface,
        },
        props.style,
      ]}
    >
      <View style={{ padding: 4, alignItems: "center", justifyContent: "center" }}>
        <Icon name={glyph()} size={16} color={fg()} />
      </View>
      <View style={{ flex: 1, flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
        <If when={!!props.title}>
          <Text style={{ fontSize: 14, lineHeight: 24, fontWeight: "500", color: fg() }}>
            {props.title ?? ""}
          </Text>
        </If>
        <If when={!!props.description}>
          <Text style={{ fontSize: 14, color: t("muted") }}>{props.description ?? ""}</Text>
        </If>
        <If when={!!props.actions}>
          <View style={{ marginTop: 8, flexDirection: "row", gap: 8 }}>{props.actions}</View>
        </If>
      </View>
    </View>
  )
}

/* ── Chip ──────────────────────────────────────────────────────────────────
 * chip.css：`inline-flex w-fit shrink-0 items-center gap-0.5 rounded-2xl
 * px-2 py-0.5 text-xs leading-5 font-medium`；变体与颜色的**组合**决定底色
 * 与前景色（`.chip--primary.chip--accent` 这类复合选择器）。
 */
export type ChipColor = "default" | "accent" | "success" | "warning" | "danger"
export type ChipVariant = "primary" | "secondary" | "tertiary" | "soft"
export type ChipSize = "sm" | "md" | "lg"

const CHIP_SIZE: Record<ChipSize, { px: number; py: number; fontSize: number }> = {
  sm: { px: 4, py: 0, fontSize: 12 },
  md: { px: 8, py: 2, fontSize: 12 },
  lg: { px: 12, py: 4, fontSize: 14 },
}

/** 复合变体表：`[背景 token, 前景 token]`。 */
function chipColors(variant: ChipVariant, color: ChipColor): [string, string] {
  if (variant === "tertiary") {
    return ["transparent", color === "default" ? "default-foreground" : `${color}-soft-foreground`]
  }
  if (variant === "primary") {
    if (color === "default") return ["default", "default-foreground"]
    return [color, `${color}-foreground`]
  }
  if (variant === "soft") {
    if (color === "default") return ["default-soft", "default-soft-foreground"]
    return [`${color}-soft`, `${color}-soft-foreground`]
  }
  // secondary（默认）：底色 default，前景用 soft-foreground
  return ["default", color === "default" ? "default-foreground" : `${color}-soft-foreground`]
}

export function Chip(props: {
  color?: ChipColor
  variant?: ChipVariant
  size?: ChipSize
  /** 前缀图标（HeroUI 示例里常见 `<Check>` / `<Clock>`）。 */
  icon?: IconName
  /** 可删除时给（HeroUI 的 `onRemove`）。 */
  onRemove?: () => void
  style?: StyleProp<ViewStyle>
  children?: JSX.Element | string
}) {
  const t = (n: string) => token(n as never)
  const size = () => props.size ?? "md"
  const colors = () => chipColors(props.variant ?? "secondary", props.color ?? "default")
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 2,
          flexShrink: 0,
          alignSelf: "flex-start",
          paddingHorizontal: CHIP_SIZE[size()].px,
          paddingVertical: CHIP_SIZE[size()].py,
          borderRadius: radius["2xl"],
          backgroundColor: t(colors()[0]),
        },
        props.style,
      ]}
    >
      <If when={!!props.icon}>
        <View style={{ marginRight: 2 }}>
          <Icon
            name={props.icon ?? "info"}
            size={size() === "lg" ? 16 : 12}
            color={t(colors()[1])}
          />
        </View>
      </If>
      <Text
        style={{
          paddingHorizontal: 2,
          fontSize: CHIP_SIZE[size()].fontSize,
          lineHeight: size() === "lg" ? 20 : 18,
          fontWeight: "500",
          color: t(colors()[1]),
        }}
      >
        {props.children ?? ""}
      </Text>
      <If when={!!props.onRemove}>
        <View onPress={props.onRemove} role="button" style={{ marginLeft: 2, padding: 1 }}>
          <Icon name="x" size={size() === "lg" ? 14 : 12} color={t(colors()[1])} />
        </View>
      </If>
    </View>
  )
}

/* ── Badge ─────────────────────────────────────────────────────────────────
 * badge.css：`inline-flex shrink-0 items-center justify-center gap-0.5
 * font-medium` + `min-h-7 min-w-7 rounded-3xl text-xs`；`badge-anchor` 是
 * 角标定位的锚点（`--top-right` 等四角）。
 */
export type BadgeColor = "default" | "accent" | "success" | "warning" | "danger"
export type BadgeVariant = "primary" | "soft"
export type BadgeSize = "sm" | "md" | "lg"
export type BadgePlacement = "top-right" | "top-left" | "bottom-right" | "bottom-left"

const BADGE_SIZE: Record<BadgeSize, { min: number; fontSize: number; px: number }> = {
  sm: { min: 16, fontSize: 10, px: 4 },
  md: { min: 28, fontSize: 12, px: 4 },
  lg: { min: 32, fontSize: 14, px: 6 },
}

function badgeColors(variant: BadgeVariant, color: BadgeColor): [string, string] {
  if (variant === "soft") {
    if (color === "default") return ["default-soft", "default-soft-foreground"]
    return [`${color}-soft`, `${color}-soft-foreground`]
  }
  if (color === "default") return ["default", "default-foreground"]
  return [color, `${color}-foreground`]
}

export function Badge(props: {
  color?: BadgeColor
  variant?: BadgeVariant
  size?: BadgeSize
  style?: StyleProp<ViewStyle>
  children?: JSX.Element | string
}) {
  const t = (n: string) => token(n as never)
  const s = () => BADGE_SIZE[props.size ?? "md"]
  const c = () => badgeColors(props.variant ?? "primary", props.color ?? "default")
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 2,
          flexShrink: 0,
          minWidth: s().min,
          minHeight: s().min,
          paddingHorizontal: s().px,
          borderRadius: radius["3xl"],
          backgroundColor: t(c()[0]),
          borderWidth: 1,
          // CSS: `border: 1px solid var(--badge-border)`，其中 --badge-border = --background
          borderColor: t("background"),
        },
        props.style,
      ]}
    >
      <Text
        style={{
          fontSize: s().fontSize,
          lineHeight: s().fontSize * 1.34,
          fontWeight: "500",
          color: t(c()[1]),
        }}
      >
        {props.children ?? ""}
      </Text>
    </View>
  )
}

/** 把一个角标挂在任意元素的一个角上（`.badge-anchor` + `--top-right` 等）。 */
export function Badged(props: {
  placement?: BadgePlacement
  badge: JSX.Element
  children?: JSX.Element
}) {
  const placement = () => props.placement ?? "top-right"
  const pos = (): ViewStyle => {
    switch (placement()) {
      case "top-left":
        return { top: -6, left: -6 }
      case "bottom-right":
        return { bottom: -6, right: -6 }
      case "bottom-left":
        return { bottom: -6, left: -6 }
      default:
        return { top: -6, right: -6 }
    }
  }
  return (
    <View style={{ position: "relative", flexShrink: 0, alignSelf: "flex-start" }}>
      {props.children}
      <View style={[{ position: "absolute", zIndex: 1 }, pos()]}>{props.badge}</View>
    </View>
  )
}

/* ── Avatar / AvatarGroup ──────────────────────────────────────────────────
 * avatar.css：`relative flex size-10 shrink-0 items-center justify-center
 * overflow-hidden rounded-3xl bg-default`；`--sm` size-8 rounded-2xl，
 * `--lg` size-12 rounded-3xl；`--soft` 让 fallback 用 *-soft 底色。
 *
 * 差异（C-A1）：HeroUI 用 `<img>` 加载远程图；NSH 用 `<Image>`，图片来源要在
 * `capabilities.network.hosts` 里放行（本 kit 不联网，示例用首字母 fallback）。
 */
export type AvatarSize = "sm" | "md" | "lg"
export type AvatarColor = "default" | "accent" | "success" | "warning" | "danger"

const AVATAR_SIZE: Record<AvatarSize, number> = { sm: 32, md: 40, lg: 48 }

export function Avatar(props: {
  src?: string
  alt?: string
  /** Fallback 文字（HeroUI 的 `<Avatar.Fallback>`）；不给就用 `name` 的首字。 */
  fallback?: string
  /** 生成首字母用；也作为无障碍标签。 */
  name?: string
  size?: AvatarSize
  color?: AvatarColor
  /** `soft` 给 fallback 上色（`bg-*-soft` + `text-*-soft-foreground`）。 */
  variant?: "default" | "soft"
  /** 自定义 fallback 内容（比如一个图标）。 */
  children?: JSX.Element
  style?: StyleProp<ViewStyle>
}) {
  const t = (n: string) => token(n as never)
  const color = () => props.color ?? "default"
  const soft = () => (props.variant ?? "default") === "soft"
  const size = () => AVATAR_SIZE[props.size ?? "md"]
  const radiusOf = () => (props.size === "sm" ? radius["2xl"] : radius["3xl"])
  const initials = () => {
    if (props.fallback != null) return props.fallback
    const n = (props.name ?? "").trim()
    if (!n) return ""
    // 中文名取首字，英文取首字母（HeroUI 示例同款行为）
    return /[\u4e00-\u9fff]/.test(n[0]) ? n[0] : n.slice(0, 1).toUpperCase()
  }
  const fg = () => (soft() ? t(`${color()}-soft-foreground` as never) : t("default-foreground"))
  const bg = () => (soft() ? t(`${color()}-soft` as never) : t("default"))
  return (
    <View
      accessibilityLabel={props.alt ?? props.name}
      style={[
        {
          width: size(),
          height: size(),
          flexShrink: 0,
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          borderRadius: radiusOf(),
          backgroundColor: props.variant === "soft" ? t("surface") : t("default"),
        },
        props.style,
      ]}
    >
      <If
        when={!!props.children}
        else={
          <View
            style={{
              width: "100%",
              height: "100%",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: bg(),
            }}
          >
            <Text
              style={{
                fontSize: props.size === "sm" ? 12 : props.size === "lg" ? 16 : 14,
                fontWeight: "500",
                color: fg(),
              }}
            >
              {initials()}
            </Text>
          </View>
        }
      >
        {props.children}
      </If>
    </View>
  )
}

/**
 * avatar-group.css：非 grid 时相邻头像左移 0.5rem 叠起来，`--ring` 再给每个
 * 头像套一圈背景色描边（`box-shadow: 0 0 0 2px var(--background)`）。
 */
export function AvatarGroup(props: {
  /** `stack`（默认，重叠）或 `grid`（`flex-wrap gap-3`）。 */
  layout?: "stack" | "grid"
  /** 叠放时给每个头像加背景描边（`.avatar-group--ring`）。 */
  ring?: boolean
  /** 溢出计数：超出 `max` 的部分显示成 `+N` 头像。 */
  max?: number
  style?: StyleProp<ViewStyle>
  children?: JSX.Element
}) {
  const t = (n: string) => token(n as never)
  const grid = () => (props.layout ?? "stack") === "grid"
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          flexWrap: grid() ? "wrap" : "nowrap",
          gap: grid() ? 12 : 0,
        },
        props.style,
      ]}
    >
      {props.children}
    </View>
  )
}

/** 叠放用的负间距包装：`margin-inline-start: calc(-1 * 0.5rem)`。 */
export function AvatarGroupItem(props: {
  /** 不是第一个就左移重叠。 */
  overlap?: boolean
  /** `--ring`：背景色描边。 */
  ring?: boolean
  children?: JSX.Element
}) {
  const t = (n: string) => token(n as never)
  return (
    <View
      style={{
        marginLeft: props.overlap ? -8 : 0,
        position: "relative",
        boxShadow: props.ring ? `0 0 0 2px ${t("background")}` : undefined,
        borderRadius: 999,
      }}
    >
      {props.children}
    </View>
  )
}

/* ── Separator ─────────────────────────────────────────────────────────────
 * separator.css：`.separator` = `h-px w-full bg-separator`；`--vertical` =
 * `h-auto min-h-2 w-px self-stretch`；`--secondary` / `--tertiary` 换色。
 */
export type SeparatorVariant = "default" | "secondary" | "tertiary"

export function Separator(props: {
  orientation?: "horizontal" | "vertical"
  variant?: SeparatorVariant
  style?: StyleProp<ViewStyle>
}) {
  const t = (n: string) => token(n as never)
  const vertical = () => (props.orientation ?? "horizontal") === "vertical"
  return (
    <View
      style={[
        {
          flexShrink: 0,
          backgroundColor: t(`separator${props.variant && props.variant !== "default" ? `-${props.variant}` : ""}` as never),
          height: vertical() ? "auto" : 1,
          width: vertical() ? 1 : "100%",
          minHeight: vertical() ? 8 : undefined,
          alignSelf: vertical() ? "stretch" : undefined,
        },
        props.style,
      ]}
    />
  )
}

/* ── Kbd ───────────────────────────────────────────────────────────────────
 * kbd.css：`inline-flex h-6 items-center space-x-0.5 rounded-lg bg-default
 * px-2 text-center font-sans text-sm font-medium whitespace-nowrap text-muted`
 * 且 `word-spacing: -0.25rem`。
 */
export function Kbd(props: {
  /** `light`：透明底（`.kbd--light`）。 */
  variant?: "default" | "light"
  children?: JSX.Element | string
}) {
  const t = (n: string) => token(n as never)
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        height: 24,
        paddingHorizontal: 8,
        borderRadius: radius.lg,
        backgroundColor: props.variant === "light" ? "transparent" : t("default"),
        gap: 2,
      }}
    >
      <Text
        style={{
          fontSize: 14,
          fontWeight: "500",
          color: t("muted"),
          // CSS 用 word-spacing 把 ⌘ 与字母收紧
          letterSpacing: 0.5,
        }}
      >
        {props.children ?? ""}
      </Text>
    </View>
  )
}

/* ── Skeleton ──────────────────────────────────────────────────────────────
 * skeleton.css：`pointer-events-none relative overflow-hidden rounded-sm
 * bg-surface-tertiary`，`--shimmer` 用 `animate-skeleton` 扫一条高光。
 *
 * 差异（C-S1）：NSH 的内置 keyframe 只有 spin/ping/pulse/bounce，没有
 * shimmer 的 translateX 关键帧，这里用 `pulse` 近似（记录在 COMPAT）。
 */
export function Skeleton(props: {
  /** 覆盖圆角（HeroUI 里作为 className 传）。 */
  rounded?: number
  style?: StyleProp<ViewStyle>
  children?: JSX.Element
}) {
  const t = (n: string) => token(n as never)
  return (
    <View
      pointerEvents="none"
      style={[
        {
          position: "relative",
          overflow: "hidden",
          borderRadius: props.rounded ?? radius.sm,
          backgroundColor: t("surface-tertiary"),
          animationName: "pulse",
          animationDuration: "2s",
          animationIterationCount: "infinite",
          animationTimingFunction: "linear",
        },
        props.style,
      ]}
    >
      {props.children}
    </View>
  )
}

/* ── Spinner ───────────────────────────────────────────────────────────────
 * spinner.css：`size-6 animate-spin-fast`；`--sm` size-4 / `--lg` size-8 /
 * `--xl` size-10；颜色 `--accent` / `--danger` / `--success` / `--warning`。
 */
export type SpinnerSize = "sm" | "md" | "lg" | "xl"
export type SpinnerColor = "current" | "accent" | "danger" | "success" | "warning"

const SPINNER_SIZE: Record<SpinnerSize, number> = { sm: 16, md: 24, lg: 32, xl: 40 }

export function Spinner(props: { size?: SpinnerSize; color?: SpinnerColor; style?: StyleProp<ViewStyle> }) {
  const t = (n: string) => token(n as never)
  const c = () => {
    const name = props.color ?? "current"
    return name === "current" ? t("foreground") : t(name as never)
  }
  return (
    <View pointerEvents="none" style={[{ flexShrink: 0 }, props.style]}>
      <SpinnerRing size={SPINNER_SIZE[props.size ?? "md"]} color={c()} strokeWidth={2.5} />
    </View>
  )
}

/* ── Link ──────────────────────────────────────────────────────────────────
 * link.css：`inline-flex items-center rounded-xl font-medium text-link
 * decoration-separator-tertiary underline-offset-4`；hover/按下才出现下划线。
 * `.link__icon` 是右侧的小箭头（`size-[0.75em]`，默认 60% 不透明）。
 */
export function Link(props: {
  onPress?: () => void
  /** 右侧箭头（HeroUI 的 `Link.Icon`，示例里很常见）。 */
  showIcon?: boolean
  /** 不可用（`aria-disabled`）。 */
  disabled?: boolean
  style?: StyleProp<ViewStyle>
  children?: JSX.Element | string
}) {
  const t = (n: string) => token(n as never)
  return (
    <View
      onPress={props.disabled ? undefined : props.onPress}
      role="link"
      disabled={props.disabled}
      hoverStyle={{ opacity: 0.75 }}
      activeStyle={{ opacity: 0.6 }}
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 2,
          alignSelf: "flex-start",
          borderRadius: radius.xl,
          opacity: props.disabled ? 0.5 : 1,
        },
        props.style,
      ]}
    >
      <Text
        style={{
          fontSize: 14,
          fontWeight: "500",
          color: t("link"),
          textDecorationLine: "underline",
          textDecorationColor: t("separator-tertiary"),
          textDecorationStyle: "solid",
          textUnderlineOffset: 4,
        }}
      >
        {props.children ?? ""}
      </Text>
      <If when={!!props.showIcon}>
        <View style={{ marginLeft: 4 }}>
          <Icon name="arrow-up-right" size={12} color={t("link")} />
        </View>
      </If>
    </View>
  )
}

/* ── Typography ────────────────────────────────────────────────────────────
 * typography.css：`.typography` 只管前景色；`typography-prose h1..h6/p/ul…`
 * 给一组排版权重与字号。NSH 里用组件名表达语义（Heading / Text / Code）。
 */
export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6

const HEADING: Record<HeadingLevel, { size: number; lineHeight: number }> = {
  1: { size: 36, lineHeight: 40 },
  2: { size: 30, lineHeight: 36 },
  3: { size: 24, lineHeight: 32 },
  4: { size: 20, lineHeight: 28 },
  5: { size: 18, lineHeight: 28 },
  6: { size: 16, lineHeight: 24 },
}

export function Heading(props: { level?: HeadingLevel; style?: StyleProp<ViewStyle>; children?: JSX.Element | string }) {
  const t = (n: string) => token(n as never)
  const h = () => HEADING[props.level ?? 1]
  return (
    <Text
      role="header"
      style={[
        {
          fontSize: h().size,
          lineHeight: h().lineHeight,
          fontWeight: "600",
          letterSpacing: -0.4,
          color: t("foreground"),
        },
        props.style,
      ]}
    >
      {props.children ?? ""}
    </Text>
  )
}

/** 正文段落：`text-sm leading-6 text-foreground`（HeroUI prose 的 `p`）。 */
export function Paragraph(props: { muted?: boolean; style?: StyleProp<ViewStyle>; children?: JSX.Element | string }) {
  const t = (n: string) => token(n as never)
  return (
    <Text
      style={[
        { fontSize: 14, lineHeight: 24, color: props.muted ? t("muted") : t("foreground") },
        props.style,
      ]}
    >
      {props.children ?? ""}
    </Text>
  )
}

/** 行内代码（prose 的 `code`）：等宽字体、`bg-default` 底色、小圆角。 */
export function Code(props: { children?: JSX.Element | string }) {
  const t = (n: string) => token(n as never)
  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: radius.md,
        backgroundColor: t("default"),
      }}
    >
      <Text style={{ fontSize: 13, color: t("foreground") }}>{props.children ?? ""}</Text>
    </View>
  )
}

/* ── ScrollShadow ──────────────────────────────────────────────────────────
 * scroll-shadow.css 用 scroll-driven animation 在溢出边缘画渐变阴影。
 * NSH 的 Scroll 没有滚动进度驱动的样式；这里用两条**常驻**的柔和渐变贴在
 * 上下边缘（COMPAT C-SS1：不随滚动位置淡入淡出）。
 */
export function ScrollShadow(props: {
  height?: number
  style?: StyleProp<ViewStyle>
  children?: JSX.Element
}) {
  const t = (n: string) => token(n as never)
  return (
    <View style={[{ position: "relative", overflow: "hidden" }, props.style]}>
      <Scroll style={{ height: props.height, flexGrow: props.height ? 0 : 1 }}>
        <View style={{ paddingVertical: 12 }}>{props.children}</View>
      </Scroll>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          height: 24,
          backgroundImage: `linear-gradient(to bottom, ${t("background")}, transparent)`,
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 24,
          backgroundImage: `linear-gradient(to top, ${t("background")}, transparent)`,
        }}
      />
    </View>
  )
}

/* ── CloseButton ───────────────────────────────────────────────────────────
 * close-button.css：`.close-button` 是 24pt 方块（`h-6 w-6`），图标 16pt；
 * `--default` 变体给 default 底 + muted 字，按下缩到 0.93。
 */
export function CloseButton(props: {
  /** `default` 才有底色；不给就是纯图标。 */
  variant?: "plain" | "default"
  /** 进行中：不接收按下（`[data-pending]`）。 */
  disabled?: boolean
  onPress?: () => void
  accessibilityLabel?: string
  style?: StyleProp<ViewStyle>
}) {
  const t = (n: string) => token(n as never)
  return (
    <View
      onPress={props.onPress}
      role="button"
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel ?? "关闭"}
      activeStyle={{ transform: [{ scale: 0.93 }] }}
      style={[
        {
          width: 24,
          height: 24,
          flexShrink: 0,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: radius.lg,
          backgroundColor: props.variant === "default" ? t("default") : "transparent",
          opacity: props.disabled ? 0.5 : 1,
        },
        props.style,
      ]}
    >
      <Icon name="x" size={16} color={t("muted")} />
    </View>
  )
}

/* ── ErrorMessage ──────────────────────────────────────────────────────────
 * error-message.css：`text-xs text-danger`，高度可动画（HeroUI 用它做出现/收起）。
 */
export function ErrorMessage(props: { children?: JSX.Element | string; style?: StyleProp<ViewStyle> }) {
  const t = (n: string) => token(n as never)
  return (
    <Text style={[{ fontSize: 12, color: t("danger") }, props.style]}>
      {props.children ?? ""}
    </Text>
  )
}
