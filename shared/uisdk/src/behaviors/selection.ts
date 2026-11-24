// uisdk / behaviors / selection —— 对齐 UI SDK 的 `createSelection`。
//
// 只管「选了哪些」：单选 / 多选、Shift 连选（锚点到目标之间的可用项）、
// 禁用项跳过。产出的是元素属性（role / accessibilityState / onPress），
// 选中长什么样由组件自己的样式决定。

import { signal, type Signal } from "nsh"
import type { PrimitiveAttrs } from "../core"

export interface SelectionItem {
  id: string
  disabled?: boolean
}

export type SelectionMode = "single" | "multiple"

export interface SelectionChange {
  id: string
  selected: boolean
  shift: boolean
}

export interface CreateSelectionOptions {
  /** 当前可选项（每次渲染都可变：过滤后的列表）。 */
  items: () => SelectionItem[]
  /** 单选 / 多选；也可给访问器（同一张卡里不同题可能切换单选与多选）。 */
  mode?: SelectionMode | (() => SelectionMode)
  defaultSelected?: string[]
  onSelectionChange?: (selected: string[], change: SelectionChange) => void
}

export interface Selection {
  selected: Signal<string[]>
  anchor: Signal<string | null>
  isSelected(id: string): boolean
  /** 外部值同步：只写状态，不触发 `onSelectionChange`。 */
  setSelected(ids: string[]): void
  select(id: string, options?: { shift?: boolean; toggle?: boolean }): void
  clear(): void
  selectAll(): void
  getItemProps(id: string): PrimitiveAttrs
}

export function createSelection(options: CreateSelectionOptions): Selection {
  const modeOf = (): SelectionMode =>
    typeof options.mode === "function" ? options.mode() : options.mode ?? "single"
  const selected = signal<string[]>(filterEnabled(options.defaultSelected ?? []))
  const anchor = signal<string | null>(selected()[selected().length - 1] ?? null)

  function enabled(): SelectionItem[] {
    return options.items().filter((item) => !item.disabled)
  }

  function filterEnabled(ids: string[]): string[] {
    const allowed = new Set(enabled().map((item) => item.id))
    return Array.from(new Set(ids)).filter((id) => allowed.has(id))
  }

  function emit(ids: string[], change: SelectionChange): void {
    selected.set(ids)
    anchor.set(change.id)
    options.onSelectionChange?.(ids, change)
  }

  function select(id: string, selectOptions?: { shift?: boolean; toggle?: boolean }): void {
    const item = options.items().find((entry) => entry.id === id)
    if (!item || item.disabled) return
    const shift = !!selectOptions?.shift
    const current = selected()

    if (modeOf() === "single") {
      // 单选：再按一次当前项可取消（toggle 显式要求时）。
      if (selectOptions?.toggle && current.length === 1 && current[0] === id) {
        emit([], { id, selected: false, shift })
      } else {
        emit([id], { id, selected: true, shift })
      }
      return
    }

    if (shift && anchor() !== null) {
      const ids = enabled().map((entry) => entry.id)
      const from = ids.indexOf(anchor()!)
      const to = ids.indexOf(id)
      if (from >= 0 && to >= 0) {
        const range = from <= to ? ids.slice(from, to + 1) : ids.slice(to, from + 1)
        emit(Array.from(new Set([...current, ...range])), { id, selected: true, shift })
        return
      }
    }

    if (current.includes(id)) {
      emit(
        current.filter((entry) => entry !== id),
        { id, selected: false, shift },
      )
    } else {
      emit([...current, id], { id, selected: true, shift })
    }
  }

  return {
    selected,
    anchor,
    isSelected: (id) => selected().includes(id),
    setSelected: (ids) => {
      const next = filterEnabled(ids)
      selected.set(next)
      anchor.set(next[next.length - 1] ?? null)
    },
    select,
    clear: () => {
      if (selected().length === 0) return
      selected.set([])
      anchor.set(null)
      options.onSelectionChange?.([], { id: "", selected: false, shift: false })
    },
    selectAll: () => {
      if (modeOf() !== "multiple") return
      const ids = enabled().map((item) => item.id)
      selected.set(ids)
      options.onSelectionChange?.(ids, { id: ids[ids.length - 1] ?? "", selected: true, shift: false })
    },
    getItemProps: (id) => ({
      role: "option",
      accessibilityState: {
        selected: selected().includes(id),
        disabled: !!options.items().find((item) => item.id === id)?.disabled,
      },
      onPress: () => select(id),
    }),
  }
}
