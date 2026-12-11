package main

// [INPUT]: 示例内容对照旧 demos-icons.tsx（全部字形点击复制名）与 SoftIconsDemo（全套图标 + 尺寸档切换）
// [OUTPUT]: 提供图标分区示例（Icons 全集网格、SoftIcon 50 枚画廊集）
// [POS]: 画廊图标分区的活示例
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"sort"

	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

func demoIcons() {
	ctx := ui.Current()
	picked := ui.NewSignal("")
	names := make([]string, 0, len(kit.IconPaths))
	for name := range kit.IconPaths {
		names = append(names, name)
	}
	sort.Strings(names)
	demoCol(func() {
		kit.DemoBlock("全部图标（点击复制图标名）", func() {
			ui.Column().Style(s.Gap(10), s.Align(s.Start), s.Width(s.Fill)).Children(func() {
				ui.Text(func() string {
					if picked.Get() == "" {
						return "共 " + itoa(len(names)) + " 枚"
					}
					return "已复制：" + picked.Get()
				}).Style(s.FontSize(12), s.TextColor(kit.Muted))
				ui.Row().Style(s.Gap(6), s.Wrap(true), s.Width(s.Fill)).Children(func() {
					for _, name := range names {
						n := name
						ui.Box().Style(
							s.Width(72), s.Height(58), s.Radius(10), s.Align(s.Center), s.Justify(s.Center),
							s.Background(func() s.Color {
								if picked.Get() == n {
									return kit.AccentSoft()
								}
								return kit.Surface()
							}),
							s.BorderWidth(1), s.BorderColor(func() s.Color {
								if picked.Get() == n {
									return kit.Accent()
								}
								return kit.SeparatorC()
							}),
						).OnClick(func() {
							picked.Set(n)
							ctx.Clipboard().SetText(n)
						}).Children(func() {
							ui.Column().Style(s.Align(s.Center), s.Gap(3)).Children(func() {
								kit.IconDyn(n, 20, kit.Foreground, 1.75)
								ui.Text(n).Style(s.FontSize(9), s.TextColor(kit.Muted))
							})
						})
					}
				})
			})
		})
	})
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	neg := n < 0
	if neg {
		n = -n
	}
	digits := []byte{}
	for n > 0 {
		digits = append([]byte{byte('0' + n%10)}, digits...)
		n /= 10
	}
	if neg {
		return "-" + string(digits)
	}
	return string(digits)
}

func demoSoftIcons() {
	sizeIdx := ui.NewSignal(2)
	picked := ui.NewSignal("assistant")
	sizes := []float32{24, 30, 48, 64}
	demoCol(func() {
		kit.DemoBlock("全套图标（50 枚）", func() {
			ui.Column().Style(s.Gap(14), s.Align(s.Start), s.Width(s.Fill)).Children(func() {
				ui.Row().Style(s.Width(s.Fill), s.Justify(s.SpaceBetween), s.Align(s.Center)).Children(func() {
					kit.Tabs([]string{"24px", "30px", "48px", "64px"}, sizeIdx, kit.TabsOpts{})
					ui.Text(func() string {
						return "当前选中：" + picked.Get() + "（" + kit.SoftIconLabels[picked.Get()] + "）"
					}).Style(s.FontSize(13), s.TextColor(kit.Muted))
				})
				ui.Row().Style(s.Gap(12), s.Wrap(true), s.Width(s.Fill)).Children(func() {
					for _, name := range kit.GallerySoftIcons {
						n := name
						ui.Box().Style(
							s.Width(112), s.Radius(16), s.Align(s.Center), s.Justify(s.Center),
							s.PaddingTop(14), s.PaddingBottom(14), s.PaddingLeft(10), s.PaddingRight(10),
							s.Background(func() s.Color {
								if picked.Get() == n {
									return kit.DefaultBg()
								}
								return kit.Surface()
							}),
							s.BorderWidth(1), s.BorderColor(func() s.Color {
								if picked.Get() == n {
									return kit.Accent()
								}
								return kit.BorderC()
							}),
							s.Shadow(kit.ShadowSurface),
						).OnClick(func() { picked.Set(n) }).Children(func() {
							ui.Column().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
								ui.Box().Style(s.Width(64), s.Height(64), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
									ui.Show(func() bool { return true }, func() {
										for si, sz := range sizes {
											sIdx := si
											sVal := sz
											ui.Show(func() bool { return sizeIdx.Get() == sIdx }, func() {
												kit.SoftIcon(n, sVal)
											}, func() {})
										}
									}, func() {})
								})
								ui.Text(kit.SoftIconLabels[n]).Style(s.FontSize(13), s.FontWeight(s.Semibold), s.TextColor(kit.Foreground))
								ui.Text(n).Style(s.FontSize(11), s.TextColor(kit.Muted))
							})
						})
					}
				})
			})
		})
	})
}
