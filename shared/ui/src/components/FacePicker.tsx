// FacePicker —— 助理头像的 open-bot-avatar 官方造型选择网格（7 款）：3D 缩略预览 + 选中环。
// NewBotDialog 与 Onboarding 共用；表情取默认微笑，创建时不选。
//
// 网格的选择与键盘漫游归 uisdk（`createSelection` + `createRovingFocus`），
// 本组件只保留「选中环哪一格」的样式；对外仍以 FaceId 读写以保持存量 Look 兼容。

import { View, effect } from "nsh"
import { createRovingFocus, createSelection } from "../../../uisdk/src"
import { AgentHead3D } from "../../../components/src/kit/agent-head-3d"
import { AGENT_CHARACTERS, type AgentCharacterId } from "../../../components/src/kit/agent-head-characters"
import type { FaceId } from "../../../components/src/kit/agent-face-portraits"
import { CHARACTER_TO_FACE, FACE_TO_CHARACTER } from "./Avatar"

export default function FacePicker(props: {
  /** 当前选中肖像 ID（传访问器保持响应式） */
  face: () => FaceId
  onChange: (next: FaceId) => void
  /** 单格边长（默认 44） */
  size?: number
  /** 网格在容器里水平居中（引导页的形象排布用） */
  center?: boolean
}) {
  const size = () => props.size ?? 44
  const currentChar = (): AgentCharacterId => FACE_TO_CHARACTER[props.face()] ?? "sprout"
  const items = () => AGENT_CHARACTERS.map((c) => ({ id: c.id }))

  /** 单选：点选即替换；外部 `face` 变化时同步回来，不回调 `onChange`。 */
  const selection = createSelection({
    items,
    defaultSelected: [currentChar()],
    onSelectionChange: (ids) => {
      const next = ids[ids.length - 1] as AgentCharacterId | undefined
      if (next) props.onChange(CHARACTER_TO_FACE[next] ?? "monalisa")
    },
  })
  const roving = createRovingFocus({
    items,
    orientation: "both",
    defaultActiveId: currentChar(),
  })
  effect(() => selection.setSelected([currentChar()]))
  effect(() => roving.setActive(currentChar()))

  const pick = (id: AgentCharacterId) => {
    roving.setActive(id)
    selection.select(id)
  }

  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: props.center ? "center" : "flex-start" }}>
      {AGENT_CHARACTERS.map((c) => (
        <View
          onPress={() => pick(c.id)}
          role="option"
          focusable={roving.activeId() === c.id}
          accessibilityLabel={c.label}
          accessibilityState={{ selected: selection.isSelected(c.id) }}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              pick(c.id)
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
          <If when={selection.isSelected(c.id)}>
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
          <AgentHead3D
            size={Math.round(size() * 0.88)}
            character={c.id}
            state="idle"
            animated={false}
            interactive={false}
          />
        </View>
      ))}
    </View>
  )
}
