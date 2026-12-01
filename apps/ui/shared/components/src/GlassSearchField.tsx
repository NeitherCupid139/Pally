// Layer 3 · GlassSearchField —— 玻璃搜索框。
// 原生优先：宿主注册了 `PallySearchField`（`NSSearchField` / `UISearchTextField`）。

import { Text, View } from "nsgo"
import { Input } from "nsgo/base"
import { GlassSurface } from "./GlassSurface"
import { NativeSearchField, hasNative } from "./native"
import { colors, font, radii, space } from "./tokens"

export interface GlassSearchFieldProps {
  value?: string
  placeholder?: string
  label?: string
  onChange?: (text: string) => void
  onSubmit?: () => void
  style?: import("nsgo").ViewStyle
}

export function GlassSearchField(props: GlassSearchFieldProps) {
  const fallback = (
    <View
      style={{
        position: "relative",
        height: 36,
        borderRadius: radii.pill,
        overflow: "hidden",
        ...props.style,
      }}
    >
      <GlassSurface radius={radii.pill} variant="clear" />
      <View
        style={{
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          gap: space.x2,
          paddingHorizontal: space.x3,
        }}
      >
        <Text style={{ fontSize: 15, color: colors.tertiaryLabel }}>⌕</Text>
        <Input
          value={props.value}
          placeholder={props.placeholder ?? "搜索"}
          onChange={(text: any) => props.onChange?.(typeof text === "string" ? text : text.value)}
          onSubmit={() => props.onSubmit?.()}
          style={{ flex: 1, height: 36, fontSize: font.body, color: colors.label }}
        />
      </View>
    </View>
  )

  return (
    <If when={hasNative("PallySearchField")} else={fallback}>
      <NativeSearchField
        value={props.value ?? ""}
        placeholder={props.placeholder ?? "搜索"}
        label={props.label ?? "搜索"}
        onChange={(text: any) => props.onChange?.(typeof text === "string" ? text : text.value)}
        onSubmit={() => props.onSubmit?.()}
        style={{ height: 36, ...props.style }}
      />
    </If>
  )
}
