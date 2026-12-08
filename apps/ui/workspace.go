// [INPUT]: 依赖 MyGo 的 ui/style，读取 model 的信号并调用其动作
// [OUTPUT]: 导出 workspace 视图：会话侧栏、消息与线程、Agent 协作面板
// [POS]: apps/ui 的三栏桌面壳；只呈现门面数据，不含任何业务判定
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

package main

import (
	"fmt"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"

	cliapp "pally/cli/app"
	"pally/cli/slackuser"
)

var (
	rootStyle = s.Of(s.Width(s.Fill), s.Height(s.Fill), s.Gap(1))
	sideStyle = s.Of(s.Width(268), s.Padding(12), s.Gap(8), s.Background(s.Palette.Surface))
	colStyle  = s.Of(s.Grow(1), s.Padding(12), s.Gap(8))
	agentCol  = s.Of(s.Width(330), s.Padding(12), s.Gap(8), s.Background(s.Palette.Surface))
	rowStyle  = s.Of(s.Padding(8), s.Gap(8), s.Radius(6))
	field     = s.Of(s.Width(s.Fill), s.Padding(8), s.Radius(6))
	muted     = s.Of(s.FontSize(12), s.TextColor(s.Palette.TextMuted))
	strong    = s.FontWeight(s.Bold)
)

// workspace is the single window's view. It runs once; all later changes are
// driven by signals in the model.
func workspace(m *model) {
	m.attach(ui.Current())
	m.refreshAll()
	ui.Row().Style(rootStyle).Children(func() {
		sidebar(m)
		conversation(m)
		agentPanel(m)
	})
}

func sidebar(m *model) {
	ui.Column().Style(sideStyle).Children(func() {
		ui.Text("Pally · Slack").Style(s.Of(strong, s.FontSize(16)))
		ui.Text(m.identity).Style(muted)
		ui.Text(m.realtime).Style(muted)

		ui.Show(m.connected, func() {
			ui.Text(m.scope).Style(muted)
			ui.PrimaryButton("刷新会话").OnClick(m.refreshChannels)
		}, func() {
			ui.TextInput(m.clientID).Placeholder("Slack Client ID").Label("Client ID").Style(field)
			ui.TextInput(m.redirectURL).Placeholder("回调地址").Label("Redirect URL").Style(field)
			ui.PrimaryButton("浏览器授权 (PKCE)").OnClick(m.connectOAuth)
			ui.TextInput(m.userToken).Placeholder("或手填 xoxp-…").Label("手动 token").Style(field)
			ui.Button("连接手动 token").OnClick(func() { m.connectUser(m.userToken.Peek()) })
		})

		ui.TextInput(m.searchQ).Placeholder("搜索 Slack 消息").OnSubmit(m.searchMessages).Style(field)
		ui.Row().Style(rowStyle).Children(func() {
			ui.Button("搜索").OnClick(m.searchMessages)
			ui.Button("清除结果").OnClick(m.clearSearch)
		})

		ui.Text("会话").Style(s.Of(strong, muted))
		ui.ScrollView().Style(s.Grow(1)).Children(func() {
			ui.For(m.channels, func(ch slackuser.Channel) string { return ch.ID }, func(ch slackuser.Channel) {
				ui.Row().Style(rowStyle).OnClick(func() { m.selectConversation(ch.ID) }).Children(func() {
					ui.Text(channelTitle(m, ch)).Style(s.Grow(1))
					ui.Textf("%d", ch.Unread).Style(muted)
				})
			})
		})

		ui.Text("Bot 实时连接").Style(s.Of(strong, muted))
		ui.TextInput(m.botToken).Placeholder("xoxb-…").Label("Bot token").Style(field)
		ui.TextInput(m.appToken).Placeholder("xapp-…").Label("App token").Style(field)
		ui.Button("连接 Bot").OnClick(func() { m.connectBot(m.botToken.Peek(), m.appToken.Peek()) })
	})
}

func conversation(m *model) {
	ui.Column().Style(colStyle).Children(func() {
		ui.Text(func() string {
			for _, ch := range m.channels.Get() {
				if ch.ID == m.selected.Get() {
					return channelTitle(m, ch)
				}
			}
			return "选择一个会话"
		}).Style(s.Of(strong, s.FontSize(16)))

		ui.Show(func() bool { return m.thread.Get() != "" }, func() {
			ui.Row().Style(rowStyle).Children(func() {
				ui.Text("线程视图").Style(muted)
				ui.Button("返回会话").OnClick(m.closeThread)
			})
		})

		ui.Show(func() bool { return len(m.results.Get()) > 0 }, func() {
			ui.Row().Style(rowStyle).Children(func() {
				ui.Text("搜索结果").Style(muted)
				ui.Button("返回会话").OnClick(m.clearSearch)
			})
			ui.ScrollView().Style(s.Grow(1)).Children(func() {
				ui.For(m.results, func(msg slackuser.Message) string { return msg.ChannelID + msg.TS }, func(msg slackuser.Message) {
					ui.Row().Style(rowStyle).OnClick(func() { m.openResult(msg) }).Children(func() {
						ui.Text("#" + msg.ChannelName + " · " + m.userName(msg.User) + "：" + truncate(msg.Text, 200)).Style(s.Grow(1))
					})
				})
			})
		}, func() {
			ui.ScrollView().Style(s.Grow(1)).Children(func() {
				ui.For(m.messages, func(msg slackuser.Message) string { return msg.TS }, func(msg slackuser.Message) {
					ui.Row().Style(rowStyle).OnClick(func() { m.picked.Set(msg) }).Children(func() {
						ui.Text(func() string {
							return m.userName(msg.User) + "：" + truncate(msg.Text, 240)
						}).Style(s.Grow(1))
						if msg.Replies > 0 {
							ui.Button("线程").OnClick(func() { m.openThread(msg.ThreadTS) })
						}
					})
				})
			})
		})

		ui.Row().Style(rowStyle).Children(func() {
			ui.TextInput(m.draft).Placeholder(func() string {
				if m.thread.Get() != "" {
					return "回复线程"
				}
				return "以你的身份发消息"
			}).OnSubmit(m.sendMessage).Style(s.Grow(1))
			ui.PrimaryButton("发送").OnClick(m.sendMessage)
		})
		ui.Text(m.status).Style(muted)
	})
}

func agentPanel(m *model) {
	ui.Column().Style(agentCol).Children(func() {
		ui.Text("Agent 协作").Style(s.Of(strong, s.FontSize(16)))
		ui.Text("选中的消息会作为任务输入").Style(muted)

		ui.Text("待确认").Style(s.Of(strong, muted))
		ui.ScrollView().Style(s.Height(110)).Children(func() {
			ui.For(m.approvals, func(a cliapp.Approval) string { return a.ID }, func(a cliapp.Approval) {
				ui.Row().Style(rowStyle).Children(func() {
					ui.Text(a.Action + " · " + a.Risk).Style(s.Grow(1))
					ui.Button("拒绝").OnClick(func() { m.deny(a) })
					ui.PrimaryButton("批准").OnClick(func() { m.approve(a) })
				})
			})
		})

		ui.Text("执行输出").Style(s.Of(strong, muted))
		ui.ScrollView().Style(s.Grow(1)).Children(func() {
			ui.Text(m.agentLog).Style(muted)
		})

		ui.TextArea(m.agentIn).Placeholder("补充指令，可直接把选中的 Slack 消息交给 Agent").Style(s.Height(76))
		ui.PrimaryButton("交给 Agent").OnClick(m.sendToAgent)

		ui.Text("最近任务").Style(s.Of(strong, muted))
		ui.ScrollView().Style(s.Height(110)).Children(func() {
			ui.For(m.tasks, func(t cliapp.Task) string { return t.ID }, func(t cliapp.Task) {
				ui.Text(fmt.Sprintf("%s · %s", truncate(t.Prompt, 40), t.State)).Style(muted)
			})
		})
	})
}

func channelTitle(m *model, ch slackuser.Channel) string {
	if ch.Kind == "dm" {
		return m.userName(ch.UserID)
	}
	return ch.Name
}
