// NewBotDialog —— 与 apps/design/src/components/NewBotDialog.tsx 一一对应。
//
// 差异（记入 COMPAT.md）：
// - `fixed inset-0` 的遮罩与表单 → App 根容器内的绝对定位层（NSH 无 fixed）。
// - `anim-fade` / `anim-sheet` 入场动画：自定义 keyframe 未复刻（同 C-1）。
// - input/textarea 的 `focus:` 描边与 `hover:` 态：NSH 无伪类，只保留基础样式。
// - Escape 关闭走 `nsh/keymap`（设计稿是 window keydown）；移动端无键盘自然不触发。
// - 底部安全区 `env(safe-area-inset-bottom)` 用固定 20px 近似，宿主壳负责真实安全区。

import { Input, Scroll, Text, View, signal } from "nsh"
import { keymap } from "nsh/keymap"
import type { Face, Look, Shape } from "../data"
import { COLORS, TEMPLATES } from "../data"
import { useIsDesktop } from "../lib"
import Avatar from "./Avatar"
import { Icon } from "./Icon"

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

  // 组件渲染时绑定、随组件卸载自动解除（设计稿是 window keydown + cleanup）。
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
      {/* 遮罩（设计稿 `.anim-fade`） */}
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

      {/* 表单（设计稿的 `<form>`；overflow-y-auto → Scroll） */}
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
        contentContainerStyle={{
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
              New bot
            </Text>
            <Text style={{ marginTop: 2, fontSize: 14.5, color: "rgba(0,0,0,0.5)" }}>
              Give it a job. It gets its own computer.
            </Text>
          </View>
          <View
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={{
              width: 36,
              height: 36,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 999,
              marginRight: -6,
            }}
          >
            <Icon name="x" size={19} color="rgba(0,0,0,0.5)" />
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
                  accessibilityRole="button"
                  accessibilityLabel={`Color ${c}`}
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
                  accessibilityRole="button"
                  accessibilityLabel={`${s} face`}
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

        <View style={{ marginTop: 20 }}>
          <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>
            Name
          </Text>
          <Input
            autoFocus
            value={name()}
            onChangeText={name.set}
            placeholder="e.g. Research Assistant"
            placeholderTextColor="rgba(0,0,0,0.35)"
            style={{
              marginTop: 6,
              height: 48,
              borderRadius: 14,
              backgroundColor: "rgba(0,0,0,0.045)",
              paddingHorizontal: 16,
              fontSize: 16,
            }}
          />
        </View>
        <View style={{ marginTop: 16 }}>
          <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>
            What should it do?
          </Text>
          <Input
            multiline
            value={desc()}
            onChangeText={desc.set}
            placeholder="Describe the job in a sentence or two"
            placeholderTextColor="rgba(0,0,0,0.35)"
            style={{
              marginTop: 6,
              height: 92,
              paddingTop: 12,
              paddingBottom: 12,
              paddingHorizontal: 16,
              borderRadius: 14,
              backgroundColor: "rgba(0,0,0,0.045)",
              fontSize: 16,
              lineHeight: 23,
            }}
          />
        </View>

        {/* 模板建议 */}
        <View style={{ marginTop: 12, flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {TEMPLATES.map((t) => (
            <View
              onPress={() => {
                name.set(t.name)
                desc.set(t.desc)
              }}
              accessibilityRole="button"
              style={{
                height: 32,
                flexDirection: "row",
                alignItems: "center",
                borderRadius: 999,
                backgroundColor: "#fff",
                paddingHorizontal: 12,
                boxShadow: "inset 0 0 0 1px rgba(0,0,0,.09)",
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.65)" }}>
                {t.name}
              </Text>
            </View>
          ))}
        </View>

        <View
          onPress={submit}
          disabled={!ok()}
          accessibilityRole="button"
          style={{
            marginTop: 24,
            height: 48,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 999,
            backgroundColor: "#141414",
            opacity: ok() ? 1 : 0.3,
          }}
        >
          <Text style={{ fontSize: 16, fontWeight: "500", color: "#fff" }}>
            Create bot
          </Text>
        </View>
      </Scroll>
    </View>
  )
}
