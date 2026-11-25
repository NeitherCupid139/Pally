// uisdk / behaviors / typeahead —— 对齐 UI SDK 的 `createTypeahead`。
//
// 连续输入的可打印字符拼成查询串，在条目文案里做大小写不敏感的**前缀**匹配；
// 超过 `timeoutMs` 没按键就从头开始。命中结果通过 `onMatch` 交给调用方
// （通常接到 roving focus / selection 上）。

import { signal, type Signal } from "nsh"

export interface TypeaheadItem {
  id: string
  disabled?: boolean
}

export interface CreateTypeaheadOptions {
  items: () => TypeaheadItem[]
  getLabel: (item: TypeaheadItem) => string | undefined
  onMatch: (id: string) => void
  timeoutMs?: number
  /** 匹配比较前的归一化（缺省：trim + 小写）。 */
  normalize?: (text: string) => string
}

export interface Typeahead {
  buffer: Signal<string>
  /** 收一个字符；命中返回条目 id，否则返回 null。 */
  type(text: string, now?: number): string | null
  reset(): void
}

export function createTypeahead(options: CreateTypeaheadOptions): Typeahead {
  const timeoutMs = options.timeoutMs ?? 500
  const normalize = options.normalize ?? ((text: string) => text.trim().toLowerCase())
  const buffer = signal("")
  let lastAt = 0

  function reset(): void {
    buffer.set("")
    lastAt = 0
  }

  function type(text: string, now = Date.now()): string | null {
    // 只收单字符的可打印键（方向键、回车等交给别的行为）。
    if (Array.from(text).length !== 1) return null
    if (now - lastAt > timeoutMs) buffer.set("")
    lastAt = now

    const query = normalize(`${buffer()}${text}`)
    if (query === "") {
      buffer.set("")
      return null
    }
    const items = options.items().filter((item) => !item.disabled)
    const match = items.find((item) => normalize(options.getLabel(item) ?? "").startsWith(query))
    if (match) {
      buffer.set(query)
      options.onMatch(match.id)
      return match.id
    }
    // 前缀没有命中：只保留最后这个字符再试一次（"xy" 没有 → 从 "y" 起）。
    const last = normalize(text)
    const retry = items.find((item) =>
      normalize(options.getLabel(item) ?? "").startsWith(last),
    )
    buffer.set(last)
    if (retry) {
      options.onMatch(retry.id)
      return retry.id
    }
    return null
  }

  return { buffer, type, reset }
}
