// DialogsNewBot.tsx —— 新建 bot 窗口的模块入口（P0.15）。
//
// 新建 bot 是平台 NSWindow（apps/desktop/src/dialogs.rs 的 Kind::NewBot）：
// 宿主开一个窗口 + 一个引擎实例，加载本文件编译出的 bundle。内容是本
// 模块的 `NewBotDialog`；提交把 bot 草稿经 `apply` 交主窗创建，随后 `close`
// 关窗。
//
// 与主窗（App.tsx）是两个引擎实例，数据经 src/dialui 的宿主桥同步。
// 本入口不做业务判定，只转发意图。

import { View } from "nsh"
import { DialogBridgeView, applyState, closeDialog } from "./src/dialui"
import NewBotDialog from "./src/components/NewBotDialog"
import type { Look } from "./src/data"

export default function DialogsNewBot() {
  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      {/* 宿主桥：隐形元素（本窗不读状态快照，挂上以统一惯例）。 */}
      <DialogBridgeView />
      <NewBotDialog
        onClose={closeDialog}
        onCreate={(b: Look & { name: string; desc: string }) => {
          applyState({ bot: b })
          closeDialog()
        }}
      />
    </View>
  )
}
