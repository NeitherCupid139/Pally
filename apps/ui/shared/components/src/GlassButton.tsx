// Layer 3 · GlassButton —— 系统液态玻璃按钮。
//
// 原生优先：宿主注册了 `PallyGlassButton` 且给了 `symbol`（SF Symbol 名）时
// 走原生（macOS `NSBezelStyleGlass` / iOS `glassButtonConfiguration`）；
// 否则用 TSX 玻璃近似（可放任意 JSX 图标）。

import { Text, View, type JSX } from "nsgo"
import { glassStyle, type GlassVariant } from "./glass"
import { NativeGlassButton, hasNative } from "./native"
import { colors, font, radii, space } from "./tokens"

export type GlassButtonVariant = GlassVariant | "prominent"

export interface GlassButtonProps {
  /** 无障碍标签（图标按钮必须有）。 */
  label: string
  /** 按钮上的文字；不传就是正方形图标按钮。 */
  text?: string
  /** SF Symbol 名：有它才可能走原生。 */
  symbol?: string
  variant?: GlassButtonVariant
  size?: number
  disabled?: boolean
  onPress?: () => void
  style?: import("nsgo").ViewStyle
  /** TSX 兜底用的图标（原生路径只认 `symbol`）。 */
  children?: JSX.Element
}

export function GlassButton(props: GlassButtonProps) {
  const variant = () => props.variant ?? "regular"
  const size = () => props.size ?? 40
  const glassVariant = (): GlassVariant => (variant() === "prominent" ? "regular" : (variant() as GlassVariant))

  const fallback = (
    <View
      onPress={props.onPress}
      role="button"
      accessibilityLabel={props.label}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: space.x2,
        ...glassStyle(glassVariant(), radii.pill),
        ...(props.text
          ? { height: size(), minWidth: size(), paddingHorizontal: 14 }
          : { width: size(), height: size() }),
        opacity: props.disabled ? 0.4 : 1,
        ...(variant() === "prominent"
          ? { backgroundColor: colors.accent, backgroundImage: undefined }
          : null),
        ...props.style,
      }}
    >
      {props.children}
      <If when={!!props.text}>
        <Text
          style={{
            fontSize: font.callout,
            fontWeight: "500",
            color: variant() === "prominent" ? colors.onAccent : colors.label,
          }}
        >
          {props.text}
        </Text>
      </If>
    </View>
  )

  return (
    <If when={hasNative("PallyGlassButton") && !!props.symbol} else={fallback}>
      <NativeGlassButton
        symbol={props.symbol ?? ""}
        text={props.text ?? ""}
        label={props.label}
        variant={variant()}
        disabled={!!props.disabled}
        onPress={props.onPress}
        style={{
          height: size(),
          ...(props.text ? { paddingHorizontal: 14 } : { width: size() }),
          ...props.style,
        }}
      />
    </If>
  )
}
