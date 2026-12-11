package main

// [INPUT]: 依赖 mygo 的 ui/style 与 theme.go 的令牌；数据为进程内 Agent 会话列表（本机 pi/opencode）

// [OUTPUT]: 提供 sidebar 复刻：52 高顶行（搜索/新建）、空间标题行、会话行（头像/名/预览/时间/未读点）、底栏用户行
// [POS]: 获得旧 Sidebar 的骨架与间距；选中态与新建只切当前会话信号，不碰业务判定
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
//
// Sidebar —— 会话列表（对照旧 NSH Sidebar 复刻）。
//
// 布局事实（git 01801b04）：宽 300（220–500 可拖，本实现固定 300）、底色纯色档
// #FAFAF9、右侧 1px rgba(0,0,0,0.06) 描边；顶行 52 高（与隐藏标题栏同高），
// 左拖拽空白、右搜索(⌘K)/新建(+) 两钮；空间标题行（图标/名称/计数，内边距
// 14/10/2/6）；行：圆角 15、内边距左 4 右 12 纵 2，16 号名（500、-0.16）/
// 14.5 号预览（#2F6BEA 或 muted），分隔线 1px rgba(0,0,0,0.05)；底栏用户行。
// 桌面隐藏标题栏时顶行即窗口拖拽区（MyGo 以 TitleBarHiddenInset 承载同一语义）。

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

var (
	sidebarBar = s.Of(s.Height(52), s.Direction(s.Horizontal), s.Align(s.Center), s.PaddingLeft(20), s.PaddingRight(12), s.Gap(8))
	rowName    = s.Of(s.FontSize(16), s.FontWeight(s.Medium), ink)
	rowPrev    = s.Of(s.FontSize(14.5), inkMuted)
)

type botRow struct {
	id      string
	name    string
	preview string
	stamp   string
	unread  bool
	pinned  bool
}

func (a *chat) sidebarBots() []botRow {
	specs := a.specs()
	rows := make([]botRow, 0, len(specs))
	for i, sp := range specs {
		rows = append(rows, botRow{
			id: sp.Name, name: sp.Name,
			preview: a.previewFor(i),
			unread:  i == a.agent.Peek() && a.busy.Peek(),
		})
	}
	return rows
}

func (a *chat) previewFor(idx int) string {
	if idx != a.agent.Peek() {
		return "本机 Agent"
	}
	ms := a.msgs.Peek()
	if len(ms) == 0 {
		return "新对话"
	}
	last := ms[len(ms)-1]
	if last.mine {
		return "你：" + last.text.Peek()
	}
	t := last.text.Peek()
	if t == "" {
		return "工作中…"
	}
	return t
}

func (a *chat) sidebar() {
	ui.Column().Style(s.Width(300), s.Height(s.Fill), s.Background(s.Hex(sidebarSolidHex)), s.BorderWidth(0, 1, 0, 0), s.BorderColor(s.RGBA(0, 0, 0, 0.06))).Children(func() {
		// 顶行：52 高，左拖拽空白，右搜索/新建。
		ui.Row().Style(sidebarBar).Children(func() {
			ui.Box().Style(s.Grow(1))
			ui.Button("⌕").Label("搜索 (⌘K)")
			ui.PrimaryButton("+").Label("新建")
		})
		// 空间标题行：当前空间名 + 计数（本机 Agent 即空间）。
		ui.Row().Style(s.Align(s.Center), s.Gap(8), s.PaddingLeft(14), s.PaddingRight(10), s.PaddingTop(2), s.PaddingBottom(6)).Children(func() {
			ui.Text("本机 Agent").Style(s.FontSize(13), s.FontWeight(s.Medium), inkBody)
			ui.Textf("%d 个会话", a.agentCount()).Style(s.FontSize(12), inkFaint)
		})
		// 分隔线：1px rgba(0,0,0,0.05)，横 12 内缩。
		ui.Box().Style(s.Height(1), s.Background(s.RGBA(0, 0, 0, 0.05)), s.Margin(0, 12))
		// 会话行列表。
		ui.Column().Style(s.Grow(1), s.MinHeight(0)).Children(func() {
			ui.For(a.botsSig(), func(b botRow) string { return b.id }, func(b botRow) {
				a.botRowView(b)
			})
		})
		// 底栏用户行：头像 + 名 + 状态。
		ui.Row().Style(s.Align(s.Center), s.Gap(10), s.Padding(10, 12), s.BorderWidth(1, 0, 0, 0), s.BorderColor(s.RGBA(0, 0, 0, 0.06))).Children(func() {
			avatar("Pally", 32)
			ui.Column().Style(s.Grow(1)).Children(func() {
				ui.Text("Pally").Style(s.FontSize(14), s.FontWeight(s.Medium), ink)
				ui.Text(a.status).Style(s.FontSize(12), inkMuted)
			})
		})
	})
}

func (a *chat) agentCount() *ui.Signal[int] {
	// 仅作标题行计数展示：spec 数由 connect 时刷新，渲染读当前值。
	return ui.NewSignal(len(a.specs()))
}

func (a *chat) botsSig() *ui.Signal[[]botRow] { return a.bots }

func (a *chat) botRowView(b botRow) {
	selected := b.id == agentNames[a.agent.Peek()]
	rowStyle := s.Of(s.Direction(s.Horizontal), s.Align(s.Center), s.Gap(12), s.Radius(15), s.PaddingLeft(4), s.PaddingRight(12), s.PaddingTop(2), s.PaddingBottom(2))
	if selected {
		rowStyle = s.Of(rowStyle, s.Background(s.RGBA(0, 0, 0, 0.04)))
	}
	ui.Row().Style(rowStyle).Children(func() {
		avatar(b.name, 40)
		ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(6)).Children(func() {
				ui.Text(b.name).Style(rowName)
				if b.pinned {
					ui.Text("📌").Style(s.FontSize(12))
				}
			})
			ui.Text(b.preview).Style(rowPrev)
		})
		if b.unread {
			ui.Box().Style(s.Width(8), s.Height(8), s.Radius(999), s.Background(s.Hex("#2F6BEA")))
		}
		if b.stamp != "" {
			ui.Text(b.stamp).Style(s.FontSize(12), inkFaint)
		}
	})
}
