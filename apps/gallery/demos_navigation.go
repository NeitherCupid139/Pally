package main

// [INPUT]: 示例内容对照旧 kit-navigation.tsx 各 Demo 与 demos.tsx 的 Accordion
// [OUTPUT]: 提供导航分区示例（Tabs/Breadcrumbs/Pagination/Link/Disclosure/DisclosureGroup/Accordion/Menu/Dropdown）
// [POS]: 画廊导航分区的活示例
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

func demoTabs() {
	idx := ui.NewSignal(0)
	smIdx := ui.NewSignal(0)
	panels := []string{"查看你的项目概览与最近动态。", "跟踪你的指标并分析性能数据。", "生成并下载详细报告。"}
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			ui.Column().Style(s.Gap(12), s.Width(448)).Children(func() {
				kit.Tabs([]string{"概览", "分析", "报告"}, idx, kit.TabsOpts{})
				ui.Text(func() string { return panels[idx.Get()] }).Style(s.FontSize(14), s.TextColor(kit.Muted))
			})
		})
		kit.DemoBlock("紧凑分段 (sm)", func() {
			ui.Box().Style(s.Width(220)).Children(func() {
				kit.Tabs([]string{"概览", "分析", "报告"}, smIdx, kit.TabsOpts{Size: "sm"})
			})
		})
	})
}

func demoBreadcrumbs() {
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			kit.Breadcrumbs([]string{"首页", "产品", "电子产品", "笔记本电脑"}, nil)
		})
		kit.DemoBlock("导航层级", func() {
			ui.Column().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
				kit.Breadcrumbs([]string{"首页", "当前页"}, nil)
				kit.Breadcrumbs([]string{"首页", "分类", "当前页"}, nil)
			})
		})
		kit.DemoBlock("自定义分隔符", func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(6)).Children(func() {
				for i, label := range []string{"首页", "产品", "电子产品", "笔记本电脑"} {
					if i == len([]string{"首页", "产品", "电子产品", "笔记本电脑"})-1 {
						ui.Text(label).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
					} else {
						ui.Text(label).Style(s.FontSize(14), s.TextColor(kit.Muted))
						kit.IconDyn("caret-right", 12, kit.Muted, 1.75)
					}
				}
			})
		})
	})
}

func demoPagination() {
	p1 := ui.NewSignal(2)
	ps, pm, pl := ui.NewSignal(2), ui.NewSignal(2), ui.NewSignal(2)
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			kit.Pagination(p1, 20, "md")
		})
		kit.DemoBlock("尺寸", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				kit.Pagination(ps, 10, "sm")
				kit.Pagination(pm, 10, "md")
				kit.Pagination(pl, 10, "lg")
			})
		})
	})
}

func demoLink() {
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			kit.Link("行动号召", "", "external-link", false, nil)
		})
		kit.DemoBlock("下划线", func() {
			kit.Link("带下划线的链接", "", "", true, nil)
		})
		kit.DemoBlock("前置图标", func() {
			kit.Link("文档", "book", "", false, nil)
		})
	})
}

func demoDisclosure() {
	open1 := ui.NewSignal(false)
	open2 := ui.NewSignal(true)
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			ui.Box().Style(s.Width(448)).Children(func() {
				kit.Disclosure("什么是折叠项？", "折叠项是一个可切换展开与收起的区块，用于显示或隐藏内容。", open1)
			})
		})
		kit.DemoBlock("受控用法", func() {
			ui.Box().Style(s.Width(448)).Children(func() {
				kit.Disclosure("自然语言处理", "NLP 是人工智能的一个领域，让机器能够阅读、理解人类语言并从中获得含义。", open2)
			})
		})
	})
}

func demoDisclosureGroup() {
	a := ui.NewSignal(true)
	b := ui.NewSignal(false)
	c := ui.NewSignal(false)
	entries := []struct {
		title, body string
		sig         *ui.Signal[bool]
	}{
		{"个人信息", "更新你的个人资料与联系方式。", a},
		{"安全", "管理你的密码、两步验证与登录会话。", b},
		{"通知", "选择你希望接收哪些通知以及接收方式。", c},
	}
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			ui.Column().Style(s.Width(448)).Children(func() {
				for _, e := range entries {
					entry := e
					kit.Disclosure(entry.title, entry.body, entry.sig)
				}
			})
		})
	})
}

func demoAccordion() {
	basic := ui.NewSignal(0)
	surface := ui.NewSignal(0)
	multiA := ui.NewSignal(true)
	multiB := ui.NewSignal(false)
	multiC := ui.NewSignal(false)
	faq := []struct{ title, body string }{
		{"如何下单？", "浏览商品、加入购物车后前往结算，填写收货与支付信息即可完成购买。"},
		{"可以修改或取消订单吗？", "发货前可以修改或取消订单；订单进入处理流程后就无法再更改。"},
		{"支持哪些支付方式？", "支持主流银行卡与常见的移动支付方式。"},
		{"运费怎么算？", "运费取决于收货地址与订单大小，订单满 ¥99 免运费。"},
	}
	toItems := func() []kit.AccordionItem {
		out := make([]kit.AccordionItem, len(faq))
		for i, f := range faq {
			out[i] = kit.AccordionItem{Title: f.title, Body: f.body}
		}
		return out
	}
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			ui.Box().Style(s.Width(448)).Children(func() {
				kit.Accordion(toItems(), basic)
			})
		})
		kit.DemoBlock("面板样式", func() {
			ui.Box().Style(s.Width(448), s.Radius(24), s.Background(kit.Surface), s.Shadow(kit.ShadowSurface), s.Padding(8)).Children(func() {
				kit.Accordion(toItems(), surface)
			})
		})
		kit.DemoBlock("多项展开", func() {
			ui.Column().Style(s.Width(448)).Children(func() {
				kit.Disclosure("入门", "了解 Pally 的基础用法，以及如何接入你的项目：安装、配置与第一个组件。", multiA)
				kit.Disclosure("核心概念", "理解 Pally 背后的基本概念：组合式组件、用令牌定样式，以及无障碍能力。", multiB)
				kit.Disclosure("进阶用法", "探索自定义变体、主题定制，以及与其他库的集成。", multiC)
			})
		})
	})
}

var menuDemoItems = []kit.MenuEntry{
	{Label: "个人资料", Icon: "user"},
	{Label: "账单", Icon: "credit-card"},
	{Label: "设置", Icon: "settings"},
	{Label: "键盘快捷键", Icon: "square-terminal"},
	{Label: "退出登录", Icon: "power"},
	{Separator: true},
	{Label: "删除", Icon: "trash", Danger: true},
}

func demoMenu() {
	picked := ui.NewSignal("")
	openState := ui.NewSignal(false)
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				btn := ui.Button("").Label("打开菜单").Style(s.Height(36), s.PaddingLeft(16), s.PaddingRight(16), s.Radius(999), s.Background(kit.DefaultBg), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#E1E1E2")))).OnClick(func() { openState.Set(!openState.Peek()) }).Children(func() {
					ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Justify(s.Center)).Children(func() {
						ui.Text("打开菜单").Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
						kit.IconDyn("chevron-down", 16, kit.Muted, 1.75)
					})
				})
				ui.Popover(btn, openState, func(panel ui.Element) {
					panel.Style(s.Background(kit.TransparentColor()))
					panel.Children(func() {
						kit.MenuBody(menuDemoItems, 224, "", func(l string) {
							picked.Set(l)
							openState.Set(false)
						}, nil)
					})
				}, ui.Placement{Side: ui.SideBottom, Align: s.Start, Offset: 4})
				ui.Show(func() bool { return picked.Get() != "" }, func() {
					ui.Text(func() string { return "已选：" + picked.Get() }).Style(s.FontSize(14), s.TextColor(kit.Muted))
				})
			})
		})
		kit.DemoBlock("静态菜单", func() {
			kit.MenuBody(menuDemoItems[:4], 224, "", func(l string) { picked.Set(l) }, nil)
		})
	})
}

func demoDropdown() {
	picked := ui.NewSignal("")
	items := []kit.MenuEntry{
		{Label: "创建合并提交"},
		{Label: "压缩合并"},
		{Label: "变基合并"},
	}
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				kit.Dropdown("打开下拉菜单", "", items, func(l string) { picked.Set(l) })
				ui.Show(func() bool { return picked.Get() != "" }, func() {
					ui.Text(func() string { return "已选：" + picked.Get() }).Style(s.FontSize(14), s.TextColor(kit.Muted))
				})
			})
		})
	})
}
