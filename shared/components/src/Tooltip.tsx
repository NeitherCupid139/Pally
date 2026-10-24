// Layer 3 · Tooltip —— 气泡本体。用法：`<View tooltip={<TooltipBubble>…</TooltipBubble>}>`。
// 定位、延时、触屏行为都在 `nsh/base` 的 Tooltip（层 2）。

import { Text, type JSX } from "nsh"
import { Tooltip } from "nsh/base"
import { font, radii, space } from "./tokens"

export interface TooltipBubbleProps {
  children: JSX.Element | string
}

export function TooltipBubble(props: TooltipBubbleProps) {
  return (
    <Tooltip
      style={{
        backgroundColor: "rgba(20,20,20,0.92)",
        borderRadius: radii.sm,
        paddingHorizontal: space.x2,
        paddingVertical: space.x1 + 2,
      }}
    >
      <Text style={{ color: "#FFFFFF", fontSize: font.caption }}>{props.children}</Text>
    </Tooltip>
  )
}
