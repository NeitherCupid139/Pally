// NewBotDialog —— 新建 bot 的表单（肖像 / 表单）。
// 遮罩 / 居中 / ESC 由画廊 Modal 承载（2026-10-27 起弹窗不走宿主原生窗口，
// 桌面与移动同一张居中卡）。
//
// 平台差异（编号见 COMPAT.md）：
// - 入场动画用内置近似（无自定义 keyframe，C-1）。
// - 输入框无 `focus:` 描边与 `hover:` 态（NSH 无伪类，C-2）。
// - 底部安全区用固定 padding，真实安全区归宿主壳。
// - 控件自 2026-10-26 起用组件画廊的 Kit 套件（人工指示）：输入框 Kit Input、
//   标签 Kit FieldLabel、提交钮 Kit StyledButton、关闭钮 Kit
//   CloseButton。肖像网格与 Onboarding 共用 FacePicker；表情取默认值，创建时不选。

import { Scroll, Text, View, signal, windowSize } from "nsh"
import { CloseButton } from "../../../components/src/kit/kit-buttons"
import { StyledButton } from "../../../components/src/kit/kit"
import { FieldLabel, Input as KitInput } from "../../../components/src/kit/kit-forms"
import type { FaceId, Look } from "../data"
import { DEFAULT_LOOK } from "../data"
import Avatar from "./Avatar"
import FacePicker from "./FacePicker"

export default function NewBotDialog(props: {
  onClose: () => void
  onCreate: (b: { name: string; desc: string; look: Look; soul?: string }) => void
}) {
  const name = signal("")
  const desc = signal("")
  const soul = signal("")
  const face = signal<FaceId>(DEFAULT_LOOK.face)
  /** 表单内容实测高度（含内容内边距），用于给滚动视口定尺寸。 */
  const contentH = signal(0)
  /** 视口高度 = min(内容实测高, 窗口余量)，560 只在窗口够高时生效。 */
  const viewportH = () => {
    const cap = Math.min(560, Math.max(240, windowSize().height - 80))
    return contentH() > 0 ? Math.min(contentH(), cap) : cap
  }

  const ok = () => name().trim().length > 0
  const submit = () => {
    if (!ok()) return
    props.onCreate({
      name: name().trim(),
      desc: desc().trim(),
      look: { face: face(), expression: DEFAULT_LOOK.expression },
      soul: soul().trim() || undefined,
    })
  }

  return (
    // 滚动视口必须在滚动轴上有确定尺寸（flex: 1 或 height，见
    // nsh.dev/docs/scrolling）；Modal 卡片自高，只给 maxHeight 等于没给——
    // 内容不满也能滚出空白、滚动条越出卡片。故量出内容高再定视口：不超高
    // 时视口与内容同高（无滚动余量），超高时停在窗口余量内滚动。
    // contentStyle 换成内层 View：需要 onLayout 量内容，contentStyle 无法挂事件。
    <Scroll bounces={false} style={{ width: "100%", height: viewportH() }}>
      <View
        onLayout={({ bounds }) => contentH.set(Math.ceil(bounds.size.height))}
        style={{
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

        {/* 形象预览 + 肖像选择 */}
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
            <Avatar look={{ face: face(), expression: DEFAULT_LOOK.expression }} size={52} />
          </View>
          <View style={{ flex: 1 }}>
            <FacePicker face={() => face()} onChange={(next) => face.set(next)} size={40} />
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
        <View style={{ marginTop: 16, gap: 6 }}>
          <FieldLabel>Soul（人格底稿，可留空）</FieldLabel>
          <KitInput
            multiline
            value={() => soul()}
            onChange={(next) => soul.set(next)}
            placeholder="它是个什么样的助理？说话风格、做事习惯、你希望它记住的原则——之后还能在设置里改，它自己也会随着你的反馈调整"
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
      </View>
    </Scroll>
  )
}
