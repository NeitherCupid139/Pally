package main

// [INPUT]: 示例内容对照旧 kit-feedback.tsx 各 Demo
// [OUTPUT]: 提供反馈分区示例（Alert/ProgressBar/ProgressCircle/Skeleton/Spinner）
// [POS]: 画廊反馈分区的活示例
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

func demoAlert() {
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			ui.Column().Style(s.Gap(20), s.Width(576)).Children(func() {
				kit.Alert("新功能已上线", kit.AlertOpts{
					Description: "查看我们的最新更新，包括深色模式支持与无障碍功能改进。",
					Width:       576,
				})
				kit.Alert("有可用更新", kit.AlertOpts{
					Status: "accent", Description: "应用有新版本可用。请刷新以获取最新功能与问题修复。",
					ActionLabel: "刷新", Width: 576,
				})
				kit.Alert("无法连接服务器", kit.AlertOpts{
					Status: "danger", Description: "我们遇到连接问题，请尝试以下操作：",
					ActionLabel: "重试", Width: 576,
				})
				kit.Alert("资料更新成功", kit.AlertOpts{Status: "success", Closable: true, Width: 576})
				kit.Alert("正在处理你的请求", kit.AlertOpts{
					Description: "正在同步你的数据，请稍候。", Width: 576,
				})
				kit.Alert("计划维护", kit.AlertOpts{
					Status:      "warning",
					Description: "服务将于 3 月 15 日（周日）凌晨 2:00 至 6:00（UTC）进行计划维护，期间暂时不可用。",
					Width:       576,
				})
			})
		})
		kit.DemoBlock("自定义", func() {
			kit.Alert("支付方式即将过期", kit.AlertOpts{
				Status:      "warning",
				Description: "尾号 4242 的 Visa 卡将于 3 月 28 日到期。请更新账单信息，以免 Pro 订阅中断。",
				Width:       576,
			})
		})
	})
}

func demoProgressBar() {
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			ui.Box().Style(s.Width(320)).Children(func() {
				kit.Track(0.4, "上传中", true, "accent", false)
			})
		})
		kit.DemoBlock("不定进度", func() {
			ui.Box().Style(s.Width(320)).Children(func() {
				kit.Track(0, "加载中…", false, "accent", true)
			})
		})
		kit.DemoBlock("颜色", func() {
			ui.Column().Style(s.Gap(16), s.Width(320)).Children(func() {
				for _, c := range []struct{ key, label string }{
					{"default", "默认"}, {"accent", "强调"}, {"success", "成功"}, {"warning", "警告"}, {"danger", "危险"},
				} {
					kit.Track(0.8, c.label, true, c.key, false)
				}
			})
		})
	})
}

func demoProgressCircle() {
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			kit.ProgressCircle(func() float64 { return 0.4 }, kit.ProgressCircleOpts{})
		})
		kit.DemoBlock("尺寸", func() {
			demoRow(func() {
				for _, sz := range []float32{20, 28, 36} {
					kit.ProgressCircle(func() float64 { return 0.4 }, kit.ProgressCircleOpts{Size: sz})
				}
			})
		})
		kit.DemoBlock("颜色", func() {
			demoRow(func() {
				kit.ProgressCircle(func() float64 { return 0.7 }, kit.ProgressCircleOpts{Color: kit.Foreground})
				kit.ProgressCircle(func() float64 { return 0.7 }, kit.ProgressCircleOpts{Color: kit.Accent})
				kit.ProgressCircle(func() float64 { return 0.7 }, kit.ProgressCircleOpts{Color: kit.Success})
				kit.ProgressCircle(func() float64 { return 0.7 }, kit.ProgressCircleOpts{Color: kit.Warning})
				kit.ProgressCircle(func() float64 { return 0.7 }, kit.ProgressCircleOpts{Color: kit.Danger})
			})
		})
	})
}

func demoSkeleton() {
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			ui.Column().Style(s.Gap(8), s.Width(320)).Children(func() {
				kit.Skeleton(320, 16, 4)
				kit.Skeleton(240, 16, 4)
				kit.Skeleton(160, 16, 4)
			})
		})
		kit.DemoBlock("圆形", func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(16), s.Width(320)).Children(func() {
				kit.Skeleton(40, 40, 20)
				ui.Column().Style(s.Gap(8), s.Grow(1)).Children(func() {
					kit.Skeleton(0, 14, 4)
					kit.Skeleton(200, 14, 4)
				})
			})
		})
		kit.DemoBlock("卡片", func() {
			ui.Column().Style(s.Gap(12), s.Width(320)).Children(func() {
				kit.Skeleton(320, 120, 4)
				kit.Skeleton(320, 16, 4)
				kit.Skeleton(220, 16, 4)
			})
		})
	})
}

func demoSkeletonGroup() {
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			ui.Row().Style(s.Gap(16), s.Width(448)).Children(func() {
				for i := 0; i < 3; i++ {
					ui.Column().Style(s.Grow(1), s.Gap(12)).Children(func() {
						kit.Skeleton(36, 36, 18)
						ui.Column().Style(s.Gap(8)).Children(func() {
							kit.Skeleton(0, 12, 4)
							kit.Skeleton(0, 12, 4)
							kit.Skeleton(80, 12, 4)
						})
					})
				}
			})
		})
	})
}

func demoSpinner() {
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			kit.Spinner(24, nil)
		})
		kit.DemoBlock("尺寸", func() {
			demoRow(func() {
				for _, sz := range []float32{16, 24, 32, 40} {
					kit.Spinner(sz, nil)
				}
			})
		})
		kit.DemoBlock("颜色", func() {
			demoRow(func() {
				kit.Spinner(24, kit.Foreground)
				kit.Spinner(24, kit.Accent)
				kit.Spinner(24, kit.Success)
				kit.Spinner(24, kit.Warning)
				kit.Spinner(24, kit.Danger)
			})
		})
	})
}
