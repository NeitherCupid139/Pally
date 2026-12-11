package kit

// [INPUT]: 规格对照旧 kit-forms.tsx（Input/SearchField/NumberField/InputOTP/Checkbox/Radio/Switch/Select 等）
// [OUTPUT]: 提供表单族：FieldLabel/Description/FieldError、Input、TextArea、SearchField、NumberField、InputGroup、InputOTP、Checkbox、Radio、Switch、Slider、Select、ComboBox、TextField、Fieldset、Form
// [POS]: gallery/kit 的表单族；画廊示例与真实表单共用同一套框形（36 高、圆角 12、field 影）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"fmt"
	"math"
	"strconv"
	"strings"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// --- 文本件 ---

// FieldLabel 是表单标签（14/500，invalid 转 danger，required 追加 *）。
func FieldLabel(text string, required bool, invalidFn func() bool, disabled bool) {
	label := text
	if required {
		label += " *"
	}
	ui.Text(label).Style(s.FontSize(14), s.FontWeight(s.Medium), s.Opacity(func() float32 {
		if disabled {
			return 0.5
		}
		return 1
	}), s.Dynamic(func() s.Attr {
		if invalidFn != nil && invalidFn() {
			return s.TextColor(Danger)
		}
		return s.TextColor(Foreground)
	}))
}

// FieldDescription 是字段说明（12 muted）。
func FieldDescription(text string, disabled bool) {
	op := float32(1)
	if disabled {
		op = 0.5
	}
	ui.Text(text).Style(s.FontSize(12), s.TextColor(Muted), s.Opacity(op))
}

// FieldErrorText 是字段错误（12 danger）。
func FieldErrorText(text string) {
	ui.Text(text).Style(s.FontSize(12), s.TextColor(Danger))
}

// ErrorMessage 同 FieldErrorText（常驻错误信息档）。
func ErrorMessage(text string) { FieldErrorText(text) }

// --- 输入框框形 ---

func fieldBg(secondary bool) func() s.Color {
	if secondary {
		return DefaultBg
	}
	return Surface
}

func fieldAttrs(secondary, invalid bool, height float32) []s.Attr {
	attrs := []s.Attr{
		s.Height(height), s.Radius(12), s.Background(fieldBg(secondary)),
		s.PaddingLeft(12), s.PaddingRight(12), s.Align(s.Center),
	}
	if invalid {
		attrs = append(attrs, s.BorderWidth(1), s.BorderColor(Danger))
	} else if !secondary {
		attrs = append(attrs, s.Shadow(ShadowField), s.BorderWidth(0))
	}
	return attrs
}

// InputOpts 是 Input 的可选项。
type InputOpts struct {
	Placeholder string
	Secondary   bool
	Disabled    bool
	Invalid     bool
	Width       float32
	OnSubmit    func(string)
}

// Input 是单行字段输入框（36 高、圆角 12；secondary 灰底无影）。
func Input(v *ui.Signal[string], o InputOpts) {
	attrs := fieldAttrs(o.Secondary, o.Invalid, 36)
	if o.Width > 0 {
		attrs = append(attrs, s.Width(o.Width))
	} else {
		attrs = append(attrs, s.Width(s.Fill))
	}
	if o.Disabled {
		attrs = append(attrs, s.Opacity(0.5))
	}
	ui.Row().Style(s.Of(attrs...)).Children(func() {
		in := ui.TextInputBase(v)
		in.Placeholder(o.Placeholder).Style(s.Grow(1), s.MinWidth(0), s.FontSize(14), s.TextColor(Foreground), s.PlaceholderColor(Muted))
		if o.OnSubmit != nil {
			in.OnSubmit(func() { o.OnSubmit(v.Peek()) })
		}
		if o.Disabled {
			in.ReadOnly(true)
		}
	})
}

// TextArea 是多行字段输入（72 高框、内边距 10/12）。
func TextArea(v *ui.Signal[string], o InputOpts) {
	attrs := []s.Attr{
		s.Height(72), s.Radius(12), s.Background(fieldBg(o.Secondary)),
		s.PaddingLeft(12), s.PaddingRight(12), s.PaddingTop(10), s.PaddingBottom(10),
	}
	if o.Invalid {
		attrs = append(attrs, s.BorderWidth(1), s.BorderColor(Danger))
	} else if !o.Secondary {
		attrs = append(attrs, s.Shadow(ShadowField))
	}
	if o.Width > 0 {
		attrs = append(attrs, s.Width(o.Width))
	} else {
		attrs = append(attrs, s.Width(s.Fill))
	}
	if o.Disabled {
		attrs = append(attrs, s.Opacity(0.5))
	}
	ui.Box().Style(s.Of(attrs...)).Children(func() {
		ta := ui.TextAreaBase(v)
		ta.Placeholder(o.Placeholder).Lines(2, 6).Style(s.Grow(1), s.Width(s.Fill), s.FontSize(14), s.LineHeight(20.0/14), s.TextColor(Foreground), s.PlaceholderColor(Muted))
		if o.OnSubmit != nil {
			ta.OnSubmit(func() { o.OnSubmit(v.Peek()) })
		}
		if o.Disabled {
			ta.ReadOnly(true)
		}
	})
}

// SearchOpts 是 SearchField 的可选项。
type SearchOpts struct {
	Placeholder string
	Secondary   bool
	Icon        string
	Shortcut    string
	Disabled    bool
	Invalid     bool
	Width       float32
}

// SearchField 是搜索框（起端图标、末端键帽或清除钮）。
func SearchField(v *ui.Signal[string], o SearchOpts) {
	iconName := o.Icon
	if iconName == "" {
		iconName = "search"
	}
	attrs := fieldAttrs(o.Secondary, o.Invalid, 36)
	attrs = append(attrs, s.Gap(8))
	if o.Width > 0 {
		attrs = append(attrs, s.Width(o.Width))
	} else {
		attrs = append(attrs, s.Width(s.Fill))
	}
	if o.Disabled {
		attrs = append(attrs, s.Opacity(0.5))
	}
	ui.Row().Style(s.Of(attrs...)).Children(func() {
		IconDyn(iconName, 16, Muted, 1.75)
		in := ui.TextInputBase(v)
		ph := o.Placeholder
		if ph == "" {
			ph = "搜索…"
		}
		in.Placeholder(ph).Style(s.Grow(1), s.MinWidth(0), s.FontSize(14), s.TextColor(Foreground), s.PlaceholderColor(Muted))
		if o.Disabled {
			in.ReadOnly(true)
		}
		if o.Shortcut != "" {
			ui.Show(func() bool { return v.Get() == "" }, func() { Kbd(o.Shortcut, false) })
		}
		ui.Show(func() bool { return v.Get() != "" }, func() {
			ui.Button("").Label("清除搜索").Style(s.Width(20), s.Height(20), s.Radius(6), s.Padding(0), s.Background(transparent), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#EBEBEC")))).OnClick(func() { v.Set("") }).Children(func() {
				IconDyn("x", 12, Muted, 1.75)
			})
		})
	})
}

// NumOpts 是 NumberField 的可选项。
type NumOpts struct {
	Min, Max, Step float64
	StepSet        bool
	Format         func(float64) string
	Secondary      bool
	Disabled       bool
	Invalid        bool
	Width          float32
	MinusIcon      string
	PlusIcon       string
}

func clampNum(n float64, o NumOpts) float64 {
	step := o.Step
	if step <= 0 {
		step = 1
	}
	if o.Max > o.Min {
		n = math.Min(o.Max, math.Max(o.Min, n))
	}
	return math.Round(n/step) * step
}

func numFormat(o NumOpts, n float64) string {
	if o.Format != nil {
		return o.Format(n)
	}
	if n == math.Trunc(n) {
		return strconv.FormatInt(int64(n), 10)
	}
	return strconv.FormatFloat(n, 'f', -1, 64)
}

// NumberField 是数字字段（两端步进钮、居中数值、千分位等格式由 Format 决定）。
func NumberField(v *ui.Signal[float64], o NumOpts) {
	minus := o.MinusIcon
	if minus == "" {
		minus = "minus"
	}
	plus := o.PlusIcon
	if plus == "" {
		plus = "plus"
	}
	textSig := ui.NewSignal(numFormat(o, v.Peek()))
	ui.Watch(func() float64 { return v.Get() }, func(n, _ float64) {
		textSig.Set(numFormat(o, n))
	})
	attrs := fieldAttrs(o.Secondary, o.Invalid, 36)
	attrs = append(attrs, s.PaddingLeft(0), s.PaddingRight(0))
	if o.Width > 0 {
		attrs = append(attrs, s.Width(o.Width))
	} else {
		attrs = append(attrs, s.Width(s.Fill))
	}
	if o.Disabled {
		attrs = append(attrs, s.Opacity(0.5))
	}
	ui.Row().Style(s.Of(attrs...)).Children(func() {
		stepper := func(dir float64, iconName string, radiusL bool) {
			r := float32(0)
			_ = r
			st := []s.Attr{
				s.Width(36), s.Height(36), s.Padding(0), s.Background(transparent), s.BorderWidth(0),
				s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#EFEFF0"))),
			}
			if radiusL {
				st = append(st, s.Radius(12))
			} else {
				st = append(st, s.Radius(12))
			}
			ui.Button("").Label(iconName).Style(s.Of(st...)).Disabled(o.Disabled).OnClick(func() {
				v.Set(clampNum(v.Peek()+dir*stepOf(o), o))
			}).Children(func() {
				IconDyn(iconName, 16, Muted, 1.75)
			})
		}
		stepper(-1, minus, true)
		in := ui.TextInputBase(textSig)
		in.Style(s.Grow(1), s.MinWidth(0), s.FontSize(14), s.TextColor(Foreground), s.TextAlign(s.Center))
		in.OnSubmit(func() {
			if n, err := strconv.ParseFloat(strings.TrimSpace(textSig.Peek()), 64); err == nil {
				v.Set(clampNum(n, o))
			} else {
				textSig.Set(numFormat(o, v.Peek()))
			}
		})
		if o.Disabled {
			in.ReadOnly(true)
		}
		stepper(1, plus, false)
	})
}

func stepOf(o NumOpts) float64 {
	if o.Step > 0 {
		return o.Step
	}
	return 1
}

// InputGroup 是前后拼接的输入组：prefix/suffix 槽位（钮或标签）在同框内。
func InputGroup(v *ui.Signal[string], o InputOpts, prefix, suffix func()) {
	attrs := fieldAttrs(o.Secondary, o.Invalid, 36)
	attrs = append(attrs, s.PaddingLeft(0), s.PaddingRight(0))
	if o.Width > 0 {
		attrs = append(attrs, s.Width(o.Width))
	} else {
		attrs = append(attrs, s.Width(s.Fill))
	}
	ui.Row().Style(s.Of(attrs...)).Children(func() {
		if prefix != nil {
			prefix()
		}
		in := ui.TextInputBase(v)
		in.Placeholder(o.Placeholder).Style(s.Grow(1), s.MinWidth(0), s.PaddingLeft(12), s.FontSize(14), s.TextColor(Foreground), s.PlaceholderColor(Muted))
		if suffix != nil {
			suffix()
		}
	})
}

// groupSeg 是 InputGroup 的端段（secondary 灰底、内边距 12）。
func groupSeg(children func()) {
	ui.Box().Style(s.Height(s.Fill), s.Background(SurfaceSecondary), s.PaddingLeft(12), s.PaddingRight(12), s.Align(s.Center), s.Justify(s.Center)).Children(children)
}

// GroupLeading 画输入组的前段容器。
func GroupLeading(children func()) { groupSeg(children) }

// GroupTrailing 画输入组的后段容器。
func GroupTrailing(children func()) { groupSeg(children) }

// OtpOpts 是 InputOTP 的可选项。
type OtpOpts struct {
	Secondary  bool
	Disabled   bool
	Invalid    func() bool
	Pattern    func(rune) bool
	OnComplete func(string)
}

// InputOTP 是验证码格输入（38x40 格、组间分隔线、隐藏原生框承载输入）。
func InputOTP(v *ui.Signal[string], maxLen int, groups []int, o OtpOpts) {
	if groups == nil {
		groups = []int{maxLen}
	}
	ui.Watch(func() string { return v.Get() }, func(raw, _ string) {
		kept := ""
		for _, r := range raw {
			if o.Pattern == nil || o.Pattern(r) {
				kept += string(r)
			}
		}
		runes := []rune(kept)
		if len(runes) > maxLen {
			runes = runes[:maxLen]
			kept = string(runes)
		}
		if kept != raw {
			v.Set(kept)
			return
		}
		if len(runes) == maxLen && o.OnComplete != nil {
			o.OnComplete(kept)
		}
	})
	total := 0
	for _, g := range groups {
		total += g
	}
	_ = total
	slot := func(index int) {
		bg := Surface
		if o.Secondary {
			bg = DefaultBg
		}
		ui.Box().Style(s.Width(38), s.Height(40), s.Radius(12), s.Background(bg), s.Align(s.Center), s.Justify(s.Center),
			s.Dynamic(func() s.Attr {
				attrs := []s.Attr{}
				if !o.Secondary {
					attrs = append(attrs, s.Shadow(ShadowField))
				}
				val := v.Get()
				if o.Invalid != nil && o.Invalid() {
					attrs = append(attrs, s.BorderWidth(1), s.BorderColor(Danger))
				} else if len([]rune(val)) == index {
					attrs = append(attrs, s.BorderWidth(2), s.BorderColor(Accent))
				}
				return s.Of(attrs...)
			})).Children(func() {
			ui.Text(func() string {
				runes := []rune(v.Get())
				if index < len(runes) {
					return string(runes[index])
				}
				return ""
			}).Style(s.FontSize(18), s.LineHeight(24.0/18), s.LetterSpacing(-0.27), s.FontWeight(s.Semibold), s.TextColor(Foreground))
		})
	}
	ui.Box().Style(s.Position(s.Relative)).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
			idx := 0
			for gi, g := range groups {
				if gi > 0 {
					ui.Box().Style(s.Width(16), s.Height(1), s.Background(SeparatorTertiary))
				}
				for j := 0; j < g; j++ {
					slot(idx)
					idx++
				}
			}
		})
		in := ui.TextInputBase(v)
		in.Style(s.Position(s.Absolute), s.Left(0), s.Top(0), s.Width(s.Fill), s.Height(s.Fill), s.TextColor(rgba(0, 0, 0, 0)), s.PlaceholderColor(rgba(0, 0, 0, 0)), s.Opacity(0.01))
		if o.Disabled {
			in.ReadOnly(true)
		}
	})
}

// --- Checkbox / Radio / Switch ---

// CheckOpts 是 Checkbox 的可选项。
type CheckOpts struct {
	Disabled      bool
	Invalid       bool
	Secondary     bool
	Indeterminate bool
}

// Checkbox 复刻旧 Checkbox：16 方框、checked accent 底白勾、invalid danger。
func Checkbox(checked *ui.Signal[bool], label string, o CheckOpts) {
	ui.Button("").Label(label).Style(s.Padding(0), s.Background(transparent), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Start), s.Hover(s.Background(s.RGBA(0, 0, 0, 0))), s.Cursor(s.CursorPointer), s.Opacity(func() float32 {
		if o.Disabled {
			return 0.5
		}
		return 1
	})).Disabled(o.Disabled).OnClick(func() {
		if !o.Disabled {
			checked.Set(!checked.Peek())
		}
	}).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(12)).Children(func() {
			on := func() bool { return checked.Get() || o.Indeterminate }
			ui.Box().Style(s.Width(16), s.Height(16), s.Radius(6), s.Align(s.Center), s.Justify(s.Center),
				s.Dynamic(func() s.Attr {
					attrs := []s.Attr{}
					if on() {
						if o.Invalid {
							attrs = append(attrs, s.Background(Danger))
						} else {
							attrs = append(attrs, s.Background(Accent))
						}
					} else {
						attrs = append(attrs, s.Background(Surface))
						if !o.Secondary {
							attrs = append(attrs, s.Shadow(ShadowField))
						}
						if o.Invalid {
							attrs = append(attrs, s.BorderWidth(1), s.BorderColor(Danger))
						}
					}
					return s.Of(attrs...)
				})).Children(func() {
				ui.Show(func() bool { return checked.Get() }, func() {
					Icon("check", 12, s.Hex("#FFFFFF"), 2.4)
				}, func() {
					ui.Show(func() bool { return o.Indeterminate }, func() {
						Icon("minus", 12, s.Hex("#FFFFFF"), 2.4)
					})
				})
			})
			if label != "" {
				ui.Text(label).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(Foreground))
			}
		})
	})
}

// RadioOpts 是 Radio 的可选项。
type RadioOpts struct {
	Disabled       bool
	Secondary      bool
	IndicatorCheck bool
}

// Radio 复刻旧 Radio：16 圆、选中 accent 底白点（或 ✓）。
func Radio(selected *ui.Signal[string], value, label string, o RadioOpts) {
	isOn := func() bool { return selected.Get() == value }
	ui.Button("").Label(label).Style(s.Padding(0), s.Background(transparent), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Start), s.Hover(s.Background(s.RGBA(0, 0, 0, 0))), s.Cursor(s.CursorPointer), s.Opacity(func() float32 {
		if o.Disabled {
			return 0.5
		}
		return 1
	})).Disabled(o.Disabled).OnClick(func() {
		if !o.Disabled {
			selected.Set(value)
		}
	}).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(12)).Children(func() {
			ui.Box().Style(s.Width(16), s.Height(16), s.Radius(8), s.Align(s.Center), s.Justify(s.Center),
				s.Dynamic(func() s.Attr {
					attrs := []s.Attr{}
					if isOn() {
						attrs = append(attrs, s.Background(Accent))
					} else {
						attrs = append(attrs, s.Background(Surface))
						if !o.Secondary {
							attrs = append(attrs, s.Shadow(ShadowField))
						}
					}
					return s.Of(attrs...)
				})).Children(func() {
				ui.Show(isOn, func() {
					if o.IndicatorCheck {
						ui.Text("✓").Style(s.FontSize(12), s.LineHeight(16.0/12), s.TextColor(Background))
					} else {
						ui.Box().Style(s.Width(6), s.Height(6), s.Radius(3), s.Background(AccentFg))
					}
				})
			})
			if label != "" {
				ui.Text(label).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(Foreground))
			}
		})
	})
}

// SwitchOpts 是 Switch 的可选项。
type SwitchOpts struct {
	Size        string
	Label       string
	LabelBefore bool
	Description string
	IconOn      string
	IconOff     string
	SelectedBg  func() s.Color
	Disabled    bool
}

type switchDims struct {
	trackW, trackH, radius, thumbW, thumbH, thumbRadius, icon float32
}

var switchSizes = map[string]switchDims{
	"sm": {32, 16, 8, 19, 14, 7, 10},
	"md": {40, 20, 10, 22, 16, 8, 12},
	"lg": {48, 24, 12, 26, 20, 10, 12},
}

// Switch 复刻旧 Switch：三档尺寸、标签前后、拇指内图标（开/关）。
func Switch(checked *ui.Signal[bool], o SwitchOpts) {
	dims, ok := switchSizes[o.Size]
	if !ok {
		dims = switchSizes["md"]
	}
	track := func() {
		ui.Button("").Label(o.Label).Style(s.Width(dims.trackW), s.Height(dims.trackH), s.Radius(dims.radius), s.Padding(2), s.BorderWidth(0), s.Align(s.Center), s.Cursor(s.CursorPointer),
			s.Dynamic(func() s.Attr {
				attrs := []s.Attr{
					s.Justify(func() s.Alignment {
						if checked.Get() {
							return s.End
						}
						return s.Start
					}),
				}
				if checked.Get() {
					if o.SelectedBg != nil {
						attrs = append(attrs, s.Background(o.SelectedBg))
					} else {
						attrs = append(attrs, s.Background(Accent))
					}
				} else {
					attrs = append(attrs, s.Background(DefaultBg))
				}
				return s.Of(attrs...)
			})).Disabled(o.Disabled).OnClick(func() {
			if !o.Disabled {
				checked.Set(!checked.Peek())
			}
		}).Children(func() {
			ui.Box().Style(s.Width(dims.thumbW), s.Height(dims.thumbH), s.Radius(dims.thumbRadius), s.Background(s.Hex("#FFFFFF")), s.Shadow(ShadowField), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
				hasIcons := o.IconOn != "" || o.IconOff != ""
				if hasIcons {
					ui.Show(checked, func() {
						if o.IconOn != "" {
							IconDyn(o.IconOn, dims.icon, Foreground, 1.75)
						}
					}, func() {
						if o.IconOff != "" {
							IconDyn(o.IconOff, dims.icon, Muted, 1.75)
						}
					})
				}
			})
		})
	}
	labelCol := func() {
		if o.Label == "" && o.Description == "" {
			return
		}
		ui.Column().Style(s.Gap(1)).Children(func() {
			if o.Label != "" {
				ui.Text(o.Label).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(Foreground))
			}
			if o.Description != "" {
				ui.Text(o.Description).Style(s.FontSize(12), s.TextColor(Muted))
			}
		})
	}
	ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Opacity(func() float32 {
		if o.Disabled {
			return 0.5
		}
		return 1
	})).Children(func() {
		if o.LabelBefore {
			labelCol()
			track()
		} else {
			track()
			labelCol()
		}
	})
}

// SliderOpts 是 Slider 的可选项。
type SliderOpts struct {
	Min, Max float64
	Width    float32
	Disabled bool
	Format   func(float64) string
	Label    string
}

// Slider 是滑杆（MyGo 原生 Slider 套 Kit 尺寸与输出行）。
func Slider(v *ui.Signal[float64], o SliderOpts) {
	min, max := o.Min, o.Max
	if max <= min {
		min, max = 0, 100
	}
	width := o.Width
	if width == 0 {
		width = 320
	}
	format := o.Format
	if format == nil {
		format = func(n float64) string { return fmt.Sprint(n) }
	}
	ui.Column().Style(s.Gap(6), s.Width(width)).Children(func() {
		if o.Label != "" {
			ui.Row().Style(s.Justify(s.SpaceBetween), s.Width(s.Fill)).Children(func() {
				ui.Text(o.Label).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(Foreground))
				ui.Text(func() string { return format(v.Get()) }).Style(s.FontSize(12), s.TextColor(Muted))
			})
		}
		sl := ui.Slider(v, min, max)
		sl.Style(s.Width(width))
		if o.Disabled {
			sl.Disabled(true)
		}
	})
}

// --- Select / ComboBox ---

// SelectItem 是下拉项。
type SelectItem struct {
	ID       string
	Label    string
	Disabled bool
}

// SelectSection 是下拉分区（Title 空 = 分隔线段）。
type SelectSection struct {
	Title string
	Items []SelectItem
}

// SelectOpts 是 Select 的可选项。
type SelectOpts struct {
	Placeholder string
	Secondary   bool
	Stretch     bool
	Width       float32
	PanelWidth  float32
	Clearable   bool
	Disabled    bool
	Indicator   string
}

// SelectSingle 是单选下拉。
func SelectSingle(value *ui.Signal[string], sections []SelectSection, o SelectOpts) {
	open := ui.NewSignal(false)
	findLabel := func(id string) (string, bool) {
		for _, sec := range sections {
			for _, it := range sec.Items {
				if it.ID == id && id != "" {
					return it.Label, true
				}
			}
		}
		return "", false
	}
	// 触发器与面板在同一构建里：面板内容经闭包回调注入 selectTrigger 的空面板不支持，
	// 因此这里直接自建（与 selectTrigger 同形）。
	selectCore(open, func() (string, bool) { return findLabel(value.Get()) }, o, sections, func(id string) bool {
		return value.Get() == id
	}, func(id string) {
		value.Set(id)
		open.Set(false)
	}, func() { value.Set("") })
}

// SelectMulti 是多选下拉（面板不收起）。
func SelectMulti(values *ui.Signal[[]string], sections []SelectSection, o SelectOpts) {
	open := ui.NewSignal(false)
	contains := func(id string) bool {
		for _, v := range values.Get() {
			if v == id {
				return true
			}
		}
		return false
	}
	selectCore(open, func() (string, bool) {
		labels := []string{}
		for _, sec := range sections {
			for _, it := range sec.Items {
				if contains(it.ID) {
					labels = append(labels, it.Label)
				}
			}
		}
		if len(labels) == 0 {
			return "", false
		}
		return strings.Join(labels, ", "), true
	}, o, sections, contains, func(id string) {
		next := []string{}
		found := false
		for _, v := range values.Peek() {
			if v == id {
				found = true
				continue
			}
			next = append(next, v)
		}
		if !found {
			next = append(next, id)
		}
		values.Set(next)
	}, func() { values.Set(nil) })
}

func selectCore(open *ui.Signal[bool], valueText func() (string, bool), o SelectOpts, sections []SelectSection, isSel func(string) bool, onPick func(string), onClear func()) {
	indicator := o.Indicator
	if indicator == "" {
		indicator = "chevron-down"
	}
	attrs := fieldAttrs(o.Secondary, false, 36)
	if o.Width > 0 {
		attrs = append(attrs, s.Width(o.Width))
	} else {
		attrs = append(attrs, s.Width(s.Fill))
	}
	if o.Disabled {
		attrs = append(attrs, s.Opacity(0.5))
	}
	btn := ui.Button("").Label(o.Placeholder).Style(s.Of(attrs...)).Disabled(o.Disabled).OnClick(func() {
		open.Set(!open.Peek())
	}).Children(func() {
		ui.Row().Style(s.Width(s.Fill), s.Align(s.Center), s.Gap(6)).Children(func() {
			ui.Text(func() string {
				if t, ok := valueText(); ok {
					return t
				}
				return o.Placeholder
			}).Style(s.Grow(1), s.MinWidth(0), s.FontSize(14), s.MaxLines(1), s.Dynamic(func() s.Attr {
				if _, ok := valueText(); ok {
					return s.TextColor(Foreground)
				}
				return s.TextColor(Muted)
			}))
			if o.Clearable {
				ui.Show(func() bool { _, ok := valueText(); return ok }, func() {
					ui.Button("").Label("清除").Style(s.Width(20), s.Height(20), s.Radius(6), s.Padding(0), s.Background(transparent), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#EBEBEC")))).OnClick(func() {
						if onClear != nil {
							onClear()
						}
					}).Children(func() {
						IconDyn("x", 12, Muted, 1.75)
					})
				})
			}
			IconDyn(indicator, 16, Muted, 1.75)
		})
	})
	panelWidth := o.PanelWidth
	if panelWidth == 0 {
		panelWidth = 260
	}
	ui.Popover(btn, open, func(panel ui.Element) {
		panel.Style(s.Width(panelWidth), s.Radius(20), s.Background(Surface), s.Shadow(ShadowOverlay), s.Padding(8))
		panel.Children(func() {
			ui.Column().Style(s.Gap(2), s.Width(s.Fill)).Children(func() {
				for _, sec := range sections {
					if sec.Title != "" {
						ui.Text(sec.Title).Style(s.FontSize(11), s.FontWeight(s.Semibold), s.TextColor(Muted), s.PaddingLeft(10), s.PaddingRight(10), s.PaddingTop(8), s.PaddingBottom(4))
					} else {
						ui.Box().Style(s.Height(1), s.Background(SeparatorC), s.MarginTop(4), s.MarginBottom(4), s.MarginLeft(9), s.MarginRight(9))
					}
					for _, it := range sec.Items {
						item := it
						ui.Button("").Label(item.Label).Style(s.Width(s.Fill), s.MinHeight(36), s.PaddingLeft(10), s.PaddingRight(10), s.PaddingTop(9), s.PaddingBottom(9), s.Radius(16), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Start), s.Cursor(s.CursorPointer), s.Hover(s.Background(s.Hex("#EBEBEC"))), s.Dynamic(func() s.Attr {
							if isSel(item.ID) {
								return s.Background(AccentSoft)
							}
							return s.Background(transparent)
						})).Disabled(item.Disabled).OnClick(func() {
							if !item.Disabled {
								onPick(item.ID)
							}
						}).Children(func() {
							ui.Row().Style(s.Align(s.Center), s.Width(s.Fill)).Children(func() {
								ui.Text(item.Label).Style(s.Grow(1), s.MinWidth(0), s.FontSize(14), s.TextColor(Foreground), s.MaxLines(1))
								ui.Show(func() bool { return isSel(item.ID) }, func() {
									IconDyn("check", 14, AccentSoftFg, 2.2)
								})
							})
						})
					}
				}
			})
		})
	}, ui.Placement{Side: ui.SideBottom, Align: s.Start, Offset: 4})
}

// ComboBox 是可输入过滤的下拉（边输入边过滤，点选回填）。
func ComboBox(v *ui.Signal[string], items []string, o InputOpts) {
	open := ui.NewSignal(false)
	attrs := fieldAttrs(o.Secondary, o.Invalid, 36)
	if o.Width > 0 {
		attrs = append(attrs, s.Width(o.Width))
	} else {
		attrs = append(attrs, s.Width(s.Fill))
	}
	frame := ui.Row().Style(s.Of(attrs...)).Children(func() {
		in := ui.TextInputBase(v)
		in.Placeholder(o.Placeholder).Style(s.Grow(1), s.MinWidth(0), s.FontSize(14), s.TextColor(Foreground), s.PlaceholderColor(Muted))
		ui.Button("").Label("展开").Style(s.Width(28), s.Height(28), s.Radius(8), s.Padding(0), s.Background(transparent), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center)).OnClick(func() { open.Set(!open.Peek()) }).Children(func() {
			IconDyn("chevron-down", 16, Muted, 1.75)
		})
	})
	ui.Popover(frame, open, func(panel ui.Element) {
		panel.Style(s.Width(260), s.Radius(20), s.Background(Surface), s.Shadow(ShadowOverlay), s.Padding(8))
		panel.Children(func() {
			ui.Column().Style(s.Gap(2), s.Width(s.Fill)).Children(func() {
				ui.For(func() []string {
					q := strings.ToLower(v.Get())
					out := []string{}
					for _, it := range items {
						if q == "" || strings.Contains(strings.ToLower(it), q) {
							out = append(out, it)
						}
					}
					return out
				}, func(s2 string) string { return s2 }, func(item string) {
					ui.Button("").Label(item).Style(s.Width(s.Fill), s.MinHeight(36), s.PaddingLeft(10), s.PaddingRight(10), s.Radius(16), s.Background(transparent), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Start), s.Hover(s.Background(s.Hex("#EBEBEC")))).OnClick(func() {
						v.Set(item)
						open.Set(false)
					}).Children(func() {
						ui.Text(item).Style(s.FontSize(14), s.TextColor(Foreground))
					})
				})
			})
		})
	}, ui.Placement{Side: ui.SideBottom, Align: s.Start, Offset: 4})
}

// Autocomplete 同 ComboBox（过滤候选），差异只在触发方式，复用 ComboBox 实现。
func Autocomplete(v *ui.Signal[string], items []string, o InputOpts) {
	ComboBox(v, items, o)
}

// --- 组合件 ---

// TextFieldOpts 是 TextField 的可选项。
type TextFieldOpts struct {
	Placeholder string
	Description string
	ErrorText   func() string
	Required    bool
	Secondary   bool
	Disabled    bool
	Width       float32
}

// TextField 是带标签/说明/错误的录入项（纵向 Gap 6）。
func TextField(label string, v *ui.Signal[string], o TextFieldOpts) {
	colAttrs := []s.Attr{s.Gap(6)}
	if o.Width > 0 {
		colAttrs = append(colAttrs, s.Width(o.Width))
	} else {
		colAttrs = append(colAttrs, s.Width(s.Fill))
	}
	ui.Column().Style(s.Of(colAttrs...)).Children(func() {
		if label != "" {
			FieldLabel(label, o.Required, func() bool { return o.ErrorText != nil && o.ErrorText() != "" }, o.Disabled)
		}
		Input(v, InputOpts{Placeholder: o.Placeholder, Secondary: o.Secondary, Disabled: o.Disabled, Invalid: o.ErrorText != nil && o.ErrorText() != "", Width: o.Width})
		if o.Description != "" {
			FieldDescription(o.Description, o.Disabled)
		}
		if o.ErrorText != nil {
			ui.Show(func() bool { return o.ErrorText() != "" }, func() {
				ui.Text(func() string { return o.ErrorText() }).Style(s.FontSize(12), s.TextColor(Danger))
			})
		}
	})
}

// Fieldset 是字段集（ legend 标签 + 内容列）。
func Fieldset(legend string, children func()) {
	ui.Column().Style(s.Gap(12)).Children(func() {
		if legend != "" {
			FieldLabel(legend, false, nil, false)
		}
		children()
	})
}

// Form 是表单列容器（纵向 Gap 12，提交钮由内容自带）。
func Form(children func()) {
	ui.Column().Style(s.Gap(12)).Children(children)
}
