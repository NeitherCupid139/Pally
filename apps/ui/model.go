// [INPUT]: 依赖 pally/cli/app 门面与 pally/cli/slackuser 的数据形状
// [OUTPUT]: 导出 model，持有桌面壳的全部界面信号与后台动作
// [POS]: apps/ui 中唯一的状态与动作层；只调用门面，不实现任何业务判定
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

package main

import (
	"context"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	cliapp "pally/cli/app"
	"pally/cli/slackuser"
)

// model holds the signals of one workspace window.
type model struct {
	app *cliapp.App
	c   *ui.Context

	status      *ui.Signal[string]
	connected   *ui.Signal[bool]
	identity    *ui.Signal[string]
	scope       *ui.Signal[string]
	clientID    *ui.Signal[string]
	redirectURL *ui.Signal[string]
	realtime    *ui.Signal[string]
	channels    *ui.Signal[[]slackuser.Channel]
	selected    *ui.Signal[string]
	messages    *ui.Signal[[]slackuser.Message]
	results     *ui.Signal[[]slackuser.Message]
	searchQ     *ui.Signal[string]
	picked      *ui.Signal[slackuser.Message]
	thread      *ui.Signal[string]
	users       *ui.Signal[map[string]string]
	draft       *ui.Signal[string]
	userToken   *ui.Signal[string]
	botToken    *ui.Signal[string]
	appToken    *ui.Signal[string]
	tasks       *ui.Signal[[]cliapp.Task]
	approvals   *ui.Signal[[]cliapp.Approval]
	agentIn     *ui.Signal[string]
	agentLog    *ui.Signal[string]
}

func newModel(a *cliapp.App) *model {
	m := &model{
		app:         a,
		status:      ui.NewSignal("准备就绪"),
		connected:   ui.NewSignal(false),
		identity:    ui.NewSignal("未连接 Slack 用户身份"),
		scope:       ui.NewSignal("无 scope 信息"),
		clientID:    ui.NewSignal(""),
		redirectURL: ui.NewSignal(slackuser.DefaultRedirect),
		realtime:    ui.NewSignal("Bot 实时事件：等待连接"),
		channels:    ui.NewSignalFunc([]slackuser.Channel(nil), nil),
		selected:    ui.NewSignal(""),
		messages:    ui.NewSignalFunc([]slackuser.Message(nil), nil),
		results:     ui.NewSignalFunc([]slackuser.Message(nil), nil),
		searchQ:     ui.NewSignal(""),
		picked:      ui.NewSignal(slackuser.Message{}),
		thread:      ui.NewSignal(""),
		users:       ui.NewSignalFunc(map[string]string(nil), nil),
		draft:       ui.NewSignal(""),
		userToken:   ui.NewSignal(""),
		botToken:    ui.NewSignal(""),
		appToken:    ui.NewSignal(""),
		tasks:       ui.NewSignalFunc([]cliapp.Task(nil), nil),
		approvals:   ui.NewSignalFunc([]cliapp.Approval(nil), nil),
		agentIn:     ui.NewSignal(""),
		agentLog:    ui.NewSignal("等待任务"),
	}
	if m.app.Slack() != nil {
		m.connected.Set(true)
		m.scope.Set(scopeText(m.app.SlackCredentials()))
	}
	a.OnSlackInbound(func(chatID, text string) {
		m.post(func() {
			m.realtime.Set("实时消息 " + chatID + "：" + truncate(text, 80))
		})
	})
	return m
}

func (m *model) attach(c *ui.Context) { m.c = c }

func (m *model) post(fn func()) {
	if m.c == nil {
		return
	}
	m.c.Post(fn)
}

func (m *model) run(fn func()) {
	go func() {
		defer func() {
			if r := recover(); r != nil {
				m.post(func() { m.status.Set(fmt.Sprintf("内部错误：%v", r)) })
			}
		}()
		fn()
	}()
}

// refreshAll loads the user's conversations and the local task list.
func (m *model) refreshAll() {
	m.refreshChannels()
	m.refreshTasks()
}

func (m *model) refreshChannels() {
	client := m.app.Slack()
	if client == nil {
		m.post(func() {
			m.connected.Set(false)
			m.channels.Set(nil)
			m.status.Set("先连接 Slack 用户身份（xoxp）")
		})
		return
	}
	m.run(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		chans, err := client.Channels(ctx)
		if err != nil {
			m.post(func() { m.status.Set(err.Error()) })
			return
		}
		names, _ := client.UserNames(ctx)
		m.post(func() {
			m.channels.Set(chans)
			if names != nil {
				m.users.Set(names)
			}
			m.status.Set(fmt.Sprintf("已载入 %d 个会话", len(chans)))
		})
	})
}

func (m *model) selectConversation(id string) {
	m.post(func() {
		m.selected.Set(id)
		m.thread.Set("")
	})
	m.refreshMessages()
}

func (m *model) openThread(ts string) {
	m.post(func() { m.thread.Set(ts) })
	m.refreshMessages()
}

func (m *model) closeThread() {
	m.post(func() { m.thread.Set("") })
	m.refreshMessages()
}

func (m *model) refreshMessages() {
	client := m.app.Slack()
	channel := m.selected.Peek()
	if client == nil || channel == "" {
		m.post(func() { m.messages.Set(nil) })
		return
	}
	threadTS := m.thread.Peek()
	m.run(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		var (
			rows []slackuser.Message
			err  error
		)
		if threadTS != "" {
			rows, err = client.Thread(ctx, channel, threadTS)
		} else {
			rows, err = client.History(ctx, channel)
		}
		if err != nil {
			m.post(func() { m.status.Set(err.Error()) })
			return
		}
		m.post(func() {
			m.messages.Set(rows)
			m.status.Set(fmt.Sprintf("已载入 %d 条消息", len(rows)))
		})
	})
}

func (m *model) searchMessages() {
	query := strings.TrimSpace(m.searchQ.Peek())
	if query == "" || m.app.Slack() == nil {
		return
	}
	m.run(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		rows, err := m.app.Slack().Search(ctx, query)
		if err != nil {
			m.post(func() { m.status.Set(err.Error()) })
			return
		}
		m.post(func() {
			m.results.Set(rows)
			m.status.Set(fmt.Sprintf("搜索到 %d 条消息", len(rows)))
		})
	})
}

func (m *model) clearSearch() {
	m.post(func() { m.results.Set(nil) })
}

func (m *model) openResult(msg slackuser.Message) {
	m.post(func() {
		found := false
		for _, ch := range m.channels.Peek() {
			if ch.ID == msg.ChannelID {
				found = true
				break
			}
		}
		if !found && msg.ChannelID != "" {
			m.channels.Update(func(chans []slackuser.Channel) []slackuser.Channel {
				return append(chans, slackuser.Channel{ID: msg.ChannelID, Name: msg.ChannelName, Kind: "channel"})
			})
		}
		m.selected.Set(msg.ChannelID)
		m.thread.Set("")
		m.picked.Set(msg)
		m.results.Set(nil)
	})
	m.refreshMessages()
}

func (m *model) sendMessage() {
	text := strings.TrimSpace(m.draft.Peek())
	if text == "" || m.app.Slack() == nil || m.selected.Peek() == "" {
		return
	}
	m.run(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		ts, err := m.app.Slack().Post(ctx, m.selected.Peek(), text, m.thread.Peek())
		if err != nil {
			m.post(func() { m.status.Set(err.Error()) })
			return
		}
		m.post(func() {
			m.draft.Set("")
			m.status.Set("已发送 " + ts)
		})
		m.refreshMessages()
	})
}

func (m *model) connectOAuth() {
	flow, err := m.app.StartSlackOAuth(m.clientID.Peek(), m.redirectURL.Peek())
	if err != nil {
		m.post(func() { m.status.Set(err.Error()) })
		return
	}
	m.post(func() { m.status.Set("浏览器已打开，等待 Slack 授权…") })
	if err := openBrowser(flow.URL); err != nil {
		flow.Close()
		m.post(func() { m.status.Set("打开浏览器失败：" + err.Error()) })
		return
	}
	m.run(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
		defer cancel()
		id, err := m.app.FinishSlackOAuth(ctx, flow)
		if err != nil {
			m.post(func() { m.status.Set(err.Error()) })
			return
		}
		m.post(func() {
			m.clientID.Set("")
			m.connected.Set(true)
			m.identity.Set(fmt.Sprintf("%s · %s（%s）", id.Team, id.UserName, id.UserID))
			m.scope.Set(scopeText(m.app.SlackCredentials()))
			m.status.Set("Slack PKCE 授权完成")
		})
		m.refreshAll()
	})
}

func (m *model) connectUser(token string) {
	m.run(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		id, err := m.app.ConnectSlackUser(ctx, token)
		if err != nil {
			m.post(func() { m.status.Set(err.Error()) })
			return
		}
		m.post(func() {
			m.userToken.Set("")
			m.connected.Set(true)
			m.identity.Set(fmt.Sprintf("%s · %s（%s）", id.Team, id.UserName, id.UserID))
			m.scope.Set(scopeText(m.app.SlackCredentials()))
			m.status.Set("Slack 用户身份已连接")
		})
		m.refreshAll()
	})
}

func (m *model) disconnectUser() {
	m.run(func() {
		if err := m.app.DisconnectSlackUser(); err != nil {
			m.post(func() { m.status.Set(err.Error()) })
			return
		}
		m.post(func() {
			m.connected.Set(false)
			m.identity.Set("未连接 Slack 用户身份")
			m.scope.Set("无 scope 信息")
			m.channels.Set(nil)
			m.messages.Set(nil)
			m.status.Set("Slack 用户身份已断开")
		})
	})
}

func (m *model) connectBot(bot, appToken string) {
	m.run(func() {
		if _, err := m.app.ConnectSlackBot(bot, appToken); err != nil {
			m.post(func() { m.status.Set(err.Error()) })
			return
		}
		m.post(func() {
			m.botToken.Set("")
			m.appToken.Set("")
			m.realtime.Set("Bot 实时事件：Socket Mode 已连接")
			m.status.Set("Bot 实时连接已建立")
		})
	})
}

func (m *model) refreshTasks() {
	m.run(func() {
		tasks, err := m.app.ListTasks(50)
		if err != nil {
			m.post(func() { m.status.Set(err.Error()) })
			return
		}
		approvals, _ := m.app.PendingApprovals()
		m.post(func() {
			m.tasks.Set(tasks)
			if approvals != nil {
				m.approvals.Set(approvals)
			}
		})
	})
}

// sendToAgent turns the typed instruction plus the picked Slack message into
// one task. The business layer still owns policy and approval.
func (m *model) sendToAgent() {
	instruction := strings.TrimSpace(m.agentIn.Peek())
	picked := m.picked.Peek()
	if instruction == "" && picked.Text == "" {
		return
	}
	var parts []string
	if picked.Text != "" {
		parts = append(parts, "Slack 消息（来自 "+m.userName(picked.User)+"）：\n"+picked.Text)
	}
	if instruction != "" {
		parts = append(parts, instruction)
	}
	prompt := strings.Join(parts, "\n\n")
	m.post(func() {
		m.agentIn.Set("")
		m.agentLog.Set("任务执行中…")
	})
	m.run(func() {
		source := cliapp.TaskSource{}
		if picked.ChannelID != "" {
			source.ChannelID = picked.ChannelID
			source.ThreadTS = picked.ThreadTS
		}
		task, err := m.app.RunTaskWithSource(context.Background(), prompt, source, func(ev cliapp.TaskEvent) {
			m.post(func() {
				if ev.Text != "" {
					m.agentLog.Set(m.agentLog.Peek() + "\n" + ev.Text)
				}
				if ev.Err != "" {
					m.agentLog.Set(m.agentLog.Peek() + "\n错误：" + ev.Err)
				}
			})
		})
		m.post(func() {
			if err != nil {
				m.status.Set(err.Error())
			} else {
				m.status.Set("任务 " + task.ID + "：" + task.State)
			}
			m.agentLog.Set(m.agentLog.Peek() + "\n完成：" + task.State)
		})
		m.refreshTasks()
	})
}

func (m *model) approve(a cliapp.Approval) {
	m.run(func() {
		err := m.app.Approve(a.ID, a.ParamsHash)
		if err != nil {
			m.post(func() { m.status.Set(err.Error()) })
			return
		}
		m.post(func() { m.status.Set("已批准 " + a.Action) })
		m.refreshTasks()
	})
}

func (m *model) deny(a cliapp.Approval) {
	m.run(func() {
		err := m.app.Deny(a.ID, "在桌面端拒绝")
		if err != nil {
			m.post(func() { m.status.Set(err.Error()) })
			return
		}
		m.post(func() { m.status.Set("已拒绝 " + a.Action) })
		m.refreshTasks()
	})
}

func (m *model) userName(id string) string {
	if name := m.users.Peek()[id]; name != "" {
		return name
	}
	return id
}

func scopeText(creds slackuser.Credentials) string {
	if creds.Scope == "" {
		return "手填 token：scope 未知"
	}
	if creds.ExpiresAt > 0 {
		return creds.Scope + " · 自动刷新"
	}
	return creds.Scope
}

func truncate(s string, n int) string {
	s = strings.ReplaceAll(strings.TrimSpace(s), "\n", " ")
	if len(s) > n {
		return s[:n] + "…"
	}
	return s
}

// openModel builds the in-process business layer for the desktop process.
func openModel() (*model, error) {
	modelID := os.Getenv("PALLY_MODEL")
	a, err := cliapp.Open(cliapp.Options{
		DataDir: os.Getenv("PALLY_DATA_DIR"),
		ModelID: modelID,
		Offline: os.Getenv("PALLY_OFFLINE") == "1" || modelID == "",
		Strict:  true,
	})
	if err != nil {
		return nil, err
	}
	return newModel(a), nil
}
