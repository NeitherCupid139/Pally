// Layer 3 · Radio —— 苹果风格单选。行为在 `nsh/base` 的 Radio（层 2）。

import { Text, View, type JSX } from "nsh"
import { Radio as BaseRadio } from "nsh/base"
import { colors, font, radii, space } from "./tokens"

export interface RadioProps {
  checked?: boolean
  disabled?: boolean
  onChange?: (checked: boolean) => void
  children?: JSX.Element | string
}

export function Radio(props: RadioProps) {
  const hasLabel = () => typeof props.children === "string"
  return (
    <BaseRadio
      checked={props.checked}
      disabled={props.disabled}
      onChange={props.onChange}
      accessibilityLabel={hasLabel() ? (props.children as string) : undefined}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: space.x2,
        opacity: props.disabled ? 0.4 : 1,
      }}
    >
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: radii.pill,
          borderWidth: 1.5,
          borderColor: props.checked ? colors.accent : colors.fillStrong,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <If when={props.checked}>
          <View
            style={{ width: 12, height: 12, borderRadius: radii.pill, backgroundColor: colors.accent }}
          />
        </If>
      </View>
      {hasLabel() ? (
        <Text style={{ fontSize: font.body, color: colors.label }}>{props.children}</Text>
      ) : (
        props.children
      )}
    </BaseRadio>
  )
}
