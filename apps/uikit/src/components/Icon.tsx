// Icon —— HeroUI 页面里用的图标。
//
// NSH 没有 SVG 元素，矢量图形走 `<Canvas>` + `Path2D`（路径数据由平台原生
// 解析）。这里的 24×24 描边图标是 HeroUI（及其文档站的图标集）里反复出现的
// 那一套：`stroke-width 2`、`round` 端点、`currentColor` 语义。
//
// 与 HeroUI 的差异（COMPAT C-I1）：组件不读 CSS 的 `currentColor`，颜色由
// `color` 参数给；需要跟随主题色的场合传 `token("…")` 或主题类同色值。

import { Canvas, Path2D, type CanvasRenderingContext2D } from "nsh/canvas"
import { View } from "nsh"
import { token } from "nsh"

type Shape =
  | { t: "path"; d: string; fill?: boolean }
  | { t: "circle"; cx: number; cy: number; r: number; fill?: boolean }
  | { t: "rect"; x: number; y: number; w: number; h: number; rx?: number; fill?: boolean }

const P = (d: string, fill = false): Shape => ({ t: "path", d, fill })
const C = (cx: number, cy: number, r: number, fill = false): Shape => ({ t: "circle", cx, cy, r, fill })
const R = (x: number, y: number, w: number, h: number, rx = 0, fill = false): Shape => ({
  t: "rect",
  x,
  y,
  w,
  h,
  rx,
  fill,
})

/**
 * 图标表。名字取 HeroUI 文档里出现过的语义（chevron-down、check、x…），
 * 几何是 lucide 风格的 24×24 描边路径。
 */
export const GLYPHS: Record<string, Shape[]> = {
  // 导航与方向
  "chevron-down": [P("m6 9 6 6 6-6")],
  "chevron-up": [P("m18 15-6-6-6 6")],
  "chevron-left": [P("m15 18-6-6 6-6")],
  "chevron-right": [P("m9 18 6-6-6-6")],
  "chevrons-up-down": [P("m7 15 5 5 5-5M7 9l5-5 5 5")],
  "arrow-right": [P("M5 12h14M13 6l6 6-6 6")],
  "arrow-up": [P("M12 19V5M6 11l6-6 6 6")],
  "arrow-left": [P("M19 12H5M11 18l-6-6 6-6")],
  "arrow-up-right": [P("M7 17 17 7M8 7h9v9")],
  "corner-down-left": [P("M20 4v7a4 4 0 0 1-4 4H4M9 10l-5 5 5 5")],

  // 状态
  check: [P("m5 12 5 5L20 7")],
  "check-check": [P("m2 12 5 5L17 7M13 17l1.5 1.5L22 11")],
  x: [P("M6 6l12 12M18 6 6 18")],
  minus: [P("M5 12h14")],
  plus: [P("M12 5v14M5 12h14")],
  info: [C(12, 12, 8.5), P("M12 11v5M12 8h.01")],
  alert: [P("M12 4 3 20h18L12 4Z"), P("M12 10v4M12 17h.01")],
  "alert-circle": [C(12, 12, 8.5), P("M12 8v5M12 16h.01")],
  "check-circle": [C(12, 12, 8.5), P("m8.5 12 2.5 2.5 4.5-5")],
  "x-circle": [C(12, 12, 8.5), P("m9 9 6 6M15 9l-6 6")],
  "help-circle": [C(12, 12, 8.5), P("M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7v.3M12 17h.01")],
  "loader": [P("M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8")],

  // 编辑与操作
  search: [C(11, 11, 6.5), P("m20 20-4.2-4.2")],
  close: [P("M6 6l12 12M18 6 6 18")],
  copy: [R(9, 9, 12, 12, 2), P("M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1")],
  trash: [P("M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v5M14 11v5")],
  "pencil": [P("M4 20h4L20 8l-4-4L4 16v4Z")],
  "more-horizontal": [C(5, 12, 1.4, true), C(12, 12, 1.4, true), C(19, 12, 1.4, true)],
  "more-vertical": [C(12, 5, 1.4, true), C(12, 12, 1.4, true), C(12, 19, 1.4, true)],
  settings: [
    C(12, 12, 3),
    P("M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"),
  ],
  filter: [P("M3 5h18l-7 8v6l-4 2v-8L3 5Z")],
  download: [P("M12 4v11M7 11l5 5 5-5M5 20h14")],
  upload: [P("M12 20V9M7 13l5-5 5 5M5 4h14")],
  "external-link": [P("M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5")],
  refresh: [P("M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6")],

  // 表单与集合
  calendar: [R(3.5, 5, 17, 15.5, 2.5), P("M3.5 10h17M8 3v4M16 3v4")],
  clock: [C(12, 12, 8.5), P("M12 7.5V12l3 2")],
  "eye": [P("M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"), C(12, 12, 3)],
  "eye-off": [P("M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-3 3.7M6.4 8.2A17 17 0 0 0 2.5 12S6 18 12 18c1.3 0 2.5-.3 3.6-.7"), P("M9.9 9.9a3 3 0 0 0 4.2 4.2")],
  lock: [R(4.5, 10.5, 15, 10, 2.5), P("M8 10.5V8a4 4 0 0 1 8 0v2.5")],
  star: [P("m12 3.8 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8L12 3.8Z")],
  "star-filled": [P("m12 3.8 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8L12 3.8Z", true)],
  heart: [P("M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20Z")],
  bookmark: [P("M6 3h12v18l-6-4.5L6 21V3Z")],
  grid: [R(3.5, 3.5, 7, 7, 1.5), R(13.5, 3.5, 7, 7, 1.5), R(3.5, 13.5, 7, 7, 1.5), R(13.5, 13.5, 7, 7, 1.5)],
  list: [P("M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01")],
  "layout": [R(3.5, 3.5, 17, 17, 2.5), P("M3.5 9.5h17M9.5 9.5V20.5")],
  "sliders": [P("M4 7h9M17 7h3M4 17h3M11 17h9"), C(15, 7, 2), C(9, 17, 2)],
  "briefcase": [R(3, 7.5, 18, 13, 2.5), P("M8.5 7.5V5.5a1.5 1.5 0 0 1 1.5-1.5h4a1.5 1.5 0 0 1 1.5 1.5v2M3 12h18")],
  "flag": [P("M5 21V4h10l-1.5 4L15 12H5")],
  "bell": [P("M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15L6 16.5ZM10 20.5a2.2 2.2 0 0 0 4 0")],
  "user": [C(12, 8.5, 3.8), P("M4.5 20.5a7.5 7.5 0 0 1 15 0")],
  "users": [C(9.5, 8.5, 3.5), P("M3 20a6.5 6.5 0 0 1 13 0M16.5 5.4a3.5 3.5 0 0 1 0 6.7M18 20a6.5 6.5 0 0 0-2-4.7")],
  "mail": [R(3.5, 5.5, 17, 13, 2.5), P("m4.5 7 7.5 6 7.5-6")],
  "phone": [P("M7 3.5h3l1.5 4-2 1.5a10.5 10.5 0 0 0 5.5 5.5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16.5 16.5 0 0 1 5 5.5a2 2 0 0 1 2-2Z")],
  "link": [P("M10 13.5a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 1 0-5.7-5.7L11.5 6.3"), P("M14 10.5a4 4 0 0 0-5.7 0L5.5 13.3a4 4 0 1 0 5.7 5.7l1.3-1.3")],
  "file": [P("M14 3.5H7A2 2 0 0 0 5 5.5v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5l-5-5Z"), P("M14 3.5v5h5")],
  "folder": [P("M3.5 8.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-9.5Z")],
  "image": [R(3.5, 4.5, 17, 15, 2.5), C(9, 10, 1.8), P("m4.5 17 4.5-4.5 3 3 2.5-2 5 4.5")],
  "globe": [C(12, 12, 8.5), P("M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5S9.6 5.9 12 3.5Z")],
  "sun": [C(12, 12, 4), P("M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4")],
  "moon": [P("M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z")],
  "monitor": [R(3, 4.5, 18, 13, 2.5), P("M9 21h6M12 17.5V21")],
  "volume": [P("M4 9.5h3l5-4v13l-5-4H4v-5Z"), P("M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12")],
  "zap": [P("M13 3 5.5 13.5H12L11 21l7.5-10.5H12L13 3Z")],
  "play": [P("M8 5.5v13l10.5-6.5L8 5.5Z", true)],
  "pause": [R(7, 5, 3.5, 14, 1, true), R(13.5, 5, 3.5, 14, 1, true)],
  "stop": [R(6.5, 6.5, 11, 11, 1.5, true)],
  "mic": [R(9, 3, 6, 11.5, 3), P("M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21")],
  "code": [P("m8 8-5 4 5 4M16 8l5 4-5 4")],
  "terminal": [R(3.5, 4.5, 17, 15, 2.5), P("m7.5 10 2.5 2.2-2.5 2.3M12.5 14.5h4")],
  "keyboard": [R(2.5, 6.5, 19, 11, 2.5), P("M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M8 13.5h8")],
  "tool": [P("M14.5 6.5a3.5 3.5 0 0 1-4.6 4.6L5 16l3 3 4.9-4.9a3.5 3.5 0 0 1 4.6-4.6l-2 2-1 2 2-1 2-2Z")],
  "home": [P("M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.5H9v5.5H5.5A1.5 1.5 0 0 1 4 19v-8.5Z")],
  "map-pin": [P("M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z"), C(12, 10, 2.3)],
  "shopping-cart": [C(9, 20.5, 1.6), C(18, 20.5, 1.6), P("M2.5 4h3l2.5 11h11l2-8H6.5")],
  "credit-card": [R(2.5, 5.5, 19, 13, 2.5), P("M2.5 10h19")],
  "tag": [P("M11.5 3.5H20a.5.5 0 0 1 .5.5v8.5L11 21 3 13 11.5 3.5Z"), C(16.5, 7.5, 1.4)],
  "bookmark-plus": [P("M6 3h12v18l-6-4.5L6 21V3Z"), P("M12 7v6M9 10h6")],
  "sparkles": [P("M12 3.5 13.8 9a2 2 0 0 0 1.2 1.2l5.5 1.8-5.5 1.8a2 2 0 0 0-1.2 1.2L12 20.5 10.2 15A2 2 0 0 0 9 13.8L3.5 12 9 10.2A2 2 0 0 0 10.2 9L12 3.5Z")],
  "bot": [R(4.5, 8, 15, 11.5, 3), P("M12 4.5v3.5M8.5 20v1.5M15.5 20v1.5"), C(9.5, 13.5, 1.3, true), C(14.5, 13.5, 1.3, true), P("M9.8 17h4.4")],
}

export type IconName = keyof typeof GLYPHS

/** 主题色名（`text-accent` 这种类名用的 token）。 */
export type IconColor = string

/**
 * 一个描边图标。`color` 想要跟随主题时传 `token("foreground")` 之类。
 * `size` 是 24pt 网格的缩放（HeroUI 的 `size-4` = 16、`size-5` = 20）。
 */
export function Icon(props: {
  name: IconName
  size?: number
  color?: string
  strokeWidth?: number
}) {
  const size = props.size ?? 16
  const strokeWidth = props.strokeWidth ?? 2
  const color = () => props.color ?? token("foreground")
  const k = size / 24
  return (
    <Canvas
      style={{ width: size, height: size, flexShrink: 0 }}
      draw={(ctx) => {
        ctx.save()
        ctx.scale(k, k)
        ctx.lineWidth = strokeWidth
        ctx.lineCap = "round"
        ctx.lineJoin = "round"
        const c = color()
        // 未知名字不崩：这张表只收本 kit 用得到的图标，写错了就当空图。
        for (const s of GLYPHS[props.name] ?? []) drawShape(ctx, s, c)
        ctx.restore()
      }}
    />
  )
}

function drawShape(ctx: CanvasRenderingContext2D, s: Shape, color: string) {
  const path = new Path2D()
  switch (s.t) {
    case "path":
      path.addPath(new Path2D(s.d))
      break
    case "circle":
      path.arc(s.cx, s.cy, s.r, 0, Math.PI * 2)
      break
    case "rect":
      if (s.rx) path.roundRect(s.x, s.y, s.w, s.h, s.rx)
      else path.rect(s.x, s.y, s.w, s.h)
      break
  }
  if (s.fill) {
    ctx.fillStyle = color
    ctx.fill(path)
  } else {
    ctx.strokeStyle = color
    ctx.stroke(path)
  }
}

/** 一个圆环形的加载指示（HeroUI 的 `Spinner` 形状）。 */
export function SpinnerRing(props: { size?: number; color?: string; strokeWidth?: number }) {
  const size = props.size ?? 16
  const strokeWidth = props.strokeWidth ?? 2
  const k = size / 24
  return (
    <View style={{ width: size, height: size, flexShrink: 0, animationName: "spin", animationDuration: "0.75s", animationIterationCount: "infinite", animationTimingFunction: "linear" }}>
      <Canvas
        style={{ width: size, height: size }}
        draw={(ctx) => {
          ctx.save()
          ctx.scale(k, k)
          const c = props.color ?? token("muted")
          ctx.strokeStyle = c
          ctx.globalAlpha = 0.25
          ctx.lineWidth = strokeWidth
          ctx.beginPath()
          ctx.arc(12, 12, 9, 0, Math.PI * 2)
          ctx.stroke()
          ctx.globalAlpha = 1
          ctx.lineCap = "round"
          ctx.beginPath()
          ctx.arc(12, 12, 9, -Math.PI / 2, Math.PI * 0.75)
          ctx.stroke()
          ctx.restore()
        }}
      />
    </View>
  )
}
