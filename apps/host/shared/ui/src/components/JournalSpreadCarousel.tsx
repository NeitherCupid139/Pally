// JournalSpreadCarousel —— 3D 翻页手帐 / 书籍展开轮播（支持宽屏双页对开与窄屏单页自适应）。
//
// 结构取舍：
// - 宽舞台（stageW >= 520）：还原双页对开（Left / Right Page）沿中轴书脊 3D 折页与两侧堆叠；
// - 窄舞台（stageW < 520，如 300–480pt 侧栏）：自动收束为单页精装翻页，保证记忆/底稿卡片完整可读不裁切；
// - 支持左右拖拽手势（PanResponder）、触控板横向轻扫（onWheel）、键盘方向键（onKeyDown）与底部浮层控制栏；
// - 顶栏内置「翻页视图 / 瀑布流视图」切换、可选搜索框与右上操作钮。

import {
  PanResponder,
  Scroll,
  Text,
  View,
  computed,
  effect,
  reduceMotion,
  signal,
  type JSX,
  type KeyEvent,
  type WheelEvent,
} from "nsgo"
import { Button } from "nsgo/base"
import { Icons, type IconsName } from "../../../components/src/Icons"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../components/src/kit/motion"

export type JournalViewMode = "spread" | "grid"

export interface JournalBarAction {
  id: string
  icon: IconsName
  label: string
  disabled?: boolean
  onPress: () => void
}

export interface JournalTopAction {
  icon: IconsName
  label: string
  onPress: () => void
}

export interface JournalSpreadCarouselProps<T> {
  items: () => readonly T[]
  itemKey: (item: T) => string
  renderCard: (item: () => T) => JSX.Element
  title: string
  meta: () => string
  viewMode: () => JournalViewMode
  onViewModeChange: (mode: JournalViewMode) => void
  searchOpen?: () => boolean
  onToggleSearch?: () => void
  searchBar?: JSX.Element
  topRightAction?: JournalTopAction
  actions?: (
    currentItems: () => T[],
    spreadIndex: () => number,
    spreadCount: () => number,
    go: (to: number) => void,
  ) => JournalBarAction[]
  emptyState?: JSX.Element
  gridView?: (stageWidth: () => number) => JSX.Element
}

export interface SpreadDimensions {
  width: number
  height: number
  compact: boolean
}

export interface SpreadPose {
  x: number
  z: number
  scale: number
  perspective: number
  zIndex: number
  left: number
  right: number
  singleAngle: number
  shadeLeft: number
  shadeRight: number
  shadeSingle: number
  opacity: number
  hidden: boolean
}

export const SPREAD_BREAKPOINT = 520
const OPEN = 5
const SIDE = 80
const FOLD = 174

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

export function isCompactStage(stageW: number): boolean {
  return stageW > 0 && stageW < SPREAD_BREAKPOINT
}

export function spreadAspect(stageW: number, _stageH: number): number {
  return isCompactStage(stageW) ? 0.78 : 1.25
}

export function spreadDimensions(stageW: number, stageH: number): SpreadDimensions {
  if (stageW <= 0 || stageH <= 0) return { width: 0, height: 0, compact: false }
  const compact = isCompactStage(stageW)
  if (compact) {
    const width = Math.round(clamp(stageW - 56, 210, 340))
    const height = Math.round(clamp(Math.min(stageH * 0.88, width / 0.78), 220, Math.max(220, stageH - 16)))
    return { width, height, compact: true }
  }
  const width = Math.round(Math.min(stageW * 0.72, stageH * 0.88 * 1.25, 860))
  const height = Math.round(clamp(width / 1.25, 220, Math.max(220, stageH - 16)))
  return { width, height, compact: false }
}

export function poseFor(p: number, w: number, compact = false): SpreadPose {
  const d = Math.abs(p)
  const a = d < 1 ? d : 1
  const s = p < 0 ? -1 : 1
  const out = d > 1 ? d - 1 : 0
  const zIndex = 100 - Math.round(d * 10)

  if (compact) {
    const x = s * (a * (w * 0.62) + out * w * 0.08)
    const z = -(a * w * 0.52 + out * w * 0.12)
    const perspective = Math.max(400, w * 2.4)
    const scale = perspective / (perspective - z)
    const singleAngle = -s * (a * 38 + out * 6)
    const shadeSingle = clamp(a * 0.42 + out * 0.08, 0, 0.58)
    return {
      x,
      z,
      scale,
      perspective,
      zIndex,
      left: OPEN,
      right: -OPEN,
      singleAngle,
      shadeLeft: 0,
      shadeRight: 0,
      shadeSingle,
      opacity: clamp(4.2 - d, 0, 1),
      hidden: d > 4.2,
    }
  }

  const x = s * (a * (w * 0.5 + w * 0.03) + out * w * 0.055)
  const z = -(a * w * 0.42 + out * w * 0.06)
  const perspective = Math.max(400, w * 2.3)
  const scale = perspective / (perspective - z)
  const fold = a * a
  const left = p > 0 ? OPEN + (FOLD - OPEN) * fold : OPEN + (SIDE - OPEN) * a
  const right = p < 0 ? -(OPEN + (FOLD - OPEN) * fold) : -(OPEN + (SIDE - OPEN) * a)
  const shade = (deg: number) => clamp((Math.abs(deg) - OPEN) / 95, 0, 0.62)

  return {
    x,
    z,
    scale,
    perspective,
    zIndex,
    left,
    right,
    singleAngle: 0,
    shadeLeft: shade(left),
    shadeRight: shade(right),
    shadeSingle: 0,
    opacity: clamp(7.2 - d, 0, 1),
    hidden: d > 7.2,
  }
}

export function settle(pos: number, velocity: number, n: number): number {
  return clamp(Math.round(pos + clamp(velocity * 0.18, -1.5, 1.5)), 0, Math.max(0, n - 1))
}

export function durationFor(steps: number): number {
  return steps <= 0 ? 0 : Math.round(560 * Math.sqrt(Math.min(steps, 12)))
}

export function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

export function easeOut(t: number): number {
  return 1 - Math.pow(1 - t, 3)
}

interface SpreadSlot<T> {
  key: string
  items: T[]
}

const PAPER_BG = "#F4F0E8"
const PAPER_BORDER = "rgba(30,34,42,0.10)"
const INK_FG = "#1E222A"
const INK_FG_MUTED = "rgba(30,34,42,0.56)"
const INK_PAGE_NUM = "rgba(30,34,42,0.36)"

export default function JournalSpreadCarousel<T>(props: JournalSpreadCarouselProps<T>) {
  // 默认按侧栏常见宽/高兜底，首帧即可稳定渲染，随后由舞台 onLayout 精确接管。
  const stageW = signal(396)
  const stageH = signal(460)
  const dragging = signal(false)
  const index = signal(0)
  const pos = signal(0)

  const compact = computed(() => isCompactStage(stageW()))
  const dims = computed(() => spreadDimensions(stageW(), stageH()))

  const spreads = computed<SpreadSlot<T>[]>(() => {
    const list = props.items()
    if (list.length === 0) return []
    if (compact()) {
      return list.map((item) => ({
        key: `single:${props.itemKey(item)}`,
        items: [item],
      }))
    }
    const out: SpreadSlot<T>[] = []
    for (let i = 0; i < list.length; i += 2) {
      const a = list[i]
      const b = i + 1 < list.length ? list[i + 1] : undefined
      out.push({
        key: b ? `pair:${props.itemKey(a)}:${props.itemKey(b)}` : `pair:${props.itemKey(a)}`,
        items: b ? [a, b] : [a],
      })
    }
    return out
  })

  let rafId = 0
  let tween: { from: number; to: number; t0: number; dur: number; ease: (t: number) => number } | null = null
  let dragStartPos = 0
  let wheelAcc = 0
  let wheelAt = 0

  const stopTween = () => {
    tween = null
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
  }

  const frame = (t: number) => {
    rafId = 0
    const tw = tween
    if (!tw) return
    const k = tw.dur > 0 ? clamp((t - tw.t0) / tw.dur, 0, 1) : 1
    pos.set(tw.from + (tw.to - tw.from) * tw.ease(k))
    if (k >= 1) {
      tween = null
      return
    }
    rafId = requestAnimationFrame(frame)
  }

  const kick = () => {
    if (!rafId) rafId = requestAnimationFrame(frame)
  }

  const go = (to: number, ease = easeInOut) => {
    const count = spreads().length
    if (count === 0) {
      stopTween()
      index.set(0)
      pos.set(0)
      return
    }
    const next = clamp(Math.round(to), 0, count - 1)
    index.set(next)
    const dur = reduceMotion() ? 0 : durationFor(Math.abs(next - pos()))
    if (dur <= 0) {
      stopTween()
      pos.set(next)
      return
    }
    tween = { from: pos(), to: next, t0: performance.now(), dur, ease }
    kick()
  }

  // 宽/窄断点切换时保持阅读位置等价（双页 i <-> 单页 2i）。
  let prevCompact = compact()
  effect(() => {
    const nowCompact = compact()
    if (nowCompact === prevCompact) return
    prevCompact = nowCompact
    stopTween()
    const count = spreads().length
    if (count === 0) {
      index.set(0)
      pos.set(0)
      return
    }
    const mapped = nowCompact ? index() * 2 : Math.floor(index() / 2)
    const clamped = clamp(mapped, 0, count - 1)
    index.set(clamped)
    pos.set(clamped)
  })

  // 列表缩短（搜索过滤、删除条目）时自动夹紧当前页码，避免越界。
  effect(() => {
    const count = spreads().length
    if (count === 0) {
      stopTween()
      index.set(0)
      pos.set(0)
      return
    }
    if (index() > count - 1) {
      const clamped = count - 1
      stopTween()
      index.set(clamped)
      pos.set(clamped)
    }
  })

  // 组件卸载时取消尚未结束的动画帧。
  effect(() => () => stopTween())

  const pan = PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_e, gs) => {
      if (spreads().length < 2) return false
      return Math.abs(gs.dx) > 8 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.2
    },
    onMoveShouldSetPanResponderCapture: (_e, gs) => {
      if (spreads().length < 2) return false
      return Math.abs(gs.dx) > 10 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.25
    },
    onPanResponderGrant: () => {
      stopTween()
      dragStartPos = pos()
      dragging.set(true)
    },
    onPanResponderMove: (_e, gs) => {
      const w = Math.max(160, dims().width)
      const count = spreads().length
      if (count < 1) return
      pos.set(clamp(dragStartPos - gs.dx / (w * 0.42), -0.3, count - 0.7))
    },
    onPanResponderRelease: (_e, gs) => {
      dragging.set(false)
      const w = Math.max(160, dims().width)
      const count = spreads().length
      const vSpreadsPerSec = -gs.vx / Math.max(120, w * 0.42)
      go(settle(pos(), vSpreadsPerSec, count), easeOut)
    },
    onPanResponderTerminate: () => {
      dragging.set(false)
      go(index(), easeOut)
    },
    onPanResponderTerminationRequest: () => false,
  })

  const onWheel = (e: WheelEvent) => {
    if (props.viewMode() !== "spread" || spreads().length < 2) return
    if (Math.abs(e.delta.x) <= Math.abs(e.delta.y)) return
    wheelAcc += e.delta.x
    const now = performance.now()
    if (Math.abs(wheelAcc) < 40 || now - wheelAt < 320) return
    wheelAt = now
    go(index() + (wheelAcc > 0 ? 1 : -1))
    wheelAcc = 0
  }

  const onKeyDown = (e: KeyEvent) => {
    if (props.viewMode() !== "spread" || spreads().length < 2) return
    const deltaMap: Record<string, number> = {
      ArrowRight: 1,
      ArrowDown: 1,
      PageDown: 1,
      ArrowLeft: -1,
      ArrowUp: -1,
      PageUp: -1,
    }
    if (e.key in deltaMap) {
      go(index() + deltaMap[e.key])
    } else if (e.key === "Home") {
      go(0)
    } else if (e.key === "End") {
      go(spreads().length - 1)
    }
  }

  const currentItems = () => {
    const slot = spreads()[index()]
    return slot ? slot.items : []
  }

  const barActions = () =>
    props.actions?.(
      currentItems,
      () => index(),
      () => spreads().length,
      (to) => go(to),
    ) ?? []

  const chipSize = () => (compact() ? 32 : 36)
  const btnSize = () => (compact() ? 38 : 44)

  const renderChip = (opts: {
    icon: IconsName
    label: string
    pressed?: boolean
    onPress: () => void
  }) => (
    <Button
      accessibilityLabel={opts.label}
      onPress={opts.onPress}
      style={{
        width: chipSize(),
        height: chipSize(),
        borderRadius: 999,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: opts.pressed ? "#FFFFFF" : "rgba(0,0,0,0.045)",
        borderWidth: 1,
        borderColor: opts.pressed ? "rgba(30,34,42,0.16)" : "rgba(0,0,0,0.06)",
        boxShadow: opts.pressed ? "0 1px 3px rgba(0,0,0,0.08)" : undefined,
        ...MOTION_FEEDBACK,
      }}
      hoverStyle={{ backgroundColor: opts.pressed ? "#FFFFFF" : "rgba(0,0,0,0.08)" }}
      activeStyle={{ transform: [{ scale: 0.94 }] }}
      focusStyle={{ boxShadow: FOCUS_RING }}
    >
      <Icons name={opts.icon} size={compact() ? 15 : 16} color={INK_FG} />
    </Button>
  )

  const renderPageSlot = (slotItem: () => T | undefined, pageNumber: () => number) => (
    <View style={{ flex: 1, minHeight: 0, position: "relative" }}>
      <If
        when={slotItem()}
        else={
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 14 }}>
            <Text style={{ fontSize: 11.5, color: INK_PAGE_NUM }}>空白内页</Text>
          </View>
        }
      >
        {(item) => (
          <Scroll
            style={{ flex: 1, minHeight: 0 }}
            scrollbar={false}
            contentStyle={{
              flexGrow: 1,
              padding: compact() ? 12 : 10,
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <View style={{ width: "100%" }}>{props.renderCard(item)}</View>
            <Text
              style={{
                alignSelf: "center",
                fontSize: 10,
                fontWeight: "600",
                color: INK_PAGE_NUM,
                paddingTop: 2,
              }}
            >
              {`${pageNumber()}`}
            </Text>
          </Scroll>
        )}
      </If>
    </View>
  )

  const renderSpreadItem = (slot: () => SpreadSlot<T>, i: () => number) => {
    const w = () => dims().width
    const h = () => dims().height
    const isComp = () => dims().compact
    const pose = () => poseFor(i() - pos(), w(), isComp())
    const isCenter = () => i() === index()

    return (
      <View
        style={{
          position: "absolute",
          left: Math.round(stageW() / 2),
          top: Math.round(stageH() / 2),
          width: 0,
          height: 0,
          zIndex: pose().zIndex,
          opacity: pose().opacity,
          display: pose().hidden ? "none" : "flex",
          transform: [{ translateX: pose().x }, { scale: pose().scale }],
        }}
      >
        {/* 窄阶段：单页实体卡片翻书（保证 300–480pt 宽度内卡片完整无裁剪） */}
        <If when={isComp()}>
          <View
            style={{
              position: "absolute",
              left: Math.round(-w() / 2),
              top: Math.round(-h() / 2),
              width: w(),
              height: h(),
              borderRadius: 16,
              backgroundColor: PAPER_BG,
              borderWidth: 1,
              borderColor: PAPER_BORDER,
              overflow: "hidden",
              backfaceVisibility: "hidden",
              transformOrigin: "50% 50%",
              transform: [
                { perspective: pose().perspective },
                { rotateY: `${pose().singleAngle.toFixed(2)}deg` },
              ],
              boxShadow: "0 12px 28px -12px rgba(15,23,42,0.18), inset 0 1px 0 rgba(255,255,255,0.65)",
            }}
          >
            {/* 左侧极细书脊压痕线 */}
            <View
              accessibilityElementsHidden
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 0,
                width: 14,
                backgroundImage:
                  "linear-gradient(90deg, rgba(20,18,30,0.12) 0%, rgba(20,18,30,0.03) 55%, rgba(255,255,255,0) 100%)",
                pointerEvents: "none",
              }}
            />

            {renderPageSlot(
              () => slot().items[0],
              () => i() + 1,
            )}

            {/* 侧堆页面遮罩 */}
            <View
              accessibilityElementsHidden
              style={{
                position: "absolute",
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                backgroundColor: "#141729",
                opacity: pose().shadeSingle,
                pointerEvents: "none",
              }}
            />
          </View>
        </If>

        {/* 宽阶段：双页对开（左页 + 中轴书脊 + 右页） */}
        <If when={!isComp()}>
          <>
            {/* 左页 */}
            <View
              style={{
                position: "absolute",
                left: Math.round(-w() / 2),
                top: Math.round(-h() / 2),
                width: Math.round(w() / 2),
                height: h(),
                borderTopLeftRadius: Math.max(10, Math.round(w() * 0.024)),
                borderBottomLeftRadius: Math.max(10, Math.round(w() * 0.024)),
                borderTopRightRadius: 0,
                borderBottomRightRadius: 0,
                backgroundColor: PAPER_BG,
                borderWidth: 1,
                borderRightWidth: 0,
                borderColor: PAPER_BORDER,
                overflow: "hidden",
                backfaceVisibility: "hidden",
                transformOrigin: "100% 50%",
                transform: [
                  { perspective: pose().perspective },
                  { rotateY: `${pose().left.toFixed(2)}deg` },
                ],
                boxShadow: "inset 0 1px 0 rgba(255,255,255,0.5)",
              }}
            >
              {renderPageSlot(
                () => slot().items[0],
                () => i() * 2 + 1,
              )}

              {/* 左页右缘书脊折痕阴影 */}
              <View
                accessibilityElementsHidden
                style={{
                  position: "absolute",
                  top: 0,
                  right: 0,
                  bottom: 0,
                  width: 24,
                  backgroundImage:
                    "linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(20,18,30,0.08) 60%, rgba(20,18,30,0.24) 100%)",
                  pointerEvents: "none",
                }}
              />
              <View
                accessibilityElementsHidden
                style={{
                  position: "absolute",
                  top: 0,
                  right: 0,
                  bottom: 0,
                  left: 0,
                  backgroundColor: "#141729",
                  opacity: pose().shadeLeft,
                  pointerEvents: "none",
                }}
              />
            </View>

            {/* 右页 */}
            <View
              style={{
                position: "absolute",
                left: 0,
                top: Math.round(-h() / 2),
                width: Math.round(w() / 2),
                height: h(),
                borderTopLeftRadius: 0,
                borderBottomLeftRadius: 0,
                borderTopRightRadius: Math.max(10, Math.round(w() * 0.024)),
                borderBottomRightRadius: Math.max(10, Math.round(w() * 0.024)),
                backgroundColor: PAPER_BG,
                borderWidth: 1,
                borderLeftWidth: 0,
                borderColor: PAPER_BORDER,
                overflow: "hidden",
                backfaceVisibility: "hidden",
                transformOrigin: "0% 50%",
                transform: [
                  { perspective: pose().perspective },
                  { rotateY: `${pose().right.toFixed(2)}deg` },
                ],
                boxShadow: "inset 0 1px 0 rgba(255,255,255,0.5)",
              }}
            >
              {renderPageSlot(
                () => slot().items[1],
                () => i() * 2 + 2,
              )}

              {/* 右页左缘书脊折痕阴影 */}
              <View
                accessibilityElementsHidden
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: 0,
                  width: 24,
                  backgroundImage:
                    "linear-gradient(270deg, rgba(255,255,255,0) 0%, rgba(20,18,30,0.08) 60%, rgba(20,18,30,0.24) 100%)",
                  pointerEvents: "none",
                }}
              />
              <View
                accessibilityElementsHidden
                style={{
                  position: "absolute",
                  top: 0,
                  right: 0,
                  bottom: 0,
                  left: 0,
                  backgroundColor: "#141729",
                  opacity: pose().shadeRight,
                  pointerEvents: "none",
                }}
              />
            </View>
          </>
        </If>

        {/* 非居中页面叠层热区：点击整页直接翻到该页，不误触卡片内控件 */}
        <If when={!isCenter()}>
          <Button
            accessibilityLabel={`切换到第 ${i() + 1} 页`}
            onPress={() => go(i())}
            style={{
              position: "absolute",
              left: Math.round(-w() / 2),
              top: Math.round(-h() / 2),
              width: w(),
              height: h(),
              backgroundColor: "transparent",
            }}
          />
        </If>
      </View>
    )
  }

  return (
    <View
      focusable
      onKeyDown={onKeyDown}
      style={{
        flex: 1,
        minHeight: 0,
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {/* 顶栏：左侧视图切换胶囊 + 居中标题/元信息 + 右侧搜索/操作胶囊 */}
      <View
        style={{
          flexShrink: 0,
          paddingHorizontal: compact() ? 12 : 18,
          paddingTop: compact() ? 10 : 14,
          paddingBottom: 6,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>
          {renderChip({
            icon: "book-open",
            label: "翻页视图",
            pressed: props.viewMode() === "spread",
            onPress: () => props.onViewModeChange("spread"),
          })}
          {renderChip({
            icon: "grid-2x2",
            label: "瀑布流视图",
            pressed: props.viewMode() === "grid",
            onPress: () => props.onViewModeChange("grid"),
          })}
        </View>

        <View style={{ flex: 1, minWidth: 0, alignItems: "center", justifyContent: "center" }}>
          <Text
            style={{
              numberOfLines: 1,
              fontSize: compact() ? 15 : 18,
              fontWeight: "700",
              letterSpacing: -0.2,
              color: INK_FG,
            }}
          >
            {props.title}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
            <Icons name="lock" size={11} color={INK_FG_MUTED} />
            <Text style={{ numberOfLines: 1, fontSize: 11, fontWeight: "600", color: INK_FG_MUTED }}>
              {props.meta()}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>
          <If when={!!props.onToggleSearch}>
            {renderChip({
              icon: "search",
              label: "搜索",
              pressed: !!props.searchOpen?.(),
              onPress: () => props.onToggleSearch?.(),
            })}
          </If>
          <If when={props.topRightAction}>
            {(act) =>
              renderChip({
                icon: act().icon,
                label: act().label,
                onPress: act().onPress,
              })
            }
          </If>
        </View>
      </View>

      {/* 可选内联搜索栏 */}
      <If when={!!props.searchOpen?.() && !!props.searchBar}>
        <View style={{ flexShrink: 0, paddingHorizontal: compact() ? 12 : 18, paddingBottom: 6 }}>
          {props.searchBar}
        </View>
      </If>

      {/* 模式 A：3D 翻页舞台 */}
      <If when={props.viewMode() === "spread"}>
        <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
          <View
            {...(pan.panHandlers as any)}
            onWheel={onWheel}
            onLayout={({ bounds }) => {
              if (bounds.size.width > 0) stageW.set(bounds.size.width)
              if (bounds.size.height > 0) stageH.set(bounds.size.height)
            }}
            style={{
              flex: 1,
              minHeight: 0,
              position: "relative",
              overflow: "hidden",
              cursor: dragging() ? "grabbing" : spreads().length > 1 ? "grab" : "default",
            }}
          >
            <If when={spreads().length === 0}>
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 18 }}>
                {props.emptyState}
              </View>
            </If>

            <If when={spreads().length > 0 && dims().width > 0}>
              <Each of={spreads()} key={(slot) => slot.key}>
                {(slot, i) => renderSpreadItem(slot, i)}
              </Each>
            </If>
          </View>

          {/* 底部浮层圆形控制条 + 页码 */}
          <If when={spreads().length > 0}>
            <View
              style={{
                flexShrink: 0,
                flexDirection: "column",
                alignItems: "center",
                gap: 6,
                paddingTop: 6,
                paddingBottom: compact() ? 14 : 18,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: compact() ? 10 : 14 }}>
                <Each of={barActions()} key={(a) => a.id}>
                  {(act) => (
                    <Button
                      accessibilityLabel={act().label}
                      disabled={act().disabled}
                      onPress={act().onPress}
                      style={{
                        width: btnSize(),
                        height: btnSize(),
                        borderRadius: 999,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: "#FFFFFF",
                        borderWidth: 1,
                        borderColor: "rgba(0,0,0,0.08)",
                        opacity: act().disabled ? 0.36 : 1,
                        boxShadow: "0 4px 12px rgba(15,23,42,0.10)",
                        ...MOTION_FEEDBACK,
                      }}
                      hoverStyle={act().disabled ? undefined : { transform: [{ translateY: -2 }] }}
                      activeStyle={act().disabled ? undefined : { transform: [{ scale: 0.94 }] }}
                      focusStyle={{ boxShadow: FOCUS_RING }}
                    >
                      <Icons name={act().icon} size={compact() ? 16 : 18} color={INK_FG} />
                    </Button>
                  )}
                </Each>
              </View>
              <Text style={{ fontSize: 10.5, fontWeight: "600", color: INK_FG_MUTED }}>
                {`${index() + 1} / ${spreads().length}`}
              </Text>
            </View>
          </If>
        </View>
      </If>

      {/* 模式 B：瀑布流视图（复用原双列 / 窄列卡片墙） */}
      <If when={props.viewMode() === "grid"}>
        <View
          onLayout={({ bounds }) => {
            if (bounds.size.width > 0) stageW.set(bounds.size.width)
            if (bounds.size.height > 0) stageH.set(bounds.size.height)
          }}
          style={{ flex: 1, minHeight: 0 }}
        >
          {props.gridView?.(() => stageW())}
        </View>
      </If>
    </View>
  )
}
