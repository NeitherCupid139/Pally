package kit

// [INPUT]: 规格对照旧 kit-datetime.tsx（Calendar/RangeCalendar/DateField/DatePicker/DateRangePicker/TimeField）；
// [INPUT]: 原生控件为 MyGo ui.Calendar/RangeCalendar/DateInput/DateRangeInput/TimeInput
// [OUTPUT]: 提供 Calendar、RangeCalendar 与 DateField、DatePicker、DateRangePicker、TimeField 薄封装
// [POS]: gallery/kit 的日期时间族；DateField 为分段编辑形态，Picker 为触发器 + 弹层日历形态
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"time"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// Calendar 是单月日历（MyGo 原生 Calendar，选中日由信号持有）。
func Calendar(date *ui.Signal[time.Time]) *ui.CalendarElement {
	return ui.Calendar(date)
}

// RangeCalendar 是区间日历（months > 1 时横排多月，缺省单月）。
func RangeCalendar(r *ui.Signal[ui.DateRange], months int) *ui.RangeCalendarElement {
	c := ui.RangeCalendar(r)
	if months > 1 {
		c.Months(months)
	}
	return c
}

// DateField 是日期字段（分段输入 + 点开日历挑选，MyGo 原生 DateInput）。
func DateField(date *ui.Signal[time.Time]) {
	ui.DateInput(date)
}

// DateRangeField 是日期区间字段（MyGo 原生 DateRangeInput）。
func DateRangeField(r *ui.Signal[ui.DateRange]) {
	ui.DateRangeInput(r)
}

// TimeField 是时间字段（分段输入时分，MyGo 原生 TimeInput）。
func TimeField(tm *ui.Signal[time.Time]) {
	ui.TimeInput(tm)
}

func fmtYmd(t time.Time) string {
	if t.IsZero() {
		return "年/月/日"
	}
	return t.Format("02/01/2006")
}

func fmtRange(r ui.DateRange) string {
	if r.IsZero() {
		return "选择日期范围"
	}
	return fmtYmd(r.Start) + " – " + fmtYmd(r.End)
}

// fieldTrigger 是 Picker 族共用触发器（值文本 + 末位图标，36 高圆角 12）。
func fieldTrigger(labelFn func() string, icon string, width float32, onPress func()) ui.Element {
	if width == 0 {
		width = 200
	}
	btn := ui.Button("").Label("字段").Style(
		s.Width(width), s.Height(36), s.PaddingLeft(12), s.PaddingRight(12), s.Radius(12),
		s.Background(Surface), s.Shadow(ShadowField), s.BorderWidth(0),
		s.Align(s.Center), s.Justify(s.Start), s.Hover(s.Background(s.Hex("#FAFAFA"))),
	).OnClick(onPress).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Width(s.Fill)).Children(func() {
			ui.Text(labelFn).Style(s.FontSize(14), s.TextColor(Foreground), s.Grow(1), s.MinWidth(0))
			IconDyn(icon, 16, Muted, 1.75)
		})
	})
	return btn
}

// DatePicker 是日期选择器（字段触发器 + 弹层日历，点选即收起）。
func DatePicker(date *ui.Signal[time.Time], width float32) {
	open := ui.NewSignal(false)
	btn := fieldTrigger(func() string { return fmtYmd(date.Get()) }, "calendar", width, func() {
		open.Set(!open.Peek())
	})
	ui.Popover(btn, open, func(panel ui.Element) {
		panel.Style(s.Radius(24), s.Background(Surface), s.Shadow(ShadowOverlay), s.Padding(16))
		panel.Children(func() {
			ui.Calendar(date).OnChoose(func(time.Time) { open.Set(false) })
		})
	}, ui.Placement{Side: ui.SideBottom, Align: s.Start, Offset: 4})
}

// DateRangePicker 是日期区间选择器（字段触发器 + 弹层区间日历）。
func DateRangePicker(r *ui.Signal[ui.DateRange], width float32) {
	open := ui.NewSignal(false)
	btn := fieldTrigger(func() string { return fmtRange(r.Get()) }, "calendar", width, func() {
		open.Set(!open.Peek())
	})
	ui.Popover(btn, open, func(panel ui.Element) {
		panel.Style(s.Radius(24), s.Background(Surface), s.Shadow(ShadowOverlay), s.Padding(16))
		panel.Children(func() {
			ui.RangeCalendar(r).OnChoose(func(ui.DateRange) { open.Set(false) })
		})
	}, ui.Placement{Side: ui.SideBottom, Align: s.Start, Offset: 4})
}
