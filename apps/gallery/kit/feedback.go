package kit

// [INPUT]: 规格对照旧 kit-feedback.tsx（Alert/ProgressBar/ProgressCircle/Skeleton/Spinner）
// [OUTPUT]: 提供 Alert、ProgressBar、ProgressCircle、Skeleton 与 Spinner
// [POS]: gallery/kit 的反馈族
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// AlertOpts 是 Alert 的可选项。
type AlertOpts struct {
	Status      string // default/accent/success/warning/danger
	Description string
	Indicator   string
	ActionLabel string
	OnAction    func()
	Closable    bool
	OnClose     func()
	Width       float32
}

func alertPalette(status string) (func() s.Color, string) {
	switch status {
	case "accent":
		return AccentSoftFg, "info"
	case "success":
		return SuccessSoftFg, "circle-check"
	case "warning":
		return WarningSoftFg, "triangle-alert"
	case "danger":
		return DangerSoftFg, "circle-x"
	}
	return Foreground, "info"
}

// Alert 复刻旧 Alert：白底圆角 24、内边距 16/12、指示图标与标题同取软前景色。
func Alert(title string, o AlertOpts) {
	fg, defIcon := alertPalette(o.Status)
	iconName := o.Indicator
	if iconName == "" {
		iconName = defIcon
	}
	width := o.Width
	attrs := []s.Attr{
		s.Align(s.Start), s.Gap(16), s.Radius(24), s.Background(Surface), s.Shadow(ShadowSurface),
		s.PaddingLeft(16), s.PaddingRight(16), s.PaddingTop(12), s.PaddingBottom(12),
		s.AlignSelf(s.Start),
	}
	if width > 0 {
		attrs = append(attrs, s.Width(width))
	} else {
		attrs = append(attrs, s.Width(s.Fill))
	}
	ui.Row().Style(s.Of(attrs...)).Children(func() {
		ui.Box().Style(s.Padding(4)).Children(func() {
			IconDyn(iconName, 16, fg, 1.75)
		})
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text(title).Style(s.FontSize(14), s.LineHeight(24.0/14), s.FontWeight(s.Medium), s.TextColor(fg))
			if o.Description != "" {
				ui.Text(o.Description).Style(s.FontSize(14), s.LineHeight(20.0/14), s.TextColor(Muted))
			}
		})
		if o.ActionLabel != "" {
			variant := 0
			if o.Status == "danger" {
				variant = 5
			}
			StyledButton(o.ActionLabel, BtnOpts{Variant: variant, Size: "sm"}, o.OnAction)
		}
		if o.Closable {
			CloseButton("关闭", o.OnClose)
		}
	})
}

// ProgressBarOpts 是 ProgressBar 的可选项。
type ProgressBarOpts struct {
	Height float32 // 缺省 2
	Color  func() s.Color
}

// ProgressBar 是线性进度条（2 高轨道 + accent 填充；值域 0–1）。
func ProgressBar(valueFn func() float64, o ProgressBarOpts) {
	h := o.Height
	if h == 0 {
		h = 2
	}
	bar := ui.ProgressBar(valueFn)
	attrs := []s.Attr{s.Height(h), s.Radius(999), s.Width(s.Fill), s.Background(DefaultBg)}
	if o.Color != nil {
		attrs = append(attrs, s.TextColor(o.Color))
	}
	bar.Style(s.Of(attrs...))
}

// ProgressCircleOpts 是 ProgressCircle 的可选项。
type ProgressCircleOpts struct {
	Size  float32 // 20/28/36，缺省 28
	Color func() s.Color
	Width float32 // 环宽，缺省 2.5
}

// ProgressCircle 是环形进度（Canvas 弧：底环 + accent 前进弧）。
func ProgressCircle(valueFn func() float64, o ProgressCircleOpts) {
	size := o.Size
	if size == 0 {
		size = 28
	}
	width := o.Width
	if width == 0 {
		width = 2.5
	}
	colorFn := o.Color
	if colorFn == nil {
		colorFn = Accent
	}
	el := ui.Box().Style(s.Width(size), s.Height(size))
	el.Draw(func(p *ui.Painter, r ui.Rect) {
		cx, cy := r.W/2, r.H/2
		rad := (size - width) / 2
		bgPath := (&ui.Path{}).Circle(cx, cy, rad)
		bgCol := s.Hex("#EBEBEC")
		if Dark.Peek() {
			bgCol = s.Hex("#262626")
		}
		p.StrokePath(bgPath, width, bgCol)
		frac := valueFn()
		if frac > 0 {
			if frac > 1 {
				frac = 1
			}
			arc := (&ui.Path{}).Circle(cx, cy, rad).Trim(0, float32(frac))
			p.StrokePath(arc, width, colorFn())
		}
	})
	ui.Effect(func() {
		_ = valueFn()
		el.Repaint()
	})
}

// Skeleton 是骨架块（surface-tertiary 70% 填充）。
func Skeleton(width, height, radius float32) {
	if radius == 0 {
		radius = 4
	}
	ui.Box().Style(s.Width(width), s.Height(height), s.Radius(radius), s.Background(func() s.Color {
		if Dark.Get() {
			return rgba(38, 38, 38, 0.7)
		}
		return rgba(234, 234, 235, 0.7)
	}))
}

// SkeletonText 是多行骨架（行高 12、行距 8，末行半宽）。
func SkeletonText(lines int, width float32) {
	ui.Column().Style(s.Gap(8), s.Width(width)).Children(func() {
		for i := 0; i < lines; i++ {
			w := width
			if i == lines-1 && lines > 1 {
				w = width * 0.55
			}
			Skeleton(w, 12, 6)
		}
	})
}

// Spinner 是加载指示（原生 Spinner 套尺寸与颜色）。
func Spinner(size float32, colorFn func() s.Color) {
	if size == 0 {
		size = 16
	}
	sp := ui.Spinner()
	attrs := []s.Attr{s.Width(size), s.Height(size)}
	if colorFn != nil {
		attrs = append(attrs, s.TextColor(colorFn))
	}
	sp.Style(s.Of(attrs...))
}

// Track 是 Meter/ProgressBar 公共条（标签行 + 填充条；颜色五档）。
func Track(value float64, label string, showValue bool, colorName string, indeterminate bool) {
	colors := map[string]func() s.Color{
		"default": Foreground, "accent": Accent, "success": Success, "warning": Warning, "danger": Danger,
	}
	col := colors[colorName]
	if col == nil {
		col = Accent
	}
	ui.Column().Style(s.Gap(4), s.Width(s.Fill)).Children(func() {
		if label != "" || showValue {
			ui.Row().Style(s.Justify(s.SpaceBetween), s.Width(s.Fill)).Children(func() {
				if label != "" {
					ui.Text(label).Style(s.FontSize(14), s.TextColor(Foreground))
				}
				if showValue {
					ui.Text(fmtPercent(value)).Style(s.FontSize(12), s.TextColor(Muted))
				}
			})
		}
		v := value
		if indeterminate {
			v = 0.4
		}
		bar := ui.ProgressBar(func() float64 { return v })
		bar.Style(s.Height(8), s.Radius(999), s.Width(s.Fill), s.Background(DefaultBg), s.TextColor(col))
	})
}

func fmtPercent(v float64) string {
	p := int(v*100 + 0.5)
	return itoaSmall(p) + "%"
}

func itoaSmall(n int) string {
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
