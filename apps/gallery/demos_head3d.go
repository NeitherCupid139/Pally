package main

// [INPUT]: 示例内容对照 gallery 的 AgentHead3DDemo 与 kit/agent-head-characters 十三款物件
// [INPUT]: 十三款物件为 Canvas 几何等效形（旧为 2.5D 棚拍渐变体），不涉 360° 旋转
// [OUTPUT]: 提供 AgentHead3D 示例（角色 × 状态双选择器 + 呼吸微动）
// [POS]: 画廊控件分区的活示例
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"math"
	"time"

	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// --- AgentHead3D ---

var headCharacters = []struct{ ID, Label string }{
	{"plant", "盆栽"}, {"book", "书本"}, {"mug", "咖啡杯"}, {"bulb", "灯泡"}, {"cactus", "仙人掌"},
	{"camera", "相机"}, {"alarm", "闹钟"}, {"rocket", "火箭"}, {"headphones", "耳机"}, {"console", "掌机"},
	{"trophy", "奖杯"}, {"apple", "苹果"}, {"tv", "小电视"},
}

func headEllipse(p *ui.Painter, cx, cy, rx, ry float32, col s.Color) {
	path := &ui.Path{}
	for i := 0; i <= 20; i++ {
		a := float64(i) * 2 * math.Pi / 20
		x := cx + rx*float32(math.Cos(a))
		y := cy + ry*float32(math.Sin(a))
		if i == 0 {
			path.MoveTo(x, y)
		} else {
			path.LineTo(x, y)
		}
	}
	p.FillPath(path.Close(), col)
}

func drawHeadMotif(p *ui.Painter, size float32, id string, breath float64, state string) {
	u := size / 100
	cx, cy := size/2, size/2
	b := float32(1 + breath*0.03)
	X := func(v float64) float32 { return cx + (float32(v)*u-cx)*b }
	Y := func(v float64) float32 { return cy + (float32(v)*u-cy)*b }
	W := func(v float64) float32 { return float32(v) * u * b }
	rr := func(x, y, w, h, r float64, col string) {
		p.FillRadii(ui.Rect{X: X(x), Y: Y(y), W: W(w), H: W(h)}, [4]float32{W(r), W(r), W(r), W(r)}, s.Hex(col))
	}
	circ := func(x, y, r float64, col string) {
		p.FillPath((&ui.Path{}).Circle(X(x), Y(y), W(r)), s.Hex(col))
	}
	poly := func(pts [][2]float64, col s.Color) {
		path := &ui.Path{}
		for i, q := range pts {
			if i == 0 {
				path.MoveTo(X(q[0]), Y(q[1]))
			} else {
				path.LineTo(X(q[0]), Y(q[1]))
			}
		}
		p.FillPath(path.Close(), col)
	}
	switch id {
	case "plant":
		poly([][2]float64{{38, 64}, {62, 64}, {58, 84}, {42, 84}}, s.Hex("#C96F4A"))
		rr(36, 58, 28, 8, 3, "#A8552F")
		headEllipse(p, X(38), Y(34), W(11), W(17), s.Hex("#3FA34D"))
		headEllipse(p, X(58), Y(30), W(10), W(15), s.Hex("#57B368"))
		headEllipse(p, X(50), Y(24), W(11), W(18), s.Hex("#2E7D46"))
	case "book":
		rr(32, 22, 38, 56, 5, "#7C5CD6")
		rr(32, 22, 9, 56, 4, "#5F43B0")
		for i, y := range []float64{36, 46, 56} {
			rr(47, y, 17, 3, 1.5, "#FFFFFF")
			_ = i
		}
	case "mug":
		rr(30, 36, 36, 36, 7, "#2A9D8F")
		rr(30, 36, 36, 12, 6, "#21867A")
		headEllipse(p, X(48), Y(38), W(15), W(4), s.Hex("#6F4E37"))
		handle := (&ui.Path{}).MoveTo(X(66), Y(46)).QuadTo(X(78), Y(54), X(66), Y(64))
		p.StrokePath(handle, W(5), s.Hex("#21867A"))
		for i, sx := range []float64{42, 52} {
			steam := (&ui.Path{}).MoveTo(X(sx), Y(30)).QuadTo(X(sx-4), Y(22), X(sx), Y(14))
			_ = i
			p.StrokePath(steam, W(2.5), s.RGBA(42, 157, 143, 0.6))
		}
	case "bulb":
		circ(50, 42, 21, "#FFC53D")
		rr(42, 62, 16, 6, 2, "#8A8D93")
		rr(43, 69, 14, 5, 2, "#6E6E72")
		rr(45, 75, 10, 4, 2, "#8A8D93")
		headEllipse(p, X(43), Y(34), W(5), W(8), s.RGBA(255, 255, 255, 0.75))
	case "cactus":
		rr(45, 20, 13, 42, 6.5, "#3FA34D")
		rr(36, 36, 9, 18, 4.5, "#57B368")
		rr(56, 30, 9, 16, 4.5, "#57B368")
		poly([][2]float64{{40, 64}, {62, 64}, {59, 82}, {43, 82}}, s.Hex("#C96F4A"))
		circ(51, 17, 4, "#F472B6")
	case "camera":
		rr(24, 34, 52, 36, 9, "#2B2B30")
		rr(42, 26, 18, 10, 4, "#3A3A40")
		circ(50, 52, 13, "#FFFFFF")
		circ(50, 52, 9, "#4F46E5")
		circ(68, 42, 3, "#FFB423")
	case "alarm":
		circ(50, 54, 24, "#FF6B4A")
		circ(50, 54, 24, "#E84343")
		circ(50, 54, 19, "#FFF7ED")
		headEllipse(p, X(32), Y(28), W(9), W(6), s.Hex("#FF6B4A"))
		headEllipse(p, X(68), Y(28), W(9), W(6), s.Hex("#FF6B4A"))
		p.StrokePath((&ui.Path{}).MoveTo(X(50), Y(54)).LineTo(X(50), Y(42)), W(3), s.Hex("#1C1C1E"))
		p.StrokePath((&ui.Path{}).MoveTo(X(50), Y(54)).LineTo(X(59), Y(58)), W(3), s.Hex("#1C1C1E"))
	case "rocket":
		poly([][2]float64{{32, 56}, {24, 70}, {36, 66}}, s.Hex("#4F46E5"))
		poly([][2]float64{{68, 56}, {76, 70}, {64, 66}}, s.Hex("#6366F1"))
		body := (&ui.Path{}).
			MoveTo(X(50), Y(14)).
			CubeTo(X(62), Y(28), X(64), Y(48), X(58), Y(64)).
			CubeTo(X(54), Y(70), X(46), Y(70), X(42), Y(64)).
			CubeTo(X(36), Y(48), X(38), Y(28), X(50), Y(14)).
			Close()
		p.FillPath(body, s.Hex("#FF6B4A"))
		circ(50, 40, 9, "#FFFFFF")
		circ(50, 40, 5.5, "#38BDF8")
		poly([][2]float64{{44, 70}, {56, 70}, {50, 84}}, s.Hex("#FFB423"))
	case "headphones":
		band := (&ui.Path{}).MoveTo(X(26), Y(58)).CubeTo(X(26), Y(24), X(74), Y(24), X(74), Y(58))
		p.StrokePath(band.Cap(ui.RoundCap), W(8), s.Hex("#8E5CF6"))
		rr(17, 52, 16, 26, 7, "#7C3AED")
		rr(67, 52, 16, 26, 7, "#7C3AED")
		rr(21, 58, 8, 14, 4, "#FFB423")
		rr(71, 58, 8, 14, 4, "#FFB423")
	case "console":
		rr(20, 38, 60, 28, 14, "#4F46E5")
		p.StrokePath((&ui.Path{}).MoveTo(X(32), Y(48)).LineTo(X(42), Y(48)).MoveTo(X(37), Y(43)).LineTo(X(37), Y(53)), W(3.5), s.Hex("#FFFFFF"))
		circ(60, 48, 3.2, "#FFB423")
		circ(67, 54, 3.2, "#38BDF8")
	case "trophy":
		poly([][2]float64{{34, 22}, {66, 22}, {62, 46}, {38, 46}}, s.Hex("#F5B544"))
		handleL := (&ui.Path{}).MoveTo(X(35), Y(26)).QuadTo(X(24), Y(34), X(36), Y(42))
		p.StrokePath(handleL, W(4), s.Hex("#D9930D"))
		handleR := (&ui.Path{}).MoveTo(X(65), Y(26)).QuadTo(X(76), Y(34), X(64), Y(42))
		p.StrokePath(handleR, W(4), s.Hex("#D9930D"))
		rr(46, 46, 8, 10, 2, "#D9930D")
		rr(38, 56, 24, 6, 3, "#F5B544")
		rr(36, 63, 28, 6, 3, "#D9930D")
	case "apple":
		circ(43, 50, 17, "#E84343")
		circ(58, 50, 17, "#FF5B5B")
		rr(40, 36, 22, 26, 8, "#E84343")
		p.StrokePath((&ui.Path{}).MoveTo(X(50), Y(38)).QuadTo(X(52), Y(28), X(58), Y(24)), W(3), s.Hex("#6F4E37"))
		headEllipse(p, X(60), Y(24), W(8), W(4.5), s.Hex("#3FA34D"))
	case "tv":
		rr(24, 32, 52, 38, 9, "#2B2B30")
		rr(30, 38, 40, 26, 6, "#7FC4FF")
		p.StrokePath((&ui.Path{}).MoveTo(X(50), Y(32)).LineTo(X(36), Y(16)).MoveTo(X(50), Y(32)).LineTo(X(64), Y(16)), W(3), s.Hex("#2B2B30"))
		p.StrokePath((&ui.Path{}).MoveTo(X(42), Y(70)).LineTo(X(58), Y(70)), W(4), s.Hex("#2B2B30"))
	default:
		circ(50, 50, 26, "#ECECF0")
	}
	// 眼睛随状态。
	eyeY := 46.0
	px, py := 0.0, 0.0
	switch state {
	case "thinking":
		px, py = -1.5, -1.5
	case "working":
		px, py = 1.5, 1.2
	case "waiting":
		py = 1
	case "done":
		// 闭眼弧。
		for _, ex := range []float64{42, 58} {
			arc := (&ui.Path{}).MoveTo(X(ex-5), Y(eyeY)).QuadTo(X(ex), Y(eyeY-5), X(ex+5), Y(eyeY))
			p.StrokePath(arc, W(2.2), s.Hex("#1C1C1E"))
		}
		mouth := (&ui.Path{}).MoveTo(X(45), Y(60)).QuadTo(X(50), Y(65), X(55), Y(60))
		p.StrokePath(mouth, W(2.2), s.Hex("#1C1C1E"))
		return
	case "blocked":
		py = 1.5
	}
	for _, ex := range []float64{42, 58} {
		headEllipse(p, X(ex), Y(eyeY), W(5.5), W(6.5), s.Hex("#FFFFFF"))
		circ(ex+px, eyeY+py, 2.4, "#1C1C1E")
	}
	if state == "blocked" {
		p.StrokePath((&ui.Path{}).MoveTo(X(45), Y(61)).LineTo(X(55), Y(61)), W(2.2), s.Hex("#1C1C1E"))
	}
}

func demoAgentHead3D() {
	charIdx := ui.NewSignal(0)
	stateIdx := ui.NewSignal(0)
	animated := ui.NewSignal(true)
	phase := ui.NewSignal(0.0)
	ctx := ui.Current()
	started := false
	ensureTicker := func() {
		if started {
			return
		}
		started = true
		step := 0
		tickEvery(ctx, 100*time.Millisecond, func() {
			if animated.Peek() {
				step++
				phase.Set(float64(step%30) / 30)
			}
		})
	}
	ensureTicker()
	states := kit.AgentFaceStates
	headCanvas := func(size float32) {
		dynCanvas(size, size, func() { phase.Get(); charIdx.Get(); stateIdx.Get(); animated.Get() }, func(p *ui.Painter) {
			id := headCharacters[charIdx.Peek()].ID
			breath := 0.0
			if animated.Peek() {
				breath = math.Sin(phase.Peek() * 2 * math.Pi)
			}
			drawHeadMotif(p, size, id, breath, states[stateIdx.Peek()])
		})
	}
	demoCol(func() {
		ui.Column().Style(s.Gap(14), s.Align(s.Center), s.Width(520)).Children(func() {
			headCanvas(212)
			ui.Text(func() string {
				return headCharacters[charIdx.Get()].Label + " · " + kit.AgentFaceStateLabels[states[stateIdx.Get()]]
			}).Style(s.FontSize(13), s.TextColor(kit.Muted))
			ui.Row().Style(s.Gap(6), s.Wrap(true), s.Justify(s.Center)).Children(func() {
				for i, c := range headCharacters {
					pos := i
					kit.StyledButton(c.Label, kit.BtnOpts{Variant: 4, Size: "sm", Fg: func() s.Color {
						if charIdx.Get() == pos {
							return kit.Accent()
						}
						return kit.Foreground()
					}}, func() { charIdx.Set(pos) })
				}
			})
			ui.Row().Style(s.Gap(6), s.Wrap(true), s.Justify(s.Center)).Children(func() {
				for i, st := range states {
					pos := i
					kit.StyledButton(kit.AgentFaceStateLabels[st], kit.BtnOpts{Variant: 4, Size: "sm", Fg: func() s.Color {
						if stateIdx.Get() == pos {
							return kit.Accent()
						}
						return kit.Foreground()
					}}, func() { stateIdx.Set(pos) })
				}
				kit.StyledButtonDyn(func() string {
					if animated.Get() {
						return "呼吸中"
					}
					return "已静止"
				}, kit.BtnOpts{Variant: 1, Size: "sm"}, func() { animated.Set(!animated.Peek()) })
			})
			ui.Row().Style(s.Gap(10), s.Wrap(true), s.Justify(s.Center)).Children(func() {
				for i, c := range headCharacters {
					pos := i
					ch := c
					ui.Box().Style(s.Radius(14), s.Align(s.Center), s.Justify(s.Center), s.Padding(6), s.Background(func() s.Color {
						if charIdx.Get() == pos {
							return kit.AccentSoft()
						}
						return kit.TransparentColor()
					})).OnClick(func() { charIdx.Set(pos) }).Children(func() {
						ui.Column().Style(s.Align(s.Center), s.Gap(3)).Children(func() {
							dynCanvas(64, 64, func() { charIdx.Get(); phase.Get() }, func(p *ui.Painter) {
								breath := 0.0
								if animated.Peek() {
									breath = math.Sin(phase.Peek()*2*math.Pi + float64(pos))
								}
								drawHeadMotif(p, 64, ch.ID, breath, states[stateIdx.Peek()])
							})
							ui.Text(ch.Label).Style(s.FontSize(10), s.TextColor(kit.Muted))
						})
					})
				}
			})
		})
	})
}
