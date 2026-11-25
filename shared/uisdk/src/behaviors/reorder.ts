// uisdk / behaviors / reorder —— 对齐 UI SDK 的 `createReorder`。
//
// 排序状态归本行为：拖拽会话（begin / drop / cancel）与键盘移动
// （Alt + 方向键）都收敛成一次 `onReorder(next, move)`，调用方只负责持久化
// 与视觉上的拖动反馈。

import { effect, signal, type Signal } from "nsh"
import type { PrimitiveAttrs } from "../core"

export interface ReorderMove {
  id: string
  from: number
  to: number
}

export interface CreateReorderOptions {
  items: () => string[]
  orientation?: "vertical" | "horizontal"
  disabled?: () => boolean
  onReorder: (next: string[], move: ReorderMove) => void
}

export interface Reorder {
  order: Signal<string[]>
  draggingId: Signal<string | null>
  begin(id: string): void
  /** 松手：落到目标下标（缺省回到按下时的位置）。 */
  drop(index?: number): boolean
  cancel(): void
  moveBy(id: string, delta: number): boolean
  /** Alt + 方向键移动一项；返回是否已消费。 */
  handleKey(id: string, key: string, modifiers?: { alt?: boolean; shift?: boolean }): boolean
  getItemProps(id: string): PrimitiveAttrs
}

export function createReorder(options: CreateReorderOptions): Reorder {
  const order = signal<string[]>([...options.items()])
  const draggingId = signal<string | null>(null)
  let dragOrigin = -1

  const disabled = () => options.disabled?.() === true

  // 外部列表变化时跟随（拖动中不打断本地顺序）。只认外部值真正变化的那次，
  // 否则拖拽落位后 draggingId 归零也会触发本 effect、把顺序重置回去。
  let lastExternal = JSON.stringify(options.items())
  effect(() => {
    const ids = options.items()
    const key = JSON.stringify(ids)
    if (key === lastExternal) return
    lastExternal = key
    if (draggingId() === null) order.set([...ids])
  })

  function commit(from: number, to: number): boolean {
    const ids = [...order()]
    if (from < 0 || from >= ids.length) return false
    const target = Math.max(0, Math.min(ids.length - 1, to))
    if (target === from) return false
    const id = ids[from]!
    ids.splice(from, 1)
    ids.splice(target, 0, id)
    order.set(ids)
    options.onReorder([...ids], { id, from, to: target })
    return true
  }

  function moveBy(id: string, delta: number): boolean {
    if (disabled() || delta === 0) return false
    const from = order().indexOf(id)
    if (from < 0) return false
    return commit(from, from + delta)
  }

  return {
    order,
    draggingId,
    begin: (id) => {
      if (disabled()) return
      const index = order().indexOf(id)
      if (index < 0) return
      dragOrigin = index
      draggingId.set(id)
    },
    drop: (index) => {
      const id = draggingId()
      if (id === null) return false
      const from = order().indexOf(id)
      draggingId.set(null)
      if (from < 0) return false
      return commit(from, index ?? dragOrigin)
    },
    cancel: () => {
      draggingId.set(null)
      order.set([...options.items()])
    },
    moveBy,
    handleKey: (id, key, modifiers) => {
      if (!modifiers?.alt || disabled()) return false
      const horizontal = options.orientation === "horizontal"
      if (key === "ArrowDown" || key === "Down") return !horizontal && moveBy(id, 1)
      if (key === "ArrowUp" || key === "Up") return !horizontal && moveBy(id, -1)
      if (key === "ArrowRight" || key === "Right") return horizontal && moveBy(id, 1)
      if (key === "ArrowLeft" || key === "Left") return horizontal && moveBy(id, -1)
      return false
    },
    getItemProps: (id) => ({
      role: "option",
      accessibilityState: { selected: draggingId() === id },
      onPress: () => {
        if (draggingId() === id) draggingId.set(null)
        else draggingId.set(id)
      },
    }),
  }
}
