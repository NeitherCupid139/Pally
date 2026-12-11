package main

//
// [INPUT]: 依赖 github.com/egoist/mygo 的 ui/style 与 command 命令面板；组件实现在 kit/ 包，示例在 demos_*.go
// [OUTPUT]: 提供 Pally Gallery 桌面入口 main 与工作台壳（标题栏三标签、左分类树、居中舞台、右检查器、⌘K 搜索）
// [POS]: apps/gallery 的唯一入口；开发期组件展示工具，不进产品运行时（见 docs/ARCHITECTURE.md）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"

	"gallery/kit"
	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/transfer"
	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/command"
)

const (
	titleBarH     = 40.0
	layersW       = 248.0
	inspectorW    = 280.0
	selectionBlue = "#0D99FF"
)

var stageWidths = map[string]float32{
	"kit-table": 720, "kit-chart": 720, "markdown": 720, "icons": 720,
	"kit-map": 720, "kit-typography": 720, "kit-scroll-shadow": 720,
	"kit-thinking": 380, "kit-taskrows": 440, "kit-celebration": 480,
	"mermaid-diagram": 560,
}

var bgPalette = []string{"#FFFFFF", "#F5F5F5", "#171717", "#0D99FF", "#7C3AED"}

type galleryState struct {
	Tab      int    `json:"tab"`
	CompID   string `json:"compId"`
	CardID   string `json:"cardId"`
	Preview  string `json:"preview"`
	CanvasBg string `json:"canvasBg"`
	Dark     bool   `json:"dark"`
}

type app struct {
	tab        *ui.Signal[int] // 0 组件 1 卡片 2 页面 3 架构
	compID     *ui.Signal[string]
	cardID     *ui.Signal[string]
	preview    *ui.Signal[string] // desktop/mobile
	canvasBg   *ui.Signal[string]
	themeIdx   *ui.Signal[int]
	previewIdx *ui.Signal[int]
	groups     *ui.Signal[map[string]bool]
	pal        *command.State
	copiedFor  *ui.Signal[string]
}

func stateFile() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		return ""
	}
	return filepath.Join(dir, "PallyGallery", "state.json")
}

func loadState() galleryState {
	st := galleryState{Tab: 0, CompID: "kit-button", CardID: "create-assistant-card", Preview: "desktop"}
	p := stateFile()
	if p == "" {
		return st
	}
	b, err := os.ReadFile(p)
	if err != nil {
		return st
	}
	var saved galleryState
	if json.Unmarshal(b, &saved) == nil {
		if saved.CompID != "" {
			st = saved
		}
	}
	return st
}

func (a *app) save() {
	p := stateFile()
	if p == "" {
		return
	}
	st := galleryState{
		Tab: a.tab.Peek(), CompID: a.compID.Peek(), CardID: a.cardID.Peek(),
		Preview: a.preview.Peek(), CanvasBg: a.canvasBg.Peek(), Dark: kit.Dark.Peek(),
	}
	b, err := json.Marshal(st)
	if err != nil {
		return
	}
	if os.MkdirAll(filepath.Dir(p), 0o755) == nil {
		_ = os.WriteFile(p, b, 0o644)
	}
}

func newApp() *app {
	st := loadState()
	kit.Dark.Set(st.Dark)
	themeIdx := 0
	if st.Dark {
		themeIdx = 1
	}
	return &app{
		tab:        ui.NewSignal(st.Tab),
		compID:     ui.NewSignal(st.CompID),
		cardID:     ui.NewSignal(st.CardID),
		preview:    ui.NewSignal(st.Preview),
		canvasBg:   ui.NewSignal(st.CanvasBg),
		themeIdx:   ui.NewSignal(themeIdx),
		previewIdx: ui.NewSignal(map[string]int{"mobile": 0, "desktop": 1}[st.Preview]),
		groups:     ui.NewSignalFunc[map[string]bool](nil, nil),
		pal:        command.NewState(),
		copiedFor:  ui.NewSignal(""),
	}
}

func (a *app) section() string {
	if a.tab.Peek() == 1 {
		return "cards"
	}
	return "components"
}

func (a *app) activeID() string {
	if a.tab.Get() == 1 {
		return a.cardID.Get()
	}
	return a.compID.Get()
}

// activeIDPeek 是舞台行内的一次性快照（行由 key=单选+端档 重建）。
func (a *app) activeIDPeek() string {
	if a.tab.Peek() == 1 {
		return a.cardID.Peek()
	}
	return a.compID.Peek()
}

func (a *app) pageGroup() string {
	if a.tab.Get() == 1 {
		return NavGroupOf(a.cardID.Peek())
	}
	return NavGroupOf(a.compID.Peek())
}

// pick 选中组件/卡片并落盘（旧 pickComponent 同款）。
func (a *app) pick(id string) {
	section := NavSectionOf(id)
	if section == "cards" {
		a.cardID.Set(id)
		a.tab.Set(1)
	} else {
		a.compID.Set(id)
		if a.tab.Peek() == 1 {
			a.tab.Set(0)
		}
	}
	a.copiedFor.Set("")
	a.save()
}

func (a *app) view() {
	ui.Shortcut(ui.Cmd, ui.KeyK, func() { a.pal.Open.Set(!a.pal.Open.Peek()) })
	command.Palette(a.pal, a.paletteItems, func(id string) { a.pick(id) })
	ui.Watch(func() int { return a.previewIdx.Get() }, func(i, _ int) {
		mode := "desktop"
		if i == 0 {
			mode = "mobile"
		}
		a.preview.Set(mode)
		a.save()
	})
	ui.Watch(func() int { return a.themeIdx.Get() }, func(i, _ int) {
		kit.Dark.Set(i == 1)
		a.save()
	})
	ui.Column().Style(s.Width(s.Fill), s.Height(s.Fill), s.Background(kit.GalBackground)).Children(func() {
		kit.ToastViewport()
		a.titleBar()
		ui.Show(func() bool { return a.tab.Get() == 0 || a.tab.Get() == 1 }, func() {
			ui.Row().Style(s.Grow(1), s.MinHeight(0), s.Width(s.Fill)).Children(func() {
				a.layersPanel()
				a.canvasStage()
				a.inspector()
			})
		}, func() {
			ui.Show(func() bool { return a.tab.Get() == 2 }, func() { a.pagesView() }, func() { a.architectureView() })
		})
	})
}

func (a *app) paletteItems() []command.Item {
	items := []command.Item{}
	for _, g := range NavGroups {
		for _, it := range g.Items {
			items = append(items, command.Item{
				ID: it.ID, Title: it.Label, Detail: g.Title,
				Keywords: it.ID + " " + DescriptionOf(it.ID),
			})
		}
	}
	return items
}

func (a *app) titleBar() {
	tabs := []string{"组件", "卡片", "页面", "架构"}
	ui.Row().Style(s.Height(titleBarH), s.Align(s.Center), s.Justify(s.Center), s.Gap(4), s.Background(kit.GalCard), s.BorderWidth(0, 0, 1, 0), s.BorderColor(kit.GalBorder), s.Position(s.Relative)).Children(func() {
		ui.Box().Style(s.Width(84))
		for i, label := range tabs {
			idx := i
			ui.Button("").Label("标签 "+label).Style(s.Height(26), s.PaddingLeft(12), s.PaddingRight(12), s.Radius(6), s.Align(s.Center), s.Justify(s.Center), s.BorderWidth(0), s.Cursor(s.CursorPointer),
				s.Hover(s.Background(s.RGBA(209, 209, 209, 0.5))),
				s.Dynamic(func() s.Attr {
					if a.tab.Get() == idx {
						return s.Of(s.Background(kit.GalRowActive), s.TextColor(kit.GalForeground), s.FontWeight(s.Semibold))
					}
					return s.Of(s.Background(kit.TransparentColor()), s.TextColor(kit.GalMutedForeground), s.FontWeight(s.Regular))
				})).OnClick(func() {
				a.tab.Set(idx)
				a.save()
			}).Children(func() {
				ui.Text(label).Style(s.FontSize(14), s.Dynamic(func() s.Attr {
					if a.tab.Get() == idx {
						return s.Of(s.FontWeight(s.Semibold), s.TextColor(kit.GalForeground))
					}
					return s.Of(s.FontWeight(s.Regular), s.TextColor(kit.GalMutedForeground))
				}))
			})
		}
		ui.Box().Style(s.Position(s.Absolute), s.Right(8), s.Top(0), s.Bottom(0), s.Justify(s.Center)).Children(func() {
			kit.StyledButton("", kit.BtnOpts{Variant: 4, Size: "sm", Icon: "search", IconOnly: true}, func() {
				a.pal.Open.Set(!a.pal.Open.Peek())
			})
		})
	})
}

func (a *app) groupOpen(title string) bool {
	if m := a.groups.Get(); m != nil {
		if v, ok := m[title]; ok {
			return v
		}
	}
	return title == a.pageGroup()
}

func (a *app) toggleGroup(title string) {
	m := a.groups.Peek()
	next := map[string]bool{}
	for k, v := range m {
		next[k] = v
	}
	next[title] = !a.groupOpen(title)
	a.groups.Set(next)
}

func (a *app) layersPanel() {
	section := a.section()
	ui.Column().Style(s.Width(layersW), s.Height(s.Fill), s.Background(kit.GalCard), s.BorderWidth(0, 1, 0, 0), s.BorderColor(kit.GalBorder)).Children(func() {
		ui.ScrollView().Style(s.Grow(1), s.Width(s.Fill)).Children(func() {
			ui.Column().Style(s.PaddingLeft(8), s.PaddingRight(8), s.PaddingTop(8), s.PaddingBottom(8), s.Gap(2), s.Width(s.Fill)).Children(func() {
				for _, g := range NavGroups {
					if g.Section != section {
						continue
					}
					group := g
					a.groupBlock(group)
				}
			})
		})
	})
}

func (a *app) groupBlock(g NavGroup) {
	isActive := func() bool { return a.pageGroup() == g.Title }
	ui.Column().Style(s.Gap(2), s.Width(s.Fill)).Children(func() {
		ui.Button("").Label("分组 "+g.Title).Style(s.Width(s.Fill), s.PaddingLeft(6), s.PaddingRight(6), s.PaddingTop(6), s.PaddingBottom(6), s.Radius(6), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Start), s.Cursor(s.CursorPointer),
			s.Hover(s.Background(s.RGBA(209, 209, 209, 0.5))),
			s.Dynamic(func() s.Attr {
				if isActive() {
					return s.Background(kit.GalRowActive)
				}
				return s.Background(kit.TransparentColor())
			})).OnClick(func() { a.toggleGroup(g.Title) }).Children(func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(6), s.Width(s.Fill)).Children(func() {
				ui.Show(func() bool { return a.groupOpen(g.Title) }, func() {
					kit.IconDyn("chevron-down", 12, kit.GalIconMuted, 1.75)
				}, func() {
					kit.IconDyn("chevron-right", 12, kit.GalIconMuted, 1.75)
				})
				kit.IconDyn(g.Icon, 13, func() s.Color {
					if isActive() {
						return kit.GalIcon()
					}
					return kit.GalIconMuted()
				}, 1.75)
				ui.Text(g.Title).Style(s.FontSize(13), s.Grow(1), s.MinWidth(0), s.MaxLines(1), s.Dynamic(func() s.Attr {
					if isActive() {
						return s.Of(s.FontWeight(s.Semibold), s.TextColor(kit.GalForeground))
					}
					return s.Of(s.FontWeight(s.Medium), s.TextColor(kit.GalForeground))
				}))
				kit.BadgeStandalone(fmt.Sprint(len(g.Items)), kit.BadgeOpts{Variant: "soft", Size: "sm"})
			})
		})
		ui.Show(func() bool { return a.groupOpen(g.Title) }, func() {
			ui.Box().Style(s.MarginLeft(13), s.PaddingLeft(6), s.BorderWidth(0, 0, 0, 1), s.BorderColor(kit.GalBorder)).Children(func() {
				ui.Column().Style(s.Gap(1), s.Width(s.Fill)).Children(func() {
					for _, it := range g.Items {
						item := it
						a.layerRow(item)
					}
				})
			})
		})
	})
}

func (a *app) layerRow(item NavItem) {
	ui.Button("").Label("图层 "+item.Label).Style(s.Width(s.Fill), s.PaddingLeft(10), s.PaddingRight(8), s.PaddingTop(5), s.PaddingBottom(5), s.Radius(6), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Start), s.Cursor(s.CursorPointer),
		s.Hover(s.Background(s.RGBA(209, 209, 209, 0.5))),
		s.Dynamic(func() s.Attr {
			if a.activeID() == item.ID {
				return s.Background(kit.GalRowActive)
			}
			return s.Background(kit.TransparentColor())
		})).OnClick(func() { a.pick(item.ID) }).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Width(s.Fill)).Children(func() {
			kit.IconDyn("component", 11, func() s.Color {
				if a.activeID() == item.ID {
					return kit.GalIcon()
				}
				return kit.GalIconMuted()
			}, 1.75)
			ui.Text(item.Label).Style(s.FontSize(12), s.Font("monospace"), s.Grow(1), s.MinWidth(0), s.MaxLines(1), s.Dynamic(func() s.Attr {
				if a.activeID() == item.ID {
					return s.Of(s.FontWeight(s.Semibold), s.TextColor(kit.GalForeground))
				}
				return s.Of(s.FontWeight(s.Regular), s.TextColor(kit.GalForeground))
			}))
		})
	})
}

func (a *app) stageWidth() (float32, bool) {
	id := a.activeIDPeek()
	if a.preview.Peek() == "mobile" {
		return 402, true
	}
	if strings.HasPrefix(id, "m-") {
		return 402, true
	}
	if w, ok := stageWidths[id]; ok {
		return w, true
	}
	return 0, false
}

func (a *app) canvasStage() {
	ui.Box().Style(s.Grow(1), s.MinWidth(0), s.Height(s.Fill), s.Background(func() s.Color {
		if bg := a.canvasBg.Get(); bg != "" {
			return s.Hex(bg)
		}
		return kit.GalBackground()
	})).Children(func() {
		ui.ScrollView().Style(s.Grow(1), s.Width(s.Fill)).Children(func() {
			ui.Column().Style(s.Width(s.Fill), s.Align(s.Center), s.Justify(s.Center), s.Padding(24), s.Grow(1)).Children(func() {
				ui.For(func() []string { return []string{a.activeID() + "|" + a.preview.Get()} }, func(k string) string { return k }, func(key string) {
					id := key[:len(key)-len(a.preview.Peek())-1]
					_ = id
					if w, fixed := a.stageWidth(); fixed {
						ui.Box().Style(s.Width(w), s.MaxWidth(w)).Children(func() { a.stageContent() })
					} else {
						a.stageContent()
					}
				})
			})
		})
	})
}

func (a *app) stageContent() {
	id := a.activeIDPeek()
	// 移动端且条目有移动形态 → 展示移动演示（旧 CanvasStage 同款分流）。
	if a.preview.Peek() == "mobile" {
		if it, ok := NavItemOf(id); ok && it.Mobile != "" {
			if demo, exists := demos[it.Mobile]; exists {
				demo()
				return
			}
		}
	}
	if demo, ok := demos[id]; ok {
		demo()
		return
	}
	ui.Text("暂无示例").Style(s.FontSize(14), s.TextColor(kit.GalMutedForeground))
}

func gridSizeOf(id string) (int, int, bool) {
	switch {
	case id == "grid-card":
		return 8, 4, true
	case strings.HasPrefix(id, "widget-"):
		return 4, 4, true
	case id == "create-assistant-card" || id == "connect-apps-card":
		return 8, 4, true
	case id == "login-card":
		return 6, 8, true
	}
	return 0, 0, false
}

func (a *app) inspector() {
	ui.Column().Style(s.Width(inspectorW), s.Height(s.Fill), s.Background(kit.GalCard), s.BorderWidth(0, 0, 0, 1), s.BorderColor(kit.GalBorder)).Children(func() {
		ui.Box().Style(s.PaddingLeft(12), s.PaddingRight(12), s.PaddingTop(12)).Children(func() {
			kit.Tabs([]string{"移动端", "桌面端"}, a.previewIdx, kit.TabsOpts{Size: "sm"})
			// Tabs 写回：包一层信号同步（Tabs 直接改 memo 不可 Set，改走独立信号）。
		})
		ui.ScrollView().Style(s.Grow(1), s.Width(s.Fill)).Children(func() {
			ui.Column().Style(s.Padding(12), s.Gap(12), s.Width(s.Fill)).Children(func() {
				ui.Row().Style(s.Align(s.Center), s.Justify(s.SpaceBetween), s.Gap(8)).Children(func() {
					ui.Text(func() string {
						if it, ok := NavItemOf(a.activeID()); ok {
							return it.Label
						}
						return a.activeID()
					}).Style(s.FontSize(16), s.FontWeight(s.Bold), s.TextColor(kit.GalForeground), s.Grow(1), s.MinWidth(0), s.MaxLines(1))
					kit.StyledButtonDyn(func() string {
						if a.copiedFor.Get() == a.activeID() {
							return "已复制"
						}
						return "复制"
					}, kit.BtnOpts{Variant: 3, Size: "sm"}, func() {
						id := a.activeID()
						label := id
						if it, ok := NavItemOf(id); ok {
							label = it.Label
						}
						_ = mygo.Clipboard.Write(transfer.TextData(fmt.Sprintf("%s（%s）", label, id)))
						a.copiedFor.Set(id)
					})
				})
				ui.Show(func() bool { _, _, ok := gridSizeOf(a.activeID()); return ok }, func() {
					cols, rows, _ := gridSizeOf(a.activeID())
					ui.Column().Style(s.Gap(4)).Children(func() {
						ui.Text("网格尺寸").Style(s.FontSize(11), s.FontWeight(s.Semibold), s.TextColor(kit.GalMutedForeground))
						ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
							ui.Text(fmt.Sprintf("%d × %d", cols, rows)).Style(s.FontSize(18), s.LineHeight(22.0/18), s.FontWeight(s.Bold), s.TextColor(kit.GalForeground))
							ui.Text(fmt.Sprintf("%d × %d pt", cols*75, rows*75)).Style(s.FontSize(11.5), s.TextColor(kit.GalMutedForeground))
						})
					})
				})
				ui.Column().Style(s.Gap(4)).Children(func() {
					ui.Text("主题颜色").Style(s.FontSize(11), s.FontWeight(s.Semibold), s.TextColor(kit.GalMutedForeground))
					kit.Tabs([]string{"浅色", "深色"}, a.themeIdx, kit.TabsOpts{})
				})
				ui.Column().Style(s.Gap(4)).Children(func() {
					ui.Row().Style(s.Align(s.Center), s.Justify(s.SpaceBetween)).Children(func() {
						ui.Text("背景").Style(s.FontSize(11), s.FontWeight(s.Semibold), s.TextColor(kit.GalMutedForeground))
						kit.StyledButton("恢复默认", kit.BtnOpts{Variant: 4, Size: "sm"}, func() {
							a.canvasBg.Set("")
							a.save()
						})
					})
					ui.Row().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
						for _, c := range bgPalette {
							hex := c
							ui.Button("").Label("背景 "+hex).Style(s.Width(24), s.Height(24), s.Radius(999), s.Padding(0), s.Background(s.Hex(hex)), s.BorderWidth(1), s.Cursor(s.CursorPointer),
								s.Dynamic(func() s.Attr {
									if a.canvasBg.Get() == hex {
										return s.Of(s.BorderColor(s.Hex(selectionBlue)), s.BorderWidth(2))
									}
									return s.BorderColor(kit.GalBorder)
								})).OnClick(func() {
								a.canvasBg.Set(hex)
								a.save()
							})
						}
					})
				})
			})
		})
	})
}

// pagesView 是「页面」标签（旧 screens 的真组件活预览，后续批次补入）。
func (a *app) pagesView() {
	ui.Column().Style(s.Grow(1), s.Width(s.Fill), s.Align(s.Center), s.Justify(s.Center), s.Gap(6)).Children(func() {
		ui.Text("页面预览").Style(s.FontSize(16), s.FontWeight(s.Semibold), s.TextColor(kit.GalForeground))
		ui.Text("shared/ui 真组件的活预览随后续批次补入；Pally 主界面已在 apps/ui 迁移。").Style(s.FontSize(13), s.TextColor(kit.GalMutedForeground))
	})
}

// architectureView 是「架构」标签（旧架构总览描述已下线运行时，故只留说明）。
func (a *app) architectureView() {
	ui.Column().Style(s.Grow(1), s.Width(s.Fill), s.Align(s.Center), s.Justify(s.Center), s.Gap(6)).Children(func() {
		ui.Text("架构总览已归档").Style(s.FontSize(16), s.FontWeight(s.Semibold), s.TextColor(kit.GalForeground))
		ui.Text("旧图覆盖已下线的 Rust 运行时；现行结构见 docs/ARCHITECTURE.md（ADR-0048）。").Style(s.FontSize(13), s.TextColor(kit.GalMutedForeground))
	})
}

func main() {
	a := newApp()
	mygo.App.SetName("Pally Gallery")
	opts := func() mygo.WindowOptions {
		return mygo.WindowOptions{
			Title:          "Pally Gallery",
			Width:          1280,
			Height:         860,
			MinWidth:       1000,
			MinHeight:      640,
			TitleBarStyle:  mygo.TitleBarHiddenInset,
			TitleBarHeight: 40,
			StateKey:       "gallery-main",
			Content:        ui.View(a.view),
		}
	}
	mygo.App.WhenReady(func() {
		mygo.NewWindow(opts())
	})
	mygo.App.OnWindowAllClosed(func() {})
	mygo.App.OnActivate(func(hasVisibleWindows bool) {
		if !hasVisibleWindows {
			mygo.NewWindow(opts())
		}
	})
	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}
