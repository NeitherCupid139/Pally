// Command Pally is an NSGo app written in TSX: App.tsx mounts the
// component gallery. nsgo dev and nsgo build compile it ahead; go run
// and go test compile it as it starts.
package main

import (
	"embed"

	"github.com/nsgo-dev/nsgo"
	"github.com/nsgo-dev/nsgo/tsx/compiler"
	_ "github.com/nsgo-dev/nsgo/tsx/ui"
)

//go:embed *.tsx components/ui/*.tsx components/ui/*.ts gallery/*.tsx chat/*.tsx chat/*.ts nsgo.yaml theme.yaml
var src embed.FS

// Root is the app: what App.tsx mounts.
var Root = compiler.App(src, "App.tsx")

func main() { nsgo.Run(Root, nsgo.WindowSize(1440, 900)) }
