package main

// [INPUT]: 依赖 mygo 的 ui/style 与 theme.go/icons.go；数据为当前 Agent 会话的信号（本机 ACP）
//
// [OUTPUT]: 提供右侧工作面板停靠列（工作台/任务/记忆/应用/通讯五页、任务详情层、全屏弹窗、拖拽调宽）
// [POS]: apps/ui 的右栏；灵动岛右钮开合，面板宽度 450–720 并落盘（旧 pally.panel_width 同语义）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
//
// 适配口径：任务 = 本会话轮次（用户消息行）；记忆/应用/通讯在 ACP 本机模型无数据源，
// 按旧空态样式如实说明归属，不造假数据。结构（顶栏、页面栈、底部胶囊、详情层）同旧 SidePanel。

import (
	"os"
	"path/filepath"
	"strconv"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

const (
	panelBgHex  = "#FAFAF9"
	panelMinW   = 450.0
	panelMaxW   = 720.0
	panelDefW   = 450.0
	panelPadTop = 12.0
)

var panelTabs = []struct {
	title string
	icon  string
}{
	{"工作台", "house"},
	{"任务", "list-checks"},
	{"记忆", "book"},
	{"应用", "plug"},
	{"通讯", "message-circle"},
}

func clampPanelW(v float32) float32 {
	if v < panelMinW {
		return panelMinW
	}
	if v > panelMaxW {
		return panelMaxW
	}
	return v
}

func panelWidthFile() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		return ""
	}
	return filepath.Join(dir, "Pally", "panel-width")
}

func loadPanelWidth() float32 {
	p := panelWidthFile()
	if p == "" {
		return panelDefW
	}
	b, err := os.ReadFile(p)
	if err != nil {
		return panelDefW
	}
	v, err := strconv.ParseFloat(string(b), 32)
	if err != nil {
		return panelDefW
	}
	return clampPanelW(float32(v))
}

func (a *chat) savePanelWidth() {
	p := panelWidthFile()
	if p == "" {
		return
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return
	}
	_ = os.WriteFile(p, []byte(strconv.FormatFloat(float64(a.panelW.Peek()), 'f', -1, 32)), 0o644)
}

// panelDock 是右侧停靠列（灵动岛右钮开合）；关闭时整列不占位。
func (a *chat) panelDock() {
	ui.Show(a.panelOpen, func() {
		ui.Column().Style(s.Width(func() float32 { return a.panelW.Get() }), s.Height(s.Fill), s.Background(s.Hex(panelBgHex)), s.BorderWidth(0, 0, 0, 1), s.BorderColor(s.RGBA(0, 0, 0, 0.06)), s.Position(s.Relative), s.MinHeight(0)).Children(func() {
			a.panelHeader(false)
			ui.Box().Style(s.Grow(1), s.MinHeight(0), s.Position(s.Relative)).Children(func() {
				a.panelStack()
			})
			a.panelTabsBar()
			a.panelResizeHandle()
		})
	})
}

// panelFullscreenDialog 是全屏工作区（旧 expanded 弹窗：左导航 184 + 右内容，同一套页面信号）。
func (a *chat) panelFullscreenDialog() {
	ui.Dialog(a.panelExpand, func(panel ui.Element) {
		panel.Style(s.Width(960), s.Height(640), s.MaxWidth(960), s.Radius(24), s.Background(s.Hex(panelBgHex)), s.Shadow(
			s.BoxShadow{X: 0, Y: 2, Blur: 8, Color: s.RGBA(0, 0, 0, 0.06)},
			s.BoxShadow{X: 0, Y: -6, Blur: 12, Color: s.RGBA(0, 0, 0, 0.03)},
			s.BoxShadow{X: 0, Y: 14, Blur: 28, Color: s.RGBA(0, 0, 0, 0.08)},
		))
		panel.Children(func() {
			ui.Row().Style(s.Width(s.Fill), s.Height(s.Fill)).Children(func() {
				// 左导航：当前会话名小标题 + 五入口行（选中灰底）。
				ui.Column().Style(s.Width(184), s.Height(s.Fill), s.Background(s.Hex("#FFFFFF")), s.BorderWidth(0, 1, 0, 0), s.BorderColor(s.RGBA(0, 0, 0, 0.06)), s.Padding(12), s.Gap(4)).Children(func() {
					ui.Text(func() string { return a.agentName() }).Style(s.FontSize(12), s.FontWeight(s.Semibold), s.TextColor(s.Hex(mutedHex)), s.PaddingLeft(10), s.PaddingRight(10), s.PaddingTop(4), s.PaddingBottom(8))
					for i, tab := range panelTabs {
						idx := i
						ui.Button("").Label(tab.title).Style(s.Width(s.Fill), s.MinHeight(37), s.PaddingLeft(10), s.PaddingRight(10), s.PaddingTop(9), s.PaddingBottom(9), s.Radius(12), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Start), s.Cursor(s.CursorPointer),
							s.Hover(s.Background(s.RGBA(0, 0, 0, 0.035))),
							s.Dynamic(func() s.Attr {
								bg := s.RGBA(0, 0, 0, 0)
								if a.panelPage.Get() == idx && a.panelDetail.Get() == nil {
									bg = s.RGBA(0, 0, 0, 0.06)
								}
								return s.Background(bg)
							})).OnClick(func() {
							a.panelPage.Set(idx)
							a.panelDetail.Set(nil)
						}).Children(func() {
							ui.Row().Style(s.Align(s.Center), s.Gap(10), s.Width(s.Fill)).Children(func() {
								ui.Box().Style(s.Width(20), s.Height(20), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
									iconDyn(tab.icon, 16, func() s.Color {
										if a.panelPage.Get() == idx {
											return s.Hex(foregroundHex)
										}
										return s.Hex(mutedHex)
									}, 1.75)
								})
								ui.Text(tab.title).Style(s.FontSize(14), s.TextColor(s.Hex(foregroundHex)))
							})
						})
					}
				})
				ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Height(s.Fill), s.MinHeight(0)).Children(func() {
					a.panelHeader(true)
					ui.Box().Style(s.Grow(1), s.MinHeight(0), s.Position(s.Relative)).Children(func() {
						a.panelStack()
					})
				})
			})
		})
	})
}

// panelHeader 是面板顶栏：全屏钮（非全屏态）/ 页面图标 / 标题，右端关闭钮；详情层换回钮与标题。
func (a *chat) panelHeader(expanded bool) {
	ui.Row().Style(s.Align(s.Center), s.Justify(s.SpaceBetween), s.Gap(8), s.PaddingLeft(12), s.PaddingRight(12), s.PaddingTop(panelPadTop), s.PaddingBottom(10)).Children(func() {
		ui.Row().Style(s.Grow(1), s.MinWidth(0), s.Align(s.Center), s.Gap(6)).Children(func() {
			ui.Show(func() bool { return a.panelDetail.Get() != nil }, func() {
				iconButton("chevron-left", 4, btnSm, "返回", func() { a.panelDetail.Set(nil) })
			}, func() {
				if !expanded {
					iconButton("maximize-2", 4, btnSm, "全屏查看", func() { a.panelExpand.Set(true) })
				}
				ui.Show(func() bool { return a.panelPage.Get() != 0 }, func() {
					icon(panelTabs[a.panelPage.Peek()].icon, 15, s.RGBA(0, 0, 0, 0.5), 1.75)
				})
			})
			ui.Text(func() string {
				if a.panelDetail.Get() != nil {
					return "任务详情"
				}
				return panelTabs[a.panelPage.Get()].title
			}).Style(s.FontSize(13.5), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#111111")))
		})
		if expanded {
			iconButton("minimize-2", 4, btnSm, "退出全屏", func() { a.panelExpand.Set(false) })
		} else {
			iconButton("x", 2, btnSm, "关闭", func() { a.panelOpen.Set(false) })
		}
	})
}

// panelStack 是页面栈：详情层优先，其余按当前页（单挂载切换，保活动画从略）。
func (a *chat) panelStack() {
	ui.Show(func() bool { return a.panelDetail.Get() != nil }, func() {
		a.panelTaskDetail()
	}, func() {
		ui.Show(func() bool { return a.panelPage.Get() == 0 }, func() { a.panelHome() }, func() {
			ui.Show(func() bool { return a.panelPage.Get() == 1 }, func() { a.panelTasks() }, func() {
				ui.Show(func() bool { return a.panelPage.Get() == 2 }, func() {
					a.panelEmpty("book", "记忆不在 Pally 里", "本机 Agent 自有存储管理记忆；Pally 不读、不存、不转发。")
				}, func() {
					ui.Show(func() bool { return a.panelPage.Get() == 3 }, func() {
						a.panelEmpty("plug", "没有可连接的应用", "应用连接归本机 Agent 配置，Pally 是本机直连、不做中转。")
					}, func() {
						a.panelEmpty("message-circle", "没有通讯绑定", "多端同步与消息渠道不在本机 ACP 模型内，对话只走本机 Agent。")
					})
				})
			})
		})
	})
}

// panelEmpty 是整页空态（旧 EmptyBlock 同款：居中图标 + 标题 + 说明）。
func (a *chat) panelEmpty(iconName, title, body string) {
	ui.Column().Style(s.Width(s.Fill), s.Height(s.Fill), s.Align(s.Center), s.Justify(s.Center), s.Gap(6), s.PaddingTop(36), s.PaddingBottom(36)).Children(func() {
		icon(iconName, 22, s.RGBA(0, 0, 0, 0.35), 1.75)
		ui.Text(title).Style(s.FontSize(13), s.FontWeight(s.Semibold))
		ui.Text(body).Style(s.FontSize(11.5), s.LineHeight(16.0/11.5), s.TextColor(s.RGBA(0, 0, 0, 0.45)), s.TextAlign(s.Center), s.PaddingLeft(12), s.PaddingRight(12))
	})
}

// inlineEmpty 是滚动流内联空态卡（旧 InlineEmpty：白卡描边）。
func inlineEmpty(iconName, title, body string) {
	ui.Column().Style(s.Width(s.Fill), s.Align(s.Center), s.Gap(5), s.Radius(12), s.BorderWidth(1), s.BorderColor(s.RGBA(0, 0, 0, 0.06)), s.Background(s.Hex("#FFFFFF")), s.PaddingTop(22), s.PaddingBottom(22), s.PaddingLeft(14), s.PaddingRight(14)).Children(func() {
		icon(iconName, 20, s.RGBA(0, 0, 0, 0.35), 1.75)
		ui.Text(title).Style(s.FontSize(12.5), s.FontWeight(s.Semibold))
		ui.Text(body).Style(s.FontSize(11.5), s.LineHeight(16.0/11.5), s.TextColor(s.RGBA(0, 0, 0, 0.45)), s.TextAlign(s.Center))
	})
}

// panelHome 是工作台：当前会话概览（头像/状态/会话信息/动作）+ 交付物空态。
func (a *chat) panelHome() {
	sess := a.curPeek()
	ui.ScrollView().Style(s.Grow(1), s.Width(s.Fill)).Children(func() {
		ui.Column().Style(s.Width(s.Fill), s.PaddingLeft(16), s.PaddingRight(16), s.PaddingBottom(26), s.Gap(10)).Children(func() {
			if sess == nil {
				inlineEmpty("plug", "还没有助理", "先创建一个，然后开始")
				return
			}
			ui.Column().Style(s.Align(s.Center), s.Width(s.Fill), s.PaddingTop(8)).Children(func() {
				avatarSeedDyn(func() string { return sess.avatarSeed() }, 72)
				ui.Text(func() string { return sess.displayName() }).Style(s.FontSize(16), s.FontWeight(s.Semibold), s.PaddingTop(8))
				ui.Text(func() string {
					if sess.busy.Get() {
						return "工作中"
					}
					if a.connecting.Get() && a.connectingIdx == a.curIdx() {
						return "正在连接…"
					}
					if sess.client != nil {
						return "空闲"
					}
					return "离线"
				}).Style(s.FontSize(12.5), s.TextColor(s.RGBA(0, 0, 0, 0.5)), s.PaddingTop(2))
			})
			// 会话信息卡：规格、目录、会话标识（全是进程内真值）。
			ui.Column().Style(s.Width(s.Fill), s.Gap(8), s.Radius(12), s.BorderWidth(1), s.BorderColor(s.RGBA(0, 0, 0, 0.06)), s.Background(s.Hex("#FFFFFF")), s.Padding(14)).Children(func() {
				a.infoRow("Agent", sess.spec.Name+" · "+sess.spec.Command)
				a.infoRow("工作目录", sess.cwd)
				ui.Text(func() string {
					if sess.client != nil {
						if id := sess.client.SessionID(); id != "" {
							return "会话 " + id
						}
					}
					return "会话 未建立"
				}).Style(s.FontSize(12), s.TextColor(s.Hex(mutedHex)), s.MaxLines(1))
			})
			ui.Row().Style(s.Gap(8)).Children(func() {
				primaryTextButton("新建会话", func() { a.newSession() })
				ui.Button("重连").Style(s.Height(40), s.PaddingLeft(16), s.PaddingRight(16), s.Radius(999), s.Background(s.Hex("#EBEBEC")), s.TextColor(s.Hex(foregroundHex)), s.FontSize(15.5), s.FontWeight(s.Medium), s.BorderWidth(0), s.Hover(s.Background(s.Hex("#E1E1E2")))).OnClick(func() { a.reconnect() })
				ui.Show(sess.busy, func() {
					ui.Button("停止").Style(s.Height(40), s.PaddingLeft(16), s.PaddingRight(16), s.Radius(999), s.Background(s.Hex(dangerHex)), s.TextColor(s.Hex("#FFFFFF")), s.FontSize(15.5), s.FontWeight(s.Medium), s.BorderWidth(0)).OnClick(func() { a.stop() })
				})
			})
			ui.Text("交付物").Style(s.FontSize(11), s.FontWeight(s.Semibold), s.TextColor(s.RGBA(0, 0, 0, 0.45)), s.PaddingTop(4))
			inlineEmpty("file-text", "暂无交付物", "Agent 的工作发生在它自己的进程里，改动留在工作目录中；这里不代为收录文件或预览链接。")
		})
	})
}

func (a *chat) infoRow(label, value string) {
	ui.Column().Style(s.Gap(2)).Children(func() {
		ui.Text(label).Style(s.FontSize(11), s.FontWeight(s.Semibold), s.TextColor(s.RGBA(0, 0, 0, 0.45)))
		ui.Text(value).Style(s.FontSize(13.5), s.TextColor(s.Hex(foregroundHex)), s.MaxLines(2))
	})
}

// panelTasks 是任务页：本会话轮次列表（用户消息行即任务行，点击进详情层）。
func (a *chat) panelTasks() {
	sess := a.curPeek()
	ui.ScrollView().Style(s.Grow(1), s.Width(s.Fill)).Children(func() {
		ui.Column().Style(s.Width(s.Fill), s.PaddingLeft(16), s.PaddingRight(16), s.PaddingBottom(26), s.Gap(8)).Children(func() {
			ui.Show(func() bool {
				if sess == nil {
					return true
				}
				for _, m := range sess.msgs.Get() {
					if m.kind == msgUser {
						return false
					}
				}
				return true
			}, func() {
				inlineEmpty("list-checks", "还没有任务", "发出的消息会出现在这里，点开看它与回复。")
			}, func() {
				ui.For(func() []int {
					idxs := []int{}
					if sess == nil {
						return idxs
					}
					for i, m := range sess.msgs.Get() {
						if m.kind == msgUser {
							idxs = append(idxs, i)
						}
					}
					return idxs
				}, func(i int) int { return i }, func(i int) {
					m := sess.msgs.Peek()[i]
					a.taskRow(sess, m, i)
				})
			})
		})
	})
}

func (a *chat) taskRow(sess *session, m *message, idxInStream int) {
	ui.Button("").Label("任务详情").Style(s.Width(s.Fill), s.PaddingLeft(12), s.PaddingRight(12), s.PaddingTop(10), s.PaddingBottom(10), s.Radius(12), s.Background(s.Hex("#FFFFFF")), s.BorderWidth(1), s.BorderColor(s.RGBA(0, 0, 0, 0.06)), s.Align(s.Center), s.Justify(s.Start), s.Hover(s.Background(s.Hex("#F5F5F5"))), s.Cursor(s.CursorPointer)).OnClick(func() {
		a.panelDetail.Set(m)
	}).Children(func() {
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Align(s.Start), s.Gap(3)).Children(func() {
			ui.Text(firstLine(m.text.Peek())).Style(s.FontSize(13.5), s.FontWeight(s.Medium), s.TextColor(s.Hex(foregroundHex)), s.MaxLines(2))
			ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
				ui.Text(msgTime(m.at)).Style(s.FontSize(11.5), s.TextColor(s.RGBA(0, 0, 0, 0.45)))
				ui.Text(func() string {
					if sess.busy.Get() && m == lastUserMsg(sess) {
						return "进行中"
					}
					return "已完成"
				}).Style(s.FontSize(11.5), s.TextColor(s.RGBA(0, 0, 0, 0.45)))
			})
		})
	})
}

func lastUserMsg(sess *session) *message {
	ms := sess.msgs.Peek()
	for i := len(ms) - 1; i >= 0; i-- {
		if ms[i].kind == msgUser {
			return ms[i]
		}
	}
	return nil
}

// panelTaskDetail 是任务详情层：来的消息与紧随其后的助理回复（绑定读，换详情即时跟随）。
func (a *chat) panelTaskDetail() {
	sess := a.curPeek()
	ui.ScrollView().Style(s.Grow(1), s.Width(s.Fill)).Children(func() {
		ui.Column().Style(s.Width(s.Fill), s.PaddingLeft(16), s.PaddingRight(16), s.PaddingBottom(26), s.Gap(10)).Children(func() {
			ui.Show(func() bool { return a.panelDetail.Get() == nil || sess == nil }, func() {
				inlineEmpty("list-checks", "任务不存在", "这条轮次已不在当前会话里。")
			}, func() {
				ui.Text("发出").Style(s.FontSize(11), s.FontWeight(s.Semibold), s.TextColor(s.RGBA(0, 0, 0, 0.45)))
				ui.Box().Style(s.Width(s.Fill), s.Radius(12), s.Background(s.Hex("#FFFFFF")), s.BorderWidth(1), s.BorderColor(s.RGBA(0, 0, 0, 0.06)), s.Padding(12)).Children(func() {
					ui.Text(func() string {
						if m := a.panelDetail.Get(); m != nil {
							return m.text.Get()
						}
						return ""
					}).Selectable().Style(s.FontSize(13.5), s.LineHeight(20.0/13.5), s.TextColor(s.Hex(foregroundHex)))
				})
				ui.Text(func() string {
					if m := a.panelDetail.Get(); m != nil {
						return msgTime(m.at)
					}
					return ""
				}).Style(s.FontSize(11.5), s.TextColor(s.RGBA(0, 0, 0, 0.45)))
				ui.Text("回复").Style(s.FontSize(11), s.FontWeight(s.Semibold), s.TextColor(s.RGBA(0, 0, 0, 0.45)), s.PaddingTop(4))
				ui.Show(func() bool {
					m := a.panelDetail.Get()
					return m == nil || nextBotMsg(sess, m) == nil
				}, func() {
					inlineEmpty("clock", "尚未回复", "Agent 还没有产出内容。")
				}, func() {
					ui.Box().Style(s.Width(s.Fill), s.Radius(12), s.Background(s.Hex("#FFFFFF")), s.BorderWidth(1), s.BorderColor(s.RGBA(0, 0, 0, 0.06)), s.Padding(12)).Children(func() {
						ui.Text(func() string {
							m := a.panelDetail.Get()
							if m == nil {
								return ""
							}
							if r := nextBotMsg(sess, m); r != nil {
								return r.text.Get()
							}
							return ""
						}).Selectable().Style(s.FontSize(13.5), s.LineHeight(20.0/13.5), s.TextColor(s.Hex(foregroundHex)))
					})
				})
			})
		})
	})
}

func nextBotMsg(sess *session, after *message) *message {
	ms := sess.msgs.Peek()
	for i, m := range ms {
		if m == after {
			for j := i + 1; j < len(ms); j++ {
				if ms[j].kind == msgBot {
					return ms[j]
				}
				if ms[j].kind == msgUser {
					return nil
				}
			}
			return nil
		}
	}
	return nil
}

// panelTabsBar 是底部入口胶囊（旧 Tabs 纯图标档）：白轨、选中灰段、任务红点。
func (a *chat) panelTabsBar() {
	ui.Box().Style(s.Width(s.Fill), s.Background(s.Hex(panelBgHex)), s.PaddingLeft(10), s.PaddingRight(10), s.PaddingTop(4), s.PaddingBottom(8)).Children(func() {
		ui.Row().Style(s.Width(s.Fill), s.Background(s.Hex("#FFFFFF")), s.Radius(999), s.Padding(3), s.Gap(2), s.Shadow(s.BoxShadow{X: 0, Y: 2, Blur: 4, Color: s.RGBA(0, 0, 0, 0.04)})).Children(func() {
			for i, tab := range panelTabs {
				idx := i
				ui.Button("").Label(tab.title).Style(s.Grow(1), s.Height(36), s.Padding(0), s.Radius(999), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center), s.Cursor(s.CursorPointer),
					s.Hover(s.Background(s.RGBA(0, 0, 0, 0.06))),
					s.Dynamic(func() s.Attr {
						bg := s.RGBA(0, 0, 0, 0)
						if a.panelPage.Get() == idx && a.panelDetail.Get() == nil {
							bg = s.Hex("#EBEBEC")
						}
						return s.Background(bg)
					})).OnClick(func() {
					a.panelPage.Set(idx)
					a.panelDetail.Set(nil)
				}).Children(func() {
					ui.Box().Style(s.Position(s.Relative), s.Width(20), s.Height(20), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
						iconDyn(tab.icon, 20, func() s.Color {
							if a.panelPage.Get() == idx {
								return s.Hex(foregroundHex)
							}
							return s.Hex(mutedHex)
						}, 1.75)
						if idx == 1 {
							ui.Show(func() bool {
								sess := a.cur()
								return sess != nil && sess.busy.Get()
							}, func() {
								ui.Box().Style(s.Position(s.Absolute), s.Top(-2), s.Right(-2), s.Width(7), s.Height(7), s.Radius(999), s.Background(s.Hex(dangerHex)))
							})
						}
					})
				})
			}
		})
	})
}

// panelResizeHandle 是左缘 10 热区（向左拖变宽，旧同款）：竖条悬停/拖动加深。
func (a *chat) panelResizeHandle() {
	a.watchResizeP()
	ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Bottom(0), s.Width(10), s.Align(s.Start), s.Justify(s.Center), s.Cursor(s.CursorResizeColumn),
		s.Dynamic(func() s.Attr {
			if a.panelDragging.Get() {
				return s.Background(s.RGBA(0, 0, 0, 0.08))
			}
			if a.panelHover.Get() {
				return s.Background(s.RGBA(0, 0, 0, 0.04))
			}
			return s.Background(s.RGBA(0, 0, 0, 0))
		})).
		OnHover(func(in bool) { a.panelHover.Set(in) }).
		Draggable(a.panelOff, ui.DraggableOptions{
			Axis:     s.Horizontal,
			Shown:    a.panelShown,
			Dragging: a.panelDragging,
			Snap:     func(ui.Point) ui.Point { return ui.Point{} },
		}).Children(func() {
		ui.Box().Style(s.Width(3), s.Radius(999), s.Dynamic(func() s.Attr {
			h := float32(32)
			c := s.RGBA(0, 0, 0, 0.12)
			if a.panelDragging.Get() {
				h, c = 48, s.RGBA(0, 0, 0, 0.38)
			} else if a.panelHover.Get() {
				c = s.RGBA(0, 0, 0, 0.24)
			}
			return s.Of(s.Height(h), s.Background(c))
		}))
	})
}

func (a *chat) watchResizeP() {
	ui.Watch(func() bool { return a.panelDragging.Get() }, func(on, was bool) {
		a.panelDragOn = on
		if on {
			a.panelDragW = a.panelW.Peek()
		} else if was {
			a.savePanelWidth()
		}
	})
	ui.Watch(func() ui.Point { return a.panelShown.Get() }, func(p, _ ui.Point) {
		if !a.panelDragOn {
			return
		}
		a.panelW.Set(clampPanelW(a.panelDragW - p.X))
	})
}
