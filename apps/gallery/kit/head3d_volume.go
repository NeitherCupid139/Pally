package kit

// [INPUT]: 移植自旧 oba/volume.ts（由 2D 轮廓距离场推演 3D 高度场并预切 Z 轴截面：inflate 圆角薄片 / revolve-y 旋转体 / revolve-x 共享轴旋转体）
// [INPUT]: Adapted from open-bot-avatar (https://github.com/DominikScholz/open-bot-avatar), Copyright (c) Dominik Scholz — MIT License
// [OUTPUT]: 提供 h3BuildVolume、h3Volume/h3VolumePart/h3VolumeSlice、h3ErosionAt/h3InsetAt/h3SurfaceZ 与眼位平面计算
// [POS]: gallery/kit 的 AgentHead3D 本体基础层（体积切片生成；渲染器只消费 z 切片）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"math"
	"sort"
)

type h3PartKind string

const (
	h3Inflate  h3PartKind = "inflate"
	h3RevolveX h3PartKind = "revolve-x"
	h3RevolveY h3PartKind = "revolve-y"
)

// h3SliceBox 是切片平面包围盒。
type h3SliceBox struct{ X, Y, W, H float64 }

// h3VolumeSlice 是一张截面（'z'：平面 z=at、路径在 (x,y)；'x'：平面 x=at、路径在 (u=-z,y)）。
type h3VolumeSlice struct {
	Axis    string
	At      float64
	Loops   [][]h3Pt
	EvenOdd bool
	Box     h3SliceBox
	Inset   float64
}

// h3VolumePart 是一个 3D 部件（高度场切片组）。
type h3VolumePart struct {
	Kind      h3PartKind
	Polys     [][]h3Pt
	Bounds    h3Bounds
	Center    h3Pt
	Thickness float64
	Depth     float64
	Rxy, Rz   float64
	Axis      float64
	HasAxis   bool
	ZSlices   []h3VolumeSlice
	XSlices   []h3VolumeSlice
	Height    func(x, y float64) float64
	ensureX   func() []h3VolumeSlice
	xBuilt    bool
	buildXNow func()
}

// EnsureXSlices 惰性构建 x 切片（includeX=false 时）。
func (p *h3VolumePart) EnsureXSlices() []h3VolumeSlice {
	if !p.xBuilt && p.ensureX != nil {
		p.XSlices = p.ensureX()
		p.xBuilt = true
	}
	return p.XSlices
}

// h3EyePlane 是眼位切平面。
type h3EyePlane struct{ X, Y, Z, Dzdx, Dzdy float64 }

// h3Volume 是整只造型的体积（部件 + 眼位）。
type h3Volume struct {
	Parts     []*h3VolumePart
	Bounds    h3Bounds
	EyePart   int
	EyeZ      [2]float64
	EyeScale  float64
	EyePlanes [2]h3EyePlane
}

// h3BuildOptions 是 buildVolume 选项（渲染器口径：includeX/includeEyes=false）。
type h3BuildOptions struct {
	IncludeX         bool
	IncludeEyes      bool
	StepScale        float64
	SliceDensity     float64
	ForceInflate     bool
	PartForceInflate []int
}

const (
	h3MaxPartDepth   = 30.0
	h3EyeBoost       = 1.45
	h3EyeBoostPad    = 3.0
	h3FaceRoomTarget = 4.5
	h3MaxXSlices     = 40
	h3Thin           = 4.0
	h3ThinReach      = 5.0
	h3ThinMargin     = 2.0
	h3FineZ          = 0.6
)

// h3Fillet 是 inflate 部件的深度与圆角半径。
type h3Fillet struct{ Depth, Rxy, Rz float64 }

// h3ErosionAt 求 inflate 部件在深度 z 处的轮廓内缩（椭圆圆角）。
func h3ErosionAt(f h3Fillet, z float64) float64 {
	half := f.Depth / 2
	if f.Rz <= 0 {
		return 0
	}
	u := (math.Abs(z) - (half - f.Rz)) / f.Rz
	if u <= 0 {
		return 0
	}
	v := math.Min(1, u)
	return f.Rxy * (1 - math.Sqrt(math.Max(0, 1-v*v)))
}

// h3InsetAt 求达到 level 需内缩多远（surfaceZ 逆）。
func h3InsetAt(f h3Fillet, level float64) float64 {
	half := f.Depth / 2
	if f.Rxy <= 0 || f.Rz <= 0 || level <= half-f.Rz {
		return 0
	}
	if level >= half {
		return f.Rxy
	}
	s := (level - (half - f.Rz)) / f.Rz
	return f.Rxy * (1 - math.Sqrt(math.Max(0, 1-s*s)))
}

// h3SurfaceZ 求距轮廓 dist 处的 inflate 前表面深度。
func h3SurfaceZ(f h3Fillet, dist float64) float64 {
	half := f.Depth / 2
	if f.Rxy <= 0 || dist >= f.Rxy {
		return half
	}
	k := 1 - math.Max(0, dist)/f.Rxy
	return half - f.Rz + math.Sqrt(math.Max(0, 1-k*k))*f.Rz
}

// h3PartDepth 是 inflate 深度启发式。
func h3PartDepth(thickness float64, b h3Bounds, volume float64) float64 {
	long := math.Max(b.MaxX-b.MinX, b.MaxY-b.MinY)
	raw := 0.8 * math.Max(thickness, math.Min(0.4*long, 2.4*thickness))
	return math.Min(h3MaxPartDepth, math.Max(3, raw)) * volume
}

// h3EdgeDistance 是到最近边的距离。
func h3EdgeDistance(polys [][]h3Pt, x, y float64) float64 {
	best := math.Inf(1)
	for _, poly := range polys {
		for i, j := 0, len(poly)-1; i < len(poly); j = i - 1 {
			d := math.Sqrt(h3SegDist2(x, y, poly[j][0], poly[j][1], poly[i][0], poly[i][1]))
			if d < best {
				best = d
			}
			i++
		}
	}
	return best
}

// h3InsideDistance 是内侧距离（外侧 0）。
func h3InsideDistance(polys [][]h3Pt, x, y float64) float64 {
	if h3IsInside(polys, x, y) {
		return h3EdgeDistance(polys, x, y)
	}
	return 0
}

func h3Crossings(polys [][]h3Pt, rows bool, s float64) []float64 {
	out := []float64{}
	a, b := 0, 1
	if rows {
		a, b = 1, 0
	}
	for _, poly := range polys {
		for i, j := 0, len(poly)-1; i < len(poly); j = i - 1 {
			p := poly[j]
			q := poly[i]
			if (p[a] <= s && q[a] > s) || (q[a] <= s && p[a] > s) {
				out = append(out, p[b]+((s-p[a])*(q[b]-p[b]))/(q[a]-p[a]))
			}
			i++
		}
	}
	sort.Float64s(out)
	return out
}

type h3Profile struct {
	Start, Step float64
	R           []float64
}

func h3RevolveProfile(polys [][]h3Pt, rows bool, lo, hi, center float64, stepScale float64) *h3Profile {
	if stepScale == 0 {
		stepScale = 1
	}
	step := 0.2 * stepScale
	n := int(math.Max(2, math.Ceil((hi-lo)/step)+1))
	r := make([]float64, n)
	span := 0.0
	mids := []float64{}
	for k := 0; k < n; k++ {
		s := math.Min(hi-0.01, math.Max(lo+0.01, lo+float64(k)*step))
		xs := h3Crossings(polys, rows, s)
		if len(xs) == 0 {
			continue
		}
		if len(xs) != 2 {
			return nil
		}
		r[k] = (xs[1] - xs[0]) / 2
		span = math.Max(span, xs[1]-xs[0])
		mids = append(mids, (xs[0]+xs[1])/2)
	}
	tol := math.Max(0.8, 0.04*span)
	if len(mids) == 0 {
		return nil
	}
	for _, m := range mids {
		if math.Abs(m-center) > tol {
			return nil
		}
	}
	return &h3Profile{Start: lo, Step: step, R: r}
}

func h3RadiusAt(p *h3Profile, s float64) float64 {
	t := (s - p.Start) / p.Step
	if t < 0 || t > float64(len(p.R)-1) {
		return 0
	}
	k := int(math.Min(float64(len(p.R)-2), math.Floor(t)))
	return p.R[k] + (p.R[k+1]-p.R[k])*(t-float64(k))
}

type h3Surface struct {
	Kind    h3PartKind
	Fillet  h3Fillet
	Profile *h3Profile
	Axis    float64
	V       float64
}

func h3SurfaceHeight(s h3Surface, x, y, sd float64) float64 {
	if s.Kind == h3Inflate {
		return h3SurfaceZ(s.Fillet, sd)
	}
	p := s.Profile
	if s.Kind == h3RevolveX {
		r := h3RadiusAt(p, x)
		return s.V * math.Sqrt(math.Max(0, r*r-(y-s.Axis)*(y-s.Axis)))
	}
	r := h3RadiusAt(p, y)
	return s.V * math.Sqrt(math.Max(0, r*r-(x-s.Axis)*(x-s.Axis)))
}

// h3RevolveAxis 求共享水平旋转轴（若整身看起来像车削体）。
func h3RevolveAxis(body h3BodyAnalysis) (float64, bool) {
	b := body.Bounds
	outlines := []h3BodySubpath{}
	for _, sp := range body.Subpaths {
		if !sp.Hole {
			outlines = append(outlines, sp)
		}
	}
	if len(outlines) < 2 || b.MaxX-b.MinX < 1.1*(b.MaxY-b.MinY) {
		return 0, false
	}
	axis := (b.MinY + b.MaxY) / 2
	for _, o := range outlines {
		ob := h3BoundsOf(o.Polys)
		if math.Abs((ob.MinY+ob.MaxY)/2-axis) > 1.5 {
			return 0, false
		}
	}
	filled, off := 0, 0
	xs := []float64{}
	for x := b.MinX + 0.5; x < b.MaxX; x++ {
		xs = append(xs, x)
	}
	index := h3EdgeBandsOf(body.Polys)
	for y := b.MinY + 0.5; y < axis; y++ {
		top := index.InsideRow(y, xs)
		bottom := index.InsideRow(2*axis-y, xs)
		for k := range xs {
			if top[k] != 0 || bottom[k] != 0 {
				filled++
			}
			if top[k] != bottom[k] {
				off++
			}
		}
	}
	if filled > 0 && float64(off)/float64(filled) < 0.02 {
		return axis, true
	}
	return 0, false
}

type h3Grid struct {
	X0, Y0, Step float64
	Nx, Ny       int
	Sd           []float64
	H            []float64
	Inside       []uint8
}

func h3MakeSampleGrid(polys [][]h3Pt, b h3Bounds, step float64, index *h3EdgeIndex) h3Grid {
	pad := 1.0
	x0 := b.MinX - pad
	y0 := b.MinY - pad
	nx := int(math.Ceil((b.MaxX-b.MinX+2*pad)/step)) + 1
	ny := int(math.Ceil((b.MaxY-b.MinY+2*pad)/step)) + 1
	sd := index.Distances(h3SampleGrid{X0: x0, Y0: y0, Step: step, Nx: nx, Ny: ny})
	inside := make([]uint8, nx*ny)
	xs := make([]float64, nx)
	for i := range xs {
		xs[i] = x0 + float64(i)*step
	}
	rows := h3EdgeBandsOf(polys)
	for j := 0; j < ny; j++ {
		row := rows.InsideRow(y0+float64(j)*step, xs)
		copy(inside[j*nx:], row)
		for i := 0; i < nx; i++ {
			if row[i] == 0 {
				sd[j*nx+i] = -sd[j*nx+i]
			}
		}
	}
	return h3Grid{X0: x0, Y0: y0, Step: step, Nx: nx, Ny: ny, Sd: sd, H: make([]float64, nx*ny), Inside: inside}
}

func h3GridThickness(polys [][]h3Pt, b h3Bounds, step float64, index *h3EdgeIndex) float64 {
	pad := 1.0
	nx := int(math.Ceil((b.MaxX-b.MinX+2*pad)/step)) + 1
	ny := int(math.Ceil((b.MaxY-b.MinY+2*pad)/step)) + 1
	return 2 * index.Widest(h3SampleGrid{X0: b.MinX - pad, Y0: b.MinY - pad, Step: step, Nx: nx, Ny: ny}, h3EdgeBandsOf(polys))
}

func h3SampleHeights(g *h3Grid, surface h3Surface) {
	for j := 0; j < g.Ny; j++ {
		y := g.Y0 + float64(j)*g.Step
		for i := 0; i < g.Nx; i++ {
			k := j*g.Nx + i
			if g.Inside[k] != 0 {
				g.H[k] = h3SurfaceHeight(surface, g.X0+float64(i)*g.Step, y, g.Sd[k])
			}
		}
	}
}

func h3LoopBox(loops [][]h3Pt) h3SliceBox {
	b := h3BoundsOf(loops)
	return h3SliceBox{X: b.MinX, Y: b.MinY, W: b.MaxX - b.MinX, H: b.MaxY - b.MinY}
}

type h3CellBox struct{ I0, I1, J0, J1 int }

type h3LevelCut func(level float64, box *h3CellBox) [][]h3Pt

func h3InsetCuts(g *h3Grid, fillet h3Fillet) h3LevelCut {
	whole := h3Field{Values: g.Sd, Nx: g.Nx, Ny: g.Ny, X0: g.X0, Y0: g.Y0, Step: g.Step}
	rangeMin, rangeMax := h3RunRange(g.Sd, g.Nx, g.Ny)
	flat := make([]uint8, len(rangeMin))
	return func(level float64, box *h3CellBox) [][]h3Pt {
		drop := h3InsetAt(fillet, level)
		if box == nil {
			for k := range flat {
				if rangeMin[k]-drop >= 0 || rangeMax[k]-drop < 0 {
					flat[k] = 1
				} else {
					flat[k] = 0
				}
			}
			return h3ContourOutlines(whole, drop, 0.04, flat)
		}
		i0 := maxInt(0, box.I0-1)
		i1 := minInt(g.Nx-1, box.I1+1)
		j0 := maxInt(0, box.J0-1)
		j1 := minInt(g.Ny-1, box.J1+1)
		nx := i1 - i0 + 1
		ny := j1 - j0 + 1
		values := make([]float64, nx*ny)
		for j := 0; j < ny; j++ {
			for i := 0; i < nx; i++ {
				sd := g.Sd[(j+j0)*g.Nx+i+i0]
				v := math.Min(sd-drop, sd)
				values[j*nx+i] = math.Min(v, g.Step*math.Min(math.Min(float64(i+i0-box.I0), float64(box.I1-i-i0)), math.Min(float64(j+j0-box.J0), float64(box.J1-j-j0))))
			}
		}
		return h3ContourOutlines(h3Field{Values: values, Nx: nx, Ny: ny, X0: g.X0 + float64(i0)*g.Step, Y0: g.Y0 + float64(j0)*g.Step, Step: g.Step}, 0, 0.04, nil)
	}
}

func h3RevolveCuts(g *h3Grid, surface h3Surface) h3LevelCut {
	nx, ny := g.Nx, g.Ny
	v, axis := surface.V, surface.Axis
	p := surface.Profile
	alongX := surface.Kind == h3RevolveX
	base := make([]float64, nx*ny)
	over := make([]float64, nx*ny)
	for j := 0; j < ny; j++ {
		y := g.Y0 + float64(j)*g.Step
		for i := 0; i < nx; i++ {
			x := g.X0 + float64(i)*g.Step
			var r, t float64
			if alongX {
				r = h3RadiusAt(p, x)
				t = y - axis
			} else {
				r = h3RadiusAt(p, y)
				t = x - axis
			}
			base[j*nx+i] = r*r - t*t
			over[j*nx+i] = 2 * math.Max(r, 0.5)
		}
	}
	values := make([]float64, nx*ny)
	field := h3Field{Values: values, Nx: nx, Ny: ny, X0: g.X0, Y0: g.Y0, Step: g.Step}
	riseMin, riseMax := h3RunRange(base, nx, ny)
	edgeMin, edgeMax := h3RunRange(g.Sd, nx, ny)
	runs := h3RunsOf(nx)
	flat := make([]uint8, len(riseMin))
	return func(level float64, box *h3CellBox) [][]h3Pt {
		drop := math.Pow(level/math.Max(v, 1e-6), 2)
		for k := range flat {
			out := riseMax[k]-drop < 0 || edgeMax[k] < 0
			within := riseMin[k]-drop >= 0 && edgeMin[k] >= 0
			if out || within {
				flat[k] = 1
				continue
			}
			flat[k] = 0
			r := k % runs
			j := (k - r) / runs
			for q := j*nx + r*h3Run; q <= j*nx+minInt(nx-1, (r+1)*h3Run); q++ {
				values[q] = math.Min((base[q]-drop)/over[q], g.Sd[q])
				values[q+nx] = math.Min((base[q+nx]-drop)/over[q+nx], g.Sd[q+nx])
			}
		}
		return h3ContourOutlines(field, 0, 0.04, flat)
	}
}

type h3ThinBox struct {
	h3CellBox
	Top float64
}

func h3ThinBoxes(g *h3Grid) []h3ThinBox {
	nx, ny := g.Nx, g.Ny
	reach := int(math.Ceil(h3ThinReach / g.Step))
	wide := make([]uint8, nx*ny)
	near := make([]uint8, nx*ny)
	count := make([]int, maxInt(nx, ny)+1)
	for j := 0; j < ny; j++ {
		for i := 0; i < nx; i++ {
			count[i+1] = count[i]
			if g.Sd[j*nx+i] >= h3Thin {
				count[i+1]++
			}
		}
		for i := 0; i < nx; i++ {
			hi := count[minInt(nx, i+reach+1)]
			lo := count[maxInt(0, i-reach)]
			if hi > lo {
				wide[j*nx+i] = 1
			}
		}
	}
	for i := 0; i < nx; i++ {
		for j := 0; j < ny; j++ {
			count[j+1] = count[j]
			if wide[j*nx+i] != 0 {
				count[j+1]++
			}
		}
		for j := 0; j < ny; j++ {
			hi := count[minInt(ny, j+reach+1)]
			lo := count[maxInt(0, j-reach)]
			if hi > lo {
				near[j*nx+i] = 1
			}
		}
	}
	thin := func(k int) bool { return g.Sd[k] > 0 && near[k] == 0 }
	seen := make([]uint8, nx*ny)
	grow := int(math.Ceil(h3ThinMargin / g.Step))
	boxes := []h3ThinBox{}
	for start := 0; start < nx*ny; start++ {
		if seen[start] != 0 || !thin(start) {
			continue
		}
		box := h3ThinBox{h3CellBox{I0: nx, I1: -1, J0: ny, J1: -1}, 0}
		cells := 0
		stack := []int{start}
		seen[start] = 1
		for len(stack) > 0 {
			k := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			i := k % nx
			j := (k - i) / nx
			cells++
			box.Top = math.Max(box.Top, g.H[k])
			box.I0 = minInt(box.I0, i)
			box.I1 = maxInt(box.I1, i)
			box.J0 = minInt(box.J0, j)
			box.J1 = maxInt(box.J1, j)
			for _, n := range []int{idxOr(i > 0, k-1, -1), idxOr(i < nx-1, k+1, -1), idxOr(j > 0, k-nx, -1), idxOr(j < ny-1, k+nx, -1)} {
				if n >= 0 && seen[n] == 0 && thin(n) {
					seen[n] = 1
					stack = append(stack, n)
				}
			}
		}
		if float64(cells)*g.Step*g.Step < 2 {
			continue
		}
		boxes = append(boxes, h3ThinBox{
			h3CellBox{I0: maxInt(0, box.I0-grow), I1: minInt(nx-1, box.I1+grow), J0: maxInt(0, box.J0-grow), J1: minInt(ny-1, box.J1+grow)},
			box.Top,
		})
	}
	for a := 0; a < len(boxes); a++ {
		for b := a + 1; b < len(boxes); b++ {
			p, q := boxes[a], boxes[b]
			if p.I0 > q.I1 || q.I0 > p.I1 || p.J0 > q.J1 || q.J0 > p.J1 {
				continue
			}
			boxes[a] = h3ThinBox{h3CellBox{minInt(p.I0, q.I0), maxInt(p.I1, q.I1), minInt(p.J0, q.J0), maxInt(p.J1, q.J1)}, math.Max(p.Top, q.Top)}
			boxes = append(boxes[:b], boxes[b+1:]...)
			b = a
		}
	}
	return boxes
}

func idxOr(cond bool, v, alt int) int {
	if cond {
		return v
	}
	return alt
}

func h3ColumnLoops(g *h3Grid, c0, c1 int, surface h3Surface) [][]h3Pt {
	loops := [][]h3Pt{}
	sd := make([]float64, g.Ny)
	h := make([]float64, g.Ny)
	for j := range sd {
		sd[j] = math.Inf(-1)
	}
	for j := 0; j < g.Ny; j++ {
		for c := c0; c <= c1; c++ {
			k := j*g.Nx + c
			if g.Sd[k] > sd[j] {
				sd[j] = g.Sd[k]
			}
			if g.Sd[k] > 0 && g.H[k] > h[j] {
				h[j] = g.H[k]
			}
		}
	}
	xy := make([]float64, 0, 4*(g.Ny+2))
	j := 0
	for j < g.Ny {
		if sd[j] <= 0 {
			j++
			continue
		}
		j0 := j
		for j < g.Ny && sd[j] > 0 {
			j++
		}
		j1 := j - 1
		n := 0
		xy = xy[:0]
		if j0 > 0 {
			n = h3RimPoint(g, c0, c1, surface, sd, h, j0, j0-1, xy, n)
			xy = xy[:n]
		} else {
			xy = append(xy, h[j0], g.Y0+float64(j0)*g.Step)
			n += 2
		}
		for k := j0; k <= j1; k++ {
			xy = append(xy, h[k], g.Y0+float64(k)*g.Step)
			n += 2
		}
		if j1 < g.Ny-1 {
			n = h3RimPoint(g, c0, c1, surface, sd, h, j1, j1+1, xy, n)
			xy = xy[:n]
		} else {
			xy = append(xy, h[j1], g.Y0+float64(j1)*g.Step)
			n += 2
		}
		top := math.Inf(-1)
		for k := 0; k < n; k += 2 {
			top = math.Max(top, xy[k])
		}
		if top < 0.05 {
			continue
		}
		for k := n - 2; k >= 0; k -= 2 {
			xy = append(xy, -xy[k], xy[k+1])
		}
		loops = append(loops, h3SimplifiedLoop(append([]float64{}, xy...), len(xy)/2, 0.04))
	}
	return loops
}

func h3RimPoint(g *h3Grid, c0, c1 int, surface h3Surface, sd, h []float64, inside, outside int, xy []float64, n int) int {
	yIn := g.Y0 + float64(inside)*g.Step
	y := yIn + ((g.Y0+float64(outside)*g.Step-yIn)*sd[inside])/(sd[inside]-sd[outside])
	top := 0.0
	for c := c0; c <= c1; c++ {
		top = math.Max(top, h3SurfaceHeight(surface, g.X0+float64(c)*g.Step, y, 0))
	}
	if len(xy) < n+2 {
		xy = append(xy, 0, 0)
	}
	xy[n] = math.Min(h[inside], top)
	xy[n+1] = y
	return n + 2
}

func h3LoopArea(loop []h3Pt) float64 {
	a := 0.0
	for i, j := 0, len(loop)-1; i < len(loop); j = i - 1 {
		a += loop[j][0]*loop[i][1] - loop[i][0]*loop[j][1]
		i++
	}
	return a * 0.5
}

func h3Levels(flat, round float64, steps int, maxAngleRatio float64) []float64 {
	if maxAngleRatio == 0 {
		maxAngleRatio = 1
	}
	out := []float64{}
	capv := (math.Pi / 2) * maxAngleRatio
	for k := 1; k < steps; k++ {
		out = append(out, flat+round*math.Sin(float64(k)/float64(steps)*capv))
	}
	return out
}

// h3BuildVolume 由形体分析生成体积（渲染器口径由 opts 控制）。
func h3BuildVolume(bodyPath string, eyes h3Eyes, volume float64, body h3BodyAnalysis, options h3BuildOptions) h3Volume {
	includeX := options.IncludeX
	includeEyes := options.IncludeEyes
	stepScale := math.Max(0.5, options.StepScale)
	if options.StepScale == 0 {
		stepScale = 1
	}
	sliceDensity := math.Max(0.35, math.Min(1, options.SliceDensity))
	if options.SliceDensity == 0 {
		sliceDensity = 1
	}
	forcedSet := map[int]bool{}
	for _, idx := range options.PartForceInflate {
		forcedSet[idx] = true
	}
	outlines := []h3BodySubpath{}
	holesList := []h3BodySubpath{}
	for _, sp := range body.Subpaths {
		if sp.Hole {
			holesList = append(holesList, sp)
		} else {
			outlines = append(outlines, sp)
		}
	}
	v := 1.0
	if !math.IsNaN(volume) && !math.IsInf(volume, 0) {
		v = math.Max(0, volume)
	}
	xAxis, hasXAxis := h3RevolveAxis(body)

	parts := make([]*h3VolumePart, len(outlines))
	for partIdx, o := range outlines {
		cuts := []h3BodySubpath{}
		for _, hole := range holesList {
			if hole.Probe != nil && h3IsInside(o.Polys, hole.Probe[0], hole.Probe[1]) {
				cuts = append(cuts, hole)
			}
		}
		polys := [][]h3Pt{}
		polys = append(polys, o.Polys...)
		for _, h := range cuts {
			polys = append(polys, h.Polys...)
		}
		b := h3BoundsOf(o.Polys)
		center := h3Pt{(b.MinX + b.MaxX) / 2, (b.MinY + b.MaxY) / 2}
		minDim := math.Min(b.MaxX-b.MinX, b.MaxY-b.MinY)
		step := math.Max(0.25*stepScale, math.Min(0.45*stepScale, (minDim/24)*stepScale))

		kind := h3Inflate
		var profile *h3Profile
		forcedInflate := options.ForceInflate || forcedSet[partIdx]
		if !forcedInflate {
			if hasXAxis {
				profile = h3RevolveProfile(polys, false, b.MinX, b.MaxX, xAxis, stepScale)
				if profile != nil {
					kind = h3RevolveX
				}
			} else if len(outlines) > 1 && len(cuts) == 0 {
				profile = h3RevolveProfile(polys, true, b.MinY, b.MaxY, center[0], stepScale)
				if profile != nil {
					kind = h3RevolveY
				}
			}
		}

		index := h3NewEdgeIndex(polys)
		var thickness, depth, rxy, rz, axis float64
		hasAxis := false
		if kind == h3Inflate || profile == nil {
			thickness = h3GridThickness(polys, b, math.Max(step, 0.6), index)
			depth = h3PartDepth(thickness, b, v)
			rxy = math.Min(thickness/2, depth/2) * 0.9
			rz = (depth / 2) * 0.85
		} else {
			if kind == h3RevolveX {
				axis = xAxis
			} else {
				axis = center[0]
			}
			hasAxis = true
			radius := 0.0
			for _, rv := range profile.R {
				radius = math.Max(radius, rv)
			}
			thickness = 2 * radius
			depth = 2 * radius * v
		}
		surface := h3Surface{Kind: kind, Fillet: h3Fillet{Depth: depth, Rxy: rxy, Rz: rz}, Profile: profile, Axis: axis, V: v}
		filled := h3EdgeBandsOf(polys)
		height := func(x, y float64) float64 {
			if filled.Winding(x, y) != 0 {
				sd := 0.0
				if kind == h3Inflate {
					sd = index.Distance(x, y)
				}
				return h3SurfaceHeight(surface, x, y, sd)
			}
			return 0
		}

		core := h3VolumeSlice{Axis: "z", At: 0, Loops: polys, EvenOdd: false, Box: h3SliceBox{X: b.MinX, Y: b.MinY, W: b.MaxX - b.MinX, H: b.MaxY - b.MinY}, Inset: 0}
		zSlices := []h3VolumeSlice{core}
		xSlices := []h3VolumeSlice{}
		half := depth / 2
		part := h3VolumePart{
			Kind: kind, Polys: polys, Bounds: b, Center: center, Thickness: thickness, Depth: depth, Rxy: rxy, Rz: rz,
			Axis: axis, HasAxis: hasAxis, ZSlices: zSlices, XSlices: xSlices, Height: height,
		}
		xBuilt := includeX || half <= 0.05
		part.xBuilt = xBuilt
		parts[partIdx] = &part
		buildXFromGrid := func(g *h3Grid) {
			width := b.MaxX - b.MinX
			maxX := int(math.Max(12, math.Round(h3MaxXSlices*sliceDensity)))
			every := int(math.Max(1, math.Round(math.Max(1.1, width/float64(maxX))/g.Step)))
			before := (every - 1) / 2
			for i := 1; i < g.Nx-1; i += every {
				loops := h3ColumnLoops(g, maxInt(0, i-before), minInt(g.Nx-1, i-before+every-1), surface)
				if len(loops) > 0 {
					part.XSlices = append(part.XSlices, h3VolumeSlice{Axis: "x", At: g.X0 + float64(i)*g.Step, Loops: loops, EvenOdd: true, Box: h3LoopBox(loops), Inset: 0})
				}
			}
			part.xBuilt = true
		}
		if half > 0.05 {
			g := h3MakeSampleGrid(polys, b, step, index)
			h3SampleHeights(&g, surface)
			var steps int
			if kind == h3Inflate {
				steps = int(math.Max(4, math.Min(14, math.Round((rz/0.8)*sliceDensity))))
			} else {
				steps = int(math.Max(6, math.Min(18, math.Round((half/1.0)*sliceDensity))))
			}
			var ls []float64
			if kind == h3Inflate {
				ls = append([]float64{half - rz}, h3Levels(half-rz, rz, steps, 0.96)...)
			} else {
				ls = h3Levels(0, half, steps, 0.945)
			}
			var cut h3LevelCut
			if kind == h3Inflate {
				cut = h3InsetCuts(&g, surface.Fillet)
			} else {
				cut = h3RevolveCuts(&g, surface)
			}
			addLevel := func(level float64, box *h3CellBox) bool {
				rawLoops := cut(level, box)
				loops := rawLoops
				if box == nil {
					loops = [][]h3Pt{}
					for _, lp := range rawLoops {
						if math.Abs(h3LoopArea(lp)) >= 1.8 {
							loops = append(loops, lp)
						}
					}
				}
				if len(loops) == 0 {
					return false
				}
				inset := math.Inf(1)
				k := 0
				for _, loop := range loops {
					for _, p := range loop {
						if k%3 == 0 {
							inset = math.Min(inset, index.Distance(p[0], p[1]))
						}
						k++
					}
				}
				slice := h3VolumeSlice{Axis: "z", Loops: loops, EvenOdd: true, Box: h3LoopBox(loops), Inset: inset}
				plus := slice
				plus.At = level
				minus := slice
				minus.At = -level
				part.ZSlices = append(part.ZSlices, plus, minus)
				return true
			}
			used := []float64{0}
			for _, level := range ls {
				if level >= 0.02 && addLevel(level, nil) {
					used = append(used, level)
				}
			}
			fineZ := h3FineZ / sliceDensity
			thin := []h3ThinBox{}
			if kind == h3Inflate {
				thin = h3ThinBoxes(&g)
			}
			for _, tbox := range thin {
				box := tbox
				for k := 1; k < len(used) && used[k-1] < box.Top; k++ {
					a := used[k-1]
					gap := used[k] - a
					m := int(math.Ceil(gap/fineZ - 1e-9))
					for q := 1; q < m && a+(gap*float64(q))/float64(m) < box.Top; q++ {
						addLevel(a+(gap*float64(q))/float64(m), &box.h3CellBox)
					}
				}
			}
			sort.Slice(part.ZSlices, func(i, j int) bool { return part.ZSlices[i].At < part.ZSlices[j].At })
			if includeX {
				buildXFromGrid(&g)
			}
		}
		part.ensureX = func() []h3VolumeSlice {
			if !part.xBuilt {
				g := h3MakeSampleGrid(polys, b, step, index)
				h3SampleHeights(&g, surface)
				buildXFromGrid(&g)
			}
			return part.XSlices
		}
	}

	centers := h3EyeCenters(eyes)
	eyePart := 0
	bestZ := math.Inf(-1)
	for i := range parts {
		part := parts[i]
		skip := false
		zmin := math.Inf(1)
		for _, c := range centers {
			z := part.Height(c[0], c[1])
			if z <= 0 {
				skip = true
				break
			}
			zmin = math.Min(zmin, z)
		}
		if skip {
			continue
		}
		if zmin > bestZ {
			bestZ = zmin
			eyePart = i
		}
	}
	if !includeEyes {
		zero := h3EyePlane{X: eyes.X, Y: eyes.Y}
		return h3Volume{Parts: parts, Bounds: body.Bounds, EyePart: eyePart, EyeZ: [2]float64{0, 0}, EyeScale: eyes.Scale, EyePlanes: [2]h3EyePlane{zero, zero}}
	}
	eyeScale := h3BoostedEyeScale(body, eyes)
	host := parts[eyePart]
	haveHost := len(parts) > 0
	w := (hEyeW*eyeScale)/2 + hGazeX*eyeScale
	hh := (hEyeH*eyeScale)/2 + hGazeY*eyeScale
	var eyeZ [2]float64
	for ci, c := range centers {
		top := 0.0
		if haveHost {
			for _, fx := range []float64{-1, -0.5, 0, 0.5, 1} {
				for _, fy := range []float64{-1, -0.5, 0, 0.5, 1} {
					top = math.Max(top, host.Height(c[0]+fx*w, c[1]+fy*hh))
				}
			}
		}
		eyeZ[ci] = top
	}
	var planes [2]h3EyePlane
	for ci, c := range centers {
		if !haveHost {
			planes[ci] = h3EyePlane{X: c[0], Y: c[1]}
			continue
		}
		e := 0.75
		planes[ci] = h3EyePlane{
			X: c[0], Y: c[1], Z: host.Height(c[0], c[1]),
			Dzdx: (host.Height(c[0]+e, c[1]) - host.Height(c[0]-e, c[1])) / (2 * e),
			Dzdy: (host.Height(c[0], c[1]+e) - host.Height(c[0], c[1]-e)) / (2 * e),
		}
	}
	return h3Volume{Parts: parts, Bounds: body.Bounds, EyePart: eyePart, EyeZ: eyeZ, EyeScale: eyeScale, EyePlanes: planes}
}

// h3BoostedEyeScale 求不越轮廓留白的最大眼缩放（EYE_BOOST 档梯）。
func h3BoostedEyeScale(body h3BodyAnalysis, eyes h3Eyes) float64 {
	for _, k := range []float64{h3EyeBoost, 1.38, 1.3, 1.22, 1.15, 1.08} {
		scaled := eyes
		scaled.Scale = eyes.Scale * k
		if h3DrawnEyesFit(body.Polys, scaled, 0, 0, h3EyeBoostPad) == nil {
			return eyes.Scale * k
		}
	}
	return eyes.Scale
}
