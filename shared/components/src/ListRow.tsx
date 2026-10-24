// Layer 3 · ListRow —— 设置类列表的一行（标题 / 副标题 / 右侧内容）。
// 行为在 `nsh/base` 的 Button（整行可点）。

import { Text, View, type JSX } from "nsh"
import { Button as BaseButton } from "nsh/base"
import { colors, font, space } from "./tokens"

export interface ListRowProps {
  title: string
  subtitle?: string
  /** 右侧内容（开关、数值、图标）。 */
  trailing?: JSX.Element
  onPress?: () => void
  disabled?: boolean
}

export function ListRow(props: ListRowProps) {
  return (
    <BaseButton
      disabled={props.disabled}
      onPress={props.onPress}
      accessibilityLabel={props.title}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: space.x3,
        paddingVertical: space.x3,
        paddingHorizontal: space.x4,
        backgroundColor: colors.background,
        opacity: props.disabled ? 0.4 : 1,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: font.body, fontWeight: "500", color: colors.label }}>
          {props.title}
        </Text>
        <If when={!!props.subtitle}>
          <Text style={{ fontSize: font.callout, color: colors.secondaryLabel }}>
            {props.subtitle}
          </Text>
        </If>
      </View>
      {props.trailing}
      <Text style={{ fontSize: 18, color: colors.tertiaryLabel }}>›</Text>
    </BaseButton>
  )
}
