// Layer 3 · GlassSegmentedControl —— 玻璃分段控件。
// 原生优先：宿主注册了 `PallyGlassSegmented`（`NSSegmentedControl` / `UISegmentedControl`）。

import { Text } from "nsgo"
import { Tab, Tabs } from "nsgo/base"
import { glassStyle } from "./glass"
import { NativeGlassSegmented, hasNative } from "./native"
import { colors, font, radii, space } from "./tokens"

export interface GlassSegmentedControlProps {
  options: string[]
  value: number
  onChange?: (index: number) => void
  /** 无障碍标签。 */
  label?: string
  style?: import("nsgo").ViewStyle
}

export function GlassSegmentedControl(props: GlassSegmentedControlProps) {
  const fallback = (
    <Tabs
      style={{
        flexDirection: "row",
        gap: 2,
        padding: 3,
        ...glassStyle("regular", radii.pill),
        ...props.style,
      }}
    >
      {props.options.map((option, index) => (
        <Tab
          selected={props.value === index}
          onPress={() => props.onChange?.(index)}
          style={{
            flex: 1,
            height: 30,
            borderRadius: radii.pill,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: props.value === index ? "rgba(255,255,255,0.85)" : "transparent",
            boxShadow: props.value === index ? "0 1px 2px rgba(0,0,0,0.12)" : undefined,
          }}
        >
          <Text
            style={{
              fontSize: font.callout,
              fontWeight: props.value === index ? "600" : "500",
              color: colors.label,
              paddingHorizontal: space.x2,
            }}
          >
            {option}
          </Text>
        </Tab>
      ))}
    </Tabs>
  )

  return (
    <If when={hasNative("PallyGlassSegmented")} else={fallback}>
      <NativeGlassSegmented
        labels={props.options}
        selected={props.value as any}
        label={props.label ?? ""}
        onChange={(index) => props.onChange?.(index)}
        style={{ height: 36, ...props.style }}
      />
    </If>
  )
}
