// Layer 3 · Checkbox —— 苹果风格复选框。行为在 `nsh/base` 的 Checkbox（层 2）。

import { Text, type JSX } from "nsh"
import { Checkbox as BaseCheckbox } from "nsh/base"
import { colors, font, radii, space } from "./tokens"

export interface CheckboxProps {
  checked?: boolean
  indeterminate?: boolean
  disabled?: boolean
  onChange?: (checked: boolean) => void
  children?: JSX.Element | string
}

export function Checkbox(props: CheckboxProps) {
  const hasLabel = () => typeof props.children === "string"
  return (
    <BaseCheckbox
      checked={props.checked}
      indeterminate={props.indeterminate}
      disabled={props.disabled}
      onChange={props.onChange}
      accessibilityLabel={hasLabel() ? (props.children as string) : undefined}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: space.x2,
        opacity: props.disabled ? 0.4 : 1,
      }}
      indicatorStyle={{
        width: 22,
        height: 22,
        borderRadius: radii.sm - 2,
        borderWidth: 1.5,
        borderColor: props.checked ? colors.accent : colors.fillStrong,
        backgroundColor: props.checked ? colors.accent : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
      indicator={
        <If when={props.checked || props.indeterminate}>
          <Text style={{ color: colors.onAccent, fontSize: 13, fontWeight: "700" }}>
            {props.indeterminate ? "–" : "✓"}
          </Text>
        </If>
      }
    >
      {hasLabel() ? (
        <Text style={{ fontSize: font.body, color: colors.label }}>{props.children}</Text>
      ) : (
        props.children
      )}
    </BaseCheckbox>
  )
}
