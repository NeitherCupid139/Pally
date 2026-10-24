// Layer 3 · Dialog —— 居中对话框。行为在 `nsh/base` 的 Dialog（层 2）。

import { type JSX } from "nsh"
import { Dialog as BaseDialog } from "nsh/base"
import { colors, radii, space } from "./tokens"

export interface DialogProps {
  open: boolean
  onClose: () => void
  children: JSX.Element
}

export function Dialog(props: DialogProps) {
  return (
    <BaseDialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
      backdropStyle={{ backgroundColor: "rgba(0,0,0,0.35)" }}
      style={{
        width: 320,
        backgroundColor: colors.background,
        borderRadius: radii.xl,
        padding: space.x4,
        gap: space.x3,
      }}
    >
      {props.children}
    </BaseDialog>
  )
}
