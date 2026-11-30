// 生产入口：只装配真实 AppView，不引入 UI 预览用的模拟桥。
import { mount } from "nsgo"
import { currentWindow, isAvailable as desktopShell } from "nsgo/desktop"
import { AppView } from "./src/AppView"

function AppRoot() {
  // NSH 0.7.0（window model v2）：桌面端 `mount` 会为根组件打开隐式 `"main"` 窗口。
  // 必须在渲染阶段同步调用 `currentWindow()`，属性会合并进开窗选项、`setBounds` / `center`
  // 会排在首帧显示之前执行，避免先按 480×360 打开或拖动后才触发最小宽高。
  if (desktopShell) {
    try {
      const win = currentWindow()
      win.set({
        title: "Pally",
        titleBar: { style: "hidden", height: 52 },
        minSize: { width: 900, height: 640 },
      })
      win.setBounds({ size: { width: 1200, height: 800 } })
      win.center()
    } catch {
      /* 忽略无权限或非桌面环境 */
    }
  }
  return <AppView />
}

mount(AppRoot)
