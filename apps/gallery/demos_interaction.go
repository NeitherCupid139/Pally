package main

// [INPUT]: 示例内容对照旧 kit-interactive.tsx（Carousel/Celebration）、kit-stamp-stack、kit-dust-delete、kit-category-picker、kit-choice-card 与 gallery 的 Sticker/MessageBubble/ChoiceCard 示例
// [INPUT]: 地图底图为离线示意街区网格（真实 OSM 瓦片需网络放行，本页不取网）
// [OUTPUT]: 提供交互分区示例（Chart/Carousel/Celebration/Sticker/MessageBubble/DustDelete/StampStack/CategoryPicker/ChoiceCard/Map）
// [POS]: 画廊交互分区的活示例
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"time"

	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

func demoCarousel() {
	index := ui.NewSignal(0)
	items := []kit.CarouselItem{
		{Tag: "文化遗产", Title: "里斯本热罗尼莫斯修道院", Desc: "曼努埃尔式建筑杰作，1498 年达伽马出航前曾在此祈祷。"},
		{Tag: "地标", Title: "贝伦塔水上要塞", Desc: "矗立在特茹河口的防御堡垒，是大航海时代航海家的出发点。"},
		{Tag: "观景点", Title: "圣胡斯塔升降机", Desc: "新哥特式铸铁塔楼，顶部露台可 360 度俯瞰庞巴尔下城与罗西奥广场。"},
	}
	demoCol(func() {
		kit.DemoBlock("走马灯", func() {
			kit.Carousel(items, index, 260, 140)
		})
	})
}

func demoCelebration() {
	trigger := ui.NewSignal(0)
	demoCol(func() {
		kit.DemoBlock("庆祝彩屑", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				kit.Celebration(360, 160, trigger)
				kit.StyledButton("再迸发一次", kit.BtnOpts{}, func() { trigger.Set(trigger.Peek() + 1) })
			})
		})
		_ = trigger
	})
}

// stickerBubble 是带贴纸角的气泡（贴纸行选后落角，再点同枚移除）。
func stickerBubble(mine bool, text string, sticker *ui.Signal[string], pickerOpen *ui.Signal[bool]) {
	align := s.Start
	bg := kit.SurfaceSecondary
	fg := kit.Foreground
	if mine {
		align = s.End
		bg = kit.Accent
		fg = kit.AccentFg
	}
	ui.Column().Style(s.Align(align), s.Gap(6), s.Width(s.Fill)).Children(func() {
		ui.Box().Style(s.Position(s.Relative), s.Radius(16), s.Background(bg), s.Padding(12), s.MaxWidth(300)).Children(func() {
			ui.Text(text).Style(s.FontSize(14), s.LineHeight(20.0/14), s.TextColor(fg))
			ui.Show(func() bool { return sticker.Get() != "" }, func() {
				attrs := []s.Attr{
					s.Position(s.Absolute), s.Bottom(-10), s.Radius(999), s.Background(kit.Surface),
					s.Shadow(kit.ShadowOverlay), s.PaddingLeft(6), s.PaddingRight(6), s.PaddingTop(2), s.PaddingBottom(2),
				}
				if mine {
					attrs = append(attrs, s.Right(8))
				} else {
					attrs = append(attrs, s.Left(8))
				}
				ui.Box().Style(s.Of(attrs...)).Children(func() {
					ui.Text(func() string { return sticker.Get() }).Style(s.FontSize(16))
				})
			}, func() {})
		})
		ui.Row().Style(s.Align(s.Center), s.Gap(4)).Children(func() {
			kit.StyledButton("贴纸", kit.BtnOpts{Variant: 4, Size: "sm"}, func() { pickerOpen.Set(!pickerOpen.Peek()) })
			ui.Show(func() bool { return pickerOpen.Get() }, func() {
				ui.Row().Style(s.Gap(4), s.Align(s.Center)).Children(func() {
					for _, e := range []string{"✨", "🔥", "💛", "🎉", "👍", "😄"} {
						emoji := e
						ui.Button("").Label(emoji).Style(
							s.Width(32), s.Height(32), s.Radius(16), s.Padding(0), s.BorderWidth(0),
							s.Background(kit.Surface), s.Shadow(kit.ShadowField), s.Align(s.Center), s.Justify(s.Center),
						).OnClick(func() {
							if sticker.Peek() == emoji {
								sticker.Set("")
							} else {
								sticker.Set(emoji)
							}
						}).Children(func() {
							ui.Text(emoji).Style(s.FontSize(16))
						})
					}
				})
			}, func() {})
		})
	})
}

func demoSticker() {
	botSticker := ui.NewSignal("✨")
	botOpen := ui.NewSignal(false)
	userSticker := ui.NewSignal("")
	userOpen := ui.NewSignal(false)
	demoCol(func() {
		ui.Column().Style(s.Gap(20), s.Width(520), s.PaddingTop(10)).Children(func() {
			stickerBubble(false, "发布窗口定在周四上午十点，避开周五下班前。", botSticker, botOpen)
			stickerBubble(true, "收到，我这边同步更新发布清单。", userSticker, userOpen)
		})
	})
}

func demoMessageBubble() {
	ctx := ui.Current()
	botState := ui.NewSignal(0) // 0 气泡 / 1 尘埃 / 2 已删
	progress := ui.NewSignal(0.0)
	botSticker := ui.NewSignal("✨")
	quote := ui.NewSignal("")
	demoCol(func() {
		kit.DemoBlock("助理气泡（贴纸 + 操作行）", func() {
			ui.Column().Style(s.Gap(8), s.Width(420), s.Align(s.Start)).Children(func() {
				ui.Show(func() bool { return botState.Get() == 0 }, func() {
					ui.Box().Style(s.Position(s.Relative), s.Radius(16), s.Background(kit.SurfaceSecondary), s.Padding(12), s.MaxWidth(320)).Children(func() {
						ui.Text("明早九点发布 v2.4，我已把回滚开关和监控面板都配好了。").Style(s.FontSize(14), s.LineHeight(20.0/14), s.TextColor(kit.Foreground))
						ui.Box().Style(s.Position(s.Absolute), s.Left(8), s.Bottom(-10), s.Radius(999), s.Background(kit.Surface), s.Shadow(kit.ShadowOverlay), s.PaddingLeft(6), s.PaddingRight(6), s.PaddingTop(2), s.PaddingBottom(2)).Children(func() {
							ui.Text(func() string { return botSticker.Get() }).Style(s.FontSize(16))
						})
					})
					ui.Row().Style(s.Gap(8), s.PaddingTop(8)).Children(func() {
						kit.StyledButton("复制", kit.BtnOpts{Variant: 4, Size: "sm"}, func() {
							ctx.Clipboard().SetText("明早九点发布 v2.4，我已把回滚开关和监控面板都配好了。")
							ctx.Toast("已复制")
						})
						kit.StyledButton("引用", kit.BtnOpts{Variant: 4, Size: "sm"}, func() {
							quote.Set("明早九点发布 v2.4，我已把回滚开关和监控面板都配好了。")
							ctx.Toast("已引用到输入框上方")
						})
						kit.StyledButton("删除", kit.BtnOpts{Variant: 4, Size: "sm"}, func() {
							botState.Set(1)
							kit.TweenProgress(progress, 900*time.Millisecond, func() { botState.Set(2) })
						})
					})
				}, func() {})
				ui.Show(func() bool { return botState.Get() == 1 }, func() {
					kit.DustCard(320, 110, progress)
				}, func() {})
				ui.Show(func() bool { return botState.Get() == 2 }, func() {
					ui.Row().Style(s.Align(s.Center), s.Gap(10)).Children(func() {
						ui.Text("消息已删除").Style(s.FontSize(13), s.TextColor(kit.Muted))
						kit.StyledButton("撤销", kit.BtnOpts{Variant: 1, Size: "sm"}, func() {
							botState.Set(1)
							kit.TweenRange(progress, 1, 0, 650*time.Millisecond, func() { botState.Set(0) })
						})
					})
				}, func() {})
			})
		})
		kit.DemoBlock("用户气泡（含引用条）", func() {
			ui.Column().Style(s.Gap(6), s.Width(420), s.Align(s.End)).Children(func() {
				ui.Show(func() bool { return quote.Get() != "" }, func() {
					ui.Box().Style(s.Radius(10), s.Background(kit.SurfaceSecondary), s.Padding(8), s.MaxWidth(300)).Children(func() {
						ui.Text(func() string { return "引用：" + quote.Get() }).Style(s.FontSize(12), s.TextColor(kit.Muted))
					})
				}, func() {})
				ui.Box().Style(s.Radius(16), s.Background(kit.Accent), s.Padding(12), s.MaxWidth(300)).Children(func() {
					ui.Text("好的，我在发布前再确认一遍监控面板。").Style(s.FontSize(14), s.LineHeight(20.0/14), s.TextColor(kit.AccentFg))
				})
			})
		})
		kit.DemoBlock("输入中", func() {
			kit.TypingBubble()
		})
	})
}

func demoDustDelete() {
	state := ui.NewSignal(0) // 0 卡片 / 1 消散撤销中 / 2 已散
	progress := ui.NewSignal(0.0)
	ctx := ui.Current()
	_ = ctx
	demoCol(func() {
		kit.DemoBlock("尘埃删除", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start), s.Width(360)).Children(func() {
				kit.DustCard(330, 150, progress)
				ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
					ui.Show(func() bool { return state.Get() == 0 }, func() {
						kit.StyledButton("删除卡片", kit.BtnOpts{Variant: 5}, func() {
							state.Set(1)
							kit.TweenProgress(progress, 1100*time.Millisecond, func() { state.Set(2) })
						})
					}, func() {})
					ui.Show(func() bool { return state.Get() != 0 }, func() {
						kit.StyledButton("撤销", kit.BtnOpts{Variant: 1}, func() {
							from := progress.Peek()
							state.Set(1)
							kit.TweenRange(progress, from, 0, 800*time.Millisecond, func() { state.Set(0) })
						})
					}, func() {})
				})
				ui.Text(func() string {
					switch state.Get() {
					case 1:
						return "卡片自右向左化为细沙吹散…"
					case 2:
						return "已散尽——点撤销可自左向右聚拢还原。"
					default:
						return "点删除：卡片原色细沙自右向左吹散。"
					}
				}).Style(s.FontSize(12), s.TextColor(kit.Muted))
			})
		})
	})
}

func demoStampStack() {
	status := ui.NewSignal("悬停查看核验签，点击任意一枚邮票进入暗场 3D 检视")
	open := ui.NewSignal(false)
	picked := ui.NewSignal(kit.DefaultStamps[0])
	demoCol(func() {
		kit.DemoBlock("StampStack 邮票叠卡", func() {
			ui.Column().Style(s.Gap(10), s.Align(s.Start)).Children(func() {
				ui.Text(func() string { return status.Get() }).Style(s.FontSize(13), s.TextColor(kit.Muted))
				kit.StampStack(kit.DefaultStamps, func(st kit.StampItem) {
					picked.Set(st)
					status.Set("正在检视 " + st.Serial + "（ISSUED/" + st.Issued + "）")
					open.Set(true)
				})
			})
		})
		kit.Modal(open, 340, func() {
			ui.Column().Style(s.Align(s.Center), s.Gap(12), s.Width(s.Fill)).Children(func() {
				ui.Text("暗场检视").Style(s.FontSize(13), s.TextColor(kit.Muted))
				for _, st := range kit.DefaultStamps {
					stamp := st
					ui.Show(func() bool { return picked.Get().Serial == stamp.Serial }, func() {
						kit.StampView(stamp, 180, 228, nil)
					}, func() {})
				}
				ui.Row().Style(s.Align(s.Center), s.Gap(6)).Children(func() {
					kit.IconDyn("circle-check", 16, kit.SuccessSoftFg, 1.75)
					ui.Text(func() string { return picked.Get().Serial + " · ISSUED/" + picked.Get().Issued + " · 已核验" }).Style(s.FontSize(12), s.TextColor(kit.Muted))
				})
				kit.StyledButton("关闭", kit.BtnOpts{Variant: 1}, func() { open.Set(false) })
			})
		})
	})
}

func demoCategoryPicker() {
	tagOptions := []kit.CategoryOption{
		{ID: "design", Label: "Design", Icon: "palette", Color: "#6366F1"},
		{ID: "marketing", Label: "Marketing", Icon: "trending-up", Color: "#F97316"},
		{ID: "bug", Label: "Bug", Icon: "triangle-alert", Color: "#EF4444"},
		{ID: "v4", Label: "v4", Icon: "tag", Color: "#647490"},
		{ID: "v3", Label: "v3", Icon: "tag", Color: "#647490"},
		{ID: "v2", Label: "v2", Icon: "tag", Color: "#647490"},
	}
	appCategories := []kit.CategoryOption{
		{ID: "all", Label: "全部", Icon: "grid-2x2", Color: "#2563EB"},
		{ID: "system", Label: "本机与邮件", Icon: "mail", Color: "#0284C7"},
		{ID: "cn_life", Label: "国内生活", Icon: "map-pin", Color: "#F97316"},
		{ID: "docs", Label: "文档协作", Icon: "file-text", Color: "#6366F1"},
		{ID: "dev", Label: "研发工具", Icon: "code", Color: "#EF4444"},
		{ID: "biz", Label: "商业与全球", Icon: "building", Color: "#647490"},
	}
	pickedTag := ui.NewSignal("v4")
	pickedApp := ui.NewSignal("all")
	_ = pickedTag
	_ = pickedApp
	demoCol(func() {
		kit.DemoBlock("默认态（普通按钮，点击展开分类胶囊云）", func() {
			ui.Column().Style(s.Gap(12), s.Width(380), s.Align(s.Center)).Children(func() {
				kit.CategoryPicker(tagOptions, pickedTag)
				ui.Text(func() string {
					v := pickedTag.Get()
					for _, o := range tagOptions {
						if o.ID == v {
							return "当前分类：" + o.Label
						}
					}
					return "当前分类：" + v
				}).Style(s.FontSize(12), s.TextColor(kit.Muted))
			})
		})
		kit.DemoBlock("右侧栏「应用」分类选择器", func() {
			ui.Column().Style(s.Gap(12), s.Width(360)).Children(func() {
				kit.CategoryPicker(appCategories, pickedApp)
				ui.Text(func() string {
					v := pickedApp.Get()
					for _, o := range appCategories {
						if o.ID == v {
							return "当前分类：" + o.Label
						}
					}
					return "当前分类：" + v
				}).Style(s.FontSize(12), s.TextColor(kit.Muted))
			})
		})
	})
}

func demoChoiceCard() {
	recResult := ui.NewSignal("")
	askResult := ui.NewSignal("")
	demoCol(func() {
		kit.DemoBlock("推荐方案（含备选抽屉）", func() {
			ui.Column().Style(s.Gap(8), s.Width(420)).Children(func() {
				kit.ChoiceCardRecommend("建议的发布时间", []kit.ChoiceOption{
					{Key: "thu", Body: "周四上午 10:00 发布 v2.4：避开周五下班前，团队全员在线方便观察监控。", Short: "周四上午 10:00（推荐）", CTA: "采用此方案"},
					{Key: "fri", Body: "周五下午 14:00 发布：给 QA 多留一天回归窗口，但需安排周末值班。", Short: "周五下午 14:00", CTA: "改用周五"},
					{Key: "mon", Body: "下周一上午 09:30 发布：周期更充裕，适合一并合入次要修复。", Short: "下周一上午 09:30", CTA: "推迟到下周"},
				}, func(o kit.ChoiceOption) { recResult.Set("已采纳：" + o.Short) })
				ui.Show(func() bool { return recResult.Get() != "" }, func() {
					ui.Text(func() string { return recResult.Get() }).Style(s.FontSize(12), s.TextColor(kit.Muted))
				}, func() {})
			})
		})
		kit.DemoBlock("多题提问（单选 + 多选 + 自定义输入）", func() {
			ui.Column().Style(s.Gap(8), s.Width(420)).Children(func() {
				kit.ChoiceCardQuestions([]kit.ChoiceQuestion{
					{Q: "这次出行更偏向哪种节奏？", Type: "radio", Options: []string{"轻松慢逛", "经典打卡", "美食探店"}},
					{Q: "需要帮你提前准备哪些内容？", Type: "check", Options: []string{"交通换乘方案", "每日穿衣建议", "高分餐厅清单"}},
				}, func(summary string) { askResult.Set(summary) })
				ui.Show(func() bool { return askResult.Get() != "" }, func() {
					ui.Text(func() string { return askResult.Get() }).Style(s.FontSize(12), s.TextColor(kit.Muted))
				}, func() {})
			})
		})
	})
}

func demoMap() {
	markers := []kit.MapMarker{
		{ID: "bund", Title: "外滩", X: 0.62, Y: 0.38, Color: "#E76E50", Note: "31.2406° N, 121.4900° E · 江畔步行道起点"},
		{ID: "pudong", Title: "陆家嘴环路", X: 0.72, Y: 0.46, Color: "#2A9D90", Note: "31.2350° N, 121.5050° E · 天桥俯瞰三件套"},
		{ID: "yuyuan", Title: "豫园", X: 0.57, Y: 0.56, Color: "#E8C468", Note: "31.2273° N, 121.4923° E · 园林与小笼包 · 08:30 开园"},
		{ID: "people", Title: "人民广场", X: 0.50, Y: 0.45, Color: "#274754", Note: "31.2280° N, 121.4730° E · 博物馆与大剧院环绕"},
	}
	selected := ui.NewSignal("")
	demoCol(func() {
		kit.DemoBlock("基础（离线街区示意底图）", func() {
			ui.Column().Style(s.Gap(10), s.Align(s.Start)).Children(func() {
				kit.MapView(markers, selected, 560, 340)
				ui.Text(func() string {
					id := selected.Get()
					for _, m := range markers {
						if m.ID == id {
							return m.Title + " — " + m.Note
						}
					}
					return "点选标记查看地点；按住拖动可平移地图（离线示意街区，非真实瓦片）。"
				}).Style(s.FontSize(13), s.TextColor(kit.Muted))
			})
		})
	})
}
