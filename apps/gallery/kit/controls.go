package kit

// [INPUT]: 规格对照旧 kit-action-node（四动作扇）、kit-magnetic-select、kit-gooey-tabs、gallery 的 ContextMeter/StepPlayer、kit-thinking（四档故事）、kit-taskrows（序列）、kit-animated-number、agent-face-eyes（10 表情参数化）、kit-controls 的 ScrollShadow/PressableFeedback
// [OUTPUT]: 提供 ActionNode、MagneticSelect、GooeyTabs、ContextMeter、StepPlayer、ThinkingTrace、TaskRows、TaskRow、AnimatedNumber、AgentFaceEyes、ScrollShadow、PressableCard
// [POS]: gallery/kit 的控件族；动画以信号步进补间（MyGo 无逐帧回调时按 33ms 步进），人脸为参数化几何复刻（旧为 25 组点阵环）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"fmt"
	"math"
	"strings"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

func afterTick(ctx *ui.Context, d time.Duration, fn func()) {
	ctx.After(d, func() {
		fn()
		afterTick(ctx, d, fn)
	})
}

// --- ActionNode ---

// ActionNode 是自动化动作节点（点开出四动作扇，onAction 收动作 id）。
func ActionNode(onAction func(id string)) {
	open := ui.NewSignal(false)
	actions := []struct{ id, label, icon string }{
		{"run", "运行", "play"}, {"edit", "编辑", "pencil"}, {"copy", "复制", "copy"}, {"delete", "删除", "trash"},
	}
	ui.Box().Style(s.Width(252), s.Radius(20), s.Background(Surface), s.Shadow(ShadowSurface), s.Padding(14)).Children(func() {
		ui.Column().Style(s.Gap(10), s.Align(s.Center), s.Width(s.Fill)).Children(func() {
			ui.Box().Style(s.Radius(12)).OnClick(func() { open.Set(!open.Peek()) }).Children(func() {
				ui.Column().Style(s.Align(s.Center), s.Gap(6)).Children(func() {
					ui.Box().Style(s.Width(52), s.Height(52), s.Radius(26), s.Background(AccentSoft), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
						IconDyn("zap", 24, AccentSoftFg, 1.75)
					})
					ui.Text("自动化节点").Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(Foreground))
					ui.Text("点开动作扇").Style(s.FontSize(11), s.TextColor(Muted))
				})
			})
			ui.Show(func() bool { return open.Get() }, func() {
				ui.Row().Style(s.Gap(8), s.Justify(s.Center)).Children(func() {
					for _, a := range actions {
						act := a
						ui.Column().Style(s.Align(s.Center), s.Gap(3)).Children(func() {
							ui.Button("").Label(act.label).Style(
								s.Width(40), s.Height(40), s.Radius(20), s.Padding(0), s.BorderWidth(0),
								s.Background(DefaultBg), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#E1E1E2"))),
							).OnClick(func() {
								if onAction != nil {
									onAction(act.id)
								}
							}).Children(func() {
								IconDyn(act.icon, 17, Foreground, 1.75)
							})
							ui.Text(act.label).Style(s.FontSize(10), s.TextColor(Muted))
						})
					}
				})
			}, func() {})
		})
	})
}

// --- MagneticSelect / GooeyTabs 共用条目 ---

// MagItem 是磁吸/融球条目（id + 文案 + 图标名）。
type MagItem struct {
	ID, Label, Icon string
}

// MagneticSelect 是磁吸选择（选中圆盘膨胀成胶囊并推开邻居）。
func MagneticSelect(items []MagItem, selected *ui.Signal[string]) {
	ui.Row().Style(s.Gap(10), s.Align(s.Center)).Children(func() {
		for _, it := range items {
			item := it
			ui.Box().Style(
				s.Height(48), s.Radius(24), s.Align(s.Center), s.Justify(s.Center), s.PaddingLeft(10), s.PaddingRight(10),
				s.Width(func() float32 {
					if selected.Get() == item.ID {
						return 128
					}
					return 48
				}),
				s.Background(func() s.Color {
					if selected.Get() == item.ID {
						return AccentSoft()
					}
					return SurfaceSecondary()
				}),
				s.BorderWidth(1), s.BorderColor(func() s.Color {
					if selected.Get() == item.ID {
						return Accent()
					}
					return TransparentColor()
				}),
			).OnClick(func() { selected.Set(item.ID) }).Children(func() {
				ui.Row().Style(s.Align(s.Center), s.Gap(6)).Children(func() {
					IconDyn(item.Icon, 20, func() s.Color {
						if selected.Get() == item.ID {
							return Accent()
						}
						return Foreground()
					}, 1.75)
					ui.Show(func() bool { return selected.Get() == item.ID }, func() {
						ui.Text(item.Label).Style(s.FontSize(13), s.FontWeight(s.Medium), s.TextColor(AccentSoftFg))
					}, func() {})
				})
			})
		}
	})
}

// GooeyTabs 是液态融球切换器（融滴在选中位与上一位间拉出胶桥）。
func GooeyTabs(items []MagItem, selected *ui.Signal[string]) {
	const tabW = 104.0
	const tabH = 48.0
	progress := ui.NewSignal(1.0)
	fromX, toX := float32(tabW/2), float32(tabW/2)
	if len(items) > 0 {
		fromX, toX = tabW/2, tabW/2
		for i, it := range items {
			if it.ID == selected.Peek() {
				fromX = float32(i)*112 + tabW/2
				toX = fromX
			}
		}
	}
	indexOf := func(id string) int {
		for i, it := range items {
			if it.ID == id {
				return i
			}
		}
		return 0
	}
	pick := func(id string) {
		fromX = float32(indexOf(selected.Peek()))*112 + tabW/2
		toX = float32(indexOf(id))*112 + tabW/2
		selected.Set(id)
		TweenProgress(progress, 380*time.Millisecond, nil)
	}
	totalW := float32(len(items))*112 - 8
	ui.Box().Style(s.Width(totalW), s.Height(tabH), s.Position(s.Relative)).Children(func() {
		blob := ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(totalW), s.Height(tabH))
		blob.Draw(func(p *ui.Painter, r ui.Rect) {
			t := progress.Peek()
			ease := 1 - (1-t)*(1-t)
			cx := fromX + (toX-fromX)*float32(ease)
			cy := float32(tabH / 2)
			lo, hi := fromX, toX
			if lo > hi {
				lo, hi = hi, lo
			}
			if t < 1 && hi-lo > 30 {
				// 胶桥：两圆间拉伸的圆角带。
				p.FillRadii(ui.Rect{X: lo, Y: cy - 13, W: hi - lo, H: 26}, [4]float32{13, 13, 13, 13}, AccentSoft())
			}
			p.FillPath((&ui.Path{}).Circle(cx, cy, 24), AccentSoft())
		})
		ui.Effect(func() {
			progress.Get()
			blob.Repaint()
		})
		ui.Row().Style(s.Gap(8), s.Position(s.Relative)).Children(func() {
			for _, it := range items {
				item := it
				ui.Button("").Label(item.Label).Style(
					s.Width(tabW), s.Height(tabH), s.Padding(0), s.BorderWidth(0),
					s.Background(transparent()), s.Align(s.Center), s.Justify(s.Center),
				).OnClick(func() { pick(item.ID) }).Children(func() {
					ui.Row().Style(s.Align(s.Center), s.Gap(7)).Children(func() {
						IconDyn(item.Icon, 18, func() s.Color {
							if selected.Get() == item.ID {
								return Accent()
							}
							return Muted()
						}, 1.75)
						ui.Text(item.Label).Style(s.FontSize(13), s.FontWeight(s.Semibold), s.TextColor(func() s.Color {
							if selected.Get() == item.ID {
								return Accent()
							}
							return Muted()
						}))
					})
				})
			}
		})
	})
}

// --- ContextMeter ---

type ctxKind struct {
	ID, Name string
	K        float64
	Color    string
}

// ContextMeter 是上下文点阵（20×10 点阵 + 分段条；点击在紧凑/全量间补间）。
func ContextMeter() {
	kinds := []ctxKind{
		{"sys", "系统", 4.2, "#8E8E93"}, {"tools", "工具", 12.8, "#38BDF8"}, {"files", "文件", 46.1, "#A78BFA"},
		{"chat", "对话", 108.6, "#0485F7"}, {"mem", "记忆", 3.9, "#34D399"},
	}
	const chatCompact = 30.4
	const windowK = 200.0
	compact := ui.NewSignal(false)
	prog := ui.NewSignal(0.0) // 0 全量 → 1 紧凑
	usedAt := func(t float64) float64 {
		total := 0.0
		for _, k := range kinds {
			v := k.K
			if k.ID == "chat" {
				v = k.K + (chatCompact-k.K)*t
			}
			total += v
		}
		return total
	}
	toggle := func() {
		on := !compact.Peek()
		compact.Set(on)
		from := prog.Peek()
		to := 0.0
		if on {
			to = 1
		}
		TweenRange(prog, from, to, 500*time.Millisecond, nil)
	}
	const barW = 280.0
	ui.Column().Style(s.Gap(10), s.Align(s.Start)).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(10)).Children(func() {
			ui.Text(func() string {
				return fmt.Sprintf("%.1fK / 200K", usedAt(prog.Get()))
			}).Style(s.FontSize(14), s.FontWeight(s.Semibold), s.TextColor(Foreground))
			ui.Text("点击切换紧凑").Style(s.FontSize(11), s.TextColor(Muted))
		})
		// 点阵场（20×10）。
		ui.Box().Style(s.Radius(14), s.Background(Surface), s.Shadow(ShadowSurface), s.Padding(12)).OnClick(toggle).Children(func() {
			rect := ui.Box().Style(s.Width(280), s.Height(140))
			rect.Draw(func(p *ui.Painter, r ui.Rect) {
				t := prog.Peek()
				used := usedAt(t)
				lit := int(used / windowK * 200)
				// 分段边界（插值后）。
				bounds := []float64{}
				acc := 0.0
				for _, k := range kinds {
					v := k.K
					if k.ID == "chat" {
						v = k.K + (chatCompact-k.K)*t
					}
					acc += v
					bounds = append(bounds, acc/windowK*200)
				}
				idx := 0
				for row := 0; row < 10; row++ {
					for col := 0; col < 20; col++ {
						colHex := "#E4E4E7"
						if Dark.Peek() {
							colHex = "#2A2A2E"
						}
						if idx < lit {
							colHex = kinds[len(kinds)-1].Color
							for si, b := range bounds {
								if float64(idx) < b {
									colHex = kinds[si].Color
									break
								}
							}
						}
						x := float32(col)*14 + 5
						y := float32(row)*14 + 5
						p.FillPath((&ui.Path{}).Circle(x, y, 4.2), s.Hex(colHex))
						idx++
					}
				}
			})
			ui.Effect(func() {
				prog.Get()
				rect.Repaint()
			})
		})
		// 分段条。
		ui.Row().Style(s.Gap(3), s.Width(barW), s.Height(14)).Children(func() {
			for _, k := range kinds {
				kind := k
				ui.Box().Style(s.Width(func() float32 {
					v := kind.K
					if kind.ID == "chat" {
						v = kind.K + (chatCompact-kind.K)*prog.Get()
					}
					return float32(v / usedAt(prog.Get()) * barW)
				}), s.Height(14), s.Radius(4), s.Background(s.Hex(kind.Color)))
			}
		})
		ui.Row().Style(s.Gap(12), s.Wrap(true)).Children(func() {
			for _, k := range kinds {
				kind := k
				ui.Row().Style(s.Align(s.Center), s.Gap(5)).Children(func() {
					ui.Box().Style(s.Width(8), s.Height(8), s.Radius(2), s.Background(s.Hex(kind.Color)))
					ui.Text(func() string {
						v := kind.K
						if kind.ID == "chat" {
							v = kind.K + (chatCompact-kind.K)*prog.Get()
						}
						return fmt.Sprintf("%s %.1fK", kind.Name, v)
					}).Style(s.FontSize(11), s.TextColor(Muted))
				})
			}
		})
	})
}

// --- StepPlayer ---

// StepPlayer 是步进条（圆点步进，当前步拉长成胶囊；点击或左右钮切换）。
func StepPlayer(steps int, onStep func(int)) {
	if steps < 2 {
		steps = 5
	}
	at := ui.NewSignal(0)
	set := func(i int) {
		if i < 0 {
			i = 0
		}
		if i >= steps {
			i = steps - 1
		}
		at.Set(i)
		if onStep != nil {
			onStep(i)
		}
	}
	ui.Row().Style(s.Align(s.Center), s.Gap(14)).Children(func() {
		ui.Button("").Label("上一步").Style(s.Width(30), s.Height(30), s.Radius(15), s.Padding(0), s.BorderWidth(0),
			s.Background(DefaultBg), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#E1E1E2")))).OnClick(func() { set(at.Peek() - 1) }).Children(func() {
			IconDyn("chevron-left", 16, Foreground, 1.75)
		})
		ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
			for i := 0; i < steps; i++ {
				pos := i
				ui.Box().Style(
					s.Height(10), s.Radius(5),
					s.Width(func() float32 {
						if at.Get() == pos {
							return 36
						}
						return 10
					}),
					s.Background(func() s.Color {
						if at.Get() == pos {
							return Accent()
						}
						return DefaultBg()
					}),
				).OnClick(func() { set(pos) })
			}
		})
		ui.Button("").Label("下一步").Style(s.Width(30), s.Height(30), s.Radius(15), s.Padding(0), s.BorderWidth(0),
			s.Background(DefaultBg), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#E1E1E2")))).OnClick(func() { set(at.Peek() + 1) }).Children(func() {
			IconDyn("chevron-right", 16, Foreground, 1.75)
		})
	})
}

// --- ThinkingTrace ---

type thinkingRow struct {
	Primary, Secondary, Icon, Chip string
	Prose, Mono, Add               bool
	Detail                         []struct{ Text, Tone string }
	AddN, DelN                     int
}

var thinkingStories = map[string]struct {
	Active, Done, Query string
	Rows                []thinkingRow
}{
	"steps": {"思考中", "已思考 4 秒", "", []thinkingRow{
		{Primary: "阅读口味简报"}, {Primary: "检索供应商清单"}, {Primary: "比对风味笔记", Secondary: "6 种"}, {Primary: "撰写冰淇淋报告"},
	}},
	"reasoning": {"思考中", "已思考 4 秒", "", []thinkingRow{
		{Primary: "夏季对核果风味的需求走高——桃子与杏子领先。", Prose: true},
		{Primary: "在推华夫碗特调之前，我应该先清点蛋筒库存。", Prose: true},
	}},
	"search": {"正在搜索网页", "已搜索网页", "最好的华夫蛋筒供应商", []thinkingRow{
		{Primary: "Joy Cone", Secondary: "joycone.com"}, {Primary: "WebstaurantStore", Secondary: "webstaurantstore.com"}, {Primary: "The Konery", Secondary: "thekonery.com"},
	}},
	"coding": {"正在调用工具", "已运行 4 个工具", "", []thinkingRow{
		{Primary: "读取配置", Icon: "file-text", Chip: "flavors.ts", Mono: true, Detail: []struct{ Text, Tone string }{{"export const flavors = ['matcha', 'peach'];", "ctx"}}},
		{Primary: "更新排期", Icon: "pencil", Chip: "ChurnSchedule.tsx", Mono: true, AddN: 74, DelN: 41, Detail: []struct{ Text, Tone string }{{"+ const windows = slots.filter((s) => s.temp <= -12)", "add"}, {"+ return schedule(windows, { hero: \"开心果\" })", "add"}}},
		{Primary: "构建校验", Icon: "terminal", Chip: "npm run freeze", Mono: true, Detail: []struct{ Text, Tone string }{{"✓ 1.2 秒构建完成", ""}, {"✓ 34 项检查通过", ""}}},
	}},
}

// ThinkingTrace 是思考轨迹（四档：步骤/推理/检索/工具；自播放到终态，可手动开合）。
func ThinkingTrace(variant string) {
	story := thinkingStories[variant]
	stage := ui.NewSignal(0)
	manualSet := ui.NewSignal(false)
	manualVal := ui.NewSignal(false)
	ctx := ui.Current()
	durations := []time.Duration{700 * time.Millisecond, 1300 * time.Millisecond, 1500 * time.Millisecond}
	var advance func(i int)
	advance = func(i int) {
		if i >= len(durations) {
			return
		}
		ctx.After(durations[i], func() {
			stage.Set(i + 1)
			advance(i + 1)
		})
	}
	ctx.After(durations[0], func() {
		stage.Set(1)
		advance(1)
	})
	expanded := func() bool {
		if manualSet.Get() {
			return manualVal.Get()
		}
		return stage.Get() >= 1
	}
	visibleCount := func() int {
		st := stage.Get()
		if st < 2 {
			return 0
		}
		if st == 2 && len(story.Rows) > 2 {
			return 2
		}
		return len(story.Rows)
	}
	ui.Column().Style(s.Gap(8), s.Width(440), s.Align(s.Start)).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Width(s.Fill)).Children(func() {
			ui.Show(func() bool { return stage.Get() < 3 }, func() {
				Spinner(14, nil)
			}, func() {
				IconDyn("circle-check", 16, SuccessSoftFg, 1.75)
			})
			ui.Text(func() string {
				if stage.Get() < 3 {
					return story.Active
				}
				return story.Done
			}).Style(s.FontSize(13), s.FontWeight(s.Medium), s.TextColor(Muted))
			ui.Box().Style(s.Grow(1))
			ui.Box().Style(s.Radius(999), s.Padding(4)).OnClick(func() {
				manualVal.Set(!expanded())
				manualSet.Set(true)
			}).Children(func() {
				ui.Show(expanded, func() {
					IconDyn("chevron-up", 15, Muted, 1.75)
				}, func() {
					IconDyn("chevron-down", 15, Muted, 1.75)
				})
			})
		})
		ui.Show(expanded, func() {
			ui.Column().Style(s.Gap(6), s.Width(s.Fill), s.PaddingLeft(4)).Children(func() {
				if variant == "search" {
					ui.Row().Style(s.Align(s.Center), s.Gap(7), s.Radius(10), s.Background(SurfaceSecondary), s.PaddingLeft(10), s.PaddingRight(10), s.PaddingTop(7), s.PaddingBottom(7)).Children(func() {
						IconDyn("search", 14, Muted, 1.75)
						ui.Text(story.Query).Style(s.FontSize(13), s.TextColor(Foreground))
					})
				}
				for i, row := range story.Rows {
					pos := i
					r := row
					ui.Show(func() bool { return pos < visibleCount() }, func() {
						thinkingRowView(r, pos+1, func() bool { return stage.Get() >= 3 })
					}, func() {})
				}
				ui.Show(func() bool { return variant == "search" && stage.Get() >= 3 }, func() {
					ui.Text("+7 条结果").Style(s.FontSize(11), s.TextColor(Muted))
				}, func() {})
				ui.Show(func() bool { return variant == "coding" && stage.Get() >= 3 }, func() {
					ui.Text("+2 条工具调用").Style(s.FontSize(11), s.TextColor(Muted))
				}, func() {})
			})
		}, func() {})
	})
}

func thinkingRowView(r thinkingRow, num int, settled func() bool) {
	if r.Prose {
		ui.Text(r.Primary).Style(s.FontSize(13), s.LineHeight(19.0/13), s.TextColor(Foreground))
		return
	}
	ui.Column().Style(s.Gap(4), s.Width(s.Fill)).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Width(s.Fill)).Children(func() {
			if r.Icon != "" {
				IconDyn(r.Icon, 15, Muted, 1.75)
			} else {
				ui.Text(fmt.Sprint(num)).Style(s.FontSize(11), s.FontWeight(s.Semibold), s.TextColor(AccentSoftFg), s.Width(16))
			}
			ui.Text(r.Primary).Style(s.FontSize(13), s.TextColor(Foreground), s.Grow(1))
			if r.Chip != "" {
				ui.Box().Style(s.Radius(6), s.Background(SurfaceSecondary), s.PaddingLeft(7), s.PaddingRight(7), s.PaddingTop(2), s.PaddingBottom(2)).Children(func() {
					ui.Text(r.Chip).Style(s.FontSize(11), s.TextColor(Muted))
				})
			}
			if r.Secondary != "" {
				ui.Text(r.Secondary).Style(s.FontSize(11), s.TextColor(Muted))
			}
			if r.AddN > 0 {
				ui.Text(fmt.Sprintf("+%d −%d", r.AddN, r.DelN)).Style(s.FontSize(11), s.TextColor(SuccessSoftFg))
			}
		})
		ui.Show(settled, func() {
			for _, d := range r.Detail {
				bg := SurfaceSecondary
				fg := Muted
				if d.Tone == "add" {
					bg = SuccessSoft
					fg = SuccessSoftFg
				}
				ui.Box().Style(s.Radius(8), s.Background(bg), s.PaddingLeft(10), s.PaddingRight(10), s.PaddingTop(6), s.PaddingBottom(6), s.Width(s.Fill)).Children(func() {
					ui.Text(d.Text).Style(s.FontSize(11), s.TextColor(fg))
				})
			}
		}, func() {})
	})
}

// --- TaskRows ---

// TaskRowDetail 是任务行展开后的一条明细。
type TaskRowDetail struct {
	Label, Meta string
}

// TaskRow 是任务行数据（状态 pending/running/failed/done）。
type TaskRow struct {
	ID, Label, Amount, Status string
	Step                      int
	Retrying                  bool
	Details                   []TaskRowDetail
}

func arcStrokePath(cx, cy, r, a0, a1 float32) *ui.Path {
	path := &ui.Path{}
	steps := 28
	for i := 0; i <= steps; i++ {
		a := float64(a0) + (float64(a1)-float64(a0))*float64(i)/float64(steps)
		x := cx + r*float32(math.Cos(a))
		y := cy + r*float32(math.Sin(a))
		if i == 0 {
			path.MoveTo(x, y)
		} else {
			path.LineTo(x, y)
		}
	}
	return path
}

func taskStatusBadge(status string) {
	el := ui.Box().Style(s.Width(22), s.Height(22))
	el.Draw(func(p *ui.Painter, r ui.Rect) {
		cx, cy := float32(11), float32(11)
		switch status {
		case "done":
			p.FillPath((&ui.Path{}).Circle(cx, cy, 10), Success())
			p.StrokePath((&ui.Path{}).MoveTo(cx-4, cy).LineTo(cx-1, cy+3).LineTo(cx+5, cy-4).Cap(ui.RoundCap), 2, s.Hex("#FFFFFF"))
		case "running":
			p.StrokePath(arcStrokePath(cx, cy, 8, -1.2, 3.6), 2.4, Accent())
			p.FillPath((&ui.Path{}).Circle(cx+float32(math.Cos(-1.2))*8, cy+float32(math.Sin(-1.2))*8, 2.2), Accent())
		case "failed":
			p.FillPath((&ui.Path{}).Circle(cx, cy, 10), Danger())
			p.StrokePath((&ui.Path{}).MoveTo(cx-3.5, cy-3.5).LineTo(cx+3.5, cy+3.5).MoveTo(cx+3.5, cy-3.5).LineTo(cx-3.5, cy+3.5), 1.8, s.Hex("#FFFFFF"))
		default:
			p.StrokePath((&ui.Path{}).Circle(cx, cy, 8), 2, SeparatorTertiary())
		}
	})
}

// TaskRows 是任务行列表（状态环 + 结果胶囊，点行展开明细；open 为打开集信号，id 以换行连接）。
func TaskRows(rowsFn func() []TaskRow, open *ui.Signal[string]) {
	isOpen := func(id string) bool {
		for _, part := range strings.Split(open.Get(), "\n") {
			if part == id {
				return true
			}
		}
		return false
	}
	toggle := func(id string) {
		cur := open.Peek()
		if isOpenPeek(cur, id) {
			open.Set(removeLine(cur, id))
		} else {
			open.Set(cur + id + "\n")
		}
	}
	initial := rowsFn()
	ui.Column().Style(s.Gap(6), s.Width(440)).Children(func() {
		for i := range initial {
			pos := i
			rowAt := func() TaskRow {
				rs := rowsFn()
				if pos < len(rs) {
					return rs[pos]
				}
				return TaskRow{}
			}
			ui.Column().Style(s.Radius(14), s.Background(Surface), s.Shadow(ShadowSurface), s.Width(s.Fill)).Children(func() {
				ui.Box().Style(s.Width(s.Fill), s.Padding(10)).OnClick(func() { toggle(rowAt().ID) }).Children(func() {
					ui.Row().Style(s.Align(s.Center), s.Gap(10), s.Width(s.Fill)).Children(func() {
						ui.Show(func() bool { return rowAt().Status == "done" }, func() { taskStatusBadge("done") }, func() {})
						ui.Show(func() bool { return rowAt().Status == "running" }, func() { taskStatusBadge("running") }, func() {})
						ui.Show(func() bool { return rowAt().Status == "failed" }, func() { taskStatusBadge("failed") }, func() {})
						ui.Show(func() bool {
							return rowAt().Status != "done" && rowAt().Status != "running" && rowAt().Status != "failed"
						}, func() { taskStatusBadge("pending") }, func() {})
						ui.Text(func() string { return rowAt().Label }).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(Foreground), s.Grow(1))
						ui.Text(func() string {
							r := rowAt()
							if r.Step > 0 {
								return fmt.Sprintf("步骤 %d", r.Step)
							}
							return ""
						}).Style(s.FontSize(11), s.TextColor(Muted))
						ui.Box().Style(s.Radius(999), s.Background(func() s.Color {
							switch rowAt().Status {
							case "done":
								return SuccessSoft()
							case "failed":
								return DangerSoft()
							case "running":
								return AccentSoft()
							default:
								return SurfaceSecondary()
							}
						}), s.PaddingLeft(9), s.PaddingRight(9), s.PaddingTop(3), s.PaddingBottom(3)).Children(func() {
							ui.Text(func() string {
								r := rowAt()
								switch r.Status {
								case "done":
									return "已完成 · " + r.Amount
								case "failed":
									if r.Retrying {
										return "失败 · 重试中"
									}
									return "失败 · " + r.Amount
								case "running":
									return "运行中 · " + r.Amount
								default:
									return "待处理 · " + r.Amount
								}
							}).Style(s.FontSize(11), s.FontWeight(s.Medium), s.TextColor(func() s.Color {
								switch rowAt().Status {
								case "done":
									return SuccessSoftFg()
								case "failed":
									return DangerSoftFg()
								case "running":
									return AccentSoftFg()
								default:
									return Muted()
								}
							}))
						})
						ui.Show(func() bool { return isOpen(rowAt().ID) }, func() {
							IconDyn("chevron-up", 15, Muted, 1.75)
						}, func() {
							IconDyn("chevron-down", 15, Muted, 1.75)
						})
					})
				})
				ui.Show(func() bool { return isOpen(rowAt().ID) }, func() {
					ui.Column().Style(s.Gap(5), s.Width(s.Fill), s.PaddingLeft(42), s.PaddingRight(12), s.PaddingBottom(10)).Children(func() {
						for _, d := range rowAt().Details {
							ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Width(s.Fill)).Children(func() {
								ui.Text(d.Label).Style(s.FontSize(12), s.TextColor(Foreground), s.Grow(1))
								ui.Text(d.Meta).Style(s.FontSize(11), s.TextColor(Muted))
							})
						}
					})
				}, func() {})
			})
		}
	})
}

func isOpenPeek(set, id string) bool {
	for _, part := range strings.Split(set, "\n") {
		if part == id {
			return true
		}
	}
	return false
}

func removeLine(set, id string) string {
	out := ""
	for _, part := range strings.Split(set, "\n") {
		if part != "" && part != id {
			out += part + "\n"
		}
	}
	return out
}

// --- AnimatedNumber ---

// AnimatedNumber 是数字过渡显示（pop 变体弹入缩放，subtle 变体微淡入）。
func AnimatedNumber(value *ui.Signal[float64], format func(float64) string, size float32, variant string) {
	if format == nil {
		format = func(v float64) string { return fmt.Sprint(v) }
	}
	disp := ui.NewSignal(value.Peek())
	scale := ui.NewSignal(1.0)
	opacity := ui.NewSignal(1.0)
	ui.Watch(func() float64 { return value.Get() }, func(v float64, _ float64) {
		disp.Set(v)
		if variant == "pop" {
			scale.Set(1.3)
			TweenRange(scale, 1.3, 1, 320*time.Millisecond, nil)
		} else {
			opacity.Set(0.35)
			TweenRange(opacity, 0.35, 1, 320*time.Millisecond, nil)
		}
	})
	ui.Text(func() string { return format(disp.Get()) }).Style(
		s.FontSize(size), s.FontWeight(s.Semibold), s.TextColor(Foreground),
		s.Scale(func() float32 { return float32(scale.Get()) }),
		s.Opacity(func() float32 { return float32(opacity.Get()) }),
	)
}

// --- ScrollShadow / PressableCard ---

// ScrollShadow 是渐隐滚动区（上下端随滚动位置渐入渐隐）。
func ScrollShadow(height float32, children func()) {
	state := ui.NewScrollState()
	edgeTop := s.Hex("#FFFFFF")
	edgeBot := s.Hex("#FFFFFF")
	if Dark.Peek() {
		edgeTop = s.Hex("#171717")
		edgeBot = s.Hex("#171717")
	}
	ui.Box().Style(s.Width(360), s.Height(height), s.Position(s.Relative), s.Radius(14), s.Background(Surface), s.Shadow(ShadowSurface)).Children(func() {
		sc := ui.ScrollView().TrackScroll(state)
		sc.Style(s.Width(360), s.Height(height))
		sc.Children(children)
		top := ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(360), s.Height(40), s.Opacity(func() float32 {
			v := state.Y() / 40
			if v > 1 {
				v = 1
			}
			if v < 0 {
				v = 0
			}
			return v
		}))
		top.Style(ui.GradientFill(ui.LinearGradient{From: edgeTop, To: edgeTop.Alpha(0), Angle: 180}))
		bot := ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Bottom(0), s.Width(360), s.Height(40), s.Opacity(func() float32 {
			v := (state.MaxY() - state.Y()) / 40
			if v > 1 {
				v = 1
			}
			if v < 0 {
				v = 0
			}
			return v
		}))
		bot.Style(ui.GradientFill(ui.LinearGradient{From: edgeBot, To: edgeBot.Alpha(0), Angle: 0}))
	})
}

// PressableCard 是可按压反馈卡（按下轻微缩放，悬停换底）。
func PressableCard(width float32, onPress func(), children func()) {
	scale := ui.NewSignal(1.0)
	ui.Box().Style(
		s.Width(width), s.Radius(24), s.Background(Surface), s.Shadow(ShadowSurface), s.Padding(16),
		s.Hover(s.Background(s.Hex("#EFEFF0"))), s.Scale(func() float32 { return float32(scale.Get()) }),
	).OnPointer(func(ev ui.PointerEvent) {
		if ev.Kind == ui.PointerPress {
			scale.Set(0.97)
		}
		if ev.Kind == ui.PointerRelease {
			scale.Set(1)
		}
	}).OnClick(onPress).Children(children)
}
