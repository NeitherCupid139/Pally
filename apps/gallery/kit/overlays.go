package kit

// [INPUT]: 规格对照旧 kit-overlays.tsx（Modal/AlertDialog/Popover/Tooltip/Toast/Drawer）与 kit-feedback 的 Toast 口径
// [OUTPUT]: 提供 Modal、AlertDialog、Popover、Tooltip、ToastViewport 与 Drawer、BottomSheet
// [POS]: gallery/kit 的浮层族；全部承接 MyGo 原生 Dialog/Popover/Toast 层（定位与开合由框架管）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// Modal 是模态卡（圆角 24、白底 overlay 影、内边距按旧缺省 24；ESC/点幕关闭走原生 Dialog）。
func Modal(open *ui.Signal[bool], width float32, children func()) {
	if width == 0 {
		width = 480
	}
	ui.Dialog(open, func(panel ui.Element) {
		panel.Style(s.Width(width), s.MaxWidth(width), s.Radius(24), s.Background(Surface), s.Shadow(ShadowOverlay))
		panel.Children(func() {
			ui.Column().Style(s.Padding(24), s.Gap(8), s.Width(s.Fill)).Children(children)
		})
	})
}

// Dialog 同 Modal（移动档对话框共用同一形态）。
func Dialog(open *ui.Signal[bool], width float32, children func()) {
	Modal(open, width, children)
}

// AlertDialog 是确认对话框（标题 + 正文 + 取消/确认行；ESC 与点幕由框架关闭）。
func AlertDialog(open *ui.Signal[bool], title, body, cancelLabel, confirmLabel string, confirmDanger bool, onConfirm func()) {
	ui.Dialog(open, func(panel ui.Element) {
		panel.Style(s.Width(400), s.MaxWidth(400), s.Radius(24), s.Background(Surface), s.Shadow(ShadowOverlay))
		panel.Children(func() {
			ui.Column().Style(s.Padding(24), s.Gap(8), s.Width(s.Fill)).Children(func() {
				ui.Text(title).Style(s.FontSize(16), s.FontWeight(s.Semibold), s.TextColor(Foreground))
				if body != "" {
					ui.Text(body).Style(s.FontSize(14), s.LineHeight(20.0/14), s.TextColor(Muted))
				}
				ui.Row().Style(s.Justify(s.End), s.Align(s.Center), s.Gap(10), s.PaddingTop(14)).Children(func() {
					StyledButton(cancelLabel, BtnOpts{Variant: 4, Size: "lg"}, func() { open.Set(false) })
					variant := 0
					if confirmDanger {
						variant = 5
					}
					StyledButton(confirmLabel, BtnOpts{Variant: variant, Size: "lg"}, func() {
						open.Set(false)
						if onConfirm != nil {
							onConfirm()
						}
					})
				})
			})
		})
	})
}

// Popover 是锚定气泡卡（面板白底圆角 20 + overlay 影，无内边距，内容自管）。
func Popover(anchor ui.Element, open *ui.Signal[bool], place ui.Placement, children func()) {
	ui.Popover(anchor, open, func(panel ui.Element) {
		panel.Style(s.Radius(20), s.Background(Surface), s.Shadow(ShadowOverlay))
		panel.Children(children)
	}, place)
}

// Tooltip 给锚点挂原生工具提示（悬停浮现）。
func Tooltip(anchor ui.Element, text string) {
	anchor.Tooltip(text)
}

// ToastViewport 安装 Kit 样式的轻提示视口（右上列、新三条、自动收起）。
// 触发：ui.Current().Toast(message) / ToastAction(message, label, action)。
func ToastViewport() {
	ui.ToastViewportBase(func(v ui.Element) {
		v.Style(s.Position(s.Absolute), s.Top(12), s.Right(12), s.Gap(8))
	}, func(t ui.ToastParts) {
		t.Root.Style(s.MinWidth(260), s.MaxWidth(360), s.Radius(16), s.Background(Surface), s.Shadow(ShadowOverlay), s.PaddingLeft(14), s.PaddingRight(10), s.PaddingTop(10), s.PaddingBottom(10))
		t.Root.Children(func() {
			ui.Row().Style(s.Align(s.Start), s.Gap(10), s.Width(s.Fill)).Children(func() {
				ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(2)).Children(func() {
					ui.Text(t.Title).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(Foreground))
					if t.Description != "" {
						ui.Text(t.Description).Style(s.FontSize(12), s.TextColor(Muted))
					}
				})
				if t.Action != "" {
					t.ActionButton().Style(s.Height(32), s.PaddingLeft(12), s.PaddingRight(12), s.Radius(999), s.Background(Accent), s.TextColor(AccentFg), s.FontSize(14), s.FontWeight(s.Medium), s.BorderWidth(0))
				}
				t.CloseButton().Style(s.Width(24), s.Height(24), s.Radius(12), s.Padding(0), s.Background(transparent), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center))
			})
		})
	})
}

// Drawer 是边缘抽屉（320 宽/高 200、四向，DialogBase 贴边定位）。
func Drawer(open *ui.Signal[bool], side string, children func()) {
	ui.DialogBase(open, func(backdrop, panel ui.Element) {
		attrs := []s.Attr{s.Background(Surface), s.Shadow(ShadowOverlay), s.Padding(24)}
		switch side {
		case "left", "right":
			attrs = append(attrs, s.Width(320), s.Height(s.Fill))
		default:
			attrs = append(attrs, s.Width(s.Fill), s.Height(200))
		}
		panel.Style(s.Of(attrs...))
		panel.Children(func() {
			ui.Column().Style(s.Gap(8), s.Width(s.Fill)).Children(children)
		})
		switch side {
		case "left":
			backdrop.Style(s.Align(s.Start), s.Justify(s.Center))
		case "right":
			backdrop.Style(s.Align(s.End), s.Justify(s.Center))
		case "top":
			backdrop.Style(s.Align(s.Center), s.Justify(s.Start))
		default:
			backdrop.Style(s.Align(s.Center), s.Justify(s.End))
		}
	})
}

// BottomSheet 是底部面板（DialogBase 贴底、圆角 24、全宽）。
func BottomSheet(open *ui.Signal[bool], children func()) {
	ui.DialogBase(open, func(backdrop, panel ui.Element) {
		backdrop.Style(s.Align(s.Center), s.Justify(s.End))
		panel.Style(s.Width(s.Fill), s.Radius(24), s.Background(Surface), s.Shadow(ShadowOverlay), s.Padding(24))
		panel.Children(func() {
			ui.Column().Style(s.Gap(8), s.Width(s.Fill)).Children(children)
		})
	})
}
