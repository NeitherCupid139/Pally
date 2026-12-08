// Command pally-ui is the MyGo desktop shell of Pally.
//
// It embeds the business layer in-process through pally/cli/app. A single
// binary shows a Slack client and an Agent workspace; there is no loopback
// API, no bridge and no frontend build in this path (ADR-0051).
package main

import (
	"log"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"
)

func main() {
	m, err := openModel()
	if err != nil {
		log.Fatal(err)
	}
	defer m.app.Close()

	mygo.App.WhenReady(func() {
		mygo.NewWindow(mygo.WindowOptions{
			Title:     "Pally — Slack 协作台",
			Width:     1280,
			Height:    800,
			MinWidth:  960,
			MinHeight: 600,
			Content:   ui.View(func() { workspace(m) }),
		})
	})
	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}
