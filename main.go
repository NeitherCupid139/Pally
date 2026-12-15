// [INPUT]: 依赖 embed 的 TSX 源码、pally/bridge 的 TSX 桥与 nsgo/tsx/compiler、nsgo/tsx/ui
// [OUTPUT]: 导出 Root 并启动 Pally 窗口
// [POS]: 宿主进程入口。App.tsx 挂载 ChatApp 首屏（探索主页），窗口 1440x900；画廊由 :gallery 独立源码入口承载。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
// Command Pally is an NSGo app written in TSX: App.tsx mounts the
// chat workspace, whose first screen is the explore home. nsgo dev
// and nsgo build compile it ahead; go run and go test compile it as it starts.
package main

import (
	"embed"

	_ "pally/bridge"

	"github.com/nsgo-dev/nsgo"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo-tsx/pkg/compiler"
	_ "github.com/nsgo-dev/nsgo-tsx/pkg/ui"
)

//go:embed *.tsx components/ui/*.tsx components/ui/*.ts gallery/*.tsx chat/*.tsx chat/*.ts chat/studio/*.tsx chat/studio/*.ts nsgo.yaml theme.yaml
var src embed.FS

// Root is the app: what App.tsx mounts.
var Root = compiler.App(src, "App.tsx")

func main() { nsgo.Run(Root, nsgo.WindowSize(1440, 900), nsgo.WindowTitleBar(core.TitleBarHidden, 56)) }
