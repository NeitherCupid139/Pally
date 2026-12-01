// FacePicker —— Apple Watch 蜂窝鱼眼形态的 2D 可拖拽助理头像选择器（13 款 3D 造型）。
//
// 视觉与交互规格：
// - 13 款 open-bot-avatar 3D 造型排成紧密的六边形蜂窝（4 + 5 + 4），置于深色哑光舞台；
// - 真实径向鱼眼投影（坐标向心压缩 + 球面 dome 缩放 + 边缘淡出）：中心气泡最大最亮，
//   四周气泡紧贴中心向边缘逐级微缩并柔和融入深色背景，无空隙断层；
// - 支持 2D 鼠标/触控拖拽（PanResponder + 惯性回弹）与触控板双向滑动（onWheel）；
// - 点击任意气泡即选中并平滑滑入镜头中心放大，高亮双层亮白外环光晕；
// - 支持方向键切换与回车选中，对外保持 FaceId 兼容。

import {
  PanResponder,
  Text,
  View,
  createAnimatedValue,
  effect,
  reduceMotion,
  signal,
  type WheelEvent,
} from "nsgo"
import { AgentHead3D } from "../../../components/src/kit/agent-head-3d"
import { AGENT_CHARACTERS, type AgentCharacterId } from "../../../components/src/kit/agent-head-characters"
import type { FaceId } from "../../../components/src/kit/agent-face-portraits"
import { CHARACTER_TO_FACE, FACE_TO_CHARACTER } from "./Avatar"

/** 13 款造型的圆形气泡底色（高饱和粉彩，深色舞台上层次分明）。 */
const BUBBLE_COLORS: Record<AgentCharacterId, string> = {
  plant: "#47CC7A",
  book: "#5BA4FF",
  mug: "#FFD470",
  bulb: "#FF7AA2",
  cactus: "#7FE0B8",
  camera: "#C4B5FD",
  alarm: "#FF9F7A",
  rocket: "#72C3FA",
  headphones: "#9BE5D2",
  console: "#D4BFFF",
  trophy: "#FFE082",
  apple: "#FF85A1",
  tv: "#60D3B8",
}

/** 13 枚气泡的六边形蜂窝基准坐标（4 + 5 + 4 交错，中心为索引 6）。 */
const HEX_SPACING = 70
const HEX_ROW_Y = HEX_SPACING * 0.8660254
const BUBBLE_SLOT = 66
const STAGE_HEIGHT = 224

const HEX_BASE: readonly (readonly [number, number])[] = [
  // Row -1 (4)
  [-1.5 * HEX_SPACING, -HEX_ROW_Y],
  [-0.5 * HEX_SPACING, -HEX_ROW_Y],
  [0.5 * HEX_SPACING, -HEX_ROW_Y],
  [1.5 * HEX_SPACING, -HEX_ROW_Y],
  // Row 0 (5)
  [-2.0 * HEX_SPACING, 0],
  [-1.0 * HEX_SPACING, 0],
  [0, 0],
  [1.0 * HEX_SPACING, 0],
  [2.0 * HEX_SPACING, 0],
  // Row +1 (4)
  [-1.5 * HEX_SPACING, HEX_ROW_Y],
  [-0.5 * HEX_SPACING, HEX_ROW_Y],
  [0.5 * HEX_SPACING, HEX_ROW_Y],
  [1.5 * HEX_SPACING, HEX_ROW_Y],
]

const MAX_PAN_X = 2.0 * HEX_SPACING
const MAX_PAN_Y = 1.05 * HEX_ROW_Y

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

function rubberBand(v: number, lo: number, hi: number): number {
  if (v < lo) return lo - (lo - v) * 0.28
  if (v > hi) return hi + (v - hi) * 0.28
  return v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Apple Watch 风格球面鱼眼投影：同时计算向心压缩后的屏幕坐标、缩放比与透明度。 */
function projectFisheye(
  bx: number,
  by: number,
  panX: number,
  panY: number,
  stageW: number,
  stageH: number,
): { x: number; y: number; scale: number; opacity: number } {
  const rx = bx + panX
  const ry = by + panY

  // 椭圆视野半径（横向略宽，匹配参考图的椭圆云团感）
  const radX = Math.max(150, stageW * 0.45)
  const radY = Math.max(92, stageH * 0.48)
  const d = Math.hypot(rx / radX, ry / radY)

  // 球面 dome 缩放：中心满尺寸 1.04，向边缘顺滑缩小到 0.38
  const sFall = smoothstep(0.18, 1.22, d)
  const scale = 1.04 - sFall * 0.66

  // 径向向心压缩：外圈缩小时同步向中心靠拢，保持蜂窝紧贴不散开
  const warp = 1 - sFall * 0.26
  const x = rx * warp
  const y = ry * warp

  // 边缘透明度衰减：中心 1.0，最外沿渐隐至 0.24
  const oFall = smoothstep(0.38, 1.25, d)
  const opacity = 1 - oFall * 0.76

  return { x, y, scale, opacity }
}

export default function FacePicker(props: {
  /** 当前选中肖像 ID（传访问器保持响应式） */
  face: () => FaceId
  onChange: (next: FaceId) => void
  /** 保持对外 prop 兼容 */
  size?: number
  /** 保持对外 prop 兼容 */
  center?: boolean
}) {
  const currentChar = (): AgentCharacterId => FACE_TO_CHARACTER[props.face()] ?? "plant"
  const charIndex = (id: AgentCharacterId): number => {
    const idx = AGENT_CHARACTERS.findIndex((c) => c.id === id)
    return idx >= 0 ? idx : 0
  }
  const items = () => AGENT_CHARACTERS.map((c) => ({ id: c.id }))

  const stageW = signal(420)
  const hoveredId = signal<AgentCharacterId | null>(null)
  const dragging = signal(false)

  // 初始镜头对准当前选中的头像
  const initIdx = charIndex(currentChar())
  const initBase = HEX_BASE[initIdx] ?? [0, 0]
  let panX = -initBase[0]
  let panY = -initBase[1]
  let dragStartX = panX
  let dragStartY = panY
  let rafId: number | null = null
  let animTargetX = panX
  let animTargetY = panY

  const activeId = signal<AgentCharacterId>(currentChar())
  const moveFocus = (delta: number) => {
    const n = AGENT_CHARACTERS.length
    const pos = AGENT_CHARACTERS.findIndex((c) => c.id === activeId())
    const next = pos < 0 ? (delta > 0 ? 0 : n - 1) : ((pos + delta) % n + n) % n
    activeId.set(AGENT_CHARACTERS[next]!.id)
  }

  // 每枚气泡 4 个原生 AnimatedValue：拖拽 / 惯性 / 点选居中全部直推原生层，零重渲染
  const bubbleAnims = AGENT_CHARACTERS.map((_, idx) => {
    const [bx, by] = HEX_BASE[idx] ?? [0, 0]
    const p = projectFisheye(bx, by, panX, panY, stageW(), STAGE_HEIGHT)
    return {
      tx: createAnimatedValue(p.x),
      ty: createAnimatedValue(p.y),
      scale: createAnimatedValue(p.scale),
      opacity: createAnimatedValue(p.opacity),
    }
  })

  const applyFrame = (px: number, py: number, w = stageW()) => {
    panX = px
    panY = py
    const selId = currentChar()
    const hovId = hoveredId()
    for (let i = 0; i < AGENT_CHARACTERS.length; i++) {
      const c = AGENT_CHARACTERS[i]!
      const [bx, by] = HEX_BASE[i] ?? [0, 0]
      const p = projectFisheye(bx, by, px, py, w, STAGE_HEIGHT)
      const isSel = c.id === selId
      const isHov = c.id === hovId && !dragging()
      const anim = bubbleAnims[i]!
      anim.tx.set(p.x)
      anim.ty.set(p.y)
      anim.scale.set(isHov ? p.scale * 1.07 : p.scale)
      anim.opacity.set(isSel ? Math.max(0.88, p.opacity) : isHov ? Math.min(1, p.opacity + 0.18) : p.opacity)
    }
  }

  const stopTween = () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId)
      rafId = null
    }
  }

  const animatePanTo = (targetX: number, targetY: number) => {
    stopTween()
    animTargetX = clamp(targetX, -MAX_PAN_X, MAX_PAN_X)
    animTargetY = clamp(targetY, -MAX_PAN_Y, MAX_PAN_Y)
    if (reduceMotion()) {
      applyFrame(animTargetX, animTargetY)
      return
    }
    const step = () => {
      const dx = animTargetX - panX
      const dy = animTargetY - panY
      if (Math.hypot(dx, dy) < 0.35) {
        applyFrame(animTargetX, animTargetY)
        rafId = null
        return
      }
      applyFrame(panX + dx * 0.22, panY + dy * 0.22)
      rafId = requestAnimationFrame(step)
    }
    rafId = requestAnimationFrame(step)
  }

  const centerOnChar = (id: AgentCharacterId) => {
    const idx = charIndex(id)
    const [bx, by] = HEX_BASE[idx] ?? [0, 0]
    animatePanTo(-bx, -by)
  }

  // 外部 face 变化或容器宽度变化时同步视图
  let lastSyncedChar: AgentCharacterId = currentChar()
  effect(() => {
    const next = currentChar()
    activeId.set(next)
    if (next !== lastSyncedChar) {
      lastSyncedChar = next
      centerOnChar(next)
    } else {
      applyFrame(panX, panY)
    }
  })

  effect(() => {
    const w = stageW()
    void hoveredId()
    applyFrame(panX, panY, w)
  })

  effect(() => () => stopTween())

  const pick = (id: AgentCharacterId) => {
    activeId.set(id)
    props.onChange(CHARACTER_TO_FACE[id] ?? "monalisa")
    lastSyncedChar = id
    centerOnChar(id)
  }

  // 2D 自由拖拽 + 惯性滑行 + 边界橡皮筋回弹
  const panResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_e, gs) => Math.hypot(gs.dx, gs.dy) > 5,
    onMoveShouldSetPanResponderCapture: (_e, gs) => Math.hypot(gs.dx, gs.dy) > 6,
    onPanResponderGrant: () => {
      stopTween()
      dragStartX = panX
      dragStartY = panY
      dragging.set(true)
    },
    onPanResponderMove: (_e, gs) => {
      const nx = rubberBand(dragStartX + gs.dx, -MAX_PAN_X, MAX_PAN_X)
      const ny = rubberBand(dragStartY + gs.dy, -MAX_PAN_Y, MAX_PAN_Y)
      applyFrame(nx, ny)
    },
    onPanResponderRelease: (_e, gs) => {
      dragging.set(false)
      // 惯性投射 + 边界回弹
      const projX = panX + gs.vx * 110
      const projY = panY + gs.vy * 110
      animatePanTo(projX, projY)
    },
    onPanResponderTerminate: () => {
      dragging.set(false)
      animatePanTo(panX, panY)
    },
    onPanResponderTerminationRequest: () => false,
  })

  const onWheel = (e: WheelEvent) => {
    stopTween()
    const nx = clamp(panX - e.delta.x * 0.65, -MAX_PAN_X, MAX_PAN_X)
    const ny = clamp(panY - e.delta.y * 0.65, -MAX_PAN_Y, MAX_PAN_Y)
    applyFrame(nx, ny)
  }

  const activeLabel = () => {
    const h = hoveredId()
    if (h) {
      const found = AGENT_CHARACTERS.find((c) => c.id === h)
      if (found) return found.label
    }
    const cur = AGENT_CHARACTERS.find((c) => c.id === currentChar())
    return cur?.label ?? "盆栽"
  }

  const discSize = 54
  const headSize = 42

  return (
    <View
      {...(panResponder.panHandlers as any)}
      onWheel={onWheel}
      onLayout={({ bounds }) => {
        if (bounds.size.width > 40) stageW.set(bounds.size.width)
      }}
      onMouseLeave={() => hoveredId.set(null)}
      style={{
        width: "100%",
        height: STAGE_HEIGHT,
        borderRadius: 22,
        backgroundColor: "#141516",
        position: "relative",
        overflow: "hidden",
        boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.06), 0 8px 24px -8px rgba(0,0,0,0.3)",
      }}
    >
      {/* 居中锚点：13 枚气泡均以此为原点进行绝对鱼眼定位 */}
      <View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {AGENT_CHARACTERS.map((c, idx) => {
          const anim = bubbleAnims[idx]!
          const discBg = BUBBLE_COLORS[c.id] ?? "#9AE6C4"
          return (
            <View
              onPress={() => pick(c.id)}
              onMouseEnter={() => hoveredId.set(c.id)}
              role="option"
              focusable={activeId() === c.id}
              accessibilityLabel={c.label}
              accessibilityState={{ selected: currentChar() === c.id }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  pick(c.id)
                  return
                }
                if (event.key === "ArrowRight" || event.key === "Right" || event.key === "ArrowDown" || event.key === "Down") {
                  moveFocus(1)
                } else if (event.key === "ArrowLeft" || event.key === "Left" || event.key === "ArrowUp" || event.key === "Up") {
                  moveFocus(-1)
                } else if (event.key === "Home") {
                  activeId.set(AGENT_CHARACTERS[0]!.id)
                } else if (event.key === "End") {
                  activeId.set(AGENT_CHARACTERS[AGENT_CHARACTERS.length - 1]!.id)
                }
              }}
              style={{
                position: "absolute",
                width: BUBBLE_SLOT,
                height: BUBBLE_SLOT,
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                opacity: anim.opacity,
                transform: [
                  { translateX: anim.tx },
                  { translateY: anim.ty },
                  { scale: anim.scale },
                ],
              }}
            >
              {/* 选中态外环光晕：深色内隙 + 亮白细环（同参考图） */}
              <If when={currentChar() === c.id}>
                <View
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    right: 0,
                    bottom: 0,
                    borderRadius: 999,
                    borderWidth: 2,
                    borderColor: "#E8FFF5",
                    backgroundColor: "rgba(232, 255, 245, 0.05)",
                  }}
                />
              </If>

              {/* 彩色圆形气泡底托 + 3D 助理头像 */}
              <View
                style={{
                  width: discSize,
                  height: discSize,
                  borderRadius: 999,
                  backgroundColor: discBg,
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.35), 0 3px 10px rgba(0,0,0,0.35)",
                }}
              >
                <AgentHead3D
                  size={headSize}
                  character={c.id}
                  state="idle"
                  animated={false}
                  interactive={false}
                />
              </View>
            </View>
          )
        })}
      </View>

      {/* 底部浮层提示：当前选中/悬停的造型名 */}
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 10,
          alignItems: "center",
          pointerEvents: "none",
        }}
      >
        <View
          style={{
            paddingHorizontal: 10,
            paddingVertical: 3,
            borderRadius: 999,
            backgroundColor: "rgba(20, 21, 22, 0.72)",
            borderWidth: 1,
            borderColor: "rgba(255, 255, 255, 0.08)",
          }}
        >
          <Text
            style={{
              fontSize: 11,
              fontWeight: "500",
              letterSpacing: 0.4,
              color: "rgba(255, 255, 255, 0.72)",
            }}
          >
            {`${activeLabel()} · 拖动浏览`}
          </Text>
        </View>
      </View>
    </View>
  )
}
