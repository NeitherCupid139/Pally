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

import { Scroll, Text, View, signal, windowSize } from "nsgo"
import { CloseButton } from "../../../components/src/kit/kit-buttons"
import { StyledButton } from "../../../components/src/kit/kit"
import { FieldLabel, Input as KitInput } from "../../../components/src/kit/kit-forms"
import type { FaceId, Look } from "../data"
import { DEFAULT_LOOK } from "../data"
import FacePicker from "./FacePicker"
import { t } from "../i18n"

export default function NewBotDialog(props: {
  onClose: () => void
  onCreate: (b: { name: string; desc: string; look: Look }) => void
}) {
  const name = signal("")
  const desc = signal("")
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
    })
  }

  return (
    // 滚动视口必须在滚动轴上有确定尺寸（flex: 1 或 height，见
    // nsh.dev/docs/scrolling）；Modal 卡片自高，只给 maxHeight 等于没给——
    // 内容不满也能滚出空白、滚动条越出卡片。故量出内容高再定视口：不超高
    // 时视口与内容同高（无滚动余量），超高时停在窗口余量内滚动；内容未溢出时
    // 显式关闭 Scroll 默认的手势滚动。
    // contentStyle 换成内层 View：需要 onLayout 量内容，contentStyle 无法挂事件。
    <Scroll
      bounces={false}
      scrollable={contentH() > viewportH()}
      style={{ width: "100%", height: viewportH() }}
    >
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
              {t("newBot.title")}
            </Text>
            <Text style={{ marginTop: 2, fontSize: 14.5, color: "rgba(0,0,0,0.5)" }}>
              {t("newBot.subtitle")}
            </Text>
          </View>
          <View style={{ marginRight: -6 }}>
            <CloseButton label={t("common.close")} onPress={props.onClose} />
          </View>
        </View>

        {/* 蜂窝气泡头像选择 */}
        <View style={{ marginTop: 18 }}>
          <FacePicker face={() => face()} onChange={(next) => face.set(next)} size={56} />
        </View>

        <View style={{ marginTop: 20, gap: 6 }}>
          <FieldLabel>{t("newBot.nameLabel")}</FieldLabel>
          <KitInput
            value={() => name()}
            onChange={(next) => name.set(next)}
            placeholder={t("newBot.namePlaceholder")}
          />
        </View>
        <View style={{ marginTop: 16, gap: 6 }}>
          <FieldLabel>{t("newBot.descLabel")}</FieldLabel>
          <KitInput
            multiline
            value={() => desc()}
            onChange={(next) => desc.set(next)}
            placeholder={t("newBot.descPlaceholder")}
          />
        </View>

        <View style={{ marginTop: 24 }}>
          <StyledButton
            label={t("newBot.submit")}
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
