// [INPUT]: 依赖 embed 的 TSX 源码、pally/bridge 与 pally/bridge/jimo 的 TSX 桥、nsgo/tsx/compiler、nsgo/tsx/ui、nsgo/tsx/editor、nsgo/tsx/diff、nsgo/tsx/terminal
// [OUTPUT]: 导出 Root 并启动 Pally 窗口
// [POS]: 宿主进程入口。App.tsx 挂载 EditorApp 首屏（VS Code 风格代码编辑器 + 即墨 Markdown 编辑器），使用系统原生窗口标题栏，窗口 1440x900；画廊由 :gallery 独立源码入口承载。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
// Command Pally is an NSGo app written in TSX: App.tsx mounts the
// VS Code style code editor. nsgo dev and nsgo build compile it ahead;
// go run and go test compile it as it starts.
package main

import (
	"embed"

	_ "pally/bridge"
	_ "pally/bridge/jimo"

	"github.com/nsgo-dev/nsgo"
	"github.com/nsgo-dev/nsgo-tsx/pkg/compiler"
	_ "github.com/nsgo-dev/nsgo-tsx/pkg/diff"
	_ "github.com/nsgo-dev/nsgo-tsx/pkg/editor"
	_ "github.com/nsgo-dev/nsgo-tsx/pkg/terminal"
	_ "github.com/nsgo-dev/nsgo-tsx/pkg/ui"
)

//go:embed *.tsx components/ui/*.tsx components/ui/*.ts gallery/*.tsx editor/*.tsx editor/*.ts editor/components/*.tsx editor/data/*.ts nsgo.yaml theme.yaml
var src embed.FS

// Root is the app: what App.tsx mounts.
var Root = compiler.App(src, "App.tsx")

func main() { nsgo.Run(Root, nsgo.WindowSize(1440, 900)) }
