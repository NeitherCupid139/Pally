package main

//
// [INPUT]: 依赖 github.com/egoist/mygo（v1.0.0-beta.10）的 ui/style 原生界面与 ui/markdown 流式渲染；依赖 internal/acp 的 ACP 客户端
// [OUTPUT]: 提供 Pally 桌面应用入口 main 与原生聊天界面 view；经 ACP 拉起本机 pi/opencode 对话（每 Agent 独立会话、独立消息流）
// [POS]: apps/ui 的唯一可执行入口；无后端进程、无中转
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"fmt"
	"log"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/command"
	"github.com/egoist/mygo/ui/markdown"
	"pally/internal/acp"
)

// 消息行形态（旧 MessageView 的 user/bot/system + 日期分隔同款四分）。
const (
	msgBot = iota
	msgUser
	msgSystem
	msgDay
)

// session 是单个本机 Agent 的连接与消息流；切换 Agent 即切换会话，互不干扰。
// alias/face/desc/pinned 是本机展示偏好（旧 Bot 的 name/look/desc/pinned 同位），不回写业务数据。
type session struct {
	spec   acp.AgentSpec
	msgs   *ui.Signal[[]*message]
	busy   *ui.Signal[bool]
	unread *ui.Signal[bool]
	pinned *ui.Signal[bool]
	hover  *ui.Signal[bool]
	alias  *ui.Signal[string]
	face   *ui.Signal[string]
	desc   *ui.Signal[string]
	cwd    string
	client *acp.Client
}

// displayName 是行/岛上显示的名：改名优先于规格名。
func (sess *session) displayName() string {
	if sess.alias != nil {
		if n := sess.alias.Get(); n != "" {
			return n
		}
	}
	return sess.spec.Name
}

// avatarSeed 是选脸种子：显式造型（face）优先于名字哈希。
func (sess *session) avatarSeed() string {
	if sess.face != nil {
		if f := sess.face.Get(); f != "" {
			return f
		}
	}
	return sess.displayName()
}

// chat 是窗口的模型：当前 Agent、各会话、输入与连接状态，全部是信号。
type chat struct {
	agent      *ui.Signal[int]
	rows       *ui.Signal[[]int]
	pinnedRows *ui.Signal[[]int]
	pinChunks  *ui.Signal[[][]int]
	input      *ui.Signal[string]
	status     *ui.Signal[string]
	// connecting/connectingIdx：正在握手的会话下标（岛副标题显示「正在连接…」）。
	connecting    *ui.Signal[bool]
	connectingIdx int
	// 侧栏调宽（旧同款 220–500）：sideOff 是拖拽位移，sideShown 是拖拽中的实时位移。
	sideW        *ui.Signal[float32]
	sideShown    *ui.Signal[ui.Point]
	sideOff      *ui.Signal[ui.Point]
	sideDragging *ui.Signal[bool]
	sideHover    *ui.Signal[bool]
	dragStartW   float32
	draggingOn   bool

	// 右侧工作面板（旧 SidePanel 停靠列）：450–720 可拖、分页与详情层。
	panelOpen     *ui.Signal[bool]
	panelPage     *ui.Signal[int]
	panelW        *ui.Signal[float32]
	panelShown    *ui.Signal[ui.Point]
	panelOff      *ui.Signal[ui.Point]
	panelDragging *ui.Signal[bool]
	panelHover    *ui.Signal[bool]
	panelDragW    float32
	panelDragOn   bool
	panelDetail   *ui.Signal[*message]
	panelExpand   *ui.Signal[bool]
	// 灵动岛推荐浮层（旧 RecommendVeil 开关）。
	veilOpen   *ui.Signal[bool]
	veilExpand *ui.Signal[map[string]bool]
	// 编辑/重命名/解雇弹窗（编辑对象为会话下标，-1 不显示）。
	editOpen    *ui.Signal[bool]
	editIdx     int
	renameOpen  *ui.Signal[bool]
	renameIdx   int
	deleteOpen  *ui.Signal[bool]
	deleteIdx   int
	accountOpen *ui.Signal[bool]
	// 输入框能力标签（旧 Composer activeTags；发送时拼成提示前缀）。
	tags    *ui.Signal[[]string]
	capOpen *ui.Signal[bool]
	plusBtn ui.Element
	hasPlus bool

	sessions   []*session
	cwd        string
	defaultCwd string
	nextID     int
	list       *ui.ListElement[*message, int]
	ctx        *ui.Context

	mu       sync.Mutex
	pending  []func()
	start    sync.Once
	composer ui.Element
	hasFocus bool
	pal      *command.State
}

type message struct {
	id    int
	kind  int
	mine  bool
	text  *ui.Signal[string]
	done  *ui.Signal[bool]
	hover *ui.Signal[bool]
	at    time.Time
}

func newSessionSignal[T any]() *ui.Signal[T] {
	var zero T
	return ui.NewSignalFunc[T](zero, nil)
}

func newChat(cwd string) *chat {
	a := &chat{
		agent:         ui.NewSignal(0),
		rows:          newSessionSignal[[]int]().OwnedWrite(),
		pinnedRows:    newSessionSignal[[]int]().OwnedWrite(),
		pinChunks:     newSessionSignal[[][]int]().OwnedWrite(),
		input:         ui.NewSignal(""),
		status:        ui.NewSignal("未连接").OwnedWrite(),
		connecting:    ui.NewSignal(false),
		sideW:         ui.NewSignal(loadSidebarWidth()),
		sideShown:     ui.NewSignal(ui.Point{}),
		sideOff:       ui.NewSignal(ui.Point{}),
		sideDragging:  ui.NewSignal(false),
		sideHover:     ui.NewSignal(false),
		cwd:           cwd,
		defaultCwd:    cwd,
		pal:           command.NewState(),
		panelOpen:     ui.NewSignal(false),
		panelPage:     ui.NewSignal(0),
		panelW:        ui.NewSignal(loadPanelWidth()),
		panelShown:    ui.NewSignal(ui.Point{}),
		panelOff:      ui.NewSignal(ui.Point{}),
		panelDragging: ui.NewSignal(false),
		panelHover:    ui.NewSignal(false),
		panelDetail:   ui.NewSignal[*message](nil),
		panelExpand:   ui.NewSignal(false),
		veilOpen:      ui.NewSignal(false),
		veilExpand:    ui.NewSignalFunc[map[string]bool](nil, nil),
		editOpen:      ui.NewSignal(false),
		editIdx:       -1,
		renameOpen:    ui.NewSignal(false),
		renameIdx:     -1,
		deleteOpen:    ui.NewSignal(false),
		deleteIdx:     -1,
		accountOpen:   ui.NewSignal(false),
		tags:          newSessionSignal[[]string](),
		capOpen:       ui.NewSignal(false),
	}
	a.rebuildSessions()
	return a
}

// rebuildSessions 按本机发现重建会话表（启动与「创建第一个助理」重试共用）。
func (a *chat) rebuildSessions() {
	specs := acp.Agents()
	a.sessions = make([]*session, 0, len(specs))
	for _, sp := range specs {
		a.sessions = append(a.sessions, &session{
			spec:   sp,
			msgs:   newSessionSignal[[]*message](),
			busy:   ui.NewSignal(false),
			unread: ui.NewSignal(false),
			pinned: ui.NewSignal(false),
			hover:  ui.NewSignal(false),
			alias:  ui.NewSignal(""),
			face:   ui.NewSignal(""),
			desc:   ui.NewSignal(""),
			cwd:    a.defaultCwd,
		})
	}
	a.refreshRows()
}

// refreshRows 按置顶态重排侧栏两段（置顶网格在前、普通列表在后，旧 Sidebar 同款分段）。
func (a *chat) refreshRows() {
	if a.rows == nil {
		return
	}
	pins := []int{}
	list := []int{}
	for i, sess := range a.sessions {
		if sess.pinned.Peek() {
			pins = append(pins, i)
		} else {
			list = append(list, i)
		}
	}
	a.pinnedRows.Set(pins)
	chunks := [][]int{}
	for i := 0; i < len(pins); i += 3 {
		end := i + 3
		if end > len(pins) {
			end = len(pins)
		}
		chunks = append(chunks, pins[i:end])
	}
	a.pinChunks.Set(chunks)
	a.rows.Set(list)
}

func (a *chat) curIdx() int {
	idx := a.agent.Get()
	if idx < 0 || idx >= len(a.sessions) {
		return 0
	}
	return idx
}

// curPeek 是视图体里的一次性快照读（分支由 Show 条件重建时刷新）；信号响应走绑定内的 Get。
func (a *chat) curPeek() *session {
	if len(a.sessions) == 0 {
		return nil
	}
	idx := a.agent.Peek()
	if idx < 0 || idx >= len(a.sessions) {
		idx = 0
	}
	return a.sessions[idx]
}

func (a *chat) cur() *session {
	if len(a.sessions) == 0 {
		return nil
	}
	return a.sessions[a.curIdx()]
}

func (a *chat) view() {
	a.ctx = ui.Current()
	a.flushPending()
	ui.Shortcut(ui.Cmd, ui.KeyK, func() { a.pal.Open.Set(true) })
	ui.Shortcut(0, ui.KeyEscape, func() {
		if a.veilOpen.Peek() {
			a.veilOpen.Set(false)
		}
	})
	command.Palette(a.pal, a.paletteItems, a.runPaletteCmd)
	ui.Row().Style(s.Width(s.Fill), s.Height(s.Fill), s.Background(s.Hex(canvasBGHex))).Children(func() {
		a.sidebar()
		a.chatPane()
		a.panelDock()
	})
	a.editDialog()
	a.renameDialog()
	a.deleteDialog()
	a.panelFullscreenDialog()
}

// chatPane 复刻旧 Chat 主列：白底、浮动灵动岛顶行（52 高）、消息流
// （顶垫 64 / 横 12、滚到底垫复合）、底部输入框（圆角 28、宽上限 780 居中）。
func (a *chat) chatPane() {
	ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Height(s.Fill), s.Background(s.Hex("#FFFFFF"))).Children(func() {
		a.island()
		ui.Show(a.veilOpen, func() {
			a.veilPage()
		}, func() {
			a.stream()
			a.composerBar()
		})
	})
}

func (a *chat) island() {
	ui.Row().Style(s.Height(52), s.Align(s.Center), s.PaddingLeft(8), s.PaddingRight(8), s.Position(s.Relative)).Children(func() {
		ui.Box().Style(s.Grow(1))
		// 右：打开右侧工作面板钮（浮层开着或面板已开时隐藏，旧同款条件）。
		ui.Row().Style(s.Grow(1), s.Justify(s.End)).Children(func() {
			ui.Show(func() bool { return !a.veilOpen.Get() && !a.panelOpen.Get() }, func() {
				iconButton("panel-right", 2, btnMd, "打开右侧面板", func() { a.panelOpen.Set(true) })
			})
		})
		// 中：灵动岛绝对居中（旧 absolute left0/right0 居中）；展开时边框与影加深。
		ui.Box().Style(s.Position(s.Absolute), s.Left(0), s.Right(0), s.Top(5), s.Align(s.Center)).Children(func() {
			ui.Row().Style(s.Align(s.Center), s.Height(44), s.MinWidth(210), s.MaxWidth(320), s.Radius(22), s.Background(s.Hex("#FFFFFF")), s.BorderWidth(1), s.PaddingRight(6), s.Dynamic(func() s.Attr {
				if a.veilOpen.Get() {
					return s.Of(s.BorderColor(s.RGBA(0, 0, 0, 0.16)), s.Shadow(
						s.BoxShadow{X: 0, Y: 12, Blur: 36, Spread: -10, Color: s.RGBA(0, 0, 0, 0.26)},
						s.BoxShadow{X: 0, Y: 2, Blur: 8, Color: s.RGBA(0, 0, 0, 0.07)},
					))
				}
				return s.Of(s.BorderColor(s.RGBA(0, 0, 0, 0.07)), s.Shadow(
					s.BoxShadow{X: 0, Y: 10, Blur: 34, Spread: -12, Color: s.RGBA(0, 0, 0, 0.22)},
					s.BoxShadow{X: 0, Y: 2, Blur: 8, Color: s.RGBA(0, 0, 0, 0.05)},
				))
			})).Children(func() {
				// 主体区点击开合推荐浮层（旧 toggleRecommend）；锁位独立在外不触发。
				ui.Row().Style(s.Grow(1), s.MinWidth(0), s.Align(s.Center), s.Gap(10), s.PaddingLeft(8), s.PaddingRight(6), s.Height(s.Fill), s.Cursor(s.CursorPointer)).OnClick(func() {
					next := !a.veilOpen.Peek()
					a.veilOpen.Set(next)
					if next {
						a.panelDetail.Set(nil)
					}
				}).Children(func() {
					avatarSeedDyn(func() string {
						if sess := a.cur(); sess != nil {
							return sess.avatarSeed()
						}
						return "Pally"
					}, 32)
					ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
						ui.Text(func() string { return a.agentName() }).Style(s.FontSize(14.5), s.LineHeight(18.0/14.5), s.FontWeight(s.Semibold), s.LetterSpacing(-0.18), s.TextColor(s.Hex("#050505")))
						ui.Text(func() string { return a.islandSub() }).Style(s.FontSize(10.5), s.LineHeight(13.0/10.5), s.FontWeight(s.Medium), s.TextColor(s.RGBA(0, 0, 0, 0.48)))
					})
				})
				// 安全锁位：ACP 模型里审批归 Agent，Pally 不持开关；只画形（关态 0.36 同旧 safeMode=false）。
				ui.Box().Style(s.Width(32), s.Height(32), s.Radius(16), s.Align(s.Center), s.Justify(s.Center)).Children(func() {
					icon("lock", 22, s.RGBA(0, 0, 0, 0.36), 1.75)
				})
			})
		})
	})
}

func (a *chat) agentName() string {
	if sess := a.cur(); sess != nil {
		return sess.displayName()
	}
	return "Pally"
}

// islandSub 是灵动岛副标题（旧 islandSubtitle 同款优先级）：连接中 > 工作中 > 空闲/离线。
func (a *chat) islandSub() string {
	sess := a.cur()
	if sess == nil {
		return statusOfflineText
	}
	if a.connecting.Get() && a.connectingIdx == a.curIdx() {
		return statusConnectText
	}
	if sess.busy.Get() {
		return statusWorkingText
	}
	if sess.client != nil {
		return statusIdleText
	}
	return statusOfflineText
}

func (a *chat) stream() {
	ui.Column().Style(s.Grow(1), s.MinHeight(0), s.Width(s.Fill)).Children(func() {
		ui.Show(func() bool {
			sess := a.cur()
			return sess == nil || len(sess.msgs.Get()) == 0
		}, func() {
			if len(a.sessions) == 0 {
				a.noAgentsCard()
				return
			}
			ui.Box().Style(s.Grow(1))
		}, func() {
			a.list = ui.List(func() []*message {
				sess := a.cur()
				if sess == nil {
					return nil
				}
				return sess.msgs.Get()
			}, func(m *message) int { return m.id }, func(m *message, _ ui.ListRow) {
				a.message(m)
			}).RowStyle(s.Padding(3, 12)).EstimatedRowHeight(88).Style(s.Grow(1), s.Width(s.Fill), s.PaddingTop(64), s.PaddingBottom(96))
		})
		a.typingRow()
	})
}

// noAgentsCard 复刻旧的无助理空态卡（340 宽、白底描边、内边距 22）。
func (a *chat) noAgentsCard() {
	ui.Column().Style(s.Grow(1), s.PaddingTop(68), s.PaddingLeft(20), s.PaddingRight(12)).Children(func() {
		ui.Column().Style(s.Width(340), s.Gap(10), s.Radius(18), s.BorderWidth(1), s.BorderColor(s.RGBA(0, 0, 0, 0.06)), s.Background(s.Hex("#FFFFFF")), s.Padding(22)).Children(func() {
			ui.Text("还没有助理").Style(s.FontSize(16), s.FontWeight(s.Semibold), s.TextColor(s.Hex("#050505")))
			ui.Text("先创建一个，然后开始。").Style(s.FontSize(13.5), s.LineHeight(19.0/13.5), s.TextColor(s.RGBA(0, 0, 0, 0.5)))
			ui.Row().Style(s.PaddingTop(2)).Children(func() {
				primaryTextButton("创建第一个助理", func() {
					a.rebuildSessions()
					if len(a.sessions) > 0 {
						a.agent.Set(0)
						a.connectIdx(0)
					}
				})
			})
		})
	})
}

// primaryTextButton 是 Kit StyledButton variant0/size lg 的文字形（40 高胶囊、accent 实心）。
func primaryTextButton(label string, onClick func()) {
	ui.Button("").Label(label).Style(s.Height(40), s.PaddingLeft(16), s.PaddingRight(16), s.Radius(999), s.Background(s.Hex(accentHex)), s.Hover(s.Background(s.Hex(accentHoverHex))), s.Pressed(s.Background(s.Hex(accentHoverHex))), s.Align(s.Center), s.Justify(s.Center)).OnClick(onClick).Children(func() {
		ui.Text(label).Style(s.FontSize(15.5), s.FontWeight(s.Medium), s.TextColor(s.Hex(accentFgHex)))
	})
}

// typingRow 是「正在处理」气泡位：忙且回复未落字时显示灰泡三点（旧 TypingBubble，纯对话无标签版）。
func (a *chat) typingRow() {
	ui.Show(func() bool {
		sess := a.cur()
		if sess == nil || !sess.busy.Get() {
			return false
		}
		ms := sess.msgs.Get()
		for i := len(ms) - 1; i >= 0; i-- {
			if ms[i].kind == msgBot {
				return ms[i].text.Get() == ""
			}
			if ms[i].kind == msgUser {
				return true
			}
		}
		return true
	}, func() {
		ui.Box().Style(s.PaddingLeft(20), s.PaddingBottom(4)).Children(func() {
			ui.Box().Style(s.Position(s.Relative)).Children(func() {
				bubbleTail(true, botBubbleHex, s.Left(-6))
				ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Radius(18), s.Background(s.Hex(botBubbleHex)), s.PaddingLeft(14), s.PaddingRight(14), s.PaddingTop(9), s.PaddingBottom(9)).Children(func() {
					ui.Box().Style(s.Width(42), s.Height(24), s.Position(s.Relative)).Children(func() {
						for i := 0; i < 3; i++ {
							ui.Box().Style(s.Position(s.Absolute), s.Left(float32(4+i*12)), s.Top(8), s.Width(8), s.Height(8), s.Radius(4), s.Background(s.RGBA(0, 0, 0, 0.42)))
						}
					})
				})
			})
		})
	})
}

// bubbleTailPath 是旧 iMessage 弧尾路径（16×20）；左尾原样，右尾为 x→16-x 镜像。
const (
	tailLeftPath  = "M 6 2 L 6 6.5 C 6 13.2 3.8 17.4 0.5 19.0 C 0.17 19.33 0.47 19.6 1.4 19.8 C 6.5 19.8 10.5 18.6 13.8 15.8 L 14 2 Z"
	tailRightPath = "M 10 2 L 10 6.5 C 10 13.2 12.2 17.4 15.5 19.0 C 15.83 19.33 15.53 19.6 14.6 19.8 C 9.5 19.8 5.5 18.6 2.2 15.8 L 2 2 Z"
)

var tailSVGs = map[string]*ui.SVG{}

func bubbleTail(left bool, hex string, pos s.Attr) {
	key := hex
	if !left {
		key += "R"
	}
	svg, ok := tailSVGs[key]
	if !ok {
		path := tailLeftPath
		if !left {
			path = tailRightPath
		}
		parsed, err := ui.ParseSVG([]byte(`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="20" viewBox="0 0 16 20"><path d="` + path + `" fill="` + hex + `"/></svg>`))
		if err != nil {
			return
		}
		svg = parsed
		tailSVGs[key] = svg
	}
	ui.Icon(svg).Style(s.Position(s.Absolute), s.Bottom(0), pos, s.Width(16), s.Height(20))
}

// composerCapability 是「+」菜单的能力项（旧 COMPOSER_CAPABILITIES 同表：图标、颜色、提示前缀）。
type composerCapability struct {
	id     string
	label  string
	desc   string
	icon   string
	color  string
	soft   string
	prefix string
}

var composerCapabilities = []composerCapability{
	{"web-search", "网页搜索", "查找实时新闻与网页信息", "globe", "#0EA5E9", "rgba(14,165,233,0.12)", "[使用网页搜索]"},
	{"plan", "先制定计划", "拆解步骤并在确认后执行", "list-checks", "#8B5CF6", "rgba(139,92,246,0.12)", "[先制定计划并确认后再执行]"},
	{"schedule", "定时运行", "安排按周期自动执行的任务", "clock", "#F59E0B", "rgba(245,158,11,0.12)", "[创建定时运行任务]"},
	{"mail", "查看邮件", "查询、总结或整理收件箱邮件", "mail", "#3B82F6", "rgba(59,130,246,0.12)", "[结合邮件处理]"},
	{"calendar", "日程与提醒", "查看日程安排或创建提醒事项", "calendar", "#F97316", "rgba(249,115,22,0.12)", "[结合日程与提醒事项处理]"},
	{"health", "健康", "关联并探索你的健康数据", "heart", "#EF4444", "rgba(239,68,68,0.12)", "[结合健康数据分析]"},
	{"location", "当前位置", "结合所在城市与周边信息作答", "map-pin", "#10B981", "rgba(16,185,129,0.12)", "[结合当前位置信息]"},
	{"connector", "连接应用", "接入本机或外部服务与工具", "plug", "#6366F1", "rgba(99,102,241,0.12)", "[连接或使用外部应用]"},
}

func capByID(id string) (composerCapability, bool) {
	for _, c := range composerCapabilities {
		if c.id == id {
			return c, true
		}
	}
	return composerCapability{}, false
}

func (a *chat) hasTag(id string) bool {
	for _, t := range a.tags.Get() {
		if t == id {
			return true
		}
	}
	return false
}

func (a *chat) toggleTag(id string) {
	list := a.tags.Peek()
	next := list[:0]
	found := false
	for _, t := range list {
		if t == id {
			found = true
			continue
		}
		next = append(next, t)
	}
	if !found {
		next = append(next, id)
	}
	a.tags.Set(next)
}

func (a *chat) composerBar() {
	ui.Column().Style(s.Align(s.Center), s.PaddingTop(36), s.PaddingLeft(12), s.PaddingRight(12), s.PaddingBottom(12)).Children(func() {
		// 掉线警告：连接未就绪时挂在输入框上方（框外提示栈，旧离线 Alert 同位与文案取向）。
		ui.Show(func() bool {
			sess := a.cur()
			return sess != nil && !a.connecting.Get() && sess.client == nil
		}, func() {
			ui.Box().Style(s.Width(s.Fill), s.MaxWidth(780), s.PaddingBottom(8)).Children(func() {
				a.offlineAlert()
			})
		})
		ui.Column().Style(s.MaxWidth(780), s.Width(s.Fill), s.Radius(28), s.Background(s.Hex("#FFFFFF")), s.BorderWidth(1), s.BorderColor(s.RGBA(0, 0, 0, 0.08)), s.Shadow(composerShadow), s.Padding(8), s.Gap(8)).Children(func() {
			a.composerChips()
			ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Width(s.Fill)).Children(func() {
				// 「+」添加钮：点开能力浮层（选目录/能力标签），同旧 addButton 位与形制（描边 lg）。
				plusBtn := ui.Button("").Label("添加").Style(s.Width(btnLg), s.Height(btnLg), s.Radius(999), s.Padding(0), s.Background(s.RGBA(0, 0, 0, 0)), s.BorderWidth(1), s.BorderColor(s.Hex("#DEDEE0")), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.RGBA(235, 235, 236, 0.6)))).OnClick(func() {
					a.capOpen.Set(!a.capOpen.Peek())
				}).Children(func() {
					icon("plus", 16, s.Hex(foregroundHex), 1.75)
				})
				ta := ui.TextArea(a.input)
				ta.Placeholder(func() string { return "给 " + a.agentName() + " 发消息" }).
					OnSubmit(a.send).
					OnTextKey(func(k ui.TextKey) bool {
						if k.Key == ui.KeyEnter && k.Mods == 0 {
							a.send()
							return true
						}
						return false
					}).
					Lines(1, 8).
					Style(s.Grow(1), s.MinWidth(0), s.MinHeight(40), s.FontSize(15.5), s.LineHeight(22.0/15.5), s.PlaceholderColor(s.RGBA(0, 0, 0, 0.35)))
				a.composer = ta.Element
				a.hasFocus = true
				ta.Focus()
				// 发送键模式：忙时变停止（square）、其余箭头上（空输入禁用并半透；语音键在 ACP 模型里不存在）。
				iconButtonDyn(func() string {
					if sess := a.cur(); sess != nil && sess.busy.Get() {
						return "square"
					}
					return "arrow-up"
				}, 0, btnLg, func() string {
					if sess := a.cur(); sess != nil && sess.busy.Get() {
						return "停止任务"
					}
					return "发送"
				}, func() bool {
					sess := a.cur()
					if sess != nil && sess.busy.Get() {
						return false
					}
					return strings.TrimSpace(a.input.Get()) == ""
				}, func() {
					sess := a.cur()
					if sess != nil && sess.busy.Get() {
						a.stop()
						return
					}
					a.send()
				})
				ui.Popover(plusBtn, a.capOpen, func(panel ui.Element) {
					a.capMenu(panel)
				}, ui.Placement{Side: ui.SideTop, Align: s.Start, Offset: 8})
			})
		})
	})
}

// composerChips 是输入框内的标签流（旧 composerChips）：项目目录与能力标签排在文字上方（近似旧行首流布局）。
func (a *chat) composerChips() {
	sess := a.curPeek()
	if sess == nil {
		return
	}
	ui.Show(func() bool {
		return sess.cwd != a.defaultCwd || len(a.tags.Get()) > 0
	}, func() {
		ui.Row().Style(s.Align(s.Center), s.Gap(6), s.PaddingLeft(8), s.Width(s.Fill)).Children(func() {
			if sess.cwd != a.defaultCwd {
				a.composerChip("folder-open", folderName(sess.cwd), "#3B9EFF", "rgba(59,158,255,0.12)", func() {
					a.pickWorkspace(a.curIdx(), func(picked string) {
						sess.cwd = picked
						a.restartSession(a.curIdx())
					})
				}, func() {
					sess.cwd = a.defaultCwd
					a.restartSession(a.curIdx())
				})
			}
			ui.For(a.tags, func(id string) string { return id }, func(id string) {
				cap, _ := capByID(id)
				a.composerChip(cap.icon, cap.label, cap.color, cap.soft, nil, func() {
					a.toggleTag(id)
				})
			})
		})
	})
}

// composerChip 是行首小标签：点主体（目录）重选，点 × 移除（能力标签点主体不动作）。
func (a *chat) composerChip(iconName, label, colorHex, soft string, onBody, onRemove func()) {
	ui.Row().Style(s.Align(s.Center), s.Gap(5), s.PaddingLeft(8), s.PaddingRight(4), s.PaddingTop(4), s.PaddingBottom(4), s.Radius(999), s.BorderWidth(1), s.BorderColor(s.Hex(colorHex)), s.Background(parseSoftColor(soft)), s.Cursor(s.CursorPointer)).Children(func() {
		ui.Button("").Label(label).Style(s.Padding(0), s.Background(s.RGBA(0, 0, 0, 0)), s.BorderWidth(0), s.Hover(s.Background(s.RGBA(0, 0, 0, 0)))).OnClick(func() {
			if onBody != nil {
				onBody()
			}
		}).Children(func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(5)).Children(func() {
				icon(iconName, 12, s.Hex(colorHex), 1.75)
				ui.Text(label).Style(s.FontSize(12), s.FontWeight(s.Medium), s.TextColor(s.Hex(colorHex)), s.MaxLines(1))
			})
		})
		ui.Button("").Label("移除 "+label).Style(s.Width(18), s.Height(18), s.Radius(999), s.Padding(2), s.Background(s.RGBA(0, 0, 0, 0)), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.RGBA(0, 0, 0, 0.08)))).OnClick(func() {
			if onRemove != nil {
				onRemove()
			}
		}).Children(func() {
			icon("x", 10, s.Hex(colorHex), 1.75)
		})
	})
}

func parseSoftColor(rgba string) s.Color {
	// soft 串固定为 rgba(r,g,b,a) 形态，解析失败回落浅灰。
	var r, g, b int
	var a float64
	if _, err := fmt.Sscanf(rgba, "rgba(%d,%d,%d,%g)", &r, &g, &b, &a); err != nil {
		return s.RGBA(0, 0, 0, 0.04)
	}
	return s.RGBA(uint8(r), uint8(g), uint8(b), float32(a))
}

// capMenu 是「+」能力浮层：项目文件夹行 + 能力勾选行（旧 KitPopover 面板同款行高与圆角）。
func (a *chat) capMenu(panel ui.Element) {
	panel.Style(s.Width(560), s.Radius(20), s.Background(s.Hex("#FFFFFF")), s.BorderWidth(1), s.BorderColor(s.Hex("#DEDEE0")), s.Shadow(composerShadow), s.Padding(6))
	panel.Children(func() {
		ui.Column().Style(s.Gap(2), s.Width(s.Fill)).Children(func() {
			sess := a.curPeek()
			// 项目文件夹行：点开原生目录选择，选中在新目录重启会话。
			ui.Button("").Label("选择项目文件夹").Style(s.Width(s.Fill), s.PaddingLeft(12), s.PaddingRight(12), s.PaddingTop(10), s.PaddingBottom(10), s.Radius(12), s.Background(s.RGBA(0, 0, 0, 0)), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Start), s.Cursor(s.CursorPointer), s.Hover(s.Background(s.Hex("#EFEFF0")))).OnClick(func() {
				a.capOpen.Set(false)
				if sess == nil {
					return
				}
				a.pickWorkspace(a.curIdx(), func(picked string) {
					sess.cwd = picked
					a.restartSession(a.curIdx())
				})
			}).Children(func() {
				ui.Row().Style(s.Align(s.Center), s.Gap(10), s.Width(s.Fill)).Children(func() {
					ui.Box().Style(s.Width(20), s.Align(s.Center)).Children(func() {
						icon("folder", 17, s.Hex(foregroundHex), 1.75)
					})
					ui.Text("选择项目文件夹").Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(s.Hex(foregroundHex)))
					ui.Text(func() string {
						if sess == nil {
							return "绑定本地目录，在项目中开始工作"
						}
						if sess.cwd != a.defaultCwd {
							return "当前：" + folderName(sess.cwd) + " · 点击切换目录"
						}
						return "绑定本地目录，在项目中开始工作"
					}).Style(s.Grow(1), s.MinWidth(0), s.FontSize(13.5), s.TextColor(s.Hex(mutedHex)), s.MaxLines(1))
					ui.Show(func() bool { return sess != nil && sess.cwd != a.defaultCwd }, func() {
						icon("check", 14, s.Hex(accentHex), 2.2)
					})
				})
			})
			ui.For(composerCapabilities, func(c composerCapability) string { return c.id }, func(c composerCapability) {
				ui.Button("").Label(c.label).Style(s.Width(s.Fill), s.PaddingLeft(12), s.PaddingRight(12), s.PaddingTop(10), s.PaddingBottom(10), s.Radius(12), s.Background(s.RGBA(0, 0, 0, 0)), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Start), s.Cursor(s.CursorPointer), s.Hover(s.Background(s.Hex("#EFEFF0")))).OnClick(func() {
					a.toggleTag(c.id)
					a.capOpen.Set(false)
					a.focusComposer()
				}).Children(func() {
					ui.Row().Style(s.Align(s.Center), s.Gap(10), s.Width(s.Fill)).Children(func() {
						ui.Box().Style(s.Width(20), s.Align(s.Center)).Children(func() {
							icon(c.icon, 17, s.Hex(c.color), 1.75)
						})
						ui.Text(c.label).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(s.Hex(foregroundHex)))
						ui.Text(c.desc).Style(s.Grow(1), s.MinWidth(0), s.FontSize(13.5), s.TextColor(s.Hex(mutedHex)), s.MaxLines(1))
						ui.Show(func() bool { return a.hasTag(c.id) }, func() {
							icon("check", 14, s.Hex(c.color), 2.2)
						})
					})
				})
			})
		})
	})
}

// offlineAlert 复刻 Kit Alert/warning：白底、圆角 24、内边距 16/12、标题 warningSoftFg、描述 muted。
func (a *chat) offlineAlert() {
	ui.Row().Style(s.Align(s.Start), s.Gap(16), s.Width(s.Fill), s.Radius(24), s.Background(s.Hex("#FFFFFF")), s.Shadow(
		s.BoxShadow{X: 0, Y: 2, Blur: 4, Color: s.RGBA(0, 0, 0, 0.04)},
		s.BoxShadow{X: 0, Y: 1, Blur: 2, Color: s.RGBA(0, 0, 0, 0.06)},
	), s.PaddingLeft(16), s.PaddingRight(16), s.PaddingTop(12), s.PaddingBottom(12)).Children(func() {
		ui.Box().Style(s.Padding(4)).Children(func() {
			icon("triangle-alert", 16, s.Hex("#AC772E"), 1.75)
		})
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Text("未连接本机 Agent").Style(s.FontSize(14), s.LineHeight(24.0/14), s.FontWeight(s.Medium), s.TextColor(s.Hex("#AC772E")))
			ui.Text("请确认 pi-acp 或 opencode 已安装；连接恢复前，发送的消息不会执行。").Style(s.FontSize(14), s.LineHeight(20.0/14), s.TextColor(s.Hex(mutedHex)))
		})
	})
}

func (a *chat) focusComposer() {
	if a.hasFocus {
		a.composer.Focus()
	}
}

func (a *chat) message(m *message) {
	switch m.kind {
	case msgDay:
		ui.Row().Style(s.Width(s.Fill), s.Justify(s.Center), s.PaddingTop(6), s.PaddingBottom(6)).Children(func() {
			ui.Box().Style(s.Radius(999), s.Background(s.RGBA(0, 0, 0, 0.04)), s.PaddingLeft(12), s.PaddingRight(12), s.PaddingTop(4), s.PaddingBottom(4)).Children(func() {
				ui.Text(m.text).Style(s.FontSize(12), s.LineHeight(17.0/12), s.TextColor(s.RGBA(0, 0, 0, 0.45)))
			})
		})
	case msgSystem:
		ui.Row().Style(s.Width(s.Fill), s.Justify(s.Center), s.PaddingTop(8), s.PaddingBottom(8)).Children(func() {
			ui.Box().Style(s.MaxWidth(s.Fill), s.Radius(999), s.Background(s.RGBA(0, 0, 0, 0.04)), s.PaddingLeft(12), s.PaddingRight(12), s.PaddingTop(4), s.PaddingBottom(4)).Children(func() {
				ui.Text(m.text).Selectable().Style(s.FontSize(12.5), s.TextColor(s.RGBA(0, 0, 0, 0.45)))
			})
		})
	case msgUser:
		ui.Column().Style(s.Width(s.Fill), s.Gap(2)).OnHover(func(in bool) { m.hover.Set(in) }).Children(func() {
			ui.Row().Style(s.Width(s.Fill), s.Justify(s.End), s.Align(s.Center)).Children(func() {
				ui.Box().Style(s.MaxWidth(780), s.Position(s.Relative), s.PaddingRight(8)).Children(func() {
					bubbleTail(false, userBubbleHex, s.Right(-6))
					ui.Box().Style(s.MaxWidth(s.Fill), s.Radius(18), s.Background(s.Hex(userBubbleHex)), s.PaddingLeft(14), s.PaddingRight(14), s.PaddingTop(9), s.PaddingBottom(9)).Children(func() {
						ui.Text(m.text).Selectable().Style(s.FontSize(15), s.LineHeight(22.0/15), s.TextColor(s.Hex(accentFgHex)))
					})
				})
			})
			a.msgTimeRow(m, true)
		})
	default: // msgBot
		ui.Column().Style(s.Width(s.Fill), s.Gap(2)).OnHover(func(in bool) { m.hover.Set(in) }).Children(func() {
			ui.Box().Style(s.Width(s.Fill), s.MaxWidth(960), s.Position(s.Relative), s.PaddingLeft(8)).Children(func() {
				ui.Show(func() bool { return m.text.Get() != "" }, func() {
					bubbleTail(true, botBubbleHex, s.Left(-6))
					ui.Box().Style(s.Width(s.Fill), s.Radius(18), s.Background(s.Hex(botBubbleHex)), s.PaddingLeft(14), s.PaddingRight(14), s.PaddingTop(9), s.PaddingBottom(9)).Children(func() {
						markdown.Stream(m.text, m.done, &markdown.Options{Theme: &markdown.Theme{
							FontSize:   15,
							LineHeight: 22.0 / 15.0,
							Text:       s.Hex(foregroundHex),
						}})
					})
				})
			})
			a.msgTimeRow(m, false)
		})
	}
}

// msgTimeRow 是气泡行下时间（悬停浮现、11 号、0.32；用户靠右、助理靠左）。
func (a *chat) msgTimeRow(m *message, mine bool) {
	ui.Show(m.hover, func() {
		align := s.Justify(s.Start)
		if mine {
			align = s.Justify(s.End)
		}
		ui.Row().Style(s.Width(s.Fill), align).Children(func() {
			ui.Text(msgTime(m.at)).Style(s.FontSize(11), s.TextColor(s.RGBA(0, 0, 0, 0.32)), s.PaddingLeft(4), s.PaddingRight(4))
		})
	})
}

// msgTime 与旧 lib.ts msgTime 同款：同日只给时钟（12 小时），跨日带月/日。
func msgTime(at time.Time) string {
	if at.IsZero() {
		return ""
	}
	h := at.Hour() % 12
	if h == 0 {
		h = 12
	}
	now := time.Now()
	if at.Year() == now.Year() && at.YearDay() == now.YearDay() {
		return fmt.Sprintf("%d:%02d", h, at.Minute())
	}
	return fmt.Sprintf("%d/%d %d:%02d", int(at.Month()), at.Day(), h, at.Minute())
}

// dayDividerLabel 与旧 message-layout.dayDividerLabel 同款文案。
func dayDividerLabel(at time.Time) string {
	now := time.Now()
	day := func(t time.Time) time.Time {
		return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, t.Location())
	}
	diff := int(day(now).Sub(day(at)).Hours() / 24)
	if diff == 0 {
		return "今天"
	}
	if diff == 1 {
		return "昨天"
	}
	wd := []string{"一", "二", "三", "四", "五", "六", "日"}[(int(at.Weekday())+6)%7]
	if at.Year() != now.Year() {
		return fmt.Sprintf("%d年%d月%d日 周%s", at.Year(), int(at.Month()), at.Day(), wd)
	}
	return fmt.Sprintf("%d月%d日 周%s", int(at.Month()), at.Day(), wd)
}

// paletteItems 是 ⌘K 命令面板条目：切换 Agent / 新建会话 / 重连（旧 CommandPalette 的本机可达子集）。
func (a *chat) paletteItems() []command.Item {
	items := make([]command.Item, 0, len(a.sessions)+2)
	for i, sess := range a.sessions {
		detail := "未连接"
		if sess.client != nil {
			detail = "已连接"
		} else if a.connecting.Get() && a.connectingIdx == i {
			detail = "正在连接…"
		}
		items = append(items, command.Item{
			ID:     fmt.Sprintf("agent-%d", i),
			Title:  "切换到 " + sess.spec.Name,
			Detail: detail,
		})
	}
	items = append(items,
		command.Item{ID: "new-session", Title: "新建会话"},
		command.Item{ID: "reconnect", Title: "重连当前 Agent"},
	)
	return items
}

func (a *chat) runPaletteCmd(id string) {
	switch {
	case strings.HasPrefix(id, "agent-"):
		var idx int
		if _, err := fmt.Sscanf(id, "agent-%d", &idx); err == nil {
			a.selectAgent(idx)
		}
	case id == "new-session":
		a.newSession()
	case id == "reconnect":
		a.reconnect()
	}
}

func (a *chat) post(fn func()) {
	if a.ctx != nil {
		a.ctx.Post(fn)
		return
	}
	a.mu.Lock()
	a.pending = append(a.pending, fn)
	a.mu.Unlock()
}

func (a *chat) flushPending() {
	a.mu.Lock()
	qs := a.pending
	a.pending = nil
	a.mu.Unlock()
	for _, fn := range qs {
		a.ctx.Post(fn)
	}
}

func (a *chat) appendMsg(sess *session, m *message) {
	// 跨日先插分隔线（旧 streamRows 按自然日分组同款）。
	ms := sess.msgs.Peek()
	needDay := true
	for i := len(ms) - 1; i >= 0; i-- {
		if ms[i].kind == msgDay {
			needDay = false
			break
		}
		if sameDay(ms[i].at, m.at) {
			needDay = false
		}
		break
	}
	if needDay && len(ms) > 0 {
		a.nextID++
		divider := &message{id: a.nextID, kind: msgDay, text: ui.NewSignal(dayDividerLabel(m.at)), done: ui.NewSignal(true), hover: ui.NewSignal(false), at: m.at}
		ms = append(ms, divider)
	}
	ms = append(ms, m)
	sess.msgs.Set(ms)
}

func sameDay(a, b time.Time) bool {
	return a.Year() == b.Year() && a.YearDay() == b.YearDay()
}

func (a *chat) appendSys(sess *session, text string) {
	a.nextID++
	a.appendMsg(sess, &message{id: a.nextID, kind: msgSystem, text: ui.NewSignal(text), done: ui.NewSignal(true), hover: ui.NewSignal(false), at: time.Now()})
}

func (a *chat) finishLast(sess *session) {
	ms := sess.msgs.Peek()
	for i := len(ms) - 1; i >= 0; i-- {
		if ms[i].kind == msgBot {
			ms[i].done.Set(true)
			return
		}
	}
}

// startConnect 在窗口就绪后连首个 Agent（只跑一次；测试的无窗口视图不触发）。
func (a *chat) startConnect() {
	a.start.Do(func() {
		if len(a.sessions) > 0 {
			a.connectIdx(0)
			a.status.Set("连接中…")
		} else {
			a.status.Set("未发现本机 Agent（需 pi-acp 或 opencode）")
		}
	})
}

func (a *chat) selectAgent(idx int) {
	if idx < 0 || idx >= len(a.sessions) || idx == a.agent.Peek() {
		return
	}
	a.agent.Set(idx)
	a.panelDetail.Set(nil)
	sess := a.sessions[idx]
	sess.unread.Set(false)
	if sess.client == nil {
		a.connectIdx(idx)
	} else {
		a.status.Set(sess.spec.Name + " 已连接")
	}
}

// reconnect 断开并重连当前 Agent 会话（底栏账户钮的实际动作）。
func (a *chat) reconnect() {
	sess := a.cur()
	if sess == nil {
		return
	}
	if sess.client != nil {
		old := sess.client
		sess.client = nil
		go old.Close()
	}
	a.connectIdx(a.curIdx())
}

// newSession 开当前 Agent 的新会话：清空本机消息流并向 Agent 要新 session。
func (a *chat) newSession() {
	sess := a.cur()
	if sess == nil {
		return
	}
	if sess.client == nil {
		a.connectIdx(a.curIdx())
		return
	}
	sess.busy.Set(false)
	sess.msgs.Set(nil)
	c := sess.client
	go func() {
		if err := c.NewSession(); err != nil {
			a.post(func() { a.status.Set("新建会话失败: " + err.Error()) })
		}
	}()
	a.status.Set("已新建会话")
}

func (a *chat) connectIdx(idx int) {
	if idx < 0 || idx >= len(a.sessions) {
		return
	}
	sess := a.sessions[idx]
	if sess.client != nil {
		return
	}
	if a.connecting.Peek() && a.connectingIdx == idx {
		return
	}
	a.connectingIdx = idx
	a.connecting.Set(true)
	if idx == a.curIdx() {
		a.status.Set("连接中…")
	}
	spec := sess.spec
	go func() {
		c := acp.New(spec, sess.cwd, func(kind, text string) {
			a.post(func() { a.onUpdate(sess, kind, text) })
		})
		info, err := c.Start()
		if err == nil {
			err = c.NewSession()
		}
		if err != nil {
			a.post(func() {
				a.connecting.Set(false)
				a.status.Set(spec.Name + " 启动失败: " + err.Error())
			})
			return
		}
		a.post(func() {
			sess.client = c
			a.connecting.Set(false)
			if idx == a.curIdx() {
				a.status.Set(spec.Name + " 已连接 · " + info)
			}
		})
	}()
}

func (a *chat) onUpdate(sess *session, kind, text string) {
	switch kind {
	case acp.UpdateText:
		ms := sess.msgs.Peek()
		for i := len(ms) - 1; i >= 0; i-- {
			if ms[i].kind == msgBot {
				ms[i].text.Update(func(t string) string { return t + text })
				break
			}
		}
		if sess != a.cur() {
			sess.unread.Set(true)
		}
	case acp.UpdateTool:
		a.appendSys(sess, text)
		if sess != a.cur() {
			sess.unread.Set(true)
		}
	case acp.UpdateDone:
		sess.busy.Set(false)
		if sess == a.cur() {
			a.status.Set("就绪")
		}
		a.finishLast(sess)
	case acp.UpdateError:
		sess.busy.Set(false)
		a.appendSys(sess, "错误: "+text)
		a.finishLast(sess)
	}
	// 当前会话有新行时跟随到底部（旧维护可见位置同款取向）。
	if sess == a.cur() && a.list != nil && a.list.Valid() && len(sess.msgs.Peek()) > 0 {
		a.list.ScrollTo(len(sess.msgs.Peek())-1, s.End)
	}
}

func (a *chat) send() {
	text := strings.TrimSpace(a.input.Peek())
	sess := a.cur()
	if text == "" || sess == nil {
		return
	}
	if sess.busy.Peek() {
		return
	}
	if sess.client == nil {
		a.appendSys(sess, "尚未连接，请等待连接或切换 Agent 后重试。")
		return
	}
	a.input.Set("")
	// 能力标签拼成提示前缀（旧 Composer 同款）：前缀行在上、正文在下，发后清空标签。
	full := text
	if tags := a.tags.Peek(); len(tags) > 0 {
		prefixes := make([]string, 0, len(tags))
		for _, id := range tags {
			if c, ok := capByID(id); ok {
				prefixes = append(prefixes, c.prefix)
			}
		}
		if len(prefixes) > 0 {
			full = strings.Join(prefixes, " ") + "\n" + text
		}
		a.tags.Set(nil)
	}
	now := time.Now()
	a.nextID++
	mine := &message{id: a.nextID, kind: msgUser, mine: true, text: ui.NewSignal(full), done: ui.NewSignal(true), hover: ui.NewSignal(false), at: now}
	a.nextID++
	reply := &message{id: a.nextID, kind: msgBot, text: ui.NewSignal(""), done: ui.NewSignal(false), hover: ui.NewSignal(false), at: now}
	a.appendMsg(sess, mine)
	a.appendMsg(sess, reply)
	sess.busy.Set(true)
	a.status.Set("思考中…")
	if a.list != nil && a.list.Valid() {
		a.list.ScrollTo(len(sess.msgs.Peek())-1, s.End)
	}
	ac := sess.client
	go func() {
		if err := ac.Prompt(full); err != nil {
			a.post(func() { a.onUpdate(sess, acp.UpdateError, err.Error()) })
		}
	}()
}

func (a *chat) stop() {
	sess := a.cur()
	if sess == nil {
		return
	}
	if sess.client != nil {
		go sess.client.Cancel()
	}
	sess.busy.Set(false)
	a.finishLast(sess)
	a.status.Set("已停止")
}

func main() {
	cwd, _ := os.Getwd()
	a := newChat(cwd)
	mygo.App.SetName("Pally")
	windowOpts := func() mygo.WindowOptions {
		return mygo.WindowOptions{
			Title:          "Pally",
			Width:          1200,
			Height:         800,
			MinWidth:       900,
			MinHeight:      640,
			TitleBarStyle:  mygo.TitleBarHiddenInset,
			TitleBarHeight: 52,
			StateKey:       "main",
			Content:        ui.View(a.view),
		}
	}
	mygo.App.WhenReady(func() {
		mygo.NewWindow(windowOpts())
		a.startConnect()
	})
	mygo.App.OnWindowAllClosed(func() {})
	mygo.App.OnActivate(func(hasVisibleWindows bool) {
		if !hasVisibleWindows {
			mygo.NewWindow(windowOpts())
		}
	})
	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}
