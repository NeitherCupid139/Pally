package main

// [INPUT]: 示例内容对照旧 kit-grid-card、gallery/a2ui-studio 三例与 CreateAssistant/Login/Invite/PlanStamp 及 kit-subscription-hub 的 ConnectApps 示例
// [INPUT]: A2UI 三例为按旧 payload 数据直渲的等效界面（非通用协议引擎），动作回显口径与旧 A2UIDemoShell 一致
// [OUTPUT]: 提供网格规范与引导账号分区示例（GridCard/A2UIWeather/A2UIBooking/A2UIV08/CreateAssistant/Login/ConnectApps/PlanStamp/Invite）
// [POS]: 画廊卡片分区的活示例
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"fmt"
	"math"
	"time"

	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// --- GridCard ---

func demoGridCard() {
	cols := ui.NewSignal(8)
	rows := ui.NewSignal(4)
	spanRow := func(label string, sig *ui.Signal[int]) {
		ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
			ui.Text(label).Style(s.FontSize(13), s.TextColor(kit.Muted), s.Width(48))
			for _, v := range []int{4, 6, 8} {
				val := v
				kit.StyledButtonDyn(func() string { return fmt.Sprint(val) }, kit.BtnOpts{Variant: 4, Size: "sm", Fg: func() s.Color {
					if sig.Get() == val {
						return kit.Accent()
					}
					return kit.Muted()
				}}, func() { sig.Set(val) })
			}
		})
	}
	demoCol(func() {
		kit.DemoBlock("网格卡（75pt 格）", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				spanRow("横格", cols)
				spanRow("纵格", rows)
				ui.Box().Style(s.Radius(24), s.Background(kit.Surface), s.Shadow(kit.ShadowSurface)).Children(func() {
					// 格线画布（宽高随格数信号，cell=75）。
					gridCanvas(cols, rows)
				})
				ui.Text(func() string {
					return fmt.Sprintf("%d×%d 格 = %d×%d，只画格线量尺寸与对齐", cols.Get(), rows.Get(), cols.Get()*75, rows.Get()*75)
				}).Style(s.FontSize(12), s.TextColor(kit.Muted))
			})
		})
	})
}

func gridCanvas(cols, rows *ui.Signal[int]) {
	el := ui.Box()
	el.Style(s.Width(func() float32 { return float32(cols.Get() * 75) }), s.Height(func() float32 { return float32(rows.Get() * 75) }))
	el.Draw(func(p *ui.Painter, r ui.Rect) {
		c, rw := cols.Peek(), rows.Peek()
		line := kit.SeparatorC()
		w, h := float32(c*75), float32(rw*75)
		for i := 1; i < c; i++ {
			x := float32(i * 75)
			p.Line(x, 0, x, h, 1, line)
		}
		for j := 1; j < rw; j++ {
			y := float32(j * 75)
			p.Line(0, y, w, y, 1, line)
		}
	})
	ui.Effect(func() {
		cols.Get()
		rows.Get()
		el.Repaint()
	})
}

// --- A2UI 三例 ---

func a2uiEchoPanel(action *ui.Signal[string]) {
	ui.Show(func() bool { return action.Get() != "" }, func() {
		ui.Column().Style(s.Gap(4), s.Radius(14), s.Background(kit.HoverTint), s.BorderWidth(1), s.BorderColor(kit.SurfaceSeparator), s.Padding(12), s.Width(560)).Children(func() {
			ui.Text("已派发 A2UI userAction：").Style(s.FontSize(12), s.FontWeight(s.Semibold), s.TextColor(kit.Muted))
			ui.Text(func() string { return action.Get() }).Style(s.FontSize(12), s.TextColor(kit.Foreground))
		})
	}, func() {})
}

func demoA2UIWeather() {
	action := ui.NewSignal("")
	days := []struct{ Day, Cond, Range string }{
		{"今天", "晴", "12° / 20°"}, {"明天", "多云", "11° / 18°"}, {"周一", "小雨", "10° / 15°"}, {"周二", "晴", "9° / 17°"},
	}
	demoCol(func() {
		ui.Column().Style(s.Gap(12), s.Width(440), s.Align(s.Start)).Children(func() {
			kit.Card("elevated", 440, func() {
				ui.Column().Style(s.Gap(8), s.Width(s.Fill)).Children(func() {
					ui.Row().Style(s.Align(s.Center), s.Justify(s.SpaceBetween), s.Width(s.Fill)).Children(func() {
						ui.Column().Style(s.Gap(2)).Children(func() {
							ui.Text("大阪").Style(s.FontSize(20), s.FontWeight(s.Semibold), s.TextColor(kit.Foreground))
							ui.Text("晴间多云 · 体感舒适").Style(s.FontSize(12), s.TextColor(kit.Muted))
						})
						kit.IconDyn("map-pin", 20, kit.Muted, 1.75)
					})
					ui.Text("19°C · 湿度 46% · 风速 11 km/h").Style(s.FontSize(28), s.FontWeight(s.Semibold), s.TextColor(kit.Foreground))
					ui.Box().Style(s.Width(s.Fill), s.Height(1), s.Background(kit.SeparatorC))
					ui.Text("未来 4 日预报（动态 List 模板渲染）").Style(s.FontSize(12), s.TextColor(kit.Muted))
					for _, d := range days {
						ui.Row().Style(s.Align(s.Center), s.Justify(s.SpaceBetween), s.Width(s.Fill)).Children(func() {
							ui.Text(d.Day).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
							ui.Text(d.Cond).Style(s.FontSize(12), s.TextColor(kit.Muted))
							ui.Text(d.Range).Style(s.FontSize(14), s.TextColor(kit.Foreground))
						})
					}
				})
			})
			ui.Text("v0.9 JSONL：createSurface → updateComponents → updateDataModel；路径绑定 /city、/temp 与 formatString 模板。").Style(s.FontSize(12), s.TextColor(kit.Muted))
			a2uiEchoPanel(action)
		})
	})
}

func demoA2UIBooking() {
	action := ui.NewSignal("")
	tab := ui.NewSignal(0)
	name := ui.NewSignal("Alex")
	seat := ui.NewSignal("14C")
	baggage := ui.NewSignal(20.0)
	date := ui.NewSignal(time.Date(2026, 12, 1, 0, 0, 0, 0, time.Local))
	notify := ui.NewSignal(true)
	demoCol(func() {
		ui.Column().Style(s.Gap(12), s.Width(520), s.Align(s.Start)).Children(func() {
			kit.Card("elevated", 520, func() {
				ui.Column().Style(s.Gap(10), s.Width(s.Fill)).Children(func() {
					ui.Text("航班改签确认（A2UI v1.0 双向绑定）").Style(s.FontSize(16), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
					ui.Text("NH 960 · KIX → PVG · 表单实时写入 DataModel 并校验 @checks").Style(s.FontSize(12), s.TextColor(kit.Muted))
					kit.Tabs([]string{"座位与餐食", "通知与时间"}, tab, kit.TabsOpts{})
					ui.Show(func() bool { return tab.Get() == 0 }, func() {
						ui.Column().Style(s.Gap(10), s.Width(s.Fill)).Children(func() {
							kit.FieldLabel("乘机人姓名", true, func() bool { return name.Get() == "" }, false)
							kit.Input(name, kit.InputOpts{Placeholder: "请输入姓名", Invalid: false})
							ui.Show(func() bool { return name.Get() == "" }, func() {
								kit.FieldErrorText("请填写乘机人姓名")
							}, func() {})
							ui.Text("靠过道座位").Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
							ui.Row().Style(s.Gap(8), s.Wrap(true)).Children(func() {
								for _, o := range []struct{ Label, Value string }{
									{"14C 主舱过道", "14C"}, {"9F 紧急出口", "9F"}, {"21D 后排过道", "21D"},
								} {
									opt := o
									kit.StyledButtonDyn(func() string { return opt.Label }, kit.BtnOpts{Variant: 4, Size: "sm", Fg: func() s.Color {
										if seat.Get() == opt.Value {
											return kit.Accent()
										}
										return kit.Foreground()
									}}, func() { seat.Set(opt.Value) })
								}
							})
							kit.Slider(baggage, kit.SliderOpts{Min: 10, Max: 40, Width: 420, Label: "托运行李额度 (kg)", Format: func(v float64) string { return fmt.Sprintf("%.0f kg", v) }})
						})
					}, func() {})
					ui.Show(func() bool { return tab.Get() == 1 }, func() {
						ui.Column().Style(s.Gap(10), s.Width(s.Fill)).Children(func() {
							kit.FieldLabel("改签出发日期", false, nil, false)
							kit.DateField(date)
							kit.Checkbox(notify, "同步发送登机口变更提醒", kit.CheckOpts{})
						})
					}, func() {})
					ui.Box().Style(s.Width(s.Fill), s.Height(1), s.Background(kit.SeparatorC))
					ui.Row().Style(s.Align(s.Center), s.Justify(s.SpaceBetween), s.Width(s.Fill)).Children(func() {
						ui.Text(func() string {
							return fmt.Sprintf("座位 %s · 行李 %.0fkg", seat.Get(), baggage.Get())
						}).Style(s.FontSize(12), s.TextColor(kit.Muted))
						kit.StyledButton("确认改签", kit.BtnOpts{}, func() {
							notifyTxt := "false"
							if notify.Peek() {
								notifyTxt = "true"
							}
							action.Set(fmt.Sprintf("confirm_rebooking { passenger: %q, seat: %q, baggageKg: %.0f, date: %q, notify: %s }",
								name.Peek(), seat.Peek(), baggage.Peek(), date.Peek().Format("2006-01-02"), notifyTxt))
						})
					})
				})
			})
			a2uiEchoPanel(action)
		})
	})
}

func demoA2UIV08() {
	action := ui.NewSignal("")
	demoCol(func() {
		ui.Column().Style(s.Gap(12), s.Width(440), s.Align(s.Start)).Children(func() {
			kit.Card("elevated", 440, func() {
				ui.Column().Style(s.Gap(8), s.Width(s.Fill)).Children(func() {
					ui.Text("A2UI v0.8 兼容模式").Style(s.FontSize(16), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
					ui.Text("渲染器自动兼容 v0.8 的 surfaceUpdate / dataModelUpdate / beginRendering 消息格式。").Style(s.FontSize(14), s.LineHeight(20.0/14), s.TextColor(kit.Muted))
					kit.StyledButton("触发 v0.8 Action", kit.BtnOpts{}, func() {
						action.Set("ack_v08 { version: \"0.8\" }")
					})
				})
			})
			ui.Text("遗留消息：surfaceUpdate / dataModelUpdate / beginRendering（本卡由旧格式数据直渲）。").Style(s.FontSize(12), s.TextColor(kit.Muted))
			a2uiEchoPanel(action)
		})
	})
}

// --- CreateAssistantCard ---

func demoCreateAssistant() {
	size := ui.NewSignal("small")
	epoch := ui.NewSignal(0)
	tints := []string{"#FFE4EC", "#E4F0FF", "#FFF3D6", "#E6F7EE", "#F3E8FF", "#FFEAD9"}
	bubbleAt := func(i int) func() {
		return func() {
			bg := tints[(i+epoch.Peek())%len(tints)]
			ui.Box().Style(s.Width(56), s.Height(56), s.Radius(28), s.Background(s.Hex(bg)), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
				kit.SoftIcon("assistant", 40)
			})
		}
	}
	render := func(w, h float32, medium bool) {
		widgetFrame("#FFFFFF", w, h, func() {
			ui.Column().Style(s.Gap(10), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Box().Style(s.Width(s.Fill), s.Grow(1), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
					ui.Column().Style(s.Gap(14), s.Align(s.Center)).Children(func() {
						rows := 3
						colsPer := 4
						if medium {
							colsPer = 6
						}
						for r := 0; r < rows; r++ {
							ui.Row().Style(s.Gap(14), s.Align(s.Center)).Children(func() {
								for c := 0; c < colsPer; c++ {
									i := r*colsPer + c
									bubbleAt(i)()
								}
							})
						}
					})
				})
				ui.Text("创建你的专属助理").Style(s.FontSize(18), s.FontWeight(s.Semibold), s.TextColor(kit.Foreground))
				if medium {
					ui.Text("自由挑选形象、设定职责与常用应用，马上开始为你处理日程、邮件与各种待办。").Style(s.FontSize(13), s.LineHeight(19.0/13), s.TextColor(kit.Muted))
				} else {
					ui.Text("挑个形象、定好职责与常用应用，马上开始帮你打理日常琐事。").Style(s.FontSize(13), s.LineHeight(19.0/13), s.TextColor(kit.Muted))
				}
				kit.StyledButton("创建助理", kit.BtnOpts{Size: map[bool]string{true: "md", false: "sm"}[medium]}, func() {
					epoch.Set(epoch.Peek() + 1)
				})
				ui.Text("点创建助理摇一摇气泡群（演示波浪）。").Style(s.FontSize(11), s.TextColor(kit.Muted))
			})
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}

// --- LoginCard ---

func demoLoginCard() {
	active := ui.NewSignal("")
	ctx := ui.Current()
	providers := []struct {
		ID, Label, Active string
		Dark              bool
	}{
		{"github", "使用 GitHub 登录", "GitHub · 已登录", true},
		{"google", "使用 Google 登录", "Google · 已登录", false},
		{"microsoft", "使用 Microsoft 登录", "Microsoft · 已登录", false},
	}
	marquee := []string{"mail", "calendar", "code", "bell", "sparkle", "document", "cloud", "search", "shield", "music"}
	demoCol(func() {
		ui.Box().Style(s.Width(380), s.Radius(32), s.Background(kit.Surface), s.Shadow(kit.ShadowOverlay), s.Padding(28)).Children(func() {
			ui.Column().Style(s.Gap(16), s.Align(s.Center), s.Width(s.Fill)).Children(func() {
				ui.Box().Style(s.Width(64), s.Height(64)).Children(func() { kit.SoftIcon("assistant", 64) })
				ui.Text("Pally").Style(s.FontSize(26), s.FontWeight(s.Bold), s.TextColor(kit.Foreground))
				ui.Text("你的本机助理，登录后继续。").Style(s.FontSize(13), s.TextColor(kit.Muted))
				// 跑马灯图标带（静态双行，边缘由底色块渐隐近似）。
				ui.Column().Style(s.Gap(6), s.Width(s.Fill)).Children(func() {
					ui.Row().Style(s.Gap(14), s.Justify(s.Center), s.Width(s.Fill)).Children(func() {
						for _, n := range marquee[:5] {
							kit.SoftIcon(n, 34)
						}
					})
					ui.Row().Style(s.Gap(14), s.Justify(s.Center), s.Width(s.Fill)).Children(func() {
						for _, n := range marquee[5:] {
							kit.SoftIcon(n, 34)
						}
					})
				})
				ui.Show(func() bool { return active.Get() == "" }, func() {
					ui.Column().Style(s.Gap(10), s.Width(s.Fill)).Children(func() {
						for _, pr := range providers {
							pv := pr
							bg := kit.Surface
							fg := kit.Foreground
							if pv.Dark {
								bg = kit.Foreground
								fg = kit.Surface
							}
							ui.Button("").Label(pv.Label).Style(
								s.Width(s.Fill), s.Height(44), s.Radius(999), s.BorderWidth(1), s.BorderColor(kit.BorderC),
								s.Background(bg), s.Align(s.Center), s.Justify(s.Center),
							).OnClick(func() { active.Set(pv.ID) }).Children(func() {
								ui.Text(pv.Label).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(fg))
							})
						}
					})
				}, func() {})
				ui.Show(func() bool { return active.Get() != "" }, func() {
					ui.Column().Style(s.Gap(12), s.Align(s.Center), s.Width(s.Fill)).Children(func() {
						kit.IconDyn("circle-check", 34, kit.SuccessSoftFg, 1.75)
						ui.Text(func() string {
							for _, pv := range providers {
								if pv.ID == active.Get() {
									return pv.Active + " · " + pv.ID + "@pally.local"
								}
							}
							return ""
						}).Style(s.FontSize(13), s.TextColor(kit.Foreground))
						kit.StyledButton("继续", kit.BtnOpts{}, func() { ctx.Toast("欢迎回来") })
						kit.StyledButton("退出登录", kit.BtnOpts{Variant: 4, Size: "sm"}, func() { active.Set("") })
					})
				}, func() {})
			})
		})
	})
}

// --- ConnectAppsCard ---

func demoConnectApps() {
	size := ui.NewSignal("small")
	step := ui.NewSignal(0)
	apps := []struct{ Name, Icon string }{
		{"邮件", "mail"}, {"日历", "calendar"}, {"GitHub", "code"}, {"提醒事项", "bell"}, {"Slack", "comms"}, {"Notion", "document"},
	}
	render := func(w, h float32, medium bool) {
		widgetFrame("#FFFFFF", w, h, func() {
			ui.Column().Style(s.Gap(8), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Box().Style(s.Width(s.Fill), s.Grow(1), s.Position(s.Relative), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
					cx := (w - 36) / 2
					cy := (h - 160) / 2
					if cy < 70 {
						cy = 70
					}
					ringR := float32(74)
					if medium {
						ringR = 86
						cx = (w - 36) / 2
					}
					ui.Box().Style(s.Position(s.Absolute), s.Left(cx-30), s.Top(cy-30)).Children(func() {
						kit.SoftIcon("assistant", 60)
					})
					for i, app := range apps {
						a := app
						idxOf := i
						ui.Box().Style(
							s.Position(s.Absolute),
							s.Left(func() float32 {
								ang := float64(idxOf)*60 + float64(step.Get())*30
								return cx + ringR*float32(cosDeg(ang)) - 22
							}),
							s.Top(func() float32 {
								ang := float64(idxOf)*60 + float64(step.Get())*30
								return cy + ringR*float32(sinDeg(ang)) - 22
							}),
						).OnClick(func() { step.Set(step.Peek() + 1) }).Children(func() {
							ui.Column().Style(s.Align(s.Center), s.Gap(2)).Children(func() {
								kit.SoftIcon(a.Icon, 44)
								ui.Text(a.Name).Style(s.FontSize(10), s.TextColor(kit.Muted))
							})
						})
					}
				})
				ui.Text("连接你的常用应用").Style(s.FontSize(17), s.FontWeight(s.Semibold), s.TextColor(kit.Foreground))
				ui.Text("一键连上常用应用，助理才能在恰当时机递上你要的一切。").Style(s.FontSize(12), s.LineHeight(17.0/12), s.TextColor(kit.Muted))
				kit.StyledButton("连接应用", kit.BtnOpts{}, func() { step.Set(step.Peek() + 1) })
				ui.Text("点任意图标或按钮，圆环旋转一档（演示波浪）。").Style(s.FontSize(11), s.TextColor(kit.Muted))
			})
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}

func cosDeg(d float64) float64 { return math.Cos(d * math.Pi / 180) }
func sinDeg(d float64) float64 { return math.Sin(d * math.Pi / 180) }

// --- PlanStampCard ---

func demoPlanStamp() {
	billing := ui.NewSignal(0) // 0 月付 / 1 年付
	selected := ui.NewSignal("plus")
	tiers := []struct {
		ID, Title, Subtitle, HeaderBg, Sub string
		Monthly, Yearly, Equiv             int
		Features                           []string
	}{
		{"free", "Free", "上手即用的免费助理：提醒、便签与日常问答", "#FFF7E8", "像素矩阵", 0, 0, 0, []string{"每日有限次数的智能问答", "基础提醒与便签整理", "本地优先，数据默认不出本机", "单设备使用，无需信用卡"}},
		{"plus", "Plus", "轻量日常：语音速记、日程规划与待办自动跟进", "#FFEFE3", "暖白霞光", 5, 50, 4, []string{"5x 智能体使用量", "语音速记与流畅对话", "基础日历行程与待办自动规划", "跨设备同步与离线模式"}},
		{"pro", "Pro", "重度协作：全量能力、优先支持与审计日志", "#171717", "星芒点阵", 15, 150, 12, []string{"无限智能问答与工具调用", "高级语音与多模态理解", "优先支持与专属客户成功", "团队空间与审计日志"}},
	}
	priceText := func(t struct {
		ID, Title, Subtitle, HeaderBg, Sub string
		Monthly, Yearly, Equiv             int
		Features                           []string
	}) (string, string) {
		if billing.Peek() == 1 {
			if t.Yearly == 0 {
				return "$0", "永久免费"
			}
			return fmt.Sprintf("$%d", t.Equiv), fmt.Sprintf("/月 · 年付 $%d", t.Yearly)
		}
		if t.Monthly == 0 {
			return "$0", "永久免费"
		}
		return fmt.Sprintf("$%d", t.Monthly), "/月 · 随时取消"
	}
	_ = priceText
	demoCol(func() {
		ui.Column().Style(s.Gap(16), s.Align(s.Start)).Children(func() {
			kit.Tabs([]string{"月付", "年付"}, billing, kit.TabsOpts{})
			ui.Row().Style(s.Gap(14), s.Wrap(true), s.Align(s.Start)).Children(func() {
				for _, t := range tiers {
					tier := t
					ui.Box().Style(
						s.Width(252), s.Radius(20), s.Overflow(s.Clip),
						s.Background(kit.Surface), s.Shadow(kit.ShadowSurface),
						s.BorderWidth(2), s.BorderColor(func() s.Color {
							if selected.Get() == tier.ID {
								return kit.Accent()
							}
							return kit.TransparentColor()
						}),
					).OnClick(func() { selected.Set(tier.ID) }).Children(func() {
						ui.Column().Style(s.Width(s.Fill)).Children(func() {
							// 头图区：三档各自材质近似（像素矩阵 / 暖霞光 / 星芒点阵）。
							ui.Box().Style(s.Width(s.Fill), s.Height(86), s.Background(s.Hex(tier.HeaderBg)), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
								if tier.ID == "free" {
									ui.Row().Style(s.Gap(3)).Children(func() {
										for i := 0; i < 12; i++ {
											cols := []string{"#F59E0B", "#38BDF8", "#F472B6", "#34D399"}
											ui.Box().Style(s.Width(9), s.Height(9), s.Radius(2), s.Background(s.Hex(cols[i%4])))
										}
									})
								} else if tier.ID == "plus" {
									ui.Box().Style(s.Width(120), s.Height(120), s.Radius(60), s.Background(s.Hex("#FFC9A3"))).Children(func() {
										ui.Box().Style(s.Width(120), s.Height(120), s.Radius(60), s.Background(s.Hex("#FFE3CF")))
									})
								} else {
									ui.Row().Style(s.Gap(6)).Children(func() {
										for i := 0; i < 9; i++ {
											ui.Box().Style(s.Width(5), s.Height(5), s.Radius(2.5), s.Background(s.Hex("#FFFFFF")))
										}
									})
								}
							})
							ui.Column().Style(s.Gap(8), s.Padding(16), s.Align(s.Start)).Children(func() {
								ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
									ui.Text(tier.Title).Style(s.FontSize(18), s.FontWeight(s.Bold), s.TextColor(kit.Foreground))
									if tier.ID == "pro" {
										ui.Box().Style(s.Radius(999), s.Background(kit.AccentSoft), s.PaddingLeft(8), s.PaddingRight(8), s.PaddingTop(2), s.PaddingBottom(2)).Children(func() {
											ui.Text("为你推荐").Style(s.FontSize(10), s.FontWeight(s.Semibold), s.TextColor(kit.AccentSoftFg))
										})
									}
								})
								ui.Text(tier.Subtitle).Style(s.FontSize(12), s.LineHeight(17.0/12), s.TextColor(kit.Muted))
								ui.Row().Style(s.Align(s.End), s.Gap(4)).Children(func() {
									ui.Text(func() string {
										p, _ := priceText(tier)
										return p
									}).Style(s.FontSize(26), s.FontWeight(s.Bold), s.TextColor(kit.Foreground))
									ui.Text(func() string {
										_, sub := priceText(tier)
										return sub
									}).Style(s.FontSize(11), s.TextColor(kit.Muted), s.PaddingBottom(4))
								})
								for _, f := range tier.Features {
									ui.Row().Style(s.Align(s.Center), s.Gap(7)).Children(func() {
										kit.IconDyn("check", 14, kit.SuccessSoftFg, 2)
										ui.Text(f).Style(s.FontSize(12), s.TextColor(kit.Foreground))
									})
								}
								ui.Text(func() string {
									if selected.Get() == tier.ID {
										return "已选中 " + tier.Title
									}
									return "点击选中 " + tier.Title
								}).Style(s.FontSize(11), s.FontWeight(s.Medium), s.TextColor(kit.AccentSoftFg))
							})
						})
					})
				}
			})
		})
	})
}

// --- InviteCard ---

func demoInviteCard() {
	ctx := ui.Current()
	open := ui.NewSignal(true)
	status := ui.NewSignal("")
	link := "https://pally.app/invite/k7x2"
	channels := []struct{ ID, Label, Icon string }{
		{"email", "Email", "mail"}, {"imessage", "iMessage", "message-circle"}, {"linkedin", "LinkedIn", "briefcase"}, {"x", "X", "share"}, {"whatsapp", "WhatsApp", "phone"},
	}
	_ = channels
	avatars := []string{"王", "李", "张", "刘", "陈", "杨"}
	demoCol(func() {
		ui.Column().Style(s.Gap(14), s.Align(s.Start)).Children(func() {
			ui.Show(func() bool { return open.Get() }, func() {
				ui.Box().Style(s.Width(380), s.Radius(24), s.Background(kit.Surface), s.Shadow(kit.ShadowOverlay), s.Padding(20)).Children(func() {
					ui.Column().Style(s.Gap(14), s.Align(s.Center), s.Width(s.Fill)).Children(func() {
						ui.Box().Style(s.Width(s.Fill), s.Height(120), s.Position(s.Relative)).Children(func() {
							// 轨道头像环 + 链环徽标（中心）。
							for i, a := range avatars {
								ang := float64(i) * 60 * math.Pi / 180
								x := 190 - 22 + 74*math.Cos(ang)
								y := 60 - 22 + 44*math.Sin(ang)
								ui.Box().Style(s.Position(s.Absolute), s.Left(float32(x)), s.Top(float32(y))).Children(func() {
									kit.Avatar(a, kit.AvatarOpts{Size: "md"})
								})
							}
							ui.Box().Style(s.Position(s.Absolute), s.Left(190-26), s.Top(60-26), s.Width(52), s.Height(52), s.Radius(26), s.Background(kit.Accent), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
								kit.Icon("link", 22, kit.AccentFg(), 1.75)
							})
						})
						ui.Text("邀请好友加入 Pally").Style(s.FontSize(17), s.FontWeight(s.Semibold), s.TextColor(kit.Foreground))
						ui.Text("把链接发给朋友，他们开通后你和对方各得一个月好礼。").Style(s.FontSize(12), s.TextColor(kit.Muted))
						ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Radius(999), s.Background(kit.SurfaceSecondary), s.PaddingLeft(14), s.PaddingRight(6), s.PaddingTop(6), s.PaddingBottom(6), s.Width(s.Fill)).Children(func() {
							ui.Text(link).Style(s.FontSize(12), s.TextColor(kit.Foreground), s.Grow(1), s.MinWidth(0))
							kit.StyledButton("复制", kit.BtnOpts{Size: "sm"}, func() {
								ctx.Clipboard().SetText(link)
								status.Set("已复制邀请链接：" + link)
							})
						})
						ui.Row().Style(s.Gap(8), s.Wrap(true), s.Justify(s.Center)).Children(func() {
							for _, chName := range []string{"Email", "iMessage", "LinkedIn", "X", "WhatsApp"} {
								nm := chName
								kit.StyledButton(nm, kit.BtnOpts{Variant: 4, Size: "sm"}, func() {
									status.Set("已触发 " + nm + " 分享")
								})
							}
						})
						kit.StyledButton("关闭", kit.BtnOpts{Variant: 4, Size: "sm"}, func() {
							open.Set(false)
							status.Set("")
						})
					})
				})
			}, func() {
				kit.StyledButton("重新打开邀请卡", kit.BtnOpts{Icon: "link"}, func() {
					open.Set(true)
					status.Set("")
				})
			})
			ui.Show(func() bool { return status.Get() != "" }, func() {
				ui.Text(func() string { return status.Get() }).Style(s.FontSize(12), s.TextColor(kit.Muted))
			}, func() {})
		})
	})
}
