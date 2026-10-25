// grab —— nsh 版 react-grab：鼠标悬停在 UI 元素上即高亮，⌘C 把
// 「组件名 + TSX 源文件:行号 + 组件栈」复制到剪贴板 / 打到终端，贴给编码 agent。
//
// 交互与 react-grab 一致（无模式、无点击、常驻）：
// - **悬停即高亮**：`GrabOverlay` 包住整棵 app 树，靠它根视图的
//   `onHoverMove`（HostProps，鼠标在其自身或任何子视图上移动时触发）拿到
//   页面坐标；命中的是覆盖触点、面积最小的注册矩形（最深的那层）。
// - **⌘C 直接复制**：不进任何「选取模式」；绑定用 keymap 的默认 `when`
//   ——文本输入框聚焦时**不**触发（复制是输入框自己的键），框外才是 grab。
// - 点击、滚动、悬停样式等一切交互照常（高亮层 `pointerEvents: "none"`，
//   hover 监听是被动事件，不吃任何手势）。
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
//   时重测。滚动不触发 onLayout，注册矩形会漂移——悬停期间由一个低频
//   重测循环自愈（见 `GrabOverlayDev` 的 interval），⌘C 复制的始终是
//   高亮所示的那个。
// - **「每个元素都能抓」做不到字面等价**：没有 Fiber，任意视图映射不回
//   TSX 组件；抓取集合 = 注册过 `grabbable` 的组件。消费方要把**全部**
//   有意义的块都包上（画廊见 `apps/components/src/grab.tsx` 与各组件文件）。
//
// **被包装的组件必须把 `ref` / `onLayout` 落到自己的根视图上**：nsh 不像
// React 那样自动转发（`<Box onLayout={…}>` 里 Box 不接就没人接）。组件库
// 里为此要把 `GrabProps` 穿透到根视图（类型见本文件的 `GrabProps`）。
//
// 用法：`<GrabOverlay>{app}</GrabOverlay>`——它必须**包住整棵树**（hover
// 监听靠「视图或其子视图」语义），不能当兄弟节点挂。模态（`Dialog`）是
// 独立的 surface，不在包裹树内，其内容抓不到。
//
// 剪贴板走 `nsh/clipboard`（需要能力门：nsh.json `"clipboard": true`
// **且**宿主 grant——`nsh run` 的开发宿主按 nsh.json 开箱即用；desktop
// 生产壳的 GRANTED 不含 clipboard，复制会静默失败。这正是能力门的本意：
// grab 是开发辅助，不进生产路径）。
//
// 本模块是**开发辅助**，不进任何业务界面；导出的只有 `grabbable` 与
// `GrabOverlay`。

import { View, Text, signal, cleanup, type JSX } from "nsh"
import { Clipboard } from "nsh/clipboard"
import { keymap } from "nsh/keymap"
import type { Bounds, YNode } from "nsh/types"

/**
 * 只在**开发 bundle** 里为真：`__nsh_hot` 全局由 nsh 的热更新系统在
 * dev bundle 场景装上（nsh-js `hot.rs`："development bundles only"），
 * 生产 bundle（`nsh build --release`）与随包内置的产物里不存在。
 * grab 的全部行为（hover、⌘C、注册表）都门在它上——生产环境直接不存在。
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

/** 最近一次悬停的页面坐标（NaN = 不在窗口内）。 */
let hoverX = NaN
let hoverY = NaN
/** 当前命中的元素（高亮框用；存 id，渲染时回查注册表）。 */
const hitId = signal<number | null>(null)
/** 复制结果的短提示。 */
const toast = signal("")
/** 注册矩形的重测计数：矩形数据不是信号，靠它触发高亮框重画。 */
const rectsVersion = signal(0)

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
 * 把组件变成「可抓」的：悬停它时高亮，⌘C 剪贴板里就是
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
 * 注册处直接把它写清楚。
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

/** 按最近一次悬停坐标重算命中（重测循环收尾时调用）。 */
function rehit() {
  if (Number.isNaN(hoverX)) return
  hitId.set(deepestAt(hoverX, hoverY))
}

/**
 * 包住整棵 app 树的抓取层：hover 高亮 + ⌘C 复制，常驻、被动、零拦截。
 * 生产 bundle 原样交回子树（nsh 无 Fragment，直接返回 children）。
 */
export function GrabOverlay(props: { children: JSX.Element }): JSX.Element {
  if (!isDevBundle) return props.children
  return <GrabOverlayDev>{props.children}</GrabOverlayDev>
}

function GrabOverlayDev(props: { children: JSX.Element }) {
  /** 覆盖层自己（绝对定位的那张）在页面坐标系里的原点：注册矩形是页面
   * 坐标，高亮框画在包裹视图里，差一个偏移。包裹视图铺满根部，正常就是
   * (0,0)，但按实测值算，别赌。 */
  let originX = 0
  let originY = 0

  // ⌘C 常驻绑定。keymap 默认 when：文本输入框聚焦时不触发（复制是输入
  // 框自己的键）——框内正常复制、框外抓取，和 react-grab 一样全局生效
  // 却不打扰编辑。绑定随组件卸载自动解除。
  keymap.bind("mod+c", () => {
    const id = hitId()
    const e = id === null ? null : entries.get(id)
    if (e) copy(e)
  })

  /** 全量重测（并行；引擎按轮合并解析），收尾按最近悬停坐标重算命中。 */
  const refresh = () => {
    const jobs: Promise<void>[] = []
    if (self) {
      jobs.push(
        self.measure().then((m) => {
          if (!m) return
          originX = m.pagePosition.x
          originY = m.pagePosition.y
        }),
      )
    }
    for (const e of entries.values()) {
      if (!e.node) continue
      jobs.push(
        e.node.measure().then((m) => {
          if (!m) return
          e.x = m.pagePosition.x
          e.y = m.pagePosition.y
          e.width = m.bounds.size.width
          e.height = m.bounds.size.height
        }),
      )
    }
    void Promise.all(jobs).then(() => {
      rectsVersion.update((v) => v + 1)
      rehit()
    })
  }

  // 悬停期间低频重测：滚动改页面位置但不触发 onLayout，注册矩形会漂移；
  // 这个循环让高亮与 ⌘C 在滚动/改窗后仍然指哪是哪。鼠标进窗开、出窗停
  // （空闲时不做任何量测）。
  let loop: ReturnType<typeof setInterval> | null = null
  const startLoop = () => {
    if (loop === null) loop = setInterval(refresh, 300)
  }
  const stopLoop = () => {
    if (loop !== null) {
      clearInterval(loop)
      loop = null
    }
  }
  cleanup(stopLoop)

  let self: YNode | null = null
  let captureRef: (node: YNode) => void = (node) => {
    self = node
    requestAnimationFrame(refresh)
  }

  // 命中项（读信号；rectsVersion 让重测后的矩形变化也能触发重画）。
  const hitEntry = () => {
    void rectsVersion()
    const id = hitId()
    return id === null ? null : (entries.get(id) ?? null)
  }

  return (
    <View
      style={{ flex: 1 }}
      ref={captureRef}
      onLayout={() => refresh()}
      onHoverMove={(e) => {
        hoverX = e.pagePosition.x
        hoverY = e.pagePosition.y
        hitId.set(deepestAt(hoverX, hoverY))
      }}
      onHoverIn={() => startLoop()}
      onHoverOut={() => {
        stopLoop()
        hoverX = NaN
        hoverY = NaN
        hitId.set(null)
      }}
    >
      {props.children}
      {/* 高亮层：穿透一切指针事件，只画不拦。 */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          zIndex: 9998,
        }}
      >
        <If when={!!hitEntry()}>
          <View
            style={{
              position: "absolute",
              left: hitEntry()!.x - originX,
              top: hitEntry()!.y - originY,
              width: hitEntry()!.width,
              height: hitEntry()!.height,
              borderWidth: 2,
              borderColor: "#3B82F6",
              backgroundColor: "rgba(59,130,246,0.12)",
              borderRadius: 4,
            }}
          />
          <Text
            style={{
              position: "absolute",
              left: hitEntry()!.x - originX,
              top: hitEntry()!.y - originY - 22,
              fontSize: 12,
              color: "#fff",
              backgroundColor: "#3B82F6",
              paddingHorizontal: 6,
              paddingVertical: 2,
              borderRadius: 4,
            }}
          >
            {hitEntry()!.name} · ⌘C 复制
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
    </View>
  )
}
