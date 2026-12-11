package kit

// [INPUT]: 规格对照旧 kit.tsx 的 StyledButton 与 kit-buttons.tsx（ButtonGroup/CloseButton/ToggleButton）
// [OUTPUT]: 提供 StyledButton（七变体×三档、图标键、禁用半透）、ButtonGroup、CloseButton、ToggleButton 与 ToggleButtonGroup
// [POS]: gallery/kit 的按钮族；所有示例页的操作钮只从这里取
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// BtnVariant 是按钮变体下标（与旧 BUTTON_VARIANTS 同序）。
type BtnVariant struct {
	Fg      func() s.Color
	Bg      func() s.Color
	Hover   func() s.Color
	Pressed func() s.Color
	Border  bool
}

var btnVariants = []BtnVariant{
	{AccentFg, Accent, AccentHover, AccentHover, false},                 // 0 主要
	{AccentSoftFg, DefaultBg, DefaultHover, DefaultHover, false},        // 1 次要
	{Foreground, DefaultBg, DefaultHover, DefaultHover, false},          // 2 三级
	{Foreground, transparent, DefaultSoftHover, DefaultBg, true},        // 3 描边
	{Foreground, transparent, DefaultBg, DefaultBg, false},              // 4 幽灵
	{DangerFg, Danger, DangerHover, DangerHover, false},                 // 5 危险
	{DangerSoftFg, DangerSoft, DangerSoftHover, DangerSoftHover, false}, // 6 柔和危险
}

func transparent() s.Color { return s.RGBA(0, 0, 0, 0) }

// Hover/Pressed 是常量态（框架禁响应式色入 Hover），取浅档字面值，深色下悬停色差仅明暗。
var btnHoverLit = []s.Color{
	s.Hex("#3592F9"), s.Hex("#E1E1E2"), s.Hex("#E1E1E2"), s.RGBA(235, 235, 236, 0.6),
	s.Hex("#EBEBEC"), s.Hex("#FF5551"), s.RGBA(255, 56, 60, 0.20),
}
var btnPressedLit = []s.Color{
	s.Hex("#3592F9"), s.Hex("#E1E1E2"), s.Hex("#E1E1E2"), s.Hex("#EBEBEC"),
	s.Hex("#EBEBEC"), s.Hex("#FF5551"), s.RGBA(255, 56, 60, 0.20),
}

type btnSize struct {
	H, Px, Font float32
}

var btnSizes = map[string]btnSize{
	"sm": {32, 12, 14},
	"md": {36, 16, 14},
	"lg": {40, 16, 16},
}

// BtnOpts 是 StyledButton 的可选项。
type BtnOpts struct {
	Variant  int
	Size     string // sm/md/lg，缺省 md
	Icon     string
	IconOnly bool
	Ghost    bool           // ToggleButton 专用：未选透明底
	Chip     string         // ButtonGroup 尾随小徽（accent-soft 胶囊）
	Fg       func() s.Color // 强制前景（缺省用变体前景）
	Disabled func() bool
}

// StyledButton 复刻旧 StyledButton：胶囊形（圆角 999）、悬停换底、禁用半透。
func StyledButton(label string, o BtnOpts, onPress func()) {
	styledButton(label, nil, o, onPress, 999, false)
}

// StyledButtonDyn 同 StyledButton，但文案随信号函数变。
func StyledButtonDyn(labelFn func() string, o BtnOpts, onPress func()) {
	styledButton("", labelFn, o, onPress, 999, false)
}

func styledButton(label string, labelFn func() string, o BtnOpts, onPress func(), radius float32, noShrink bool) {
	variant := 0
	if o.Variant >= 0 && o.Variant < len(btnVariants) {
		variant = o.Variant
	}
	v := btnVariants[variant]
	sizeName := o.Size
	dims, ok := btnSizes[sizeName]
	if !ok {
		dims = btnSizes["md"]
	}
	fg := v.Fg
	if o.Fg != nil {
		fg = o.Fg
	}
	attrs := []s.Attr{
		s.Height(dims.H), s.Radius(radius), s.Align(s.Center), s.Justify(s.Center),
		s.Background(v.Bg), s.Hover(s.Background(btnHoverLit[variant])), s.Pressed(s.Background(btnPressedLit[variant])),
	}
	if o.IconOnly {
		attrs = append(attrs, s.Width(dims.H), s.Padding(0))
	} else {
		attrs = append(attrs, s.PaddingLeft(dims.Px), s.PaddingRight(dims.Px))
	}
	if v.Border {
		attrs = append(attrs, s.BorderWidth(1), s.BorderColor(BorderC))
	}
	if !noShrink {
		attrs = append(attrs, s.NoShrink(true))
	}
	btn := ui.Button("").Style(s.Of(attrs...))
	if labelFn != nil {
		btn = btn.Label(labelFn)
	} else {
		btn = btn.Label(label)
	}
	if o.Disabled != nil {
		btn = btn.Disabled(o.Disabled)
	}
	btn.OnClick(func() {
		if o.Disabled != nil && o.Disabled() {
			return
		}
		if onPress != nil {
			onPress()
		}
	}).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Dynamic(func() s.Attr {
			if o.Disabled != nil && o.Disabled() {
				return s.Opacity(0.5)
			}
			return s.Opacity(1)
		})).Children(func() {
			if o.Icon != "" {
				IconDyn(o.Icon, 16, fg, 1.75)
			}
			if !o.IconOnly {
				if labelFn != nil {
					ui.Text(labelFn).Style(s.FontSize(dims.Font), s.FontWeight(s.Medium), s.TextColor(fg))
				} else {
					ui.Text(label).Style(s.FontSize(dims.Font), s.FontWeight(s.Medium), s.TextColor(fg))
				}
				if o.Chip != "" {
					ui.Box().Style(s.Radius(999), s.Background(AccentSoft), s.PaddingLeft(7), s.PaddingRight(7), s.PaddingTop(1), s.PaddingBottom(1)).Children(func() {
						ui.Text(o.Chip).Style(s.FontSize(11), s.FontWeight(s.Medium), s.TextColor(AccentSoftFg))
					})
				}
			}
		})
	})
}

// ButtonGroup 是连体按钮组：首尾圆角、段间 1px 竖线（高 50%）。
func ButtonGroup(items []GroupItem, variant int, size string) {
	ui.Row().Style(s.Align(s.Center)).Children(func() {
		for i, it := range items {
			idx := i
			radius := float32(999)
			// 端部圆角在组装时以整胶囊近似：首尾保留 999，中间段直角。
			if idx > 0 && idx < len(items)-1 {
				radius = 0
			}
			styledButton(it.Label, nil, BtnOpts{Variant: variant, Size: size, Icon: it.Icon, IconOnly: it.IconOnly, Chip: it.Chip, Disabled: it.Disabled}, it.OnPress, radius, true)
			if idx < len(items)-1 {
				ui.Box().Style(s.Width(1), s.Height(btnSizes[sizeOrMd(size)].H*0.5), s.Background(s.RGBA(24, 24, 27, 0.15)), s.MarginLeft(-0.5))
			}
		}
	})
}

func sizeOrMd(size string) string {
	if _, ok := btnSizes[size]; ok {
		return size
	}
	return "md"
}

// GroupItem 是 ButtonGroup 的一项。
type GroupItem struct {
	Label    string
	Chip     string
	Icon     string
	IconOnly bool
	Disabled func() bool
	OnPress  func()
}

// CloseButton 是 24x24 圆角关闭钮（default 底、muted 叉）。
func CloseButton(label string, onPress func()) {
	CloseButtonWithIcon("x", label, onPress)
}

// CloseButtonWithIcon 是可换图标的关闭钮（自定义图标档）。
func CloseButtonWithIcon(iconName, label string, onPress func()) {
	ui.Button("").Label(label).Style(s.Width(24), s.Height(24), s.Radius(12), s.Padding(0), s.Background(DefaultBg), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#E1E1E2")))).OnClick(onPress).Children(func() {
		IconDyn(iconName, 14, Muted, 1.75)
	})
}

// ToggleButton 是切换钮：未选 default 底（ghost 时透明）、选中 accent-soft 底与前景。
func ToggleButton(label string, o BtnOpts, selected func() bool, onPress func()) {
	sizeName := o.Size
	dims, ok := btnSizes[sizeName]
	if !ok {
		dims = btnSizes["md"]
	}
	ui.Button("").Label(label).Style(s.Height(dims.H), s.Radius(999), s.Align(s.Center), s.Justify(s.Center), s.PaddingLeft(dims.Px), s.PaddingRight(dims.Px),
		s.Hover(s.Background(s.Hex("#E1E1E2"))),
		s.Dynamic(func() s.Attr {
			if selected != nil && selected() {
				return s.Of(s.Background(AccentSoft), s.TextColor(AccentSoftFg))
			}
			if o.Ghost {
				return s.Of(s.Background(transparent), s.TextColor(Foreground))
			}
			return s.Of(s.Background(DefaultBg), s.TextColor(Foreground))
		})).OnClick(onPress).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
			if o.Icon != "" {
				IconDyn(o.Icon, 16, func() s.Color {
					if selected != nil && selected() {
						return AccentSoftFg()
					}
					return Foreground()
				}, 1.75)
			}
			if !o.IconOnly {
				ui.Text(label).Style(s.FontSize(dims.Font), s.FontWeight(s.Medium), s.Dynamic(func() s.Attr {
					if selected != nil && selected() {
						return s.TextColor(AccentSoftFg)
					}
					return s.TextColor(Foreground)
				}))
			}
		})
	})
}

// ToggleButtonGroup 是切换钮组容器（横排、间距随组）。
func ToggleButtonGroup(children func()) {
	ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(children)
}
