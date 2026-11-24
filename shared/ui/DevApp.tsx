// 开发入口（`nsh run ui`）：只在这里装配模拟桥，生产 bundle 不引入。
import { mount, signal } from "nsh"
import { currentWindow, isAvailable as desktopShell } from "nsh/desktop"
import { AppView } from "./src/AppView"
import { activateUiMockBridge } from "./src/mock-bridge"
import type { Bot } from "./src/data"

// 仅开发宿主（`nsh run ui`）需要由模块隐藏系统标题栏；正式桌面壳由原生
// `build_main_window` 直接设置，且不授予 `application` 能力（COMPAT C-24）。
if (desktopShell) {
  try {
    currentWindow().set({ titleBar: { style: "hidden", height: 52 } })
  } catch {
    /* 忽略无权限环境 */
  }
}

const bots = signal<Bot[]>([])
activateUiMockBridge({ getBots: () => bots() })
mount(() => <AppView bots={bots} dev />)
