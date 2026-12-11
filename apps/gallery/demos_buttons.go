package main

// [INPUT]: 示例内容对照旧 ButtonDemo（demos.tsx）与 kit-buttons.tsx 的各 Demo
// [OUTPUT]: 提供按钮组六页示例（Button/ButtonGroup/CloseButton/ToggleButton/ToggleButtonGroup/LinkButton）
// [POS]: 画廊按钮分区的活示例；与 kit 按钮族同源渲染
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"time"

	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

var variantNames = []string{"主要", "次要", "三级", "描边", "幽灵", "危险", "柔和危险"}

func demoButton() {
	pending := ui.NewSignal(false)
	ctx := ui.Current()
	startUpload := func() {
		pending.Set(true)
		time.AfterFunc(2*time.Second, func() {
			ctx.Post(func() { pending.Set(false) })
		})
	}
	demoCol(func() {
		kit.DemoBlock("变体", func() {
			demoWrap(func() {
				for i, name := range variantNames {
					kit.StyledButton(name, kit.BtnOpts{Variant: i}, nil)
				}
			})
		})
		kit.DemoBlock("尺寸", func() {
			demoRow(func() {
				kit.StyledButton("小", kit.BtnOpts{Size: "sm"}, nil)
				kit.StyledButton("中", kit.BtnOpts{Size: "md"}, nil)
				kit.StyledButton("大", kit.BtnOpts{Size: "lg"}, nil)
			})
		})
		kit.DemoBlock("带图标", func() {
			demoWrap(func() {
				kit.StyledButton("Create Proposal", kit.BtnOpts{Icon: "plus"}, nil)
				kit.StyledButton("搜索", kit.BtnOpts{Icon: "globe"}, nil)
				kit.StyledButton("添加成员", kit.BtnOpts{Variant: 1, Icon: "plus"}, nil)
				kit.StyledButton("邮件", kit.BtnOpts{Variant: 2, Icon: "mail"}, nil)
				kit.StyledButton("删除", kit.BtnOpts{Variant: 5, Icon: "trash"}, nil)
			})
		})
		kit.DemoBlock("仅图标", func() {
			demoRow(func() {
				kit.StyledButton("更多选项", kit.BtnOpts{Variant: 2, Icon: "ellipsis", IconOnly: true}, nil)
				kit.StyledButton("设置", kit.BtnOpts{Variant: 1, Icon: "settings", IconOnly: true}, nil)
				kit.StyledButton("删除", kit.BtnOpts{Variant: 5, Icon: "trash", IconOnly: true}, nil)
			})
		})
		kit.DemoBlock("加载态", func() {
			ui.Show(pending, func() {
				kit.StyledButton("上传中…", kit.BtnOpts{Icon: "loader-circle"}, nil)
			}, func() {
				kit.StyledButton("上传文件", kit.BtnOpts{Icon: "paperclip"}, startUpload)
			})
		})
		kit.DemoBlock("禁用态", func() {
			demoWrap(func() {
				for i, name := range variantNames {
					v := i
					kit.StyledButton(name, kit.BtnOpts{Variant: v, Disabled: func() bool { return true }}, nil)
				}
			})
		})
	})
}

func demoButtonGroup() {
	picked := ui.NewSignal("")
	type mergeItem struct{ title, desc string }
	merges := []mergeItem{
		{"创建合并提交", "此分支的所有提交都会被添加到基础分支"},
		{"压缩合并", "此分支的 14 个提交会被压缩为基础分支上的一个提交"},
		{"变基合并", "此分支的 14 个提交会被变基并添加到基础分支"},
	}
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			ui.Column().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
				// 合并钮组：主钮 + 分裂下拉（点箭头段开菜单）。
				open := ui.NewSignal(false)
				ui.Row().Style(s.Align(s.Center)).Children(func() {
					kit.StyledButton("合并拉取请求", kit.BtnOpts{Variant: 0}, nil)
					chev := ui.Button("").Label("合并方式").Style(s.Width(36), s.Height(36), s.Radius(999), s.Padding(0), s.Background(kit.Accent), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#3592F9"))), s.MarginLeft(2)).OnClick(func() { open.Set(!open.Peek()) }).Children(func() {
						kit.IconDyn("chevron-down", 16, kit.AccentFg, 1.75)
					})
					ui.Popover(chev, open, func(panel ui.Element) {
						panel.Style(s.Width(290), s.Radius(12), s.Background(kit.Surface), s.Shadow(kit.ShadowOverlay), s.Padding(4))
						panel.Children(func() {
							ui.Column().Style(s.Gap(2), s.Width(s.Fill)).Children(func() {
								for _, it := range merges {
									item := it
									ui.Button("").Label(item.title).Style(s.Width(s.Fill), s.PaddingLeft(12), s.PaddingRight(12), s.PaddingTop(10), s.PaddingBottom(10), s.Radius(8), s.Background(kit.TransparentColor()), s.BorderWidth(0), s.Align(s.Start), s.Justify(s.Start), s.Hover(s.Background(s.Hex("#EBEBEC")))).OnClick(func() {
										picked.Set(item.title)
										open.Set(false)
									}).Children(func() {
										ui.Column().Style(s.Align(s.Start), s.Gap(4)).Children(func() {
											ui.Text(item.title).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
											ui.Text(item.desc).Style(s.FontSize(14), s.TextColor(kit.Muted))
										})
									})
								}
							})
						})
					}, ui.Placement{Side: ui.SideBottom, Align: s.Start, Offset: 4})
				})
				// 分裂钮组三例（次要档：复刻带徽、扫码支付、点赞计数）。
				demoWrap(func() {
					kit.ButtonGroup([]kit.GroupItem{
						{Label: "复刻", Icon: "git-fork", Chip: "24"},
						{Icon: "chevron-down", IconOnly: true},
					}, 2, "md")
					kit.ButtonGroup([]kit.GroupItem{
						{Icon: "qr-code", IconOnly: true},
						{Label: "扫码支付"},
					}, 2, "md")
					kit.ButtonGroup([]kit.GroupItem{
						{Icon: "thumbs-up", Label: "2.4K"},
						{Icon: "thumbs-down", IconOnly: true},
					}, 2, "md")
				})
				ui.Show(func() bool { return picked.Get() != "" }, func() {
					ui.Text(func() string { return "已选：" + picked.Get() }).Style(s.FontSize(14), s.TextColor(kit.Muted))
				})
			})
		})
		kit.DemoBlock("禁用态", func() {
			kit.ButtonGroup([]kit.GroupItem{
				{Label: "合并拉取请求", Disabled: func() bool { return true }},
				{Icon: "chevron-down", IconOnly: true, Disabled: func() bool { return true }},
			}, 0, "md")
		})
	})
}

func demoCloseButton() {
	demoCol(func() {
		kit.DemoBlock("默认", func() {
			kit.CloseButton("关闭", nil)
		})
		kit.DemoBlock("自定义图标", func() {
			demoRow(func() {
				ui.Column().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
					kit.CloseButtonWithIcon("circle-x", "自定义图标", nil)
					ui.Text("自定义图标").Style(s.FontSize(12), s.TextColor(kit.Muted))
				})
				ui.Column().Style(s.Gap(8), s.Align(s.Center)).Children(func() {
					kit.CloseButtonWithIcon("x", "替代图标", nil)
					ui.Text("替代图标").Style(s.FontSize(12), s.TextColor(kit.Muted))
				})
			})
		})
	})
}

func demoToggleButton() {
	liked := ui.NewSignal(false)
	likedBySize := []*ui.Signal[bool]{ui.NewSignal(false), ui.NewSignal(false), ui.NewSignal(false)}
	sizes := []string{"sm", "md", "lg"}
	sizeLabels := []string{"小", "中", "大"}
	toggle := func(sig *ui.Signal[bool]) func() { return func() { sig.Set(!sig.Peek()) } }
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			kit.ToggleButton("喜欢", kit.BtnOpts{Icon: "heart"}, func() bool { return liked.Get() }, toggle(liked))
		})
		kit.DemoBlock("尺寸", func() {
			ui.Column().Style(s.Gap(20), s.Align(s.Start)).Children(func() {
				demoRow(func() {
					for i, sz := range sizes {
						sig := likedBySize[i]
						kit.ToggleButton(sizeLabels[i], kit.BtnOpts{Icon: "heart", Size: sz}, func() bool { return sig.Get() }, toggle(sig))
					}
				})
				demoRow(func() {
					for i, sz := range sizes {
						sig := likedBySize[i]
						kit.ToggleButton("喜欢", kit.BtnOpts{Icon: "heart", Size: sz, IconOnly: true}, func() bool { return sig.Get() }, toggle(sig))
					}
				})
			})
		})
		kit.DemoBlock("形态", func() {
			demoRow(func() {
				kit.ToggleButton("默认", kit.BtnOpts{Icon: "heart"}, func() bool { return false }, nil)
				kit.ToggleButton("幽灵", kit.BtnOpts{Icon: "heart", Ghost: true}, func() bool { return false }, nil)
			})
		})
		kit.DemoBlock("仅图标", func() {
			demoRow(func() {
				kit.ToggleButton("喜欢", kit.BtnOpts{Icon: "heart", IconOnly: true}, func() bool { return false }, nil)
				kit.ToggleButton("收藏", kit.BtnOpts{Icon: "bookmark", IconOnly: true, Ghost: true}, func() bool { return false }, nil)
			})
		})
		kit.DemoBlock("禁用", func() {
			demoRow(func() {
				kit.ToggleButton("喜欢", kit.BtnOpts{Icon: "heart", Disabled: func() bool { return true }}, func() bool { return false }, nil)
				kit.ToggleButton("喜欢", kit.BtnOpts{Icon: "heart", Disabled: func() bool { return true }}, func() bool { return true }, nil)
			})
		})
	})
}

func demoToggleButtonGroup() {
	formatSpecs := []struct {
		id, icon, label string
	}{
		{"bold", "bold", "加粗"},
		{"italic", "italic", "斜体"},
		{"underline", "underline", "下划线"},
		{"strikethrough", "strikethrough", "删除线"},
	}
	multi := ui.NewSignalFunc[map[string]bool](nil, nil)
	isOn := func(id string) bool { return multi.Get()[id] }
	toggleMulti := func(id string) {
		m := map[string]bool{}
		for k, v := range multi.Peek() {
			m[k] = v
		}
		m[id] = !m[id]
		multi.Set(m)
	}
	align := ui.NewSignal("left")
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			demoRow(func() {
				for _, sp := range formatSpecs {
					id := sp.id
					kit.ToggleButton(sp.label, kit.BtnOpts{Icon: sp.icon, IconOnly: true}, func() bool { return isOn(id) }, func() { toggleMulti(id) })
				}
			})
		})
		kit.DemoBlock("选择模式", func() {
			ui.Column().Style(s.Gap(20), s.Align(s.Start)).Children(func() {
				demoRow(func() {
					for _, sp := range []struct {
						id, icon, label string
					}{{"left", "text-align-start", "左对齐"}, {"center", "text-align-center", "居中"}, {"right", "text-align-end", "右对齐"}} {
						id := sp.id
						kit.ToggleButton(sp.label, kit.BtnOpts{Icon: sp.icon}, func() bool { return align.Get() == id }, func() { align.Set(id) })
					}
				})
				demoRow(func() {
					for _, sp := range formatSpecs {
						id := sp.id
						kit.ToggleButton(sp.label, kit.BtnOpts{Icon: sp.icon, IconOnly: true}, func() bool { return isOn(id) }, func() { toggleMulti(id) })
					}
				})
			})
		})
		kit.DemoBlock("连体与分离", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				// 连体：段间无距（紧贴），分离：组距 8——两行第一行紧贴、第二行留距近似旧连体组。
				ui.Row().Style(s.Gap(0)).Children(func() {
					for _, sp := range formatSpecs {
						id := sp.id
						kit.ToggleButton(sp.label, kit.BtnOpts{Icon: sp.icon, IconOnly: true}, func() bool { return isOn(id) }, func() { toggleMulti(id) })
					}
				})
				demoRow(func() {
					for _, sp := range formatSpecs {
						id := sp.id
						kit.ToggleButton(sp.label, kit.BtnOpts{Icon: sp.icon, IconOnly: true}, func() bool { return isOn(id) }, func() { toggleMulti(id) })
					}
				})
			})
		})
	})
}

func demoLinkButton() {
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			demoRow(func() {
				kit.StyledButton("主要链接", kit.BtnOpts{Icon: "arrow-right"}, nil)
				kit.StyledButton("次要链接", kit.BtnOpts{Variant: 1, Icon: "link"}, nil)
				kit.StyledButton("幽灵按钮", kit.BtnOpts{Variant: 4, Icon: "external-link"}, nil)
			})
		})
		kit.DemoBlock("前置图标", func() {
			demoRow(func() {
				kit.StyledButton("文档", kit.BtnOpts{Icon: "book"}, nil)
				kit.StyledButton("GitHub", kit.BtnOpts{Variant: 1, Icon: "github"}, nil)
			})
		})
	})
}
