// ResponsiveCard —— 对话与引导共用的卡片容器。
//
// 统一负责两件事（不再提供小卡 / 中卡手动切换按钮）：
// 1. 按标准卡片形态展示，并在容器宽度内自适应限宽（maxWidth: "100%"）。
// 2. 边缘节点操作扇（ActionFan）：紧贴卡片实际右上角，仅挂载外部传入的操作钮（如复制 / 引用 / 删除）。

import {
  View,
  type JSX,
} from "nsgo"
import { ActionFan, type ActionFanAct, type ActionFanScrollSource, type ActionFanViewport } from "../../../components/src/kit/kit-action-node"
import { type WidgetSize } from "../../../components/src/kit/kit-widget"

export function ResponsiveWidgetCard(props: {
  /** 渲染卡片本体（统一传 `"medium"` 标准形态）。 */
  render: (size: WidgetSize) => JSX.Element
  /** 保留兼容入参（不再支持小卡 / 中卡切换）。 */
  defaultSize?: WidgetSize
  /** 保留兼容入参（不再渲染尺寸切换按钮）。 */
  resizable?: boolean
  /** 卡片圆角半径（供 ActionFan 沿圆角排弧），默认 24。 */
  cornerRadius?: number
  /** 追加在操作扇中的操作按钮（如会话消息的复制 / 引用）。 */
  extraActs?: () => ActionFanAct[]
  /** 是否启用操作扇（默认 true；例如天气 loading 态可关闭）。 */
  showFan?: () => boolean
  /** 保留兼容回调。 */
  onToggleSize?: (next: WidgetSize) => void
  /** 行容器的额外边距（如引导页的 8pt 对齐）。 */
  paddingLeft?: number
  paddingTop?: number
  paddingBottom?: number
  onMouseEnter?: () => void
  onMouseLeave?: () => void
  /** 扇面展开态回传（会话行据此临时抬高 zIndex）。 */
  onFanOpenChange?: (open: boolean) => void
  /** 会话可视区纵坐标区间（供 ActionFan 按视角决定落上角 / 落下角 / 隐藏）。 */
  viewport?: () => ActionFanViewport | null
  /** 会话滚动状态源（供 ActionFan 滚动期间防抖动并在停稳后重测）。 */
  scrollSource?: ActionFanScrollSource
}): JSX.Element {
  const cornerRadius = props.cornerRadius ?? 24
  const size: WidgetSize = props.resizable === false ? "small" : (props.defaultSize ?? "medium")
  const acts = () => (props.extraActs ? props.extraActs() : [])
  const fanEnabled = () => (props.showFan ? props.showFan() : true) && acts().length > 0

  return (
    <View
      onMouseEnter={props.onMouseEnter}
      onMouseLeave={props.onMouseLeave}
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
        else={<View style={{ alignSelf: "flex-start", maxWidth: "100%" }}>{props.render(size)}</View>}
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
            {props.render(size)}
          </ActionFan>
        </View>
      </If>
    </View>
  )
}
