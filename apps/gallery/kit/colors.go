package kit

// [INPUT]: 规格对照旧 kit-colors.tsx（ColorArea/ColorSlider/ColorSwatch/ColorPicker；HSV 三元组驱动）
// [OUTPUT]: 提供 HsvToHex/HexToHsv/NormalizeHex、ColorSwatch/ColorSwatchGroup、ColorArea、ColorSlider 与 ColorPickerPanel
// [POS]: gallery/kit 的颜色族；色域与色带为 Canvas 自绘（渐变两层 + 拇指），指针按元素内坐标取数
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"math"
	"strconv"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// SwatchColors 是色板候选色（旧 SWATCH_COLORS 同序）。
var SwatchColors = []string{
	"#ff383c", "#f5a524", "#17c964", "#0485f7",
	"#71717a", "#18181b", "#a78bfa", "#f472b6",
}

// hueRampStops 是色相带停靠点（0°…360°，首尾同色绕回）。
var hueRampStops = []ui.GradientStop{
	{Color: s.Hex("#ff0000"), At: 0},
	{Color: s.Hex("#ffff00"), At: 1.0 / 6},
	{Color: s.Hex("#00ff00"), At: 2.0 / 6},
	{Color: s.Hex("#00ffff"), At: 3.0 / 6},
	{Color: s.Hex("#0000ff"), At: 4.0 / 6},
	{Color: s.Hex("#ff00ff"), At: 5.0 / 6},
	{Color: s.Hex("#ff0000"), At: 1},
}

const colorThumb = 16.0

func clamp01f(x float64) float64 {
	if x < 0 {
		return 0
	}
	if x > 1 {
		return 1
	}
	return x
}

// HsvToHex 是 HSV → `#rrggbb`（全小写；hue 取模 360，sat/val 夹 0..1）。
func HsvToHex(h, sHue, v float64) string {
	sat := clamp01f(sHue)
	val := clamp01f(v)
	c := val * sat
	hh := math.Mod(math.Mod(h, 360)+360, 360) / 60
	x := c * (1 - math.Abs(math.Mod(hh, 2)-1))
	m := val - c
	var r, g, b float64
	switch int(math.Floor(hh)) % 6 {
	case 0:
		r, g, b = c, x, 0
	case 1:
		r, g, b = x, c, 0
	case 2:
		r, g, b = 0, c, x
	case 3:
		r, g, b = 0, x, c
	case 4:
		r, g, b = x, 0, c
	default:
		r, g, b = c, 0, x
	}
	to := func(n float64) string {
		return stringsTwo(int(math.Round((n + m) * 255)))
	}
	return "#" + to(r) + to(g) + to(b)
}

func stringsTwo(n int) string {
	h := strconv.FormatInt(int64(n), 16)
	if len(h) == 1 {
		h = "0" + h
	}
	return h
}

// HexToHsv 是 `#rrggbb` → HSV（色板反解用）。
func HexToHsv(hex string) (h, sHue, v float64) {
	body := strings.TrimPrefix(strings.TrimSpace(hex), "#")
	n, err := strconv.ParseInt(body, 16, 32)
	if err != nil || len(body) != 6 {
		return 0, 0, 0
	}
	r := float64((n>>16)&255) / 255
	g := float64((n>>8)&255) / 255
	b := float64(n&255) / 255
	max := math.Max(r, math.Max(g, b))
	d := max - math.Min(r, math.Min(g, b))
	h = 0
	if d > 0 {
		switch max {
		case r:
			h = 60 * math.Mod((g-b)/d, 6)
		case g:
			h = 60 * ((b-r)/d + 2)
		default:
			h = 60 * ((r-g)/d + 4)
		}
	}
	h = math.Mod(math.Mod(h, 360)+360, 360)
	sHue = 0
	if max != 0 {
		sHue = d / max
	}
	return h, sHue, max
}

// NormalizeHex 规范输入色值（补 `#`，支持 3 / 6 位）；非法返回空串。
func NormalizeHex(raw string) string {
	body := strings.TrimPrefix(strings.TrimSpace(raw), "#")
	if len(body) == 6 {
		if _, err := strconv.ParseInt(body, 16, 32); err == nil {
			return "#" + strings.ToLower(body)
		}
	}
	if len(body) == 3 {
		if _, err := strconv.ParseInt(body, 16, 32); err == nil {
			out := ""
			for _, ch := range body {
				out += string(ch) + string(ch)
			}
			return "#" + strings.ToLower(out)
		}
	}
	return ""
}

func swatchBox(size string) float32 {
	switch size {
	case "sm":
		return 16
	case "lg":
		return 36
	default:
		return 32
	}
}

func swatchDot(color string, box float32, selected func() bool, onPress func()) {
	ring := box + 8
	ui.Button("").Label(color).Style(
		s.Width(ring), s.Height(ring), s.Padding(0), s.BorderWidth(0),
		s.Background(transparent()), s.Align(s.Center), s.Justify(s.Center),
	).OnClick(func() {
		if onPress != nil {
			onPress()
		}
	}).Children(func() {
		ui.Box().Style(
			s.Width(ring), s.Height(ring), s.Radius(ring/2),
			s.BorderWidth(2),
			s.BorderColor(func() s.Color {
				if selected != nil && selected() {
					return Foreground()
				}
				return transparent()
			}),
			s.Align(s.Center), s.Justify(s.Center),
		).Children(func() {
			ui.Box().Style(s.Width(box), s.Height(box), s.Radius(box/2), s.Background(s.Hex(color)))
		})
	})
}

// ColorSwatch 是单枚圆片（size：sm 16 / md 32 / lg 36；selected 时外环）。
func ColorSwatch(color, size string, selected bool, onPress func()) {
	swatchDot(color, swatchBox(size), func() bool { return selected }, onPress)
}

// ColorSwatchGroup 是一组可单选圆片（value 读当前选中色值动态判定）。
func ColorSwatchGroup(colors []string, value func() string, size string, onSelect func(string)) {
	box := swatchBox(size)
	ui.Row().Style(s.Gap(4), s.Wrap(true), s.Align(s.Center)).Children(func() {
		for _, c := range colors {
			col := c
			swatchDot(col, box, func() bool { return value != nil && value() == col }, func() {
				if onSelect != nil {
					onSelect(col)
				}
			})
		}
	})
}

func colorPointerPick(ev ui.PointerEvent, fn func(x, y float32)) {
	if ev.Kind == ui.PointerPress || (ev.Kind == ui.PointerMove && ev.Pressure > 0) {
		fn(ev.X, ev.Y)
	}
}

// ColorArea 是方形色域（224，圆角 16）：横向白→hue × 纵向透明→黑，
// 拖拽改 sat（横）与 val（纵，顶为亮）；hue 由信号读数驱动底色渐变。
func ColorArea(hue, sat, val *ui.Signal[float64], size float32) {
	if size == 0 {
		size = 224
	}
	span := float64(size - colorThumb)
	pick := func(x, y float32) {
		pad := colorThumb / 2
		sat.Set(clamp01f((float64(x) - pad) / span))
		val.Set(clamp01f(1 - (float64(y)-pad)/span))
	}
	el := ui.Box().Style(s.Width(size), s.Height(size))
	el.OnPointer(func(ev ui.PointerEvent) { colorPointerPick(ev, pick) })
	el.Draw(func(p *ui.Painter, r ui.Rect) {
		hueCol := s.Hex(HsvToHex(hue.Peek(), 1, 1))
		p.FillGradient(r, ui.LinearGradient{From: s.Hex("#ffffff"), To: hueCol, Angle: 90}, 16)
		p.FillGradient(r, ui.LinearGradient{
			From: rgba(0, 0, 0, 0), To: s.Hex("#000000"), Angle: 180,
		}, 16)
		cx := float32(colorThumb/2 + sat.Peek()*span)
		cy := float32(colorThumb/2 + (1-val.Peek())*span)
		thumb := (&ui.Path{}).Circle(cx, cy, colorThumb/2)
		p.FillPath(thumb, s.Hex(HsvToHex(hue.Peek(), sat.Peek(), val.Peek())))
		p.StrokePath(thumb, 3, s.Hex("#ffffff"))
	})
	ui.Effect(func() {
		hue.Get()
		sat.Get()
		val.Get()
		el.Repaint()
	})
}

// ColorSlider 是色相带（横长 224 / 纵长 160，高 20 圆角 16；value 为 0..1 位置）。
func ColorSlider(value *ui.Signal[float64], vertical bool, extent float32) {
	length := extent
	if length == 0 {
		if vertical {
			length = 160
		} else {
			length = 224
		}
	}
	span := float64(length - colorThumb)
	pick := func(x, y float32) {
		pad := colorThumb / 2
		var frac float64
		if vertical {
			frac = (float64(length) - float64(y) - pad) / span
		} else {
			frac = (float64(x) - pad) / span
		}
		value.Set(clamp01f(frac))
	}
	trackW, trackH := length, float32(20)
	angle := float32(90)
	if vertical {
		trackW, trackH = 20, length
		angle = 0
	}
	el := ui.Box().Style(s.Width(trackW), s.Height(trackH))
	el.OnPointer(func(ev ui.PointerEvent) { colorPointerPick(ev, pick) })
	el.Draw(func(p *ui.Painter, r ui.Rect) {
		p.FillGradient(r, ui.LinearGradient{Stops: hueRampStops, Angle: angle}, 16)
		frac := clamp01f(value.Peek())
		var cx, cy float32
		if vertical {
			cx = 10
			cy = float32(colorThumb/2 + (1-frac)*span)
		} else {
			cx = float32(colorThumb/2 + frac*span)
			cy = 10
		}
		thumb := (&ui.Path{}).Circle(cx, cy, colorThumb/2)
		p.FillPath(thumb, s.Hex(HsvToHex(frac*360, 1, 1)))
		p.StrokePath(thumb, 3, s.Hex("#ffffff"))
	})
	ui.Effect(func() {
		value.Get()
		el.Repaint()
	})
}

// ColorPickerPanel 是取色组合面板（色板 + 色域 + 色带，共用一份 HSV 信号）。
func ColorPickerPanel(hue, sat, val *ui.Signal[float64]) {
	fraction := ui.NewSignal(hue.Peek() / 360)
	syncing := false
	ui.Watch(func() float64 { return hue.Get() }, func(h float64, _ float64) {
		if syncing {
			return
		}
		syncing = true
		fraction.Set(h / 360)
		syncing = false
	})
	ui.Watch(func() float64 { return fraction.Get() }, func(f float64, _ float64) {
		if syncing {
			return
		}
		syncing = true
		hue.Set(f * 360)
		syncing = false
	})
	ui.Column().Style(s.Gap(12), s.Width(224), s.Align(s.Start)).Children(func() {
		ColorSwatchGroup(SwatchColors, func() string { return HsvToHex(hue.Get(), sat.Get(), val.Get()) }, "md", func(c string) {
			h, sv, vv := HexToHsv(c)
			hue.Set(h)
			sat.Set(sv)
			val.Set(vv)
		})
		ColorArea(hue, sat, val, 224)
		ColorSlider(fraction, false, 224)
	})
}
