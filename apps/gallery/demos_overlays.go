package main

// [INPUT]: 示例内容对照旧 kit-overlays.tsx 各 Demo（Modal/Dialog/AlertDialog/Drawer/BottomSheet/Popover/Tooltip/Toast）
// [INPUT]: Tooltip 方向/箭头/自定义样式与 Toast 六停靠位为旧 web 规格，MyGo 原生仅文本提示与单一视口，本页按原生口径收录基础/自定义触发两组
// [OUTPUT]: 提供浮层分区示例（Modal/Dialog/AlertDialog/Drawer/BottomSheet/Popover/Tooltip/Toast）
// [POS]: 画廊浮层分区的活示例
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// overlayBtn 是需锚点/全宽时的手动胶囊按钮（36 高，primary=强调档、否则默认底）。
func overlayBtn(label string, primary bool, fill bool, onPress func()) ui.Element {
	bg, fg := kit.DefaultBg, kit.Foreground
	hoverCol := s.Hex("#E1E1E2")
	if primary {
		bg, fg = kit.Accent, kit.AccentFg
		hoverCol = s.Hex("#3592F9")
	}
	width := s.Width(0)
	if fill {
		width = s.Width(s.Fill)
	}
	return ui.Button("").Label(label).Style(
		width, s.Height(36), s.PaddingLeft(16), s.PaddingRight(16), s.Radius(999),
		s.Background(bg), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center),
		s.Hover(s.Background(hoverCol)),
	).OnClick(onPress).Children(func() {
		ui.Text(label).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(fg))
	})
}

// softTrigger 是 AlertDialog 状态组的软底触发钮（36 高圆角满，软底 + 软字）。
func softTrigger(label string, bg, fg func() s.Color, onPress func()) {
	ui.Button("").Label(label).Style(
		s.Height(36), s.PaddingLeft(16), s.PaddingRight(16), s.Radius(999),
		s.Background(bg), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center),
	).OnClick(onPress).Children(func() {
		ui.Text(label).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(fg))
	})
}

func demoModal() {
	open := ui.NewSignal(false)
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			kit.StyledButton("打开模态框", kit.BtnOpts{}, func() { open.Set(true) })
		})
		kit.Modal(open, 360, func() {
			ui.Text("创建项目").Style(s.FontSize(18), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
			ui.Text("一键部署你的新项目。").Style(s.FontSize(14), s.TextColor(kit.Muted))
			ui.Row().Style(s.Justify(s.End), s.Align(s.Center), s.Gap(8), s.PaddingTop(8)).Children(func() {
				kit.StyledButton("取消", kit.BtnOpts{Variant: 1}, func() { open.Set(false) })
				kit.StyledButton("部署", kit.BtnOpts{}, func() { open.Set(false) })
			})
		})
	})
}

func demoDialog() {
	open := ui.NewSignal(false)
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			kit.StyledButton("打开对话框", kit.BtnOpts{Variant: 1}, func() { open.Set(true) })
		})
		kit.Dialog(open, 320, func() {
			ui.Text("对话框标题").Style(s.FontSize(16), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
			ui.Text("对话框描述放这里，可以放任意内容。").Style(s.FontSize(14), s.TextColor(kit.Muted))
			overlayBtn("知道了", true, true, func() { open.Set(false) })
		})
	})
}

func demoAlertDialog() {
	mk := func() *ui.Signal[bool] { return ui.NewSignal(false) }
	basic, accent, success, warning, danger := mk(), mk(), mk(), mk(), mk()
	auto, top, center, bottom := mk(), mk(), mk(), mk()
	sizeXs, sizeSm, sizeMd, sizeLg, sizeCover := mk(), mk(), mk(), mk(), mk()
	customIcon, opaque, blur, transparent := mk(), mk(), mk(), mk()
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			kit.StyledButton("删除项目", kit.BtnOpts{Variant: 5}, func() { basic.Set(true) })
		})
		kit.DemoBlock("状态", func() {
			demoWrap(func() {
				softTrigger("退出登录", kit.AccentSoft, kit.AccentSoftFg, func() { accent.Set(true) })
				softTrigger("完成任务", kit.SuccessSoft, kit.SuccessSoftFg, func() { success.Set(true) })
				softTrigger("放弃更改", kit.WarningSoft, kit.WarningSoftFg, func() { warning.Set(true) })
				softTrigger("注销账户", kit.DangerSoft, kit.DangerSoftFg, func() { danger.Set(true) })
			})
		})
		kit.DemoBlock("方向", func() {
			demoRow(func() {
				kit.StyledButton("自动", kit.BtnOpts{Variant: 1}, func() { auto.Set(true) })
				kit.StyledButton("顶部", kit.BtnOpts{Variant: 1}, func() { top.Set(true) })
				kit.StyledButton("居中", kit.BtnOpts{Variant: 1}, func() { center.Set(true) })
				kit.StyledButton("底部", kit.BtnOpts{Variant: 1}, func() { bottom.Set(true) })
			})
		})
		kit.DemoBlock("尺寸", func() {
			demoRow(func() {
				kit.StyledButton("超小", kit.BtnOpts{Variant: 1}, func() { sizeXs.Set(true) })
				kit.StyledButton("小", kit.BtnOpts{Variant: 1}, func() { sizeSm.Set(true) })
				kit.StyledButton("中", kit.BtnOpts{Variant: 1}, func() { sizeMd.Set(true) })
				kit.StyledButton("大", kit.BtnOpts{Variant: 1}, func() { sizeLg.Set(true) })
				kit.StyledButton("满幅", kit.BtnOpts{Variant: 1}, func() { sizeCover.Set(true) })
			})
		})
		kit.DemoBlock("自定义图标", func() {
			kit.StyledButton("重置密码", kit.BtnOpts{Variant: 1}, func() { customIcon.Set(true) })
		})
		kit.DemoBlock("背景幕形态", func() {
			demoRow(func() {
				kit.StyledButton("不透明", kit.BtnOpts{Variant: 1}, func() { opaque.Set(true) })
				kit.StyledButton("模糊", kit.BtnOpts{Variant: 1}, func() { blur.Set(true) })
				kit.StyledButton("透明", kit.BtnOpts{Variant: 1}, func() { transparent.Set(true) })
			})
		})

		kit.AlertDialog(basic, "确定永久删除项目？", "此操作将永久删除「我的项目」及其全部数据，且无法撤销。", "取消", "删除项目", kit.AlertDialogOpts{Status: "danger", ConfirmDanger: true})
		kit.AlertDialog(accent, "确定退出当前账户？", "退出后需要重新登录才能访问账户，未保存的更改将会丢失。", "保持登录", "退出登录", kit.AlertDialogOpts{Status: "accent"})
		kit.AlertDialog(success, "确定完成此任务？", "任务将标记为已完成并通知所有团队成员，随后移入你的已完成列表。", "暂不", "标记完成", kit.AlertDialogOpts{Status: "success"})
		kit.AlertDialog(warning, "放弃未保存的更改？", "你有未保存的更改，一旦放弃将永久丢失，确定要放弃吗？", "继续编辑", "放弃", kit.AlertDialogOpts{Status: "warning"})
		kit.AlertDialog(danger, "确定注销你的账户？", "此操作将永久注销你的账户，并从服务器删除你的全部数据，无法恢复。", "取消", "注销账户", kit.AlertDialogOpts{Status: "danger", ConfirmDanger: true})
		kit.AlertDialog(auto, "自动方向", "移动端自动停靠底部、桌面端自动居中，以获得最佳体验。", "取消", "确认", kit.AlertDialogOpts{Status: "accent", Placement: "auto"})
		kit.AlertDialog(top, "顶部位置", "对话框位于视口顶部。关键确认通常居中显示以获得最大关注。", "取消", "确认", kit.AlertDialogOpts{Status: "accent", Placement: "top"})
		kit.AlertDialog(center, "居中位置", "对话框位于视口中央。关键确认通常居中显示以获得最大关注。", "取消", "确认", kit.AlertDialogOpts{Status: "accent", Placement: "center"})
		kit.AlertDialog(bottom, "底部位置", "对话框位于视口底部。关键确认通常居中显示以获得最大关注。", "取消", "确认", kit.AlertDialogOpts{Status: "accent", Placement: "bottom"})
		sizes := []struct {
			open  *ui.Signal[bool]
			size  string
			label string
			body  string
		}{
			{sizeXs, "xs", "超小", "此对话框使用「超小」尺寸档。移动端各尺寸自适应为接近全宽以优化阅读；桌面端各档提供不同最大宽度，以适配不同内容需求。"},
			{sizeSm, "sm", "小", "此对话框使用「小」尺寸档。移动端各尺寸自适应为接近全宽以优化阅读；桌面端各档提供不同最大宽度，以适配不同内容需求。"},
			{sizeMd, "md", "中", "此对话框使用「中」尺寸档。移动端各尺寸自适应为接近全宽以优化阅读；桌面端各档提供不同最大宽度，以适配不同内容需求。"},
			{sizeLg, "lg", "大", "此对话框使用「大」尺寸档。移动端各尺寸自适应为接近全宽以优化阅读；桌面端各档提供不同最大宽度，以适配不同内容需求。"},
			{sizeCover, "cover", "满幅", "此对话框使用「满幅」尺寸档，占满全屏并保留边距：移动端 16px、桌面端 40px，圆角与标准内边距不变，适合需要最大宽度的关键确认场景。"},
		}
		for _, sz := range sizes {
			kit.AlertDialog(sz.open, "尺寸："+sz.label, sz.body, "取消", "确认", kit.AlertDialogOpts{Status: "default", Size: sz.size, Icon: "rocket"})
		}
		kit.AlertDialog(customIcon, "重置你的密码？", "我们将向你的邮箱发送密码重置链接，你需要设置新密码才能重新访问账户。", "取消", "发送重置链接", kit.AlertDialogOpts{Status: "warning", Icon: "lock-open"})
		kit.AlertDialog(opaque, "背景幕：不透明", "不透明的深色背景幕完全遮盖背景，让注意力最大程度集中在对话框上。", "取消", "确认", kit.AlertDialogOpts{Status: "accent", Backdrop: "opaque"})
		kit.AlertDialog(blur, "背景幕：模糊", "模糊背景幕柔和地遮盖背景、同时保留视觉上下文。（模糊以实底近似）", "取消", "确认", kit.AlertDialogOpts{Status: "accent", Backdrop: "blur"})
		kit.AlertDialog(transparent, "背景幕：透明", "透明背景幕完全保留背景可见，适合不太关键的确认场景。", "取消", "确认", kit.AlertDialogOpts{Status: "accent", Backdrop: "transparent"})
	})
}

func drawerContent(sideLabel string) func() {
	return func() {
		ui.Text("抽屉标题").Style(s.FontSize(16), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
		ui.Text("抽屉内容放这里（"+sideLabel+"侧）。").Style(s.FontSize(14), s.TextColor(kit.Muted))
	}
}

func demoDrawer() {
	right := ui.NewSignal(false)
	left := ui.NewSignal(false)
	top := ui.NewSignal(false)
	bottom := ui.NewSignal(false)
	demoCol(func() {
		kit.DemoBlock("基础（右侧）", func() {
			kit.StyledButton("打开抽屉", kit.BtnOpts{}, func() { right.Set(true) })
		})
		kit.DemoBlock("方向", func() {
			demoRow(func() {
				kit.StyledButton("左侧", kit.BtnOpts{Variant: 1}, func() { left.Set(true) })
				kit.StyledButton("顶部", kit.BtnOpts{Variant: 1}, func() { top.Set(true) })
				kit.StyledButton("底部", kit.BtnOpts{Variant: 1}, func() { bottom.Set(true) })
				kit.StyledButton("右侧", kit.BtnOpts{Variant: 1}, func() { right.Set(true) })
			})
		})
		kit.Drawer(right, "right", drawerContent("右"))
		kit.Drawer(left, "left", drawerContent("左"))
		kit.Drawer(top, "top", drawerContent("上"))
		kit.Drawer(bottom, "bottom", drawerContent("下"))
	})
}

func demoBottomSheet() {
	basic := ui.NewSignal(false)
	snap := ui.NewSignal(false)
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			kit.StyledButton("打开底部面板", kit.BtnOpts{Variant: 1}, func() { basic.Set(true) })
		})
		kit.DemoBlock("可滚动停靠档", func() {
			kit.StyledButton("打开底部面板", kit.BtnOpts{Variant: 1}, func() { snap.Set(true) })
		})
		kit.BottomSheet(basic, func() {
			ui.Column().Style(s.Gap(12), s.Width(s.Fill), s.Align(s.Center)).Children(func() {
				ui.Row().Style(s.Justify(s.Center), s.Width(s.Fill)).Children(func() {
					ui.Box().Style(s.Width(80), s.Height(80), s.Radius(40), s.Background(kit.SuccessSoft), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
						kit.IconDyn("circle-check", 40, kit.Success, 1.75)
					})
				})
				overlayBtn("立即更新", true, true, func() { basic.Set(false) })
				overlayBtn("稍后", false, true, func() { basic.Set(false) })
			})
		})
		kit.BottomSheet(snap, func() {
			ui.Column().Style(s.Gap(4), s.Width(s.Fill)).Children(func() {
				for _, label := range []string{"通知", "外观", "隐私", "存储", "同步", "快捷键", "高级", "关于"} {
					ui.Row().Style(s.Align(s.Center), s.Justify(s.SpaceBetween), s.Height(44), s.Radius(12), s.PaddingLeft(12), s.PaddingRight(12), s.Background(kit.DefaultBg)).Children(func() {
						ui.Text(label).Style(s.FontSize(14), s.TextColor(kit.Foreground))
						kit.IconDyn("chevron-right", 16, kit.Muted, 1.75)
					})
				}
			})
		})
	})
}

func demoPopover() {
	open := ui.NewSignal(false)
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			btn := overlayBtn("打开气泡卡", false, false, func() { open.Set(!open.Peek()) })
			kit.Popover(btn, open, ui.Placement{Side: ui.SideBottom, Align: s.Start, Offset: 4}, func() {
				ui.Column().Style(s.Width(260), s.Padding(16), s.Gap(4)).Children(func() {
					ui.Text("气泡标题").Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
					ui.Text("这是一个气泡卡，可以放任意内容。").Style(s.FontSize(14), s.TextColor(kit.Muted))
				})
			})
		})
	})
}

func demoTooltip() {
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			demoRow(func() {
				b1 := overlayBtn("悬停查看", true, false, nil)
				kit.Tooltip(b1, "这是一个提示")
				b2 := ui.Button("").Label("更多信息").Style(
					s.Width(36), s.Height(36), s.Radius(999), s.Background(kit.DefaultBg), s.BorderWidth(0),
					s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#E1E1E2"))),
				).Children(func() {
					kit.IconDyn("info", 16, kit.Foreground, 1.75)
				})
				kit.Tooltip(b2, "更多信息")
			})
		})
		kit.DemoBlock("自定义触发器", func() {
			demoRow(func() {
				avatarBox := ui.Box().Children(func() {
					kit.Avatar("王", kit.AvatarOpts{Size: "sm"})
				})
				kit.Tooltip(avatarBox, "王芳 · jane@example.com")
				chipBox := ui.Box().Children(func() {
					kit.Chip("在线", "success", false, true, "md", "circle-check", false, nil)
				})
				kit.Tooltip(chipBox, "王芳当前在线")
				help := ui.Box().Style(s.Radius(999), s.Padding(8), s.Background(kit.AccentSoft), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
					kit.IconDyn("info", 16, kit.AccentSoftFg, 1.75)
				})
				kit.Tooltip(help, "帮助信息：这是一段关于此功能的更详细的提示说明。")
			})
		})
	})
}

func demoToast() {
	ctx := ui.Current()
	push := func(t ui.Toast) {
		ctx.AddToast(t)
	}
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			kit.StyledButton("显示提示", kit.BtnOpts{Variant: 1}, func() {
				push(ui.Toast{
					Title:       "你已收到加入团队的邀请",
					Description: "李雷邀请你加入团队",
					Action:      "忽略",
					OnAction:    func() {},
				})
			})
		})
		kit.DemoBlock("形态", func() {
			demoWrap(func() {
				kit.StyledButton("默认提示", kit.BtnOpts{Variant: 1}, func() {
					push(ui.Toast{Title: "你已收到加入团队的邀请", Description: "李雷邀请你加入团队", Action: "忽略", OnAction: func() {}})
				})
				kit.StyledButton("强调提示", kit.BtnOpts{Variant: 1}, func() {
					push(ui.Toast{Type: "accent", Title: "你还有 2 个额度", Description: "升级付费计划获取更多额度", Action: "升级", OnAction: func() {}})
				})
				kit.StyledButton("成功提示", kit.BtnOpts{Variant: 1}, func() {
					push(ui.Toast{Type: "success", Title: "你已升级套餐", Description: "你可以继续使用团队空间", Action: "账单", OnAction: func() {}})
				})
				kit.StyledButton("警告提示", kit.BtnOpts{Variant: 1}, func() {
					push(ui.Toast{Type: "warning", Title: "你的额度已用完", Description: "升级付费计划以继续使用", Action: "升级", OnAction: func() {}})
				})
				kit.StyledButton("危险提示", kit.BtnOpts{Variant: 1}, func() {
					push(ui.Toast{Type: "error", Title: "存储空间已满", Description: "请删除文件以释放空间。多加这段文字用于演示较长内容的显示效果", Action: "移除", OnAction: func() {}})
				})
			})
		})
		kit.DemoBlock("简单提示", func() {
			demoWrap(func() {
				kit.StyledButton("默认", kit.BtnOpts{Variant: 1}, func() {
					push(ui.Toast{Title: "一条简单消息"})
				})
				kit.StyledButton("成功", kit.BtnOpts{Variant: 1}, func() {
					push(ui.Toast{Type: "success", Title: "操作已完成"})
				})
				kit.StyledButton("信息", kit.BtnOpts{Variant: 1}, func() {
					push(ui.Toast{Type: "accent", Title: "有新版本可用"})
				})
				kit.StyledButton("警告", kit.BtnOpts{Variant: 1}, func() {
					push(ui.Toast{Type: "warning", Title: "请检查你的设置"})
				})
				kit.StyledButton("错误", kit.BtnOpts{Variant: 1}, func() {
					push(ui.Toast{Type: "error", Title: "出现了一些问题"})
				})
			})
		})
	})
}
