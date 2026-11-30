// Package mcpruntime hosts MCP servers with the official Go SDK and exposes
// their tools as ordinary Pally AgentTools. Every call still crosses the
// policy gate and ledger through the tool registry; this package only adapts
// the protocol (ADR-0012, ADR-0050).
package mcpruntime

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/ai"
	"github.com/modelcontextprotocol/go-sdk/mcp"

	"pally/backend/internal/store"
)

// Manager owns the live MCP sessions of one backend process.
type Manager struct {
	store    *store.Store
	mu       sync.Mutex
	sessions map[string]*mcp.ClientSession
	tools    []agent.AgentTool
	started  bool
}

func New(st *store.Store) *Manager {
	return &Manager{store: st, sessions: make(map[string]*mcp.ClientSession)}
}

// StartAll connects every configured MCP server once. A broken server is a
// logged degradation, not a startup failure: the rest of the backend must
// remain usable.
func (m *Manager) StartAll(ctx context.Context) {
	m.mu.Lock()
	if m.started {
		m.mu.Unlock()
		return
	}
	m.started = true
	m.mu.Unlock()

	servers, err := m.store.MCPServers()
	if err != nil {
		fmt.Fprintf(os.Stderr, "mcp: read config: %v\n", err)
		return
	}
	names := make([]string, 0, len(servers))
	for name := range servers {
		names = append(names, name)
	}
	sort.Strings(names)
	for _, name := range names {
		if err := m.start(ctx, name, servers[name]); err != nil {
			fmt.Fprintf(os.Stderr, "mcp: %s: %v\n", name, err)
		}
	}
}

func (m *Manager) start(ctx context.Context, name string, cfg store.MCPServer) error {
	if strings.TrimSpace(name) == "" {
		return fmt.Errorf("server name is empty")
	}
	client := mcp.NewClient(&mcp.Implementation{Name: "pally", Version: "1.0"}, nil)
	connectCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()

	var transport mcp.Transport
	switch {
	case cfg.Command != "":
		cmd := exec.CommandContext(connectCtx, cfg.Command, cfg.Args...)
		if len(cfg.Env) > 0 {
			env := os.Environ()
			keys := make([]string, 0, len(cfg.Env))
			for k := range cfg.Env {
				keys = append(keys, k)
			}
			sort.Strings(keys)
			for _, k := range keys {
				env = append(env, k+"="+cfg.Env[k])
			}
			cmd.Env = env
		}
		transport = &mcp.CommandTransport{Command: cmd}
	case cfg.URL != "":
		client := &http.Client{Timeout: 30 * time.Second}
		if len(cfg.Headers) > 0 {
			client.Transport = &headerRoundTripper{headers: cfg.Headers, base: http.DefaultTransport}
		}
		transport = &mcp.StreamableClientTransport{
			Endpoint:             cfg.URL,
			HTTPClient:           client,
			DisableStandaloneSSE: true,
		}
	default:
		return fmt.Errorf("command 与 url 至少配置一个")
	}

	session, err := client.Connect(connectCtx, transport, nil)
	if err != nil {
		return err
	}
	// Prove the connection by listing tools before mounting it; a server that
	// cannot answer does not become a silent empty toolset.
	if _, err := session.ListTools(connectCtx, nil); err != nil {
		_ = session.Close()
		return err
	}
	m.mu.Lock()
	if old := m.sessions[name]; old != nil {
		_ = old.Close()
	}
	m.sessions[name] = session
	m.mu.Unlock()
	return m.rebuild(connectCtx)
}

// rebuild recomputes the tool slice from every live session. A restarted
// server can never leave stale tools behind.
func (m *Manager) rebuild(ctx context.Context) error {
	m.mu.Lock()
	sessions := make(map[string]*mcp.ClientSession, len(m.sessions))
	for name, session := range m.sessions {
		sessions[name] = session
	}
	m.mu.Unlock()

	var all []agent.AgentTool
	for name, session := range sessions {
		listed, err := session.ListTools(ctx, nil)
		if err != nil {
			return fmt.Errorf("list tools on %s: %w", name, err)
		}
		for _, tool := range listed.Tools {
			all = append(all, &remoteTool{session: session, server: name, tool: tool})
		}
	}
	m.mu.Lock()
	m.tools = all
	m.mu.Unlock()
	return nil
}

// Tools returns every discovered MCP tool. The order is stable per process.
func (m *Manager) Tools() []agent.AgentTool {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := append([]agent.AgentTool(nil), m.tools...)
	sort.Slice(out, func(i, j int) bool { return out[i].Name() < out[j].Name() })
	return out
}

// Test lists a server's tools without mounting them permanently beyond the
// normal connection. It is the backend half of the mcp.test bridge command.
func (m *Manager) Test(name string) ([]string, error) {
	servers, err := m.store.MCPServers()
	if err != nil {
		return nil, err
	}
	cfg, ok := servers[name]
	if !ok {
		return nil, fmt.Errorf("MCP server %q 不存在", name)
	}
	m.mu.Lock()
	session := m.sessions[name]
	m.mu.Unlock()
	if session == nil {
		if err := m.start(context.Background(), name, cfg); err != nil {
			return nil, err
		}
		m.mu.Lock()
		session = m.sessions[name]
		m.mu.Unlock()
	}

	listed, err := session.ListTools(context.Background(), nil)
	if err != nil {
		return nil, err
	}
	var names []string
	for _, tool := range listed.Tools {
		names = append(names, tool.Name)
	}
	sort.Strings(names)
	return names, nil
}

func (m *Manager) Close() {
	m.mu.Lock()
	defer m.mu.Unlock()
	for name, session := range m.sessions {
		_ = session.Close()
		delete(m.sessions, name)
	}
	m.tools = nil
}

type remoteTool struct {
	session *mcp.ClientSession
	server  string
	tool    *mcp.Tool
}

func (t *remoteTool) Name() string { return "mcp__" + safe(t.server) + "__" + safe(t.tool.Name) }
func (t *remoteTool) Label() string {
	if t.tool.Title != "" {
		return t.tool.Title
	}
	return t.tool.Name
}
func (t *remoteTool) ExecutionMode() agent.ToolExecutionMode { return agent.ToolModeSequential }

func (t *remoteTool) Schema() ai.ToolSchema {
	schema := map[string]any{}
	raw, err := json.Marshal(t.tool.InputSchema)
	if err == nil {
		_ = json.Unmarshal(raw, &schema)
	}
	if schema == nil {
		schema = map[string]any{"type": "object"}
	}
	return ai.ToolSchema{Name: t.Name(), Description: t.tool.Description, Parameters: schema}
}

func (t *remoteTool) Execute(ctx context.Context, _ string, rawArgs json.RawMessage, _ agent.ToolUpdateCallback) (agent.AgentToolResult, error) {
	var args map[string]any
	if len(rawArgs) > 0 {
		if err := json.Unmarshal(rawArgs, &args); err != nil {
			return agent.AgentToolResult{}, fmt.Errorf("mcp 参数无法解析：%w", err)
		}
	}
	result, err := t.session.CallTool(ctx, &mcp.CallToolParams{Name: t.tool.Name, Arguments: args})
	if err != nil {
		return agent.AgentToolResult{}, err
	}
	out := agent.AgentToolResult{IsError: result.IsError}
	for _, content := range result.Content {
		if text, ok := content.(*mcp.TextContent); ok {
			out.Content = append(out.Content, ai.TextContent{Text: text.Text})
		}
	}
	out.Details = result.StructuredContent
	return out, nil
}

func safe(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '_' || r == '-' {
			b.WriteRune(r)
		} else {
			b.WriteRune('_')
		}
	}
	return b.String()
}

type headerRoundTripper struct {
	headers map[string]string
	base    http.RoundTripper
}

func (h *headerRoundTripper) RoundTrip(req *http.Request) (*http.Response, error) {
	clone := req.Clone(req.Context())
	for k, v := range h.headers {
		clone.Header.Set(k, v)
	}
	return h.base.RoundTrip(clone)
}
