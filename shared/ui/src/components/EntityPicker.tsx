// EntityPicker —— 助理动物选择网格：烘焙头像缩略 + 选中环。
// NewBotDialog 与 Onboarding 第 5 步共用；外观与旧形状选择器一致（白底选中格）。

import { View } from "nsh"
import { ENTITY_LABELS, ENTITY_LIST } from "../data"
import type { OwEntity } from "../data"
import Avatar from "./Avatar"

export default function EntityPicker(props: {
  /** 当前选中动物（传访问器保持响应式） */
  entity: () => OwEntity
  /** 氛围色（缩略底板随色微调） */
  accent?: () => string
  onChange: (next: OwEntity) => void
  /** 单格边长（默认 40） */
  size?: number
}) {
  const size = () => props.size ?? 40
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {ENTITY_LIST.map((entity) => (
        <View
          onPress={() => props.onChange(entity)}
          role="button"
          accessibilityLabel={ENTITY_LABELS[entity]}
          style={{
            width: size(),
            height: size(),
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 12,
            backgroundColor: entity === props.entity() ? "#fff" : "transparent",
            boxShadow:
              entity === props.entity()
                ? "0 0 0 1.5px #141414"
                : undefined,
          }}
        >
          <Avatar
            look={{ entity, color: props.accent?.() ?? "#8B5CF6" }}
            size={Math.round(size() * 0.82)}
          />
        </View>
      ))}
    </View>
  )
}
