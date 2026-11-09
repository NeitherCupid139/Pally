// NewBotDialog —— 新建 bot 的表单（肖像 / 表情 / 模板 / 表单）。
// 遮罩 / 居中 / ESC 由画廊 Modal 承载（2026-10-27 起弹窗不走宿主原生窗口，
// 桌面与移动同一张居中卡）。
//
// 平台差异（编号见 COMPAT.md）：
// - 入场动画用内置近似（无自定义 keyframe，C-1）。
// - 输入框无 `focus:` 描边与 `hover:` 态（NSH 无伪类，C-2）。
// - 底部安全区用固定 padding，真实安全区归宿主壳。
// - 控件自 2026-10-26 起用组件画廊的 Kit 套件（人工指示）：输入框 Kit Input、
//   标签 Kit FieldLabel、提交钮 Kit StyledButton、关闭钮 Kit
//   CloseButton。肖像网格与表情药丸与 Onboarding 共用 FacePicker / ExpressionPicker。

import { Scroll, Text, View, signal } from "nsh"
import { CloseButton } from "../../../components/src/kit/kit-buttons"
import { StyledButton } from "../../../components/src/kit/kit"
import { FieldLabel, Input as KitInput } from "../../../components/src/kit/kit-forms"
import type { FaceId, Look } from "../data"
import { DEFAULT_LOOK } from "../data"
import Avatar from "./Avatar"
import FacePicker from "./FacePicker"
import ExpressionPicker from "./ExpressionPicker"

export default function NewBotDialog(props: {
  onClose: () => void
  onCreate: (b: { name: string; desc: string; look: Look }) => void
}) {
  const name = signal("")
  const desc = signal("")
  const face = signal<FaceId>(DEFAULT_LOOK.face)
  const expression = signal(DEFAULT_LOOK.expression)

  const ok = () => name().trim().length > 0
  const submit = () => {
    if (!ok()) return
    props.onCreate({
      name: name().trim(),
      desc: desc().trim(),
      look: { face: face(), expression: expression() },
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

        {/* 形象预览 + 肖像 / 表情选择 */}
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
              flexShrink: 0,
            }}
          >
            <Avatar look={{ face: face(), expression: expression() }} size={52} />
          </View>
          <View style={{ flex: 1, gap: 12 }}>
            <FacePicker face={() => face()} onChange={(next) => face.set(next)} size={40} />
            <ExpressionPicker
              expression={() => expression()}
              onChange={(next) => expression.set(next)}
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
