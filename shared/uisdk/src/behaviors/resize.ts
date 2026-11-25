// uisdk / behaviors / resize —— 对齐 UI SDK 的 `createResize`。
//
// 一个可拖的值（面板宽度、滑块、刻度）：拖拽会话里给「开始值 + 增量」，
// 内部负责夹到区间；方向键 / PageUp / Home / End 也能改。提交时才回调
// `onChange`（拖动中逐帧回调会把长列表整列重排）。

import { effect, signal, type Signal } from "nsh"

export interface CreateResizeOptions {
  value: () => number
  min?: number
  /** 上限；窗口尺寸变化时给访问器，每次夹取重新求值。 */
  max?: number | (() => number)
  step?: number
  onChange?: (value: number) => void
}

export interface Resize {
  value: Signal<number>
  dragging: Signal<boolean>
  begin(): void
  drag(delta: number): void
  commit(): void
  cancel(): void
  stepBy(direction: -1 | 1, big?: boolean): void
  handleKey(key: string): boolean
}

export function createResize(options: CreateResizeOptions): Resize {
  const min = options.min ?? 0
  const maxOf = () =>
    typeof options.max === "function" ? options.max() : (options.max ?? Number.POSITIVE_INFINITY)
  const step = options.step ?? 1
  const clamp = (value: number) => Math.min(maxOf(), Math.max(min, value))

  const value = signal(clamp(options.value()))
  const dragging = signal(false)
  let startValue = value()

  // 外部值变化时跟随（拖动中不被覆盖）。只认外部值真正变化的那次，
  // 否则 commit 把 dragging 归零也会触发本 effect、把刚提交的值打回去。
  let lastExternal = clamp(options.value())
  effect(() => {
    const next = clamp(options.value())
    if (next === lastExternal) return
    lastExternal = next
    if (!dragging()) value.set(next)
  })

  function apply(next: number): void {
    value.set(clamp(next))
  }

  function stepBy(direction: -1 | 1, big = false): void {
    apply(value() + direction * step * (big ? 10 : 1))
    options.onChange?.(value())
  }

  return {
    value,
    dragging,
    begin: () => {
      startValue = value()
      dragging.set(true)
    },
    drag: (delta) => {
      if (!dragging()) return
      apply(startValue + delta)
    },
    commit: () => {
      if (!dragging()) return
      dragging.set(false)
      options.onChange?.(value())
    },
    cancel: () => {
      dragging.set(false)
      value.set(startValue)
    },
    stepBy,
    handleKey: (key) => {
      if (key === "ArrowRight" || key === "ArrowDown") {
        stepBy(1)
        return true
      }
      if (key === "ArrowLeft" || key === "ArrowUp") {
        stepBy(-1)
        return true
      }
      if (key === "PageDown") {
        stepBy(1, true)
        return true
      }
      if (key === "PageUp") {
        stepBy(-1, true)
        return true
      }
      if (key === "Home") {
        apply(min)
        options.onChange?.(value())
        return true
      }
      if (key === "End") {
        apply(maxOf())
        options.onChange?.(value())
        return true
      }
      return false
    },
  }
}
