// ExpressionPicker —— 20 套表情的原站序号药丸；给新建助理与引导页共用。

import { Text, View } from "nsh"
import { GROK_FACE_IDS } from "../../../components/src/kit/grok-face-data"

export default function ExpressionPicker(props: {
  /** 当前表情（原站序号，传访问器保持响应式） */
  expression: () => number
  onChange: (next: number) => void
}) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {GROK_FACE_IDS.map((id) => {
        const active = id === props.expression()
        return (
          <View
            onPress={() => props.onChange(id)}
            role="button"
            accessibilityLabel={`表情 ${String(id).padStart(2, "0")}`}
            style={{
              paddingTop: 5,
              paddingBottom: 5,
              paddingLeft: 9,
              paddingRight: 9,
              borderRadius: 999,
              backgroundColor: active ? "#141414" : "rgba(0,0,0,0.06)",
            }}
          >
            <Text style={{ fontSize: 11, color: active ? "#fff" : "rgba(0,0,0,0.6)" }}>
              {String(id).padStart(2, "0")}
            </Text>
          </View>
        )
      })}
    </View>
  )
}
