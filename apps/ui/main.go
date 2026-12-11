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
	bots   *ui.Signal[[]botRow]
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
		bots:   ui.NewSignalFunc[[]botRow](nil, nil).OwnedWrite(),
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
	ui.Row().Style(s.Width(s.Fill), s.Height(s.Fill), s.Background(s.Hex(canvasBGHex))).Children(func() {
		a.sidebar()
		a.chatPane()
	})
}

// chatPane 复刻旧 Chat 主列：白底、浮动灵动岛顶行（52 高）、消息流
// （顶垫 64 / 横 12）、底部输入框（圆角 24、宽上限 780 居中）。灵动岛：
// 44 高胶囊（210–320 宽、圆角 22、白底描边柔影），左头像 32、中名
// 14.5/600 与状态 10.5、右锁钮。
func (a *chat) chatPane() {
	ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Height(s.Fill), s.Background(s.Hex("#FFFFFF"))).Children(func() {
		a.island()
		a.stream()
		a.composerBar()
	})
}

func (a *chat) island() {
	ui.Row().Style(s.Height(52), s.Align(s.Center), s.PaddingLeft(8), s.PaddingRight(8)).Children(func() {
		ui.Box().Style(s.Grow(1))
		ui.Row().Style(s.Align(s.Center), s.Gap(10), s.Height(44), s.MinWidth(210), s.MaxWidth(320), s.Radius(22), s.Background(s.Hex("#FFFFFF")), s.BorderWidth(1), s.BorderColor(s.RGBA(0, 0, 0, 0.07)), s.Shadow(s.BoxShadow{X: 0, Y: 10, Blur: 34, Spread: -12, Color: s.RGBA(0, 0, 0, 0.22)}), s.PaddingLeft(8), s.PaddingRight(6)).Children(func() {
			avatar(a.agentName(), 32)
			ui.Column().Style(s.Grow(1), s.Align(s.Center)).Children(func() {
				ui.Text(a.agentName()).Style(s.FontSize(14.5), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#050505")))
				ui.Text(a.islandSub()).Style(s.FontSize(10.5), s.TextColor(s.RGBA(0, 0, 0, 0.48)))
			})
			ui.Text("🔒").Style(s.FontSize(14))
		})
		ui.Box().Style(s.Grow(1))
	})
}

func (a *chat) agentName() string {
	specs := a.specs()
	idx := a.agent.Peek()
	if idx >= 0 && idx < len(specs) {
		return specs[idx].Name
	}
	return "Pally"
}

func (a *chat) islandSub() string {
	if a.busy.Peek() {
		return "工作中"
	}
	if a.client == nil {
		return "离线"
	}
	return "空闲"
}

func (a *chat) stream() {
	ui.Column().Style(s.Grow(1), s.MinHeight(0)).Children(func() {
		ui.Show(func() bool { return len(a.msgs.Get()) == 0 }, func() {
			ui.Column().Style(s.Grow(1), s.PaddingTop(64), s.PaddingLeft(12), s.PaddingRight(12), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
				ui.Text("在本机 Agent 里对话：pi 或 opencode，经 ACP 直连。").Style(s.FontSize(15), inkMuted)
			})
		}, func() {
			a.list = ui.List(a.msgs, func(m *message) int { return m.id }, func(m *message, _ ui.ListRow) {
				a.message(m)
			}).RowStyle(s.Padding(3, 12)).Style(s.Grow(1), s.PaddingTop(64))
		})
	})
}

func (a *chat) composerBar() {
	ui.Column().Style(s.Align(s.Center), s.PaddingTop(12), s.PaddingLeft(12), s.PaddingRight(12), s.PaddingBottom(12)).Children(func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(8), s.MaxWidth(780), s.Width(s.Fill), s.Radius(24), s.Background(s.Hex("#FFFFFF")), s.BorderWidth(1), s.BorderColor(s.RGBA(0, 0, 0, 0.08)), s.Shadow(s.BoxShadow{X: 0, Y: 1, Blur: 2, Color: s.RGBA(0, 0, 0, 0.04)}, s.BoxShadow{X: 0, Y: 12, Blur: 32, Spread: -14, Color: s.RGBA(0, 0, 0, 0.18)}), s.PaddingLeft(14), s.PaddingRight(14), s.PaddingTop(10), s.PaddingBottom(10)).Children(func() {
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
}

func (a *chat) message(m *message) {
	if m.mine {
		ui.Row().Style(s.Grow(1), s.Justify(s.End)).Children(func() {
			ui.Text(m.text).Selectable().Style(bubble)
		})
		return
	}
	ui.Column().Style(s.Grow(1), s.MaxWidth(620), s.PaddingBottom(8)).Children(func() {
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
		a.post(func() { a.bots.Set(a.sidebarBots()) })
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
			Title:          "Pally",
			Width:          1200,
			Height:         800,
			MinWidth:       900,
			MinHeight:      640,
			TitleBarStyle:  mygo.TitleBarHiddenInset,
			TitleBarHeight: 52,
			StateKey:       "main",
			Content:        ui.View(a.view),
		})
	})
	mygo.App.OnWindowAllClosed(func() {})
	mygo.App.OnActivate(func(hasVisibleWindows bool) {
		if !hasVisibleWindows {
			mygo.NewWindow(mygo.WindowOptions{Title: "Pally", Width: 1200, Height: 800, MinWidth: 900, MinHeight: 640, TitleBarStyle: mygo.TitleBarHiddenInset, TitleBarHeight: 52, StateKey: "main", Content: ui.View(a.view)})
		}
	})
	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}
