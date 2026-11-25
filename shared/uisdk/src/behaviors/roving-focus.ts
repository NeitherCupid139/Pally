// uisdk / behaviors / roving-focus —— 对齐 UI SDK 的 `createRovingFocus`。
//
// 一组条目共享一个 Tab 停点：方向键在可用项之间移动，Home / End 到两端，
// 禁用项跳过。它只说「当前活跃的是哪一项」，不负责滚动或聚焦 API ——
// NSH 的滚动与原生聚焦由组件按自己的节点处理。

import { computed, signal, type Accessor, type Signal } from "nsh"
import type { PrimitiveAttrs } from "../core"

export interface RovingItem {
  id: string
  disabled?: boolean
}

export interface CreateRovingFocusOptions {
  items: () => RovingItem[]
  orientation?: "vertical" | "horizontal" | "both"
  loop?: boolean
  defaultActiveId?: string
  onActiveChange?: (id: string | null) => void
}

export interface RovingFocus {
  activeId: Signal<string | null>
  activeIndex: Accessor<number>
  active(): RovingItem | null
  setActive(id: string | null): void
  move(delta: number): void
  first(): void
  last(): void
  /** 处理一个方向键 / Home / End；返回是否已消费。 */
  handleKey(key: string, modifiers?: { shift?: boolean; alt?: boolean }): boolean
  getItemProps(id: string): PrimitiveAttrs
}

const NEXT_KEYS = new Set(["ArrowDown", "Down"])
const PREV_KEYS = new Set(["ArrowUp", "Up"])
const NEXT_H_KEYS = new Set(["ArrowRight", "Right"])
const PREV_H_KEYS = new Set(["ArrowLeft", "Left"])

export function createRovingFocus(options: CreateRovingFocusOptions): RovingFocus {
  const orientation = options.orientation ?? "vertical"
  const loop = options.loop ?? true
  const vertical = orientation !== "horizontal"
  const horizontal = orientation !== "vertical"
  const activeId = signal<string | null>(options.defaultActiveId ?? null)
  const activeIndex = computed(() =>
    options.items().findIndex((item) => item.id === activeId()),
  )

  function enabledIndexes(): number[] {
    const out: number[] = []
    options.items().forEach((item, index) => {
      if (!item.disabled) out.push(index)
    })
    return out
  }

  function setActive(id: string | null): void {
    if (id !== null) {
      const item = options.items().find((entry) => entry.id === id)
      if (!item || item.disabled) return
    }
    if (id === activeId()) return
    activeId.set(id)
    options.onActiveChange?.(id)
  }

  function move(delta: number): void {
    if (delta === 0) return
    const enabled = enabledIndexes()
    if (enabled.length === 0) return
    const position = enabled.indexOf(activeIndex())
    let next: number
    if (position < 0) {
      next = delta > 0 ? 0 : enabled.length - 1
    } else if (loop) {
      next = ((position + delta) % enabled.length + enabled.length) % enabled.length
    } else {
      next = Math.max(0, Math.min(enabled.length - 1, position + delta))
    }
    const target = options.items()[enabled[next]!]
    if (target) setActive(target.id)
  }

  function first(): void {
    const items = options.items()
    const next = enabledIndexes()[0]
    if (next !== undefined && items[next]) setActive(items[next]!.id)
  }

  function last(): void {
    const items = options.items()
    const enabled = enabledIndexes()
    const next = enabled[enabled.length - 1]
    if (next !== undefined && items[next]) setActive(items[next]!.id)
  }

  function handleKey(key: string, modifiers?: { shift?: boolean; alt?: boolean }): boolean {
    if (key === "Home") {
      first()
      return true
    }
    if (key === "End") {
      last()
      return true
    }
    if (vertical && NEXT_KEYS.has(key)) {
      move(1)
      return true
    }
    if (vertical && PREV_KEYS.has(key)) {
      move(-1)
      return true
    }
    if (horizontal && NEXT_H_KEYS.has(key)) {
      move(modifiers?.shift ? 5 : 1)
      return true
    }
    if (horizontal && PREV_H_KEYS.has(key)) {
      move(modifiers?.shift ? -5 : -1)
      return true
    }
    if (key === "PageDown") {
      move(5)
      return true
    }
    if (key === "PageUp") {
      move(-5)
      return true
    }
    return false
  }

  return {
    activeId,
    activeIndex,
    active: () => {
      const index = activeIndex()
      return index >= 0 ? (options.items()[index] ?? null) : null
    },
    setActive,
    move,
    first,
    last,
    handleKey,
    getItemProps: (id) => ({
      role: "option",
      focusable: activeId() === id,
      accessibilityState: { selected: activeId() === id },
      onPress: () => setActive(id),
    }),
  }
}
