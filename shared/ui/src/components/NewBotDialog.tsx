// NewBotDialog —— 新建 bot 的表单（颜色 / 形状 / 模板 / 表单）。
// 桌面端由宿主原生窗口承载（P0.15），移动端是主窗内的底部弹层。
//
// 平台差异（编号见 COMPAT.md）：
// - 遮罩与表单是 App 根容器内的绝对定位层（NSH 无 `fixed`）。
// - 入场动画用内置近似（无自定义 keyframe，C-1）。
// - 输入框无 `focus:` 描边与 `hover:` 态（NSH 无伪类，C-2）。
// - Escape 关闭走 `nsh` 的 keymap（移动端无键盘自然不触发）。
// - 底部安全区用固定 padding，真实安全区归宿主壳。
// - 控件自 2026-10-26 起用组件画廊的 Kit 套件（人工指示）：输入框 Kit Input、
//   标签 Kit FieldLabel、模板建议与提交钮 Kit StyledButton、关闭钮 Kit
//   CloseButton。bot 外形选择器是专属身份绘制（颜色/形状/表情），保留自绘。

import { Scroll, Text, View, signal } from "nsh"
import { keymap } from "nsh"
import { CloseButton } from "../../../../apps/components/src/kit-buttons"
import { StyledButton } from "../../../../apps/components/src/kit"
import { FieldLabel, Input as KitInput } from "../../../../apps/components/src/kit-forms"
import type { Face, Look, Shape } from "../data"
import { COLORS, TEMPLATES } from "../data"
import { useIsDesktop } from "../lib"
import Avatar from "./Avatar"

export default function NewBotDialog({
  onClose,
  onCreate,
}: {
  onClose: () => void
  onCreate: (b: Look & { name: string; desc: string }) => void
}) {
  const name = signal("")
  const desc = signal("")
  const color = signal(COLORS[6])
  const shape = signal<Shape>("round")
  const face = signal<Face>("dots")
  const desktop = useIsDesktop()

  // 组件渲染时绑定、随组件卸载自动解除。
  keymap.bind("escape", onClose)

  const ok = () => name().trim().length > 0
  const looks: [Shape, Face][] = [
    ["round", "dots"],
    ["round", "dash"],
    ["blob", "dash"],
    ["drop", "dots"],
  ]
  const submit = () => {
    if (!ok()) return
    onCreate({
      name: name().trim(),
      desc: desc().trim(),
      color: color(),
      shape: shape(),
      face: face(),
    })
  }

  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        zIndex: 50,
        alignItems: "center",
        justifyContent: desktop ? "center" : "flex-end",
        padding: desktop ? 32 : 0,
      }}
    >
      {/* 遮罩 */}
      <View
        onPress={onClose}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "rgba(0,0,0,0.35)",
          backdropFilter: "blur(3px)",
        }}
      />

      {/* 表单（`overflow-y-auto` 用 Scroll） */}
      <Scroll
        style={{
          width: "100%",
          maxWidth: desktop ? 480 : undefined,
          maxHeight: "92%",
          backgroundColor: "#fff",
          borderTopLeftRadius: desktop ? 26 : 28,
          borderTopRightRadius: desktop ? 26 : 28,
          borderBottomLeftRadius: desktop ? 26 : 0,
          borderBottomRightRadius: desktop ? 26 : 0,
          boxShadow: desktop ? "0 40px 120px -20px rgba(0,0,0,.45)" : undefined,
        }}
        contentStyle={{
          paddingTop: 20,
          paddingHorizontal: desktop ? 24 : 20,
          paddingBottom: 20,
        }}
      >
        {/* 底部抓手（仅移动端） */}
        {!desktop && (
          <View
            style={{
              alignSelf: "center",
              width: 40,
              height: 4,
              borderRadius: 999,
              backgroundColor: "rgba(0,0,0,0.15)",
              marginTop: -6,
              marginBottom: 12,
            }}
          />
        )}

        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            justifyContent: "space-between",
          }}
        >
          <View style={{ flexShrink: 1 }}>
            <Text style={{ fontSize: 22, fontWeight: "600", letterSpacing: -0.44 }}>
              新建 bot
            </Text>
            <Text style={{ marginTop: 2, fontSize: 14.5, color: "rgba(0,0,0,0.5)" }}>
              交代一件事，它就有自己的一台电脑。
            </Text>
          </View>
          <View style={{ marginRight: -6 }}>
            <CloseButton label="关闭" onPress={onClose} />
          </View>
        </View>

        {/* 外形预览 + 颜色 / 形状选择 */}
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
            <Avatar look={{ color: color(), shape: shape(), face: face() }} size={52} />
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
                  }}
                />
              ))}
            </View>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {looks.map(([s, f]) => (
                <View
                  onPress={() => {
                    shape.set(s)
                    face.set(f)
                  }}
                  role="button"
                  accessibilityLabel={`${s} 外形`}
                  style={{
                    width: 36,
                    height: 36,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 11,
                    backgroundColor:
                      s === shape() && f === face() ? "#fff" : "transparent",
                    boxShadow:
                      s === shape() && f === face()
                        ? "0 0 0 1.5px #141414"
                        : undefined,
                  }}
                >
                  <Avatar look={{ color: color(), shape: s, face: f }} size={24} />
                </View>
              ))}
            </View>
          </View>
        </View>

        <View style={{ marginTop: 20, gap: 6 }}>
          <FieldLabel>名字</FieldLabel>
          <KitInput
            value={() => name()}
            onChange={(next) => name.set(next)}
            placeholder="例如：调研助理"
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

        {/* 模板建议 */}
        <View style={{ marginTop: 12, flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {TEMPLATES.map((t) => (
            <StyledButton
              label={t.name}
              variant={3}
              size="sm"
              onPress={() => {
                name.set(t.name)
                desc.set(t.desc)
              }}
            />
          ))}
        </View>

        <View style={{ marginTop: 24 }}>
          <StyledButton
            label="创建 bot"
            variant={0}
            size="lg"
            stretch
            disabled={!ok()}
            onPress={submit}
          />
        </View>
      </Scroll>
    </View>
  )
}
