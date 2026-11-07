// 几何 3D 头像画笔 —— 消费 data.ts 的烘焙绘制数据（OneWorks 几何 3D 管线产物）。
//
// 结构约定（与 kit-bot 一致）：数据与画笔分离；draw 只在挂载/尺寸变化时录制一次，
// 眨眼与浮动走 AnimatedValue 原生通道（平台逐帧重放，不跑 JS）。
// 烘焙端已把位姿矩阵仿射进路径坐标，这里只剩 scale(size/420) + 平色填充 + 裁剪。

import { Canvas, Path2D, View, createAnimatedValue } from "nsh"
import { OW_AVATARS, type OwEntity, type OwPose, type OwPoseData, type OwShadow, type OwShape } from "./data"

export const OW_ENTITIES = Object.keys(OW_AVATARS) as OwEntity[]

/** 烘焙数据的归一化舞台边长；绘制时按 size/420 缩放。 */
export const OW_STAGE = 420

interface CompiledShape {
  path: Path2D
  fill: string
  opacity: number
  /** 依次相交的裁剪路径（owner 轮廓 / 眼形） */
  clips: Path2D[]
}

interface CompiledPose {
  parts: CompiledShape[]
  decals: CompiledShape[]
  cavities: CompiledShape[]
  face: CompiledShape[]
  eyes: Path2D[]
  shadow?: OwShadow
  outline?: { color: string; opacity: number; width: number }
  bg?: string
}

// —— Path2D 编译缓存（模块级；每种 entity×pose 只构建一次） ——

const compileCache = new Map<string, CompiledPose>()

const compileShape = (shape: OwShape, partPaths: Path2D[], eyePaths: Path2D[]): CompiledShape => {
  const clips: Path2D[] = []
  if (shape.c != null && partPaths[shape.c] != null) clips.push(partPaths[shape.c]!)
  if (shape.ce != null && eyePaths[shape.ce] != null) clips.push(eyePaths[shape.ce]!)
  return { path: new Path2D(shape.d), fill: shape.f, opacity: shape.o ?? 1, clips }
}

const getPose = (entity: OwEntity, pose: OwPose): CompiledPose | null => {
  const key = `${entity}:${pose}`
  const hit = compileCache.get(key)
  if (hit != null) return hit
  const baked = OW_AVATARS[entity]?.[pose]
  if (baked == null) return null
  const partPaths = baked.parts.map(shape => new Path2D(shape.d))
  const eyePaths = (baked.eyes ?? []).map(d => new Path2D(d))
  const compiled: CompiledPose = {
    parts: baked.parts.map((shape, index) => ({ ...compileShape(shape, partPaths, eyePaths), path: partPaths[index]! })),
    decals: (baked.decals ?? []).map(shape => compileShape(shape, partPaths, eyePaths)),
    cavities: (baked.cavities ?? []).map(shape => compileShape(shape, partPaths, eyePaths)),
    face: (baked.face ?? []).map(shape => compileShape(shape, partPaths, eyePaths)),
    eyes: eyePaths,
    shadow: baked.shadow,
    outline: baked.outline,
    bg: baked.bg
  }
  compileCache.set(key, compiled)
  return compiled
}

// —— 颜色工具 ——

const hexToRgb = (hex: string): [number, number, number] => {
  const v = hex.replace("#", "")
  const full = v.length === 3 ? v.split("").map(c => c + c).join("") : v
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16)
  ]
}

const rgba = (hex: string, alpha: number) => {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r},${g},${b},${alpha})`
}

/** 氛围底色：场景底为基，bot 颜色按比例调入（毛色跟动物走，颜色只作氛围）。 */
export const mixHex = (base: string, accent: string, t: number) => {
  const a = hexToRgb(base)
  const b = hexToRgb(accent)
  const ch = (i: number) => Math.round(a[i]! + (b[i]! - a[i]!) * t)
  return `rgb(${ch(0)},${ch(1)},${ch(2)})`
}

// 圆角底板（上游 rx=34/420）；按半径缓存
const backdropCache = new Map<number, Path2D>()
const backdropPath = (radius: number) => {
  const hit = backdropCache.get(radius)
  if (hit != null) return hit
  const path = new Path2D()
  path.roundRect(0, 0, OW_STAGE, OW_STAGE, radius)
  backdropCache.set(radius, path)
  return path
}

// —— 绘制 ——

const drawShapes = (ctx: import("nsh").CanvasRenderingContext2D, shapes: CompiledShape[]) => {
  for (const shape of shapes) {
    ctx.save()
    for (const clip of shape.clips) ctx.clip(clip)
    if (shape.opacity < 1) ctx.globalAlpha = shape.opacity
    ctx.fillStyle = shape.fill
    ctx.fill(shape.path)
    ctx.restore()
  }
}

const drawPose = (ctx: import("nsh").CanvasRenderingContext2D, pose: CompiledPose, size: number) => {
  ctx.save()
  ctx.scale(size / OW_STAGE, size / OW_STAGE)
  // 整身投影：owner 分区互斥，逐 part 填一遍即整身 silhouette（小尺寸省略保清晰）
  if (pose.shadow != null && size >= 32) {
    const shadow = pose.shadow
    ctx.save()
    ctx.shadowColor = rgba(shadow.color, shadow.opacity)
    ctx.shadowBlur = shadow.blur
    ctx.shadowOffsetX = shadow.dx
    ctx.shadowOffsetY = shadow.dy
    for (const part of pose.parts) {
      ctx.fillStyle = part.fill
      ctx.fill(part.path)
    }
    ctx.restore()
  }
  // 描边：上游是 feMorphology 外扩（dilate 半径 = width/2）；
  // 近似为居中描边压在填充之下，填充后只露外半圈，视觉等宽。
  if (pose.outline != null) {
    ctx.save()
    ctx.globalAlpha = pose.outline.opacity
    ctx.strokeStyle = pose.outline.color
    ctx.lineWidth = pose.outline.width
    ctx.lineJoin = "round"
    for (const part of pose.parts) ctx.stroke(part.path)
    ctx.restore()
  }
  // 主体平色 ×2：相邻 owner 轮廓在共享边界有数值接缝，重填一次补抗锯齿
  for (const part of pose.parts) {
    ctx.fillStyle = part.fill
    ctx.fill(part.path)
    ctx.fill(part.path)
  }
  drawShapes(ctx, pose.decals)
  drawShapes(ctx, pose.cavities)
  drawShapes(ctx, pose.face)
  ctx.restore()
}

// —— 组件 ——

export function OwAvatar(props: {
  entity: OwEntity
  /** 氛围色（bot.color）：只用于底板混色，不染毛色 */
  accent?: string
  size: number
  pose?: OwPose
  /** 眨眼 / 思考浮动（原生通道）；消息流等密集位置保持 false */
  animated?: boolean
  /** 画圆角氛围底板（默认开） */
  tiled?: boolean
}) {
  const size = props.size
  const tiled = props.tiled !== false
  const accent = props.accent ?? "#6b7280"
  const poses = OW_AVATARS[props.entity]
  const poseName: OwPose = props.pose ?? "idle"
  const pose = getPose(props.entity, poses != null && poses[poseName] != null ? poseName : "idle")

  if (pose == null) return null

  const backdrop = (ctx: import("nsh").CanvasRenderingContext2D) => {
    if (!tiled) return
    ctx.fillStyle = mixHex(pose.bg ?? "#1b1d1f", accent, 0.24)
    ctx.fill(backdropPath(Math.round(34 * size / OW_STAGE * 100) / 100))
  }

  // 待机 + 眨眼：两层 Canvas，闭眼姿势以 opacity 关键帧周期性盖上（原生重放）
  if (props.animated === true && poseName === "idle") {
    const blinkPose = getPose(props.entity, poses != null && poses.blink != null ? "blink" : "idle")
    if (blinkPose != null) {
      const blink = createAnimatedValue(0)
      void blink.keyframes(
        [
          { value: 0 },
          { offset: 0.87, value: 0 },
          { offset: 0.91, value: 1 },
          { offset: 0.95, value: 0 },
          { value: 0 }
        ],
        { duration: 4800, iterations: "infinite" }
      )
      return (
        <View style={{ width: size, height: size, flexShrink: 0 }}>
          <Canvas
            style={{ width: size, height: size, flexShrink: 0 }}
            draw={(ctx) => {
              backdrop(ctx)
              drawPose(ctx, pose, size)
            }}
          />
          <Canvas
            style={{ width: size, height: size, position: "absolute", left: 0, top: 0, opacity: blink, flexShrink: 0 }}
            draw={(ctx) => drawPose(ctx, blinkPose, size)}
          />
        </View>
      )
    }
  }

  // 思考：偏头姿势 + 轻浮动（原生 keyframes）
  if (props.animated === true && poseName === "thinking") {
    const bob = createAnimatedValue(0)
    void bob.keyframes([0, -2.4, 0], { duration: 3600, iterations: "infinite", easing: "easeInOut" })
    return (
      <View style={{ width: size, height: size, flexShrink: 0, transform: [{ translateY: bob }] }}>
        <Canvas
          style={{ width: size, height: size, flexShrink: 0 }}
          draw={(ctx) => {
            backdrop(ctx)
            drawPose(ctx, pose, size)
          }}
        />
      </View>
    )
  }

  return (
    <Canvas
      style={{ width: size, height: size, flexShrink: 0 }}
      draw={(ctx) => {
        backdrop(ctx)
        drawPose(ctx, pose, size)
      }}
    />
  )
}
