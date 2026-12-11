package main

// [INPUT]: 示例内容对照旧 kit-charts.tsx ChartDemo 六形态与 kit-charts-data.ts 数据集（shadcn 示例原数）
// [OUTPUT]: 提供图表分区示例（面积/柱状/折线/饼/雷达/径向各一款）
// [POS]: 画廊交互分区的活示例
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

var chartMonths = []string{"1月", "2月", "3月", "4月", "5月", "6月"}

var chartDesktop = kit.ChartSeries{Label: "桌面端", Color: kit.ChartColors[0], Values: []float64{186, 305, 237, 73, 209, 214}}
var chartMobile = kit.ChartSeries{Label: "移动端", Color: kit.ChartColors[1], Values: []float64{80, 200, 120, 190, 130, 140}}

var chartBrowsers = []kit.PieSlice{
	{Label: "Chrome", Value: 275, Color: kit.ChartColors[0]},
	{Label: "Safari", Value: 200, Color: kit.ChartColors[1]},
	{Label: "Firefox", Value: 187, Color: kit.ChartColors[2]},
	{Label: "Edge", Value: 173, Color: kit.ChartColors[3]},
	{Label: "Other", Value: 90, Color: kit.ChartColors[4]},
}

func demoChart() {
	activityLabels := []string{"7/15", "7/16", "7/17", "7/18", "7/19", "7/20"}
	demoCol(func() {
		ui.Text("六种基础形态各一款；渐变、堆叠、数据点、提示框样式等都是同一种图的变体。").Style(s.FontSize(12), s.TextColor(kit.Muted))
		demoWrap(func() {
			kit.ChartCard("面积图", "近 6 个月访客", []kit.ChartLegendItem{
				{Label: "桌面端", Color: kit.ChartColors[0]}, {Label: "移动端", Color: kit.ChartColors[1]},
			}, "2024 年 1 月至 6 月", 340, func() {
				kit.AreaChart(308, 180, chartMonths, []kit.ChartSeries{chartDesktop, chartMobile})
			})
			kit.ChartCard("柱状图", "近 6 个月访客", []kit.ChartLegendItem{
				{Label: "桌面端", Color: kit.ChartColors[0]}, {Label: "移动端", Color: kit.ChartColors[1]},
			}, "2024 年 1 月至 6 月", 340, func() {
				kit.BarChart(308, 180, chartMonths, []kit.ChartSeries{chartDesktop, chartMobile})
			})
			kit.ChartCard("折线图", "一周运动消耗", []kit.ChartLegendItem{
				{Label: "跑步", Color: kit.ChartColors[0]}, {Label: "游泳", Color: kit.ChartColors[1]},
			}, "2024 年 7 月 15 日至 20 日", 340, func() {
				kit.LineChart(308, 180, activityLabels, []kit.ChartSeries{
					{Label: "跑步", Color: kit.ChartColors[0], Values: []float64{450, 380, 520, 140, 600, 480}},
					{Label: "游泳", Color: kit.ChartColors[1], Values: []float64{300, 420, 120, 550, 350, 400}},
				})
			})
			legend := []kit.ChartLegendItem{}
			for _, b := range chartBrowsers {
				legend = append(legend, kit.ChartLegendItem{Label: b.Label, Color: b.Color})
			}
			kit.ChartCard("饼图", "浏览器份额", legend, "", 340, func() {
				ui.Row().Style(s.Justify(s.Center), s.Width(s.Fill)).Children(func() {
					kit.PieChart(200, 200, chartBrowsers, false)
				})
			})
			kit.ChartCard("雷达图", "六个月桌面端与移动端", []kit.ChartLegendItem{
				{Label: "桌面端", Color: kit.ChartColors[0]}, {Label: "移动端", Color: kit.ChartColors[1]},
			}, "", 340, func() {
				ui.Row().Style(s.Justify(s.Center), s.Width(s.Fill)).Children(func() {
					kit.RadarChart(220, 220, chartMonths, []kit.ChartSeries{chartDesktop, chartMobile})
				})
			})
			kit.ChartCard("径向图", "浏览器份额", legend, "", 340, func() {
				ui.Row().Style(s.Justify(s.Center), s.Width(s.Fill)).Children(func() {
					kit.RadialChart(220, 220, chartBrowsers, "925", "访客")
				})
			})
		})
	})
}
