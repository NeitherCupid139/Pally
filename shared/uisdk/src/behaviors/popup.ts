// uisdk / behaviors / popup —— 对齐 UI SDK 的 `createPopup`。
//
// 只管开 / 关与两端元素属性：触发器带展开态，浮层内容收 Escape 关闭。
// 位置、退回焦点、点外关闭由宿主给（NSH 的 `Overlay` / `KitPopover` 已有
// `onPressOutside` / `onCancel`，按它们接线即可），本行为不重复实现。

import { computed, signal, type Accessor } from "nsh"
import type { PrimitiveAttrs } from "../core"

export interface CreatePopupOptions {
  /** 受控开态；缺省时自持状态。 */
  open?: () => boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
}

export interface Popup {
  open: Accessor<boolean>
  setOpen(next: boolean): void
  toggle(): void
  dismiss(): void
  triggerProps(label?: string): PrimitiveAttrs
  contentProps(label?: string): PrimitiveAttrs
}

export function createPopup(options: CreatePopupOptions = {}): Popup {
  const internal = signal(!!options.defaultOpen)
  const open = options.open ? computed(options.open) : internal

  function setOpen(next: boolean): void {
    if (!options.open) internal.set(next)
    options.onOpenChange?.(next)
  }

  return {
    open,
    setOpen,
    toggle: () => setOpen(!open()),
    dismiss: () => {
      if (open()) setOpen(false)
    },
    triggerProps: (label) => ({
      role: "button",
      accessibilityLabel: label,
      accessibilityState: { expanded: open() },
      onPress: () => setOpen(!open()),
      onKeyDown: (event) => {
        if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
          setOpen(true)
        }
      },
    }),
    contentProps: (label) => ({
      role: "dialog",
      accessibilityLabel: label,
      onKeyDown: (event) => {
        if (event.key === "Escape") setOpen(false)
      },
    }),
  }
}
