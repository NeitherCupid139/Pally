package kit

// [INPUT]: 规格对照旧 kit-navigation.tsx（Tabs/Breadcrumbs/Pagination/Link/Disclosure/Accordion/MenuBody/Dropdown）
// [OUTPUT]: 提供导航族：Tabs、Breadcrumbs、Pagination、Link、Disclosure、Accordion、MenuBody 与 Dropdown
// [POS]: gallery/kit 的导航族
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// TabsOpts 是 Tabs 的可选项。
type TabsOpts struct {
	Size   string // sm/md
	Icons  []string
	Badges []bool
}

// Tabs 复刻旧 Tabs：轨道 p4 圆角 20、等宽段 h32、选中白胶囊加 surface 影。
func Tabs(tabs []string, active *ui.Signal[int], o TabsOpts) {
	segH := float32(32)
	if o.Size == "sm" {
		segH = 28
	}
	ui.Row().Style(s.Background(DefaultBg), s.Radius(20), s.Padding(4), s.Gap(2), s.Width(s.Fill)).Children(func() {
		for i, label := range tabs {
			idx := i
			ui.Button("").Label(label).Style(s.Grow(1), s.Height(segH), s.PaddingLeft(16), s.PaddingRight(16), s.Radius(16), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center), s.Cursor(s.CursorPointer),
				s.Dynamic(func() s.Attr {
					if active.Get() == idx {
						return s.Of(s.Background(Surface), s.Shadow(ShadowSurface))
					}
					return s.Background(transparent)
				})).OnClick(func() { active.Set(idx) }).Children(func() {
				ui.Box().Style(s.Position(s.Relative)).Children(func() {
					ui.Row().Style(s.Align(s.Center), s.Gap(6), s.Justify(s.Center)).Children(func() {
						if idx < len(o.Icons) && o.Icons[idx] != "" {
							IconDyn(o.Icons[idx], 16, func() s.Color {
								if active.Get() == idx {
									return Foreground()
								}
								return Muted()
							}, 1.75)
						}
						ui.Text(label).Style(s.FontSize(14), s.FontWeight(s.Medium), s.Dynamic(func() s.Attr {
							if active.Get() == idx {
								return s.TextColor(Foreground)
							}
							return s.TextColor(Muted)
						}))
					})
					if idx < len(o.Badges) && o.Badges[idx] {
						ui.Box().Style(s.Position(s.Absolute), s.Top(-2), s.Right(-4), s.Width(7), s.Height(7), s.Radius(999), s.Background(Danger))
					}
				})
			})
		}
	})
}

// Breadcrumbs 是层级路径（muted 14、chevron 分隔、末项前景）。
func Breadcrumbs(items []string, onPress func(index int)) {
	ui.Row().Style(s.Align(s.Center), s.Gap(6)).Children(func() {
		for i, label := range items {
			idx := i
			last := idx == len(items)-1
			if last {
				ui.Text(label).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(Foreground))
			} else {
				ui.Button("").Label(label).Style(s.Padding(0), s.Background(transparent), s.BorderWidth(0), s.Hover(s.Background(s.RGBA(0, 0, 0, 0)))).OnClick(func() {
					if onPress != nil {
						onPress(idx)
					}
				}).Children(func() {
					ui.Text(label).Style(s.FontSize(14), s.TextColor(Muted))
				})
				IconDyn("chevron-right", 12, Muted, 1.75)
			}
		}
	})
}

// Pagination 是分页（旧同款：圆钮页码 1..5 + 省略 + 末页，尺寸三档，下方页码caption）。
// page 为 0-based 当前页信号。
func Pagination(page *ui.Signal[int], total int, size string) {
	if total < 1 {
		total = 1
	}
	box := float32(32)
	font := float32(14)
	px := float32(10)
	if size == "sm" {
		box, font, px = 28, 12, 8
	}
	if size == "lg" {
		box, font, px = 36, 16, 12
	}
	circle := func(num int) {
		ui.Button("").Label(itoa(num+1)).Style(s.Width(box), s.Height(box), s.Radius(999), s.Padding(0), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center),
			s.Hover(s.Background(s.Hex("#E1E1E2"))),
			s.Dynamic(func() s.Attr {
				if page.Get() == num {
					return s.Background(DefaultBg)
				}
				return s.Background(transparent)
			})).OnClick(func() { page.Set(num) }).Children(func() {
			ui.Text(itoa(num+1)).Style(s.FontSize(font), s.FontWeight(s.Medium), s.TextColor(Foreground))
		})
	}
	nav := func(iconName string, delta int) {
		ui.Button("").Label(iconName).Style(s.Height(box), s.PaddingLeft(px), s.PaddingRight(px), s.Radius(999), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#E1E1E2"))), s.Dynamic(func() s.Attr {
			dis := (delta < 0 && page.Get() <= 0) || (delta > 0 && page.Get() >= total-1)
			if dis {
				return s.Opacity(0.5)
			}
			return s.Opacity(1)
		})).OnClick(func() {
			n := page.Peek() + delta
			if n >= 0 && n < total {
				page.Set(n)
			}
		}).Children(func() {
			IconDyn(iconName, 16, Foreground, 1.75)
		})
	}
	ui.Column().Style(s.Gap(12), s.Width(448)).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(4)).Children(func() {
			nav("chevron-left", -1)
			shown := 5
			if total < shown {
				shown = total
			}
			for n := 0; n < shown; n++ {
				circle(n)
			}
			if total > 5 {
				ui.Box().Style(s.Width(box), s.Height(box), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
					ui.Text("…").Style(s.FontSize(font), s.TextColor(Muted))
				})
				circle(total - 1)
			}
			nav("chevron-right", 1)
		})
		ui.Text(func() string { return "第 " + itoa(page.Get()+1) + " / " + itoa(total) + " 页" }).Style(s.FontSize(14), s.TextColor(Muted))
	})
}

// Link 是前景色文字链（14/500，可选下划线与首尾图标 11）。
func Link(text string, iconStart, iconEnd string, underline bool, onPress func()) {
	ui.Button("").Label(text).Style(s.PaddingTop(2), s.PaddingBottom(2), s.PaddingLeft(0), s.PaddingRight(0), s.Background(transparent), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Start), s.Hover(s.Background(s.RGBA(0, 0, 0, 0))), s.Cursor(s.CursorPointer)).OnClick(onPress).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(4)).Children(func() {
			if iconStart != "" {
				IconDyn(iconStart, 11, Foreground, 1.75)
			}
			t := ui.Text(text).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(Foreground))
			if underline {
				t.Style(s.Underline(true))
			}
			if iconEnd != "" {
				IconDyn(iconEnd, 11, Foreground, 1.75)
			}
		})
	})
}

// Disclosure 是折叠项（标题 14/500、展开体 14 muted 内边距 8）。
func Disclosure(title, body string, open *ui.Signal[bool]) {
	ui.Column().Children(func() {
		ui.Button("").Label(title).Style(s.Width(s.Fill), s.PaddingTop(12), s.PaddingBottom(12), s.Background(transparent), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Start), s.Cursor(s.CursorPointer), s.Hover(s.Background(s.RGBA(0, 0, 0, 0)))).OnClick(func() { open.Set(!open.Peek()) }).Children(func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(12), s.Width(s.Fill)).Children(func() {
				ui.Text(title).Style(s.Grow(1), s.MinWidth(0), s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(Foreground))
				ui.Show(open, func() {
					IconDyn("chevron-up", 16, Muted, 1.75)
				}, func() {
					IconDyn("chevron-down", 16, Muted, 1.75)
				})
			})
		})
		ui.Show(open, func() {
			ui.Text(body).Style(s.FontSize(14), s.TextColor(Muted), s.Padding(8))
		})
	})
}

// AccordionItem 是折叠组的一项。
type AccordionItem struct {
	Title string
	Body  string
}

// Accordion 是单开折叠组（点开一项收起其他，项间分隔线）。
func Accordion(items []AccordionItem, openIdx *ui.Signal[int]) {
	ui.Column().Children(func() {
		for i, item := range items {
			idx := i
			open := ui.NewMemo(func() bool { return openIdx.Get() == idx })
			_ = open
			ui.Column().Children(func() {
				ui.Button("").Label(item.Title).Style(s.Width(s.Fill), s.PaddingTop(12), s.PaddingBottom(12), s.Background(transparent), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Start), s.Cursor(s.CursorPointer), s.Hover(s.Background(s.RGBA(0, 0, 0, 0)))).OnClick(func() {
					if openIdx.Peek() == idx {
						openIdx.Set(-1)
					} else {
						openIdx.Set(idx)
					}
				}).Children(func() {
					ui.Row().Style(s.Align(s.Center), s.Gap(12), s.Width(s.Fill)).Children(func() {
						ui.Text(item.Title).Style(s.Grow(1), s.MinWidth(0), s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(Foreground))
						ui.Show(func() bool { return openIdx.Get() == idx }, func() {
							IconDyn("chevron-up", 16, Muted, 1.75)
						}, func() {
							IconDyn("chevron-down", 16, Muted, 1.75)
						})
					})
				})
				ui.Show(func() bool { return openIdx.Get() == idx }, func() {
					ui.Text(item.Body).Style(s.FontSize(14), s.TextColor(Muted), s.Padding(8))
				})
				if idx < len(items)-1 {
					ui.Box().Style(s.Height(1), s.Background(SeparatorC), s.Width(s.Fill))
				}
			})
		}
	})
}

// MenuEntry 是 MenuBody 条目（separator 时只画线）。
type MenuEntry struct {
	Label     string
	Icon      string
	Danger    bool
	Disabled  bool
	Separator bool
	Checked   bool
}

// MenuBody 是菜单卡（白底圆角 20、内边距 4；行 36 高圆角 16、悬停 default 底）。
func MenuBody(items []MenuEntry, width float32, picked string, onPick func(label string), header func()) {
	if width == 0 {
		width = 224
	}
	ui.Column().Style(s.Width(width), s.Radius(20), s.Background(Surface), s.Shadow(ShadowOverlay), s.Padding(4)).Children(func() {
		if header != nil {
			header()
		}
		for _, item := range items {
			it := item
			if it.Separator {
				ui.Box().Style(s.Height(1), s.Background(SeparatorC), s.MarginTop(4), s.MarginBottom(4), s.MarginLeft(9), s.MarginRight(9), s.Width(0))
				continue
			}
			fg := Foreground
			ic := Muted
			if it.Danger {
				fg = Danger
				ic = Danger
			}
			ui.Button("").Label(it.Label).Style(s.Width(s.Fill), s.MinHeight(36), s.PaddingLeft(8), s.PaddingRight(8), s.PaddingTop(6), s.PaddingBottom(6), s.Radius(16), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Start), s.Cursor(s.CursorPointer), s.Hover(s.Background(s.Hex("#EBEBEC"))), s.Background(func() s.Color {
				if picked == it.Label && !it.Disabled {
					return DefaultBg()
				}
				return transparent()
			})).Disabled(it.Disabled).OnClick(func() {
				if !it.Disabled && onPick != nil {
					onPick(it.Label)
				}
			}).Children(func() {
				ui.Row().Style(s.Align(s.Center), s.Gap(12), s.Width(s.Fill)).Children(func() {
					ui.Box().Style(s.Width(16), s.Align(s.Center)).Children(func() {
						if it.Icon != "" {
							IconDyn(it.Icon, 16, ic, 1.75)
						} else if it.Checked || picked == it.Label {
							IconDyn("check", 14, Muted, 2.2)
						}
					})
					op := float32(1)
					if it.Disabled {
						op = 0.4
					}
					ui.Text(it.Label).Style(s.FontSize(14), s.TextColor(fg), s.Opacity(op), s.Grow(1), s.MinWidth(0))
				})
			})
		}
	})
}

// Dropdown 是按钮触发的下拉菜单（触发器 + 浮层 MenuBody）。
func Dropdown(label, icon string, items []MenuEntry, onPick func(label string)) {
	open := ui.NewSignal(false)
	btn := ui.Button("").Label(label).Style(s.Height(36), s.PaddingLeft(12), s.PaddingRight(12), s.Radius(999), s.Background(DefaultBg), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#E1E1E2")))).OnClick(func() { open.Set(!open.Peek()) }).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
			if icon != "" {
				IconDyn(icon, 16, Foreground, 1.75)
			}
			ui.Text(label).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(Foreground))
			IconDyn("chevron-down", 16, Muted, 1.75)
		})
	})
	ui.Popover(btn, open, func(panel ui.Element) {
		panel.Style(s.Padding(0), s.Background(transparent))
		panel.Children(func() {
			MenuBody(items, 180, "", func(l string) {
				open.Set(false)
				if onPick != nil {
					onPick(l)
				}
			}, nil)
		})
	}, ui.Placement{Side: ui.SideBottom, Align: s.Start, Offset: 4})
}
