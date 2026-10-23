// dialoghost.tsx —— 主窗侧的弹窗宿主桥（P0.15）。
//
// 设置 / 新建 bot 是**原生窗口**（apps/desktop/src/dialogs.rs），内容是
// 另一个引擎实例跑的 Dialogs.tsx。主窗模块与 dialog 窗模块之间没有共享
// 内存，数据经宿主中转；本桥是主窗模块这一侧的接口：
//
//   主窗 → 宿主：`open` 命令（Sidebar 齿轮 / Home 与 Sidebar 的 +）开窗；
//     `state` prop（bot / 偏好 / 连接的完整快照，dialog 窗开着时宿主
//     随每次变化转发）。
//   宿主 → 主窗：`apply` 事件（dialog 模块的补丁，原样 JSON 字符串——
//     `{ prefs: {…} }` / `{ connections: {…} }` / `{ bot: {…} }` /
//     `{ togglePin: id }` / `{ replayOnboarding: true }`）。
//
// 合并逻辑（谁是合法补丁、怎么写回 signal）全部在本模块的 handler 里；
// 宿主只当信使（dialogs.rs 零业务判定）。

import { signal } from "nsh"
import { nativeComponent } from "nsh/native"
import type { Bot, Prefs, AppId } from "./data"

const PallyDialogHost = nativeComponent<
  { state: string },
  { apply: string }
>("PallyDialogHost", {
  props: ["state"],
  events: ["apply"],
})

type HostRef = { command?: (name: string, args?: unknown) => void }
let ref: HostRef | null = null

/** dialog 窗回传的补丁（原样 JSON，形状见文件头注释）。 */
export const dialogPatch = signal<Record<string, unknown> | null>(null)

/** 挂在根部的隐形组件：开窗命令 + 状态快照外发 + 补丁接收。 */
export function DialogHostView(props: {
  /** 快照内容：bot / 偏好 / 连接（宿主在 dialog 窗开着时转发）。 */
  state: { bots: Bot[]; prefs: Prefs; connections: Record<AppId, boolean> }
  /** 补丁处理器：把 dialog 的改动合并进主窗的 signal。 */
  onPatch: (patch: Record<string, unknown>) => void
}) {
  return PallyDialogHost({
    state: JSON.stringify(props.state),
    ref: (node: HostRef) => {
      ref = node
    },
    onApply: (data: string) => {
      try {
        const patch = JSON.parse(data) as Record<string, unknown>
        dialogPatch.set(patch)
        props.onPatch(patch)
      } catch {
        /* 坏帧丢弃 */
      }
    },
    style: { position: "absolute", width: 0, height: 0, opacity: 0 },
  })
}

/** 请求宿主打开一个原生弹窗窗口。 */
export function openDialog(kind: "settings" | "new-bot") {
  ref?.command?.("open", { kind })
}
