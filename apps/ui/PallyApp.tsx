// NSGo 主应用入口（生产）。
//
// 挂生产同一份 AppView。数据通道是宿主注册的 PallyBridge 原生组件：
// nativeBridgeActive() 在收到首个快照/心跳时自动为真，本入口不激活 mock 桥。
import { mount, signal } from "nsgo"
import { Window, isAvailable as desktopShell } from "nsgo/desktop"
import { AppView } from "./shared/ui/src/AppView"
import type { Bot } from "./shared/ui/src/data"

const bots = signal<Bot[]>([])

function PallyApp() {
	if (desktopShell) {
		Window.setTitleBar("hidden", 52)
		Window.setConstraints({ minWidth: 900, minHeight: 640 })
		Window.setFrame({ size: { width: 1200, height: 800 } })
	}
	return <AppView bots={bots} />
}

mount(PallyApp)
