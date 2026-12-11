package kit

// [INPUT]: 本体移植自旧 agent-face-eyes.tsx（paintAgentFace 几何绘制 + computeDynamicPose 动态姿态；10 款表情、6 状态）
// [OUTPUT]: 提供 AgentFaceEyes 独立圆脸组件（自动眨眼/视线游移）与表情/状态常量表
// [POS]: gallery/kit 的控件族；AgentHead3D 贴纸表情与本组件共用 h3PaintAgentFace
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"math"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// AgentFaceExpressions 是 10 款表情 id（旧同序）。
var AgentFaceExpressions = []string{"neutral", "skeptical", "wink", "curious", "happy", "smile", "playful", "focused", "surprised", "angry"}

// AgentFaceExpressionLabels 是表情中文标签（旧同文）。
var AgentFaceExpressionLabels = map[string]string{
	"neutral": "平静", "skeptical": "思考", "wink": "眨眼", "curious": "好奇", "happy": "开心",
	"smile": "微笑", "playful": "挤眼", "focused": "专注", "surprised": "呆住", "angry": "生气",
}

// AgentFaceStates 是六态（旧同序）。
var AgentFaceStates = []string{"idle", "thinking", "working", "waiting", "blocked", "done"}

// AgentFaceStateLabels 是状态中文标签（旧同文）。
var AgentFaceStateLabels = map[string]string{
	"idle": "空闲", "thinking": "思考", "working": "干活", "waiting": "等待", "blocked": "受阻", "done": "完成",
}

func ellipsePath(cx, cy, rx, ry float32) *ui.Path {
	path := &ui.Path{}
	steps := 28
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

// AgentFaceEyes 是独立圆脸组件（exprFn 读当前表情；animated 时自动眨眼与视线游移）。
func AgentFaceEyes(exprFn func() string, size float32, animated bool) {
	frame := ui.NewSignal(0)
	ctx := ui.Current()
	var startTime time.Time
	elapsed := func() float64 {
		if startTime.IsZero() {
			return 0
		}
		return time.Since(startTime).Seconds()
	}
	if animated {
		seq := 0
		ctx.After(90*time.Millisecond, func() {
			startTime = time.Now()
			afterTick(ctx, 42*time.Millisecond, func() {
				seq++
				frame.Set(seq)
			})
		})
	}
	el := ui.Box().Style(s.Width(size), s.Height(size))
	el.Draw(func(p *ui.Painter, r ui.Rect) {
		side := math.Min(float64(r.W), float64(r.H))
		m := h3Mul(h3Translate(float64((r.W-float32(side))/2), float64((r.H-float32(side))/2)),
			h3Matrix{side / 100, 0, 0, side / 100, 0, 0})
		p.Transform(h3ToUiMatrix(m), func() {
			expr := exprFn()
			dyn := h3ComputeDynamicPose(expr, "", elapsed(), 7, !animated)
			h3PaintAgentFace(p, h3FaceOpts{
				Expression: expr,
				Spacing:    25,
				Scale:      1,
				GazeX:      dyn.GazeX,
				GazeY:      dyn.GazeY,
				Blink:      dyn.Blink,
				Squint:     dyn.Squint,
				Ink:        "#1C1C1E",
				Sclera:     "#FFFFFF",
				FaceColor:  "#F2F2F2",
			})
		})
	})
	ui.Effect(func() {
		frame.Get()
		exprFn()
		el.Repaint()
	})
}
