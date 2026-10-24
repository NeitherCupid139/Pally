// Layer 3 · SegmentedControl —— 苹果风格分段控件（胶囊背景 + 白色滑块）。
// 行为在 `nsh/base` 的 Tabs/Tab（层 2）。
// 原生优先：宿主注册了 `PallySegmentedControl`（SwiftUI Picker .segmented）。

import { Text } from "nsh"
import { Tab, Tabs } from "nsh/base"
import { NativeSegmentedControl, hasNative } from "./native"
import { colors, font, radii } from "./tokens"

export interface SegmentedControlProps {
  options: string[]
  value: number
  onChange?: (index: number) => void
  /** 无障碍标签。 */
  label?: string
  style?: import("nsh").ViewStyle
}

export function SegmentedControl(props: SegmentedControlProps) {
  const fallback = (
    <Tabs
      style={{
        flexDirection: "row",
        backgroundColor: colors.fill,
        borderRadius: radii.md,
        padding: 2,
        ...props.style,
      }}
    >
      {props.options.map((option, index) => (
        <Tab
          selected={props.value === index}
          onPress={() => props.onChange?.(index)}
          style={{
            flex: 1,
            height: 32,
            borderRadius: radii.sm,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: props.value === index ? colors.background : "transparent",
            boxShadow: props.value === index ? "0 1px 3px rgba(0,0,0,.12)" : undefined,
          }}
        >
          <Text
            style={{
              fontSize: font.callout,
              fontWeight: props.value === index ? "600" : "500",
              color: colors.label,
            }}
          >
            {option}
          </Text>
        </Tab>
      ))}
    </Tabs>
  )

  return (
    <If when={hasNative("PallySegmentedControl")} else={fallback}>
      <NativeSegmentedControl
        labels={props.options}
        selected={props.value}
        label={props.label ?? ""}
        onChange={(index) => props.onChange?.(index)}
        style={{ height: 32, ...props.style }}
      />
    </If>
  )
}
