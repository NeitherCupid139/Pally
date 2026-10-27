// Spinner —— 内置 `spin` 动画 + Canvas 画的环形进度（产品 UI 的加载态）。
//
// 图标本体在 `shared/components/src/Icons.tsx`（子集表 `icons-used.ts` + SF Symbol 分流）；
// 这里只留 Spinner，别再往这个文件塞图标。

import { Canvas, Path2D, View } from "nsh"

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