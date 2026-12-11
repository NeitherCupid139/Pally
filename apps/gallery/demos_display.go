package main

// [INPUT]: 示例内容对照旧 kit-display.tsx 各 Demo（Chip/Badge/Avatar/AvatarGroup/Card/Separator/Surface/Toolbar/Table/Typography/Kbd）
// [OUTPUT]: 提供数据展示分区示例
// [POS]: 画廊数据展示分区的活示例
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

func demoChip() {
	removed := ui.NewSignal(false)
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			kit.Chip("默认", "default", false, false, "md", "", false, nil)
		})
		kit.DemoBlock("颜色", func() {
			demoWrap(func() {
				kit.Chip("强调", "accent", false, true, "md", "", false, nil)
				kit.Chip("成功", "success", false, true, "md", "", false, nil)
				kit.Chip("警告", "warning", false, true, "md", "", false, nil)
				kit.Chip("危险", "danger", false, true, "md", "", false, nil)
				kit.Chip("默认", "default", false, true, "md", "", false, nil)
			})
		})
		kit.DemoBlock("实底形态", func() {
			demoWrap(func() {
				kit.Chip("实底", "accent", true, false, "md", "", false, nil)
				kit.Chip("实底", "success", true, false, "md", "", false, nil)
				kit.Chip("实底", "warning", true, false, "md", "", false, nil)
				kit.Chip("实底", "danger", true, false, "md", "", false, nil)
			})
		})
		kit.DemoBlock("尺寸", func() {
			demoRow(func() {
				kit.Chip("小", "accent", false, true, "sm", "", false, nil)
				kit.Chip("中", "accent", false, true, "md", "", false, nil)
				kit.Chip("大", "accent", false, true, "lg", "", false, nil)
			})
		})
		kit.DemoBlock("带关闭按钮", func() {
			demoRow(func() {
				ui.Show(func() bool { return !removed.Get() }, func() {
					kit.Chip("可移除", "accent", false, true, "md", "", true, func() { removed.Set(true) })
				})
				kit.Chip("已弃用", "danger", false, true, "md", "", true, nil)
			})
		})
	})
}

func demoBadge() {
	colors := []string{"default", "accent", "success", "warning", "danger"}
	variants := []struct {
		label, key string
	}{{"主要", "primary"}, {"次要", "secondary"}, {"柔和", "soft"}}
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			demoRow(func() {
				kit.BadgeAnchor(func() {
					kit.Avatar("张", kit.AvatarOpts{Size: "md"})
					kit.BadgeOn("5", kit.BadgeOpts{Color: "danger", Size: "sm"})
				})
				kit.BadgeAnchor(func() {
					kit.Avatar("B", kit.AvatarOpts{Size: "md"})
					kit.BadgeOn("新", kit.BadgeOpts{Color: "accent", Size: "sm"})
				})
				kit.BadgeAnchor(func() {
					kit.Avatar("S", kit.AvatarOpts{Size: "md"})
					kit.BadgeOn("", kit.BadgeOpts{Color: "success", Size: "sm", Placement: "bottom-right"})
				})
			})
		})
		kit.DemoBlock("形态", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				for _, c := range colors {
					ui.Row().Style(s.Align(s.Center), s.Gap(12)).Children(func() {
						ui.Text(c).Style(s.FontSize(14), s.FontWeight(s.Semibold), s.TextColor(kit.Muted), s.Width(64))
						for _, v := range variants {
							kit.BadgeAnchor(func() {
								kit.Avatar("5", kit.AvatarOpts{Size: "sm"})
								kit.BadgeOn("5", kit.BadgeOpts{Color: c, Variant: v.key, Size: "sm"})
							})
						}
					})
				}
			})
		})
		kit.DemoBlock("尺寸", func() {
			demoRow(func() {
				for _, sz := range []string{"sm", "md", "lg"} {
					kit.BadgeAnchor(func() {
						kit.Avatar("5", kit.AvatarOpts{Size: "md"})
						kit.BadgeOn("5", kit.BadgeOpts{Color: "danger", Size: sz})
					})
				}
			})
		})
		kit.DemoBlock("颜色", func() {
			demoRow(func() {
				for _, c := range colors {
					kit.BadgeStandalone("5", kit.BadgeOpts{Color: c, Size: "sm", Standalone: true})
				}
			})
		})
		kit.DemoBlock("位置", func() {
			demoRow(func() {
				for _, p := range []string{"top-right", "top-left", "bottom-right", "bottom-left"} {
					kit.BadgeAnchor(func() {
						kit.Avatar("5", kit.AvatarOpts{Size: "md"})
						kit.BadgeOn("", kit.BadgeOpts{Color: "accent", Size: "sm", Placement: p})
					})
				}
			})
		})
	})
}

func demoAvatar() {
	colors := []string{"default", "accent", "success", "warning", "danger"}
	labels := map[string]string{"default": "DF", "accent": "AC", "success": "SC", "warning": "WR", "danger": "DG"}
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			demoRow(func() {
				kit.Avatar("张", kit.AvatarOpts{})
				kit.Avatar("B", kit.AvatarOpts{Color: "accent"})
				kit.Avatar("JR", kit.AvatarOpts{})
			})
		})
		kit.DemoBlock("尺寸", func() {
			demoRow(func() {
				kit.Avatar("SM", kit.AvatarOpts{Size: "sm"})
				kit.Avatar("MD", kit.AvatarOpts{Size: "md"})
				kit.Avatar("LG", kit.AvatarOpts{Size: "lg"})
			})
		})
		kit.DemoBlock("颜色", func() {
			demoRow(func() {
				for _, c := range colors {
					kit.Avatar(labels[c], kit.AvatarOpts{Color: c})
				}
			})
		})
		kit.DemoBlock("形态", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				for _, row := range []struct {
					label string
					make  func(color string) kit.AvatarOpts
					text  string
				}{
					{"字母", func(c string) kit.AvatarOpts { return kit.AvatarOpts{Color: c} }, "AG"},
					{"柔和字母", func(c string) kit.AvatarOpts { return kit.AvatarOpts{Color: c, Soft: true} }, "AG"},
					{"图标", func(c string) kit.AvatarOpts { return kit.AvatarOpts{Color: c, Icon: "user"} }, ""},
					{"柔和图标", func(c string) kit.AvatarOpts { return kit.AvatarOpts{Color: c, Soft: true, Icon: "user"} }, ""},
				} {
					ui.Row().Style(s.Align(s.Center), s.Gap(12)).Children(func() {
						ui.Text(row.label).Style(s.FontSize(12), s.TextColor(kit.Muted), s.Width(56))
						for _, c := range colors {
							kit.Avatar(row.text, row.make(c))
						}
					})
				}
			})
		})
		kit.DemoBlock("回退内容", func() {
			demoRow(func() {
				kit.Avatar("张", kit.AvatarOpts{})
				kit.Avatar("", kit.AvatarOpts{Icon: "user"})
				kit.Avatar("NA", kit.AvatarOpts{Color: "accent"})
			})
		})
	})
}

func demoAvatarGroup() {
	names := []string{"张伟", "李娜", "陈雨", "王强", "林芳"}
	texts := []string{"张", "李", "陈", "王", "林"}
	colors := []string{"accent", "success", "warning", "danger", "default"}
	opts5 := make([]kit.AvatarOpts, 5)
	for i := range opts5 {
		opts5[i] = kit.AvatarOpts{Color: colors[i], Ring: true}
	}
	_ = names
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			kit.AvatarGroup(opts5[:4], texts[:4], 0)
		})
		kit.DemoBlock("最大数量", func() {
			kit.AvatarGroup(opts5, texts, 3)
		})
		kit.DemoBlock("带计数", func() {
			small := make([]kit.AvatarOpts, 3)
			for i := range small {
				small[i] = kit.AvatarOpts{Size: "sm", Color: colors[i], Ring: true}
			}
			kit.AvatarGroup(small, texts[:3], 0)
		})
		kit.DemoBlock("尺寸", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				for _, sz := range []string{"sm", "md", "lg"} {
					list := make([]kit.AvatarOpts, 4)
					for i := range list {
						list[i] = kit.AvatarOpts{Size: sz, Color: colors[i], Ring: true}
					}
					kit.AvatarGroup(list, texts[:4], 0)
				}
			})
		})
	})
}

func demoCard() {
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			kit.Card("default", 360, func() {
				kit.CardHeader(func() {
					kit.CardTitle("成为 Acme 创作者！")
					kit.CardDescription("加入创作者计划，开始你的创作之旅。提交申请后，我们将在 5 个工作日内回复。")
				})
				kit.CardContent(func() {
					kit.StyledButton("立即申请", kit.BtnOpts{}, nil)
				})
			})
		})
		kit.DemoBlock("形态", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				for _, item := range []struct {
					variant, title, desc string
				}{
					{"default", "默认卡片", "白色表面 + 柔影，日常内容的默认承载。"},
					{"secondary", "次级卡片", "次级表面，适合分组内的嵌套区块。"},
					{"tertiary", "三级卡片", "三级表面，最低强调的垫底。"},
					{"transparent", "透明卡片", "无底无影，内容直接落在页面上。"},
				} {
					it := item
					kit.Card(it.variant, 360, func() {
						kit.CardTitle(it.title)
						kit.CardDescription(it.desc)
					})
				}
			})
		})
		kit.DemoBlock("横向布局", func() {
			kit.Card("default", 420, func() {
				kit.CardHeader(func() {
					kit.CardTitle("横向卡片")
					kit.CardDescription("标题与内容横排，适合列表行样式的卡片。")
				})
			})
		})
		kit.DemoBlock("带头像", func() {
			kit.Card("default", 360, func() {
				ui.Row().Style(s.Align(s.Center), s.Gap(12)).Children(func() {
					kit.Avatar("张", kit.AvatarOpts{})
					ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
						kit.CardTitle("张伟")
						ui.Text("产品设计师").Style(s.FontSize(12), s.TextColor(kit.Muted))
					})
					kit.StyledButton("关注", kit.BtnOpts{Variant: 2, Size: "sm"}, nil)
				})
			})
		})
	})
}

func demoSeparator() {
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			ui.Column().Style(s.Gap(12), s.Width(320)).Children(func() {
				ui.Text("上方内容").Style(s.FontSize(14), s.TextColor(kit.Foreground))
				kit.Separator()
				ui.Text("下方内容").Style(s.FontSize(14), s.TextColor(kit.Foreground))
			})
		})
		kit.DemoBlock("垂直", func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(16), s.Height(40)).Children(func() {
				ui.Text("左").Style(s.FontSize(14), s.TextColor(kit.Foreground))
				kit.SeparatorVertical()
				ui.Text("中").Style(s.FontSize(14), s.TextColor(kit.Foreground))
				kit.SeparatorVertical()
				ui.Text("右").Style(s.FontSize(14), s.TextColor(kit.Foreground))
			})
		})
	})
}

func demoSurface() {
	demoCol(func() {
		kit.DemoBlock("默认", func() {
			kit.SurfacePanel("default", 360, func() {
				ui.Text("默认表面（白色）").Style(s.FontSize(14), s.TextColor(kit.Foreground))
			})
		})
		kit.DemoBlock("次级与三级", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				kit.SurfacePanel("secondary", 360, func() {
					ui.Text("次级表面").Style(s.FontSize(14), s.TextColor(kit.Foreground))
				})
				kit.SurfacePanel("tertiary", 360, func() {
					ui.Text("三级表面").Style(s.FontSize(14), s.TextColor(kit.Foreground))
				})
			})
		})
	})
}

func demoToolbar() {
	toolBtn := func(iconName, label string) func() {
		return func() {
			kit.ToggleButton(label, kit.BtnOpts{Icon: iconName, IconOnly: true}, func() bool { return false }, nil)
		}
	}
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			kit.Toolbar(func() {
				toolBtn("bold", "粗体")()
				toolBtn("italic", "斜体")()
				toolBtn("underline", "下划线")()
				toolBtn("strikethrough", "删除线")()
			})
		})
	})
}

func demoTable() {
	headers := []string{"姓名", "职位", "状态", "邮箱"}
	rows := [][]string{
		{"李静", "首席执行官", "在职", "kate@acme.com"},
		{"张伟", "首席技术官", "在职", "john@acme.com"},
		{"王芳", "首席营销官", "休假", "sara@acme.com"},
		{"王强", "首席财务官", "在职", "michael@acme.com"},
		{"陈雨", "产品经理", "停用", "emily@acme.com"},
		{"吴磊", "设计负责人", "在职", "davis@acme.com"},
	}
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			kit.Table(headers, rows)
		})
	})
}

func demoTypography() {
	samples := []struct {
		label string
		size  float32
		w     s.Weight
	}{
		{"标题 1", 40, s.Bold},
		{"标题 2", 32, s.Bold},
		{"标题 3", 26, s.Bold},
		{"标题 4", 21, s.Bold},
		{"题目", 17, s.Medium},
		{"正文", 14, s.Regular},
	}
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				for _, smp := range samples {
					ui.Text(smp.label).Style(s.FontSize(smp.size), s.FontWeight(smp.w), s.TextColor(kit.Foreground))
				}
				ui.Text("敏捷的棕色狐狸跳过了懒惰的狗。The quick brown fox jumps over the lazy dog.").Style(s.FontSize(14), s.TextColor(kit.Muted))
			})
		})
		kit.DemoBlock("尺寸", func() {
			ui.Column().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
				ui.Text("大号文字").Style(s.FontSize(24), s.FontWeight(s.Bold), s.TextColor(kit.Foreground))
				kit.TextHeading("中号文字")
				kit.TextBody("小号文字")
				kit.TextCaption("极小弱化文字")
			})
		})
		kit.DemoBlock("弱化", func() {
			kit.TextMuted("这是一段弱化颜色的正文，适合次要说明。")
		})
	})
}

func demoKbd() {
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(6)).Children(func() {
				kit.Kbd("⌘", false)
				kit.Kbd("K", false)
			})
		})
		kit.DemoBlock("组合键", func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(6)).Children(func() {
				kit.Kbd("Ctrl", false)
				ui.Text("+").Style(s.FontSize(14), s.TextColor(kit.Muted))
				kit.Kbd("Shift", false)
				ui.Text("+").Style(s.FontSize(14), s.TextColor(kit.Muted))
				kit.Kbd("P", false)
			})
		})
	})
}
