package kit

// [INPUT]: 移植自旧 agent-face-eyes.tsx 的纯函数与绘制层（faceSeed/noise/blinkAt/wanderAt/dartAt/expressionForState/computeDynamicPose/paintAgentFace）
// [OUTPUT]: 提供 h3PaintAgentFace、h3ComputeDynamicPose、h3ExpressionForState、h3FaceSeed 与动态姿态类型
// [POS]: gallery/kit 的 AgentHead3D 本体基础层（贴纸表情绘制；独立 AgentFaceEyes 组件复用同一绘制）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"math"
	"strconv"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

const (
	h3FaceInk     = "#1C1C1E"
	h3FaceSurface = "#F2F2F2"
	h3FaceSclera  = "#FFFFFF"
	// h3FaceMorphMS 是表情切换过渡时长（旧 FACE_MORPH_MS）。
	h3FaceMorphMS = 240.0
)

func h3Clamp(v, lo, hi float64) float64 {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

func h3Mix(a, b, k float64) float64 { return a + (b-a)*k }

func h3Smooth(u float64) float64 {
	x := h3Clamp(u, 0, 1)
	return x * x * (3 - 2*x)
}

// h3FaceSeed 由造型 id 得稳定种子（FNV-1a 32）。
func h3FaceSeed(id string) uint32 {
	h := uint32(2166136261)
	for i := 0; i < len(id); i++ {
		h ^= uint32(id[i])
		h *= 16777619
	}
	return h
}

func h3FaceNoise(seed uint32, n int) float64 {
	h := seed ^ (uint32(int32(n)) * 0x9e3779b1)
	h = (h ^ (h >> 16)) * 0x85ebca6b
	h = (h ^ (h >> 13)) * 0xc2b2ae35
	h ^= h >> 16
	return float64(h) / 4294967296
}

// h3BlinkAt 是眨眼闭合（0..1），每 ~4.2s 一次，偶尔连眨。
func h3BlinkAt(seed uint32, t float64) float64 {
	const slotDur = 4.2
	const dur = 0.18
	slot := int(math.Floor(t / slotDur))
	closure := 0.0
	for _, s := range []int{slot - 1, slot} {
		start := float64(s)*slotDur + 0.5 + h3FaceNoise(seed, s*2)*2.9
		starts := []float64{start}
		if h3FaceNoise(seed, s*2+1) > 0.8 {
			starts = append(starts, start+0.34)
		}
		for _, b := range starts {
			u := (t - b) / dur
			if u > 0 && u < 1 {
				closure = math.Max(closure, math.Sin(math.Pi*u))
			}
		}
	}
	return closure
}

// h3WanderAt 是空闲游移视线（短停留 + 跳视）。
func h3WanderAt(seed uint32, t float64) [2]float64 {
	const slotDur = 1.9
	s := int(math.Floor(t / slotDur))
	target := func(k int) [2]float64 {
		if h3FaceNoise(seed, 1000+k*3) < 0.42 {
			return [2]float64{0, 0}
		}
		return [2]float64{(h3FaceNoise(seed, 1001+k*3)*2 - 1) * 0.65, (h3FaceNoise(seed, 1002+k*3)*2 - 1) * 0.38}
	}
	a := target(s - 1)
	b := target(s)
	e := h3Smooth((t - float64(s)*slotDur) / 0.16)
	return [2]float64{h3Mix(a[0], b[0], e), h3Mix(a[1], b[1], e)}
}

// h3DartAt 是干活视线（快速跳视，略向下）。
func h3DartAt(seed uint32, t float64) [2]float64 {
	const slotDur = 0.65
	s := int(math.Floor(t / slotDur))
	target := func(k int) [2]float64 {
		return [2]float64{
			(h3FaceNoise(seed, 2001+k*3)*2 - 1) * 0.78,
			0.08 + h3FaceNoise(seed, 2002+k*3)*0.45,
		}
	}
	a := target(s - 1)
	b := target(s)
	e := h3Smooth((t - float64(s)*slotDur) / 0.12)
	return [2]float64{h3Mix(a[0], b[0], e), h3Mix(a[1], b[1], e)}
}

// h3ExpressionForState 将 (state, mood) 映射到表情（空串 = 未设）。
func h3ExpressionForState(state, mood string) string {
	if mood == "happy" {
		if state == "" || state == "idle" {
			return "smile"
		}
		return "happy"
	}
	switch state {
	case "", "idle":
		return "neutral"
	case "thinking":
		return "skeptical"
	case "working":
		return "focused"
	case "waiting":
		return "surprised"
	case "blocked":
		return "angry"
	case "done":
		return "happy"
	}
	return "neutral"
}

// h3DynamicPose 是一帧的视线/眨眼/眯眼。
type h3DynamicPose struct{ GazeX, GazeY, Blink, Squint float64 }

// h3ComputeDynamicPose 由表情与任务态求动态姿态（reduced 时全零）。
func h3ComputeDynamicPose(expression, state string, t float64, seed uint32, reduced bool) h3DynamicPose {
	if reduced {
		return h3DynamicPose{}
	}
	const tau = 2 * math.Pi
	wave := func(period, phase float64) float64 { return math.Sin((tau*t)/period + phase) }
	if expression == "skeptical" || expression == "curious" || state == "thinking" {
		return h3DynamicPose{GazeX: 0.45 * wave(4.8, 0), GazeY: -0.35 + 0.15*wave(3.3, 1.1), Blink: h3BlinkAt(seed, t*0.75), Squint: 0.08}
	}
	if expression == "focused" || state == "working" {
		g := h3DartAt(seed, t)
		return h3DynamicPose{GazeX: g[0] * 0.8, GazeY: g[1] * 0.7, Blink: h3BlinkAt(seed, t*1.15), Squint: 0.12}
	}
	if expression == "angry" || state == "blocked" {
		return h3DynamicPose{GazeX: 0.25 * wave(3.6, 0), GazeY: 0.1, Blink: h3BlinkAt(seed, t*0.6), Squint: 0.16}
	}
	g := h3WanderAt(seed, t)
	return h3DynamicPose{GazeX: g[0], GazeY: g[1], Blink: h3BlinkAt(seed, t), Squint: 0}
}

// h3CSSColor 解析 #rgb/#rrggbb/rgb()/rgba()/transparent。
func h3CSSColor(v string) s.Color {
	v = strings.TrimSpace(v)
	if v == "" || v == "transparent" {
		return s.RGBA(0, 0, 0, 0)
	}
	if strings.HasPrefix(v, "#") {
		hex := v[1:]
		if len(hex) == 3 {
			hex = string([]byte{hex[0], hex[0], hex[1], hex[1], hex[2], hex[2]})
		}
		if len(hex) == 6 {
			if n, err := strconv.ParseInt(hex, 16, 32); err == nil {
				return s.RGBA(uint8(n>>16), uint8(n>>8), uint8(n), 1)
			}
		}
		return s.Hex("#000000")
	}
	// rgb(r,g,b) / rgba(r,g,b,a)
	open := strings.IndexByte(v, '(')
	closeIdx := strings.IndexByte(v, ')')
	if open >= 0 && closeIdx > open {
		parts := strings.Split(v[open+1:closeIdx], ",")
		if len(parts) >= 3 {
			pi := func(x string) int {
				n, _ := strconv.Atoi(strings.TrimSpace(x))
				return n
			}
			a := 1.0
			if len(parts) > 3 {
				a, _ = strconv.ParseFloat(strings.TrimSpace(parts[3]), 64)
			}
			return s.RGBA(uint8(pi(parts[0])), uint8(pi(parts[1])), uint8(pi(parts[2])), float32(a))
		}
	}
	return s.Hex("#000000")
}

// h3FaceOpts 是 paintAgentFace 参数（100×100 圆脸坐标系）。
type h3FaceOpts struct {
	Expression string
	Spacing    float64
	Scale      float64
	GazeX      float64
	GazeY      float64
	Blink      float64
	Squint     float64
	Ink        string
	FeatureInk string
	Sclera     string
	FaceColor  string
	AnchorEyes bool
}

func h3ToUiMatrix(m h3Matrix) ui.Matrix {
	return ui.Matrix{A: float32(m[0]), B: float32(m[1]), C: float32(m[2]), D: float32(m[3]), X: float32(m[4]), Y: float32(m[5])}
}

func h3DrawOpenEye(p *ui.Painter, x, y, gazeX, gazeY, blink, squint float64, ink, sclera, lineInk s.Color) {
	const scleraRx = 10.6
	const scleraRy = 14.4
	const pupilRx = 5.6
	const pupilRy = 8.4
	openRatio := h3Clamp((1-blink)*(1-squint*0.36), 0.08, 1)
	if blink >= 0.86 {
		path := (&ui.Path{}).MoveTo(float32(x-8.5), float32(y+1)).LineTo(float32(x+8.5), float32(y+1))
		p.StrokePath(path.Cap(ui.RoundCap), 6.2, lineInk)
		return
	}
	curScleraRy := math.Max(3.2, scleraRy*openRatio)
	curPupilRy := math.Max(2.2, pupilRy*openRatio)
	p.FillPath(ellipsePath(float32(x), float32(y), scleraRx, float32(curScleraRy)), sclera)
	maxDx := (scleraRx - pupilRx) * 0.62
	maxDy := math.Max(0, (curScleraRy-curPupilRy)*0.62)
	px := x + gazeX*maxDx
	py := y + gazeY*maxDy
	p.FillPath(ellipsePath(float32(px), float32(py), pupilRx, float32(curPupilRy)), ink)
}

func h3StrokeLine(p *ui.Painter, x1, y1, x2, y2, width float64, col s.Color) {
	path := (&ui.Path{}).MoveTo(float32(x1), float32(y1)).LineTo(float32(x2), float32(y2))
	p.StrokePath(path.Cap(ui.RoundCap).Join(ui.RoundJoin), float32(width), col)
}

// h3PaintAgentFace 在当前变换下绘制圆脸表情（100×100 坐标由调用方变换保证）。
func h3PaintAgentFace(p *ui.Painter, opts h3FaceOpts) {
	expression := opts.Expression
	ink := h3CSSColor(opts.Ink)
	featureInk := ink
	if opts.FeatureInk != "" {
		featureInk = h3CSSColor(opts.FeatureInk)
	}
	sclera := h3CSSColor(opts.Sclera)
	if opts.FaceColor != "" && opts.FaceColor != "transparent" {
		p.FillPath((&ui.Path{}).Circle(50, 50, 48), h3CSSColor(opts.FaceColor))
	}
	parallaxX := opts.GazeX * 2.0
	parallaxY := opts.GazeY * 1.6
	eyeBaseY := 50.0
	switch expression {
	case "skeptical", "curious", "focused", "angry":
		eyeBaseY = 55.5
	case "happy", "smile", "surprised":
		eyeBaseY = 44.5
	case "wink":
		eyeBaseY = 46.5
	}
	halfSpan := opts.Spacing / 2
	lx := 50 - halfSpan
	rx := 50 + halfSpan
	const strokeW = 6.8
	anchorY := 0.0
	if opts.AnchorEyes {
		anchorY = (50 - eyeBaseY) * opts.Scale
	}
	m := h3Mul(h3Translate(50+parallaxX, 50+parallaxY+anchorY),
		h3Mul(h3Matrix{opts.Scale, 0, 0, opts.Scale, 0, 0}, h3Translate(-50, -50)))
	p.Transform(h3ToUiMatrix(m), func() {
		h3DrawOpenEye(p, lx, eyeBaseY, opts.GazeX, opts.GazeY, opts.Blink, opts.Squint, ink, sclera, featureInk)
		switch expression {
		case "wink":
			h3StrokeLine(p, rx-8.8, eyeBaseY, rx+8.8, eyeBaseY, strokeW, featureInk)
		case "playful":
			path := (&ui.Path{}).
				MoveTo(float32(rx+6.8), float32(eyeBaseY-7.4)).
				LineTo(float32(rx-6.4), float32(eyeBaseY)).
				LineTo(float32(rx+6.8), float32(eyeBaseY+7.4))
			p.StrokePath(path.Cap(ui.RoundCap).Join(ui.RoundJoin), strokeW, featureInk)
		default:
			h3DrawOpenEye(p, rx, eyeBaseY, opts.GazeX, opts.GazeY, opts.Blink, opts.Squint, ink, sclera, featureInk)
		}
		switch expression {
		case "skeptical":
			h3StrokeLine(p, lx-9.2, 29.5, lx+8.4, 29.5, strokeW, featureInk)
			h3StrokeLine(p, rx-8.4, 38.2, rx+9.2, 38.2, strokeW, featureInk)
		case "curious":
			h3StrokeLine(p, lx-9.2, 33.2, lx+8.4, 37.6, strokeW, featureInk)
			h3StrokeLine(p, rx-8.4, 29.5, rx+9.2, 29.5, strokeW, featureInk)
		case "focused":
			path := (&ui.Path{}).MoveTo(float32(lx-11.4), 36.2).QuadTo(50, 42.6, float32(rx+11.4), 36.2)
			p.StrokePath(path.Cap(ui.RoundCap), 7.0, featureInk)
		case "angry":
			h3StrokeLine(p, lx-9.8, 32.0, lx+8.2, 37.4, strokeW, featureInk)
			h3StrokeLine(p, rx-8.2, 37.4, rx+9.8, 32.0, strokeW, featureInk)
		}
		switch expression {
		case "wink":
			h3StrokeLine(p, 44.2, 68.8, 55.8, 65.2, strokeW, featureInk)
		case "happy":
			mx := 50.0
			topY := 63.4
			hw := 9.4
			depth := 11.8
			mpath := (&ui.Path{}).
				MoveTo(float32(mx-hw+1.8), float32(topY)).
				LineTo(float32(mx+hw-1.8), float32(topY)).
				QuadTo(float32(mx+hw), float32(topY), float32(mx+hw), float32(topY+2.0)).
				CubeTo(float32(mx+hw), float32(topY+depth*0.96), float32(mx+hw*0.52), float32(topY+depth), float32(mx), float32(topY+depth)).
				CubeTo(float32(mx-hw*0.52), float32(topY+depth), float32(mx-hw), float32(topY+depth*0.96), float32(mx-hw), float32(topY+2.0)).
				QuadTo(float32(mx-hw), float32(topY), float32(mx-hw+1.8), float32(topY)).
				Close()
			p.FillPath(mpath, featureInk)
			p.ClipPath(mpath, func() {
				p.FillPath(ellipsePath(float32(mx), float32(topY+depth-1.2), 4.4, 3.0), sclera)
			})
		case "smile":
			path := (&ui.Path{}).MoveTo(43.8, 68.2).QuadTo(50.2, 72.4, 56.2, 65.0)
			p.StrokePath(path.Cap(ui.RoundCap).Join(ui.RoundJoin), strokeW, featureInk)
		case "surprised":
			h3StrokeLine(p, 43.8, 68.2, 56.2, 68.2, strokeW, featureInk)
		}
	})
}
