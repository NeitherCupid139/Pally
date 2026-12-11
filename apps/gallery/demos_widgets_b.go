package main

// [INPUT]: 示例内容对照旧 kit-widget-life（Delivery/Ticket/Repair/Flight）、kit-widget-extra-a（Sleep/ScreenTime/Activity/Book/Stocks）、kit-widget-extra-b（Habit/Home/Mindfulness）、kit-widget-tactile（Noise/Decision）
// [OUTPUT]: 提供小组件生活组示例（Delivery/Ticket/Repair/Flight，4×4/8×4 双尺寸）
// [POS]: 画廊 Agent 卡片分区的活示例；卡面材质色为固定色，读数随点击变化
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (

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
