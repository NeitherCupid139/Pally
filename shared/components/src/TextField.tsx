// Layer 3 · TextField —— 苹果风格输入框。绘制用层 1 的 Input；
// 原生优先：宿主注册了 `PallyTextField`（SwiftUI TextField）时走原生。

import { Input } from "nsh"
import { NativeTextField, hasNative } from "./native"
import { colors, font, radii, space } from "./tokens"

export interface TextFieldProps {
  value?: string
  placeholder?: string
  /** 密码输入。 */
  secure?: boolean
  /** 无障碍标签。 */
  label?: string
  onChange?: (text: string) => void
  onSubmit?: () => void
  style?: import("nsh").ViewStyle
}

export function TextField(props: TextFieldProps) {
  const fallback = (
    <Input
      value={props.value}
      placeholder={props.placeholder}
      masked={props.secure}
      onChange={(text) => props.onChange?.(text)}
      onSubmit={() => props.onSubmit?.()}
      style={{
        height: 44,
        borderRadius: radii.md,
        backgroundColor: colors.fill,
        paddingHorizontal: space.x3,
        fontSize: font.body,
        color: colors.label,
        ...props.style,
      }}
    />
  )

  return (
    <If when={hasNative("PallyTextField")} else={fallback}>
      <NativeTextField
        value={props.value ?? ""}
        placeholder={props.placeholder ?? ""}
        label={props.label ?? ""}
        secure={!!props.secure}
        onChange={(text) => props.onChange?.(text)}
        onSubmit={() => props.onSubmit?.()}
        style={{ height: 44, ...props.style }}
      />
    </If>
  )
}
