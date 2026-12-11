package main

//
// [INPUT]: 依赖 github.com/egoist/mygo（v1.0.0-beta.10）的 ui/style 原生界面与 ui/markdown 流式渲染；依赖 internal/acp 的 ACP 客户端
// [OUTPUT]: 提供 Pally 桌面应用入口 main 与原生聊天界面 view；经 ACP 拉起本机 pi/opencode 对话
// [POS]: apps/ui 的唯一可执行入口；无后端进程、无中转
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"log"
	"os"
	"strings"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/markdown"
	"pally/internal/acp"
)

// chat 是窗口的模型：消息流、输入、当前 Agent 与连接状态，全部是信号。
type chat struct {
	agent  *ui.Signal[int]
	msgs   *ui.Signal[[]*message]
	input  *ui.Signal[string]
	status *ui.Signal[string]
	busy   *ui.Signal[bool]
	client *acp.Client
	cwd    string
	next   int
	list   *ui.ListElement[*message, int]
	ctx    *ui.Context
}

type message struct {
	id   int
	mine bool
	text *ui.Signal[string]
	done *ui.Signal[bool]
}

func newChat(cwd string) *chat {
	return &chat{
		agent:  ui.NewSignal(0),
		msgs:   ui.NewSignalFunc[[]*message](nil, nil),
		input:  ui.NewSignal(""),
		status: ui.NewSignal("未连接").OwnedWrite(),
		busy:   ui.NewSignal(false),
		cwd:    cwd,
	}
}

var (
	page       = s.Of(s.Width(s.Fill), s.Height(s.Fill))
	bar        = s.Of(s.Direction(s.Horizontal), s.Gap(8), s.Align(s.Center), s.Padding(10, 16))
	muted      = s.TextColor(s.Palette.TextMuted)
	bubble     = s.Of(s.Padding(8, 12), s.Radius(14), s.Background(s.Palette.Surface), s.MaxWidth(560))
	rule       = s.Of(s.Height(1), s.Background(s.Palette.Border))
	agentNames = []string{"pi", "opencode"}
)

func (a *chat) view() {
	a.ctx = ui.Current()
	ui.Column().Style(page).Children(func() {
		ui.Row().Style(bar).Children(func() {
			ui.Text("Pally").Style(s.FontSize(18), s.FontWeight(s.Bold))
			ui.Segmented(a.agent, agentNames...).Label("Agent")
			ui.Text(a.status).Style(muted)
		})
		ui.Box().Style(rule)
		ui.Column().Style(s.Grow(1), s.MinHeight(0)).Children(func() {
			ui.Show(func() bool { return len(a.msgs.Get()) == 0 }, func() {
				ui.Column().Style(s.Grow(1), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
					ui.Text("在本机 Agent 里对话：pi 或 opencode，经 ACP 直连。").Style(muted)
				})
			}, func() {
				a.list = ui.List(a.msgs, func(m *message) int { return m.id }, func(m *message, _ ui.ListRow) {
					a.message(m)
				}).RowStyle(s.Padding(8, 16)).Style(s.Grow(1))
			})
		})
		ui.Box().Style(rule)
		ui.Row().Style(bar).Children(func() {
			in := ui.TextInput(a.input).Placeholder("Message").OnSubmit(a.send)
			in.Style(s.Grow(1))
			in.Focus()
			ui.Show(a.busy, func() {
				ui.Button("Stop").OnClick(a.stop)
			}, func() {
				ui.PrimaryButton("Send").Disabled(func() bool { return strings.TrimSpace(a.input.Get()) == "" }).OnClick(a.send)
			})
		})
	})
	a.connect()
}

func (a *chat) message(m *message) {
	if m.mine {
		ui.Row().Style(s.Grow(1), s.Justify(s.End)).Children(func() {
			ui.Text(m.text).Selectable().Style(bubble)
		})
		return
	}
	ui.Column().Style(s.Grow(1), s.MaxWidth(760)).Children(func() {
		markdown.Stream(m.text, m.done, &markdown.Options{})
	})
}

func (a *chat) post(fn func()) {
	if a.ctx != nil {
		a.ctx.Post(fn)
	}
}

func (a *chat) appendMsg(m *message) {
	a.msgs.Update(func(ms []*message) []*message { return append(ms, m) })
}

func (a *chat) specs() []acp.AgentSpec { return acp.Agents() }

func (a *chat) connect() {
	specs := a.specs()
	idx := a.agent.Peek()
	if idx < 0 || idx >= len(specs) {
		idx = 0
	}
	if len(specs) == 0 {
		a.status.Set("未发现本机 Agent（需 pi-acp 或 opencode）")
		return
	}
	spec := specs[idx]
	a.status.Set("连接中…")
	go func() {
		c := acp.New(spec, a.cwd, func(kind, text string) {
			a.post(func() { a.onUpdate(kind, text) })
		})
		info, err := c.Start()
		if err != nil {
			a.post(func() { a.status.Set(spec.Name + " 启动失败: " + err.Error()) })
			return
		}
		if err := c.NewSession(); err != nil {
			a.post(func() { a.status.Set(spec.Name + " 建会话失败: " + err.Error()) })
			return
		}
		a.client = c
		a.post(func() { a.status.Set(spec.Name + " 已连接 · " + info) })
	}()
}

func (a *chat) onUpdate(kind, text string) {
	switch kind {
	case acp.UpdateText:
		ms := a.msgs.Peek()
		if len(ms) == 0 {
			return
		}
		last := ms[len(ms)-1]
		if !last.mine {
			last.text.Update(func(t string) string { return t + text })
		}
	case acp.UpdateTool:
		a.appendSys(text)
	case acp.UpdateDone:
		a.busy.Set(false)
		a.status.Set("就绪")
		a.finishLast()
	case acp.UpdateError:
		a.busy.Set(false)
		a.appendSys("错误: " + text)
		a.finishLast()
	}
}

func (a *chat) appendSys(text string) {
	a.next++
	a.appendMsg(&message{id: a.next, text: ui.NewSignal(text), done: ui.NewSignal(true)})
}

func (a *chat) finishLast() {
	ms := a.msgs.Peek()
	for i := len(ms) - 1; i >= 0; i-- {
		if !ms[i].mine {
			ms[i].done.Set(true)
			return
		}
	}
}

func (a *chat) send() {
	text := strings.TrimSpace(a.input.Peek())
	if text == "" || a.busy.Peek() {
		return
	}
	if a.client == nil {
		a.appendSys("尚未连接，请等待连接或切换 Agent 后重试。")
		return
	}
	a.input.Set("")
	a.next++
	mine := &message{id: a.next, mine: true, text: ui.NewSignal(text), done: ui.NewSignal(true)}
	a.next++
	reply := &message{id: a.next, text: ui.NewSignal(""), done: ui.NewSignal(false)}
	a.appendMsg(mine)
	a.appendMsg(reply)
	a.busy.Set(true)
	a.status.Set("思考中…")
	if a.list != nil && a.list.Valid() {
		a.list.ScrollTo(len(a.msgs.Peek())-1, s.End)
	}
	ac := a.client
	go func() {
		if err := ac.Prompt(text); err != nil {
			a.post(func() { a.onUpdate(acp.UpdateError, err.Error()) })
		}
	}()
}

func (a *chat) stop() {
	if a.client != nil {
		go a.client.Cancel()
	}
	a.busy.Set(false)
	a.finishLast()
	a.status.Set("已停止")
}

func main() {
	cwd, _ := os.Getwd()
	a := newChat(cwd)
	mygo.App.SetName("Pally")
	mygo.App.WhenReady(func() {
		mygo.NewWindow(mygo.WindowOptions{
			Title:     "Pally",
			Width:     860,
			Height:    640,
			MinWidth:  520,
			MinHeight: 400,
			StateKey:  "main",
			Content:   ui.View(a.view),
		})
	})
	mygo.App.OnWindowAllClosed(func() {})
	mygo.App.OnActivate(func(hasVisibleWindows bool) {
		if !hasVisibleWindows {
			mygo.NewWindow(mygo.WindowOptions{Title: "Pally", Width: 860, Height: 640, StateKey: "main", Content: ui.View(a.view)})
		}
	})
	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}
