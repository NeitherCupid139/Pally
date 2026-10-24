// grab —— nsh 版 react-grab：在跑起来的 app 里选中 UI 元素，把
// 「组件名 + TSX 源文件:行号 + 组件栈」复制到剪贴板 / 打到终端，贴给编码 agent。
//
// 这个模块是 `shared/ui` 与 `apps/uikit` 共用的实现（两份 app 各自挂一次
// `<GrabOverlay />`，各自 import 一次 `grabbable`）。
//
// 与 react-grab 的机制差异（没有 DOM 和 React Fiber 可查）：
// - **源码定位**不用 Fiber：`grabbable(name)` 包装组件在**模块初始化时**
//   抓 `new Error().stack`——包装器定义处的栈帧就是定义它的 TSX 文件的
//   `bundle.js:L:C`。dev 构建带 sourcemap 时，引擎的符号化器
//   （nsh-engine `symbolicate.rs`，对未捕获异常/console.error 生效的
//   同一条链路）在错误通路上把它重写回 `源文件.tsx:L:C`；grab 工具在
//   JS 侧拿到的就是 bundle 帧，展示什么抓什么，不做二次映射。
// - **元素命中**不用 elementFromPoint：每个 `grabbable` 实例挂载后用
//   ref 的 `measure()` 把自己的**页面矩形**注册进坐标表（onLayout 只有
//   相对父的坐标，页面级命中必须 measure）；布局变化（onLayout 回调）
//   时重测。命中 = 覆盖触点的矩形里**面积最小**的那个（最深）。
// - **选择**：⌘G 开关设计模式 → 全屏透明层用 `onTouchStartCapture` 收
//   触点（capture 阶段在业务 handler 之前，`stopPropagation` 掉业务
//   不执行）→ 高亮命中框 → ⌘C 复制、Escape 退出。
//
// **被包装的组件必须把 `ref` / `onLayout` 落到自己的根视图上**：nsh 不像
// React 那样自动转发（`<Box onLayout={…}>` 里 Box 不接就没人接）。组件库
// 里为此加了一组 `GrabProps` 穿透（`apps/uikit/src/components/grabprops.ts`）。
//
// 剪贴板走 `nsh/clipboard`（需要能力门：nsh.json `"clipboard": true`
// **且**宿主 grant——`nsh run` 的开发宿主按 nsh.json 开箱即用；desktop
// 生产壳的 GRANTED 不含 clipboard，复制会静默失败并提示。这正是能力
// 门的本意：grab 是开发辅助，不进生产路径）。
//
// 本模块是**开发辅助**，不进任何业务界面；导出的只有 `grabbable` 与
// `GrabOverlay`（挂一次在根部）。

import { View, Text, signal, effect, cleanup, type JSX } from "nsh"
import { Clipboard } from "nsh/clipboard"
import { keymap } from "nsh/keymap"
import type { Bounds, YNode } from "nsh/types"

/**
 * 只在**开发 bundle** 里为真：`__nsh_hot` 全局由 nsh 的热更新系统在
 * dev bundle 场景装上（nsh-js `hot.rs`："development bundles only"），
 * 生产 bundle（`nsh build --release`）与随包内置的产物里不存在。
 * grab 的全部行为（⌘G、覆盖层、注册表）都门在它上——生产环境直接不显示。
 */
const isDevBundle =
  typeof (globalThis as Record<string, unknown>).__nsh_hot !== "undefined"

/** 被 `grabbable` 包装的组件要穿透的两个 prop（落到自己的根视图上）。 */
export type GrabProps = {
  ref?: YNode | ((node: YNode) => void)
  onLayout?: (bounds: Bounds) => void
}

/** 一个可抓元素的注册信息。 */
interface GrabEntry {
  /** 组件名（grabbable 的参数）。 */
  name: string
  /** 定义处源码位置（模块初始化时从 Error.stack 抓）。 */
  at: string
  /** 注册时给的“组件定义在哪个源文件”（可选，拷贝出去的信息更直接）。 */
  defineIn: string | null
  /** 页面矩形（measure 刷新；onLayout 触发重测）。 */
  x: number
  y: number
  width: number
  height: number
  /** 该实例的 ref：measure 用。 */
  node: YNode | null
}

/** 注册表：元素 id → 信息。 */
const entries = new Map<number, GrabEntry>()
let nextId = 1

/** 设计模式开关。 */
export const grabActive = signal(false)
/** 当前命中的元素（高亮框用；存 id，渲染时回查注册表）。 */
const hitId = signal<number | null>(null)
/** 复制结果的短提示。 */
const toast = signal("")

/** 从 Error.stack 抓调用点（`文件:行:列`，第一个用户帧）。 */
function grabberLocation(): string {
  const stack = String(new Error().stack ?? "")
  for (const line of stack.split("\n")) {
    const m = line.match(/([^\s()]+):(\d+):(\d+)/)
    // 跳过引擎内部帧；grabbable 的**调用方**在用户模块里。
    if (m && !/node_modules|nsh:/.test(m[1])) return `${m[1]}:${m[2]}:${m[3]}`
  }
  return "(未知位置)"
}

/** 量测并刷新一个注册项的页面矩形。 */
function remeasure(entry: GrabEntry) {
  if (!entry.node) return
  void entry.node.measure().then((m) => {
    if (!m) return
    entry.x = m.pagePosition.x
    entry.y = m.pagePosition.y
    entry.width = m.bounds.size.width
    entry.height = m.bounds.size.height
  })
}

/**
 * 把组件变成「可抓」的：设计模式（⌘G）下点击它，剪贴板里就是
 * 「组件名 + 定义处 + 组件栈」。
 *
 * 用法（替代直接渲染）：
 * ```tsx
 * const GrabbableCard = grabbable("Card", Card)
 * … <GrabbableCard …props />  // props 原样透传
 * ```
 * 包装层只叠加 `ref` / `onLayout`（定位），不改变布局与样式；目标组件
 * 自己的 onLayout/ref prop 会被 grab 接管（抓取元素上不再另接）。
 *
 * `defineIn`：可选的“这个组件定义在哪个源文件”。自动抓的栈帧在未符号化
 * 时是 `bundle.js:L:C`（只有 nsh 的错误通路会重写成源文件），所以这里允许
 * 注册处（如 `apps/uikit/src/grabkit.tsx`）直接把它写清楚。
 */
export function grabbable<P extends object>(
  name: string,
  Component: (props: P & GrabProps) => JSX.Element,
  defineIn?: string,
): (props: P) => JSX.Element {
  // 生产 bundle：原样返回组件本身——不注册、不量测、零包装开销。
  if (!isDevBundle) return Component
  const at = grabberLocation()
  const Wrapped = (props: P) => {
    const id = nextId++
    // 组件体只跑一次（Solid 式）：id/at/name 是常量；矩形走 ref+measure。
    const entry: GrabEntry = {
      name,
      at,
      defineIn: defineIn ?? null,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      node: null,
    }
    entries.set(id, entry)
    cleanup(() => entries.delete(id))
    // nsh 的 JSX 编译器把 `ref={v}` 统一成函数形态并对非函数值生成赋值
    // 分支；const 函数名会撞它的重赋值检查，所以经一个 let 中转。
    let captureRef: (node: YNode) => void = (node) => {
      entry.node = node
      // 挂载后量一次（ref 到达时布局未必完成，下一帧量）。
      requestAnimationFrame(() => remeasure(entry))
    }
    const onLayout = (_bounds: Bounds) => remeasure(entry)
    return <Component {...props} ref={captureRef} onLayout={onLayout} />
  }
  return Wrapped
}

/** 覆盖触点的注册项里面积最小的（最深的那层）。 */
function deepestAt(pageX: number, pageY: number): number | null {
  let best: number | null = null
  let bestArea = Infinity
  for (const [id, e] of entries) {
    if (e.width <= 0 || pageX < e.x || pageX >= e.x + e.width) continue
    if (pageY < e.y || pageY >= e.y + e.height) continue
    const area = e.width * e.height
    if (area < bestArea) {
      best = id
      bestArea = area
    }
  }
  return best
}

/** 组件栈：注册表里矩形包含命中项的祖先链（nsh 无树查询，按包含近似）。 */
function stackOf(entry: GrabEntry): string {
  return [...entries.values()]
    .filter(
      (e) =>
        e !== entry &&
        e.width > 0 &&
        e.x <= entry.x &&
        e.y <= entry.y &&
        e.x + e.width >= entry.x + entry.width &&
        e.y + e.height >= entry.y + entry.height,
    )
    .sort((a, b) => a.width * a.height - b.width * b.height)
    .map((e) => `  in ${e.name} (at ${e.at})`)
    .join("\n")
}

function describe(entry: GrabEntry): string {
  const where = entry.defineIn
    ? `${entry.defineIn}（自动栈帧 ${entry.at}）`
    : entry.at
  return `<${entry.name}>\n  at ${where}\n${stackOf(entry)}`
}

/** 终端里那一行（dev 宿主把 app 的 console 打回终端：web 端由 dev 页的
 *  websocket 送回，原生宿主直接是 stdout）。 */
function logLine(prefix: string, entry: GrabEntry) {
  console.log(`[grab] ${prefix} <${entry.name}> ${entry.defineIn ?? entry.at}`)
}

function copy(entry: GrabEntry) {
  const text = describe(entry)
  // 0.2.0 起剪贴板写入是异步的；没有 grant 的宿主（生产壳）会拒绝，
  // 抓取本身是开发辅助，静默即可（见 README「开发辅助」一节）。
  void Clipboard.writeText(text).catch(() => {})
  toast.set(`已复制 ${entry.name} → ${entry.at}`)
  logLine("copied", entry)
  setTimeout(() => toast.set(""), 2000)
}

/** 挂在根部的抓取层：⌘G 开关、全屏拦截、高亮与提示。生产 bundle 渲 null。 */
export function GrabOverlay() {
  // 开发判据的 If 要在组件体里读：`<If when>` 在挂载时求值一次，之后
  // isDevBundle 恒定，生产里整个 overlay 与快捷键都不出现。
  return (
    <If when={isDevBundle}>
      <GrabOverlayDev />
    </If>
  )
}

function GrabOverlayDev() {
  keymap.bind("mod+g", () => {
    grabActive.update((v) => !v)
    if (!grabActive()) hitId.set(null)
  })
  // 设计模式期间才绑 ⌘C / Escape；组件卸载时 keymap 随组件解除。
  effect(() => {
    if (!grabActive()) return
    const unbind = keymap.bind(
      "mod+c",
      () => {
        const id = hitId()
        const e = id === null ? null : entries.get(id)
        if (e) copy(e)
      },
      { when: "always" },
    )
    cleanup(unbind)
  })
  effect(() => {
    if (!grabActive()) return
    const unbind = keymap.bind("escape", () => {
      grabActive.set(false)
      hitId.set(null)
    })
    cleanup(unbind)
  })

  // 命中框的位置从注册表读（Signal 触发的重渲染发生在 measure 之后）。
  const hitEntry = () => {
    const id = hitId()
    return id === null ? null : (entries.get(id) ?? null)
  }

  return (
    <If when={grabActive()}>
      <View
        // 全屏拦截层：capture 收触点、吞掉业务事件；点谁选中谁。
        onTouchStartCapture={(e) => {
          const t = e.changedTouches[0] ?? e
          const id = deepestAt(t.pageX, t.pageY)
          hitId.set(id)
          // 打一行到终端：编码 agent 不用剪贴板也能看到选中了什么。
          const entry = id === null ? null : entries.get(id)
          if (entry) logLine("picked", entry)
          else console.log("[grab] picked （这里没有可抓的组件）")
          e.stopPropagation()
        }}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          zIndex: 9998,
          backgroundColor: "rgba(80,140,255,0.08)",
        }}
      >
        <If when={!!hitEntry()}>
          <View
            style={{
              position: "absolute",
              left: hitEntry()!.x,
              top: hitEntry()!.y,
              width: hitEntry()!.width,
              height: hitEntry()!.height,
              borderWidth: 2,
              borderColor: "#3B82F6",
              backgroundColor: "rgba(59,130,246,0.12)",
            }}
          />
          <Text
            style={{
              position: "absolute",
              left: hitEntry()!.x,
              top: Math.max(0, hitEntry()!.y - 22),
              fontSize: 12,
              color: "#fff",
              backgroundColor: "#3B82F6",
              paddingHorizontal: 6,
              paddingVertical: 2,
            }}
          >
            {hitEntry()!.name} · ⌘C 复制 · Esc 退出
          </Text>
        </If>
        <If when={!!toast()}>
          <Text
            style={{
              position: "absolute",
              left: 16,
              bottom: 24,
              fontSize: 13,
              color: "#fff",
              backgroundColor: "rgba(20,20,20,0.85)",
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 8,
            }}
          >
            {toast()}
          </Text>
        </If>
      </View>
    </If>
  )
}
