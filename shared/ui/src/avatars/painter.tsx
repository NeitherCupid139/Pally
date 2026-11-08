// 动物头像画笔 —— Canvas 2D 手绘（ADR-0025，取代 3D 烘焙管线）。
//
// 结构：物种表在 `species.ts`（纯数据，加动物 = 加一行）；本文件把它们画成
// 「正脸扁平头像」——圆形瓷片底板 + 圆脸 + 耳朵 + 物种特征 + 点眼（瞳孔微朝右）
// + 鼻嘴。坐标系 0×100，按 size 缩放；路径全部 Canvas 原语（arc / ellipse /
// quadraticCurveTo；ctx.roundRect 不可用，圆角一律用曲线拼）。
//
// 动效走 AnimatedValue 原生通道（不跑 JS 帧循环）：眨眼 = 双层 Canvas 的
// opacity 关键帧（闭眼弧线层周期盖上）；thinking = translateY 浮动 + 瞳孔上偏。
// 只在「活」位置开（侧栏 / typing 行），消息流保持静态。

import { Canvas, View, createAnimatedValue } from "nsh"
import { OW_ENTITIES, SPECIES, type OwEntity, type Species } from "./species"

export { OW_ENTITIES }

const INK = "#332E29" // 眼睛 / 嘴线（近黑，暖调）
const BLOOD = "#F2A93B" // 鸟喙默认橙

const hexToRgb = (hex: string): [number, number, number] => {
  const v = hex.replace("#", "")
  const full = v.length === 3 ? v.split("").map(c => c + c).join("") : v
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ]
}

const rgba = (hex: string, alpha: number) => {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r},${g},${b},${alpha})`
}

/** 氛围底色：深板为基，bot 颜色按比例调入（毛色跟动物走，颜色只作氛围）。 */
const mixHex = (base: string, accent: string, t: number) => {
  const a = hexToRgb(base)
  const b = hexToRgb(accent)
  const ch = (i: number) => Math.round(a[i]! + (b[i]! - a[i]!) * t)
  return `rgb(${ch(0)},${ch(1)},${ch(2)})`
}

type Ctx = import("nsh").CanvasRenderingContext2D

const circle = (ctx: Ctx, x: number, y: number, r: number) => {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

const ell = (ctx: Ctx, x: number, y: number, rx: number, ry: number, rot = 0) => {
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2)
  ctx.fill()
}

// —— 耳朵（画在头后面；左右镜像各一次） ——

const drawEars = (ctx: Ctx, spec: Species) => {
  const fillInner = (x: number, y: number, rx: number, ry: number, rot = 0) => {
    ctx.fillStyle = spec.light
    ell(ctx, x, y, rx, ry, rot)
  }
  switch (spec.ears) {
    case "round": {
      for (const s of [-1, 1]) {
        ctx.fillStyle = spec.fur
        circle(ctx, 50 + s * 19, 27, 11)
        fillInner(50 + s * 19, 27, 5.5, 5.5)
      }
      break
    }
    case "pointy": {
      for (const s of [-1, 1]) {
        const tipX = 50 + s * 27
        ctx.fillStyle = spec.fur
        ctx.beginPath()
        ctx.moveTo(50 + s * 8, 40)
        ctx.quadraticCurveTo(50 + s * 20, 26, tipX, 13)
        ctx.quadraticCurveTo(50 + s * 30, 32, 50 + s * 22, 43)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = spec.light
        ctx.beginPath()
        ctx.moveTo(50 + s * 14, 37)
        ctx.quadraticCurveTo(50 + s * 20, 28, tipX + s * -1.5, 18)
        ctx.quadraticCurveTo(50 + s * 25, 31, 50 + s * 19, 39)
        ctx.closePath()
        ctx.fill()
      }
      break
    }
    case "long": {
      for (const s of [-1, 1]) {
        ctx.fillStyle = spec.fur
        ell(ctx, 50 + s * 14, 15, 8.5, 19, (s * -9 * Math.PI) / 180)
        fillInner(50 + s * 14, 15, 4.3, 12.5, (s * -9 * Math.PI) / 180)
      }
      break
    }
    case "small": {
      for (const s of [-1, 1]) {
        ctx.fillStyle = spec.fur
        circle(ctx, 50 + s * 21, 30, 7.5)
        fillInner(50 + s * 21, 30, 3.4, 3.4)
      }
      break
    }
    case "floppy": {
      for (const s of [-1, 1]) {
        ctx.fillStyle = spec.fur
        ctx.beginPath()
        ctx.moveTo(50 + s * 9, 30)
        ctx.quadraticCurveTo(50 + s * 22, 14, 50 + s * 31, 24)
        ctx.quadraticCurveTo(50 + s * 34, 38, 50 + s * 18, 38)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = spec.light
        ell(ctx, 50 + s * 23, 26, 5, 7, (s * 22 * Math.PI) / 180)
      }
      break
    }
    case "tuft": {
      for (const s of [-1, 1]) {
        ctx.fillStyle = spec.fur
        ctx.beginPath()
        ctx.moveTo(50 + s * 14, 26)
        ctx.quadraticCurveTo(50 + s * 22, 10, 50 + s * 31, 12)
        ctx.quadraticCurveTo(50 + s * 26, 22, 50 + s * 24, 32)
        ctx.closePath()
        ctx.fill()
      }
      break
    }
    case "none":
      break
  }
}

// —— 专属特征钩子 ——

const BEHIND_HOOKS: ReadonlySet<string> = new Set([
  "lion-mane", "hedgehog-spikes", "sheep-wool", "deer-antlers", "cow-horns", "parrot-crest", "chick-tuft",
])

const drawHook = (ctx: Ctx, hook: string, spec: Species) => {
  switch (hook) {
    // —— 头后层 ——
    case "lion-mane": {
      ctx.fillStyle = mixHex(spec.fur, spec.dark, 0.45)
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8
        circle(ctx, 50 + Math.cos(a) * 30, 52 + Math.sin(a) * 30, 14)
      }
      circle(ctx, 50, 52, 38)
      break
    }
    case "hedgehog-spikes": {
      ctx.fillStyle = spec.dark
      ctx.beginPath()
      const n = 7
      ctx.moveTo(8, 58)
      for (let i = 0; i <= n; i++) {
        const x = 8 + (84 / n) * i
        const peak = i % 2 === 0 ? 6 : 16
        ctx.lineTo(x, peak)
        ctx.lineTo(x + 84 / n / 2, 24)
      }
      ctx.lineTo(92, 58)
      ctx.closePath()
      ctx.fill()
      break
    }
    case "sheep-wool": {
      ctx.fillStyle = spec.light
      for (const [x, y, r] of [[30, 30, 9], [40, 24, 10], [50, 21, 11], [60, 24, 10], [70, 30, 9]] as const) {
        circle(ctx, x, y, r)
      }
      break
    }
    case "deer-antlers": {
      ctx.strokeStyle = spec.dark
      ctx.lineWidth = 3.2
      ctx.lineCap = "round"
      for (const s of [-1, 1]) {
        ctx.beginPath()
        ctx.moveTo(50 + s * 12, 24)
        ctx.quadraticCurveTo(50 + s * 16, 12, 50 + s * 14, 3)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(50 + s * 14.5, 10)
        ctx.lineTo(50 + s * 22, 6)
        ctx.stroke()
      }
      break
    }
    case "cow-horns": {
      ctx.strokeStyle = "#E8DCC0"
      ctx.lineWidth = 3.4
      ctx.lineCap = "round"
      for (const s of [-1, 1]) {
        ctx.beginPath()
        ctx.moveTo(50 + s * 20, 25)
        ctx.quadraticCurveTo(50 + s * 27, 21, 50 + s * 28, 14)
        ctx.stroke()
      }
      break
    }
    case "parrot-crest": {
      ctx.fillStyle = spec.dark
      for (const [x, y, r] of [[42, 17, 4.5], [50, 13, 5], [58, 17, 4.5]] as const) {
        ell(ctx, x, y, r * 0.7, r, 0)
      }
      break
    }
    case "chick-tuft": {
      ctx.strokeStyle = spec.dark
      ctx.lineWidth = 2
      ctx.lineCap = "round"
      ctx.beginPath()
      ctx.moveTo(47, 21)
      ctx.quadraticCurveTo(46, 15, 43, 12)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(52, 21)
      ctx.quadraticCurveTo(54, 15, 57, 13)
      ctx.stroke()
      break
    }
    // —— 头前层 ——
    case "fox-cheeks": {
      ctx.fillStyle = spec.light
      ell(ctx, 39, 64, 11, 7.5, (-26 * Math.PI) / 180)
      ell(ctx, 61, 64, 11, 7.5, (26 * Math.PI) / 180)
      // 深色耳尖
      ctx.fillStyle = spec.dark
      for (const s of [-1, 1]) {
        ctx.beginPath()
        ctx.moveTo(50 + s * 27, 13)
        ctx.quadraticCurveTo(50 + s * 22, 20, 50 + s * 18, 26)
        ctx.quadraticCurveTo(50 + s * 26, 21, 50 + s * 27, 13)
        ctx.closePath()
        ctx.fill()
      }
      break
    }
    case "hamster-cheeks":
    case "squirrel-cheeks": {
      ctx.fillStyle = rgba(spec.light, 0.9)
      ell(ctx, 32, 62, 8, 6.5)
      ell(ctx, 68, 62, 8, 6.5)
      break
    }
    case "monkey-face": {
      ctx.fillStyle = spec.light
      ell(ctx, 39, 49, 11.5, 12)
      ell(ctx, 61, 49, 11.5, 12)
      ell(ctx, 50, 60, 13, 9.5)
      break
    }
    case "ferret-mask": {
      ctx.fillStyle = spec.dark
      ell(ctx, 50, 49, 18, 8.5)
      break
    }
    case "penguin-face": {
      ctx.fillStyle = spec.light
      ell(ctx, 39, 51, 12.5, 13.5)
      ell(ctx, 61, 51, 12.5, 13.5)
      break
    }
    case "owl-rings": {
      ctx.fillStyle = spec.light
      circle(ctx, 38, 50, 11.5)
      circle(ctx, 62, 50, 11.5)
      break
    }
    case "tiger-stripes": {
      ctx.strokeStyle = spec.dark
      ctx.lineWidth = 3
      ctx.lineCap = "round"
      for (const s of [-1, 1]) {
        ctx.beginPath()
        ctx.moveTo(50 + s * 26, 40)
        ctx.quadraticCurveTo(50 + s * 30, 47, 50 + s * 27, 54)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(50 + s * 33, 52)
        ctx.quadraticCurveTo(50 + s * 34, 58, 50 + s * 30, 63)
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.moveTo(46, 25)
      ctx.quadraticCurveTo(50, 30, 54, 25)
      ctx.stroke()
      break
    }
    case "cow-patch": {
      ctx.fillStyle = spec.dark
      ell(ctx, 64, 32, 11, 8, (18 * Math.PI) / 180)
      ell(ctx, 30, 62, 7, 5.5, (-12 * Math.PI) / 180)
      break
    }
    case "deer-spots": {
      ctx.fillStyle = rgba(spec.light, 0.85)
      for (const [x, y] of [[38, 34], [46, 29], [56, 30], [63, 35]] as const) {
        circle(ctx, x, y, 2.2)
      }
      break
    }
    case "pig-snout": {
      ctx.fillStyle = spec.light
      ell(ctx, 50, 59, 9, 6.8)
      ctx.fillStyle = spec.dark
      ell(ctx, 46.6, 59, 1.6, 2.6)
      ell(ctx, 53.4, 59, 1.6, 2.6)
      break
    }
    case "beaver-teeth": {
      ctx.fillStyle = "#FFFFFF"
      ctx.beginPath()
      ctx.moveTo(46.8, 62)
      ctx.lineTo(49.8, 62)
      ctx.quadraticCurveTo(49.8, 68, 48.3, 68)
      ctx.quadraticCurveTo(46.8, 68, 46.8, 62)
      ctx.closePath()
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(50.2, 62)
      ctx.lineTo(53.2, 62)
      ctx.quadraticCurveTo(53.2, 68, 51.7, 68)
      ctx.quadraticCurveTo(50.2, 68, 50.2, 62)
      ctx.closePath()
      ctx.fill()
      break
    }
    case "seal-whiskers": {
      ctx.fillStyle = spec.dark
      for (const s of [-1, 1]) {
        for (const [dx, dy] of [[6, 1], [8.5, 5], [5, 8]] as const) {
          circle(ctx, 50 + s * (14 + dx), 58 + dy, 0.9)
        }
      }
      break
    }
    case "bird-bill": {
      ctx.fillStyle = spec.nose ?? BLOOD
      ctx.beginPath()
      ctx.moveTo(50, 55)
      ctx.quadraticCurveTo(56, 60, 50, 64)
      ctx.quadraticCurveTo(44, 60, 50, 55)
      ctx.closePath()
      ctx.fill()
      break
    }
    case "bird-bill-wide": {
      ctx.fillStyle = spec.nose ?? BLOOD
      ell(ctx, 50, 60.5, 8, 5)
      ctx.fillStyle = rgba(spec.dark, 0.55)
      ell(ctx, 47, 60, 1.4, 1.9)
      ell(ctx, 53, 60, 1.4, 1.9)
      break
    }
    case "bird-bill-hook": {
      ctx.fillStyle = spec.nose ?? BLOOD
      ctx.beginPath()
      ctx.moveTo(45.5, 55.5)
      ctx.quadraticCurveTo(57, 56.5, 54.5, 64)
      ctx.quadraticCurveTo(52.5, 66.5, 49.5, 64)
      ctx.quadraticCurveTo(51.5, 60.5, 45.5, 55.5)
      ctx.closePath()
      ctx.fill()
      break
    }
    default:
      break
  }
}

// —— 整幅头像（0..100 逻辑空间） ——

interface DrawState {
  blink: boolean
  thinking: boolean
  tiled: boolean
  accent: string
}

const drawAvatar = (ctx: Ctx, spec: Species, o: DrawState) => {
  // 底板：圆形瓷片，氛围色混入
  if (o.tiled) {
    ctx.fillStyle = mixHex(spec.plate ?? "#23262b", o.accent, 0.24)
    circle(ctx, 50, 50, 48)
  }

  // 头后层：专属底 + 耳朵
  for (const hook of spec.extras ?? []) {
    if (BEHIND_HOOKS.has(hook)) drawHook(ctx, hook, spec)
  }
  drawEars(ctx, spec)

  // 头
  ctx.fillStyle = spec.fur
  circle(ctx, 50, 55, 33)

  // 头前层：物种标记
  for (const hook of spec.extras ?? []) {
    if (!BEHIND_HOOKS.has(hook)) drawHook(ctx, hook, spec)
  }

  // 眼睛（瞳孔微朝右；thinking 再上抬一点）。猫头鹰等大眼环配大瞳。
  const bigEyes = (spec.extras ?? []).includes("owl-rings")
  const eyeR = bigEyes ? 6.2 : 4.3
  const lookX = o.thinking ? 2.6 : 1.5
  const lookY = o.thinking ? -1.3 : 0
  for (const s of [-1, 1]) {
    const x = 50 + s * 12.5
    const y = 50
    if (o.blink) {
      ctx.strokeStyle = INK
      ctx.lineWidth = 1.8
      ctx.lineCap = "round"
      ctx.beginPath()
      ctx.arc(x, y - 1.5, 3.6, Math.PI * 0.15, Math.PI * 0.85)
      ctx.stroke()
    } else {
      ctx.fillStyle = INK
      circle(ctx, x + lookX, y + lookY, eyeR)
      ctx.fillStyle = "#FFFFFF"
      circle(ctx, x + lookX + eyeR * 0.32, y + lookY - eyeR * 0.34, eyeR * 0.3)
    }
  }

  // 鼻 + 嘴（鸟喙已含；猪鼻另行）
  const hooks = spec.extras ?? []
  const hasBill = hooks.some(h => h.startsWith("bird-bill"))
  const hasSnout = hooks.includes("pig-snout")
  const mouth = spec.mouth ?? "smile"
  if (!hasBill && !hasSnout) {
    ctx.fillStyle = spec.nose ?? spec.dark
    ctx.beginPath()
    ctx.moveTo(46.8, 55.5)
    ctx.quadraticCurveTo(50, 53.8, 53.2, 55.5)
    ctx.quadraticCurveTo(51.6, 58.6, 50, 58.8)
    ctx.quadraticCurveTo(48.4, 58.6, 46.8, 55.5)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = INK
    ctx.lineWidth = 1.6
    ctx.lineCap = "round"
    if (o.thinking || mouth === "none") {
      ctx.beginPath()
      ctx.moveTo(46.5, 62.5)
      ctx.lineTo(53.5, 62.5)
      ctx.stroke()
    } else if (mouth === "omega") {
      ctx.beginPath()
      ctx.arc(46.8, 60.8, 3.2, 0, Math.PI)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(53.2, 60.8, 3.2, 0, Math.PI)
      ctx.stroke()
    } else {
      ctx.beginPath()
      ctx.arc(50, 59.5, 5, Math.PI * 0.18, Math.PI * 0.82)
      ctx.stroke()
    }
  }
  if (hasSnout && !o.blink) {
    // 猪嘴：鼻子上方一笔小笑
    ctx.strokeStyle = spec.dark
    ctx.lineWidth = 1.4
    ctx.lineCap = "round"
    ctx.beginPath()
    ctx.arc(50, 66, 4.4, Math.PI * 0.15, Math.PI * 0.85)
    ctx.stroke()
  }

  // 腮红（默认淡粉，海豹等同族色）
  const blush = spec.blush ?? "#F2A2A2"
  ctx.fillStyle = rgba(blush, 0.42)
  ell(ctx, 29, 60.5, 4.2, 2.7)
  ell(ctx, 71, 60.5, 4.2, 2.7)
}

// —— 组件（对外 API 与 3D 版一致，消费点零改动） ——

export function OwAvatar(props: {
  entity: OwEntity
  /** 氛围色（bot.color）：只用于底板混色，不染毛色 */
  accent?: string
  size: number
  pose?: "idle" | "thinking"
  /** 眨眼 / 思考浮动（原生通道）；消息流等密集位置保持 false */
  animated?: boolean
  /** 画圆形氛围底板（默认开） */
  tiled?: boolean
}) {
  const size = props.size
  const spec = SPECIES[props.entity] ?? SPECIES.cat
  const tiled = props.tiled !== false
  const thinking = props.pose === "thinking"
  const accent = props.accent ?? "#6b7280"
  const state: DrawState = { blink: false, thinking, tiled, accent }

  const render = (blink: boolean) => (ctx: Ctx) => {
    ctx.save()
    ctx.scale(size / 100, size / 100)
    drawAvatar(ctx, spec, { ...state, blink })
    ctx.restore()
  }

  // 待机 + 眨眼：双层 Canvas，闭眼层以 opacity 关键帧周期性盖上（原生重放）
  if (props.animated === true && !thinking) {
    const blink = createAnimatedValue(0)
    void blink.keyframes(
      [
        { value: 0 },
        { offset: 0.87, value: 0 },
        { offset: 0.91, value: 1 },
        { offset: 0.95, value: 0 },
        { value: 0 },
      ],
      { duration: 4800, iterations: "infinite" },
    )
    return (
      <View style={{ width: size, height: size, flexShrink: 0 }}>
        <Canvas style={{ width: size, height: size, flexShrink: 0 }} draw={render(false)} />
        <Canvas
          style={{ width: size, height: size, position: "absolute", left: 0, top: 0, opacity: blink, flexShrink: 0 }}
          draw={render(true)}
        />
      </View>
    )
  }

  // 思考：瞳孔上偏 + 轻浮动（原生 keyframes）
  if (props.animated === true && thinking) {
    const bob = createAnimatedValue(0)
    void bob.keyframes([0, -2.4, 0], { duration: 3600, iterations: "infinite", easing: "easeInOut" })
    return (
      <View style={{ width: size, height: size, flexShrink: 0, transform: [{ translateY: bob }] }}>
        <Canvas style={{ width: size, height: size, flexShrink: 0 }} draw={render(false)} />
      </View>
    )
  }

  return <Canvas style={{ width: size, height: size, flexShrink: 0 }} draw={render(false)} />
}
