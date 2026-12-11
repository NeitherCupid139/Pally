package main

//
// [INPUT]: 依赖 github.com/egoist/mygo/ui 的 NewTester 无窗口视图测试
// [OUTPUT]: 提供 chat 视图渲染与发送路径的回归用例
// [POS]: apps/ui 的测试入口；无窗口运行
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"os"
	"testing"

	"github.com/egoist/mygo/ui"
)

// TestView 验证视图可渲染、Agent 分段与输入框存在，且无未跟踪信号读。
func TestView(t *testing.T) {
	cwd, _ := os.Getwd()
	a := newChat(cwd)
	tt := ui.NewTester(a.view, 1200, 800)
	if !tt.HasText("Pally") {
		t.Errorf("missing title, texts %q", tt.Texts())
	}
	// 复刻断言：旧布局三件套（侧栏空间行 / 灵动岛 / 令牌底色标题）。
	for _, want := range []string{"本机 Agent", "离线", "Send"} {
		if !tt.HasText(want) {
			t.Errorf("replica missing %q, texts %q", want, tt.Texts())
		}
	}
	if u := tt.Untracked(); len(u) > 0 {
		t.Errorf("signals read once, outside any binding, at %v", u)
	}
}
