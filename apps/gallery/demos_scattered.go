package main

// [INPUT]: 示例内容对照旧 kit-gradient 五档、kit-snapshot 工具条、kit-qr-arrival、kit-diagram 三类图示、gallery Markdown 总表、kit-controls 的 ScrollShadow/PressableFeedback
// [OUTPUT]: 提供零散分区示例（GradientBackground/SnapshotToolbar/QrArrival/MermaidDiagram/Markdown/ScrollShadow/PressableFeedback）
// [POS]: 画廊各分区的收尾活示例
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"fmt"
	"strings"
	"time"

	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// --- GradientBackground ---

func demoGradientBackground() {
	variants := []struct {
		ID, Label, Tagline, Ink string
	}{
		{"iridescence", "粉彩虹光", "Pastel Iridescence", "#434366"},
		{"softGlow", "柔光渐变", "Soft Glow", "#2F3D57"},
		{"mintOrange", "薄荷暖橙", "Mint & Amber", "#4A5240"},
		{"spectral", "柔光色散", "Soft Dispersion", "#4C4A52"},
		{"iridescentGlow", "虹彩柔光", "Iridescent Glow", "#554768"},
	}
	current := ui.NewSignal(0)
	moving := ui.NewSignal(true)
	phase := ui.NewSignal(0.0)
	ctx := ui.Current()
	step := 0
	tickEvery(ctx, 120*time.Millisecond, func() {
		if moving.Peek() {
			step++
			phase.Set(float64(step%100) / 100)
		}
	})
	demoCol(func() {
		ui.Column().Style(s.Gap(12), s.Align(s.Start), s.Width(560)).Children(func() {
			ui.Row().Style(s.Gap(8), s.Wrap(true)).Children(func() {
				for i := range variants {
					pos := i
					kit.StyledButtonDyn(func() string { return variants[pos].Label }, kit.BtnOpts{Variant: 1, Size: "sm", Fg: func() s.Color {
						if current.Get() == pos {
							return kit.Accent()
						}
						return kit.Foreground()
					}}, func() { current.Set(pos) })
				}
				kit.StyledButtonDyn(func() string {
					if moving.Get() {
						return "静止"
					}
					return "漂移"
				}, kit.BtnOpts{Variant: 2, Size: "sm", Icon: "play"}, func() { moving.Set(!moving.Peek()) })
			})
			for i, v := range variants {
				pos := i
				variant := v
				ui.Show(func() bool { return current.Get() == pos }, func() {
					kit.GradientBackground(560, 240, variant.ID, func() float64 { return phase.Get() }, func() {
						ui.Box().Style(s.Radius(16), s.Background(kit.Surface), s.Shadow(kit.ShadowSurface), s.PaddingLeft(22), s.PaddingRight(22), s.PaddingTop(12), s.PaddingBottom(12), s.Align(s.Center)).Children(func() {
							ui.Column().Style(s.Align(s.Center), s.Gap(2)).Children(func() {
								ui.Text(variant.Label).Style(s.FontSize(20), s.FontWeight(s.Semibold), s.TextColor(s.Hex(variant.Ink)))
								ui.Text(variant.Tagline).Style(s.FontSize(12), s.TextColor(s.Hex(variant.Ink)))
							})
						})
					})
				}, func() {})
			}
		})
	})
}

// --- SnapshotToolbar ---

func demoSnapshotToolbar() {
	ctx := ui.Current()
	mode := ui.NewSignal(0)
	snaps := ui.NewSignal(0)
	menuOpen := ui.NewSignal(false)
	optTimer := ui.NewSignal(true)
	optCursor := ui.NewSignal(false)
	optHD := ui.NewSignal(false)
	modes := []struct {
		Label, Icon string
	}{
		{"整个屏幕", "monitor"}, {"所选窗口", "smartphone"}, {"所选区域", "maximize-2"},
	}
	optRow := func(label string, on *ui.Signal[bool]) {
		ui.Box().Style(s.Radius(10), s.Padding(9), s.Width(190)).OnClick(func() { on.Set(!on.Peek()) }).Children(func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Width(s.Fill)).Children(func() {
				ui.Text(label).Style(s.FontSize(13), s.TextColor(kit.Foreground), s.Grow(1))
				ui.Show(func() bool { return on.Get() }, func() {
					kit.IconDyn("check", 15, kit.Accent, 2)
				}, func() {})
			})
		})
	}
	demoCol(func() {
		ui.Column().Style(s.Gap(12), s.Align(s.Start), s.Width(560)).Children(func() {
			ui.Box().Style(s.Radius(999), s.Background(kit.Surface), s.Shadow(kit.ShadowOverlay), s.BorderWidth(1), s.BorderColor(kit.BorderC), s.Padding(5)).Children(func() {
				ui.Row().Style(s.Align(s.Center), s.Gap(6)).Children(func() {
					ui.Row().Style(s.Gap(4), s.Radius(999), s.Background(kit.SurfaceSecondary), s.Padding(4)).Children(func() {
						for i, m := range modes {
							pos := i
							md := m
							ui.Button("").Label(md.Label).Style(
								s.Height(34), s.PaddingLeft(12), s.PaddingRight(12), s.Radius(999), s.BorderWidth(0),
								s.Background(func() s.Color {
									if mode.Get() == pos {
										return kit.Surface()
									}
									return kit.TransparentColor()
								}), s.Shadow(func() []s.BoxShadow {
									if mode.Get() == pos {
										return kit.ShadowSurface()
									}
									return nil
								}), s.Align(s.Center), s.Justify(s.Center),
							).OnClick(func() { mode.Set(pos) }).Children(func() {
								ui.Row().Style(s.Align(s.Center), s.Gap(6)).Children(func() {
									kit.IconDyn(md.Icon, 15, func() s.Color {
										if mode.Get() == pos {
											return kit.Foreground()
										}
										return kit.Muted()
									}, 1.75)
									ui.Text(md.Label).Style(s.FontSize(13), s.FontWeight(s.Medium), s.TextColor(func() s.Color {
										if mode.Get() == pos {
											return kit.Foreground()
										}
										return kit.Muted()
									}))
								})
							})
						}
					})
					optBtn := ui.Button("").Label("选项").Style(
						s.Height(36), s.PaddingLeft(10), s.PaddingRight(10), s.Radius(999), s.BorderWidth(0),
						s.Background(kit.TransparentColor()), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#F0F0F0"))),
					).OnClick(func() { menuOpen.Set(!menuOpen.Peek()) }).Children(func() {
						ui.Row().Style(s.Align(s.Center), s.Gap(5)).Children(func() {
							kit.IconDyn("sliders-horizontal", 15, kit.Foreground, 1.75)
							ui.Text("Options").Style(s.FontSize(13), s.TextColor(kit.Foreground))
						})
					})
					ui.Popover(optBtn, menuOpen, func(panel ui.Element) {
						panel.Style(s.Radius(14), s.Background(kit.Surface), s.Shadow(kit.ShadowOverlay), s.Padding(6), s.Width(210))
						panel.Children(func() {
							ui.Column().Style(s.Gap(2)).Children(func() {
								optRow("定时截图", optTimer)
								optRow("包含光标", optCursor)
								optRow("高清原图", optHD)
							})
						})
					}, ui.Placement{Side: ui.SideBottom, Align: s.End, Offset: 6})
					kit.StyledButton("截图", kit.BtnOpts{Icon: "camera"}, func() {
						snaps.Set(snaps.Peek() + 1)
						ctx.Toast("截图完成")
					})
					ui.Box().Style(s.Radius(999), s.Padding(7)).OnClick(func() { ctx.Toast("已关闭截图工具条") }).Children(func() {
						kit.IconDyn("x", 15, kit.Muted, 1.75)
					})
				})
			})
			ui.Text(func() string {
				return fmt.Sprintf("已截图 %d 次 · 当前模式：%s（模式名实时回显）", snaps.Get(), modes[mode.Get()].Label)
			}).Style(s.FontSize(12), s.TextColor(kit.Muted))
		})
	})
}

// --- QrArrival ---

func demoQrArrival() {
	ctx := ui.Current()
	modules, version, ok := kit.EncodeQR("pally://pair/afyw")
	progress := ui.NewSignal(0.0)
	replay := func() {
		kit.TweenProgress(progress, 1800*time.Millisecond, nil)
	}
	_ = ctx
	demoCol(func() {
		kit.DemoBlock("二维码抵达", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Center)).Children(func() {
				ui.Box().Style(s.Width(460), s.Height(460), s.Radius(20), s.Background(s.Hex("#232733"))).Children(func() {
					dynCanvas(460, 460, func() { progress.Get() }, func(p *ui.Painter) {
						if !ok {
							return
						}
						t := progress.Peek()
						ease := 1 - (1-t)*(1-t)*(1-t)
						size := len(modules)
						cell := float32(336) / float32(size)
						ox := (460 - float32(size)*cell) / 2
						oy := (460 - float32(size)*cell) / 2
						// 纸面。
						p.FillRadii(ui.Rect{X: ox - 14, Y: oy - 14, W: float32(size)*cell + 28, H: float32(size)*cell + 28}, [4]float32{18, 18, 18, 18}, s.Hex("#FCFCFC"))
						ink := s.Hex("#141416")
						idx := 0
						for y := 0; y < size; y++ {
							for x := 0; x < size; x++ {
								idx++
								if !modules[y][x] {
									continue
								}
								tx := ox + float32(x)*cell + cell/2
								ty := oy + float32(y)*cell + cell/2
								seed := float64(idx) * 12.9898
								sx := 230 + float32(sinHash(seed))*120
								sy := 40 + float32(cosHash(seed))*60
								cx := sx + (tx-sx)*float32(ease)
								cy := sy + (ty-sy)*float32(ease)
								sz := cell * 0.9 * (0.5 + 0.5*float32(ease))
								alpha := float32(0.35 + 0.65*ease)
								p.FillRadii(ui.Rect{X: cx - sz/2, Y: cy - sz/2, W: sz, H: sz}, [4]float32{2, 2, 2, 2}, ink.Alpha(alpha))
							}
						}
					})
				})
				kit.StyledButton("重播抵达动画", kit.BtnOpts{}, replay)
				ui.Text(fmt.Sprintf("演示码 pally://pair/afyw · QR v%d（%d×%d）", version, len(modules), len(modules))).Style(s.FontSize(12), s.TextColor(kit.Muted))
			})
		})
	})
	replay()
}

func sinHash(v float64) float64 {
	x := v * 43758.5453
	x = x - float64(int(x))
	if x < 0 {
		x = -x
	}
	return x*2 - 1
}

func cosHash(v float64) float64 {
	x := v * 28001.8384
	x = x - float64(int(x))
	if x < 0 {
		x = -x
	}
	return x
}

// --- MermaidDiagram ---

func mermaidSource(text string) {
	ui.Box().Style(s.Radius(12), s.Background(kit.SurfaceSecondary), s.Padding(12), s.Width(560)).Children(func() {
		ui.Text(text).Style(s.FontSize(11), s.TextColor(kit.Muted))
	})
}

func demoMermaidDiagram() {
	demoCol(func() {
		kit.DemoBlock("流程图", func() {
			ui.Column().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
				kit.MermaidDiagram("flowchart")
				mermaidSource("flowchart TD\n  A[开始] --> B[输入问题] --> C{是否明确?}\n  C -->|是| D[生成回答] --> E[结束]\n  C -->|否| F[追问需求] --> B")
			})
		})
		kit.DemoBlock("时序图", func() {
			ui.Column().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
				kit.MermaidDiagram("sequence")
				mermaidSource("sequenceDiagram\n  客户端->>网关: 发起请求\n  网关->>服务: 校验令牌\n  服务-->>网关: 返回数据\n  网关-->>客户端: 渲染完成")
			})
		})
		kit.DemoBlock("状态图", func() {
			ui.Column().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
				kit.MermaidDiagram("state")
				mermaidSource("stateDiagram-v2\n  空闲 --> 运行中: 派活\n  运行中 --> 完成: 回报\n  完成 --> 空闲: 待命")
			})
		})
	})
}

// --- Markdown ---

func demoMarkdown() {
	demoCol(func() {
		ui.Box().Style(s.Width(600), s.Radius(16), s.Background(kit.Surface), s.Shadow(kit.ShadowSurface), s.Padding(24)).Children(func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start), s.Width(s.Fill)).Children(func() {
				ui.Text("标题一 · Markdown 总表").Style(s.FontSize(24), s.FontWeight(s.Bold), s.TextColor(kit.Foreground))
				ui.Text("标题二").Style(s.FontSize(18), s.FontWeight(s.Semibold), s.TextColor(kit.Foreground))
				ui.Text("正文段落：行内加粗、斜体与行内代码混排，链接可点，链接指向文档中心。").Style(s.FontSize(14), s.LineHeight(22.0/14), s.TextColor(kit.Foreground))
				ui.Column().Style(s.Gap(4), s.Align(s.Start)).Children(func() {
					for _, item := range []string{"列表项一：今日待办已同步", "列表项二：附件已下载到本地", "列表项三：@提及 小微 跟进"} {
						ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
							ui.Text("•").Style(s.FontSize(14), s.TextColor(kit.Muted))
							ui.Text(item).Style(s.FontSize(14), s.TextColor(kit.Foreground))
						})
					}
					ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
						ui.Text("☑").Style(s.FontSize(13), s.TextColor(kit.Success))
						ui.Text("已完成项：整理评审议程").Style(s.FontSize(14), s.TextColor(kit.Muted))
					})
				})
				ui.Box().Style(s.Width(s.Fill), s.BorderWidth(0, 0, 0, 3), s.BorderColor(kit.Accent), s.PaddingLeft(12)).Children(func() {
					ui.Text("引用块：助理先澄清需求，再给出两套方案供选择。").Style(s.FontSize(13), s.TextColor(kit.Muted))
				})
				ui.Box().Style(s.Radius(12), s.Background(s.Hex("#171717")), s.Padding(14), s.Width(s.Fill)).Children(func() {
					ui.Text("const verdict = await agent.review(file);\n// 代码块：等宽字体与深底").Style(s.FontSize(12), s.TextColor(s.Hex("#E4E4E7")))
				})
				ui.Column().Style(s.Radius(10), s.BorderWidth(1), s.BorderColor(kit.SeparatorC), s.Width(s.Fill), s.Overflow(s.Clip)).Children(func() {
					for ri, row := range []string{"任务 | 状态 | 负责人", "整理议程 | 已完成 | 小微", "发送邀请 | 进行中 | Pally"} {
						bg := kit.SurfaceSecondary
						if ri > 0 {
							bg = kit.Surface
						}
						ui.Box().Style(s.Width(s.Fill), s.Background(bg), s.Padding(8)).Children(func() {
							ui.Text(strings.ReplaceAll(row, " | ", "   ·   ")).Style(s.FontSize(12), s.TextColor(kit.Foreground))
						})
					}
				})
				ui.Box().Style(s.Radius(12), s.Background(kit.AccentSoft), s.Padding(12), s.Width(s.Fill)).Children(func() {
					ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
						kit.IconDyn("info", 15, kit.AccentSoftFg, 1.75)
						ui.Text("提示（callout）：评审材料需在开始前 10 分钟上传附件区。").Style(s.FontSize(12), s.TextColor(kit.AccentSoftFg))
					})
				})
				ui.Text("脚注 [1] 与折叠细节区在真实会话流中按同一渲染口径呈现。").Style(s.FontSize(11), s.TextColor(kit.Muted))
			})
		})
	})
}

// --- ScrollShadow / PressableFeedback ---

func demoScrollShadow() {
	demoCol(func() {
		kit.DemoBlock("滚动阴影（上下端随滚动渐隐）", func() {
			kit.ScrollShadow(220, func() {
				ui.Column().Style(s.Gap(10), s.Padding(16), s.Width(328)).Children(func() {
					for i := 0; i < 12; i++ {
						ui.Text(fmt.Sprintf("第 %d 段：这是一段示例正文，用于演示滚动区的渐隐效果。重复填充以产生足够的可滚动内容，滚动时两端会随位置渐入或渐隐。", i+1)).Style(s.FontSize(13), s.LineHeight(20.0/13), s.TextColor(kit.Foreground))
					}
				})
			})
			ui.Text("滚离起点后顶端阴影渐入，接近结尾时底端阴影退去。").Style(s.FontSize(12), s.TextColor(kit.Muted))
		})
	})
}

func demoPressableFeedback() {
	count := ui.NewSignal(0)
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			kit.PressableCard(288, func() { count.Set(count.Peek() + 1) }, func() {
				ui.Column().Style(s.Gap(4), s.Align(s.Start)).Children(func() {
					ui.Text("可按压卡片").Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
					ui.Text("按下时轻微缩放（0.97），松开回弹。").Style(s.FontSize(12), s.TextColor(kit.Muted))
					ui.Text(func() string { return fmt.Sprintf("已按压 %d 次", count.Get()) }).Style(s.FontSize(11), s.TextColor(kit.AccentSoftFg))
				})
			})
		})
	})
}
