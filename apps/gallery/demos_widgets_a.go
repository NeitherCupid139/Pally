package main

// [INPUT]: 示例内容对照旧 kit-widget-clocks/merged/cards 与 WidgetShowcaseDemos 双尺寸口径（small 300×300 / medium 600×300，尺寸由页内切换）
// [OUTPUT]: 提供天气/航班前置的钟表组与合并组小组件示例（Clock/Stopwatch/Schedule/Weather/Devices/Files/Finance/Podcast）
// [POS]: 画廊 Agent 卡片分区的活示例；卡面材质色为固定色（不随浅深主题），数值读数随点击变化
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"fmt"
	"math"
	"time"

	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// --- 双尺寸台与画布助手 ---

func widgetSizeToggle(size *ui.Signal[string]) {
	ui.Row().Style(s.Gap(6)).Children(func() {
		for _, opt := range []struct{ id, label string }{{"small", "4×4"}, {"medium", "8×4"}} {
			o := opt
			ui.Button("").Label(o.label).Style(
				s.Height(28), s.PaddingLeft(12), s.PaddingRight(12), s.Radius(999), s.BorderWidth(1),
				s.BorderColor(func() s.Color {
					if size.Get() == o.id {
						return kit.Accent()
					}
					return kit.TransparentColor()
				}),
				s.Background(func() s.Color {
					if size.Get() == o.id {
						return kit.AccentSoft()
					}
					return kit.HoverTint()
				}), s.Align(s.Center), s.Justify(s.Center),
			).OnClick(func() { size.Set(o.id) }).Children(func() {
				ui.Text(o.label).Style(s.FontSize(12), s.FontWeight(s.Semibold), s.TextColor(func() s.Color {
					if size.Get() == o.id {
						return kit.Accent()
					}
					return kit.Foreground()
				}))
			})
		}
	})
}

func dualWidget(size *ui.Signal[string], small, medium func()) {
	ui.Column().Style(s.Gap(16), s.Align(s.Start)).Children(func() {
		widgetSizeToggle(size)
		ui.Show(func() bool { return size.Get() == "small" }, small, medium)
	})
}

func widgetFrame(bg string, w, h float32, children func()) {
	ui.Box().Style(s.Width(w), s.Height(h), s.Radius(28), s.Background(s.Hex(bg)), s.Shadow(kit.ShadowSurface), s.Padding(18)).Children(children)
}

func dynCanvas(w, h float32, watch func(), draw func(p *ui.Painter)) {
	el := ui.Box().Style(s.Width(w), s.Height(h))
	el.Draw(func(p *ui.Painter, r ui.Rect) { draw(p) })
	ui.Effect(func() {
		watch()
		el.Repaint()
	})
}

func arcPath(cx, cy, r, a0, a1 float32) *ui.Path {
	path := &ui.Path{}
	steps := 36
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

func tickEvery(ctx *ui.Context, d time.Duration, fn func()) {
	ctx.After(d, func() {
		fn()
		tickEvery(ctx, d, fn)
	})
}

func widgetLabel(text string, color s.Color) {
	ui.Text(text).Style(s.FontSize(10), s.FontWeight(s.Semibold), s.TextColor(color))
}

// --- ClockCard ---

var worldCities = []struct {
	Code, Name, Label, Delta string
	Hour, Minute, Second     int
}{
	{"CUP", "CUPERTINO", "Cupertino", "-7 HRS", 9, 41, 36},
	{"HKG", "HONG KONG", "Hong Kong", "+8 HRS", 22, 9, 24},
	{"LON", "LONDON", "London", "+0 HRS", 14, 9, 48},
	{"TYO", "TOKYO", "Tokyo", "+9 HRS", 23, 9, 12},
}

func clockTicks(w, h float32, activeSec int) func(p *ui.Painter) {
	return func(p *ui.Painter) {
		cx, cy := w/2, h/2
		ax, ay := w/2-18, h/2-18
		ink := s.Hex("#0A0A0C")
		faint := s.RGBA(10, 10, 12, 0.18)
		for i := 0; i < 60; i++ {
			a := float64(i) * math.Pi / 30
			// 超椭圆近似方圆周长采样（指数 3.2）。
			ca, sa := math.Cos(a), math.Sin(a)
			exp := 0.62
			sgn := func(v float64) float64 {
				if v < 0 {
					return -1
				}
				return 1
			}
			px := cx + ax*float32(sgn(ca)*math.Pow(math.Abs(ca), exp))
			py := cy + ay*float32(sgn(sa)*math.Pow(math.Abs(sa), exp))
			inner := float32(0.93)
			dx, dy := px-cx, py-cy
			col := faint
			wid := float32(1.4)
			if i == activeSec {
				col = ink
				wid = 2.6
			}
			p.Line(px, py, cx+dx*inner, cy+dy*inner, wid, col)
		}
	}
}

func demoWidgetClock() {
	size := ui.NewSignal("small")
	idx := ui.NewSignal(0)
	render := func(w, h float32, medium bool) {
		ui.Column().Style(s.Gap(6), s.Align(s.Center)).Children(func() {
			widgetFrame("#FFFFFF", w, h, func() {
				ui.Box().Style(s.Width(s.Fill), s.Height(s.Fill), s.Position(s.Relative)).OnClick(func() {
					idx.Set((idx.Peek() + 1) % len(worldCities))
				}).Children(func() {
					bg := ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(s.Fill), s.Height(s.Fill))
					bg.Draw(func(p *ui.Painter, r ui.Rect) { clockTicks(w-36, h-36, worldCities[idx.Peek()].Second)(p) })
					ui.Effect(func() {
						idx.Get()
						bg.Repaint()
					})
					ui.Column().Style(s.Width(s.Fill), s.Height(s.Fill), s.Align(s.Center), s.Justify(s.Center), s.Gap(2)).Children(func() {
						ui.Text(func() string {
							c := worldCities[idx.Get()]
							return fmt.Sprintf("%d:%02d", c.Hour, c.Minute)
						}).Style(s.FontSize(56), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#0A0A0C")))
						ui.Text(func() string { return worldCities[idx.Get()].Name }).Style(s.FontSize(11), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#8E8E93")))
						if medium {
							ui.Text(func() string { return worldCities[idx.Get()].Delta + " · 点击切换城市" }).Style(s.FontSize(10), s.TextColor(s.Hex("#8E8E93")))
						}
					})
				})
			})
			if medium {
				ui.Row().Style(s.Gap(16), s.Width(s.Fill), s.PaddingLeft(4), s.PaddingRight(4)).Children(func() {
					for _, c := range worldCities {
						ui.Column().Style(s.Gap(1), s.Align(s.Start)).Children(func() {
							ui.Text(c.Label).Style(s.FontSize(11), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
							ui.Text(fmt.Sprintf("%d:%02d %s", c.Hour, c.Minute, c.Delta)).Style(s.FontSize(10), s.TextColor(kit.Muted))
						})
					}
				})
			}
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}

// --- StopwatchCard ---

func demoWidgetStopwatch() {
	size := ui.NewSignal("small")
	elapsed := ui.NewSignal(0) // 毫秒
	running := ui.NewSignal(false)
	laps := ui.NewSignal("")
	ctx := ui.Current()
	started := false
	ensureTicker := func() {
		if started {
			return
		}
		started = true
		tickEvery(ctx, 100*time.Millisecond, func() {
			if running.Peek() {
				elapsed.Set(elapsed.Peek() + 100)
			}
		})
	}
	fmtTime := func(ms int) string {
		sec := ms / 1000
		return fmt.Sprintf("%02d:%02d.%d", sec/60, sec%60, (ms%1000)/100)
	}
	controls := func() {
		ui.Row().Style(s.Gap(10), s.Align(s.Center)).Children(func() {
			kit.StyledButtonDyn(func() string {
				if running.Get() {
					return "暂停"
				}
				return "开始"
			}, kit.BtnOpts{Size: "sm"}, func() {
				ensureTicker()
				running.Set(!running.Peek())
			})
			kit.StyledButton("计次", kit.BtnOpts{Variant: 1, Size: "sm"}, func() {
				laps.Set(fmtTime(elapsed.Peek()) + "\n" + laps.Peek())
			})
			kit.StyledButton("重置", kit.BtnOpts{Variant: 2, Size: "sm"}, func() {
				running.Set(false)
				elapsed.Set(0)
				laps.Set("")
			})
		})
	}
	render := func(w, h float32, medium bool) {
		widgetFrame("#232428", w, h, func() {
			ui.Column().Style(s.Gap(14), s.Align(s.Center), s.Width(s.Fill)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					widgetLabel("STOPWATCH", s.Hex("#8E8E93"))
					ui.Text("钛灰机械").Style(s.FontSize(11), s.TextColor(s.Hex("#8E8E93")))
				})
				// 内陷液晶窗。
				ui.Box().Style(s.Radius(14), s.Background(s.Hex("#0D0E10")), s.PaddingLeft(18), s.PaddingRight(18), s.PaddingTop(10), s.PaddingBottom(10)).Children(func() {
					ui.Text(func() string { return fmtTime(elapsed.Get()) }).Style(s.FontSize(34), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#F5F5F7")))
				})
				dynCanvas(w-36, 90, func() { elapsed.Get() }, func(p *ui.Painter) {
					cw, chh := w-36, float32(90)
					cx, cy := cw/2, chh/2
					sec := elapsed.Peek() / 1000
					a := float64(sec%60)/60*2*math.Pi - math.Pi/2
					for i := 0; i < 60; i++ {
						t := float64(i) * math.Pi / 30
						x1 := cx + 38*float32(math.Cos(t))
						y1 := cy + 38*float32(math.Sin(t))
						x2 := cx + 33*float32(math.Cos(t))
						y2 := cy + 33*float32(math.Sin(t))
						p.Line(x1, y1, x2, y2, 1.2, s.RGBA(245, 245, 247, 0.35))
					}
					p.Line(cx, cy, cx+30*float32(math.Cos(a)), cy+30*float32(math.Sin(a)), 2.4, s.Hex("#FF5E1A"))
					p.FillPath((&ui.Path{}).Circle(cx, cy, 4), s.Hex("#FF5E1A"))
				})
				controls()
				if medium {
					ui.Text(func() string {
						l := laps.Get()
						if l == "" {
							return "计次将按最新在前列于此（8×4 扩展）。点击开始或暂停计时。"
						}
						return "计次（最新在前）：\n" + l
					}).Style(s.FontSize(11), s.TextColor(s.Hex("#8E8E93")))
				}
			})
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}

// --- ScheduleCard ---

var scheduleDays = []struct {
	Day     int
	Weekday string
	Month   string
	Events  []struct{ Title, Time, Color string }
}{
	{18, "Thursday", "MAY 2021", []struct{ Title, Time, Color string }{{"Design Review", "09:00 - 10:00", "#6D54F8"}, {"Focus Deep Work", "09:30 - 12:00", "#6D54F8"}, {"Weekly Wrap-up", "16:00 - 17:00", "#16A34A"}}},
	{19, "Friday", "MAY 2021", []struct{ Title, Time, Color string }{{"Team Standup", "09:30 - 09:45", "#DC3B2E"}, {"Client Demo", "14:00 - 15:00", "#6D54F8"}, {"Retrospective", "17:00 - 18:00", "#16A34A"}}},
	{20, "Saturday", "MAY 2021", []struct{ Title, Time, Color string }{{"Weekend Hike", "08:00 - 12:00", "#16A34A"}, {"Family Dinner", "18:30 - 20:00", "#DC3B2E"}}},
}

func demoWidgetSchedule() {
	size := ui.NewSignal("small")
	idx := ui.NewSignal(0)
	render := func(w, h float32, medium bool) {
		widgetFrame("#F6F3EB", w, h, func() {
			ui.Column().Style(s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Box().Style(s.Width(s.Fill), s.Radius(12), s.Background(s.Hex("#DC3B2E")), s.PaddingTop(8), s.PaddingBottom(8), s.Align(s.Center)).Children(func() {
					ui.Text(func() string { return scheduleDays[idx.Get()].Month }).Style(s.FontSize(13), s.FontWeight(s.Bold), s.TextColor(s.Hex("#FFFFFF")))
				})
				ui.Box().Style(s.Width(s.Fill), s.Grow(1), s.Align(s.Center), s.Justify(s.Center)).OnClick(func() {
					idx.Set((idx.Peek() + 1) % len(scheduleDays))
				}).Children(func() {
					ui.Column().Style(s.Align(s.Center), s.Gap(2)).Children(func() {
						ui.Text(func() string { return fmt.Sprint(scheduleDays[idx.Get()].Day) }).Style(s.FontSize(92), s.FontWeight(s.Bold), s.TextColor(s.Hex("#171614")))
						ui.Text(func() string { return scheduleDays[idx.Get()].Weekday }).Style(s.FontSize(14), s.TextColor(s.Hex("#6E6A60")))
					})
				})
				ui.Column().Style(s.Gap(4), s.Width(s.Fill)).Children(func() {
					for di, day := range scheduleDays {
						dIdx := di
						dEv := day.Events
						ui.Show(func() bool { return idx.Get() == dIdx }, func() {
							ui.Column().Style(s.Gap(3)).Children(func() {
								for _, ev := range dEv {
									ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
										ui.Box().Style(s.Width(3), s.Height(14), s.Radius(2), s.Background(s.Hex(ev.Color)))
										ui.Text(ev.Title).Style(s.FontSize(12), s.FontWeight(s.Medium), s.TextColor(s.Hex("#171614")), s.Grow(1))
										ui.Text(ev.Time).Style(s.FontSize(11), s.TextColor(s.Hex("#7C776C")))
									})
								}
							})
						}, func() {})
					}
				})
				if medium {
					ui.Text("8×4：右侧月历网格见下方扩展区（点击撕页切换日期）。").Style(s.FontSize(11), s.TextColor(s.Hex("#7C776C")), s.PaddingTop(6))
				}
			})
		})
		if medium {
			// 月历网格扩展（31 格，选中日对应撕页）。
			ui.Column().Style(s.Gap(4), s.PaddingTop(10)).Children(func() {
				for row := 0; row < 5; row++ {
					ui.Row().Style(s.Gap(4)).Children(func() {
						for col := 0; col < 7; col++ {
							day := row*7 + col + 1
							d := day
							ui.Box().Style(s.Width(36), s.Height(30), s.Radius(8), s.Align(s.Center), s.Justify(s.Center), s.Background(func() s.Color {
								if idx.Get() >= 0 && scheduleDays[idx.Get()].Day == d {
									return s.Hex("#DC3B2E")
								}
								return s.Hex("#FFFFFF")
							})).OnClick(func() {
								for i, sd := range scheduleDays {
									if sd.Day == d {
										idx.Set(i)
									}
								}
							}).Children(func() {
								ui.Text(fmt.Sprint(d)).Style(s.FontSize(12), s.TextColor(func() s.Color {
									if idx.Get() >= 0 && scheduleDays[idx.Get()].Day == d {
										return s.Hex("#FFFFFF")
									}
									return s.Hex("#171614")
								}))
							})
						}
					})
				}
			})
		}
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}

// --- WeatherCard ---

var weatherDays = []struct {
	Day, Cond string
	Temp      int
}{
	{"周一", "晴", 26}, {"周二", "多云", 24}, {"周三", "小雨", 21}, {"周四", "阴", 22}, {"周五", "晴", 27}, {"周六", "多云", 25},
}

func demoWidgetWeather() {
	size := ui.NewSignal("small")
	idx := ui.NewSignal(0)
	thermal := func(w float32, selected int) {
		dynCanvas(w, 52, func() { idx.Get() }, func(p *ui.Painter) {
			sel := idx.Peek()
			n := len(weatherDays)
			cw := w / float32(n)
			for i, d := range weatherDays {
				f := float32(d.Temp-16) / 14
				col := s.Hex("#38BDF8")
				if f > 0.55 {
					col = s.Hex("#F59E0B")
				}
				if i == sel {
					p.FillRadii(ui.Rect{X: cw*float32(i) + 2, Y: 2, W: cw - 4, H: 48}, [4]float32{8, 8, 8, 8}, col.Alpha(0.25))
				}
				// 21 格热力标尺（竖排热力格按温度点亮）。
				for g := 0; g < 21; g++ {
					gy := 44 - float32(g)*2
					frac := float32(g) / 21
					c := s.Hex("#BFE3F7")
					if frac <= f {
						c = col
					}
					p.FillRadii(ui.Rect{X: cw*float32(i) + cw/2 - 4, Y: gy, W: 8, H: 1.6}, [4]float32{1, 1, 1, 1}, c)
				}
			}
		})
	}
	render := func(w, h float32, medium bool) {
		widgetFrame("#FFFFFF", w, h, func() {
			ui.Column().Style(s.Gap(10), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					widgetLabel("SHANGHAI · 6-DAY THERMAL", s.Hex("#8E8E93"))
					kit.Icon("sun", 18, s.Hex("#F59E0B"), 1.75)
				})
				ui.Row().Style(s.Align(s.End), s.Gap(8)).Children(func() {
					ui.Text(func() string { return fmt.Sprint(weatherDays[idx.Get()].Temp) }).Style(s.FontSize(72), s.FontWeight(s.Bold), s.TextColor(s.Hex("#18181B")))
					ui.Column().Style(s.Gap(2), s.PaddingBottom(10)).Children(func() {
						ui.Text("°C").Style(s.FontSize(18), s.FontWeight(s.Medium), s.TextColor(s.Hex("#8E8E93")))
						ui.Text(func() string { return weatherDays[idx.Get()].Day + " · " + weatherDays[idx.Get()].Cond }).Style(s.FontSize(12), s.TextColor(s.Hex("#8E8E93")))
					})
				})
				thermal(w-36, idx.Peek())
				ui.Row().Style(s.Justify(s.SpaceBetween), s.Width(s.Fill)).Children(func() {
					for i, d := range weatherDays {
						di := i
						ui.Box().Style(s.Radius(8), s.Padding(4)).OnClick(func() { idx.Set(di) }).Children(func() {
							ui.Text(d.Day).Style(s.FontSize(11), s.FontWeight(s.Medium), s.TextColor(func() s.Color {
								if idx.Get() == di {
									return s.Hex("#18181B")
								}
								return s.Hex("#8E8E93")
							}))
						})
					}
				})
				if medium {
					ui.Text("8×4：六日可点选热力柱带（上方标尺随选中日高亮）。").Style(s.FontSize(11), s.TextColor(s.Hex("#8E8E93")))
				}
			})
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}

// --- DevicesCard ---

var widgetDevices = []struct {
	Name    string
	Battery int
	Icon    string
}{
	{"Yuhang's iPhone", 63, "smartphone"},
	{"SONY WH-1000XM4", 82, "headphones"},
	{"MacBook Pro", 75, "monitor"},
}

func batteryRing(size float32, frac float64, fg, track s.Color) func(p *ui.Painter) {
	return func(p *ui.Painter) {
		cx, cy, r := size/2, size/2, size/2-4
		p.StrokePath(arcPath(cx, cy, r, 0, 2*float32(math.Pi)), size*0.09, track)
		// 24 段发光刻度环：按电量点亮整段。
		segs := 24
		lit := int(float64(segs) * frac)
		for i := 0; i < segs; i++ {
			a0 := float32(i)*2*float32(math.Pi)/float32(segs) - float32(math.Pi)/2
			a1 := a0 + 2*float32(math.Pi)/float32(segs)*0.62
			col := track
			if i < lit {
				col = fg
			}
			p.StrokePath(arcPath(cx, cy, r, a0, a1), size*0.09, col)
		}
	}
}

func demoWidgetDevices() {
	size := ui.NewSignal("small")
	idx := ui.NewSignal(0)
	anc := ui.NewSignal(0)
	ancModes := []string{"Noise Cancellation", "Transparency", "Off"}
	all := ui.NewSignal(false)
	render := func(w, h float32, medium bool) {
		widgetFrame("#EEF0F4", w, h, func() {
			ui.Column().Style(s.Gap(10), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					widgetLabel("DEVICES", s.Hex("#8E929E"))
					ui.Row().Style(s.Gap(6)).Children(func() {
						for _, o := range []struct {
							all  bool
							text string
						}{{false, "单设备"}, {true, "全部"}} {
							opt := o
							kit.StyledButton(o.text, kit.BtnOpts{Variant: 4, Size: "sm", Fg: func() s.Color {
								if all.Get() == opt.all {
									return kit.Accent()
								}
								return kit.Muted()
							}}, func() { all.Set(opt.all) })
						}
					})
				})
				ui.Show(func() bool { return !all.Get() }, func() {
					ui.Column().Style(s.Gap(8), s.Align(s.Center), s.Width(s.Fill)).Children(func() {
						ui.Box().Style(s.Position(s.Relative)).OnClick(func() { idx.Set((idx.Peek() + 1) % len(widgetDevices)) }).Children(func() {
							dynCanvas(150, 150, func() { idx.Get() }, func(p *ui.Painter) {
								d := widgetDevices[idx.Peek()]
								batteryRing(150, float64(d.Battery)/100, s.Hex("#16A34A"), s.Hex("#D8DCE4"))(p)
							})
							ui.Column().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(150), s.Height(150), s.Align(s.Center), s.Justify(s.Center), s.Gap(2)).Children(func() {
								for di, dv := range widgetDevices {
									dIdx := di
									dIcon := dv.Icon
									ui.Show(func() bool { return idx.Get() == dIdx }, func() {
										kit.Icon(dIcon, 30, s.Hex("#141518"), 1.75)
									}, func() {})
								}
								ui.Text(func() string { return fmt.Sprint(widgetDevices[idx.Get()].Battery) + "%" }).Style(s.FontSize(20), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#141518")))
							})
						})
						ui.Text(func() string { return widgetDevices[idx.Get()].Name }).Style(s.FontSize(15), s.FontWeight(s.Medium), s.TextColor(s.Hex("#141518")))
						ui.Text("点击切换设备").Style(s.FontSize(11), s.TextColor(s.Hex("#8E929E")))
					})
				}, func() {})
				ui.Show(func() bool { return all.Get() }, func() {
					ui.Column().Style(s.Gap(8), s.Width(s.Fill)).Children(func() {
						for _, d := range widgetDevices {
							ui.Row().Style(s.Align(s.Center), s.Gap(10), s.Radius(14), s.Background(s.Hex("#F7F8FA")), s.Padding(10)).Children(func() {
								kit.Icon(d.Icon, 20, s.Hex("#141518"), 1.75)
								ui.Text(d.Name).Style(s.FontSize(13), s.FontWeight(s.Medium), s.TextColor(s.Hex("#141518")), s.Grow(1))
								ui.Text(fmt.Sprint(d.Battery)+"%").Style(s.FontSize(12), s.TextColor(s.Hex("#5E626E")))
							})
						}
					})
				}, func() {})
				ui.Show(func() bool { return !all.Get() && idx.Get() == 1 }, func() {
					ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Radius(999), s.Background(s.Hex("#141518")), s.PaddingLeft(12), s.PaddingRight(12), s.PaddingTop(7), s.PaddingBottom(7)).OnClick(func() {
						anc.Set((anc.Peek() + 1) % len(ancModes))
					}).Children(func() {
						kit.Icon("headphones", 14, s.Hex("#FFFFFF"), 1.75)
						ui.Text(func() string { return ancModes[anc.Get()] }).Style(s.FontSize(12), s.FontWeight(s.Medium), s.TextColor(s.Hex("#FFFFFF")))
					})
				}, func() {})
				if medium {
					ui.Text("8×4：多设备内陷电池格全览（点全部切换）。").Style(s.FontSize(11), s.TextColor(s.Hex("#8E929E")))
				}
			})
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}

// --- FilesCard ---

func demoWidgetFiles() {
	size := ui.NewSignal("small")
	sel := ui.NewSignal(0)
	tiles := []struct{ Name, Meta, Icon string }{
		{"旅行照片", "128 张 · RAW", "image"},
		{"合同签署页.pdf", "2.4 MB", "file-text"},
		{"品牌视觉稿.fig", "设计源文件", "palette"},
		{"季度报表.xlsx", "12 个工作表", "file"},
	}
	render := func(w, h float32, medium bool) {
		widgetFrame("#E5DFD2", w, h, func() {
			ui.Column().Style(s.Gap(12), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					widgetLabel("CONTACT SHEET · 04", s.Hex("#8C877E"))
					ui.Text("暖砂印样盘").Style(s.FontSize(11), s.TextColor(s.Hex("#8C877E")))
				})
				if !medium {
					for row := 0; row < 2; row++ {
						ui.Row().Style(s.Gap(10), s.Width(s.Fill)).Children(func() {
							for col := 0; col < 2; col++ {
								i := row*2 + col
								tile := tiles[i]
								ui.Box().Style(s.Grow(1), s.Radius(16), s.Background(s.Hex("#FFFFFF")), s.Shadow(kit.ShadowSurface), s.Padding(14), s.BorderWidth(func() float32 {
									if sel.Get() == i {
										return 2
									}
									return 0
								}), s.BorderColor(kit.Accent)).OnClick(func() { sel.Set(i) }).Children(func() {
									ui.Column().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
										kit.Icon(tile.Icon, 24, s.Hex("#141416"), 1.75)
										ui.Text(tile.Name).Style(s.FontSize(13), s.FontWeight(s.Medium), s.TextColor(s.Hex("#141416")))
										ui.Text(tile.Meta).Style(s.FontSize(11), s.TextColor(s.Hex("#8C877E")))
									})
								})
							}
						})
					}
				} else {
					ui.Column().Style(s.Gap(6), s.Width(s.Fill)).Children(func() {
						for i, tile := range tiles {
							ui.Row().Style(s.Align(s.Center), s.Gap(10), s.Radius(12), s.Background(s.Hex("#FFFFFF")), s.Padding(10)).OnClick(func() { sel.Set(i) }).Children(func() {
								kit.Icon(tile.Icon, 18, s.Hex("#141416"), 1.75)
								ui.Text(tile.Name).Style(s.FontSize(13), s.FontWeight(s.Medium), s.TextColor(s.Hex("#141416")), s.Grow(1))
								ui.Text(tile.Meta).Style(s.FontSize(11), s.TextColor(s.Hex("#8C877E")))
							})
						}
					})
					ui.Text("8×4：纸质索引清单（点击任一行选中）。").Style(s.FontSize(11), s.TextColor(s.Hex("#8C877E")))
				}
			})
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}

// --- FinanceCard ---

func demoWidgetFinance() {
	size := ui.NewSignal("small")
	cardIdx := ui.NewSignal(0)
	banks := []struct{ Bank, Spent, Limit, Item, At string }{
		{"Blue Bottle · Visa", "$87.9", "$200", "Earl Grey Tea", "09:12"},
		{"Amex · Sapphire", "$142.5", "$300", "Train Palette", "11:40"},
	}
	activities := []struct{ Name, Time, Amt string }{
		{"蓝瓶咖啡 · 手冲", "09:12", "-$6.50"},
		{"全家便利店", "08:05", "-$12.30"},
		{"地铁交通卡充值", "07:48", "-$20.00"},
	}
	render := func(w, h float32, medium bool) {
		widgetFrame("#1E1E22", w, h, func() {
			ui.Column().Style(s.Gap(12), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					widgetLabel("DAILY LIMIT", s.Hex("#7E7E87"))
					ui.Box().Style(s.Radius(999), s.Background(s.Hex("#111113")), s.PaddingLeft(10), s.PaddingRight(10), s.PaddingTop(4), s.PaddingBottom(4)).OnClick(func() {
						cardIdx.Set((cardIdx.Peek() + 1) % len(banks))
					}).Children(func() {
						ui.Text(func() string { return banks[cardIdx.Get()].Bank }).Style(s.FontSize(11), s.FontWeight(s.Medium), s.TextColor(s.Hex("#F5F5F7")))
					})
				})
				ui.Column().Style(s.Gap(6)).Children(func() {
					ui.Text(func() string {
						b := banks[cardIdx.Get()]
						return "You spent " + b.Spent + " on " + b.Item
					}).Style(s.FontSize(26), s.LineHeight(32.0/26), s.FontWeight(s.Medium), s.TextColor(s.Hex("#F5F5F7")))
					ui.Text(func() string {
						return "of " + banks[cardIdx.Get()].Limit + " daily limit · tap the badge to switch cards"
					}).Style(s.FontSize(13), s.TextColor(s.Hex("#7E7E87")))
				})
				if medium {
					ui.Text("RECENT ACTIVITY").Style(s.FontSize(10), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#7E7E87")))
					ui.Column().Style(s.Gap(6), s.Width(s.Fill)).Children(func() {
						for _, a := range activities {
							ui.Row().Style(s.Align(s.Center), s.Gap(10)).Children(func() {
								ui.Text(a.Name).Style(s.FontSize(13), s.TextColor(s.Hex("#F5F5F7")), s.Grow(1))
								ui.Text(a.Time).Style(s.FontSize(11), s.TextColor(s.Hex("#7E7E87")))
								ui.Text(a.Amt).Style(s.FontSize(13), s.FontWeight(s.Medium), s.TextColor(s.Hex("#F5F5F7")))
							})
						}
					})
				}
			})
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}

// --- PodcastCard ---

func demoWidgetPodcast() {
	size := ui.NewSignal("small")
	playing := ui.NewSignal(false)
	pos := ui.NewSignal(1450) // 秒：24:10
	ctx := ui.Current()
	started := false
	ensureTicker := func() {
		if started {
			return
		}
		started = true
		tickEvery(ctx, time.Second, func() {
			if playing.Peek() && pos.Peek() < 3695 {
				pos.Set(pos.Peek() + 1)
			}
		})
	}
	fmtDur := func(sec int) string { return fmt.Sprintf("%d:%02d", sec/60, sec%60) }
	render := func(w, h float32, medium bool) {
		widgetFrame("#2B1E4C", w, h, func() {
			ui.Column().Style(s.Gap(12), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					widgetLabel("PODCAST · TAPE DECK", s.Hex("#C4B5FD"))
					ui.Text("Ep. 42").Style(s.FontSize(11), s.TextColor(s.Hex("#C4B5FD")))
				})
				ui.Text("Need Bad Wonder").Style(s.FontSize(24), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#FFFFFF")))
				ui.Text("Dressing · Ep. 42").Style(s.FontSize(13), s.TextColor(s.Hex("#C4B5FD")))
				// 磁带窗：双轮 + 波形条。
				ui.Box().Style(s.Radius(16), s.Background(s.Hex("#160E2B")), s.Padding(12), s.Width(s.Fill)).Children(func() {
					ui.Row().Style(s.Align(s.Center), s.Gap(14), s.Width(s.Fill)).Children(func() {
						for i := 0; i < 2; i++ {
							ui.Box().Style(s.Width(44), s.Height(44), s.Radius(22), s.BorderWidth(2), s.BorderColor(s.Hex("#C4B5FD")), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
								ui.Box().Style(s.Width(10), s.Height(10), s.Radius(5), s.Background(s.Hex("#C4B5FD")))
							})
						}
						dynCanvas(w-170, 34, func() { pos.Get() }, func(p *ui.Painter) {
							cw := w - 170
							cur := float32(pos.Peek()-1450) / 60
							for i := 0; i < 28; i++ {
								hgt := 6 + 22*float32(math.Abs(math.Sin(float64(i)*0.9+1.2)))
								col := s.Hex("#C4B5FD")
								if float32(i) < cur*4 {
									col = s.Hex("#FFFFFF")
								}
								p.FillRadii(ui.Rect{X: float32(i) * (cw / 28), Y: 17 - hgt/2, W: 3, H: hgt}, [4]float32{2, 2, 2, 2}, col)
							}
						})
					})
				})
				ui.Row().Style(s.Align(s.Center), s.Gap(12), s.Width(s.Fill)).Children(func() {
					ui.Button("").Label("播放").Style(
						s.Width(44), s.Height(44), s.Radius(22), s.Padding(0), s.BorderWidth(0),
						s.Background(s.Hex("#FFFFFF")), s.Align(s.Center), s.Justify(s.Center),
					).OnClick(func() {
						ensureTicker()
						playing.Set(!playing.Peek())
					}).Children(func() {
						ui.Show(func() bool { return playing.Get() }, func() {
							kit.Icon("pause", 18, s.Hex("#160E2B"), 1.75)
						}, func() {
							kit.Icon("play", 18, s.Hex("#160E2B"), 1.75)
						})
					})
					ui.Column().Style(s.Gap(1)).Children(func() {
						ui.Text(func() string { return fmtDur(pos.Get()) }).Style(s.FontSize(13), s.FontWeight(s.Medium), s.TextColor(s.Hex("#FFFFFF")))
						ui.Text(func() string { return "-" + fmtDur(3695-pos.Get()) }).Style(s.FontSize(11), s.TextColor(s.Hex("#C4B5FD")))
					})
					ui.Text("61:35").Style(s.FontSize(11), s.TextColor(s.Hex("#C4B5FD")), s.Grow(1))
				})
				if medium {
					ui.Column().Style(s.Gap(4), s.Width(s.Fill)).Children(func() {
						ui.Row().Style(s.Align(s.Center), s.Gap(10)).Children(func() {
							ui.Text("CHAPTER 03 · 18:14").Style(s.FontSize(10), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#C4B5FD")))
							ui.Text("Why Physical Controls Feel Alive").Style(s.FontSize(12), s.TextColor(s.Hex("#FFFFFF")))
						})
						ui.Row().Style(s.Align(s.Center), s.Gap(10)).Children(func() {
							ui.Text("CHAPTER 04 · 24:10").Style(s.FontSize(10), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#C4B5FD")))
							ui.Text("Dressing Up the Desk").Style(s.FontSize(12), s.TextColor(s.Hex("#C4B5FD")))
						})
					})
				}
			})
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}
