// [INPUT]: 依赖 nsgo 的 core/base/ui/base/editor/ui/editor/base/richeditor/ui/richeditor/icons/lucide、nsgo-tsx 的 Register 与同包 markdown.go
// [OUTPUT]: 向 TSX 注册 pally/jimo.JimoEditor 原生组件（即墨即时排版写作、格式工具栏、源码切换、查找替换、专注/打字机模式、链接弹窗、选区气泡与 HTML 导出）
// [POS]: bridge/jimo 的视图与交互层。由 main.go 空导入注册，在 Pally 编辑区接管 Markdown 文件，明暗主题与字号设置与宿主实时同步。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package jimo

import (
	"fmt"
	"path/filepath"
	"strings"

	"github.com/nsgo-dev/nsgo-tsx/pkg/tsx"
	"github.com/nsgo-dev/nsgo/base"
	"github.com/nsgo-dev/nsgo/base/editor"
	rich "github.com/nsgo-dev/nsgo/base/richeditor"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/icons/lucide"
	"github.com/nsgo-dev/nsgo/ui"
	codeview "github.com/nsgo-dev/nsgo/ui/editor"
	richview "github.com/nsgo-dev/nsgo/ui/richeditor"
)

// JimoEditor 是注册给 TSX（模块 "pally/jimo"）的即墨原生 Markdown 编辑器组件。
type JimoEditor struct {
	FileIDFunc      func() string
	FileNameFunc    func() string
	ValueFunc       func() string
	DarkFunc        func() bool
	FontSizeFunc    func() float64
	LineHeightFunc  func() float64
	FontFamilyFunc  func() string
	SoftWrapFunc    func() bool
	LineNumbersFunc func() bool
	Class           string
	Style           core.Style
	TestID          string
	OnChange        func(value string)
	OnCursor        func(line, column int)
}

type palette struct {
	paper    core.Color
	surface  core.Color
	line     core.Color
	ink      core.Color
	body     core.Color
	muted    core.Color
	accent   core.Color
	lavender core.Color
	linkBlue core.Color
}

func paletteFor(dark bool) palette {
	if dark {
		return palette{
			paper:    core.RGB(0x1e1e1e),
			surface:  core.RGB(0x252526),
			line:     core.RGB(0x333333),
			ink:      core.RGB(0xf3f4f6),
			body:     core.RGB(0xd4d4d4),
			muted:    core.RGB(0x8e9299),
			accent:   core.RGB(0x7c6cf0),
			lavender: core.RGB(0x2d2948),
			linkBlue: core.RGB(0x4fc1ff),
		}
	}
	return palette{
		paper:    core.RGB(0xffffff),
		surface:  core.RGB(0xf6f5f4),
		line:     core.RGB(0xe5e3df),
		ink:      core.RGB(0x1a1a1a),
		body:     core.RGB(0x37352f),
		muted:    core.RGB(0x787671),
		accent:   core.RGB(0x5645d4),
		lavender: core.RGB(0xe6e0f5),
		linkBlue: core.RGB(0x0075de),
	}
}

var (
	rowStyle  = core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 4}
	fillStyle = core.Style{FlexGrow: 1, FlexBasis: core.Pt(0), MinWidth: core.Pt(0), MinHeight: core.Pt(0)}
)

type jimoState struct {
	cx          *core.Scope
	props       JimoEditor
	doc         *manuscript
	unsub       func()
	richRef     rich.Ref
	codeRef     editor.Ref
	raw         string
	lastFileID  string
	lastEmitted string
	source      *core.Signal[bool]
	sourceOnly  *core.Signal[bool]
	focus       *core.Signal[bool]
	typewriter  *core.Signal[bool]
	inTable     *core.Signal[bool]
	searching   *core.Signal[bool]
	query       *core.Signal[string]
	replacement *core.Signal[string]
	searchRes   *core.Signal[editor.SearchResult]
	linking     *core.Signal[bool]
	href        *core.Signal[string]
	notice      *core.Signal[string]
	mount       *core.Signal[int]
	revision    *core.Signal[int]
	content     *core.Signal[int]
}

func bump(s *core.Signal[int]) { s.Set(s.GetUntracked() + 1) }

func (j *jimoState) dark() bool {
	return j.props.DarkFunc != nil && j.props.DarkFunc()
}

func (j *jimoState) colors() palette { return paletteFor(j.dark()) }

func (j *jimoState) fileName() string {
	if j.props.FileNameFunc != nil {
		if name := j.props.FileNameFunc(); name != "" {
			return name
		}
	}
	return "Untitled.md"
}

func (j *jimoState) fontSize() core.Points {
	if j.props.FontSizeFunc != nil {
		if v := j.props.FontSizeFunc(); v > 0 {
			return core.Points(v)
		}
	}
	return 15
}

func (j *jimoState) lineHeight() core.Points {
	if j.props.LineHeightFunc != nil {
		if v := j.props.LineHeightFunc(); v > 0 {
			return core.Points(v)
		}
	}
	return 24
}

func (j *jimoState) fontFamily() string {
	if j.props.FontFamilyFunc != nil {
		return j.props.FontFamilyFunc()
	}
	return ""
}

func (j *jimoState) softWrap() bool {
	if j.props.SoftWrapFunc != nil {
		return j.props.SoftWrapFunc()
	}
	return true
}

func (j *jimoState) lineNumbers() bool {
	if j.props.LineNumbersFunc != nil {
		return j.props.LineNumbersFunc()
	}
	return true
}

func (j *jimoState) emitChange(val string) {
	j.raw = val
	j.lastEmitted = val
	if j.props.OnChange != nil {
		j.props.OnChange(val)
	}
}

func (j *jimoState) loadMarkdown(text string, preferSource bool) {
	j.raw = text
	j.lastEmitted = text
	m, err := parseManuscript(text, func(href string) {
		if href != "" {
			j.cx.OpenURL(href, nil)
		}
	}, j.dark)
	if err != nil {
		j.doc = nil
		j.sourceOnly.Set(true)
		j.source.Set(true)
		j.notice.Set(err.Error())
		j.inTable.Set(false)
		bump(j.content)
		bump(j.mount)
		return
	}
	j.doc = m
	j.sourceOnly.Set(false)
	j.notice.Set("")
	j.source.Set(preferSource)
	j.attachSession(m)
	j.inTable.Set(m.IsActive("table", nil))
	bump(j.content)
	bump(j.mount)
}

func (j *jimoState) attachSession(m *manuscript) {
	if j.unsub != nil {
		j.unsub()
	}
	j.unsub = m.Subscribe(func(_ *rich.State, _ []*rich.Transaction) {
		if j.doc != m {
			return
		}
		j.inTable.Set(m.IsActive("table", nil))
		bump(j.revision)
		if j.props.OnCursor != nil {
			j.props.OnCursor(m.sourceLine()+1, 1)
		}
		next := m.value()
		if next != j.raw {
			j.emitChange(next)
			bump(j.content)
		}
	})
}

func (j *jimoState) toggleSource() {
	if j.source.GetUntracked() {
		line := 0
		if sels := j.codeRef.Selections(); len(sels) > 0 {
			line = sels[0].Head.Line
		}
		m, err := parseManuscript(j.raw, func(href string) {
			if href != "" {
				j.cx.OpenURL(href, nil)
			}
		}, j.dark)
		if err != nil {
			j.sourceOnly.Set(true)
			j.notice.Set(err.Error())
			return
		}
		j.doc = m
		j.sourceOnly.Set(false)
		j.notice.Set("")
		j.attachSession(m)
		j.source.Set(false)
		bump(j.mount)
		j.cx.Post(func() {
			if j.doc == m {
				m.moveToLine(line)
				j.richRef.Focus()
			}
		})
		return
	}

	line := 0
	if j.doc != nil {
		j.raw = j.doc.value()
		line = j.doc.sourceLine()
	}
	j.source.Set(true)
	bump(j.mount)
	j.cx.Post(func() {
		if j.source.GetUntracked() {
			pos := editor.Position{Line: line, Column: 0}
			j.codeRef.SetSelections([]editor.Selection{{Anchor: pos, Head: pos}})
			j.codeRef.Focus()
		}
	})
}

func (j *jimoState) openLinkDialog() {
	if j.source.GetUntracked() || j.doc == nil {
		return
	}
	current := ""
	st := j.doc.State()
	if n := st.Doc.NodeAt(st.Selection.From()); n != nil {
		for _, mk := range n.Marks {
			if mk.Type.Name == "link" {
				if v, ok := mk.Attrs["href"].(string); ok {
					current = v
				}
			}
		}
	}
	j.href.Set(current)
	j.linking.Set(true)
}

func (j *jimoState) applyLink() {
	if j.doc == nil {
		return
	}
	url := strings.TrimSpace(j.href.GetUntracked())
	if url == "" {
		j.doc.RunNamed("unsetLink", nil)
	} else {
		j.doc.RunNamed("setLink", rich.Attrs{"href": url})
	}
	j.linking.Set(false)
	j.richRef.Focus()
}

func (j *jimoState) findNext(prev bool) {
	q := j.query.GetUntracked()
	if q == "" {
		return
	}
	if j.source.GetUntracked() {
		if prev {
			j.codeRef.Run(editor.FindPrevious)
		} else {
			j.codeRef.Run(editor.FindNext)
		}
		return
	}
	if j.doc == nil {
		return
	}
	hits := findMatches(j.doc.State().Doc, q)
	if len(hits) == 0 {
		j.searchRes.Set(editor.SearchResult{Count: 0, Current: -1})
		return
	}
	sel := j.doc.State().Selection
	idx := 0
	if prev {
		idx = len(hits) - 1
		for i := len(hits) - 1; i >= 0; i-- {
			if hits[i].start < sel.From() {
				idx = i
				break
			}
		}
	} else {
		for i, h := range hits {
			if h.start > sel.From() {
				idx = i
				break
			}
		}
	}
	j.doc.selectRange(hits[idx].start, hits[idx].end)
	j.searchRes.Set(editor.SearchResult{Count: len(hits), Current: idx})
}

func (j *jimoState) replaceMatch(all bool) {
	q := j.query.GetUntracked()
	rep := j.replacement.GetUntracked()
	if q == "" {
		return
	}
	if j.source.GetUntracked() {
		if all {
			j.codeRef.ReplaceAll(rep)
		} else {
			j.codeRef.Replace(rep)
		}
		return
	}
	if j.doc == nil {
		return
	}
	hits := findMatches(j.doc.State().Doc, q)
	if len(hits) == 0 {
		return
	}
	if all {
		tr := j.doc.State().Tr()
		for i := len(hits) - 1; i >= 0; i-- {
			tr.ReplaceWith(hits[i].start, hits[i].end, j.doc.State().Schema.Text(rep))
		}
		j.doc.Dispatch(tr)
		j.searchRes.Set(editor.SearchResult{Count: 0, Current: -1})
		return
	}
	sel := j.doc.State().Selection
	for _, h := range hits {
		if h.start == sel.From() && h.end == sel.To() {
			tr := j.doc.State().Tr().ReplaceWith(h.start, h.end, j.doc.State().Schema.Text(rep))
			j.doc.Dispatch(tr)
			j.findNext(false)
			return
		}
	}
	j.findNext(false)
}

func (j *jimoState) copySelectedMarkdown() {
	if j.doc == nil {
		return
	}
	sel := j.doc.State().Selection
	if sel.Empty() {
		return
	}
	slice := j.doc.State().Doc.Slice(sel.From(), sel.To(), false)
	md := strings.TrimSpace(rich.WriteMarkdown(j.doc.State().Doc.Copy(slice.Content)))
	if md != "" {
		j.cx.SetClipboard(md)
		j.notice.Set("已复制 Markdown")
	}
}

func (j *jimoState) exportHTML() {
	src := j.raw
	if !j.source.GetUntracked() && j.doc != nil {
		src = j.doc.value()
	}
	baseName := strings.TrimSuffix(j.fileName(), filepath.Ext(j.fileName()))
	if baseName == "" {
		baseName = "document"
	}
	htmlDoc := exportMarkdownHTML(baseName, src)
	j.cx.SaveFile(core.SaveOptions{
		Name: baseName + ".html",
		MIME: "text/html",
		Data: []byte(htmlDoc),
	}, func(saved bool, path string, err error) {
		if err != nil {
			j.notice.Set("导出 HTML 失败：" + err.Error())
			return
		}
		if saved {
			j.notice.Set("已导出：" + filepath.Base(path))
		}
	})
}

func (j *jimoState) iconBtn(id, title, shortcut string, glyph func() *core.SVG, onPress func()) ui.IconButton {
	return ui.IconButton{
		Label:    title,
		TestID:   id,
		Shortcut: shortcut,
		Icon:     glyph,
		Size:     28,
		IconSize: 15,
		OnPress:  onPress,
		Tint:     func() core.Color { return j.colors().body },
	}
}

func (j *jimoState) divider() core.Node {
	return core.View{StyleFunc: func() core.Style {
		return core.Style{Height: core.Pt(15), Width: core.Pt(1), Background: j.colors().line, Margin: core.Symmetric(0, 4)}
	}}
}

func (j *jimoState) formatBar(cx *core.Scope) core.Node {
	cmd := func(name, label, active string, glyph func() *core.SVG, args rich.Attrs) core.Node {
		b := j.iconBtn("jimo-"+name, label, "", glyph, func() {
			if j.doc != nil {
				j.doc.RunNamed(name, args)
				j.richRef.Focus()
			}
		})
		b.Selected = func() bool {
			j.revision.Get()
			j.content.Get()
			return j.doc != nil && active != "" && j.doc.IsActive(active, args)
		}
		return b
	}
	return core.View{Style: rowStyle.Merge(core.Style{Gap: 1}), Children: []core.Node{
		cmd("toggleHeading", "一级标题", "heading", lucide.Heading1, rich.Attrs{"level": 1}),
		cmd("toggleHeading", "二级标题", "heading", lucide.Heading2, rich.Attrs{"level": 2}),
		j.divider(),
		cmd("toggleBold", "粗体", "bold", lucide.Bold, nil),
		cmd("toggleItalic", "斜体", "italic", lucide.Italic, nil),
		cmd("toggleStrike", "删除线", "strike", lucide.Strikethrough, nil),
		cmd("toggleCode", "行内代码", "code", lucide.Code, nil),
		j.iconBtn("jimo-link", "编辑链接", "mod+k", lucide.Link, j.openLinkDialog),
		j.divider(),
		cmd("toggleBulletList", "无序列表", "bulletList", lucide.List, nil),
		cmd("toggleOrderedList", "有序列表", "orderedList", lucide.ListOrdered, nil),
		cmd("toggleTaskList", "任务清单", "taskList", lucide.ListChecks, nil),
		cmd("toggleBlockquote", "引用块", "blockquote", lucide.TextQuote, nil),
		cmd("toggleCodeBlock", "代码块", "codeBlock", lucide.SquareCode, nil),
		core.Dynamic(func(*core.Scope) core.Node {
			if j.inTable.Get() {
				return j.tableMenu()
			}
			return cmd("insertTable", "插入表格", "table", lucide.Table, rich.Attrs{"rows": 3, "cols": 3, "withHeaderRow": true})
		}),
	}}
}

func (j *jimoState) tableMenu() ui.Menu {
	item := func(text, name string) core.Node {
		return ui.MenuItem{Text: text, OnSelect: func() {
			if j.doc != nil {
				j.doc.RunNamed(name, nil)
				j.richRef.Focus()
			}
		}}
	}
	return ui.Menu{
		Label:   "编辑表格",
		Trigger: ui.Button{Variant: ui.ButtonGhost, Icon: lucide.Table, Label: "编辑表格"},
		Children: []core.Node{
			item("下方插入行", "addRowAfter"),
			item("右侧插入列", "addColumnAfter"),
			item("删除当前行", "deleteRow"),
			item("删除当前列", "deleteColumn"),
			ui.MenuSeparator{},
			item("删除表格", "deleteTable"),
		},
	}
}

func (j *jimoState) toolbar(cx *core.Scope) core.Node {
	tw := j.iconBtn("jimo-typewriter", "打字机模式", "mod+alt+t", lucide.AlignVerticalJustifyCenter, func() {
		j.typewriter.Set(!j.typewriter.GetUntracked())
	})
	tw.Selected = j.typewriter.Get

	focusBtn := j.iconBtn("jimo-focus", "专注模式", "mod+shift+f", lucide.Focus, func() {
		j.focus.Set(!j.focus.GetUntracked())
	})
	focusBtn.Selected = j.focus.Get

	return core.View{
		StyleFunc: func() core.Style {
			c := j.colors()
			return rowStyle.Merge(core.Style{
				Height:     core.Pt(38),
				Padding:    core.Symmetric(0, 12),
				Background: c.surface,
				Borders:    core.Edges{Bottom: 1},
				BorderColor: c.line,
				FlexShrink: core.NoShrink,
			})
		},
		Children: []core.Node{
			core.Show{
				When: func() bool { return !j.source.Get() },
				Then: j.formatBar,
				Else: func(*core.Scope) core.Node {
					return core.Text{
						Content: "Markdown 源码",
						StyleFunc: func() core.Style {
							return core.Style{FontSize: 12, Color: j.colors().muted}
						},
					}
				},
			},
			core.View{Style: fillStyle},
			j.iconBtn("jimo-search", "查找与替换", "mod+f", lucide.Search, func() {
				j.searching.Set(!j.searching.GetUntracked())
			}),
			tw,
			j.iconBtn("jimo-export-html", "导出 HTML", "", lucide.FileDown, j.exportHTML),
			focusBtn,
			j.divider(),
			ui.Button{
				TestID:  "jimo-mode-toggle",
				Variant: ui.ButtonGhost,
				Size:    ui.SizeSmall,
				TextFunc: func() string {
					if j.source.Get() {
						return "写作"
					}
					return "源码"
				},
				Icon: func() *core.SVG {
					if j.source.Get() {
						return lucide.PencilLine()
					}
					return lucide.CodeXml()
				},
				OnPress: j.toggleSource,
			},
		},
	}
}

func (j *jimoState) searchBar(*core.Scope) core.Node {
	return core.View{
		StyleFunc: func() core.Style {
			c := j.colors()
			return rowStyle.Merge(core.Style{
				Height:      core.Pt(40),
				Padding:     core.Symmetric(0, 12),
				Background:  c.surface,
				Borders:     core.Edges{Bottom: 1},
				BorderColor: c.line,
				FlexShrink:  core.NoShrink,
			})
		},
		Children: []core.Node{
			core.View{Style: fillStyle},
			ui.Input{
				AutoFocus:   true,
				Label:       "查找",
				Placeholder: "查找文本…",
				Value:       j.query.Get,
				OnChange:    j.query.Set,
				OnSubmit:    func(string) { j.findNext(false) },
				Style:       core.Style{Width: core.Pt(200)},
			},
			core.Text{
				StyleFunc: func() core.Style {
					return core.Style{FontSize: 12, Color: j.colors().muted, MinWidth: core.Pt(46), TextAlign: core.TextAlignCenter}
				},
				ContentFunc: func() string {
					res := j.searchRes.Get()
					if j.query.Get() == "" {
						return ""
					}
					if res.Count == 0 {
						return "0/0"
					}
					return fmt.Sprintf("%d/%d", res.Current+1, res.Count)
				},
			},
			j.iconBtn("jimo-prev", "上一个", "mod+shift+g", lucide.ChevronUp, func() { j.findNext(true) }),
			j.iconBtn("jimo-next", "下一个", "mod+g", lucide.ChevronDown, func() { j.findNext(false) }),
			j.divider(),
			ui.Input{
				Label:       "替换",
				Placeholder: "替换为…",
				Value:       j.replacement.Get,
				OnChange:    j.replacement.Set,
				OnSubmit:    func(string) { j.replaceMatch(false) },
				Style:       core.Style{Width: core.Pt(160)},
			},
			j.iconBtn("jimo-replace", "替换", "", lucide.Replace, func() { j.replaceMatch(false) }),
			j.iconBtn("jimo-replace-all", "全部替换", "", lucide.ReplaceAll, func() { j.replaceMatch(true) }),
			j.iconBtn("jimo-close-search", "关闭查找", "escape", lucide.X, func() {
				j.searching.Set(false)
				j.query.Set("")
			}),
		},
	}
}

func (j *jimoState) selectionBubble() core.Node {
	j.revision.Get()
	if j.doc == nil || j.searching.Get() || j.linking.Get() {
		return nil
	}
	if sel, ok := j.doc.State().Selection.(*rich.TextSelection); !ok || sel.Empty() {
		return nil
	}
	c := j.colors()
	quick := func(name, label string, glyph func() *core.SVG) core.Node {
		b := j.iconBtn("bubble-"+name, label, "", glyph, func() {
			j.doc.RunNamed(name, nil)
			j.richRef.Focus()
		})
		b.Selected = func() bool { return j.doc != nil && j.doc.IsActive(name, nil) }
		return b
	}
	return core.View{
		Style: rowStyle.Merge(core.Style{
			Background:   c.paper,
			BorderWidth:  1,
			BorderColor:  c.line,
			CornerRadius: 8,
			Padding:      core.All(3),
		}),
		Children: []core.Node{
			quick("toggleBold", "粗体", lucide.Bold),
			quick("toggleItalic", "斜体", lucide.Italic),
			quick("toggleCode", "行内代码", lucide.Code),
			j.iconBtn("bubble-link", "链接", "mod+k", lucide.Link, j.openLinkDialog),
			j.divider(),
			j.iconBtn("bubble-copy-md", "复制 Markdown", "", lucide.Copy, j.copySelectedMarkdown),
		},
	}
}

func (j *jimoState) linkDialog() core.Node {
	return ui.Dialog{
		Title:        "编辑链接",
		Open:         j.linking.Get,
		OnOpenChange: func(open bool, _ base.Reason) { j.linking.Set(open) },
		Children: []core.Node{
			ui.Input{
				Label:       "链接地址",
				AutoFocus:   true,
				Placeholder: "https://",
				Value:       j.href.Get,
				OnChange:    j.href.Set,
				OnSubmit:    func(string) { j.applyLink() },
			},
		},
		Footer: []core.Node{
			ui.Button{Variant: ui.ButtonGhost, Text: "移除链接", OnPress: func() {
				if j.doc != nil {
					j.doc.RunNamed("unsetLink", nil)
				}
				j.linking.Set(false)
				j.richRef.Focus()
			}},
			ui.Button{Variant: ui.ButtonSecondary, Text: "取消", OnPress: func() { j.linking.Set(false) }},
			ui.Button{Text: "应用", OnPress: j.applyLink},
		},
	}
}

func (j *jimoState) writingStyles(cx *core.Scope) rich.Styles {
	c := j.colors()
	baseSize := max(core.Points(13), j.fontSize()+2)
	baseLine := max(core.Points(22), j.lineHeight()+4)
	heading := func(scale, top core.Points) core.Style {
		sz := baseSize * scale
		return core.Style{
			Color:      c.ink,
			FontSize:   sz,
			FontWeight: core.FontWeightSemibold,
			LineHeight: sz * 1.35,
			Margin:     core.Edges{Top: top},
		}
	}
	pad := core.Edges{Left: 44, Right: 44, Top: 28, Bottom: 120}
	if j.typewriter.Get() {
		half := max(core.Points(120), cx.Env().Window().Height/2-80)
		pad.Top, pad.Bottom = half, half
	}
	codeFont := j.fontFamily()
	return rich.Styles{
		Content: core.Style{
			FontSize:   baseSize,
			LineHeight: baseLine,
			Color:      c.body,
			Padding:    pad,
			Gap:        12,
		},
		Caret:     core.Style{Background: c.accent},
		Selection: core.Style{Background: ui.Alpha(c.accent, 0.2)},
		Nodes: map[string]core.Style{
			"heading[level=1]": heading(2.0, 10),
			"heading[level=2]": heading(1.48, 16),
			"heading[level=3]": heading(1.24, 12),
			"heading[level=4]": heading(1.12, 10),
			"heading[level=5]": heading(1.02, 8),
			"heading[level=6]": heading(0.95, 6),
			"blockquote":       {BorderColor: c.accent, Color: c.muted, Padding: core.Edges{Left: 16, Top: 4, Bottom: 4}},
			"codeBlock":        {LayoutDirection: core.DirectionLTR, WritingDirection: core.WritingLTR, FontFamily: codeFont, FontSize: max(13, baseSize-2), LineHeight: max(20, baseLine-4), Color: c.body, Background: c.surface, CornerRadius: 8, Padding: core.All(14)},
			"tableHeader":      {Background: c.surface, BorderColor: c.line, Padding: core.Symmetric(7, 12)},
			"tableCell":        {BorderColor: c.line, Padding: core.Symmetric(7, 12)},
		},
		Marks: map[string]core.Style{
			"link": {Color: c.linkBlue},
			"code": {FontFamily: codeFont, FontSize: max(13, baseSize-2), Background: c.surface, Color: c.accent},
		},
	}
}

func (j *jimoState) canvas(cx *core.Scope) core.Node {
	j.mount.Get()
	panel := core.Style{Width: core.Pct(100), Height: core.Pct(100)}
	if j.source.GetUntracked() || j.doc == nil {
		return codeview.Editor{
			Ref:           &j.codeRef,
			TestID:        "jimo-source-editor",
			Label:         "Markdown 源码",
			DefaultValue:  j.raw,
			Language:      "markdown",
			SoftWrap:      j.softWrap(),
			NoLineNumbers: !j.lineNumbers(),
			FontFamily:    j.fontFamily(),
			FontSize:      j.fontSize(),
			LineHeight:    j.lineHeight(),
			Style:         panel.Merge(core.Style{LayoutDirection: core.DirectionLTR, WritingDirection: core.WritingLTR}),
			OnChange: func(val string) {
				if val != j.raw {
					j.emitChange(val)
					bump(j.content)
				}
			},
			OnSelectionChange: func(sels []editor.Selection) {
				if j.props.OnCursor != nil && len(sels) > 0 {
					j.props.OnCursor(sels[0].Head.Line+1, sels[0].Head.Column+1)
				}
			},
			Search:              func() editor.Search { return editor.Search{Query: j.query.Get()} },
			OnSearchChange:      j.searchRes.Set,
			OnFindWithSelection: func(q string) { j.query.Set(q); j.searching.Set(true) },
		}
	}

	panel.MaxWidth = core.Pt(840)
	panel.WritingDirection = core.WritingAuto
	panel.LayoutDirection = core.DirectionLTR
	return richview.View{
		Editor:           j.doc.Session,
		Ref:              &j.richRef,
		BubbleMenu:       j.selectionBubble,
		BubbleMenuOffset: 6,
		Label:            j.fileName(),
		TestID:           "jimo-writing-editor",
		Placeholder:      "开始写作…",
		Style:            panel,
		StylesFunc:       func() rich.Styles { return j.writingStyles(cx) },
		NodeViews: map[string]rich.NodeView{
			"blockquote":  directedBlock,
			"bulletList":  directedBlock,
			"orderedList": directedBlock,
			"taskList":    directedBlock,
			"table":       directedBlock,
		},
	}
}

func (j *jimoState) footer() core.Node {
	return core.View{
		StyleFunc: func() core.Style {
			c := j.colors()
			return rowStyle.Merge(core.Style{
				Height:      core.Pt(26),
				Padding:     core.Symmetric(0, 14),
				Gap:         10,
				Background:  c.surface,
				Borders:     core.Edges{Top: 1},
				BorderColor: c.line,
				FlexShrink:  core.NoShrink,
			})
		},
		Children: []core.Node{
			core.Show{When: j.focus.Get, Then: func(*core.Scope) core.Node {
				b := j.iconBtn("jimo-exit-focus", "退出专注模式", "escape", lucide.Focus, func() { j.focus.Set(false) })
				b.Selected = j.focus.Get
				return b
			}},
			core.Text{
				StyleFunc: func() core.Style {
					return fillStyle.Merge(core.Style{FontSize: 11, Color: j.colors().accent})
				},
				MaxLines:    1,
				ContentFunc: j.notice.Get,
			},
			core.Text{
				StyleFunc: func() core.Style {
					return core.Style{FontSize: 11, Color: j.colors().muted}
				},
				ContentFunc: func() string {
					j.content.Get()
					text := j.raw
					if !j.source.Get() && j.doc != nil {
						text = j.doc.Text()
					}
					return fmt.Sprintf("即墨 · %d 字", characterCount(text))
				},
			},
		},
	}
}

// Render implements core.Node.
func (e JimoEditor) Render(cx *core.Scope) core.Node {
	j := &jimoState{
		cx:          cx,
		props:       e,
		source:      core.NewSignal(cx, false),
		sourceOnly:  core.NewSignal(cx, false),
		focus:       core.NewSignal(cx, false),
		typewriter:  core.NewSignal(cx, false),
		inTable:     core.NewSignal(cx, false),
		searching:   core.NewSignal(cx, false),
		query:       core.NewSignal(cx, ""),
		replacement: core.NewSignal(cx, ""),
		searchRes:   core.NewSignal(cx, editor.SearchResult{Current: -1}),
		linking:     core.NewSignal(cx, false),
		href:        core.NewSignal(cx, ""),
		notice:      core.NewSignal(cx, ""),
		mount:       core.NewSignal(cx, 0),
		revision:    core.NewSignal(cx, 0),
		content:     core.NewSignal(cx, 0),
	}

	cx.Cleanup(func() {
		if j.unsub != nil {
			j.unsub()
		}
	})

	cx.Effect(func() {
		fileID := ""
		if e.FileIDFunc != nil {
			fileID = e.FileIDFunc()
		}
		val := ""
		if e.ValueFunc != nil {
			val = e.ValueFunc()
		}
		if fileID != j.lastFileID {
			j.lastFileID = fileID
			j.loadMarkdown(val, false)
			return
		}
		if val != j.lastEmitted && val != j.raw {
			j.loadMarkdown(val, j.source.GetUntracked())
		}
	})

	cx.OnKey("mod+/", j.toggleSource)
	cx.OnKey("mod+f", func() { j.searching.Set(true) })
	cx.OnKey("mod+k", j.openLinkDialog)
	cx.OnKey("mod+shift+f", func() { j.focus.Set(!j.focus.GetUntracked()) })
	cx.OnKey("mod+alt+t", func() { j.typewriter.Set(!j.typewriter.GetUntracked()) })
	cx.OnKey("escape", func() {
		if j.searching.GetUntracked() {
			j.searching.Set(false)
			j.query.Set("")
		} else if j.focus.GetUntracked() {
			j.focus.Set(false)
		}
	})

	rootStyle := fillStyle.Merge(e.Style)
	return core.View{
		TestID: e.TestID,
		Class:  e.Class,
		StyleFunc: func() core.Style {
			return rootStyle.Merge(core.Style{Background: j.colors().paper})
		},
		Children: []core.Node{
			core.Show{When: func() bool { return !j.focus.Get() }, Then: j.toolbar},
			core.Show{When: j.searching.Get, Then: j.searchBar},
			core.View{
				Style:    fillStyle.Merge(core.Style{AlignItems: core.AlignCenter}),
				Children: []core.Node{core.Dynamic(j.canvas)},
			},
			j.footer(),
			j.linkDialog(),
		},
	}
}

func init() {
	tsx.Register(
		"pally/jimo",
		map[string]core.Node{"JimoEditor": JimoEditor{}},
		tsx.Event("OnChange", "value"),
		tsx.Event("OnCursor", "line", "column"),
		tsx.SandboxSafe(),
	)
}
