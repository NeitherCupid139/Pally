package main

//
// [INPUT]: 依赖 github.com/egoist/mygo/ui 的 NewTester 无窗口视图测试
// [OUTPUT]: 提供画廊壳与首批示例的渲染回归用例
// [POS]: apps/gallery 的测试入口；无窗口运行
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"testing"

	"github.com/egoist/mygo/ui"
)

func TestGalleryShell(t *testing.T) {
	a := newApp()
	a.compID.Set("kit-button")
	tt := ui.NewTester(a.view, 1280, 860)
	for i := 0; i < 4; i++ {
		tt.Frame()
	}
	for _, want := range []string{"组件", "卡片", "页面", "架构", "变体", "主要"} {
		if !tt.HasText(want) {
			t.Errorf("shell missing %q, texts %q", want, tt.Texts())
		}
	}
	if u := tt.Untracked(); len(u) > 0 {
		t.Errorf("shell untracked %v", u)
	}
}

func TestGalleryFormsDemo(t *testing.T) {
	a := newApp()
	a.compID.Set("kit-input")
	tt := ui.NewTester(a.view, 1280, 860)
	for i := 0; i < 4; i++ {
		tt.Frame()
	}
	for _, want := range []string{"形态", "输入类型"} {
		if !tt.HasText(want) {
			t.Errorf("forms demo missing %q, texts %q", want, tt.Texts())
		}
	}
	if u := tt.Untracked(); len(u) > 0 {
		t.Errorf("forms untracked %v", u)
	}
}
