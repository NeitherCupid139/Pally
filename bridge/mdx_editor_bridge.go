// [INPUT]: 依赖 nsgo/base/richeditor、nsgo/ui/richeditor、nsgo-tsx/pkg/richeditor 与 nsgo-tsx/pkg/tsx
// [OUTPUT]: 向 TSX 注册 pally/mdx.MdxEditor 组件与 setNodeAttrs/deleteNodeAt 节点原地编辑能力
// [POS]: bridge 包的 MDX 富文本渲染桥。透出自定义 NodeViews 渲染回调（避免属性变更整卡卸载丢失焦点），并提供原地更新节点属性与删除卡片节点的事务函数。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package bridge

import (
	"maps"
	"sync"

	trich "github.com/nsgo-dev/nsgo-tsx/pkg/richeditor"
	"github.com/nsgo-dev/nsgo-tsx/pkg/tsx"
	_ "github.com/nsgo-dev/nsgo-tsx/pkg/ui/richeditor"
	"github.com/nsgo-dev/nsgo/base/richeditor"
	"github.com/nsgo-dev/nsgo/core"
	uirich "github.com/nsgo-dev/nsgo/ui/richeditor"
)

var mdxSessions sync.Map // map[string]*richeditor.Session

// MdxEditor 在 nsgo/ui RichEditor 上补充自定义块级 NodeViews 渲染桥。
type MdxEditor struct {
	SessionID           string
	Editor              *trich.Editor
	Markdown            string
	Placeholder         string
	BubbleMenu          func() core.Node
	BubbleMenuPlacement core.Placement
	BubbleMenuOffset    core.Points
	OnChange            func(revision int)
	OnSelectionChange   func(selection trich.RichSelection)
	OnFocus, OnBlur     func()
	AutoFocus           bool
	Label               string
	Classes             richeditor.Classes
	Styles              richeditor.Styles
	Class               string
	Style               core.Style
	TestID              string
	OnLayout            func(core.Bounds)
	Tooltip             core.Node
	NodeNames           []string
	RenderNode          func(name string, attrs map[string]any, pos int) core.Node
}

// Render 实现 core.Node，将 NodeNames 映射为 base/richeditor.NodeViews。
func (v MdxEditor) Render(*core.Scope) core.Node {
	tv := trich.View{
		Editor:              v.Editor,
		Markdown:            v.Markdown,
		Placeholder:         v.Placeholder,
		BubbleMenu:          v.BubbleMenu,
		BubbleMenuPlacement: v.BubbleMenuPlacement,
		BubbleMenuOffset:    v.BubbleMenuOffset,
		OnChange:            v.OnChange,
		OnSelectionChange:   v.OnSelectionChange,
		OnFocus:             v.OnFocus,
		OnBlur:              v.OnBlur,
		AutoFocus:           v.AutoFocus,
		Label:               v.Label,
		Classes:             v.Classes,
		Styles:              v.Styles,
		Class:               v.Class,
		Style:               v.Style,
		TestID:              v.TestID,
		OnLayout:            v.OnLayout,
		Tooltip:             v.Tooltip,
	}
	base := tv.Base()
	if v.SessionID != "" && base.Editor != nil {
		mdxSessions.Store(v.SessionID, base.Editor)
	}
	if v.RenderNode != nil && len(v.NodeNames) > 0 {
		base.NodeViews = map[string]richeditor.NodeView{}
		for _, nodeName := range v.NodeNames {
			name := nodeName
			renderFn := v.RenderNode
			base.NodeViews[name] = func(_ *core.Scope, props richeditor.NodeProps) core.Node {
				n := props.Node()
				attrs := map[string]any{}
				if n != nil && n.Attrs != nil {
					maps.Copy(attrs, n.Attrs)
				}
				return renderFn(name, attrs, props.Pos())
			}
		}
	}
	return uirich.View(base)
}

func setNodeAttrs(sessionID string, pos int, patch map[string]any) bool {
	raw, ok := mdxSessions.Load(sessionID)
	if !ok {
		return false
	}
	s, ok := raw.(*richeditor.Session)
	if !ok || s == nil || pos < 0 {
		return false
	}
	st := s.State()
	if pos >= st.Doc.Content.Size {
		return false
	}
	tr := st.Tr()
	for k, val := range patch {
		tr.SetNodeAttribute(pos, k, val)
	}
	s.Dispatch(tr)
	return true
}

func deleteNodeAt(sessionID string, pos int) bool {
	raw, ok := mdxSessions.Load(sessionID)
	if !ok {
		return false
	}
	s, ok := raw.(*richeditor.Session)
	if !ok || s == nil || pos < 0 {
		return false
	}
	st := s.State()
	if pos+1 > st.Doc.Content.Size {
		return false
	}
	tr := st.Tr()
	tr.Delete(pos, pos+1)
	s.Dispatch(tr)
	return true
}

func init() {
	tsx.Register("pally/mdx", map[string]core.Node{"MdxEditor": MdxEditor{}}, tsx.Event("OnChange", "revision"), tsx.SandboxSafe())
	tsx.RegisterFunctions("pally/mdx", map[string]any{
		"setNodeAttrs": setNodeAttrs,
		"deleteNodeAt": deleteNodeAt,
	})
}
