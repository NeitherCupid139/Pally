package kit

// [INPUT]: 规格对照旧 kit-stamp-stack.tsx（StampStack 三枚扇形叠卡）与 kit-map.tsx（MapView 标记/平移；底图为离线示意街区网格，真实瓦片需网络放行）
// [OUTPUT]: 提供 StampItem/DefaultStamps/StampView/StampStack 与 MapMarker/MapView
// [POS]: gallery/kit 的交互族补充：邮票为齿孔画布 + 内容层，地图为画布街区 + 标记点选
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// StampItem 是邮票叠卡的一枚（序号/发行号/ variants + 扇形角位）。
type StampItem struct {
	Serial   string
	Issued   string
	Title    string
	Variant  string // emblem / manifesto / replay
	Verified bool
	Angle    float32
	OffX     float32
	OffY     float32
}

// DefaultStamps 是默认三枚邮票（旧 DEFAULT_STAMPS 同序，扇角 -13.5/-4.2/+7.2）。
var DefaultStamps = []StampItem{
	{Serial: "RL-2026-003", Issued: "003", Title: "Replay Mark", Variant: "emblem", Verified: true, Angle: -13.5, OffX: -74, OffY: 36},
	{Serial: "RL-2026-002", Issued: "002", Title: "Your data\nstays yours.", Variant: "manifesto", Verified: true, Angle: -4.2, OffX: -18, OffY: -6},
	{Serial: "RL-2026-001", Issued: "001", Title: "Replay", Variant: "replay", Verified: true, Angle: 7.2, OffX: 66, OffY: -10},
}

var spectrumBands = []struct {
	color  string
	weight float64
}{
	{"#1D4D8F", 2.2}, {"#367CC4", 2.0}, {"#68B5EA", 2.6}, {"#9CD4F7", 1.6}, {"#58A6DE", 2.1},
	{"#4C6A2A", 1.8}, {"#6A8A36", 2.8}, {"#88A84B", 2.2}, {"#5C7632", 2.1}, {"#7B7D80", 1.9},
	{"#9EA0A3", 2.6}, {"#B8BABE", 2.1}, {"#8E9094", 2.3}, {"#E6C72E", 1.1}, {"#F2DC5D", 0.7},
	{"#4D9CE0", 1.7}, {"#7EC0F2", 1.4}, {"#4F6C2B", 2.4}, {"#72943C", 2.6}, {"#3F5822", 1.9},
}

func stampPaper(p *ui.Painter, w, h float32) {
	hole := s.Hex("#F5F5F5")
	if Dark.Peek() {
		hole = s.Hex("#0A0A0A")
	}
	p.FillRadii(ui.Rect{X: 0, Y: 0, W: w, H: h}, [4]float32{6, 6, 6, 6}, s.Hex("#FFFFFF"))
	// 齿孔：沿四边等距圆孔（画布色描边近似撕口）。
	for x := float32(7); x < w-4; x += 13 {
		p.FillPath((&ui.Path{}).Circle(x, 0, 4.5), hole)
		p.FillPath((&ui.Path{}).Circle(x, h, 4.5), hole)
	}
	for y := float32(7); y < h-4; y += 13 {
		p.FillPath((&ui.Path{}).Circle(0, y, 4.5), hole)
		p.FillPath((&ui.Path{}).Circle(w, y, 4.5), hole)
	}
	// 底边频谱竖条（内缩 10）。
	total := 0.0
	for _, b := range spectrumBands {
		total += b.weight
	}
	cx := float32(10)
	bw0 := w - 20
	by := h - 24
	for _, b := range spectrumBands {
		bwid := float32(b.weight/total) * bw0
		p.Fill(ui.Rect{X: cx, Y: by, W: bwid + 0.6, H: 10}, s.Hex(b.color), 0)
		cx += bwid
	}
}

func stampMotif(item StampItem) {
	ink := s.Hex("#18181B")
	blue := s.Hex("#1D4D8F")
	switch item.Variant {
	case "replay":
		ui.Column().Style(s.Align(s.Center), s.Gap(4)).Children(func() {
			Icon("play", 42, blue, 1.75)
			ui.Text("Replay").Style(s.FontSize(15), s.FontWeight(s.Semibold), s.TextColor(ink))
		})
	case "manifesto":
		ui.Text(item.Title).Style(s.FontSize(14), s.LineHeight(19.0/14), s.TextColor(ink))
	default: // emblem
		ui.Column().Style(s.Align(s.Center), s.Gap(6)).Children(func() {
			ui.Box().Style(s.Width(54), s.Height(54), s.Radius(27), s.BorderWidth(2), s.BorderColor(blue), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
				Icon("zap", 26, blue, 1.75)
			})
			ui.Text(item.Title).Style(s.FontSize(11), s.FontWeight(s.Medium), s.TextColor(ink))
		})
	}
}

// StampView 是一枚邮票（齿孔纸面 + 序号/徽记/发行号；点击回调 onTap，可空）。
func StampView(item StampItem, w, h float32, onTap func()) {
	ui.Box().Style(s.Width(w), s.Height(h), s.Position(s.Relative)).Children(func() {
		bg := ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(w), s.Height(h))
		bg.Draw(func(p *ui.Painter, r ui.Rect) { stampPaper(p, w, h) })
		ui.Column().Style(s.Width(w), s.Height(h), s.Padding(12), s.Align(s.Start)).Children(func() {
			ui.Row().Style(s.Width(s.Fill), s.Align(s.Center), s.Justify(s.SpaceBetween)).Children(func() {
				ui.Text(item.Serial).Style(s.FontSize(9), s.TextColor(s.Hex("#52525B")))
				if item.Verified {
					IconDyn("circle-check", 12, Success, 1.75)
				}
			})
			ui.Box().Style(s.Height(14))
			ui.Box().Style(s.Width(s.Fill), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
				stampMotif(item)
			})
			ui.Box().Style(s.Grow(1))
			ui.Row().Style(s.Width(s.Fill), s.Align(s.Center), s.Justify(s.SpaceBetween), s.PaddingBottom(12)).Children(func() {
				ui.Text("ISSUED/"+item.Issued).Style(s.FontSize(8), s.TextColor(s.Hex("#71717A")))
				ui.Text(item.Serial+" // V1.0").Style(s.FontSize(8), s.TextColor(s.Hex("#71717A")))
			})
		})
		if onTap != nil {
			ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(w), s.Height(h)).OnClick(onTap)
		}
	})
}

// StampStack 是扇形叠卡（三枚以各自角位叠放，点击回调 onInspect）。
func StampStack(stamps []StampItem, onInspect func(StampItem)) {
	const stampW, stampH = 150.0, 190.0
	const stageW, stageH = 560.0, 250.0
	ui.Box().Style(s.Width(stageW), s.Height(stageH), s.Position(s.Relative)).Children(func() {
		for _, st := range stamps {
			item := st
			ui.Box().Style(
				s.Position(s.Absolute),
				s.Left((stageW-stampW)/2+item.OffX), s.Top((stageH-stampH)/2+item.OffY),
				s.Rotate(item.Angle),
			).Children(func() {
				StampView(item, stampW, stampH, func() {
					if onInspect != nil {
						onInspect(item)
					}
				})
			})
		}
	})
}

// --- MapView（离线示意底图）---

// MapMarker 是地图标记（世界坐标为 0..1 相对位置，Note 为选中时读数）。
type MapMarker struct {
	ID    string
	Title string
	X, Y  float64
	Color string
	Note  string
}

const mapWorldW = 1400.0
const mapWorldH = 900.0

func clampF(v, lo, hi float64) float64 {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

// MapView 是离线地图（街区网格画布 + 标记点选 + 拖拽平移；selected 为选中标记 id 信号）。
func MapView(markers []MapMarker, selected *ui.Signal[string], w, h float32) {
	offX := ui.NewSignal((mapWorldW - float64(w)) / 2)
	offY := ui.NewSignal((mapWorldH - float64(h)) / 2)
	var dragStartX, dragStartY, offStartX, offStartY float32
	dragging := false
	screenPt := func(m MapMarker) (float32, float32) {
		return float32(m.X*mapWorldW) - float32(offX.Peek()), float32(m.Y*mapWorldH) - float32(offY.Peek())
	}
	el := ui.Box().Style(s.Width(w), s.Height(h), s.Radius(16))
	el.OnPointer(func(ev ui.PointerEvent) {
		switch ev.Kind {
		case ui.PointerPress:
			// 先测标记命中，命中则选中不拖拽。
			for _, m := range markers {
				mx, my := screenPt(m)
				dx, dy := ev.X-mx, ev.Y-my
				if dx*dx+dy*dy < 18*18 {
					selected.Set(m.ID)
					return
				}
			}
			dragging = true
			dragStartX, dragStartY = ev.X, ev.Y
			offStartX, offStartY = float32(offX.Peek()), float32(offY.Peek())
		case ui.PointerMove:
			if dragging && ev.Pressure > 0 {
				offX.Set(clampF(float64(offStartX-(ev.X-dragStartX)), 0, mapWorldW-float64(w)))
				offY.Set(clampF(float64(offStartY-(ev.Y-dragStartY)), 0, mapWorldH-float64(h)))
			}
		case ui.PointerRelease:
			dragging = false
		}
	})
	el.Draw(func(p *ui.Painter, r ui.Rect) {
		ox, oy := float32(offX.Peek()), float32(offY.Peek())
		paper := s.Hex("#EFEDE6")
		road := s.Hex("#FFFFFF")
		minor := s.Hex("#DDD9CE")
		park := s.Hex("#B9D9A8")
		river := s.Hex("#A9C9E8")
		if Dark.Peek() {
			paper = s.Hex("#1C1C1C")
			road = s.Hex("#2C2C2C")
			minor = s.Hex("#262626")
			park = s.Hex("#2E4A2A")
			river = s.Hex("#2A4A6B")
		}
		p.Fill(ui.Rect{X: 0, Y: 0, W: w, H: h}, paper, 16)
		toScreen := func(wx, wy float32) (float32, float32) { return wx - ox, wy - oy }
		// 街区小路网格（70 世界单位一格，随平移滚动）。
		startX := float32(int(ox/70) * 70)
		startY := float32(int(oy/70) * 70)
		for gx := startX; gx < ox+w+70; gx += 70 {
			sx, _ := toScreen(gx, 0)
			p.Line(sx, 0, sx, h, 4, minor)
		}
		for gy := startY; gy < oy+h+70; gy += 70 {
			_, sy := toScreen(0, gy)
			p.Line(0, sy, w, sy, 4, minor)
		}
		// 主干道（140 网格，白带）。
		for gx := float32(int(ox/140)*140 + 140); gx < ox+w+140; gx += 140 {
			sx, _ := toScreen(gx, 0)
			p.Line(sx, 0, sx, h, 10, road)
		}
		for gy := float32(int(oy/140)*140 + 140); gy < oy+h+140; gy += 140 {
			_, sy := toScreen(0, gy)
			p.Line(0, sy, w, sy, 10, road)
		}
		// 公园块。
		for _, pk := range [][4]float32{{120, 90, 260, 150}, {900, 500, 320, 190}, {500, 120, 180, 120}, {180, 560, 220, 160}} {
			sx, sy := toScreen(pk[0], pk[1])
			p.FillRadii(ui.Rect{X: sx, Y: sy, W: pk[2], H: pk[3]}, [4]float32{14, 14, 14, 14}, park)
		}
		// 河道（折线宽带）。
		riverPts := [][2]float32{{0, 300}, {300, 370}, {650, 330}, {1000, 430}, {1400, 380}}
		rp := &ui.Path{}
		for i, q := range riverPts {
			sx, sy := toScreen(q[0], q[1])
			if i == 0 {
				rp.MoveTo(sx, sy)
			} else {
				rp.LineTo(sx, sy)
			}
		}
		p.StrokePath(rp.Cap(ui.RoundCap), 24, river)
		// 路线（首尾标记虚线）。
		if len(markers) >= 2 {
			ax, ay := screenPt(markers[0])
			bx, by := screenPt(markers[1])
			route := (&ui.Path{}).MoveTo(ax, ay).LineTo(bx, by)
			p.StrokePath(route.Dash(0, 6, 6), 3, s.Hex("#18181B"))
		}
		// 标记钉。
		sel := selected.Peek()
		for _, m := range markers {
			mx, my := screenPt(m)
			if mx < -30 || my < -30 || mx > w+30 || my > h+30 {
				continue
			}
			col := s.Hex(m.Color)
			if m.ID == sel {
				p.StrokePath((&ui.Path{}).Circle(mx, my, 15), 2, col)
			}
			p.FillPath((&ui.Path{}).Circle(mx, my, 9), col)
			p.FillPath((&ui.Path{}).Circle(mx, my, 3.5), s.Hex("#FFFFFF"))
			pin := (&ui.Path{}).MoveTo(mx-6, my+7).LineTo(mx+6, my+7).LineTo(mx, my+17).Close()
			p.FillPath(pin, col)
		}
	})
	ui.Effect(func() {
		offX.Get()
		offY.Get()
		selected.Get()
		el.Repaint()
	})
}
