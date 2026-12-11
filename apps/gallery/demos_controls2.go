package main

// [INPUT]: 示例内容对照 gallery 的 DynamicIsland/AgentHead3DDemo/VoiceRecorderDemo/AgentScreen 与 ChatComposerDemo
// [INPUT]: AgentHead3D 十三款物件为 Canvas 几何等效形（旧为 2.5D 棚拍渐变体），不涉 360° 旋转
// [OUTPUT]: 提供控件分区续页（DynamicIsland/AgentHead3D/VoiceRecorder/AgentScreen/Composer）
// [POS]: 画廊控件分区的活示例
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"math"
	"strings"
	"time"

	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// --- DynamicIsland ---

func islandPill(mode string, withIm bool, onTap func()) {
	label := "Pally"
	dot := s.Hex("#0485F7")
	switch mode {
	case "working":
		label = "任务"
		dot = s.Hex("#17C964")
	case "offline":
		dot = s.Hex("#A1A1AA")
	case "connecting":
		dot = s.Hex("#0485F7")
	}
	ui.Box().Style(
		s.Radius(999), s.Background(kit.Surface), s.Shadow(kit.ShadowOverlay), s.BorderWidth(1), s.BorderColor(kit.SeparatorC),
		s.PaddingLeft(10), s.PaddingRight(14), s.PaddingTop(8), s.PaddingBottom(8),
	).OnClick(onTap).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(7)).Children(func() {
			kit.Avatar("P", kit.AvatarOpts{Size: "sm"})
			ui.Text(label).Style(s.FontSize(14), s.FontWeight(s.Semibold), s.TextColor(kit.Foreground))
			if withIm {
				for _, b := range []struct {
					glyph, color string
				}{{"飞", "#3370FF"}, {"微", "#07C160"}} {
					ui.Box().Style(s.Width(16), s.Height(16), s.Radius(5), s.Background(s.Hex(b.color)), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
						ui.Text(b.glyph).Style(s.FontSize(9), s.FontWeight(s.Bold), s.TextColor(s.Hex("#FFFFFF")))
					})
				}
			}
			if mode == "connecting" {
				kit.Spinner(11, nil)
			} else {
				ui.Box().Style(s.Width(7), s.Height(7), s.Radius(3.5), s.Background(dot))
			}
		})
	})
}

func demoDynamicIsland() {
	modeIdx := ui.NewSignal(0)
	withIm := ui.NewSignal(true)
	open := ui.NewSignal(false)
	modes := []string{"idle", "working", "offline", "connecting"}
	modeLabels := []string{"空闲", "任务中", "离线", "连接中"}
	demoCol(func() {
		kit.DemoBlock("交互示例（点击胶囊展开 / 收起）", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				ui.Row().Style(s.Align(s.Center), s.Gap(10), s.Wrap(true)).Children(func() {
					kit.Tabs(modeLabels, modeIdx, kit.TabsOpts{Size: "sm"})
					kit.StyledButtonDyn(func() string {
						if withIm.Get() {
							return "隐藏 IM 徽标"
						}
						return "显示 IM 徽标"
					}, kit.BtnOpts{Variant: 2, Size: "sm"}, func() { withIm.Set(!withIm.Peek()) })
				})
				islandPill(modes[modeIdx.Peek()], withIm.Peek(), func() { open.Set(!open.Peek()) })
				// 胶囊本体随模式信号刷新（上方静态 pill 由 Show 分模式渲染）。
				ui.Show(func() bool { return open.Get() }, func() {
					ui.Column().Style(s.Gap(10), s.Width(340), s.Radius(20), s.Background(kit.Surface), s.Shadow(kit.ShadowOverlay), s.BorderWidth(1), s.BorderColor(kit.SeparatorC), s.Padding(14)).Children(func() {
						ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Width(s.Fill)).Children(func() {
							kit.Avatar("P", kit.AvatarOpts{Size: "sm"})
							ui.Column().Style(s.Gap(1), s.Grow(1)).Children(func() {
								ui.Text(func() string { return modeLabels[modeIdx.Get()] + " · Pally" }).Style(s.FontSize(14), s.FontWeight(s.Semibold), s.TextColor(kit.Foreground))
								ui.Text("claude-sonnet-4 · 操作前询问").Style(s.FontSize(11), s.TextColor(kit.Muted))
							})
						})
						ui.Text("上下文").Style(s.FontSize(11), s.TextColor(kit.Muted))
						ui.Box().Style(s.Width(s.Fill), s.Height(6), s.Radius(3), s.Background(kit.SurfaceSecondary)).Children(func() {
							ui.Box().Style(s.Width(190), s.Height(6), s.Radius(3), s.Background(kit.Accent))
						})
						ui.Text("展开态：模型与审批方式可在此切换（演示只读回显）。").Style(s.FontSize(11), s.TextColor(kit.Muted))
					})
				}, func() {})
			})
		})
		kit.DemoBlock("紧凑态状态一览", func() {
			ui.Row().Style(s.Gap(10), s.Wrap(true)).Children(func() {
				for _, m := range modes {
					islandPill(m, true, nil)
				}
			})
		})
	})
}

// --- VoiceRecorder ---

func demoVoiceRecorder() {
	ctx := ui.Current()
	open := ui.NewSignal(true)
	result := ui.NewSignal("")
	live := ui.NewSignal(false)
	loading := ui.NewSignal(false)
	phase := ui.NewSignal(0.0)
	revealed := ui.NewSignal(0)
	demoText := "帮我把明天下午三点的项目评审改到四点，并通知参会成员"
	tickStarted := false
	ensureTick := func() {
		if tickStarted {
			return
		}
		tickStarted = true
		step := 0
		tickEvery(ctx, 120*time.Millisecond, func() {
			if live.Peek() {
				step++
				phase.Set(float64(step))
				if revealed.Peek() < len([]rune(demoText)) {
					revealed.Set(revealed.Peek() + 1)
				}
			}
		})
	}
	stopAndComplete := func() {
		live.Set(false)
		loading.Set(true)
		ctx.After(1200*time.Millisecond, func() {
			loading.Set(false)
			result.Set(demoText)
			open.Set(false)
			revealed.Set(0)
		})
	}
	micBtn := func() {
		ui.Button("").Label("麦克风").Style(
			s.Width(56), s.Height(56), s.Radius(28), s.Padding(0), s.BorderWidth(0),
			s.Background(func() s.Color {
				if loading.Get() {
					return kit.SurfaceSecondary()
				}
				if live.Get() {
					return kit.Accent()
				}
				return kit.AccentSoft()
			}), s.Align(s.Center), s.Justify(s.Center), s.Shadow(kit.ShadowOverlay),
		).OnClick(func() {
			ensureTick()
			if loading.Peek() {
				return
			}
			if live.Peek() {
				stopAndComplete()
			} else {
				live.Set(true)
			}
		}).Children(func() {
			ui.Show(func() bool { return loading.Get() }, func() {
				kit.Spinner(22, kit.Muted)
			}, func() {
				kit.IconDyn("mic", 24, func() s.Color {
					if live.Get() {
						return kit.AccentFg()
					}
					return kit.Accent()
				}, 1.75)
			})
		})
	}
	demoCol(func() {
		kit.DemoBlock("语音输入面板（演示转写）", func() {
			ui.Column().Style(s.Gap(12), s.Width(460), s.Align(s.Start)).Children(func() {
				ui.Show(func() bool { return open.Get() }, func() {
					ui.Box().Style(s.Radius(24), s.Background(kit.Surface), s.Shadow(kit.ShadowOverlay), s.Padding(16), s.Width(s.Fill)).Children(func() {
						ui.Column().Style(s.Gap(12), s.Align(s.Center), s.Width(s.Fill)).Children(func() {
							ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
								ui.Text("Pally 语音输入").Style(s.FontSize(13), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
								ui.Box().Style(s.Radius(999), s.Padding(4)).OnClick(func() { open.Set(false) }).Children(func() {
									kit.IconDyn("x", 15, kit.Muted, 1.75)
								})
							})
							// 声波条。
							dynCanvas(360, 44, func() { phase.Get(); live.Get() }, func(p *ui.Painter) {
								isLive := live.Peek()
								t := phase.Peek()
								for i := 0; i < 28; i++ {
									hgt := float32(6)
									if isLive {
										hgt = 8 + 26*float32(math.Abs(math.Sin(float64(i)*0.8+t*0.7)))
									}
									col := kit.SurfaceTertiary()
									if isLive {
										col = kit.Accent()
									}
									p.FillRadii(ui.Rect{X: float32(i) * 12.5, Y: 22 - hgt/2, W: 5, H: hgt}, [4]float32{2.5, 2.5, 2.5, 2.5}, col)
								}
							})
							ui.Text(func() string {
								runes := []rune(demoText)
								n := revealed.Get()
								if n > len(runes) {
									n = len(runes)
								}
								if n == 0 {
									if loading.Get() {
										return "正在识别…"
									}
									return "点麦克风开始说话（演示转写）"
								}
								return string(runes[:n])
							}).Style(s.FontSize(14), s.LineHeight(20.0/14), s.TextColor(kit.Foreground), s.Width(s.Fill))
							micBtn()
							ui.Text(func() string {
								if loading.Get() {
									return "正在识别"
								}
								if live.Get() {
									return "停止录音"
								}
								return "开始说话"
							}).Style(s.FontSize(12), s.TextColor(kit.Muted))
						})
					})
				}, func() {
					kit.StyledButton("重新打开语音面板", kit.BtnOpts{Icon: "mic"}, func() {
						result.Set("")
						open.Set(true)
					})
				})
				ui.Show(func() bool { return result.Get() != "" }, func() {
					ui.Text(func() string { return "转写结果：" + result.Get() }).Style(s.FontSize(12), s.TextColor(kit.Muted))
				}, func() {})
			})
		})
		kit.DemoBlock("声波按钮状态", func() {
			demoRow(func() {
				ui.Column().Style(s.Align(s.Center), s.Gap(6)).Children(func() {
					ui.Box().Style(s.Position(s.Relative)).Children(func() { micBtn2(live, loading, ensureTick, stopAndComplete) })
					ui.Text(func() string {
						if loading.Get() {
							return "正在识别"
						}
						if live.Get() {
							return "停止录音"
						}
						return "开始说话"
					}).Style(s.FontSize(12), s.TextColor(kit.Muted))
				})
				ui.Text(func() string {
					if loading.Get() {
						return "识别中…"
					}
					if live.Get() {
						return "正在聆听，再次点击结束"
					}
					return "点击切换聆听 / 识别态"
				}).Style(s.FontSize(12), s.TextColor(kit.Muted))
			})
		})
	})
}

func micBtn2(live, loading *ui.Signal[bool], ensureTick func(), stop func()) {
	ui.Button("").Label("麦克风").Style(
		s.Width(56), s.Height(56), s.Radius(28), s.Padding(0), s.BorderWidth(0),
		s.Background(func() s.Color {
			if loading.Get() {
				return kit.SurfaceSecondary()
			}
			if live.Get() {
				return kit.Accent()
			}
			return kit.AccentSoft()
		}), s.Align(s.Center), s.Justify(s.Center),
	).OnClick(func() {
		ensureTick()
		if loading.Peek() {
			return
		}
		if live.Peek() {
			stop()
		} else {
			live.Set(true)
		}
	}).Children(func() {
		ui.Show(func() bool { return loading.Get() }, func() {
			kit.Spinner(22, kit.Muted)
		}, func() {
			kit.IconDyn("mic", 24, func() s.Color {
				if live.Get() {
					return kit.AccentFg()
				}
				return kit.Accent()
			}, 1.75)
		})
	})
}

// --- AgentScreen ---

func demoAgentScreen() {
	ctx := ui.Current()
	opened := ui.NewSignal(false)
	task := ui.NewSignal("")
	learned := ui.NewSignal("")
	connectStep := ui.NewSignal(0)
	steps := []string{"握手建立连接…", "创建会话…", "同步技能清单…"}
	step := 0
	tickEvery(ctx, 1400*time.Millisecond, func() {
		step++
		connectStep.Set(step % len(steps))
	})
	demoCol(func() {
		kit.DemoBlock("收起 / 悬停出「打开」", func() {
			ui.Column().Style(s.Gap(10), s.Align(s.Start)).Children(func() {
				ui.Box().Style(s.Width(360), s.Radius(16), s.Padding(18), ui.GradientFill(ui.LinearGradient{From: s.Hex("#232733"), To: s.Hex("#0E1116"), Angle: 160, Oklab: true})).Children(func() {
					ui.Column().Style(s.Gap(12), s.Align(s.Center), s.Width(s.Fill)).Children(func() {
						kit.AgentFaceEyes(func() string { return "smile" }, 84, true)
						ui.Text("Pally 助理屏").Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(s.Hex("#FAFAFA")))
						ui.Show(func() bool { return !opened.Get() }, func() {
							kit.StyledButton("打开", kit.BtnOpts{Variant: 1, Size: "sm"}, func() { opened.Set(true) })
						}, func() {})
						ui.Show(func() bool { return opened.Get() }, func() {
							ui.Column().Style(s.Gap(8), s.Width(s.Fill)).Children(func() {
								ui.Text("教它一个任务").Style(s.FontSize(12), s.TextColor(s.Hex("#A1A1AA")))
								kit.Input(task, kit.InputOpts{Placeholder: "如：每天 9 点汇总未读邮件", Width: 324})
								ui.Row().Style(s.Gap(8)).Children(func() {
									kit.StyledButton("开始学习", kit.BtnOpts{Size: "sm"}, func() {
										if task.Peek() != "" {
											learned.Set(task.Peek() + "\n" + learned.Peek())
											task.Set("")
										}
									})
									kit.StyledButton("收起", kit.BtnOpts{Variant: 1, Size: "sm"}, func() { opened.Set(false) })
								})
								ui.Text(func() string {
									if learned.Get() == "" {
										return "已学会的任务将列在这里。"
									}
									return "已学会：\n" + learned.Get()
								}).Style(s.FontSize(12), s.TextColor(s.Hex("#D4D4D8")))
							})
						}, func() {})
					})
				})
			})
		})
		kit.DemoBlock("连接中", func() {
			ui.Box().Style(s.Width(360), s.Radius(16), s.Background(s.Hex("#14161C")), s.Padding(18)).Children(func() {
				ui.Row().Style(s.Align(s.Center), s.Gap(10), s.Width(s.Fill)).Children(func() {
					kit.Spinner(18, kit.Accent)
					ui.Column().Style(s.Gap(2), s.Grow(1)).Children(func() {
						ui.Text("正在连接助理…").Style(s.FontSize(13), s.FontWeight(s.Medium), s.TextColor(s.Hex("#FAFAFA")))
						ui.Text(func() string { return steps[connectStep.Get()] }).Style(s.FontSize(11), s.TextColor(s.Hex("#A1A1AA")))
					})
				})
			})
		})
	})
}

// --- Composer ---

func demoChatComposer() {
	ctx := ui.Current()
	input := ui.NewSignal("")
	lastSent := ui.NewSignal("")
	editing := ui.NewSignal(false)
	showQuote := ui.NewSignal(false)
	running := ui.NewSignal(false)
	ghost := ui.NewSignal(true)
	voiceDemo := ui.NewSignal(false)
	capImg := ui.NewSignal(false)
	capFile := ui.NewSignal(false)
	capFolder := ui.NewSignal(false)
	capOpen := ui.NewSignal(false)
	_ = strings.Contains
	toggleBtn := func(labelFn func() string, on *ui.Signal[bool]) {
		kit.StyledButtonDyn(labelFn, kit.BtnOpts{Variant: 2, Size: "sm"}, func() { on.Set(!on.Peek()) })
	}
	demoCol(func() {
		kit.DemoBlock("基础与状态切换", func() {
			ui.Column().Style(s.Gap(12), s.Width(560), s.Align(s.Start)).Children(func() {
				ui.Row().Style(s.Gap(8), s.Wrap(true)).Children(func() {
					toggleBtn(func() string {
						if ghost.Get() {
							return "关闭幽灵补全"
						}
						return "开启幽灵补全"
					}, ghost)
					toggleBtn(func() string {
						if editing.Get() {
							return "退出编辑态"
						}
						return "编辑消息态"
					}, editing)
					toggleBtn(func() string {
						if showQuote.Get() {
							return "取消引用态"
						}
						return "引用消息态"
					}, showQuote)
					toggleBtn(func() string {
						if running.Get() {
							return "恢复空闲"
						}
						return "任务运行中"
					}, running)
					toggleBtn(func() string {
						if voiceDemo.Get() {
							return "关闭语音演示"
						}
						return "语音演示态"
					}, voiceDemo)
				})
				ui.Show(func() bool { return running.Get() }, func() {
					ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Radius(12), s.Background(kit.AccentSoft), s.PaddingLeft(12), s.PaddingRight(12), s.PaddingTop(8), s.PaddingBottom(8), s.Width(s.Fill)).Children(func() {
						kit.Spinner(14, kit.AccentSoftFg)
						ui.Text("正在整理本周邮件摘要").Style(s.FontSize(12), s.TextColor(kit.AccentSoftFg), s.Grow(1))
						ui.Text("点红色停止钮停止").Style(s.FontSize(11), s.TextColor(kit.AccentSoftFg))
					})
				}, func() {})
				ui.Box().Style(s.Radius(24), s.Background(kit.Surface), s.Shadow(kit.ShadowSurface), s.BorderWidth(1), s.BorderColor(kit.BorderC), s.Padding(12), s.Width(s.Fill)).Children(func() {
					ui.Column().Style(s.Gap(8), s.Width(s.Fill)).Children(func() {
						ui.Show(func() bool { return editing.Get() }, func() {
							ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Width(s.Fill)).Children(func() {
								ui.Text("正在编辑消息").Style(s.FontSize(12), s.FontWeight(s.Medium), s.TextColor(kit.AccentSoftFg), s.Grow(1))
								ui.Box().Style(s.Radius(999), s.Padding(4)).OnClick(func() { editing.Set(false) }).Children(func() {
									kit.IconDyn("x", 13, kit.Muted, 1.75)
								})
							})
						}, func() {})
						ui.Show(func() bool { return showQuote.Get() }, func() {
							ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Radius(10), s.Background(kit.SurfaceSecondary), s.PaddingLeft(10), s.PaddingRight(10), s.PaddingTop(7), s.PaddingBottom(7), s.Width(s.Fill)).Children(func() {
								kit.IconDyn("quote", 13, kit.Muted, 1.75)
								ui.Text("Pally：今天下午 3 点有产品评审，需要我提前整理议程吗？").Style(s.FontSize(12), s.TextColor(kit.Muted), s.Grow(1))
								ui.Box().Style(s.Radius(999), s.Padding(4)).OnClick(func() { showQuote.Set(false) }).Children(func() {
									kit.IconDyn("x", 13, kit.Muted, 1.75)
								})
							})
						}, func() {})
						ui.Show(func() bool { return voiceDemo.Get() }, func() {
							ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Radius(10), s.Background(kit.AccentSoft), s.Padding(10), s.Width(s.Fill)).Children(func() {
								kit.IconDyn("mic", 14, kit.AccentSoftFg, 1.75)
								ui.Text("帮我查一下明天上海的天气和穿衣建议").Style(s.FontSize(12), s.TextColor(kit.AccentSoftFg), s.Grow(1))
								kit.StyledButton("填入", kit.BtnOpts{Variant: 1, Size: "sm"}, func() {
									input.Set("帮我查一下明天上海的天气和穿衣建议")
									voiceDemo.Set(false)
								})
							})
						}, func() {})
						ui.Show(func() bool { return capImg.Get() || capFile.Get() || capFolder.Get() }, func() {
							ui.Row().Style(s.Gap(6), s.Wrap(true)).Children(func() {
								if capImg.Peek() {
									composerTag("图片")
								}
								if capFile.Peek() {
									composerTag("文件")
								}
								if capFolder.Peek() {
									composerTag("项目文件夹")
								}
							})
						}, func() {})
						ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Width(s.Fill)).Children(func() {
							plusBtn := ui.Button("").Label("加号菜单").Style(
								s.Width(36), s.Height(36), s.Radius(18), s.Padding(0), s.BorderWidth(0),
								s.Background(kit.DefaultBg), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#E1E1E2"))),
							).OnClick(func() { capOpen.Set(!capOpen.Peek()) }).Children(func() {
								kit.IconDyn("plus", 18, kit.Foreground, 1.75)
							})
							ui.Popover(plusBtn, capOpen, func(panel ui.Element) {
								panel.Style(s.Radius(16), s.Background(kit.Surface), s.Shadow(kit.ShadowOverlay), s.Padding(6), s.Width(210))
								panel.Children(func() {
									ui.Column().Style(s.Gap(2)).Children(func() {
										capRow("图片", capImg)
										capRow("文件", capFile)
										capRow("项目文件夹", capFolder)
									})
								})
							}, ui.Placement{Side: ui.SideTop, Align: s.Start, Offset: 6})
							ui.Box().Style(s.Grow(1)).Children(func() {
								kit.Input(input, kit.InputOpts{Placeholder: "发消息给 Pally…（输入 @ 提及助理）"})
							})
							ui.Button("").Label("发送").Style(
								s.Width(36), s.Height(36), s.Radius(18), s.Padding(0), s.BorderWidth(0),
								s.Background(func() s.Color {
									if running.Get() {
										return kit.Danger()
									}
									return kit.Accent()
								}), s.Align(s.Center), s.Justify(s.Center),
							).OnClick(func() {
								if running.Peek() {
									running.Set(false)
									lastSent.Set("已停止运行中的任务")
									return
								}
								v := input.Peek()
								if v != "" {
									lastSent.Set("已发送：" + v)
								}
								input.Set("")
								editing.Set(false)
								showQuote.Set(false)
							}).Children(func() {
								ui.Show(func() bool { return running.Get() }, func() {
									kit.IconDyn("pause", 16, kit.DangerFg, 1.75)
								}, func() {
									kit.IconDyn("arrow-up", 16, kit.AccentFg, 1.75)
								})
							})
						})
						ui.Show(func() bool { return ghost.Get() && input.Get() == "" }, func() {
							ui.Text("幽灵补全：帮我总结今天的重要邮件并列出待办（点填入采用）").Style(s.FontSize(11), s.TextColor(kit.Muted)).OnClick(func() {
								input.Set("帮我总结今天的重要邮件并列出待办")
							})
						}, func() {})
						ui.Show(func() bool { return strings.Contains(input.Get(), "@") }, func() {
							ui.Column().Style(s.Gap(2), s.Radius(12), s.Background(kit.SurfaceSecondary), s.Padding(8), s.Width(220)).Children(func() {
								for _, bot := range []string{"Pally", "小微", "阿强"} {
									name := bot
									ui.Box().Style(s.Radius(8), s.Padding(8)).OnClick(func() {
										input.Set("@" + name + " ")
									}).Children(func() {
										ui.Text("@"+name).Style(s.FontSize(13), s.TextColor(kit.Foreground))
									})
								}
							})
						}, func() {})
					})
				})
				ui.Show(func() bool { return lastSent.Get() != "" }, func() {
					ui.Text(func() string { return "最近操作：" + lastSent.Get() }).Style(s.FontSize(12), s.TextColor(kit.Muted))
				}, func() {})
				_ = ctx
			})
		})
	})
}

func composerTag(label string) {
	ui.Box().Style(s.Radius(999), s.Background(kit.AccentSoft), s.PaddingLeft(10), s.PaddingRight(10), s.PaddingTop(4), s.PaddingBottom(4)).Children(func() {
		ui.Text(label).Style(s.FontSize(11), s.FontWeight(s.Medium), s.TextColor(kit.AccentSoftFg))
	})
}

func capRow(label string, on *ui.Signal[bool]) {
	ui.Box().Style(s.Radius(10), s.Padding(9), s.Hover(s.Background(s.Hex("#F5F5F5")))).OnClick(func() { on.Set(!on.Peek()) }).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Width(s.Fill)).Children(func() {
			ui.Text(label).Style(s.FontSize(13), s.TextColor(kit.Foreground), s.Grow(1))
			ui.Show(func() bool { return on.Get() }, func() {
				kit.IconDyn("check", 15, kit.Accent, 2)
			}, func() {})
		})
	})
}
