// Button —— 复刻 HeroUI v3 的 Button（packages/styles/components/button.css）。
//
// CSS 里按钮的颜色全部来自自定义属性（`--button-bg` / `--button-fg`），在 NSH
// 里换成一张变体表：每个 variant 给出底色、按下色与前景色，逐条对应 CSS 里
// 同名变量的赋值。几何、尺寸档与过渡照抄。
//
// 与 HeroUI 的差异（COMPAT C-B*）：
// - HeroUI 的 `md:h-9`（桌面更矮）用 NSH 的 `md:` 类复刻；触摸屏保持 h-10。
// - CSS 的 `:active { transform: scale(.97) }` → NSH 的 `activeStyle`（原生按下态，
//   不回到 JS）。`md:` 下的缩放差统一取 0.97（C-B2）。
// - `render` / render-prop children（HeroUI 的 React 专有能力）不复刻。

import { Button as BaseButton } from "nsh/base"
import { Text, View, type JSX } from "nsh"
import { token } from "nsh"
import type { StyleProp, ViewStyle } from "nsh"
import { Icon, SpinnerRing, type IconName } from "./Icon"
import { DISABLED_OPACITY, ease, radius } from "../theme"

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "tertiary"
  | "outline"
  | "ghost"
  | "danger"
  | "danger-soft"

export type ButtonSize = "sm" | "md" | "lg"

/** `heroccs/button.css` 的变体表：**底色 / 按下色 / 前景色**；`fg` 为 `null` 即 `currentColor`。 */
const VARIANTS: Record<
  ButtonVariant,
  { bg: string; bgHover: string; fg: string | null; border?: string }
> = {
  primary: { bg: "accent", bgHover: "accent-hover", fg: "accent-foreground" },
  secondary: { bg: "default", bgHover: "default-hover", fg: "accent-soft-foreground" },
  tertiary: { bg: "default", bgHover: "default-hover", fg: null },
  outline: { bg: "transparent", bgHover: "default", fg: "default-foreground", border: "border" },
  ghost: { bg: "transparent", bgHover: "default", fg: "default-foreground" },
  danger: { bg: "danger", bgHover: "danger-hover", fg: "danger-foreground" },
  "danger-soft": {
    bg: "danger-soft",
    bgHover: "danger-soft-hover",
    fg: "danger-soft-foreground",
  },
}

/** 尺寸表（`.button` / `--sm` / `--lg`；触摸屏各高一档）。 */
const SIZES: Record<ButtonSize, { height: number; px: number; fontSize: number; scale: number }> = {
  sm: { height: 36, px: 12, fontSize: 14, scale: 0.98 },
  md: { height: 40, px: 16, fontSize: 14, scale: 0.97 },
  lg: { height: 44, px: 16, fontSize: 16, scale: 0.96 },
}

/** 图标尺寸（CSS 的 `size-5 md:size-4`，即触摸 20、桌面 16）。 */
const ICON_SIZES: Record<ButtonSize, number> = { sm: 16, md: 20, lg: 20 }

/** token 名 → 颜色值；`transparent` 直接透明，`null` 交给父级（undefined）。 */
export const tokenColor = (name: string | null | undefined) =>
  name == null ? undefined : name === "transparent" ? "transparent" : token(name as never)

/** 变体的前景色（图标与文字复用）。 */
export const variantForeground = (variant: ButtonVariant) =>
  tokenColor(VARIANTS[variant].fg) ?? token("foreground")

/** 变体的底色（对照组、示例块复用）。 */
export const variantBackground = (variant: ButtonVariant) =>
  tokenColor(VARIANTS[variant].bg) ?? "transparent"

export interface ButtonOwnProps {
  variant?: ButtonVariant
  size?: ButtonSize
  /** 占满容器宽度（`.button--full-width`）。 */
  fullWidth?: boolean
  /** 只有图标：正方形、内边距 0（`.button--icon-only`）。 */
  isIconOnly?: boolean
  /** 不可用：不透明度降到 `--disabled-opacity`，不接收按下。 */
  isDisabled?: boolean
  /** 进行中：内容换成转圈，不接收按下（`[data-pending]`）。 */
  isPending?: boolean
  onPress?: () => void
  accessibilityLabel?: string
  children?: JSX.Element
}

export type ButtonComponentProps = ButtonOwnProps & {
  /** 额外样式（HeroUI 的 className + style）。 */
  style?: StyleProp<ViewStyle>
}

/**
 * HeroUI 的 Button。
 *
 * ```tsx
 * <Button variant="primary" onPress={save}>保存</Button>
 * <Button variant="ghost" isIconOnly accessibilityLabel="关闭"><Icon name="x" /></Button>
 * ```
 */
export function Button(props: ButtonComponentProps) {
  const variant = () => props.variant ?? "primary"
  const size = () => props.size ?? "md"
  const v = () => VARIANTS[variant()]
  const s = () => SIZES[size()]
  const blocked = () => !!props.isDisabled || !!props.isPending

  const shell = (): ViewStyle => ({
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: s().height,
    width: props.fullWidth ? "100%" : props.isIconOnly ? s().height : undefined,
    paddingHorizontal: props.isIconOnly ? 0 : s().px,
    borderRadius: radius["3xl"],
    backgroundColor: tokenColor(v().bg),
    borderWidth: v().border ? 1 : 0,
    borderColor: tokenColor(v().border),
    opacity: props.isDisabled ? DISABLED_OPACITY : 1,
    transitionDuration: 250,
    transitionTimingFunction: ease.smooth,
  })

  // CSS 的 `:active`：底色切到 *-hover，并缩到 0.97（按尺寸微调）。
  const pressed = (): ViewStyle => ({
    backgroundColor: tokenColor(v().bgHover),
    transform: [{ scale: s().scale }],
  })

  return (
    <BaseButton
      disabled={blocked()}
      accessibilityLabel={props.accessibilityLabel}
      activeStyle={pressed()}
      onPress={() => {
        if (blocked()) return
        props.onPress?.()
      }}
      style={[shell(), props.style]}
    >
      <If
        when={props.isPending}
        else={
          // NSH 只在 <Text> 里画文字（裸字符串在 View 里不显示），所以字符串
          // children 在这里统一包一层 Text；元素 children 原样透传。
          typeof props.children === "string" || typeof props.children === "number" ? (
            <Text
              style={{
                fontSize: s().fontSize,
                fontWeight: "500",
                color: variantForeground(variant()),
              }}
            >
              {String(props.children)}
            </Text>
          ) : (
            props.children
          )
        }
      >
        <View style={{ alignItems: "center", justifyContent: "center" }}>
          <SpinnerRing
            size={size() === "lg" ? 20 : 16}
            color={variantForeground(variant())}
          />
        </View>
      </If>
    </BaseButton>
  )
}

/**
 * 带图标 + 文字的按钮（HeroUI 示例里把 `<svg>` 直接写在 children 里）。
 */
export function ButtonWithIcon(
  props: ButtonComponentProps & {
    icon: IconName
    label: string
    iconPosition?: "start" | "end"
  },
) {
  const fg = () => variantForeground(props.variant ?? "primary")
  const fontSize = () => SIZES[props.size ?? "md"].fontSize
  const glyph = <Icon name={props.icon} size={ICON_SIZES[props.size ?? "md"]} color={fg()} />
  const label = (
    <Text style={{ fontSize: fontSize(), fontWeight: "500", color: fg() }}>{props.label}</Text>
  )
  return (
    <Button {...props}>
      <If when={props.iconPosition === "end"} else={<>{glyph}{label}</>}>
        <>{label}{glyph}</>
      </If>
    </Button>
  )
}
