// Bot 头像烘焙脚本 —— 把 OneWorks 几何 3D 动物头像编译成 Canvas 2D 绘制数据。
//
// 用法：bun scripts/avatar-bake/bake.mjs
// 产出：shared/ui/src/avatars/data.ts（每只动物 × 3 姿势的路径串 + 材质 + 矩阵）
// 自检：/tmp/ow-preview/<entity>-<pose>.bmp（栅格化构图核对，转 png 后人工/模型可读）
//
// 上游渲染管线（vendor/，MIT）：SDF 几何编译（每只一次）→ 优化投影器输出
// per-part 可见轮廓 path → 烘焙期把 raster→stage 与场景位姿矩阵仿射进路径坐标，
// 全部数据归一化到最终 420 stage 空间；运行时只剩 ctx.scale(size/420) + 平色填充。

import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  createAvatarEntityParts,
  getAvatarEntityPresetScene,
  resolveAvatarEntityPresetFaceStyle,
  getAvatarEntityPresetFaceStyle
} from './vendor/avatarEntityPresets.ts'
import {
  buildAvatarBodyGeometry,
  projectAvatarSurfaceDecal,
  projectDefaultFace
} from './vendor/avatarGeometry.ts'
import {
  createAvatarCompiledGeometryInput,
  createAvatarCompiledRenderCache,
  getAvatarCompiledSurfaceDecalMaterialId,
  projectAvatarCompiledScene
} from './vendor/avatarCompiledRenderer.ts'
import { AVATAR_ANIMATION_PRESETS, resolveAvatarAnimationPreset } from './vendor/avatarAnimations.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT_TS = join(HERE, '../../src/avatars/data.ts')
const PREVIEW_DIR = '/tmp/ow-preview'

const VIEW_SIZE = 420
const RASTER = 210
const MESH_RESOLUTION = 20
const LIGHT = { azimuth: -35, elevation: 40 }

const ENTITIES = [
  'cat', 'dog', 'fox', 'bear', 'rabbit',
  'owl', 'penguin', 'duck', 'tiger', 'capybara'
] as const
export type OwEntity = (typeof ENTITIES)[number]

// —— 2D 仿射（[a c e; b d f]），compose 从右往左应用 ——

type Mat = [number, number, number, number, number, number]

const IDENTITY: Mat = [1, 0, 0, 1, 0, 0]

const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5]
]

const translate = (x: number, y: number): Mat => [1, 0, 0, 1, x, y]
const scaleM = (x: number, y: number = x): Mat => [x, 0, 0, y, 0, 0]
const rotateM = (rad: number): Mat => {
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  return [c, s, -s, c, 0, 0]
}

// SVG transform 列表 "A B C" 的点依次经过 C、B、A；矩阵积 = A·B·C。
// mul(m, n) = 先 n 后 m，故从左到右 fold：mul(acc, next)。
const chain = (...ms: Mat[]): Mat => ms.reduce((acc, m) => mul(acc, m))


// —— SVG path 仿射变换（烘焙期把矩阵烧进坐标；上游路径仅 M/L/Q/C/Z） ——

const ARG_COUNTS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6, T: 2, S: 4, Z: 0 }

const fmtNum = (v: number) => String(Math.round(v * 100) / 100)

const transformPath = (d: string, m: Mat): string => {
  const [ma, mb, mc, md, me, mf] = m
  const tx = (x: number, y: number): [number, number] => [ma * x + mc * y + me, mb * x + md * y + mf]
  const tokens = d.match(/[MmLlHhVvQqCcTtSsZz]|-?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g)
  if (tokens == null) return d
  const out: string[] = []
  let i = 0
  let cx = 0
  let cy = 0
  let sx = 0
  let sy = 0
  let lastC2x = 0
  let lastC2y = 0
  let prevCmd = ''
  const num = () => Number.parseFloat(tokens[i++]!)
  const F = fmtNum
  // 处理一组参数；返回是否还有隐式重复组
  const run = (upper: string, rel: boolean): boolean => {
    if (i >= tokens.length || /[A-Za-z]/.test(tokens[i]!)) return false
    if (upper === 'M' || upper === 'L') {
      const gx = num()
      const gy = num()
      const x = rel ? cx + gx : gx
      const y = rel ? cy + gy : gy
      const [px, py] = tx(x, y)
      out.push(`${upper === 'M' ? 'M' : 'L'}${F(px)} ${F(py)}`)
      if (upper === 'M') { sx = x; sy = y }
      cx = x
      cy = y
      prevCmd = upper
      return true
    }
    if (upper === 'H' || upper === 'V') {
      const g = num()
      const x = upper === 'H' ? (rel ? cx + g : g) : cx
      const y = upper === 'V' ? (rel ? cy + g : g) : cy
      const [px, py] = tx(x, y)
      out.push(`L${F(px)} ${F(py)}`)
      cx = x
      cy = y
      prevCmd = upper
      return true
    }
    if (upper === 'Q') {
      const qx = num()
      const qy = num()
      const ex = num()
      const ey = num()
      const x1 = rel ? cx + qx : qx
      const y1 = rel ? cy + qy : qy
      const x = rel ? cx + ex : ex
      const y = rel ? cy + ey : ey
      const [p1x, p1y] = tx(x1, y1)
      const [px, py] = tx(x, y)
      out.push(`Q${F(p1x)} ${F(p1y)} ${F(px)} ${F(py)}`)
      lastC2x = x1
      lastC2y = y1
      cx = x
      cy = y
      prevCmd = 'Q'
      return true
    }
    if (upper === 'T') {
      const ex = num()
      const ey = num()
      const x = rel ? cx + ex : ex
      const y = rel ? cy + ey : ey
      const reflect = prevCmd === 'Q' || prevCmd === 'T'
      const x1 = reflect ? 2 * cx - lastC2x : cx
      const y1 = reflect ? 2 * cy - lastC2y : cy
      const [p1x, p1y] = tx(x1, y1)
      const [px, py] = tx(x, y)
      out.push(`Q${F(p1x)} ${F(p1y)} ${F(px)} ${F(py)}`)
      lastC2x = x1
      lastC2y = y1
      cx = x
      cy = y
      prevCmd = 'T'
      return true
    }
    if (upper === 'C' || upper === 'S') {
      let x1: number
      let y1: number
      let x2: number
      let y2: number
      let x: number
      let y: number
      if (upper === 'C') {
        x1 = rel ? cx + num() : num()
        y1 = rel ? cy + num() : num()
        x2 = rel ? cx + num() : num()
        y2 = rel ? cy + num() : num()
        x = rel ? cx + num() : num()
        y = rel ? cy + num() : num()
      } else {
        x1 = prevCmd === 'C' || prevCmd === 'S' ? 2 * cx - lastC2x : cx
        y1 = prevCmd === 'C' || prevCmd === 'S' ? 2 * cy - lastC2y : cy
        x2 = rel ? cx + num() : num()
        y2 = rel ? cy + num() : num()
        x = rel ? cx + num() : num()
        y = rel ? cy + num() : num()
      }
      const [p1x, p1y] = tx(x1, y1)
      const [p2x, p2y] = tx(x2, y2)
      const [p3x, p3y] = tx(x, y)
      out.push(`C${F(p1x)} ${F(p1y)} ${F(p2x)} ${F(p2y)} ${F(p3x)} ${F(p3y)}`)
      lastC2x = x2
      lastC2y = y2
      cx = x
      cy = y
      prevCmd = upper
      return true
    }
    throw new Error(`不支持的路径命令 ${upper} in ${d.slice(0, 60)}`)
  }
  while (i < tokens.length) {
    const raw = tokens[i++]!
    if (!/^[A-Za-z]$/.test(raw)) throw new Error(`path 分词异常: ${raw} in ${d.slice(0, 60)}`)
    const upper = raw.toUpperCase()
    if (upper === 'A') throw new Error('弧线命令不支持仿射烘焙')
    if (upper === 'Z') {
      out.push('Z')
      cx = sx
      cy = sy
      prevCmd = 'Z'
      continue
    }
    const rel = raw !== upper
    while (run(upper, rel)) { /* 隐式重复组 */ }
  }
  return out.join('')
}

interface OwShape { d: string; f: string; o?: number; c?: number; ce?: number }
interface OwShadow { dx: number; dy: number; blur: number; color: string; opacity: number }
interface OwOutline { color: string; opacity: number; width: number }
interface OwPoseData {
  parts: OwShape[]
  face: OwShape[]
  /** 眼睛 path（眼高光 ce 的剪裁参照，序号对应） */
  eyes?: string[]
  decals?: OwShape[]
  cavities?: OwShape[]
  shadow?: OwShadow
  outline?: OwOutline
  bg?: string
}

const round6 = (n: number) => {
  const v = Number(n.toFixed(6))
  return Number.isFinite(v) ? v : (() => { throw new Error(`NaN matrix value from ${n}`) })()
}

// 与上游 EntityPresetPreview 一致的舞台变换：先以 (210,210) 为枢轴 rotate+scale，
// 再平移 positionX/Y。paths 为 owner/贴花（raster 空间，需先 ×rasterToStage）。
const stageMatrices = (scene: ReturnType<typeof getAvatarEntityPresetScene>) => {
  const vs = scene!.viewState
  const pivot = chain(translate(vs.positionX, vs.positionY), translate(210, 210), rotateM(vs.roll), scaleM(vs.scale), translate(-210, -210))
  return {
    m: chain(pivot, scaleM(VIEW_SIZE / RASTER)),
    mf: pivot
  }
}

// 脸部几何选项（与上游 getEntityFaceGeometryOptions 一致）
const faceGeometryOptions = (part: { roundness?: number; cutAngle?: number; hollow?: boolean; occlusionAmount?: number; occlusionPole?: { latitude: number; longitude: number } | null; bottomTaper?: number; topScale?: number | null; rotationX?: number; rotationY?: number; rotationZ?: number; scaleX: number; scaleY: number }, preset: string, scaleZ: number) => ({
  bottomTaper: part.bottomTaper,
  compositorDensity: 2,
  cutAngle: part.cutAngle,
  hollow: part.hollow,
  occlusionAmount: part.occlusionAmount,
  occlusionPole: part.occlusionPole,
  rotationX: part.rotationX,
  rotationY: part.rotationY,
  rotationZ: part.rotationZ,
  roundness: part.roundness,
  scaleX: part.scaleX,
  scaleY: part.scaleY,
  scaleZ,
  ...(preset === 'dog' ? { faceOffsetY: -22 } : {})
})

interface PoseInput {
  pitch: number
  yaw: number
  faceStyle: Record<string, unknown>
  label: string
}

const bakeEntity = (entity: OwEntity, cache: ReturnType<typeof createAvatarCompiledRenderCache>) => {
  const parts = createAvatarEntityParts(entity)
  const scene = getAvatarEntityPresetScene(entity)
  if (scene == null) throw new Error(`${entity}: 无 preset scene`)
  const baseFace = resolveAvatarEntityPresetFaceStyle(entity, undefined) ?? getAvatarEntityPresetFaceStyle(entity)
  if (baseFace == null) throw new Error(`${entity}: 无 face style`)
  const facePart = parts.find(p => p.face) ?? parts.at(-1)
  if (facePart == null) throw new Error(`${entity}: 无部件`)
  const { m, mf } = stageMatrices(scene)

  const pose0 = { pitch: scene.viewState.pitch, yaw: scene.viewState.yaw }
  const faceOptions = faceGeometryOptions(facePart, entity, 1)

  // 编译一次
  const input = createAvatarCompiledGeometryInput(entity, parts, MESH_RESOLUTION)
  const mesh = cache.get(input)

  // 贴花：compiled 支持的直通；legacy 的先投影成 path
  const resolvedDecals = (scene.surfaceDecals ?? []).flatMap(decal => {
    const target = decal.targetPartId == null ? facePart : parts.find(p => p.id === decal.targetPartId)
    if (target == null) return []
    const resolved = { ...decal, targetPartId: target.id }
    if (getAvatarCompiledSurfaceDecalMaterialId(entity, resolved) != null) return [resolved]
    const projected = projectAvatarSurfaceDecal(pose0, target.shape, decal, faceOptions)
    if (projected == null) return []
    return [{ ...resolved, legacyPath: projected.path, legacyTransform: projected.transform }]
  })
  const legacyDecals = resolvedDecals.filter(d => 'legacyPath' in d)
  if (legacyDecals.length > 0) {
    console.warn(`  ⚠ ${entity}: ${legacyDecals.length} 个 legacy 贴花（transform=${legacyDecals.map(d => d.legacyTransform ?? 'none').join(';')}）——如构图异常需回看`)
  }

  const compileDecalShapes = (projection: { materialPaths: Record<string, string> }): OwShape[] => resolvedDecals.flatMap(decal => {
    const partIndex = parts.findIndex(p => p.id === decal.targetPartId)
    if ('legacyPath' in decal) {
      if (decal.legacyPath === '') return []
      if (decal.legacyTransform != null) throw new Error(`${entity}: legacy 贴花带 transform，需扩展烘焙器`)
      return [{ d: transformPath(decal.legacyPath, mf), f: decal.color, o: decal.opacity / 100, c: partIndex }]
    }
    const path = projection.materialPaths[`surface-decal:${decal.id}`] ?? ''
    return path === '' ? [] : [{ d: transformPath(path, m), f: decal.color, o: decal.opacity / 100, c: partIndex }]
  })

  const project = (pose: { pitch: number; yaw: number }, faceStyle: Record<string, unknown>) =>
    projectAvatarCompiledScene(mesh, input, {
      centerX: RASTER / 2,
      centerY: RASTER * 202 / VIEW_SIZE,
      faceStyle: faceStyle as never,
      height: RASTER,
      pose: { pitch: pose.pitch, roll: 0, yaw: pose.yaw },
      surfaceDecals: resolvedDecals as never,
      width: RASTER
    })

  const serialize = (pose: { pitch: number; yaw: number }, faceStyle: Record<string, unknown>, label: string): OwPoseData => {
    const projection = project(pose, faceStyle)
    const decalShapes = compileDecalShapes(projection)
    const partShapes: OwShape[] = []
    parts.forEach(part => {
      const d = projection.ownerPaths[part.id] ?? ''
      if (d === '') return
      partShapes.push({ d: transformPath(d, m), f: part.baseColor })
    })
    // 脸（stage 空间；受 faceStyle 开关门控，与上游 renderFaceSurfaceLayer 一致）
    const face = projectDefaultFace(pose, facePart.shape, faceStyle as never, faceOptions)
    const faceShapes: OwShape[] = []
    const eyePaths: string[] = []
    const fg = facePart.foregroundColor
    const facePartIndex = parts.findIndex(p => p.id === facePart.id)
    if (face.visible) {
      if (faceStyle.mouthEnabled !== false && face.mouth != null) faceShapes.push({ d: transformPath(face.mouth.path, mf), f: fg, c: facePartIndex })
      if (faceStyle.noseEnabled !== false && face.nose != null) faceShapes.push({ d: transformPath(face.nose.path, mf), f: fg, c: facePartIndex })
      face.eyes.forEach(eye => {
        eyePaths.push(transformPath(eye.path, mf))
        faceShapes.push({ d: transformPath(eye.path, mf), f: fg, c: facePartIndex })
      })
      face.eyeHighlights.forEach((highlight, highlightIndex) => faceShapes.push({
        d: transformPath(highlight.path, mf),
        f: faceStyle.eyeHighlight.color,
        o: faceStyle.eyeHighlight.opacity / 100,
        c: facePartIndex,
        // 剪裁到同序号眼睛的 path
        ce: highlightIndex
      }))
    }
    // 腔体（如耳内阴影）：BodyGeometry 层，stage 空间
    const cavities: OwShape[] = []
    for (const part of parts) {
      const geometry = buildAvatarBodyGeometry(part.shape, pose, LIGHT, 25, {
        bottomTaper: part.bottomTaper,
        compositorDensity: 1,
        cutAngle: part.cutAngle,
        hollow: part.hollow,
        occlusionAmount: part.occlusionAmount,
        occlusionPole: part.occlusionPole,
        rotationX: part.rotationX,
        rotationY: part.rotationY,
        rotationZ: part.rotationZ,
        roundness: part.roundness,
        scaleX: part.scaleX,
        scaleY: part.scaleY,
        scaleZ: 1,
        topScale: part.topScale
      })
      if (geometry.cavityPath != null && geometry.cavityPath !== '') {
        cavities.push({ d: transformPath(geometry.cavityPath, mf), f: part.shadowColor, o: 0.9 })
      }
    }
    const shadow: OwShadow | undefined = scene.showAvatarShadow
      ? {
          dx: Math.cos(scene.avatarShadowStyle.direction * Math.PI / 180) * scene.avatarShadowStyle.distance,
          dy: Math.sin(scene.avatarShadowStyle.direction * Math.PI / 180) * scene.avatarShadowStyle.distance,
          blur: scene.avatarShadowStyle.softness,
          color: scene.avatarShadowStyle.color,
          opacity: scene.avatarShadowStyle.opacity / 100
        }
      : undefined
    const data: OwPoseData = { parts: partShapes, face: faceShapes, shadow }
    if (eyePaths.length > 0) data.eyes = eyePaths
    if (scene.showOutline && scene.avatarOutlineStyle != null && scene.avatarOutlineStyle.width > 0) {
      data.outline = {
        color: scene.avatarOutlineStyle.color,
        opacity: scene.avatarOutlineStyle.opacity / 100,
        width: scene.avatarOutlineStyle.width
      }
    }
    if (scene.cameraBackground != null && scene.cameraBackground !== '') data.bg = scene.cameraBackground
    if (decalShapes.length > 0) data.decals = decalShapes
    if (cavities.length > 0) data.cavities = cavities
    void label
    return data
  }

  // —— 三姿势 ——
  const poses: Record<string, OwPoseData> = {}

  // idle：默认脸
  poses.idle = serialize(pose0, baseFace, 'idle')

  // blink：取 blink preset 中眼高最小的关键帧（闭眼）
  const blinkPreset = AVATAR_ANIMATION_PRESETS.find(p => p.id === 'blink')
  if (blinkPreset == null) throw new Error('缺 blink preset')
  const blinkResolved = resolveAvatarAnimationPreset(blinkPreset, scene.viewState, baseFace, parts)
  const closedFrame = blinkResolved.keyframes.reduce((a, b) => (
    ((b.faceStyle?.height ?? 999) < (a.faceStyle?.height ?? 999)) ? b : a
  ))
  poses.blink = serialize(pose0, closedFrame.faceStyle, 'blink')

  // thinking：取视角偏离 idle 最大的关键帧（偏头 + 眼神变化）
  const thinkingPreset = AVATAR_ANIMATION_PRESETS.find(p => p.id === 'thinking')
  if (thinkingPreset == null) throw new Error('缺 thinking preset')
  const thinkingResolved = resolveAvatarAnimationPreset(thinkingPreset, scene.viewState, baseFace, parts)
  const thinkingFrame = thinkingResolved.keyframes.reduce((a, b) => {
    const da = Math.abs(a.pitch - pose0.pitch) + Math.abs(a.yaw - pose0.yaw)
    const db = Math.abs(b.pitch - pose0.pitch) + Math.abs(b.yaw - pose0.yaw)
    return db > da ? b : a
  })
  poses.thinking = serialize(
    { pitch: thinkingFrame.pitch, yaw: thinkingFrame.yaw },
    thinkingFrame.faceStyle,
    'thinking'
  )

  return poses
}

// —— BMP 自检图（24bit 无压缩）：把像素归属场按材质上色，供构图核对 ——

const hexToRgb = (hex: string): [number, number, number] => {
  const v = hex.replace('#', '')
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)]
}

const writePreviewBmp = (entity: string, pose: string, projection: { pixelMaterialIndexes: Int16Array; ownerPaths: Record<string, string>; materialIds: readonly string[] }, parts: { baseColor: string; id: string }[]) => {
  const { pixelMaterialIndexes, materialIds } = projection
  // 像素值 = materialIds 下标 → 部件色
  const byId = new Map(parts.map(p => [p.id, p.baseColor]))
  const palette: [number, number, number][] = materialIds.map(id => (
    byId.has(id) ? hexToRgb(byId.get(id)!) : [240, 240, 240]
  ))
  const w = RASTER
  const h = RASTER
  const rowSize = (w * 3 + 3) & ~3
  const dataSize = rowSize * h
  const buf = Buffer.alloc(54 + dataSize)
  buf.write('BM', 0)
  buf.writeUInt32LE(54 + dataSize, 2)
  buf.writeUInt32LE(54, 10)
  buf.writeUInt32LE(40, 14)
  buf.writeInt32LE(w, 18)
  buf.writeInt32LE(h, 22)
  buf.writeUInt16LE(1, 26)
  buf.writeUInt16LE(24, 28)
  buf.writeUInt32LE(dataSize, 34)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const owner = pixelMaterialIndexes[y * w + x]
      const [r, g, b] = owner >= 0 && owner < palette.length ? palette[owner]! : [255, 255, 255]
      const o = 54 + (h - 1 - y) * rowSize + x * 3
      buf.writeUInt8(b, o)
      buf.writeUInt8(g, o + 1)
      buf.writeUInt8(r, o + 2)
    }
  }
  mkdirSync(PREVIEW_DIR, { recursive: true })
  writeFileSync(join(PREVIEW_DIR, `${entity}-${pose}.bmp`), buf)
}

// ——

const main = () => {
  const cache = createAvatarCompiledRenderCache()
  const all: Record<string, Record<string, OwPoseData>> = {}
  let totalChars = 0
  const report: string[] = []
  for (const entity of ENTITIES) {
    const t0 = performance.now()
    const poses = bakeEntity(entity, cache)
    all[entity] = poses
    const chars = Object.values(poses).reduce((n, p) => (
      n + p.parts.reduce((s, x) => s + x.d.length, 0) +
      (p.decals ?? []).reduce((s, x) => s + x.d.length, 0) +
      p.face.reduce((s, x) => s + x.d.length, 0) +
      (p.cavities ?? []).reduce((s, x) => s + x.d.length, 0)
    ), 0)
    totalChars += chars
    const ms = (performance.now() - t0).toFixed(0)
    report.push(`${entity.padEnd(10)} ${chars.toString().padStart(6)} chars  ${Object.entries(poses).map(([k, p]) => `${k}:parts=${p.parts.length},face=${p.face.length}`).join('  ')}  (${ms}ms)`)
  }
  console.log(report.join('\n'))
  console.log(`\n总路径字符: ${totalChars}（≈${(totalChars / 1024).toFixed(0)}KB）`)

  // 自检图（idle）
  for (const entity of ENTITIES) {
    const parts = createAvatarEntityParts(entity)
    const scene = getAvatarEntityPresetScene(entity)
    const input = createAvatarCompiledGeometryInput(entity, parts, MESH_RESOLUTION)
    const mesh = cache.get(input)
    const vs = scene!.viewState
    const projection = projectAvatarCompiledScene(mesh, input, {
      centerX: RASTER / 2,
      centerY: RASTER * 202 / VIEW_SIZE,
      faceStyle: resolveAvatarEntityPresetFaceStyle(entity, undefined) as never,
      height: RASTER,
      pose: { pitch: vs.pitch, roll: 0, yaw: vs.yaw },
      surfaceDecals: scene!.surfaceDecals as never,
      width: RASTER
    })
    writePreviewBmp(entity, 'idle', projection, parts)
  }
  console.log(`自检图: ${PREVIEW_DIR}/<entity>-idle.bmp`)

  // —— 生成 data.ts ——
  const emit = (v: unknown): string => JSON.stringify(v, null, 0)
  const ts = `// Bot 头像烘焙数据 —— 由 scripts/avatar-bake/bake.mjs 生成，勿手改。
// 来源：oneworks-ai/avatar（MIT）几何 3D 头像管线，编译期固定取景，
// 位姿矩阵已仿射进路径坐标，全部归一化到最终 420 stage 空间。
// 运行时画笔见 ./painter.tsx。

export type OwEntity = ${ENTITIES.map(e => `'${e}'`).join(' | ')}
export type OwPose = 'idle' | 'blink' | 'thinking'

export interface OwShape {
  /** SVG path d 串（Path2D 可直接消化） */
  readonly d: string
  /** 填充色（hex） */
  readonly f: string
  /** 透明度 0-1 */
  readonly o?: number
  /** 裁剪：parts 下标（owner 轮廓） */
  readonly c?: number
  /** 裁剪：face.eyes/eyeHighlights 内相应条目的 path */
  readonly ce?: number
}

export interface OwShadow {
  readonly dx: number
  readonly dy: number
  readonly blur: number
  readonly color: string
  readonly opacity: number
}

export interface OwOutline {
  readonly color: string
  readonly opacity: number
  readonly width: number
}

export interface OwPoseData {
  readonly parts: readonly OwShape[]
  readonly decals?: readonly OwShape[]
  /** 眼睛 path（眼高光 ce 的剪裁参照，序号对应） */
  readonly eyes?: readonly string[]
  readonly face: readonly OwShape[]
  readonly cavities?: readonly OwShape[]
  readonly shadow?: OwShadow
  readonly outline?: OwOutline
  /** 场景底色（画笔与 bot.color 混合出氛围色底） */
  readonly bg?: string
}

export const OW_AVATARS: Readonly<Record<OwEntity, Readonly<Record<OwPose, OwPoseData>>>> = ${emit(all)}
`
  mkdirSync(dirname(OUT_TS), { recursive: true })
  writeFileSync(OUT_TS, ts)
  console.log(`已写出: ${OUT_TS}（${(ts.length / 1024).toFixed(0)}KB）`)
}

main()
