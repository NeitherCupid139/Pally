package kit

// [INPUT]: 规格对照旧 kit-display.tsx（Card/Chip/Badge/Avatar/Separator/Surface/Toolbar/Kbd/Typography/Table）
// [OUTPUT]: 提供 Card 家族、Chip、Badge、Avatar 与 AvatarGroup、Separator、Surface、Toolbar、Kbd、Table 与字阶助手
// [POS]: gallery/kit 的展示族；示例页只从这里取展示件
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// DemoBlock 是示例块：小标题 + 内容（旧 DemoBlock 同款：14/600 标题、组距 8）。
func DemoBlock(title string, children func()) {
	ui.Column().Style(s.Gap(8)).Children(func() {
		ui.Text(title).Style(s.FontSize(14), s.FontWeight(s.Semibold), s.TextColor(Foreground))
		children()
	})
}

// --- Card ---

var cardBg = map[string]func() s.Color{
	"default":   Surface,
	"secondary": SurfaceSecondary,
	"tertiary":  SurfaceTertiary,
}

// Card 复刻旧 KitCard：圆角 24、内边距 16、组距 12、白底描边柔影（transparent 无底无影）。
func Card(variant string, width float32, children func()) {
	bg, ok := cardBg[variant]
	if !ok {
		bg = Surface
	}
	attrs := []s.Attr{
		s.Gap(12), s.Padding(16), s.Radius(24), s.AlignSelf(s.Start),
		s.Position(s.Relative),
	}
	if variant == "transparent" {
		attrs = append(attrs, s.Background(transparent))
	} else {
		attrs = append(attrs, s.Background(bg), s.BorderWidth(1), s.BorderColor(SurfaceSeparator), s.Shadow(ShadowSurface))
	}
	if width > 0 {
		attrs = append(attrs, s.Width(width))
	}
	ui.Column().Style(s.Of(attrs...)).Children(children)
}

// CardHeader 无内距的标题组容器。
func CardHeader(children func()) {
	ui.Column().Children(children)
}

// CardTitle 是 14/24 medium 标题。
func CardTitle(text string) {
	ui.Text(text).Style(s.FontSize(14), s.LineHeight(24.0/14), s.FontWeight(s.Medium), s.TextColor(Foreground))
}

// CardDescription 是 14/20 muted 描述。
func CardDescription(text string) {
	ui.Text(text).Style(s.FontSize(14), s.LineHeight(20.0/14), s.TextColor(Muted))
}

// CardContent 是可伸展内容列（组距 4）。
func CardContent(children func()) {
	ui.Column().Style(s.Grow(1), s.Gap(4)).Children(children)
}

// CardFooter 是横向页脚行。
func CardFooter(children func()) {
	ui.Row().Style(s.Align(s.Center)).Children(children)
}

// --- Chip ---

type chipPalette struct {
	solidBg, solidFg, softBg, fg func() s.Color
}

var chipPalettes = map[string]chipPalette{
	"accent":  {Accent, AccentFg, AccentSoft, AccentSoftFg},
	"success": {Success, Foreground, SuccessSoft, SuccessSoftFg},
	"warning": {Warning, Foreground, WarningSoft, WarningSoftFg},
	"danger":  {Danger, DangerFg, DangerSoft, DangerSoftFg},
	"default": {DefaultBg, Foreground, DefaultSoft, Foreground},
}

// Chip 复刻旧 Chip：圆角 16、12 号 medium、soft=软底软字、solid=实底。
func Chip(text string, color string, solid, soft bool, size string, icon string, closable bool, onClose func()) {
	p, ok := chipPalettes[color]
	if !ok {
		p = chipPalettes["default"]
	}
	bg := DefaultBg
	fg := p.fg
	if solid {
		bg, fg = p.solidBg, p.solidFg
	} else if soft {
		bg, fg = p.softBg, p.fg
	}
	px := float32(8)
	py := float32(2)
	font := float32(12)
	if size == "sm" {
		px = 4
	}
	if size == "lg" {
		px, py, font = 12, 4, 14
	}
	ui.Row().Style(s.Align(s.Center), s.Gap(2), s.Radius(16), s.PaddingLeft(px), s.PaddingRight(px), s.PaddingTop(py), s.PaddingBottom(py), s.Background(bg), s.AlignSelf(s.Start)).Children(func() {
		if icon != "" {
			IconDyn(icon, 12, fg, 1.75)
		}
		ui.Text(text).Style(s.FontSize(font), s.FontWeight(s.Medium), s.LineHeight(20.0/font), s.TextColor(fg))
		if closable {
			ui.Button("").Label("移除 "+text).Style(s.Width(16), s.Height(16), s.Radius(8), s.Padding(0), s.Background(transparent), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center)).OnClick(onClose).Children(func() {
				IconDyn("x", 12, fg, 1.75)
			})
		}
	})
}

// --- Badge ---

type badgeDims struct{ min, font, line, radius float32 }

var badgeSizes = map[string]badgeDims{
	"sm": {16, 10, 13, 8},
	"md": {28, 12, 16, 14},
	"lg": {32, 14, 20, 16},
}

func badgePair(color, variant string) (func() s.Color, func() s.Color) {
	switch color {
	case "accent":
		switch variant {
		case "secondary":
			return DefaultBg, AccentSoftFg
		case "soft":
			return AccentSoft, AccentSoftFg
		}
		return Accent, AccentFg
	case "success":
		switch variant {
		case "secondary":
			return DefaultBg, SuccessSoftFg
		case "soft":
			return SuccessSoft, SuccessSoftFg
		}
		return Success, SuccessFg
	case "warning":
		switch variant {
		case "secondary":
			return DefaultBg, WarningSoftFg
		case "soft":
			return WarningSoft, WarningSoftFg
		}
		return Warning, WarningFg
	case "danger":
		switch variant {
		case "secondary":
			return DefaultBg, DangerSoftFg
		case "soft":
			return DangerSoft, DangerSoftFg
		}
		return Danger, DangerFg
	}
	// default
	if variant == "soft" {
		return DefaultSoft, Foreground
	}
	return DefaultBg, Foreground
}

// BadgeOpts 是 Badge 的可选项（standalone 时相对定位而非外抛 absolute）。
type BadgeOpts struct {
	Color      string
	Variant    string // primary/secondary/soft
	Size       string // sm/md/lg
	Placement  string // top-right/top-left/bottom-right/bottom-left
	Standalone bool
	Icon       string
}

// Badge 复刻旧 Badge：描边 1px background，内容为圆点（无文字无图标）。
func BadgeStandalone(text string, o BadgeOpts) {
	dims, ok := badgeSizes[o.Size]
	if !ok {
		dims = badgeSizes["md"]
	}
	bg, fg := badgePair(o.Color, o.Variant)
	dot := text == "" && o.Icon == ""
	radius := dims.radius
	if dot {
		radius = dims.min / 2
	}
	attrs := []s.Attr{
		s.Radius(radius), s.BorderWidth(1), s.BorderColor(Background), s.Background(bg),
		s.Align(s.Center), s.Justify(s.Center), s.Gap(2),
	}
	if dot {
		attrs = append(attrs, s.Width(dims.min), s.Height(dims.min))
	} else {
		attrs = append(attrs, s.MinWidth(dims.min), s.MinHeight(dims.min), s.PaddingLeft(2), s.PaddingRight(2))
	}
	ui.Row().Style(s.Of(attrs...)).Children(func() {
		if o.Icon != "" {
			IconDyn(o.Icon, dims.font, fg, 1.75)
		} else if !dot {
			ui.Text(text).Style(s.FontSize(dims.font), s.FontWeight(s.Medium), s.LineHeight(dims.line/dims.font), s.TextColor(fg))
		}
	})
}

// BadgeAnchor 是相对包裹层（行起始排布），供 absolute Badge 锚定。
func BadgeAnchor(children func()) {
	ui.Row().Style(s.Position(s.Relative), s.AlignSelf(s.Start)).Children(children)
}

// BadgeOn 画挂在角上的 Badge（外抛 quarter = min/4）。
func BadgeOn(text string, o BadgeOpts) {
	dims, ok := badgeSizes[o.Size]
	if !ok {
		dims = badgeSizes["md"]
	}
	bg, fg := badgePair(o.Color, o.Variant)
	dot := text == "" && o.Icon == ""
	radius := dims.radius
	if dot {
		radius = dims.min / 2
	}
	quarter := dims.min / 4
	attrs := []s.Attr{
		s.Position(s.Absolute), s.Radius(radius), s.BorderWidth(1), s.BorderColor(Background), s.Background(bg),
		s.Align(s.Center), s.Justify(s.Center), s.Gap(2),
	}
	switch o.Placement {
	case "top-left":
		attrs = append(attrs, s.Top(-quarter), s.Left(-quarter))
	case "bottom-right":
		attrs = append(attrs, s.Bottom(-quarter), s.Right(-quarter))
	case "bottom-left":
		attrs = append(attrs, s.Bottom(-quarter), s.Left(-quarter))
	default: // top-right
		attrs = append(attrs, s.Top(-quarter), s.Right(-quarter))
	}
	if dot {
		attrs = append(attrs, s.Width(dims.min), s.Height(dims.min))
	} else {
		attrs = append(attrs, s.MinWidth(dims.min), s.MinHeight(dims.min), s.PaddingLeft(2), s.PaddingRight(2))
	}
	ui.Row().Style(s.Of(attrs...)).Children(func() {
		if o.Icon != "" {
			IconDyn(o.Icon, dims.font, fg, 1.75)
		} else if !dot {
			ui.Text(text).Style(s.FontSize(dims.font), s.FontWeight(s.Medium), s.LineHeight(dims.line/dims.font), s.TextColor(fg))
		}
	})
}

// --- Avatar ---

var avatarSizes = map[string]float32{"sm": 32, "md": 40, "lg": 48}
var avatarFonts = map[string]float32{"sm": 12, "md": 14, "lg": 16}

func avatarFg(color string) func() s.Color {
	switch color {
	case "accent":
		return AccentSoftFg
	case "success":
		return SuccessSoftFg
	case "warning":
		return WarningSoftFg
	case "danger":
		return DangerSoftFg
	}
	return Foreground
}

func avatarSoftBg(color string) func() s.Color {
	switch color {
	case "accent":
		return AccentSoft
	case "success":
		return SuccessSoft
	case "warning":
		return WarningSoft
	case "danger":
		return DangerSoft
	}
	return DefaultSoft
}

// Avatar 复刻旧 Avatar：圆形、defaultBg 满幅 fallback（文字或图标）、soft 变体软底。
func Avatar(text string, o AvatarOpts) {
	size := o.SizePx
	font := o.FontPx
	if size == 0 {
		size = avatarSizes[o.Size]
		if size == 0 {
			size = 40
		}
	}
	if font == 0 {
		font = avatarFonts[o.Size]
		if font == 0 {
			if size <= 20 {
				font = 12
			} else {
				font = 14
			}
		}
	}
	radius := o.Radius
	if radius == 0 {
		radius = size / 2
	}
	bg := DefaultBg
	if o.Soft {
		bg = avatarSoftBg(o.Color)
	}
	attrs := []s.Attr{
		s.Width(size), s.Height(size), s.Radius(radius), s.Background(bg),
		s.Align(s.Center), s.Justify(s.Center),
	}
	if o.Ring {
		attrs = append(attrs, s.BorderWidth(2), s.BorderColor(Background))
	}
	ui.Box().Style(s.Of(attrs...)).Children(func() {
		if o.Icon != "" {
			IconDyn(o.Icon, font, avatarFg(o.Color), 1.75)
		} else if text != "" {
			ui.Text(text).Style(s.FontSize(font), s.FontWeight(s.Medium), s.TextColor(avatarFg(o.Color)))
		}
	})
}

// AvatarOpts 是 Avatar 的可选项。
type AvatarOpts struct {
	Size   string // sm/md/lg
	SizePx float32
	FontPx float32
	Color  string
	Soft   bool
	Icon   string
	Radius float32
	Ring   bool
}

// AvatarGroup 是重叠头像组（负边距 -8、底色缝环近似新月），超出折叠为 +N。
func AvatarGroup(items []AvatarOpts, texts []string, max int) {
	ui.Row().Style(s.Align(s.Center)).Children(func() {
		shown := items
		extra := 0
		if max > 0 && len(items) > max {
			shown = items[:max]
			extra = len(items) - max
		}
		for i, o := range shown {
			neg := float32(0)
			if i > 0 {
				neg = -8
			}
			ui.Box().Style(s.MarginLeft(neg)).Children(func() {
				t := ""
				if i < len(texts) {
					t = texts[i]
				}
				Avatar(t, o)
			})
		}
		if extra > 0 {
			ui.Box().Style(s.MarginLeft(-8)).Children(func() {
				Avatar("+"+itoa(extra), AvatarOpts{Size: "md", Ring: true})
			})
		}
	})
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	neg := n < 0
	if neg {
		n = -n
	}
	var b []byte
	for n > 0 {
		b = append([]byte{byte('0' + n%10)}, b...)
		n /= 10
	}
	if neg {
		return "-" + string(b)
	}
	return string(b)
}

// --- Separator / Surface / Toolbar / Kbd ---

// Separator 是水平 1px 分隔线（separator 色）。
func Separator() {
	ui.Box().Style(s.Height(1), s.Background(SeparatorC), s.Width(s.Fill))
}

// SeparatorVertical 是垂直 1px 分隔线（撑满高）。
func SeparatorVertical() {
	ui.Box().Style(s.Width(1), s.Background(SeparatorC), s.AlignSelf(s.Stretch))
}

// SurfacePanel 是垫底面板（24 圆角、白/次级/三级三档语义底，默认带 surface 影）。
func SurfacePanel(level string, width float32, children func()) {
	var bg func() s.Color
	switch level {
	case "secondary":
		bg = SurfaceSecondary
	case "tertiary":
		bg = SurfaceTertiary
	default:
		bg = Surface
	}
	attrs := []s.Attr{s.Padding(16), s.Radius(24), s.Background(bg)}
	if level != "secondary" && level != "tertiary" {
		attrs = append(attrs, s.Shadow(ShadowSurface))
	}
	if width > 0 {
		attrs = append(attrs, s.Width(width))
	}
	ui.Column().Style(s.Of(attrs...)).Children(children)
}

// Toolbar 是紧凑工具栏行（白底描边、圆角 12、内边距 4/6、组距 2）。
func Toolbar(children func()) {
	ui.Row().Style(s.Align(s.Center), s.Gap(2), s.Background(Surface), s.BorderWidth(1), s.BorderColor(SurfaceSeparator), s.Radius(12), s.PaddingLeft(6), s.PaddingRight(6), s.PaddingTop(4), s.PaddingBottom(4), s.Shadow(ShadowSurface), s.AlignSelf(s.Start)).Children(children)
}

// Kbd 是键帽（24 高、圆角 8、default 底、muted 14/500）。
func Kbd(text string, light bool) {
	bg := DefaultBg
	if light {
		bg = transparent
	}
	ui.Box().Style(s.Height(24), s.Radius(8), s.PaddingLeft(8), s.PaddingRight(8), s.Background(bg), s.Align(s.Center), s.Justify(s.Center), s.AlignSelf(s.Start)).Children(func() {
		ui.Text(text).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(Muted))
	})
}

// --- Typography helpers ---

func TextDisplay(text string) {
	ui.Text(text).Style(s.FontSize(30), s.LineHeight(36.0/30), s.FontWeight(s.Semibold), s.TextColor(Foreground))
}

func TextTitle(text string) {
	ui.Text(text).Style(s.FontSize(24), s.LineHeight(32.0/24), s.FontWeight(s.Semibold), s.TextColor(Foreground))
}

func TextHeading(text string) {
	ui.Text(text).Style(s.FontSize(16), s.LineHeight(24.0/16), s.FontWeight(s.Semibold), s.TextColor(Foreground))
}

func TextBody(text string) {
	ui.Text(text).Style(s.FontSize(14), s.LineHeight(20.0/14), s.TextColor(Foreground))
}

func TextMuted(text string) {
	ui.Text(text).Style(s.FontSize(14), s.LineHeight(20.0/14), s.TextColor(Muted))
}

func TextCaption(text string) {
	ui.Text(text).Style(s.FontSize(12), s.LineHeight(16.0/12), s.TextColor(Muted))
}

// --- Table ---

// Table 是基础表格（灰底容器圆角 20 + 白卡表体圆角 16；表头 12 medium muted，单元格 px16 py12）。
func Table(headers []string, rows [][]string) {
	ui.Box().Style(s.Radius(20), s.Background(SurfaceSecondary), s.Padding(6), s.Width(s.Fill)).Children(func() {
		ui.Column().Style(s.Radius(16), s.Background(Surface), s.Width(s.Fill)).Children(func() {
			ui.Row().Style(s.Width(s.Fill)).Children(func() {
				for i, h := range headers {
					if i > 0 {
						ui.Box().Style(s.Width(1), s.Height(16), s.Background(SeparatorC), s.AlignSelf(s.Center))
					}
					ui.Box().Style(s.Grow(1), s.PaddingLeft(16), s.PaddingRight(16), s.PaddingTop(12), s.PaddingBottom(12)).Children(func() {
						ui.Text(h).Style(s.FontSize(12), s.FontWeight(s.Medium), s.TextColor(Muted))
					})
				}
			})
			for _, row := range rows {
				ui.Box().Style(s.Height(1), s.Background(SurfaceSeparator), s.Width(s.Fill))
				ui.Row().Style(s.Width(s.Fill)).Children(func() {
					for _, cell := range row {
						ui.Box().Style(s.Grow(1), s.MinWidth(0), s.PaddingLeft(16), s.PaddingRight(16), s.PaddingTop(12), s.PaddingBottom(12)).Children(func() {
							ui.Text(cell).Style(s.FontSize(14), s.TextColor(Foreground), s.MaxLines(2))
						})
					}
				})
			}
		})
	})
}
