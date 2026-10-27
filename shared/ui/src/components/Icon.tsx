// Icons —— 界面图标的矢量定义（Canvas + Path2D）。
//
// NSH 没有 SVG 元素：这里用 `<Canvas>` + `Path2D`（SVG path 数据由平台原生
// 解析）绘制，`stroke` / `fill` 与颜色由 props 给，尺寸可缩放。

import { Canvas, Path2D, type CanvasRenderingContext2D } from "nsh"
import { View } from "nsh"

type Shape =
  | { t: "path"; d: string; fill?: boolean; opacity?: number }
  | { t: "circle"; cx: number; cy: number; r: number; fill?: boolean; opacity?: number; strokeWidth?: number }
  | { t: "rect"; x: number; y: number; w: number; h: number; rx?: number; fill?: boolean; opacity?: number }
  | { t: "ellipse"; cx: number; cy: number; rx: number; ry: number; fill?: boolean }

type Spec = Shape[]

const P = (d: string, fill = false): Shape => ({ t: "path", d, fill })
const C = (cx: number, cy: number, r: number, fill = false): Shape => ({ t: "circle", cx, cy, r, fill })
const R = (x: number, y: number, w: number, h: number, rx = 0, fill = false): Shape => ({ t: "rect", x, y, w, h, rx, fill })

/** 每个图标 = 一组 SVG 子元素，顺序与属性一致。 */
export const GLYPHS: Record<string, Spec> = {
  plus: [P("M12 5v14M5 12h14")],
  search: [C(11, 11, 6.5), P("m20 20-4.2-4.2")],
  monitor: [R(3, 4, 18, 12.5, 2), P("M9 20.5h6M12 16.5v4")],
  mic: [R(9, 3, 6, 11.5, 3), P("M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21")],
  arrowUp: [P("M12 19V5M6 11l6-6 6 6")],
  chevronLeft: [P("m15 5-7 7 7 7")],
  chevronDown: [P("m6 9 6 6 6-6")],
  chevronRight: [P("m9 5 7 7-7 7")],
  check: [P("m5 12.5 4.5 4.5L19 7.5")],
  x: [P("M6 6l12 12M18 6 6 18")],
  minus: [P("M6 12h12")],
  lock: [R(4.5, 10.5, 15, 10, 2.5), P("M8 10.5V8a4 4 0 0 1 8 0v2.5")],
  help: [C(12, 12, 9), P("M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"), P("M12 17h.01")],
  shield: [P("M12 3 5 6v5.5c0 4.4 3 8.2 7 9.5 4-1.3 7-5.1 7-9.5V6l-7-3Z"), P("m9 12 2 2 4-4")],
  paperclip: [P("m20 11.5-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8")],
  plug: [P("M9 3v4M15 3v4M6.5 7h11v3.5a5.5 5.5 0 0 1-11 0V7ZM12 16v5")],
  clock: [C(12, 12, 8.5), P("M12 7.5V12l3 2")],
  file: [P("M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"), P("M14 3v5h5")],
  settings: [
    C(12, 12, 3),
    P("M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"),
  ],
  expand: [P("M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7")],
  sparkle: [P("M12 3.5 13.8 9a2 2 0 0 0 1.2 1.2l5.5 1.8-5.5 1.8a2 2 0 0 0-1.2 1.2L12 20.5 10.2 15A2 2 0 0 0 9 13.8L3.5 12 9 10.2A2 2 0 0 0 10.2 9L12 3.5Z")],
  pin: [P("M9 4h6l-1 5 3.5 3v1.5h-11V12L10 9 9 4ZM12 13.5V20")],
  pinOff: [P("M9 4h6l-1 5 3.5 3v1.5h-11V12L10 9 9 4ZM12 13.5V20M4 4l16 16")],
  bell: [P("M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15L6 16.5ZM10 20.5a2.2 2.2 0 0 0 4 0")],
  sliders: [P("M4 7h10M18 7h2M4 17h2M10 17h10"), C(16, 7, 2), C(8, 17, 2)],
  chat: [P("M12 4c4.7 0 8.5 3.2 8.5 7.2s-3.8 7.2-8.5 7.2c-1.1 0-2.2-.2-3.2-.5L4.5 20l1.2-3.6C4.3 15 3.5 13.2 3.5 11.2 3.5 7.2 7.3 4 12 4Z")],
  tasks: [P("m4 7 1.8 1.8L9 5.5M4 16l1.8 1.8L9 14.5M12.5 7.5H20M12.5 16.5H20")],
  trash: [P("M4.5 7h15M10 7V4.5h4V7M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12")],
  dot: [C(12, 12, 8), C(12, 12, 3, true)],
  more: [C(6, 12, 1.2, true), C(12, 12, 1.2, true), C(18, 12, 1.2, true)],
  home: [P("M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.5H9v5.5H5.5A1.5 1.5 0 0 1 4 19v-8.5Z")],
  mapPin: [P("M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z"), C(12, 10, 2.3)],
  star: [P("m12 3.8 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8L12 3.8Z", true)],
  car: [
    P("M5 16.5V12l1.8-4.6A2 2 0 0 1 8.7 6h6.6a2 2 0 0 1 1.9 1.4L19 12v4.5M5 12h14M5 16.5h14M6.5 16.5V19M17.5 16.5V19"),
    C(8, 14.2, 0.6, true),
    C(16, 14.2, 0.6, true),
  ],
  gitMerge: [C(6.5, 5.5, 2), C(6.5, 18.5, 2), C(17.5, 12, 2), P("M6.5 7.5v9M6.5 7.5c0 3 2.5 4.5 9 4.5")],
  gitBranch: [C(6.5, 5.5, 2), C(6.5, 18.5, 2), C(17.5, 6.5, 2), P("M6.5 7.5v9M17.5 8.5c0 5-11 3.5-11 8")],
  play: [P("M8 5.5v13l10.5-6.5L8 5.5Z", true)],
  pause: [R(6.5, 5, 3.6, 14, 1, true), R(13.9, 5, 3.6, 14, 1, true)],
  next: [P("M5 6v12l7.5-6L5 6ZM12.5 6v12L20 12l-7.5-6Z", true)],
  heart: [P("M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20Z")],
  mail: [R(3.5, 5.5, 17, 13, 2.5), P("m4.5 7 7.5 6 7.5-6")],
  calendar: [R(4, 5.5, 16, 14.5, 2.5), P("M4 10h16M8.5 3.5v3.5M15.5 3.5v3.5")],
  terminal: [R(3.5, 4.5, 17, 15, 2.5), P("m7.5 10 2.5 2.2-2.5 2.3M12.5 14.5h4")],
  globe: [C(12, 12, 8.5), P("M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5S9.6 5.9 12 3.5Z")],
  bolt: [P("M13 3 5.5 13.5H12L11 21l7.5-10.5H12L13 3Z")],
  navigation: [P("M20 4 4 10.5l7 2.5 2.5 7L20 4Z")],
  plane: [P("M21 15.5v-2l-8-5V4a1.5 1.5 0 0 0-3 0v4.5l-8 5v2l8-2.5V18l-2 1.5V21l3.5-1 3.5 1v-1.5L13 18v-5l8 2.5Z")],
  moon: [P("M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z")],
  arrowRight: [P("M5 12h14M13 6l6 6-6 6")],
  note: [P("M9 18V6l10-2v12"), C(6.5, 18, 2.5), C(16.5, 16, 2.5)],
}

export type IconName = keyof typeof GLYPHS

export function Icon(props: {
  name: IconName
  size?: number
  color?: string
  strokeWidth?: number
}) {
  const size = () => props.size ?? 18
  const color = () => props.color ?? "#141414"
  const strokeWidth = () => props.strokeWidth ?? 1.75
  const k = () => size() / 24
  return (
    <Canvas
      style={{ width: size(), height: size() }}
      draw={(ctx) => {
        ctx.save()
        ctx.scale(k(), k())
        ctx.lineWidth = strokeWidth()
        ctx.lineCap = "round"
        ctx.lineJoin = "round"
        for (const s of GLYPHS[props.name]) drawShape(ctx, s, color())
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
    case "ellipse":
      path.ellipse(s.cx, s.cy, s.rx, s.ry, 0, 0, Math.PI * 2)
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

/** `Spinner`：用内置 `spin` 动画 + Canvas 绘制。 */
export function Spinner(props: { size?: number; color?: string; className?: string }) {
  const size = () => props.size ?? 16
  const k = () => size() / 24
  return (
    <View
      style={{
        width: size(),
        height: size(),
        animationName: "spin",
        animationDuration: "0.9s",
        animationTimingFunction: "linear",
        animationIterationCount: "infinite",
      }}
    >
      <Canvas
        style={{ width: size(), height: size() }}
        draw={(ctx) => {
          ctx.save()
          ctx.scale(k(), k())
          ctx.lineWidth = 2.5
          ctx.lineCap = "round"
          ctx.globalAlpha = 0.18
          const bg = new Path2D()
          bg.arc(12, 12, 9, 0, Math.PI * 2)
          ctx.strokeStyle = props.color ?? "#141414"
          ctx.stroke(bg)
          ctx.globalAlpha = 1
          const arc = new Path2D()
          arc.arc(12, 12, 9, -Math.PI / 2, Math.PI)
          ctx.stroke(arc)
          ctx.restore()
        }}
      />
    </View>
  )
}