package kit

// [INPUT]: 规格对照旧 kit-gradient.tsx 五档渐变（粉彩虹光/柔光渐变/薄荷暖橙/柔光色散/虹彩柔光）与 kit-mermaid/kit-diagram 的三类图示
// [INPUT]: MyGo 无 Mermaid 渲染器，图示以 Canvas 几何复刻流程/时序/状态三类，标签为文本层
// [OUTPUT]: 提供 GradientBackground 与 MermaidDiagram
// [POS]: gallery/kit 的图示族
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"math"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// GradientVariants 是五档渐变 id（旧 DEMO_VARIANTS 同序）。
var GradientVariants = []string{"iridescence", "softGlow", "mintOrange", "spectral", "iridescentGlow"}

// GradientBackground 是渐变舞台（phaseFn 读漂移相位信号，读数变化时重绘；可传 nil 取静止相位）。
func GradientBackground(w, h float32, variant string, phaseFn func() float64, children func()) {
	ui.Box().Style(s.Width(w), s.Height(h), s.Radius(20), s.Position(s.Relative)).Children(func() {
		bg := ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(w), s.Height(h))
		bg.Draw(func(p *ui.Painter, r ui.Rect) {
			phase := 0.0
			if phaseFn != nil {
				phase = phaseFn()
			}
			rect := ui.Rect{X: 0, Y: 0, W: w, H: h}
			drift := float32(phase * 40)
			switch variant {
			case "softGlow":
				p.FillRadialGradient(rect, ui.RadialGradient{
					Center: ui.Point{X: 0.35 + float32(math.Sin(phase*6.28))*0.05, Y: 0.4},
					Stops: []ui.GradientStop{
						{Color: s.Hex("#DCE9FF"), At: 0}, {Color: s.Hex("#B9C8F2"), At: 0.45}, {Color: s.Hex("#E8E4F7"), At: 1},
					}, Oklab: true,
				}, 20)
			case "mintOrange":
				p.FillGradient(rect, ui.LinearGradient{
					Angle: 125 + drift,
					Stops: []ui.GradientStop{
						{Color: s.Hex("#BFE8D8"), At: 0}, {Color: s.Hex("#FDF3E0"), At: 0.55}, {Color: s.Hex("#FFB37A"), At: 1},
					}, Oklab: true,
				}, 20)
			case "spectral":
				p.FillGradient(rect, ui.LinearGradient{
					Angle: 80,
					Stops: []ui.GradientStop{
						{Color: s.Hex("#FFD6E8"), At: 0}, {Color: s.Hex("#FFE9B8"), At: 0.3}, {Color: s.Hex("#C2F0D8"), At: 0.55},
						{Color: s.Hex("#BEE3FF"), At: 0.8}, {Color: s.Hex("#DCCBFF"), At: 1},
					}, Oklab: true,
				}, 20)
			case "iridescentGlow":
				p.FillRadialGradient(rect, ui.RadialGradient{
					Center: ui.Point{X: 0.6, Y: 0.35},
					Stops: []ui.GradientStop{
						{Color: s.Hex("#CDB4F6"), At: 0}, {Color: s.Hex("#F7C6D9"), At: 0.4}, {Color: s.Hex("#A8E6E0"), At: 0.75}, {Color: s.Hex("#EFE9FF"), At: 1},
					}, Oklab: true,
				}, 20)
				p.FillRadialGradient(rect, ui.RadialGradient{
					Center: ui.Point{X: 0.2, Y: 0.8},
					Stops: []ui.GradientStop{
						{Color: rgba(255, 255, 255, 0.5), At: 0}, {Color: rgba(255, 255, 255, 0), At: 1},
					},
				}, 20)
			default: // iridescence 粉彩虹光
				p.FillGradient(rect, ui.LinearGradient{
					Angle: 115 + drift,
					Stops: []ui.GradientStop{
						{Color: s.Hex("#FFD9EC"), At: 0}, {Color: s.Hex("#E3D7FF"), At: 0.35}, {Color: s.Hex("#C9F2E4"), At: 0.65}, {Color: s.Hex("#FFEFC2"), At: 1},
					}, Oklab: true,
				}, 20)
				p.FillRadialGradient(rect, ui.RadialGradient{
					Center: ui.Point{X: 0.75, Y: 0.2},
					Stops: []ui.GradientStop{
						{Color: rgba(255, 255, 255, 0.55), At: 0}, {Color: rgba(255, 255, 255, 0), At: 1},
					},
				}, 20)
			}
		})
		if phaseFn != nil {
			ui.Effect(func() {
				phaseFn()
				bg.Repaint()
			})
		}
		ui.Box().Style(s.Position(s.Relative), s.Width(w), s.Height(h), s.Align(s.Center), s.Justify(s.Center)).Children(children)
	})
}

func mermaidArrow(p *ui.Painter, x1, y1, x2, y2 float32, col s.Color) {
	p.StrokePath((&ui.Path{}).MoveTo(x1, y1).LineTo(x2, y2), 2, col)
	a := float32(math.Atan2(float64(y2-y1), float64(x2-x1)))
	for _, sgn := range []float64{2.6, -2.6} {
		p.StrokePath((&ui.Path{}).MoveTo(x2, y2).LineTo(x2-9*float32(math.Cos(float64(a)+sgn)), y2-9*float32(math.Sin(float64(a)+sgn))), 2, col)
	}
}

func mermaidLabel(x, y, w float32, text string, align s.Alignment) {
	ui.Box().Style(s.Position(s.Absolute), s.Left(x), s.Top(y), s.Width(w)).Children(func() {
		ui.Text(text).Style(s.FontSize(12), s.TextColor(Foreground), s.TextAlign(align))
	})
}

// MermaidDiagram 是三类图示（flowchart 流程 / sequence 时序 / state 状态），画布 560 宽。
func MermaidDiagram(kind string) {
	const W = 560.0
	var H float32 = 250
	if kind == "state" {
		H = 210
	}
	ink := s.Hex("#3F3F46")
	if Dark.Peek() {
		ink = s.Hex("#D4D4D8")
	}
	lineC := s.Hex("#A1A1AA")
	boxFill := Surface()
	ui.Box().Style(s.Width(W), s.Height(H), s.Radius(16), s.Background(Surface), s.Shadow(ShadowSurface), s.Position(s.Relative)).Children(func() {
		bg := ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(W), s.Height(H))
		bg.Draw(func(p *ui.Painter, r ui.Rect) {
			node := func(x, y, w, h float32) {
				p.FillRadii(ui.Rect{X: x, Y: y, W: w, H: h}, [4]float32{10, 10, 10, 10}, boxFill)
				p.Border(ui.Rect{X: x, Y: y, W: w, H: h}, lineC, 1.5, 10)
			}
			switch kind {
			case "sequence":
				for _, lx := range []float32{110, 280, 450} {
					p.StrokePath((&ui.Path{}).MoveTo(lx, 56).LineTo(lx, H-18).Dash(0, 4, 4), 1.5, lineC)
					node(lx-45, 14, 90, 32)
				}
				mermaidArrow(p, 110, 86, 280, 86, ink)
				mermaidArrow(p, 280, 124, 450, 124, ink)
				mermaidArrow(p, 450, 162, 280, 162, ink)
				mermaidArrow(p, 280, 200, 110, 200, s.Hex("#17C964"))
			case "state":
				cx, cy, rr := float32(280), float32(105), float32(52)
				nodes := [][2]float32{{cx, cy - rr - 6}, {cx - 130, cy + 56}, {cx + 130, cy + 56}}
				for _, n := range nodes {
					p.FillPath((&ui.Path{}).Circle(n[0], n[1], 34), boxFill)
					p.StrokePath((&ui.Path{}).Circle(n[0], n[1], 34), 1.5, lineC)
				}
				mermaidArrow(p, nodes[0][0]-24, nodes[0][1]+22, nodes[1][0]+22, nodes[1][1]-16, ink)
				mermaidArrow(p, nodes[1][0]+40, nodes[1][1], nodes[2][0]-40, nodes[2][1], ink)
				mermaidArrow(p, nodes[2][0]+18, nodes[2][1]-24, nodes[0][0]+26, nodes[0][1]+20, ink)
			default: // flowchart
				p.FillPath((&ui.Path{}).Circle(80, 64, 26), boxFill)
				p.StrokePath((&ui.Path{}).Circle(80, 64, 26), 1.5, lineC)
				node(140, 44, 120, 40)
				// 判断菱形。
				dia := (&ui.Path{}).MoveTo(360, 34).LineTo(410, 64).LineTo(360, 94).LineTo(310, 64).Close()
				p.FillPath(dia, boxFill)
				p.StrokePath(dia, 1.5, lineC)
				node(440, 44, 110, 40)
				p.FillPath((&ui.Path{}).Circle(495, 64, 26), boxFill)
				p.StrokePath((&ui.Path{}).Circle(495, 64, 26), 1.5, lineC)
				node(310, 150, 120, 40)
				node(140, 150, 120, 40)
				mermaidArrow(p, 106, 64, 138, 64, ink)
				mermaidArrow(p, 260, 64, 308, 64, ink)
				mermaidArrow(p, 410, 64, 438, 64, ink)
				mermaidArrow(p, 495, 90, 495, 140, ink)
				mermaidArrow(p, 440, 170, 312, 170, ink)
				// 回边：追问 → 输入（底线回折）。
				p.StrokePath((&ui.Path{}).MoveTo(200, 190).LineTo(200, 216).LineTo(80, 216).LineTo(80, 92), 2, lineC)
			}
		})
		switch kind {
		case "sequence":
			mermaidLabel(65, 22, 90, "客户端", s.Center)
			mermaidLabel(235, 22, 90, "网关", s.Center)
			mermaidLabel(405, 22, 90, "服务", s.Center)
			mermaidLabel(160, 66, 90, "发起请求", s.Center)
			mermaidLabel(330, 104, 90, "校验令牌", s.Center)
			mermaidLabel(330, 142, 90, "返回数据", s.Center)
			mermaidLabel(160, 180, 90, "渲染完成", s.Center)
		case "state":
			mermaidLabel(280-45, 105-52-6-9, 90, "空闲", s.Center)
			mermaidLabel(150-45, 161-9, 90, "运行中", s.Center)
			mermaidLabel(410-45, 161-9, 90, "完成", s.Center)
		default:
			mermaidLabel(80-30, 64-9, 60, "开始", s.Center)
			mermaidLabel(140, 56, 120, "输入问题", s.Center)
			mermaidLabel(360-35, 64-9, 70, "是否明确?", s.Center)
			mermaidLabel(440, 56, 110, "生成回答", s.Center)
			mermaidLabel(495-30, 64-9, 60, "结束", s.Center)
			mermaidLabel(310, 162, 120, "追问需求", s.Center)
			mermaidLabel(140, 162, 120, "整理上下文", s.Center)
			mermaidLabel(414, 44, 24, "是", s.Center)
			mermaidLabel(352, 104, 30, "否", s.Center)
		}
	})
}
