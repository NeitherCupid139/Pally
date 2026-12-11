package kit

// [INPUT]: 规格对照旧 kit-charts.tsx 六形态（面积/柱状/折线/饼/雷达/径向）与 kit-charts-data.ts 数据集（shadcn 示例原数）
// [OUTPUT]: 提供 ChartCard 外框与 BarChart、LineChart、AreaChart、PieChart、RadarChart、RadialChart（Canvas 自绘）
// [POS]: gallery/kit 的图表族；坐标轴标签为画布外文本行，图例由外框统一渲染
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"math"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// ChartColors 是图表五色轮（旧 SHADCN_CHART_COLORS：珊瑚红/蓝绿/深板岩/暖金/暖桃）。
var ChartColors = []string{"#e76e50", "#2a9d90", "#274754", "#e8c468", "#f4a462"}

// ChartLegendItem 是图例项（色点 + 文案）。
type ChartLegendItem struct {
	Label string
	Color string
}

// ChartCard 是图表外框（标题 + 描述 + 图例行 + 内容 + 脚注）。
func ChartCard(title, description string, legend []ChartLegendItem, footer string, width float32, children func()) {
	if width == 0 {
		width = 360
	}
	ui.Column().Style(
		s.Width(width), s.Radius(16), s.Background(Surface), s.Shadow(ShadowSurface), s.Padding(16), s.Gap(10),
	).Children(func() {
		ui.Text(title).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(Foreground))
		if description != "" {
			ui.Text(description).Style(s.FontSize(12), s.TextColor(Muted))
		}
		children()
		if len(legend) > 0 {
			ui.Row().Style(s.Gap(14), s.Wrap(true), s.Align(s.Center)).Children(func() {
				for _, it := range legend {
					ui.Row().Style(s.Align(s.Center), s.Gap(6)).Children(func() {
						ui.Box().Style(s.Width(10), s.Height(10), s.Radius(3), s.Background(s.Hex(it.Color)))
						ui.Text(it.Label).Style(s.FontSize(12), s.TextColor(Muted))
					})
				}
			})
		}
		if footer != "" {
			ui.Text(footer).Style(s.FontSize(12), s.TextColor(Muted))
		}
	})
}

// ChartSeries 是直角坐标图的一条系列（值与类目一一对应）。
type ChartSeries struct {
	Label  string
	Color  string
	Values []float64
}

// PieSlice 是饼/径向图的一瓣数据。
type PieSlice struct {
	Label string
	Value float64
	Color string
}

func chartGridColor() s.Color {
	if Dark.Peek() {
		return s.Hex("#262626")
	}
	return s.Hex("#ECECEC")
}

func chartMax(series []ChartSeries) float64 {
	m := 0.0
	for _, sr := range series {
		for _, v := range sr.Values {
			if v > m {
				m = v
			}
		}
	}
	if m == 0 {
		m = 1
	}
	return m
}

func chartTrain(w, h float32, labels []string, draw func(p *ui.Painter, cw, ch float32)) {
	ui.Column().Style(s.Gap(4), s.Align(s.Start)).Children(func() {
		el := ui.Box().Style(s.Width(w), s.Height(h))
		el.Draw(func(p *ui.Painter, r ui.Rect) { draw(p, r.W, r.H) })
		ui.Row().Style(s.Justify(s.SpaceBetween), s.Width(w)).Children(func() {
			for _, lb := range labels {
				ui.Text(lb).Style(s.FontSize(10), s.TextColor(Muted))
			}
		})
	})
}

func drawGrid(p *ui.Painter, cw, ch, padL, padR, padT, padB float32) (x0, y0, plotW, plotH float32) {
	x0, y0 = padL, padT
	plotW, plotH = cw-padL-padR, ch-padT-padB
	for i := 0; i <= 4; i++ {
		y := y0 + plotH*float32(i)/4
		p.Line(x0, y, x0+plotW, y, 1, chartGridColor())
	}
	return
}

// BarChart 是分组柱状图（系列横排分组）。
func BarChart(w, h float32, labels []string, series []ChartSeries) {
	chartTrain(w, h, labels, func(p *ui.Painter, cw, ch float32) {
		x0, y0, plotW, plotH := drawGrid(p, cw, ch, 8, 8, 8, 6)
		max := chartMax(series)
		n := len(labels)
		if n == 0 {
			return
		}
		slot := plotW / float32(n)
		ns := float32(len(series))
		bw := slot * 0.62 / ns
		for i := 0; i < n; i++ {
			gx := x0 + slot*float32(i) + slot*0.19
			for si, sr := range series {
				if i >= len(sr.Values) {
					continue
				}
				bh := float32(sr.Values[i]/max) * plotH
				col := s.Hex(sr.Color)
				p.FillRadii(ui.Rect{X: gx + bw*float32(si), Y: y0 + plotH - bh, W: bw, H: bh}, [4]float32{4, 4, 0, 0}, col)
			}
		}
	})
}

func smoothPath(pts [][2]float32) *ui.Path {
	if len(pts) == 0 {
		return &ui.Path{}
	}
	path := (&ui.Path{}).MoveTo(pts[0][0], pts[0][1])
	for i := 1; i < len(pts)-1; i++ {
		mx := (pts[i][0] + pts[i+1][0]) / 2
		my := (pts[i][1] + pts[i+1][1]) / 2
		path.QuadTo(pts[i][0], pts[i][1], mx, my)
	}
	if len(pts) > 1 {
		path.LineTo(pts[len(pts)-1][0], pts[len(pts)-1][1])
	}
	return path
}

func linePoints(w, h, padL, padR, padT, padB float32, values []float64, max float64, n int) [][2]float32 {
	plotW, plotH := w-padL-padR, h-padT-padB
	pts := make([][2]float32, 0, len(values))
	for i, v := range values {
		var x float32
		if n > 1 {
			x = padL + plotW*float32(i)/float32(n-1)
		} else {
			x = padL + plotW/2
		}
		y := padT + plotH - float32(v/max)*plotH
		pts = append(pts, [2]float32{x, y})
	}
	return pts
}

// LineChart 是折线图（平滑曲线 + 数据点）。
func LineChart(w, h float32, labels []string, series []ChartSeries) {
	chartTrain(w, h, labels, func(p *ui.Painter, cw, ch float32) {
		_, _, _, _ = drawGrid(p, cw, ch, 8, 8, 8, 6)
		max := chartMax(series)
		for _, sr := range series {
			pts := linePoints(cw, ch, 8, 8, 8, 6, sr.Values, max, len(labels))
			col := s.Hex(sr.Color)
			stroke := smoothPath(pts).Cap(ui.RoundCap).Join(ui.RoundJoin)
			p.StrokePath(stroke, 2, col)
			for _, pt := range pts {
				p.FillPath((&ui.Path{}).Circle(pt[0], pt[1], 3), col)
				p.FillPath((&ui.Path{}).Circle(pt[0], pt[1], 1.4), s.Hex("#ffffff"))
			}
		}
	})
}

// AreaChart 是面积图（折线下面积填充，缺省半透）。
func AreaChart(w, h float32, labels []string, series []ChartSeries) {
	chartTrain(w, h, labels, func(p *ui.Painter, cw, ch float32) {
		_, _, _, _ = drawGrid(p, cw, ch, 8, 8, 8, 6)
		max := chartMax(series)
		base := ch - 6
		for _, sr := range series {
			pts := linePoints(cw, ch, 8, 8, 8, 6, sr.Values, max, len(labels))
			col := s.Hex(sr.Color)
			fill := smoothPath(pts)
			if len(pts) > 0 {
				fill.LineTo(pts[len(pts)-1][0], base).LineTo(pts[0][0], base).Close()
			}
			p.FillPath(fill, col.Alpha(0.22))
			p.StrokePath(smoothPath(pts).Cap(ui.RoundCap).Join(ui.RoundJoin), 2, col)
		}
	})
}

func wedgePath(cx, cy, r0, r1, a0, a1 float32) *ui.Path {
	path := &ui.Path{}
	steps := 28
	if r0 > 0 {
		path.MoveTo(cx+r1*float32(math.Cos(float64(a0))), cy+r1*float32(math.Sin(float64(a0))))
		for i := 1; i <= steps; i++ {
			a := a0 + (a1-a0)*float32(i)/float32(steps)
			path.LineTo(cx+r1*float32(math.Cos(float64(a))), cy+r1*float32(math.Sin(float64(a))))
		}
		for i := steps; i >= 0; i-- {
			a := a0 + (a1-a0)*float32(i)/float32(steps)
			path.LineTo(cx+r0*float32(math.Cos(float64(a))), cy+r0*float32(math.Sin(float64(a))))
		}
	} else {
		path.MoveTo(cx, cy)
		for i := 0; i <= steps; i++ {
			a := a0 + (a1-a0)*float32(i)/float32(steps)
			path.LineTo(cx+r1*float32(math.Cos(float64(a))), cy+r1*float32(math.Sin(float64(a))))
		}
	}
	return path.Close()
}

// PieChart 是饼图（donut=true 为环形；centerLabel 环心双行字由外层文本承担时传空）。
func PieChart(w, h float32, slices []PieSlice, donut bool) {
	el := ui.Box().Style(s.Width(w), s.Height(h))
	el.Draw(func(p *ui.Painter, r ui.Rect) {
		cx, cy := w/2, h/2
		radius := minF(w, h)/2 - 6
		inner := float32(0)
		if donut {
			inner = radius * 0.62
		}
		total := 0.0
		for _, sl := range slices {
			total += sl.Value
		}
		if total == 0 {
			return
		}
		a := float32(-math.Pi / 2)
		for _, sl := range slices {
			sweep := float32(sl.Value/total) * 2 * float32(math.Pi)
			p.FillPath(wedgePath(cx, cy, inner, radius, a, a+sweep), s.Hex(sl.Color))
			a += sweep
		}
	})
}

func minF(a, b float32) float32 {
	if a < b {
		return a
	}
	return b
}

// RadarChart 是雷达图（多边形环 + 轴线 + 系列填充）。
func RadarChart(w, h float32, labels []string, series []ChartSeries) {
	el := ui.Box().Style(s.Width(w), s.Height(h))
	el.Draw(func(p *ui.Painter, r ui.Rect) {
		cx, cy := w/2, h/2
		radius := minF(w, h)/2 - 22
		n := len(labels)
		if n == 0 {
			return
		}
		max := chartMax(series)
		pt := func(i int, frac float64) [2]float32 {
			a := float64(i)*2*math.Pi/float64(n) - math.Pi/2
			return [2]float32{cx + float32(math.Cos(a))*radius*float32(frac), cy + float32(math.Sin(a))*radius*float32(frac)}
		}
		for lvl := 1; lvl <= 4; lvl++ {
			ring := &ui.Path{}
			for i := 0; i < n; i++ {
				q := pt(i, float64(lvl)/4)
				if i == 0 {
					ring.MoveTo(q[0], q[1])
				} else {
					ring.LineTo(q[0], q[1])
				}
			}
			p.StrokePath(ring.Close(), 1, chartGridColor())
		}
		for i := 0; i < n; i++ {
			q := pt(i, 1)
			p.Line(cx, cy, q[0], q[1], 1, chartGridColor())
		}
		for _, sr := range series {
			poly := &ui.Path{}
			for i, v := range sr.Values {
				q := pt(i, v/max)
				if i == 0 {
					poly.MoveTo(q[0], q[1])
				} else {
					poly.LineTo(q[0], q[1])
				}
			}
			col := s.Hex(sr.Color)
			p.FillPath(poly.Close(), col.Alpha(0.18))
			p.StrokePath(poly.Close(), 2, col)
			for i, v := range sr.Values {
				q := pt(i, v/max)
				p.FillPath((&ui.Path{}).Circle(q[0], q[1], 3), col)
			}
		}
	})
}

// RadialChart 是径向图（同心环段，弧长按最大值归一；centerValue/centerLabel 环心字）。
func RadialChart(w, h float32, slices []PieSlice, centerValue, centerLabel string) {
	ui.Box().Style(s.Width(w), s.Height(h), s.Position(s.Relative)).Children(func() {
		el := ui.Box().Style(s.Width(w), s.Height(h))
		el.Draw(func(p *ui.Painter, r ui.Rect) {
			cx, cy := w/2, h/2
			outer := minF(w, h)/2 - 6
			inner0 := outer * 0.36
			n := len(slices)
			if n == 0 {
				return
			}
			max := 0.0
			for _, sl := range slices {
				if sl.Value > max {
					max = sl.Value
				}
			}
			if max == 0 {
				max = 1
			}
			ringW := (outer - inner0) / float32(n)
			bg := chartRadialBg()
			for i, sl := range slices {
				r1 := outer - ringW*float32(i)
				r0 := r1 - ringW*0.62
				p.FillPath(wedgePath(cx, cy, r0, r1, 0, 2*float32(math.Pi)), bg)
				sweep := float32(sl.Value/max) * 270 * float32(math.Pi) / 180
				p.FillPath(wedgePath(cx, cy, r0, r1, -float32(math.Pi)/2, -float32(math.Pi)/2+sweep), s.Hex(sl.Color))
			}
		})
		if centerValue != "" {
			ui.Column().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(s.Fill), s.Height(s.Fill), s.Justify(s.Center), s.Align(s.Center), s.Gap(0)).Children(func() {
				ui.Text(centerValue).Style(s.FontSize(20), s.FontWeight(s.Semibold), s.TextColor(Foreground))
				ui.Text(centerLabel).Style(s.FontSize(11), s.TextColor(Muted))
			})
		}
	})
}

func chartRadialBg() s.Color {
	if Dark.Peek() {
		return s.Hex("#262626")
	}
	return s.Hex("#F0F0F1")
}
