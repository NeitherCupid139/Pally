package main

// [INPUT]: 依赖 mygo 的 ui/style 与 theme.go 的令牌；数据为各本机 Agent（pi/opencode）会话（进程内信号，切换即换会话）
// [OUTPUT]: 提供 sidebar 复刻：52 高顶行（搜索/新建图标钮）、空间标题行（图标瓦片/名称/计数/省略号）、会话行（64 头像/名+时间/预览/未读点）、底栏（账户钮/空间切换条/留位）、右缘拖拽调宽
// [POS]: 获得旧 Sidebar 的骨架、间距与状态色；点头切换 Agent 并连接，改宽夹取 220–500（旧同款区间）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
//
// Sidebar —— 会话列表（对照旧 NSH Sidebar 复刻，git 01801b04）。
//
// 布局事实：宽默认 300（220–500 可拖）、底色纯色档 #FAFAF9、右侧 1px
// rgba(0,0,0,0.06) 描边；顶行 52 高（与隐藏标题栏同高），左拖拽空白、
// 右搜索(variant2/md)/新建(variant0/md) 两枚 36 图标钮；空间标题行（22 瓦片
// 图标 13、名 14/600/-0.15、裸计数 12/500、省略号幽灵钮，内边距 14/10/2/6）；
// 行：圆角 15、内边距左 4 右 12 纵 2、间距 12，64 头像，16 名（未读 600）/
// 时间 13 右对齐、预览 14.5（干活 #2F6BEA / 未读 0.7 / 常态 0.45）；
// 底栏：账户圆钮 + 空间切换条 + 右侧留位。桌面隐藏标题栏时顶行即窗口拖拽区。

import (
	"os"
	"path/filepath"
	"strconv"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

const (
	sidebarMinW = 220.0
	sidebarMaxW = 500.0
)

func clampSidebarW(v float32) float32 {
	if v < sidebarMinW {
		return sidebarMinW
	}
	if v > sidebarMaxW {
		return sidebarMaxW
	}
	return v
}

// previewOf 取会话最后一行预览（旧 lastPreview 同款取向：跳过系统行与分隔线）。
func previewOf(sess *session) string {
	ms := sess.msgs.Get()
	for i := len(ms) - 1; i >= 0; i-- {
		m := ms[i]
		if m.kind == msgDay || m.kind == msgSystem {
			continue
		}
		if m.mine {
			return "你：" + m.text.Get()
		}
		t := m.text.Get()
		if t == "" {
			return "正在干活…"
		}
		return firstLine(t)
	}
	return "新对话"
}

func firstLine(t string) string {
	for i, r := range t {
		if r == '\n' {
			return t[:i]
		}
	}
	return t
}

func (a *chat) sidebar() {
	ui.Column().Style(s.Width(func() float32 { return a.sideW.Get() }), s.Height(s.Fill), s.Background(s.Hex(sidebarSolidHex)), s.BorderWidth(0, 1, 0, 0), s.BorderColor(s.RGBA(0, 0, 0, 0.06)), s.Position(s.Relative)).Children(func() {
		// 顶行：52 高，左拖拽空白，右搜索/新建（图标键与旧 StyledButton iconOnly 同尺寸同变体）。
		ui.Row().Style(s.Height(52), s.Align(s.Center), s.PaddingLeft(20), s.PaddingRight(12), s.Gap(8)).Children(func() {
			ui.Box().Style(s.Grow(1))
			iconButton("search", 2, btnMd, "搜索", func() { a.pal.Open.Set(true) })
			iconButton("plus", 0, btnMd, "新建助理或群组", a.newSession)
		})
		// 空间标题行：瓦片图标 + 名称 + 裸计数，右侧省略号（无空间编辑面，只画形不挂假动作）。
		ui.Row().Style(s.Align(s.Center), s.Justify(s.SpaceBetween), s.Gap(8), s.PaddingLeft(14), s.PaddingRight(10), s.PaddingTop(2), s.PaddingBottom(6)).Children(func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(8), s.MinWidth(0)).Children(func() {
				ui.Box().Style(s.Width(22), s.Height(22), s.Radius(7), s.Background(s.RGBA(0, 0, 0, 0.055)), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
					icon("house", 13, s.Hex("#2F6BEA"), 2.2)
				})
				ui.Text("本机 Agent").Style(s.FontSize(14), s.FontWeight(s.Semibold), s.LetterSpacing(-0.15), s.TextColor(s.Hex("#141414")))
				ui.Text(func() string {
					n := len(a.sessions)
					if n == 0 {
						return ""
					}
					return strconv.Itoa(n)
				}).Style(s.FontSize(12), s.FontWeight(s.Medium), s.TextColor(s.RGBA(0, 0, 0, 0.36)))
			})
			icon("ellipsis", 14, s.RGBA(0, 0, 0, 0.7), 1.75)
		})
		// 会话滚动区：内边距 4/6/4、底 88、行距 1（旧 ScrollShadow contentStyle 同值）。
		ui.Column().Style(s.Grow(1), s.MinHeight(0), s.PaddingLeft(4), s.PaddingRight(6), s.PaddingTop(4), s.PaddingBottom(88), s.Gap(1)).Children(func() {
			ui.Show(func() bool { return len(a.sessions) == 0 }, func() {
				ui.Column().Style(s.Align(s.Center), s.Gap(8), s.PaddingLeft(18), s.PaddingRight(18), s.PaddingTop(28), s.PaddingBottom(28)).Children(func() {
					ui.Text("还没有助理").Style(s.FontSize(13.5), s.FontWeight(s.Semibold), s.TextColor(s.RGBA(0, 0, 0, 0.65)))
					ui.Text("先创建一个，然后开始").Style(s.FontSize(12), s.LineHeight(17.0/12), s.TextColor(s.RGBA(0, 0, 0, 0.42)))
				})
			}, func() {
				// 置顶区：三列网格（旧同款；格内 64 头像 + 居中名，悬停出 ⋯）。
				ui.For(a.pinChunks, func(chunk []int) string { return itoaList(chunk) }, func(chunk []int) {
					ui.Row().Style(s.Width(s.Fill)).Children(func() {
						for _, idx := range chunk {
							a.pinnedCell(a.sessions[idx], idx)
						}
						for i := len(chunk); i < 3; i++ {
							ui.Box().Style(s.Grow(1))
						}
					})
				})
				// 置顶区与列表之间的分隔线（旧同款，仅两段都在时出现）。
				ui.Show(func() bool { return len(a.pinChunks.Get()) > 0 && len(a.rows.Get()) > 0 }, func() {
					ui.Box().Style(s.Height(1), s.Background(s.RGBA(0, 0, 0, 0.05)), s.MarginLeft(12), s.MarginRight(12), s.MarginBottom(4))
				})
				ui.For(a.rowsSig(), func(idx int) int { return idx }, func(idx int) {
					a.botRowView(a.sessions[idx], idx)
				})
			})
		})
		a.bottomBar()
		a.resizeHandle()
	})
}

func itoaList(chunk []int) string {
	s := ""
	for _, i := range chunk {
		s += strconv.Itoa(i) + ","
	}
	return s
}

// rowsSig 是普通列表的会话下标（置顶态变化时由 refreshRows 换表）。
func (a *chat) rowsSig() *ui.Signal[[]int] { return a.rows }

func (a *chat) bottomBar() {
	// 底栏（旧同款三段）：左账户圆钮（点开账户菜单）、中空间切换条（单空间恒选中）、右 32 留位。
	ui.Row().Style(s.Align(s.Center), s.Justify(s.SpaceBetween), s.Gap(6), s.PaddingLeft(8), s.PaddingRight(8), s.PaddingTop(4), s.PaddingBottom(14)).Children(func() {
		btn := ui.Button("").Label("账户菜单").Style(s.Width(32), s.Height(32), s.Radius(999), s.Padding(0), s.Background(s.RGBA(0, 0, 0, 0)), s.Hover(s.Background(s.Hex("#EBEBEC"))), s.Align(s.Center), s.Justify(s.Center)).OnClick(func() { a.accountOpen.Set(!a.accountOpen.Peek()) }).Children(func() {
			ui.Box().Style(s.Width(32), s.Height(32), s.Radius(999), s.Background(s.RGBA(0, 0, 0, 0.05)), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
				ui.Text("P").Style(s.FontSize(12), s.FontWeight(s.Medium), s.TextColor(s.RGBA(0, 0, 0, 0.55)))
			})
		})
		ui.Popover(btn, a.accountOpen, func(panel ui.Element) {
			a.accountMenu(panel)
		}, ui.Placement{Side: ui.SideTop, Align: s.Center, Offset: 4})
		// 空间切换条：单空间时恒显示为选中胶囊（图标 + 名称），底 3 内边距、999 圆角。
		ui.Row().Style(s.Align(s.Center), s.Gap(2), s.Padding(3), s.Radius(999), s.Background(s.RGBA(0, 0, 0, 0.05))).Children(func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(5), s.Height(28), s.PaddingLeft(10), s.PaddingRight(10), s.Radius(999), s.Background(s.Hex("#FFFFFF")), s.Shadow(s.BoxShadow{X: 0, Y: 1, Blur: 3, Color: s.RGBA(0, 0, 0, 0.08)})).Children(func() {
				icon("house", 14, s.Hex("#2F6BEA"), 2.2)
				ui.Text("本机 Agent").Style(s.FontSize(12.5), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#141414")))
			})
		})
		// 右侧「连接手机」在 ACP 本机模型里不存在，留 32 空位保持切换条居中，不挂假按钮。
		ui.Box().Style(s.Width(32), s.Height(32))
	})
}

// resizeHandle 是右缘 10 热区 + 3 竖条（旧同款）：拖动改宽夹取 220–500。
func (a *chat) resizeHandle() {
	a.watchResize()
	ui.Box().Style(s.Position(s.Absolute), s.Top(0), s.Bottom(0), s.Right(0), s.Width(10), s.Align(s.End), s.Justify(s.Center), s.Cursor(s.CursorResizeColumn),
		s.Dynamic(func() s.Attr {
			if a.sideDragging.Get() {
				return s.Background(s.RGBA(0, 0, 0, 0.08))
			}
			if a.sideHover.Get() {
				return s.Background(s.RGBA(0, 0, 0, 0.04))
			}
			return s.Background(s.RGBA(0, 0, 0, 0))
		})).
		OnHover(func(in bool) { a.sideHover.Set(in) }).
		Draggable(a.sideOff, ui.DraggableOptions{
			Axis:     s.Horizontal,
			Shown:    a.sideShown,
			Dragging: a.sideDragging,
			Snap:     func(ui.Point) ui.Point { return ui.Point{} },
		}).Children(func() {
		ui.Box().Style(s.Width(3), s.Radius(999), s.Dynamic(func() s.Attr {
			h := float32(32)
			c := s.RGBA(0, 0, 0, 0.12)
			if a.sideDragging.Get() {
				h, c = 48, s.RGBA(0, 0, 0, 0.38)
			} else if a.sideHover.Get() {
				c = s.RGBA(0, 0, 0, 0.24)
			}
			return s.Of(s.Height(h), s.Background(c))
		}))
	})
}

// watchResize 把拖拽位移译成侧栏宽：拖时实时跟手（Shown），松手后归位（Snap 到 0，Shown 归位段忽略）；松手落盘。
func (a *chat) watchResize() {
	ui.Watch(func() bool { return a.sideDragging.Get() }, func(on, was bool) {
		a.draggingOn = on
		if on {
			a.dragStartW = a.sideW.Peek()
		} else if was {
			a.saveSidebarWidth()
		}
	})
	ui.Watch(func() ui.Point { return a.sideShown.Get() }, func(p, _ ui.Point) {
		if !a.draggingOn {
			return
		}
		a.sideW.Set(clampSidebarW(a.dragStartW + p.X))
	})
}

// sidebarWidthFile 是调宽落盘点（用户配置目录下 Pally/sidebar-width；旧版同语义键 pally.sidebar_width）。
func sidebarWidthFile() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		return ""
	}
	return filepath.Join(dir, "Pally", "sidebar-width")
}

func loadSidebarWidth() float32 {
	p := sidebarWidthFile()
	if p == "" {
		return 300
	}
	b, err := os.ReadFile(p)
	if err != nil {
		return 300
	}
	v, err := strconv.ParseFloat(string(b), 32)
	if err != nil {
		return 300
	}
	return clampSidebarW(float32(v))
}

func (a *chat) saveSidebarWidth() {
	p := sidebarWidthFile()
	if p == "" {
		return
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return
	}
	_ = os.WriteFile(p, []byte(strconv.FormatFloat(float64(a.sideW.Peek()), 'f', -1, 32)), 0o644)
}

func (a *chat) botRowView(sess *session, idx int) {
	// 行底：选中 rgba(0,0,0,0.055)、悬停 0.035（旧 hover/active 同档；选中悬停 0.075 差异不另开分支）。
	ui.Row().Style(s.Align(s.Center), s.Radius(15), s.PaddingLeft(4), s.PaddingRight(12), s.PaddingTop(2), s.PaddingBottom(2), s.Position(s.Relative),
		s.Hover(s.Background(s.RGBA(0, 0, 0, 0.035))),
		s.Dynamic(func() s.Attr {
			if a.agent.Get() == idx {
				return s.Background(s.RGBA(0, 0, 0, 0.055))
			}
			return s.Background(s.RGBA(0, 0, 0, 0))
		})).OnHover(func(in bool) { sess.hover.Set(in) }).Children(func() {
		// 主区是整行按钮（点头切换），⋯ 菜单钮独立在右缘浮层，不触发切换。
		ui.Button("").Label(func() string { return sess.displayName() }).Style(s.Grow(1), s.MinWidth(0), s.NoShrink(false), s.Padding(0), s.Background(s.RGBA(0, 0, 0, 0)), s.BorderWidth(0), s.Radius(15), s.Align(s.Center), s.Justify(s.Start), s.Cursor(s.CursorPointer), s.Hover(s.Background(s.RGBA(0, 0, 0, 0)))).OnClick(func() { a.selectAgent(idx) }).Children(func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(12), s.Width(s.Fill)).Children(func() {
				// 头像 64 + 未读点叠在右上角（14、offset -2、2.5 描边圈底色）。
				ui.Box().Style(s.Position(s.Relative), s.Width(64), s.Height(64)).Children(func() {
					avatarSeedDyn(func() string { return sess.avatarSeed() }, 64)
					ui.Show(sess.unread, func() {
						ui.Box().Style(s.Position(s.Absolute), s.Top(-2), s.Right(-2), s.Width(14), s.Height(14), s.Radius(999), s.Background(s.Hex("#2F6BEA")), s.BorderWidth(2.5), s.BorderColor(s.Hex(sidebarSolidHex)))
					})
				})
				ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
					// 名行：名左、时间右（space-between、间距 8）。
					ui.Row().Style(s.Align(s.Center), s.Justify(s.SpaceBetween), s.Gap(8)).Children(func() {
						ui.Text(func() string { return sess.displayName() }).Style(s.FontSize(16), s.LetterSpacing(-0.16), s.Dynamic(func() s.Attr {
							if sess.unread.Get() {
								return s.FontWeight(s.Semibold)
							}
							return s.FontWeight(s.Medium)
						}))
						ui.Text(func() string { return sess.lastStamp() }).Style(s.FontSize(13), s.TextColor(s.RGBA(0, 0, 0, 0.4)))
					})
					// 预览行：干活蓝 / 未读 0.7 / 常态 0.45，距名行 2。
					ui.Text(func() string {
						if sess.busy.Get() {
							return "正在干活…"
						}
						return previewOf(sess)
					}).Style(s.FontSize(14.5), s.PaddingTop(2), s.Dynamic(func() s.Attr {
						if sess.busy.Get() {
							return s.TextColor(s.Hex("#2F6BEA"))
						}
						if sess.unread.Get() {
							return s.TextColor(s.RGBA(0, 0, 0, 0.7))
						}
						return s.TextColor(s.RGBA(0, 0, 0, 0.45))
					}))
				})
			})
		})
		// ⋯ 菜单钮：悬停行时浮在右缘居中（26 圆、白底描边柔影、14 号省略号）。
		ui.Box().Style(s.Position(s.Absolute), s.Right(10), s.Top(0), s.Bottom(0), s.Justify(s.Center)).Children(func() {
			ui.Show(sess.hover, func() {
				a.rowMenuButton(sess, idx, 26)
			})
		})
	})
}

// pinnedCell 是置顶网格一格（旧同款）：64 头像居中、名 12 居中，悬停出 24 圆 ⋯。
func (a *chat) pinnedCell(sess *session, idx int) {
	ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Align(s.Center), s.PaddingTop(12), s.PaddingBottom(10), s.Position(s.Relative)).OnHover(func(in bool) { sess.hover.Set(in) }).Children(func() {
		ui.Button("").Label(func() string { return sess.displayName() }).Style(s.Width(s.Fill), s.Padding(0), s.Background(s.RGBA(0, 0, 0, 0)), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center), s.Cursor(s.CursorPointer), s.Hover(s.Background(s.RGBA(0, 0, 0, 0)))).OnClick(func() { a.selectAgent(idx) }).Children(func() {
			ui.Column().Style(s.Align(s.Center), s.Width(s.Fill)).Children(func() {
				ui.Box().Style(s.Position(s.Relative), s.Width(64), s.Height(64)).Children(func() {
					avatarSeedDyn(func() string { return sess.avatarSeed() }, 64)
					ui.Show(sess.unread, func() {
						ui.Box().Style(s.Position(s.Absolute), s.Top(0), s.Right(-2), s.Width(16), s.Height(16), s.Radius(999), s.Background(s.Hex("#2F6BEA")), s.BorderWidth(3), s.BorderColor(s.Hex(sidebarSolidHex)))
					})
				})
				ui.Row().Style(s.Align(s.Center), s.Justify(s.Center), s.Gap(4), s.PaddingTop(8), s.Width(s.Fill)).Children(func() {
					ui.Text(func() string { return sess.displayName() }).Style(s.FontSize(12), s.MaxLines(1), s.Dynamic(func() s.Attr {
						if sess.unread.Get() {
							return s.Of(s.FontWeight(s.Semibold), s.TextColor(s.Hex("#141414")))
						}
						return s.Of(s.FontWeight(s.Regular), s.TextColor(s.RGBA(0, 0, 0, 0.65)))
					}))
				})
			})
		})
		ui.Box().Style(s.Position(s.Absolute), s.Right(6), s.Top(8)).Children(func() {
			ui.Show(sess.hover, func() {
				a.rowMenuButton(sess, idx, 24)
			})
		})
	})
}

// rowMenuButton 是行尾 ⋯ 菜单钮（原生菜单承载旧 MenuBody 条目）。
func (a *chat) rowMenuButton(sess *session, idx int, size float32) {
	btn := ui.Button("").Label(sess.displayName()+" 的更多操作").Style(s.Width(size), s.Height(size), s.Radius(999), s.Padding(0), s.Background(s.Hex("#FFFFFF")), s.BorderWidth(1), s.BorderColor(s.RGBA(0, 0, 0, 0.12)), s.Shadow(s.BoxShadow{X: 0, Y: 1, Blur: 2, Color: s.RGBA(0, 0, 0, 0.06)}), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#F5F5F5")))).Children(func() {
		icon("ellipsis", 14, s.RGBA(0, 0, 0, 0.7), 1.75)
	})
	btn.PopoverMenuButton(func(m *ui.Menu) { a.buildBotMenu(m, sess, idx) }, ui.PopoverMenuButtonOptions{
		Placement: ui.Placement{Align: s.End, Offset: 4},
		Panel:     menuPanelStyle,
		Item:      s.Of(s.MinHeight(36), s.Padding(6, 8), s.Radius(16)),
		Separator: s.Of(s.Background(s.Hex("#E4E4E7")), s.Margin(4, 12)),
	})
}

const maxPins = 9

func (a *chat) buildBotMenu(m *ui.Menu, sess *session, idx int) {
	m.MaxWidth(180)
	pinned := sess.pinned.Peek()
	unread := sess.unread.Peek()
	pinCount := 0
	for _, other := range a.sessions {
		if other.pinned.Peek() {
			pinCount++
		}
	}
	muted := s.Hex(mutedHex)
	pinLabel := "置顶"
	if pinned {
		pinLabel = "取消置顶"
	}
	m.Item(pinLabel).Icon(menuIcon("pin")).IconColor(muted).Disabled(!pinned && pinCount >= maxPins).OnClick(func() {
		sess.pinned.Set(!pinned)
		a.refreshRows()
	})
	readLabel := "标为未读"
	if unread {
		readLabel = "标为已读"
	}
	m.Item(readLabel).Icon(menuIcon("mail")).IconColor(muted).OnClick(func() {
		sess.unread.Set(!unread)
	})
	m.Item("重命名").Icon(menuIcon("pencil")).IconColor(muted).OnClick(func() { a.openRename(idx) })
	m.Item("导出对话").Icon(menuIcon("copy")).IconColor(muted).OnClick(func() { a.exportTranscript(sess) })
	m.Item("编辑助理资料").Icon(menuIcon("info")).IconColor(muted).OnClick(func() { a.openEdit(idx) })
	m.Separator()
	m.Item("解雇助理").Icon(menuIcon("trash")).IconColor(s.Hex(dangerHex)).Danger().OnClick(func() { a.openDelete(idx) })
}

// exportTranscript 把会话转 markdown 写剪贴板（不落盘、不进对话流），结果以系统行回执。
func (a *chat) exportTranscript(sess *session) {
	ms := sess.msgs.Peek()
	body := ""
	for _, m := range ms {
		if m.kind == msgDay {
			continue
		}
		t := ""
		switch m.kind {
		case msgUser:
			t = "我：" + m.text.Peek()
		case msgSystem:
			t = m.text.Peek()
		default:
			if txt := m.text.Peek(); txt != "" {
				t = sess.displayName() + "：" + txt
			}
		}
		if t != "" {
			body += t + "\n\n"
		}
	}
	if body == "" {
		a.appendSys(sess, "还没有消息可导出")
		return
	}
	md := "# 与 " + sess.displayName() + " 的对话\n\n" + body
	if err := writeClipboard(md); err != nil {
		a.appendSys(sess, "导出失败: "+err.Error())
		return
	}
	a.appendSys(sess, "已导出对话到剪贴板")
}

// accountMenu 是底栏账户浮层（旧 MenuBody 账户卡的本机适配）：头卡显示当前会话与状态，条目全是实动作。
func (a *chat) accountMenu(panel ui.Element) {
	panel.Style(s.Width(func() float32 {
		w := a.sideW.Get() - 16
		if w < 204 {
			w = 204
		}
		return w
	}), s.Radius(20), s.Background(s.Hex("#FFFFFF")), s.Shadow(
		s.BoxShadow{X: 0, Y: 2, Blur: 8, Color: s.RGBA(0, 0, 0, 0.06)},
		s.BoxShadow{X: 0, Y: -6, Blur: 12, Color: s.RGBA(0, 0, 0, 0.03)},
		s.BoxShadow{X: 0, Y: 14, Blur: 28, Color: s.RGBA(0, 0, 0, 0.08)},
	), s.Padding(4))
	panel.Children(func() {
		ui.Column().Style(s.Gap(8), s.PaddingTop(4), s.PaddingBottom(10)).Children(func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(8), s.PaddingLeft(8), s.PaddingRight(8), s.PaddingTop(2), s.PaddingBottom(2)).Children(func() {
				ui.Box().Style(s.Width(34), s.Height(34), s.Radius(999), s.Background(s.RGBA(0, 0, 0, 0.05)), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
					ui.Text("P").Style(s.FontSize(12), s.FontWeight(s.Medium), s.TextColor(s.RGBA(0, 0, 0, 0.55)))
				})
				ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
					ui.Text("Pally").Style(s.FontSize(14.5), s.FontWeight(s.Semibold), s.TextColor(s.Hex(foregroundHex)))
					ui.Text(a.status).Style(s.FontSize(12), s.TextColor(s.Hex(mutedHex)))
				})
			})
			// 当前会话卡（旧套餐卡同位）：会话名与目录，右钮直接重连。
			ui.Box().Style(s.MarginLeft(8), s.MarginRight(8), s.Radius(14), s.Background(s.Hex("#EBEBEC")), s.Padding(10)).Children(func() {
				ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
					ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(2)).Children(func() {
						ui.Text(func() string { return "当前会话 · " + a.agentName() }).Style(s.FontSize(13.5), s.FontWeight(s.Semibold), s.TextColor(s.Hex(foregroundHex)))
						ui.Text(func() string {
							if sess := a.cur(); sess != nil {
								return sess.cwd
							}
							return "本机 Agent"
						}).Style(s.FontSize(12), s.TextColor(s.Hex(mutedHex)), s.MaxLines(2))
					})
					ui.Button("重连").Label("重连当前 Agent").Style(s.Height(32), s.PaddingLeft(12), s.PaddingRight(12), s.Radius(999), s.Background(s.Hex(accentHex)), s.TextColor(s.Hex(accentFgHex)), s.FontSize(14), s.FontWeight(s.Medium), s.BorderWidth(0), s.Hover(s.Background(s.Hex(accentHoverHex)))).OnClick(func() {
						a.accountOpen.Set(false)
						a.reconnect()
					})
				})
			})
		})
		menuRow("info", "编辑当前助理资料", false, func() {
			a.accountOpen.Set(false)
			a.openEdit(a.curIdx())
		})
		menuSeparator()
		menuRow("rotate-ccw", "重连当前 Agent", false, func() {
			a.accountOpen.Set(false)
			a.reconnect()
		})
		menuRow("plus", "新建会话", false, func() {
			a.accountOpen.Set(false)
			a.newSession()
		})
	})
}

// menuRow 是 MenuBody 条行（36 高、圆角 16、悬停灰底、图标 16 宽槽）。
func menuRow(iconName, label string, danger bool, onClick func()) {
	fg := s.Hex(foregroundHex)
	ic := s.Hex(mutedHex)
	if danger {
		fg = s.Hex(dangerHex)
		ic = s.Hex(dangerHex)
	}
	ui.Button("").Label(label).Style(s.Width(s.Fill), s.MinHeight(36), s.PaddingLeft(8), s.PaddingRight(8), s.PaddingTop(6), s.PaddingBottom(6), s.Radius(16), s.Background(s.RGBA(0, 0, 0, 0)), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Start), s.Hover(s.Background(s.Hex("#EBEBEC")))).OnClick(onClick).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(12), s.Width(s.Fill)).Children(func() {
			ui.Box().Style(s.Width(16), s.Align(s.Center)).Children(func() {
				icon(iconName, 16, ic, 1.75)
			})
			ui.Text(label).Style(s.FontSize(14), s.TextColor(fg))
		})
	})
}

func menuSeparator() {
	ui.Box().Style(s.Height(1), s.Background(s.Hex("#E4E4E7")), s.MarginTop(4), s.MarginBottom(4), s.MarginLeft(9), s.MarginRight(9))
}

// lastStamp 是最后一行的时间戳（旧行尾时间同源 msgTime，12 小时制）。
func (sess *session) lastStamp() string {
	ms := sess.msgs.Get()
	for i := len(ms) - 1; i >= 0; i-- {
		if ms[i].kind == msgDay {
			continue
		}
		return msgTime(ms[i].at)
	}
	return ""
}
