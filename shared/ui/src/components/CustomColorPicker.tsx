// CustomColorPicker —— 自由颜色选择器：色盘按钮 + 弹出取色面板（ColorArea + ColorSlider 色相条）。

import { Text, View, effect, signal, type ViewRef } from "nsh"
import { KitPopover, TShadow } from "../../../components/src/kit/kit"
import { ColorArea, ColorSlider, hexToHsv, hsvToHex } from "../../../components/src/kit/kit-colors"
import { COLORS } from "../data"
import { Icons } from "../../../components/src/Icons"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../components/src/kit/motion"

export interface CustomColorPickerProps {
  color: () => string
  onChange: (hex: string) => void
  size?: number
  activeShadow?: string
}

export function CustomColorPicker(props: CustomColorPickerProps) {
  const size = () => props.size ?? 28
  const open = signal(false)
  const anchor = signal<ViewRef | null>(null)

  // 初始 HSV 状态（hue 0..360, sat 0..1, val 0..1）
  const init = hexToHsv(props.color() || "#0485f7")
  const hue = signal(init.h)
  const sat = signal(init.s)
  const val = signal(init.v)

  // 当外部 color 改变时同步解析到内部状态
  effect(() => {
    const cur = props.color()
    const internalHex = hsvToHex(hue(), sat(), val())
    if (cur.toLowerCase() !== internalHex.toLowerCase()) {
      const hsv = hexToHsv(cur)
      hue.set(hsv.h)
      sat.set(hsv.s)
      val.set(hsv.v)
    }
  })

  const currentHex = () => hsvToHex(hue(), sat(), val())
  const isCustom = () => !COLORS.includes(props.color())
  const isSelected = () => isCustom() || open()

  const updateColor = (h: number, s: number, v: number) => {
    hue.set(h)
    sat.set(s)
    val.set(v)
    const nextHex = hsvToHex(h, s, v)
    props.onChange(nextHex)
  }

  return (
    <View ref={(node) => anchor.set(node)} style={{ position: "relative" }}>
      {/* 自由选色入口圆形按钮：彩虹渐变背景 */}
      <View
        onPress={() => open.update((v) => !v)}
        role="button"
        accessibilityLabel="自由选择颜色"
        style={{
          width: size(),
          height: size(),
          borderRadius: 999,
          backgroundImage:
            "conic-gradient(from 0deg, #ff3b30, #ff9500, #ffcc00, #34c759, #00c7be, #32ade6, #007aff, #5856d6, #af52de, #ff2d55, #ff3b30)",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: isSelected()
            ? props.activeShadow ?? "0 0 0 2px #fff, 0 0 0 4px #141414"
            : undefined,
          ...MOTION_FEEDBACK,
        }}
        hoverStyle={{ transform: [{ scale: 1.04 }] }}
        activeStyle={{ transform: [{ scale: 0.92 }] }}
        focusStyle={{ boxShadow: FOCUS_RING }}
      >
        <If when={isCustom()}>
          {/* 若当前选中的是自定义颜色，在中心显示当前颜色色块 */}
          <View
            style={{
              width: size() - 8,
              height: size() - 8,
              borderRadius: 999,
              backgroundColor: props.color(),
              borderWidth: 1.5,
              borderColor: "#ffffff",
            }}
          />
        </If>
        <If when={!isCustom()}>
          <View
            style={{
              width: size() - 10,
              height: size() - 10,
              borderRadius: 999,
              backgroundColor: "rgba(255,255,255,0.85)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icons name="plus" size={size() > 24 ? 12 : 10} color="#141414" strokeWidth={2.5} />
          </View>
        </If>
      </View>

      {/* 颜色面板浮层（带 ColorArea 与 ColorSlider 色相条） */}
      <KitPopover
        open={open}
        anchor={anchor}
        width={256}
        placement="top"
        align="center"
        onClose={() => open.set(false)}
        style={{
          borderRadius: 20,
          backgroundColor: "#ffffff",
          boxShadow: TShadow.overlay,
          padding: 14,
          gap: 12,
        }}
      >
        {/* 二维饱和度 / 明度取色面板 */}
        <ColorArea
          hue={hue}
          sat={sat}
          val={val}
          size={228}
          onPick={(s, v) => updateColor(hue(), s, v)}
        />

        {/* 色相滑块条（用户明确要求的渐变条） */}
        <ColorSlider
          value={() => hue() / 360}
          onPick={(f) => updateColor(f * 360, sat(), val())}
          extent={228}
        />

        {/* 底部当前颜色信息行 */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: 2,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 999,
                backgroundColor: currentHex(),
                borderWidth: 1.5,
                borderColor: "rgba(0,0,0,0.1)",
              }}
            />
            <Text
              style={{
                fontSize: 13.5,
                fontWeight: "600",
                letterSpacing: 0.5,
                color: "#141414",
              }}
            >
              {currentHex().toUpperCase()}
            </Text>
          </View>
          <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>自由选色</Text>
        </View>
      </KitPopover>
    </View>
  )
}
