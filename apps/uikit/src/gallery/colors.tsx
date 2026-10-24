// 组件页：ColorArea / ColorField / ColorPicker / ColorSlider / ColorSwatch /
// ColorSwatchPicker。
//
// 依据 color-area.css、color-field.css、color-picker.css、color-slider.css、
// color-swatch.css、color-swatch-picker.css。
//
// 差异（COMPAT C-C1）：HeroUI 用 React Aria 的 Color 对象做 HSL/RGB/Hex 互转与
// 无障碍值播报；这里用一组本地转换函数（sRGB ↔ HSV），够演示与实用了，但没有
// 广色域（P3）与色彩空间元数据。

import { signal, Text, View } from "nsh"
import { token } from "nsh"
import { Canvas } from "nsh/canvas"
import { Example, Page, Row } from "./Page"
import { InputField, Label } from "../components/Forms"
import { Icon } from "../components/Icon"
import { radius, shadow } from "../theme"

const tc = (n: string) => token(n as never)

/* ── 颜色工具：sRGB hex ↔ HSV（够本项目用；见 COMPAT C-C1） ─────────────── */
function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const h6 = hex.replace("#", "")
  const r = parseInt(h6.slice(0, 2), 16) / 255
  const g = parseInt(h6.slice(2, 4), 16) / 255
  const b = parseInt(h6.slice(4, 6), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  let h = 0
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h, s: max === 0 ? 0 : d / max, v: max }
}

function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = v - c
  let r = 0
  let g = 0
  let b = 0
  if (h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const to = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, "0")
  return `#${to(r)}${to(g)}${to(b)}`
}

/* ── ColorArea ─────────────────────────────────────────────────────────────
 * color-area.css：`w-full max-w-56 aspect-square rounded-2xl`，底色是
 * 饱和度/明度的二维渐变，内描边 `inset 0 0 0 1px rgba(0,0,0,.1)`；手柄是一个
 * 带白描边的小圆。
 */
export function ColorAreaPage() {
  const color = signal("#0485f7")
  return (
    <Page title="ColorArea" description="二维取色：横轴饱和度、纵轴明度，色相由外层滑块或输入决定。">
      <Example title="饱和度 × 明度" note="底色两层渐变叠加：白色→当前色相（横向），再叠一层黑色（纵向）。" layout="column">
        <ColorArea color={color()} onChange={(hex) => color.set(hex)} />
        <Text style={{ fontSize: 13, color: tc("muted") }}>当前：{color()}</Text>
      </Example>
    </Page>
  )
}

export function ColorArea(props: { color: string; onChange: (hex: string) => void }) {
  const hsv = () => hexToHsv(props.color)
  // 用 Canvas 画渐变（两层渐变叠加比 backgroundImage 的组合更可控）。
  return (
    <View
      style={{
        width: "100%",
        maxWidth: 224,
        aspectRatio: 1,
        borderRadius: radius["2xl"],
        boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.1)",
        overflow: "hidden",
      }}
    >
      <Canvas
        style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}
        draw={(ctx) => {
          const w = ctx.canvas.width
          const h = ctx.canvas.height
          ctx.save()
          // 横向：白 → 纯色相
          const gx = ctx.createLinearGradient(0, 0, w, 0)
          gx.addColorStop(0, "#ffffff")
          gx.addColorStop(1, hsvToHex(hsv().h, 1, 1))
          ctx.fillStyle = gx
          ctx.fillRect(0, 0, w, h)
          // 纵向：透明 → 黑
          const gy = ctx.createLinearGradient(0, 0, 0, h)
          gy.addColorStop(0, "rgba(0,0,0,0)")
          gy.addColorStop(1, "#000000")
          ctx.fillStyle = gy
          ctx.fillRect(0, 0, w, h)
          ctx.restore()
        }}
      />
      {/* 手柄：按当前 s/v 定位 */}
      <View
        style={{
          position: "absolute",
          left: `${String(hsv().s * 100)}%` as `${number}%`,
          top: `${String((1 - hsv().v) * 100)}%` as `${number}%`,
          width: 14,
          height: 14,
          marginLeft: -7,
          marginTop: -7,
          borderRadius: 999,
          borderWidth: 2,
          borderColor: "#ffffff",
          backgroundColor: props.color,
          boxShadow: "0 1px 4px rgba(0,0,0,0.3)",
        }}
      />
    </View>
  )
}

/* ── ColorSlider ───────────────────────────────────────────────────────────
 * color-slider.css：20pt 高的轨道 + 20pt 白色描边的手柄；两端各有一段"半格"
 * 用来盖住圆角（CSS 的 ::before/::after），这里简化成圆角轨道。
 */
export function ColorSliderPage() {
  const color = signal("#0485f7")
  const hsv = () => hexToHsv(color())
  return (
    <Page title="ColorSlider" description="单通道滑块：色相、饱和度或明度；轨道本身是通道的颜色渐变。">
      <Example title="色相" note="轨道从左到右走完 360° 色相，手柄位置即当前色相。">
        <View style={{ width: "100%", maxWidth: 320, gap: 6 }}>
          <Text style={{ fontSize: 14, fontWeight: "500", color: tc("foreground") }}>色相</Text>
          <View style={{ height: 20, borderRadius: radius["2xl"], overflow: "hidden" }}>
            <Canvas
              style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}
              draw={(ctx) => {
                const g = ctx.createLinearGradient(0, 0, ctx.canvas.width, 0)
                for (let i = 0; i <= 12; i++) {
                  g.addColorStop(i / 12, hsvToHex((i / 12) * 360, 1, 1))
                }
                ctx.fillStyle = g
                ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
              }}
            />
            <View
              style={{
                position: "absolute",
                left: `${String((hsv().h / 360) * 100)}%` as `${number}%`,
                top: 0,
                bottom: 0,
                width: 20,
                marginLeft: -10,
                borderWidth: 3,
                borderColor: "#ffffff",
                borderRadius: radius["2xl"],
                backgroundColor: color(),
                boxShadow: shadow().overlay,
              }}
            />
          </View>
          <Text style={{ fontSize: 12, color: tc("muted") }}>H {String(Math.round(hsv().h))}°</Text>
        </View>
      </Example>

      <Example title="饱和度与明度" note="通道不同，轨道渐变的两端不同。" layout="column">
        <View style={{ width: "100%", maxWidth: 320, gap: 6 }}>
          <Text style={{ fontSize: 13, color: tc("muted") }}>饱和度</Text>
          <View style={{ height: 20, borderRadius: radius["2xl"], overflow: "hidden" }}>
            <Canvas
              style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}
              draw={(ctx) => {
                const g = ctx.createLinearGradient(0, 0, ctx.canvas.width, 0)
                g.addColorStop(0, hsvToHex(hsv().h, 0, hsv().v))
                g.addColorStop(1, hsvToHex(hsv().h, 1, hsv().v))
                ctx.fillStyle = g
                ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
              }}
            />
            <View
              style={{
                position: "absolute",
                left: `${String(hsv().s * 100)}%` as `${number}%`,
                top: 0,
                bottom: 0,
                width: 20,
                marginLeft: -10,
                borderWidth: 3,
                borderColor: "#ffffff",
                borderRadius: radius["2xl"],
                backgroundColor: color(),
                boxShadow: shadow().overlay,
              }}
            />
          </View>
        </View>
        <View style={{ width: "100%", maxWidth: 320, gap: 6 }}>
          <Text style={{ fontSize: 13, color: tc("muted") }}>明度</Text>
          <View style={{ height: 20, borderRadius: radius["2xl"], overflow: "hidden" }}>
            <Canvas
              style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}
              draw={(ctx) => {
                const g = ctx.createLinearGradient(0, 0, ctx.canvas.width, 0)
                g.addColorStop(0, "#000000")
                g.addColorStop(1, hsvToHex(hsv().h, hsv().s, 1))
                ctx.fillStyle = g
                ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
              }}
            />
            <View
              style={{
                position: "absolute",
                left: `${String(hsv().v * 100)}%` as `${number}%`,
                top: 0,
                bottom: 0,
                width: 20,
                marginLeft: -10,
                borderWidth: 3,
                borderColor: "#ffffff",
                borderRadius: radius["2xl"],
                backgroundColor: color(),
                boxShadow: shadow().overlay,
              }}
            />
          </View>
        </View>
      </Example>
    </Page>
  )
}

/* ── ColorSwatch / ColorSwatchPicker ───────────────────────────────────────
 * color-swatch.css：`size-8`，底色叠在一层棋盘格上（表示透明），
 * `inset 0 0 0 1px rgba(0,0,0,.1)` 描边；`--circle` radius-2xl / `--square` radius-md。
 * color-swatch-picker.css：每个 swatch 外面一圈 2pt 的选中描边，选中时
 * 内部色块缩到 0.77，并出现一个勾。
 */
export function ColorSwatchPage() {
  return (
    <Page title="ColorSwatch" description="色块：透明色下面垫棋盘格，1px 内描边保证浅色也看得见。">
      <Example title="形状与尺寸" note="xs 16 / sm 24 / md 32 / lg 40 / xl 48；圆形与方形两套圆角。">
        <ColorSwatch color="#0485f7" />
        <ColorSwatch color="#17c964" shape="circle" />
        <ColorSwatch color="#f5a524" size="lg" />
        <ColorSwatch color="#ff383c" shape="circle" size="lg" />
        <ColorSwatch color="rgba(0,0,0,0.2)" />
      </Example>
    </Page>
  )
}

const SWATCH_SIZE = { xs: 16, sm: 24, md: 32, lg: 40, xl: 48 } as const

export function ColorSwatch(props: {
  color: string
  shape?: "circle" | "square"
  size?: keyof typeof SWATCH_SIZE
}) {
  const size = () => SWATCH_SIZE[props.size ?? "md"]
  const r = () => (props.shape === "square" ? radius.md : radius["2xl"])
  return (
    <View
      style={{
        width: size(),
        height: size(),
        borderRadius: r(),
        overflow: "hidden",
        boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.1)",
      }}
    >
      {/* 棋盘格（透明色的底） */}
      <View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "#efefef",
          backgroundImage:
            "repeating-conic-gradient(#efefef 0% 25%, #f7f7f7 0% 50%)",
        }}
      />
      <View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          borderRadius: r(),
          backgroundColor: props.color,
        }}
      />
    </View>
  )
}

/* ── ColorPicker ───────────────────────────────────────────────────────────
 * color-picker.css：一个触发器（色块 + 文本）+ 弹出的完整取色面板
 * （area + 两个 slider + hex 输入 + swatch 行）。
 */
export function ColorPickerPage() {
  const color = signal("#0485f7")
  const quick = ["#0485f7", "#17c964", "#f5a524", "#ff383c", "#8b5cf6", "#14b8a6"]
  return (
    <Page title="ColorPicker" description="完整取色器：色块触发器 + 二维面板 + 通道滑块 + hex 输入 + 预设色。">
      <Example title="组合面板" note="HeroUI 用 ColorPicker 把下面这些子件同步成一个值。" layout="column">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <ColorSwatch color={color()} size="lg" />
          <Text style={{ fontSize: 14, color: tc("foreground") }}>{color()}</Text>
        </View>
        <ColorArea color={color()} onChange={(hex) => color.set(hex)} />
        <View style={{ width: "100%", maxWidth: 320, gap: 4 }}>
          <Label>Hex</Label>
          <InputField
            value={color()}
            onChange={(t) => {
              if (/^#[0-9a-fA-F]{6}$/.test(t) || t === "") color.set(t)
            }}
            placeholder="#0485f7"
          />
        </View>
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          <Each of={quick}>
            {(c) => (
              <View
                onPress={() => color.set(c())}
                role="button"
                accessibilityLabel={c()}
                style={{
                  padding: 2,
                  borderRadius: radius["2xl"],
                  borderWidth: 2,
                  borderColor: color() === c() ? c() : "transparent",
                }}
              >
                <ColorSwatch color={c()} />
              </View>
            )}
          </Each>
        </View>
      </Example>
    </Page>
  )
}

export function ColorFieldPage() {
  const v = signal("#0485f7")
  return (
    <Page title="ColorField" description="只输入颜色值的字段：一个色块 + 一个文本框（可带通道标签）。">
      <Example title="Hex 输入" note="校验失败时描边变红并给出错误文案。" layout="column">
        <View style={{ width: "100%", maxWidth: 260, gap: 6 }}>
          <Label>强调色</Label>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <ColorSwatch color={/^#[0-9a-fA-F]{6}$/.test(v()) ? v() : "#000000"} />
            <View style={{ flex: 1 }}>
              <InputField value={v()} onChange={(t) => v.set(t)} placeholder="#0485f7" />
            </View>
          </View>
          <If when={!/^#[0-9a-fA-F]{6}$/.test(v())}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Icon name="alert-circle" size={12} color={tc("danger")} />
              <Text style={{ fontSize: 12, color: tc("danger") }}>需要 6 位十六进制，例如 #0485f7</Text>
            </View>
          </If>
        </View>
      </Example>
    </Page>
  )
}

export function ColorSwatchPickerPage() {
  const picked = signal("#17c964")
  const palette = [
    "#0485f7", "#17c964", "#f5a524", "#ff383c", "#8b5cf6", "#14b8a6", "#64748b", "#000000",
  ]
  return (
    <Page title="ColorSwatchPicker" description="一排预设色块：选中的那个外面一圈同色描边、内部缩一点并打勾。">
      <Example title="网格" note="每个 32pt，间距 8pt；`--stack` 变体是竖排。">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Each of={palette}>
            {(c) => (
              <View
                onPress={() => picked.set(c())}
                role="button"
                accessibilityLabel={c()}
                accessibilityState={{ selected: picked() === c() }}
                style={{
                  width: 32,
                  height: 32,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: radius["2xl"],
                  borderWidth: 2,
                  borderColor: picked() === c() ? c() : "transparent",
                }}
              >
                <View style={{ transform: [{ scale: picked() === c() ? 0.77 : 1 }] }}>
                  <ColorSwatch color={c()} shape="circle" />
                </View>
                <If when={picked() === c()}>
                  <View style={{ position: "absolute", alignItems: "center", justifyContent: "center" }}>
                    <Icon name="check" size={12} color="#ffffff" strokeWidth={3} />
                  </View>
                </If>
              </View>
            )}
          </Each>
        </View>
        <Text style={{ fontSize: 13, color: tc("muted") }}>选中：{picked()}</Text>
      </Example>
    </Page>
  )
}
