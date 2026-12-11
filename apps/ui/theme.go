package main

// [INPUT]: 设计令牌对照旧 NSH 界面（git 01801b04 的 shared/ui/src/theme.ts、shared/components 的 kit 色板与按钮变体）
// [OUTPUT]: 提供 canvasBG/ink/状态点/气泡底色等令牌与 pill/card/btn/resolved 小控件
// [POS]: apps/ui 的视觉地基；所有页面只引用此处，不散落色值
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

const (
	canvasBGHex     = "#ECEBE8"
	inkHex          = "#141414"
	sidebarSolidHex = "#FAFAF9"
	// 侧栏底色 = 纯色档（旧默认 sidebarBg=solid）；渐变档 MyGo 无背景渐变，底色取暖档 color/base 兜底。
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

// Kit 语义色（浅色档，T 表逐字）：所有业务色只准从这里取。
const (
	accentHex      = "#0485F7"
	accentHoverHex = "#3592F9"
	accentFgHex    = "#FCFCFC"
	successHex     = "#17C964"
	warningHex     = "#F5A524"
	dangerHex      = "#FF383C"
	mutedHex       = "#71717A"
	foregroundHex  = "#18181B"
)

// 状态点（旧 theme.ts STATUS）：空闲=success、工作=warning、离线=danger。
const (
	statusIdleHex     = successHex
	statusWorkingHex  = warningHex
	statusOfflineHex  = dangerHex
	statusWorkingText = "工作中"
	statusIdleText    = "空闲"
	statusOfflineText = "离线"
	statusConnectText = "正在连接…"
)

// 气泡底色：用户 = accent 蓝，助理/正在处理 = voiceBubbleBg 浅档 #F1F1F2。
const (
	userBubbleHex = accentHex
	botBubbleHex  = "#F1F1F2"
)

// composerShadow 是输入框与「+」面板共用的同一道影（旧 COMPOSER_PANEL_SHADOW）。
var composerShadow = []s.BoxShadow{
	{X: 0, Y: 1, Blur: 2, Color: s.RGBA(0, 0, 0, 0.04)},
	{X: 0, Y: 12, Blur: 32, Spread: -14, Color: s.RGBA(0, 0, 0, 0.18)},
}

type Tone int

const (
	ToneAmber Tone = iota
	ToneGreen
	ToneGray
	ToneBlue
	TonePurple
)

// toneColor 按旧 ui.tsx 的 CHIP_TONE 映射取 Kit 色：amber→warning、green→success、gray→default、blue/purple→accent。
func toneColor(t Tone) s.Color {
	switch t {
	case ToneAmber:
		return s.Hex(warningHex)
	case ToneGreen:
		return s.Hex(successHex)
	case ToneBlue, TonePurple:
		return s.Hex(accentHex)
	default:
		return s.Hex("#EBEBEC")
	}
}

func toneFg(t Tone) s.Color {
	switch t {
	case ToneAmber:
		return s.Hex("#AC772E")
	case ToneGreen:
		return s.Hex("#2A8F4E")
	case ToneBlue, TonePurple:
		return s.Hex("#1E63AE")
	default:
		return s.Hex("#3F3F46")
	}
}

// pill 复刻旧 ui.tsx Pill（落 Kit Chip）：软底色 + 对应前景字，圆角胶囊。
func pill(t Tone, label string) {
	ui.Row().Style(s.Align(s.Center), s.Gap(4), s.Radius(999), s.Background(toneColor(t)), s.PaddingLeft(8), s.PaddingRight(8), s.PaddingTop(2), s.PaddingBottom(2)).Children(func() {
		ui.Text(label).Style(s.FontSize(12), s.FontWeight(s.Medium), s.TextColor(toneFg(t)))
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

// resolved 复刻旧 ui.tsx Resolved：绿勾 + 次级文字一行（旧实现 marginTop 12、gap 8、勾 15px #22A355）。
func resolved(text string) {
	ui.Row().Style(s.Align(s.Center), s.Gap(8), s.PaddingTop(12)).Children(func() {
		icon("check", 15, s.Hex("#22A355"), 2.2)
		ui.Text(text).Style(s.FontSize(13.5), s.TextColor(s.RGBA(0, 0, 0, 0.5)))
	})
}
