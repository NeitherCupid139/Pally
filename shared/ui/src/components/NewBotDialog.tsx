// NewBotDialog —— 新建 bot 的表单（动物 / 氛围色 / 模板 / 表单）。
// 遮罩 / 居中 / ESC 由画廊 Modal 承载（2026-10-27 起弹窗不走宿主原生窗口，
// 桌面与移动同一张居中卡）。
//
// 平台差异（编号见 COMPAT.md）：
// - 入场动画用内置近似（无自定义 keyframe，C-1）。
// - 输入框无 `focus:` 描边与 `hover:` 态（NSH 无伪类，C-2）。
// - 底部安全区用固定 padding，真实安全区归宿主壳。
// - 控件自 2026-10-26 起用组件画廊的 Kit 套件（人工指示）：输入框 Kit Input、
//   标签 Kit FieldLabel、模板建议与提交钮 Kit StyledButton、关闭钮 Kit
//   CloseButton。动物选择网格与 Onboarding 共用 EntityPicker。

import { Scroll, Text, View, signal } from "nsh"
import { CloseButton } from "../../../components/src/kit/kit-buttons"
import { StyledButton } from "../../../components/src/kit/kit"
import { FieldLabel, Input as KitInput } from "../../../components/src/kit/kit-forms"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../components/src/kit/motion"
import type { Look, OwEntity } from "../data"
import { COLORS, TEMPLATES } from "../data"
import Avatar from "./Avatar"
import EntityPicker from "./EntityPicker"
import { CustomColorPicker } from "./CustomColorPicker"

export default function NewBotDialog(props: {
  onClose: () => void
  onCreate: (b: { name: string; desc: string; look: Look }) => void
}) {
  const name = signal("")
  const desc = signal("")
  const color = signal(COLORS[6])
  const entity = signal<OwEntity>("cat")

  const ok = () => name().trim().length > 0
  const submit = () => {
    if (!ok()) return
    props.onCreate({
      name: name().trim(),
      desc: desc().trim(),
      look: { entity: entity(), color: color() },
    })
  }

  return (
    <Scroll
      style={{ width: "100%", maxHeight: 560 }}
      contentStyle={{
        paddingTop: 20,
        paddingHorizontal: 24,
        paddingBottom: 20,
      }}
    >
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            justifyContent: "space-between",
          }}
        >
          <View style={{ flexShrink: 1 }}>
            <Text style={{ fontSize: 22, fontWeight: "600", letterSpacing: -0.44 }}>
              招募新助理
            </Text>
            <Text style={{ marginTop: 2, fontSize: 14.5, color: "rgba(0,0,0,0.5)" }}>
              交代你的工作期望，助理将拥有一台专属电脑开始协作。
            </Text>
          </View>
          <View style={{ marginRight: -6 }}>
            <CloseButton label="关闭" onPress={props.onClose} />
          </View>
        </View>

        {/* 形象预览 + 动物 / 氛围色选择 */}
        <View
          style={{
            marginTop: 20,
            flexDirection: "row",
            alignItems: "center",
            gap: 16,
            borderRadius: 20,
            backgroundColor: "#F4F4F1",
            padding: 16,
          }}
        >
          <View
            style={{
              width: 72,
              height: 72,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 20,
              backgroundColor: "#fff",
              boxShadow: "0 0 0 1px rgba(0,0,0,.05)",
            }}
          >
            <Avatar look={{ entity: entity(), color: color() }} size={52} animated />
          </View>
          <View style={{ flex: 1, gap: 12 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {COLORS.map((c) => (
                <View
                  onPress={() => color.set(c)}
                  role="button"
                  accessibilityLabel={`颜色 ${c}`}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 999,
                    backgroundColor: c,
                    boxShadow:
                      c === color()
                        ? "0 0 0 2px #F4F4F1, 0 0 0 4px #141414"
                        : undefined,
                    ...MOTION_FEEDBACK,
                  }}
                  hoverStyle={{ transform: [{ scale: 1.04 }] }}
                  activeStyle={{ transform: [{ scale: 0.92 }] }}
                  focusStyle={{ boxShadow: FOCUS_RING }}
                />
              ))}
              {/* 自由选择颜色（带 ColorArea 与 ColorSlider 色相条） */}
              <CustomColorPicker
                color={() => color()}
                onChange={(c) => color.set(c)}
                size={24}
                activeShadow="0 0 0 2px #F4F4F1, 0 0 0 4px #141414"
              />
            </View>
            <EntityPicker
              entity={() => entity()}
              accent={() => color()}
              onChange={(next) => entity.set(next)}
              size={40}
            />
          </View>
        </View>

        <View style={{ marginTop: 20, gap: 6 }}>
          <FieldLabel>名字</FieldLabel>
          <KitInput
            value={() => name()}
            onChange={(next) => name.set(next)}
            placeholder="例如：Alex"
          />
        </View>
        <View style={{ marginTop: 16, gap: 6 }}>
          <FieldLabel>它要做什么？</FieldLabel>
          <KitInput
            multiline
            value={() => desc()}
            onChange={(next) => desc.set(next)}
            placeholder="用一两句话描述这份工作"
          />
          <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
            这是给助理看的职能说明，不会自动发成第一条消息；想让它开工自己发一条即可。
          </Text>
        </View>

        {/* 模板建议（名字与职能 + 形象一并回填） */}
        <View style={{ marginTop: 12, flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {TEMPLATES.map((t) => (
            <StyledButton
              label={t.name}
              variant={3}
              size="sm"
              onPress={() => {
                name.set(t.name)
                desc.set(t.desc)
                entity.set(t.entity)
                color.set(t.color)
              }}
            />
          ))}
        </View>

        <View style={{ marginTop: 24 }}>
          <StyledButton
            label="确认招募"
            variant={0}
            size="lg"
            stretch
            disabled={() => !ok()}
            onPress={submit}
          />
        </View>
    </Scroll>
  )
}
