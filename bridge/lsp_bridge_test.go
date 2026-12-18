package bridge

import (
	"context"
	"encoding/json"
	"io"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"go.lsp.dev/jsonrpc2"
	"go.lsp.dev/protocol"
)

// fakeLSPServer is a tiny language server used by TestLSPComplete to verify the
// real JSON-RPC/LSP round trip over stdio.
type fakeLSPServer struct {
	protocol.UnimplementedServer
	mu   sync.Mutex
	text string
}

func (s *fakeLSPServer) Initialize(context.Context, *protocol.InitializeParams) (*protocol.InitializeResult, error) {
	return &protocol.InitializeResult{Capabilities: protocol.ServerCapabilities{}}, nil
}

func (s *fakeLSPServer) Initialized(context.Context, *protocol.InitializedParams) error { return nil }

func (s *fakeLSPServer) DidOpen(_ context.Context, p *protocol.DidOpenTextDocumentParams) error {
	s.mu.Lock()
	s.text = p.TextDocument.Text
	s.mu.Unlock()
	return nil
}

func (s *fakeLSPServer) DidChange(_ context.Context, p *protocol.DidChangeTextDocumentParams) error {
	s.mu.Lock()
	for _, change := range p.ContentChanges {
		if whole, ok := change.(*protocol.TextDocumentContentChangeWholeDocument); ok {
			s.text = whole.Text
		}
	}
	s.mu.Unlock()
	return nil
}

func (s *fakeLSPServer) DidClose(context.Context, *protocol.DidCloseTextDocumentParams) error { return nil }

func (s *fakeLSPServer) Completion(ctx context.Context, p *protocol.CompletionParams) (protocol.CompletionResult, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	// The protocol dispatcher may run notifications on their own goroutine, so
	// give didChange a moment to land before answering.
	deadline := time.Now().Add(500 * time.Millisecond)
	var hasPrint bool
	for {
		s.mu.Lock()
		hasPrint = strings.Contains(s.text, "fmt.Println")
		s.mu.Unlock()
		if hasPrint || time.Now().After(deadline) {
			break
		}
		time.Sleep(5 * time.Millisecond)
	}
	items := protocol.CompletionItemSlice{
		{
			Label:            "Println",
			Kind:             protocol.CompletionItemKindFunction,
			Detail:           protocol.NewOptional("func(a ...any) (n int, err error)"),
			InsertText:       protocol.NewOptional("Println(${1:value})$0"),
			InsertTextFormat: protocol.InsertTextFormatSnippet,
			Documentation:    protocol.String("Println formats using the default formats."),
		},
		{
			Label: "Printf",
			Kind:  protocol.CompletionItemKindFunction,
			TextEdit: &protocol.TextEdit{
				Range: protocol.Range{
					Start: protocol.Position{Line: p.Position.Line, Character: 0},
					End:   protocol.Position{Line: p.Position.Line, Character: p.Position.Character},
				},
				NewText: "Printf",
			},
		},
	}
	if hasPrint {
		items = append(items, protocol.CompletionItem{Label: "fromChangedDocument", Kind: protocol.CompletionItemKindText})
	}
	return items, nil
}

func (s *fakeLSPServer) Shutdown(context.Context) error { return nil }
func (s *fakeLSPServer) Exit(context.Context) error {
	os.Exit(0)
	return nil
}

type stdioRWC struct {
	io.Reader
	io.Writer
}

func (stdioRWC) Close() error { return nil }

// TestFakeLSPServerProcess is not a real test: when PALLY_FAKE_LSP is set it
// serves LSP on stdio so the client side can spawn the test binary.
func TestFakeLSPServerProcess(t *testing.T) {
	if os.Getenv("PALLY_FAKE_LSP") != "1" {
		t.Skip("fake LSP process only")
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	_, conn, _ := protocol.NewServer(ctx, &fakeLSPServer{}, jsonrpc2.NewStream(stdioRWC{Reader: os.Stdin, Writer: os.Stdout}))
	<-conn.Done()
	os.Exit(0)
}

func TestLSPComplete(t *testing.T) {
	root := t.TempDir()
	spec := lspServerSpec{
		Name:       "fake-lsp",
		Command:    os.Args[0],
		Args:       []string{"-test.run=^TestFakeLSPServerProcess$"},
		LanguageID: protocol.LanguageKind("go"),
		Env:        []string{"PALLY_FAKE_LSP=1"},
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	defer lspMgr.drop(root, spec, nil)

	content := "package p\nfunc f() {\n\tfmt.\n}\n"
	raw, err := lspCompleteWithSpec(ctx, root, "src/main.go", spec, true, content, 2, 5, "")
	if err != nil {
		t.Fatalf("lspCompleteWithSpec: %v", err)
	}
	var payload lspCompletePayload
	if err := json.Unmarshal([]byte(raw), &payload); err != nil {
		t.Fatalf("unmarshal payload %q: %v", raw, err)
	}
	if payload.Source != "lsp" || payload.Server != "fake-lsp" {
		t.Fatalf("payload source/server = %q/%q, message=%q", payload.Source, payload.Server, payload.Message)
	}
	if len(payload.Items) < 2 {
		t.Fatalf("want at least 2 items, got %d: %s", len(payload.Items), raw)
	}
	println := payload.Items[0]
	if println.Label != "Println" || println.Kind != "function" {
		t.Fatalf("unexpected first item: %+v", println)
	}
	if println.InsertText != "Println(value)" {
		t.Fatalf("snippet not stripped: %q", println.InsertText)
	}
	if println.Documentation != "Println formats using the default formats." {
		t.Fatalf("documentation = %q", println.Documentation)
	}
	printf := payload.Items[1]
	if printf.InsertText != "Printf" || printf.Range == nil {
		t.Fatalf("textEdit item not converted: %+v", printf)
	}
	if printf.Range.Start.Line != 2 || printf.Range.End.Column != 5 {
		t.Fatalf("unexpected range: %+v", printf.Range)
	}

	// Second call with changed content must go through didChange and see it.
	raw2, err := lspCompleteWithSpec(ctx, root, "src/main.go", spec, true, content+"// fmt.Println\n", 2, 5, "")
	if err != nil {
		t.Fatalf("second lspCompleteWithSpec: %v", err)
	}
	if !strings.Contains(raw2, "fromChangedDocument") {
		t.Fatalf("didChange not delivered to server: %s", raw2)
	}
}

func TestLSPFallbackWhenNoServer(t *testing.T) {
	payload := fallbackCompletion("func hello() { return helloWorld }\n", "hel")
	labels := make([]string, 0, len(payload))
	for _, it := range payload {
		labels = append(labels, it.Label)
	}
	joined := strings.Join(labels, ",")
	if !strings.Contains(joined, "hello") || !strings.Contains(joined, "helloWorld") {
		t.Fatalf("fallback missing identifiers: %s", joined)
	}
	for _, it := range payload {
		if !strings.HasPrefix(strings.ToLower(it.Label), "hel") {
			t.Fatalf("fallback returned non-matching item %q", it.Label)
		}
	}

	raw, err := lspCompleteWithSpec(context.Background(), t.TempDir(), "a.txt", lspServerSpec{}, false, "alpha beta", 0, 0, "al")
	if err != nil {
		t.Fatalf("fallback call: %v", err)
	}
	if !strings.Contains(raw, `"source":"fallback"`) || !strings.Contains(raw, `"alpha"`) {
		t.Fatalf("unexpected fallback payload: %s", raw)
	}
}
