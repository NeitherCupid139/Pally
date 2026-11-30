// 开发入口（`nsh run ui`）：只在这里装配模拟桥，生产 bundle 不引入。
import { mount, signal } from "nsgo"
import { currentWindow, isAvailable as desktopShell } from "nsgo/desktop"
import { AppView } from "./src/AppView"
import { activateUiMockBridge } from "./src/mock-bridge"
import type { Bot } from "./src/data"

const bots = signal<Bot[]>([])
activateUiMockBridge({ getBots: () => bots() })

function DevRoot() {
  // 在渲染阶段同步配置隐式主窗口（合并进开窗选项并排在首帧显示前执行）。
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
      /* 忽略无权限环境 */
    }
  }
  return <AppView bots={bots} dev />
}

mount(DevRoot)
