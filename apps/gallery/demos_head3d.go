package main

// [INPUT]: 示例内容对照旧 AgentHead3DDemo（13 款角色 × 6 状态选择 + 76px 小档平铺）
// [INPUT]: 本体为 kit.AgentHead3D 真移植（体积切片 + 棚拍光影 + 贴纸表情 + 呼吸微动状态机）
// [OUTPUT]: 提供 AgentHead3D 示例（角色/状态双选择器、呼吸开关、大档 212 + 小档 76 平铺）
// [POS]: 画廊控件分区的活示例
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

var head3DCharacters = []struct{ ID, Label string }{
	{"plant", "盆栽"}, {"book", "书本"}, {"mug", "咖啡杯"}, {"bulb", "灯泡"}, {"cactus", "仙人掌"},
	{"camera", "相机"}, {"alarm", "闹钟"}, {"rocket", "火箭"}, {"headphones", "耳机"}, {"console", "掌机"},
	{"trophy", "奖杯"}, {"apple", "苹果"}, {"tv", "小电视"},
}

func demoAgentHead3D() {
	charIdx := ui.NewSignal(0)
	stateIdx := ui.NewSignal(0)
	animated := ui.NewSignal(true)
	states := kit.AgentFaceStates
	head := func(id string, size float32) {
		ui.Show(func() bool { return animated.Get() }, func() {
			kit.AgentHead3D(
				func() string { return id },
				func() string { return states[stateIdx.Get()] },
				size, true)
		}, func() {
			kit.AgentHead3D(
				func() string { return id },
				func() string { return states[stateIdx.Get()] },
				size, false)
		})
	}
	pill := func(label string, active func() bool, onPress func()) {
		kit.StyledButton(label, kit.BtnOpts{Variant: 4, Size: "sm", Fg: func() s.Color {
			if active() {
				return kit.Accent()
			}
			return kit.Foreground()
		}}, onPress)
	}
	demoCol(func() {
		ui.Column().Style(s.Gap(14), s.Align(s.Center), s.Width(560)).Children(func() {
			ui.Show(func() bool { return animated.Get() }, func() {
				kit.AgentHead3D(
					func() string { return head3DCharacters[charIdx.Get()].ID },
					func() string { return states[stateIdx.Get()] },
					212, true)
			}, func() {
				kit.AgentHead3D(
					func() string { return head3DCharacters[charIdx.Get()].ID },
					func() string { return states[stateIdx.Get()] },
					212, false)
			})
			ui.Text(func() string {
				return head3DCharacters[charIdx.Get()].Label + " · " + kit.AgentFaceStateLabels[states[stateIdx.Get()]]
			}).Style(s.FontSize(13), s.TextColor(kit.Muted))
			ui.Row().Style(s.Gap(6), s.Wrap(true), s.Justify(s.Center)).Children(func() {
				for i, c := range head3DCharacters {
					pos := i
					pill(c.Label, func() bool { return charIdx.Get() == pos }, func() { charIdx.Set(pos) })
				}
			})
			ui.Row().Style(s.Gap(6), s.Wrap(true), s.Justify(s.Center)).Children(func() {
				for i, st := range states {
					pos := i
					pill(kit.AgentFaceStateLabels[st], func() bool { return stateIdx.Get() == pos }, func() { stateIdx.Set(pos) })
				}
				kit.StyledButtonDyn(func() string {
					if animated.Get() {
						return "呼吸中"
					}
					return "已静止"
				}, kit.BtnOpts{Variant: 1, Size: "sm"}, func() { animated.Set(!animated.Peek()) })
			})
			ui.Text("小档平铺（76px，与上方同状态同动效开关）：").Style(s.FontSize(12), s.TextColor(kit.Muted))
			ui.Row().Style(s.Gap(10), s.Wrap(true), s.Justify(s.Center)).Children(func() {
				for _, c := range head3DCharacters {
					ch := c
					ui.Column().Style(s.Align(s.Center), s.Gap(3)).Children(func() {
						head(ch.ID, 76)
						ui.Text(ch.Label).Style(s.FontSize(10), s.TextColor(kit.Muted))
					})
				}
			})
		})
	})
}
