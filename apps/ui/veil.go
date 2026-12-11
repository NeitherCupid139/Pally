package main

// [INPUT]: 依赖 mygo 的 ui/style 与 theme.go/icons.go；数据为当前会话（目录名与连接态）与静态推荐卡表
//
// [OUTPUT]: 提供灵动岛点击打开的推荐浮层页（上：会话英雄区；下：分组双列推荐卡，点卡回填输入框）
// [POS]: apps/ui 的对话区浮层；岛主体点击开合、ESC 关闭，选中推荐项回填并聚焦输入框（旧 RecommendVeil 同款）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
//
// 旧浮层的城市邮票与生活小组件依赖后端数据（天气定位/任务/连接器），在本机 ACP 模型里
// 没有对应真源：英雄区换当前会话头像与目录，推荐卡换成编程工作流提示（点卡只回填不发送）。

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

type recommendCard struct {
	title  string
	desc   string
	prompt string
	icon   string
	bg     string
}

type recommendSection struct {
	id    string
	title string
	cards []recommendCard
}

var recommendSections = []recommendSection{
	{id: "featured", title: "推荐", cards: []recommendCard{
		{"梳理仓库结构", "给出目录与模块职责、入口与关键依赖，一份可读的结构地图…", "梳理这个仓库的结构：列出主要目录与模块职责、程序入口和关键依赖，给出一份简明结构地图", "git-branch", "#E5EDFF"},
		{"定位一个 bug", "顺着调用链找根因，给出最小修复与验证方式；把现象写在后面…", "帮我定位这个 bug：", "bug", "#FDE8E8"},
		{"补齐测试", "为核心逻辑补上测试，覆盖正常路径与边界情况…", "为核心逻辑补齐测试，覆盖正常路径与边界情况，并运行验证", "flask-conical", "#E6F7EE"},
		{"解释一段代码", "逐段讲清意图、数据流与需要注意的坑…", "解释这段代码：说明意图、数据流和需要注意的坑。", "book-open", "#FFF3D6"},
		{"做一次代码审查", "按严重程度列出正确性、安全与可维护性问题…", "审查最近的改动：找正确性、安全与可维护性问题，按严重程度列出", "shield-check", "#EFE9FF"},
		{"写变更说明", "改了什么、为什么、如何验证，一页说清…", "为最近的改动写一份变更说明：改了什么、为什么、如何验证", "file-text", "#E8F0FE"},
	}},
	{id: "develop", title: "开发", cards: []recommendCard{
		{"实现一个小功能", "把需求写在后面，按仓库现有风格直接落地并验证…", "实现一个小功能：", "code", "#E5EDFF"},
		{"重构这一段", "保持行为不变，改善结构与命名，改完跑测试…", "重构这段代码：保持行为不变，改善结构与可读性，并运行测试验证", "wrench", "#FDE8E8"},
		{"补上错误处理", "明确失败方式与报错信息，不静默吞掉异常…", "为这段逻辑补上错误处理：明确失败方式与报错信息", "shield-check", "#FFF3D6"},
		{"写文档", "职责、接口与使用示例，给下一个读的人…", "为这个模块写文档：职责、接口与使用示例", "file-text", "#E6F7EE"},
		{"提取公共逻辑", "把重复出现的逻辑抽成公共函数并更新调用点…", "把重复出现的逻辑提取为公共函数，并更新调用点", "copy", "#EFE9FF"},
		{"加一个配置开关", "默认保持现有行为，开关关掉不影响存量…", "给这个功能加一个可配置开关，默认保持现有行为", "gauge", "#E8F0FE"},
	}},
	{id: "triage", title: "排查", cards: []recommendCard{
		{"跑测试并修复", "先列出失败原因，再逐个修复并复跑确认…", "运行测试并修复失败的用例：先列出失败原因，再逐个修复并复跑", "terminal", "#E6F7EE"},
		{"看最近改动", "总结最近提交改了什么、有没有明显风险…", "查看最近的提交改动，总结改了什么、有没有明显风险", "git-branch", "#E5EDFF"},
		{"查性能热点", "找出热点路径，给出可测量验证的优化建议…", "找出当前代码的性能热点，给出可测量验证的优化建议", "gauge", "#FFF3D6"},
		{"查类型与构建", "逐项修复类型错误与构建失败并复验…", "检查类型错误与构建失败，逐项修复并验证", "bug", "#FDE8E8"},
		{"梳理待办清单", "按优先级排列，每项写清完成标准…", "把当前工作区梳理成待办清单：按优先级排列，每项写清完成标准", "list-checks", "#EFE9FF"},
		{"整理纪要", "把讨论整理成结论与待办的结构化纪要…", "把接下来的讨论整理成结论与待办的结构化纪要", "file-text", "#E8F0FE"},
	}},
}

// veilPage 是推荐浮层页：最大宽 820 居中列，滚动区内边距 20/10/36、组距 12。
func (a *chat) veilPage() {
	ui.ScrollView().Style(s.Grow(1), s.Width(s.Fill), s.Background(s.Hex("#FFFFFF"))).Children(func() {
		ui.Column().Style(s.Width(s.Fill), s.Align(s.Center), s.PaddingLeft(20), s.PaddingRight(20), s.PaddingTop(10), s.PaddingBottom(36), s.Gap(12)).Children(func() {
			a.veilHero()
			for _, sec := range recommendSections {
				a.veilSection(sec)
			}
		})
	})
}

// veilHero 是浮层顶部英雄：左大头像（旧三枚邮票位）、右会话名与目录问候。
func (a *chat) veilHero() {
	sess := a.curPeek()
	ui.Row().Style(s.Width(s.Fill), s.MaxWidth(820), s.Align(s.Center), s.Gap(30), s.PaddingTop(12), s.PaddingBottom(14), s.PaddingLeft(8), s.PaddingRight(8)).Children(func() {
		ui.Box().Style(s.Width(112), s.Height(112), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
			if sess != nil {
				avatarSeedDyn(func() string { return sess.avatarSeed() }, 112)
			} else {
				avatarSeedDyn(func() string { return "Pally" }, 112)
			}
		})
		ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(4)).Children(func() {
			ui.Text(func() string {
				if sess == nil {
					return "Pally"
				}
				return sess.displayName() + "，你好"
			}).Style(s.FontSize(38), s.LineHeight(42.0/38), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#111111")))
			ui.Text(func() string {
				if sess == nil {
					return "本机还没有可用 Agent"
				}
				state := "离线"
				if sess.busy.Get() {
					state = "工作中"
				} else if a.connecting.Get() && a.connectingIdx == a.curIdx() {
					state = "正在连接…"
				} else if sess.client != nil {
					state = "已就绪"
				}
				return "在「" + folderName(sess.cwd) + "」里工作 · " + sess.spec.Name + " · " + state
			}).Style(s.FontSize(16), s.LineHeight(24.0/16), s.FontWeight(s.Medium), s.TextColor(s.RGBA(17, 17, 17, 0.62)))
		})
	})
}

func (a *chat) veilSection(sec recommendSection) {
	ui.Column().Style(s.Width(s.Fill), s.MaxWidth(820), s.Gap(10), s.PaddingTop(10)).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Justify(s.SpaceBetween), s.PaddingLeft(2), s.PaddingRight(2)).Children(func() {
			ui.Text(sec.title).Style(s.FontSize(15), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#111111")))
			if len(sec.cards) > 4 {
				ui.Button("").Label("查看全部").Style(s.PaddingLeft(6), s.PaddingRight(6), s.PaddingTop(4), s.PaddingBottom(4), s.Radius(8), s.Background(s.RGBA(0, 0, 0, 0)), s.BorderWidth(0), s.Cursor(s.CursorPointer), s.Hover(s.Background(s.RGBA(0, 0, 0, 0.04)))).OnClick(func() {
					a.toggleVeilSection(sec.id)
				}).Children(func() {
					ui.Row().Style(s.Align(s.Center), s.Gap(2)).Children(func() {
						ui.Text(func() string {
							if a.veilExpand.Get()[sec.id] {
								return "收起"
							}
							return "查看全部"
						}).Style(s.FontSize(13), s.FontWeight(s.Medium), s.TextColor(s.RGBA(0, 0, 0, 0.52)))
						ui.Show(func() bool { return a.veilExpand.Get()[sec.id] }, func() {
							icon("chevron-up", 14, s.RGBA(0, 0, 0, 0.45), 1.75)
						}, func() {
							icon("chevron-right", 14, s.RGBA(0, 0, 0, 0.45), 1.75)
						})
					})
				})
			}
		})
		ui.For(func() [][]recommendCard {
			cards := sec.cards
			if !a.veilExpand.Get()[sec.id] && len(cards) > 4 {
				cards = cards[:4]
			}
			rows := [][]recommendCard{}
			for i := 0; i < len(cards); i += 2 {
				end := i + 2
				if end > len(cards) {
					end = len(cards)
				}
				rows = append(rows, cards[i:end])
			}
			return rows
		}, func(row []recommendCard) string {
			key := ""
			for _, c := range row {
				key += c.title + "|"
			}
			return key
		}, func(row []recommendCard) {
			ui.Row().Style(s.Width(s.Fill), s.Gap(12)).Children(func() {
				for _, card := range row {
					a.veilCard(card)
				}
				if len(row) == 1 {
					ui.Box().Style(s.Grow(1))
				}
			})
		})
	})
}

func (a *chat) toggleVeilSection(id string) {
	m := a.veilExpand.Get()
	next := make(map[string]bool, len(m)+1)
	for k, v := range m {
		next[k] = v
	}
	next[id] = !next[id]
	a.veilExpand.Set(next)
}

// veilCard 是双列推荐卡（浅灰底、图标瓦片、标题加两行描述），点卡回填输入框。
func (a *chat) veilCard(card recommendCard) {
	ui.Button("").Label(card.title).Style(s.Grow(1), s.MinWidth(0), s.Padding(14), s.Radius(18), s.Background(s.Hex("#F5F5F7")), s.BorderWidth(0), s.Align(s.Start), s.Justify(s.Start), s.Cursor(s.CursorPointer), s.Hover(s.Background(s.Hex("#ECEEF2"))), s.Pressed(s.Background(s.Hex("#E4E7EC")))).OnClick(func() {
		a.input.Set(card.prompt)
		a.veilOpen.Set(false)
		a.focusComposer()
	}).Children(func() {
		ui.Row().Style(s.Align(s.Start), s.Gap(12), s.Width(s.Fill)).Children(func() {
			ui.Box().Style(s.Width(38), s.Height(38), s.Radius(10), s.Background(s.Hex(card.bg)), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
				icon(card.icon, 18, s.Hex("#111111"), 1.75)
			})
			ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(3)).Children(func() {
				ui.Text(card.title).Style(s.FontSize(14), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#111111")), s.MaxLines(1))
				ui.Text(card.desc).Style(s.FontSize(12.5), s.LineHeight(18.0/12.5), s.TextColor(s.RGBA(0, 0, 0, 0.52)), s.MaxLines(2))
			})
		})
	})
}
