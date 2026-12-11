package main

// [INPUT]: 示例内容对照旧 kit-colors.tsx 各 Demo（ColorSwatch/ColorArea/ColorSlider/ColorPicker）
// [OUTPUT]: 提供颜色分区示例（ColorSwatch/ColorArea/ColorSlider/ColorPicker）
// [POS]: 画廊颜色分区的活示例
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"fmt"
	"strings"

	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

func demoColorSwatch() {
	picked := ui.NewSignal(kit.SwatchColors[3])
	demoCol(func() {
		kit.DemoBlock("单个", func() {
			demoRow(func() {
				for _, c := range kit.SwatchColors[:5] {
					kit.ColorSwatch(c, "md", false, nil)
				}
			})
		})
		kit.DemoBlock("尺寸与选中", func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(4)).Children(func() {
				kit.ColorSwatch("#0485f7", "sm", true, nil)
				kit.ColorSwatch("#0485f7", "md", true, nil)
				kit.ColorSwatch("#0485f7", "lg", true, nil)
				kit.ColorSwatch("#0485f7", "md", false, nil)
			})
		})
		kit.DemoBlock("一组（选择）", func() {
			ui.Column().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
				kit.ColorSwatchGroup(kit.SwatchColors, func() string { return picked.Get() }, "md", func(c string) {
					picked.Set(c)
				})
				ui.Text(func() string { return "已选：" + picked.Get() }).Style(s.FontSize(14), s.TextColor(kit.Muted))
			})
		})
	})
}

func demoColorArea() {
	hue := ui.NewSignal(359.0)
	sat := ui.NewSignal(0.78)
	val := ui.NewSignal(1.0)
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			ui.Column().Style(s.Gap(8), s.Width(240), s.Align(s.Center)).Children(func() {
				kit.ColorArea(hue, sat, val, 224)
				ui.Text(func() string {
					return fmt.Sprintf("%s · 饱和度 %.0f%% · 明度 %.0f%%",
						strings.ToUpper(kit.HsvToHex(hue.Get(), sat.Get(), val.Get())),
						sat.Get()*100, val.Get()*100)
				}).Style(s.FontSize(14), s.TextColor(kit.Muted))
			})
		})
	})
}

func demoColorSlider() {
	frac := ui.NewSignal(252.0 / 360)
	verticalFrac := ui.NewSignal(90.0 / 360)
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			ui.Column().Style(s.Gap(4), s.Align(s.Start)).Children(func() {
				kit.ColorSlider(frac, false, 224)
				ui.Text(func() string {
					h := frac.Get() * 360
					return fmt.Sprintf("色相 %.0f° · %s", h, strings.ToUpper(kit.HsvToHex(h, 1, 1)))
				}).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
			})
		})
		kit.DemoBlock("垂直", func() {
			kit.ColorSlider(verticalFrac, true, 160)
		})
	})
}

func demoColorPicker() {
	hue := ui.NewSignal(208.0)
	sat := ui.NewSignal(0.98)
	val := ui.NewSignal(0.97)
	typed := ui.NewSignal(strings.ToUpper(kit.HsvToHex(208, 0.98, 0.97)))
	open := ui.NewSignal(false)
	hexOf := func() string { return kit.HsvToHex(hue.Get(), sat.Get(), val.Get()) }
	ui.Watch(func() string { return typed.Get() }, func(v string, _ string) {
		if n := kit.NormalizeHex(v); n != "" && !strings.EqualFold(n, hexOf()) {
			h, sv, vv := kit.HexToHsv(n)
			hue.Set(h)
			sat.Set(sv)
			val.Set(vv)
		}
	})
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			btn := ui.Button("").Label("打开颜色选择器").Style(
				s.Height(36), s.PaddingLeft(8), s.PaddingRight(8), s.Radius(12),
				s.Background(kit.Surface), s.Shadow(kit.ShadowField), s.BorderWidth(0),
				s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#FAFAFA"))),
			).OnClick(func() { open.Set(!open.Peek()) }).Children(func() {
				ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
					ui.Box().Style(s.Width(20), s.Height(20), s.Radius(6), s.Background(func() s.Color {
						return s.Hex(hexOf())
					}))
					ui.Text(func() string { return strings.ToUpper(hexOf()) }).Style(s.FontSize(14), s.TextColor(kit.Foreground))
				})
			})
			ui.Popover(btn, open, func(panel ui.Element) {
				panel.Style(s.Radius(24), s.Background(kit.Surface), s.Shadow(kit.ShadowOverlay), s.Padding(16))
				panel.Children(func() {
					kit.ColorPickerPanel(hue, sat, val)
				})
			}, ui.Placement{Side: ui.SideBottom, Align: s.Start, Offset: 4})
		})
		kit.DemoBlock("直接输入色值", func() {
			demoRow(func() {
				ui.Box().Style(s.Width(20), s.Height(20), s.Radius(6), s.Background(func() s.Color {
					return s.Hex(hexOf())
				}))
				kit.Input(typed, kit.InputOpts{Width: 132, Placeholder: "#RRGGBB"})
				ui.Text(func() string { return strings.ToUpper(hexOf()) }).Style(s.FontSize(14), s.TextColor(kit.Muted))
			})
		})
	})
}
