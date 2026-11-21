// 开发入口（`nsh run ui`）：只在这里装配模拟桥，生产 bundle 不引入。
import { mount, signal } from "nsh"
import { AppView } from "./src/AppView"
import { activateUiMockBridge } from "./src/mock-bridge"
import type { Bot } from "./src/data"

const bots = signal<Bot[]>([])
activateUiMockBridge({ getBots: () => bots() })
mount(() => <AppView bots={bots} />)
