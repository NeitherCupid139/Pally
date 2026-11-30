// Layer 3 · GlassSheet —— 玻璃底部面板。
// 滑入/滑出、遮罩、Escape 都在 `nsh/base` Sheet（层 2）。

import { type JSX } from "nsgo"
import { Sheet } from "nsgo/base"
import { glassStyle } from "./glass"
import { radii, space } from "./tokens"

export interface GlassSheetProps {
  open: boolean
  onClose: () => void
  children: JSX.Element
}

export function GlassSheet(props: GlassSheetProps) {
  return (
    <Sheet
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
      backdropStyle={{ backgroundColor: "rgba(0,0,0,0.28)" }}
      popupStyle={{
        ...glassStyle("regular", radii.xl),
        borderTopLeftRadius: radii.xl,
        borderTopRightRadius: radii.xl,
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
        padding: space.x4,
        gap: space.x3,
      }}
    >
      {props.children}
    </Sheet>
  )
}
