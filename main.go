// [INPUT]: 依赖 embed 的 TSX 源码、pally/bridge 与 pally/bridge/jimo 的 TSX 桥、nsgo/tsx/compiler、nsgo/tsx/ui、nsgo/tsx/editor、nsgo/tsx/diff、nsgo/tsx/terminal
// [OUTPUT]: 导出 Root/GalleryRoot 并启动 Pally 窗口（默认 MavisApp，PALLY_GALLERY=1 启动画廊）
// [POS]: 宿主进程入口。默认由 App.tsx 挂载 MavisApp 首屏，PALLY_GALLERY=1 时挂载 Gallery.tsx 享仓库根原生 TSX 热更新与 theme.yaml；隐藏系统标题栏让内容铺满窗口，窗口 1440x900。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
// Command Pally is an NSGo app written in TSX: App.tsx mounts the
// MiniMax Code chat UI replica (mavis/). nsgo dev and nsgo build compile it ahead;
// go run and go test compile it as it starts.
package main

import (
	"embed"
	"os"

	_ "pally/bridge"
	_ "pally/bridge/jimo"

	"github.com/nsgo-dev/nsgo"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo-tsx/pkg/compiler"
	_ "github.com/nsgo-dev/nsgo-tsx/pkg/diff"
	_ "github.com/nsgo-dev/nsgo-tsx/pkg/editor"
	_ "github.com/nsgo-dev/nsgo-tsx/pkg/terminal"
	_ "github.com/nsgo-dev/nsgo-tsx/pkg/ui"
)

//go:embed *.tsx mavis/*.tsx mavis/*.ts mavis/components/*.tsx components/ui/*.tsx components/ui/*.ts gallery/*.tsx editor/*.tsx editor/*.ts editor/components/*.tsx editor/data/*.ts nsgo.yaml theme.yaml
var src embed.FS

// Root is the app: what App.tsx mounts.
var Root = compiler.App(src, "App.tsx")

// GalleryRoot is the component gallery entry, enabled via PALLY_GALLERY=1 for full repo hot reload.
var GalleryRoot = compiler.App(src, "Gallery.tsx")

func main() {
	if os.Getenv("PALLY_GALLERY") == "1" {
		nsgo.Run(GalleryRoot, nsgo.WindowSize(1440, 900), nsgo.WindowTitleBar(core.TitleBarHidden, 56))
		return
	}
	nsgo.Run(Root, nsgo.WindowSize(1440, 900), nsgo.WindowTitleBar(core.TitleBarHidden, 0))
}
