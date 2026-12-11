package main

// [INPUT]: 示例内容对照旧 kit-widget-life（Delivery/Ticket/Repair/Flight）、kit-widget-extra-a（Sleep/ScreenTime/Activity/Book/Stocks）、kit-widget-extra-b（Habit/Home/Mindfulness）、kit-widget-tactile（Noise/Decision）
// [OUTPUT]: 提供小组件示例下半批（14 枚，4×4/8×4 双尺寸）
// [POS]: 画廊 Agent 卡片分区的活示例；卡面材质色为固定色，读数随点击变化
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"fmt"
	"math"
	"time"

	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// --- DeliveryCard ---

var deliveryStages = []struct {
	Label, Next, Date, Day string
	Step                   int
}{
	{"Ordered", "Shipped", "Dec 22", "WED", 1},
	{"Shipped", "Delivered", "Dec 25", "SAT", 2},
	{"Out for Delivery", "Delivered", "Dec 25", "SAT", 3},
	{"Delivered", "Signed", "Dec 25", "SAT", 4},
}

var deliveryRoute = []struct{ Title, Loc string }{
	{"Order Confirmed", "Shenzhen Hub · Dec 22"},
	{"Air Cargo Transit", "Shanghai Pudong · Dec 24"},
	{"Out for Delivery", "Jing'an Station · Today"},
	{"Delivered", "Front Desk Signed"},
}

func demoWidgetDelivery() {
	size := ui.NewSignal("small")
	stage := ui.NewSignal(0)
	render := func(w, h float32, medium bool) {
		widgetFrame("#DEC298", w, h, func() {
			ui.Column().Style(s.Gap(12), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Box().Style(s.Width(s.Fill), s.Radius(8), s.Background(s.Hex("#1A1510")), s.PaddingTop(6), s.PaddingBottom(6), s.Align(s.Center)).Children(func() {
					ui.Text("顺丰 · SF·142980312").Style(s.FontSize(11), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#F5E8D3")))
				})
				ui.Column().Style(s.Gap(2)).Children(func() {
					ui.Text(func() string { return deliveryStages[stage.Get()].Label }).Style(s.FontSize(26), s.FontWeight(s.Bold), s.TextColor(s.Hex("#1A1510")))
					ui.Text(func() string {
						st := deliveryStages[stage.Get()]
						return st.Date + " · " + st.Day + " — next stop: " + st.Next
					}).Style(s.FontSize(12), s.TextColor(s.Hex("#6B5433")))
				})
				ui.Row().Style(s.Gap(6), s.Width(s.Fill)).Children(func() {
					for i := 0; i < 4; i++ {
						idx := i
						ui.Box().Style(s.Grow(1), s.Height(16), s.Radius(4), s.Background(func() s.Color {
							if deliveryStages[stage.Get()].Step > idx {
								return s.Hex("#1A1510")
							}
							return s.Hex("#C6A270")
						}))
					}
				})
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween)).Children(func() {
					for _, st := range deliveryStages {
						ui.Text(st.Label).Style(s.FontSize(9), s.TextColor(s.Hex("#6B5433")))
					}
				})
				kit.StyledButton("推进一步", kit.BtnOpts{Variant: 5, Size: "sm"}, func() {
					stage.Set((stage.Peek() + 1) % len(deliveryStages))
				})
				if medium {
					ui.Text("ROUTE MANIFEST").Style(s.FontSize(10), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#6B5433")), s.PaddingTop(4))
					ui.Column().Style(s.Gap(4), s.Width(s.Fill)).Children(func() {
						for _, r := range deliveryRoute {
							ui.Row().Style(s.Align(s.Center), s.Gap(10)).Children(func() {
								ui.Text(r.Title).Style(s.FontSize(12), s.FontWeight(s.Medium), s.TextColor(s.Hex("#1A1510")), s.Grow(1))
								ui.Text(r.Loc).Style(s.FontSize(11), s.TextColor(s.Hex("#6B5433")))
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

// --- TicketCard ---

var ticketSessions = []struct{ Movie, Time, Hall, Seat string }{
	{"里斯本夜航", "19:30", "3 号厅", "G 排 12 座"},
	{"蓝调时刻", "21:45", "IMAX", "C 排 08 座"},
	{"午夜图书馆", "16:20", "2 号厅", "B 排 15 座"},
}

func demoWidgetTicket() {
	size := ui.NewSignal("small")
	idx := ui.NewSignal(0)
	barcode := func() {
		ui.Row().Style(s.Gap(2), s.Align(s.End)).Children(func() {
			pat := []float32{3, 1, 2, 4, 1, 1, 3, 2, 1, 4, 2, 1, 3, 1}
			for _, bw := range pat {
				ui.Box().Style(s.Width(bw), s.Height(30), s.Background(s.Hex("#0D0B0E")))
			}
		})
	}
	render := func(w, h float32, medium bool) {
		widgetFrame("#8B1E2B", w, h, func() {
			ui.Column().Style(s.Gap(10), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					widgetLabel("CINEMA · ADMIT ONE", s.Hex("#E8C688"))
					ui.Text("绯红票根").Style(s.FontSize(11), s.TextColor(s.Hex("#E8C688")))
				})
				ui.Text(func() string { return ticketSessions[idx.Get()].Movie }).Style(s.FontSize(30), s.FontWeight(s.Bold), s.TextColor(s.Hex("#FFFDF9")))
				ui.Row().Style(s.Gap(16)).Children(func() {
					ui.Column().Style(s.Gap(1)).Children(func() {
						ui.Text("SHOWTIME").Style(s.FontSize(9), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#E8C688")))
						ui.Text(func() string { return ticketSessions[idx.Get()].Time }).Style(s.FontSize(20), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#FFFDF9")))
					})
					ui.Column().Style(s.Gap(1)).Children(func() {
						ui.Text("HALL").Style(s.FontSize(9), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#E8C688")))
						ui.Text(func() string { return ticketSessions[idx.Get()].Hall }).Style(s.FontSize(20), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#FFFDF9")))
					})
				})
				// 齿孔撕线 + 半圆撕口（画布圆点列）。
				dynCanvas(w-36, 10, func() { idx.Get() }, func(p *ui.Painter) {
					for x := float32(4); x < w-40; x += 12 {
						p.FillRadii(ui.Rect{X: x, Y: 4, W: 6, H: 2}, [4]float32{1, 1, 1, 1}, s.Hex("#E8C688"))
					}
				})
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.End)).Children(func() {
					ui.Text(func() string { return ticketSessions[idx.Get()].Seat }).Style(s.FontSize(13), s.TextColor(s.Hex("#FFFDF9")))
					barcode()
				})
				kit.StyledButton("切换场次", kit.BtnOpts{Variant: 1, Size: "sm"}, func() {
					idx.Set((idx.Peek() + 1) % len(ticketSessions))
				})
				if medium {
					ui.Text("8×4：双联票根保留存根与条码（上方撕线即双联分界）。").Style(s.FontSize(11), s.TextColor(s.Hex("#E8C688")))
				}
			})
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}

// --- RepairCard ---

func demoWidgetRepair() {
	size := ui.NewSignal("small")
	stage := ui.NewSignal(0)
	stages := []struct{ Name, Note string }{
		{"Received", "设备已签收，等待检测"},
		{"Inspecting", "全面检测中 · WORKBENCH LOG"},
		{"Repairing", "主板维修进行中，LED 常亮"},
		{"Power On", "点亮自检通过，待取件"},
	}
	log := []string{"外观巡检 · 无划痕", "电池健康 91%", "主板针脚无氧化", "屏幕总成已更换"}
	render := func(w, h float32, medium bool) {
		widgetFrame("#1D2B3A", w, h, func() {
			ui.Column().Style(s.Gap(12), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					widgetLabel("WORKBENCH · #R5402918", s.Hex("#7FA3C7"))
					ui.Box().Style(s.Width(10), s.Height(10), s.Radius(5), s.Background(s.Hex("#24F05E")))
				})
				ui.Text("Apple Watch").Style(s.FontSize(26), s.FontWeight(s.Bold), s.TextColor(s.Hex("#FFFFFF")))
				ui.Text(func() string { return stages[stage.Get()].Name + " — " + stages[stage.Get()].Note }).Style(s.FontSize(13), s.TextColor(s.Hex("#A9C4DE")))
				// 三段进度轨。
				ui.Row().Style(s.Gap(6), s.Width(s.Fill)).Children(func() {
					for i := 0; i < 3; i++ {
						idx := i
						ui.Box().Style(s.Grow(1), s.Height(8), s.Radius(4), s.Background(func() s.Color {
							if stage.Get() > idx {
								return s.Hex("#38BDF8")
							}
							return s.Hex("#33506E")
						}))
					}
				})
				kit.StyledButton("TAP TO ADVANCE STAGE", kit.BtnOpts{Variant: 1, Size: "sm"}, func() {
					stage.Set((stage.Peek() + 1) % len(stages))
				})
				if medium {
					ui.Column().Style(s.Gap(5), s.Width(s.Fill)).Children(func() {
						for _, l := range log {
							ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
								kit.Icon("check", 13, s.Hex("#24F05E"), 2)
								ui.Text(l).Style(s.FontSize(12), s.TextColor(s.Hex("#DCE9F7")))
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

// --- FlightCard ---

var flightData = []struct {
	Code, Dep, DepCity, Arr, ArrCity, DepTime, ArrTime, Gate, Terminal, Status string
	Pct                                                                        float64
}{
	{"JL 006", "NRT", "Tokyo Narita", "JFK", "New York", "16:40", "15:25", "G62", "T2", "ON TIME · 2H 15M", 0.38},
	{"NH 920", "PVG", "Shanghai", "HND", "Tokyo Haneda", "14:25", "18:10", "D74", "T2", "BOARDING · NOW", 0.72},
}

func demoWidgetFlight() {
	size := ui.NewSignal("small")
	idx := ui.NewSignal(0)
	arc := func(w float32) {
		dynCanvas(w, 56, func() { idx.Get() }, func(p *ui.Painter) {
			f := flightData[idx.Peek()]
			x0, x1, yBase, peakY := float32(10), w-10, float32(46), float32(8)
			quad := func(t float64) (float32, float32) {
				x := (1-t)*(1-t)*float64(x0) + 2*(1-t)*t*float64(w/2) + t*t*float64(x1)
				y := (1-t)*(1-t)*float64(yBase) + 2*(1-t)*t*float64(peakY) + t*t*float64(yBase)
				return float32(x), float32(y)
			}
			dash := &ui.Path{}
			for i := 0; i <= 24; i++ {
				x, y := quad(float64(i) / 24)
				if i == 0 {
					dash.MoveTo(x, y)
				} else {
					dash.LineTo(x, y)
				}
			}
			p.StrokePath(dash.Dash(0, 4, 4), 2, s.RGBA(148, 197, 255, 0.35))
			flown := &ui.Path{}
			steps := int(24 * f.Pct)
			for i := 0; i <= steps; i++ {
				x, y := quad(float64(i) / 24)
				if i == 0 {
					flown.MoveTo(x, y)
				} else {
					flown.LineTo(x, y)
				}
			}
			p.StrokePath(flown.Cap(ui.RoundCap), 2.8, s.Hex("#38BDF8"))
			px, py := quad(f.Pct)
			p.FillPath((&ui.Path{}).Circle(px, py, 5), s.Hex("#24F05E"))
			p.FillPath((&ui.Path{}).Circle(x0, yBase, 4), s.Hex("#38BDF8"))
			p.FillPath((&ui.Path{}).Circle(x1, yBase, 4), s.Hex("#FFFFFF"))
		})
	}
	render := func(w, h float32, medium bool) {
		widgetFrame("#0B162B", w, h, func() {
			ui.Column().Style(s.Gap(10), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					widgetLabel("FLIGHT RADAR", s.Hex("#7FB3E0"))
					ui.Text(func() string { return flightData[idx.Get()].Code }).Style(s.FontSize(12), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#38BDF8")))
				})
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.End)).Children(func() {
					ui.Column().Style(s.Gap(1)).Children(func() {
						ui.Text(func() string { return flightData[idx.Get()].Dep }).Style(s.FontSize(30), s.FontWeight(s.Bold), s.TextColor(s.Hex("#FFFFFF")))
						ui.Text(func() string { return flightData[idx.Get()].DepTime }).Style(s.FontSize(13), s.TextColor(s.Hex("#7FB3E0")))
					})
					kit.Icon("plane", 20, s.Hex("#38BDF8"), 1.5)
					ui.Column().Style(s.Gap(1), s.Align(s.End)).Children(func() {
						ui.Text(func() string { return flightData[idx.Get()].Arr }).Style(s.FontSize(30), s.FontWeight(s.Bold), s.TextColor(s.Hex("#FFFFFF")))
						ui.Text(func() string { return flightData[idx.Get()].ArrTime }).Style(s.FontSize(13), s.TextColor(s.Hex("#7FB3E0")))
					})
				})
				arc(w - 36)
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					ui.Text(func() string { return flightData[idx.Get()].Status }).Style(s.FontSize(11), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#24F05E")))
					kit.StyledButton("切换航班", kit.BtnOpts{Variant: 1, Size: "sm"}, func() {
						idx.Set((idx.Peek() + 1) % len(flightData))
					})
				})
				if medium {
					ui.Row().Style(s.Gap(18)).Children(func() {
						for _, kv := range [][2]string{{"TERMINAL", "T2"}, {"GATE", "G62"}, {"SEAT", "24A"}, {"ARRIVAL LOCAL", "15:25"}} {
							ui.Column().Style(s.Gap(1)).Children(func() {
								ui.Text(kv[0]).Style(s.FontSize(9), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#7FB3E0")))
								v := kv[1]
								if kv[0] == "GATE" || kv[0] == "ARRIVAL LOCAL" {
									ui.Text(func() string {
										f := flightData[idx.Get()]
										if kv[0] == "GATE" {
											return f.Gate
										}
										return f.ArrTime
									}).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(s.Hex("#FFFFFF")))
								} else {
									ui.Text(v).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(s.Hex("#FFFFFF")))
								}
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

// --- SleepCard ---

var sleepDays = []struct {
	Day        string
	Start, End float64
	Hrs, Mins  int
}{
	{"F", 0.25, 0.68, 6, 12}, {"S", 0.30, 0.80, 7, 15}, {"S", 0.28, 0.72, 6, 25},
	{"M", 0.22, 0.65, 6, 18}, {"T", 0.20, 0.70, 6, 54}, {"W", 0.26, 0.64, 5, 48}, {"T", 0.24, 0.72, 6, 58},
}

func demoWidgetSleep() {
	size := ui.NewSignal("small")
	sel := ui.NewSignal(-1)
	render := func(w, h float32, medium bool) {
		widgetFrame("#101628", w, h, func() {
			ui.Column().Style(s.Gap(12), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					widgetLabel("SLEEP", s.Hex("#5EEAD4"))
					kit.Icon("moon", 16, s.Hex("#5EEAD4"), 1.75)
				})
				ui.Row().Style(s.Align(s.End), s.Gap(6)).Children(func() {
					ui.Text(func() string {
						if sel.Get() < 0 {
							return "6h 58m"
						}
						d := sleepDays[sel.Get()]
						return fmt.Sprintf("%dh %02dm", d.Hrs, d.Mins)
					}).Style(s.FontSize(40), s.FontWeight(s.Bold), s.TextColor(s.Hex("#FFFFFF")))
					ui.Text("last night").Style(s.FontSize(12), s.TextColor(s.Hex("#8FA3C8")), s.PaddingBottom(8))
				})
				ui.Column().Style(s.Gap(5), s.Width(s.Fill)).Children(func() {
					for i, d := range sleepDays {
						di := i
						day := d
						ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
							ui.Text(day.Day).Style(s.FontSize(10), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#8FA3C8")), s.Width(12))
							ui.Box().Style(s.Grow(1), s.Height(12), s.Radius(6), s.Background(s.Hex("#1B2748"))).OnClick(func() {
								if sel.Peek() == di {
									sel.Set(-1)
								} else {
									sel.Set(di)
								}
							}).Children(func() {
								ui.Box().Style(s.Width(s.Fill), s.Height(12), s.Radius(6)).Children(func() {
									ui.Row().Style(s.Width(s.Fill), s.Height(12)).Children(func() {
										ui.Box().Style(s.Width(float32(day.Start) * (w - 80)))
										ui.Box().Style(s.Width(float32(day.End-day.Start)*(w-80)), s.Height(12), s.Radius(6), s.Background(s.Hex("#2DD4BF")))
									})
								})
							})
						})
					}
				})
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween)).Children(func() {
					ui.Text("BED 23:45").Style(s.FontSize(12), s.TextColor(s.Hex("#8FA3C8")))
					ui.Text("WAKE 06:30").Style(s.FontSize(12), s.TextColor(s.Hex("#8FA3C8")))
				})
				if medium {
					ui.Text("8×4：七夜荧光胶囊全宽展开（点击任意行读该夜时长）。").Style(s.FontSize(11), s.TextColor(s.Hex("#8FA3C8")))
				}
			})
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}

// --- ScreenTimeCard ---

func demoWidgetScreenTime() {
	size := ui.NewSignal("small")
	avg := ui.NewSignal(false)
	arr := []float64{0.7, 0.45, 0.85, 0.62, 0.95, 0.55, 0.78}
	render := func(w, h float32, medium bool) {
		widgetFrame("#1D1E22", w, h, func() {
			ui.Column().Style(s.Gap(12), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					widgetLabel("SCREEN TIME", s.Hex("#8E9099"))
					kit.StyledButtonDyn(func() string {
						if avg.Get() {
							return "日均"
						}
						return "今日"
					}, kit.BtnOpts{Variant: 4, Size: "sm"}, func() { avg.Set(!avg.Peek()) })
				})
				ui.Text(func() string {
					if avg.Get() {
						return "4h 41m"
					}
					return "5h 23m"
				}).Style(s.FontSize(44), s.FontWeight(s.Bold), s.TextColor(s.Hex("#F5F5F7")))
				ui.Text(func() string {
					if avg.Get() {
						return "日均 · 过去 7 天"
					}
					return "今日 · 点击切换今日与日均"
				}).Style(s.FontSize(12), s.TextColor(s.Hex("#8E9099")))
				// 分段比例光条。
				ui.Row().Style(s.Gap(3), s.Width(s.Fill), s.Height(12)).Children(func() {
					segs := []struct {
						frac  float32
						color string
					}{{0.38, "#38BDF8"}, {0.26, "#A78BFA"}, {0.20, "#F59E0B"}, {0.16, "#34D399"}}
					for _, sg := range segs {
						ui.Box().Style(s.Width(sg.frac*(w-36)), s.Height(12), s.Radius(6), s.Background(s.Hex(sg.color)))
					}
				})
				ui.Row().Style(s.Gap(14)).Children(func() {
					for _, kv := range [][2]string{{"社交", "#38BDF8"}, {"视频", "#A78BFA"}, {"游戏", "#F59E0B"}, {"工具", "#34D399"}} {
						ui.Row().Style(s.Align(s.Center), s.Gap(5)).Children(func() {
							ui.Box().Style(s.Width(8), s.Height(8), s.Radius(4), s.Background(s.Hex(kv[1])))
							ui.Text(kv[0]).Style(s.FontSize(11), s.TextColor(s.Hex("#8E9099")))
						})
					}
				})
				if medium {
					ui.Text("7-DAY TELEMETRY").Style(s.FontSize(10), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#8E9099")))
					dynCanvas(w-36, 70, func() { avg.Get() }, func(p *ui.Painter) {
						cw := w - 36
						for i, v := range arr {
							bh := float32(v) * 56
							x := float32(i) * (cw / 7)
							col := s.Hex("#38BDF8")
							if i == 4 {
								col = s.Hex("#F59E0B")
							}
							p.FillRadii(ui.Rect{X: x + 4, Y: 64 - bh, W: cw/7 - 10, H: bh}, [4]float32{4, 4, 4, 4}, col)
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

// --- ActivityCard ---

func demoWidgetActivity() {
	size := ui.NewSignal("small")
	level := ui.NewSignal(0)
	stepsData := []struct {
		Steps string
		Km    string
		Fracs [3]float64
	}{
		{"8,420", "6.1 km", [3]float64{0.72, 0.55, 0.86}},
		{"10,240", "7.4 km", [3]float64{0.88, 0.71, 0.95}},
		{"12,860", "9.3 km", [3]float64{1.0, 0.84, 1.0}},
	}
	ringColors := []string{"#FA114F", "#92E82A", "#00D4FF"}
	render := func(w, h float32, medium bool) {
		widgetFrame("#0A0B0D", w, h, func() {
			ui.Column().Style(s.Gap(10), s.Width(s.Fill), s.Height(s.Fill), s.Align(s.Center)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					widgetLabel("ACTIVITY", s.Hex("#A1A1AA"))
					ui.Text("三环").Style(s.FontSize(11), s.TextColor(s.Hex("#A1A1AA")))
				})
				ui.Box().Style(s.Position(s.Relative)).OnClick(func() { level.Set((level.Peek() + 1) % 3) }).Children(func() {
					dynCanvas(168, 168, func() { level.Get() }, func(p *ui.Painter) {
						cx, cy := float32(84), float32(84)
						fracs := stepsData[level.Peek()].Fracs
						for i, colHex := range ringColors {
							r := 74 - float32(i)*17
							p.StrokePath(arcPath(cx, cy, r, 0, 2*float32(math.Pi)), 11, s.RGBA(255, 255, 255, 0.10))
							p.StrokePath(arcPath(cx, cy, r, -float32(math.Pi)/2, -float32(math.Pi)/2+float32(fracs[i])*2*float32(math.Pi)).Cap(ui.RoundCap), 11, s.Hex(colHex))
						}
					})
					ui.Column().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(168), s.Height(168), s.Align(s.Center), s.Justify(s.Center), s.Gap(1)).Children(func() {
						ui.Text(func() string { return stepsData[level.Get()].Steps }).Style(s.FontSize(24), s.FontWeight(s.Bold), s.TextColor(s.Hex("#FFFFFF")))
						ui.Text("Steps").Style(s.FontSize(11), s.TextColor(s.Hex("#A1A1AA")))
					})
				})
				ui.Text(func() string { return stepsData[level.Get()].Km + " · 点击增加运动量" }).Style(s.FontSize(12), s.TextColor(s.Hex("#A1A1AA")))
				if medium {
					ui.Row().Style(s.Gap(10), s.Width(s.Fill)).Children(func() {
						for _, kv := range [][2]string{{"能量", "420 kcal"}, {"步行分钟", "86 min"}, {"爬楼", "12 层"}} {
							ui.Column().Style(s.Gap(2), s.Align(s.Center), s.Grow(1)).Children(func() {
								ui.Text(kv[1]).Style(s.FontSize(15), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#FFFFFF")))
								ui.Text(kv[0]).Style(s.FontSize(10), s.TextColor(s.Hex("#A1A1AA")))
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

// --- BookCard ---

var widgetBooks = []struct {
	Top, Sub, Author, Chapter, Quote, Goal string
	Pct                                    float64
	CoverBg                                string
}{
	{"THINKING,", "FAST AND SLOW", "DANIEL KAHNEMAN", "Ch. 1 · Two Systems", "Nothing in life is as important as you think it is, while you are thinking about it.", "8 min to goal", 0.72, "#F7F6F2"},
	{"THE DESIGN OF", "EVERYDAY THINGS", "DON NORMAN", "Ch. 2 · Affordances", "Good design is actually a lot harder to notice than poor design.", "4 min to goal", 0.85, "#F4F1EA"},
}

func demoWidgetBook() {
	size := ui.NewSignal("small")
	idx := ui.NewSignal(0)
	render := func(w, h float32, medium bool) {
		widgetFrame("#757579", w, h, func() {
			ui.Row().Style(s.Gap(16), s.Width(s.Fill), s.Height(s.Fill), s.Align(s.Center)).Children(func() {
				// 立体平装书封。
				ui.Box().Style(s.Rotate(-4), s.Radius(4), s.Shadow(kit.ShadowOverlay)).OnClick(func() {
					idx.Set((idx.Peek() + 1) % len(widgetBooks))
				}).Children(func() {
					ui.Box().Style(s.Width(132), s.Height(190), s.Radius(4), s.Background(func() s.Color {
						return s.Hex(widgetBooks[idx.Get()].CoverBg)
					}), s.Padding(14)).Children(func() {
						ui.Column().Style(s.Gap(4), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
							ui.Text(func() string { return widgetBooks[idx.Get()].Top }).Style(s.FontSize(13), s.FontWeight(s.Bold), s.TextColor(s.Hex("#1E1E20")))
							ui.Text(func() string { return widgetBooks[idx.Get()].Sub }).Style(s.FontSize(13), s.FontWeight(s.Bold), s.TextColor(s.Hex("#1E1E20")))
							ui.Box().Style(s.Grow(1))
							ui.Text(func() string { return widgetBooks[idx.Get()].Author }).Style(s.FontSize(9), s.TextColor(s.Hex("#6E6E72")))
						})
					})
				})
				ui.Column().Style(s.Gap(8), s.Align(s.Start), s.Grow(1)).Children(func() {
					ui.Text(func() string { return widgetBooks[idx.Get()].Chapter }).Style(s.FontSize(10), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#D8D8DA")))
					ui.Text(func() string { return fmt.Sprintf("阅读进度 %.0f%%", widgetBooks[idx.Get()].Pct*100) }).Style(s.FontSize(16), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#FFFFFF")))
					ui.Box().Style(s.Width(s.Fill), s.Height(6), s.Radius(3), s.Background(s.Hex("#86868A"))).Children(func() {
						ui.Box().Style(s.Width(func() float32 { return float32(widgetBooks[idx.Get()].Pct) * 120 }), s.Height(6), s.Radius(3), s.Background(s.Hex("#FFFFFF")))
					})
					ui.Text(func() string { return widgetBooks[idx.Get()].Goal }).Style(s.FontSize(11), s.TextColor(s.Hex("#D8D8DA")))
					kit.StyledButton("切换书籍", kit.BtnOpts{Variant: 1, Size: "sm"}, func() {
						idx.Set((idx.Peek() + 1) % len(widgetBooks))
					})
					if medium {
						ui.Text(func() string { return "“" + widgetBooks[idx.Get()].Quote + "”" }).Style(s.FontSize(11), s.LineHeight(16.0/11), s.TextColor(s.Hex("#EDEDEF")))
					}
				})
			})
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}

// --- StocksCard ---

var widgetStocks = []struct {
	Symbol, Name, Whole, Frac, Delta string
	Up                               bool
	Pts                              []float64
}{
	{"AAPL", "Apple Inc.", "$228", ".45", "+2.41%", true, []float64{0.32, 0.40, 0.36, 0.50, 0.47, 0.62, 0.58, 0.72, 0.68, 0.84, 0.90}},
	{"NVDA", "NVIDIA Corp.", "$136", ".20", "+4.18%", true, []float64{0.20, 0.28, 0.26, 0.44, 0.52, 0.48, 0.68, 0.76, 0.73, 0.88, 0.95}},
	{"TSLA", "Tesla, Inc.", "$249", ".80", "-1.35%", false, []float64{0.80, 0.73, 0.76, 0.64, 0.60, 0.66, 0.50, 0.46, 0.48, 0.40, 0.34}},
}

func demoWidgetStocks() {
	size := ui.NewSignal("small")
	idx := ui.NewSignal(0)
	render := func(w, h float32, medium bool) {
		widgetFrame("#0D0E10", w, h, func() {
			ui.Column().Style(s.Gap(10), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					widgetLabel("MARKET SCOPE", s.Hex("#7A7A82"))
					ui.Row().Style(s.Gap(6)).Children(func() {
						for i, st := range widgetStocks {
							sym := st.Symbol
							pos := i
							ui.Box().Style(s.Radius(999), s.PaddingLeft(10), s.PaddingRight(10), s.PaddingTop(4), s.PaddingBottom(4), s.Background(func() s.Color {
								if idx.Get() == pos {
									return s.Hex("#191B1F")
								}
								return kit.TransparentColor()
							}), s.BorderWidth(1), s.BorderColor(func() s.Color {
								if idx.Get() == pos {
									return s.Hex("#24F05E")
								}
								return kit.TransparentColor()
							})).OnClick(func() { idx.Set(pos) }).Children(func() {
								ui.Text(sym).Style(s.FontSize(11), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#F5F5F7")))
							})
						}
					})
				})
				ui.Box().Style(s.Radius(14), s.Background(s.Hex("#111215")), s.Padding(10), s.Width(s.Fill)).Children(func() {
					dynCanvas(w-56, 120, func() { idx.Get() }, func(p *ui.Painter) {
						st := widgetStocks[idx.Peek()]
						cw, chh := w-56, float32(120)
						col := s.Hex("#24F05E")
						if !st.Up {
							col = s.Hex("#FF453A")
						}
						pts := make([][2]float32, len(st.Pts))
						for i, v := range st.Pts {
							x := float32(i) / float32(len(st.Pts)-1) * (cw - 16)
							y := chh - 12 - float32(v)*(chh-28)
							pts[i] = [2]float32{x + 8, y}
						}
						line := smoothPts(pts)
						p.StrokePath(line, 5, col.Alpha(0.22))
						p.StrokePath(line, 2, col)
						// 点阵刻度背景。
						for gx := float32(10); gx < cw; gx += 18 {
							for gy := float32(10); gy < chh; gy += 18 {
								p.FillPath((&ui.Path{}).Circle(gx, gy, 1.2), s.RGBA(255, 255, 255, 0.10))
							}
						}
					})
				})
				ui.Row().Style(s.Align(s.End), s.Gap(8)).Children(func() {
					ui.Text(func() string { return widgetStocks[idx.Get()].Whole + widgetStocks[idx.Get()].Frac }).Style(s.FontSize(34), s.FontWeight(s.Bold), s.TextColor(s.Hex("#F5F5F7")))
					ui.Text(func() string { return widgetStocks[idx.Get()].Delta }).Style(s.FontSize(14), s.FontWeight(s.Semibold), s.TextColor(func() s.Color {
						if widgetStocks[idx.Get()].Up {
							return s.Hex("#24F05E")
						}
						return s.Hex("#FF453A")
					}), s.PaddingBottom(5))
				})
				ui.Text(func() string { return widgetStocks[idx.Get()].Name + " · 点击切换标的" }).Style(s.FontSize(11), s.TextColor(s.Hex("#7A7A82")))
				if medium {
					ui.Text("8×4：物理 LED 通道切换键（上方三枚即通道钮）。").Style(s.FontSize(11), s.TextColor(s.Hex("#7A7A82")))
				}
			})
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}

func smoothPts(pts [][2]float32) *ui.Path {
	path := (&ui.Path{}).MoveTo(pts[0][0], pts[0][1])
	for i := 1; i < len(pts)-1; i++ {
		mx := (pts[i][0] + pts[i+1][0]) / 2
		my := (pts[i][1] + pts[i+1][1]) / 2
		path.QuadTo(pts[i][0], pts[i][1], mx, my)
	}
	if len(pts) > 1 {
		path.LineTo(pts[len(pts)-1][0], pts[len(pts)-1][1])
	}
	return path.Cap(ui.RoundCap).Join(ui.RoundJoin)
}

// --- HabitCard ---

func habitLit(day, col, row int, todayOn bool) bool {
	h := (day*37 + col*11 + row*7) % 10
	lit := h < 6
	if day == 0 && col == 6 && row == 4 {
		return todayOn
	}
	return lit
}

func demoWidgetHabit() {
	size := ui.NewSignal("small")
	todayOn := ui.NewSignal(true)
	streak := ui.NewSignal(12)
	dotGrid := func(cols, rows int, cell float32) {
		dynCanvas(float32(cols)*cell, float32(rows)*cell, func() { todayOn.Get() }, func(p *ui.Painter) {
			on := s.Hex("#24F05E")
			off := s.RGBA(36, 240, 94, 0.16)
			for r := 0; r < rows; r++ {
				for c := 0; c < cols; c++ {
					isToday := cols == 7 && c == 6 && r == rows-1 || cols > 7 && c == cols-1 && r == rows-1
					col := off
					if habitLit(0, c, r, todayOn.Peek()) {
						col = on
					}
					if isToday && todayOn.Peek() {
						col = on
					}
					if isToday && !todayOn.Peek() {
						col = off
					}
					p.FillPath((&ui.Path{}).Circle(float32(c)*cell+cell/2, float32(r)*cell+cell/2, cell*0.32), col)
				}
			}
		})
	}
	render := func(w, h float32, medium bool) {
		widgetFrame("#0C1811", w, h, func() {
			ui.Column().Style(s.Gap(12), s.Width(s.Fill), s.Height(s.Fill), s.Align(s.Center)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					widgetLabel("HABIT · LED MATRIX", s.Hex("#7FBF8F"))
					ui.Text(func() string { return fmt.Sprintf("连击 %d 天", streak.Get()) }).Style(s.FontSize(13), s.FontWeight(s.Bold), s.TextColor(s.Hex("#24F05E")))
				})
				if medium {
					dotGrid(10, 7, 22)
				} else {
					dotGrid(7, 5, 30)
				}
				kit.StyledButtonDyn(func() string {
					if todayOn.Get() {
						return "今日已打卡 · 点撤销"
					}
					return "今日打卡"
				}, kit.BtnOpts{Size: "sm"}, func() {
					on := !todayOn.Peek()
					todayOn.Set(on)
					if on {
						streak.Set(streak.Peek() + 1)
					} else {
						streak.Set(streak.Peek() - 1)
					}
				})
				if medium {
					ui.Text("8×4：十周荧光点阵板（右下格为今日）。").Style(s.FontSize(11), s.TextColor(s.Hex("#7FBF8F")))
				}
			})
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}

// --- HomeCard ---

var homeTiles = []struct {
	ID, Title, OnText, OffText, LED, Icon string
}{
	{"light", "Living", "80%", "Off", "#F59E0B", "sun"},
	{"ac", "Climate", "24°C", "Off", "#0EA5E9", "fan"},
	{"blinds", "Blinds", "Open", "Closed", "#22C55E", "layers"},
	{"cinema", "Cinema", "On", "Off", "#A855F7", "sparkles"},
	{"desk", "Desk", "Warm", "Off", "#F59E0B", "sun"},
	{"purifier", "Air", "Auto", "Off", "#0EA5E9", "fan"},
	{"lock", "Door", "Locked", "Open", "#22C55E", "lock"},
	{"sleep", "Night", "Ready", "Off", "#6366F1", "moon"},
}

func demoWidgetHome() {
	size := ui.NewSignal("small")
	states := make([]*ui.Signal[bool], len(homeTiles))
	for i := range homeTiles {
		states[i] = ui.NewSignal(i%2 == 0)
	}
	tile := func(w float32, idx int) {
		t := homeTiles[idx]
		st := states[idx]
		ui.Box().Style(s.Width(w), s.Radius(16), s.Background(s.Hex("#FAFAF7")), s.Shadow(kit.ShadowSurface), s.Padding(12)).OnClick(func() {
			st.Set(!st.Peek())
		}).Children(func() {
			ui.Column().Style(s.Gap(6), s.Align(s.Start)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					kit.Icon(t.Icon, 20, s.Hex("#181816"), 1.75)
					ui.Box().Style(s.Width(8), s.Height(8), s.Radius(4), s.Background(func() s.Color {
						if st.Get() {
							return s.Hex(t.LED)
						}
						return s.Hex("#D9D8D1")
					}))
				})
				ui.Text(t.Title).Style(s.FontSize(13), s.FontWeight(s.Medium), s.TextColor(s.Hex("#181816")))
				ui.Text(func() string {
					if st.Get() {
						return t.OnText
					}
					return t.OffText
				}).Style(s.FontSize(11), s.TextColor(s.Hex("#8A8982")))
			})
		})
	}
	render := func(w, h float32, medium bool) {
		widgetFrame("#E5E4DE", w, h, func() {
			ui.Column().Style(s.Gap(10), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				widgetLabel("HOME · WALL PANEL", s.Hex("#8A8982"))
				if !medium {
					for row := 0; row < 2; row++ {
						ui.Row().Style(s.Gap(10), s.Width(s.Fill)).Children(func() {
							tile(118, row*2)
							tile(118, row*2+1)
						})
					}
					ui.Text("点击任意按键切换（发光 LED 为开启态）。").Style(s.FontSize(11), s.TextColor(s.Hex("#8A8982")))
				} else {
					for row := 0; row < 2; row++ {
						ui.Row().Style(s.Gap(10), s.Width(s.Fill)).Children(func() {
							for col := 0; col < 4; col++ {
								tile(124, row*4+col)
							}
						})
					}
					ui.Text("8×4：2×4 全屋开关矩阵。").Style(s.FontSize(11), s.TextColor(s.Hex("#8A8982")))
				}
			})
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}

// --- MindfulnessCard ---

func demoWidgetMindfulness() {
	size := ui.NewSignal("small")
	running := ui.NewSignal(false)
	phase := ui.NewSignal(0.0) // 0..1 呼吸进程（吸气段）
	minutes := ui.NewSignal(3)
	ctx := ui.Current()
	started := false
	dir := 1
	ensureTicker := func() {
		if started {
			return
		}
		started = true
		tickEvery(ctx, 100*time.Millisecond, func() {
			if !running.Peek() {
				return
			}
			step := 0.025
			cur := phase.Peek() + float64(dir)*step
			if cur >= 1 {
				cur = 1
				dir = -1
			}
			if cur <= 0 {
				cur = 0
				dir = 1
			}
			phase.Set(cur)
		})
	}
	render := func(w, h float32, medium bool) {
		widgetFrame("#0F3137", w, h, func() {
			ui.Column().Style(s.Gap(12), s.Width(s.Fill), s.Height(s.Fill), s.Align(s.Center)).Children(func() {
				widgetLabel("BREATHE · 呼吸仪", s.Hex("#5EEAD4"))
				ui.Box().Style(s.Position(s.Relative)).Children(func() {
					dynCanvas(170, 170, func() { phase.Get() }, func(p *ui.Painter) {
						cx, cy := float32(85), float32(85)
						t := phase.Peek()
						for i := 0; i < 8; i++ {
							a := float64(i)*math.Pi/4 + t*0.5
							r := 26 + float32(t)*30
							x := cx + r*float32(math.Cos(a))
							y := cy + r*float32(math.Sin(a))
							p.FillPath((&ui.Path{}).Circle(x, y, 10+float32(t)*9), s.RGBA(94, 234, 212, 0.28+float32(t)*0.4))
						}
						p.FillPath((&ui.Path{}).Circle(cx, cy, 16+float32(t)*16), s.Hex("#5EEAD4"))
					})
					ui.Column().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(170), s.Height(170), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
						ui.Text(func() string {
							if !running.Get() {
								return "就绪"
							}
							if phase.Get() < 0.5 {
								return "吸气"
							}
							return "呼气"
						}).Style(s.FontSize(13), s.FontWeight(s.Medium), s.TextColor(s.Hex("#FFFFFF")))
					})
				})
				ui.Text("Follow the luminous petals for a quiet reset.").Style(s.FontSize(12), s.TextColor(s.Hex("#9FD8CF")))
				ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
					kit.StyledButtonDyn(func() string {
						if running.Get() {
							return "停止呼吸"
						}
						return "开始呼吸"
					}, kit.BtnOpts{}, func() {
						ensureTicker()
						on := !running.Peek()
						running.Set(on)
						if on {
							dir = 1
						}
					})
					for _, m := range []int{1, 3, 5} {
						mm := m
						ui.Box().Style(s.Radius(999), s.PaddingLeft(12), s.PaddingRight(12), s.PaddingTop(6), s.PaddingBottom(6), s.Background(func() s.Color {
							if minutes.Get() == mm {
								return s.Hex("#5EEAD4")
							}
							return s.Hex("#082429")
						})).OnClick(func() { minutes.Set(mm) }).Children(func() {
							ui.Text(fmt.Sprintf("%d 分钟", mm)).Style(s.FontSize(12), s.TextColor(func() s.Color {
								if minutes.Get() == mm {
									return s.Hex("#0F3137")
								}
								return s.Hex("#9FD8CF")
							}))
						})
					}
				})
				if medium {
					ui.Text("8×4：鹅卵石时长键与启停按钮（上方胶囊即时长档）。").Style(s.FontSize(11), s.TextColor(s.Hex("#9FD8CF")))
				}
			})
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}

// --- NoiseCard ---

var noiseSamples = []struct {
	DB     float64
	Range  string
	Env    string
	Status string
	Bars   []float64
}{
	{47.8, "32-80", "Quiet Studio", "OK · Safe Exposure", []float64{0.24, 0.36, 0.42, 0.54, 0.48, 0.38, 0.45, 0.52, 0.40, 0.33, 0.46, 0.30}},
	{62.4, "40-85", "Coffee Shop", "Moderate · Ambient", []float64{0.46, 0.58, 0.68, 0.62, 0.74, 0.66, 0.58, 0.70, 0.64, 0.52, 0.60, 0.48}},
	{34.2, "28-60", "Late Night Room", "Whisper Quiet", []float64{0.14, 0.18, 0.22, 0.16, 0.24, 0.20, 0.15, 0.22, 0.18, 0.14, 0.20, 0.16}},
	{78.5, "55-96", "City Avenue", "Loud · Limit Exposure", []float64{0.72, 0.84, 0.78, 0.90, 0.86, 0.76, 0.82, 0.88, 0.74, 0.80, 0.70, 0.84}},
}

func demoWidgetNoise() {
	size := ui.NewSignal("small")
	idx := ui.NewSignal(0)
	render := func(w, h float32, medium bool) {
		widgetFrame("#FFA514", w, h, func() {
			ui.Column().Style(s.Gap(10), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					widgetLabel("ACOUSTIC LEVEL", s.Hex("#5C3D00"))
					ui.Text(func() string { return noiseSamples[idx.Get()].Range + " dB" }).Style(s.FontSize(11), s.TextColor(s.Hex("#5C3D00")))
				})
				ui.Row().Style(s.Align(s.End), s.Gap(8)).Children(func() {
					ui.Text(func() string { return fmt.Sprintf("%.1f", noiseSamples[idx.Get()].DB) }).Style(s.FontSize(64), s.FontWeight(s.Bold), s.TextColor(s.Hex("#1A1200")))
					ui.Text("dB").Style(s.FontSize(18), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#5C3D00")), s.PaddingBottom(10))
				})
				ui.Text(func() string { return noiseSamples[idx.Get()].Env + " · " + noiseSamples[idx.Get()].Status }).Style(s.FontSize(12), s.TextColor(s.Hex("#5C3D00")))
				// 弧形刻度指针表。
				dynCanvas(w-36, 84, func() { idx.Get() }, func(p *ui.Painter) {
					cw, chh := w-36, float32(84)
					cx, cy := cw/2, chh+8
					R := float32(120)
					if R > cw/2-6 {
						R = cw/2 - 6
					}
					for i := 0; i <= 10; i++ {
						a := math.Pi + float64(i)/10*math.Pi
						x1 := cx + R*float32(math.Cos(a))
						y1 := cy + R*float32(math.Sin(a))
						x2 := cx + (R-9)*float32(math.Cos(a))
						y2 := cy + (R-9)*float32(math.Sin(a))
						p.Line(x1, y1, x2, y2, 2, s.Hex("#1A1200"))
					}
					db := noiseSamples[idx.Peek()].DB
					frac := (db - 28) / 68
					if frac < 0 {
						frac = 0
					}
					if frac > 1 {
						frac = 1
					}
					a := math.Pi + frac*math.Pi
					p.Line(cx, cy, cx+R*float32(math.Cos(a)), cy+R*float32(math.Sin(a)), 3, s.Hex("#1A1200"))
					p.FillPath((&ui.Path{}).Circle(cx, cy, 6), s.Hex("#1A1200"))
				})
				kit.StyledButton("TAP TO SAMPLE", kit.BtnOpts{Variant: 5, Size: "sm"}, func() {
					idx.Set((idx.Peek() + 1) % len(noiseSamples))
				})
				if medium {
					ui.Text("声学频谱柱").Style(s.FontSize(10), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#5C3D00")))
					dynCanvas(w-36, 54, func() { idx.Get() }, func(p *ui.Painter) {
						cw := w - 36
						bars := noiseSamples[idx.Peek()].Bars
						for i, v := range bars {
							bh := float32(v) * 44
							x := float32(i) * (cw / float32(len(bars)))
							p.FillRadii(ui.Rect{X: x + 2, Y: 50 - bh, W: cw/float32(len(bars)) - 5, H: bh}, [4]float32{3, 3, 3, 3}, s.Hex("#1A1200"))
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

// --- DecisionCard ---

func demoWidgetDecision() {
	size := ui.NewSignal("small")
	preset := ui.NewSignal(0)
	current := ui.NewSignal(0)
	spinning := ui.NewSignal(false)
	history := ui.NewSignal("")
	ctx := ui.Current()
	presets := []struct {
		Name string
		Opts []string
	}{
		{"午餐", []string{"拉面", "汉堡", "轻食沙拉", "寿司"}},
		{"周末去向", []string{"爬山", "看展", "咖啡漫步", "宅家追剧"}},
		{"决策会", []string{"直接拍板", "再做一轮数据", "听听反对意见", "拆成两周迭代"}},
	}
	spin := func() {
		if spinning.Peek() {
			return
		}
		spinning.Set(true)
		n := len(presets[preset.Peek()].Opts)
		steps := 0
		var tick func()
		tick = func() {
			steps++
			current.Set((current.Peek() + 1) % n)
			if steps < 22 {
				ctx.After(55*time.Millisecond, tick)
			} else {
				spinning.Set(false)
				win := presets[preset.Peek()].Opts[current.Peek()]
				history.Set(win + "\n" + history.Peek())
			}
		}
		tick()
	}
	render := func(w, h float32, medium bool) {
		widgetFrame("#0A0A0C", w, h, func() {
			ui.Column().Style(s.Gap(12), s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					widgetLabel("DECISION DRUM", s.Hex("#8E8E93"))
					ui.Text("DRUM PRESET").Style(s.FontSize(10), s.TextColor(s.Hex("#8E8E93")))
				})
				// 滚筒视窗：上下邻项弱化、当前项高亮。
				ui.Box().Style(s.Radius(16), s.Background(s.Hex("#111113")), s.Padding(14), s.Width(s.Fill), s.Align(s.Center)).Children(func() {
					ui.Column().Style(s.Gap(6), s.Align(s.Center), s.Width(s.Fill)).Children(func() {
						ui.Text(func() string {
							opts := presets[preset.Get()].Opts
							prev := (current.Get() - 1 + len(opts)) % len(opts)
							return opts[prev]
						}).Style(s.FontSize(13), s.TextColor(s.Hex("#5E626E")))
						ui.Text(func() string { return presets[preset.Get()].Opts[current.Get()] }).Style(s.FontSize(26), s.FontWeight(s.Bold), s.TextColor(s.Hex("#24F05E")))
						ui.Text(func() string {
							opts := presets[preset.Get()].Opts
							next := (current.Get() + 1) % len(opts)
							return opts[next]
						}).Style(s.FontSize(13), s.TextColor(s.Hex("#5E626E")))
					})
				})
				ui.Row().Style(s.Gap(8), s.Width(s.Fill)).Children(func() {
					ui.Button("").Label("spin").Style(
						s.Height(40), s.Grow(1), s.Radius(999), s.Padding(0), s.BorderWidth(0),
						s.Background(s.Hex("#FFFFFF")), s.Align(s.Center), s.Justify(s.Center),
					).OnClick(spin).Children(func() {
						ui.Text("spin").Style(s.FontSize(14), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#0A0A0C")))
					})
				})
				ui.Row().Style(s.Gap(6), s.Wrap(true)).Children(func() {
					for i, pr := range presets {
						pos := i
						ui.Box().Style(s.Radius(999), s.PaddingLeft(12), s.PaddingRight(12), s.PaddingTop(6), s.PaddingBottom(6), s.BorderWidth(1), s.BorderColor(func() s.Color {
							if preset.Get() == pos {
								return s.Hex("#24F05E")
							}
							return s.Hex("#2A2A2E")
						}), s.Background(func() s.Color {
							if preset.Get() == pos {
								return s.Hex("#111113")
							}
							return kit.TransparentColor()
						})).OnClick(func() {
							preset.Set(pos)
							current.Set(0)
						}).Children(func() {
							ui.Text(pr.Name).Style(s.FontSize(12), s.TextColor(s.Hex("#F5F5F7")))
						})
					}
				})
				if medium {
					ui.Text(func() string {
						hist := history.Get()
						if hist == "" {
							return "RECENT SPINS · 暂无（点 spin 后历史在此列出）"
						}
						return "RECENT SPINS（最新在前）：\n" + hist
					}).Style(s.FontSize(11), s.TextColor(s.Hex("#8E8E93")))
				}
			})
		})
	}
	demoCol(func() {
		dualWidget(size, func() { render(300, 300, false) }, func() { render(600, 300, true) })
	})
}
