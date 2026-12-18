// [INPUT]: 依赖 go.lsp.dev/protocol 与 go.lsp.dev/jsonrpc2 的 LSP 客户端、os/exec 启动本机语言服务器、go.lsp.dev/uri 生成文档 URI
// [OUTPUT]: 导出 lspCompleteImpl / lspStatusImpl（经 pally/native 暴露为 lspComplete / lspStatus），以及内部 LSP 会话管理与纯文本兜底补全
// [POS]: bridge 包的编辑器 LSP 桥。按语言启动 gopls / typescript-language-server / pyright-langserver / rust-analyzer，走标准 LSP stdio 获取补全；本机未装服务器时退回文档内标识符补全。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package bridge

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"go.lsp.dev/jsonrpc2"
	"go.lsp.dev/protocol"
	"go.lsp.dev/uri"
)

// lspServerSpec describes one language server process to launch over stdio.
type lspServerSpec struct {
	Name       string
	Command    string
	Args       []string
	LanguageID protocol.LanguageKind
	Env        []string
}

func lspSpecFor(language string) (lspServerSpec, bool) {
	switch strings.ToLower(language) {
	case "go":
		return lspServerSpec{Name: "gopls", Command: "gopls", Args: []string{"serve"}, LanguageID: protocol.LanguageKind("go")}, true
	case "typescript", "javascript", "tsx", "jsx":
		return lspServerSpec{
			Name:       "typescript-language-server",
			Command:    "typescript-language-server",
			Args:       []string{"--stdio"},
			LanguageID: protocol.LanguageKind("typescript"),
		}, true
	case "python":
		return lspServerSpec{Name: "pyright", Command: "pyright-langserver", Args: []string{"--stdio"}, LanguageID: protocol.LanguageKind("python")}, true
	case "rust":
		return lspServerSpec{Name: "rust-analyzer", Command: "rust-analyzer", LanguageID: protocol.LanguageKind("rust")}, true
	default:
		return lspServerSpec{}, false
	}
}

// lspCompletionOut is the shape the editor's CompletionItem expects.
type lspCompletionOut struct {
	Label         string       `json:"label"`
	Kind          string       `json:"kind,omitempty"`
	Detail        string       `json:"detail,omitempty"`
	InsertText    string       `json:"insertText,omitempty"`
	FilterText    string       `json:"filterText,omitempty"`
	SortText      string       `json:"sortText,omitempty"`
	Documentation string       `json:"documentation,omitempty"`
	Range         *lspRangeOut `json:"range,omitempty"`
}

type lspPositionOut struct {
	Line   int `json:"line"`
	Column int `json:"column"`
}

type lspRangeOut struct {
	Start lspPositionOut `json:"start"`
	End   lspPositionOut `json:"end"`
}

type lspCompletePayload struct {
	Source  string             `json:"source"`
	Server  string             `json:"server,omitempty"`
	Message string             `json:"message,omitempty"`
	Items   []lspCompletionOut `json:"items"`
}

// lspClient answers the server's own requests. The defaults are enough for
// completion and document sync; diagnostics can be added later.
type lspClient struct {
	protocol.UnimplementedClient
}

// cmdStream adapts a language server's stdio pipes to jsonrpc2.Stream.
type cmdStream struct {
	r io.ReadCloser
	w io.WriteCloser
}

func (c *cmdStream) Read(p []byte) (int, error)  { return c.r.Read(p) }
func (c *cmdStream) Write(p []byte) (int, error) { return c.w.Write(p) }
func (c *cmdStream) Close() error {
	_ = c.w.Close()
	return c.r.Close()
}

type lspServer struct {
	spec    lspServerSpec
	cmd     *exec.Cmd
	conn    jsonrpc2.Conn
	cancel  context.CancelFunc
	server  protocol.Server
	mu      sync.Mutex
	docs    map[uri.URI]string
	version map[uri.URI]int32
}

func (s *lspServer) close() {
	if s.conn != nil {
		_ = s.conn.Close()
	}
	if s.cancel != nil {
		s.cancel()
	}
	if s.cmd != nil && s.cmd.Process != nil {
		_ = s.cmd.Process.Kill()
		go func(c *exec.Cmd) { _ = c.Wait() }(s.cmd)
	}
}

// lspManager keeps one language server per (server binary, workspace root).
type lspManager struct {
	mu      sync.Mutex
	servers map[string]*lspServer
}

var lspMgr = &lspManager{servers: map[string]*lspServer{}}

func startLSPServer(root string, spec lspServerSpec) (*lspServer, error) {
	path, err := exec.LookPath(spec.Command)
	if err != nil {
		return nil, fmt.Errorf("未安装 %s（%s）", spec.Name, spec.Command)
	}
	cmd := exec.Command(path, spec.Args...)
	cmd.Dir = root
	if len(spec.Env) > 0 {
		cmd.Env = append(os.Environ(), spec.Env...)
	}
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		_ = stdin.Close()
		return nil, err
	}
	cmd.Stderr = io.Discard
	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("启动 %s 失败：%v", spec.Name, err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	stream := jsonrpc2.NewStream(&cmdStream{r: stdout, w: stdin})
	_, conn, server := protocol.NewClient(ctx, &lspClient{}, stream)
	s := &lspServer{
		spec:    spec,
		cmd:     cmd,
		conn:    conn,
		cancel:  cancel,
		server:  server,
		docs:    map[uri.URI]string{},
		version: map[uri.URI]int32{},
	}

	initCtx, initCancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer initCancel()
	rootURI := uri.File(root)
	pid := int32(os.Getpid())
	params := &protocol.InitializeParams{
		ProcessID:  &pid,
		ClientInfo: protocol.ClientInfo{Name: "Pally Code", Version: protocol.NewOptional("0.1.0")},
		RootURI:    &rootURI,
		Capabilities: protocol.ClientCapabilities{
			TextDocument: &protocol.TextDocumentClientCapabilities{
				Completion: &protocol.CompletionClientCapabilities{CompletionItem: &protocol.ClientCompletionItemOptions{SnippetSupport: boolPtr(false)}},
			},
		},
	}
	initResult, err := server.Initialize(initCtx, params)
	if err != nil {
		s.close()
		return nil, fmt.Errorf("%s 初始化失败：%v", spec.Name, err)
	}
	if initResult == nil {
		s.close()
		return nil, fmt.Errorf("%s 初始化无返回", spec.Name)
	}
	if err := server.Initialized(initCtx, &protocol.InitializedParams{}); err != nil {
		s.close()
		return nil, fmt.Errorf("%s 初始化通知失败：%v", spec.Name, err)
	}
	return s, nil
}

func (m *lspManager) get(root string, spec lspServerSpec) (*lspServer, bool, error) {
	key := spec.Command + "|" + root
	m.mu.Lock()
	defer m.mu.Unlock()
	if s, ok := m.servers[key]; ok {
		return s, false, nil
	}
	s, err := startLSPServer(root, spec)
	if err != nil {
		return nil, false, err
	}
	m.servers[key] = s
	return s, true, nil
}

func (m *lspManager) drop(root string, spec lspServerSpec, target *lspServer) {
	key := spec.Command + "|" + root
	m.mu.Lock()
	if cur, ok := m.servers[key]; ok && cur == target {
		delete(m.servers, key)
	}
	m.mu.Unlock()
	if target != nil {
		target.close()
	}
}

// complete opens or updates the document in the server, then asks for completions.
func (s *lspServer) complete(ctx context.Context, docURI uri.URI, content string, line, character int) ([]lspCompletionOut, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	prev, opened := s.docs[docURI]
	if !opened {
		err := s.server.DidOpen(ctx, &protocol.DidOpenTextDocumentParams{
			TextDocument: protocol.TextDocumentItem{
				URI:        docURI,
				LanguageID: s.spec.LanguageID,
				Version:    1,
				Text:       content,
			},
		})
		if err != nil {
			return nil, err
		}
		s.docs[docURI] = content
		s.version[docURI] = 1
	} else if prev != content {
		v := s.version[docURI] + 1
		change := &protocol.TextDocumentContentChangeWholeDocument{Text: content}
		err := s.server.DidChange(ctx, &protocol.DidChangeTextDocumentParams{
			TextDocument: protocol.VersionedTextDocumentIdentifier{
				TextDocumentIdentifier: protocol.TextDocumentIdentifier{URI: docURI},
				Version:                v,
			},
			ContentChanges: []protocol.TextDocumentContentChangeEvent{change},
		})
		if err != nil {
			return nil, err
		}
		s.docs[docURI] = content
		s.version[docURI] = v
	}

	params := &protocol.CompletionParams{
		TextDocumentPositionParams: protocol.TextDocumentPositionParams{
			TextDocument: protocol.TextDocumentIdentifier{URI: docURI},
			Position:     protocol.Position{Line: uint32(line), Character: uint32(character)},
		},
		Context: protocol.CompletionContext{TriggerKind: protocol.CompletionTriggerKindInvoked},
	}
	result, err := s.server.Completion(ctx, params)
	if err != nil {
		return nil, err
	}
	var items []protocol.CompletionItem
	switch r := result.(type) {
	case protocol.CompletionItemSlice:
		items = r
	case *protocol.CompletionList:
		if r != nil {
			items = r.Items
		}
	}
	out := make([]lspCompletionOut, 0, len(items))
	for _, it := range items {
		out = append(out, convertCompletionItem(it))
	}
	return out, nil
}

func convertCompletionItem(it protocol.CompletionItem) lspCompletionOut {
	out := lspCompletionOut{
		Label: it.Label,
		Kind:  completionKindName(it.Kind),
	}
	if detail, ok := it.Detail.Get(); ok {
		out.Detail = detail
	}
	if ft, ok := it.FilterText.Get(); ok {
		out.FilterText = ft
	}
	if st, ok := it.SortText.Get(); ok {
		out.SortText = st
	}
	switch doc := it.Documentation.(type) {
	case protocol.String:
		out.Documentation = string(doc)
	case *protocol.MarkupContent:
		if doc != nil {
			out.Documentation = doc.Value
		}
	}
	isSnippet := it.InsertTextFormat == protocol.InsertTextFormatSnippet
	switch edit := it.TextEdit.(type) {
	case *protocol.TextEdit:
		if edit != nil {
			out.InsertText = edit.NewText
			out.Range = &lspRangeOut{
				Start: lspPositionOut{Line: int(edit.Range.Start.Line), Column: int(edit.Range.Start.Character)},
				End:   lspPositionOut{Line: int(edit.Range.End.Line), Column: int(edit.Range.End.Character)},
			}
		}
	case *protocol.InsertReplaceEdit:
		if edit != nil {
			out.InsertText = edit.NewText
			out.Range = &lspRangeOut{
				Start: lspPositionOut{Line: int(edit.Insert.Start.Line), Column: int(edit.Insert.Start.Character)},
				End:   lspPositionOut{Line: int(edit.Insert.End.Line), Column: int(edit.Insert.End.Character)},
			}
		}
	}
	if out.InsertText == "" {
		if txt, ok := it.InsertText.Get(); ok && txt != "" {
			out.InsertText = txt
		} else {
			out.InsertText = it.Label
		}
	}
	if isSnippet {
		out.InsertText = stripSnippet(out.InsertText)
	}
	return out
}

var snippetPattern = regexp.MustCompile(`\$\{\d+:([^}]*)\}|\$\{\d+\}|\$\d+`)

// stripSnippet turns an LSP snippet such as "fn(${1:name})$0" into "fn(name)".
func stripSnippet(text string) string {
	return snippetPattern.ReplaceAllString(text, "$1")
}

func completionKindName(kind protocol.CompletionItemKind) string {
	names := [...]string{
		"", "text", "method", "function", "constructor", "field", "variable", "class",
		"interface", "module", "property", "unit", "value", "enum", "keyword", "snippet",
		"color", "file", "reference", "folder", "enummember", "constant", "struct", "event",
		"operator", "typeparameter",
	}
	i := int(kind)
	if i <= 0 || i >= len(names) {
		return ""
	}
	return names[i]
}

var identifierPattern = regexp.MustCompile(`[A-Za-z_][A-Za-z0-9_]*`)

// fallbackCompletion suggests identifiers already present in the document when
// no language server is available. It is deliberately simple: it never blocks
// typing and needs no external tool.
func fallbackCompletion(content, query string) []lspCompletionOut {
	prefix := strings.ToLower(strings.TrimSpace(query))
	seen := map[string]bool{}
	out := make([]lspCompletionOut, 0, 64)
	if prefix != "" {
		seen[prefix] = true
	}
	for _, match := range identifierPattern.FindAllString(content, -1) {
		if len(match) < 2 {
			continue
		}
		key := strings.ToLower(match)
		if seen[key] {
			continue
		}
		if prefix != "" && !strings.HasPrefix(key, prefix) {
			continue
		}
		seen[key] = true
		out = append(out, lspCompletionOut{Label: match, Kind: "text", InsertText: match})
		if len(out) >= 80 {
			break
		}
	}
	sort.SliceStable(out, func(i, j int) bool {
		if len(out[i].Label) != len(out[j].Label) {
			return len(out[i].Label) < len(out[j].Label)
		}
		return out[i].Label < out[j].Label
	})
	return out
}

// lspCompleteImpl is exposed to TSX as lspComplete(file, language, content, line, column, query).
func lspCompleteImpl(ctx context.Context, file, language, content string, line, column int, query string) (string, error) {
	root := repoRoot()
	spec, hasSpec := lspSpecFor(language)
	return lspCompleteWithSpec(ctx, root, file, spec, hasSpec, content, line, column, query)
}

// lspCompleteWithSpec does the work of lspCompleteImpl with an explicit server
// spec, so tests can point it at a fake server.
func lspCompleteWithSpec(ctx context.Context, root, file string, spec lspServerSpec, hasSpec bool, content string, line, column int, query string) (string, error) {
	payload := lspCompletePayload{Items: []lspCompletionOut{}}
	if !hasSpec {
		payload.Source = "fallback"
		payload.Message = "当前语言没有配置语言服务器"
		payload.Items = fallbackCompletion(content, query)
		raw, _ := json.Marshal(payload)
		return string(raw), nil
	}
	payload.Server = spec.Name

	// Virtual files live under the workspace root so servers resolve modules
	// and packages from the real repository; extensions are kept for language
	// detection.
	rel := filepath.FromSlash(strings.TrimPrefix(file, "/"))
	docURI := uri.File(filepath.Join(root, rel))

	server, _, err := lspMgr.get(root, spec)
	if err != nil {
		payload.Source = "fallback"
		payload.Message = err.Error()
		payload.Items = fallbackCompletion(content, query)
		raw, _ := json.Marshal(payload)
		return string(raw), nil
	}
	callCtx, cancel := context.WithTimeout(ctx, 6*time.Second)
	defer cancel()
	items, err := server.complete(callCtx, docURI, content, line, column)
	if err != nil {
		lspMgr.drop(root, spec, server)
		payload.Source = "fallback"
		payload.Message = err.Error()
		payload.Items = fallbackCompletion(content, query)
		raw, _ := json.Marshal(payload)
		return string(raw), nil
	}
	payload.Source = "lsp"
	payload.Items = items
	raw, marshalErr := json.Marshal(payload)
	if marshalErr != nil {
		return "", marshalErr
	}
	return string(raw), nil
}

type lspServerStatus struct {
	Name      string `json:"name"`
	Command   string `json:"command"`
	Available bool   `json:"available"`
}

// lspStatusImpl reports which language servers are installed on this machine.
func lspStatusImpl() string {
	langs := []string{"go", "typescript", "python", "rust"}
	out := map[string]lspServerStatus{}
	for _, lang := range langs {
		spec, ok := lspSpecFor(lang)
		if !ok {
			continue
		}
		_, err := exec.LookPath(spec.Command)
		out[lang] = lspServerStatus{Name: spec.Name, Command: spec.Command, Available: err == nil}
	}
	raw, err := json.Marshal(out)
	if err != nil {
		return "{}"
	}
	return string(raw)
}

func boolPtr(v bool) *bool { return &v }
