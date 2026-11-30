// NSGo 主应用入口（开发预览）。
//
// 与 shared/ui/DevApp.tsx 同口径：挂的是生产同一份 AppView，但桥接用
// `activateUiMockBridge`——NSGo 预览目录不连 pally CLI、不碰本机密钥。
// 入口本身属于 apps/gallery 开发副本，真源 shared/ui 保持 NSH 路径。
import { mount, signal } from "nsgo"
import { Window, isAvailable as desktopShell } from "nsgo/desktop"
import { AppView } from "./shared/ui/src/AppView"
import { activateUiMockBridge } from "./shared/ui/src/mock-bridge"
import type { Bot } from "./shared/ui/src/data"

const bots = signal<Bot[]>([])
activateUiMockBridge({ getBots: () => bots() })

function PallyApp() {
	if (desktopShell) {
		Window.setTitleBar("hidden", 52)
		Window.setConstraints({ minWidth: 900, minHeight: 640 })
		Window.setFrame({ size: { width: 1200, height: 800 } })
	}
	return <AppView bots={bots} dev />
}

mount(PallyApp)
