package kit

// [INPUT]: 规格对照旧 agent-face-eyes.tsx（10 款圆脸几何表情 + 状态/心情标签）；旧实现为点阵环数据，本移植为参数化几何等效形
// [OUTPUT]: 提供 AgentFaceEyes 与表情常量/标签（眨眼动画 + 瞳孔随指针跟随）
// [POS]: gallery/kit 的控件族补充，供表情墙、3D 头像与创建助理气泡复用
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"math"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// AgentFaceExpressions 是 10 款表情 id（旧 AGENT_FACE_EXPRESSIONS 同序）。
var AgentFaceExpressions = []string{"neutral", "skeptical", "wink", "curious", "happy", "smile", "playful", "focused", "surprised", "angry"}

// AgentFaceExpressionLabels 是表情中文标签（旧同文）。
var AgentFaceExpressionLabels = map[string]string{
	"neutral": "平静", "skeptical": "思考", "wink": "眨眼", "curious": "好奇", "happy": "开心",
	"smile": "微笑", "playful": "挤眼", "focused": "专注", "surprised": "呆住", "angry": "生气",
}

// AgentFaceStates 是六态（旧同序）。
var AgentFaceStates = []string{"idle", "thinking", "working", "waiting", "blocked", "done"}

// AgentFaceStateLabels 是状态中文标签。
var AgentFaceStateLabels = map[string]string{
	"idle": "空闲", "thinking": "思考", "working": "干活", "waiting": "等待", "blocked": "受阻", "done": "完成",
}

type faceSpec struct {
	BrowL, BrowR float64 // 内端下沉量（正=压低，负=挑起）
	OpenL, OpenR float64 // 眼开度 0..1
	PupilY       float64
	Mouth        string
	BrowY        float64 // 眉整体上下移（负=上提）
}

var faceSpecs = map[string]faceSpec{
	"neutral":   {2, 2, 1, 1, 0, "flat", 0},
	"skeptical": {-3, 5, 0.85, 0.6, 1, "tilt", -1},
	"wink":      {2, 2, 1, 0.05, 0, "smile", 0},
	"curious":   {-4, -4, 1, 1, -2, "o", -2},
	"happy":     {1, 1, 0.05, 0.05, 0, "open", 0},
	"smile":     {2, 2, 1, 1, 0, "smile", 0},
	"playful":   {3, -1, 0.05, 1, 1, "smirk", 0},
	"focused":   {6, 6, 0.7, 0.7, 2, "flat", 1},
	"surprised": {-5, -5, 1.25, 1.25, -1, "O", -3},
	"angry":     {8, 8, 0.55, 0.55, 1, "wave", 1},
}

func ellipsePath(cx, cy, rx, ry float32) *ui.Path {
	path := &ui.Path{}
	steps := 24
	for i := 0; i <= steps; i++ {
		a := float64(i) * 2 * math.Pi / float64(steps)
		x := cx + rx*float32(math.Cos(a))
		y := cy + ry*float32(math.Sin(a))
		if i == 0 {
			path.MoveTo(x, y)
		} else {
			path.LineTo(x, y)
		}
	}
	return path.Close()
}

// DrawFaceParts 在 size 方框内画圆脸（100-space 坐标；供 AgentFaceEyes 与头像演示复用）。
func DrawFaceParts(p *ui.Painter, size float32, expr string, blink, pupilX, pupilY float64) {
	u := size / 100
	ix := func(v float64) float32 { return float32(v) * u }
	spec, ok := faceSpecs[expr]
	if !ok {
		spec = faceSpecs["neutral"]
	}
	ink := s.Hex("#1C1C1E")
	disc := s.Hex("#ECECF0")
	if Dark.Peek() {
		disc = s.Hex("#2A2A30")
	}
	p.FillPath((&ui.Path{}).Circle(ix(50), ix(50), ix(48)), disc)
	eye := func(cx, open float64) {
		ry := 12.5 * open * (1 - blink*0.92)
		if ry < 1.2 {
			ry = 1.2
		}
		p.FillPath(ellipsePath(ix(cx), ix(44), ix(10.5), ix(ry)), s.Hex("#FFFFFF"))
		if open > 0.2 {
			p.FillPath((&ui.Path{}).Circle(ix(cx+pupilX), ix(44+pupilY+spec.PupilY*0.4), ix(3.6)), ink)
		}
	}
	eye(34, spec.OpenL)
	eye(66, spec.OpenR)
	brow := func(x0, x1, y0, drop float64, innerAtLeft bool) {
		var pts [][2]float32
		_ = innerAtLeft
		if innerAtLeft {
			// 左眉：外端高、内端按 drop 下沉。
			pts = [][2]float32{{ix(x0), ix(y0)}, {ix(x1), ix(y0 + drop)}}
		} else {
			pts = [][2]float32{{ix(x0), ix(y0 + drop)}, {ix(x1), ix(y0)}}
		}
		path := (&ui.Path{}).MoveTo(pts[0][0], pts[0][1]).LineTo(pts[1][0], pts[1][1])
		p.StrokePath(path.Cap(ui.RoundCap), ix(3.6), ink)
	}
	browY := 27 + spec.BrowY
	brow(24, 44, browY, spec.BrowL, true)
	brow(56, 76, browY, spec.BrowR, false)
	// 嘴。
	my := 70.0
	switch spec.Mouth {
	case "smile":
		path := (&ui.Path{}).MoveTo(ix(41), ix(68)).QuadTo(ix(50), ix(76), ix(59), ix(68))
		p.StrokePath(path.Cap(ui.RoundCap), ix(3.4), ink)
	case "open":
		// 开怀笑：下半圆填充。
		path := (&ui.Path{}).MoveTo(ix(41), ix(67))
		for i := 0; i <= 12; i++ {
			a := float64(i) / 12 * math.Pi
			path.LineTo(ix(41+18*math.Sin(a)*0+18*(1-math.Cos(a))/2), ix(67+7*math.Sin(a)))
		}
		p.FillPath(path.Close(), ink)
	case "O":
		p.FillPath((&ui.Path{}).Circle(ix(50), ix(my+2), ix(4.2)), ink)
	case "o":
		p.StrokePath((&ui.Path{}).Circle(ix(50), ix(my+1), ix(3)), ix(3), ink)
	case "tilt":
		p.StrokePath((&ui.Path{}).MoveTo(ix(43), ix(my+1)).LineTo(ix(57), ix(my-2)).Cap(ui.RoundCap), ix(3.4), ink)
	case "smirk":
		path := (&ui.Path{}).MoveTo(ix(42), ix(69)).QuadTo(ix(52), ix(75), ix(60), ix(66))
		p.StrokePath(path.Cap(ui.RoundCap), ix(3.4), ink)
		p.FillRadii(ui.Rect{X: ix(52), Y: ix(72), W: ix(9), H: ix(5)}, [4]float32{ix(2.5), ix(2.5), ix(2.5), ix(2.5)}, s.Hex("#FF8FA3"))
	case "wave":
		path := (&ui.Path{}).MoveTo(ix(42), ix(my))
		for i := 1; i <= 4; i++ {
			x := 42 + float64(i)*4
			y := my
			if i%2 == 1 {
				y = my - 2
			}
			path.LineTo(ix(x), ix(y))
		}
		p.StrokePath(path.Cap(ui.RoundCap).Join(ui.RoundJoin), ix(3.2), ink)
	default: // flat
		p.StrokePath((&ui.Path{}).MoveTo(ix(44), ix(my)).LineTo(ix(56), ix(my)).Cap(ui.RoundCap), ix(3.4), ink)
	}
}

// AgentFaceEyes 是圆脸表情组件（眨眼 + 瞳孔跟随指针；exprFn 读当前表情）。
func AgentFaceEyes(exprFn func() string, size float32, animated bool) {
	blink := ui.NewSignal(0.0)
	pupilX := ui.NewSignal(0.0)
	pupilY := ui.NewSignal(0.0)
	ctx := ui.Current()
	if animated {
		count := 0
		blinking := false
		afterTick(ctx, 120*time.Millisecond, func() {
			count++
			if count%28 == 0 && !blinking {
				blinking = true
				TweenRange(blink, 0, 1, 90*time.Millisecond, func() {
					TweenRange(blink, 1, 0, 140*time.Millisecond, func() { blinking = false })
				})
			}
		})
	}
	el := ui.Box().Style(s.Width(size), s.Height(size))
	el.OnPointerMove(func(x, y float32) {
		px := (float64(x)/float64(size) - 0.5) * 6
		py := (float64(y)/float64(size) - 0.5) * 4
		if px > 3 {
			px = 3
		}
		if px < -3 {
			px = -3
		}
		if py > 2.4 {
			py = 2.4
		}
		if py < -2.4 {
			py = -2.4
		}
		pupilX.Set(px)
		pupilY.Set(py)
	})
	el.Draw(func(p *ui.Painter, r ui.Rect) {
		DrawFaceParts(p, size, exprFn(), blink.Peek(), pupilX.Peek(), pupilY.Peek())
	})
	ui.Effect(func() {
		exprFn()
		blink.Get()
		pupilX.Get()
		pupilY.Get()
		el.Repaint()
	})
}
