// FacePicker —— 助理头像的空白脸选择网格：肖像缩略 + 选中环。
// NewBotDialog 与 Onboarding 共用；表情取默认值，不提供手动选择。
//
// 网格的选择与键盘漫游归 uisdk（`createSelection` + `createRovingFocus`），
// 本组件只保留「选中环哪一格」的样式。

import { Image, View, effect } from "nsh"
import { createRovingFocus, createSelection } from "../../../uisdk/src"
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
  const items = () => FACE_IDS.map((id) => ({ id }))
  /** 单选：点选即替换；外部 `face` 变化时同步回来，不回调 `onChange`。 */
  const selection = createSelection({
    items,
    defaultSelected: [props.face()],
    onSelectionChange: (ids) => {
      const next = ids[ids.length - 1]
      if (next) props.onChange(next as FaceId)
    },
  })
  const roving = createRovingFocus({
    items,
    orientation: "both",
    defaultActiveId: props.face(),
  })
  effect(() => selection.setSelected([props.face()]))
  effect(() => roving.setActive(props.face()))

  const pick = (id: FaceId) => {
    roving.setActive(id)
    selection.select(id)
  }

  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: props.center ? "center" : "flex-start" }}>
      {FACE_IDS.map((id) => {
        const p = facePortrait(id)
        return (
          <View
            onPress={() => pick(id)}
            role="option"
            focusable={roving.activeId() === id}
            accessibilityLabel={p.label}
            accessibilityState={{ selected: selection.isSelected(id) }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                pick(id)
                return
              }
              roving.handleKey(event.key)
            }}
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
            <If when={selection.isSelected(id)}>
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
