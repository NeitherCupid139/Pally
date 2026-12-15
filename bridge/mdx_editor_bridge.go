// [INPUT]: 依赖 nsgo/base/richeditor、nsgo/ui/richeditor、nsgo-tsx/pkg/richeditor 与 nsgo-tsx/pkg/tsx
// [OUTPUT]: 向 TSX 注册 pally/mdx.MdxEditor 组件（在 ui/richeditor 基础上暴露 NodeViews 渲染回调），并空导入激活 nsgo/base 与 nsgo/ui 的 RichEditor 扩展能力
// [POS]: bridge 包的 MDX 富文本渲染桥。由 main.go 与 :gallery/main.go 空导入注册，使 TSX 侧既可使用 createRichEditor/defineExtension/StarterKit/TableKit/Mention，又可通过 MdxEditor.renderNode 把自定义 MDX 块级节点（VoicePractice/AudioCard/VideoCard/Illustration/QuizCard/SourceRef/Callout）渲染为原生交互组件。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package bridge

import (
	"maps"

	trich "github.com/nsgo-dev/nsgo-tsx/pkg/richeditor"
	"github.com/nsgo-dev/nsgo-tsx/pkg/tsx"
	_ "github.com/nsgo-dev/nsgo-tsx/pkg/ui/richeditor"
	"github.com/nsgo-dev/nsgo/base/richeditor"
	"github.com/nsgo-dev/nsgo/core"
	uirich "github.com/nsgo-dev/nsgo/ui/richeditor"
)

// MdxEditor 在 nsgo/ui RichEditor 上补充自定义块级 NodeViews 渲染桥。
type MdxEditor struct {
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
	RenderNode          func(name string, attrs map[string]any, selected bool, pos int) core.Node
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
	if v.RenderNode != nil && len(v.NodeNames) > 0 {
		base.NodeViews = map[string]richeditor.NodeView{}
		for _, nodeName := range v.NodeNames {
			name := nodeName
			renderFn := v.RenderNode
			base.NodeViews[name] = func(_ *core.Scope, props richeditor.NodeProps) core.Node {
				return core.Dynamic(func(*core.Scope) core.Node {
					n := props.Node()
					attrs := map[string]any{}
					if n != nil && n.Attrs != nil {
						maps.Copy(attrs, n.Attrs)
					}
					return renderFn(name, attrs, props.Selected(), props.Pos())
				})
			}
		}
	}
	return uirich.View(base)
}

func init() {
	tsx.Register("pally/mdx", map[string]core.Node{"MdxEditor": MdxEditor{}}, tsx.Event("OnChange", "revision"), tsx.SandboxSafe())
}
