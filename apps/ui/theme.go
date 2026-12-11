package main

// [INPUT]: 设计令牌对照旧 NSH 界面（git 01801b04 的 shared/ui/src/theme.ts 与 kit 语义色）
// [OUTPUT]: 提供 canvasBG/ink/glass/sidebarBG 等令牌与 pill/card/btn/resolved 小控件
// [POS]: apps/ui 的视觉地基；所有页面只引用此处，不散落色值
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

const (
	canvasBGHex     = "#ECEBE8"
	inkHex          = "#141414"
	bodyHex         = "rgba(0,0,0,0.72)"
	mutedHex        = "rgba(0,0,0,0.58)"
	faintHex        = "rgba(0,0,0,0.38)"
	sidebarSolidHex = "#FAFAF9"
)

var (
	canvasBG  = s.Background(s.Hex(canvasBGHex))
	ink       = s.TextColor(s.Hex(inkHex))
	inkBody   = s.TextColor(s.RGBA(0, 0, 0, 0.72))
	inkMuted  = s.TextColor(s.RGBA(0, 0, 0, 0.58))
	inkFaint  = s.TextColor(s.RGBA(0, 0, 0, 0.38))
	glassCard = s.Of(
		s.Background(s.Hex("#FFFFFF")),
		s.BorderWidth(1),
		s.BorderColor(s.RGBA(0, 0, 0, 0.08)),
		s.Radius(12),
		s.Shadow(s.BoxShadow{X: 0, Y: 2, Blur: 8, Color: s.RGBA(0, 0, 0, 0.06)}),
	)
)

type Tone int

const (
	ToneAmber Tone = iota
	ToneGreen
	ToneGray
	ToneBlue
	TonePurple
)

func toneColor(t Tone) s.Color {
	switch t {
	case ToneAmber:
		return s.Hex("#B7791F")
	case ToneGreen:
		return s.Hex("#22A355")
	case ToneBlue, TonePurple:
		return s.Hex("#2F6BEA")
	default:
		return s.RGBA(0, 0, 0, 0.45)
	}
}

// pill 复刻旧 ui.tsx Pill：小色标 + 文字。
func pill(tone Tone, label string) {
	ui.Row().Style(s.Align(s.Center), s.Gap(4)).Children(func() {
		ui.Box().Style(s.Width(7), s.Height(7), s.Radius(999), s.Background(toneColor(tone)))
		ui.Text(label).Style(s.FontSize(12), inkBody)
	})
}

// card 复刻旧 ui.tsx Card：白底描边柔影，列宽上限 600。
func card(children func()) {
	ui.Column().Style(glassCard, s.Padding(16), s.MaxWidth(600), s.Width(s.Fill)).Children(children)
}

// btn 复刻旧 ui.tsx Btn：primary 实心 / secondary 描边。
func btn(label string, primary bool, onClick func()) {
	if primary {
		ui.PrimaryButton(label).OnClick(onClick)
	} else {
		ui.Button(label).OnClick(onClick)
	}
}

// resolved 复刻旧 ui.tsx Resolved：绿勾 + 次级文字一行。
func resolved(text string) {
	ui.Row().Style(s.Align(s.Center), s.Gap(6), s.PaddingTop(8)).Children(func() {
		ui.Text("✓").Style(s.FontSize(14), s.TextColor(s.Hex("#22A355")))
		ui.Text(text).Style(s.FontSize(13.5), s.TextColor(s.RGBA(0, 0, 0, 0.5)))
	})
}
