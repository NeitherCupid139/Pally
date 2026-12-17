// [INPUT]: 依赖 nsgo/base/richeditor、nsgo/core、yuin/goldmark（GFM）、golang.org/x/text/unicode/bidi 与同包 highlight.go
// [OUTPUT]: 提供 manuscript 无损 Markdown 往返会话、CJK 行内输入规则、双向文本块视图、文档查找匹配、字数统计与 HTML 导出
// [POS]: bridge/jimo 的文档引擎层。直接接入 nsgo-dev/jimo 的核心解析/序列化/行号映射算法，保证未编辑块原样保留与写作/源码光标同步。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package jimo

import (
	"bytes"
	"errors"
	"html"
	"regexp"
	"slices"
	"strings"
	"unicode"

	rich "github.com/nsgo-dev/nsgo/base/richeditor"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/extension"
	east "github.com/yuin/goldmark/extension/ast"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/text"
	"golang.org/x/text/unicode/bidi"
)

var (
	mdParser      = goldmark.New(goldmark.WithExtensions(extension.GFM))
	errSourceOnly = errors.New("文档包含 Frontmatter、Raw HTML 或引用定义，已自动切换至源码模式以保留原文")
)

type manuscript struct {
	*rich.Session
	base                   *rich.Node
	source                 string
	blocks                 map[*rich.Node]string
	gaps                   []string
	cached                 *rich.Node
	serialized             string
	baseLines, editedLines []int
}

func parseManuscript(source string, open func(string), isDark func() bool, extra ...rich.Extension) (*manuscript, error) {
	data := []byte(source)
	ctx := parser.NewContext()
	root := mdParser.Parser().Parse(text.NewReader(data), parser.WithContext(ctx))
	var starts []int
	if strings.HasPrefix(source, "---\n") && strings.Contains(source[4:], "\n---") {
		return nil, errSourceOnly
	}
	err := ast.Walk(root, func(n ast.Node, enter bool) (ast.WalkStatus, error) {
		if !enter {
			return ast.WalkContinue, nil
		}
		if n.Kind() == ast.KindHTMLBlock || n.Kind() == ast.KindRawHTML {
			return ast.WalkStop, errSourceOnly
		}
		if n.Parent() == root {
			pos := n.Pos()
			if _, ok := n.(*east.Table); ok && n.FirstChild() != nil {
				pos = n.FirstChild().Pos()
			}
			if pos < 0 || pos > len(data) {
				return ast.WalkContinue, nil
			}
			starts = append(starts, strings.LastIndexByte(source[:pos], '\n')+1)
		}
		return ast.WalkContinue, nil
	})
	if err != nil {
		return nil, err
	}
	if len(ctx.References()) != 0 {
		return nil, errSourceOnly
	}

	exts := rich.StarterKit(rich.StarterOptions{NoTypography: true, Link: rich.LinkOptions{Open: open}})
	exts = append(exts,
		rich.Extension{Name: "inlineMarkdown", Rules: inlineRules},
		rich.Extension{Name: "codeHighlight", Plugins: codeHighlight(isDark)},
	)
	for i, e := range exts {
		if e.Name == "strike" {
			exts[i].Keys = nil
		}
	}
	exts = slices.DeleteFunc(exts, func(e rich.Extension) bool {
		switch e.Name {
		case "underline", "highlight", "subscript", "superscript", "textAlign":
			return true
		}
		return false
	})
	exts = append(exts,
		rich.TableKit(rich.TableOptions{}),
		rich.Extension{
			Name: "inlineImage",
			Nodes: []rich.NodeSpec{{
				Name: "inlineImage", Inline: true, Group: "inline", Atom: true,
				Attrs: []rich.AttrSpec{{Name: "src"}, {Name: "alt", HasDefault: true}, {Name: "title", HasDefault: true}},
			}},
		},
	)

	s, err := rich.NewSession(rich.SessionConfig{Extensions: append(exts, extra...), Markdown: source})
	if err != nil {
		return nil, err
	}
	m := &manuscript{Session: s, base: s.State().Doc, source: source, blocks: map[*rich.Node]string{}}
	if len(starts) == m.base.ChildCount() {
		starts = append(starts, len(source))
		m.gaps = []string{source[:starts[0]]}
		line := 0
		for i, n := range m.base.Content.Content {
			if starts[i] >= starts[i+1] {
				clear(m.blocks)
				m.baseLines = nil
				m.gaps = nil
				break
			}
			if i == 0 {
				line = strings.Count(source[:starts[i]], "\n")
			}
			m.baseLines = append(m.baseLines, line)
			line += strings.Count(source[starts[i]:starts[i+1]], "\n")
			block := source[starts[i]:starts[i+1]]
			m.blocks[n] = strings.TrimRight(block, "\n")
			m.gaps = append(m.gaps, block[len(m.blocks[n]):])
		}
	}
	return m, nil
}

func writeBlock(doc, n *rich.Node) string {
	return strings.TrimSuffix(rich.WriteMarkdown(doc.Copy(rich.FragmentFrom(n))), "\n")
}

func (m *manuscript) value() string {
	doc := m.State().Doc
	if doc.Eq(m.base) {
		return m.source
	}
	if m.cached == doc {
		return m.serialized
	}
	var b strings.Builder
	m.editedLines = m.editedLines[:0]
	line := 0
	count := m.base.ChildCount()
	nodes := doc.Content.Content
	extra := count > 0 && len(nodes) == count+1 && m.base.LastChild().Type.Name != "paragraph" && doc.LastChild().Type.Name == "paragraph"
	if extra && doc.LastChild().Content.Size == 0 {
		nodes = nodes[:count]
		if slices.EqualFunc(nodes, m.base.Content.Content, (*rich.Node).Eq) {
			m.editedLines = append(m.editedLines, m.baseLines...)
			m.cached, m.serialized = doc, m.source
			return m.source
		}
	}
	keepGaps := len(m.gaps) == count+1 && (len(nodes) == count || extra)
	if keepGaps {
		for i, n := range nodes[:count] {
			if n.Type != m.base.Child(i).Type {
				keepGaps = false
				break
			}
		}
	}
	for i, n := range nodes {
		if keepGaps {
			gap := m.gaps[i]
			if i == count && len(gap) < 2 {
				gap = "\n\n"
			}
			b.WriteString(gap)
			line += strings.Count(gap, "\n")
		} else if i > 0 {
			b.WriteString("\n\n")
			line += 2
		}
		m.editedLines = append(m.editedLines, line)
		raw, ok := m.blocks[n]
		if !ok && i < m.base.ChildCount() && n.Eq(m.base.Child(i)) {
			raw, ok = m.blocks[m.base.Child(i)]
		}
		if !ok {
			raw = writeBlock(doc, n)
		}
		b.WriteString(raw)
		line += strings.Count(raw, "\n")
	}
	result := strings.TrimRight(b.String(), "\n")
	if keepGaps && len(nodes) == count {
		result += m.gaps[count]
	} else if result != "" && (m.source == "" || strings.HasSuffix(m.source, "\n")) {
		result += "\n"
	}
	m.cached, m.serialized = doc, result
	return result
}

func (m *manuscript) lines() []int {
	if m.State().Doc.Eq(m.base) {
		return m.baseLines
	}
	m.value()
	return m.editedLines
}

func (m *manuscript) sourceLine() int {
	lines := m.lines()
	i := m.State().Selection.HeadPos().Index(0)
	if i >= len(lines) {
		if len(lines) > 0 {
			return strings.Count(m.value(), "\n")
		}
		return 0
	}
	return lines[i]
}

func (m *manuscript) selectionAtLine(line int) rich.Selection {
	doc := m.State().Doc
	lines := m.lines()
	i, _ := slices.BinarySearch(lines, line+1)
	pos := 0
	for _, n := range doc.Content.Content[:max(0, i-1)] {
		pos += n.NodeSize()
	}
	if i > 0 {
		table := doc.Child(i - 1)
		if row := line - lines[i-1] - 1; table.Type.Name == "table" && row > 0 && row < table.ChildCount() {
			pos++
			for _, n := range table.Content.Content[:row] {
				pos += n.NodeSize()
			}
		}
	}
	return rich.SelectionFindFrom(doc.Resolve(pos), 1, false)
}

func (m *manuscript) moveToLine(line int) {
	st := m.State()
	sel := m.selectionAtLine(line)
	if sel != nil && !sel.Eq(st.Selection) {
		m.Dispatch(st.Tr().SetSelection(sel).ScrollIntoView())
	}
}

func (m *manuscript) selectRange(from, to int) {
	st := m.State()
	m.Dispatch(st.Tr().SetSelection(rich.TextSelectionAt(st.Doc, from, to)).ScrollIntoView())
}

// inlineRules 允许 CJK 汉字与中文标点后无需空格即可触发行内 Markdown 格式。
func inlineRules(s *rich.Schema) []rich.InputRule {
	const prefix = `([\p{Han}\p{Hiragana}\p{Katakana}\p{Hangul}，。！？：；、（「『])`
	return []rich.InputRule{
		rich.MarkInputRule(regexp.MustCompile(prefix+`\*\*([^*\n]+)\*\*$`), s.Marks["bold"], nil),
		rich.MarkInputRule(regexp.MustCompile(prefix+`\*([^*\n]+)\*$`), s.Marks["italic"], nil),
		rich.MarkInputRule(regexp.MustCompile(prefix+`~~([^~\n]+)~~$`), s.Marks["strike"], nil),
		rich.MarkInputRule(regexp.MustCompile(prefix+"`([^`\\n]+)`$"), s.Marks["code"], nil),
		{Match: regexp.MustCompile(`!?\[[^\[\]\n]*\]\([^\s()]+\)$`), Handler: func(st *rich.State, match []string, start, end int) *rich.Transaction {
			doc, err := rich.ParseMarkdown(st.Schema, match[0])
			if err != nil || doc.ChildCount() != 1 {
				return nil
			}
			block := doc.FirstChild()
			if block.Type.Name == "image" {
				return st.Tr().ReplaceRangeWith(start, end, block)
			}
			if !block.RangeHasMark(0, block.Content.Size, s.Marks["link"]) {
				return nil
			}
			return st.Tr().ReplaceWith(start, end, block.Content.Content...).RemoveStoredMark(s.Marks["link"])
		}},
	}
}

type textMatch struct{ start, end int }

func findMatches(doc *rich.Node, query string) []textMatch {
	if query == "" {
		return nil
	}
	re, err := regexp.Compile("(?i)" + regexp.QuoteMeta(query))
	if err != nil {
		return nil
	}
	var hits []textMatch
	var run strings.Builder
	start := 0
	flush := func() {
		v := run.String()
		prev, offset := 0, start
		for _, pair := range re.FindAllStringIndex(v, -1) {
			offset += utf16Units(v[prev:pair[0]])
			end := offset + utf16Units(v[pair[0]:pair[1]])
			hits = append(hits, textMatch{offset, end})
			prev, offset = pair[1], end
		}
		run.Reset()
	}
	doc.Descendants(func(n *rich.Node, pos int, _ *rich.Node, _ int) bool {
		if !n.IsText() {
			flush()
			return true
		}
		if run.Len() == 0 {
			start = pos
		}
		run.WriteString(n.Text)
		return false
	})
	flush()
	return hits
}

func characterCount(s string) int {
	n := 0
	for _, r := range s {
		if !unicode.IsSpace(r) {
			n++
		}
	}
	return n
}

func textDirection(s string) string {
	for _, r := range s {
		p, _ := bidi.LookupRune(r)
		switch p.Class() {
		case bidi.R, bidi.AL:
			return "rtl"
		case bidi.L:
			return "ltr"
		}
	}
	return ""
}

func directedBlock(_ *core.Scope, p rich.NodeProps) core.Node {
	return core.View{Children: []core.Node{p.Content}, StyleFunc: func() core.Style {
		dir := core.DirectionLTR
		if textDirection(p.Node().TextContent()) == "rtl" {
			dir = core.DirectionRTL
		}
		return core.Style{LayoutDirection: dir}
	}}
}

func exportMarkdownHTML(title, source string) string {
	var body bytes.Buffer
	_ = mdParser.Convert([]byte(source), &body)
	if title == "" {
		title = "Document"
	}
	return "<!doctype html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<title>" +
		html.EscapeString(title) +
		"</title>\n<style>body{max-width:760px;margin:48px auto;padding:0 24px;font:16px/1.75 -apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif;color:#1f2328}pre{background:#f6f8fa;padding:14px 16px;border-radius:8px;overflow:auto}code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.9em}blockquote{margin:0;padding:0 1em;color:#57606a;border-left:3px solid #5645d4}table{border-collapse:collapse;width:100%}th,td{border:1px solid #d0d7de;padding:6px 12px}th{background:#f6f8fa}</style>\n</head>\n<body>\n" +
		body.String() +
		"</body>\n</html>\n"
}
