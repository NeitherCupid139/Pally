// FacePicker —— 助理头像的空白脸选择网格：肖像缩略 + 选中环。
// NewBotDialog 与 Onboarding 共用；表情取默认值，不提供手动选择。

import { Image, View } from "nsh"
import { facePortrait } from "../asset-registry"
import { FACE_IDS, type FaceId } from "../../../components/src/kit/agent-face-portraits"

export default function FacePicker(props: {
  /** 当前选中肖像（传访问器保持响应式） */
  face: () => FaceId
  onChange: (next: FaceId) => void
  /** 单格边长（默认 40） */
  size?: number
  /** 网格在容器里水平居中（引导页的形象排布用） */
  center?: boolean
}) {
  const size = () => props.size ?? 40
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: props.center ? "center" : "flex-start" }}>
      {FACE_IDS.map((id) => {
        const p = facePortrait(id)
        return (
          <View
            onPress={() => props.onChange(id)}
            role="button"
            accessibilityLabel={p.label}
            accessibilityState={{ selected: id === props.face() }}
            style={{
              width: size(),
              height: size(),
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 12,
              position: "relative",
            }}
          >
            {/* 选中态拆成 <If> 覆盖层：style 里的条件值只在挂载时求值一次（C-28 / C-44），
                写进同一份 style 会冻结，点选后看起来没反应。 */}
            <If when={id === props.face()}>
              <View
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  right: 0,
                  bottom: 0,
                  borderRadius: 12,
                  backgroundColor: "#fff",
                  boxShadow: "0 0 0 1.5px #141414",
                }}
              />
            </If>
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
