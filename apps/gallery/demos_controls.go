package main

// [INPUT]: 示例内容对照旧 ActionNode/MagneticSelect/GooeyTabs/ContextMeter/StepPlayer/ThinkingTrace/TaskRows/AnimatedNumber/AgentFaceEyes 示例
// [OUTPUT]: 提供控件分区示例（ActionNode/MagneticSelect/GooeyTabs/ContextMeter/StepPlayer/ThinkingTrace/TaskRows/AnimatedNumber/AgentFaceEyes）
// [POS]: 画廊控件分区的活示例
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"fmt"
	"time"

	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

func demoActionNode() {
	last := ui.NewSignal("—")
	demoCol(func() {
		ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
			kit.ActionNode(func(id string) { last.Set(id) })
			ui.Text(func() string { return "最近动作：" + last.Get() }).Style(s.FontSize(12), s.TextColor(kit.Muted))
		})
	})
}

var magItems = []kit.MagItem{
	{ID: "watch", Label: "Watch", Icon: "clock"},
	{ID: "mobile", Label: "Mobile", Icon: "smartphone"},
	{ID: "tablet", Label: "Tablet", Icon: "tablet"},
	{ID: "desktop", Label: "Desktop", Icon: "monitor"},
}

func demoMagneticSelect() {
	selected := ui.NewSignal("mobile")
	demoCol(func() {
		kit.DemoBlock("磁吸选择（选中膨胀）", func() {
			ui.Column().Style(s.Gap(10), s.Align(s.Start)).Children(func() {
				kit.MagneticSelect(magItems, selected)
				ui.Text(func() string { return "当前：" + selected.Get() }).Style(s.FontSize(12), s.TextColor(kit.Muted))
			})
		})
	})
}

func demoGooeyTabs() {
	selected := ui.NewSignal("mobile")
	demoCol(func() {
		kit.DemoBlock("GooeyTabs 液态融球切换", func() {
			ui.Column().Style(s.Gap(10), s.Align(s.Start)).Children(func() {
				kit.GooeyTabs(magItems, selected)
				ui.Text(func() string { return "当前：" + selected.Get() }).Style(s.FontSize(12), s.TextColor(kit.Muted))
			})
		})
	})
}

func demoContextMeter() {
	demoCol(func() {
		kit.DemoBlock("点阵场（点击切换紧凑）", func() {
			kit.ContextMeter()
		})
	})
}

func demoStepPlayer() {
	step := ui.NewSignal(0)
	demoCol(func() {
		ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
			kit.StepPlayer(5, func(i int) { step.Set(i) })
			ui.Text(func() string { return fmt.Sprintf("第 %d 步", step.Get()+1) }).Style(s.FontSize(12), s.TextColor(kit.Muted))
		})
	})
}

func demoThinkingTrace() {
	demoCol(func() {
		kit.DemoBlock("步骤（Steps）", func() { kit.ThinkingTrace("steps") })
		kit.DemoBlock("推理（Reasoning）", func() { kit.ThinkingTrace("reasoning") })
		kit.DemoBlock("检索（Search）", func() { kit.ThinkingTrace("search") })
		kit.DemoBlock("工具与文件差异（Coding）", func() { kit.ThinkingTrace("coding") })
	})
}

func demoTaskRows() {
	ctx := ui.Current()
	stage := ui.NewSignal(0)
	open := ui.NewSignal("index\n")
	durations := []time.Duration{1000 * time.Millisecond, 1000 * time.Millisecond, 1000 * time.Millisecond, 1200 * time.Millisecond}
	var advance func(i int)
	advance = func(i int) {
		if i >= len(durations) {
			return
		}
		ctx.After(durations[i], func() {
			stage.Set(i + 1)
			advance(i + 1)
		})
	}
	ctx.After(durations[0], func() {
		stage.Set(1)
		advance(1)
	})
	rowsFn := func() []kit.TaskRow {
		seq := "pending"
		switch {
		case stage.Get() >= 4:
			seq = "done"
		case stage.Get() == 3:
			seq = "failed"
		}
		return []kit.TaskRow{
			{ID: "verify", Label: "核验供应商档案", Amount: "12 家", Status: "done", Details: []kit.TaskRowDetail{
				{Label: "比对税号与联系方式", Meta: "12/12"}, {Label: "标出过期记录", Meta: "0"},
			}},
			{ID: "index", Label: "生成补货任务清单", Amount: "7 个 SKU", Step: 2, Status: "running", Details: []kit.TaskRowDetail{
				{Label: "读取 POS 导出", Meta: "3 个文件"}, {Label: "评估缺货风险", Meta: "68%"},
			}},
			{ID: "draft", Label: "起草供应商邮件", Amount: "2 封", Step: 3, Status: seq, Retrying: seq == "failed", Details: []kit.TaskRowDetail{
				{Label: "蛋筒供应商跟进", Meta: "草稿"}, {Label: "开心果补货通知", Meta: "草稿"},
			}},
		}
	}
	demoCol(func() {
		kit.DemoBlock("序列（第 3 行 pending → 失败 → 完成）", func() {
			kit.TaskRows(rowsFn, open)
		})
	})
}

func commaNum(v float64) string {
	n := int64(v)
	neg := n < 0
	if neg {
		n = -n
	}
	s := fmt.Sprint(n)
	out := ""
	for i, ch := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			out += ","
		}
		out += string(ch)
	}
	if neg {
		return "-" + out
	}
	return out
}

func demoAnimatedNumber() {
	popVal := ui.NewSignal(12800.0)
	subVal := ui.NewSignal(98.6)
	demoCol(func() {
		kit.DemoBlock("主指标弹入（pop）", func() {
			ui.Column().Style(s.Gap(10), s.Align(s.Start)).Children(func() {
				kit.AnimatedNumber(popVal, commaNum, 44, "pop")
				ui.Row().Style(s.Gap(8)).Children(func() {
					kit.StyledButton("+1", kit.BtnOpts{Variant: 1, Size: "sm"}, func() { popVal.Set(popVal.Peek() + 1) })
					kit.StyledButton("+100", kit.BtnOpts{Variant: 1, Size: "sm"}, func() { popVal.Set(popVal.Peek() + 100) })
					kit.StyledButton("重置", kit.BtnOpts{Variant: 2, Size: "sm"}, func() { popVal.Set(12800) })
				})
			})
		})
		kit.DemoBlock("次级数值微移（subtle）", func() {
			ui.Column().Style(s.Gap(10), s.Align(s.Start)).Children(func() {
				kit.AnimatedNumber(subVal, func(v float64) string { return fmt.Sprintf("%.1f%%", v) }, 28, "subtle")
				ui.Row().Style(s.Gap(8)).Children(func() {
					kit.StyledButton("+0.1", kit.BtnOpts{Variant: 1, Size: "sm"}, func() { subVal.Set(subVal.Peek() + 0.1) })
					kit.StyledButton("重置", kit.BtnOpts{Variant: 2, Size: "sm"}, func() { subVal.Set(98.6) })
				})
			})
		})
	})
}

func demoAgentFaceEyes() {
	demoCol(func() {
		ui.Box().Style(s.Radius(24), s.Background(kit.Surface), s.Shadow(kit.ShadowSurface), s.Padding(24), s.BorderWidth(1), s.BorderColor(kit.BorderC)).Children(func() {
			ui.Column().Style(s.Gap(14), s.Align(s.Start)).Children(func() {
				for row := 0; row < 2; row++ {
					ui.Row().Style(s.Gap(14), s.Wrap(true)).Children(func() {
						for col := 0; col < 5; col++ {
							expr := kit.AgentFaceExpressions[row*5+col]
							e := expr
							ui.Column().Style(s.Align(s.Center), s.Gap(6), s.Width(96)).Children(func() {
								ui.Box().Style(s.Width(96), s.Height(96), s.Radius(22), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
									kit.AgentFaceEyes(func() string { return e }, 76, true)
								})
								ui.Text(kit.AgentFaceExpressionLabels[e]).Style(s.FontSize(11), s.FontWeight(s.Medium), s.TextColor(kit.Muted))
							})
						}
					})
				}
			})
		})
	})
}
