package kit

// [INPUT]: 移植自旧 agent-head-3d.tsx（CompiledVolume 编译、深度排序切片绘制、顶部开口、棚拍高光、贴纸表情、呼吸微动状态机）
// [INPUT]: Adapted from open-bot-avatar (https://github.com/DominikScholz/open-bot-avatar), Copyright (c) Dominik Scholz — MIT License
// [OUTPUT]: 提供 AgentHead3D 组件（character/state 函数驱动；animated=false 走静态单帧路径）
// [POS]: gallery/kit 的 AgentHead3D 本体；3D 视角固定居中微侧（禁止拖动旋转），与旧本体同口径
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"math"
	"math/rand/v2"
	"sort"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

const (
	h3View      = 112.0
	h3ViewPad   = 6.0
	h3BaseYaw   = -0.14
	h3BasePitch = -0.2
	h3BaseRoll  = 0.02

	h3GazeLead = 1.05
	h3GazeHold = 0.5
	h3GazeK    = 240.0
	h3GazeC    = 28.0
)

var h3GazeSpan = [2]float64{0.36, 0.24}

func h3EaseElasticOut(t float64) float64 {
	if t <= 0 {
		return 0
	}
	if t >= 1 {
		return 1
	}
	return 1 - math.Exp(-6.2*t)*math.Cos(t*math.Pi*2.15)
}

func h3EaseInQuad(t float64) float64 { return t * t }

// --- 棚拍光影色阶 ---

func h3HexToHSL(hex string) (h, sHue, l float64) {
	if len(hex) != 7 || hex[0] != '#' {
		return 0, 0, 0.5
	}
	n := 0
	for _, c := range hex[1:] {
		n *= 16
		switch {
		case c >= '0' && c <= '9':
			n += int(c - '0')
		case c >= 'a' && c <= 'f':
			n += int(c-'a') + 10
		case c >= 'A' && c <= 'F':
			n += int(c-'A') + 10
		}
	}
	r := float64((n>>16)&255) / 255
	g := float64((n>>8)&255) / 255
	b := float64(n&255) / 255
	maxv := math.Max(r, math.Max(g, b))
	minv := math.Min(r, math.Min(g, b))
	l = (maxv + minv) / 2
	if maxv == minv {
		return 0, 0, l
	}
	d := maxv - minv
	if l > 0.5 {
		sHue = d / (2 - maxv - minv)
	} else {
		sHue = d / (maxv + minv)
	}
	if maxv == r {
		h = (g-b)/d + b2f(g < b)
	} else if maxv == g {
		h = (b-r)/d + 2
	} else {
		h = (r-g)/d + 4
	}
	return h * 60, sHue, l
}

func b2f(b bool) float64 {
	if b {
		return 6
	}
	return 0
}

func h3HSLToColor(h, sHue, l float64) s.Color {
	hh := math.Mod(math.Mod(h, 360)+360, 360)
	ss := h3Clamp(sHue, 0, 1)
	ll := h3Clamp(l, 0.04, 0.96)
	c := (1 - math.Abs(2*ll-1)) * ss
	x := c * (1 - math.Abs(math.Mod(hh/60, 2)-1))
	m := ll - c/2
	var r, g, b float64
	switch {
	case hh < 60:
		r, g, b = c, x, 0
	case hh < 120:
		r, g, b = x, c, 0
	case hh < 180:
		r, g, b = 0, c, x
	case hh < 240:
		r, g, b = 0, x, c
	case hh < 300:
		r, g, b = x, 0, c
	default:
		r, g, b = c, 0, x
	}
	return s.RGBA(uint8(math.Round((r+m)*255)), uint8(math.Round((g+m)*255)), uint8(math.Round((b+m)*255)), 1)
}

func h3ShiftHueToward(h, target, amount float64) float64 {
	diff := math.Mod(math.Mod(target-h, 360)+540, 360) - 180
	return h + diff*amount
}

// h3ComputeStudioStops 求切片连续四段棚拍色（主光/本色/暗部/边缘反光）。
func h3ComputeStudioStops(hex string, zt float64) [4]s.Color {
	h, sHue, l := h3HexToHSL(hex)
	isWarm := h < 72 || h > 335
	shadowTarget := 246.0
	if isWarm {
		if h > 40 && h < 72 {
			shadowTarget = 26
		} else {
			shadowTarget = 12
		}
	}
	shadowHueAmt := 0.13
	if isWarm {
		shadowHueAmt = 0.2
	}
	smoothZt := math.Pow(h3Clamp(zt, 0, 1), 0.58)
	depthL := (smoothZt - 0.68) * 0.115
	depthShift := math.Max(0, 0.58-smoothZt) * shadowHueAmt
	baseH := h
	if sHue > 0.08 {
		baseH = h3ShiftHueToward(h, shadowTarget, depthShift)
	}
	baseS := sHue
	if sHue > 0.08 {
		baseS = h3Clamp(sHue+math.Max(0, 0.5-smoothZt)*0.04, 0, 0.94)
	}
	baseL := l + depthL
	hiH, hiS := baseH, baseS
	if sHue > 0.08 {
		hiH = h3ShiftHueToward(baseH, 48, 0.1)
		hiS = h3Clamp(baseS-0.06, 0, 1)
	}
	shH, shS := baseH, baseS
	if sHue > 0.08 {
		shH = h3ShiftHueToward(baseH, shadowTarget, shadowHueAmt)
		shS = h3Clamp(baseS+0.04, 0, 0.95)
	}
	rimH := baseH
	if sHue > 0.08 {
		rimH = h3ShiftHueToward(baseH, 205, 0.08)
	}
	return [4]s.Color{
		h3HSLToColor(hiH, hiS, baseL+0.135),
		h3HSLToColor(baseH, baseS, baseL+0.015),
		h3HSLToColor(shH, shS, baseL-0.145),
		h3HSLToColor(rimH, h3Clamp(baseS*0.96, 0, 0.92), baseL-0.04),
	}
}

// --- 编译模型 ---

type h3CompiledSlice struct {
	LocalAt float64
	At      float64
	Inset   float64
	PartIdx int
	Pcx     float64
	Pcy     float64
	Gx0     float64
	Gy0     float64
	Gx1     float64
	Gy1     float64
	Stops   [4]s.Color
	Flat    s.Color
	Path    *ui.Path
}

type h3CompiledDetail struct {
	PartIdx     int
	Path        *ui.Path
	Fill        string
	HasFill     bool
	Stroke      string
	HasStroke   bool
	StrokeWidth float64
	Attach      string
	Plane       *h3EyePlane
}

type h3CompiledPartMeta struct {
	CorePath   *ui.Path
	MinX       float64
	MinY       float64
	MaxX       float64
	MaxY       float64
	Depth      float64
	ZOffset    float64
	FrontZ     float64
	FrontPlane h3EyePlane
}

type h3CompiledVolume struct {
	Spec         h3Character
	Vol          h3Volume
	Pivot        h3Pt
	BaseY        float64
	ShadowRx     float64
	Gloss        float64
	FaceCenter   h3Pt
	FaceRadius   float64
	FacePlane    h3EyePlane
	EyePartIdx   int
	PartMeta     []h3CompiledPartMeta
	WrapDetails  map[int][]h3CompiledDetail
	FrontDetails map[int][]h3CompiledDetail
	TopOpenings  []h3TopOpening
	AbovePartSet map[int]bool
	ZSlices      []h3CompiledSlice
	DetailCache  map[int][]bool
}

var h3VolumeCache = map[string]*h3CompiledVolume{}

func h3SegsToPath(segs []h3Seg) *ui.Path {
	path := &ui.Path{}
	var px, py float64
	for _, sg := range segs {
		switch sg.C {
		case 'M':
			path.MoveTo(float32(sg.X), float32(sg.Y))
			px, py = sg.X, sg.Y
		case 'L':
			path.LineTo(float32(sg.X), float32(sg.Y))
			px, py = sg.X, sg.Y
		case 'C':
			path.CubeTo(float32(sg.X1), float32(sg.Y1), float32(sg.X2), float32(sg.Y2), float32(sg.X), float32(sg.Y))
			px, py = sg.X, sg.Y
		case 'Q':
			path.QuadTo(float32(sg.X1), float32(sg.Y1), float32(sg.X), float32(sg.Y))
			px, py = sg.X, sg.Y
		case 'A':
			pts := []h3Pt{}
			h3SampleArc(px, py, sg, &pts)
			for _, q := range pts {
				path.LineTo(float32(q[0]), float32(q[1]))
			}
			px, py = sg.X, sg.Y
		case 'Z':
			path.Close()
		}
	}
	return path
}

func h3LoopsToPath(loops [][]h3Pt, evenOdd bool) *ui.Path {
	path := &ui.Path{}
	for _, loop := range loops {
		for i, q := range loop {
			if i == 0 {
				path.MoveTo(float32(q[0]), float32(q[1]))
			} else {
				path.LineTo(float32(q[0]), float32(q[1]))
			}
		}
		path.Close()
	}
	if evenOdd {
		path.FillRule(ui.EvenOdd)
	}
	return path
}

func h3PartPlane(part *h3VolumePart, x, y, zExtra float64) h3EyePlane {
	e := 0.75
	return h3EyePlane{
		X: x, Y: y, Z: part.Height(x, y) + zExtra,
		Dzdx: (part.Height(x+e, y) - part.Height(x-e, y)) / (2 * e),
		Dzdy: (part.Height(x, y+e) - part.Height(x, y-e)) / (2 * e),
	}
}

func h3CompiledVolumeFor(id string) *h3CompiledVolume {
	spec := h3CharacterSpec(id)
	if hit, ok := h3VolumeCache[spec.ID]; ok {
		return hit
	}
	defPath := spec.BodyPath
	if normalized, valid := h3ValidateAvatar(spec.ID, spec.Name, spec.BodyPath, spec.Eyes); valid {
		defPath = normalized
	}
	body := h3AnalyzeBody(defPath)
	vol := h3BuildVolume(defPath, spec.Eyes, 1, body, h3BuildOptions{
		IncludeX: false, IncludeEyes: false, StepScale: 1.05, SliceDensity: 0.92,
		ForceInflate: spec.ForceInflate, PartForceInflate: spec.PartForceInflate,
	})
	pivot := h3PivotOf(vol.Bounds)

	zSlices := []h3CompiledSlice{}
	partMeta := []h3CompiledPartMeta{}
	for partIdx, part := range vol.Parts {
		hex := spec.Color
		if partIdx < len(spec.PartColors) {
			hex = spec.PartColors[partIdx]
		}
		zOffset := 0.0
		if partIdx < len(spec.PartZOffsets) {
			zOffset = spec.PartZOffsets[partIdx]
		}
		pcx, pcy := part.Center[0], part.Center[1]
		b := part.Bounds
		halfD := math.Max(1, part.Depth/2)
		zSpan := math.Max(1, part.Depth)
		frontZ := part.Height(pcx, pcy) + zOffset
		frontPlane := h3PartPlane(part, pcx, pcy, zOffset+0.15)
		partMeta = append(partMeta, h3CompiledPartMeta{
			CorePath: h3LoopsToPath(part.Polys, false),
			MinX:     b.MinX, MinY: b.MinY, MaxX: b.MaxX, MaxY: b.MaxY,
			Depth: part.Depth, ZOffset: zOffset, FrontZ: frontZ, FrontPlane: frontPlane,
		})
		for _, sl := range part.ZSlices {
			ztFwd := h3Clamp((sl.At+halfD)/zSpan, 0, 1)
			stops := h3ComputeStudioStops(hex, ztFwd)
			zSlices = append(zSlices, h3CompiledSlice{
				LocalAt: sl.At, At: sl.At + zOffset, Inset: sl.Inset, PartIdx: partIdx,
				Pcx: pcx, Pcy: pcy, Gx0: b.MinX, Gy0: b.MinY, Gx1: b.MaxX, Gy1: b.MaxY,
				Stops: stops, Flat: stops[1], Path: h3LoopsToPath(sl.Loops, sl.EvenOdd),
			})
		}
	}

	wrapDetails := map[int][]h3CompiledDetail{}
	frontDetails := map[int][]h3CompiledDetail{}
	for _, d := range spec.Details {
		if d.PartIdx < 0 || d.PartIdx >= len(vol.Parts) {
			continue
		}
		part := vol.Parts[d.PartIdx]
		zOffset := 0.0
		if d.PartIdx < len(spec.PartZOffsets) {
			zOffset = spec.PartZOffsets[d.PartIdx]
		}
		attach := d.Attach
		if attach == "" {
			attach = "front"
		}
		var plane *h3EyePlane
		if attach == "front" && d.Anchor != nil {
			pl := h3PartPlane(part, d.Anchor[0], d.Anchor[1], zOffset+0.18)
			plane = &pl
		}
		segs, perr := h3ParsePath(d.D)
		var dpath *ui.Path
		if perr == nil {
			dpath = h3SegsToPath(segs)
		} else {
			dpath = &ui.Path{}
		}
		sw := 1.6
		if d.HasStrokeWidth {
			sw = d.StrokeWidth
		}
		item := h3CompiledDetail{
			PartIdx: d.PartIdx, Path: dpath, Fill: d.Fill, HasFill: d.Fill != "",
			Stroke: d.Stroke, HasStroke: d.Stroke != "", StrokeWidth: sw, Attach: attach, Plane: plane,
		}
		if attach == "wrap" {
			wrapDetails[d.PartIdx] = append(wrapDetails[d.PartIdx], item)
		} else {
			frontDetails[d.PartIdx] = append(frontDetails[d.PartIdx], item)
		}
	}

	topOpenings := spec.TopOpenings
	abovePartSet := map[int]bool{}
	for _, op := range topOpenings {
		for _, pi := range op.AboveParts {
			abovePartSet[pi] = true
		}
	}

	fx, fy := spec.Eyes.X, spec.Eyes.Y
	eyePartIdx := vol.EyePart
	bestFrontZ := math.Inf(-1)
	for idx, part := range vol.Parts {
		h := part.Height(fx, fy)
		if h <= 0 {
			continue
		}
		zOff := 0.0
		if idx < len(spec.PartZOffsets) {
			zOff = spec.PartZOffsets[idx]
		}
		if tot := h + zOff; tot > bestFrontZ {
			bestFrontZ = tot
			eyePartIdx = idx
		}
	}
	hostZOffset := 0.0
	if eyePartIdx < len(spec.PartZOffsets) {
		hostZOffset = spec.PartZOffsets[eyePartIdx]
	}
	facePlane := h3EyePlane{X: fx, Y: fy, Z: hostZOffset}
	if eyePartIdx >= 0 && eyePartIdx < len(vol.Parts) {
		facePlane = h3PartPlane(vol.Parts[eyePartIdx], fx, fy, hostZOffset+0.42)
	}
	faceScale := 1.0
	if spec.HasFaceScale {
		faceScale = spec.FaceScale
	}
	faceRadius := (spec.Eyes.Spacing / 0.7) * 0.94 * faceScale
	shadowRx := h3Clamp((vol.Bounds.MaxX-vol.Bounds.MinX)*0.42, 22, 36)
	gloss := 0.55
	if spec.HasGloss {
		gloss = spec.Gloss
	}

	compiled := &h3CompiledVolume{
		Spec: spec, Vol: vol, Pivot: pivot, BaseY: vol.Bounds.MaxY, ShadowRx: shadowRx,
		Gloss: gloss, FaceCenter: h3Pt{fx, fy}, FaceRadius: faceRadius, FacePlane: facePlane,
		EyePartIdx: eyePartIdx, PartMeta: partMeta, WrapDetails: wrapDetails, FrontDetails: frontDetails,
		TopOpenings: topOpenings, AbovePartSet: abovePartSet, ZSlices: zSlices,
		DetailCache: map[int][]bool{},
	}
	h3VolumeCache[spec.ID] = compiled
	return compiled
}

func h3KeptMask(model *h3CompiledVolume, pxSize float64) []bool {
	bucket := int(math.Round(pxSize/12)) * 12
	if bucket == 0 {
		bucket = 64
	}
	if mask, ok := model.DetailCache[bucket]; ok {
		return mask
	}
	gapPx := 0.48
	if bucket <= 48 {
		gapPx = 1.35
	}
	mask := h3SliceDetail(model.Vol, "z", float64(bucket), gapPx)
	if len(model.DetailCache) >= 12 {
		model.DetailCache = map[int][]bool{}
	}
	model.DetailCache[bucket] = mask
	return mask
}

func h3SliceVisibleShaded(v h3ViewBasis, sl h3CompiledSlice) bool {
	frontSide := sl.LocalAt*v.CY >= -0.01
	if frontSide || sl.Inset <= 0 {
		return true
	}
	sweep := math.Hypot(v.SY, v.CY*v.SP)
	inset := math.Min(math.Abs(v.CY), math.Abs(v.CP))
	return math.Abs(sl.LocalAt)*sweep > sl.Inset*inset
}

// --- 绘制 ---

type h3FaceDraw struct {
	Expression string
	GazeX      float64
	GazeY      float64
	Blink      float64
	Squint     float64
}

type h3DrawPose struct {
	Yaw      float64
	Pitch    float64
	Roll     float64
	Pop      float64
	Breath   float64
	Face     h3FaceDraw
	EyeColor string
}

func h3IsLightInk(c string) bool {
	v := h3CSSColor(c)
	r8, g8, b8, _ := v.R, v.G, v.B, v.A
	return (float64(r8)*299+float64(g8)*587+float64(b8)*114)/1000 > 160
}

func h3GradientAngle(dx, dy float64) float32 {
	return float32(math.Atan2(dx, -dy) * 180 / math.Pi)
}

func h3DrawTopOpening(p *ui.Painter, model *h3CompiledVolume, root h3Matrix, v h3ViewBasis, op h3TopOpening) {
	if v.SP >= -0.01 {
		return
	}
	px, py := model.Pivot[0], model.Pivot[1]
	zOff := 0.0
	if op.PartIdx < len(model.PartMeta) {
		zOff = model.PartMeta[op.PartIdx].ZOffset
	}
	dx0 := op.Cx - px
	dy0 := op.Y - py
	ox := px + v.CY*dx0 + v.SY*zOff
	oy := py + v.CP*dy0 + v.SY*v.SP*dx0 - v.CY*v.SP*zOff
	ux := v.CY * op.Rx
	uy := v.SY * v.SP * op.Rx
	vx := v.SY * op.Rz
	vy := -v.CY * v.SP * op.Rz
	circleM := h3Matrix{ux, uy, vx, vy, ox, oy}
	m := h3Mul(root, circleM)
	rim := h3CSSColor(op.RimColor)
	innerWall := h3CSSColor(op.InnerWallColor)
	fill := h3CSSColor(op.FillColor)
	highlight := fill
	if op.FillHighlight != "" {
		highlight = h3CSSColor(op.FillHighlight)
	}
	innerScale := h3Clamp(1-op.RimThickness/math.Max(op.Rx, 1), 0.55, 0.94)
	recessY := 1.8
	if op.HasRecess {
		recessY = op.RecessY
	}
	recessNorm := recessY / math.Max(op.Rz*math.Abs(v.SP), 1.2)
	shiftV := h3Clamp(recessNorm, 0.08, 0.72)
	p.Transform(h3ToUiMatrix(m), func() {
		circle := (&ui.Path{}).Circle(0, 0, 1)
		// 1. 壁沿。
		p.ClipPath(circle, func() {
			p.FillGradient(ui.Rect{X: -1, Y: -1, W: 2, H: 2}, ui.LinearGradient{
				Angle: 135,
				Stops: []ui.GradientStop{{Color: rim, At: 0}, {Color: innerWall, At: 1}},
			}, 0)
		})
		// 2. 内腔。
		inner := (&ui.Path{}).Circle(0, 0, float32(innerScale))
		p.ClipPath(inner, func() {
			p.FillGradient(ui.Rect{X: float32(-innerScale), Y: float32(-innerScale), W: float32(2 * innerScale), H: float32(2 * innerScale)}, ui.LinearGradient{
				Angle: 135,
				Stops: []ui.GradientStop{{Color: innerWall, At: 0}, {Color: fill, At: 0.7}, {Color: rim, At: 1}},
			}, 0)
			// 液面/泥土（下沉圆，径向渐变）。
			liquid := (&ui.Path{}).Circle(0, float32(shiftV), float32(innerScale*0.98))
			innerR := innerScale * 0.06
			outerR := innerScale * 1.05
			first := innerR / outerR
			p.FillPathRadialGradient(liquid, ui.RadialGradient{
				Center: ui.Point{X: 0.5, Y: 0.5},
				Radius: float32(outerR),
				Stops: []ui.GradientStop{
					{Color: highlight, At: 0},
					{Color: highlight, At: float32(first)},
					{Color: fill, At: 0.65},
					{Color: innerWall, At: 1},
				},
			})
			if op.FillHighlight != "" {
				arc := &ui.Path{}
				steps := 16
				for i := 0; i <= steps; i++ {
					a := 0.2 + (math.Pi-0.4)*float64(i)/float64(steps)
					x := float32(innerScale * 0.86 * math.Cos(a))
					y := float32(shiftV + innerScale*0.86*math.Sin(a))
					if i == 0 {
						arc.MoveTo(x, y)
					} else {
						arc.LineTo(x, y)
					}
				}
				p.StrokePath(arc, 0.08, highlight)
			}
		})
	})
}

func h3DrawDetail(p *ui.Painter, d h3CompiledDetail) {
	if d.HasFill {
		p.FillPath(d.Path, h3CSSColor(d.Fill))
	}
	if d.HasStroke {
		p.StrokePath(d.Path.Cap(ui.RoundCap).Join(ui.RoundJoin), float32(d.StrokeWidth), h3CSSColor(d.Stroke))
	}
}

func h3DrawSlicePass(p *ui.Painter, model *h3CompiledVolume, root h3Matrix, v h3ViewBasis, kept []bool, isTiny, filterAbove bool) {
	slices := model.ZSlices
	px := model.Pivot[0]
	type drawn struct {
		idx   int
		depth float64
	}
	order := []drawn{}
	for i := range slices {
		if i >= len(kept) || !kept[i] {
			continue
		}
		sl := slices[i]
		if model.AbovePartSet[sl.PartIdx] != filterAbove {
			continue
		}
		if !h3SliceVisibleShaded(v, sl) {
			continue
		}
		depth := sl.At*v.CY*v.CP + (sl.Pcx-px)*(-v.SY*v.CP)*0.08 + float64(sl.PartIdx)*1e-4
		order = append(order, drawn{i, depth})
		if len(order) >= 512 {
			break
		}
	}
	sort.SliceStable(order, func(a, b int) bool { return order[a].depth < order[b].depth })
	for _, od := range order {
		sl := slices[od.idx]
		var proj h3Matrix
		h3PlaneMatrixInto(v, sl.At, model.Pivot, &proj)
		m := h3Mul(root, proj)
		p.Transform(h3ToUiMatrix(m), func() {
			if isTiny {
				p.FillPath(sl.Path, sl.Flat)
			} else {
				grad := ui.LinearGradient{
					Angle: h3GradientAngle(sl.Gx1-sl.Gx0, sl.Gy1-sl.Gy0),
					Stops: []ui.GradientStop{
						{Color: sl.Stops[0], At: 0},
						{Color: sl.Stops[1], At: 0.46},
						{Color: sl.Stops[2], At: 0.85},
						{Color: sl.Stops[3], At: 1},
					},
				}
				rect := ui.Rect{X: float32(sl.Gx0), Y: float32(sl.Gy0), W: float32(sl.Gx1 - sl.Gx0), H: float32(sl.Gy1 - sl.Gy0)}
				p.ClipPath(sl.Path, func() {
					p.FillGradient(rect, grad, 0)
				})
			}
			if !isTiny && sl.LocalAt >= -0.01 {
				if wraps, ok := model.WrapDetails[sl.PartIdx]; ok {
					p.ClipPath(sl.Path, func() {
						for _, d := range wraps {
							h3DrawDetail(p, d)
						}
					})
				}
			}
		})
	}
}

func h3DrawFrontDetails(p *ui.Painter, model *h3CompiledVolume, root h3Matrix, v h3ViewBasis) {
	if v.Facing <= 0.08 || len(model.FrontDetails) == 0 {
		return
	}
	partIds := []int{}
	for id := range model.FrontDetails {
		partIds = append(partIds, id)
	}
	sort.Slice(partIds, func(a, b int) bool {
		za, zb := 0.0, 0.0
		if partIds[a] < len(model.PartMeta) {
			za = model.PartMeta[partIds[a]].FrontZ
		}
		if partIds[b] < len(model.PartMeta) {
			zb = model.PartMeta[partIds[b]].FrontZ
		}
		if za != zb {
			return za < zb
		}
		return partIds[a] < partIds[b]
	})
	for _, partIdx := range partIds {
		list := model.FrontDetails[partIdx]
		if partIdx >= len(model.PartMeta) {
			continue
		}
		meta := model.PartMeta[partIdx]
		if h3EyeVisible(v, meta.FrontPlane) {
			hasDefault := false
			for _, d := range list {
				if d.Plane == nil {
					hasDefault = true
					break
				}
			}
			if hasDefault {
				fm := h3Mul(root, h3EyeMatrix(v, meta.FrontPlane, model.Pivot))
				p.Transform(h3ToUiMatrix(fm), func() {
					p.ClipPath(meta.CorePath, func() {
						for _, d := range list {
							if d.Plane != nil {
								continue
							}
							h3DrawDetail(p, d)
						}
					})
				})
			}
		}
		for _, d := range list {
			if d.Plane == nil || !h3EyeVisible(v, *d.Plane) {
				continue
			}
			localM := h3Mul(root, h3EyeMatrix(v, *d.Plane, model.Pivot))
			dd := d
			p.Transform(h3ToUiMatrix(localM), func() {
				p.ClipPath(meta.CorePath, func() {
					h3DrawDetail(p, dd)
				})
			})
		}
	}
}

func h3DrawSpecularBloom(p *ui.Painter, model *h3CompiledVolume, root h3Matrix, v h3ViewBasis) {
	if v.Facing <= 0.1 || model.Gloss <= 0.05 {
		return
	}
	if model.EyePartIdx < 0 || model.EyePartIdx >= len(model.PartMeta) {
		return
	}
	meta := model.PartMeta[model.EyePartIdx]
	w := meta.MaxX - meta.MinX
	h := meta.MaxY - meta.MinY
	hm := h3Mul(root, h3PlaneMatrix(v, meta.ZOffset+meta.Depth*0.16, model.Pivot))
	hx := meta.MinX + w*0.28 + v.SY*6
	hy := meta.MinY + h*0.22 + v.SP*4
	r := math.Max(w, h) * 0.54
	peakA := (0.12 + model.Gloss*0.2) * h3Clamp(v.Facing, 0.2, 1)
	p.Transform(h3ToUiMatrix(hm), func() {
		p.ClipPath(meta.CorePath, func() {
			rect := ui.Rect{X: float32(meta.MinX - 6), Y: float32(meta.MinY - 6), W: float32(w + 12), H: float32(h + 12)}
			cfX := float32((hx - (meta.MinX - 6)) / (w + 12))
			cfY := float32((hy - (meta.MinY - 6)) / (h + 12))
			p.FillRadialGradient(rect, ui.RadialGradient{
				Center: ui.Point{X: cfX, Y: cfY},
				Radius: float32(r),
				Stops: []ui.GradientStop{
					{Color: s.RGBA(255, 252, 245, float32(peakA)), At: 0},
					{Color: s.RGBA(255, 252, 245, float32(peakA*0.22)), At: 0.55},
					{Color: s.RGBA(255, 252, 245, 0), At: 1},
				},
			}, 0)
		})
	})
}

func h3DrawSticker(p *ui.Painter, model *h3CompiledVolume, root h3Matrix, v h3ViewBasis, pose h3DrawPose) {
	if !h3EyeVisible(v, model.FacePlane) {
		return
	}
	fm := h3Mul(root, h3EyeMatrix(v, model.FacePlane, model.Pivot))
	eyes := model.Spec.Eyes
	faceScale := 1.0
	if model.Spec.HasFaceScale {
		faceScale = model.Spec.FaceScale
	}
	u := (eyes.Spacing / 25) * 0.78 * faceScale
	custom := pose.EyeColor
	if custom == "" {
		custom = model.Spec.EyeColor
	}
	light := custom != "" && h3IsLightInk(custom)
	pupil := "#1C1C1E"
	if custom != "" && !light {
		pupil = custom
	}
	feature := pupil
	if light {
		feature = custom
	}
	m := h3Mul(fm, h3Mul(h3Translate(eyes.X, eyes.Y), h3Mul(h3Matrix{u, 0, 0, u, 0, 0}, h3Translate(-50, -50))))
	p.Transform(h3ToUiMatrix(m), func() {
		h3PaintAgentFace(p, h3FaceOpts{
			Expression: pose.Face.Expression,
			Spacing:    25,
			Scale:      1,
			GazeX:      pose.Face.GazeX,
			GazeY:      pose.Face.GazeY,
			Blink:      pose.Face.Blink,
			Squint:     pose.Face.Squint,
			Ink:        pupil,
			FeatureInk: feature,
			Sclera:     "#FFFFFF",
			FaceColor:  "transparent",
		})
	})
}

func h3DrawAvatar3D(p *ui.Painter, boxW, boxH float32, character string, pose h3DrawPose) {
	model := h3CompiledVolumeFor(character)
	minDim := math.Min(float64(boxW), float64(boxH))
	isTiny := minDim <= 48
	lift := pose.Breath*1.1 + (1-pose.Pop)*4.2
	sx := pose.Pop * (1 + pose.Breath*0.008)
	sy := pose.Pop * (1 - pose.Breath*0.01)
	v := h3ViewBasisOf(pose.Yaw, pose.Pitch)
	kept := h3KeptMask(model, minDim)
	cr := math.Cos(pose.Roll)
	sr := math.Sin(pose.Roll)
	rot := h3Matrix{cr, sr, -sr, cr, 0, 0}
	bx := model.Pivot[0]
	by := model.BaseY
	root := h3Mul(h3Translate(0, lift), h3About(bx, by, h3Mul(rot, h3Matrix{sx, 0, 0, sy, 0, 0})))
	outer := h3Mul(h3Matrix{float64(boxW) / h3View, 0, 0, float64(boxH) / h3View, 0, 0}, h3Translate(h3ViewPad, h3ViewPad))
	p.Transform(h3ToUiMatrix(outer), func() {
		// 悬浮投影。
		shRx := model.ShadowRx * (1 - pose.Breath*0.03) * (0.86 + 0.14*pose.Pop)
		shRy := 5.2 - pose.Breath*0.3
		shCy := math.Min(97, model.BaseY+4.0)
		if !isTiny {
			m := h3Mul(h3Translate(bx, shCy), h3Matrix{1, 0, 0, shRy / shRx, 0, 0})
			p.Transform(h3ToUiMatrix(m), func() {
				p.FillPathRadialGradient((&ui.Path{}).Circle(0, 0, float32(shRx)), ui.RadialGradient{
					Center: ui.Point{X: 0.5, Y: 0.5},
					Radius: float32(shRx),
					Stops: []ui.GradientStop{
						{Color: s.RGBA(48, 30, 18, 0.22), At: 0},
						{Color: s.RGBA(48, 30, 18, 0.08), At: 0.62},
						{Color: s.RGBA(48, 30, 18, 0), At: 1},
					},
				})
			})
		} else {
			p.FillPath(ellipsePath(float32(bx), float32(shCy), float32(shRx*0.85), float32(shRy*0.85)), s.RGBA(48, 30, 18, 0.14))
		}
		h3DrawSlicePass(p, model, root, v, kept, isTiny, false)
		for _, op := range model.TopOpenings {
			h3DrawTopOpening(p, model, root, v, op)
		}
		if len(model.AbovePartSet) > 0 {
			h3DrawSlicePass(p, model, root, v, kept, isTiny, true)
		}
		h3DrawFrontDetails(p, model, root, v)
		if !isTiny {
			h3DrawSpecularBloom(p, model, root, v)
		}
		h3DrawSticker(p, model, root, v, pose)
	})
}

// --- 表情解析 ---

var h3ExpressionSet = func() map[string]bool {
	m := map[string]bool{}
	for _, e := range AgentFaceExpressions {
		m[e] = true
	}
	return m
}()

var h3IdleExpressions = []string{"neutral", "smile", "curious", "wink", "playful"}

func h3IsIdleState(state string) bool { return state == "" || state == "idle" }

func h3ResolveHeadExpression(state string) string {
	if h3ExpressionSet[state] {
		return state
	}
	return h3ExpressionForState(state, "")
}

func h3PickNextIdleExpr(current string) string {
	pool := []string{}
	for _, e := range h3IdleExpressions {
		if e != current {
			pool = append(pool, e)
		}
	}
	if len(pool) == 0 {
		return "neutral"
	}
	return pool[rand.IntN(len(pool))]
}

func h3IdleHoldDuration(expr string) float64 {
	r := rand.Float64()
	skew := r * r
	if expr == "wink" || expr == "playful" {
		return 2.2 + skew*3.2
	}
	if expr == "neutral" {
		return 6.0 + skew*12.0
	}
	return 4.5 + skew*7.5
}

func h3FaceDrawFor(state string, t float64, seed uint32, still bool) h3FaceDraw {
	expression := h3ResolveHeadExpression(state)
	taskState := ""
	if state != "" && !h3ExpressionSet[state] {
		taskState = state
	}
	dyn := h3ComputeDynamicPose(expression, taskState, t, seed, still)
	return h3FaceDraw{Expression: expression, GazeX: dyn.GazeX, GazeY: dyn.GazeY, Blink: dyn.Blink, Squint: dyn.Squint}
}

// --- 组件 ---

type h3HeadAnim struct {
	yaw, pitch, roll    float64
	vyaw, vpitch, vroll float64
	tyaw, tpitch, troll float64
	nextLook            float64
	nextBlink           float64
	blinkAt             float64
	time                float64
	nodKick             float64
	rollDir             float64
	popScale            float64
	vPop                float64
	exprFrom, exprTo    string
	swapStart           float64
	nextIdleExpr        float64
	gx, gy, vgx, vgy    float64
	sacX, sacY          float64
	nextSaccade         float64
}

// AgentHead3D 是 2.5D/3D 棚拍物件头像本体（character/state 函数驱动；animated=false 静态单帧）。
func AgentHead3D(characterFn, stateFn func() string, size float32, animated bool) {
	el := ui.Box().Style(s.Width(size), s.Height(size))
	if !animated {
		el.Draw(func(p *ui.Painter, r ui.Rect) {
			character := characterFn()
			h3DrawAvatar3D(p, r.W, r.H, character, h3DrawPose{
				Yaw: h3BaseYaw, Pitch: h3BasePitch, Roll: h3BaseRoll, Pop: 1, Breath: 0,
				Face:     h3FaceDrawFor(stateFn(), 0, h3FaceSeed(h3CharacterSpec(character).ID), true),
				EyeColor: h3CharacterSpec(character).EyeColor,
			})
		})
		return
	}
	frame := ui.NewSignal(0)
	seq := 0
	bump := func() {
		seq++
		frame.Set(seq)
	}
	initialExpr := h3ResolveHeadExpression(stateFn())
	S := &h3HeadAnim{
		yaw: h3BaseYaw, pitch: h3BasePitch, roll: h3BaseRoll,
		tyaw: h3BaseYaw, tpitch: h3BasePitch, troll: h3BaseRoll,
		nextLook: 1.8, nextBlink: 2.4, blinkAt: -1,
		rollDir: 1, popScale: 1,
		exprFrom: initialExpr, exprTo: initialExpr, swapStart: -1e9,
		nextIdleExpr: h3IdleHoldDuration(initialExpr),
		nextSaccade:  1.0,
	}
	lastState := stateFn()
	lastChar := characterFn()
	ctx := ui.Current()
	var lastStep time.Time
	ctx.After(120*time.Millisecond, func() {
		lastStep = time.Now()
		afterTick(ctx, 42*time.Millisecond, func() {
			now := time.Now()
			dt := now.Sub(lastStep).Seconds()
			lastStep = now
			if dt > 0.05 {
				dt = 0.05
			}
			if dt <= 0 {
				dt = 0.042
			}
			h3HeadStep(S, dt, &lastState, &lastChar, stateFn, characterFn, bump)
		})
	})
	el.Draw(func(p *ui.Painter, r ui.Rect) {
		character := characterFn()
		spec := h3CharacterSpec(character)
		seed := h3FaceSeed(spec.ID)
		state := stateFn()
		manualBlink := 0.0
		if S.blinkAt >= 0 && S.time-S.blinkAt < 0.2 {
			manualBlink = math.Sin(math.Pi * (S.time - S.blinkAt) / 0.2)
		}
		swapK := h3Clamp((S.time*1000-S.swapStart)/h3FaceMorphMS, 0, 1)
		expression := S.exprFrom
		if swapK >= 0.5 {
			expression = S.exprTo
		}
		swapBlink := 0.0
		if swapK < 1 {
			swapBlink = math.Sin(math.Pi * swapK)
		}
		taskState := ""
		if state != "" && !h3ExpressionSet[state] {
			taskState = state
		}
		_ = taskState
		dyn := h3ComputeDynamicPose(expression, taskState, S.time, seed, false)
		face := h3FaceDraw{
			Expression: expression,
			GazeX:      h3Clamp(dyn.GazeX*0.7+S.gx*0.55, -1, 1),
			GazeY:      h3Clamp(dyn.GazeY*0.7+S.gy*0.55, -1, 1),
			Blink:      math.Max(dyn.Blink, math.Max(manualBlink, swapBlink)),
			Squint:     dyn.Squint,
		}
		h3DrawAvatar3D(p, r.W, r.H, character, h3DrawPose{
			Yaw: S.yaw, Pitch: S.pitch, Roll: S.roll, Pop: S.popScale,
			Breath:   math.Sin(S.time * 1.6),
			Face:     face,
			EyeColor: spec.EyeColor,
		})
	})
	ui.Effect(func() {
		frame.Get()
		characterFn()
		stateFn()
		el.Repaint()
	})
}

func h3GazeTarget(S *h3HeadAnim, ty, tp, sx, sy float64) (float64, float64) {
	x := (h3GazeLead*(ty-S.yaw)+h3GazeHold*(S.yaw-h3BaseYaw))/h3GazeSpan[0] + sx
	y := -(h3GazeLead*(tp-S.pitch)+h3GazeHold*(S.pitch-h3BasePitch))/h3GazeSpan[1] + sy
	r := math.Hypot(x, y)
	if r > 1 {
		x /= r
		y /= r
	}
	return x, y
}

func h3HeadStep(S *h3HeadAnim, dt float64, lastState, lastChar *string, stateFn, characterFn func() string, bump func()) {
	// 状态变化 → 表情交换 + 点头踢。
	st := stateFn()
	if st != *lastState {
		*lastState = st
		next := h3ResolveHeadExpression(st)
		S.exprFrom = S.exprTo
		S.exprTo = next
		S.swapStart = S.time * 1000
		if h3IsIdleState(st) {
			S.nextIdleExpr = S.time + h3IdleHoldDuration(next)
		}
		S.nodKick = 0.85
		S.rollDir = -S.rollDir
		S.vPop = -1.5
		bump()
	}
	ch := characterFn()
	if ch != *lastChar {
		*lastChar = ch
		S.popScale = 0.88
		S.vPop = 2.6
		S.vyaw += 1.4 * S.rollDir
		S.rollDir = -S.rollDir
		bump()
	}

	S.time += dt
	if S.time > S.nextLook {
		S.nextLook = S.time + 2.4 + rand.Float64()*2.4
		S.sacX, S.sacY = 0, 0
		S.tyaw = h3BaseYaw + (rand.Float64()-0.5)*0.28
		S.tpitch = h3BasePitch + (rand.Float64()-0.5)*0.1
		S.troll = h3BaseRoll + (rand.Float64()-0.5)*0.06
	}
	if S.nodKick > 0 {
		S.vpitch += S.nodKick * 1.4
		S.vroll += S.nodKick * 0.7 * S.rollDir
		S.nodKick = 0
	}
	if S.time > S.nextBlink {
		S.nextBlink = S.time + 3.2 + rand.Float64()*2.3
		S.blinkAt = S.time
	}
	if h3IsIdleState(stateFn()) && S.time > S.nextIdleExpr {
		next := h3PickNextIdleExpr(S.exprTo)
		S.exprFrom = S.exprTo
		S.exprTo = next
		S.swapStart = S.time * 1000
		S.nextIdleExpr = S.time + h3IdleHoldDuration(next)
		S.nodKick = 0.45
		S.rollDir = -S.rollDir
	}
	if S.time > S.nextSaccade {
		S.nextSaccade = S.time + 1.5 + rand.Float64()*2.2
		S.sacX = (rand.Float64() - 0.5) * 0.45
		S.sacY = (rand.Float64() - 0.5) * 0.28
	}
	const k = 74.0
	const c = 11.5
	S.vyaw += (k*(S.tyaw-S.yaw) - c*S.vyaw) * dt
	S.vpitch += (k*(S.tpitch-S.pitch) - c*S.vpitch) * dt
	S.vroll += (k*(S.troll-S.roll) - c*S.vroll) * dt
	S.yaw = h3Clamp(S.yaw+S.vyaw*dt, h3BaseYaw-0.26, h3BaseYaw+0.26)
	S.pitch = h3Clamp(S.pitch+S.vpitch*dt, h3BasePitch-0.12, h3BasePitch+0.12)
	S.roll = h3Clamp(S.roll+S.vroll*dt, -0.08, 0.08)
	S.vPop += (220*(1-S.popScale) - 16*S.vPop) * dt
	S.popScale = h3Clamp(S.popScale+S.vPop*dt, 0.78, 1.16)
	gtx, gty := h3GazeTarget(S, S.tyaw, S.tpitch, S.sacX, S.sacY)
	S.vgx += (h3GazeK*(gtx-S.gx) - h3GazeC*S.vgx) * dt
	S.vgy += (h3GazeK*(gty-S.gy) - h3GazeC*S.vgy) * dt
	S.gx += S.vgx * dt
	S.gy += S.vgy * dt
	bump()
}
