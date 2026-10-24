// Layer 3 · Sheet —— 底部面板。行为与动画在 `nsh/base` 的 Sheet（层 2），
// 这里只给苹果风格的圆角、留白与遮罩。

import { type JSX } from "nsh"
import { Sheet as BaseSheet } from "nsh/base"
import { colors, radii, space } from "./tokens"

export interface SheetProps {
  open: boolean
  onClose: () => void
  children: JSX.Element
}

export function Sheet(props: SheetProps) {
  return (
    <BaseSheet
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
      backdropStyle={{ backgroundColor: "rgba(0,0,0,0.35)" }}
      popupStyle={{
        backgroundColor: colors.background,
        borderTopLeftRadius: radii.xl,
        borderTopRightRadius: radii.xl,
        padding: space.x4,
        gap: space.x3,
      }}
    >
      {props.children}
    </BaseSheet>
  )
}
