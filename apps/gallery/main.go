// Command PallyGalleryNSGo runs the NSH gallery's TSX entry on NSGo.
// The TSX and shared component sources are copied next to this file so the
// whole gallery builds with the same layout, classes and behavior.
// Set PALLY_NSGO_ENTRY=PallyApp.tsx to run the shared/ui main app instead.
package main

import (
	"embed"
	"log"
	"os"
	"time"

	"github.com/nsgo-dev/nsgo"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/tsx/compiler"
	_ "github.com/nsgo-dev/nsgo/tsx/textview" // registers nsgo/base.TextView, used by shared/components' Markdown
)

//go:embed App.tsx PallyApp.tsx src shared stubs nsgo.yaml
var src embed.FS

// entry reports the TSX entry to run. It must be a function: package-level
// variables are initialised before init(), so reading the environment in
// init() would be too late to choose the bundle.
func entry() string {
	if e := os.Getenv("PALLY_NSGO_ENTRY"); e != "" {
		return e
	}
	return "App.tsx"
}

var app = compiler.App(src, entry())

// Root wraps the TSX app with an opt-in surface capture for visual experiments.
func Root(cx *core.Scope) core.Node {
	if path := os.Getenv("PALLY_CAPTURE"); path != "" {
		cx.AfterFunc(1500*time.Millisecond, func() {
			cx.Capture(nil, func(png []byte, err error) {
				if err != nil {
					log.Printf("capture: %v", err)
					return
				}
				if err := os.WriteFile(path, png, 0o644); err != nil {
					log.Printf("capture: %v", err)
					return
				}
				log.Printf("capture: wrote %s", path)
			})
		})
	}
	return app(cx)
}

func main() { nsgo.Run(Root) }
