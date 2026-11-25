// uisdk / behaviors / toggle —— 布尔开关行为（对齐 UI SDK 的 Switch / Toggle）。
//
// 只管开 / 关：可受控（`checked` 访问器）或自持；产出 role / checked /
// disabled 与按压动作。轨、拇指、动效仍由组件自己的样式给。

import { computed, signal, type Accessor } from "nsh"
import type { PrimitiveAttrs } from "../core"

export interface CreateToggleOptions {
  /** 受控开态；缺省时自持 `defaultChecked`。 */
  checked?: () => boolean
  defaultChecked?: boolean
  disabled?: () => boolean
  onChange?: (checked: boolean) => void
}

export interface Toggle {
  checked: Accessor<boolean>
  setChecked(next: boolean): void
  toggle(): void
  getProps(label?: string): PrimitiveAttrs
}

export function createToggle(options: CreateToggleOptions = {}): Toggle {
  const internal = signal(!!options.defaultChecked)
  const checked = options.checked ? computed(options.checked) : internal
  const disabled = () => options.disabled?.() === true

  function setChecked(next: boolean): void {
    if (disabled() || next === checked()) return
    if (!options.checked) internal.set(next)
    options.onChange?.(next)
  }

  return {
    checked,
    setChecked,
    toggle: () => setChecked(!checked()),
    getProps: (label) => ({
      role: "switch",
      accessibilityLabel: label,
      accessibilityState: { checked: checked(), disabled: disabled() },
      disabled: disabled(),
      onPress: () => setChecked(!checked()),
    }),
  }
}
