// JournalBook —— 复刻 Geist Book 3D 精装结构（49:60 比例 / stripe & simple 双变体 /
// 平滑立体纸页切口 + 封底阴影 + 双层 --ds-book-bind 书脊折痕 + 左书脊 3D 翻掀），
// 辅以克制轻盈的手账松紧绑带、燕尾丝带书签与和纸贴条。

import { Canvas, Text, View, signal } from "nsgo"
import { Button } from "nsgo/base"
import { FOCUS_RING } from "../../../components/src/kit/motion"

export interface JournalBookProps {
  title: string
  subtitle?: string
  footer: string
  variant?: "stripe" | "simple"
  width?: number
  color: string
  paperColor?: string
  backColor?: string
  textColor?: string
  mutedColor?: string
  bandColor: string
  ribbonColor: string
  washiLabel?: string
  dark?: boolean
  accessibilityLabel: string
  onPress: () => void
}

export interface JournalBookSize {
  width: number
  height: number
  gap: number
}

/** 按书架可用宽度返回手账尺寸（保留 Geist Book 49:60 比例，预留右侧立体纸页厚度）。 */
export function journalBookSize(shelfWidth: number): JournalBookSize {
  if (shelfWidth > 0 && shelfWidth < 340) {
    const width = 118
    return {
      width,
      height: Math.round((width * 60) / 49),
      gap: 10,
    }
  }
  const width = 140
  return {
    width,
    height: Math.round((width * 60) / 49),
    gap: 18,
  }
}

/** 精确复刻 Geist `--ds-book-bind` 双层书脊折痕（暗面沟槽 + 高光棱线）。 */
function BookBindOverlay(props: { width: number }) {
  return (
    <View
      accessibilityElementsHidden
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        left: 0,
        width: props.width,
        pointerEvents: "none",
      }}
    >
      <Canvas
        style={{ width: "100%", height: "100%" }}
        draw={(ctx, size) => {
          ctx.clearRect(0, 0, size.width, size.height)
          const dark = ctx.createLinearGradient(0, 0, size.width, 0)
          dark.addColorStop(0, "rgba(0,0,0,0.03)")
          dark.addColorStop(0.12, "rgba(0,0,0,0.10)")
          dark.addColorStop(0.30, "rgba(0,0,0,0)")
          dark.addColorStop(0.50, "rgba(0,0,0,0.02)")
          dark.addColorStop(0.735, "rgba(0,0,0,0.22)")
          dark.addColorStop(0.7525, "rgba(0,0,0,0.48)")
          dark.addColorStop(0.8525, "rgba(0,0,0,0.14)")
          dark.addColorStop(1, "rgba(0,0,0,0)")
          ctx.fillStyle = dark
          ctx.fillRect(0, 0, size.width, size.height)

          const spec = ctx.createLinearGradient(0, 0, size.width, 0)
          spec.addColorStop(0, "rgba(255,255,255,0)")
          spec.addColorStop(0.12, "rgba(255,255,255,0)")
          spec.addColorStop(0.2925, "rgba(255,255,255,0.32)")
          spec.addColorStop(0.505, "rgba(255,255,255,0)")
          spec.addColorStop(0.7525, "rgba(255,255,255,0)")
          spec.addColorStop(0.91, "rgba(255,255,255,0.30)")
          spec.addColorStop(1, "rgba(255,255,255,0)")
          ctx.fillStyle = spec
          ctx.fillRect(0, 0, size.width, size.height)
        }}
      />
    </View>
  )
}

/** 底部克制燕尾丝带书签。 */
function RibbonBookmark(props: { top: number; left: number; color: string }) {
  return (
    <View
      accessibilityElementsHidden
      style={{
        position: "absolute",
        top: props.top,
        left: props.left,
        width: 10,
        height: 12,
        pointerEvents: "none",
      }}
    >
      <Canvas
        style={{ width: "100%", height: "100%" }}
        draw={(ctx, size) => {
          const w = size.width
          const h = size.height
          ctx.clearRect(0, 0, w, h)

          ctx.beginPath()
          ctx.moveTo(0.5, 0)
          ctx.lineTo(w - 0.5, 0)
          ctx.lineTo(w - 0.5, h - 0.5)
          ctx.lineTo(w / 2, h - 4)
          ctx.lineTo(0.5, h - 0.5)
          ctx.closePath()
          ctx.fillStyle = props.color
          ctx.fill()

          ctx.fillStyle = "rgba(255,255,255,0.20)"
          ctx.fillRect(0.5, 0, 2, h - 2)
        }}
      />
    </View>
  )
}

/** Geist DefaultIllustration 启发的手账封面几何徽章（重叠双圆 + 透镜交集）。 */
function SimpleJournalEmblem(props: { width: number; height: number }) {
  return (
    <Canvas
      style={{ width: props.width, height: props.height }}
      draw={(ctx, size) => {
        ctx.clearRect(0, 0, size.width, size.height)
        const r = Math.min(size.width, size.height * 0.62) * 0.48
        const cx = size.width / 2
        const topCy = size.height / 2 - r * 0.56
        const botCy = size.height / 2 + r * 0.56

        ctx.beginPath()
        ctx.arc(cx, topCy, r, 0, Math.PI * 2)
        ctx.fillStyle = "#F4C95D"
        ctx.fill()

        ctx.beginPath()
        ctx.arc(cx, botCy, r, 0, Math.PI * 2)
        ctx.fillStyle = "#E06D53"
        ctx.fill()

        ctx.save()
        ctx.beginPath()
        ctx.arc(cx, topCy, r, 0, Math.PI * 2)
        ctx.clip()
        ctx.beginPath()
        ctx.arc(cx, botCy, r, 0, Math.PI * 2)
        ctx.fillStyle = "#FAF6EE"
        ctx.fill()
        ctx.restore()
      }}
    />
  )
}

/** stripe 变体左下角 Geist 几何小三角标。 */
function StripeTriangleMark(props: { color: string }) {
  return (
    <Canvas
      style={{ width: 14, height: 14 }}
      draw={(ctx) => {
        ctx.clearRect(0, 0, 14, 14)
        ctx.beginPath()
        ctx.moveTo(7, 2)
        ctx.lineTo(12.5, 12)
        ctx.lineTo(1.5, 12)
        ctx.closePath()
        ctx.fillStyle = props.color
        ctx.fill()
      }}
    />
  )
}

/** 3D 精装手账本组件（平滑 Geist 立体书盒 + 克制手账绑带与丝带书签）。 */
export default function JournalBook(props: JournalBookProps) {
  const variant = props.variant ?? "stripe"
  const w = props.width ?? 140
  const h = Math.round((w * 60) / 49)
  const dark = !!props.dark
  const paperColor = props.paperColor ?? "#FAF8F4"
  const backColor = props.backColor ?? (dark ? "#203939" : "#E4DFD5")
  const fg = props.textColor ?? (dark ? "#FFFFFF" : "#18181B")
  const muted = props.mutedColor ?? (dark ? "rgba(255,255,255,0.68)" : "rgba(24,24,27,0.52)")
  const bindW = Math.max(12, Math.round(w * 0.085))

  const hovered = signal(false)
  const hoverShift = () => (hovered() ? 5 : 0)

  return (
    <Button
      onPress={props.onPress}
      onMouseEnter={() => { hovered.set(true) }}
      onMouseLeave={() => { hovered.set(false) }}
      accessibilityLabel={props.accessibilityLabel}
      focusStyle={{ boxShadow: FOCUS_RING }}
      style={{
        position: "relative",
        width: w + 10,
        height: h + 10,
        overflow: "visible",
        backgroundColor: "transparent",
      }}
    >
      {/* Layer 1: 立体封底（干净的 Geist 多层阴影） */}
      <View
        accessibilityElementsHidden
        style={{
          position: "absolute",
          top: 2,
          left: 7,
          width: w - 1,
          height: h - 2,
          borderTopLeftRadius: 6,
          borderBottomLeftRadius: 6,
          borderTopRightRadius: 4,
          borderBottomRightRadius: 4,
          backgroundColor: backColor,
          boxShadow: "0 1px 1px rgba(0,0,0,0.02), 0 4px 8px -4px rgba(0,0,0,0.12), 0 16px 24px -8px rgba(0,0,0,0.08)",
          pointerEvents: "none",
          transform: [{ translateX: hoverShift() }],
          transitionProperty: "transform",
          transitionDuration: 250,
          transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      />

      {/* Layer 2: 平滑干净的右侧书页厚度（Geist 原版渐白切口，无杂乱条纹） */}
      <View
        accessibilityElementsHidden
        style={{
          position: "absolute",
          top: 3,
          left: w - 4,
          width: 10,
          height: h - 6,
          borderTopRightRadius: 2,
          borderBottomRightRadius: 2,
          backgroundColor: "#FAFAFA",
          backgroundImage: "linear-gradient(90deg, #E2E2E2 0%, #F5F5F5 38%, #FFFFFF 100%)",
          borderTopWidth: 0.5,
          borderBottomWidth: 0.5,
          borderRightWidth: 0.5,
          borderColor: "rgba(0,0,0,0.08)",
          pointerEvents: "none",
          transform: [{ translateX: hoverShift() }],
          transitionProperty: "transform",
          transitionDuration: 250,
          transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      />

      {/* Layer 3: 底部克制燕尾丝带书签 */}
      <RibbonBookmark
        top={h - 2}
        left={w - 30}
        color={props.ribbonColor}
      />

      {/* Layer 4: 沿左书脊 3D 翻掀的精装手账封面 */}
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: w,
          height: h,
          borderTopLeftRadius: 6,
          borderBottomLeftRadius: 6,
          borderTopRightRadius: 4,
          borderBottomRightRadius: 4,
          backgroundColor: variant === "simple" ? props.color : paperColor,
          overflow: "hidden",
          borderWidth: 1,
          borderColor: dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.08)",
          transformOrigin: "0% 50%",
          transform: [
            { perspective: 900 },
            { rotateY: hovered() ? "-20deg" : "0deg" },
          ],
          boxShadow: hovered()
            ? "8px 14px 24px -10px rgba(0,0,0,0.22), inset 0 1px 1px rgba(255,255,255,0.45)"
            : "0 1px 1px rgba(0,0,0,0.02), 0 4px 8px -4px rgba(0,0,0,0.10), inset 0 1px 1px rgba(255,255,255,0.45)",
          transitionProperty: "transform, shadow",
          transitionDuration: 250,
          transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        <If
          when={variant === "stripe"}
          else={
            /* simple 变体：纯净全幅色封面 + Geist 几何徽章 */
            <View
              style={{
                flex: 1,
                position: "relative",
                backgroundColor: props.color,
                paddingTop: 14,
                paddingBottom: 12,
                paddingLeft: bindW + 10,
                paddingRight: 20,
                justifyContent: "space-between",
              }}
            >
              <View style={{ gap: 4 }}>
                <Text
                  style={{
                    fontSize: Math.round(w * 0.118),
                    lineHeight: Math.round(w * 0.148),
                    fontWeight: "700",
                    letterSpacing: -0.3,
                    color: fg,
                  }}
                >
                  {props.title}
                </Text>
                <Text style={{ fontSize: 10, fontWeight: "500", color: muted }}>
                  {props.footer}
                </Text>
              </View>

              <View style={{ alignItems: "flex-start" }}>
                <SimpleJournalEmblem width={28} height={42} />
              </View>
            </View>
          }
        >
          {/* stripe 变体：上下 50/50（上部饱和色带 + 轻巧和纸贴条 / 下部纯净纸白 + Geist 小三角） */}
          <View style={{ flex: 1, flexDirection: "column" }}>
            <View
              style={{
                flex: 1,
                position: "relative",
                backgroundColor: props.color,
                overflow: "hidden",
                paddingTop: 10,
                paddingRight: 18,
                paddingLeft: bindW + 8,
                alignItems: "flex-end",
                justifyContent: "flex-start",
              }}
            >
              <If when={!!props.washiLabel}>
                <View
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    borderRadius: 2,
                    backgroundColor: "rgba(255,252,244,0.82)",
                    transform: [{ rotate: "-3deg" }],
                    boxShadow: "0 1px 2px rgba(0,0,0,0.06)",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 7.5,
                      fontWeight: "600",
                      letterSpacing: 1.1,
                      color: "rgba(24,24,27,0.64)",
                    }}
                  >
                    {props.washiLabel}
                  </Text>
                </View>
              </If>
            </View>

            <View
              style={{
                flex: 1,
                position: "relative",
                backgroundColor: paperColor,
                backgroundImage: "linear-gradient(180deg, rgba(255,255,255,0.85) 0%, rgba(242,239,233,0.45) 100%)",
                paddingTop: 10,
                paddingBottom: 11,
                paddingLeft: bindW + 9,
                paddingRight: 18,
                justifyContent: "space-between",
              }}
            >
              <Text
                style={{
                  fontSize: Math.round(w * 0.112),
                  lineHeight: Math.round(w * 0.142),
                  fontWeight: "700",
                  letterSpacing: -0.3,
                  color: fg,
                }}
              >
                {props.title}
              </Text>

              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <StripeTriangleMark color={fg} />
                <Text style={{ fontSize: 10, fontWeight: "500", color: muted }}>
                  {props.footer}
                </Text>
              </View>
            </View>
          </View>
        </If>

        {/* 左侧 Geist --ds-book-bind 双层书脊折痕 */}
        <BookBindOverlay width={bindW} />

        {/* 右侧纤细手账松紧绑带 */}
        <View
          accessibilityElementsHidden
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            right: 10,
            width: 5,
            backgroundColor: props.bandColor,
            boxShadow: "-1px 0 2px rgba(0,0,0,0.14), 1px 0 1px rgba(0,0,0,0.10)",
            pointerEvents: "none",
          }}
        />
      </View>
    </Button>
  )
}
