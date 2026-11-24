// uisdk / core —— UI SDK（ui-sdk.dev）的 NSH 骨架。
//
// 原库把界面拆成「行为」：状态、改状态的动作、若干插槽（slot）；组件库只是
// 行为的组合，样式由使用者写。NSH 是 Solid 式响应式（signal + 挂载只跑一次），
// 所以这里的分工是：
//   - `createStore`：状态 + 订阅（对齐 @ui-sdk/core 的 store.get / set / subscribe）；
//   - `definePrimitive`：把一个组件的行为收成 `state` / `api` / `slots` 三件，
//     `slots` 返回**元素属性**（role / accessibilityState / onPress / onKeyDown），
//     绝不返回视觉样式 —— 样式仍由调用方的组件原样提供。
//
// 组件在 JSX 里调用 `slots.item()` 取属性；调用发生在渲染表达式里，读到的
// signal 会被 NSH 的响应式跟踪，状态一变就重算这一处。

import { computed, signal, type Accessor } from "nsh"

/** NSH 元素可收的无障碍 / 交互属性（行为层只产出这一组）。 */
export interface PrimitiveAttrs {
  role?: "button" | "option" | "dialog" | "listbox" | "menuitem" | "tab" | "switch" | "slider"
  accessibilityLabel?: string
  accessibilityState?: {
    selected?: boolean
    checked?: boolean | "mixed"
    expanded?: boolean
    pressed?: boolean
    disabled?: boolean
    busy?: boolean
  }
  focusable?: boolean
  disabled?: boolean
  onPress?: () => void
  onKeyDown?: (event: { key: string }) => void
}

/** 状态容器：对齐 UI SDK 的 `store`（get / set / subscribe）。 */
export interface Store<T> {
  get(): T
  set(next: T | ((prev: T) => T)): void
  subscribe(listener: (value: T) => void): () => void
}

export function createStore<T>(initial: T): Store<T> {
  const value = signal(initial)
  const listeners = new Set<(value: T) => void>()
  const write = (next: T | ((prev: T) => T)) => {
    const resolved = typeof next === "function" ? (next as (prev: T) => T)(value()) : next
    if (resolved === value()) return
    value.set(resolved)
    for (const listener of Array.from(listeners)) listener(resolved)
  }
  return {
    get: () => value(),
    set: write,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/** primitive 里 `api` 拿到的上下文：读状态、整写、局部写。 */
export interface PrimitiveContext<STATE> {
  store: Store<STATE>
  get(): STATE
  set(next: STATE | ((prev: STATE) => STATE)): void
  patch(next: Partial<STATE>): void
}

/** 一个插槽的配置：属性由状态派生，按压 / 按键交给 `api`。 */
export interface SlotConfig<STATE, API> {
  attrs?: (state: STATE) => PrimitiveAttrs
  press?: (context: { state: STATE; api: API }) => void
  keyDown?: (context: { state: STATE; api: API }, key: string) => void
}

/** `slots` 收到的工厂：给它一份配置，得到一个渲染期调用的属性访问器。 */
export type SlotFactory<STATE, API> = (
  config: SlotConfig<STATE, API>,
) => () => PrimitiveAttrs

/**
 * 定义一个 primitive（对齐 @ui-sdk/core 的 `definePrimitive`）。
 *
 * ```ts
 * const muteButton = definePrimitive({
 *   name: "mute-button",
 *   state: () => ({ muted: false }),
 *   api: (ctx) => ({ toggle: () => ctx.patch({ muted: !ctx.get().muted }) }),
 *   slots: (slot) => ({
 *     root: slot({
 *       attrs: (state) => ({
 *         role: "button",
 *         accessibilityState: { pressed: state.muted },
 *       }),
 *       press: ({ api }) => api.toggle(),
 *     }),
 *   }),
 * })
 * ```
 */
export function definePrimitive<
  OPTIONS,
  STATE,
  API,
  SLOTS extends Record<string, () => PrimitiveAttrs>,
>(config: {
  name: string
  options?: OPTIONS
  state: (options: OPTIONS) => STATE
  api: (context: PrimitiveContext<STATE>) => API
  slots?: (slot: SlotFactory<STATE, API>) => SLOTS
}): (options?: OPTIONS) => {
  name: string
  state: Accessor<STATE>
  store: Store<STATE>
  api: API
  slots: SLOTS
} {
  return (options?: OPTIONS) => {
    const store = createStore(config.state(options as OPTIONS))
    const context: PrimitiveContext<STATE> = {
      store,
      get: () => store.get(),
      set: (next) => store.set(next),
      patch: (next) => store.set((prev) => ({ ...prev, ...next })),
    }
    const api = config.api(context)
    const slot: SlotFactory<STATE, API> = (slotConfig) => () => {
      const state = context.get()
      return {
        ...(slotConfig.attrs?.(state) ?? {}),
        ...(slotConfig.press
          ? { onPress: () => slotConfig.press?.({ state: context.get(), api }) }
          : {}),
        ...(slotConfig.keyDown
          ? {
              onKeyDown: (event: { key: string }) =>
                slotConfig.keyDown?.({ state: context.get(), api }, event.key),
            }
          : {}),
      }
    }
    return {
      name: config.name,
      state: computed(() => context.get()),
      store,
      api,
      slots: config.slots?.(slot) ?? ({} as SLOTS),
    }
  }
}
