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

// AlertDialogOpts 是 AlertDialog 的可选项（状态/尺寸/方向/背景幕，对照旧 kit-overlays.tsx）。
type AlertDialogOpts struct {
	Status        string // default/accent/success/warning/danger，缺省 danger
	Size          string // xs/sm/md/lg/cover，缺省 md
	Icon          string // 缺省按状态映射
	Placement     string // auto/center/top/bottom，缺省 center
	Backdrop      string // opaque/blur/transparent，缺省 opaque（blur 以实底近似）
	ConfirmDanger bool
	OnConfirm     func()
}

func alertDialogPalette(status string) (bg, fg func() s.Color, icon string) {
	switch status {
	case "default":
		return DefaultBg, Foreground, "info"
	case "accent":
		return AccentSoft, AccentSoftFg, "info"
	case "success":
		return SuccessSoft, SuccessSoftFg, "circle-check"
	case "warning":
		return WarningSoft, WarningSoftFg, "triangle-alert"
	case "danger":
		return DangerSoft, DangerSoftFg, "circle-x"
	}
	return DangerSoft, DangerSoftFg, "circle-x"
}

var alertDialogWidths = map[string]float32{"xs": 320, "sm": 384, "md": 448, "lg": 512}

// AlertDialog 是确认对话框（40 图标徽章 + 标题 + 正文 + 取消/确认行 + 右上关闭钮；
// 尺寸 xs 320 / sm 384 / md 448 / lg 512 / cover 满幅；ESC 与点幕由框架关闭）。
func AlertDialog(open *ui.Signal[bool], title, body, cancelLabel, confirmLabel string, o AlertDialogOpts) {
	status := o.Status
	if status == "" {
		status = "danger"
	}
	bg, fg, defIcon := alertDialogPalette(status)
	icon := o.Icon
	if icon == "" {
		icon = defIcon
	}
	width, hasWidth := alertDialogWidths[o.Size]
	if o.Size != "" && !hasWidth && o.Size != "cover" {
		width, hasWidth = 448, true
	}
	if o.Size == "" {
		width, hasWidth = 448, true
	}
	ui.DialogBase(open, func(backdrop, panel ui.Element) {
		if o.Backdrop == "transparent" {
			backdrop.Style(s.Background(transparent()))
		} else {
			backdrop.Style(s.Background(Backdrop))
		}
		switch o.Placement {
		case "top":
			backdrop.Style(s.Align(s.Center), s.Justify(s.Start))
		case "bottom":
			backdrop.Style(s.Align(s.Center), s.Justify(s.End))
		default:
			backdrop.Style(s.Align(s.Center), s.Justify(s.Center))
		}
		if o.Size == "cover" {
			backdrop.Style(s.Padding(16))
			panel.Style(s.Width(s.Fill), s.MaxWidth(s.Fill), s.Radius(24), s.Background(Surface), s.Shadow(ShadowOverlay))
		} else {
			panel.Style(s.Width(width), s.MaxWidth(width), s.Radius(24), s.Background(Surface), s.Shadow(ShadowOverlay))
		}
		panel.Children(func() {
			ui.Column().Style(s.Padding(24), s.Width(s.Fill)).Children(func() {
				ui.Row().Style(s.Align(s.Start), s.Justify(s.SpaceBetween), s.Width(s.Fill)).Children(func() {
					ui.Box().Style(s.Width(40), s.Height(40), s.Radius(20), s.Background(bg), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
						IconDyn(icon, 20, fg, 1.75)
					})
					CloseButton("关闭", func() { open.Set(false) })
				})
				ui.Text(title).Style(s.FontSize(16), s.FontWeight(s.Medium), s.TextColor(Foreground), s.PaddingTop(12))
				if body != "" {
					ui.Text(body).Style(s.FontSize(14), s.LineHeight(20.0/14), s.TextColor(Muted), s.PaddingTop(8))
				}
				ui.Row().Style(s.Justify(s.End), s.Align(s.Center), s.Gap(8), s.PaddingTop(20)).Children(func() {
					if cancelLabel != "" {
						StyledButton(cancelLabel, BtnOpts{Variant: 2}, func() { open.Set(false) })
					}
					if confirmLabel != "" {
						variant := 0
						if o.ConfirmDanger {
							variant = 5
						}
						StyledButton(confirmLabel, BtnOpts{Variant: variant}, func() {
							open.Set(false)
							if o.OnConfirm != nil {
								o.OnConfirm()
							}
						})
					}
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
					titleColor := Foreground
					switch t.Type {
					case "accent":
						titleColor = AccentSoftFg
					case "success":
						titleColor = SuccessSoftFg
					case "warning":
						titleColor = WarningSoftFg
					case "error":
						titleColor = DangerSoftFg
					}
					ui.Text(t.Title).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(titleColor))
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
