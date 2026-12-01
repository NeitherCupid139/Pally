// Layer 3 · GlassPopover —— 玻璃浮层。
// 定位、按外部关闭、Escape 都在 `nsh/base` Popover（层 2）；这里只给玻璃外观。

import { type JSX } from "nsgo"
import { Popover, type OpenChangeReason } from "nsgo/base"
import { glassStyle } from "./glass"
import { radii, space } from "./tokens"

export interface GlassPopoverProps {
  open?: boolean | null
  trigger?: JSX.Element
  onOpenChange?: (open: boolean, reason: OpenChangeReason) => void
  style?: import("nsgo").ViewStyle
  children: JSX.Element
}

export function GlassPopover(props: GlassPopoverProps) {
  return (
    <Popover
      open={props.open as any}
      trigger={props.trigger}
      onOpenChange={props.onOpenChange as any}
      popupStyle={{ ...glassStyle("regular", radii.lg), padding: space.x3, ...props.style }}
    >
      {props.children}
    </Popover>
  )
}
