package kit

// [INPUT]: 令牌值对照旧 Kit 的 T 色板（kit.tsx）与画廊 Fumadocs tokens（tokens.ts），浅/深双档逐色抄录
// [OUTPUT]: 提供 Dark 信号与两套响应式色板（T 语义色 + Gal 画廊壳色）、阴影、间距/圆角/字阶常量
// [POS]: gallery/kit 的视觉地基；所有组件只从这里取色，深浅切换由检查器写 Dark
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// Dark 是当前主题档（检查器「浅色/深色」写入）；色值均为响应式函数，样式自动跟随。
var Dark = ui.NewSignal(false)

func pick(light, dark s.Color) func() s.Color {
	return func() s.Color {
		if Dark.Get() {
			return dark
		}
		return light
	}
}

func rgba(r, g, b uint8, a float32) s.Color { return s.RGBA(r, g, b, a) }

// TransparentColor 是全透明色（无底状态共用）。
func TransparentColor() s.Color { return rgba(0, 0, 0, 0) }

// T 语义色板（浅档在前、深档在后，逐项对照 kit.tsx 的 T_LIGHT/T_DARK）。
var (
	Background        = pick(s.Hex("#F5F5F5"), s.Hex("#0A0A0A"))
	Foreground        = pick(s.Hex("#18181B"), s.Hex("#FAFAFA"))
	Muted             = pick(s.Hex("#71717A"), s.Hex("#A1A1A1"))
	Surface           = pick(s.Hex("#FFFFFF"), s.Hex("#171717"))
	SurfaceSecondary  = pick(s.Hex("#EFEFF0"), s.Hex("#1F1F1F"))
	SurfaceTertiary   = pick(s.Hex("#EAEAEB"), s.Hex("#262626"))
	DefaultBg         = pick(s.Hex("#EBEBEC"), s.Hex("#262626"))
	DefaultHover      = pick(s.Hex("#E1E1E2"), s.Hex("#303030"))
	Accent            = pick(s.Hex("#0485F7"), s.Hex("#3B9EFF"))
	AccentHover       = pick(s.Hex("#3592F9"), s.Hex("#63AEFC"))
	AccentFg          = pick(s.Hex("#FCFCFC"), s.Hex("#FCFCFC"))
	AccentSoft        = pick(rgba(4, 133, 247, 0.15), rgba(59, 158, 255, 0.18))
	AccentSoftHover   = pick(rgba(4, 133, 247, 0.20), rgba(59, 158, 255, 0.26))
	AccentSoftFg      = pick(s.Hex("#1E63AE"), s.Hex("#8EC5FF"))
	Success           = pick(s.Hex("#17C964"), s.Hex("#30D158"))
	SuccessHover      = pick(s.Hex("#47CF74"), s.Hex("#4ADE80"))
	SuccessFg         = pick(s.Hex("#18181B"), s.Hex("#0A0A0A"))
	SuccessSoft       = pick(rgba(23, 201, 100, 0.15), rgba(48, 209, 88, 0.18))
	SuccessSoftHover  = pick(rgba(23, 201, 100, 0.20), rgba(48, 209, 88, 0.26))
	SuccessSoftFg     = pick(s.Hex("#2A8F4E"), s.Hex("#6EE7A5"))
	Warning           = pick(s.Hex("#F5A524"), s.Hex("#FFB340"))
	WarningHover      = pick(s.Hex("#DC952A"), s.Hex("#FFC266"))
	WarningFg         = pick(s.Hex("#18181B"), s.Hex("#0A0A0A"))
	WarningSoft       = pick(rgba(245, 165, 36, 0.15), rgba(255, 179, 64, 0.18))
	WarningSoftHover  = pick(rgba(245, 165, 36, 0.20), rgba(255, 179, 64, 0.26))
	WarningSoftFg     = pick(s.Hex("#AC772E"), s.Hex("#FBBF6E"))
	Danger            = pick(s.Hex("#FF383C"), s.Hex("#FF5B5F"))
	DangerHover       = pick(s.Hex("#FF5551"), s.Hex("#FF7A7D"))
	DangerFg          = pick(s.Hex("#FCFCFC"), s.Hex("#FCFCFC"))
	DangerSoft        = pick(rgba(255, 56, 60, 0.15), rgba(255, 91, 95, 0.20))
	DangerSoftHover   = pick(rgba(255, 56, 60, 0.20), rgba(255, 91, 95, 0.28))
	DangerSoftFg      = pick(s.Hex("#B43635"), s.Hex("#FF8B8D"))
	SeparatorC        = pick(s.Hex("#E4E4E7"), s.Hex("#2A2A2A"))
	SeparatorTertiary = pick(s.Hex("#D4D4D8"), s.Hex("#3A3A3A"))
	BorderC           = pick(s.Hex("#DEDEE0"), s.Hex("#333333"))
	DefaultSoft       = pick(rgba(235, 235, 236, 0.5), rgba(38, 38, 38, 0.6))
	DefaultSoftHover  = pick(rgba(235, 235, 236, 0.6), rgba(38, 38, 38, 0.8))
	Backdrop          = pick(rgba(0, 0, 0, 0.5), rgba(0, 0, 0, 0.6))
	HoverTint         = pick(rgba(24, 24, 27, 0.03), rgba(250, 250, 250, 0.05))
	SurfaceSeparator  = pick(rgba(24, 24, 27, 0.06), rgba(250, 250, 250, 0.08))
)

// Gal 画廊壳色（Fumadocs tokens，浅/深双档）。
var (
	GalBackground          = pick(s.Hex("#F5F5F5"), s.Hex("#0A0A0A"))
	GalForeground          = pick(s.Hex("#0A0A0A"), s.Hex("#FAFAFA"))
	GalMuted               = pick(s.Hex("#F5F5F5"), s.Hex("#262626"))
	GalMutedForeground     = pick(s.Hex("#737373"), s.Hex("#A1A1A1"))
	GalPopover             = pick(s.Hex("#FAFAFA"), s.Hex("#171717"))
	GalPopoverForeground   = pick(s.Hex("#272727"), s.Hex("#E5E5E5"))
	GalCard                = pick(s.Hex("#F1F1F1"), s.Hex("#171717"))
	GalCardForeground      = pick(s.Hex("#0A0A0A"), s.Hex("#FAFAFA"))
	GalBorder              = pick(rgba(204, 204, 204, 0.5), rgba(255, 255, 255, 0.12))
	GalPrimary             = pick(s.Hex("#171717"), s.Hex("#FAFAFA"))
	GalPrimaryForeground   = pick(s.Hex("#FAFAFA"), s.Hex("#171717"))
	GalSecondary           = pick(s.Hex("#EDEDED"), s.Hex("#262626"))
	GalSecondaryForeground = pick(s.Hex("#171717"), s.Hex("#E5E5E5"))
	GalAccent              = pick(rgba(209, 209, 209, 0.5), rgba(255, 255, 255, 0.1))
	GalAccentForeground    = pick(s.Hex("#171717"), s.Hex("#FAFAFA"))
	GalRing                = pick(s.Hex("#A3A3A3"), s.Hex("#737373"))
	GalOverlay             = pick(rgba(0, 0, 0, 0.2), rgba(0, 0, 0, 0.5))
	GalProse               = pick(rgba(10, 10, 10, 0.9), rgba(250, 250, 250, 0.9))
	GalIcon                = pick(s.Hex("#0A0A0A"), s.Hex("#FAFAFA"))
	GalIconMuted           = pick(s.Hex("#737373"), s.Hex("#A1A1A1"))
	GalRowActive           = pick(rgba(23, 23, 23, 0.10), rgba(250, 250, 250, 0.10))
	GalFieldBg             = pick(rgba(237, 237, 237, 0.5), rgba(255, 255, 255, 0.06))
	GalSuccessFg           = pick(s.Hex("#0E8A63"), s.Hex("#6EE7A5"))
	GalWarningFg           = pick(s.Hex("#B45309"), s.Hex("#FBBF6E"))
)

// ShadowSurface 是 TShadow.surface（随主题切换，作 s.Shadow(func) 用）。
func ShadowSurface() []s.BoxShadow {
	if Dark.Get() {
		return []s.BoxShadow{
			{X: 0, Y: 2, Blur: 4, Color: rgba(0, 0, 0, 0.4)},
			{X: 0, Y: 1, Blur: 2, Color: rgba(0, 0, 0, 0.4)},
			{X: 0, Y: 0, Blur: 1, Color: rgba(0, 0, 0, 0.6)},
		}
	}
	return []s.BoxShadow{
		{X: 0, Y: 2, Blur: 4, Color: rgba(0, 0, 0, 0.04)},
		{X: 0, Y: 1, Blur: 2, Color: rgba(0, 0, 0, 0.06)},
		{X: 0, Y: 0, Blur: 1, Color: rgba(0, 0, 0, 0.06)},
	}
}

// ShadowOverlay 是 TShadow.overlay。
func ShadowOverlay() []s.BoxShadow {
	if Dark.Get() {
		return []s.BoxShadow{
			{X: 0, Y: 2, Blur: 8, Color: rgba(0, 0, 0, 0.45)},
			{X: 0, Y: -6, Blur: 12, Color: rgba(0, 0, 0, 0.3)},
			{X: 0, Y: 14, Blur: 28, Color: rgba(0, 0, 0, 0.55)},
		}
	}
	return []s.BoxShadow{
		{X: 0, Y: 2, Blur: 8, Color: rgba(0, 0, 0, 0.06)},
		{X: 0, Y: -6, Blur: 12, Color: rgba(0, 0, 0, 0.03)},
		{X: 0, Y: 14, Blur: 28, Color: rgba(0, 0, 0, 0.08)},
	}
}

// ShadowField 是 TShadow.field（与 surface 同值）。
func ShadowField() []s.BoxShadow { return ShadowSurface() }

// 间距刻度（Tailwind --spacing = 4pt）。
const (
	SpacePx = 1.0
	Space05 = 2.0
	Space1  = 4.0
	Space15 = 6.0
	Space2  = 8.0
	Space25 = 10.0
	Space3  = 12.0
	Space35 = 14.0
	Space4  = 16.0
	Space5  = 20.0
	Space6  = 24.0
	Space8  = 32.0
	Space10 = 40.0
	Space12 = 48.0
	Space16 = 64.0
)

// 圆角刻度。
const (
	RadiusSm   = 4.0
	RadiusMd   = 6.0
	RadiusLg   = 8.0
	RadiusXl   = 12.0
	RadiusXxl  = 16.0
	RadiusFull = 999.0
)

// 字阶（size/line 成对；行高在样式里按倍数换算）。
const (
	TextXsSize   = 12.0
	TextSmSize   = 14.0
	TextCodeSize = 13.0
	TextBaseSize = 16.0
	TextLgSize   = 18.0
)
