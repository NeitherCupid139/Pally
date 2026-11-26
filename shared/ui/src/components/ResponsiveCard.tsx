// ResponsiveCard —— 对话与引导共用的响应式卡片容器。
//
// 统一负责三件事（会话消息卡与引导页卡片共用同一份实现，不各自维护）：
// 1. 响应式尺寸：实测所在列可用宽度（onLayout + windowSize 兜底），
//    宽度不足 600pt 时自动从中卡降为小卡，宽度恢复充足时自动回到偏好档位。
// 2. 平滑尺寸过渡动画：小卡（300×300）↔ 中卡（600×300）切换时，外壳宽度由
//    弹簧驱动平滑伸缩，内部新布局随之淡入轻弹；边缘节点扇形按钮紧贴右缘一起滑动。
// 3. 边缘节点操作扇（ActionFan）：紧贴卡片实际右上角，内置展开 / 收起按钮
//    （图标自带缩放交叉过渡），并可按需追加复制、引用等操作钮。

import {
  View,
  createAnimatedValue,
  effect,
  reduceMotion,
  signal,
  windowSize,
  type JSX,
  type ViewRef,
} from "nsh"
import { ActionFan, ActionFanButton, type ActionFanAct, type ActionFanScrollSource, type ActionFanViewport } from "../../../components/src/kit/kit-action-node"
import { WIDGET_SIZE, type WidgetSize } from "../../../components/src/kit/kit-widget"
import { TDuration, TEase } from "../../../components/src/kit/motion"
import { canFitMediumCard, resolveWidgetCardSize } from "../message-layout"

export function ResponsiveWidgetCard(props: {
  /** 根据当前生效尺寸（small / medium）渲染卡片本体。 */
  render: (size: WidgetSize) => JSX.Element
  /** 默认偏好尺寸，缺省 `"medium"`（宽屏中卡，窄屏自动降小卡，宽屏恢复后回中卡）。 */
  defaultSize?: WidgetSize
  /** 是否允许小卡 / 中卡切换（默认 true；地图 / 图表 / 小票等非标准尺寸卡传 false）。 */
  resizable?: boolean
  /** 卡片圆角半径（供 ActionFan 沿圆角排弧与伸缩裁切），默认 24。 */
  cornerRadius?: number
  /** 追加在操作扇中的其它按钮（如会话消息的复制 / 引用）。 */
  extraActs?: () => ActionFanAct[]
  /** 是否启用操作扇（默认 true；例如天气 loading 态可关闭）。 */
  showFan?: () => boolean
  /** 手动切换小卡 / 中卡后触发的回调（引导教学用）。 */
  onToggleSize?: (next: WidgetSize) => void
  /** 行容器的额外边距（如引导页的 8pt 对齐）。 */
  paddingLeft?: number
  paddingTop?: number
  paddingBottom?: number
  onMouseEnter?: () => void
  onMouseLeave?: () => void
  /** 扇面展开态回传（会话行据此临时抬高 zIndex，同 Onboarding 做法）。 */
  onFanOpenChange?: (open: boolean) => void
  /** 会话可视区纵坐标区间（供 ActionFan 按视角决定落上角 / 落下角 / 隐藏）。 */
  viewport?: () => ActionFanViewport | null
  /** 会话滚动状态源（供 ActionFan 滚动期间防抖动并在停稳后重测）。 */
  scrollSource?: ActionFanScrollSource
}): JSX.Element {
  const resizable = props.resizable !== false
  const padLeft = props.paddingLeft ?? 0
  const cornerRadius = props.cornerRadius ?? 24
  const measuredWidth = signal<number | null>(null)
  const availableWidth = () => {
    const w = measuredWidth()
    const win = windowSize().width
    return w !== null ? Math.min(w, win) : win
  }
  const preferredSize = signal<WidgetSize>(props.defaultSize ?? "medium")
  const canExpand = () => canFitMediumCard(availableWidth())
  const effectiveSize = () =>
    resizable ? resolveWidgetCardSize(preferredSize(), availableWidth()) : "small"

  // 宽度过渡：width 不在宿主 transitionProperty 白名单内（COMPAT C-2 / C-22），
  // 改用视图级 animateLayout(spring) 在 UI 线程插值本卡片的外框变化。
  const targetWidth = () => WIDGET_SIZE[effectiveSize()].width
  const frameWidth = signal(targetWidth())
  const animating = signal(false)
  let frameRef: ViewRef | undefined

  const contentOpacity = createAnimatedValue(1)
  const contentScale = createAnimatedValue(1)
  let lastSize: WidgetSize = effectiveSize()

  effect(() => {
    if (!resizable) return
    const next = effectiveSize()
    if (next === lastSize) return
    lastSize = next
    if (!reduceMotion()) {
      frameRef?.animateLayout({ type: "spring", stiffness: 360, damping: 32 })
    }
    frameWidth.set(WIDGET_SIZE[next].width)
    if (!reduceMotion()) {
      animating.set(true)
      if (settleTimer !== null) clearTimeout(settleTimer)
      settleTimer = setTimeout(() => {
        animating.set(false)
        settleTimer = null
      }, 420)
      contentOpacity.set(0.35)
      contentScale.set(0.975)
      void contentOpacity.timing(1, { duration: TDuration.fast, easing: TEase.smoothOut })
      void contentScale.timing(1, { duration: TDuration.fast, easing: TEase.smoothOut })
    }
  })

  let pinTimer: ReturnType<typeof setTimeout> | null = null
  let settleTimer: ReturnType<typeof setTimeout> | null = null
  effect(() => () => {
    if (settleTimer !== null) {
      clearTimeout(settleTimer)
      settleTimer = null
    }
    if (pinTimer !== null) {
      clearTimeout(pinTimer)
      pinTimer = null
    }
  })

  const toggleSize = (setPinned?: (pinned: boolean) => void) => {
    if (!resizable || !canExpand()) return
    // 切换尺寸期间短暂锁住操作扇：让按钮随卡片右缘滑动并播完放大 ↔ 缩小图标过渡
    setPinned?.(true)
    if (pinTimer !== null) clearTimeout(pinTimer)
    pinTimer = setTimeout(() => {
      setPinned?.(false)
      pinTimer = null
    }, 420)
    const next: WidgetSize = effectiveSize() === "medium" ? "small" : "medium"
    preferredSize.set(next)
    props.onToggleSize?.(next)
  }

  const resizeAct: ActionFanAct = {
    id: "resize",
    label: "切换卡片尺寸",
    node: (_close, setPinned) => (
      <ActionFanButton
        label={() =>
          !canExpand()
            ? "当前宽度仅支持小卡"
            : effectiveSize() === "medium"
              ? "收起为小卡"
              : "展开为中卡"
        }
        icon={() => (effectiveSize() === "medium" ? "minimize-2" : "maximize-2")}
        disabled={() => !canExpand()}
        onPress={() => toggleSize(setPinned)}
      />
    ),
  }

  const acts = () => {
    const list: ActionFanAct[] = []
    if (resizable) list.push(resizeAct)
    if (props.extraActs) list.push(...props.extraActs())
    return list
  }

  const renderBody = () =>
    resizable ? (
      <View
        ref={(node) => {
          frameRef = node
        }}
        style={{
          width: frameWidth(),
          maxWidth: "100%",
          borderRadius: cornerRadius,
          overflow: animating() ? "hidden" : "visible",
        }}
      >
        <View
          style={{
            opacity: contentOpacity,
            transform: [{ scale: contentScale }],
          }}
        >
          <Each of={[effectiveSize()]} key={(s) => s}>
            {(s) => props.render(s())}
          </Each>
        </View>
      </View>
    ) : (
      props.render("small")
    )

  const fanEnabled = () => (props.showFan ? props.showFan() : true) && acts().length > 0

  return (
    <View
      onMouseEnter={props.onMouseEnter}
      onMouseLeave={props.onMouseLeave}
      onLayout={({ bounds }) => {
        const w = Math.max(0, Math.round(bounds.size.width) - padLeft)
        if (w > 0 && w !== measuredWidth()) measuredWidth.set(w)
      }}
      style={{
        width: "100%",
        minWidth: 0,
        paddingLeft: props.paddingLeft,
        paddingTop: props.paddingTop,
        paddingBottom: props.paddingBottom,
      }}
    >
      <If
        when={fanEnabled()}
        else={<View style={{ alignSelf: "flex-start", maxWidth: "100%" }}>{renderBody()}</View>}
      >
        <View style={{ alignSelf: "flex-start", maxWidth: "100%" }}>
          <ActionFan
            corner="tr"
            cornerRadius={cornerRadius}
            acts={acts()}
            onOpenChange={props.onFanOpenChange}
            viewport={props.viewport}
            scrollSource={props.scrollSource}
          >
            {renderBody()}
          </ActionFan>
        </View>
      </If>
    </View>
  )
}
