// ResponsiveCard —— 对话与引导共用的响应式卡片容器。
//
// 统一负责两件事（会话消息卡与引导页卡片共用同一份实现，不各自维护）：
// 1. 响应式尺寸：实测所在列可用宽度（onLayout + windowSize 兜底），
//    宽度不足 600pt 时自动从中卡降为小卡，宽度恢复充足时自动回到偏好档位。
// 2. 边缘节点操作扇（ActionFan）：紧贴卡片实际右上角，内置展开 / 收起按钮
//    （从小变大 / 从大变小），并可按需追加复制、引用等操作钮。

import { LayoutAnimation, View, reduceMotion, signal, windowSize, type JSX } from "nsh"
import { ActionFan, ActionFanButton, type ActionFanAct } from "../../../components/src/kit/kit-action-node"
import type { WidgetSize } from "../../../components/src/kit/kit-widget"
import { canFitMediumCard, resolveWidgetCardSize } from "../message-layout"

export function ResponsiveWidgetCard(props: {
  /** 根据当前生效尺寸（small / medium）渲染卡片本体。 */
  render: (size: WidgetSize) => JSX.Element
  /** 默认偏好尺寸，缺省 `"medium"`（宽屏中卡，窄屏自动降小卡，宽屏恢复后回中卡）。 */
  defaultSize?: WidgetSize
  /** 是否允许小卡 / 中卡切换（默认 true；地图 / 图表 / 小票等非标准尺寸卡传 false）。 */
  resizable?: boolean
  /** 卡片圆角半径（供 ActionFan 沿圆角排弧），默认 24。 */
  cornerRadius?: number
  /** 追加在操作扇中的其它按钮（如会话消息的复制 / 引用）。 */
  extraActs?: () => ActionFanAct[]
  /** 是否启用操作扇（默认 true；例如天气 loading 态可关闭）。 */
  showFan?: () => boolean
  /** 行容器的额外左边距（如引导页的 8pt 对齐）。 */
  paddingLeft?: number
  paddingTop?: number
  paddingBottom?: number
  onMouseEnter?: () => void
  onMouseLeave?: () => void
}): JSX.Element {
  const resizable = props.resizable !== false
  const padLeft = props.paddingLeft ?? 0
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

  const toggleSize = () => {
    if (!resizable || !canExpand()) return
    if (!reduceMotion()) {
      LayoutAnimation.configureNext({ duration: 220, update: { type: "easeInEaseOut" } })
    }
    preferredSize.set(effectiveSize() === "medium" ? "small" : "medium")
  }

  const resizeAct: ActionFanAct = {
    id: "resize",
    label: "切换卡片尺寸",
    node: () => (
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
        onPress={toggleSize}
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
      <Each of={[effectiveSize()]} key={(s) => s}>
        {(s) => props.render(s())}
      </Each>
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
          <ActionFan corner="tr" cornerRadius={props.cornerRadius ?? 24} acts={acts()}>
            {renderBody()}
          </ActionFan>
        </View>
      </If>
    </View>
  )
}
