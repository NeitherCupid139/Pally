// message-parking.ts —— 非活跃助理的会话裁剪。
//
// 切走的助理只在内存里留最近 `PARKED_KEEP` 条摘要（否则多助理切换后
// 每次都把全部历史留在 QuickJS 堆里）；离开时把最近 `PARKED_RESTORE`
// 条暂存进进程内 Map，回来时贴回去。正文真源仍是 CLI 的 chat feed，
// 这里的裁剪只影响首屏恢复速度，不落盘、不改内容。

import type { Signal } from "nsgo"
import type { Bot, Message } from "./data"

/** 切走的助理保留的消息条数（摘要级）。 */
export const PARKED_KEEP = 20
/** 离开时暂存的消息条数（回来时贴回）。 */
export const PARKED_RESTORE = 100

/**
 * 接管「切走即裁剪、回来即贴回」。在组件渲染期调用一次即可
 * （内部注册 effect，依赖当前活跃助理 id）。
 */
export function createMessageParking(bots: Signal<Bot[]>, activeId: Signal<string>): void {
  const parked = new Map<string, Message[]>()
  let lastActiveId = ""
  // effect 依赖 activeId；bots 只在切换时读一次并写回。
  const current = () => activeId() || bots()[0]?.id || ""
  let previous = current()
  if (!previous) return
  const sync = () => {
    const id = current()
    if (id === lastActiveId) return
    const leaving = lastActiveId
    lastActiveId = id
    if (leaving) {
      const prev = bots().find((b) => b.id === leaving)
      if (prev) parked.set(leaving, prev.messages.slice(-PARKED_RESTORE))
      bots.update((list) =>
        list.map((b) => (b.id === leaving ? { ...b, messages: b.messages.slice(-PARKED_KEEP) } : b)),
      )
    }
    if (id) {
      const restored = parked.get(id)
      if (restored) {
        parked.delete(id)
        bots.update((list) =>
          list.map((b) => (b.id === id ? { ...b, messages: restored } : b)),
        )
      }
    }
    previous = id
  }
  sync()
}
