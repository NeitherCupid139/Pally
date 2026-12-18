// [INPUT]: 依赖父目录的 TSX 源码与默认 nsgo.yaml/theme.yaml、pally/bridge 的 TSX 桥、nsgo/tsx/compiler
// [OUTPUT]: 启动 Pally 画廊源码项目，供 nsgo dev :gallery 使用
// [POS]: 独立 Go 入口。entry 用变量持有，避免 TSX 插件把父目录入口当作本项目预编译目标；运行时从父目录源码现场编译画廊。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package main

import (
	"os"
	"path/filepath"
	"runtime"

	_ "pally/bridge"

	"github.com/nsgo-dev/nsgo"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo-tsx/pkg/compiler"
	_ "github.com/nsgo-dev/nsgo-tsx/pkg/terminal"
	_ "github.com/nsgo-dev/nsgo-tsx/pkg/ui"
)

// sourceRoot 返回嵌入 TSX 的项目根，兼容从仓库根或 :gallery 目录启动。
func sourceRoot() string {
	if _, file, _, ok := runtime.Caller(0); ok {
		dir := filepath.Dir(file)
		parent := filepath.Dir(dir)
		if _, err := os.Stat(filepath.Join(parent, "App.tsx")); err == nil {
			return parent
		}
	}
	dir, err := os.Getwd()
	if err != nil {
		return ".."
	}
	for range 3 {
		if _, err := os.Stat(filepath.Join(dir, "App.tsx")); err == nil {
			return dir
		}
		dir = filepath.Dir(dir)
	}
	return ".."
}

var src = os.DirFS(sourceRoot())

// entry 刻意不是字面量：画廊源码入口由 compiler 现场编译，不参与本项目的预编译扫描。
var entry = ":gallery/GalleryApp.tsx"

func main() {
	nsgo.Run(compiler.App(src, entry), nsgo.WindowSize(1440, 900), nsgo.WindowTitleBar(core.TitleBarHidden, 56))
}
