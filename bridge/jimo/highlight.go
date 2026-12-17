// [INPUT]: 依赖 chroma/v2 词法分析器与 nsgo/base/richeditor 的 Decoration/Plugin/Node
// [OUTPUT]: 导出 codeHighlight 插件工厂（支持明暗两套语法配色，按代码块节点增量缓存 UTF-16 装饰区间）
// [POS]: bridge/jimo 的代码块语法高亮层。直接复用 nsgo-dev/jimo 的增量块缓存策略，避免编辑文档其他段落时重复词法分析。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package jimo

import (
	"strings"
	"unicode/utf16"

	"github.com/alecthomas/chroma/v2"
	"github.com/alecthomas/chroma/v2/lexers"
	rich "github.com/nsgo-dev/nsgo/base/richeditor"
)

func utf16Units(s string) int {
	size := 0
	for _, r := range s {
		size += utf16.RuneLen(r)
	}
	return size
}

// codeHighlight 复用 Jimo 的增量块缓存策略：仅重新词法分析内容发生变化的 codeBlock。
func codeHighlight(isDark func() bool) func(*rich.Schema) []*rich.Plugin {
	return func(*rich.Schema) []*rich.Plugin {
		var doc *rich.Node
		var lastDark bool
		var blocks map[*rich.Node][]rich.Decoration
		var ranges []rich.Decoration
		plugin := &rich.Plugin{Key: "codeHighlight", Decorations: func(s *rich.State) []rich.Decoration {
			dark := isDark != nil && isDark()
			if s.Doc == doc && dark == lastDark {
				return ranges
			}
			if dark != lastDark {
				blocks = nil
				lastDark = dark
			}
			doc = s.Doc
			ranges = nil
			next := make(map[*rich.Node][]rich.Decoration)
			doc.Descendants(func(n *rich.Node, pos int, _ *rich.Node, _ int) bool {
				if n.Type.Name != "codeBlock" {
					return !n.IsTextblock()
				}
				tokens, ok := blocks[n]
				if !ok {
					tokens = highlightBlock(n, dark)
				}
				next[n] = tokens
				for _, d := range tokens {
					d.From += pos + 1
					d.To += pos + 1
					ranges = append(ranges, d)
				}
				return false
			})
			blocks = next
			return ranges
		}}
		return []*rich.Plugin{plugin}
	}
}

func highlightBlock(n *rich.Node, dark bool) []rich.Decoration {
	lang := n.AttrStr("language")
	if lang == "" || n.Content.Size >= 256<<10 {
		return nil
	}
	lexer := lexers.Get(lang)
	if lexer == nil {
		return nil
	}
	code := n.TextContent()
	if len(code) >= 256<<10 {
		return nil
	}
	tokens, err := lexer.Tokenise(&chroma.TokeniseOptions{State: "root"}, code)
	if err != nil {
		return nil
	}
	var ranges []rich.Decoration
	offset := 0
	for token := tokens(); token != chroma.EOF; token = tokens() {
		if !strings.HasPrefix(code, token.Value) {
			return nil
		}
		code = code[len(token.Value):]
		from := offset
		offset += utf16Units(token.Value)
		class := syntaxClass(token.Type, dark)
		if class == "" || from == offset {
			continue
		}
		if last := len(ranges) - 1; last >= 0 && ranges[last].To == from && ranges[last].Class == class {
			ranges[last].To = offset
			continue
		}
		ranges = append(ranges, rich.Decoration{From: from, To: offset, Class: class})
	}
	if code != "" {
		return nil
	}
	return ranges
}

func syntaxClass(t chroma.TokenType, dark bool) string {
	if dark {
		switch {
		case t.InCategory(chroma.Comment):
			return "text-[#6a9955]"
		case t.InCategory(chroma.Keyword):
			return "text-[#c586c0]"
		case t.InSubCategory(chroma.LiteralString):
			return "text-[#ce9178]"
		case t.InSubCategory(chroma.LiteralNumber):
			return "text-[#b5cea8]"
		case t.InSubCategory(chroma.NameFunction), t == chroma.NameBuiltin, t == chroma.NameClass:
			return "text-[#dcdcaa]"
		case t.InSubCategory(chroma.NameVariable), t == chroma.NameTag, t == chroma.NameAttribute:
			return "text-[#9cdcfe]"
		}
		return ""
	}
	switch {
	case t.InCategory(chroma.Comment):
		return "text-[#647164]"
	case t.InCategory(chroma.Keyword):
		return "text-[#7836a8]"
	case t.InSubCategory(chroma.LiteralString):
		return "text-[#146843]"
	case t.InSubCategory(chroma.LiteralNumber):
		return "text-[#a1420b]"
	case t.InSubCategory(chroma.NameFunction), t == chroma.NameBuiltin, t == chroma.NameClass:
		return "text-[#1e54a0]"
	case t.InSubCategory(chroma.NameVariable), t == chroma.NameTag, t == chroma.NameAttribute:
		return "text-[#9c3358]"
	}
	return ""
}
