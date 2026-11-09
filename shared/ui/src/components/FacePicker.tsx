// FacePicker —— 助理头像的空白脸选择网格：肖像缩略 + 选中环。
// NewBotDialog 与 Onboarding 共用；表情另由 ExpressionPicker 选。

import { Image, View } from "nsh"
import { facePortrait } from "../face-assets"
import { FACE_IDS, type FaceId } from "../../../components/src/kit/grok-face-portraits"

export default function FacePicker(props: {
  /** 当前选中肖像（传访问器保持响应式） */
  face: () => FaceId
  onChange: (next: FaceId) => void
  /** 单格边长（默认 40） */
  size?: number
}) {
  const size = () => props.size ?? 40
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {FACE_IDS.map((id) => {
        const p = facePortrait(id)
        return (
          <View
            onPress={() => props.onChange(id)}
            role="button"
            accessibilityLabel={p.label}
            style={{
              width: size(),
              height: size(),
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 12,
              backgroundColor: id === props.face() ? "#fff" : "transparent",
              boxShadow: id === props.face() ? "0 0 0 1.5px #141414" : undefined,
            }}
          >
            <Image
              src={p.src}
              accessibilityLabel={p.label}
              style={{ width: Math.round(size() * 0.82), height: Math.round(size() * 0.82), borderRadius: 10, objectFit: "fill" }}
            />
          </View>
        )
      })}
    </View>
  )
}
