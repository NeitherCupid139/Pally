package main

//
// [INPUT]: 依赖 github.com/egoist/mygo/ui 的 NewTester 无窗口视图测试
// [OUTPUT]: 提供 chat 视图渲染与发送路径的回归用例
// [POS]: apps/ui 的测试入口；无窗口运行
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"os"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"
)

// TestView 验证视图可渲染、空间行与灵动岛存在，且无未跟踪信号读。
func TestView(t *testing.T) {
	cwd, _ := os.Getwd()
	a := newChat(cwd)
	tt := ui.NewTester(a.view, 1200, 800)
	// 复刻断言：空间标题行 / 灵动岛副标题（未连接时离线）/ 发送键（图标键无障碍名）。
	name := a.agentName()
	for _, want := range []string{"本机 Agent", "离线", "发送", name} {
		if !tt.HasText(want) {
			t.Errorf("replica missing %q, texts %q", want, tt.Texts())
		}
	}
	if u := tt.Untracked(); len(u) > 0 {
		t.Errorf("signals read once, outside any binding, at %v", u)
	}
}

// TestViewMessages 验证消息流分支：跨日分隔线、用户/助理气泡文本与忙时三点行可渲染。
func TestViewMessages(t *testing.T) {
	cwd, _ := os.Getwd()
	a := newChat(cwd)
	if len(a.sessions) == 0 {
		t.Skip("no agents on this machine")
	}
	sess := a.sessions[0]
	now := time.Now()
	yesterday := &message{id: 9000, kind: msgUser, mine: true, text: ui.NewSignal("昨天的提问"), done: ui.NewSignal(true), hover: ui.NewSignal(false), at: now.Add(-25 * time.Hour)}
	alice := &message{id: 9001, kind: msgUser, mine: true, text: ui.NewSignal("你好世界"), done: ui.NewSignal(true), hover: ui.NewSignal(false), at: now.Add(-time.Hour)}
	bob := &message{id: 9002, kind: msgBot, text: ui.NewSignal("回复正文"), done: ui.NewSignal(true), hover: ui.NewSignal(false), at: now}
	a.appendMsg(sess, yesterday)
	a.appendMsg(sess, alice)
	a.appendMsg(sess, bob)
	sess.busy.Set(true)
	tt := ui.NewTester(a.view, 1200, 800)
	for i := 0; i < 8; i++ {
		tt.Frame()
	}
	for _, want := range []string{"昨天的提问", "你好世界", "回复正文", "今天"} {
		if !tt.HasText(want) {
			t.Errorf("messages missing %q, texts %q", want, tt.Texts())
		}
	}
	if u := tt.Untracked(); len(u) > 0 {
		t.Errorf("signals read once, outside any binding, at %v", u)
	}
}

// TestViewPanelAndVeil 验证右侧工作面板与灵动岛推荐页可渲染（开合后的两个面）。
func TestViewPanelAndVeil(t *testing.T) {
	cwd, _ := os.Getwd()

	a := newChat(cwd)
	a.panelOpen.Set(true)
	tt := ui.NewTester(a.view, 1400, 900)
	for i := 0; i < 4; i++ {
		tt.Frame()
	}
	for _, want := range []string{"工作台", "交付物", "新建会话"} {
		if !tt.HasText(want) {
			t.Errorf("panel missing %q, texts %q", want, tt.Texts())
		}
	}
	if u := tt.Untracked(); len(u) > 0 {
		t.Errorf("panel untracked %v", u)
	}

	b := newChat(cwd)
	b.veilOpen.Set(true)
	tt2 := ui.NewTester(b.view, 1200, 900)
	for i := 0; i < 4; i++ {
		tt2.Frame()
	}
	for _, want := range []string{"推荐", "梳理仓库结构", "排查"} {
		if !tt2.HasText(want) {
			t.Errorf("veil missing %q, texts %q", want, tt2.Texts())
		}
	}
	if u := tt2.Untracked(); len(u) > 0 {
		t.Errorf("veil untracked %v", u)
	}
}

func TestViewPanelTasks(t *testing.T) {
	cwd, _ := os.Getwd()
	a := newChat(cwd)
	a.panelOpen.Set(true)
	a.panelPage.Set(1)
	tt := ui.NewTester(a.view, 1400, 900)
	for i := 0; i < 4; i++ {
		tt.Frame()
	}
	if !tt.HasText("还没有任务") {
		t.Errorf("tasks missing empty state, texts %q", tt.Texts())
	}
	if u := tt.Untracked(); len(u) > 0 {
		t.Errorf("tasks untracked %v", u)
	}
}
