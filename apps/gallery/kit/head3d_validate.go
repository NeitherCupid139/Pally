package kit

// [INPUT]: 移植自旧 oba/validate.ts（形体分析、孔洞判定、眼部适配/gaze 可达范围、定义校验与规范化）与 oba/distance.ts 的 segDist2
// [INPUT]: Adapted from open-bot-avatar (https://github.com/DominikScholz/open-bot-avatar), Copyright (c) Dominik Scholz — MIT License
// [INPUT]: 距离查询为直算实现（旧为分桶索引剪枝；最小值与遍历顺序无关，结果逐位一致）
// [OUTPUT]: 提供 h3SegDist2、h3EdgeIndex、h3AnalyzeBody、h3ValidateAvatar 与眼部度量函数
// [POS]: gallery/kit 的 AgentHead3D 本体基础层（形体分析）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"math"
	"regexp"
	"strings"
)

// h3SegDist2 是点到线段的距离平方。
func h3SegDist2(px, py, ax, ay, bx, by float64) float64 {
	dx := bx - ax
	dy := by - ay
	length := dx*dx + dy*dy
	t := 0.0
	if length > 0 {
		t = ((px-ax)*dx + (py-ay)*dy) / length
	}
	if t < 0 {
		t = 0
	}
	if t > 1 {
		t = 1
	}
	ex := ax + t*dx - px
	ey := ay + t*dy - py
	return ex*ex + ey*ey
}

// h3SampleGrid 是规则采样网格（x0 + i*step）。
type h3SampleGrid struct {
	X0, Y0, Step float64
	Nx, Ny       int
}

// h3EdgeIndex 是多边形最近边查询面（直算）。
type h3EdgeIndex struct{ polys [][]h3Pt }

// h3NewEdgeIndex 为多边形建最近边查询。
func h3NewEdgeIndex(polys [][]h3Pt) *h3EdgeIndex { return &h3EdgeIndex{polys: polys} }

// Distance 求到最近边的距离。
func (e *h3EdgeIndex) Distance(x, y float64) float64 {
	best := math.Inf(1)
	for _, poly := range e.polys {
		for i, j := 0, len(poly)-1; i < len(poly); j = i - 1 {
			d := h3SegDist2(x, y, poly[j][0], poly[j][1], poly[i][0], poly[i][1])
			if d < best {
				best = d
			}
			i++
		}
	}
	return math.Sqrt(best)
}

// Distances 求网格每样本的最近边距离（行优先）。
func (e *h3EdgeIndex) Distances(g h3SampleGrid) []float64 {
	out := make([]float64, g.Nx*g.Ny)
	for j := 0; j < g.Ny; j++ {
		for i := 0; i < g.Nx; i++ {
			out[j*g.Nx+i] = e.Distance(g.X0+float64(i)*g.Step, g.Y0+float64(j)*g.Step)
		}
	}
	return out
}

// Widest 求网格内侧样本的最大最近边距离（无内侧样本为 0）。
func (e *h3EdgeIndex) Widest(g h3SampleGrid, rows *h3EdgeBands) float64 {
	best := 0.0
	for j := 0; j < g.Ny; j++ {
		for i := 0; i < g.Nx; i++ {
			x := g.X0 + float64(i)*g.Step
			y := g.Y0 + float64(j)*g.Step
			d := e.Distance(x, y)
			if d > best && rows.InsideRowAt(x, y) {
				best = d
			}
		}
	}
	return best
}

// 眼部常量（旧 validate.ts 同值）。
const (
	hEyeW         = 4.0
	hEyeH         = 11.0
	hEyeMargin    = 1.2
	hGazeX        = 1.5
	hGazeY        = 1.1
	hEyeClearance = 1.5
)

// h3HappyArc 是开心眼弧参数（旧 HAPPY_ARC）。
var h3HappyArc = struct{ HalfWidth, Base, Peak, Stroke float64 }{0.72, 0.1, 0.42, 0.6}

// h3BodyHole 是孔洞子路径（序列化式 + 近似面积）。
type h3BodyHole struct {
	D    string
	Area float64
}

// h3BodySubpath 是单个子路径的分析结果。
type h3BodySubpath struct {
	D     string
	Polys [][]h3Pt
	Hole  bool
	Probe *h3Pt
}

// h3BodyAnalysis 是形体分析结果。
type h3BodyAnalysis struct {
	Polys    [][]h3Pt
	Bounds   h3Bounds
	Area     float64
	Holes    []h3BodyHole
	Subpaths []h3BodySubpath
}

// h3GazeRange 是四向 gaze 可达比例。
type h3GazeRange struct{ Left, Right, Up, Down float64 }

func h3EyeOutline(cx, cy, scale, margin float64) []h3Pt {
	hw := (hEyeW*scale)/2 + margin
	hh := (hEyeH*scale)/2 + margin
	pts := []h3Pt{}
	straight := hh - hw
	for k := 0; k < 16; k++ {
		a := float64(k) / 16 * math.Pi * 2
		x := math.Cos(a) * hw
		y := math.Sin(a)*hw + signF(math.Sin(a))*math.Max(0, straight)
		pts = append(pts, h3Pt{cx + x, cy + y})
	}
	for _, f := range []float64{-0.5, 0, 0.5} {
		pts = append(pts, h3Pt{cx - hw, cy + f*straight}, h3Pt{cx + hw, cy + f*straight})
	}
	pts = append(pts, h3Pt{cx, cy})
	return pts
}

func signF(v float64) float64 {
	if v > 0 {
		return 1
	}
	if v < 0 {
		return -1
	}
	return 0
}

func h3DrawnEyeOutline(cx, cy, scale, margin float64) []h3Pt {
	pts := h3EyeOutline(cx, cy, scale, margin)
	w := hEyeW * scale
	h := hEyeH * scale
	x0 := cx - h3HappyArc.HalfWidth*w
	x1 := cx + h3HappyArc.HalfWidth*w
	yb := cy + h3HappyArc.Base*h
	yc := cy - h3HappyArc.Peak*h
	r := (h3HappyArc.Stroke*w)/2 + margin
	for i := 0; i <= 8; i++ {
		t := float64(i) / 8
		m := 1 - t
		x := m*m*x0 + 2*m*t*cx + t*t*x1
		y := (m*m+t*t)*yb + 2*m*t*yc
		for k := 0; k < 8; k++ {
			a := float64(k) / 8 * math.Pi * 2
			pts = append(pts, h3Pt{x + math.Cos(a)*r, y + math.Sin(a)*r})
		}
	}
	return pts
}

// h3EyeCenters 求双眼中心。
func h3EyeCenters(eyes h3Eyes) [2]h3Pt {
	return [2]h3Pt{{eyes.X - eyes.Spacing/2, eyes.Y}, {eyes.X + eyes.Spacing/2, eyes.Y}}
}

// h3DrawnEyesFit 判平移/外扩后全部绘制眼形是否仍在填充内；越界点非 nil。
func h3DrawnEyesFit(polys [][]h3Pt, eyes h3Eyes, dx, dy, margin float64) *h3Pt {
	index := h3EdgeBandsOf(polys)
	for _, c := range h3EyeCenters(eyes) {
		for _, q := range h3DrawnEyeOutline(c[0]+dx, c[1]+dy, eyes.Scale, margin) {
			if index.Winding(q[0], q[1]) == 0 {
				return &h3Pt{q[0], q[1]}
			}
		}
	}
	return nil
}

// h3EyesFit 仅判眼胶囊轮廓版本。
func h3EyesFit(polys [][]h3Pt, eyes h3Eyes, dx, dy, margin float64) *h3Pt {
	index := h3EdgeBandsOf(polys)
	for _, c := range h3EyeCenters(eyes) {
		for _, q := range h3EyeOutline(c[0]+dx, c[1]+dy, eyes.Scale, margin) {
			if index.Winding(q[0], q[1]) == 0 {
				return &h3Pt{q[0], q[1]}
			}
		}
	}
	return nil
}

// h3EyeClearance 求静止绘制眼到轮廓的最大留白（0.1 粒度）；贴边为 0。
func h3EyeClearance(polys [][]h3Pt, eyes h3Eyes) float64 {
	if h3DrawnEyesFit(polys, eyes, 0, 0, 0) != nil {
		return 0
	}
	lo, hi := 0.0, 20.0
	for hi-lo > 0.05 {
		mid := (lo + hi) / 2
		if h3DrawnEyesFit(polys, eyes, 0, 0, mid) != nil {
			hi = mid
		} else {
			lo = mid
		}
	}
	return math.Floor(lo*10) / 10
}

// h3GazeRangeOf 求四向 gaze 可达比例（0..1）。
func h3GazeRangeOf(polys [][]h3Pt, eyes h3Eyes) h3GazeRange {
	reach := func(ux, uy float64) float64 {
		for _, k := range []float64{1, 0.8, 0.6, 0.4, 0.2} {
			if h3DrawnEyesFit(polys, eyes, ux*k*hGazeX*eyes.Scale, uy*k*hGazeY*eyes.Scale, hEyeClearance) == nil {
				return k
			}
		}
		return 0
	}
	return h3GazeRange{Left: reach(-1, 0), Right: reach(1, 0), Up: reach(0, -1), Down: reach(0, 1)}
}

// h3AnalyzeBody 解析路径并分类子路径（孔洞判定）。
func h3AnalyzeBody(path string) h3BodyAnalysis {
	segs, err := h3ParsePath(path)
	if err != nil {
		return h3BodyAnalysis{}
	}
	polys := h3FlattenPath(segs)
	b := h3BoundsOf(polys)
	whole := h3EdgeBandsOf(polys)
	holes := []h3BodyHole{}
	subpaths := []h3BodySubpath{}
	for _, sub := range h3SplitSubpaths(segs) {
		own := h3FlattenPath(sub)
		if len(own) == 0 {
			continue
		}
		ob := h3BoundsOf(own)
		inside := 0
		cut := 0
		var probe, cutProbe *h3Pt
		step := 1.0
		if (ob.MaxX-ob.MinX)*(ob.MaxY-ob.MinY) < 900 {
			step = 0.5
		}
		alone := len(own) == len(polys)
		xs := []float64{}
		for x := math.Floor(ob.MinX) + step/2; x < ob.MaxX; x += step {
			xs = append(xs, x)
		}
		self := h3EdgeBandsOf(own)
		for y := math.Floor(ob.MinY) + step/2; y < ob.MaxY; y += step {
			mine := self.InsideRow(y, xs)
			var all []uint8
			if !alone {
				all = whole.InsideRow(y, xs)
			}
			for k := range xs {
				if mine[k] == 0 {
					continue
				}
				inside++
				if probe == nil {
					p := h3Pt{xs[k], y}
					probe = &p
				}
				if !alone && all[k] == 0 {
					cut++
					if cutProbe == nil {
						p := h3Pt{xs[k], y}
						cutProbe = &p
					}
				}
			}
		}
		cutF := float64(cut) * step * step * 4
		insideF := float64(inside) * step * step * 4
		d := h3SerializePath(sub)
		hole := insideF > 0 && cutF/insideF > 0.6
		if hole {
			holes = append(holes, h3BodyHole{D: d, Area: math.Round(cutF / 4)})
		}
		pr := probe
		if hole {
			pr = cutProbe
		}
		subpaths = append(subpaths, h3BodySubpath{D: d, Polys: own, Hole: hole, Probe: pr})
	}
	return h3BodyAnalysis{Polys: polys, Bounds: b, Area: h3FilledArea(polys), Holes: holes, Subpaths: subpaths}
}

var h3IDPattern = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$`)

// h3ValidateAvatar 校验角色定义（旧 validateAvatar 口径）：ok 时返回规范化路径。
func h3ValidateAvatar(id, name, path string, eyes h3Eyes) (normalized string, ok bool) {
	errors := 0
	if !h3IDPattern.MatchString(id) {
		errors++
	}
	if strings.TrimSpace(name) == "" || len(name) > 40 || strings.ContainsAny(name, "<>") {
		errors++
	}
	for _, ch := range name {
		if ch < 32 {
			errors++
			break
		}
	}
	if eyes.Scale < 0.6 || eyes.Scale > 1.8 {
		errors++
	}
	minSpacing := hEyeW * eyes.Scale * 1.75
	if eyes.Spacing < minSpacing || eyes.Spacing > 40 {
		errors++
	}
	segs, err := h3ParsePath(path)
	if err != nil {
		return "", false
	}
	normalized = h3SerializePath(segs)
	body := h3AnalyzeBody(normalized)
	b := body.Bounds
	if b.MinX < 6 || b.MinY < 6 || b.MaxX > 94 || b.MaxY > 94 {
		errors++
	}
	w := b.MaxX - b.MinX
	h := b.MaxY - b.MinY
	if math.Max(w, h) < 40 || math.Min(w, h) < 14 {
		errors++
	}
	if body.Area < 600 {
		errors++
	}
	if h3EyesFit(body.Polys, eyes, 0, 0, hEyeMargin) != nil {
		errors++
	}
	if errors > 0 {
		return normalized, false
	}
	return normalized, true
}
