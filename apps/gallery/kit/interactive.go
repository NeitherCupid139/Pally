package kit

// [INPUT]: 规格对照旧 kit-interactive.tsx（Carousel/Celebration）、kit-category-picker.tsx、kit-choice-card.tsx 与 kit-dust-delete.tsx
// [OUTPUT]: 提供 Carousel、Celebration、CategoryPicker、ChoiceCardRecommend、ChoiceCardQuestions、TypingBubble、DustCard 与 TweenProgress
// [POS]: gallery/kit 的交互族；连续动画由信号进度 + Element.Repaint 驱动（MyGo 无逐帧回调时按 33ms 步进）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"fmt"
	"math"
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// TweenRange 把 sig 从 from 补间到 to（33ms 一步），到点回 done；须在构建/handler 内调用（经 Current 取窗上下文）。
func TweenRange(sig *ui.Signal[float64], from, to float64, dur time.Duration, done func()) {
	ctx := ui.Current()
	steps := int(dur / (33 * time.Millisecond))
	if steps < 1 {
		steps = 1
	}
	sig.Set(from)
	var tick func(n int)
	tick = func(n int) {
		if n >= steps {
			sig.Set(to)
			if done != nil {
				done()
			}
			return
		}
		sig.Set(from + (to-from)*float64(n)/float64(steps))
		ctx.After(33*time.Millisecond, func() { tick(n + 1) })
	}
	ctx.After(33*time.Millisecond, func() { tick(1) })
}

// TweenProgress 把进度信号从 0 补间到 1。
func TweenProgress(sig *ui.Signal[float64], dur time.Duration, done func()) {
	TweenRange(sig, 0, 1, dur, done)
}

// --- Carousel ---

// CarouselItem 是走马灯一张卡（标签 + 标题 + 描述）。
type CarouselItem struct {
	Tag   string
	Title string
	Desc  string
}

func carouselArrow(icon string, onPress func()) {
	ui.Button("").Label(icon).Style(
		s.Width(28), s.Height(28), s.Radius(14), s.Padding(0), s.BorderWidth(0),
		s.Background(DefaultBg), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#E1E1E2"))),
	).OnClick(onPress).Children(func() {
		IconDyn(icon, 16, Foreground, 1.75)
	})
}

// Carousel 是走马灯（当前卡 + 左右钮 + 点指示；index 为当前下标信号）。
func Carousel(items []CarouselItem, index *ui.Signal[int], width, height float32) {
	if width == 0 {
		width = 260
	}
	if height == 0 {
		height = 140
	}
	step := func(d int) {
		n := len(items)
		if n == 0 {
			return
		}
		cur := index.Peek()
		next := (cur + d) % n
		if next < 0 {
			next += n
		}
		index.Set(next)
	}
	ui.Column().Style(s.Gap(10), s.Align(s.Center)).Children(func() {
		ui.Box().Style(s.Width(width), s.Height(height), s.Radius(16), s.Background(Surface), s.Shadow(ShadowSurface), s.Padding(12)).Children(func() {
			for i, item := range items {
				it := item
				idx := i
				ui.Show(func() bool { return index.Get() == idx }, func() {
					ui.Column().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
						ui.Box().Style(s.Radius(4), s.Background(AccentSoft), s.PaddingLeft(6), s.PaddingRight(6), s.PaddingTop(2), s.PaddingBottom(2)).Children(func() {
							ui.Text(it.Tag).Style(s.FontSize(12), s.FontWeight(s.Semibold), s.TextColor(AccentSoftFg))
						})
						ui.Text(it.Title).Style(s.FontSize(14), s.FontWeight(s.Semibold), s.TextColor(Foreground))
						ui.Text(it.Desc).Style(s.FontSize(12), s.TextColor(Muted))
					})
				}, func() {})
			}
		})
		ui.Row().Style(s.Align(s.Center), s.Gap(10)).Children(func() {
			carouselArrow("chevron-left", func() { step(-1) })
			ui.Row().Style(s.Align(s.Center), s.Gap(6)).Children(func() {
				for i := range items {
					idx := i
					ui.Box().Style(s.Width(func() float32 {
						if index.Get() == idx {
							return 18
						}
						return 7
					}), s.Height(7), s.Radius(999), s.Background(func() s.Color {
						if index.Get() == idx {
							return Accent()
						}
						return DefaultBg()
					})).OnClick(func() { index.Set(idx) })
				}
			})
			carouselArrow("chevron-right", func() { step(1) })
		})
	})
}

// --- Celebration ---

// Celebration 是庆祝彩屑画布（挂载即迸发一轮；trigger 信号计数变化时重迸发）。
func Celebration(width, height float32, trigger *ui.Signal[int]) {
	if width == 0 {
		width = 320
	}
	if height == 0 {
		height = 160
	}
	progress := ui.NewSignal(1.0)
	last := -1
	burst := func() {
		TweenProgress(progress, 1800*time.Millisecond, nil)
	}
	el := ui.Box().Style(s.Width(width), s.Height(height))
	el.Draw(func(p *ui.Painter, r ui.Rect) {
		t := progress.Peek()
		if t <= 0 || t >= 1 {
			return
		}
		cx, cy := width/2, height*0.62
		tr := t * 1.8
		for i := 0; i < 64; i++ {
			seed := float64(i) * 12.9898
			h1 := math.Mod(math.Sin(seed)*43758.5453, 1)
			if h1 < 0 {
				h1 = -h1
			}
			h2 := math.Mod(math.Sin(seed+7.7)*28001.8384, 1)
			if h2 < 0 {
				h2 = -h2
			}
			vx := (h1 - 0.5) * float64(width) * 1.1
			vy := -(0.35 + h2*0.75) * float64(height) * 1.5
			x := cx + float32(vx*tr) + float32(math.Sin(float64(i)*2.3+tr*9)*4*(1-t))
			y := cy + float32(vy*tr) + float32(140*tr*tr*0.45)
			if y > height+10 || x < -10 || x > width+10 {
				continue
			}
			colHex := ChartColors[i%len(ChartColors)]
			col := s.Hex(colHex)
			if i%7 == 0 {
				col = Accent()
			}
			p.FillRadii(ui.Rect{X: x, Y: y, W: 6, H: 4}, [4]float32{1, 1, 1, 1}, col.Alpha(float32(1-t*0.7)))
		}
	})
	ui.Effect(func() {
		_ = progress.Get()
		el.Repaint()
	})
	if trigger != nil {
		ui.Watch(func() int { return trigger.Get() }, func(n int, _ int) {
			if n != last {
				last = n
				burst()
			}
		})
	}
	burst()
}

// --- CategoryPicker ---

// CategoryOption 是分类项（id + 文案 + 图标名 + 彩色）。
type CategoryOption struct {
	ID    string
	Label string
	Icon  string
	Color string
}

func categoryChip(o CategoryOption, value *ui.Signal[string], onPick func()) {
	ui.Button("").Label(o.Label).Style(
		s.Height(32), s.PaddingLeft(10), s.PaddingRight(12), s.Radius(999), s.BorderWidth(0),
		s.Background(Surface), s.Shadow(ShadowField), s.Align(s.Center), s.Justify(s.Center),
		s.Hover(s.Background(s.Hex("#FAFAFA"))),
	).OnClick(onPick).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(6)).Children(func() {
			Icon(o.Icon, 16, s.Hex(o.Color), 1.75)
			ui.Text(o.Label).Style(s.FontSize(14), s.TextColor(Foreground))
			ui.Show(func() bool { return value.Get() == o.ID }, func() {
				Icon("check", 14, s.Hex(o.Color), 2)
			}, func() {})
		})
	})
}

// CategoryPicker 是分类胶囊云选择器（按钮触发，展开纯白圆角分类胶囊云；value 为选中 id 信号）。
func CategoryPicker(options []CategoryOption, value *ui.Signal[string]) {
	open := ui.NewSignal(false)
	labelOf := func() string {
		for _, o := range options {
			if o.ID == value.Peek() {
				return o.Label
			}
		}
		if len(options) > 0 {
			return options[0].Label
		}
		return ""
	}
	btn := ui.Button("").Label("选择分类").Style(
		s.Height(36), s.PaddingLeft(12), s.PaddingRight(12), s.Radius(999), s.BorderWidth(0),
		s.Background(DefaultBg), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#E1E1E2"))),
	).OnClick(func() { open.Set(!open.Peek()) }).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
			ui.Text(func() string {
				v := value.Get()
				for _, o := range options {
					if o.ID == v {
						return o.Label
					}
				}
				return labelOf()
			}).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(Foreground))
			IconDyn("chevron-down", 16, Muted, 1.75)
		})
	})
	ui.Popover(btn, open, func(panel ui.Element) {
		panel.Style(s.Radius(20), s.Background(Surface), s.Shadow(ShadowOverlay), s.Padding(12), s.Width(320))
		panel.Children(func() {
			ui.Row().Style(s.Gap(8), s.Wrap(true), s.Align(s.Center)).Children(func() {
				for _, o := range options {
					opt := o
					categoryChip(opt, value, func() {
						value.Set(opt.ID)
						open.Set(false)
					})
				}
			})
		})
	}, ui.Placement{Side: ui.SideBottom, Align: s.Start, Offset: 4})
	_ = labelOf
}

// --- ChoiceCard ---

// ChoiceOption 是推荐方案的一项（正文 + 短名 + 钮文案）。
type ChoiceOption struct {
	Key   string
	Body  string
	Short string
	CTA   string
}

func choiceCardShell(children func()) {
	ui.Column().Style(
		s.Radius(16), s.Background(Surface), s.Shadow(ShadowSurface), s.Padding(16), s.Gap(10), s.Width(s.Fill),
	).Children(children)
}

// ChoiceCardRecommend 是推荐方案卡（首项为主方案，其余收入备选抽屉；采纳后回显选中态）。
func ChoiceCardRecommend(title string, options []ChoiceOption, onAccept func(ChoiceOption)) {
	openAlts := ui.NewSignal(false)
	accepted := ui.NewSignal("")
	if len(options) == 0 {
		return
	}
	accept := func(o ChoiceOption) {
		accepted.Set(o.Key)
		if onAccept != nil {
			onAccept(o)
		}
	}
	choiceCardShell(func() {
		ui.Text(title).Style(s.FontSize(15), s.FontWeight(s.Semibold), s.TextColor(Foreground))
		main := options[0]
		ui.Text(main.Body).Style(s.FontSize(14), s.LineHeight(20.0/14), s.TextColor(Foreground))
		ui.Row().Style(s.Align(s.Center), s.Gap(10)).Children(func() {
			StyledButton(main.CTA, BtnOpts{}, func() { accept(main) })
			if len(options) > 1 {
				StyledButton("查看备选", BtnOpts{Variant: 2}, func() { openAlts.Set(!openAlts.Peek()) })
			}
		})
		ui.Show(func() bool { return openAlts.Get() && len(options) > 1 }, func() {
			ui.Column().Style(s.Gap(8), s.Width(s.Fill)).Children(func() {
				for _, o := range options[1:] {
					opt := o
					ui.Row().Style(s.Align(s.Center), s.Gap(10), s.Radius(12), s.Background(SurfaceSecondary), s.Padding(12)).Children(func() {
						ui.Text(opt.Body).Style(s.FontSize(13), s.TextColor(Foreground), s.Grow(1), s.MinWidth(0))
						StyledButton(opt.CTA, BtnOpts{Variant: 1, Size: "sm"}, func() { accept(opt) })
					})
				}
			})
		}, func() {})
		ui.Show(func() bool { return accepted.Get() != "" }, func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(6)).Children(func() {
				IconDyn("circle-check", 16, SuccessSoftFg, 1.75)
				ui.Text(func() string {
					k := accepted.Get()
					for _, o := range options {
						if o.Key == k {
							return "已采纳：" + o.Short
						}
					}
					return ""
				}).Style(s.FontSize(12), s.TextColor(Muted))
			})
		}, func() {})
	})
}

// ChoiceQuestion 是提问卡的一题（radio 单选 / check 多选）。
type ChoiceQuestion struct {
	Q       string
	Type    string
	Options []string
}

func choiceMark(kind string, on func() bool) {
	if kind == "radio" {
		ui.Box().Style(s.Width(18), s.Height(18), s.Radius(9), s.BorderWidth(1.5),
			s.BorderColor(func() s.Color {
				if on() {
					return Accent()
				}
				return SeparatorTertiary()
			}), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
			ui.Show(on, func() {
				ui.Box().Style(s.Width(8), s.Height(8), s.Radius(4), s.Background(Accent))
			}, func() {})
		})
		return
	}
	ui.Box().Style(s.Width(18), s.Height(18), s.Radius(5), s.BorderWidth(1.5),
		s.BorderColor(func() s.Color {
			if on() {
				return Accent()
			}
			return SeparatorTertiary()
		}), s.Background(func() s.Color {
			if on() {
				return Accent()
			}
			return transparent()
		}), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
		ui.Show(on, func() {
			Icon("check", 12, AccentFg(), 2.5)
		}, func() {})
	})
}

func hasChoiceKey(set, k string) bool {
	for _, part := range splitLines(set) {
		if part == k {
			return true
		}
	}
	return false
}

func removeChoiceKey(set, k string) string {
	out := ""
	for _, part := range splitLines(set) {
		if part != "" && part != k {
			out += part + "\n"
		}
	}
	return out
}

func splitLines(s string) []string {
	parts := []string{}
	start := 0
	for i := 0; i < len(s); i++ {
		if s[i] == '\n' {
			parts = append(parts, s[start:i])
			start = i + 1
		}
	}
	if start < len(s) {
		parts = append(parts, s[start:])
	}
	return parts
}

// ChoiceCardQuestions 是多题提问卡（单选 + 多选 + 自定义输入，提交回汇总）。
func ChoiceCardQuestions(questions []ChoiceQuestion, onSubmit func(summary string)) {
	radios := make([]*ui.Signal[string], len(questions))
	for i := range questions {
		radios[i] = ui.NewSignal("")
	}
	checks := ui.NewSignal("") // 已选键集：以 "\n" 连接的 q|opt 键
	customInput := ui.NewSignal("")
	customs := ui.NewSignal("") // 自定义答案以 "\n" 连接
	key := func(qi int, opt string) string { return fmt.Sprintf("%d|%s", qi, opt) }
	choiceCardShell(func() {
		for qi, q := range questions {
			qIdx := qi
			question := q
			ui.Column().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
				ui.Text(question.Q).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(Foreground))
				for _, opt := range question.Options {
					label := opt
					if question.Type == "check" {
						ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
							ui.Box().Style(s.Width(18), s.Height(18)).OnClick(func() {
								k := key(qIdx, label)
								cur := checks.Peek()
								if hasChoiceKey(cur, k) {
									checks.Set(removeChoiceKey(cur, k))
								} else {
									checks.Set(cur + k + "\n")
								}
							}).Children(func() {
								choiceMark("check", func() bool { return hasChoiceKey(checks.Get(), key(qIdx, label)) })
							})
							ui.Text(label).Style(s.FontSize(14), s.TextColor(Foreground))
						})
					} else {
						ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
							ui.Box().Style(s.Width(18), s.Height(18)).OnClick(func() {
								radios[qIdx].Set(label)
							}).Children(func() {
								choiceMark("radio", func() bool { return radios[qIdx].Get() == label })
							})
							ui.Text(label).Style(s.FontSize(14), s.TextColor(Foreground))
						})
					}
				}
			})
		}
		ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
			ui.Box().Style(s.Grow(1)).Children(func() {
				Input(customInput, InputOpts{Placeholder: "写下你的答案…"})
			})
			StyledButton("添加", BtnOpts{Variant: 1, Size: "sm"}, func() {
				v := customInput.Peek()
				if v != "" {
					customs.Set(customs.Peek() + v + "\n")
					customInput.Set("")
				}
			})
		})
		ui.Text(func() string {
			cs := splitLines(customs.Get())
			joined := []string{}
			for _, c := range cs {
				if c != "" {
					joined = append(joined, c)
				}
			}
			if len(joined) == 0 {
				return ""
			}
			out := "自定义："
			for i, c := range joined {
				if i > 0 {
					out += "、"
				}
				out += c
			}
			return out
		}).Style(s.FontSize(12), s.TextColor(Muted))
		StyledButton("提交", BtnOpts{}, func() {
			count := 0
			for _, c := range splitLines(customs.Peek()) {
				if c != "" {
					count++
				}
			}
			for i, q := range questions {
				if q.Type == "radio" {
					if radios[i].Peek() != "" {
						count++
					}
				} else {
					for _, opt := range q.Options {
						if hasChoiceKey(checks.Peek(), key(i, opt)) {
							count++
						}
					}
				}
			}
			if onSubmit != nil {
				onSubmit(fmt.Sprintf("已收到 %d 项回答", count))
			}
		})
	})
}

// --- TypingBubble ---

// TypingBubble 是输入中气泡（三点呼吸）。
func TypingBubble() {
	ui.Box().Style(s.Radius(16), s.Background(SurfaceSecondary), s.PaddingLeft(14), s.PaddingRight(14), s.PaddingTop(10), s.PaddingBottom(10)).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(4)).Children(func() {
			for i := 0; i < 3; i++ {
				delay := time.Duration(i) * 300 * time.Millisecond
				pulse := ui.Keyframes([]ui.Keyframe{
					{At: 0, Value: 0.25},
					{At: 300 * time.Millisecond, Value: 1},
					{At: 600 * time.Millisecond, Value: 0.25},
					{At: 900 * time.Millisecond, Value: 0.25},
				}, ui.KeyframeOptions{Repeat: ui.RepeatForever, NonMotion: true, Delay: delay})
				ui.Text("●").Style(s.FontSize(10), s.TextColor(Muted), ui.LiveOpacity(pulse))
			}
		})
	})
}

// --- DustCard ---

func dustHash(i int) float64 {
	v := math.Mod(math.Sin(float64(i)*12.9898)*43758.5453, 1)
	if v < 0 {
		v = -v
	}
	return v
}

// DustCard 是尘埃消散中的卡片画布（progress 0=完好、1=散尽，自右向左化沙）。
func DustCard(width, height float32, progress *ui.Signal[float64]) {
	el := ui.Box().Style(s.Width(width), s.Height(height))
	el.Draw(func(p *ui.Painter, r ui.Rect) {
		pr := progress.Peek()
		card := ui.Rect{X: 0, Y: 0, W: width, H: height}
		ink := s.Hex("#18181B")
		if Dark.Peek() {
			ink = s.Hex("#FAFAFA")
		}
		line := s.Hex("#D8D8DA")
		if Dark.Peek() {
			line = s.Hex("#3A3A3A")
		}
		if pr < 1 {
			p.FillRadii(card, [4]float32{14, 14, 14, 14}, Surface())
			// 标题条与两行示意行（完成勾一行、待办一行）。
			p.FillRadii(ui.Rect{X: 16, Y: 16, W: 120, H: 10}, [4]float32{5, 5, 5, 5}, ink)
			for row := 0; row < 3; row++ {
				y := 44 + float32(row)*26
				col := line
				if row == 0 {
					col = Success()
				}
				p.FillPath((&ui.Path{}).Circle(24, y+5, 6), col)
				p.FillRadii(ui.Rect{X: 40, Y: y, W: width - 72 - float32(row)*30, H: 9}, [4]float32{4, 4, 4, 4}, line)
			}
		}
		if pr <= 0 {
			return
		}
		// 颗粒：采样卡面网格，阈值自右向左（x 大先散），散开后右漂下落并淡出。
		step := float32(7)
		idx := 0
		for gy := step / 2; gy < height; gy += step {
			for gx := step / 2; gx < width; gx += step {
				idx++
				thresh := float64(gx/width)*0.65 + dustHash(idx)*0.35
				if pr <= thresh {
					continue
				}
				lt := (pr - thresh) / 0.3
				if lt > 1 {
					continue
				}
				drift := float32(lt * 46 * (0.5 + dustHash(idx+999)))
				fall := float32(lt * lt * 30)
				alpha := float32(1 - lt*0.85)
				col := line
				if gy < 34 {
					col = ink
				} else if gy >= 44 && gy < 66 {
					col = Success()
				}
				p.FillRadii(ui.Rect{X: gx + drift, Y: gy + fall, W: step * 0.8, H: step * 0.8}, [4]float32{2, 2, 2, 2}, col.Alpha(alpha))
			}
		}
	})
	ui.Effect(func() {
		_ = progress.Get()
		el.Repaint()
	})
}
