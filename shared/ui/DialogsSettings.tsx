// DialogsSettings.tsx —— 设置窗口的模块入口（P0.15）。
//
// 设置是平台 NSWindow（apps/desktop/src/dialogs.rs 的 Kind::Settings）：
// 宿主开一个窗口 + 一个引擎实例，加载本文件编译出的 bundle。由此设置
// 窗拥有平台该有的一切——系统标题栏、原生关闭、Escape 关闭、窗口层级
// 与焦点——内容是本模块的 `SettingsDialog`。
//
// 与主窗（App.tsx）是两个引擎实例，数据经 src/dialui 的宿主桥同步：
// 宿主推状态快照（prefs / connections / bots），模块的改动经 `apply`
// 补丁回主窗、经 `close` 关窗。本入口不做业务判定，只转发意图。

import { View } from "nsh"
import { DialogBridgeView, dialogState, applyState, closeDialog } from "./src/dialui"
import {
  SettingsDialog,
  type SettingsProps,
} from "./src/components/Settings"
import type { AppId } from "./src/data"

export default function DialogsSettings() {
  const p = dialogState()
  const settingsProps: SettingsProps = {
    prefs: p.prefs,
    setPref: (k, v) => applyState({ prefs: { [k]: v } }),
    connections: p.connections,
    setConnection: (app: AppId, on: boolean) =>
      applyState({ connections: { [app]: on } }),
    bots: p.bots,
    onTogglePin: (id: string) => applyState({ togglePin: id }),
    onReplayOnboarding: () => applyState({ replayOnboarding: true }),
  }
  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      {/* 宿主桥：隐形元素，收状态快照。 */}
      <DialogBridgeView />
      <SettingsDialog
        {...settingsProps}
        // 原生窗口自带关闭按钮与 Escape；卡片里的 ✕ 也走关窗命令。
        onClose={closeDialog}
      />
    </View>
  )
}
