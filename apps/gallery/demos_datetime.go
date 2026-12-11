package main

// [INPUT]: 示例内容对照旧 kit-datetime.tsx 各 Demo（Calendar/RangeCalendar/DateField/DatePicker/DateRangePicker/TimeField）
// [INPUT]: 只读/年选择器/多选/范围限制/不可选/事件标记为旧 web 规格，MyGo 原生 Calendar 不提供，本页收录原生可达组（基本/禁用/默认值/受控/双月）
// [OUTPUT]: 提供日期时间分区示例（Calendar/RangeCalendar/DateField/DatePicker/DateRangePicker/TimeField）
// [POS]: 画廊日期时间分区的活示例
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"time"

	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

func calendarNote(textFn func() string) {
	ui.Text(textFn).Style(s.FontSize(12), s.TextColor(kit.Muted))
}

func calendarNoteStatic(text string) {
	ui.Text(text).Style(s.FontSize(12), s.TextColor(kit.Muted))
}

func ymdKey(t time.Time) string { return t.Format("2006-01-02") }

func demoCalendar() {
	today := time.Now()
	controlled := ui.NewSignal(time.Date(2025, 12, 25, 0, 0, 0, 0, time.Local))
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			d := ui.NewSignal(today)
			kit.Calendar(d)
		})
		kit.DemoBlock("禁用", func() {
			ui.Column().Style(s.Gap(16), s.Align(s.Center)).Children(func() {
				d := ui.NewSignal(today)
				kit.Calendar(d).Disabled(true)
				calendarNoteStatic("日历已禁用")
			})
		})
		kit.DemoBlock("默认值", func() {
			d := ui.NewSignal(time.Date(2025, 2, 14, 0, 0, 0, 0, time.Local))
			kit.Calendar(d)
		})
		kit.DemoBlock("受控用法", func() {
			ui.Column().Style(s.Gap(16), s.Align(s.Center)).Children(func() {
				demoRow(func() {
					kit.StyledButton("今天", kit.BtnOpts{Variant: 2, Size: "sm"}, func() { controlled.Set(today) })
					kit.StyledButton("本周", kit.BtnOpts{Variant: 2, Size: "sm"}, func() {
						controlled.Set(today.AddDate(0, 0, -int(today.Weekday())))
					})
					kit.StyledButton("本月", kit.BtnOpts{Variant: 2, Size: "sm"}, func() {
						controlled.Set(time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, today.Location()))
					})
				})
				kit.Calendar(controlled)
				calendarNote(func() string {
					v := controlled.Get()
					if v.IsZero() {
						return "选中日期：（无）"
					}
					return "选中日期：" + ymdKey(v)
				})
				demoRow(func() {
					kit.StyledButton("设为今天", kit.BtnOpts{Variant: 1, Size: "sm"}, func() { controlled.Set(today) })
					kit.StyledButton("设为圣诞", kit.BtnOpts{Variant: 1, Size: "sm"}, func() {
						controlled.Set(time.Date(2025, 12, 25, 0, 0, 0, 0, time.Local))
					})
					kit.StyledButton("清除", kit.BtnOpts{Variant: 2, Size: "sm"}, func() { controlled.Set(time.Time{}) })
				})
			})
		})
	})
}

func demoRangeCalendar() {
	initial := ui.DateRange{
		Start: time.Date(2025, 9, 8, 0, 0, 0, 0, time.Local),
		End:   time.Date(2025, 9, 14, 0, 0, 0, 0, time.Local),
	}
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			r := ui.NewSignal(initial)
			kit.RangeCalendar(r, 1)
		})
		kit.DemoBlock("双月", func() {
			r := ui.NewSignal(initial)
			kit.RangeCalendar(r, 2)
		})
	})
}

func demoDateField() {
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			d := ui.NewSignal(time.Now())
			ui.Box().Style(s.Width(220)).Children(func() { kit.DateField(d) })
		})
		kit.DemoBlock("带值", func() {
			d := ui.NewSignal(time.Date(2025, 9, 18, 0, 0, 0, 0, time.Local))
			ui.Box().Style(s.Width(220)).Children(func() { kit.DateField(d) })
		})
	})
}

func demoDatePicker() {
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			d := ui.NewSignal(time.Date(2025, 9, 18, 0, 0, 0, 0, time.Local))
			kit.DatePicker(d, 200)
		})
		kit.DemoBlock("静态日历", func() {
			d := ui.NewSignal(time.Date(2025, 9, 18, 0, 0, 0, 0, time.Local))
			kit.Calendar(d)
		})
	})
}

func demoDateRangePicker() {
	initial := ui.DateRange{
		Start: time.Date(2025, 9, 8, 0, 0, 0, 0, time.Local),
		End:   time.Date(2025, 9, 14, 0, 0, 0, 0, time.Local),
	}
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			r := ui.NewSignal(initial)
			kit.DateRangePicker(r, 280)
		})
		kit.DemoBlock("带标签", func() {
			ui.Column().Style(s.Gap(4), s.Align(s.Start)).Children(func() {
				ui.Text("日期范围").Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
				r := ui.NewSignal(initial)
				kit.DateRangePicker(r, 280)
			})
		})
	})
}

func demoTimeField() {
	at := func(h, m int) time.Time {
		now := time.Now()
		return time.Date(now.Year(), now.Month(), now.Day(), h, m, 0, 0, now.Location())
	}
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			tm := ui.NewSignal(at(9, 45))
			ui.Box().Style(s.Width(140)).Children(func() { kit.TimeField(tm) })
		})
		kit.DemoBlock("带值", func() {
			tm := ui.NewSignal(at(18, 30))
			ui.Box().Style(s.Width(140)).Children(func() { kit.TimeField(tm) })
		})
	})
}
