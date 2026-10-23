// dialui.tsx —— 原生弹窗窗口的宿主桥（P0.15）。
//
// 弹窗窗口是平台 NSWindow + 独立的 nsh 引擎（见 apps/desktop/src/dialogs.rs）：
// 内容来自 Dialogs.tsx，跑在 dialog 窗自己的 AppView 里。与主窗是**两个
// 引擎实例**，TSX 侧没有共享内存——bot / 偏好 / 连接的真源在主窗模块的
// signal 里。本桥是 dialog 窗模块与宿主之间唯一的通道：
//
//   宿主 → dialog 模块：`emit("state", JSON 字符串)`（打开时与每次主窗
//     数据变化后推送的状态快照：prefs / connections / bots）。
//   dialog 模块 → 宿主：`command("apply", {patch})` / `command("close")`。
//
// 宿主只当信使：`apply` 原样转给主窗模块的 `PallyDialogHost` 组件，由主窗
// 模块决定怎么合并进它的 signal——**dialog 窗模块与宿主都不做业务判定**
// （ARCHITECTURE §2）。主窗未连宿主时命令是 no-op，沙箱里安全空转。

import { signal } from "nsh"
import { nativeComponent } from "nsh/native"
import type { Bot, Prefs, AppId } from "./data"
import { DEFAULT_PREFS, INITIAL_CONNECTIONS } from "./data"

/** dialog 窗收到的状态快照：主窗模块数据的原样镜像。 */
export interface DialogState {
  prefs: Prefs
  connections: Record<AppId, boolean>
  bots: Bot[]
}

/** 宿主推送的最新状态；打开窗口时宿主先推一次，之后主窗变了就推。 */
export const dialogState = signal<DialogState>({
  prefs: DEFAULT_PREFS,
  connections: INITIAL_CONNECTIONS,
  bots: [],
})

const PallyDialog = nativeComponent<
  object,
  { state: string }
>("PallyDialog", {
  props: [],
  events: ["state"],
})

type DialogRef = { command?: (name: string, args?: unknown) => void }
let ref: DialogRef | null = null

/** dialog 窗模块的根（每个 Dialogs*.tsx 入口各挂一个）。 */
export function DialogBridgeView() {
  return PallyDialog({
    ref: (node: DialogRef) => {
      ref = node
    },
    onState: (data: string) => {
      try {
        const s = JSON.parse(data) as DialogState
        dialogState.set({
          prefs: s.prefs ?? DEFAULT_PREFS,
          connections: s.connections ?? INITIAL_CONNECTIONS,
          bots: s.bots ?? [],
        })
      } catch {
        /* 坏帧丢弃 */
      }
    },
    style: { position: "absolute", width: 0, height: 0, opacity: 0 },
  })
}

/**
 * 回写一条状态补丁给主窗（宿主原样转发，主窗模块决定合并方式）。
 * `patch` 的形状由使用方约定：`{ prefs }` / `{ connections }` /
 * `{ bot }`（新建 bot 的完整草稿）三者之一。
 */
export function applyState(patch: Record<string, unknown>) {
  ref?.command?.("apply", { patch })
}

/** 关掉自己的窗口（宿主收到后 close）。 */
export function closeDialog() {
  ref?.command?.("close")
}
